import { timeRangesOverlap } from './roomAvailability';
import { intervalOverlaps, isActiveReservation, isCompleteTimetableScope } from './timetable';

const pushTo = (map, key, item) => {
  if (!key) return;
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
};

// Builds the lookup structures once so room, faculty and section checks reuse them instead of
// rescanning the entire timetable, booking list and closure list for every room or period.
export function createAvailabilityIndex({ entries = [], reservations = [], closures = [] } = {}) {
  const rooms = new Map();
  const faculty = new Map();
  const sections = new Map();
  const reservationRooms = new Map();
  const closureRooms = new Map();
  (entries || []).forEach((entry) => {
    pushTo(rooms, entry.room_id, entry);
    pushTo(faculty, entry.faculty_id, entry);
    pushTo(sections, entry.section_id || entry.section, entry);
  });
  (reservations || []).forEach((item) => pushTo(reservationRooms, item.room_id, item));
  (closures || []).forEach((item) => pushTo(closureRooms, item.room_id, item));
  return {
    entriesFor: (kind, identity) => {
      if (kind === 'room') return rooms.get(identity) || [];
      if (kind === 'faculty') return faculty.get(identity) || [];
      if (kind === 'section') return sections.get(identity) || [];
      return [];
    },
    reservationsFor: (roomId) => reservationRooms.get(roomId) || [],
    closuresFor: (roomId) => closureRooms.get(roomId) || [],
  };
}

export function academicAvailability({ identity, kind, start, end, entries = [], completeness = [], termId, dataReady = true, dateInTerm = true, index }) {
  const scopeType = kind === 'section' ? 'section' : 'institution';
  const scope = completeness.find((item) => item.term_id === termId && item.scope_type === scopeType && (scopeType !== 'section' || item.section_id === identity));
  const field = { room: 'room_id', faculty: 'faculty_id', section: 'section_id' }[kind];
  if (!dataReady || !dateInTerm || !field || !identity || !start || !end || !timeRangesOverlap(start, end, start, end)) {
    return { status: 'unknown', assignments: [], reason: 'Timetable data or interval is unavailable.' };
  }
  const identityEntries = index ? index.entriesFor(kind, identity) : entries.filter((entry) => entry[field] === identity);
  const relevant = identityEntries.filter((entry) => entry.is_active !== false);
  const assignments = relevant.filter((entry) => timeRangesOverlap(start, end, entry.starts_at, entry.ends_at));
  if (assignments.length) return { status: 'occupied', assignments, reason: 'An academic assignment overlaps this interval.' };
  if (relevant.some((entry) => !timeRangesOverlap(entry.starts_at, entry.ends_at, entry.starts_at, entry.ends_at))) return { status: 'unknown', assignments, reason: 'An assignment has an invalid interval.' };
  if (isCompleteTimetableScope(scope?.status)) return { status: 'free', assignments, reason: 'No conflicting assignment in the complete timetable scope.' };
  return { status: 'unknown', assignments, reason: 'The matching timetable scope is not complete.', scopeStatus: scope?.status || 'missing' };
}

export function resourceAvailability({ room, start, end, entries, completeness, termId, dataReady = true, dateInTerm = true, reservationResult, reservationError = false, reservations, reservationsComplete = false, startsAt, endsAt, closures, closuresComplete = false, index }) {
  const academic = academicAvailability({ identity: room?.id, kind: 'room', start, end, entries, completeness, termId, dataReady, dateInTerm, index });
  const roomClosures = index ? index.closuresFor(room?.id) : (closures || []).filter((item) => item.room_id === room?.id);
  const matchingClosures = roomClosures.filter((item) => startsAt && endsAt && intervalOverlaps(startsAt, endsAt, item.starts_at, item.ends_at));
  const snapshot = !reservationError && reservationResult?.availability_status;
  const operational = room && (snapshot === 'closed' || room.is_active === false || (room.operational_status && room.operational_status !== 'available') || matchingClosures.length)
    ? { status: 'operationally_unavailable', closures: matchingClosures, reason: matchingClosures.length ? 'A closure overlaps this interval.' : 'The room is operationally unavailable.' }
    : !room || room.is_active == null || !room.operational_status
      ? { status: 'unknown', closures: [], reason: 'Room operational status is not available.' }
      : { status: 'available', closures: [], reason: closuresComplete ? 'No operational restriction found.' : 'Room status permits use; closure coverage is not independently confirmed.' };
  const roomReservations = index ? index.reservationsFor(room?.id) : (reservations || []).filter((item) => item.room_id === room?.id);
  const conflicts = roomReservations.filter((item) => isActiveReservation(item) && startsAt && endsAt && intervalOverlaps(startsAt, endsAt, item.starts_at, item.ends_at));
  let reservation = { status: 'unknown', conflicts, reason: 'Reservation availability is not established.' };
  if (snapshot === 'occupied') reservation = { status: 'occupied', conflicts, reason: 'A scheduled class or confirmed reservation overlaps this interval.' };
  else if (snapshot === 'protected') reservation = { status: 'protected', conflicts, reason: 'Protected priority allocation.' };
  else if (conflicts.length) reservation = { status: 'occupied', conflicts, reason: 'An active reservation overlaps this interval.' };
  else if (!reservationError && reservationResult?.availability_status === 'available') reservation = { status: 'free', conflicts, reason: 'The reservation search found no blocking restriction.' };
  else if (!reservationError && reservationResult) reservation = { status: 'unknown', conflicts, reason: reservationResult.reason || 'Reservation search did not establish availability.', result: reservationResult };
  else if (!reservationError && reservationsComplete) reservation = { status: 'free', conflicts, reason: 'No active reservation overlaps this interval.' };
  const status = operational.status === 'operationally_unavailable' ? 'operationally_unavailable'
    : academic.status === 'occupied' || reservation.status === 'occupied' ? 'occupied'
      : academic.status === 'free' && reservation.status === 'free' && operational.status === 'available' ? 'free' : 'unknown';
  const contradictions = [];
  if (reservationResult?.availability_status === 'available' && (academic.status === 'occupied' || operational.status === 'operationally_unavailable' || conflicts.length)) contradictions.push('Reservation search permits this interval despite other conflicting evidence.');
  return { status, academic, reservation, operational, contradictions, suitable: status === 'free' };
}

export function personPeriodAvailability({ kind, identity, periods, entries, completeness, termId, dataReady = true, dateInTerm = true, index }) {
  const source = index || createAvailabilityIndex({ entries });
  return periods.map((period) => {
    const academic = academicAvailability({ kind, identity, start: period.starts_at, end: period.ends_at, entries, completeness, termId, dataReady, dateInTerm, index: source });
    return { period, ...academic, entry: academic.assignments[0] || null };
  });
}
