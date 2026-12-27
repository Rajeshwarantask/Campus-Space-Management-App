import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

jest.mock('../lib/supabase', () => {
  const query = { insert: jest.fn(), update: jest.fn(), eq: jest.fn() };
  return { supabase: { from: jest.fn(), __query: query } };
});

import { supabase } from '../lib/supabase';
import AcademicStructurePanel from './AcademicStructurePanel';

const structure = {
  institutions: [{ id: 'i1', code: 'NSI', name: 'Northstar Institute', is_active: true }],
  departments: [
    { id: 'd1', institution_id: 'i1', code: 'IT', name: 'Information Technology', is_active: true },
    { id: 'd2', institution_id: 'i1', code: 'MGT', name: 'Management Studies', is_active: true },
  ],
  programmes: [
    { id: 'p1', department_id: 'd1', code: 'BTECH-IT', name: 'B.Tech Information Technology', duration_years: 5, is_active: true },
    { id: 'p2', department_id: 'd2', code: 'BBA', name: 'BBA', duration_years: 3, is_active: true },
  ],
  cohorts: [{ id: 'c1', programme_id: 'p1', label: '2026 intake', is_active: true }],
  sections: [{ id: 's1', code: 'IT-5A', name: 'Year 5 Section A', year_of_study: 5, department_id: 'd1', programme_id: 'p1', cohort_id: 'c1' }],
  years: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  const query = supabase.__query;
  query.insert.mockResolvedValue({ error: null });
  query.update.mockReturnValue(query);
  query.eq.mockResolvedValue({ error: null });
  supabase.from.mockReturnValue(query);
});

test('shows the migration requirement instead of write forms when structure tables are unavailable', () => {
  render(<AcademicStructurePanel academicData={{ structure: { available: false, schemaMissing: true, error: 'Institutional structure is waiting for its database migration.' } }} />);
  expect(screen.getByRole('heading', { name: 'Structure migration required' })).toBeInTheDocument();
  expect(screen.getByText(/waiting for its database migration/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Add department/i })).not.toBeInTheDocument();
});

test('presents configurable institution, department, programme and cohort records from stored data', () => {
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true, schemaMissing: false, error: '' } }} onRefresh={jest.fn()} onToast={jest.fn()} />);
  expect(screen.getByRole('heading', { name: 'Add institution' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Academic programmes' })).toBeInTheDocument();
  expect(screen.getByText(/5 year\(s\)/)).toBeInTheDocument();
  expect(screen.getByText(/3 year\(s\)/)).toBeInTheDocument();
  expect(screen.getAllByText(/B\.Tech Information Technology/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/BBA/).length).toBeGreaterThan(0);
  expect(screen.getAllByRole('option', { name: /B\.Tech Information Technology/ }).length).toBeGreaterThan(0);
});

test('creates a programme with its configured duration and refreshes the data', async () => {
  const onRefresh = jest.fn();
  const onToast = jest.fn();
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true, schemaMissing: false, error: '' } }} onRefresh={onRefresh} onToast={onToast} />);
  fireEvent.change(screen.getByLabelText('Programme department'), { target: { value: 'd2' } });
  fireEvent.change(screen.getByLabelText('Programme code'), { target: { value: 'IMBA' } });
  fireEvent.change(screen.getByLabelText('Programme name'), { target: { value: 'Integrated MBA' } });
  fireEvent.change(screen.getByLabelText('Duration in years'), { target: { value: '6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add programme' }));
  expect(supabase.from).toHaveBeenCalledWith('academic_programmes');
  const query = supabase.from.mock.results[0].value;
  expect(query.insert).toHaveBeenCalledWith({ department_id: 'd2', code: 'IMBA', name: 'Integrated MBA', duration_years: 6 });
  await waitFor(() => expect(onToast).toHaveBeenCalledWith('Academic programme saved.'));
  expect(onRefresh).toHaveBeenCalled();
});

test('rejects a programme duration that is not a whole number of years', () => {
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true, schemaMissing: false, error: '' } }} />);
  fireEvent.change(screen.getByLabelText('Programme department'), { target: { value: 'd1' } });
  fireEvent.change(screen.getByLabelText('Programme code'), { target: { value: 'MTECH' } });
  fireEvent.change(screen.getByLabelText('Programme name'), { target: { value: 'M.Tech' } });
  fireEvent.change(screen.getByLabelText('Duration in years'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add programme' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/whole number of years/i);
  expect(supabase.from).not.toHaveBeenCalledWith('academic_programmes');
});

test('links a section only to a coherent department, programme, cohort and year', async () => {
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true, schemaMissing: false, error: '' } }} />);
  fireEvent.change(screen.getByLabelText('Section'), { target: { value: 's1' } });
  expect(screen.getByLabelText('Section year of study')).toHaveValue(5);
  fireEvent.change(screen.getByLabelText('Section year of study'), { target: { value: '6' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save section links' }));
  expect(screen.getByRole('alert')).toHaveTextContent(/duration of 5 years/i);
  expect(supabase.from).not.toHaveBeenCalledWith('academic_sections');

  fireEvent.change(screen.getByLabelText('Section year of study'), { target: { value: '4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save section links' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save section links' })).toBeEnabled());
  expect(supabase.from).toHaveBeenCalledWith('academic_sections');
  const query = supabase.from.mock.results[0].value;
  expect(query.update).toHaveBeenCalledWith({ department_id: 'd1', programme_id: 'p1', cohort_id: 'c1', year_of_study: 4 });
  expect(query.eq).toHaveBeenCalledWith('id', 's1');
});

test('clears a programme and cohort that no longer belong to the chosen department', () => {
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true, schemaMissing: false, error: '' } }} />);
  fireEvent.change(screen.getByLabelText('Section'), { target: { value: 's1' } });
  fireEvent.change(screen.getByLabelText('Section department'), { target: { value: 'd2' } });
  expect(screen.getByLabelText('Section programme')).toHaveValue('');
  expect(screen.getByLabelText('Section admission cohort')).toHaveValue('');
  const programmeOptions = Array.from(screen.getByLabelText('Section programme').options).map((option) => option.textContent);
  expect(programmeOptions).toEqual(['Not linked', 'BBA · BBA']);
});

test('Cancel clears only the selected academic form', () => {
  render(<AcademicStructurePanel academicData={{ ...structure, structure: { available: true } }} />);
  fireEvent.change(screen.getByLabelText('Institution code'), { target: { value: 'NEW' } });
  fireEvent.change(screen.getByLabelText('Programme code'), { target: { value: 'MTECH' } });
  const programme = screen.getByRole('form', { name: 'Add academic programme' });
  fireEvent.click(within(programme).getByText('Cancel'));
  expect(screen.getByLabelText('Programme code')).toHaveValue('');
  expect(screen.getByLabelText('Institution code')).toHaveValue('NEW');
});
