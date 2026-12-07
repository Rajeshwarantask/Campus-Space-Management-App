import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Monitor from './Monitor';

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
