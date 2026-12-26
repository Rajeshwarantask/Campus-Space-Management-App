import {
  activePeriodsFor,
  dayLabel,
  defaultAcademicTerm,
  isCompleteScope,
  personDayTimetable,
  personScheduleSummary,
  personWeekTimetable,
  timetableScopeStatus,
} from './teacherWorkspace';

export const STUDENT_AREAS = [
  ['overview', 'Overview'],
  ['timetable', 'My Timetable'],
  ['find', 'Find Resources'],
  ['sections', 'Section Information'],
];

export const STUDENT_WORKSPACE_LIMITS = [
  'The Student Workspace is read-only: reservations, approval requests and priority claims are never submitted from here.',
  'Booking and administrative workflows stay in their own screens and remain limited by your verified account role and the existing database policies and functions.',
  'Northstar stores no student registry, registration-number mapping, attendance or grade records, so personal identity, personal timetable and section membership are not invented for this account.',
];

const EMPTY_IDENTITY = {
  status: 'unauthenticated',
  studentId: null,
  displayName: null,
  registrationNumber: null,
  sectionIds: [],
  reason: '',
};

// Student identity comes only from the account's own student_profiles row and its active
// section_enrollments rows. It is never inferred from email, account role or section lists.
export function resolveStudentIdentity({ userId, academicSchema = {}, academicData = {} } = {}) {
  if (!userId) return { ...EMPTY_IDENTITY, reason: 'Sign in to open the Student Workspace.' };
  if (!academicSchema.available || academicSchema.schemaMissing || academicSchema.academicDataError) {
    return {
      ...EMPTY_IDENTITY,
      status: 'unavailable',
      reason: academicSchema.academicDataError || academicSchema.error || 'Academic records could not be loaded, so personal student information cannot be checked.',
    };
  }
  const profile = academicData.studentProfile;
  if (!profile || profile.id !== userId) {
    return {
      ...EMPTY_IDENTITY,
      status: 'not_linked',
      reason: 'Northstar has no authoritative student profile linked to this sign-in. Personal details, registration number, personal timetable and your section are not shown.',
    };
  }
  const enrollments = (academicData.studentEnrollments || []).filter((row) => row && row.student_id === userId && row.is_active !== false);
  const sections = (academicData.sections || []).filter((section) => enrollments.some((row) => row.section_id === section.id));
  return {
    ...EMPTY_IDENTITY,
    status: 'verified',
    studentId: userId,
    displayName: profile.display_name,
    registrationNumber: profile.registration_number || null,
    sectionIds: sections.map((section) => section.id),
    reason: sections.length ? '' : 'No active section enrolment is recorded for the current term.',
  };
}

// The Student Workspace belongs to ordinary authenticated accounts. Verified faculty, administrators
// and event organizers keep their own workspaces; the role comes from the verified current_role RPC.
export function studentWorkspaceAccess({ role, roleVerified = false, facultyStatus = 'unverified' } = {}) {
  if (!roleVerified) return { allowed: false, reason: 'Your account role could not be verified.' };
  if (facultyStatus === 'verified') return { allowed: false, reason: 'This account is linked to a faculty profile; use the Teacher Workspace.' };
  if (role === 'user') return { allowed: true, reason: '' };
  if (role === 'admin') return { allowed: false, reason: 'Administrator accounts use the administrative workspaces.' };
  if (role === 'event_organizer') return { allowed: false, reason: 'Event organizer accounts use the shared operations workspaces.' };
  if (role === 'blocked') return { allowed: false, reason: 'This account is not permitted to use the Student Workspace.' };
  return { allowed: false, reason: 'This account role does not include a Student Workspace.' };
}

export function defaultStudentTerm(academicData = {}, date) {
  return defaultAcademicTerm(academicData, date);
}

export function activeTermSections({ termId, sections = [] } = {}) {
  if (!termId) return [];
  return (sections || [])
    .filter((section) => section && section.term_id === termId && section.is_active !== false)
    .slice()
    .sort((left, right) => `${left.code || left.name || ''}`.localeCompare(`${right.code || right.name || ''}`));
}

export function sectionScopeStatus({ completeness = [], termId, sectionId } = {}) {
  return timetableScopeStatus(completeness, termId, 'section', sectionId);
}

function scheduleSlot(entry, { periodById, periodByNumber, roomById, subjectById }) {
  const period = periodById.get(entry.academic_period_id) || periodByNumber.get(Number(entry.period)) || null;
  const subject = subjectById.get(entry.subject_id);
  return {
    entry,
    dayOfWeek: Number(entry.day_of_week),
    day: dayLabel(entry.day_of_week),
    period,
    room: roomById.get(entry.room_id) || null,
    subjectName: subject?.name || entry.subject || 'Subject not recorded',
    startsAt: entry.starts_at,
    endsAt: entry.ends_at,
  };
}

// Section information is derived only from configured academic sections and timetable rows in the
// selected term. No roster, registration numbers, attendance or grades exist to expose.
export function sectionCatalog({ term, sections = [], entries = [], subjects = [], rooms = [], periods = [], completeness = [], facultyProfiles = [], dataReady = true } = {}) {
  if (!term) return [];
  const termEntries = dataReady ? (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id) : [];
  const termPeriods = activePeriodsFor(periods, term.id);
  const periodById = new Map(termPeriods.map((period) => [period.id, period]));
  const periodByNumber = new Map(termPeriods.map((period) => [Number(period.period_number), period]));
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const subjectById = new Map((subjects || []).map((subject) => [subject.id, subject]));
  const facultyById = new Map((facultyProfiles || []).map((person) => [person.id, person]));

  return activeTermSections({ termId: term.id, sections }).map((section) => {
    const sectionEntries = termEntries.filter((entry) => entry.section_id === section.id);
    const scopeStatus = sectionScopeStatus({ completeness, termId: term.id, sectionId: section.id });
    const subjectsTaught = [...new Map(sectionEntries.map((entry) => {
      const subject = subjectById.get(entry.subject_id);
      const id = entry.subject_id || entry.subject || 'subject-unrecorded';
      return [id, { id, code: subject?.code || '', name: subject?.name || entry.subject || 'Subject not recorded' }];
    })).values()];
    const facultyNames = [...new Set(sectionEntries.map((entry) => facultyById.get(entry.faculty_id)?.display_name).filter(Boolean))];
    const unresolvedFaculty = sectionEntries.some((entry) => entry.faculty_id && !facultyById.get(entry.faculty_id)?.display_name);
    const schedule = sectionEntries
      .map((entry) => scheduleSlot(entry, { periodById, periodByNumber, roomById, subjectById }))
      .sort((left, right) => left.dayOfWeek - right.dayOfWeek || Number(left.entry.period) - Number(right.entry.period));
    return {
      sectionId: section.id,
      section,
      code: section.code || 'Section',
      name: section.name || 'Section name unavailable',
      yearOfStudy: section.year_of_study ?? null,
      scopeStatus,
      complete: isCompleteScope(scopeStatus),
      subjects: subjectsTaught,
      faculty: facultyNames,
      unresolvedFaculty,
      schedule,
      dataReady,
      canManage: false,
    };
  });
}

export function sectionDayTimetable({ sectionId, term, periods = [], entries = [], completeness = [], date, dataReady = true } = {}) {
  return personDayTimetable({ kind: 'section', identity: sectionId, term, periods, entries, completeness, date, dataReady });
}

export function sectionWeekTimetable({ sectionId, term, periods = [], entries = [], completeness = [], dataReady = true } = {}) {
  return personWeekTimetable({ kind: 'section', identity: sectionId, term, periods, entries, completeness, dataReady });
}

export function sectionScheduleSummary({ sectionId, term, periods = [], entries = [], now = new Date(), timeZone, horizonDays = 60 } = {}) {
  return personScheduleSummary({ kind: 'section', identity: sectionId, term, periods, entries, now, timeZone, horizonDays });
}
