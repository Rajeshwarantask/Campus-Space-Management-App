import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BookingWorkspace, FocusedBookingModal } from './App';
import { supabase } from './lib/supabase';
import * as academicService from './services/academicService';

const today = '2026-03-02';
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(`${today}T08:00:00Z`)); });
afterEach(() => jest.useRealTimers());
const room = { id: 'r1', code: 'A101', name: 'Classroom', building: 'A', floor: 1, capacity: 30, category: 'classroom', is_active: true, operational_status: 'available' };
const academicData = {
  terms: [{ id: 't1', starts_on: '2020-01-01', ends_on: '2100-12-31' }],
  periods: [{ id: 'p1', term_id: 't1', period_number: 1, display_name: 'Morning', starts_at: '09:15:00', ends_at: '10:05:00', is_active: true }],
  completeness: [{ term_id: 't1', scope_type: 'institution', status: 'complete' }],
};
const props = () => ({ rooms: [room], academicData, academicSchema: { available: true }, bookings: [], closures: [], allocations: [], role: 'user', policy: { timezone: 'UTC', operating_days: [1, 2, 3, 4, 5, 6, 7], normal_submission_open_time: '00:00', normal_submission_close_time: '23:59' }, mode: 'normal', setMode: jest.fn(), initialDate: today, onReserve: jest.fn() });

afterEach(() => jest.restoreAllMocks());

test('combines scoped timetable with reservation search and preserves canonical booking handoff', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', code: 'A101', name: 'Classroom', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  render(<BookingWorkspace {...input} />);
  fireEvent.click(await screen.findByRole('button', { name: /Reserve this room/i }));
  expect(rpc).toHaveBeenCalledWith('search_room_availability', expect.objectContaining({ p_starts_at: `${today}T09:15:00.000Z`, p_ends_at: `${today}T10:05:00.000Z` }));
  expect(input.onReserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), expect.objectContaining({ date: today, start: '09:15:00', end: '10:05:00' }));
});

test('does not offer a room when the academic assignment conflicts despite an available RPC result', async () => {
  jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [{ room_id: 'r1', starts_at: '09:30:00', ends_at: '09:45:00' }], error: null });
  render(<BookingWorkspace {...props()} />);
  expect(await screen.findByText("0 free")).toBeInTheDocument();
  expect(screen.queryByText("Occupied")).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Reserve this room/i })).not.toBeInTheDocument();
});

test('ignores an earlier reservation search after filters change', async () => {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const rpc = jest.spyOn(supabase, 'rpc').mockReturnValueOnce(first).mockResolvedValue({ data: [{ room_id: 'r1', code: 'A101', name: 'Classroom', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  render(<BookingWorkspace {...props()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  fireEvent.change(screen.getByLabelText(/Minimum capacity/i), { target: { value: '20' } });
  expect(await screen.findByRole('button', { name: /Reserve this room/i })).toBeInTheDocument();
  expect(rpc).toHaveBeenCalledTimes(2);
  resolveFirst({ data: [], error: null });
  await waitFor(() => expect(screen.getByRole('button', { name: /Reserve this room/i })).toBeInTheDocument());
});

test('reports a failed timetable query rather than offering rooms', async () => {
  jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: null, error: { message: 'denied' } });
  render(<BookingWorkspace {...props()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not load room availability/i);
  expect(screen.queryByRole('button', { name: /Reserve this room/i })).not.toBeInTheDocument();
});

test('uses the configured booking horizon and reuses one timetable query for optional filter changes', async () => {
  const second = { ...room, id: 'r2', code: 'B205', building: 'B', floor: 2 };
  jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }, { room_id: 'r2', availability_status: 'available' }], error: null });
  const timetable = jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  input.policy = { ...input.policy, normal_horizon_days: 14 };
  render(<BookingWorkspace {...input} rooms={[room, second]} />);
  expect(await screen.findByText(/A101/)).toBeInTheDocument();
  const dateInput = screen.getByLabelText('Booking date');
  expect(dateInput).toHaveAttribute('min', today);
  expect(dateInput).toHaveAttribute('max', '2026-03-16');
  expect(screen.getByLabelText('Floor')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  expect(screen.getByLabelText('Floor')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Floor'), { target: { value: '2' } });
  expect(await screen.findByText(/B205/)).toBeInTheDocument();
  expect(screen.queryByText(/A101/)).not.toBeInTheDocument();
  expect(dateInput).toHaveAttribute('max', '2026-03-16');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(await screen.findByText(/A101/)).toBeVisible();
  expect(timetable).toHaveBeenCalledTimes(1);
});

test('passes unequal canonical periods and their intervening gap as one exact interval', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  input.academicData = { ...academicData, periods: [...academicData.periods, { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Second', starts_at: '10:20:00', ends_at: '11:35:00', is_active: true }] };
  render(<BookingWorkspace {...input} />);
  await screen.findByRole('button', { name: /Reserve this room/i });
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '1' } });
  fireEvent.click(await screen.findByRole('button', { name: /Reserve this room/i }));
  expect(rpc).toHaveBeenLastCalledWith('search_room_availability', expect.objectContaining({ p_starts_at: `${today}T09:15:00.000Z`, p_ends_at: `${today}T11:35:00.000Z` }));
  expect(input.onReserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), expect.objectContaining({ date: today, start: '09:15:00', end: '11:35:00' }));
});

test('prevents an end period that is earlier than the selected start period', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  input.academicData = { ...academicData, periods: [...academicData.periods, { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Second', starts_at: '10:20:00', ends_at: '11:35:00', is_active: true }] };
  render(<BookingWorkspace {...input} />);
  await screen.findByRole('button', { name: /Reserve this room/i });
  fireEvent.change(screen.getByLabelText('Start period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '0' } });
  expect(screen.getByLabelText('End period')).toHaveValue('1');
  fireEvent.click(await screen.findByRole('button', { name: /Reserve this room/i }));
  expect(rpc).toHaveBeenLastCalledWith('search_room_availability', expect.objectContaining({ p_starts_at: `${today}T10:20:00.000Z`, p_ends_at: `${today}T11:35:00.000Z` }));
});

test('retains the room selected in search and keeps the canonical period interval', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  render(<BookingWorkspace {...input} preferredRoom={room} initialSelection={{ startPeriodNumber: 1, endPeriodNumber: 1 }} />);
  expect(screen.queryByText(/Room selected in search: A101/)).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: /Reserve this room/i }));
  expect(rpc).toHaveBeenCalledWith('search_room_availability', expect.objectContaining({ p_starts_at: `${today}T09:15:00.000Z`, p_ends_at: `${today}T10:05:00.000Z` }));
  expect(input.onReserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), expect.objectContaining({ date: today, start: '09:15:00', end: '10:05:00', startPeriodNumber: 1 }));
});

test('reuses the shared booking workspace and availability engine for seminar halls', async () => {
  const hall = { ...room, id: 'h1', code: 'S-01', name: 'Senate Hall', category: 'seminar_hall', capacity: 180 };
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [{ room_id: 'h1', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  render(<BookingWorkspace {...input} rooms={[room, hall]} initialCategory="seminar_hall" />);
  expect(screen.queryByRole('heading', { name: 'Seminar halls' })).not.toBeInTheDocument();
  expect(await screen.findByText(/S-01/)).toBeInTheDocument();
  expect(screen.queryByText(/A101/)).not.toBeInTheDocument();
  fireEvent.click(await screen.queryByRole('button', { name: /Reserve this room/i }));
  expect(rpc).toHaveBeenCalledWith('search_room_availability', expect.objectContaining({ p_booking_type: 'normal' }));
  expect(input.onReserve).toHaveBeenCalledWith(expect.objectContaining({ id: 'h1', category: 'seminar_hall' }), expect.anything());
});

test('explains an out-of-horizon date instead of searching rooms for it', () => {
  const input = props();
  render(<BookingWorkspace {...input} preferredRoom={room} initialDate="2026-03-01" initialSelection={{ startPeriodNumber: 1 }} />);
  expect(screen.getByLabelText('Booking date')).toHaveValue('2026-03-01');
  expect(screen.getByRole('alert')).toHaveTextContent(/Choose a booking date from/i);
  expect(screen.queryByRole('button', { name: /Reserve this room/i })).not.toBeInTheDocument();
});

test('confirmation waits for the reservation response and preserves the exact interval', async () => {
  let resolve;
  const onSubmit = jest.fn(() => new Promise((done) => { resolve = done; }));
  render(<FocusedBookingModal room={room} selection={{ date: today, start: '09:15:00', end: '10:05:00', duration: 1, mode: 'normal' }} onClose={jest.fn()} onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText(/What is this for/i), { target: { value: 'Review' } });
  fireEvent.change(screen.getByLabelText(/Purpose/i), { target: { value: 'Team meeting' } });
  fireEvent.click(screen.getByRole('button', { name: /Confirm normal booking/i }));
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ room: 'r1', date: today, start: '09:15:00', end: '10:05:00' }));
  expect(screen.getByRole('button', { name: /Confirming with the database/i })).toBeDisabled();
  resolve();
  await waitFor(() => expect(screen.getByRole('button', { name: /Confirm normal booking/i })).toBeEnabled());
});

test('keeps confirmation open when submission fails', async () => {
  const onSubmit = jest.fn().mockRejectedValue(new Error('network error'));
  render(<FocusedBookingModal room={room} selection={{ date: today, start: '09:15:00', end: '10:05:00', duration: 1, mode: 'normal' }} onClose={jest.fn()} onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText(/What is this for/i), { target: { value: 'Review' } });
  fireEvent.change(screen.getByLabelText(/Purpose/i), { target: { value: 'Team meeting' } });
  fireEvent.click(screen.getByRole('button', { name: /Confirm normal booking/i }));
  expect(await screen.findByText(/Could not confirm the reservation/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Confirm normal booking/i })).toBeEnabled();
});

test('suggests the next matching lab and checks it again before offering a reservation', async () => {
  jest.spyOn(supabase, 'rpc').mockResolvedValue({ data: [], error: null });
  const lab = { ...room, category: 'laboratory', code: 'L12', id: 'lab' };
  const data = { ...academicData, periods: [...academicData.periods,
    { ...academicData.periods[0], id: 'p2', period_number: 2, starts_at: '10:15:00', ends_at: '11:05:00' }] };
  const search = jest.fn(async ({ startsAt }) => ({ data: startsAt.includes('T10:15')
    ? [{ room_id: 'lab', availability_status: 'available' }] : [] }));
  render(<BookingWorkspace {...props()} rooms={[room, lab]} academicData={data}
    searchAvailability={search} loadSchedule={async () => ({ data: [] })} />);
  fireEvent.change(screen.getByLabelText('Room type'), { target: { value: 'laboratory' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Check these rooms' }));
  expect(await screen.findByRole('button', { name: 'Reserve this room' })).toBeEnabled();
  expect(search.mock.calls.filter(([args]) => args.category === 'laboratory' && args.startsAt.includes('T10:15'))).toHaveLength(2);
});

test('sends a message for a booked room without reserving it', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockImplementation(async name => ({
    data: name === 'requestable_rooms' ? [{ room_id: 'r1' }]
      : name === 'search_room_availability' ? [{ room_id: 'r2', availability_status: 'available' }] : [],
    error: null,
  }));
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props();
  render(<BookingWorkspace {...input} rooms={[room, { ...room, id: 'r2', code: 'A102' }]} />);
  expect(await screen.findByText('Booked')).toBeInTheDocument();
  expect(screen.getByText('Free')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reserve this room' })).toBeEnabled();
  fireEvent.click(await screen.findByRole('button', { name: 'Request' }));
  fireEvent.change(await screen.findByLabelText('Message to booking holder'), { target: { value: 'Can you release this room?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send request' }));
  expect(await screen.findByText('Message sent')).toBeInTheDocument();
  expect(rpc).toHaveBeenCalledWith('send_room_request', {
    p_room: 'r1', p_start: today + 'T09:15:00.000Z', p_end: today + 'T10:05:00.000Z',
    p_message: 'Can you release this room?',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  expect(screen.getByRole('button', { name: 'Requested' })).toBeDisabled();
  expect(input.onReserve).not.toHaveBeenCalled();
});
