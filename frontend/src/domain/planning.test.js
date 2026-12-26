import { alternativePeriods, evaluatePlan, planningHandoff, validatePlan } from './planning';

const term = { id: 't', starts_on: '2026-01-01', ends_on: '2026-12-31' };
const periods = [{ id: 'p1', term_id: 't', is_active: true, period_number: 1, starts_at: '09:00:00', ends_at: '10:00:00' }, { id: 'p2', term_id: 't', is_active: true, period_number: 2, starts_at: '10:15:00', ends_at: '11:15:00' }];
const room = { id: 'r', code: 'A', category: 'classroom', building: 'North', capacity: 30, equipment: ['projector'], is_active: true, operational_status: 'available' };
const request = { date: '2026-03-02', category: 'classroom', timeMode: 'period', startPeriod: '1', endPeriod: '1', count: '1', capacity: '', equipment: '', building: '', facultyId: '', sectionId: '' };
const completeness = [{ term_id: 't', scope_type: 'institution', status: 'complete' }, { term_id: 't', scope_type: 'section', section_id: 's', status: 'complete' }];
const interval = { start: '09:00:00', end: '10:00:00', startsAt: '2026-03-02T09:00:00.000Z', endsAt: '2026-03-02T10:00:00.000Z' };
const args = { request, term, interval, rooms: [room], entries: [], completeness, reservations: [], closures: [], reservationRows: [{ room_id: 'r', availability_status: 'available' }] };

test('validates date, category, quantity, capacity and interval', () => {
  expect(validatePlan(request, [term], periods, 'UTC').errors).toEqual([]);
  expect(validatePlan({ ...request, date: '2027-01-01', category: 'other', count: '0', capacity: '-1' }, [term], periods, 'UTC').errors.length).toBeGreaterThanOrEqual(4);
  expect(validatePlan({ ...request, timeMode: 'custom', start: '11:00', end: '10:00' }, [term], periods, 'UTC').errors).toContain('Choose a valid start and end time or academic period range.');
  expect(validatePlan(request, [term, { ...term, id: 'other' }], periods, 'UTC').errors[0]).toMatch(/exactly one/);
});
test('uses canonical full period ranges including gaps', () => {
  expect(validatePlan({ ...request, endPeriod: '2' }, [term], periods, 'UTC').interval).toMatchObject({ start: '09:00:00', end: '11:15:00' });
  expect(validatePlan({ ...request, startPeriod: '2', endPeriod: '1' }, [term], periods, 'UTC').errors.length).toBeGreaterThan(0);
});
test('filters category, capacity, equipment and building while explaining mismatches', () => {
  const result = evaluatePlan({ ...args, request: { ...request, capacity: '31', equipment: 'screen', building: 'South' }, rooms: [room, { ...room, id: 'lab', category: 'laboratory' }] });
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0].reasons).toHaveLength(3);
  expect(result.enough).toBe(false);
  expect(evaluatePlan({ ...args, request: { ...request, building: 'South' } }).outsideBuilding).toHaveLength(1);
});
test('checks room, faculty and section conflicts using half-open intervals', () => {
  const entry = { room_id: 'r', faculty_id: 'f', section_id: 's', starts_at: '09:30:00', ends_at: '10:30:00' };
  const result = evaluatePlan({ ...args, request: { ...request, facultyId: 'f', sectionId: 's' }, entries: [entry] });
  expect(result.rows[0].availability.academic.status).toBe('occupied');
  expect(result.faculty.status).toBe('occupied');
  expect(result.section.status).toBe('occupied');
  expect(result.suitable).toHaveLength(0);
  expect(evaluatePlan({ ...args, entries: [{ ...entry, starts_at: '10:00:00', ends_at: '11:00:00' }] }).enough).toBe(true);
});
test('checks reservation and operational restrictions independently', () => {
  const conflict = { room_id: 'r', status: 'confirmed', starts_at: '2026-03-02T09:30:00Z', ends_at: '2026-03-02T10:30:00Z' };
  expect(evaluatePlan({ ...args, reservations: [conflict] }).rows[0].availability.reservation.status).toBe('occupied');
  expect(evaluatePlan({ ...args, closures: [conflict] }).rows[0].availability.operational.status).toBe('operationally_unavailable');
  expect(evaluatePlan({ ...args, rooms: [{ ...room, operational_status: 'maintenance' }] }).enough).toBe(false);
});
test('incomplete timetable, unknown operations or failed reservation search never establish suitability', () => {
  expect(evaluatePlan({ ...args, completeness: [] }).rows[0].availability.academic.status).toBe('unknown');
  expect(evaluatePlan({ ...args, rooms: [{ ...room, operational_status: null }] }).enough).toBe(false);
  expect(evaluatePlan({ ...args, reservationRows: [], reservationError: true }).rows[0].availability.reservation.status).toBe('unknown');
  expect(evaluatePlan({ ...args, request: { ...request, sectionId: 's' }, completeness: [completeness[0]] }).section.status).toBe('unknown');
});
test('counts distinct rooms without allocating or booking and handles no matches', () => {
  expect(evaluatePlan({ ...args, request: { ...request, count: '2' } }).enough).toBe(false);
  expect(evaluatePlan({ ...args, request: { ...request, count: '2' }, rooms: [room, { ...room, id: 'r2' }], reservationRows: [...args.reservationRows, { room_id: 'r2', availability_status: 'available' }] }).enough).toBe(true);
  expect(evaluatePlan({ ...args, rooms: [] }).suitable).toEqual([]);
});
test('only proposes real equal-duration periods and preserves exact handoff', () => {
  const alternatives = alternativePeriods(periods, interval, request.date, 'UTC');
  expect(alternatives).toHaveLength(1);
  expect(alternatives[0].interval.start).toBe('10:15:00');
  const busyMorning = [{ room_id: 'r', starts_at: '09:30:00', ends_at: '10:00:00' }];
  expect(evaluatePlan({ ...args, entries: busyMorning }).enough).toBe(false);
  expect(evaluatePlan({ ...args, interval: alternatives[0].interval, entries: busyMorning }).enough).toBe(true);
  expect(planningHandoff(room, request.date, alternatives[0].interval)).toEqual({ room, selection: { date: request.date, start: '10:15:00', end: '11:15:00', startPeriodNumber: null, endPeriodNumber: null } });
});
test('preserves canonical period identifiers in the booking handoff when periods were selected', () => {
  const handoff = planningHandoff(room, request.date, interval, { startPeriodNumber: 1, endPeriodNumber: 2 });
  expect(handoff).toEqual({ room, selection: { date: request.date, start: '09:00:00', end: '10:00:00', startPeriodNumber: 1, endPeriodNumber: 2 } });
});

test('overlapping academic terms require a matching choice for period times', () => {
  const terms = [term, { ...term, id: 'other' }];
  expect(validatePlan(request, terms, periods, 'UTC').errors.length).toBeGreaterThan(0);
  expect(validatePlan({ ...request, termId: 't' }, terms, periods, 'UTC').errors).toEqual([]);
});
