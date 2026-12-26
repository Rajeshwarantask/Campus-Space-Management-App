import { bookingInterval, bookingWindow, campusDate, dateInBookingWindow, nextOperatingDate, safeTimeZone, shiftCampusDate, weekdayForDate } from './bookingWindow';

test('campus dates roll at campus midnight rather than UTC midnight', () => {
  const before = new Date('2026-04-01T18:29:59Z');
  const after = new Date('2026-04-01T18:30:00Z');
  expect(campusDate(before, 'Asia/Kolkata')).toBe('2026-04-01');
  expect(campusDate(after, 'Asia/Kolkata')).toBe('2026-04-02');
  expect(bookingWindow(after, 'Asia/Kolkata').first).toBe('2026-04-02');
  expect(bookingWindow(after, 'Asia/Kolkata', 'priority').first).toBe('2026-04-03');
});

test('uses conservative target dates until the policy is verified', () => {
  const window = bookingWindow(new Date('2026-01-31T12:00:00Z'), 'UTC');
  expect(window.first).toBe('2026-01-31');
  expect(window.last).toBe('2026-01-31');
  expect(dateInBookingWindow('2026-02-01', window)).toBe(false);
  expect(shiftCampusDate(window.today, 1)).toBe('2026-02-01');
  expect(bookingWindow(new Date('2026-01-31T12:00:00Z'), 'UTC', 'normal', { frontend_normal_target_days: 2 }).last).toBe('2026-02-02');
});

test('rejects reversed, malformed and elapsed intervals', () => {
  const now = new Date('2026-01-31T09:00:00Z');
  expect(bookingInterval('2026-01-31', '10:00', '09:00', 'UTC', now).error).toMatch(/end must follow/);
  expect(bookingInterval('2026-01-31', '25:00', '26:00', 'UTC', now).error).toBeTruthy();
  expect(bookingInterval('2026-01-31', '08:00', '10:00', 'UTC', now).error).toMatch(/future/);
  expect(bookingInterval('2026-01-31', '10:15', '11:05', 'UTC', now).startsAt.toISOString()).toBe('2026-01-31T10:15:00.000Z');
});

test('resolves ISO weekdays with Sunday as 7 and skips non-operating days', () => {
  expect(weekdayForDate('2026-04-05')).toBe(7);
  expect(weekdayForDate('2026-04-06')).toBe(1);
  expect(nextOperatingDate('2026-04-04', [1, 2, 3, 4, 5])).toBe('2026-04-06');
  expect(nextOperatingDate('2026-04-06', [1, 2, 3, 4, 5])).toBe('2026-04-06');
  expect(safeTimeZone('not/a-zone')).toBe('Asia/Kolkata');
  expect(safeTimeZone('UTC')).toBe('UTC');
});
