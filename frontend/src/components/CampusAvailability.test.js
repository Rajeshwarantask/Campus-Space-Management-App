import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CampusAvailability from './CampusAvailability';

const TODAY = '2026-03-02';

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(TODAY + 'T04:00:00Z'));
});

afterEach(() => jest.useRealTimers());

test('does not report vacancies when the academic schema is not deployed', () => {
  render(<CampusAvailability view="classrooms" rooms={[]} entries={[]} academicData={{}} academicSchema={{ available: false, schemaMissing: true, error: 'Migration not deployed' }} onReserve={jest.fn()} onViewChange={jest.fn()} />);
  expect(screen.getByText(/needs the academic database migration/i)).toBeInTheDocument();
  expect(screen.queryByText(/Academic vacancy/i)).not.toBeInTheDocument();
});

const availabilityProps = (status) => ({
  view: 'classrooms',
  rooms: [{ id: 'room-1', code: 'A101', name: 'Room 101', building: 'A', floor: 1, capacity: 30, category: 'classroom', equipment: ['Projector'], is_active: true, operational_status: 'available' }],
  entries: [],
  academicSchema: { available: true },
  academicData: {
    years: [{ id: 'year-1', name: '2026–2027' }],
    terms: [{ id: 'term-1', academic_year_id: 'year-1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' }],
    sections: [],
    periods: [{ id: 'period-1', term_id: 'term-1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '09:40:00', is_active: true }],
    completeness: [{ id: 'scope-1', term_id: 'term-1', scope_type: 'institution', status }],
  },
  onReserve: jest.fn(),
  onReservationSearch: jest.fn(async () => ({ data: [{ room_id: 'room-1', availability_status: 'available' }] })),
  onViewChange: jest.fn(),
});

test('keeps empty room periods unknown while institutional completeness is in progress', async () => {
  render(<CampusAvailability {...availabilityProps('in_progress')} />);
  expect(await screen.findByText('Unknown', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByText('Academic vacancy')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
});

test('reports academic vacancy separately from the authoritative reservation result', async () => {
  render(<CampusAvailability {...availabilityProps('complete')} />);
  expect(await screen.findByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByText(/Reservation: available/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Continue to booking/i })).toBeInTheDocument();
});

const currentDay = new Date(TODAY + 'T12:00:00Z').getUTCDay() || 7;
const assignedEntry = { id: 'assignment-1', term_id: 'term-1', day_of_week: currentDay, period: 1, starts_at: '09:00:00', ends_at: '09:40:00', room_id: 'room-1', faculty_id: 'faculty-1', section_id: 'section-1', subject: 'Physics' };

function assignedProps(view, completeness = 'complete') {
  return {
    ...availabilityProps(completeness),
    view,
    entries: [assignedEntry],
    rooms: [
      { id: 'room-1', code: 'A101', name: 'Lecture room', category: 'classroom', is_active: true, operational_status: 'available' },
      { id: 'lab-1', code: 'L201', name: 'Science lab', category: 'laboratory', is_active: true, operational_status: 'available' },
    ],
    academicData: {
      ...availabilityProps(completeness).academicData,
      periods: [...availabilityProps(completeness).academicData.periods, { id: 'period-2', term_id: 'term-1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '10:55:00', is_active: true }],
      sections: [{ id: 'section-1', term_id: 'term-1', code: 'S1', name: 'Section One', is_active: true }],
      facultyProfiles: [{ id: 'faculty-1', display_name: 'Dr. Ada Lovelace', staff_identifier: 'F-01' }],
    },
  };
}

test('shows an assigned classroom as occupied and excludes laboratories from classrooms', async () => {
  render(<CampusAvailability {...assignedProps('classrooms')} />);
  expect(await screen.findByText(/A101 · Lecture room/)).toBeInTheDocument();
  expect(screen.getByText('Occupied', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByText(/L201 · Science lab/)).not.toBeInTheDocument();
  expect(screen.getByText(/Physics/)).toBeInTheDocument();
});

test('shows laboratories only in the laboratory perspective', async () => {
  render(<CampusAvailability {...assignedProps('labs')} />);
  expect(await screen.findByText(/L201 · Science lab/)).toBeInTheDocument();
  expect(screen.queryByText(/A101 · Lecture room/)).not.toBeInTheDocument();
});

test('keeps operational restrictions separate from an academically free room', async () => {
  const props = availabilityProps('complete');
  props.rooms[0].operational_status = 'maintenance';
  render(<CampusAvailability {...props} />);
  expect(await screen.findByText('Unavailable', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
});

test('does not present inactive rooms as usable discovery results', () => {
  const props = availabilityProps('complete');
  props.rooms[0].is_active = false;
  render(<CampusAvailability {...props} />);
  expect(screen.queryByText(/A101 · Room 101/)).not.toBeInTheDocument();
});

test('uses the selected interval including a canonical gap for availability and booking handoff', async () => {
  const props = availabilityProps('complete');
  props.academicData.periods.push({ id: 'period-2', term_id: 'term-1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '10:55:00', is_active: true });
  render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '2' } });
  const button = await screen.findByRole('button', { name: /Continue to booking/i });
  fireEvent.click(button);
  await waitFor(() => expect(props.onReserve).toHaveBeenCalledWith(props.rooms[0], expect.objectContaining({ date: TODAY, start: '09:00:00', end: '10:55:00', startPeriod: 1, endPeriod: 2, duration: 2, mode: 'normal' })));
});

test('shows query failures and does not reuse old reservation results', async () => {
  const props = availabilityProps('complete');
  props.onReservationSearch = jest.fn().mockResolvedValueOnce({ data: [{ room_id: 'room-1', availability_status: 'available' }] }).mockResolvedValueOnce({ error: 'RPC unavailable', data: null });
  const { rerender } = render(<CampusAvailability {...props} />);
  expect(await screen.findByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Minimum capacity'), { target: { value: '20' } });
  rerender(<CampusAvailability {...props} />);
  expect(await screen.findByText('Reservation availability is not shown for this selection.')).toBeInTheDocument();
  expect(screen.getByText(/RPC unavailable/)).toBeInTheDocument();
  expect(screen.queryByText('Free', { selector: '.booking-state' })).not.toBeInTheDocument();
});

test('narrows real room metadata with category, building, floor, capacity and equipment filters', async () => {
  const props = availabilityProps('complete');
  props.rooms.push(
    { id: 'room-2', code: 'B201', name: 'Workshop', building: 'B', floor: 2, capacity: 60, category: 'classroom', equipment: ['Whiteboard'], is_active: true },
    { id: 'room-3', code: 'U001', name: 'Unclassified space', building: 'B', floor: 2, capacity: 70, category: null, equipment: ['Whiteboard'], is_active: true },
  );
  props.onReservationSearch = jest.fn(async () => ({ data: props.rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })) }));
  render(<CampusAvailability {...props} />);
  expect(await screen.findByText(/A101 · Room 101/)).toBeInTheDocument();
  expect(screen.getByLabelText('Category')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  expect(screen.queryByLabelText('Time selection')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Status')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Academic year')).not.toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'Location' })).toContainElement(screen.getByLabelText('Building'));
  expect(screen.getByRole('group', { name: 'Room requirements' })).toContainElement(screen.getByLabelText('Equipment'));
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'unclassified' } });
  expect(await screen.findByText(/U001 · Unclassified space/)).toBeInTheDocument();
  expect(screen.queryByText(/A101 · Room 101/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  fireEvent.change(screen.getByLabelText('Start period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Building'), { target: { value: 'B' } });
  fireEvent.change(screen.getByLabelText('Floor'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('Minimum capacity'), { target: { value: '55' } });
  fireEvent.change(screen.getByLabelText('Equipment'), { target: { value: 'Whiteboard' } });
  await waitFor(() => expect(props.onReservationSearch).toHaveBeenLastCalledWith(expect.any(String), expect.any(String), { building: 'B', minCapacity: 55, equipment: 'Whiteboard' }));
  expect(await screen.findByText(/B201 · Workshop/)).toBeInTheDocument();
  expect(screen.queryByText(/A101 · Room 101/)).not.toBeInTheDocument();
});

test('queries the newly selected term and day and never reuses stale availability', async () => {
  const props = assignedProps('classrooms');
  props.academicData.years.push({ id: 'year-2', name: '2027–2028' });
  props.academicData.terms.push({ id: 'term-2', academic_year_id: 'year-2', name: 'Semester 2', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' });
  props.academicData.periods.push({ id: 'period-2', term_id: 'term-2', period_number: 1, starts_at: '10:10:00', ends_at: '10:55:00', is_active: true });
  props.timetableSelection = { termId: 'term-1', dayOfWeek: currentDay };
  props.onScheduleQuery = jest.fn();
  const { rerender } = render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('Term'), { target: { value: 'term-2' } });
  expect(props.onScheduleQuery).toHaveBeenCalledWith('term-2', currentDay);
  rerender(<CampusAvailability {...props} timetableSelection={{ termId: 'term-2', dayOfWeek: currentDay }} />);
  expect(await screen.findByText('Unknown', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.getAllByText(/10:10–10:55/).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-03-03' } });
  expect(props.onScheduleQuery).toHaveBeenLastCalledWith('term-2', new Date('2026-03-03T12:00:00').getDay() || 7);
});

test('specific room lookup keeps the same status as open discovery', async () => {
  const props = availabilityProps('complete');
  props.view = 'rooms';
  props.rooms.push({ id: 'room-2', code: 'B201', name: 'Second room', building: 'B', floor: 2, category: 'classroom', is_active: true, operational_status: 'available' });
  props.onReservationSearch = jest.fn(async () => ({ data: props.rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })) }));
  render(<CampusAvailability {...props} />);
  expect(await screen.findAllByText('Free', { selector: '.booking-state' })).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('Room'), { target: { value: 'room-1' } });
  expect(await screen.findByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByText(/B201 · Second room/)).not.toBeInTheDocument();
});

test('displays timetable query failures rather than deriving free periods', () => {
  render(<CampusAvailability {...availabilityProps('complete')} academicSchema={{ available: true, timetableError: 'Query failed' }} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/could not be loaded/i);
  expect(screen.queryByText('Free', { selector: '.booking-state' })).not.toBeInTheDocument();
});

test('looks up partial and ambiguous room identifiers and refines location', async () => {
  const props = availabilityProps('complete');
  props.view = 'rooms';
  props.rooms.push({ ...props.rooms[0], id: 'room-2', code: 'B101', building: 'B', name: 'Room 101' });
  props.onReservationSearch = jest.fn(async () => ({ data: props.rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })) }));
  render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('Room code or name'), { target: { value: '101' } });
  expect(await screen.findAllByText(/Room 101/)).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('Building'), { target: { value: 'A' } });
  expect(await screen.findByText(/A101 · Room 101/)).toBeInTheDocument();
  expect(screen.queryByText(/B101 · Room 101/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Room code or name'), { target: { value: 'no-such-room' } });
  expect(screen.getByText(/No rooms match these filters/i)).toBeInTheDocument();
});

test('discovers faculty and section free periods using their respective completeness scopes', () => {
  const props = assignedProps('faculty');
  props.academicData.facultyProfiles.push({ id: 'faculty-2', display_name: 'Dr. Free' });
  props.academicData.sections.push({ id: 'section-2', term_id: 'term-1', code: 'S2', name: 'Section Two', is_active: true });
  props.academicData.completeness.push({ term_id: 'term-1', scope_type: 'section', section_id: 'section-2', status: 'complete' });
  const { rerender } = render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'free' } });
  expect(screen.getByText('Dr. Free', { selector: 'strong' })).toBeInTheDocument();
  expect(screen.queryByText('Dr. Ada Lovelace', { selector: 'strong' })).not.toBeInTheDocument();
  rerender(<CampusAvailability {...props} view="students" />);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'free' } });
  expect(screen.getByText(/S2 · Section Two/, { selector: 'strong' })).toBeInTheDocument();
  expect(screen.queryByText(/S1 · Section One/, { selector: 'strong' })).not.toBeInTheDocument();
});

test('discovers faculty over a selected custom interval without treating an overlap as free', () => {
  const props = assignedProps('faculty');
  props.academicData.facultyProfiles.push({ id: 'faculty-2', display_name: 'Dr. Free' });
  render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('Time selection'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '09:15' } });
  fireEvent.change(screen.getByLabelText('End time'), { target: { value: '10:30' } });
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'free' } });
  expect(screen.getByText('Dr. Free', { selector: 'strong' })).toBeInTheDocument();
  expect(screen.queryByText('Dr. Ada Lovelace', { selector: 'strong' })).not.toBeInTheDocument();
});

test('passes an exact custom interval to booking and keeps reservations distinct from academic status', async () => {
  const props = availabilityProps('complete');
  render(<CampusAvailability {...props} initialContext={{ start: '09:00', end: '10:00' }} />);

  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:00' } });
  fireEvent.change(screen.getByLabelText('End time'), { target: { value: '11:30' } });
  fireEvent.click(await screen.findByRole('button', { name: /Continue to booking/i }));
  expect(props.onReserve).toHaveBeenCalledWith(props.rooms[0], expect.objectContaining({ date: TODAY, start: '10:00', end: '11:30', startPeriodNumber: undefined }));
  expect(screen.getByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
});

test('does not reuse a late response after the interval changes', async () => {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const props = availabilityProps('complete');
  props.onReservationSearch = jest.fn().mockReturnValueOnce(first).mockResolvedValue({ data: [{ room_id: 'room-1', availability_status: 'available' }] });
  render(<CampusAvailability {...props} />);
  await waitFor(() => expect(props.onReservationSearch).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText('Minimum capacity'), { target: { value: '20' } });
  expect(await screen.findByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
  await act(async () => resolveFirst({ data: [] }));
  expect(screen.getByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
});

test('keeps visible reservation conflicts distinct from academic occupancy', async () => {
  const props = availabilityProps('complete');
  props.timeZone = 'UTC';
  props.bookings = [{ room_id: 'room-1', status: 'confirmed', starts_at: `${TODAY}T09:05:00.000Z`, ends_at: `${TODAY}T09:15:00.000Z` }];
  render(<CampusAvailability {...props} />);
  expect(await screen.findByText('Occupied', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
});

test('passes the selected room and day to the existing timetable', async () => {
  const props = availabilityProps('complete');
  render(<CampusAvailability {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: /Open timetable/i }));
  expect(props.onViewChange).toHaveBeenCalledWith('timetable', expect.objectContaining({ roomId: 'room-1', termId: 'term-1' }));
});

test('keeps resource discovery read-only when no booking handoff is provided', async () => {
  const props = availabilityProps('complete');
  delete props.onReserve;
  render(<CampusAvailability {...props} />);
  expect(await screen.findByText('Free', { selector: '.booking-state' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
});

test('applies the section supplied through the initial context in the sections view', async () => {
  const props = assignedProps('students');
  props.initialContext = { sectionId: 'section-1' };
  render(<CampusAvailability {...props} />);
  expect(screen.getByLabelText('Student section')).toHaveValue('section-1');
  expect((await screen.findAllByText(/S1 · Section One/)).length).toBeGreaterThan(0);
});

test('rejects a reversed custom interval without showing stale room results', async () => {
  const props = availabilityProps('complete');
  render(<CampusAvailability {...props} initialContext={{ start: '09:00', end: '10:00' }} />);
  await screen.findByText('Free', { selector: '.booking-state' });

  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '12:00' } });
  fireEvent.change(screen.getByLabelText('End time'), { target: { value: '10:00' } });
  expect(screen.getByText(/Choose a valid start and end time/i)).toBeInTheDocument();
  expect(screen.queryByText('Free', { selector: '.booking-state' })).not.toBeInTheDocument();
});

test('finds a scheduled faculty location and the next verified gap', () => {
  const props = assignedProps('faculty');
  render(<CampusAvailability {...props} />);
  fireEvent.change(screen.getByLabelText('Find faculty'), { target: { value: 'lovelace' } });
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '1' } });
  expect(screen.getByText('Teaching').parentElement).toHaveTextContent('A101');
  expect(screen.getByText(/Next verified free period: 2/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '2' } });
  expect(screen.getByText('Free on timetable').parentElement).toHaveTextContent('Location unknown');
});
