const { getCollection } = require('../config/database');
const { normalizePhone } = require('../utils/validation');

const DEFAULT_API_VERSION = 'v21.0';

function getWhatsAppConfig() {
  return {
    apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || DEFAULT_API_VERSION,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '',
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '',
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN?.trim() || '',
    dryRun: process.env.WHATSAPP_DRY_RUN === 'true',
  };
}

function isConfigured() {
  const cfg = getWhatsAppConfig();
  return Boolean(cfg.phoneNumberId && cfg.accessToken);
}

async function isRecipientOptedOut(phone) {
  const normalized = normalizePhone(phone);
  if (!normalized.valid) return false;
  const optOuts = getCollection('OptOuts');
  const record = await optOuts.findOne({ phone: normalized.formatted });
  return Boolean(record && record.optedOut !== false);
}

async function setRecipientOptOut(phone, optedOut = true, reason = 'User requested opt-out') {
  const normalized = normalizePhone(phone);
  if (!normalized.valid) {
    throw new Error(normalized.error);
  }
  const optOuts = getCollection('OptOuts');
  const existing = await optOuts.findOne({ phone: normalized.formatted });
  const now = new Date();

  if (existing) {
    await optOuts.updateOne(
      { phone: normalized.formatted },
      { $set: { optedOut, reason, updatedAt: now } }
    );
  } else {
    await optOuts.insertOne({
      phone: normalized.formatted,
      e164: normalized.e164,
      optedOut,
      reason,
      createdAt: now,
      updatedAt: now,
    });
  }

  return { phone: normalized.formatted, e164: normalized.e164, optedOut, reason };
}

function buildWhatsAppPayload({ recipient, message, templateName, templateLanguage = 'en_US', templateParameters = [] }) {
  const normalized = normalizePhone(recipient);
  if (!normalized.valid) {
    const err = new Error(normalized.error);
    err.retryable = false;
    err.statusCode = 400;
    throw err;
  }

  if (templateName) {
    const components =
      Array.isArray(templateParameters) && templateParameters.length > 0
        ? [
            {
              type: 'body',
              parameters: templateParameters.map((text) => ({
                type: 'text',
                text: String(text),
              })),
            },
          ]
        : undefined;

    return {
      to: normalized.formatted,
      payload: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalized.formatted,
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLanguage },
          ...(components ? { components } : {}),
        },
      },
    };
  }

  if (!message || !String(message).trim()) {
    const err = new Error('Message text is required when templateName is not provided.');
    err.retryable = false;
    err.statusCode = 400;
    throw err;
  }

  return {
    to: normalized.formatted,
    payload: {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalized.formatted,
      type: 'text',
      text: {
        preview_url: false,
        body: String(message).trim(),
      },
    },
  };
}

function isRetryableMetaError(httpStatus, metaError) {
  if (httpStatus >= 500 || httpStatus === 429) return true;
  const code = metaError?.code;
  // Meta rate limit or temporary unavailable codes
  if ([1, 2, 4, 17, 130429, 131016, 131056].includes(code)) return true;
  return false;
}

async function sendWhatsAppMessage(
  { recipient, message, templateName, templateLanguage, templateParameters },
  { fetchImpl = fetch, timeoutMs = 15000 } = {}
) {
  const optedOut = await isRecipientOptedOut(recipient);
  if (optedOut) {
    const err = new Error('Recipient has opted out of WhatsApp messages.');
    err.retryable = false;
    err.statusCode = 403;
    throw err;
  }

  const { to, payload } = buildWhatsAppPayload({
    recipient,
    message,
    templateName,
    templateLanguage,
    templateParameters,
  });

  const config = getWhatsAppConfig();

  if (config.dryRun) {
    return {
      success: true,
      dryRun: true,
      recipient: to,
      messageId: `dryrun_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      raw: { dryRun: true, payload },
    };
  }

  if (!config.phoneNumberId || !config.accessToken) {
    const err = new Error(
      'WhatsApp Cloud API credentials are not configured. Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in backend/.env (or set WHATSAPP_DRY_RUN=true for local simulation).'
    );
    err.retryable = false;
    err.statusCode = 503;
    throw err;
  }

  const endpoint = `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const metaError = data?.error || {};
      const err = new Error(
        metaError.message || `WhatsApp Cloud API request failed with status ${response.status}`
      );
      err.statusCode = response.status;
      err.metaCode = metaError.code;
      err.metaSubcode = metaError.error_subcode;
      err.retryable = isRetryableMetaError(response.status, metaError);
      err.details = data;
      throw err;
    }

    const messageId = data?.messages?.[0]?.id || null;

    return {
      success: true,
      dryRun: false,
      recipient: to,
      messageId,
      raw: data,
    };
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutErr = new Error('WhatsApp Cloud API request timed out.');
      timeoutErr.retryable = true;
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (error.retryable === undefined) {
      // Network error
      error.retryable = true;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const META_STATUS_MAP = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
};

const OPT_OUT_KEYWORDS = new Set(['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'OPT OUT', 'CANCEL']);

async function processWebhookPayload(body) {
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  const scheduledCollection = getCollection('ScheduledMessages');
  const historyCollection = getCollection('MessageHistory');
  const updates = [];

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};

      // Delivery / Read status updates
      const statuses = Array.isArray(value.statuses) ? value.statuses : [];
      for (const statusItem of statuses) {
        const metaMessageId = statusItem.id;
        const mappedStatus = META_STATUS_MAP[statusItem.status];
        if (!metaMessageId || !mappedStatus) continue;

        const now = new Date();
        const errorDetails = statusItem.errors?.[0]
          ? `${statusItem.errors[0].title || 'Meta Error'} (${statusItem.errors[0].code || ''})`
          : null;

        await scheduledCollection.updateOne(
          { metaMessageId },
          {
            $set: {
              status: mappedStatus,
              statusUpdatedAt: now,
              ...(errorDetails ? { error: errorDetails } : {}),
            },
          }
        );

        await historyCollection.updateOne(
          { metaMessageId },
          {
            $set: {
              status: mappedStatus,
              statusUpdatedAt: now,
              ...(errorDetails ? { error: errorDetails } : {}),
            },
          }
        );

        updates.push({ type: 'status', metaMessageId, status: mappedStatus });
      }

      // Incoming messages (handle opt-out keywords like STOP)
      const incomingMessages = Array.isArray(value.messages) ? value.messages : [];
      for (const msg of incomingMessages) {
        const from = msg.from;
        const textBody = msg.text?.body?.trim().toUpperCase();
        if (from && textBody && OPT_OUT_KEYWORDS.has(textBody)) {
          await setRecipientOptOut(from, true, `Incoming WhatsApp reply: ${textBody}`);
          updates.push({ type: 'opt_out', phone: from });
        } else if (from && textBody === 'START') {
          await setRecipientOptOut(from, false, 'Incoming WhatsApp reply: START');
          updates.push({ type: 'opt_in', phone: from });
        }
      }
    }
  }

  return updates;
}

module.exports = {
  getWhatsAppConfig,
  isConfigured,
  isRecipientOptedOut,
  setRecipientOptOut,
  buildWhatsAppPayload,
  sendWhatsAppMessage,
  processWebhookPayload,
};
