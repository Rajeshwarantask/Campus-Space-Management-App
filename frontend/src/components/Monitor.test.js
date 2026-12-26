import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Monitor from './Monitor';
import { monitorSnapshot } from '../domain/monitor';

const props = {
  rooms: [{ id: 'room-1', code: 'A101', name: 'Seminar', building: 'A', floor: 1, category: 'classroom', is_active: true, operational_status: 'available' }],
  bookings: [], closures: [], entries: [], academicData: { years: [{ id: 'y', name: 'Year' }], terms: [{ id: 't', academic_year_id: 'y', name: 'Term', status: 'active', starts_on: '2020-01-01', ends_on: '2099-12-31' }], periods: [], sections: [], completeness: [] },
  academicSchema: { available: true }, timetableSelection: null, timetableLoading: false, bookingsLoading: false, bookingsError: '', closuresError: '', timeZone: 'Asia/Kolkata', onScheduleQuery: jest.fn(), onNavigate: jest.fn(),
};

test('discloses unavailable schedule and drills down by real room identity', () => {
  render(<Monitor {...props} />);
  expect(screen.getByText(/selected timetable has not been loaded/i)).toBeInTheDocument();
  expect(screen.getByText(/not proof of physical occupancy/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /View resource/i }));
  expect(props.onNavigate).toHaveBeenCalledWith('rooms', expect.objectContaining({ roomId: 'room-1', termId: 't' }));
});

test('does not display fabricated reservation totals on failure', () => {
  render(<Monitor {...props} bookingsError="Reservation records could not be loaded." />);
  expect(screen.getByRole('alert')).toHaveTextContent(/could not be loaded/i);
  expect(screen.queryByText('Records in window')).not.toBeInTheDocument();
});

test('offers a custom interval and uses the exact selected boundaries inside Analytics', () => {
  render(<Monitor {...props} analytics />);
  fireEvent.change(screen.getByLabelText('Time range'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '08:15' } });
  fireEvent.change(screen.getByLabelText('End time'), { target: { value: '09:45' } });
  expect(screen.getByText(/08:15–09:45/)).toBeInTheDocument();
});

test('reservation status filter limits reservation metrics without changing room scope', () => {
  const result = monitorSnapshot({
    rooms: props.rooms,
    bookings: [
      { room_id: 'room-1', status: 'confirmed', starts_at: '2026-01-01T09:00:00Z', ends_at: '2026-01-01T10:00:00Z' },
      { room_id: 'room-1', status: 'cancelled', starts_at: '2026-01-01T09:00:00Z', ends_at: '2026-01-01T10:00:00Z' },
    ],
    startsAt: '2026-01-01T09:00:00Z', endsAt: '2026-01-01T10:00:00Z', bookingsReady: true,
    closuresReady: true, academicReady: false, dateInTerm: false, reservationStatus: 'confirmed',
  });
  expect(result.reservations.total).toBe(1);
  expect(result.reservations.statuses).toEqual({ confirmed: 1 });
});
