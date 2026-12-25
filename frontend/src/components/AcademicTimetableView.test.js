import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { AcademicTimetableView } from './AcademicManagement';

const props = {
  rooms: [{ id: 'r1', code: 'A101' }, { id: 'r2', code: 'B201' }],
  bookings: [],
  academicSchema: { available: true },
  academicData: {
    years: [{ id: 'y1', name: 'Year' }],
    terms: [{ id: 't1', academic_year_id: 'y1', name: 'Term', status: 'active' }],
    periods: [{ id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00', ends_at: '10:00', is_active: true }],
    sections: [], subjects: [], facultyProfiles: [],
    completeness: [{ term_id: 't1', scope_type: 'institution', status: 'complete' }],
  },
  entries: [{ id: 'e1', term_id: 't1', day_of_week: 1, academic_period_id: 'p1', room_id: 'r1', subject: 'Physics', is_active: true }],
  timetableSelection: { termId: 't1', dayOfWeek: 1 },
  onScheduleQuery: jest.fn(),
};

test('keeps the room and day selected by search and never labels unloaded days as empty', () => {
  render(<AcademicTimetableView {...props} initialContext={{ roomId: 'r1', termId: 't1', dayOfWeek: 1 }} />);
  expect(screen.getByLabelText('Room')).toHaveValue('r1');
  expect(screen.getByLabelText('Loaded day')).toHaveValue('1');
  expect(screen.getByText('Physics')).toBeInTheDocument();
  expect(screen.getAllByText('Not loaded')).toHaveLength(6);
  expect(screen.queryByText('No class')).not.toBeInTheDocument();
});

test('requests the selected day and hides stale assignments during loading', () => {
  const query = jest.fn();
  const { rerender } = render(<AcademicTimetableView {...props} onScheduleQuery={query} />);
  fireEvent.change(screen.getByLabelText('Loaded day'), { target: { value: '2' } });
  expect(query).toHaveBeenCalledWith('t1', 2);
  rerender(<AcademicTimetableView {...props} timetableLoading timetableSelection={{ termId: 't1', dayOfWeek: 2 }} onScheduleQuery={query} />);
  expect(screen.queryByText('Physics')).not.toBeInTheDocument();
  expect(screen.getAllByText('Not loaded')).toHaveLength(7);
});
