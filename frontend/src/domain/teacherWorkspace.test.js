import {
  assignedSections,
  bookingEligibility,
  currentPeriodState,
  defaultTeacherTerm,
  facultyDayTimetable,
  facultyScheduleSummary,
  facultyWeekTimetable,
  operationalRestrictions,
  ownReservations,
  reservationLifecycle,
  resolveFacultyIdentity,
} from './teacherWorkspace';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const term = { id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' };
const periods = [
  { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
  { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '11:15:00', is_active: true },
  { id: 'p3', term_id: 't1', period_number: 3, display_name: 'Period 3', starts_at: '11:30:00', ends_at: '12:30:00', is_active: true },
];
const complete = [{ id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' }];
const monday = '2026-03-02';
const entry = {
  id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00',
  faculty_id: USER_ID, room_id: 'r1', section_id: 's1', subject: 'Data Structures', subject_id: 'sub1', academic_period_id: 'p1', is_active: true,
};
const room = { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: [], is_active: true, operational_status: 'available' };
const academicData = {
  years: [{ id: 'y1', name: '2026–2027', status: 'active' }],
  terms: [term],
  sections: [{ id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true }],
  subjects: [{ id: 'sub1', code: 'CS101', name: 'Data Structures' }],
  periods,
  completeness: complete,
  departments: [{ id: 'dept-it', code: 'IT', name: 'Information Technology' }],
  facultyProfiles: [{ id: USER_ID, display_name: 'Dr. John Peter', staff_identifier: 'JPIT01', department_id: 'dept-it' }],
};

describe('resolveFacultyIdentity', () => {
  test('verifies only an exact authenticated user id linked to a faculty profile', () => {
    const identity = resolveFacultyIdentity({ userId: USER_ID, academicData, academicSchema: { available: true } });
    expect(identity).toMatchObject({ status: 'verified', facultyId: USER_ID, displayName: 'Dr. John Peter', staffIdentifier: 'JPIT01', department: 'Information Technology', profileFields: 'available' });
  });

  test('does not infer identity from a directory name or another faculty record', () => {
    const other = resolveFacultyIdentity({ userId: 'not-the-faculty-id', academicData: { ...academicData, facultyProfiles: [{ id: 'someone-else', display_name: 'Dr. John Peter' }] }, academicSchema: { available: true } });
    expect(other.status).toBe('unverified');
    expect(other.facultyId).toBeNull();
  });

  test('reports restricted profile fields for directory-only identities', () => {
    const identity = resolveFacultyIdentity({ userId: USER_ID, academicData: { ...academicData, facultyProfiles: [{ id: USER_ID, display_name: 'Dr. John Peter' }] }, academicSchema: { available: true } });
    expect(identity).toMatchObject({ status: 'verified', staffIdentifier: null, department: null, profileFields: 'restricted' });
  });

  test('treats unloaded or failed directory data as unavailable, never verified', () => {
    expect(resolveFacultyIdentity({ userId: USER_ID, academicData, academicSchema: { available: false, error: 'Migration missing' } }).status).toBe('unavailable');
    expect(resolveFacultyIdentity({ userId: USER_ID, academicData, academicSchema: { available: true, academicDataError: 'Academic reference data could not be loaded.' } }).status).toBe('unavailable');
    expect(resolveFacultyIdentity({ userId: '', academicData, academicSchema: { available: true } }).status).toBe('unauthenticated');
  });
});

describe('bookingEligibility', () => {
  test('allows only verified Faculty, HOD and Administrator roles and fails closed otherwise', () => {
    expect(bookingEligibility({ role: 'faculty', roleVerified: false })).toMatchObject({ status: 'unknown', allowed: false, priorityAllowed: false });
    expect(bookingEligibility({ role: 'admin', roleVerified: false }).allowed).toBe(false);
    expect(bookingEligibility({ role: 'faculty', roleVerified: true })).toMatchObject({ status: 'eligible', allowed: true, priorityAllowed: false });
    expect(bookingEligibility({ role: 'hod', roleVerified: true })).toMatchObject({ status: 'eligible', allowed: true, priorityAllowed: false });
    expect(bookingEligibility({ role: 'admin', roleVerified: true })).toMatchObject({ status: 'eligible', allowed: true, priorityAllowed: true });
    expect(bookingEligibility({ role: 'student', roleVerified: true }).allowed).toBe(false);
    expect(bookingEligibility({ role: 'suspended', roleVerified: true }).allowed).toBe(false);
    expect(bookingEligibility({ role: 'unassigned', roleVerified: true }).allowed).toBe(false);
    expect(bookingEligibility({ role: 'event_organizer', roleVerified: true }).allowed).toBe(false);
  });
});

describe('currentPeriodState', () => {
  test('resolves the campus-local period boundary as a half-open interval', () => {
    const now = new Date('2026-03-02T04:00:00Z'); // 09:30 IST
    expect(currentPeriodState({ periods, now, timeZone: 'Asia/Kolkata' })).toMatchObject({ status: 'in-period', period: { id: 'p1' } });
    const boundary = new Date('2026-03-02T04:30:00Z'); // 10:00 IST
    const between = currentPeriodState({ periods, now: boundary, timeZone: 'Asia/Kolkata' });
    expect(between.status).toBe('between');
    expect(between.nextPeriod.id).toBe('p2');
    expect(currentPeriodState({ periods: [], now, timeZone: 'Asia/Kolkata' }).status).toBe('unconfigured');
  });
});

describe('facultyDayTimetable', () => {
  test('marks scheduled teaching and only infers free periods when the scope is complete', () => {
    const day = facultyDayTimetable({ facultyId: USER_ID, term, periods, entries: [entry], completeness: complete, date: monday, dataReady: true });
    expect(day.status).toBe('ready');
    expect(day.rows.map((row) => row.status)).toEqual(['teaching', 'free', 'free']);
    expect(day.rows[0].entry.subject).toBe('Data Structures');
  });

  test('keeps empty periods unknown while completeness is not confirmed', () => {
    const day = facultyDayTimetable({ facultyId: USER_ID, term, periods, entries: [entry], completeness: [{ term_id: 't1', scope_type: 'institution', status: 'in_progress' }], date: monday, dataReady: true });
    expect(day.rows.map((row) => row.status)).toEqual(['teaching', 'unknown', 'unknown']);
  });

  test('never shows another faculty member\'s class and ignores dates outside the term', () => {
    const other = { ...entry, id: 'e2', faculty_id: 'other', period: 2, academic_period_id: 'p2', starts_at: '10:15:00', ends_at: '11:15:00' };
    const day = facultyDayTimetable({ facultyId: USER_ID, term, periods, entries: [entry, other], completeness: complete, date: monday, dataReady: true });
    expect(day.rows[1].status).toBe('free');
    expect(day.rows[1].entry).toBeNull();
    const outside = facultyDayTimetable({ facultyId: USER_ID, term, periods, entries: [entry], completeness: complete, date: '2027-02-01', dataReady: true });
    expect(outside.status).toBe('outside-term');
    expect(outside.rows).toEqual([]);
  });
});

describe('facultyWeekTimetable', () => {
  test('builds all weekdays from the shared availability engine', () => {
    const week = facultyWeekTimetable({ facultyId: USER_ID, term, periods, entries: [entry], completeness: complete, dataReady: true });
    expect(week.status).toBe('ready');
    expect(week.days).toHaveLength(7);
    expect(week.days[0].cells.map((cell) => cell.status)).toEqual(['teaching', 'free', 'free']);
    expect(week.days[1].cells.every((cell) => cell.status === 'free')).toBe(true);
    const incomplete = facultyWeekTimetable({ facultyId: USER_ID, term, periods, entries: [entry], completeness: [], dataReady: true });
    expect(incomplete.days[1].cells.every((cell) => cell.status === 'unknown')).toBe(true);
  });
});

describe('facultyScheduleSummary', () => {
  test('distinguishes today, current and next scheduled classes using campus time', () => {
    const morning = new Date('2026-03-02T02:30:00Z'); // 08:00 IST
    const before = facultyScheduleSummary({ facultyId: USER_ID, term, periods, entries: [entry], now: morning, timeZone: 'Asia/Kolkata' });
    expect(before.todayInTerm).toBe(true);
    expect(before.todayClasses).toHaveLength(1);
    expect(before.nextClass.entry.id).toBe('e1');
    expect(before.currentClass).toBeNull();

    const second = { ...entry, id: 'e2', period: 2, academic_period_id: 'p2', starts_at: '10:15:00', ends_at: '11:15:00', subject: 'Algorithms' };
    const during = facultyScheduleSummary({ facultyId: USER_ID, term, periods, entries: [entry, second], now: new Date('2026-03-02T04:00:00Z'), timeZone: 'Asia/Kolkata' });
    expect(during.currentClass.entry.id).toBe('e1');
    expect(during.nextClass.entry.id).toBe('e2');
  });

  test('finds the next class on a later weekday and stays empty outside the term', () => {
    const tuesdayEntry = { ...entry, id: 'e3', day_of_week: 2 };
    const summary = facultyScheduleSummary({ facultyId: USER_ID, term, periods, entries: [tuesdayEntry], now: new Date('2026-03-02T06:00:00Z'), timeZone: 'Asia/Kolkata' });
    expect(summary.todayClasses).toEqual([]);
    expect(summary.nextClass.date).toBe('2026-03-03');
    const outside = facultyScheduleSummary({ facultyId: USER_ID, term, periods, entries: [tuesdayEntry], now: new Date('2027-02-01T06:00:00Z'), timeZone: 'Asia/Kolkata' });
    expect(outside.todayInTerm).toBe(false);
    expect(outside.upcomingClasses).toEqual([]);
  });

  test('excludes other faculty assignments', () => {
    const other = { ...entry, id: 'e-other', faculty_id: 'other' };
    const summary = facultyScheduleSummary({ facultyId: USER_ID, term, periods, entries: [entry, other], now: new Date('2026-03-02T02:30:00Z'), timeZone: 'Asia/Kolkata' });
    expect(summary.termEntryCount).toBe(1);
    expect(new Set(summary.upcomingClasses.map((item) => item.entry.id))).toEqual(new Set(['e1']));
  });
});

describe('reservations and restrictions', () => {
  const ownUpcoming = { id: 'b1', user_id: 'u1', room_id: 'r1', title: 'Study group', starts_at: '2026-03-02T05:00:00Z', ends_at: '2026-03-02T06:00:00Z', status: 'confirmed' };
  const otherBooking = { ...ownUpcoming, id: 'b2', user_id: 'u2', title: 'Other user' };
  const ownPending = { id: 'q1', user_id: 'u1', room_id: 'r1', title: 'Workshop request', starts_at: '2026-03-02T07:00:00Z', ends_at: '2026-03-02T08:00:00Z', status: 'pending' };
  const otherPending = { ...ownPending, id: 'q2', user_id: 'u2' };

  test('keeps ownership strictly filtered by authenticated user id', () => {
    const summary = ownReservations({ bookings: [ownUpcoming, otherBooking], requests: [ownPending, otherPending], userId: 'u1', now: new Date('2026-03-02T04:00:00Z') });
    expect(summary.ownBookings.map((item) => item.id)).toEqual(['b1']);
    expect(summary.ownRequests.map((item) => item.id)).toEqual(['q1']);
    expect(summary.upcoming.map((item) => item.id)).toEqual(['b1']);
    expect(summary.pendingRequests.map((item) => item.id)).toEqual(['q1']);
    expect(ownReservations({ bookings: [ownUpcoming], requests: [], userId: '', now: new Date() }).ownBookings).toEqual([]);
    expect(reservationLifecycle({ ...ownUpcoming, status: 'cancelled' }, new Date('2026-03-02T04:00:00Z'))).toBe('cancelled');
    expect(reservationLifecycle(ownUpcoming, new Date('2026-03-02T05:30:00Z'))).toBe('current');
    expect(reservationLifecycle(ownUpcoming, new Date('2026-03-02T07:00:00Z'))).toBe('completed');
  });

  test('evaluates closures and room status only for affected future classes and reservations', () => {
    const now = new Date('2026-03-02T02:30:00Z'); // 08:00 IST, before the 09:00 class
    const todayClasses = [{ entry, startsAt: new Date('2026-03-02T03:30:00Z'), endsAt: new Date('2026-03-02T04:30:00Z'), date: monday }];
    const closure = { id: 'c1', room_id: 'r1', reason: 'Maintenance', starts_at: '2026-03-02T03:00:00Z', ends_at: '2026-03-02T06:30:00Z' };
    const unrelated = { ...closure, id: 'c2', room_id: 'r2' };
    const result = operationalRestrictions({ todayClasses, ownBookings: [ownUpcoming], rooms: [room], closures: [closure, unrelated], closuresReady: true, now });
    expect(result.items.some((item) => item.kind === 'class' && item.reason.includes('Maintenance'))).toBe(true);
    expect(result.items.some((item) => item.kind === 'reservation' && item.reason.includes('Maintenance'))).toBe(true);
    expect(result.items.some((item) => item.closureId === 'c2')).toBe(false);

    const noClosureCoverage = operationalRestrictions({ todayClasses, ownBookings: [], rooms: [{ ...room, operational_status: 'maintenance' }], closures: [closure], closuresReady: false, now });
    expect(noClosureCoverage.closuresReady).toBe(false);
    expect(noClosureCoverage.items).toHaveLength(1);
    expect(noClosureCoverage.items[0].reason).toContain('maintenance');

    const endedClass = [{ ...todayClasses[0], endsAt: new Date('2026-03-02T01:00:00Z') }];
    expect(operationalRestrictions({ todayClasses: endedClass, ownBookings: [], rooms: [room], closures: [closure], closuresReady: true, now }).items).toEqual([]);
    const cancelled = { ...ownUpcoming, status: 'cancelled' };
    expect(operationalRestrictions({ todayClasses: [], ownBookings: [cancelled], rooms: [{ ...room, is_active: false }], closures: [], closuresReady: true, now }).items).toEqual([]);
  });
});

describe('assignedSections', () => {
  test('derives teaching sections from faculty entries without granting management access', () => {
    const sections = assignedSections({ facultyId: USER_ID, term, entries: [entry, { ...entry, id: 'e-other', faculty_id: 'other', section_id: 's2' }], sections: academicData.sections, subjects: academicData.subjects, rooms: [room], periods });
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ sectionId: 's1', code: 'IT-A', name: 'Section A', canManage: false });
    expect(sections[0].subjects).toEqual([{ id: 'sub1', code: 'CS101', name: 'Data Structures' }]);
    expect(sections[0].schedule[0]).toMatchObject({ day: 'Monday', subjectName: 'Data Structures', startsAt: '09:00:00' });
    expect(sections[0].schedule[0].room.code).toBe('A101');
    expect(sections[0]).not.toHaveProperty('students');
  });

  test('does not invent a section for entries from another term', () => {
    expect(assignedSections({ facultyId: USER_ID, term: { ...term, id: 'other-term' }, entries: [entry], sections: academicData.sections, subjects: academicData.subjects, rooms: [room], periods })).toEqual([]);
  });
});

describe('term selection helpers', () => {
  test('selects the active term and canonical periods only for that term', () => {
    expect(defaultTeacherTerm(academicData, monday).id).toBe('t1');
    expect(defaultTeacherTerm({ years: [], terms: [] }, monday)).toBeNull();
  });
});
