import { buildNavigation, navItemForPage, pageMeta, roleLabel } from './navigation';

const labels = (groups) => groups.flatMap((group) => group.items.map((item) => item.label));

test('groups the shared destinations and keeps the existing labels', () => {
  const groups = buildNavigation();
  expect(groups.map((group) => group.label)).toEqual(['Campus', 'My records']);
  expect(labels(groups)).toEqual([
    'Overview',
    'Search resources',
    'Plan',
    'Book a room',
    'My bookings',
    'Timetable',
    'Analytics',
  ]);
});

test('availability sub-views live under one Search resources destination', () => {
  ['rooms', 'classrooms', 'labs', 'faculty', 'students'].forEach((page) => {
    expect(navItemForPage(page)).toBe('rooms');
    expect(pageMeta(page).title).toBe('Search resources');
  });
  expect(navItemForPage('bookings')).toBe('bookings');
});

test('workspaces only appear when the caller verified access', () => {
  expect(buildNavigation().some((group) => group.id === 'workspaces')).toBe(false);
  const groups = buildNavigation({ canTeach: true });
  const workspaces = groups.find((group) => group.id === 'workspaces');
  expect(workspaces.items.map((item) => item.id)).toEqual(['teacher']);

  const admin = buildNavigation({ isAdmin: true });
  expect(admin.find((group) => group.id === 'administration').items.map((item) => item.label)).toEqual([
    'Academic management',
    'Admin console',
    'Room management',
    'Users & permissions',
  ]);
});

test('HOD Workspace is never offered without verified HOD access', () => {
  expect(labels(buildNavigation({ isAdmin: true, canTeach: true, canLearn: true }))).not.toContain('HOD Workspace');
  expect(labels(buildNavigation({ canLead: true }))).toContain('HOD Workspace');
});

test('page metadata and role labels stay explicit', () => {
  expect(pageMeta('teacher')).toEqual({ title: 'Teacher Workspace', group: 'Workspaces' });
  expect(pageMeta('hod').title).toBe('HOD Workspace');
  expect(pageMeta('users').group).toBe('Administration');
  expect(roleLabel('admin')).toBe('Administrator');
  expect(roleLabel('event_organizer')).toBe('Event organizer');
  expect(roleLabel('unknown-role')).toBe('Campus member');
});
