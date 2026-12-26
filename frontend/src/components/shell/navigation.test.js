import { buildNavigation, navItemForPage, pageMeta, roleLabel, tabsForPage } from './navigation';

const labels = (groups) => groups.flatMap((group) => group.items.map((item) => item.label));

test('primary navigation is derived per institutional role instead of one shared list', () => {
  const admin = buildNavigation({ role: 'admin', roleVerified: true });
  expect(admin.map((group) => group.label)).toEqual(['Workspace']);
  expect(labels(admin)).toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Manage']);

  expect(labels(buildNavigation({ role: 'hod', roleVerified: true })))
    .toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan', 'Department']);
  expect(labels(buildNavigation({ role: 'faculty', roleVerified: true })))
    .toEqual(['Overview', 'Book', 'Search', 'Timetable', 'Plan']);
  expect(labels(buildNavigation({ role: 'student', roleVerified: true })))
    .toEqual(['Overview', 'Search', 'Timetable']);
});

test('suspended, unassigned and unverified accounts receive no navigation', () => {
  expect(buildNavigation({ role: 'suspended', roleVerified: true })).toEqual([]);
  expect(buildNavigation({ role: 'unassigned', roleVerified: true })).toEqual([]);
  expect(buildNavigation({ role: 'faculty', roleVerified: false })).toEqual([]);
  expect(buildNavigation({ role: 'event_organizer', roleVerified: true })).toEqual([]);
});

test('planned Notes is not rendered as a placeholder destination', () => {
  const destinations = [
    buildNavigation({ role: 'admin', roleVerified: true }),
    buildNavigation({ role: 'faculty', roleVerified: true }),
    buildNavigation({ role: 'student', roleVerified: true }),
    buildNavigation({ role: 'hod', roleVerified: true }),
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
  expect(tabsForPage('book').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My bookings']);
  expect(tabsForPage('book-halls').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My bookings']);
  expect(tabsForPage('bookings').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'Seminar halls', 'My bookings']);
  expect(tabsForPage('labs').map((tab) => tab.label)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Seminar halls', 'Faculty', 'Sections']);
  expect(tabsForPage('halls').map((tab) => tab.label)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Seminar halls', 'Faculty', 'Sections']);
  expect(tabsForPage('academic').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('admin').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('plan')).toEqual([]);
  expect(tabsForPage('timetable')).toEqual([]);
});

test('HOD Department is offered only to the HOD role and never to other roles', () => {
  expect(labels(buildNavigation({ role: 'admin', roleVerified: true }))).not.toContain('Department');
  expect(labels(buildNavigation({ role: 'faculty', roleVerified: true }))).not.toContain('Department');
  expect(labels(buildNavigation({ role: 'student', roleVerified: true }))).not.toContain('Department');
  expect(labels(buildNavigation({ role: 'hod', roleVerified: true }))).toContain('Department');
  expect(labels(buildNavigation({ role: 'admin', roleVerified: true }))).toContain('Manage');
  expect(labels(buildNavigation({ role: 'hod', roleVerified: true }))).not.toContain('Manage');
  expect(labels(buildNavigation({ role: 'faculty', roleVerified: true }))).not.toContain('Manage');
});

test('booking is removed from navigation when the verified role cannot book', () => {
  expect(labels(buildNavigation({ role: 'faculty', roleVerified: true, bookingAllowed: false })))
    .toEqual(['Overview', 'Search', 'Timetable', 'Plan']);
  expect(labels(buildNavigation({ role: 'hod', roleVerified: true, bookingAllowed: false })))
    .toEqual(['Overview', 'Search', 'Timetable', 'Plan', 'Department']);
  expect(labels(buildNavigation({ role: 'student', roleVerified: true, bookingAllowed: false })))
    .toEqual(['Overview', 'Search', 'Timetable']);
});

test('page metadata and role labels use consistent institutional terminology', () => {
  expect(pageMeta('teacher')).toEqual({ title: 'Faculty Workspace', group: 'Role workspace' });
  expect(pageMeta('hod').title).toBe('HOD Workspace');
  expect(pageMeta('student').title).toBe('Student Workspace');
  expect(pageMeta('users').group).toBe('Campus workspace');
  expect(roleLabel('admin')).toBe('Institution Administrator');
  expect(roleLabel('hod')).toBe('Head of Department');
  expect(roleLabel('faculty')).toBe('Faculty');
  expect(roleLabel('student')).toBe('Student');
  expect(roleLabel('unknown-role')).toBe('No institutional access');
});
