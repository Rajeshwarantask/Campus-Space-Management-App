import {
  STUDENT_AREAS,
  STUDENT_WORKSPACE_LIMITS,
  activeTermSections,
  defaultStudentTerm,
  resolveStudentIdentity,
  sectionCatalog,
  sectionDayTimetable,
  sectionScheduleSummary,
  sectionScopeStatus,
  sectionWeekTimetable,
  studentWorkspaceAccess,
} from './studentWorkspace';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const term = { id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' };
const periods = [
  { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
  { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '11:15:00', is_active: true },
  { id: 'p3', term_id: 't1', period_number: 3, display_name: 'Period 3', starts_at: '11:30:00', ends_at: '12:30:00', is_active: true },
];
const sections = [
  { id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true },
  { id: 's2', term_id: 't1', code: 'IT-B', name: 'Section B', year_of_study: 2, is_active: true },
  { id: 's3', term_id: 't1', code: 'IT-C', name: 'Inactive Section', is_active: false },
  { id: 's-other', term_id: 't2', code: 'OLD-A', name: 'Other Term Section', is_active: true },
];
const subjects = [
  { id: 'sub1', code: 'CS101', name: 'Data Structures' },
  { id: 'sub2', code: 'CS102', name: 'Algorithms' },
];
const rooms = [
  { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', is_active: true, operational_status: 'available' },
  { id: 'r2', code: 'L201', name: 'Science Lab', building: 'B', floor: 2, capacity: 30, category: 'laboratory', is_active: true, operational_status: 'available' },
];
const facultyProfiles = [
  { id: 'f1', display_name: 'Dr. John Peter' },
  { id: 'f2', display_name: 'Dr. Ada Lovelace' },
];
const entry = {
  id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00',
  section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true,
};
const second = {
  id: 'e2', term_id: 't1', day_of_week: 1, period: 2, starts_at: '10:15:00', ends_at: '11:15:00',
  section_id: 's1', faculty_id: 'f2', room_id: 'r2', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p2', is_active: true,
};
const otherSection = {
  id: 'e3', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00',
  section_id: 's2', faculty_id: 'f1', room_id: 'r2', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true,
};
const tuesday = { ...entry, id: 'e-tue', day_of_week: 2 };
const otherTermEntry = { ...entry, id: 'e-other-term', term_id: 't2' };
const completeness = [
  { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
  { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
  { id: 'c3', term_id: 't1', scope_type: 'section', section_id: 's2', status: 'in_progress' },
];
const monday = '2026-03-02';
const catalogInput = {
  term,
  sections,
  entries: [entry, second, otherSection, tuesday, otherTermEntry],
  subjects,
  rooms,
  periods,
  completeness,
  facultyProfiles,
  dataReady: true,
};

describe('resolveStudentIdentity', () => {
  test('requires sign-in and treats unloaded academic data as unavailable', () => {
    expect(resolveStudentIdentity({ userId: '', academicSchema: { available: true } }).status).toBe('unauthenticated');
    expect(resolveStudentIdentity({ userId: USER_ID, academicSchema: { available: false, schemaMissing: true, error: 'Migration missing' } })).toMatchObject({ status: 'unavailable', reason: 'Migration missing' });
    expect(resolveStudentIdentity({ userId: USER_ID, academicSchema: { available: true, academicDataError: 'Academic reference data could not be loaded.' } }).status).toBe('unavailable');
  });

  test('never fabricates a student, registration number or section from the account', () => {
    const identity = resolveStudentIdentity({
      userId: USER_ID,
      email: 'student@campus.edu',
      role: 'user',
      academicData: { sections, terms: [term] },
      academicSchema: { available: true },
    });
    expect(identity).toMatchObject({ status: 'not_linked', studentId: null, displayName: null, registrationNumber: null, sectionIds: [] });
    expect(identity.reason).toMatch(/no authoritative student profile/i);
  });

  test('resolves a linked student profile and only its own active section enrolment', () => {
    const identity = resolveStudentIdentity({
      userId: USER_ID,
      academicSchema: { available: true },
      academicData: {
        sections: [{ id: 's1', code: 'IT-Y1-A', term_id: 't1', is_active: true }, { id: 's2', code: 'IT-Y1-B', term_id: 't1', is_active: true }],
        studentProfile: { id: USER_ID, display_name: 'Aarav Sharma', registration_number: 'NSIT-2026-IT-0001' },
        studentEnrollments: [
          { id: 'e1', student_id: USER_ID, section_id: 's1', term_id: 't1', is_active: true },
          { id: 'e2', student_id: 'another-user', section_id: 's2', term_id: 't1', is_active: true },
        ],
        terms: [term],
      },
    });
    expect(identity).toMatchObject({ status: 'verified', displayName: 'Aarav Sharma', registrationNumber: 'NSIT-2026-IT-0001', sectionIds: ['s1'] });
  });
});

describe('studentWorkspaceAccess', () => {
  test('allows only verified Student accounts not linked to a faculty profile', () => {
    expect(studentWorkspaceAccess({ role: 'student', roleVerified: true, facultyStatus: 'unverified' })).toMatchObject({ allowed: true });
    expect(studentWorkspaceAccess({ role: 'student', roleVerified: false }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'student', roleVerified: true, facultyStatus: 'verified' }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'admin', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'faculty', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'hod', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'suspended', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'unassigned', roleVerified: true }).allowed).toBe(false);
  });

  test('legacy roles no longer open the Student Workspace', () => {
    expect(studentWorkspaceAccess({ role: 'user', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'event_organizer', roleVerified: true }).allowed).toBe(false);
    expect(studentWorkspaceAccess({ role: 'blocked', roleVerified: true }).allowed).toBe(false);
  });

  test('stays available for verified students while the faculty directory is unavailable', () => {
    expect(studentWorkspaceAccess({ role: 'student', roleVerified: true, facultyStatus: 'unavailable' })).toMatchObject({ allowed: true });
  });
});

describe('student workspace areas', () => {
  test('exposes only the student read-only areas and states the boundaries', () => {
    expect(STUDENT_AREAS.map(([key]) => key)).toEqual(['overview', 'timetable', 'find', 'sections']);
    const labels = STUDENT_AREAS.map(([, label]) => label);
    expect(labels).not.toContain('Book Resources');
    expect(labels.join(' ')).not.toMatch(/admin|book resources|academic planning/i);
    expect(STUDENT_WORKSPACE_LIMITS.join(' ')).toMatch(/read-only/i);
    expect(STUDENT_WORKSPACE_LIMITS.join(' ')).toMatch(/attendance, grades and performance data are not stored/i);
  });
});

describe('section helpers', () => {
  test('selects only active sections for the given term', () => {
    expect(activeTermSections({ termId: 't1', sections }).map((section) => section.id)).toEqual(['s1', 's2']);
    expect(activeTermSections({ termId: '', sections })).toEqual([]);
  });

  test('reports the section-scoped timetable completeness separately from the institution scope', () => {
    expect(sectionScopeStatus({ completeness, termId: 't1', sectionId: 's1' })).toBe('published');
    expect(sectionScopeStatus({ completeness, termId: 't1', sectionId: 's2' })).toBe('in_progress');
    expect(sectionScopeStatus({ completeness, termId: 't1', sectionId: 's3' })).toBe('not_configured');
    expect(defaultStudentTerm({ years: [{ id: 'y1', status: 'active' }], terms: [term] }, monday).id).toBe('t1');
    expect(defaultStudentTerm({ years: [], terms: [] }, monday)).toBeNull();
  });
});

describe('sectionCatalog', () => {
  test('derives read-only section information from the shared academic data without student records', () => {
    const catalog = sectionCatalog(catalogInput);
    expect(catalog.map((item) => item.sectionId)).toEqual(['s1', 's2']);
    const first = catalog[0];
    expect(first).toMatchObject({ code: 'IT-A', name: 'Section A', yearOfStudy: 2, scopeStatus: 'published', complete: true, canManage: false });
    expect(first.faculty).toEqual(['Dr. John Peter', 'Dr. Ada Lovelace']);
    expect(first.subjects).toEqual([
      { id: 'sub1', code: 'CS101', name: 'Data Structures' },
      { id: 'sub2', code: 'CS102', name: 'Algorithms' },
    ]);
    expect(first.schedule.map((slot) => `${slot.dayOfWeek}-${slot.period.display_name}-${slot.subjectName}`)).toEqual([
      '1-Period 1-Data Structures',
      '1-Period 2-Algorithms',
      '2-Period 1-Data Structures',
    ]);
    expect(first.schedule[1].room.code).toBe('L201');
    expect(first).not.toHaveProperty('students');
    expect(first).not.toHaveProperty('registrationNumbers');
    const secondSection = catalog[1];
    expect(secondSection).toMatchObject({ sectionId: 's2', scopeStatus: 'in_progress', complete: false });
  });

  test('keeps section lists visible without inventing a schedule when the timetable is not loaded', () => {
    const catalog = sectionCatalog({ ...catalogInput, entries: [], dataReady: false });
    expect(catalog).toHaveLength(2);
    expect(catalog[0].schedule).toEqual([]);
    expect(catalog[0].subjects).toEqual([]);
    expect(catalog[0].dataReady).toBe(false);
    expect(catalog[0].complete).toBe(true);
  });

  test('returns nothing without an academic term', () => {
    expect(sectionCatalog({ ...catalogInput, term: null })).toEqual([]);
  });
});

describe('section timetable', () => {
  test('shows scheduled classes and free periods only in a complete or published section scope', () => {
    const published = sectionDayTimetable({ sectionId: 's1', term, periods, entries: [entry, second, otherSection], completeness, date: monday, dataReady: true });
    expect(published.status).toBe('ready');
    expect(published.scopeStatus).toBe('published');
    expect(published.rows.map((row) => row.status)).toEqual(['teaching', 'teaching', 'free']);
    expect(published.rows[0].entry.subject).toBe('Data Structures');

    const inProgress = sectionDayTimetable({ sectionId: 's2', term, periods, entries: [entry, second, otherSection], completeness, date: monday, dataReady: true });
    expect(inProgress.scopeStatus).toBe('in_progress');
    expect(inProgress.rows.map((row) => row.status)).toEqual(['teaching', 'unknown', 'unknown']);
  });

  test("never mixes another section's classes into the day and ignores dates outside the term", () => {
    const s2Day = sectionDayTimetable({ sectionId: 's2', term, periods, entries: [entry, second, otherSection], completeness, date: monday, dataReady: true });
    expect(s2Day.rows[0].entry.id).toBe('e3');
    expect(s2Day.rows[1].entry).toBeNull();
    expect(s2Day.rows[1].status).toBe('unknown');

    const outside = sectionDayTimetable({ sectionId: 's1', term, periods, entries: [entry], completeness, date: '2027-02-01', dataReady: true });
    expect(outside.status).toBe('outside-term');
    expect(outside.rows).toEqual([]);

    const notLoaded = sectionDayTimetable({ sectionId: 's1', term, periods, entries: [entry], completeness, date: monday, dataReady: false });
    expect(notLoaded.status).toBe('unavailable');
  });

  test('builds the weekly section grid from the shared availability engine', () => {
    const week = sectionWeekTimetable({ sectionId: 's1', term, periods, entries: [entry, second, otherSection], completeness, dataReady: true });
    expect(week.status).toBe('ready');
    expect(week.scopeStatus).toBe('published');
    expect(week.days).toHaveLength(7);
    expect(week.days[0].cells.map((cell) => cell.status)).toEqual(['teaching', 'teaching', 'free']);
    expect(week.days[1].cells.map((cell) => cell.status)).toEqual(['free', 'free', 'free']);

    const incomplete = sectionWeekTimetable({ sectionId: 's2', term, periods, entries: [entry, second, otherSection], completeness, dataReady: true });
    expect(incomplete.days[1].cells.every((cell) => cell.status === 'unknown')).toBe(true);
  });

  test('summarizes today, current and next section classes without another section', () => {
    const morning = new Date('2026-03-02T02:30:00Z'); // 08:00 IST
    const before = sectionScheduleSummary({ sectionId: 's1', term, periods, entries: [entry, second, otherSection], now: morning, timeZone: 'Asia/Kolkata' });
    expect(before.todayInTerm).toBe(true);
    expect(before.todayClasses.map((item) => item.entry.id)).toEqual(['e1', 'e2']);
    expect(before.nextClass.entry.id).toBe('e1');
    expect(before.currentClass).toBeNull();

    const during = sectionScheduleSummary({ sectionId: 's1', term, periods, entries: [entry, second, otherSection], now: new Date('2026-03-02T04:00:00Z'), timeZone: 'Asia/Kolkata' });
    expect(during.currentClass.entry.id).toBe('e1');
    expect(during.nextClass.entry.id).toBe('e2');

    const s2 = sectionScheduleSummary({ sectionId: 's2', term, periods, entries: [entry, second, otherSection], now: morning, timeZone: 'Asia/Kolkata' });
    expect(s2.termEntryCount).toBe(1);
    expect(new Set(s2.upcomingClasses.map((item) => item.entry.id))).toEqual(new Set(['e3']));
  });
});
