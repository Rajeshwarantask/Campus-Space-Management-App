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
import { DESTINATIONS, resolveRoleProfile } from '../../domain/roleCapabilities';

export const ROLE_LABELS = {
  admin: 'Administrator',
  event_organizer: 'Event organizer',
  user: 'Campus member',
  blocked: 'Restricted access',
};

/*
 * The six shared destinations (Overview, Book, Search, Plan, Timetable, Manage) plus
 * role-specific ones are declared here so the shell tabs and sidebar highlight never drift apart.
 * Manage is administrative; Department is HOD-only; role primary destinations lead into the
 * existing role workspace areas instead of duplicating pages.
 */
export const VIEW_TABS = {
  overview: [
    { id: 'overview', label: 'Campus overview' },
    { id: 'analytics', label: 'Analytics' },
  ],
  book: [
    { id: 'book', label: 'Classrooms', icon: DoorOpen },
    { id: 'book-labs', label: 'Laboratories', icon: FlaskConical },
    { id: 'book-halls', label: 'Seminar halls', icon: Presentation },
    { id: 'bookings', label: 'My reservations', icon: BookmarkCheck },
  ],
  search: [
    { id: 'rooms', label: 'Explore' },
    { id: 'classrooms', label: 'Classrooms' },
    { id: 'labs', label: 'Laboratories' },
    { id: 'halls', label: 'Seminar halls' },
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
  department: 'Department',
  manage: 'Manage',
  analytics: 'Overview',
  'book-labs': 'Book',
  'book-halls': 'Book',
  bookings: 'Book',
  rooms: 'Search',
  classrooms: 'Search',
  labs: 'Search',
  halls: 'Search',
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
  'book-halls': { title: 'Book', group: 'Campus workspace' },
  bookings: { title: 'Book', group: 'Campus workspace' },
  search: { title: 'Search', group: 'Campus workspace' },
  rooms: { title: 'Search', group: 'Campus workspace' },
  classrooms: { title: 'Search', group: 'Campus workspace' },
  labs: { title: 'Search', group: 'Campus workspace' },
  halls: { title: 'Search', group: 'Campus workspace' },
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

const SEARCH_VIEWS = ['rooms', 'classrooms', 'labs', 'halls', 'faculty', 'students'];
const BOOK_VIEWS = ['book', 'book-labs', 'book-halls', 'bookings'];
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

const DESTINATION_ICONS = {
  overview: Compass,
  book: CalendarPlus,
  search: Search,
  timetable: CalendarDays,
  plan: CalendarRange,
  department: Building2,
  manage: Settings2,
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
 * Primary navigation comes from the resolved role profile. Verified workspaces that are not
 * the primary role stay reachable through the Role workspaces group. Entries are only ever
 * added from verified inputs; nothing here broadens access.
 */
export function buildNavigation({ profile, isAdmin = false, canTeach = false, canLearn = false, canLead = false, role, roleVerified = false, bookingAllowed } = {}) {
  const resolved = profile || resolveRoleProfile({ isAdmin, canTeach, canLearn, canLead, role, roleVerified, bookingAllowed });
  const items = resolved.destinations.map((id) => ({
    id,
    label: DESTINATIONS[id]?.label || destinationTitle(id),
    icon: DESTINATION_ICONS[id] || Compass,
    ...(id === 'book' ? { count: 'bookings' } : {}),
  }));
  const groups = [{ id: 'workspace', label: 'Workspace', items }];

  const workspaces = [];
  if (canTeach && resolved.id !== 'teacher') workspaces.push({ id: 'teacher', label: 'Teacher Workspace', icon: Presentation });
  if (canLearn && resolved.id !== 'student') workspaces.push({ id: 'student', label: 'Student Workspace', icon: GraduationCap });
  if (canLead && resolved.id !== 'hod') workspaces.push({ id: 'hod', label: 'HOD Workspace', icon: Building2 });
  if (workspaces.length) groups.push({ id: 'workspaces', label: 'Role workspaces', items: workspaces });

  return groups;
}
