import { recordLabel } from '../../domain/recordLabels';
import { campusDate } from '../../domain/bookingWindow';
import { dayLabel } from '../../domain/teacherWorkspace';

export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

export const shortTime = (value) => String(value || '').slice(0, 5);

export function dateOnlyLabel(date, options = {}) {
  const value = new Date(`${date}T12:00:00Z`);
  if (!date || Number.isNaN(value.getTime())) return date || 'Unavailable';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...options }).format(value);
}

export function instantLabel(value, timeZone, options = {}) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(date);
}

export function clockLabel(now, timeZone) {
  return instantLabel(now, timeZone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function campusToday(now, timeZone) {
  return campusDate(now, timeZone);
}

export function roomName(room) {
  return room ? recordLabel(room) : 'Room details unavailable';
}

export { dayLabel };
