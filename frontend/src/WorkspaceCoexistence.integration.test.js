const FACULTY_ID = '11111111-1111-4111-8111-111111111111';

jest.mock('./hooks/useAuth', () => {
  const session = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'member@campus.edu' } };
  const signOut = jest.fn();
  return { useAuth: () => ({ session, loading: false, signOut }) };
});

jest.mock('./lib/supabase', () => {
  const chain = () => {
    const query = {};
    ['select', 'order', 'eq', 'range', 'limit', 'insert', 'update', 'delete'].forEach((method) => { query[method] = jest.fn(() => query); });
    query.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
    query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '00:00:00', normal_submission_close_time: '23:59:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] }, error: null }));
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
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from './App';
import { supabase } from './lib/supabase';
import * as academicService from './services/academicService';

const primaryNav = () => within(screen.getByRole('complementary', { name: 'Primary navigation' }));
const primaryLabels = () => primaryNav().getAllByRole('button')
  .filter((button) => button.className.includes('shell-link'))
  .map((button) => button.textContent.replace(/\d+$/, ''));

const weekdayForToday = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return new Date(`${values.year}-${values.month}-${values.day}T12:00:00Z`).getUTCDay() || 7;
};

const baseAcademicData = (facultyProfiles, extra = {}) => ({
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [{ id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2020-01-01', ends_on: '2100-12-31', status: 'active' }],
  sections: [{ id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true }],
  subjects: [{ id: 'sub1', code: 'CS101', name: 'Data Structures' }],
  periods: [{ id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true }],
  completeness: [
    { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
    { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
  ],
  facultyProfiles,
  institutions: [],
  departments: [],
  programmes: [],
  cohorts: [],
  departmentAssignments: [],
  structure: { available: false, schemaMissing: true, error: '' },
  ...extra,
});
const integrationEntry = () => ({
  id: 'e-int', term_id: 't1', day_of_week: weekdayForToday(), period: 1, starts_at: '09:00:00', ends_at: '10:00:00',
  faculty_id: 'faculty-linked', room_id: 'r1', section_id: 's1', subject_id: 'sub1', subject: 'Integration Test Class', academic_period_id: 'p1', is_active: true,
});
const room = { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: [], is_active: true, operational_status: 'available' };

const makeQuery = () => {
  const query = {};
  ['select', 'order', 'eq', 'range', 'limit', 'insert', 'update', 'delete'].forEach((method) => { query[method] = jest.fn(() => query); });
  query.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
  query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '00:00:00', normal_submission_close_time: '23:59:00', normal_horizon_days: 30, eligible_roles: ['event_organizer', 'admin'] }, error: null }));
  return query;
};

const mockRole = (role) => {
  supabase.rpc.mockImplementation((name) => {
    if (name === 'current_role') return Promise.resolve({ data: role, error: null });
    if (name === 'search_room_availability') return Promise.resolve({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
    return Promise.resolve({ data: [], error: null });
  });
};

const resolveLoad = (result) => academicService.loadAcademicData.mockResolvedValue({
  available: true,
  schemaMissing: false,
  error: '',
  failed: [],
  data: baseAcademicData([{ id: 'other-faculty', display_name: 'Dr. Ada Lovelace' }], result),
  ...result,
});

beforeEach(() => {
  jest.clearAllMocks();
  supabase.from.mockImplementation(() => makeQuery());
  academicService.fetchAllRows.mockResolvedValue({ data: [], error: null });
  resolveLoad({});
  academicService.loadRoomsWithCategory.mockResolvedValue({ data: [room], error: null });
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [integrationEntry()], error: null });
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: null, error: null, restricted: true });
  mockRole('user');
});

test('ordinary accounts receive the Student primary navigation with no booking, planning or administration', async () => {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Student Workspace' });
  expect(primaryLabels()).toEqual(['Overview', 'Search', 'Timetable']);
  expect(primaryNav().queryByRole('button', { name: /^Book/ })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Plan' })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Notes' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();

  expect((await screen.findAllByText('Student record not linked')).length).toBeGreaterThan(0);
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Overview', 'My Timetable', 'Find Resources', 'Section Information']);

  fireEvent.click(screen.getByRole('tab', { name: 'Section Information' }));
  expect(await screen.findByRole('heading', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect(await screen.findByText(/Read-only section information/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Find Resources' }));
  expect(await screen.findByRole('heading', { name: 'Explore' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByText(/Choose a section to view its timetable\./i)).toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');
});

test('students navigate to their timetable through the role primary navigation', async () => {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Student Workspace' });
  fireEvent.click(primaryNav().getByRole('button', { name: 'Timetable' }));
  expect(await screen.findByRole('heading', { name: /Section timetable/i })).toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: 'Timetable' })).toHaveAttribute('aria-current', 'page');
});

test('verified faculty receive the Teacher navigation and a teaching overview by default', async () => {
  resolveLoad({});
  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Teacher Workspace' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']);
  expect(screen.queryByRole('button', { name: /Student Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument();
  expect((await screen.findAllByText('Dr. John Peter')).length).toBeGreaterThan(0);

  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByRole('heading', { name: 'Your teaching week.' })).toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: 'Timetable' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { name: /Reserve a classroom or laboratory/i })).toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: /^Book/ })).toHaveAttribute('aria-current', 'page');
});

test('administrators keep every shared destination plus Manage and receive neither role workspace', async () => {
  mockRole('admin');
  render(<App />);
  const adminNav = await screen.findByRole('button', { name: 'Manage' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Manage']);
  expect(screen.queryByRole('button', { name: /Student Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: /^Book/ })).toBeInTheDocument();
  fireEvent.click(adminNav);
  expect(await screen.findByRole('heading', { name: 'Academics' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Academics' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Permissions' }));
  expect(await screen.findByRole('heading', { name: 'Permissions' })).toBeInTheDocument();
});

test('academic data failures keep the Student Workspace reachable with unavailable states and hide the Teacher Workspace', async () => {
  academicService.loadAcademicData.mockResolvedValue({
    available: true,
    schemaMissing: false,
    error: 'Academic reference data could not be loaded.',
    failed: [{ key: 'years', error: { message: 'denied' } }],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  render(<App />);
  await screen.findByText(/Some campus information could not be loaded/i);
  expect(await screen.findByRole('heading', { name: 'Academic records unavailable' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Personal record unavailable' })).toBeInTheDocument();
  expect(primaryLabels()).toEqual(['Overview', 'Search', 'Timetable']);
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
});

test('event organizers keep the shared Book, Search, Plan and Reservations workflows', async () => {
  mockRole('event_organizer');
  render(<App />);
  await screen.findByRole('heading', { name: 'Campus overview' });
  await waitFor(() => expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']));
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { name: 'Classrooms' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Seminar halls' }));
  expect(await screen.findByRole('heading', { name: 'Seminar halls' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'My reservations' }));
  expect(await screen.findByRole('heading', { name: 'Reservations' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Find options/i })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Explore' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Seminar halls' }));
  expect(await screen.findByRole('heading', { name: 'Seminar halls' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { name: 'Campus overview' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Analytics' }));
  expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
});

test('HOD navigation and workspace stay closed without an authoritative assignment', async () => {
  const ordinary = render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Student Workspace' });
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  ordinary.unmount();

  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  const faculty = render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Teacher Workspace' });
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  faculty.unmount();

  mockRole('admin');
  const administrator = render(<App />);
  const adminNav = await screen.findByRole('button', { name: 'Manage' });
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  fireEvent.click(adminNav);
  expect(await screen.findByRole('heading', { name: 'Academics' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  administrator.unmount();
});

test('a verified HOD receives the Department destination and department overview', async () => {
  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: baseAcademicData(
      [{ id: FACULTY_ID, display_name: 'Dr. John Peter', department_id: 'dept-it' }],
      {
        sections: [{ id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, department_id: 'dept-it', is_active: true }],
        departments: [{ id: 'dept-it', code: 'IT', name: 'Information Technology', is_active: true }],
        departmentAssignments: [{ id: 'hod-1', department_id: 'dept-it', hod_user_id: FACULTY_ID, is_active: true }],
        structure: { available: true, schemaMissing: false, error: '' },
      }
    ),
  });
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'HOD Workspace' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Department', 'Teacher Workspace']);
  expect(await screen.findByRole('heading', { name: 'Information Technology' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Department Overview' })).toHaveAttribute('aria-selected', 'true');

  fireEvent.click(primaryNav().getByRole('button', { name: 'Department' }));
  expect(screen.getByRole('tab', { name: 'Live Department Monitor' })).toHaveAttribute('aria-selected', 'true');
  expect(primaryNav().getByRole('button', { name: 'Department' })).toHaveAttribute('aria-current', 'page');
});

test('shared Reservations, Monitor, Book, Search and Plan coexist without exposing department access', async () => {
  mockRole('event_organizer');
  render(<App />);
  await screen.findByRole('heading', { name: 'Campus overview' });
  await waitFor(() => expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']));

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { name: 'Classrooms' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Explore' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'My reservations' }));
  expect(await screen.findByRole('heading', { name: 'Reservations' })).toBeInTheDocument();
  expect(screen.getByText(/Only reservations and requests owned by your signed-in account/i)).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Find options/i })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { name: 'Campus overview' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Analytics' }));
  expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
});

test('academic data failures never expose Department access and keep shared workflows reachable', async () => {
  mockRole('event_organizer');
  academicService.loadAcademicData.mockResolvedValue({
    available: true,
    schemaMissing: false,
    error: 'Academic reference data could not be loaded.',
    failed: [{ key: 'years', error: { message: 'denied' } }],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  render(<App />);
  await screen.findByText(/Some campus information could not be loaded/i);
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Find options/i })).toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Explore' })).toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { name: 'Campus overview' })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument());
});
