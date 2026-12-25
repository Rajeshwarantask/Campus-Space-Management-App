import {
  BookmarkCheck,
  Building2,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  Compass,
  DoorOpen,
  FlaskConical,
  GraduationCap,
  Presentation,
  Search,
  Settings2,
} from 'lucide-react';

export const ROLE_LABELS = {
  admin: 'Administrator',
  event_organizer: 'Event organizer',
  user: 'Campus member',
  blocked: 'Restricted access',
};

/*
 * Six destinations carry the product: Overview, Book, Search, Plan, Timetable and Manage.
 * Every former top-level page is a view inside one of them, declared here so the shell tabs
 * and the sidebar highlight never drift apart.
 */
export const VIEW_TABS = {
  overview: [
    { id: 'overview', label: 'Campus overview' },
    { id: 'analytics', label: 'Analytics' },
  ],
  book: [
    { id: 'book', label: 'Classrooms', icon: DoorOpen },
    { id: 'book-labs', label: 'Laboratories', icon: FlaskConical },
    { id: 'bookings', label: 'My reservations', icon: BookmarkCheck },
  ],
  search: [
    { id: 'rooms', label: 'Explore' },
    { id: 'classrooms', label: 'Classrooms' },
    { id: 'labs', label: 'Laboratories' },
    { id: 'faculty', label: 'Faculty' },
    { id: 'students', label: 'Sections' },
  ],
  manage: [
    { id: 'academic', label: 'Academics' },
    { id: 'rooms-admin', label: 'Resources' },
    { id: 'users', label: 'People' },
    { id: 'admin', label: 'Permissions' },
  ],
};

const LABEL_BY_ID = {
  overview: 'Overview',
  book: 'Book',
  search: 'Search',
  plan: 'Plan',
  timetable: 'Timetable',
  manage: 'Manage',
  analytics: 'Overview',
  'book-labs': 'Book',
  bookings: 'Book',
  rooms: 'Search',
  classrooms: 'Search',
  labs: 'Search',
  faculty: 'Search',
  students: 'Search',
  academic: 'Manage',
  'rooms-admin': 'Manage',
  users: 'Manage',
  admin: 'Manage',
  teacher: 'Teacher Workspace',
  student: 'Student Workspace',
  hod: 'HOD Workspace',
};

export const PAGE_META = {
  overview: { title: 'Overview', group: 'Campus workspace' },
  analytics: { title: 'Overview', group: 'Campus workspace' },
  book: { title: 'Book', group: 'Campus workspace' },
  'book-labs': { title: 'Book', group: 'Campus workspace' },
  bookings: { title: 'Book', group: 'Campus workspace' },
  search: { title: 'Search', group: 'Campus workspace' },
  rooms: { title: 'Search', group: 'Campus workspace' },
  classrooms: { title: 'Search', group: 'Campus workspace' },
  labs: { title: 'Search', group: 'Campus workspace' },
  faculty: { title: 'Search', group: 'Campus workspace' },
  students: { title: 'Search', group: 'Campus workspace' },
  plan: { title: 'Plan', group: 'Campus workspace' },
  timetable: { title: 'Timetable', group: 'Campus workspace' },
  manage: { title: 'Manage', group: 'Campus workspace' },
  academic: { title: 'Manage', group: 'Campus workspace' },
  'rooms-admin': { title: 'Manage', group: 'Campus workspace' },
  users: { title: 'Manage', group: 'Campus workspace' },
  admin: { title: 'Manage', group: 'Campus workspace' },
  teacher: { title: 'Teacher Workspace', group: 'Role workspace' },
  student: { title: 'Student Workspace', group: 'Role workspace' },
  hod: { title: 'HOD Workspace', group: 'Role workspace' },
};

const SEARCH_VIEWS = ['rooms', 'classrooms', 'labs', 'faculty', 'students'];
const BOOK_VIEWS = ['book', 'book-labs', 'bookings'];
const MANAGE_VIEWS = ['academic', 'rooms-admin', 'users', 'admin'];
const OVERVIEW_VIEWS = ['overview', 'analytics'];

const NAV_BY_PAGE = {
  ...Object.fromEntries(OVERVIEW_VIEWS.map((id) => [id, 'overview'])),
  ...Object.fromEntries(BOOK_VIEWS.map((id) => [id, 'book'])),
  ...Object.fromEntries(SEARCH_VIEWS.map((id) => [id, 'search'])),
  ...Object.fromEntries(MANAGE_VIEWS.map((id) => [id, 'manage'])),
  plan: 'plan',
  timetable: 'timetable',
  teacher: 'teacher',
  student: 'student',
  hod: 'hod',
};

export function pageMeta(page) {
  return PAGE_META[page] || PAGE_META.overview;
}

export function navItemForPage(page) {
  return NAV_BY_PAGE[page] || 'overview';
}

export function tabsForPage(page) {
  return VIEW_TABS[navItemForPage(page)] || [];
}

export function destinationTitle(itemId) {
  return LABEL_BY_ID[itemId] || 'Overview';
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || 'Campus member';
}

/*
 * Navigation is derived from the same authorisation inputs the application already uses:
 * faculty identity, Student workspace access, HOD access and the verified role. Entries are
 * only ever added here, never removed — an unverified identity simply gets no workspace link.
 * Manage is an administrative destination and is never offered to other roles.
 */
export function buildNavigation({ isAdmin = false, canTeach = false, canLearn = false, canLead = false } = {}) {
  const workspace = [
    { id: 'overview', label: 'Overview', icon: Compass },
    { id: 'book', label: 'Book', icon: CalendarPlus, count: 'bookings' },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'plan', label: 'Plan', icon: CalendarRange },
    { id: 'timetable', label: 'Timetable', icon: CalendarDays },
  ];

  if (isAdmin) workspace.push({ id: 'manage', label: 'Manage', icon: Settings2 });

  const groups = [{ id: 'workspace', label: 'Workspace', items: workspace }];

  const workspaces = [];
  if (canTeach) workspaces.push({ id: 'teacher', label: 'Teacher Workspace', icon: Presentation });
  if (canLearn) workspaces.push({ id: 'student', label: 'Student Workspace', icon: GraduationCap });
  if (canLead) workspaces.push({ id: 'hod', label: 'HOD Workspace', icon: Building2 });
  if (workspaces.length) groups.push({ id: 'workspaces', label: 'Role workspaces', items: workspaces });

  return groups;
}
