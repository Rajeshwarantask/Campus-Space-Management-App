import {
  departmentAssignmentsToday,
  departmentEntries,
  departmentFacultyMetrics,
  departmentFacultyRoster,
  departmentMonitorSnapshot,
  departmentOverview,
  departmentPeriodStats,
  departmentRelationshipReport,
  departmentReservationMonitoring,
  departmentRoomMetrics,
  departmentRoomsView,
  departmentSectionMetrics,
  departmentSectionRoster,
  hodWorkspaceAccess,
  resolveDepartmentScope,
  resolveHodIdentity,
} from './hodWorkspace';

const USER_ID = 'hod-1';
const TZ = 'Asia/Kolkata';
const MONDAY_0930 = new Date('2026-03-02T04:00:00Z'); // Monday 09:30 IST
const MONDAY_1300 = new Date('2026-03-02T07:30:00Z'); // Monday 13:00 IST

const term = { id: 't1', academic_year_id: 'y1', name: 'Semester 1', starts_on: '2026-01-01', ends_on: '2026-12-31', status: 'active' };
const periods = [
  { id: 'p1', term_id: 't1', period_number: 1, display_name: 'Period 1', starts_at: '09:00:00', ends_at: '10:00:00', is_active: true },
  { id: 'p2', term_id: 't1', period_number: 2, display_name: 'Period 2', starts_at: '10:15:00', ends_at: '11:15:00', is_active: true },
  { id: 'p3', term_id: 't1', period_number: 3, display_name: 'Period 3', starts_at: '11:30:00', ends_at: '12:30:00', is_active: true },
];
const completeness = [
  { id: 'c1', term_id: 't1', scope_type: 'institution', status: 'complete' },
  { id: 'c2', term_id: 't1', scope_type: 'section', section_id: 's1', status: 'published' },
  { id: 'c3', term_id: 't1', scope_type: 'section', section_id: 's2', status: 'in_progress' },
];
const rooms = [
  { id: 'r1', code: 'A101', name: 'Lecture Hall', building: 'A', floor: 1, capacity: 40, category: 'classroom', equipment: ['Projector'], is_active: true, operational_status: 'available' },
  { id: 'r2', code: 'L201', name: 'Science Lab', building: 'B', floor: 2, capacity: 30, category: 'laboratory', equipment: [], is_active: true, operational_status: 'available' },
  { id: 'r3', code: 'A102', name: 'Other Room', building: 'A', floor: 1, capacity: 20, category: 'classroom', equipment: [], is_active: true, operational_status: 'available' },
];
const sections = [
  { id: 's1', term_id: 't1', code: 'IT-A', name: 'Section A', year_of_study: 2, is_active: true },
  { id: 's2', term_id: 't1', code: 'IT-B', name: 'Section B', year_of_study: 2, is_active: true },
  { id: 's3', term_id: 't1', code: 'IT-C', name: 'Other Section', year_of_study: 1, is_active: true },
];
const subjects = [
  { id: 'sub1', code: 'CS101', name: 'Data Structures', department: 'Computer Science' },
  { id: 'sub2', code: 'CS102', name: 'Algorithms', department: 'Computer Science' },
];
const facultyProfiles = [
  { id: 'f1', display_name: 'Dr. John Peter' },
  { id: 'f2', display_name: 'Dr. Ada Lovelace' },
  { id: 'f3', display_name: 'Prof. Outside' },
];
const entries = [
  { id: 'e1', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e2', term_id: 't1', day_of_week: 1, period: 2, starts_at: '10:15:00', ends_at: '11:15:00', section_id: 's1', faculty_id: 'f2', room_id: 'r2', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p2', is_active: true },
  { id: 'e3', term_id: 't1', day_of_week: 1, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's2', faculty_id: 'f1', room_id: 'r2', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
  { id: 'e4', term_id: 't1', day_of_week: 1, period: 3, starts_at: '11:30:00', ends_at: '12:30:00', section_id: 's3', faculty_id: 'f3', room_id: 'r3', subject_id: 'sub2', subject: 'Algorithms', academic_period_id: 'p3', is_active: true },
  { id: 'e5', term_id: 't1', day_of_week: 3, period: 1, starts_at: '09:00:00', ends_at: '10:00:00', section_id: 's1', faculty_id: 'f1', room_id: 'r1', subject_id: 'sub1', subject: 'Data Structures', academic_period_id: 'p1', is_active: true },
];
const academicData = { periods, completeness, sections, subjects, facultyProfiles };
const assignments = [{ hod_user_id: USER_ID, department_id: 'd1' }];
const departments = [{ id: 'd1', name: 'Computer Science' }];

const verifiedIdentity = (extra = {}) => resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, academicData, departmentAssignments: assignments, departments, ...extra });
const scoped = (membership = {}) => resolveDepartmentScope({ identity: verifiedIdentity(), departmentMembership: membership });

describe('HOD identity, scope and access', () => {
  test('resolves an authoritative HOD assignment and refuses unsupported inference', () => {
    const verified = verifiedIdentity({ academicData: { ...academicData, facultyProfiles: [...facultyProfiles, { id: USER_ID, display_name: 'Dr. Hana Okafor' }] } });
    expect(verified).toMatchObject({ status: 'verified', departmentId: 'd1', departmentName: 'Computer Science', displayName: 'Dr. Hana Okafor' });

    expect(resolveHodIdentity({ role: 'user', roleVerified: true }).status).toBe('unauthenticated');
    expect(resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: false, departmentAssignments: assignments, departments }).status).toBe('unavailable');
    expect(resolveHodIdentity({ userId: USER_ID, role: 'blocked', roleVerified: true, departmentAssignments: assignments, departments }).status).toBe('denied');

    const unverified = resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, academicData, departmentAssignments: [], departments });
    expect(unverified.status).toBe('unverified');
    expect(unverified.reason).toMatch(/does not infer HOD status/i);

    // A display name, staff identifier or department free text never grants HOD status.
    const inferred = resolveHodIdentity({ userId: 'f1', role: 'user', roleVerified: true, academicData: { ...academicData, subjects: [{ id: 'sub1', code: 'CS101', name: 'Data Structures', department: 'Computer Science' }] }, departmentAssignments: [{ hod_user_id: 'someone-else', department_id: 'd1' }], departments });
    expect(inferred.status).toBe('unverified');

    const ambiguous = resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, departmentAssignments: [...assignments, { hod_user_id: USER_ID, department_id: 'd2' }], departments: [...departments, { id: 'd2', name: 'Mathematics' }] });
    expect(ambiguous.status).toBe('unavailable');
    expect(ambiguous.reason).toMatch(/More than one department assignment/i);

    const missingRegistry = resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, departmentAssignments: assignments, departments: [] });
    expect(missingRegistry.status).toBe('unavailable');
    expect(missingRegistry.reason).toMatch(/department registry/i);
  });

  test('department scope is verified only with authoritative membership and keeps unavailable relationships explicit', () => {
    const emptyScope = scoped();
    expect(emptyScope.status).toBe('verified');
    expect(emptyScope.members).toEqual({ facultyIds: null, sectionIds: null, roomIds: null });
    expect(emptyScope.relationships.faculty.status).toBe('unavailable');
    expect(emptyScope.relationships.sections.status).toBe('unavailable');
    expect(emptyScope.relationships.rooms.status).toBe('unavailable');
    expect(emptyScope.relationships.reservations.status).toBe('restricted');
    expect(emptyScope.relationships.faculty.reason).toMatch(/free-text/i);

    const fullScope = scoped({ facultyIds: ['f2', 'f1', 'f1'], sectionIds: ['s1'], roomIds: ['r1'], reservations: true });
    expect(fullScope.members.facultyIds).toEqual(['f1', 'f2']);
    expect(fullScope.relationships.faculty.status).toBe('available');
    expect(fullScope.relationships.sections.status).toBe('available');
    expect(fullScope.relationships.rooms.status).toBe('available');
    // A caller-supplied reservation flag is never treated as authorization.
    expect(fullScope.relationships.reservations.status).toBe('restricted');

    const invalidMembership = scoped({ facultyIds: [], sectionIds: ['', 's1'], roomIds: 'r1' });
    expect(invalidMembership.members).toEqual({ facultyIds: null, sectionIds: null, roomIds: null });

    const unverifiedScope = resolveDepartmentScope({ identity: resolveHodIdentity({ userId: USER_ID, role: 'user', roleVerified: true, departmentAssignments: [], departments: [] }) });
    expect(unverifiedScope.status).toBe('unavailable');
    expect(unverifiedScope.departmentName).toBeNull();

    const report = departmentRelationshipReport(fullScope);
    expect(report.map((item) => [item.key, item.status])).toEqual([
      ['faculty', 'available'],
      ['sections', 'available'],
      ['rooms', 'available'],
      ['reservations', 'restricted'],
    ]);
  });

  test('HOD access fails closed without the HOD role and an authoritative assignment', () => {
    const identity = verifiedIdentity();
    expect(hodWorkspaceAccess({ role: 'hod', roleVerified: true, identity })).toEqual({ allowed: true, reason: '' });
    expect(hodWorkspaceAccess({ role: 'hod', roleVerified: false, identity }).allowed).toBe(false);
    expect(hodWorkspaceAccess({ role: 'faculty', roleVerified: true, identity }).allowed).toBe(false);
    expect(hodWorkspaceAccess({ role: 'admin', roleVerified: true, identity }).allowed).toBe(false);
    expect(hodWorkspaceAccess({ role: 'suspended', roleVerified: true, identity }).allowed).toBe(false);
    const unverified = resolveHodIdentity({ userId: USER_ID, role: 'admin', roleVerified: true, departmentAssignments: [], departments: [] });
    expect(hodWorkspaceAccess({ role: 'admin', roleVerified: true, identity: unverified }).allowed).toBe(false);
    expect(hodWorkspaceAccess({ role: 'hod', roleVerified: true, identity: { status: 'unverified', reason: 'No assignment' } })).toEqual({ allowed: false, reason: 'No assignment' });
  });
});

describe('department academic scope', () => {
  test('department assignments come from faculty or section membership, never from room usage alone', () => {
    const scope = scoped({ facultyIds: ['f1'], sectionIds: ['s1'] });
    const result = departmentEntries({ scope, term, entries });
    expect(result.status).toBe('available');
    expect(result.entries.map((entry) => entry.id).sort()).toEqual(['e1', 'e2', 'e3', 'e5']);

    // e4 belongs to s3 / f3 and must never be counted.
    expect(result.entries.some((entry) => entry.id === 'e4')).toBe(false);

    const roomOnly = departmentEntries({ scope: scoped({ roomIds: ['r1'] }), term, entries });
    expect(roomOnly.status).toBe('unavailable');
    expect(roomOnly.reason).toMatch(/department faculty or section membership/i);

    const empty = departmentEntries({ scope: scoped(), term, entries });
    expect(empty.status).toBe('unavailable');

    const notReady = departmentEntries({ scope, term, entries, dataReady: false });
    expect(notReady.status).toBe('unavailable');
    expect(notReady.reason).toMatch(/could not be loaded/i);

    expect(departmentEntries({ scope, term: null, entries }).status).toBe('unavailable');
  });

  test('institution-wide activity is never labelled as department activity', () => {
    const departmentScope = scoped({ facultyIds: ['f1'] });
    const faculty = departmentFacultyMetrics({ scope: departmentScope, term, entries, periods, completeness, now: MONDAY_0930, timeZone: TZ });
    expect(faculty).toMatchObject({ status: 'available', count: 1, withAssignmentToday: 1, teachingToday: 1, freeToday: 1, unknownToday: 0 });

    const noScope = departmentFacultyMetrics({ scope: scoped(), term, entries, periods, completeness, now: MONDAY_0930, timeZone: TZ });
    expect(noScope).toMatchObject({ status: 'unavailable', count: null, teachingToday: null, freeToday: null });
    expect(noScope.reason).toMatch(/faculty-to-department/i);

    const noScopeSections = departmentSectionMetrics({ scope: scoped(), term, sections, entries, subjects, rooms, periods, completeness, facultyProfiles });
    expect(noScopeSections).toMatchObject({ status: 'unavailable', count: null, rows: [] });

    const today = departmentAssignmentsToday({ scope: departmentScope, term, entries, date: '2026-03-02', rooms, periods, completeness });
    expect(today).toMatchObject({ status: 'available', todayCount: 2, todayFaculty: 1, todaySections: 2, todayRooms: 2 });
    // e2 and e5 belong to section s1 but not f1: with faculty membership only, e2 and e5 are not department teaching.
    expect(today.todayRows.map((entry) => entry.id).sort()).toEqual(['e1', 'e3']);
    expect(today.rows.map((entry) => entry.id).sort()).toEqual(['e1', 'e3', 'e5']);

    const unavailableToday = departmentAssignmentsToday({ scope: scoped(), term, entries, date: '2026-03-02', rooms, periods, completeness });
    expect(unavailableToday).toMatchObject({ status: 'unavailable', todayCount: null, todayFaculty: null });
  });

  test('department sections list only member sections and flag unresolved membership', () => {
    const metrics = departmentSectionMetrics({ scope: scoped({ sectionIds: ['s1', 's2', 'sX'] }), term, sections, entries, subjects, rooms, periods, completeness, facultyProfiles });
    expect(metrics).toMatchObject({ status: 'available', count: 2, completeCount: 1, incompleteCount: 1 });
    expect(metrics.rows.map((row) => row.code)).toEqual(['IT-A', 'IT-B']);
    expect(metrics.unresolvedMemberIds).toEqual(['sX']);
    expect(metrics.rows.some((row) => row.code === 'IT-C')).toBe(false);
  });

  test('department room metrics evaluate only member rooms for the current campus minute', () => {
    const at930 = departmentRoomMetrics({ scope: scoped({ roomIds: ['r1'] }), term, rooms, entries, completeness, now: MONDAY_0930, timeZone: TZ });
    expect(at930).toMatchObject({ status: 'available', count: 1, classrooms: 1, laboratories: 0, academicallyOccupied: 1, academicallyAvailable: 0 });
    expect(at930.interval.date).toBe('2026-03-02');

    const at1300 = departmentRoomMetrics({ scope: scoped({ roomIds: ['r1'] }), term, rooms, entries, completeness, now: MONDAY_1300, timeZone: TZ });
    expect(at1300).toMatchObject({ academicallyOccupied: 0, academicallyAvailable: 1 });

    const missingScope = departmentRoomMetrics({ scope: scoped(), term, rooms, entries, completeness, now: MONDAY_1300, timeZone: TZ });
    expect(missingScope).toMatchObject({ status: 'unavailable', count: null });
  });

  test('department overview keeps restricted and unavailable states honest', () => {
    const overview = departmentOverview({ scope: scoped({ facultyIds: ['f1'], sectionIds: ['s1'], roomIds: ['r1'] }), term, entries, entriesStatus: 'ready', academicData, rooms, bookings: [], closures: [], now: MONDAY_0930, timeZone: TZ });
    expect(overview.faculty).toMatchObject({ status: 'available', count: 1 });
    expect(overview.sections).toMatchObject({ status: 'available', count: 1, completeCount: 1 });
    expect(overview.assignments).toMatchObject({ status: 'available', todayCount: 3, todayFaculty: 2 });
    expect(overview.rooms).toMatchObject({ status: 'available', count: 1, academicallyOccupied: 1 });
    expect(overview.reservations.status).toBe('restricted');
    expect(overview.relationships.find((item) => item.key === 'reservations').status).toBe('restricted');
    expect(overview.institutionScopeStatus).toBe('complete');

    const empty = departmentOverview({ scope: scoped(), term, entries, entriesStatus: 'ready', academicData, rooms, bookings: [], closures: [], now: MONDAY_0930, timeZone: TZ });
    expect(empty.faculty.count).toBeNull();
    expect(empty.sections.count).toBeNull();
    expect(empty.assignments.todayCount).toBeNull();
    expect(empty.rooms.count).toBeNull();

    const loading = departmentOverview({ scope: scoped({ facultyIds: ['f1'] }), term, entries, entriesStatus: 'loading', academicData, rooms, bookings: [], closures: [], now: MONDAY_0930, timeZone: TZ });
    expect(loading.faculty.status).toBe('unavailable');
    expect(loading.faculty.reason).toMatch(/could not be loaded/i);
    expect(loading.assignments.status).toBe('unavailable');
  });
});

describe('department rosters and resource view', () => {
  test('faculty roster shows only department faculty with schedule and completeness evidence', () => {
    const roster = departmentFacultyRoster({ scope: scoped({ facultyIds: ['f1'] }), term, entries, facultyProfiles, subjects, sections, rooms, periods, completeness, now: MONDAY_0930, timeZone: TZ, dataReady: true });
    expect(roster.status).toBe('available');
    expect(roster.rows).toHaveLength(1);
    const row = roster.rows[0];
    expect(row).toMatchObject({ facultyId: 'f1', displayName: 'Dr. John Peter', staffIdentifier: null, departmentLink: 'unverified', timetableCompleteness: 'complete', complete: true });
    expect(row.subjects).toEqual([{ id: 'sub1', code: 'CS101', name: 'Data Structures' }]);
    expect(row.sections.map((item) => item.code).sort()).toEqual(['IT-A', 'IT-B']);
    expect(row.today).toMatchObject({ inTerm: true, teaching: 1, free: 2, unknown: 0 });
    expect(row.today.rows.map((slot) => [slot.period.period_number, slot.status])).toEqual([[1, 'teaching'], [2, 'free'], [3, 'free']]);
    // Recurring timetable rows: the next teaching occurrence is Wednesday (e5), not the elapsed Monday class.
    expect(row.upcoming).toHaveLength(4);
    expect(row.upcoming[0]).toMatchObject({ date: '2026-03-04', subject: 'Data Structures' });

    const unavailable = departmentFacultyRoster({ scope: scoped(), term, entries, facultyProfiles, subjects, sections, rooms, periods, completeness, now: MONDAY_0930, timeZone: TZ });
    expect(unavailable.status).toBe('unavailable');
    expect(unavailable.rows).toEqual([]);
  });

  test('section roster marks free periods only inside a complete section scope', () => {
    const roster = departmentSectionRoster({ scope: scoped({ sectionIds: ['s1', 's3'] }), term, sections, entries, subjects, rooms, periods, completeness, facultyProfiles, date: '2026-03-02', dataReady: true });
    expect(roster.status).toBe('available');
    expect(roster.rows.map((row) => row.sectionId)).toEqual(['s1', 's3']);

    const s1 = roster.rows.find((row) => row.sectionId === 's1');
    expect(s1.today.rows.map((slot) => slot.status)).toEqual(['teaching', 'teaching', 'free']);
    expect(s1.complete).toBe(true);

    const s3 = roster.rows.find((row) => row.sectionId === 's3');
    expect(s3.complete).toBe(false);
    expect(s3.scopeStatus).toBe('not_configured');
    expect(s3.today.rows.map((slot) => slot.status)).toEqual(['unknown', 'unknown', 'teaching']);
    expect(s3.today.free).toHaveLength(0);
  });

  test('resource view separates ownership, department usage and shared inventory', () => {
    const startsAt = '2026-03-02T06:00:00.000Z';
    const endsAt = '2026-03-02T07:00:00.000Z';
    const shared = departmentRoomsView({ scope: scoped({ facultyIds: ['f2'] }), term, rooms, entries, completeness, date: '2026-03-02', start: '11:30:00', end: '12:30:00', startsAt, endsAt, dataReady: true, dateInTerm: true, bookings: [], closures: [] });
    expect(shared.inventoryScope.kind).toBe('institution');
    expect(shared.inventoryScope.label).toMatch(/Institution-wide inventory/i);
    expect(shared.ownership.status).toBe('unavailable');
    expect(shared.departmentUsage).toMatchObject({ status: 'available', roomIds: ['r2'] });
    expect(shared.items).toHaveLength(3);
    // r2 is used by a department class, but the view never labels it department-owned.
    const r2 = shared.items.find((item) => item.room.id === 'r2');
    expect(r2.availability.academic.status).toBe('free');
    expect(r2.dayAssignments.map((entry) => entry.id).sort()).toEqual(['e2', 'e3']);

    const owned = departmentRoomsView({ scope: scoped({ roomIds: ['r1'] }), term, rooms, entries, completeness, date: '2026-03-02', start: '09:00:00', end: '10:00:00', startsAt: '2026-03-02T03:30:00.000Z', endsAt: '2026-03-02T04:30:00.000Z', dataReady: true, dateInTerm: true, bookings: [], closures: [] });
    expect(owned.inventoryScope.kind).toBe('department');
    expect(owned.ownership.status).toBe('available');
    expect(owned.items.map((item) => item.room.id)).toEqual(['r1']);
    expect(owned.items[0].availability.academic.status).toBe('occupied');
    // Room membership alone does not create department academic usage.
    expect(owned.departmentUsage.status).toBe('unavailable');

    const filtered = departmentRoomsView({ scope: scoped({ facultyIds: ['f2'] }), term, rooms, entries, completeness, date: '2026-03-02', start: '11:30:00', end: '12:30:00', startsAt, endsAt, dataReady: true, dateInTerm: true, bookings: [], closures: [], filters: { category: 'laboratory' } });
    expect(filtered.items.map((item) => item.room.id)).toEqual(['r2']);
  });

  test('department reservation monitoring is always restricted with no fabricated counts', () => {
    const restricted = departmentReservationMonitoring({ scope: scoped({ facultyIds: ['f1'], sectionIds: ['s1'], roomIds: ['r1'] }) });
    expect(restricted).toMatchObject({ status: 'restricted', rows: [], summary: null });
    expect(restricted.reason).toMatch(/department-scoped reservation access/i);
    expect(restricted.requirement).toMatch(/server-side policy|read model/i);

    const noScope = departmentReservationMonitoring({ scope: scoped() });
    expect(noScope.status).toBe('restricted');
    expect(noScope.rows).toEqual([]);
  });
});

describe('live department monitor snapshot', () => {
  const snapshotFor = (options = {}) => departmentMonitorSnapshot({
    scope: scoped({ facultyIds: ['f1', 'f2'], sectionIds: ['s1'], roomIds: null }),
    term, academicData, entries, entriesReady: true,
    date: '2026-03-02', start: '09:00:00', end: '10:00:00',
    startsAt: '2026-03-02T03:30:00.000Z', endsAt: '2026-03-02T04:30:00.000Z', dateInTerm: true,
    rooms, bookings: [], closures: [], reservationRows: null, reservationError: false,
    filters: {}, now: MONDAY_0930, timeZone: TZ, ...options,
  });

  test('monitors department faculty and section schedules without institution-wide substitutes', () => {
    const snapshot = snapshotFor();
    expect(snapshot.faculty.status).toBe('available');
    expect(snapshot.faculty.summary).toEqual({ count: 2, scheduled: 1, free: 1, unknown: 0, teachingLaterToday: 1 });
    const f1 = snapshot.faculty.rows.find((row) => row.facultyId === 'f1');
    expect(f1.status).toBe('occupied');
    expect(f1.assignments.map((item) => item.entry.id).sort()).toEqual(['e1', 'e3']);
    expect(f1.upcoming).toHaveLength(0);
    const f2 = snapshot.faculty.rows.find((row) => row.facultyId === 'f2');
    expect(f2.status).toBe('free');
    expect(f2.freePeriods).toBe(2);
    expect(f2.upcoming.map((row) => row.period.period_number)).toEqual([2]);

    expect(snapshot.sections.status).toBe('available');
    const s1 = snapshot.sections.rows[0];
    expect(s1).toMatchObject({ sectionId: 's1', code: 'IT-A', status: 'occupied', complete: true });
    expect(s1.upcoming.map((row) => row.period.id)).toEqual(['p2']);
    expect(s1.freePeriods).toBe(1);

    const noFaculty = snapshotFor({ scope: scoped({ sectionIds: ['s1'] }) });
    expect(noFaculty.faculty).toMatchObject({ status: 'unavailable', rows: [] });
    expect(noFaculty.faculty.reason).toMatch(/faculty-to-department/i);
    expect(noFaculty.sections.status).toBe('available');
  });

  test('monitors rooms used by department assignments and honours availability filters', () => {
    const reservationRows = {
      r1: { room_id: 'r1', availability_status: 'available' },
      r2: { room_id: 'r2', availability_status: 'unavailable', reason: 'Reserved by another activity' },
    };
    const snapshot = snapshotFor({
      start: '11:30:00', end: '12:30:00', startsAt: '2026-03-02T06:00:00.000Z', endsAt: '2026-03-02T07:00:00.000Z',
      reservationRows, reservationError: false,
    });
    expect(snapshot.rooms.status).toBe('available');
    expect(snapshot.rooms.roomScope).toMatchObject({ kind: 'usage', ids: ['r1', 'r2'] });
    expect(snapshot.rooms.summary).toMatchObject({ total: 2, classrooms: 1, laboratories: 1, academicallyFree: 2, academicallyOccupied: 0, availableAndUnreserved: 1 });
    const r1 = snapshot.rooms.items.find((item) => item.room.id === 'r1');
    expect(r1.availability.status).toBe('free');
    const r2 = snapshot.rooms.items.find((item) => item.room.id === 'r2');
    expect(r2.availability.reservation.status).toBe('unknown');
    expect(r2.availability.status).toBe('unknown');

    const labsOnly = snapshotFor({
      start: '11:30:00', end: '12:30:00', startsAt: '2026-03-02T06:00:00.000Z', endsAt: '2026-03-02T07:00:00.000Z',
      reservationRows, filters: { category: 'laboratory' },
    });
    expect(labsOnly.rooms.items.map((item) => item.room.id)).toEqual(['r2']);
    expect(labsOnly.rooms.totalBeforeStatusFilters).toBe(1);

    const freeOnly = snapshotFor({
      start: '11:30:00', end: '12:30:00', startsAt: '2026-03-02T06:00:00.000Z', endsAt: '2026-03-02T07:00:00.000Z',
      reservationRows, filters: { academicStatus: 'free' },
    });
    expect(freeOnly.rooms.items.map((item) => item.room.id)).toEqual(['r1', 'r2']);

    // Without reservation evidence the room is unknown, never reported as available and unreserved.
    const noReservationEvidence = snapshotFor({ start: '11:30:00', end: '12:30:00', startsAt: '2026-03-02T06:00:00.000Z', endsAt: '2026-03-02T07:00:00.000Z' });
    expect(noReservationEvidence.rooms.summary.availableAndUnreserved).toBe(0);
    expect(noReservationEvidence.rooms.items.every((item) => item.availability.reservation.status === 'unknown')).toBe(true);

    const ownedSnapshot = snapshotFor({ scope: scoped({ roomIds: ['r1'] }) });
    expect(ownedSnapshot.rooms.roomScope).toMatchObject({ kind: 'owned', ids: ['r1'] });
    expect(ownedSnapshot.rooms.items.map((item) => item.room.id)).toEqual(['r1']);
    expect(ownedSnapshot.faculty.status).toBe('unavailable');
    expect(ownedSnapshot.sections.status).toBe('unavailable');
  });

  test('reports unavailable panels when no authoritative membership exists', () => {
    const snapshot = snapshotFor({ scope: scoped() });
    expect(snapshot.faculty.status).toBe('unavailable');
    expect(snapshot.sections.status).toBe('unavailable');
    expect(snapshot.rooms.status).toBe('unavailable');
    expect(snapshot.reservations.status).toBe('restricted');
    expect(snapshot.faculty.rows).toEqual([]);
    expect(snapshot.sections.rows).toEqual([]);
    expect(snapshot.rooms.items).toEqual([]);
  });
});


test('department period stats divide verified gaps by calendar days and exclude outside members', () => {
  const args = {
    scope: scoped({ facultyIds: ['f1'], roomIds: ['r1'] }), term, rooms, entries: [],
    academicData: { ...academicData, periods: periods.slice(0, 1) },
    date: '2026-03-02', dataReady: true, operatingDays: [1, 2, 3, 4, 5],
  };
  expect(departmentPeriodStats(args).rooms).toEqual({ active: 1, free: 1, average: 1 });
  expect(departmentPeriodStats({ ...args, weekly: true }).staff).toEqual({ active: 1, free: 1, average: 5 / 7 });
  expect(departmentPeriodStats({ ...args, academicData: { ...args.academicData, completeness: [] } }).staff)
    .toEqual({ active: 1, free: null, average: null });
});
