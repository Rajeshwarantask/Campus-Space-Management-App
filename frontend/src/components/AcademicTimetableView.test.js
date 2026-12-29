jest.mock('../services/academicService', () => ({
  loadTermTimetableEntries: jest.fn(),
}));
jest.mock('../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn(), auth: { getUser: jest.fn() } } }));

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AcademicTimetableView } from './AcademicManagement';
import * as academicService from '../services/academicService';

const props = {
  rooms: [{ id: 'r1', code: 'A101', building: 'Main Block', floor: 1 }, { id: 'r2', code: 'B201', building: 'Annex', floor: 0 }],
  bookings: [],
  academicSchema: { available: true },
  academicData: {
    years: [{ id: 'y1', name: 'Year' }],
    terms: [{ id: 't1', academic_year_id: 'y1', name: 'Term', status: 'active' }],
    periods: [
      { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00', ends_at: '10:00', is_active: true },
      { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:00', ends_at: '11:00', is_active: true },
    ],
    sections: [{ id: 's1', term_id: 't1', code: 'IT-Y1-A', name: 'IT Year 1 Section A', is_active: true }],
    subjects: [{ id: 'sub1', name: 'Physics' }],
    departments: [{ id: 'it', code: 'IT', name: 'Information Technology' }],
    facultyProfiles: [{ id: 'f1', display_name: 'Dr. Rao', department_id: 'it' }],
    completeness: [{ term_id: 't1', scope_type: 'institution', status: 'published' }],
  },
};

const entries = [
  { id: 'e1', term_id: 't1', day_of_week: 1, academic_period_id: 'p1', room_id: 'r1', section_id: 's1', subject_id: 'sub1', faculty_id: 'f1', subject: 'Physics', is_active: true },
];

beforeEach(() => {
  academicService.loadTermTimetableEntries.mockReset();
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: entries, error: null });
});

test('loads the whole term and renders real assignments for every weekday', async () => {
  render(<AcademicTimetableView {...props} />);
  await waitFor(() => expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1'));
  expect(await screen.findByText('Physics')).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'IT-Y1-A', exact: true })).toHaveValue('s1');
  expect(screen.queryByRole('option', { name: /IT Year 1 Section A/ })).not.toBeInTheDocument();
  expect(screen.getByText(/IT-Y1-A · Dr\. Rao · A101/)).toBeInTheDocument();
  expect(screen.queryByText('Not loaded')).not.toBeInTheDocument();
  expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
});

test('keeps the room selected by search and displays a recurring semester schedule', async () => {
  const { container } = render(<AcademicTimetableView {...props} initialContext={{ roomId: 'r1', termId: 't1', dayOfWeek: 1 }} />);
  expect(screen.getByLabelText('Room')).toHaveValue('r1');
  expect(screen.getByRole('option', { name: 'Main Block - F1 - A101' })).toHaveValue('r1');
  expect(screen.getByRole('option', { name: 'Annex - F0 - B201' })).toHaveValue('r2');
  expect(screen.getByRole('option', { name: 'Dr. Rao · IT' })).toHaveValue('f1');
  expect(screen.queryByRole('button', { name: /week/i })).not.toBeInTheDocument();
  expect(Array.from(container.querySelectorAll('.academic-grid-head'), el => el.textContent))
    .toEqual(['Period', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  await screen.findByText('Physics');
});

test('reports a term timetable failure instead of showing free periods', async () => {
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: null, error: { message: 'denied' } });
  render(<AcademicTimetableView {...props} />);
  expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
  expect(screen.queryByText('Free')).not.toBeInTheDocument();
  expect(screen.getAllByText('Not loaded').length).toBeGreaterThan(0);
});

test('HOD sees their sections with cross-department teachers', async () => {
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [
    { ...entries[0], faculty_name: 'ECE Lecturer', faculty_id: 'ece-lecturer' },
    { ...entries[0], id: 'e2', section_id: 's2', subject_id: 'sub2', subject: 'ECE-only class' },
  ] });
  render(<AcademicTimetableView {...props} departmentId="it" academicData={{
    ...props.academicData, sections: [
      { ...props.academicData.sections[0], department_id: 'it' },
      { id: 's2', term_id: 't1', code: 'ECE-Y1-A', department_id: 'ece', is_active: true },
    ],
  }} />);
  expect(await screen.findByText('Physics')).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'ECE Lecturer' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /ECE-Y1-A/ })).toBeNull();
  expect(screen.queryByText('ECE-only class')).toBeNull();
  expect(screen.getAllByText('No department class').length).toBeGreaterThan(0);
});


test('shows a weekend column only when the selected timetable has a class that day', async () => {
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [
    ...entries, { ...entries[0], id: 'extra', day_of_week: 7, room_id: 'r2' },
  ] });
  const { container } = render(<AcademicTimetableView {...props} initialContext={{ roomId: 'r1' }} />);
  await screen.findByText('Physics');
  expect(container.querySelector('.academic-grid')).not.toHaveTextContent('Sun');
  fireEvent.change(screen.getByLabelText('Room'), { target: { value: 'r2' } });
  expect(container.querySelector('.academic-grid')).toHaveTextContent('Sun');
  expect(container.querySelector('.academic-grid')).not.toHaveTextContent('Sat');
});
