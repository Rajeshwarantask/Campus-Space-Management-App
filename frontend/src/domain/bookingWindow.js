import { campusLocalToUtc } from './roomAvailability';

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

// Until the deployed RPC policy is verified, preserve the existing frontend's
// normal same-day and priority next-day target limits rather than assuming the horizon field grants access.
export function bookingWindow(now, timeZone, mode = 'normal', policy = {}) {
  const today = campusDate(now, timeZone);
  const configuredDays = mode === 'normal' ? policy.frontend_normal_target_days : policy.frontend_priority_target_days;
  const offset = mode === 'priority' ? 1 : 0;
  const days = Number.isInteger(configuredDays) && configuredDays >= 0 ? configuredDays : 0;
  const first = shiftCampusDate(today, offset);
  return { today, first, last: shiftCampusDate(first, days), policyVerified: false };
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
