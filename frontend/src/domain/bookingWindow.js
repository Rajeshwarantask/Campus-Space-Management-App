import { campusLocalToUtc } from './roomAvailability';

export const DEFAULT_CAMPUS_TIMEZONE = 'Asia/Kolkata';

export const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());

export const safeTimeZone = (value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value || DEFAULT_CAMPUS_TIMEZONE });
    return value || DEFAULT_CAMPUS_TIMEZONE;
  } catch {
    return DEFAULT_CAMPUS_TIMEZONE;
  }
};

export const campusParts = (value, timeZone) => new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
}).formatToParts(value).reduce((acc, item) => ({ ...acc, [item.type]: item.value }), {});

export function campusDate(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function shiftCampusDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function weekdayForDate(date) {
  return new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
}

export function nextOperatingDate(date, operatingDays = []) {
  let candidate = date;
  for (let index = 0; index < 8; index += 1) {
    if (operatingDays.includes(weekdayForDate(candidate))) return candidate;
    candidate = shiftCampusDate(candidate, 1);
  }
  return date;
}

const minutesFor = (time = '00:00:00') => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

// Ordinary reservations are accepted for any future campus-local date inside the configured
// booking horizon (booking_policies.normal_horizon_days); priority reservations stay next-day only.
export function bookingWindow(now, timeZone, mode = 'normal', policy = {}) {
  const today = campusDate(now, timeZone);
  const horizonDays = mode === 'normal' ? policy.normal_horizon_days : policy.frontend_priority_target_days;
  const configuredDays = mode === 'normal'
    ? (Number.isInteger(horizonDays) && horizonDays >= 0 ? horizonDays : policy.frontend_normal_target_days)
    : policy.frontend_priority_target_days;
  const offset = mode === 'priority' ? 1 : 0;
  const days = Number.isInteger(configuredDays) && configuredDays >= 0 ? configuredDays : 0;
  const first = shiftCampusDate(today, offset);
  return { today, first, last: shiftCampusDate(first, days), policyVerified: Number.isInteger(horizonDays) };
}

export function dateInBookingWindow(date, window) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') && date >= window.first && date <= window.last;
}

export function bookingInterval(date, start, end, timeZone, now = new Date()) {
  const startsAt = campusLocalToUtc(date, start, timeZone);
  const endsAt = campusLocalToUtc(date, end, timeZone);
  if (!startsAt || !endsAt || endsAt <= startsAt) return { error: 'Choose a valid start and end time; the end must follow the start.' };
  if (startsAt <= now) return { error: 'Choose a start time in the future.' };
  return { startsAt, endsAt, error: '' };
}

export function getBookingWindowStatus(mode, now, timeZone = DEFAULT_CAMPUS_TIMEZONE, selectedDate, policy = {}) {
  const local = campusParts(now, safeTimeZone(timeZone));
  const today = `${local.year}-${local.month}-${local.day}`;
  const currentMinutes = Number(local.hour) * 60 + Number(local.minute);
  const selected = selectedDate || today;
  const operatingDays = policy.operating_days || [1, 2, 3, 4, 5];
  const open = mode === 'normal' ? minutesFor(policy.normal_submission_open_time || '09:00') : 9 * 60;
  const close = mode === 'normal' ? minutesFor(policy.normal_submission_close_time || '14:00') : 16 * 60;
  const requestedWindowDate = mode === 'normal' ? selected : shiftCampusDate(selected, -1);
  const validTarget = operatingDays.includes(weekdayForDate(selected));
  const activeDate = mode === 'normal' ? nextOperatingDate(today, operatingDays) : requestedWindowDate;
  const isActiveDate = requestedWindowDate === today && validTarget;
  let status = 'CLOSED';
  if (isActiveDate && currentMinutes < open) status = 'NOT OPEN';
  if (isActiveDate && currentMinutes >= open && currentMinutes < close) status = 'OPEN';
  let nextOpenDate = activeDate;
  if (status === 'CLOSED' || !isActiveDate) {
    nextOpenDate = mode === 'normal'
      ? nextOperatingDate(currentMinutes >= close && operatingDays.includes(weekdayForDate(today)) ? shiftCampusDate(today, 1) : today, operatingDays)
      : nextOperatingDate(shiftCampusDate(today, 1), operatingDays);
    if (mode === 'priority' && selected !== shiftCampusDate(nextOpenDate, 1)) nextOpenDate = shiftCampusDate(selected, -1);
  }
  const transition = (status === 'NOT OPEN' || (status === 'CLOSED' && nextOpenDate >= today))
    ? campusLocalToUtc(nextOpenDate, `${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')}`, safeTimeZone(timeZone))
    : null;
  const countdownMs = transition && transition > now ? transition.getTime() - now.getTime() : null;
  const zoneLabel = safeTimeZone(timeZone) === 'Asia/Kolkata' ? 'IST' : safeTimeZone(timeZone);
  const openingLabel = nextOpenDate === today
    ? 'today'
    : new Intl.DateTimeFormat('en-US', { timeZone: safeTimeZone(timeZone), weekday: 'long' }).format(transition || now);
  const openLabel = `${String(Math.floor(open / 60)).padStart(2, '0')}:${String(open % 60).padStart(2, '0')}`;
  const closeLabel = `${String(Math.floor(close / 60)).padStart(2, '0')}:${String(close % 60).padStart(2, '0')}`;
  const message = status === 'OPEN' ? `Closes at ${closeLabel} ${zoneLabel}`
    : status === 'NOT OPEN' ? `Opens ${openingLabel} at ${openLabel} ${zoneLabel}`
      : mode === 'priority' ? 'Priority reservations are closed for this booking day.'
        : `Next opening ${openingLabel} at ${openLabel} ${zoneLabel}`;
  return { status, today, selected, isTargetDay: isActiveDate, countdownMs, message, zoneLabel, open, close, nextOpenDate };
}
