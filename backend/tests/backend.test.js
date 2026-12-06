const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const http = require('node:http');

process.env.USE_IN_MEMORY_DB = 'true';
process.env.JWT_SECRET = 'test-secret-key';
process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify-token';
process.env.WHATSAPP_DRY_RUN = 'true';

const { connectDatabase, closeDatabase, getCollection } = require('../config/database');
const { createApp } = require('../server');
const { processDueMessages } = require('../scheduler/messageScheduler');
const { sendWhatsAppMessage } = require('../services/whatsappService');

let app;

function dispatch(path, { method = 'GET', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = path;
    req.headers = {
      host: 'localhost',
    };

    const payloadStr = body !== undefined ? JSON.stringify(body) : null;
    if (payloadStr !== null) {
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(Buffer.byteLength(payloadStr));
    }
    if (token) {
      req.headers.authorization = `Bearer ${token}`;
    }

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      origEnd(chunk, encoding, cb);
      const text = Buffer.concat(chunks).toString('utf8');
      let data = text;
      try {
        data = JSON.parse(text);
      } catch {
        // leave as plain text
      }
      resolve({ status: res.statusCode, data });
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
    });

    if (payloadStr !== null) {
      req.push(payloadStr);
    }
    req.push(null);
  });
}

describe('Smart Alarm & Automated WhatsApp Backend', () => {
  before(async () => {
    await connectDatabase();
    app = createApp();
  });

  after(async () => {
    await closeDatabase();
  });

  beforeEach(async () => {
    await getCollection('Users').deleteMany({});
    await getCollection('Alarms').deleteMany({});
    await getCollection('ScheduledMessages').deleteMany({});
    await getCollection('MessageHistory').deleteMany({});
    await getCollection('OptOuts').deleteMany({});
    process.env.WHATSAPP_DRY_RUN = 'true';
  });

  it('GET /api/health returns service status', async () => {
    const res = await dispatch('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.database, 'in-memory-fallback');
    assert.equal(res.data.whatsappDryRun, true);
  });

  it('registers, logs in, rejects duplicate email, and protects routes', async () => {
    const unauth = await dispatch('/api/alarms');
    assert.equal(unauth.status, 401);

    const reg = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'Nasir', email: 'nasir@example.com', password: 'password123' },
    });
    assert.equal(reg.status, 201);
    assert.ok(reg.data.token);
    assert.equal(reg.data.user.email, 'nasir@example.com');

    const dup = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'Nasir', email: 'nasir@example.com', password: 'password123' },
    });
    assert.equal(dup.status, 409);

    const login = await dispatch('/api/users/login', {
      method: 'POST',
      body: { email: 'nasir@example.com', password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);

    const me = await dispatch('/api/users/me', { token: login.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.name, 'Nasir');
  });

  it('creates alarm with autoSendWhatsApp and cancels linked message on toggle/delete', async () => {
    const reg = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'User', email: 'u1@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const futureDate = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    const created = await dispatch('/api/alarms', {
      method: 'POST',
      token,
      body: {
        phone: '+919876543210',
        message: 'Morning standup reminder',
        scheduledAt: futureDate,
        repeatType: 'once',
        active: true,
        autoSendWhatsApp: true,
        consentConfirmed: true,
      },
    });

    assert.equal(created.status, 201);
    assert.ok(created.data.scheduledMessageId);

    const msgs = await dispatch('/api/messages', { token });
    assert.equal(msgs.data.messages.length, 1);
    assert.equal(msgs.data.messages[0].status, 'PENDING');
    assert.equal(msgs.data.messages[0].recipient, '919876543210');

    // Toggle alarm off -> cancels pending WhatsApp message
    const toggled = await dispatch(`/api/alarms/${created.data.alarm.id}/toggle`, {
      method: 'PATCH',
      token,
      body: { active: false },
    });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.data.alarm.active, false);

    const msgsAfterOff = await dispatch('/api/messages', { token });
    assert.equal(msgsAfterOff.data.messages[0].status, 'CANCELLED');

    // Delete alarm
    const del = await dispatch(`/api/alarms/${created.data.alarm.id}`, {
      method: 'DELETE',
      token,
    });
    assert.equal(del.status, 200);
  });

  it('executes due messages once without duplicates and schedules next recurring message', async () => {
    const reg = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'User2', email: 'u2@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const pastDue = new Date(Date.now() - 5000).toISOString();
    const created = await dispatch('/api/messages', {
      method: 'POST',
      token,
      body: {
        recipient: '9876543210',
        message: 'Daily medicine reminder',
        scheduledAt: pastDue,
        repeatType: 'daily',
        consentConfirmed: true,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.scheduledMessage.recipient, '919876543210');

    const results = await processDueMessages();
    assert.equal(results.length, 1);
    assert.equal(results[0].status, 'SENT');

    // Second immediate run should not resend the same message or the tomorrow recurrence
    const secondRun = await processDueMessages();
    assert.equal(secondRun.length, 0);

    const msgs = await dispatch('/api/messages', { token });
    assert.equal(msgs.data.messages.length, 2);
    assert.equal(msgs.data.messages.filter((m) => m.status === 'SENT').length, 1);
    assert.equal(msgs.data.messages.filter((m) => m.status === 'PENDING').length, 1);

    const history = await dispatch('/api/messages/history', { token });
    assert.equal(history.data.history.length, 1);
    assert.equal(history.data.history[0].status, 'SENT');
  });

  it('handles retryable failures and marks FAILED after max retries', async () => {
    const reg = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'RetryUser', email: 'retry@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const pastDue = new Date(Date.now() - 1000).toISOString();
    await dispatch('/api/messages', {
      method: 'POST',
      token,
      body: {
        recipient: '+919876543210',
        message: 'Retry test',
        scheduledAt: pastDue,
        consentConfirmed: true,
      },
    });

    const transientFail = async () => {
      const err = new Error('Temporary Meta rate limit');
      err.retryable = true;
      throw err;
    };

    const firstAttempt = await processDueMessages({ sendImpl: transientFail });
    assert.equal(firstAttempt[0].status, 'RETRY_SCHEDULED');
    assert.equal(firstAttempt[0].retryCount, 1);

    const permanentFail = async () => {
      const err = new Error('Invalid template parameter');
      err.retryable = false;
      throw err;
    };

    // Advance clock past retry backoff
    const futureNow = new Date(Date.now() + 10 * 60 * 1000);
    const secondAttempt = await processDueMessages({
      now: futureNow,
      sendImpl: permanentFail,
    });
    assert.equal(secondAttempt[0].status, 'FAILED');

    const history = await dispatch('/api/messages/history', { token });
    assert.equal(history.data.history[0].status, 'FAILED');
  });

  it('verifies Meta webhook, updates delivery status, and blocks opted-out recipients', async () => {
    const verifyFail = await dispatch('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123');
    assert.equal(verifyFail.status, 403);

    const verifyOk = await dispatch('/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=CHALLENGE_OK');
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data, 'CHALLENGE_OK');

    const reg = await dispatch('/api/users/register', {
      method: 'POST',
      body: { name: 'HookUser', email: 'hook@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    // Send immediate test message
    const sent = await dispatch('/api/messages/send-test', {
      method: 'POST',
      token,
      body: {
        recipient: '+919876543210',
        message: 'Webhook test',
      },
    });
    assert.equal(sent.status, 200);
    const metaId = sent.data.result.messageId;

    // Simulate Meta webhook DELIVERED + incoming STOP opt-out
    const webhookRes = await dispatch('/api/whatsapp/webhook', {
      method: 'POST',
      body: {
        entry: [
          {
            changes: [
              {
                value: {
                  statuses: [{ id: metaId, status: 'delivered' }],
                  messages: [{ from: '919876543210', text: { body: 'STOP' } }],
                },
              },
            ],
          },
        ],
      },
    });
    assert.equal(webhookRes.status, 200);
    assert.equal(webhookRes.data.updates.length, 2);

    const history = await dispatch('/api/messages/history', { token });
    assert.equal(history.data.history[0].status, 'DELIVERED');

    // Subsequent message to opted-out recipient is blocked
    const blocked = await dispatch('/api/messages', {
      method: 'POST',
      token,
      body: {
        recipient: '+919876543210',
        message: 'Should be blocked',
        scheduledAt: new Date(Date.now() + 60000).toISOString(),
        consentConfirmed: true,
      },
    });
    assert.equal(blocked.status, 403);
  });

  it('sends real WhatsApp payload format to Graph API via fetch mock', async () => {
    process.env.WHATSAPP_DRY_RUN = 'false';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1234567890';
    process.env.WHATSAPP_ACCESS_TOKEN = 'test-access-token';

    let capturedUrl;
    let capturedOptions;

    const mockFetch = async (url, options) => {
      capturedUrl = url;
      capturedOptions = options;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          messaging_product: 'whatsapp',
          messages: [{ id: 'wamid.HBgMOTE5ODc2NTQzMjEw' }],
        }),
      };
    };

    const result = await sendWhatsAppMessage(
      { recipient: '+919876543210', message: 'Hello Meta API' },
      { fetchImpl: mockFetch }
    );

    assert.equal(result.success, true);
    assert.equal(result.messageId, 'wamid.HBgMOTE5ODc2NTQzMjEw');
    assert.match(capturedUrl, /https:\/\/graph\.facebook\.com\/v21\.0\/1234567890\/messages/);
    assert.equal(capturedOptions.headers.Authorization, 'Bearer test-access-token');
    const parsedBody = JSON.parse(capturedOptions.body);
    assert.equal(parsedBody.to, '919876543210');
    assert.equal(parsedBody.type, 'text');
    assert.equal(parsedBody.text.body, 'Hello Meta API');
  });
});
