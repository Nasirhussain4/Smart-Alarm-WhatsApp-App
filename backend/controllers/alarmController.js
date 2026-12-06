const { getCollection, parseId } = require('../config/database');
const {
  normalizePhone,
  validateRepeatConfig,
  computeNextOccurrence,
} = require('../utils/validation');

function serializeAlarm(alarm) {
  return {
    id: String(alarm._id),
    clientId: alarm.clientId || null,
    userId: alarm.userId,
    phone: alarm.phone,
    recipientFormatted: alarm.recipientFormatted,
    message: alarm.message,
    date: alarm.date,
    time: alarm.time,
    scheduledAt: alarm.scheduledAt instanceof Date ? alarm.scheduledAt.toISOString() : alarm.scheduledAt,
    repeatType: alarm.repeatType,
    selectedDays: alarm.selectedDays || [],
    active: Boolean(alarm.active),
    autoSendWhatsApp: Boolean(alarm.autoSendWhatsApp),
    consentConfirmed: Boolean(alarm.consentConfirmed),
    templateName: alarm.templateName || null,
    createdAt: alarm.createdAt,
    updatedAt: alarm.updatedAt,
  };
}

function getNextActiveSendTime(scheduledAt, repeatType, selectedDays) {
  const target = new Date(scheduledAt);
  if (isNaN(target.getTime())) return null;
  if (target > new Date()) return target;
  if (repeatType === 'daily' || repeatType === 'weekly') {
    return computeNextOccurrence(target, repeatType, selectedDays);
  }
  return null;
}

async function syncLinkedScheduledMessage(alarm) {
  const scheduled = getCollection('ScheduledMessages');
  const alarmId = String(alarm._id);
  const now = new Date();

  // Cancel any existing pending linked message before recreating/updating
  const existingPending = await scheduled.findOne({
    userId: alarm.userId,
    alarmId,
    status: 'PENDING',
  });

  if (!alarm.active || !alarm.autoSendWhatsApp) {
    if (existingPending) {
      await scheduled.updateOne(
        { _id: existingPending._id },
        { $set: { status: 'CANCELLED', updatedAt: now } }
      );
    }
    return null;
  }

  const nextSendAt = getNextActiveSendTime(
    alarm.scheduledAt,
    alarm.repeatType,
    alarm.selectedDays
  );

  if (!nextSendAt) {
    if (existingPending) {
      await scheduled.updateOne(
        { _id: existingPending._id },
        { $set: { status: 'CANCELLED', updatedAt: now } }
      );
    }
    return null;
  }

  const msgFields = {
    recipient: alarm.recipientFormatted,
    message: alarm.message,
    templateName: alarm.templateName || null,
    scheduledAt: nextSendAt,
    repeatType: alarm.repeatType,
    selectedDays: alarm.selectedDays || [],
    consentConfirmed: Boolean(alarm.consentConfirmed),
    updatedAt: now,
  };

  if (existingPending) {
    await scheduled.updateOne(
      { _id: existingPending._id },
      { $set: msgFields }
    );
    return { ...existingPending, ...msgFields };
  }

  const doc = {
    userId: alarm.userId,
    alarmId,
    ...msgFields,
    templateLanguage: 'en_US',
    templateParameters: [],
    status: 'PENDING',
    retryCount: 0,
    maxRetries: Number(process.env.MAX_MESSAGE_RETRIES) || 3,
    metaMessageId: null,
    error: null,
    createdAt: now,
  };

  const result = await scheduled.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

async function getAlarms(req, res, next) {
  try {
    const alarms = getCollection('Alarms');
    const items = await alarms
      .find({ userId: req.user.userId })
      .sort({ createdAt: -1 })
      .toArray();

    return res.json({
      success: true,
      alarms: items.map(serializeAlarm),
    });
  } catch (error) {
    return next(error);
  }
}

async function createAlarm(req, res, next) {
  try {
    const {
      clientId = null,
      phone,
      message,
      date,
      time,
      scheduledAt,
      repeatType = 'once',
      selectedDays = [],
      active = true,
      autoSendWhatsApp = false,
      consentConfirmed = false,
      templateName = null,
    } = req.body || {};

    const phoneResult = normalizePhone(phone);
    if (!phoneResult.valid) {
      return res.status(400).json({ success: false, error: phoneResult.error });
    }

    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, error: 'Alarm message is required.' });
    }

    const repeatCheck = validateRepeatConfig(repeatType, selectedDays);
    if (!repeatCheck.valid) {
      return res.status(400).json({ success: false, error: repeatCheck.error });
    }

    const parsedDate = new Date(scheduledAt);
    if (!scheduledAt || isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, error: 'A valid scheduledAt date/time is required.' });
    }

    if (autoSendWhatsApp && !consentConfirmed) {
      return res.status(400).json({
        success: false,
        error: 'Recipient consent confirmation is required to schedule automated WhatsApp messages.',
      });
    }

    const now = new Date();
    const doc = {
      userId: req.user.userId,
      clientId,
      phone: phone.trim(),
      recipientFormatted: phoneResult.formatted,
      message: String(message).trim(),
      date: date || parsedDate.toDateString(),
      time: time || parsedDate.toLocaleTimeString(),
      scheduledAt: parsedDate,
      repeatType,
      selectedDays: repeatType === 'weekly' ? selectedDays : [],
      active: Boolean(active),
      autoSendWhatsApp: Boolean(autoSendWhatsApp),
      consentConfirmed: Boolean(consentConfirmed),
      templateName: templateName ? String(templateName).trim() : null,
      createdAt: now,
      updatedAt: now,
    };

    const alarms = getCollection('Alarms');
    const result = await alarms.insertOne(doc);
    const created = { ...doc, _id: result.insertedId };

    const linkedMessage = await syncLinkedScheduledMessage(created);

    return res.status(201).json({
      success: true,
      alarm: serializeAlarm(created),
      scheduledMessageId: linkedMessage ? String(linkedMessage._id) : null,
    });
  } catch (error) {
    return next(error);
  }
}

async function updateAlarm(req, res, next) {
  try {
    const alarms = getCollection('Alarms');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await alarms.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Alarm not found.' });
    }

    const body = req.body || {};
    const phoneInput = body.phone !== undefined ? body.phone : existing.phone;
    const phoneResult = normalizePhone(phoneInput);
    if (!phoneResult.valid) {
      return res.status(400).json({ success: false, error: phoneResult.error });
    }

    const repeatType = body.repeatType ?? existing.repeatType;
    const selectedDays = body.selectedDays ?? existing.selectedDays;
    const repeatCheck = validateRepeatConfig(repeatType, selectedDays);
    if (!repeatCheck.valid) {
      return res.status(400).json({ success: false, error: repeatCheck.error });
    }

    const scheduledAtRaw = body.scheduledAt ?? existing.scheduledAt;
    const parsedDate = new Date(scheduledAtRaw);
    if (isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, error: 'Invalid scheduledAt value.' });
    }

    const autoSendWhatsApp =
      body.autoSendWhatsApp !== undefined
        ? Boolean(body.autoSendWhatsApp)
        : Boolean(existing.autoSendWhatsApp);
    const consentConfirmed =
      body.consentConfirmed !== undefined
        ? Boolean(body.consentConfirmed)
        : Boolean(existing.consentConfirmed);

    if (autoSendWhatsApp && !consentConfirmed) {
      return res.status(400).json({
        success: false,
        error: 'Recipient consent confirmation is required to schedule automated WhatsApp messages.',
      });
    }

    const messageText = body.message !== undefined ? String(body.message).trim() : existing.message;
    if (!messageText) {
      return res.status(400).json({ success: false, error: 'Alarm message cannot be empty.' });
    }

    const updates = {
      phone: String(phoneInput).trim(),
      recipientFormatted: phoneResult.formatted,
      message: messageText,
      date: body.date ?? parsedDate.toDateString(),
      time: body.time ?? parsedDate.toLocaleTimeString(),
      scheduledAt: parsedDate,
      repeatType,
      selectedDays: repeatType === 'weekly' ? selectedDays : [],
      active: body.active !== undefined ? Boolean(body.active) : existing.active,
      autoSendWhatsApp,
      consentConfirmed,
      templateName:
        body.templateName !== undefined
          ? body.templateName
            ? String(body.templateName).trim()
            : null
          : existing.templateName,
      updatedAt: new Date(),
    };

    await alarms.updateOne(filter, { $set: updates });
    const updated = { ...existing, ...updates };
    await syncLinkedScheduledMessage(updated);

    return res.json({
      success: true,
      alarm: serializeAlarm(updated),
    });
  } catch (error) {
    return next(error);
  }
}

async function toggleAlarm(req, res, next) {
  try {
    const alarms = getCollection('Alarms');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await alarms.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Alarm not found.' });
    }

    const nextActive =
      req.body?.active !== undefined ? Boolean(req.body.active) : !existing.active;

    await alarms.updateOne(filter, {
      $set: { active: nextActive, updatedAt: new Date() },
    });

    const updated = { ...existing, active: nextActive };
    await syncLinkedScheduledMessage(updated);

    return res.json({
      success: true,
      alarm: serializeAlarm(updated),
    });
  } catch (error) {
    return next(error);
  }
}

async function deleteAlarm(req, res, next) {
  try {
    const alarms = getCollection('Alarms');
    const filter = { _id: parseId(req.params.id), userId: req.user.userId };
    const existing = await alarms.findOne(filter);

    if (!existing) {
      return res.status(404).json({ success: false, error: 'Alarm not found.' });
    }

    await alarms.deleteOne(filter);

    // Cancel any pending linked scheduled messages
    const scheduled = getCollection('ScheduledMessages');
    await scheduled.updateOne(
      { userId: req.user.userId, alarmId: String(existing._id), status: 'PENDING' },
      { $set: { status: 'CANCELLED', updatedAt: new Date() } }
    );

    return res.json({
      success: true,
      message: 'Alarm deleted successfully.',
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAlarms,
  createAlarm,
  updateAlarm,
  toggleAlarm,
  deleteAlarm,
};
