import { academicAvailability, createAvailabilityIndex, personPeriodAvailability, resourceAvailability } from './availability';
import { campusDate, shiftCampusDate } from './bookingWindow';
import { campusCurrentInterval, filterSearchRooms, resolveSearchInterval } from './resourceSearch';
import { timeRangesOverlap } from './roomAvailability';
import { intervalOverlaps, isActiveReservation } from './timetable';
import {
  activePeriodsFor,
  currentPeriodState,
  isCompleteScope,
  minutesFromTime,
  personDayTimetable,
  personScheduleSummary,
  timetableScopeStatus,
  weekdayForDate,
} from './teacherWorkspace';
import { sectionCatalog, sectionDayTimetable } from './studentWorkspace';

export const HOD_AREAS = [
  ['overview', 'Department Overview'],
  ['monitor', 'Live Department Monitor'],
  ['faculty', 'Faculty'],
  ['students', 'Students'],
  ['sections', 'Academic Sections'],
  ['rooms', 'Rooms and Laboratories'],
  ['reservations', 'Reservations'],
  ['institution', 'Institution Overview'],
];

export const HOD_WORKSPACE_LIMITS = [
  'The HOD Workspace is read-only. No timetable, section, faculty, room or reservation record is modified from here, and no department-wide management action is offered because no verified backend mechanism or department-scoped permission exists.',
  'Department identity requires an authoritative HOD-to-department assignment. HOD status is never inferred from email, display name, staff identifier, account role or free-text department fields.',
  'Institution-wide data is always labelled as institution-wide and is never presented as department data. Missing department relationships produce an unavailable state, not an institution-wide substitute.',
  'Personal reservation lists remain scoped to the signed-in account. The HOD Workspace never widens personal reservation visibility, and no HOD approval, cancellation, modification or override permission is implemented.',
  'Schedules, reservations and check-ins are not attendance, physical presence or measured utilisation. No utilisation percentage, roster, attendance or performance metric is calculated.',
];

const RELATIONSHIP_COPY = {
  faculty: {
    label: 'Faculty-to-department membership',
    requirement: 'An authoritative faculty_profiles.department_id reference exposed through the faculty directory.',
    reason: 'No authoritative faculty-to-department relationship exists for the loaded faculty records yet (faculty_profiles.department_id). Departments are never inferred from names or free-text fields.',
  },
  sections: {
    label: 'Section-to-department relationship',
    requirement: 'An academic_sections.department_id reference set by an administrator.',
    reason: 'academic_sections has no department_id value for the loaded sections yet, so a section is never assigned to a department from its name, code or timetable usage.',
  },
  rooms: {
    label: 'Room and laboratory ownership',
    requirement: 'An ownership or sharing record for rooms and laboratories.',
    reason: 'Rooms and laboratories have no department ownership or sharing relationship in the current schema, so a resource is never treated as department-owned because of its name or because department classes use it.',
  },
  reservations: {
    label: 'Department-scoped reservation access',
    requirement: 'A server-side policy or read model exposing only the reservation records a department may see.',
    reason: 'No department-scoped reservation access policy exists. Booking records stay restricted to the signed-in account; department-wide reservation monitoring, approvals, cancellations and overrides are unavailable.',
  },
};

export const DEPARTMENT_DEPENDENCIES = [
  { key: 'registry', label: 'Authoritative department registry', requirement: 'A departments table with stable department IDs and names.' },
  { key: 'hod', label: 'HOD-to-department assignment', requirement: 'A server-managed record linking an authenticated account ID to exactly one department.' },
  { key: 'faculty', label: RELATIONSHIP_COPY.faculty.label, requirement: RELATIONSHIP_COPY.faculty.requirement },
  { key: 'sections', label: RELATIONSHIP_COPY.sections.label, requirement: RELATIONSHIP_COPY.sections.requirement },
  { key: 'rooms', label: RELATIONSHIP_COPY.rooms.label, requirement: RELATIONSHIP_COPY.rooms.requirement },
  { key: 'reservations', label: RELATIONSHIP_COPY.reservations.label, requirement: RELATIONSHIP_COPY.reservations.requirement },
  { key: 'identities', label: 'Institution-provisioned identities', requirement: 'Institution-managed faculty accounts mapped to departments by an administrator.' },
  { key: 'server', label: 'Server-side role and permission enforcement', requirement: 'RLS policies and RPC authorization for any department-scoped read or write; frontend filtering is never treated as enforcement.' },
];

const EMPTY_IDENTITY = {
  status: 'unauthenticated',
  hodId: null,
  displayName: null,
  departmentId: null,
  departmentName: null,
  source: '',
  reason: '',
};

// The current role contract only contains `user`, `admin`, `event_organizer` and `blocked`,
// and the checked-in schema has no HOD table or HOD-to-department assignment. This resolver is the
// single place a future authoritative source plugs in. It never infers HOD status from email,
// display name, staff identifier, account role or free-text department fields.
export function resolveHodIdentity({ userId, role, roleVerified = false, academicData = {}, departmentAssignments = [], departments = [] } = {}) {
  if (!userId) return { ...EMPTY_IDENTITY, reason: 'Sign in to establish a department identity.' };
  if (!roleVerified) {
    return { ...EMPTY_IDENTITY, status: 'unavailable', reason: 'Your account role could not be verified, so department identity stays unavailable.' };
  }
  if (role === 'blocked') {
    return { ...EMPTY_IDENTITY, status: 'denied', reason: 'This account is not permitted to use the HOD Workspace.' };
  }
  const assignments = (Array.isArray(departmentAssignments) ? departmentAssignments : [])
    .filter((assignment) => assignment && assignment.hod_user_id === userId);
  if (assignments.length === 0) {
    return {
      ...EMPTY_IDENTITY,
      status: 'unverified',
      reason: 'No authoritative Head of Department assignment is linked to this sign-in. Northstar does not infer HOD status from account role, email, display name, staff identifier or free-text department fields.',
    };
  }
  if (assignments.length > 1) {
    return {
      ...EMPTY_IDENTITY,
      status: 'unavailable',
      reason: 'More than one department assignment is linked to this account, so a single department scope cannot be established safely.',
    };
  }
  const assignment = assignments[0];
  const departmentId = typeof assignment.department_id === 'string' && assignment.department_id.trim() ? assignment.department_id : null;
  const department = departmentId ? (Array.isArray(departments) ? departments : []).find((item) => item && item.id === departmentId) : null;
  if (!departmentId || !department || typeof department.name !== 'string' || !department.name.trim()) {
    return {
      ...EMPTY_IDENTITY,
      status: 'unavailable',
      reason: 'The department registry record for this Head of Department assignment is missing or incomplete, so the department scope cannot be verified.',
    };
  }
  const directory = Array.isArray(academicData?.facultyProfiles) ? academicData.facultyProfiles : [];
  const profile = directory.find((item) => item && item.id === userId);
  return {
    status: 'verified',
    hodId: userId,
    displayName: profile?.display_name || 'Head of Department',
    departmentId,
    departmentName: department.name.trim(),
    source: 'authoritative department assignment',
    reason: '',
  };
}

const unavailableScope = (identity, reason) => ({
  status: 'unavailable',
  reason: reason || identity?.reason || 'Department scope is unavailable.',
  source: identity?.source || '',
  departmentId: identity?.departmentId || null,
  departmentName: identity?.departmentName || null,
  hodId: identity?.hodId || null,
  hodDisplayName: identity?.displayName || null,
  members: { facultyIds: null, sectionIds: null, roomIds: null },
  relationships: {
    faculty: { status: 'unavailable', reason: RELATIONSHIP_COPY.faculty.reason },
    sections: { status: 'unavailable', reason: RELATIONSHIP_COPY.sections.reason },
    rooms: { status: 'unavailable', reason: RELATIONSHIP_COPY.rooms.reason },
    ownership: { status: 'unavailable', reason: RELATIONSHIP_COPY.rooms.reason },
    reservations: { status: 'restricted', reason: RELATIONSHIP_COPY.reservations.reason },
  },
});

const authoritativeIds = (value) => (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim() !== '')
  ? [...new Set(value)].sort()
  : null);

// Department membership only comes from authoritative relationships passed in by the data layer.
// `departmentMembership` is the future authoritative source contract: { facultyIds, sectionIds, roomIds }.
// No live query currently supplies it, so every membership set is unavailable and every dependent
// department metric is reported as unavailable instead of an institution-wide substitute.
export function resolveDepartmentScope({ identity, departmentMembership = {} } = {}) {
  if (!identity || identity.status !== 'verified') return unavailableScope(identity);
  const facultyIds = authoritativeIds(departmentMembership.facultyIds);
  const sectionIds = authoritativeIds(departmentMembership.sectionIds);
  const roomIds = authoritativeIds(departmentMembership.roomIds);
  return {
    status: 'verified',
    reason: '',
    source: identity.source,
    departmentId: identity.departmentId,
    departmentName: identity.departmentName,
    hodId: identity.hodId,
    hodDisplayName: identity.displayName,
    members: { facultyIds, sectionIds, roomIds },
    relationships: {
      faculty: facultyIds ? { status: 'available', reason: '' } : { status: 'unavailable', reason: RELATIONSHIP_COPY.faculty.reason },
      sections: sectionIds ? { status: 'available', reason: '' } : { status: 'unavailable', reason: RELATIONSHIP_COPY.sections.reason },
      rooms: roomIds ? { status: 'available', reason: '' } : { status: 'unavailable', reason: RELATIONSHIP_COPY.rooms.reason },
      ownership: roomIds ? { status: 'available', reason: '' } : { status: 'unavailable', reason: RELATIONSHIP_COPY.rooms.reason },
      reservations: { status: 'restricted', reason: RELATIONSHIP_COPY.reservations.reason },
    },
  };
}

// Fail closed: the authoritative HOD role, a verified account and an active department
// assignment are all required. HOD status never grants administrator privileges.
export function hodWorkspaceAccess({ role, roleVerified = false, identity } = {}) {
  if (!roleVerified) return { allowed: false, reason: 'Your account role could not be verified.' };
  if (role === 'suspended') return { allowed: false, reason: 'This account is suspended.' };
  if (role === 'unassigned') return { allowed: false, reason: 'No institutional role is assigned to this account.' };
  if (role !== 'hod') return { allowed: false, reason: 'This account does not hold a Head of Department role.' };
  if (identity && identity.status === 'verified') return { allowed: true, reason: '' };
  return { allowed: false, reason: identity?.reason || 'No authoritative Head of Department assignment is linked to this sign-in.' };
}

export function departmentRelationshipReport(scope) {
  const relationships = scope?.relationships || {};
  const entries = [
    ['faculty', RELATIONSHIP_COPY.faculty],
    ['sections', RELATIONSHIP_COPY.sections],
    ['rooms', RELATIONSHIP_COPY.rooms],
    ['reservations', RELATIONSHIP_COPY.reservations],
  ];
  return entries.map(([key, copy]) => ({
    key,
    label: copy.label,
    requirement: copy.requirement,
    status: relationships[key]?.status || (key === 'reservations' ? 'restricted' : 'unavailable'),
    reason: relationships[key]?.reason || copy.reason,
  }));
}

const DEPARTMENT_UNAVAILABLE_REASON = 'Department scope is unavailable, so department-level information cannot be established.';

function scopeNotVerified(scope) {
  return !scope || scope.status !== 'verified';
}

// Department assignments are timetable rows linked to the department's own faculty or sections.
// Room membership is deliberately excluded: a department class does not make a room department-owned,
// and a room being associated with a department does not make every class in it a department assignment.
export function departmentEntries({ scope, term, entries = [], dataReady = true } = {}) {
  const empty = { status: 'unavailable', reason: '', entries: [], todayRows: [], dataReady };
  if (scopeNotVerified(scope)) return { ...empty, reason: DEPARTMENT_UNAVAILABLE_REASON };
  if (!term) return { ...empty, reason: 'No academic term is selected, so department assignments cannot be identified.' };
  if (!dataReady) return { ...empty, reason: 'The term timetable could not be loaded, so department assignments are unknown rather than empty.' };
  const { facultyIds, sectionIds } = scope.members || {};
  if (!facultyIds && !sectionIds) {
    return { ...empty, reason: 'No authoritative department faculty or section membership is available, so department academic assignments cannot be separated from institution-wide assignments.' };
  }
  const facultySet = facultyIds ? new Set(facultyIds) : null;
  const sectionSet = sectionIds ? new Set(sectionIds) : null;
  const rows = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && (
    (facultySet && facultySet.has(entry.faculty_id)) || (sectionSet && sectionSet.has(entry.section_id))
  ));
  return { ...empty, status: 'available', reason: '', entries: rows };
}

function scopedRows({ scope, term, entries, dataReady, today, timeZone }) {
  const result = departmentEntries({ scope, term, entries, dataReady });
  if (result.status !== 'available') return { ...result, todayInTerm: false, dayOfWeek: null };
  const dayOfWeek = today ? weekdayForDate(today) : null;
  const todayInTerm = Boolean(today && today >= term.starts_on && today <= term.ends_on);
  const todayRows = todayInTerm ? result.entries.filter((entry) => Number(entry.day_of_week) === dayOfWeek) : [];
  return { ...result, todayInTerm, dayOfWeek, todayRows };
}

export function departmentFacultyMetrics({ scope, term, entries = [], periods = [], completeness = [], now = new Date(), timeZone, dataReady = true } = {}) {
  const unavailable = { status: 'unavailable', reason: '', count: null, withAssignmentToday: null, teachingToday: null, freeToday: null, unknownToday: null, scopeStatus: 'not_configured', complete: false };
  if (scopeNotVerified(scope)) return { ...unavailable, reason: DEPARTMENT_UNAVAILABLE_REASON };
  const facultyIds = scope.members?.facultyIds;
  if (!facultyIds) return { ...unavailable, reason: RELATIONSHIP_COPY.faculty.reason };
  if (!term) return { ...unavailable, reason: 'No academic term is selected, so faculty activity cannot be evaluated.' };
  const scopeStatus = timetableScopeStatus(completeness, term.id, 'institution');
  if (!dataReady) return { ...unavailable, reason: 'The term timetable could not be loaded, so faculty teaching and free periods are unknown.', scopeStatus, complete: isCompleteScope(scopeStatus) };
  const today = campusDate(now, timeZone);
  const dayOfWeek = weekdayForDate(today);
  const inTerm = today >= term.starts_on && today <= term.ends_on;
  const termPeriods = activePeriodsFor(periods, term.id);
  const termEntries = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id);
  const dayEntries = inTerm ? termEntries.filter((entry) => Number(entry.day_of_week) === dayOfWeek) : [];
  const evaluate = (facultyId) => {
    const facultyEntries = dayEntries.filter((entry) => entry.faculty_id === facultyId);
    if (!inTerm || !termPeriods.length) return { teaching: 0, free: 0, unknown: 0, hasAssignment: facultyEntries.length > 0 };
    const rows = personPeriodAvailability({ kind: 'faculty', identity: facultyId, periods: termPeriods, entries: facultyEntries, completeness, termId: term.id, dataReady: true, dateInTerm: true });
    return {
      teaching: rows.filter((row) => row.status === 'occupied').length,
      free: rows.filter((row) => row.status === 'free').length,
      unknown: rows.filter((row) => row.status === 'unknown').length,
      hasAssignment: facultyEntries.length > 0,
    };
  };
  const rows = facultyIds.map((facultyId) => ({ facultyId, ...evaluate(facultyId) }));
  return {
    status: 'available',
    reason: '',
    count: rows.length,
    withAssignmentToday: inTerm ? rows.filter((row) => row.hasAssignment).length : 0,
    teachingToday: rows.filter((row) => row.teaching > 0).length,
    freeToday: rows.filter((row) => row.free > 0).length,
    unknownToday: rows.filter((row) => row.unknown > 0).length,
    todayInTerm: inTerm,
    scopeStatus,
    complete: isCompleteScope(scopeStatus),
  };
}

export function departmentSectionMetrics({ scope, term, sections = [], entries = [], subjects = [], rooms = [], periods = [], completeness = [], facultyProfiles = [], dataReady = true } = {}) {
  const unavailable = { status: 'unavailable', reason: '', count: null, completeCount: null, incompleteCount: null, rows: [], unresolvedMemberIds: [] };
  if (scopeNotVerified(scope)) return { ...unavailable, reason: DEPARTMENT_UNAVAILABLE_REASON };
  const sectionIds = scope.members?.sectionIds;
  if (!sectionIds) return { ...unavailable, reason: RELATIONSHIP_COPY.sections.reason };
  if (!term) return { ...unavailable, reason: 'No academic term is selected, so department sections cannot be listed.' };
  const catalog = sectionCatalog({ term, sections, entries: dataReady ? entries : [], subjects, rooms, periods, completeness, facultyProfiles, dataReady })
    .filter((item) => sectionIds.includes(item.sectionId));
  const resolved = new Set(catalog.map((item) => item.sectionId));
  return {
    status: 'available',
    reason: '',
    count: catalog.length,
    completeCount: catalog.filter((item) => item.complete).length,
    incompleteCount: catalog.filter((item) => !item.complete).length,
    rows: catalog,
    unresolvedMemberIds: sectionIds.filter((id) => !resolved.has(id)),
    dataReady,
  };
}

export function departmentAssignmentsToday({ scope, term, entries = [], date, rooms = [], periods = [], completeness = [], dataReady = true } = {}) {
  const unavailable = { status: 'unavailable', reason: '', todayCount: null, count: null, faculty: null, sections: null, rooms: null, todayFaculty: null, todaySections: null, todayRooms: null, todayRows: [], todayInTerm: false, rows: [] };
  const scoped = scopedRows({ scope, term, entries, dataReady, today: date });
  if (scoped.status !== 'available') return { ...unavailable, reason: scoped.reason };
  const unique = (items, key) => new Set(items.map((item) => item[key]).filter(Boolean)).size;
  return {
    status: 'available',
    reason: '',
    todayInTerm: scoped.todayInTerm,
    count: scoped.entries.length,
    todayCount: scoped.todayInTerm ? scoped.todayRows.length : 0,
    faculty: unique(scoped.entries, 'faculty_id'),
    sections: unique(scoped.entries, 'section_id'),
    rooms: unique(scoped.entries, 'room_id'),
    todayRows: scoped.todayRows,
    rows: scoped.entries,
    todayFaculty: unique(scoped.todayRows, 'faculty_id'),
    todaySections: unique(scoped.todayRows, 'section_id'),
    todayRooms: unique(scoped.todayRows, 'room_id'),
  };
}

export function departmentRoomMetrics({ scope, term, rooms = [], entries = [], completeness = [], bookings = [], closures = [], now = new Date(), timeZone, dataReady = true } = {}) {
  const unavailable = { status: 'unavailable', reason: '', count: null, classrooms: null, laboratories: null, seminarHalls: null, academicallyAvailable: null, academicallyOccupied: null, academicallyUnknown: null, restricted: null, unknownOperational: null, missingRoomIds: [], interval: null };
  if (scopeNotVerified(scope)) return { ...unavailable, reason: DEPARTMENT_UNAVAILABLE_REASON };
  const roomIds = scope.members?.roomIds;
  if (!roomIds) return { ...unavailable, reason: RELATIONSHIP_COPY.rooms.reason };
  if (!term) return { ...unavailable, reason: 'No academic term is selected, so room availability cannot be evaluated.' };
  const current = campusCurrentInterval(now, timeZone);
  const interval = resolveSearchInterval(current.date, current.start, current.end, timeZone);
  if (!interval) return { ...unavailable, reason: 'The current campus time could not be resolved for availability.' };
  const dateInTerm = current.date >= term.starts_on && current.date <= term.ends_on;
  const dayOfWeek = weekdayForDate(current.date);
  const dayEntries = dataReady ? (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && Number(entry.day_of_week) === dayOfWeek) : [];
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const items = roomIds.map((id) => roomById.get(id)).filter(Boolean).map((room) => ({
    room,
    availability: resourceAvailability({ room, start: interval.start, end: interval.end, entries: dayEntries, completeness, termId: term.id, dataReady, dateInTerm, reservations: bookings, closures, startsAt: interval.startsAt, endsAt: interval.endsAt }),
  }));
  return {
    status: 'available',
    reason: '',
    count: items.length,
    classrooms: items.filter((item) => item.room.category === 'classroom').length,
    laboratories: items.filter((item) => item.room.category === 'laboratory').length,
    seminarHalls: items.filter((item) => item.room.category === 'seminar_hall').length,
    academicallyAvailable: items.filter((item) => item.availability.academic.status === 'free').length,
    academicallyOccupied: items.filter((item) => item.availability.academic.status === 'occupied').length,
    academicallyUnknown: items.filter((item) => item.availability.academic.status === 'unknown').length,
    restricted: items.filter((item) => item.availability.operational.status === 'operationally_unavailable').length,
    unknownOperational: items.filter((item) => item.availability.operational.status === 'unknown').length,
    items,
    missingRoomIds: roomIds.filter((id) => !roomById.has(id)),
    interval: { date: current.date, dayOfWeek, start: interval.start, end: interval.end, dateInTerm },
  };
}

export function departmentPeriodStats({
  scope, term, rooms = [], entries = [], academicData = {}, date, weekly, dataReady,
  operatingDays = [1, 2, 3, 4, 5],
}) {
  const { facultyIds, roomIds } = scopeNotVerified(scope) ? {} : scope.members || {};
  const inactiveFaculty = new Set((academicData.roleAssignments || [])
    .filter(row => row.account_status === 'suspended').map(row => row.user_id));
  const staff = facultyIds?.filter(id => !inactiveFaculty.has(id));
  const roomById = new Map(rooms.map(room => [room.id, room]));
  const activeRooms = roomIds?.every(id => roomById.has(id)) ? roomIds.filter(id => {
    const room = roomById.get(id);
    return room.is_active !== false && room.operational_status !== 'retired';
  }) : null;
  const periods = activePeriodsFor(academicData.periods || [], term?.id);
  const completeness = academicData.completeness || [];
  const days = weekly ? 7 : 1;
  const start = weekly ? shiftCampusDate(date, 1 - weekdayForDate(date)) : date;
  const dates = Array.from({ length: days }, (_, offset) => shiftCampusDate(start, offset))
    .filter(day => term && day >= term.starts_on && day <= term.ends_on);
  const resultFor = (kind, ids) => {
    const result = { active: ids?.length ?? null, free: null, average: null };
    if (!dataReady || !dates.length || !periods.length || !ids) return result;
    const free = new Set();
    let count = 0;
    let unknown = false;
    for (const day of dates) {
      const weekday = weekdayForDate(day);
      if (!operatingDays.includes(weekday)) continue;
      const index = createAvailabilityIndex({ entries: entries.filter(entry =>
        entry.term_id === term.id && Number(entry.day_of_week) === weekday) });
      for (const identity of ids) {
        for (const period of periods) {
          const { status } = academicAvailability({ kind, identity, start: period.starts_at,
            end: period.ends_at, completeness, termId: term.id, index });
          if (status === 'free') { free.add(identity); count++; }
          if (status === 'unknown') unknown = true;
        }
      }
    }
    if (!unknown) return { ...result, free: free.size, average: count / days };
    return result;
  };
  return { days, rooms: resultFor('room', activeRooms), staff: resultFor('faculty', staff) };
}

export function departmentOverview({ scope, term, entries = [], entriesStatus = 'idle', academicData = {}, rooms = [], bookings = [], closures = [], now = new Date(), timeZone } = {}) {
  const dataReady = entriesStatus === 'ready';
  const today = campusDate(now, timeZone);
  const periodsAll = academicData.periods || [];
  const completeness = academicData.completeness || [];
  const termPeriods = term ? activePeriodsFor(periodsAll, term.id) : [];
  const institutionScopeStatus = timetableScopeStatus(completeness, term?.id, 'institution');
  return {
    today,
    termPeriods,
    currentPeriod: currentPeriodState({ periods: termPeriods, now, timeZone }),
    institutionScopeStatus,
    institutionScopeComplete: isCompleteScope(institutionScopeStatus),
    entriesReady: dataReady,
    faculty: departmentFacultyMetrics({ scope, term, entries, periods: periodsAll, completeness, now, timeZone, dataReady }),
    sections: departmentSectionMetrics({ scope, term, sections: academicData.sections || [], entries, subjects: academicData.subjects || [], rooms, periods: periodsAll, completeness, facultyProfiles: academicData.facultyProfiles || [], dataReady }),
    assignments: departmentAssignmentsToday({ scope, term, entries, date: today, rooms, periods: periodsAll, completeness, dataReady }),
    rooms: departmentRoomMetrics({ scope, term, rooms, entries, completeness, bookings, closures, now, timeZone, dataReady }),
    reservations: departmentReservationMonitoring({ scope }),
    relationships: departmentRelationshipReport(scope),
  };
}

export function departmentFacultyRoster({ scope, term, entries = [], facultyProfiles = [], subjects = [], sections = [], rooms = [], periods = [], completeness = [], now = new Date(), timeZone, dataReady = true } = {}) {
  const unavailable = { status: 'unavailable', reason: '', rows: [], scopeStatus: 'not_configured' };
  if (scopeNotVerified(scope)) return { ...unavailable, reason: DEPARTMENT_UNAVAILABLE_REASON };
  const facultyIds = scope.members?.facultyIds;
  if (!facultyIds) return { ...unavailable, reason: RELATIONSHIP_COPY.faculty.reason };
  const scopeStatus = timetableScopeStatus(completeness, term?.id, 'institution');
  const today = campusDate(now, timeZone);
  const inTerm = Boolean(term && today >= term.starts_on && today <= term.ends_on);
  const facultyById = new Map((facultyProfiles || []).map((person) => [person.id, person]));
  const subjectById = new Map((subjects || []).map((subject) => [subject.id, subject]));
  const sectionById = new Map((sections || []).map((section) => [section.id, section]));
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const termEntries = term && dataReady ? (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id) : [];
  const rows = facultyIds.map((facultyId) => {
    const profile = facultyById.get(facultyId);
    const facultyEntries = termEntries.filter((entry) => entry.faculty_id === facultyId);
    const day = term && dataReady && inTerm
      ? personDayTimetable({ kind: 'faculty', identity: facultyId, term, periods, entries: facultyEntries, completeness, date: today, dataReady })
      : null;
    const summary = term && dataReady
      ? personScheduleSummary({ kind: 'faculty', identity: facultyId, term, periods, entries: facultyEntries, now, timeZone, horizonDays: 14 })
      : null;
    const subjectMap = new Map();
    facultyEntries.forEach((entry) => {
      const subject = subjectById.get(entry.subject_id);
      subjectMap.set(entry.subject_id || entry.subject || 'subject-unrecorded', { id: entry.subject_id || null, code: subject?.code || '', name: subject?.name || entry.subject || 'Subject not recorded' });
    });
    const sectionMap = new Map();
    facultyEntries.forEach((entry) => {
      const section = sectionById.get(entry.section_id);
      sectionMap.set(entry.section_id || `section-${entry.section || 'unrecorded'}`, { id: entry.section_id || null, code: section?.code || '', name: section?.name || entry.section || 'Section record unavailable' });
    });
    const roomMap = new Map();
    facultyEntries.forEach((entry) => {
      const room = roomById.get(entry.room_id);
      if (entry.room_id) roomMap.set(entry.room_id, { id: entry.room_id, label: room ? `${room.code} · ${room.name}` : 'Room record unavailable' });
    });
    return {
      facultyId,
      displayName: profile?.display_name || 'Faculty directory details unavailable',
      directoryAvailable: Boolean(profile),
      staffIdentifier: profile?.staff_identifier ?? null,
      departmentLink: 'unverified',
      subjects: [...subjectMap.values()],
      sections: [...sectionMap.values()],
      rooms: [...roomMap.values()],
      today: day ? { inTerm, scopeStatus: day.scopeStatus, rows: day.rows, teaching: day.teaching.length, free: day.free.length, unknown: day.unknown.length } : null,
      upcoming: summary ? summary.upcomingClasses.slice(0, 4).map((item) => ({ entryId: item.entry?.id, date: item.date, subject: subjectById.get(item.entry?.subject_id)?.name || item.entry?.subject || 'Subject not recorded', period: item.period || null, room: roomById.get(item.entry?.room_id) || null, startsAt: item.entry?.starts_at, endsAt: item.entry?.ends_at })) : [],
      nextClass: summary?.nextClass ? { date: summary.nextClass.date, startsAt: summary.nextClass.entry?.starts_at, endsAt: summary.nextClass.entry?.ends_at } : null,
      timetableCompleteness: scopeStatus,
      complete: isCompleteScope(scopeStatus),
      entryCount: facultyEntries.length,
      dataReady,
    };
  });
  return { status: 'available', reason: '', rows, scopeStatus, complete: isCompleteScope(scopeStatus), inTerm, dataReady };
}

export function departmentSectionRoster({ scope, term, sections = [], entries = [], subjects = [], rooms = [], periods = [], completeness = [], facultyProfiles = [], date, dataReady = true } = {}) {
  const metrics = departmentSectionMetrics({ scope, term, sections, entries, subjects, rooms, periods, completeness, facultyProfiles, dataReady });
  if (metrics.status !== 'available') return { ...metrics, date: date || null };
  return {
    ...metrics,
    date: date || null,
    rows: metrics.rows.map((item) => ({
      ...item,
      today: dataReady && date && term
        ? sectionDayTimetable({ sectionId: item.sectionId, term, periods, entries, completeness, date, dataReady })
        : null,
    })),
  };
}

function roomScopeFor({ scope, term, entries = [], dataReady = true } = {}) {
  if (scopeNotVerified(scope)) return { status: 'unavailable', kind: 'none', ids: [], reason: DEPARTMENT_UNAVAILABLE_REASON, label: '', note: '' };
  if (scope.members?.roomIds) {
    return {
      status: 'available',
      kind: 'owned',
      ids: scope.members.roomIds,
      label: 'Department-associated rooms and laboratories',
      note: 'Membership comes from an authoritative department resource relationship.',
      ownership: 'authoritative',
      reason: '',
    };
  }
  const scoped = departmentEntries({ scope, term, entries, dataReady });
  if (scoped.status === 'available') {
    const ids = [...new Set(scoped.entries.map((entry) => entry.room_id).filter(Boolean))].sort();
    return {
      status: 'available',
      kind: 'usage',
      ids,
      label: 'Rooms used by department academic assignments',
      note: 'Derived from active timetable entries for department faculty or sections. These rooms are not department-owned; operational restrictions apply to the shared institutional inventory.',
      ownership: 'not_recorded',
      reason: RELATIONSHIP_COPY.rooms.reason,
    };
  }
  return { status: 'unavailable', kind: 'none', ids: [], label: '', note: '', ownership: 'not_recorded', reason: scoped.reason };
}

// Department-oriented resource view over the existing inventory and availability services.
// Room ownership is only shown when an authoritative relationship exists; otherwise the inventory is
// labelled as institution-wide and never attributed to a department from room names or timetable usage.
export function departmentRoomsView({
  scope, term, rooms = [], entries = [], completeness = [], date, start, end, startsAt, endsAt,
  dataReady = true, dateInTerm = true, bookings = [], closures = [], reservationRows = null,
  reservationError = false, now = new Date(), timeZone, filters = {},
} = {}) {
  const roomScope = roomScopeFor({ scope, term, entries, dataReady });
  const scopedEntries = departmentEntries({ scope, term, entries, dataReady });
  const departmentUsageIds = scopedEntries.status === 'available' ? new Set(scopedEntries.entries.map((entry) => entry.room_id).filter(Boolean)) : null;
  const dayOfWeek = date ? weekdayForDate(date) : null;
  const dayEntries = dataReady && term && date ? (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && Number(entry.day_of_week) === dayOfWeek) : [];
  const owned = roomScope.status === 'available' && roomScope.kind === 'owned';
  const inventory = owned ? (scope.members?.roomIds || []).map((id) => (rooms || []).find((room) => room.id === id)).filter(Boolean) : (rooms || []);
  const filtered = filterSearchRooms(inventory, { category: filters.category || 'all', building: filters.building || '', floor: filters.floor || '', roomId: filters.roomId || '', query: filters.query || '', minimumCapacity: filters.minimumCapacity ?? '', equipment: filters.equipment || '', includeInactive: true });
  const rows = buildRoomRows(filtered, { termId: term?.id, date, dayEntries, completeness, dataReady, dateInTerm, start, end, startsAt, endsAt, bookings, closures, reservationRows, reservationError, now, timeZone });
  const academicStatus = filters.academicStatus || 'all';
  const operationalStatus = filters.operationalStatus || 'all';
  return {
    inventoryScope: owned
      ? { status: 'available', kind: 'department', label: roomScope.label, note: roomScope.note, reason: '' }
      : { status: 'available', kind: 'institution', label: 'Institution-wide inventory (shared, not department-owned)', note: 'Room ownership is not recorded, so every room below is shown as a shared institutional resource that is visible to your account. It is not a department-owned list and is not attributed to a department.', reason: roomScope.reason || RELATIONSHIP_COPY.rooms.reason },
    ownership: owned
      ? { status: 'available', reason: '' }
      : { status: 'unavailable', reason: RELATIONSHIP_COPY.rooms.reason },
    departmentUsage: departmentUsageIds
      ? { status: 'available', roomIds: [...departmentUsageIds].sort(), reason: '' }
      : { status: 'unavailable', reason: scopedEntries.reason },
    roomScope,
    items: rows.filter((row) => (academicStatus === 'all' || row.availability.academic.status === academicStatus) && (operationalStatus === 'all' || row.availability.operational.status === operationalStatus)),
    totalBeforeStatusFilters: rows.length,
    missingRoomIds: owned ? (scope.members?.roomIds || []).filter((id) => !(rooms || []).some((room) => room.id === id)) : [],
    dayOfWeek,
    dayEntriesReady: dataReady,
  };
}

function buildRoomRows(rooms, { termId, date, dayEntries, completeness, dataReady, dateInTerm, start, end, startsAt, endsAt, bookings, closures, reservationRows, reservationError, now, timeZone }) {
  const rows = rooms.map((room) => {
    const roomEntries = (dayEntries || []).filter((entry) => entry.room_id === room.id);
    const roomBookings = (bookings || []).filter((booking) => booking && booking.room_id === room.id);
    const availability = resourceAvailability({
      room, start, end, entries: dayEntries || [], completeness, termId, dataReady, dateInTerm,
      reservationResult: reservationRows ? reservationRows[room.id] : undefined,
      reservationError: reservationError || !reservationRows,
      reservations: roomBookings, closures, startsAt, endsAt,
    });
    const dayOfWeek = date ? weekdayForDate(date) : null;
    const dayAssignments = roomEntries.filter((entry) => Number(entry.day_of_week) === dayOfWeek)
      .slice().sort((left, right) => minutesFromTime(left.starts_at) - minutesFromTime(right.starts_at));
    const upcomingAssignments = dayAssignments.filter((entry) => end && minutesFromTime(entry.starts_at) >= minutesFromTime(end));
    const activeBookings = roomBookings.filter((booking) => isActiveReservation(booking));
    const intervalReservations = activeBookings.filter((booking) => startsAt && endsAt && intervalOverlaps(startsAt, endsAt, booking.starts_at, booking.ends_at));
    const upcomingReservations = activeBookings.filter((booking) => date && campusDate(new Date(booking.starts_at), timeZone) === date && new Date(booking.ends_at).getTime() > now.getTime())
      .slice().sort((left, right) => new Date(left.starts_at) - new Date(right.starts_at));
    const roomClosures = (closures || []).filter((closure) => closure.room_id === room.id && startsAt && endsAt && intervalOverlaps(startsAt, endsAt, closure.starts_at, closure.ends_at));
    return { room, availability, dayAssignments, upcomingAssignments, activeReservations: intervalReservations, upcomingReservations, closures: roomClosures };
  });
  return rows;
}

export function departmentReservationMonitoring({ scope } = {}) {
  const base = {
    status: 'restricted',
    reason: RELATIONSHIP_COPY.reservations.reason,
    requirement: RELATIONSHIP_COPY.reservations.requirement,
    rows: [],
    summary: null,
  };
  if (scopeNotVerified(scope)) return { ...base, reason: DEPARTMENT_UNAVAILABLE_REASON };
  return base;
}

export function departmentMonitorSnapshot({
  scope, term, academicData = {}, entries = [], entriesReady = true,
  date, start, end, startsAt, endsAt, dateInTerm = false,
  rooms = [], bookings = [], closures = [], reservationRows = null, reservationError = false,
  filters = {}, now = new Date(), timeZone,
} = {}) {
  const completeness = academicData.completeness || [];
  const periodsAll = academicData.periods || [];
  const subjects = academicData.subjects || [];
  const sectionsAll = academicData.sections || [];
  const facultyProfiles = academicData.facultyProfiles || [];
  const institutionScopeStatus = timetableScopeStatus(completeness, term?.id, 'institution');
  const academicReady = Boolean(entriesReady && term && start && end && timeRangesOverlap(start, end, start, end));
  const dayOfWeek = date ? weekdayForDate(date) : null;
  const dayEntries = academicReady && dateInTerm ? (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && Number(entry.day_of_week) === dayOfWeek) : [];
  const termPeriods = term ? activePeriodsFor(periodsAll, term.id) : [];
  const sectionById = new Map(sectionsAll.map((section) => [section.id, section]));
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const facultyById = new Map(facultyProfiles.map((person) => [person.id, person]));
  const subjectName = (entry) => subjects.find((subject) => subject.id === entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const windowEnd = minutesFromTime(end);
  const emptyResult = { status: 'unavailable', reason: DEPARTMENT_UNAVAILABLE_REASON, rows: [], summary: null };
  if (scopeNotVerified(scope)) return { scope: { status: 'unavailable', reason: DEPARTMENT_UNAVAILABLE_REASON }, date, dayOfWeek, start, end, dateInTerm, academicReady, completeness: { institution: institutionScopeStatus, complete: isCompleteScope(institutionScopeStatus) }, faculty: emptyResult, sections: emptyResult, rooms: { ...emptyResult, items: [], roomScope: { status: 'unavailable', kind: 'none', ids: [], reason: DEPARTMENT_UNAVAILABLE_REASON } }, reservations: departmentReservationMonitoring({ scope }) };

  const periodStatusRows = (kind, identity) => (academicReady && dateInTerm && termPeriods.length
    ? personPeriodAvailability({ kind, identity, periods: termPeriods, entries: dayEntries, completeness, termId: term.id, dataReady: academicReady, dateInTerm })
    : termPeriods.map((period) => ({ period, status: 'unknown', assignments: [], reason: 'Timetable data or interval is unavailable.' })));
  const upcomingFrom = (rows) => (windowEnd === null ? [] : rows.filter((row) => row.status === 'occupied' && minutesFromTime(row.period.starts_at) !== null && minutesFromTime(row.period.starts_at) >= windowEnd));

  let faculty = emptyResult;
  const facultyIds = scope.members?.facultyIds;
  if (facultyIds) {
    const rows = facultyIds.map((facultyId) => {
      const academic = academicAvailability({ kind: 'faculty', identity: facultyId, start, end, entries: dayEntries, completeness, termId: term?.id, dataReady: academicReady, dateInTerm: Boolean(term && dateInTerm) });
      const periods = periodStatusRows('faculty', facultyId);
      const assignments = academic.assignments || [];
      return {
        facultyId,
        displayName: facultyById.get(facultyId)?.display_name || 'Faculty directory details unavailable',
        status: academic.status,
        reason: academic.reason,
        assignments: assignments.map((entry) => ({ entry, subject: subjectName(entry), section: sectionById.get(entry.section_id) || null, room: roomById.get(entry.room_id) || null })),
        upcoming: upcomingFrom(periods),
        freePeriods: periods.filter((row) => row.status === 'free').length,
        unknownPeriods: periods.filter((row) => row.status === 'unknown').length,
        periods,
      };
    });
    faculty = { status: 'available', reason: '', rows, summary: { count: rows.length, scheduled: rows.filter((row) => row.status === 'occupied').length, free: rows.filter((row) => row.status === 'free').length, unknown: rows.filter((row) => row.status !== 'occupied' && row.status !== 'free').length, teachingLaterToday: rows.filter((row) => row.upcoming.length > 0).length } };
  } else {
    faculty = { ...emptyResult, reason: RELATIONSHIP_COPY.faculty.reason };
  }

  let sections = emptyResult;
  const sectionIds = scope.members?.sectionIds;
  if (sectionIds) {
    const rows = sectionIds.map((sectionId) => {
      const section = sectionById.get(sectionId) || null;
      const scopeStatus = timetableScopeStatus(completeness, term?.id, 'section', sectionId);
      const academic = academicAvailability({ kind: 'section', identity: sectionId, start, end, entries: dayEntries, completeness, termId: term?.id, dataReady: academicReady, dateInTerm: Boolean(term && dateInTerm) });
      const periods = periodStatusRows('section', sectionId);
      const assignments = academic.assignments || [];
      return {
        sectionId,
        code: section?.code || 'Section',
        name: section?.name || 'Section record unavailable',
        yearOfStudy: section?.year_of_study ?? null,
        scopeStatus,
        complete: isCompleteScope(scopeStatus),
        status: academic.status,
        reason: academic.reason,
        assignments: assignments.map((entry) => ({ entry, subject: subjectName(entry), faculty: facultyById.get(entry.faculty_id) || null, room: roomById.get(entry.room_id) || null })),
        upcoming: upcomingFrom(periods),
        freePeriods: periods.filter((row) => row.status === 'free').length,
        unknownPeriods: periods.filter((row) => row.status === 'unknown').length,
        periods,
      };
    });
    sections = { status: 'available', reason: '', rows, summary: { count: rows.length, scheduled: rows.filter((row) => row.status === 'occupied').length, free: rows.filter((row) => row.status === 'free').length, unknown: rows.filter((row) => row.status !== 'occupied' && row.status !== 'free').length, completeScopes: rows.filter((row) => row.complete).length } };
  } else {
    sections = { ...emptyResult, reason: RELATIONSHIP_COPY.sections.reason };
  }

  const roomScope = roomScopeFor({ scope, term, entries, dataReady: entriesReady });
  let roomsResult = { ...emptyResult, items: [], summary: null, roomScope };
  if (roomScope.status === 'available') {
    const baseRooms = roomScope.ids.map((id) => roomById.get(id)).filter(Boolean);
    const eligible = filterSearchRooms(baseRooms, { category: filters.category || 'all', building: filters.building || '', floor: filters.floor || '', includeInactive: true });
    const reservationStatus = filters.reservationStatus || 'all';
    const items = eligible.map((room) => {
      const roomEntries = dayEntries.filter((entry) => entry.room_id === room.id);
      const availability = resourceAvailability({
        room, start, end, entries: roomEntries.length ? roomEntries : dayEntries, completeness, termId: term?.id, dataReady: academicReady, dateInTerm,
        reservationResult: reservationRows ? reservationRows[room.id] : undefined,
        reservationError: reservationError || !reservationRows,
        reservations: bookings, closures, startsAt, endsAt,
      });
      const visibleReservations = (bookings || []).filter((booking) => booking && booking.room_id === room.id && startsAt && endsAt && intervalOverlaps(startsAt, endsAt, booking.starts_at, booking.ends_at))
        .filter((booking) => reservationStatus === 'all' || booking.status === reservationStatus);
      return { room, availability, visibleReservations, assignments: roomEntries };
    });
    const academicStatus = filters.academicStatus || 'all';
    const operationalStatus = filters.operationalStatus || 'all';
    const filtered = items.filter((item) => (academicStatus === 'all' || item.availability.academic.status === academicStatus)
      && (operationalStatus === 'all' || item.availability.operational.status === operationalStatus));
    roomsResult = {
      status: 'available',
      reason: '',
      roomScope,
      items: filtered,
      totalBeforeStatusFilters: items.length,
      summary: {
        total: filtered.length,
        classrooms: filtered.filter((item) => item.room.category === 'classroom').length,
        laboratories: filtered.filter((item) => item.room.category === 'laboratory').length,
        seminarHalls: filtered.filter((item) => item.room.category === 'seminar_hall').length,
        academicallyFree: filtered.filter((item) => item.availability.academic.status === 'free').length,
        academicallyOccupied: filtered.filter((item) => item.availability.academic.status === 'occupied').length,
        academicallyUnknown: filtered.filter((item) => item.availability.academic.status === 'unknown').length,
        operationallyRestricted: filtered.filter((item) => item.availability.operational.status === 'operationally_unavailable').length,
        operationallyUnknown: filtered.filter((item) => item.availability.operational.status === 'unknown').length,
        availableAndUnreserved: filtered.filter((item) => item.availability.status === 'free').length,
      },
    };
  }

  return {
    scope: { status: 'verified', reason: '' },
    date, dayOfWeek, start, end, dateInTerm, academicReady,
    completeness: { institution: institutionScopeStatus, complete: isCompleteScope(institutionScopeStatus) },
    faculty, sections, rooms: roomsResult,
    reservations: departmentReservationMonitoring({ scope }),
  };
}
