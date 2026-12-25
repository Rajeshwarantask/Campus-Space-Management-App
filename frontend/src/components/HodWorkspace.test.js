jest.mock('../services/academicService', () => ({
  loadTermTimetableEntries: jest.fn(),
  loadTimetableEntries: jest.fn(),
}));
jest.mock('../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HodWorkspace from './HodWorkspace';
import * as academicService from '../services/academicService';
import { resolveDepartmentScope, resolveHodIdentity } from '../domain/hodWorkspace';

const USER_ID = '44444444-4444-4444-8444-444444444444';
const MONDAY_0930 = new Date('2026-03-02T04:00:00Z'); // Monday 09:30 IST
const term = { id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' };
const periods = [
  { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
  { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '11:15:00', is_active: true },
  { id: 'p3', term_id: 't1', period_number: 3, display_name: 'Period 3', starts_at: '11:30:00', ends_at: '12:30:00', is_active: true },
];
const rooms = [
  { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: ['Projector'], is_active: true, operational_status: 'available' },
  { id: 'r2', code: 'L201', name: 'Science Lab', building: 'B', floor: 2, capacity: 30, category: 'laboratory', equipment: [], is_active: true, operational_status: 'available' },
  { id: 'r3', code: 'A102', name: 'Other Room', building: 'A', floor: 1, capacity: 20, category: 'classroom', equipment: [], is_active: true, operational_status: 'available' },
];
const academicData = {
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [term],
  sections: [
    { id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true },
    { id: 's3', term_id: 't1', code: 'IT-C', name: 'Other Section', year_of_study: 1, is_active: true },
  ],
  subjects: [
    { id: 'sub1', code: 'CS101', name: 'Data Structures' },
    { id: 'sub2', code: 'CS102', name: 'Algorithms' },
  ],
  periods,
  completeness: [
    { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
    { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
  ],
  facultyProfiles: [
    { id: 'f1', display_name: 'Dr. John Peter' },
    { id: 'f2', display_name: 'Dr. Ada Lovelace' },
    { id: 'f3', display_name: 'Prof. Outside' },
  ],
};
const entries = [
  { id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e2', term_id: 't1', day_of_week: 1, period: 2, starts_at: '10:15:00', ends_at: '11:15:00', section_id: 's1', faculty_id: 'f2', room_id: 'r2', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p2', is_active: true },
  { id: 'e3', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r2', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e4', term_id: 't1', day_of_week: 1, period: 3, starts_at: '11:30:00', ends_at: '12:30:00', section_id: 's3', faculty_id: 'f3', room_id: 'r3', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p3', is_active: true },
];
const assignments = [{ hod_user_id: USER_ID, department_id: 'd1' }];
const departments = [{ id: 'd1', name: 'Computer Science' }];

const identityFor = (overrides = {}) => resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, academicData, departmentAssignments: assignments, departments, ...overrides });
const scopeFor = (membership = {}, identity = identityFor()) => resolveDepartmentScope({ identity, departmentMembership: membership });

const props = (overrides = {}) => ({
  session: { user: { id: USER_ID, email: 'hod@campus.edu' } },
  identity: identityFor(),
  departmentScope: scopeFor({ facultyIds: ['f1'], sectionIds: ['s1'], roomIds: ['r1'] }),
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
  onOpenTimetable: jest.fn(),
  onNavigatePage: jest.fn(),
  onRefresh: jest.fn(),
  ...overrides,
});
const renderWorkspace = (overrides = {}) => {
  const input = props(overrides);
  return { input, ...render(<HodWorkspace {...input} />) };
};
const cardByHeading = (name) => screen.getByRole('heading', { name }).closest('section');

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(MONDAY_0930);
  academicService.loadTermTimetableEntries.mockReset();
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: entries, error: null });
  academicService.loadTimetableEntries.mockReset();
  academicService.loadTimetableEntries.mockResolvedValue({ data: [], error: null });
});
afterEach(() => { jest.useRealTimers(); });

test('renders the HOD Workspace shell with department identity, clock and all eight areas', async () => {
  const { input } = renderWorkspace();
  expect(await screen.findByRole('heading', { level: 2, name: 'Computer Science' })).toBeInTheDocument();
  expect(screen.getByText(/Head of Department: Head of Department/)).toBeInTheDocument();
  expect(screen.getAllByText(/2026–2027 · Semester 1/).length).toBeGreaterThan(0);
  expect(screen.getByText('09:30')).toBeInTheDocument();
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    'Department Overview',
    'Live Department Monitor',
    'Faculty',
    'Academic Sections',
    'Rooms and Laboratories',
    'Reservations',
    'Academic Planning',
    'Institution Overview',
  ]);
  expect(academicService.loadTermTimetableEntries).toHaveBeenCalledWith('t1');
  expect(input.onRefresh).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('tab', { name: 'Faculty' }));
  expect(await screen.findByRole('heading', { name: 'Department faculty directory.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Academic Sections' }));
  expect(await screen.findByRole('heading', { name: 'Department sections.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Rooms and Laboratories' }));
  expect(await screen.findByRole('heading', { name: 'Department resource intelligence.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Reservations' }));
  expect(await screen.findByRole('heading', { name: 'Department reservation monitoring.' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Institution Overview' }));
  expect(await screen.findByRole('heading', { name: 'A clearer campus picture.' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Admin console/i })).not.toBeInTheDocument();
});

test('closes the workspace for accounts without an authoritative HOD assignment', async () => {
  const identity = identityFor({ departmentAssignments: [] });
  const { input } = renderWorkspace({ identity, departmentScope: resolveDepartmentScope({ identity }) });
  expect(await screen.findByRole('heading', { name: 'HOD Workspace is not available for this account' })).toBeInTheDocument();
  expect(screen.getByText(/does not infer HOD status/i)).toBeInTheDocument();
  expect(screen.getByText(/Authoritative department registry\./)).toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Computer Science' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Search campus resources' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('rooms');
  fireEvent.click(screen.getByRole('button', { name: 'Open planning' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('plan');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh account data' }));
  expect(input.onRefresh).toHaveBeenCalled();
});

test('shows unavailable department summaries instead of institution-wide numbers when membership is unavailable', async () => {
  renderWorkspace({ departmentScope: scopeFor({}) });
  expect(await screen.findByRole('heading', { name: 'Computer Science at a glance.' })).toBeInTheDocument();

  const facultyCard = cardByHeading('Department faculty');
  expect(within(facultyCard).getByText('Unavailable')).toBeInTheDocument();
  expect(within(facultyCard).getByText(/No authoritative faculty-to-department relationship exists/i)).toBeInTheDocument();
  expect(within(facultyCard).queryByText('Faculty members')).not.toBeInTheDocument();

  const sectionCard = cardByHeading('Department sections');
  expect(within(sectionCard).getByText('Unavailable')).toBeInTheDocument();
  expect(within(sectionCard).queryByText('Sections')).not.toBeInTheDocument();

  const assignmentCard = cardByHeading('Today’s department assignments');
  expect(within(assignmentCard).getByText('Unavailable')).toBeInTheDocument();
  expect(within(assignmentCard).queryByText('Assignments today')).not.toBeInTheDocument();

  const reservationCard = cardByHeading('Department reservation monitoring');
  expect(within(reservationCard).getByText('Restricted')).toBeInTheDocument();
  expect(within(reservationCard).getByText(/No department-scoped reservation access policy exists/i)).toBeInTheDocument();

  // Institution-wide content is separated and explicitly labelled.
  expect(screen.getByRole('heading', { name: 'Read-only institution overview' })).toBeInTheDocument();
  expect(screen.getAllByText(/INSTITUTION-WIDE · NOT DEPARTMENT-FILTERED/).length).toBeGreaterThan(0);
  const relationshipPanel = cardByHeading('Relationships behind these numbers');
  expect(within(relationshipPanel).getAllByText('Unavailable').length).toBeGreaterThanOrEqual(3);
  expect(within(relationshipPanel).getByText('Restricted')).toBeInTheDocument();
  expect(within(relationshipPanel).getAllByText(/Required:/).length).toBeGreaterThan(0);
});

test('computes department summaries from authoritative membership only', async () => {
  renderWorkspace();
  expect(await screen.findByRole('heading', { name: 'Computer Science at a glance.' })).toBeInTheDocument();

  const facultyCard = cardByHeading('Department faculty');
  await within(facultyCard).findByText('Faculty members');
  const facultyMetrics = within(facultyCard).getAllByRole('strong');
  expect(facultyMetrics.map((node) => node.textContent)).toEqual(['1', '1', '1', '1', '0']);

  const sectionCard = cardByHeading('Department sections');
  expect(within(sectionCard).getAllByRole('strong').map((node) => node.textContent)).toEqual(['1', '1', '0']);

  const roomCard = cardByHeading('Department resources right now');
  expect(within(roomCard).getByText('Department resources')).toBeInTheDocument();
  expect(within(roomCard).getByText('Scheduled now')).toBeInTheDocument();

  const assignmentCard = cardByHeading('Today’s department assignments');
  expect(within(assignmentCard).getAllByRole('strong').map((node) => node.textContent)).toEqual(['3', '2', '1', '2']);
  expect(within(assignmentCard).getByText('Assignments today')).toBeInTheDocument();

  fireEvent.click(within(facultyCard).getByRole('button', { name: 'Open faculty →' }));
  expect(await screen.findByRole('heading', { name: 'Department faculty directory.' })).toBeInTheDocument();
});

test('live department monitor shows department-only panels and refuses institution-wide substitution when unavailable', async () => {
  const { input, unmount } = renderWorkspace({ departmentScope: scopeFor({ facultyIds: ['f1', 'f2'], sectionIds: ['s1'] }) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Live Department Monitor' }));

  expect(await screen.findByRole('heading', { name: 'Department activity, explained.' })).toBeInTheDocument();
  const facultyPanel = screen.getByRole('heading', { name: 'Teaching and academically free periods' }).closest('section');
  expect(within(facultyPanel).getByText('Dr. John Peter')).toBeInTheDocument();
  expect(within(facultyPanel).getByText('Dr. Ada Lovelace')).toBeInTheDocument();
  expect(within(facultyPanel).queryByText('Prof. Outside')).not.toBeInTheDocument();
  expect(within(facultyPanel).getAllByText('Scheduled period').length).toBeGreaterThan(0);

  const sectionsPanel = screen.getByRole('heading', { name: 'Scheduled and free periods' }).closest('section');
  expect(within(sectionsPanel).getByText('IT-A · Section A')).toBeInTheDocument();
  expect(within(sectionsPanel).queryByText(/Other Section/)).not.toBeInTheDocument();

  const roomsPanel = screen.getByRole('heading', { name: 'Department resources' }).closest('section');
  expect(within(roomsPanel).getByText(/Rooms used by department academic assignments\./)).toBeInTheDocument();
  expect(within(roomsPanel).getByText('A101 · Lecture Hall')).toBeInTheDocument();
  expect(within(roomsPanel).getByText('L201 · Science Lab')).toBeInTheDocument();
  expect(within(roomsPanel).queryByText('A102 · Other Room')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Academic availability')).toBeInTheDocument();
  expect(screen.getByLabelText('Operational status')).toBeInTheDocument();
  expect(screen.getByLabelText('Reservation status')).toBeInTheDocument();
  await waitFor(() => expect(input.onReservationSearch).toHaveBeenCalled());

  unmount();
  renderWorkspace({ departmentScope: scopeFor({}) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Live Department Monitor' }));
  expect(await screen.findByRole('heading', { name: 'Department-scoped monitoring cannot be established' })).toBeInTheDocument();
  expect(screen.getByText(/Nothing is substituted from institution-wide data/i)).toBeInTheDocument();
  expect(screen.queryByLabelText('Academic availability')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Date')).not.toBeInTheDocument();
});

test('faculty directory reuses authorized faculty records and offers no speculative management controls', async () => {
  const { input } = renderWorkspace({ departmentScope: scopeFor({ facultyIds: ['f1'] }) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Faculty' }));

  expect(await screen.findByRole('heading', { name: 'Dr. John Peter' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Dr. Ada Lovelace' })).not.toBeInTheDocument();
  expect(screen.getByText(/Staff identifier/i)).toBeInTheDocument();
  expect(screen.getByText('Not available to your account')).toBeInTheDocument();
  expect(screen.getByText(/Not verified — no authoritative faculty-to-department relationship/i)).toBeInTheDocument();
  expect(screen.getAllByText('CS101 · Data Structures').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect((await screen.findAllByText(/Academically free period —/)).length).toBeGreaterThan(0);
  expect(screen.getAllByText('Teaching today').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: /Provision|Suspend|Activate|Edit profile|Deactivate/i })).not.toBeInTheDocument();
  expect(screen.getByText(/Faculty account provisioning, profile management, department assignment/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open faculty timetable →' }));
  expect(input.onOpenTimetable).toHaveBeenCalledWith(expect.objectContaining({ termId: 't1', facultyId: 'f1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Find resources →' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('rooms');

  fireEvent.change(screen.getByLabelText('Search faculty'), { target: { value: 'no such person' } });
  expect(await screen.findByText('No faculty match the current search or filter.')).toBeInTheDocument();
});

test('academic sections show section timetables without inventing student records', async () => {
  const { input } = renderWorkspace({ departmentScope: scopeFor({ sectionIds: ['s1'] }) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Academic Sections' }));

  expect(await screen.findByRole('heading', { name: 'IT-A · Section A' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'IT-C · Other Section' })).not.toBeInTheDocument();
  expect(screen.getByText('Timetable complete')).toBeInTheDocument();
  expect(screen.getByText('Academically free periods today: 1 · unknown: 0.')).toBeInTheDocument();
  expect(screen.getByText('Upcoming today: Period 2 at 10:15')).toBeInTheDocument();
  expect(screen.getByText(/No student roster, student count, registration number, attendance, performance metric/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open section timetable →' }));
  expect(input.onOpenTimetable).toHaveBeenCalledWith(expect.objectContaining({ termId: 't1', sectionId: 's1' }));
});

test('rooms and laboratories distinguish shared inventory, ownership and department usage', async () => {
  renderWorkspace({ departmentScope: scopeFor({ facultyIds: ['f2'] }) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Rooms and Laboratories' }));

  expect(await screen.findByRole('heading', { name: 'Department resource intelligence.' })).toBeInTheDocument();
  expect(screen.getByText(/Institution-wide inventory \(shared, not department-owned\)\./)).toBeInTheDocument();
  expect(screen.getByText('Not recorded — unavailable')).toBeInTheDocument();
  expect(screen.getByText('1 room used by department assignments')).toBeInTheDocument();
  const labCard = screen.getByRole('heading', { name: 'L201 · Science Lab' }).closest('article');
  expect(within(labCard).getByText('Used by department academic assignments')).toBeInTheDocument();
  expect(within(labCard).getByText(/Academic:/)).toBeInTheDocument();
  expect(within(labCard).getByText(/Operational:/)).toBeInTheDocument();
  expect(within(labCard).getByText(/Reservation:/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'A102 · Other Room' })).toBeInTheDocument();
});

test('rooms and laboratories limit the inventory to authoritative department membership when present', async () => {
  renderWorkspace({ departmentScope: scopeFor({ roomIds: ['r1'] }) });
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Rooms and Laboratories' }));

  expect(await screen.findByText(/Department-associated rooms and laboratories\./)).toBeInTheDocument();
  expect(screen.getByText('Authoritative department membership')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'A101 · Lecture Hall' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'L201 · Science Lab' })).not.toBeInTheDocument();
  expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(0);
});

test('department reservations stay restricted and point to personal reservations', async () => {
  const { input } = renderWorkspace();
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Reservations' }));

  expect(await screen.findByRole('heading', { name: 'Department-wide reservation visibility is restricted' })).toBeInTheDocument();
  expect(screen.getByText(/Required dependency: A server-side policy or read model exposing only the reservation records a department may see\./)).toBeInTheDocument();
  expect(screen.getByText(/No department-scoped reservation access policy exists/i)).toBeInTheDocument();
  expect(screen.getByText(/HOD approval, cancellation, modification or override actions — none are implemented\./)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Approve|Cancel|Override/i })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open my reservations →' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('bookings');
  fireEvent.click(screen.getByRole('button', { name: 'Open rooms and laboratories →' }));
  expect(await screen.findByRole('heading', { name: 'Department resource intelligence.' })).toBeInTheDocument();
});

test('academic planning reuses the shared planning engine as advisory-only with no booking handoff', async () => {
  renderWorkspace();
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Academic Planning' }));

  expect(await screen.findByRole('heading', { name: 'Plan department activities.' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Make room for your plans.' })).toBeInTheDocument();
  expect(screen.getByText('Planning is advisory')).toBeInTheDocument();
  expect(screen.getByText(/never reserves a room, changes a timetable or grants booking privileges/i)).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText('Start period'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('End period'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: /Evaluate options/i }));

  expect(await screen.findByRole('heading', { name: 'Suitable options' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue to booking/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Continue with/i })).not.toBeInTheDocument();
});

test('institution overview reuses the existing Monitor in a read-only context', async () => {
  const { input } = renderWorkspace();
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  fireEvent.click(screen.getByRole('tab', { name: 'Institution Overview' }));

  expect(await screen.findByRole('heading', { name: 'Institution-wide campus operations.' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'A clearer campus picture.' })).toBeInTheDocument();
  expect(screen.getByText(/It is not department-filtered, offers no administrator controls/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Explore analytics/i }));
  expect(await screen.findByRole('heading', { name: 'Campus activity, explained.' })).toBeInTheDocument();
  expect(screen.getByText('METRIC DEFINITIONS')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open timetable →' }));
  expect(input.onNavigatePage).toHaveBeenCalledWith('timetable', expect.objectContaining({ termId: 't1' }));
  expect(screen.queryByRole('button', { name: /Admin console|Users & permissions|Room management|Academic management/i })).not.toBeInTheDocument();
});

test('surfaces timetable load failures with retry and keeps unknown periods unknown', async () => {
  academicService.loadTermTimetableEntries.mockResolvedValue({ data: null, error: { message: 'denied' } });
  renderWorkspace();
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(/The department term timetable could not be loaded\. Classes, free periods and availability remain unknown\./);
  const retryButtons = screen.getAllByRole('button', { name: 'Retry' });
  expect(retryButtons.length).toBeGreaterThan(0);
  fireEvent.click(retryButtons[0]);
  await waitFor(() => expect(academicService.loadTermTimetableEntries).toHaveBeenCalledTimes(2));

  fireEvent.click(screen.getByRole('tab', { name: 'Live Department Monitor' }));
  expect(await screen.findByRole('heading', { name: 'Department activity, explained.' })).toBeInTheDocument();
  expect(screen.getAllByText(/could not be loaded/i).length).toBeGreaterThan(0);
});

test('shows a loading state while the department timetable request is pending', async () => {
  academicService.loadTermTimetableEntries.mockReturnValue(new Promise(() => {}));
  renderWorkspace();
  await screen.findByRole('heading', { name: 'Computer Science at a glance.' });
  expect(screen.getByText(/Loading the department term timetable/)).toBeInTheDocument();
  expect(screen.getByText('Loading')).toBeInTheDocument();
});
