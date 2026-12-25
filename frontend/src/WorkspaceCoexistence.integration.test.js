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
import { fireEvent, render, screen, within } from '@testing-library/react';

const primaryNav = () => within(screen.getByRole('complementary', { name: 'Primary navigation' }));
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
  completeness: [
    { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
    { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
  ],
  facultyProfiles,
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

beforeEach(() => {
  jest.clearAllMocks();
  supabase.from.mockImplementation(() => makeQuery());
  academicService.fetchAllRows.mockResolvedValue({ data: [], error: null });
  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: '', failed: [], data: baseAcademicData([{ id: 'other-faculty', display_name: 'Dr. Ada Lovelace' }]) });
  academicService.loadRoomsWithCategory.mockResolvedValue({ data: [room], error: null });
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [integrationEntry()], error: null });
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: null, error: null, restricted: true });
  mockRole('user');
});

test('ordinary accounts get a restricted Student Workspace that keeps Teacher, booking and admin workspaces closed', async () => {
  render(<App />);
  const studentNav = await screen.findByRole('button', { name: /Student Workspace/i });
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Users & permissions/i })).not.toBeInTheDocument();

  fireEvent.click(studentNav);
  expect(screen.getByRole('heading', { level: 1, name: 'Student Workspace' })).toBeInTheDocument();
  expect((await screen.findAllByText('Student record not linked')).length).toBeGreaterThan(0);
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Overview', 'My Timetable', 'Find Resources', 'Section Information']);
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Section Information' }));
  expect(await screen.findByRole('heading', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect(await screen.findByText(/Read-only section information/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'Find Resources' }));
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByText(/Choose a section to view its timetable\./i)).toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');
});

test('verified faculty keep the Teacher Workspace and do not receive the Student Workspace', async () => {
  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: '', failed: [], data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]) });
  render(<App />);
  const teacherNav = await screen.findByRole('button', { name: /Teacher Workspace/i });
  expect(screen.queryByRole('button', { name: /Student Workspace/i })).not.toBeInTheDocument();
  fireEvent.click(teacherNav);
  expect(screen.getByRole('heading', { level: 1, name: 'Teacher Workspace' })).toBeInTheDocument();
  expect((await screen.findAllByText('Dr. John Peter')).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByRole('heading', { name: 'Your teaching week.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();
});

test('administrators keep existing administrative workflows and receive neither workspace', async () => {
  mockRole('admin');
  render(<App />);
  const adminNav = await screen.findByRole('button', { name: 'Manage' });
  expect(screen.queryByRole('button', { name: /Student Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  expect(primaryNav().getByRole('button', { name: /^Book/ })).toBeInTheDocument();
  fireEvent.click(adminNav);
  expect(await screen.findByRole('heading', { name: 'Academic management.' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Academics' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Permissions' }));
  expect(await screen.findByRole('heading', { name: /Keep campus moving/i })).toBeInTheDocument();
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
  await screen.findByText(/Some sources could not be loaded/i);
  const studentNav = await screen.findByRole('button', { name: /Student Workspace/i });
  expect(screen.queryByRole('button', { name: /Teacher Workspace/i })).not.toBeInTheDocument();
  fireEvent.click(studentNav);
  expect(await screen.findByRole('heading', { name: 'Academic records unavailable' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Personal record unavailable' })).toBeInTheDocument();
});

test('shared Book, Search, Plan and Reservations workflows remain reachable next to the Student Workspace', async () => {
  render(<App />);
  await screen.findByRole('button', { name: /Student Workspace/i });
  const navLabels = screen.getAllByRole('button').map((button) => button.textContent);
  expect(navLabels.some((label) => /^Book/.test(label))).toBe(true);
  expect(navLabels.some((label) => /Plan/.test(label))).toBe(true);
  expect(navLabels.some((label) => /^Search$/.test(label))).toBe(true);
  expect(navLabels.some((label) => /Timetable/.test(label))).toBe(true);

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { name: 'Book a resource' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Make room for your plans/i })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'My reservations' }));
  expect(await screen.findByRole('heading', { name: 'Your reservations.' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Student Workspace/i }));
  expect((await screen.findAllByText('Student record not linked')).length).toBeGreaterThan(0);
});

test('ordinary accounts, verified faculty and administrators never receive the HOD Workspace without an authoritative HOD assignment', async () => {
  const ordinary = render(<App />);
  await screen.findByRole('button', { name: /Student Workspace/i });
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  ordinary.unmount();

  academicService.loadAcademicData.mockResolvedValue({ available: true, schemaMissing: false, error: '', failed: [], data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]) });
  const faculty = render(<App />);
  await screen.findByRole('button', { name: /Teacher Workspace/i });
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  faculty.unmount();

  mockRole('admin');
  const administrator = render(<App />);
  const adminNav = await screen.findByRole('button', { name: 'Manage' });
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();
  fireEvent.click(adminNav);
  expect(await screen.findByRole('heading', { name: 'Academic management.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
  administrator.unmount();
});

test('shared Reservations, Monitor, Book, Search and Plan coexist with a closed HOD Workspace', async () => {
  render(<App />);
  await screen.findByRole('button', { name: /Student Workspace/i });

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  expect(await screen.findByRole('heading', { name: 'Book a resource' })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: /^Book/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'My reservations' }));
  expect(await screen.findByRole('heading', { name: 'Your reservations.' })).toBeInTheDocument();
  expect(screen.getByText(/Only reservations and requests owned by your signed-in account are listed here/i)).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Make room for your plans/i })).toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { name: 'A clearer campus picture.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Analytics' }));
  expect(await screen.findByRole('heading', { name: 'Campus activity, explained.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
});

test('academic data failures never expose the HOD Workspace and keep existing shared workflows reachable', async () => {
  academicService.loadAcademicData.mockResolvedValue({
    available: true,
    schemaMissing: false,
    error: 'Academic reference data could not be loaded.',
    failed: [{ key: 'years', error: { message: 'denied' } }],
    data: baseAcademicData([{ id: FACULTY_ID, display_name: 'Dr. John Peter' }]),
  });
  render(<App />);
  await screen.findByText(/Some sources could not be loaded/i);
  expect(screen.queryByRole('button', { name: /HOD Workspace/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Department Overview/i })).not.toBeInTheDocument();

  fireEvent.click(primaryNav().getByRole('button', { name: 'Plan' }));
  expect(await screen.findByRole('heading', { name: /Make room for your plans/i })).toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Search' }));
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  fireEvent.click(primaryNav().getByRole('button', { name: 'Overview' }));
  expect(await screen.findByRole('heading', { name: 'A clearer campus picture.' })).toBeInTheDocument();
});
