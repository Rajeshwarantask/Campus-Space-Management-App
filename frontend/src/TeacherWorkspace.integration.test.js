const FACULTY_ID = '11111111-1111-4111-8111-111111111111';

jest.mock('./hooks/useAuth', () => {
  const session = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'jp@campus.edu' } };
  const signOut = jest.fn();
  return { useAuth: () => ({ session, loading: false, signOut }) };
});

jest.mock('./lib/supabase', () => {
  const chain = () => {
    const query = {};
    ['select', 'order', 'eq', 'range', 'limit', 'insert', 'update', 'delete'].forEach((method) => { query[method] = jest.fn(() => query); });
    query.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
    query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] }, error: null }));
    return query;
  };
  return { supabase: { from: jest.fn(() => chain()), rpc: jest.fn(), auth: { signOut: jest.fn() } } };
});

jest.mock('./services/academicService', () => {
  const actual = jest.requireActual('./services/academicService');
  return {
    ...actual,
    fetchAllRows: jest.fn(),
    loadAcademicData: jest.fn(),
    loadRoomsWithCategory: jest.fn(),
    loadTimetableEntries: jest.fn(),
    loadTermTimetableEntries: jest.fn(),
    loadOwnFacultyProfile: jest.fn(),
  };
});

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { supabase } from './lib/supabase';
import * as academicService from './services/academicService';

const weekdayForToday = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(`${values.year}-${values.month}-${values.day}T12:00:00Z`).getUTCDay() || 7;
};

const baseAcademicData = (facultyProfiles) => ({
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [{ id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2020-01-01', ends_on: '2100-12-31', status: 'active' }],
  sections: [{ id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true }],
  subjects: [{ id: 'sub1', code: 'CS101', name: 'Data Structures' }],
  periods: [{ id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true }],
  completeness: [{ id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' }],
  facultyProfiles,
});
const integrationEntry = () => ({
  id: 'e-int', term_id: 't1', day_of_week: weekdayForToday(), period: 1, starts_at: '09:00:00', ends_at: '10:00:00',
  faculty_id: FACULTY_ID, room_id: 'r1', section_id: 's1', subject_id: 'sub1', subject: 'Integration Test Class', academic_period_id: 'p1', is_active: true,
});
const room = { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: [], is_active: true, operational_status: 'available' };

const makeQuery = () => {
  const query = {};
  ['select', 'order', 'eq', 'range', 'limit', 'insert', 'update', 'delete'].forEach((method) => { query[method] = jest.fn(() => query); });
  query.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
  query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '09:00:00', normal_submission_close_time: '14:00:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] }, error: null }));
  return query;
};

beforeEach(() => {
  jest.clearAllMocks();
  supabase.from.mockImplementation(() => makeQuery());
  academicService.fetchAllRows.mockResolvedValue({ data: [], error: null });
  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: '', failed: [], data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]) });
  academicService.loadRoomsWithCategory.mockResolvedValue({ data: [room], error: null });
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [integrationEntry()], error: null });
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: null, error: null, restricted: true });
  supabase.rpc.mockImplementation((name) => {
    if (name === 'current_role') return Promise.resolve({ data: 'user', error: null });
    if (name === 'search_room_availability') return Promise.resolve({ data: [], error: null });
    return Promise.resolve({ data: [], error: null });
  });
});

test('App gives verified faculty the Teacher navigation and opens the teaching workspace by default', async () => {
  render(<App />);
  const primary = screen.getByRole('complementary', { name: 'Primary navigation' });
  expect(await screen.findByRole('heading', { level: 1, name: 'Teacher Workspace' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Users & permissions/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Student Workspace/i })).not.toBeInTheDocument();
  const labels = Array.from(primary.querySelectorAll('.shell-link')).map((button) => button.textContent.replace(/\d+$/, ''));
  expect(labels).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']);
  const subjects = await screen.findAllByText('Integration Test Class');
  expect(subjects.length).toBeGreaterThan(0);
  expect(screen.getAllByText('Dr. John Peter').length).toBeGreaterThan(0);
  expect(screen.queryByRole('link', { name: /Admin console/i })).not.toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');
  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByRole('heading', { name: 'Your teaching week.' })).toBeInTheDocument();
});

test('App does not add Teacher navigation for authenticated users without a faculty profile', async () => {
  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: '', failed: [], data: baseAcademicData([{ id: 'another-faculty', display_name: 'Dr. Ada Lovelace' }]) });
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Student Workspace' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Plan' })).not.toBeInTheDocument();
  expect(screen.queryByText('Dr. Ada Lovelace')).not.toBeInTheDocument();
});

test('App hides Teacher navigation when academic directory data is unavailable', async () => {
  const failedData = baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]);
  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: 'Academic reference data could not be loaded.', failed: [{ key: 'years', error: { message: 'denied' } }], data: failedData });
  render(<App />);
  await screen.findByText(/Some campus information could not be loaded/i);
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Academic records unavailable' })).toBeInTheDocument();
  await waitFor(() => expect(academicService.loadOwnFacultyProfile).not.toHaveBeenCalled());
});
