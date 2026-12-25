import { buildNavigation, navItemForPage, pageMeta, roleLabel, tabsForPage } from './navigation';

const labels = (groups) => groups.flatMap((group) => group.items.map((item) => item.label));

test('offers the six consolidated destinations and keeps Manage for administrators only', () => {
  const admin = buildNavigation({ isAdmin: true });
  expect(admin.map((group) => group.label)).toEqual(['Workspace']);
  expect(labels(admin)).toEqual(['Overview', 'Book', 'Search', 'Plan', 'Timetable', 'Manage']);
  expect(labels(buildNavigation())).toEqual(['Overview', 'Book', 'Search', 'Plan', 'Timetable']);
});

test('every former top-level page resolves to its destination and view tab', () => {
  const expectations = [
    ['overview', 'overview'],
    ['analytics', 'overview'],
    ['book', 'book'],
    ['book-labs', 'book'],
    ['bookings', 'book'],
    ['rooms', 'search'],
    ['classrooms', 'search'],
    ['labs', 'search'],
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
  expect(pageMeta('bookings').title).toBe('Book');
  expect(pageMeta('users').title).toBe('Manage');
});

test('view tabs follow the destination', () => {
  expect(tabsForPage('overview').map((tab) => tab.label)).toEqual(['Campus overview', 'Analytics']);
  expect(tabsForPage('book').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'My reservations']);
  expect(tabsForPage('bookings').map((tab) => tab.label)).toEqual(['Classrooms', 'Laboratories', 'My reservations']);
  expect(tabsForPage('labs').map((tab) => tab.label)).toEqual(['Explore', 'Classrooms', 'Laboratories', 'Faculty', 'Sections']);
  expect(tabsForPage('academic').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('admin').map((tab) => tab.label)).toEqual(['Academics', 'Resources', 'People', 'Permissions']);
  expect(tabsForPage('plan')).toEqual([]);
  expect(tabsForPage('timetable')).toEqual([]);
});

test('workspaces only appear when the caller verified access', () => {
  expect(buildNavigation().some((group) => group.id === 'workspaces')).toBe(false);
  const groups = buildNavigation({ canTeach: true });
  const workspaces = groups.find((group) => group.id === 'workspaces');
  expect(workspaces.label).toBe('Role workspaces');
  expect(workspaces.items.map((item) => item.id)).toEqual(['teacher']);

  const admin = buildNavigation({ isAdmin: true });
  expect(labels(admin)).toContain('Manage');
  expect(labels(buildNavigation({ canTeach: true, canLearn: true }))).not.toContain('Manage');
});

test('HOD Workspace is never offered without verified HOD access', () => {
  expect(labels(buildNavigation({ isAdmin: true, canTeach: true, canLearn: true }))).not.toContain('HOD Workspace');
  expect(labels(buildNavigation({ canLead: true }))).toContain('HOD Workspace');
});

test('page metadata and role labels stay explicit', () => {
  expect(pageMeta('teacher')).toEqual({ title: 'Teacher Workspace', group: 'Role workspace' });
  expect(pageMeta('hod').title).toBe('HOD Workspace');
  expect(pageMeta('users').group).toBe('Campus workspace');
  expect(roleLabel('admin')).toBe('Administrator');
  expect(roleLabel('event_organizer')).toBe('Event organizer');
  expect(roleLabel('unknown-role')).toBe('Campus member');
});
