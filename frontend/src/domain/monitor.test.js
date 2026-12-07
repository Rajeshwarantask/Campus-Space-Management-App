import { monitorSnapshot } from './monitor';
import { campusLocalToUtc } from './roomAvailability';

const rooms = [{ id: 'a', is_active: true, operational_status: 'available', category: 'classroom' }, { id: 'b', is_active: false, operational_status: 'available', category: 'laboratory' }];
const entries = [{ id: 'e', room_id: 'a', faculty_id: 'f', section_id: 's', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true }];
const bookings = [{ room_id: 'a', status: 'confirmed', starts_at: '2026-10-12T03:30:00Z', ends_at: '2026-10-12T04:30:00Z' }, { room_id: 'b', status: 'cancelled', starts_at: '2026-10-12T03:30:00Z', ends_at: '2026-10-12T04:30:00Z' }, { room_id: 'a', status: 'checked_in', starts_at: '2026-10-12T04:30:00Z', ends_at: '2026-10-12T05:30:00Z' }];
const base = { rooms, entries, bookings, closures: [], completeness: [], termId: 't', start: '09:00:00', end: '11:00:00', startsAt: campusLocalToUtc('2026-10-12', '09:00:00', 'Asia/Kolkata').toISOString(), endsAt: campusLocalToUtc('2026-10-12', '11:00:00', 'Asia/Kolkata').toISOString(), academicReady: true, dateInTerm: true, bookingsReady: true, closuresReady: true, now: new Date('2026-10-12T04:00:00Z') };

test('keeps timetable assignments and reservation lifecycle separate', () => {
  const result = monitorSnapshot(base);
  expect(result.academic).toEqual({ assignments: 1, rooms: 1, faculty: 1, sections: 1, unknown: 1 });
  expect(result.reservations).toEqual({ total: 3, statuses: { confirmed: 1, cancelled: 1, checked_in: 1 }, current: 1, upcoming: 1 });
  expect(result.inventory).toMatchObject({ active: 1, inactive: 1, classrooms: 1, labs: 1, restricted: 1 });
});

test('unknown scopes are not free, even when no assignment is recorded', () => {
  const incomplete = monitorSnapshot({ ...base, entries: [] });
  expect(incomplete.academic.unknown).toBe(2);
  const complete = monitorSnapshot({ ...base, entries: [], completeness: [{ term_id: 't', scope_type: 'institution', status: 'published' }] });
  expect(complete.academic.unknown).toBe(0);
  expect(complete.rooms[0].academic.status).toBe('free');
});

test('source failures are not zero and stale closure records are ignored', () => {
  const result = monitorSnapshot({ ...base, academicReady: false, bookingsReady: false, closuresReady: false, closures: [{ room_id: 'a', starts_at: base.startsAt, ends_at: base.endsAt }] });
  expect(result.academic).toBeNull();
  expect(result.reservations).toBeNull();
  expect(result.closures).toBeNull();
  expect(result.rooms[0].operational.status).toBe('available');
  expect(result.rooms[0].operational.reason).toMatch(/coverage is not independently confirmed/);
});

test('filters room identities and uses half-open interval boundaries', () => {
  const result = monitorSnapshot({ ...base, rooms: [rooms[0]], end: '10:00:00', endsAt: '2026-10-12T04:30:00Z' });
  expect(result.academic.assignments).toBe(1);
  expect(result.reservations.total).toBe(1);
  expect(result.reservations.upcoming).toBe(0);
  expect(result.inventory.labs).toBe(0);
});

test('out-of-term dates do not create academic availability', () => {
  const result = monitorSnapshot({ ...base, dateInTerm: false });
  expect(result.academic).toBeNull();
  expect(result.rooms[0].academic.status).toBe('unknown');
});
