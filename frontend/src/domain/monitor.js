import { createAvailabilityIndex, resourceAvailability } from './availability';
import { isActiveReservation, intervalOverlaps } from './timetable';
import { timeRangesOverlap } from './roomAvailability';

export function monitorSnapshot({ rooms = [], entries = [], bookings = [], closures = [], completeness = [], termId, start, end, startsAt, endsAt, reservationStatus = 'all', academicReady, dateInTerm, bookingsReady, closuresReady, now = new Date() }) {
  const ids = new Set(rooms.map((room) => room.id));
  const scopedEntries = academicReady && dateInTerm && start && end
    ? entries.filter((entry) => entry.is_active !== false && ids.has(entry.room_id) && timeRangesOverlap(start, end, entry.starts_at, entry.ends_at)) : null;
  const index = createAvailabilityIndex({ entries, closures: closuresReady ? closures : [] });
  const roomSignals = rooms.map((room) => ({ room, ...resourceAvailability({ room, start, end, entries, completeness, termId, dataReady: academicReady, dateInTerm, closures: closuresReady ? closures : [], startsAt, endsAt, index }) }));
  const selectedBookings = bookingsReady && startsAt && endsAt ? bookings.filter((booking) => ids.has(booking.room_id) && (reservationStatus === 'all' || booking.status === reservationStatus) && intervalOverlaps(startsAt, endsAt, booking.starts_at, booking.ends_at)) : null;
  const visibleClosures = closuresReady && startsAt && endsAt ? closures.filter((closure) => ids.has(closure.room_id) && intervalOverlaps(startsAt, endsAt, closure.starts_at, closure.ends_at)) : null;
  const unique = (items, key) => new Set(items.map((item) => item[key]).filter(Boolean)).size;
  const counts = selectedBookings && selectedBookings.reduce((result, booking) => ({ ...result, [booking.status || 'unknown']: (result[booking.status || 'unknown'] || 0) + 1 }), {});
  const current = selectedBookings?.filter((booking) => isActiveReservation(booking) && new Date(booking.starts_at) <= now && new Date(booking.ends_at) > now).length;
  const upcoming = selectedBookings?.filter((booking) => isActiveReservation(booking) && new Date(booking.starts_at) > now).length;
  return {
    rooms: roomSignals,
    inventory: { active: rooms.filter((room) => room.is_active === true).length, inactive: rooms.filter((room) => room.is_active === false).length, unknown: rooms.filter((room) => room.is_active == null).length, classrooms: rooms.filter((room) => room.category === 'classroom').length, labs: rooms.filter((room) => room.category === 'laboratory').length, seminarHalls: rooms.filter((room) => room.category === 'seminar_hall').length, unclassified: rooms.filter((room) => !room.category).length, other: rooms.filter((room) => room.category && !['classroom', 'laboratory', 'seminar_hall'].includes(room.category)).length, restricted: roomSignals.filter((row) => row.operational.status === 'operationally_unavailable').length },
    academic: scopedEntries && { assignments: scopedEntries.length, rooms: unique(scopedEntries, 'room_id'), faculty: unique(scopedEntries, 'faculty_id'), sections: unique(scopedEntries, 'section_id'), unknown: roomSignals.filter((row) => row.academic.status === 'unknown').length },
    reservations: selectedBookings && { total: selectedBookings.length, statuses: counts, current, upcoming },
    closures: visibleClosures && visibleClosures.length,
  };
}
