import { personPeriodAvailability } from './availability';
import { campusDate, shiftCampusDate } from './bookingWindow';
import { campusLocalToUtc } from './roomAvailability';
import { intervalOverlaps, isActiveReservation } from './timetable';

const COMPLETE_SCOPE = new Set(['complete', 'published']);
const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

export const WEEKDAYS = [[1, 'Monday', 'Mon'], [2, 'Tuesday', 'Tue'], [3, 'Wednesday', 'Wed'], [4, 'Thursday', 'Thu'], [5, 'Friday', 'Fri'], [6, 'Saturday', 'Sat'], [7, 'Sunday', 'Sun']];

export function weekdayForDate(date) {
  return new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
}

export function dayLabel(dayOfWeek) {
  return WEEKDAYS.find(([day]) => Number(day) === Number(dayOfWeek))?.[1] || 'Unspecified day';
}

export function minutesFromTime(value) {
  const match = String(value || '').match(TIME_PATTERN);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] || 0);
  if (minutes > 59 || seconds > 59 || hours > 24 || (hours === 24 && (minutes !== 0 || seconds !== 0))) return null;
  return hours * 60 + minutes;
}

export function timetableScopeStatus(completeness = [], termId, scopeType = 'institution', sectionId = null) {
  const scope = (completeness || []).find((item) => item.term_id === termId && item.scope_type === scopeType && (scopeType !== 'section' || item.section_id === sectionId));
  return scope?.status || 'not_configured';
}

export function isCompleteScope(status) {
  return COMPLETE_SCOPE.has(status);
}

export function activePeriodsFor(periods = [], termId) {
  return (periods || []).filter((period) => period.term_id === termId && period.is_active !== false)
    .slice().sort((left, right) => Number(left.period_number) - Number(right.period_number));
}

export function termForDate(terms = [], date) {
  if (!date) return null;
  const matches = (terms || []).filter((term) => date >= term.starts_on && date <= term.ends_on);
  return matches.length === 1 ? matches[0] : null;
}

export function defaultAcademicTerm(academicData = {}, date) {
  const years = academicData.years || [];
  const terms = academicData.terms || [];
  const year = years.find((item) => item.status === 'active') || years[0];
  const yearTerms = year ? terms.filter((term) => term.academic_year_id === year.id) : terms;
  return termForDate(yearTerms, date) || yearTerms.find((term) => term.status === 'active') || yearTerms[0] || termForDate(terms, date) || terms[0] || null;
}

export const defaultTeacherTerm = defaultAcademicTerm;

// Faculty identity requires an authoritative faculty_profiles row whose id is the
// signed-in auth user id (enforced by faculty_profiles.id REFERENCES auth.users(id)).
// Directory rows only expose id and display_name, so profile fields may be restricted.
export function resolveFacultyIdentity({ userId, academicData = {}, academicSchema = {} } = {}) {
  const empty = { status: 'unauthenticated', facultyId: null, displayName: null, staffIdentifier: null, department: null, profileFields: 'unavailable', reason: '' };
  if (!userId) return { ...empty, reason: 'Sign in to establish a faculty identity.' };
  if (!academicSchema.available || academicSchema.schemaMissing || academicSchema.academicDataError) {
    return {
      ...empty,
      status: 'unavailable',
      reason: academicSchema.academicDataError || academicSchema.error || 'Faculty directory data could not be loaded, so teacher identity cannot be verified.',
    };
  }
  const profiles = Array.isArray(academicData.facultyProfiles) ? academicData.facultyProfiles : [];
  const profile = profiles.find((item) => item && item.id === userId);
  if (!profile) {
    return { ...empty, status: 'unverified', reason: 'No authoritative faculty profile is linked to this sign-in.' };
  }
  // The shared faculty directory exposes identity, name and department reference only;
  // staff identifiers stay on the account's own faculty_profiles row.
  const exposesProfileFields = Object.prototype.hasOwnProperty.call(profile, 'staff_identifier');
  const profileDepartment = (Array.isArray(academicData.departments) ? academicData.departments : [])
    .find((department) => department && department.id === profile.department_id) || null;
  return {
    status: 'verified',
    facultyId: profile.id,
    displayName: profile.display_name || 'Faculty member',
    staffIdentifier: profile.staff_identifier ?? null,
    department: profileDepartment?.name || null,
    profileFields: exposesProfileFields ? 'available' : 'restricted',
    reason: '',
  };
}

// Booking permission is derived from the verified institutional role, never from
// faculty status. Students, suspended and unassigned accounts cannot submit reservations.
export function bookingEligibility({ role, roleVerified = false } = {}) {
  if (!roleVerified) {
    return { status: 'unknown', allowed: false, priorityAllowed: false, reason: 'Your account role could not be verified, so reservation submission stays unavailable. Resource availability can still be inspected in Find Resources.' };
  }
  if (['student', 'suspended', 'unassigned', 'blocked'].includes(role)) {
    return {
      status: role === 'student' ? 'read-only' : 'blocked',
      allowed: false,
      priorityAllowed: false,
      reason: role === 'student'
        ? 'Student accounts cannot reserve institutional resources. Resource availability can still be inspected in Search.'
        : 'Your account is not permitted to submit reservations. Resource availability can still be inspected in Find Resources.',
    };
  }
  if (!['faculty', 'hod', 'admin'].includes(role)) {
    return { status: 'blocked', allowed: false, priorityAllowed: false, reason: 'Your account is not permitted to submit reservations. Resource availability can still be inspected in Find Resources.' };
  }
  return { status: 'eligible', allowed: true, priorityAllowed: role === 'admin', reason: '' };
}

export function currentPeriodState({ periods = [], now = new Date(), timeZone } = {}) {
  const date = campusDate(now, timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
    .reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const active = (periods || []).filter((period) => period.is_active !== false)
    .slice().sort((left, right) => Number(left.period_number) - Number(right.period_number));
  if (!active.length) return { status: 'unconfigured', period: null, date, minutes, nextPeriod: null };
  const current = active.find((period) => {
    const start = minutesFromTime(period.starts_at);
    const end = minutesFromTime(period.ends_at);
    return start !== null && end !== null && minutes >= start && minutes < end;
  });
  if (current) return { status: 'in-period', period: current, date, minutes, nextPeriod: null };
  const next = active.find((period) => {
    const start = minutesFromTime(period.starts_at);
    return start !== null && start > minutes;
  }) || null;
  return { status: 'between', period: null, date, minutes, nextPeriod: next };
}

// Day and week views are shared by every person-scoped timetable. `kind: 'faculty'`
// uses the institutional timetable scope; `kind: 'section'` uses that section's own scope.
export function personDayTimetable({ kind = 'faculty', identity, term, periods = [], entries = [], completeness = [], date, dataReady = true } = {}) {
  const dayOfWeek = date ? weekdayForDate(date) : null;
  const scopeType = kind === 'section' ? 'section' : 'institution';
  const scopeStatus = timetableScopeStatus(completeness, term?.id, scopeType, kind === 'section' ? identity : null);
  const termPeriods = term ? activePeriodsFor(periods, term.id) : [];
  const base = { date: date || '', dayOfWeek, scopeStatus, rows: [], dateInTerm: false };
  if (!identity || !term || !date) return { ...base, status: 'unavailable', reason: 'Timetable context is unavailable.' };
  if (!dataReady) return { ...base, status: 'unavailable', reason: 'Timetable entries could not be loaded.' };
  const dateInTerm = date >= term.starts_on && date <= term.ends_on;
  if (!dateInTerm) return { ...base, status: 'outside-term', reason: 'The selected date is outside this academic term.' };
  if (!termPeriods.length) return { ...base, dateInTerm: true, status: 'not-configured', reason: 'No canonical periods are configured for this term.' };
  const dayEntries = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && Number(entry.day_of_week) === dayOfWeek);
  const availability = personPeriodAvailability({ kind, identity, periods: termPeriods, entries: dayEntries, completeness, termId: term.id, dataReady: true, dateInTerm: true });
  const rows = availability.map((item) => ({
    period: item.period,
    entry: item.entry || null,
    assignments: item.assignments || [],
    status: item.status === 'occupied' ? 'teaching' : item.status === 'free' ? 'free' : 'unknown',
    reason: item.reason,
  }));
  return {
    ...base,
    dateInTerm: true,
    status: 'ready',
    rows,
    teaching: rows.filter((row) => row.status === 'teaching'),
    free: rows.filter((row) => row.status === 'free'),
    unknown: rows.filter((row) => row.status === 'unknown'),
  };
}

export function personWeekTimetable({ kind = 'faculty', identity, term, periods = [], entries = [], completeness = [], dataReady = true } = {}) {
  const scopeType = kind === 'section' ? 'section' : 'institution';
  const scopeStatus = timetableScopeStatus(completeness, term?.id, scopeType, kind === 'section' ? identity : null);
  const termPeriods = term ? activePeriodsFor(periods, term.id) : [];
  const base = { scopeStatus, days: [], periods: termPeriods };
  if (!identity || !term) return { ...base, status: 'unavailable', reason: 'Timetable context is unavailable.' };
  if (!dataReady) return { ...base, status: 'unavailable', reason: 'Timetable entries could not be loaded.' };
  if (!termPeriods.length) return { ...base, status: 'not-configured', reason: 'No canonical periods are configured for this term.' };
  const termEntries = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id);
  const days = WEEKDAYS.map(([dayOfWeek, label, short]) => {
    const dayEntries = termEntries.filter((entry) => Number(entry.day_of_week) === dayOfWeek);
    const availability = personPeriodAvailability({ kind, identity, periods: termPeriods, entries: dayEntries, completeness, termId: term.id, dataReady: true, dateInTerm: true });
    const cells = availability.map((item) => ({
      period: item.period,
      entry: item.entry || null,
      assignments: item.assignments || [],
      status: item.status === 'occupied' ? 'teaching' : item.status === 'free' ? 'free' : 'unknown',
      reason: item.reason,
    }));
    return { dayOfWeek, label, short, cells };
  });
  return { ...base, status: 'ready', days };
}

export function facultyDayTimetable({ facultyId, ...options } = {}) {
  return personDayTimetable({ kind: 'faculty', identity: facultyId, ...options });
}

export function facultyWeekTimetable({ facultyId, ...options } = {}) {
  return personWeekTimetable({ kind: 'faculty', identity: facultyId, ...options });
}

function periodForEntry(entry, periodById, periodByNumber) {
  return periodById.get(entry.academic_period_id) || periodByNumber.get(Number(entry.period)) || null;
}

export function personScheduleSummary({ kind = 'faculty', identity, term, periods = [], entries = [], now = new Date(), timeZone, horizonDays = 60 } = {}) {
  const today = campusDate(now, timeZone);
  const base = { today, todayInTerm: false, todayClasses: [], upcomingClasses: [], nextClass: null, currentClass: null, termEntryCount: 0 };
  if (!identity || !term) return base;
  const field = kind === 'section' ? 'section_id' : 'faculty_id';
  const termEntries = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && entry[field] === identity);
  const result = { ...base, termEntryCount: termEntries.length };
  if (today < term.starts_on || today > term.ends_on) return result;
  const termPeriods = activePeriodsFor(periods, term.id);
  const periodById = new Map(termPeriods.map((period) => [period.id, period]));
  const periodByNumber = new Map(termPeriods.map((period) => [Number(period.period_number), period]));
  const entriesByDay = new Map();
  termEntries.forEach((entry) => {
    const day = Number(entry.day_of_week);
    if (!entriesByDay.has(day)) entriesByDay.set(day, []);
    entriesByDay.get(day).push(entry);
  });
  const todayClasses = [];
  const upcomingClasses = [];
  const lastDate = shiftCampusDate(today, Math.max(0, horizonDays - 1));
  const limit = term.ends_on < lastDate ? term.ends_on : lastDate;
  for (let offset = 0; offset <= horizonDays; offset += 1) {
    const date = shiftCampusDate(today, offset);
    if (date > limit) break;
    const dayEntries = entriesByDay.get(weekdayForDate(date)) || [];
    dayEntries.forEach((entry) => {
      const startsAt = campusLocalToUtc(date, entry.starts_at, timeZone);
      const endsAt = campusLocalToUtc(date, entry.ends_at, timeZone);
      if (!startsAt || !endsAt || endsAt <= startsAt) return;
      const period = periodForEntry(entry, periodById, periodByNumber);
      const item = { date, dayOfWeek: weekdayForDate(date), entry, period, startsAt, endsAt };
      if (date === today) todayClasses.push(item);
      if (startsAt.getTime() > now.getTime()) upcomingClasses.push(item);
    });
  }
  const byStart = (left, right) => left.startsAt - right.startsAt;
  todayClasses.sort(byStart);
  upcomingClasses.sort(byStart);
  const currentClass = todayClasses.find((item) => item.startsAt.getTime() <= now.getTime() && item.endsAt.getTime() > now.getTime()) || null;
  return { ...result, todayInTerm: true, todayClasses, upcomingClasses, nextClass: upcomingClasses[0] || null, currentClass };
}

export function facultyScheduleSummary({ facultyId, ...options } = {}) {
  return personScheduleSummary({ kind: 'faculty', identity: facultyId, ...options });
}

export function reservationLifecycle(booking, now = new Date()) {
  if (!booking) return 'unknown';
  if (booking.status === 'cancelled') return 'cancelled';
  const endsAt = new Date(booking.ends_at).getTime();
  const startsAt = new Date(booking.starts_at).getTime();
  if (booking.status === 'completed' || (!Number.isNaN(endsAt) && endsAt <= now.getTime())) return 'completed';
  if (booking.status === 'checked_in' || (!Number.isNaN(startsAt) && startsAt <= now.getTime())) return 'current';
  return 'upcoming';
}

export function ownReservations({ bookings = [], requests = [], userId, now = new Date() } = {}) {
  const ownBookings = userId ? (bookings || []).filter((booking) => booking && booking.user_id === userId) : [];
  const ownRequests = userId ? (requests || []).filter((request) => request && request.user_id === userId) : [];
  const currentMs = now.getTime();
  const active = ownBookings.filter((booking) => isActiveReservation(booking));
  const byStart = (left, right) => new Date(left.starts_at) - new Date(right.starts_at);
  return {
    ownBookings,
    ownRequests,
    upcoming: active.filter((booking) => new Date(booking.starts_at).getTime() > currentMs).slice().sort(byStart),
    current: active.filter((booking) => new Date(booking.starts_at).getTime() <= currentMs && new Date(booking.ends_at).getTime() > currentMs).slice().sort(byStart),
    pendingRequests: ownRequests.filter((request) => request.status === 'pending').slice().sort(byStart),
  };
}

export function operationalRestrictions({ todayClasses = [], ownBookings = [], rooms = [], closures = [], closuresReady = true, now = new Date() } = {}) {
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const items = [];
  const inspect = ({ kind, record, roomId, startsAt, endsAt }) => {
    if (!roomId) return;
    const room = roomById.get(roomId);
    if (!room) {
      items.push({ kind, record, roomId, roomCode: 'Room record unavailable', reason: 'Room record is unavailable, so operational status is unknown.', startsAt, endsAt });
      return;
    }
    const restrictedStatus = room.is_active === false || (room.operational_status && room.operational_status !== 'available');
    if (restrictedStatus) {
      items.push({ kind, record, roomId, roomCode: room.code, reason: room.is_active === false ? 'Room is marked inactive.' : `Room operational status: ${room.operational_status}.`, startsAt, endsAt });
    }
    if (closuresReady) {
      (closures || []).filter((closure) => closure.room_id === roomId && intervalOverlaps(startsAt, endsAt, closure.starts_at, closure.ends_at))
        .forEach((closure) => items.push({ kind, record, roomId, roomCode: room.code, reason: `Closure${closure.reason ? `: ${closure.reason}` : ' recorded'}.`, startsAt, endsAt, closureId: closure.id }));
    }
  };
  todayClasses.filter((item) => item.endsAt.getTime() > now.getTime()).forEach((item) => inspect({
    kind: 'class',
    record: item.entry,
    roomId: item.entry?.room_id,
    startsAt: item.startsAt,
    endsAt: item.endsAt,
  }));
  ownBookings.filter((booking) => isActiveReservation(booking) && new Date(booking.ends_at).getTime() > now.getTime()).forEach((booking) => inspect({
    kind: 'reservation',
    record: booking,
    roomId: booking.room_id,
    startsAt: new Date(booking.starts_at),
    endsAt: new Date(booking.ends_at),
  }));
  return { items, closuresReady };
}

export function assignedSections({ facultyId, term, entries = [], sections = [], subjects = [], rooms = [], periods = [] } = {}) {
  if (!facultyId || !term) return [];
  const termEntries = (entries || []).filter((entry) => entry && entry.is_active !== false && entry.term_id === term.id && entry.faculty_id === facultyId);
  const subjectById = new Map((subjects || []).map((subject) => [subject.id, subject]));
  const roomById = new Map((rooms || []).map((room) => [room.id, room]));
  const termPeriods = activePeriodsFor(periods, term.id);
  const periodById = new Map(termPeriods.map((period) => [period.id, period]));
  const groups = new Map();
  termEntries.forEach((entry) => {
    const key = entry.section_id || `unrecorded-${entry.section || 'section'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  });
  return [...groups.entries()].map(([sectionId, sectionEntries]) => {
    const section = (sections || []).find((item) => item.id === sectionId) || null;
    const subjectsTaught = [...new Map(sectionEntries.map((entry) => {
      const subject = subjectById.get(entry.subject_id);
      const id = entry.subject_id || entry.subject || 'subject-unrecorded';
      return [id, { id, code: subject?.code || '', name: subject?.name || entry.subject || 'Subject not recorded' }];
    })).values()];
    const schedule = sectionEntries.slice().sort((left, right) => Number(left.day_of_week) - Number(right.day_of_week) || Number(left.period) - Number(right.period)).map((entry) => {
      const room = roomById.get(entry.room_id) || null;
      const period = periodById.get(entry.academic_period_id) || termPeriods.find((item) => Number(item.period_number) === Number(entry.period)) || null;
      return {
        entry,
        dayOfWeek: Number(entry.day_of_week),
        day: dayLabel(entry.day_of_week),
        period,
        room,
        subjectName: subjectById.get(entry.subject_id)?.name || entry.subject || 'Subject not recorded',
        startsAt: entry.starts_at,
        endsAt: entry.ends_at,
      };
    });
    return {
      sectionId,
      section,
      code: section?.code || 'Section',
      name: section?.name || 'Section record unavailable',
      yearOfStudy: section?.year_of_study ?? null,
      subjects: subjectsTaught,
      schedule,
      // The current backend has no teacher-authorised section management or student-record policy.
      canManage: false,
    };
  }).sort((left, right) => `${left.section?.code || left.name}`.localeCompare(`${right.section?.code || right.name}`));
}
