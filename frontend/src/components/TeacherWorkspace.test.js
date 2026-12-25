jest.mock('../services/academicService', () => ({
  loadTermTimetableEntries: jest.fn(),
  loadOwnFacultyProfile: jest.fn(),
  loadTimetableEntries: jest.fn(),
}));
jest.mock('../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TeacherWorkspace from './TeacherWorkspace';
import { supabase } from '../lib/supabase';
import * as academicService from '../services/academicService';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-03-02';
const identity = { status: 'verified', facultyId: USER_ID, displayName: 'Dr. John Peter', staffIdentifier: 'JPIT01', department: 'Information Technology', profileFields: 'available', reason: '' };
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
const completeScope = [{ id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' }];
const academicData = {
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [term],
  sections: [{ id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true }],
  subjects: [{ id: 'sub1', code: 'CS101', name: 'Data Structures' }],
  periods,
  completeness: completeScope,
  facultyProfiles: [{ id: USER_ID, display_name: 'Dr. John Peter', staff_identifier: 'JPIT01', department: 'Information Technology' }],
};
const entries = [
  { id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', faculty_id: USER_ID, room_id: 'r1', section_id: 's1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e-tue', term_id: 't1', day_of_week: 2, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', faculty_id: USER_ID, room_id: 'r2', section_id: 's1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e-other', term_id: 't1', day_of_week: 1, period: 2, starts_at: '10:15:00', ends_at: '11:15:00', faculty_id: 'other-faculty', room_id: 'r1', section_id: 's1', subject_id: 'sub1', subject: 'Other Faculty Class', academic_period_id: 'p2', is_active: true },
];
const ownBooking = { id: 'b1', user_id: USER_ID, room_id: 'r1', title: 'Algorithms review', starts_at: '2026-03-02T05:00:00Z', ends_at: '2026-03-02T06:00:00Z', status: 'confirmed', confirmation_code: 'ABC123', purpose: 'Revision' };
const otherBooking = { id: 'b2', user_id: 'another-user', room_id: 'r1', title: 'Another user private meeting', starts_at: '2026-03-02T07:00:00Z', ends_at: '2026-03-02T08:00:00Z', status: 'confirmed', confirmation_code: 'PRIVATE1' };
const ownPending = { id: 'q1', user_id: USER_ID, room_id: 'r1', title: 'Workshop request', starts_at: '2026-03-04T05:00:00Z', ends_at: '2026-03-04T06:00:00Z', status: 'pending', purpose: 'Workshop' };
const otherPending = { id: 'q2', user_id: 'another-user', room_id: 'r1', title: 'Other user request', starts_at: '2026-03-05T05:00:00Z', ends_at: '2026-03-05T06:00:00Z', status: 'pending' };

const props = (overrides = {}) => ({
  session: { user: { id: USER_ID, email: 'jp@campus.edu' } },
  identity,
  role: 'user',
  roleVerified: true,
  rooms,
  availabilityRooms: rooms,
  bookings: [ownBooking, otherBooking],
  bookingRequests: [ownPending, otherPending],
  closures: [],
  academicData,
  academicSchema: { available: true },
  timeZone: 'Asia/Kolkata',
  policy: { timezone: 'Asia/Kolkata', operating_days: [1, 2, 3, 4, 5], normal_submission_open_time: '00:00:00', normal_submission_close_time: '23:59:00' },
  timetableEntries: entries,
  timetableSelection: { termId: 't1', dayOfWeek: 1 },
  timetableLoading: false,
  mode: 'normal',
  setMode: jest.fn(),
  safeTimeZone: (value) => value || 'Asia/Kolkata',
  getBookingWindowStatus: jest.fn(() => ({ status: 'OPEN', message: 'Open for submissions' })),
  onScheduleQuery: jest.fn(),
  onReservationSearch: jest.fn().mockResolvedValue({ data: rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })), error: null }),
  onReserve: jest.fn(),
  onCancel: jest.fn(),
  onCheckIn: jest.fn(),
  onRefresh: jest.fn(),
  onBookingsRefresh: jest.fn(),
  onNavigatePage: jest.fn(),
  onOpenSectionTimetable: jest.fn(),
  ...overrides,
});
const renderWorkspace = (overrides = {}) => {
  const input = props(overrides);
  return { input, ...render(<TeacherWorkspace {...input} />) };
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-03-02T02:30:00Z')); // Monday 08:00 IST
  academicService.loadTermTimetableEntries.mockReset();
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: entries, error: null });
  academicService.loadOwnFacultyProfile.mockReset();
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: null, error: null, restricted: true });
  academicService.loadTimetableEntries.mockReset();
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
  supabase.rpc.mockReset();
  supabase.rpc.mockImplementation((name) => {
    if (name === 'search_room_availability') return Promise.resolve({ data: rooms.map((room) => ({ room_id: room.id, availability_status: 'available' })), error: null });
    return Promise.resolve({ data: [], error: null });
  });
});
afterEach(() => { jest.useRealTimers(); });

test('verified faculty see a personalized overview with today, next class, free periods and authorized personal data only', async () => {
  const { input } = renderWorkspace();
  expect(screen.getAllByText('Dr. John Peter').length).toBeGreaterThan(0);
  expect(screen.getByText('JPIT01')).toBeInTheDocument();
  expect(screen.getByText('Information Technology')).toBeInTheDocument();
  expect(screen.getAllByText(/Semester 1/).length).toBeGreaterThan(0);
  expect(await screen.findByText(/Data Structures · Period 1/)).toBeInTheDocument();
  expect(screen.getAllByText(/09:00–10:00/).length).toBeGreaterThan(0);
  const todayCard = screen.getByRole('heading', { name: /Today.s assigned classes/ }).closest('section');
  expect(within(todayCard).getByText('Scheduled only')).toBeInTheDocument();
  expect(within(todayCard).getByText('Data Structures')).toBeInTheDocument();
  expect(within(todayCard).getByText(/Scheduled timetable entries only\. This is not attendance or evidence of physical occupancy\./)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '2 free periods' })).toBeInTheDocument();
  expect(screen.getByText(/Free academic periods today/i)).toBeInTheDocument();
  expect(screen.getByText(/It does not mean the teacher is physically present or available for meetings/i)).toBeInTheDocument();
  expect(screen.getAllByText('A101 · Lecture Hall').length).toBeGreaterThan(0);
  expect(screen.getAllByText('L201 · Science Lab').length).toBeGreaterThan(0);
  expect(screen.getByText('Algorithms review')).toBeInTheDocument();
  expect(screen.queryByText('Another user private meeting')).not.toBeInTheDocument();
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.queryByText('Other user request')).not.toBeInTheDocument();
  expect(screen.getByText(/No room-status restriction was found for today/)).toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');
  expect(academicService.loadOwnFacultyProfile).not.toHaveBeenCalled();
  expect(input.onReserve).not.toHaveBeenCalled();
});

test('overview surfaces operational restrictions affecting classes and reservations and reports closure coverage gaps', async () => {
  const closures = [{ id: 'cl1', room_id: 'r1', reason: 'Electrical maintenance', starts_at: '2026-03-02T03:00:00Z', ends_at: '2026-03-02T06:30:00Z' }];
  const { unmount } = renderWorkspace({ closures });
  expect(await screen.findByText(/Closure: Electrical maintenance\./)).toBeInTheDocument();
  expect(screen.getAllByText(/Assigned class: Data Structures|Personal reservation: Algorithms review/).length).toBeGreaterThanOrEqual(1);
  expect(screen.getAllByRole('button', { name: /Inspect room/i }).length).toBeGreaterThan(0);
  unmount();
  renderWorkspace({ closuresError: 'Closure records could not be loaded.' });
  await screen.findByText(/Data Structures · Period 1/);
  expect(screen.getByText(/Closure records could not be loaded, so closure coverage is unverified/i)).toBeInTheDocument();
});

test('unverified faculty identity blocks the workspace, explains missing personal data and offers only non-personalized tools', () => {
  const blockedIdentity = { status: 'unverified', facultyId: null, displayName: null, staffIdentifier: null, department: null, profileFields: 'unavailable', reason: 'No authoritative faculty profile is linked to this sign-in.' };
  const { input } = renderWorkspace({ identity: blockedIdentity });
  expect(screen.getByRole('heading', { name: 'Teacher Workspace is not available for this account' })).toBeInTheDocument();
  expect(screen.getByText('No authoritative faculty profile is linked to this sign-in.')).toBeInTheDocument();
  expect(screen.getByText(/Northstar did not select or infer a faculty member/i)).toBeInTheDocument();
  expect(screen.getByText(/Personalized teaching information is unavailable: today.s classes, next scheduled class, free academic periods, your timetable and your sections/i)).toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(screen.queryByText('Dr. John Peter')).not.toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Search campus resources' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('rooms');
  fireEvent.click(screen.getByRole('button', { name: 'Open planning' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('plan');
});

test('unavailable directory data prevents false verification and allows a retry', () => {
  const { input } = renderWorkspace({ identity: undefined, academicSchema: { available: true, academicDataError: 'Academic reference data could not be loaded.' } });
  expect(screen.getByRole('heading', { name: 'Teacher identity could not be verified' })).toBeInTheDocument();
  expect(screen.getByText('Academic reference data could not be loaded.')).toBeInTheDocument();
  expect(screen.getByText(/Personalized teaching information is unavailable/i)).toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(academicService.loadTermTimetableEntries).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh account data' }));
  expect(input.onRefresh).toHaveBeenCalled();
});

test('restricted profile fields keep faculty verification and explain why staff details are unavailable', async () => {
  const restricted = { ...identity, staffIdentifier: null, department: null, profileFields: 'restricted' };
  renderWorkspace({ identity: restricted });
  await screen.findByText(/Data Structures · Period 1/);
  await waitFor(() => expect(screen.getAllByText('Not available to your account').length).toBeGreaterThanOrEqual(1));
  expect(screen.getByText(/not readable by teacher accounts under current database policies/i)).toBeInTheDocument();
  expect(screen.getByText('Profile fields not available to your account')).toBeInTheDocument();
  expect(academicService.loadOwnFacultyProfile).toHaveBeenCalledWith(USER_ID);
});

test('shows staff identifier and department when the self-profile read is permitted', async () => {
  const restricted = { ...identity, staffIdentifier: null, department: null, profileFields: 'restricted' };
  academicService.loadOwnFacultyProfile.mockResolvedValue({ data: { id: USER_ID, display_name: 'Dr. John Peter', staff_identifier: 'JPIT01', department: 'Information Technology' }, error: null, restricted: false });
  renderWorkspace({ identity: restricted });
  await waitFor(() => expect(screen.getByText('JPIT01')).toBeInTheDocument());
  expect(screen.getAllByText('Information Technology').length).toBeGreaterThan(0);
});

test('my timetable shows daily classes, free periods with complete scope, weekly view and date navigation', async () => {
  renderWorkspace({ section: 'timetable' });
  const daily = await screen.findByLabelText('Daily teaching timetable');
  expect(screen.getByLabelText('Academic year').value).toBe('y1');
  expect(screen.getByLabelText('Term').value).toBe('t1');
  const rows = within(daily).getAllByRole('listitem');
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent('Data Structures');
  expect(rows[0]).toHaveTextContent('Scheduled class');
  expect(rows[0]).toHaveTextContent('IT-A · Section A');
  expect(rows[0]).toHaveTextContent('A101 · Lecture Hall');
  expect(rows[0]).not.toHaveTextContent('Other Faculty Class');
  expect(rows[1]).toHaveTextContent('Free academic period');
  expect(rows[2]).toHaveTextContent('Free academic period');
  expect(within(daily).queryByText(/Other Faculty Class/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Week' }));
  const week = screen.getByRole('table', { name: 'Weekly teaching timetable' });
  expect(within(week).getAllByRole('columnheader')).toHaveLength(8);
  expect(within(week).getAllByText('Data Structures').length).toBeGreaterThanOrEqual(2);
  fireEvent.click(screen.getByRole('button', { name: 'Day' }));

  fireEvent.change(screen.getByLabelText('Timetable date'), { target: { value: '2026-03-03' } });
  const tuesday = screen.getByLabelText('Daily teaching timetable');
  expect(within(tuesday).getAllByRole('listitem')[0]).toHaveTextContent('Data Structures');
  expect(within(tuesday).getAllByRole('listitem')[0]).toHaveTextContent('L201 · Science Lab');

  fireEvent.change(screen.getByLabelText('Timetable date'), { target: { value: '2026-03-04' } });
  const wednesday = screen.getByLabelText('Daily teaching timetable');
  expect(within(wednesday).queryByText('Data Structures')).not.toBeInTheDocument();
  expect(within(wednesday).getAllByText('Free academic period')).toHaveLength(3);

  fireEvent.change(screen.getByLabelText('Timetable date'), { target: { value: '2027-01-02' } });
  expect(screen.getByText('No timetable applies to this date.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Daily teaching timetable')).not.toBeInTheDocument();
});

test('timetable marks empty periods unknown and incomplete scopes keep free periods unavailable', async () => {
  const incomplete = { ...academicData, completeness: [{ id: 'c1', term_id: 't1', scope_type: 'institution', status: 'in_progress' }] };
  renderWorkspace({ section: 'timetable', academicData: incomplete });
  const daily = await screen.findByLabelText('Daily teaching timetable');
  const rows = within(daily).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('Scheduled class');
  expect(rows[1]).toHaveTextContent('Unknown');
  expect(rows[1]).toHaveTextContent('Timetable completeness is in progress');
  expect(within(daily).queryByText('Free academic period')).not.toBeInTheDocument();
});

test('timetable rooms open Find Resources with the selected room, date and canonical context; sections open permitted section information', async () => {
  const first = renderWorkspace({ section: 'timetable' });
  const daily = await screen.findByLabelText('Daily teaching timetable');
  fireEvent.click(within(daily).getByRole('button', { name: 'A101 · Lecture Hall' }));
  expect(first.input.onScheduleQuery).toHaveBeenCalledWith('t1', 1);
  expect(await screen.findByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  await screen.findByText(/Academic availability: occupied/i);
  expect(screen.getByLabelText('Room').value).toBe('r1');
  first.unmount();

  const second = renderWorkspace({ section: 'timetable' });
  const secondDaily = await screen.findByLabelText('Daily teaching timetable');
  fireEvent.click(within(secondDaily).getByRole('button', { name: 'IT-A · Section A' }));
  expect(screen.getByRole('heading', { name: 'Sections you teach.' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect(screen.getByText('CS101 · Data Structures')).toBeInTheDocument();
  expect(screen.getByText(/2 scheduled periods/)).toBeInTheDocument();
  expect(screen.getByText(/You teach this section\. This does not authorize you to manage the section/i)).toBeInTheDocument();
  expect(screen.getByText(/Student lists, registration numbers, attendance and performance are not implemented/i)).toBeInTheDocument();
  const sectionCard = screen.getByRole('heading', { name: 'IT-A · Section A' }).closest('article');
  expect(within(sectionCard).getAllByText(/A101/).length).toBeGreaterThan(0);
  expect(within(sectionCard).getAllByText(/L201/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Open section timetable →' }));
  expect(second.input.onOpenSectionTimetable).toHaveBeenCalledWith({ termId: 't1', sectionId: 's1', dayOfWeek: 1 });
});

test('find resources reuses shared search evidence and hands off the selected room and canonical periods to Book Resources', async () => {
  const { input } = renderWorkspace({ section: 'find' });
  const continueButtons = await screen.findAllByRole('button', { name: 'Continue to booking' });
  expect(continueButtons).toHaveLength(1);
  expect(screen.getByText(/Academic availability: occupied/i)).toBeInTheDocument();
  expect(input.onReservationSearch).toHaveBeenCalled();
  fireEvent.click(continueButtons[0]);
  expect(input.onReserve).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Reserve a classroom or laboratory.' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Book a resource' })).toBeInTheDocument();
  expect(screen.getByText(/Faculty status does not grant booking permission/i)).toBeInTheDocument();
  expect(screen.getByText(/Room selected in search: L201 · Science Lab/i)).toBeInTheDocument();
  const reserveButton = await screen.findByRole('button', { name: 'Reserve this room' });
  expect(supabase.rpc.mock.calls.every(([name]) => name === 'search_room_availability')).toBe(true);
  fireEvent.click(reserveButton);
  expect(input.onReserve).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'r2' }),
    expect.objectContaining({ date: TODAY, start: '09:00:00', end: '10:00:00', startPeriodNumber: 1, endPeriodNumber: 1, mode: 'normal' }),
  );
  expect(supabase.rpc.mock.calls.some(([name]) => name === 'reserve_booking')).toBe(false);
});

test('book resources stays unavailable when booking eligibility cannot be verified', async () => {
  const { input } = renderWorkspace({ section: 'book', roleVerified: false });
  expect(screen.getByRole('heading', { name: 'Reservation submission unavailable' })).toBeInTheDocument();
  expect(screen.getByText(/account role could not be verified/i)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Book a resource' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reserve this room' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Inspect availability in Find Resources' }));
  expect(screen.getByRole('heading', { name: 'Find the right campus resource.' })).toBeInTheDocument();
  await screen.findByText(/Academic availability: occupied/i);
  expect(input.onReserve).not.toHaveBeenCalled();
});

test('blocked accounts cannot access booking submission while faculty identity stays verified', async () => {
  renderWorkspace({ section: 'book', role: 'blocked', roleVerified: true });
  expect(await screen.findByRole('heading', { name: 'Reservation submission unavailable' })).toBeInTheDocument();
  expect(screen.getByText(/not permitted to submit reservations/i)).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Book a resource' })).not.toBeInTheDocument();
});

test('eligible roles render the shared booking workspace inside the teacher experience', async () => {
  renderWorkspace({ section: 'book' });
  expect(screen.getByRole('heading', { name: 'Reserve a classroom or laboratory.' })).toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Book a resource' })).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Reserve this room' })).toBeInTheDocument();
});

test('my reservations reuses personal management and only lists owned reservations', async () => {
  const { input } = renderWorkspace({ section: 'reservations' });
  expect(await screen.findByRole('heading', { name: 'Your reservations.' })).toBeInTheDocument();
  expect(screen.getByText('Algorithms review')).toBeInTheDocument();
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.queryByText('Another user private meeting')).not.toBeInTheDocument();
  expect(screen.queryByText('Other user request')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check in Algorithms review' }));
  expect(input.onCheckIn).toHaveBeenCalledWith('ABC123');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel Algorithms review' }));
  expect(input.onCancel).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }));
});

test('academic planning reuses the shared plan workspace and hands off canonical periods without booking', async () => {
  const { input } = renderWorkspace({ section: 'planning' });
  expect(screen.getByRole('heading', { name: 'Plan before you book.' })).toBeInTheDocument();
  expect(screen.getAllByText(/Planning is advisory/i).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Start period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: /Evaluate options/i }));
  const continueButton = await screen.findByRole('button', { name: 'Continue to booking' });
  expect(input.onReserve).not.toHaveBeenCalled();
  expect(supabase.rpc.mock.calls.some(([name]) => name === 'reserve_booking')).toBe(false);
  fireEvent.click(continueButton);
  expect(screen.getByRole('heading', { name: 'Reserve a classroom or laboratory.' })).toBeInTheDocument();
  expect(screen.getByText(/Room selected in search: A101 · Lecture Hall/i)).toBeInTheDocument();
  const reserveButton = await screen.findByRole('button', { name: 'Reserve this room' });
  expect(input.onReserve).not.toHaveBeenCalled();
  fireEvent.click(reserveButton);
  expect(input.onReserve).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'r1' }),
    expect.objectContaining({ date: TODAY, start: '09:00:00', end: '10:00:00', startPeriodNumber: 1, endPeriodNumber: 1 }),
  );
});

test('shows loading, retryable timetable errors and empty-data states without fabricating records', async () => {
  academicService.loadTermTimetableEntries.mockReturnValueOnce(new Promise(() => {}));
  const loading = renderWorkspace({ section: 'timetable' });
  expect(screen.getByRole('status')).toHaveTextContent(/Loading this term.s timetable/i);
  loading.unmount();

  academicService.loadTermTimetableEntries.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: entries, error: null });
  const errored = renderWorkspace({ section: 'timetable' });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/Timetable unavailable/i);
  fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
  expect(await screen.findByLabelText('Daily teaching timetable')).toBeInTheDocument();
  errored.unmount();

  academicService.loadTermTimetableEntries.mockResolvedValue({ data: [], error: null });
  const emptySections = renderWorkspace({ section: 'sections' });
  expect(await screen.findByText(/No assigned sections are recorded for you in Semester 1/i)).toBeInTheDocument();
  emptySections.unmount();

  renderWorkspace({ bookingsError: 'Reservation records could not be loaded.', requestsError: 'Your approval requests could not be loaded.' });
  expect(await screen.findByText('No classes are scheduled for today.')).toBeInTheDocument();
  expect(screen.getByText('3 free periods')).toBeInTheDocument();
  expect(screen.getByText(/No upcoming scheduled class is recorded for the remainder of Semester 1/i)).toBeInTheDocument();
  expect(screen.getByText('Reservation records could not be loaded.')).toBeInTheDocument();
  expect(screen.getByText('Your approval requests could not be loaded.')).toBeInTheDocument();
});

test('does not expose administrative, timetable-editing or student-record controls to teachers', async () => {
  renderWorkspace();
  await screen.findByText(/Data Structures · Period 1/);
  expect(screen.queryByText(/Academic management|Admin console|Users & permissions|Room management/i)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /approve|delete|import|edit timetable|manage users/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'My Sections' }));
  expect(await screen.findByRole('heading', { name: 'Sections you teach.' })).toBeInTheDocument();
  expect(screen.getByText(/Student lists, registration numbers, attendance and performance are not implemented/i)).toBeInTheDocument();
  expect(screen.getByText('Teaching assignment · read-only')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /student|approve|delete/i })).not.toBeInTheDocument();
});

test('navigates between all seven teacher workspace areas using the shared shell', async () => {
  const { input } = renderWorkspace();
  await screen.findByText(/Data Structures · Period 1/);
  const expected = ['Overview', 'My Timetable', 'Find Resources', 'Book Resources', 'My Reservations', 'Academic Planning', 'My Sections'];
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(expected);
  fireEvent.click(screen.getByRole('tab', { name: 'Academic Planning' }));
  expect(screen.getByRole('heading', { name: 'Plan before you book.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Book Resources' }));
  expect(screen.getByRole('heading', { name: 'Reserve a classroom or laboratory.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'My Reservations' }));
  expect(await screen.findByRole('heading', { name: 'Your reservations.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'My Sections' }));
  expect(await screen.findByRole('heading', { name: 'Sections you teach.' })).toBeInTheDocument();
  expect(input.onNavigatePage).not.toHaveBeenCalled();
});
