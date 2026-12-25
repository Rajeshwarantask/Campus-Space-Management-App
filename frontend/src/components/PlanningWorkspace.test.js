import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlanningWorkspace from './PlanningWorkspace';
import * as academicService from '../services/academicService';

const room = { id: 'r', code: 'A101', name: 'Room', category: 'classroom', building: 'A', capacity: 30, equipment: [], is_active: true, operational_status: 'available' };
const academicData = { terms: [{ id: 't', starts_on: '2020-01-01', ends_on: '2100-12-31' }], periods: [{ id: 'p', term_id: 't', is_active: true, period_number: 1, display_name: 'Morning', starts_at: '09:00:00', ends_at: '10:00:00' }], completeness: [{ term_id: 't', scope_type: 'institution', status: 'complete' }] };
const props = () => ({ rooms: [room], bookings: [], closures: [], academicData, academicSchema: { available: true }, timeZone: 'UTC', onReservationSearch: jest.fn().mockResolvedValue({ data: [{ room_id: 'r', availability_status: 'available' }] }), onReserve: jest.fn() });
afterEach(() => jest.restoreAllMocks());
function choosePeriod() { fireEvent.change(screen.getByLabelText('Start period'), { target: { value: '1' } }); fireEvent.change(screen.getByLabelText('End period'), { target: { value: '1' } }); }

test('evaluates then hands off exact room and interval without booking', async () => {
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  const input = props(); render(<PlanningWorkspace {...input} />); choosePeriod();
  const date = screen.getByLabelText('Date').value;
  fireEvent.click(screen.getByRole('button', { name: /Evaluate options/i }));
  fireEvent.click(await screen.findByRole('button', { name: /Continue to booking/i }));
  expect(input.onReserve).toHaveBeenCalledWith(room, expect.objectContaining({ date, start: '09:00:00', end: '10:00:00', startPeriodNumber: 1, endPeriodNumber: 1 }));
  expect(screen.getByText(/No room is held or booked here/i)).toBeInTheDocument();
});
test('invalidates earlier asynchronous results when input changes', async () => {
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ data: [], error: null });
  let resolve; const input = props(); input.onReservationSearch.mockReturnValue(new Promise((done) => { resolve = done; }));
  render(<PlanningWorkspace {...input} />); choosePeriod(); fireEvent.click(screen.getByRole('button', { name: /Evaluate options/i }));
  await waitFor(() => expect(input.onReservationSearch).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Number of rooms'), { target: { value: '2' } });
  resolve({ data: [{ room_id: 'r', availability_status: 'available' }] });
  await waitFor(() => expect(screen.queryByText('Suitable options')).not.toBeInTheDocument());
  expect(input.onReserve).not.toHaveBeenCalled();
});
test('failed schedule does not offer rooms', async () => {
  jest.spyOn(academicService, 'loadTimetableEntries').mockResolvedValue({ error: { message: 'denied' } });
  render(<PlanningWorkspace {...props()} />); choosePeriod(); fireEvent.click(screen.getByRole('button', { name: /Evaluate options/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/timetable could not be loaded/i);
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
});
