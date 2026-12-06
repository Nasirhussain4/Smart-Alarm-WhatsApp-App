const VALID_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const VALID_REPEAT_TYPES = ['once', 'daily', 'weekly'];

function validateEmail(email) {
  if (typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Normalizes a phone number to WhatsApp Cloud API digits-only format (E.164 without '+').
 * If a 10-digit local number is provided without country code, prepends DEFAULT_COUNTRY_CODE (default '91').
 */
function normalizePhone(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }

  let trimmed = rawPhone.trim();
  const hasPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (!hasPlus && digits.length === 10) {
    const defaultCc = (process.env.DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '');
    digits = `${defaultCc}${digits}`;
  }

  if (digits.length < 8 || digits.length > 15) {
    return {
      valid: false,
      error: 'Phone number must contain 8 to 15 digits (include country code, e.g. +919876543210).',
    };
  }

  return {
    valid: true,
    formatted: digits,
    e164: `+${digits}`,
  };
}

function validateRepeatConfig(repeatType = 'once', selectedDays = []) {
  if (!VALID_REPEAT_TYPES.includes(repeatType)) {
    return { valid: false, error: 'repeatType must be once, daily, or weekly.' };
  }

  if (repeatType === 'weekly') {
    if (!Array.isArray(selectedDays) || selectedDays.length === 0) {
      return { valid: false, error: 'Weekly schedule requires at least one weekday.' };
    }
    const invalidDay = selectedDays.find((d) => !VALID_DAYS.includes(d));
    if (invalidDay) {
      return { valid: false, error: `Invalid weekday: ${invalidDay}` };
    }
  }

  return { valid: true };
}

function computeNextOccurrence(currentScheduledAt, repeatType, selectedDays = []) {
  const base = new Date(currentScheduledAt);
  if (isNaN(base.getTime())) return null;

  if (repeatType === 'once') {
    return null;
  }

  const now = new Date();

  if (repeatType === 'daily') {
    const next = new Date(base);
    next.setDate(next.getDate() + 1);
    while (next <= now) {
      next.setDate(next.getDate() + 1);
    }
    return next;
  }

  if (repeatType === 'weekly' && Array.isArray(selectedDays) && selectedDays.length > 0) {
    for (let offset = 1; offset <= 14; offset++) {
      const candidate = new Date(base);
      candidate.setDate(base.getDate() + offset);
      const dayName = VALID_DAYS[candidate.getDay()];
      if (selectedDays.includes(dayName) && candidate > now) {
        return candidate;
      }
    }
  }

  return null;
}

module.exports = {
  VALID_DAYS,
  VALID_REPEAT_TYPES,
  validateEmail,
  normalizePhone,
  validateRepeatConfig,
  computeNextOccurrence,
};
