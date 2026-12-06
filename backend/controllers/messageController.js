const { getCollection, parseId } = require('../config/database');
const {
  normalizePhone,
  validateRepeatConfig,
} = require('../utils/validation');
const {
  sendWhatsAppMessage,
  isRecipientOptedOut,
  setRecipientOptOut,
  processWebhookPayload,
  getWhatsAppConfig,
} = require('../services/whatsappService');
const { getSchedulerStats, processDueMessages } = require('../scheduler/messageScheduler');

function serializeMessage(doc) {
  return {
    id: String(doc._id),
    userId: doc.userId,
    alarmId: doc.alarmId || null,
    recipient: doc.recipient,
    message: doc.message,
    templateName: doc.templateName || null,
    templateLanguage: doc.templateLanguage || 'en_US',
    scheduledAt: doc.scheduledAt instanceof Date ? doc.scheduledAt.toISOString() : doc.scheduledAt,
    repeatType: doc.repeatType || 'once',
    selectedDays: doc.selectedDays || [],
    status: doc.status,
    retryCount: doc.retryCount || 0,
    maxRetries: doc.maxRetries ?? 3,
    metaMessageId: doc.metaMessageId || null,
    dryRun: Boolean(doc.dryRun),
    error: doc.error || null,
    sentAt: doc.sentAt instanceof Date ? doc.sentAt.toISOString() : doc.sentAt || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeHistory(doc) {
  return {
    id: String(doc._id),
    userId: doc.userId,
    scheduledMessageId: doc.scheduledMessageId || null,
    recipient: doc.recipient,
    message: doc.message,
    status: doc.status,
    metaMessageId: doc.metaMessageId || null,
    dryRun: Boolean(doc.dryRun),
    error: doc.error || null,
    sentAt: doc.sentAt instanceof Date ? doc.sentAt.toISOString() : doc.sentAt,
    statusUpdatedAt: doc.statusUpdatedAt || null,
  };
}

async function listScheduledMessages(req, res, next) {
  try {
    const scheduled = getCollection('ScheduledMessages');
    const filter = { userId: req.user.userId };

    if (req.query?.status) {
      filter.status = String(req.query.status).toUpperCase();
    }

    const docs = await scheduled.find(filter).sort({ scheduledAt: 1 }).toArray();

    return res.json({
      success: true,
      messages: docs.map(serializeMessage),
      scheduler: getSchedulerStats(),
    });
  } catch (error) {
    return next(error);
  }
}

async function createScheduledMessage(req, res, next) {
  try {
    const {
      recipient,
      message,
      scheduledAt,
      repeatType = 'once',
      selectedDays = [],
      consentConfirmed = false,
      templateName = null,
      templateLanguage = 'en_US',
      templateParameters = [],
      alarmId = null,
    } = req.body || {};

    const phoneResult = normalizePhone(recipient);
    if (!phoneResult.valid) {
      return res.status(400).json({ success: false, error: phoneResult.error });
    }

    if (!consentConfirmed) {
      return res.status(400).json({
        success: false,
        error: 'Recipient consent must be confirmed before scheduling a WhatsApp message.',
      });
    }

    const optedOut = await isRecipientOptedOut(phoneResult.formatted);
    if (optedOut) {
      return res.status(403).json({
        success: false,
        error: 'This recipient has opted out of receiving WhatsApp messages.',
      });
    }

    if (!templateName && (!message || !String(message).trim())) {
      return res.status(400).json({
        success: false,
        error: 'Message text is required unless a WhatsApp templateName is specified.',
      });
    }

    const parsedDate = new Date(scheduledAt);
    if (!scheduledAt || isNaN(parsedDate.getTime())) {
      return res.status(400).json({
        success: false,
        error: 'A valid scheduledAt ISO date/time is required.',
      });
    }

    const repeatCheck = validateRepeatConfig(repeatType, selectedDays);
    if (!repeatCheck.valid) {
      return res.status(400).json({ success: false, error: repeatCheck.error });
    }

    const now = new Date();
    const doc = {
      userId: req.user.userId,
      alarmId: alarmId ? String(alarmId) : null,
      recipient: phoneResult.formatted,
      message: message ? String(message).trim() : `[Template: ${templateName}]`,
      templateName: templateName ? String(templateName).trim() : null,
      templateLanguage,
      templateParameters: Array.isArray(templateParameters) ? templateParameters : [],
      scheduledAt: parsedDate,
      repeatType,
      selectedDays: repeatType === 'weekly' ? selectedDays : [],
      consentConfirmed: true,
      status: 'PENDING',
      retryCount: 0,
      maxRetries: Number(process.env.MAX_MESSAGE_RETRIES) || 3,
      metaMessageId: null,
      error: null,
      createdAt: now,
      updatedAt: now,
    };

    const scheduled = getCollection('ScheduledMessages');
    const result = await scheduled.insertOne(doc);

    return res.status(201).json({
      success: true,
      scheduledMessage: serializeMessage({ ...doc, _id: result.insertedId }),
    });
  } catch (error) {
    return next(error);
  }
}

async function updateScheduledMessage(req, res, next) {
  try {
    const scheduled = getCollection('ScheduledMessages');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await scheduled.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Scheduled message not found.' });
    }

    if (!['PENDING', 'FAILED'].includes(existing.status)) {
      return res.status(400).json({
        success: false,
        error: `Cannot edit a message with status ${existing.status}.`,
      });
    }

    const body = req.body || {};
    const recipientInput = body.recipient ?? existing.recipient;
    const phoneResult = normalizePhone(recipientInput);
    if (!phoneResult.valid) {
      return res.status(400).json({ success: false, error: phoneResult.error });
    }

    const repeatType = body.repeatType ?? existing.repeatType;
    const selectedDays = body.selectedDays ?? existing.selectedDays;
    const repeatCheck = validateRepeatConfig(repeatType, selectedDays);
    if (!repeatCheck.valid) {
      return res.status(400).json({ success: false, error: repeatCheck.error });
    }

    const parsedDate = body.scheduledAt ? new Date(body.scheduledAt) : new Date(existing.scheduledAt);
    if (isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, error: 'Invalid scheduledAt value.' });
    }

    const messageText =
      body.message !== undefined ? String(body.message).trim() : existing.message;
    if (!messageText) {
      return res.status(400).json({ success: false, error: 'Message text cannot be empty.' });
    }

    const updates = {
      recipient: phoneResult.formatted,
      message: messageText,
      scheduledAt: parsedDate,
      repeatType,
      selectedDays: repeatType === 'weekly' ? selectedDays : [],
      templateName:
        body.templateName !== undefined
          ? body.templateName
            ? String(body.templateName).trim()
            : null
          : existing.templateName,
      status: 'PENDING',
      retryCount: 0,
      error: null,
      updatedAt: new Date(),
    };

    await scheduled.updateOne(filter, {
      $set: updates,
      $unset: { nextRetryAt: '', lockedAt: '' },
    });

    return res.json({
      success: true,
      scheduledMessage: serializeMessage({ ...existing, ...updates }),
    });
  } catch (error) {
    return next(error);
  }
}

async function cancelScheduledMessage(req, res, next) {
  try {
    const scheduled = getCollection('ScheduledMessages');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await scheduled.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Scheduled message not found.' });
    }

    if (existing.status !== 'PENDING') {
      return res.status(400).json({
        success: false,
        error: `Only PENDING messages can be cancelled (current status: ${existing.status}).`,
      });
    }

    const now = new Date();
    await scheduled.updateOne(filter, {
      $set: { status: 'CANCELLED', updatedAt: now },
      $unset: { nextRetryAt: '' },
    });

    return res.json({
      success: true,
      scheduledMessage: serializeMessage({ ...existing, status: 'CANCELLED', updatedAt: now }),
    });
  } catch (error) {
    return next(error);
  }
}

async function retryScheduledMessage(req, res, next) {
  try {
    const scheduled = getCollection('ScheduledMessages');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await scheduled.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Scheduled message not found.' });
    }

    if (!['FAILED', 'CANCELLED'].includes(existing.status)) {
      return res.status(400).json({
        success: false,
        error: 'Only FAILED or CANCELLED messages can be retried.',
      });
    }

    const now = new Date();
    const updates = {
      status: 'PENDING',
      retryCount: 0,
      error: null,
      scheduledAt: now,
      updatedAt: now,
    };

    await scheduled.updateOne(filter, {
      $set: updates,
      $unset: { nextRetryAt: '', lockedAt: '' },
    });

    return res.json({
      success: true,
      scheduledMessage: serializeMessage({ ...existing, ...updates }),
    });
  } catch (error) {
    return next(error);
  }
}

async function deleteScheduledMessage(req, res, next) {
  try {
    const scheduled = getCollection('ScheduledMessages');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await scheduled.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Scheduled message not found.' });
    }

    if (existing.status === 'PROCESSING') {
      return res.status(409).json({
        success: false,
        error: 'Cannot delete a message that is currently being processed.',
      });
    }

    await scheduled.deleteOne(filter);

    return res.json({
      success: true,
      message: 'Scheduled message deleted.',
    });
  } catch (error) {
    return next(error);
  }
}

async function sendTestMessage(req, res, next) {
  try {
    const {
      recipient,
      message = 'Hello from Smart Alarm & WhatsApp Messaging App!',
      templateName = null,
      templateLanguage = 'en_US',
      templateParameters = [],
      consentConfirmed = true,
    } = req.body || {};

    if (!consentConfirmed) {
      return res.status(400).json({
        success: false,
        error: 'Recipient consent confirmation is required.',
      });
    }

    const result = await sendWhatsAppMessage({
      recipient,
      message,
      templateName,
      templateLanguage,
      templateParameters,
    });

    const now = new Date();
    const history = getCollection('MessageHistory');
    await history.insertOne({
      userId: req.user.userId,
      scheduledMessageId: null,
      recipient: result.recipient,
      message: templateName ? `[Template: ${templateName}]` : message,
      status: 'SENT',
      metaMessageId: result.messageId,
      dryRun: Boolean(result.dryRun),
      error: null,
      sentAt: now,
      createdAt: now,
    });

    return res.json({
      success: true,
      result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        error: error.message,
        details: error.details || null,
      });
    }
    return next(error);
  }
}

async function getMessageHistory(req, res, next) {
  try {
    const history = getCollection('MessageHistory');
    const docs = await history
      .find({ userId: req.user.userId })
      .sort({ sentAt: -1 })
      .limit(100)
      .toArray();

    return res.json({
      success: true,
      history: docs.map(serializeHistory),
    });
  } catch (error) {
    return next(error);
  }
}

async function manageOptOut(req, res, next) {
  try {
    const { phone, optedOut = true, reason = 'Managed by user' } = req.body || {};
    const record = await setRecipientOptOut(phone, Boolean(optedOut), reason);
    return res.json({ success: true, optOut: record });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.message });
  }
}

async function listOptOuts(req, res, next) {
  try {
    const optOuts = getCollection('OptOuts');
    const list = await optOuts.find({ optedOut: true }).sort({ updatedAt: -1 }).toArray();
    return res.json({ success: true, optOuts: list });
  } catch (error) {
    return next(error);
  }
}

async function triggerSchedulerRun(req, res, next) {
  try {
    const processed = await processDueMessages();
    return res.json({
      success: true,
      processed,
      scheduler: getSchedulerStats(),
    });
  } catch (error) {
    return next(error);
  }
}

function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const expectedToken = getWhatsAppConfig().verifyToken;
  if (mode === 'subscribe' && expectedToken && token === expectedToken) {
    return res.status(200).send(challenge);
  }

  return res.status(403).json({
    success: false,
    error: 'Webhook verification failed.',
  });
}

async function handleWebhook(req, res, next) {
  try {
    const updates = await processWebhookPayload(req.body);
    return res.status(200).json({ success: true, updates });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listScheduledMessages,
  createScheduledMessage,
  updateScheduledMessage,
  cancelScheduledMessage,
  retryScheduledMessage,
  deleteScheduledMessage,
  sendTestMessage,
  getMessageHistory,
  manageOptOut,
  listOptOuts,
  triggerSchedulerRun,
  verifyWebhook,
  handleWebhook,
};
