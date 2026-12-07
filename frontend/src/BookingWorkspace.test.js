import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BookingWorkspace } from './App';
import { supabase } from './lib/supabase';
import * as academicService from './services/academicService';

const today = new Date().toISOString().slice(0, 10);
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
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/evidence disagree/i));
  expect(screen.getByText(/No eligible rooms for this block/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Reserve this room/i })).not.toBeInTheDocument();
});

test('ignores an earlier reservation search after filters change', async () => {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const rpc = jest.spyOn(supabase, 'rpc').mockReturnValueOnce(first).mockResolvedValue({ data: [{ room_id: 'r1', code: 'A101', name: 'Classroom', availability_status: 'available' }], error: null });
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  render(<BookingWorkspace {...props()} />);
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
