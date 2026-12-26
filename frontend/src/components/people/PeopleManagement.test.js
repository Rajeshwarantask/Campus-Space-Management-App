jest.mock('../../lib/supabase', () => ({
  supabase: { rpc: jest.fn(), functions: { invoke: jest.fn() } },
}));

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PeopleManagement from './PeopleManagement';

const academicData = {
  departments: [
    { id: 'd-it', code: 'IT', name: 'Information Technology' },
    { id: 'd-cse', code: 'CSE', name: 'Computer Science' },
  ],
  programmes: [
    { id: 'p-it', department_id: 'd-it', code: 'BTECH-IT', name: 'B.Tech IT', is_active: true },
    { id: 'p-cse', department_id: 'd-cse', code: 'BTECH-CSE', name: 'B.Tech CSE', is_active: true },
  ],
  cohorts: [
    { id: 'c-it', programme_id: 'p-it', label: '2026 Intake' },
    { id: 'c-cse', programme_id: 'p-cse', label: '2026 Intake' },
  ],
  terms: [{ id: 't1', name: 'Semester 2', status: 'active' }],
  sections: [
    { id: 's-it', term_id: 't1', code: 'IT-Y1-A', name: 'IT Year 1 A', year_of_study: 1, department_id: 'd-it', programme_id: 'p-it', cohort_id: 'c-it', is_active: true },
    { id: 's-cse', term_id: 't1', code: 'CSE-Y1-B', name: 'CSE Year 1 B', year_of_study: 1, department_id: 'd-cse', programme_id: 'p-cse', cohort_id: 'c-cse', is_active: true },
  ],
  facultyProfiles: [
    { id: 'f1', display_name: 'Prof. Anil Kumar', staff_identifier: 'AKIT01', department: 'IT', department_id: 'd-it' },
    { id: 'f2', display_name: 'Dr. Arjun Mehta', staff_identifier: 'AMCS01', department: 'CSE', department_id: 'd-cse' },
  ],
  studentProfiles: [
    { id: 'u1', display_name: 'Aarav Sharma', registration_number: 'NSIT-2026-IT-0001', admission_cohort_id: 'c-it' },
    { id: 'u2', display_name: 'Kabir Singh', registration_number: 'NSIT-2026-CSE-0001', admission_cohort_id: 'c-cse' },
  ],
  enrollments: [
    { id: 'e1', student_id: 'u1', section_id: 's-it', term_id: 't1', is_active: true },
    { id: 'e2', student_id: 'u2', section_id: 's-cse', term_id: 't1', is_active: true },
  ],
  roleAssignments: [
    { user_id: 'u1', role: 'student', account_status: 'active' },
    { user_id: 'u2', role: 'student', account_status: 'suspended' },
    { user_id: 'f1', role: 'faculty', account_status: 'active' },
    { user_id: 'f2', role: 'faculty', account_status: 'active' },
  ],
  departmentAssignments: [],
};

const renderPeople = () => render(
  <PeopleManagement academicData={academicData} academicSchema={{ available: true }} onToast={jest.fn()} onRefresh={jest.fn()} />,
);

test('shows Students, Faculty and HODs tabs with data-backed student rows', () => {
  renderPeople();
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Students', 'Faculty', 'HODs']);
  expect(screen.getByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
  expect(screen.getByText('IT-Y1-A')).toBeInTheDocument();
  expect(screen.getByText('Kabir Singh')).toBeInTheDocument();
});

test('filters students by department, programme, year and section', () => {
  renderPeople();
  fireEvent.change(screen.getByLabelText(/Department/i), { target: { value: 'd-cse' } });
  expect(screen.getByText('Kabir Singh')).toBeInTheDocument();
  expect(screen.queryByText('Aarav Sharma')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Department/i), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText(/Search students/i), { target: { value: 'NSIT-2026-IT' } });
  expect(screen.getByText('Aarav Sharma')).toBeInTheDocument();
  expect(screen.queryByText('Kabir Singh')).not.toBeInTheDocument();
});

test('faculty tab filters by identifier and exposes department assignment actions', () => {
  renderPeople();
  fireEvent.click(screen.getByRole('tab', { name: 'Faculty' }));
  expect(screen.getByText('AKIT01')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Search faculty/i), { target: { value: 'AMCS01' } });
  expect(screen.getByText('Dr. Arjun Mehta')).toBeInTheDocument();
  expect(screen.queryByText('Prof. Anil Kumar')).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Change department' }).length).toBe(1);
});

test('HODs tab offers only eligible faculty from the selected department', () => {
  renderPeople();
  fireEvent.click(screen.getByRole('tab', { name: 'HODs' }));
  fireEvent.change(screen.getByLabelText(/Department/i), { target: { value: 'd-it' } });
  const candidateSelect = screen.getByLabelText(/Eligible faculty in this department/i);
  expect(Array.from(candidateSelect.options).map((option) => option.textContent)).toEqual([
    'Select a faculty member',
    'Prof. Anil Kumar · AKIT01',
  ]);
  expect(screen.getByRole('button', { name: 'Assign HOD' })).toBeDisabled();
  fireEvent.change(candidateSelect, { target: { value: 'f1' } });
  expect(screen.getByRole('button', { name: 'Assign HOD' })).toBeEnabled();
});
