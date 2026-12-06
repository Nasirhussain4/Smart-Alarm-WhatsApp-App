const { getCollection } = require('../config/database');
const { sendWhatsAppMessage } = require('../services/whatsappService');
const { computeNextOccurrence } = require('../utils/validation');

const STALE_LOCK_MS = 5 * 60 * 1000;

let intervalHandle = null;
let isTickRunning = false;

const stats = {
  startedAt: null,
  lastRunAt: null,
  processedCount: 0,
  sentCount: 0,
  failedCount: 0,
  retriedCount: 0,
};

function getMaxRetries() {
  const parsed = Number(process.env.MAX_MESSAGE_RETRIES);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 3;
}

function getRetryDelayMs(retryCount) {
  // Exponential backoff: 1 min, 5 min, 15 min
  const delays = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
  return delays[Math.min(retryCount - 1, delays.length - 1)] || 15 * 60 * 1000;
}

async function recoverStaleLocks(now = new Date()) {
  const scheduled = getCollection('ScheduledMessages');
  const staleCutoff = new Date(now.getTime() - STALE_LOCK_MS);

  await scheduled.updateOne(
    {
      status: 'PROCESSING',
      lockedAt: { $lte: staleCutoff },
    },
    {
      $set: {
        status: 'PENDING',
        updatedAt: now,
      },
      $unset: { lockedAt: '' },
    }
  );
}

async function claimNextDueMessage(now = new Date()) {
  const scheduled = getCollection('ScheduledMessages');

  return scheduled.findOneAndUpdate(
    {
      status: 'PENDING',
      scheduledAt: { $lte: now },
      $or: [
        { nextRetryAt: { $exists: false } },
        { nextRetryAt: null },
        { nextRetryAt: { $lte: now } },
      ],
    },
    {
      $set: {
        status: 'PROCESSING',
        lockedAt: now,
        updatedAt: now,
      },
    },
    {
      sort: { scheduledAt: 1 },
      returnDocument: 'after',
    }
  );
}

async function recordHistory({
  userId,
  scheduledMessageId,
  recipient,
  message,
  status,
  metaMessageId = null,
  error = null,
  dryRun = false,
  sentAt = new Date(),
}) {
  const history = getCollection('MessageHistory');
  await history.insertOne({
    userId,
    scheduledMessageId: String(scheduledMessageId),
    recipient,
    message,
    status,
    metaMessageId,
    error,
    dryRun,
    sentAt,
    createdAt: sentAt,
  });
}

async function scheduleNextRecurrenceIfNeeded(job) {
  if (!job.repeatType || job.repeatType === 'once') return null;

  const nextDate = computeNextOccurrence(
    job.scheduledAt,
    job.repeatType,
    job.selectedDays || []
  );

  if (!nextDate) return null;

  const scheduled = getCollection('ScheduledMessages');
  const now = new Date();
  const nextDoc = {
    userId: job.userId,
    alarmId: job.alarmId || null,
    recipient: job.recipient,
    message: job.message,
    templateName: job.templateName || null,
    templateLanguage: job.templateLanguage || 'en_US',
    templateParameters: job.templateParameters || [],
    scheduledAt: nextDate,
    repeatType: job.repeatType,
    selectedDays: job.selectedDays || [],
    consentConfirmed: job.consentConfirmed !== false,
    status: 'PENDING',
    retryCount: 0,
    maxRetries: job.maxRetries ?? getMaxRetries(),
    metaMessageId: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  };

  const result = await scheduled.insertOne(nextDoc);
  return { ...nextDoc, _id: result.insertedId };
}

async function executeScheduledJob(job, options = {}) {
  const scheduled = getCollection('ScheduledMessages');
  const now = options.now || new Date();
  const sendImpl = options.sendImpl || sendWhatsAppMessage;

  if (job.consentConfirmed === false) {
    const errorMsg = 'Recipient consent not confirmed.';
    await scheduled.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'FAILED',
          error: errorMsg,
          updatedAt: now,
        },
        $unset: { lockedAt: '' },
      }
    );
    await recordHistory({
      userId: job.userId,
      scheduledMessageId: job._id,
      recipient: job.recipient,
      message: job.message,
      status: 'FAILED',
      error: errorMsg,
      sentAt: now,
    });
    stats.failedCount += 1;
    return { status: 'FAILED', error: errorMsg };
  }

  try {
    const result = await sendImpl({
      recipient: job.recipient,
      message: job.message,
      templateName: job.templateName,
      templateLanguage: job.templateLanguage,
      templateParameters: job.templateParameters,
    });

    await scheduled.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'SENT',
          metaMessageId: result.messageId,
          sentAt: now,
          error: null,
          dryRun: Boolean(result.dryRun),
          updatedAt: now,
        },
        $unset: { lockedAt: '', nextRetryAt: '' },
      }
    );

    await recordHistory({
      userId: job.userId,
      scheduledMessageId: job._id,
      recipient: job.recipient,
      message: job.message,
      status: 'SENT',
      metaMessageId: result.messageId,
      dryRun: Boolean(result.dryRun),
      sentAt: now,
    });

    await scheduleNextRecurrenceIfNeeded(job);

    stats.sentCount += 1;
    return { status: 'SENT', messageId: result.messageId, dryRun: Boolean(result.dryRun) };
  } catch (error) {
    const currentRetry = Number(job.retryCount || 0) + 1;
    const maxRetries = Number(job.maxRetries ?? getMaxRetries());
    const shouldRetry = Boolean(error.retryable) && currentRetry <= maxRetries;

    if (shouldRetry) {
      const nextRetryAt = new Date(now.getTime() + getRetryDelayMs(currentRetry));
      await scheduled.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'PENDING',
            retryCount: currentRetry,
            nextRetryAt,
            error: error.message,
            updatedAt: now,
          },
          $unset: { lockedAt: '' },
        }
      );
      stats.retriedCount += 1;
      return { status: 'RETRY_SCHEDULED', retryCount: currentRetry, nextRetryAt, error: error.message };
    }

    await scheduled.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'FAILED',
          retryCount: currentRetry,
          error: error.message,
          updatedAt: now,
        },
        $unset: { lockedAt: '', nextRetryAt: '' },
      }
    );

    await recordHistory({
      userId: job.userId,
      scheduledMessageId: job._id,
      recipient: job.recipient,
      message: job.message,
      status: 'FAILED',
      error: error.message,
      sentAt: now,
    });

    stats.failedCount += 1;
    return { status: 'FAILED', error: error.message };
  }
}

async function processDueMessages(options = {}) {
  if (isTickRunning) return [];
  isTickRunning = true;

  const results = [];
  const now = options.now || new Date();

  try {
    stats.lastRunAt = now;
    await recoverStaleLocks(now);

    const maxBatch = options.maxBatch || 25;
    for (let i = 0; i < maxBatch; i++) {
      const job = await claimNextDueMessage(now);
      if (!job) break;

      stats.processedCount += 1;
      const outcome = await executeScheduledJob(job, options);
      results.push({ id: String(job._id), ...outcome });
    }
  } finally {
    isTickRunning = false;
  }

  return results;
}

function startScheduler() {
  if (intervalHandle) return intervalHandle;

  const intervalMs = Number(process.env.SCHEDULER_INTERVAL_MS) || 10000;
  stats.startedAt = new Date();

  // Run an initial sweep soon after boot, then on interval
  setTimeout(() => {
    processDueMessages().catch((err) => {
      console.error('[Scheduler] Initial sweep error:', err.message);
    });
  }, 500);

  intervalHandle = setInterval(() => {
    processDueMessages().catch((err) => {
      console.error('[Scheduler] Tick error:', err.message);
    });
  }, intervalMs);

  console.log(`[Scheduler] Automatic WhatsApp scheduler started (interval: ${intervalMs}ms)`);
  return intervalHandle;
}

function stopScheduler() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}

function getSchedulerStats() {
  return {
    running: Boolean(intervalHandle),
    ...stats,
  };
}

module.exports = {
  startScheduler,
  stopScheduler,
  processDueMessages,
  getSchedulerStats,
};
