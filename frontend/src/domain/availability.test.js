import { academicAvailability, personPeriodAvailability, resourceAvailability } from './availability';
import { resolvePeriodRange } from './roomAvailability';

const scope = (type, status, section_id) => ({ term_id: 't', scope_type: type, status, section_id });
const base = { identity: 'r', kind: 'room', start: '09:00:00', end: '11:00:00', entries: [], completeness: [scope('institution', 'complete')], termId: 't' };
const assignment = { room_id: 'r', faculty_id: 'f', section_id: 's', starts_at: '10:00:00', ends_at: '10:30:00' };

test('uses half-open actual intervals, including the middle of a multi-period range', () => {
  expect(academicAvailability({ ...base, entries: [assignment] }).status).toBe('occupied');
  expect(academicAvailability({ ...base, end: '10:00:00', entries: [assignment] }).status).toBe('free');
  expect(resolvePeriodRange([{ period_number: 1, starts_at: '09:00', ends_at: '09:40' }, { period_number: 2, starts_at: '10:10', ends_at: '10:50' }], 1, 2)).toMatchObject({ start: '09:00:00', end: '10:50:00' });
});

test.each(['complete', 'published'])('%s institution scope supports free', (status) => {
  expect(academicAvailability({ ...base, completeness: [scope('institution', status)] }).status).toBe('free');
});

test.each([undefined, 'not_configured', 'in_progress'])('%s cannot establish free', (status) => {
  expect(academicAvailability({ ...base, completeness: status ? [scope('institution', status)] : [] }).status).toBe('unknown');
});

test('invalid assignment intervals cannot establish a free period', () => {
  expect(academicAvailability({ ...base, entries: [{ room_id: 'r', starts_at: 'bad', ends_at: '10:00:00' }] }).status).toBe('unknown');
});

test('section and institutional scopes and identities do not substitute for one another', () => {
  const completeness = [scope('section', 'complete', 's')];
  expect(academicAvailability({ ...base, completeness }).status).toBe('unknown');
  expect(academicAvailability({ ...base, kind: 'section', identity: 's', completeness }).status).toBe('free');
  expect(academicAvailability({ ...base, kind: 'section', identity: 'other', completeness }).status).toBe('unknown');
  expect(personPeriodAvailability({ kind: 'faculty', identity: 'f', periods: [{ starts_at: '10:00', ends_at: '10:30' }], entries: [assignment], completeness: [scope('institution', 'complete')], termId: 't' })[0].status).toBe('occupied');
});

test('preserves independent reservation, academic and operational dimensions', () => {
  const result = resourceAvailability({ room: { id: 'r', is_active: true, operational_status: 'maintenance' }, start: base.start, end: base.end, entries: [], completeness: base.completeness, termId: 't', reservationResult: { availability_status: 'available' } });
  expect(result.academic.status).toBe('free');
  expect(result.reservation.status).toBe('free');
  expect(result.operational.status).toBe('operationally_unavailable');
  expect(result.status).toBe('operationally_unavailable');
  expect(result.contradictions).toHaveLength(1);
});

test('does not derive free after errors or from inaccessible reservation data', () => {
  const args = { room: { id: 'r', is_active: true, operational_status: 'available' }, start: base.start, end: base.end, entries: [], completeness: base.completeness, termId: 't' };
  expect(resourceAvailability({ ...args, reservationError: true }).status).toBe('unknown');
  expect(resourceAvailability({ ...args, dataReady: false, reservationResult: { availability_status: 'available' } }).status).toBe('unknown');
  expect(resourceAvailability({ ...args, reservationResult: { availability_status: 'unavailable', reason: 'room_closed' } }).reservation.status).toBe('unknown');
});

test('missing operational status remains unknown', () => {
  const result = resourceAvailability({ room: { id: 'r', is_active: true }, start: base.start, end: base.end, entries: [], completeness: base.completeness, termId: 't', reservationResult: { availability_status: 'available' } });
  expect(result.operational.status).toBe('unknown');
  expect(result.status).toBe('unknown');
});

test('identifies known reservations independently from teaching', () => {
  const result = resourceAvailability({ room: { id: 'r', is_active: true, operational_status: 'available' }, start: base.start, end: base.end, entries: [], completeness: base.completeness, termId: 't', startsAt: '2026-01-01T09:00:00Z', endsAt: '2026-01-01T10:00:00Z', reservations: [{ room_id: 'r', status: 'confirmed', starts_at: '2026-01-01T09:30:00Z', ends_at: '2026-01-01T10:30:00Z' }] });
  expect(result.academic.status).toBe('free');
  expect(result.reservation.status).toBe('occupied');
  expect(result.status).toBe('occupied');
});
