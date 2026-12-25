import {
  activeDestination,
  canAccessPage,
  destinationTarget,
  resolveRoleProfile,
} from './roleCapabilities';

test('each role receives its own primary destinations and admin-like capabilities stay closed', () => {
  expect(resolveRoleProfile({ role: 'admin', roleVerified: true, isAdmin: true }).destinations)
    .toEqual(['overview', 'book', 'search', 'timetable', 'plan', 'manage']);
  expect(resolveRoleProfile({ role: 'user', roleVerified: true, canTeach: true }).destinations)
    .toEqual(['overview', 'book', 'search', 'timetable', 'plan']);
  expect(resolveRoleProfile({ role: 'user', roleVerified: true, canLearn: true }).destinations)
    .toEqual(['overview', 'search', 'timetable']);
  expect(resolveRoleProfile({ role: 'user', roleVerified: true, canLead: true }).destinations)
    .toEqual(['overview', 'book', 'search', 'timetable', 'plan', 'department']);
  expect(resolveRoleProfile({ role: 'user', roleVerified: true }).destinations)
    .toEqual(['overview', 'book', 'search', 'timetable', 'plan']);
});

test('students have no booking, planning or administration capability by default', () => {
  const student = resolveRoleProfile({ role: 'user', roleVerified: true, canLearn: true });
  expect(student.capabilities).not.toContain('book.reserve');
  expect(student.capabilities).not.toContain('plan.assess');
  expect(student.capabilities).not.toContain('manage.institution');
  expect(canAccessPage(student, 'book')).toBe(false);
  expect(canAccessPage(student, 'book-halls')).toBe(false);
  expect(canAccessPage(student, 'bookings')).toBe(false);
  expect(canAccessPage(student, 'plan')).toBe(false);
  expect(canAccessPage(student, 'academic')).toBe(false);
  expect(canAccessPage(student, 'overview')).toBe(true);
  expect(canAccessPage(student, 'timetable')).toBe(true);
});

test('Notes is documented as a planned capability but never rendered as a placeholder destination', () => {
  ['admin', 'hod', 'teacher', 'student'].forEach((id) => {
    const profile = resolveRoleProfile({
      role: id === 'admin' ? 'admin' : 'user',
      roleVerified: true,
      isAdmin: id === 'admin',
      canTeach: id === 'teacher',
      canLearn: id === 'student',
      canLead: id === 'hod',
    });
    expect(profile.capabilities).toContain('notes.personal');
    expect(profile.destinations).not.toContain('notes');
    expect(destinationTarget(profile, 'notes')).toBeNull();
  });
});

test('booking is only offered where the existing authorization allows it', () => {
  const teacher = resolveRoleProfile({ role: 'user', roleVerified: true, canTeach: true, bookingAllowed: false });
  expect(teacher.capabilities).not.toContain('book.reserve');
  expect(teacher.destinations).not.toContain('book');
  expect(destinationTarget(teacher, 'book')).toBeNull();

  const hod = resolveRoleProfile({ role: 'user', roleVerified: true, canLead: true, bookingAllowed: true });
  expect(destinationTarget(hod, 'book')).toEqual({ id: 'book', page: 'book' });

  const blockedMember = resolveRoleProfile({ role: 'blocked', roleVerified: true, bookingAllowed: false });
  expect(blockedMember.destinations).not.toContain('book');
  expect(blockedMember.destinations).not.toContain('manage');
});

test('role precedence is admin, HOD, teacher, student, then member', () => {
  const everything = { role: 'admin', roleVerified: true, isAdmin: true, canLead: true, canTeach: true, canLearn: true };
  expect(resolveRoleProfile(everything).id).toBe('admin');
  expect(resolveRoleProfile({ ...everything, isAdmin: false }).id).toBe('hod');
  expect(resolveRoleProfile({ ...everything, isAdmin: false, canLead: false }).id).toBe('teacher');
  expect(resolveRoleProfile({ ...everything, isAdmin: false, canLead: false, canTeach: false }).id).toBe('student');
  expect(resolveRoleProfile({ role: 'user', roleVerified: false }).id).toBe('member');
});

test('primary destinations resolve into existing role-aware surfaces', () => {
  const student = resolveRoleProfile({ role: 'user', roleVerified: true, canLearn: true });
  expect(destinationTarget(student, 'overview')).toEqual({ id: 'overview', page: 'student', section: 'overview' });
  expect(destinationTarget(student, 'search')).toEqual({ id: 'search', page: 'student', section: 'find' });
  expect(destinationTarget(student, 'timetable')).toEqual({ id: 'timetable', page: 'student', section: 'timetable' });

  const teacher = resolveRoleProfile({ role: 'user', roleVerified: true, canTeach: true });
  expect(destinationTarget(teacher, 'overview').page).toBe('teacher');
  expect(destinationTarget(teacher, 'book')).toMatchObject({ page: 'teacher', section: 'book' });
  expect(destinationTarget(teacher, 'plan')).toMatchObject({ page: 'teacher', section: 'planning' });

  const hod = resolveRoleProfile({ role: 'user', roleVerified: true, canLead: true });
  expect(destinationTarget(hod, 'overview')).toMatchObject({ page: 'hod', section: 'overview' });
  expect(destinationTarget(hod, 'department')).toMatchObject({ page: 'hod', section: 'monitor' });

  const admin = resolveRoleProfile({ role: 'admin', roleVerified: true, isAdmin: true });
  expect(destinationTarget(admin, 'manage')).toMatchObject({ page: 'academic' });
});

test('workspace areas highlight the matching primary destination', () => {
  const teacher = resolveRoleProfile({ role: 'user', roleVerified: true, canTeach: true });
  expect(activeDestination(teacher, 'teacher', 'overview')).toBe('overview');
  expect(activeDestination(teacher, 'teacher', 'book')).toBe('book');
  expect(activeDestination(teacher, 'teacher', 'find')).toBe('search');
  expect(activeDestination(teacher, 'teacher', 'planning')).toBe('plan');
  expect(activeDestination(teacher, 'teacher', 'reservations')).toBe('book');

  const student = resolveRoleProfile({ role: 'user', roleVerified: true, canLearn: true });
  expect(activeDestination(student, 'student', 'find')).toBe('search');
  expect(activeDestination(student, 'student', 'timetable')).toBe('timetable');
  expect(activeDestination({ destinations: ['overview', 'book', 'search'] }, 'book-halls')).toBe('book');
  expect(activeDestination({ destinations: ['overview', 'search'] }, 'halls')).toBe('search');
});
