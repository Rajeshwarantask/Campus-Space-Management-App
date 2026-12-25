/*
 * Development-only fixtures for isolated visual review of authenticated workspaces.
 * They are never bundled into a production build: src/index.js imports this module behind
 * `process.env.NODE_ENV === 'development'` and a `preview` query parameter.
 */
import { campusDate } from '../domain/bookingWindow';

const TIME_ZONE = 'Asia/Kolkata';
const shiftDays = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return campusDate(date, TIME_ZONE);
};

export const PREVIEW_TIME_ZONE = TIME_ZONE;
export const PREVIEW_TODAY = shiftDays(0);

export const PREVIEW_ACCOUNT = {
  name: 'a.raman',
  email: 'a.raman@campus.edu',
  role: 'admin',
};

export const previewPolicy = {
  timezone: TIME_ZONE,
  operating_days: [1, 2, 3, 4, 5],
  normal_submission_open_time: '09:00:00',
  normal_submission_close_time: '14:00:00',
  normal_horizon_days: 30,
  eligible_roles: ['event_organizer', 'admin'],
};

export const previewRooms = [
  { id: 'room-c101', code: 'C-101', name: 'Mira Seminar Room', building: 'Aurora Block', floor: 1, capacity: 40, equipment: ['Projector', 'Whiteboard'], category: 'classroom', is_active: true, operational_status: 'available' },
  { id: 'room-c102', code: 'C-102', name: 'Alder Lecture Hall', building: 'Aurora Block', floor: 1, capacity: 120, equipment: ['Projector', 'Audio', 'Whiteboard'], category: 'classroom', is_active: true, operational_status: 'available' },
  { id: 'room-c201', code: 'C-201', name: 'Solstice Studio', building: 'Beacon Wing', floor: 2, capacity: 32, equipment: ['Whiteboard', 'Moveable tables'], category: 'classroom', is_active: true, operational_status: 'available' },
  { id: 'room-c202', code: 'C-202', name: 'Quiet Seminar Room', building: 'Beacon Wing', floor: 2, capacity: 24, equipment: ['Display screen'], category: 'classroom', is_active: false, operational_status: 'maintenance' },
  { id: 'room-l01', code: 'L-01', name: 'Optics Laboratory', building: 'Meridian Labs', floor: 1, capacity: 28, equipment: ['Projector', 'Lab benches'], category: 'laboratory', is_active: true, operational_status: 'available' },
  { id: 'room-l02', code: 'L-02', name: 'Materials Laboratory', building: 'Meridian Labs', floor: 1, capacity: 30, equipment: ['Lab benches', 'Fume hood'], category: 'laboratory', is_active: true, operational_status: 'available' },
  { id: 'room-l03', code: 'L-03', name: 'Computation Laboratory', building: 'Meridian Labs', floor: 2, capacity: 45, equipment: ['Projector', 'Workstations'], category: 'laboratory', is_active: true, operational_status: 'available' },
  { id: 'room-x01', code: 'X-01', name: 'Atrium Multipurpose Hall', building: 'Aurora Block', floor: 0, capacity: 80, equipment: ['Audio'], category: 'unclassified', is_active: true, operational_status: 'available' },
  { id: 'room-s01', code: 'S-01', name: 'Senate Hall', building: 'Aurora Block', floor: 0, capacity: 180, equipment: ['Projector', 'Audio', 'Stage'], category: 'seminar_hall', is_active: true, operational_status: 'available' },
];

export const previewAcademicData = {
  years: [{ id: 'year-current', name: '2026–27', starts_on: shiftDays(-120), ends_on: shiftDays(150), status: 'active' }],
  terms: [
    { id: 'term-current', name: 'Odd semester', academic_year_id: 'year-current', starts_on: shiftDays(-60), ends_on: shiftDays(60), status: 'active' },
  ],
  periods: [
    { id: 'p1', term_id: 'term-current', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
    { id: 'p2', term_id: 'term-current', period_number: 2, display_name: 'Period 2', starts_at: '10:00:00', ends_at: '11:00:00', is_active: true },
    { id: 'p3', term_id: 'term-current', period_number: 3, display_name: 'Period 3', starts_at: '11:15:00', ends_at: '12:15:00', is_active: true },
    { id: 'p4', term_id: 'term-current', period_number: 4, display_name: 'Period 4', starts_at: '12:15:00', ends_at: '13:15:00', is_active: true },
    { id: 'p5', term_id: 'term-current', period_number: 5, display_name: 'Period 5', starts_at: '14:00:00', ends_at: '15:00:00', is_active: true },
    { id: 'p6', term_id: 'term-current', period_number: 6, display_name: 'Period 6', starts_at: '15:00:00', ends_at: '16:00:00', is_active: true },
  ],
  subjects: [
    { id: 'sub-cs201', code: 'CS201', name: 'Algorithms', department: 'Computing' },
    { id: 'sub-ph110', code: 'PH110', name: 'Optics', department: 'Physical sciences' },
    { id: 'sub-me305', code: 'ME305', name: 'Materials', department: 'Engineering' },
    { id: 'sub-hs101', code: 'HS101', name: 'Academic writing', department: 'Humanities' },
  ],
  sections: [
    { id: 'sec-a', term_id: 'term-current', code: 'CS-2A', name: 'A', subject_id: 'sub-cs201', strength: 48, year_of_study: 2, department_id: 'dept-cs', programme_id: 'prog-btech-cse', cohort_id: 'cohort-2026', is_active: true },
    { id: 'sec-b', term_id: 'term-current', code: 'PH-1B', name: 'B', subject_id: 'sub-ph110', strength: 36, year_of_study: 2, department_id: 'dept-cs', programme_id: 'prog-btech-cse', cohort_id: 'cohort-2026', is_active: true },
    { id: 'sec-c', term_id: 'term-current', code: 'ME-3C', name: 'C', subject_id: 'sub-me305', strength: 42, year_of_study: 3, is_active: true },
  ],
  facultyProfiles: [],
  institutions: [{ id: 'inst-1', code: 'NSI', name: 'Northstar Institute', is_active: true }],
  departments: [{ id: 'dept-cs', institution_id: 'inst-1', code: 'CSE', name: 'Computer Science and Engineering', is_active: true }],
  programmes: [{ id: 'prog-btech-cse', department_id: 'dept-cs', code: 'BTECH-CSE', name: 'B.Tech Computer Science', duration_years: 4, is_active: true }],
  cohorts: [{ id: 'cohort-2026', programme_id: 'prog-btech-cse', label: '2026 intake', is_active: true }],
  departmentAssignments: [],
  structure: { available: true, schemaMissing: false, error: '' },
  completeness: [
    { term_id: 'term-current', scope_type: 'institution', status: 'complete' },
    { term_id: 'term-current', scope_type: 'section', section_id: 'sec-a', status: 'published' },
    { term_id: 'term-current', scope_type: 'section', section_id: 'sec-b', status: 'complete' },
    { term_id: 'term-current', scope_type: 'section', section_id: 'sec-c', status: 'draft' },
  ],
};

const buildEntries = () => {
  const rows = [
    ['room-c101', 'p2', 'sec-a', 'fac-1', 'sub-cs201'],
    ['room-c102', 'p1', 'sec-a', 'fac-2', 'sub-cs201'],
    ['room-c201', 'p3', 'sec-a', 'fac-3', 'sub-hs101'],
    ['room-l01', 'p1', 'sec-b', 'fac-4', 'sub-ph110'],
    ['room-l02', 'p3', 'sec-b', 'fac-5', 'sub-me305'],
    ['room-l03', 'p4', 'sec-a', 'fac-1', 'sub-cs201'],
    ['room-l01', 'p5', 'sec-b', 'fac-4', 'sub-ph110'],
  ];
  const periods = Object.fromEntries(previewAcademicData.periods.map((period) => [period.id, period]));
  const entries = [];
  [1, 2, 3, 4, 5].forEach((day) => {
    rows.forEach(([roomId, periodId, sectionId, facultyId, subjectId], index) => {
      entries.push({
        id: `entry-${day}-${index}`,
        term_id: 'term-current',
        day_of_week: day,
        period_id: periodId,
        academic_period_id: periodId,
        room_id: roomId,
        section_id: sectionId,
        faculty_id: facultyId,
        subject_id: subjectId,
        starts_at: periods[periodId].starts_at,
        ends_at: periods[periodId].ends_at,
        is_active: true,
      });
    });
  });
  return entries;
};

export const previewEntries = buildEntries();

const at = (dateOffset, time) => {
  const date = shiftDays(dateOffset);
  return `${date}T${time}:00+05:30`;
};

export const previewBookings = [
  { id: 'bk-1', room_id: 'room-c201', user_id: 'user-preview', title: 'Design review', purpose: 'Studio critique for the capstone cohort', starts_at: at(0, '14:00'), ends_at: at(0, '15:00'), status: 'confirmed', confirmation_code: 'NS-4821', checked_in_at: null, booking_type: 'normal' },
  { id: 'bk-2', room_id: 'room-l03', user_id: 'user-preview', title: 'Robotics club', purpose: 'Weekly build session', starts_at: at(1, '15:00'), ends_at: at(1, '16:00'), status: 'confirmed', confirmation_code: 'NS-4817', checked_in_at: null, booking_type: 'normal' },
  { id: 'bk-3', room_id: 'room-c101', user_id: 'other-user', title: 'Tutorial group', purpose: 'Graduate tutorial', starts_at: at(0, '11:15'), ends_at: at(0, '12:15'), status: 'checked_in', confirmation_code: 'NS-4790', checked_in_at: at(0, '11:10'), booking_type: 'normal' },
  { id: 'bk-4', room_id: 'room-c102', user_id: 'other-user', title: 'Guest lecture', purpose: 'Open lecture on urban climate', starts_at: at(2, '10:00'), ends_at: at(2, '11:00'), status: 'pending', confirmation_code: 'NS-4795', checked_in_at: null, booking_type: 'event' },
  { id: 'bk-5', room_id: 'room-c201', user_id: 'user-preview', title: 'Reading circle', purpose: 'Cancelled by organiser', starts_at: at(-2, '12:15'), ends_at: at(-2, '13:15'), status: 'cancelled', confirmation_code: 'NS-4762', checked_in_at: null, booking_type: 'normal' },
];

export const previewClosures = [
  { id: 'cl-1', room_id: 'room-c202', reason: 'Lighting maintenance', starts_at: at(-3, '09:00'), ends_at: at(6, '17:00') },
];

export const previewAllocations = [];

export const previewRequests = [
  { id: 'req-1', user_id: 'user-preview', room_id: 'room-c102', title: 'Symposium rehearsal', purpose: 'Two-hour rehearsal with audio support', category: 'event', starts_at: at(4, '14:00'), ends_at: at(4, '16:00'), status: 'pending', decision_reason: null, created_at: at(-1, '10:00') },
  { id: 'req-2', user_id: 'user-preview', room_id: 'room-x01', title: 'Department showcase', purpose: 'Open exhibition in the atrium', category: 'priority', starts_at: at(7, '10:00'), ends_at: at(7, '13:00'), status: 'approved', decision_reason: 'Priority allocation released', created_at: at(-4, '12:00') },
];

export const previewAcademicSchema = {
  available: true,
  schemaMissing: false,
  error: '',
  timetableError: '',
  academicDataError: '',
  roomDataError: '',
};

export const todayWeekday = (() => {
  const date = new Date(`${PREVIEW_TODAY}T12:00:00Z`);
  return date.getUTCDay() || 7;
})();

export const previewPreviewResult = {
  data: previewRooms.map((room) => ({
    room_id: room.id,
    availability_status: room.is_active === false || room.operational_status !== 'available' ? 'restricted' : 'available',
    reason: room.is_active === false ? 'Room is operationally unavailable.' : '',
  })),
  error: null,
};
