const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function resolvePeriodRange(periods, startNumber, endNumber) {
  const start = periods.find((period) => Number(period.period_number) === Number(startNumber));
  const end = periods.find((period) => Number(period.period_number) === Number(endNumber));
  if (!start || !end || Number(startNumber) > Number(endNumber)) return null;
  const startMatch = String(start.starts_at || '').match(TIME_PATTERN);
  const endMatch = String(end.ends_at || '').match(TIME_PATTERN);
  if (!startMatch || !endMatch) return null;
  const startMinutes = Number(startMatch[1]) * 60 + Number(startMatch[2]);
  const endMinutes = Number(endMatch[1]) * 60 + Number(endMatch[2]);
  const startSeconds = Number(startMatch[3] || 0);
  const endSeconds = Number(endMatch[3] || 0);
  if (endMinutes * 60 + endSeconds <= startMinutes * 60 + startSeconds) return null;
  return { start: `${startMatch[1]}:${startMatch[2]}:${String(startSeconds).padStart(2, '0')}`, end: `${endMatch[1]}:${endMatch[2]}:${String(endSeconds).padStart(2, '0')}`, startPeriod: Number(startNumber), endPeriod: Number(endNumber) };
}

export function timeRangesOverlap(requestStart, requestEnd, assignmentStart, assignmentEnd) {
  const toSeconds = (value, allowEndOfDay = false) => {
    const match = String(value || '').match(TIME_PATTERN);
    if (!match || Number(match[2]) >= 60 || Number(match[3] || 0) >= 60) return null;
    if (allowEndOfDay && Number(match[1]) === 24 && Number(match[2]) === 0 && Number(match[3] || 0) === 0) return 24 * 3600;
    return Number(match[1]) < 24 ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0) : null;
  };
  const start = toSeconds(requestStart);
  const end = toSeconds(requestEnd, true);
  const assignmentFrom = toSeconds(assignmentStart);
  const assignmentTo = toSeconds(assignmentEnd, true);
  return start !== null && end !== null && assignmentFrom !== null && assignmentTo !== null && start < assignmentTo && end > assignmentFrom;
}

export function academicRoomStatus(roomId, start, end, entries, completenessStatus) {
  const assignments = entries.filter((entry) => entry.room_id === roomId && entry.is_active !== false && timeRangesOverlap(start, end, entry.starts_at, entry.ends_at));
  if (assignments.length) return { status: 'occupied', assignments };
  return { status: ['complete', 'published'].includes(completenessStatus) ? 'available' : 'unknown', assignments: [] };
}

export function campusLocalToUtc(date, time, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TIME_PATTERN.test(time)) return null;
  const [hour, minute, second = '0'] = time.split(':').map(Number);
  if (hour > 24 || minute > 59 || second > 59 || (hour === 24 && (minute !== 0 || second !== 0))) return null;
  const baseDate = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  if (Number.isNaN(baseDate) || new Date(baseDate).toISOString().slice(0, 10) !== date) return null;
  const targetDate = hour === 24 ? new Date(baseDate + 86400000) : new Date(baseDate);
  const wanted = Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate(), hour === 24 ? 0 : hour, minute, second);
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    let candidate = wanted;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const parts = formatter.formatToParts(new Date(candidate)).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
      const viewed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
      if (viewed === wanted) return new Date(candidate);
      candidate += wanted - viewed;
    }
    return null;
  } catch {
    return null;
  }
}
