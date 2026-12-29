jest.mock('../../lib/supabase', () => ({
  supabase: { rpc: jest.fn(), functions: { invoke: jest.fn() } },
}));

import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { supabase } from '../../lib/supabase';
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
  expect(screen.getByText('ST26Y1IT0001')).toBeInTheDocument();
  expect(screen.getByText('B.Tech IT Y1 A')).toBeInTheDocument();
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
  expect(screen.getByText('FAC IT 01')).toBeInTheDocument();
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
    'Prof. Anil Kumar · FAC IT 01',
  ]);
  expect(screen.getByRole('button', { name: 'Assign HOD' })).toBeDisabled();
  fireEvent.change(candidateSelect, { target: { value: 'f1' } });
  expect(screen.getByRole('button', { name: 'Assign HOD' })).toBeEnabled();
});

test('declining an appointment preserves the draft and Cancel returns to the list without writing', () => {
  renderPeople();
  fireEvent.click(screen.getByRole('tab', { name: 'HODs' }));
  const department = screen.getByLabelText(/Department/i);
  fireEvent.change(department, { target: { value: 'd-it' } });
  const candidate = screen.getByLabelText(/Eligible faculty/i);
  fireEvent.change(candidate, { target: { value: 'f1' } });
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByText('Assign HOD'));
  expect(confirm).toHaveBeenCalledTimes(1);
  confirm.mockRestore();
  expect(candidate).toHaveValue('f1');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(department).toHaveValue('');
  expect(candidate).not.toBeInTheDocument();
  fireEvent.change(department, { target: { value: 'd-it' } });
  expect(screen.getByLabelText(/Eligible faculty/i)).toHaveValue('');
  expect(supabase.rpc).not.toHaveBeenCalled();
});

test('an existing HOD can be kept without replacing or ending their assignment', () => {
  const data = { ...academicData,
    departmentAssignments: [{ id: 'hod-1', department_id: 'd-it', hod_user_id: 'f1', is_active: true }],
  };
  render(<PeopleManagement academicData={data} academicSchema={{ available: true }} />);
  fireEvent.click(screen.getByRole('tab', { name: 'HODs' }));
  const department = screen.getByLabelText(/Department/i);
  fireEvent.change(department, { target: { value: 'd-it' } });
  expect(screen.getByText('Replace HOD')).toBeDisabled();
  expect(screen.getByRole('option', { name: /current HOD/ })).toBeDisabled();
  fireEvent.click(screen.getByText('Cancel'));
  expect(department).toHaveFocus();
  expect(screen.queryByText('End assignment')).toBeNull();
  expect(screen.getByText('Active assignment')).toBeInTheDocument();
  expect(screen.getByText('Prof. Anil Kumar · HOD IT 01')).toBeInTheDocument();
  expect(supabase.rpc).not.toHaveBeenCalled();
});

test('Faculty excludes current heads from totals and search until their assignment ends', () => {
  const data = { ...academicData, departmentAssignments: [
    { id: 'head', department_id: 'd-it', hod_user_id: 'f1', is_active: true },
  ] };
  const view = render(<PeopleManagement academicData={data} academicSchema={{ available: true }} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Faculty' }));
  expect(screen.getByText('1 of 1 faculty identity')).toBeInTheDocument();
  expect(screen.queryByText('Prof. Anil Kumar')).toBeNull();
  fireEvent.change(screen.getByLabelText(/Search faculty/), { target: { value: 'Anil' } });
  expect(screen.getByText('0 of 1 faculty identity')).toBeInTheDocument();
  view.rerender(<PeopleManagement academicData={academicData} academicSchema={{ available: true }} />);
  expect(screen.getByText('Prof. Anil Kumar')).toBeInTheDocument();
  expect(screen.getByText('1 of 2 faculty identities')).toBeInTheDocument();
});


test('assigns a confirmed existing sign-in with a matching department section', async () => {
  supabase.rpc.mockResolvedValueOnce({ data: [{ id: 'new-account', email: 'new@example.edu' }] })
    .mockResolvedValueOnce({ data: { role: 'student' } });
  renderPeople();
  fireEvent.click(screen.getByRole('button', { name: 'Assign existing account' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Email or account ID'), { target: { value: 'new@example.edu' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Find account' }));
  expect(await dialog.findByText('new@example.edu')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Full name'), { target: { value: 'New Student' } });
  fireEvent.change(dialog.getByLabelText('Department'), { target: { value: 'd-it' } });
  expect(dialog.queryByRole('option', { name: /CSE-Y1-B/ })).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText('Section'), { target: { value: 's-it' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Assign account' }));
  expect(await screen.findByText('New Student assigned as student.')).toBeInTheDocument();
  expect(supabase.rpc).toHaveBeenCalledWith('assign_existing_account', {
    p_user_id: 'new-account', p_role: 'student', p_display_name: 'New Student',
    p_department_id: 'd-it', p_section_id: 's-it',
  });
});
