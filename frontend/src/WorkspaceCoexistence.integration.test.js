const FACULTY_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';

jest.mock('./hooks/useAuth', () => {
  const session = { user: { id: '11111111-1111-4111-8111-111111111111', email: 'member@campus.edu' } };
  const signOut = jest.fn();
  const auth = { session, loading: false, signOut };
  return { useAuth: () => auth };
});

jest.mock('./lib/supabase', () => {
  const chain = () => {
    const query = {};
    ['select', 'order', 'eq', 'range', 'limit', 'insert', 'update', 'delete'].forEach((method) => { query[method] = jest.fn(() => query); });
    query.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
    query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '00:00:00', normal_submission_close_time: '23:59:00', normal_horizon_days: 30, eligible_roles: ['admin'] }, error: null }));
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
  .filter((button) => button.className.includes('shell-link') && !button.closest('[aria-label="Personal"]'))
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
  studentProfiles: [],
  enrollments: [],
  roleAssignments: [],
  studentProfile: null,
  studentEnrollments: [],
  structure: { available: false, schemaMissing: true, error: '' },
  ...extra,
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
  query.single = jest.fn(() => Promise.resolve({ data: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '00:00:00', normal_submission_close_time: '23:59:00', normal_horizon_days: 30, eligible_roles: ['admin'] }, error: null }));
  return query;
};

const mockRole = (role) => {
  supabase.rpc.mockImplementation((name) => {
    if (name === 'current_role') return Promise.resolve({ data: role, error: null });
    if (name === 'search_room_availability') return Promise.resolve({ data: [{ room_id: 'r1', availability_status: 'available' }], error: null });
    if (name === 'public_login_departments') return Promise.resolve({ data: [], error: null });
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
  academicService.loadRoomsWithCategory.mockResolvedValue({ data: [room], error: null, resourceFeatures: true });
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [integrationEntry()], error: null });
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: null, error: null, restricted: true });
  mockRole('student');
});

test('students receive the Student primary navigation with no booking, planning or administration', async () => {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Overview' });
  expect(primaryLabels()).toEqual(['Overview', 'Search', 'Timetable']);
  expect(primaryNav().queryByRole('button', { name: /^Book/ })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Plan' })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  for (const name of ['Notes', 'Reminders', 'Profile']) {
    expect(screen.getByRole('button', { name })).toBeEnabled();
  }

  expect((await screen.findAllByText(/No active enrolment/i)).length).toBeGreaterThan(0);
  expect(screen.queryByRole('tablist', { name: 'Student workspace areas' })).toBeNull();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByLabelText('Room code or name')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Classrooms' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Faculty' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sections' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Timetable' }));
  expect(await screen.findByText(/No active enrolment/i)).toBeInTheDocument();
});

test('students navigate to their timetable through the role primary navigation', async () => {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Overview' });
  fireEvent.click(primaryNav().getByRole('button', { name: 'Timetable' }));
  expect(await screen.findByRole('heading', { name: /Section timetable/i })).toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: 'Timetable' })).toHaveAttribute('aria-current', 'page');
});

test('verified faculty receive the Faculty navigation and faculty workspace by default', async () => {
  mockRole('faculty');
  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: {
      ...baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter', department_id: 'it' }]),
      sections: [
        { id: 's1', term_id: 't1', code: 'IT-A', name: 'IT Section A', department_id: 'it', is_active: true },
        { id: 's2', term_id: 't1', code: 'ECE-A', name: 'ECE Section A', department_id: 'ece', is_active: true },
      ],
    },
  });
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Overview' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable']);
  expect(primaryNav().queryByRole('button', { name: 'Manage' })).not.toBeInTheDocument();
  expect(primaryNav().queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
  expect((await screen.findAllByText('Dr. John Peter')).length).toBeGreaterThan(0);

  fireEvent.click(primaryNav().getByRole('button', { name: 'Timetable' }));
  expect(await screen.findByRole('heading', { name: 'Your teaching week.' })).toBeInTheDocument();
  expect(screen.queryByRole('tablist', { name: 'Faculty workspace areas' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Browse section timetables' })).toBeNull();
  expect(primaryNav().getByRole('button', { name: 'Timetable' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Classrooms' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Laboratories' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'My bookings' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'My Sections' })).toBeNull();
  expect(screen.queryByLabelText('Room type')).toBeNull();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByLabelText('Room code or name')).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'My Sections' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sections' }));
  expect(await screen.findByRole('option', { name: /IT-A/ })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /ECE-A/ })).toBeNull();
  expect(screen.queryByText(/ECE Section A/)).toBeNull();

  fireEvent.click((await screen.findAllByRole('button', { name: 'Open timetable' }))[0]);
  expect(await screen.findByLabelText('Section', {}, { timeout: 5000 })).toHaveValue('s1');
  expect(screen.getByRole('option', { name: /IT-A/ })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /ECE-A/ })).toBeNull();
});

test('faculty role without a linked faculty profile stays closed', async () => {
  mockRole('faculty');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Faculty Workspace is not available for this account' })).toBeInTheDocument();
  expect(primaryLabels()).not.toContain('Manage');
});

test('administrators receive every shared destination plus Manage and the institution overview', async () => {
  mockRole('admin');
  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: baseAcademicData(
      [{ id: FACULTY_ID, display_name: 'Dr. John Peter', department_id: 'dept-it', staff_identifier: 'JPIT01' }],
      {
        schools: [], structure: { available: true },
        departments: [{ id: 'dept-it', code: 'IT', name: 'Information Technology', is_active: true }],
        programmes: [{ id: 'prog-it', department_id: 'dept-it', code: 'BTECH-IT', name: 'B.Tech IT', is_active: true }],
        cohorts: [{ id: 'coh-1', programme_id: 'prog-it', label: '2026 Intake' }],
        studentProfiles: [{ id: STUDENT_ID, display_name: 'Aarav Sharma', registration_number: 'NSIT-2026-IT-0001', admission_cohort_id: 'coh-1' }],
        enrollments: [{ id: 'enr-1', student_id: STUDENT_ID, section_id: 's1', term_id: 't1', is_active: true }],
        roleAssignments: [{ user_id: STUDENT_ID, role: 'student', account_status: 'active' }, { user_id: FACULTY_ID, role: 'faculty', account_status: 'active' }],
      },
    ),
  });
  render(<App />);
  const adminNav = await screen.findByRole('button', { name: 'Manage' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Manage']);
  expect(primaryNav().getByRole('button', { name: /^Book/ })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Campus overview' })).toBeInTheDocument();
  expect(await screen.findByText('IT · Information Technology')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Institutional totals' })).toHaveTextContent('Students');
  expect(screen.queryByText('Institution overview')).not.toBeInTheDocument();

  fireEvent.click(adminNav);
  expect(await screen.findByRole('heading', { name: 'Academics' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'People' }));
  expect(await screen.findByRole('heading', { name: 'People' })).toBeInTheDocument();
  expect(await screen.findByRole('tab', { name: 'Students' })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByText('ST26Y2IT0001')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Faculty' }));
  expect(await screen.findByText('FAC IT 01')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'HODs' }));
  expect((await screen.findAllByText('IT · Information Technology')).length).toBeGreaterThan(0);
  expect(screen.getAllByText('No assignment').length).toBeGreaterThan(0);
  const rowManageButtons = screen.getAllByRole('button', { name: 'Manage' });
  fireEvent.click(rowManageButtons[rowManageButtons.length - 1]);
  expect(await screen.findByRole('heading', { name: 'Information Technology' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: /Eligible faculty in this department/i })).toBeInTheDocument();
});

test('suspended and unassigned accounts receive no navigation or workspaces', async () => {
  mockRole('suspended');
  const view = render(<App />);
  expect(await screen.findByRole('heading', { name: 'Account suspended' })).toBeInTheDocument();
  expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).not.toBeInTheDocument();
  view.unmount();

  mockRole('unassigned');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'No institutional access' })).toBeInTheDocument();
  expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).not.toBeInTheDocument();
});

test('academic data failures keep the Student Workspace reachable with unavailable states', async () => {
  academicService.loadAcademicData.mockResolvedValue({
    available: true,
    schemaMissing: false,
    error: 'Academic reference data could not be loaded.',
    failed: [{ key: 'years', error: { message: 'denied' } }],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  render(<App />);
  await screen.findByText(/Some campus information could not be loaded/i);
  expect(await screen.findByText('Personal record unavailable')).toBeInTheDocument();
  expect(primaryLabels()).toEqual(['Overview', 'Search', 'Timetable']);
  expect(screen.queryByRole('button', { name: 'Department' })).not.toBeInTheDocument();
});

test('a verified HOD receives the Department destination and department-scoped workspace', async () => {
  mockRole('hod');
  academicService.loadAcademicData.mockResolvedValue({
    available: true, schemaMissing: false, error: '', failed: [],
    data: baseAcademicData(
      [
        { id: FACULTY_ID, display_name: 'Dr. John Peter', department_id: 'dept-it', staff_identifier: 'JPIT01' },
        { id: 'faculty-2', display_name: 'Dr. Ada Lovelace', department_id: 'dept-it', staff_identifier: 'ALIT01' },
      ],
      {
        departments: [{ id: 'dept-it', code: 'IT', name: 'Information Technology', is_active: true }],
        programmes: [{ id: 'prog-it', department_id: 'dept-it', code: 'BTECH-IT', name: 'B.Tech IT', is_active: true }],
        cohorts: [{ id: 'coh-1', programme_id: 'prog-it', label: '2026 Intake' }],
        sections: [{ id: 's1', term_id: 't1', code: 'IT-Y1-A', name: 'IT Year 1 Section A', year_of_study: 1, department_id: 'dept-it', programme_id: 'prog-it', cohort_id: 'coh-1', is_active: true },
          { id: 's2', term_id: 't1', code: 'ECE-Y1-A', name: 'ECE Section A', department_id: 'dept-ece', is_active: true }],
        departmentAssignments: [{ id: 'hod-1', department_id: 'dept-it', hod_user_id: FACULTY_ID, is_active: true }],
        studentProfiles: [{ id: STUDENT_ID, display_name: 'Aarav Sharma', registration_number: 'NSIT-2026-IT-0001', admission_cohort_id: 'coh-1' }],
        enrollments: [{ id: 'enr-1', student_id: STUDENT_ID, section_id: 's1', term_id: 't1', is_active: true }],
        roleAssignments: [{ user_id: FACULTY_ID, role: 'hod', account_status: 'active' }, { user_id: STUDENT_ID, role: 'student', account_status: 'active' }],
        structure: { available: true, schemaMissing: false, error: '' },
      },
    ),
  });
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Overview' });
  expect(primaryLabels()).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Department']);
  expect(await screen.findByRole('heading', { name: 'Information Technology at a glance.' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Department Overview' })).toBeNull();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Department' }));
  expect(screen.getByRole('tab', { name: 'Faculty' })).toHaveAttribute('aria-selected', 'true');
  expect(primaryNav().getByRole('button', { name: 'Department' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(screen.getByRole('tab', { name: 'Students' }));
  expect(await screen.findByRole('heading', { name: 'Department students.' })).toBeInTheDocument();
  expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sections' }));
  expect(await screen.findByRole('option', { name: /IT-Y1-A/ })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /ECE-Y1-A/ })).toBeNull();
});

test('HOD role without an authoritative assignment stays closed', async () => {
  mockRole('hod');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'HOD Workspace is not available for this account' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByLabelText('Room code or name')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sections' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Faculty' })).toBeNull();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Timetable' }));
  expect(await screen.findByText('Department assignment unavailable.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Section')).toBeNull();
});

test('academic data failures never expose Department access to other roles', async () => {
  mockRole('faculty');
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
  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Faculty identity could not be verified' })).toBeInTheDocument());
});

test('confirmed email without an institutional role opens the directory without privileged workspaces', async () => {
  const { session } = require('./hooks/useAuth').useAuth();
  session.user.email_confirmed_at = '2026-01-01T00:00:00Z';
  try {
    mockRole('unassigned');
    render(<App />);
    expect(await screen.findByText(/A101 · Lecture Hall/)).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Primary navigation' })).toBeNull();
    expect(academicService.loadAcademicData).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Find a room'), { target: { value: 'no match' } });
    expect(screen.getByText('No matching spaces.')).toBeInTheDocument();
  } finally {
    delete session.user.email_confirmed_at;
  }
});


test('same-account session refresh preserves classroom filters, account switches reset them', async () => {
  const { useAuth } = require('./hooks/useAuth');
  const auth = useAuth();
  const original = auth.session;
  mockRole('admin');
  const view = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Book' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Filters' }));
  const capacity = screen.getByLabelText('Minimum capacity');
  fireEvent.change(capacity, { target: { value: '25' } });
  const roleChecks = () => supabase.rpc.mock.calls.filter(([name]) => name === 'current_role').length;
  const checks = roleChecks();
  auth.session = { user: { ...original.user }, access_token: 'refreshed' };
  view.rerender(<App />);
  expect(screen.getByLabelText('Minimum capacity')).toBe(capacity);
  expect(capacity).toHaveValue(25);
  expect(roleChecks()).toBe(checks);

  mockRole('student');
  auth.session = { user: { id: STUDENT_ID } };
  try {
    view.rerender(<App />);
    expect(screen.queryByLabelText('Minimum capacity')).not.toBeInTheDocument();
    await waitFor(() => expect(roleChecks()).toBe(checks + 1));
    expect(academicService.loadAcademicData).toHaveBeenCalledWith(false, STUDENT_ID, false);
  } finally {
    auth.session = original;
  }
});

test('personal navigation opens full pages and returns to the previous workspace navigation', async () => {
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Overview' });
  for (const name of ['Profile', 'Notes', 'Reminders']) {
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('heading', { level: 1, name })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: 'Campus overview' })).not.toBeInTheDocument();
  }
  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
});
