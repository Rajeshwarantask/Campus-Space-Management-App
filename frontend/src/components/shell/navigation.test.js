import { buildNavigation, navItemForPage, pageMeta, roleLabel, tabsForPage } from './navigation';

const labels = (groups) => groups.flatMap((group) => group.items.map((item) => item.label));

test('primary navigation is derived per role instead of one shared list', () => {
  const admin = buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true });
  expect(admin.map((group) => group.label)).toEqual(['Workspace']);
  expect(labels(admin)).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Manage']);

  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canLead: true })))
    .toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Department']);
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canTeach: true })))
    .toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']);
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canLearn: true })))
    .toEqual(['Overview', 'Search', 'Timetable']);
  expect(labels(buildNavigation({ role: 'event_organizer', roleVerified: true })))
    .toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']);
});

test('planned Notes is not rendered as a placeholder destination', () => {
  const destinations = [
    buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true }),
    buildNavigation({ role: 'user', roleVerified: true, canTeach: true }),
    buildNavigation({ role: 'user', roleVerified: true, canLearn: true }),
    buildNavigation({ role: 'user', roleVerified: true, canLead: true }),
  ];
  destinations.forEach((groups) => expect(labels(groups)).not.toContain('Notes'));
});

test('every former top-level page resolves to its destination and view tab', () => {
  const expectations = [
    ['overview', 'overview'],
    ['analytics', 'overview'],
    ['book', 'book'],
    ['book-labs', 'book'],
    ['book-halls', 'book'],
    ['bookings', 'book'],
    ['rooms', 'search'],
    ['classrooms', 'search'],
    ['labs', 'search'],
    ['halls', 'search'],
    ['faculty', 'search'],
    ['students', 'search'],
    ['plan', 'plan'],
    ['timetable', 'timetable'],
    ['academic', 'manage'],
    ['rooms-admin', 'manage'],
    ['users', 'manage'],
    ['admin', 'manage'],
  ];
  expectations.forEach(([page, destination]) => {
    expect(navItemForPage(page)).toBe(destination);
  });

  expect(pageMeta('labs')).toEqual({ title: 'Search', group: 'Campus workspace' });
  expect(pageMeta('book-halls').title).toBe('Book');
  expect(pageMeta('halls').title).toBe('Search');
  expect(pageMeta('bookings').title).toBe('Book');
  expect(pageMeta('users').title).toBe('Manage');
});

test('view tabs follow the destination and include seminar halls', () => {
  expect(tabsForPage('overview').map((tab) => tab.label)).toEqual(['Campus overview', 'Analytics']);
  expect(tabsForPage('book').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My reservations']);
  expect(tabsForPage('book-halls').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My reservations']);
  expect(tabsForPage('bookings').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My reservations']);
  expect(tabsForPage('labs').map((tab) => tab.label)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Seminar halls', 'Faculty', 'Sections']);
  expect(tabsForPage('halls').map((tab) => tab.label)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Seminar halls', 'Faculty', 'Sections']);
  expect(tabsForPage('academic').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('admin').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('plan')).toEqual([]);
  expect(tabsForPage('timetable')).toEqual([]);
});

test('verified workspaces that are not the primary role stay reachable', () => {
  const student = buildNavigation({ role: 'user', roleVerified: true, canLearn: true });
  expect(student.some((group) => group.id === 'workspaces')).toBe(false);

  const adminTeacher = buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true, canTeach: true });
  const workspaces = adminTeacher.find((group) => group.id === 'workspaces');
  expect(workspaces.label).toBe('Role workspaces');
  expect(workspaces.items.map((item) => item.id)).toEqual(['teacher']);

  const faculty = buildNavigation({ role: 'user', roleVerified: true, canTeach: true });
  expect(labels(faculty)).not.toContain('Manage');
  expect(faculty.some((group) => group.id === 'workspaces')).toBe(false);
});

test('HOD Department is offered only with verified HOD access and never to other roles', () => {
  expect(labels(buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true, canTeach: true, canLearn: true }))).not.toContain('Department');
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canTeach: true }))).not.toContain('Department');
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canLead: true }))).toContain('Department');

  const adminHod = buildNavigation({ isAdmin: true, role: 'admin', roleVerified: true, canLead: true });
  expect(adminHod.find((group) => group.id === 'workspaces').items.map((item) => item.label)).toEqual(['HOD Workspace']);
});

test('booking is removed from navigation when the verified role cannot book', () => {
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canTeach: true, bookingAllowed: false })))
    .toEqual(['Overview', 'Search', 'Timetable', 'Plan']);
  expect(labels(buildNavigation({ role: 'user', roleVerified: true, canLead: true, bookingAllowed: false })))
    .toEqual(['Overview', 'Search', 'Timetable', 'Plan', 'Department']);
});

test('page metadata and role labels stay explicit', () => {
  expect(pageMeta('teacher')).toEqual({ title: 'Teacher Workspace', group: 'Role workspace' });
  expect(pageMeta('hod').title).toBe('HOD Workspace');
  expect(pageMeta('users').group).toBe('Campus workspace');
  expect(roleLabel('admin')).toBe('Administrator');
  expect(roleLabel('event_organizer')).toBe('Event organizer');
  expect(roleLabel('unknown-role')).toBe('Campus member');
});
