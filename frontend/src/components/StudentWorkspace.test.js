jest.mock('../services/academicService', () => ({
  loadTermTimetableEntries: jest.fn(),
  loadTimetableEntries: jest.fn(),
}));
jest.mock('../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StudentWorkspace from './StudentWorkspace';
import { supabase } from '../lib/supabase';
import * as academicService from '../services/academicService';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const term = { id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' };
const periods = [
  { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
  { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '11:15:00', is_active: true },
  { id: 'p3', term_id: 't1', period_number: 3, display_name: 'Period 3', starts_at: '11:30:00', ends_at: '12:30:00', is_active: true },
];
const rooms = [
  { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: ['Projector'], is_active: true, operational_status: 'available' },
  { id: 'r2', code: 'L201', name: 'Science Lab', building: 'B', floor: 2, capacity: 30, category: 'laboratory', equipment: [], is_active: true, operational_status: 'available' },
];
const academicData = {
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [term],
  sections: [
    { id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true },
    { id: 's2', term_id: 't1', code: 'IT-B', name: 'Section B', year_of_study: 2, is_active: true },
    { id: 's3', term_id: 't1', code: 'IT-C', name: 'Inactive Section', year_of_study: 2, is_active: false },
  ],
  subjects: [
    { id: 'sub1', code: 'CS101', name: 'Data Structures' },
    { id: 'sub2', code: 'CS102', name: 'Algorithms' },
  ],
  periods,
  completeness: [
    { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
    { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
    { id: 'c3', term_id: 't1', scope_type: 'section', section_id: 's2', status: 'in_progress' },
  ],
  facultyProfiles: [{ id: 'f1', display_name: 'Dr. John Peter' }],
};
const entries = [
  { id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e2', term_id: 't1', day_of_week: 1, period: 2, starts_at: '10:15:00', ends_at: '11:15:00', section_id: 's1', faculty_id: 'f2', room_id: 'r2', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p2', is_active: true },
  { id: 'e3', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's2', faculty_id: 'f1', room_id: 'r2', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e-tue', term_id: 't1', day_of_week: 2, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
];

const props = (overrides = {}) => ({
  session: { user: { id: USER_ID, email: 'student@campus.edu' } },
  rooms,
  availabilityRooms: rooms,
  bookings: [],
  closures: [],
  academicData,
  academicSchema: { available: true, schemaMissing: false, error: '', timetableError: '', academicDataError: '', roomDataError: '' },
  timeZone: 'Asia/Kolkata',
  timetableEntries: [],
  timetableSelection: { termId: 't1', dayOfWeek: 1 },
  timetableLoading: false,
  onScheduleQuery: jest.fn(),
  onReservationSearch: jest.fn().mockResolvedValue({ data: rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })), error: null }),
  onOpenSectionTimetable: jest.fn(),
  onRefresh: jest.fn(),
  ...overrides,
});
const renderWorkspace = (overrides = {}) => {
  const input = props(overrides);
  return { input, ...render(<StudentWorkspace {...input} />) };
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-03-02T02:30:00Z')); // Monday 08:00 IST
  academicService.loadTermTimetableEntries.mockReset();
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: entries, error: null });
  supabase.rpc.mockReset();
  supabase.rpc.mockImplementation((name) => {
    if (name === 'search_room_availability') return Promise.resolve({ data: rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })), error: null });
    return Promise.resolve({ data: [], error: null });
  });
});
afterEach(() => { jest.useRealTimers(); });

test('shows a truthful student overview, restricted navigation and read-only boundaries', async () => {
  const { input } = renderWorkspace();
  expect(await screen.findByRole('button', { name: /Browse section information/i })).toBeInTheDocument();
  expect(screen.getAllByText('Student record not linked').length).toBeGreaterThan(0);
  expect(screen.getByRole('heading', { name: 'Personal record not linked' })).toBeInTheDocument();
  expect(screen.getByText(/no authoritative student profile linked to this sign-in/i)).toBeInTheDocument();
  expect(screen.getByText('Registration number')).toBeInTheDocument();
  expect(screen.getByText('Your section')).toBeInTheDocument();
  expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Not linked').length).toBeGreaterThan(0);
  expect(screen.getByText(/Between periods · next: Period 1 at 09:00/)).toBeInTheDocument();
  expect(screen.getByText(/Personal timetable unavailable: Northstar has no student-to-section link/i)).toBeInTheDocument();
  expect(screen.getByText(/The Student Workspace is read-only/i)).toBeInTheDocument();
  expect(screen.getByText(/Northstar stores no student registry, registration-number mapping/i)).toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');

  const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
  expect(tabs).toEqual(['Overview', 'My Timetable', 'Find Resources', 'Section Information']);
  expect(screen.queryByRole('tab', { name: /Book Resources/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /Academic Planning/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Academic management/i })).not.toBeInTheDocument();
  expect(input.onReserve).toBeUndefined();
  expect(input.onRefresh).not.toHaveBeenCalled();
});

test('keeps the personal timetable unavailable and only shows the section that is explicitly chosen', async () => {
  renderWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByText(/Choose a section to view its timetable\./i)).toBeInTheDocument();
  expect(screen.getByText(/Personal timetable unavailable\./i)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Section'), { target: { value: 's1' } });
  expect(await screen.findByText(/No class is scheduled for IT-A in this complete section timetable scope/i)).toBeInTheDocument();
  expect(screen.getAllByText('Data Structures').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Algorithms').length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Faculty not available/).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: /A101 · Lecture Hall/i })).toBeInTheDocument();
  expect(screen.getByText(/Section timetable completeness:/i)).toBeInTheDocument();
  expect(screen.getByText('published')).toBeInTheDocument();
  expect(screen.queryByText('Unknown')).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Section'), { target: { value: 's2' } });
  expect(await screen.findByText('in progress')).toBeInTheDocument();
  expect(screen.getAllByText('Unknown').length).toBeGreaterThan(0);
  expect(screen.queryByText(/No class is scheduled for IT-B in this complete section timetable scope/i)).not.toBeInTheDocument();
  expect(screen.getByText(/Dr\. John Peter/)).toBeInTheDocument();
  expect(screen.getAllByText(/Periods without a recorded class are not treated as free/i).length).toBeGreaterThan(0);
});

test('shows section information derived from the shared timetable without student records', async () => {
  renderWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'Section Information' }));
  expect(await screen.findByRole('heading', { name: 'Explore sections.' })).toBeInTheDocument();
  expect(await screen.findByText(/Read-only section information/i)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'IT-B · Section B' })).toBeInTheDocument();
  expect(screen.queryByText(/Inactive Section/i)).not.toBeInTheDocument();
  expect(screen.getAllByText('Timetable complete').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Completeness in progress').length).toBeGreaterThan(0);
  expect(screen.getAllByText('CS101 · Data Structures').length).toBeGreaterThan(0);
  expect(screen.getByText(/Registration numbers, student lists, attendance and grades are not stored in Northstar/i)).toBeInTheDocument();
  expect(screen.getAllByText(/No student roster, registration numbers, attendance or grades are stored or displayed/i).length).toBeGreaterThan(0);

  const secondCard = screen.getByRole('heading', { name: 'IT-B · Section B' }).closest('article');
  fireEvent.click(within(secondCard).getByRole('button', { name: /View section timetable/i }));
  expect(await screen.findByRole('heading', { name: 'Section timetable.' })).toBeInTheDocument();
  expect(screen.getByLabelText('Section')).toHaveValue('s2');
  expect((await screen.findAllByText('Unknown')).length).toBeGreaterThan(0);
});

test('reuses shared resource discovery without offering a restricted booking handoff', async () => {
  const { input } = renderWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'Find Resources' }));
  expect(await screen.findByRole('heading', { name: 'Resource discovery.' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  expect(screen.getByText(/never submits a reservation/i)).toBeInTheDocument();
  expect((await screen.findAllByText(/Academic availability: free/i)).length).toBeGreaterThan(0);
  await waitFor(() => expect(input.onReservationSearch).toHaveBeenCalled());
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
  const openTimetable = await screen.findAllByRole('button', { name: /Open timetable/i });
  fireEvent.click(openTimetable[0]);
  expect(input.onOpenSectionTimetable).toHaveBeenCalledWith(expect.objectContaining({ termId: 't1', dayOfWeek: 1, roomId: 'r1' }));
  expect(screen.getByRole('button', { name: 'Specific lookup' })).toBeInTheDocument();
  expect(input.onReserve).toBeUndefined();
});

test('reports unavailable personal records and unavailable academic data without inventing values', async () => {
  const { input } = renderWorkspace({ academicSchema: { available: true, schemaMissing: false, error: '', timetableError: '', academicDataError: 'Academic reference data could not be loaded.', roomDataError: '' } });
  expect(await screen.findByRole('heading', { name: 'Academic records unavailable' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Personal record unavailable' })).toBeInTheDocument();
  expect(screen.getAllByText(/Academic reference data could not be loaded/i).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Refresh account data' }));
  expect(input.onRefresh).toHaveBeenCalled();
});

test('reports missing academic terms and sections instead of fabricating a timetable', async () => {
  renderWorkspace({ academicData: { ...academicData, sections: [], terms: [], years: [] } });
  expect(await screen.findByText('No term configured')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  expect(await screen.findByText('No academic term is configured.')).toBeInTheDocument();
  expect(screen.queryByText('Free academic period')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Section Information' }));
  expect(await screen.findByText('No academic term is configured.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: /Section A/ })).not.toBeInTheDocument();
});

test('surfaces timetable load failures and keeps retrying available instead of showing free periods', async () => {
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: null, error: { message: 'denied' } });
  renderWorkspace();
  fireEvent.click(screen.getByRole('tab', { name: 'My Timetable' }));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(screen.getByText(/The term timetable could not be loaded\. Classes, free periods and sections remain unknown\./)).toBeInTheDocument();
  expect(screen.queryByText(/Choose a section to view its timetable/i)).not.toBeInTheDocument();
  fireEvent.click(retry);
  await waitFor(() => expect(academicService.loadTermTimetableEntries).toHaveBeenCalledTimes(2));
  expect(screen.queryByText('Free academic period')).not.toBeInTheDocument();
});
