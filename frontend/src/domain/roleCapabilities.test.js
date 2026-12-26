import {
  ROLE_IDS,
  activeDestination,
  canAccessPage,
  canUseDestination,
  destinationTarget,
  resolveRoleProfile,
} from './roleCapabilities';

test('the four institutional roles receive distinct primary destinations', () => {
  expect(ROLE_IDS).toMatchObject({ ADMIN: 'admin', HOD: 'hod', FACULTY: 'faculty', STUDENT: 'student', RESTRICTED: 'restricted' });
  expect(resolveRoleProfile({ role: 'admin', roleVerified: true }).destinations).toEqual(['overview', 'book', 'search', 'timetable', 'plan', 'manage']);
  expect(resolveRoleProfile({ role: 'hod', roleVerified: true }).destinations).toEqual(['overview', 'book', 'search', 'timetable', 'plan', 'department']);
  expect(resolveRoleProfile({ role: 'faculty', roleVerified: true }).destinations).toEqual(['overview', 'book', 'search', 'timetable', 'plan']);
  expect(resolveRoleProfile({ role: 'student', roleVerified: true }).destinations).toEqual(['overview', 'search', 'timetable']);
});

test('students have no booking, planning, department or administration capability by default', () => {
  const student = resolveRoleProfile({ role: 'student', roleVerified: true });
  expect(student.capabilities).not.toContain('book.reserve');
  expect(student.capabilities).not.toContain('plan.assess');
  expect(student.capabilities).not.toContain('department.view');
  expect(student.capabilities).not.toContain('manage.institution');
  expect(canAccessPage(student, 'book')).toBe(false);
  expect(canAccessPage(student, 'book-halls')).toBe(false);
  expect(canAccessPage(student, 'bookings')).toBe(false);
  expect(canAccessPage(student, 'plan')).toBe(false);
  expect(canAccessPage(student, 'academic')).toBe(false);
  expect(canAccessPage(student, 'hod')).toBe(false);
  expect(canAccessPage(student, 'overview')).toBe(true);
  expect(canAccessPage(student, 'timetable')).toBe(true);
});

test('suspended, unassigned, legacy and unverified accounts receive no institutional capability', () => {
  ['suspended', 'unassigned', 'user', 'event_organizer', 'blocked', undefined].forEach((role) => {
    const profile = resolveRoleProfile({ role, roleVerified: true });
    expect(profile.id).toBe('restricted');
    expect(profile.restricted).toBe(true);
    expect(profile.capabilities).toEqual([]);
    expect(profile.destinations).toEqual([]);
    expect(canAccessPage(profile, 'overview')).toBe(false);
    expect(canAccessPage(profile, 'rooms')).toBe(false);
  });
  const unverified = resolveRoleProfile({ role: 'admin', roleVerified: false });
  expect(unverified.id).toBe('restricted');
  expect(unverified.restrictedReason).toMatch(/could not be verified/i);
  expect(resolveRoleProfile({ role: 'suspended', roleVerified: true }).restrictedReason).toMatch(/suspended/i);
});

test('Notes is documented as a planned capability but never rendered as a placeholder destination', () => {
  ['admin', 'hod', 'faculty', 'student'].forEach((role) => {
    const profile = resolveRoleProfile({ role, roleVerified: true });
    expect(profile.capabilities).toContain('notes.personal');
    expect(profile.destinations).not.toContain('notes');
    expect(destinationTarget(profile, 'notes')).toBeNull();
  });
});

test('booking is only offered where the database authorization allows it', () => {
  const faculty = resolveRoleProfile({ role: 'faculty', roleVerified: true, bookingAllowed: false });
  expect(faculty.capabilities).not.toContain('book.reserve');
  expect(faculty.destinations).not.toContain('book');
  expect(destinationTarget(faculty, 'book')).toBeNull();

  const hod = resolveRoleProfile({ role: 'hod', roleVerified: true, bookingAllowed: true });
  expect(destinationTarget(hod, 'book')).toEqual({ id: 'book', page: 'book' });

  const student = resolveRoleProfile({ role: 'student', roleVerified: true, bookingAllowed: true });
  expect(student.destinations).not.toContain('book');
});

test('primary destinations resolve into existing role-aware surfaces', () => {
  const student = resolveRoleProfile({ role: 'student', roleVerified: true });
  expect(destinationTarget(student, 'overview')).toEqual({ id: 'overview', page: 'student', section: 'overview' });
  expect(destinationTarget(student, 'search')).toEqual({ id: 'search', page: 'student', section: 'find' });
  expect(destinationTarget(student, 'timetable')).toEqual({ id: 'timetable', page: 'student', section: 'timetable' });

  const faculty = resolveRoleProfile({ role: 'faculty', roleVerified: true });
  expect(destinationTarget(faculty, 'overview')).toMatchObject({ page: 'teacher', section: 'overview' });
  expect(destinationTarget(faculty, 'book')).toMatchObject({ page: 'teacher', section: 'book' });
  expect(destinationTarget(faculty, 'plan')).toMatchObject({ page: 'teacher', section: 'planning' });

  const hod = resolveRoleProfile({ role: 'hod', roleVerified: true });
  expect(destinationTarget(hod, 'overview')).toMatchObject({ page: 'hod', section: 'overview' });
  expect(destinationTarget(hod, 'department')).toMatchObject({ page: 'hod', section: 'faculty' });
  expect(destinationTarget(hod, 'plan')).toMatchObject({ page: 'hod', section: 'planning' });

  const admin = resolveRoleProfile({ role: 'admin', roleVerified: true });
  expect(destinationTarget(admin, 'manage')).toMatchObject({ page: 'academic' });
  expect(destinationTarget(admin, 'overview')).toMatchObject({ page: 'overview' });
});

test('internal workspace pages are gated to their own role', () => {
  const student = resolveRoleProfile({ role: 'student', roleVerified: true });
  const faculty = resolveRoleProfile({ role: 'faculty', roleVerified: true });
  const hod = resolveRoleProfile({ role: 'hod', roleVerified: true });
  const admin = resolveRoleProfile({ role: 'admin', roleVerified: true });

  expect(canAccessPage(student, 'student')).toBe(true);
  expect(canAccessPage(student, 'teacher')).toBe(false);
  expect(canAccessPage(student, 'hod')).toBe(false);
  expect(canAccessPage(faculty, 'teacher')).toBe(true);
  expect(canAccessPage(faculty, 'student')).toBe(false);
  expect(canAccessPage(faculty, 'academic')).toBe(false);
  expect(canAccessPage(hod, 'hod')).toBe(true);
  expect(canAccessPage(hod, 'teacher')).toBe(false);
  expect(canAccessPage(hod, 'users')).toBe(false);
  expect(canAccessPage(admin, 'academic')).toBe(true);
  expect(canAccessPage(admin, 'users')).toBe(true);
  expect(canAccessPage(admin, 'teacher')).toBe(false);
  expect(canUseDestination(hod, 'department')).toBe(true);
  expect(canUseDestination(faculty, 'department')).toBe(false);
});

test('workspace areas highlight the matching primary destination', () => {
  const faculty = resolveRoleProfile({ role: 'faculty', roleVerified: true });
  expect(activeDestination(faculty, 'teacher', 'overview')).toBe('overview');
  expect(activeDestination(faculty, 'teacher', 'book')).toBe('book');
  expect(activeDestination(faculty, 'teacher', 'find')).toBe('search');
  expect(activeDestination(faculty, 'teacher', 'planning')).toBe('plan');
  expect(activeDestination(faculty, 'teacher', 'reservations')).toBe('book');

  const student = resolveRoleProfile({ role: 'student', roleVerified: true });
  expect(activeDestination(student, 'student', 'find')).toBe('search');
  expect(activeDestination(student, 'student', 'timetable')).toBe('timetable');

  const hod = resolveRoleProfile({ role: 'hod', roleVerified: true });
  expect(activeDestination(hod, 'hod', 'students')).toBe('department');
  expect(activeDestination(hod, 'hod', 'institution')).toBe('overview');
  expect(activeDestination({ destinations: ['overview', 'book', 'search'] }, 'book-halls')).toBe('book');
  expect(activeDestination({ destinations: ['overview', 'search'] }, 'halls')).toBe('search');
});
