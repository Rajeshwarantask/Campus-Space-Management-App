import {
  BookmarkCheck,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  ChartLine,
  DoorOpen,
  GraduationCap,
  LayoutGrid,
  Presentation,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';

export const ROLE_LABELS = {
  admin: 'Administrator',
  event_organizer: 'Event organizer',
  user: 'Campus member',
  blocked: 'Restricted access',
};

// Availability sub-views are reached from the in-page resource tabs, so they share one destination.
const SEARCH_VIEWS = ['rooms', 'classrooms', 'labs', 'faculty', 'students'];

export const PAGE_META = {
  overview: { title: 'Overview', group: 'Campus' },
  rooms: { title: 'Search resources', group: 'Campus' },
  classrooms: { title: 'Search resources', group: 'Campus' },
  labs: { title: 'Search resources', group: 'Campus' },
  faculty: { title: 'Search resources', group: 'Campus' },
  students: { title: 'Search resources', group: 'Campus' },
  plan: { title: 'Plan', group: 'Campus' },
  book: { title: 'Book a room', group: 'Campus' },
  bookings: { title: 'My bookings', group: 'My records' },
  timetable: { title: 'Timetable', group: 'My records' },
  analytics: { title: 'Analytics', group: 'My records' },
  teacher: { title: 'Teacher Workspace', group: 'Workspaces' },
  student: { title: 'Student Workspace', group: 'Workspaces' },
  hod: { title: 'HOD Workspace', group: 'Workspaces' },
  academic: { title: 'Academic management', group: 'Administration' },
  admin: { title: 'Admin console', group: 'Administration' },
  'rooms-admin': { title: 'Room management', group: 'Administration' },
  users: { title: 'Users & permissions', group: 'Administration' },
};

export function pageMeta(page) {
  return PAGE_META[page] || PAGE_META.overview;
}

export function navItemForPage(page) {
  return SEARCH_VIEWS.includes(page) ? 'rooms' : page;
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || 'Campus member';
}

/*
 * Navigation is derived from the same authorisation inputs the application already uses:
 * faculty identity, Student workspace access, HOD access and the verified role. Entries are
 * only ever added here, never removed — an unverified identity simply gets no workspace link.
 */
export function buildNavigation({ isAdmin = false, canTeach = false, canLearn = false, canLead = false } = {}) {
  const groups = [
    {
      id: 'campus',
      label: 'Campus',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutGrid },
        { id: 'rooms', label: 'Search resources', icon: Search },
        { id: 'plan', label: 'Plan', icon: CalendarRange },
        { id: 'book', label: 'Book a room', icon: CalendarPlus },
      ],
    },
    {
      id: 'records',
      label: 'My records',
      items: [
        { id: 'bookings', label: 'My bookings', icon: BookmarkCheck, count: 'bookings' },
        { id: 'timetable', label: 'Timetable', icon: CalendarDays },
        { id: 'analytics', label: 'Analytics', icon: ChartLine },
      ],
    },
  ];

  const workspaces = [];
  if (canTeach) workspaces.push({ id: 'teacher', label: 'Teacher Workspace', icon: Presentation });
  if (canLearn) workspaces.push({ id: 'student', label: 'Student Workspace', icon: GraduationCap });
  if (canLead) workspaces.push({ id: 'hod', label: 'HOD Workspace', icon: Building2 });
  if (workspaces.length) groups.push({ id: 'workspaces', label: 'Workspaces', items: workspaces });

  if (isAdmin) {
    groups.push({
      id: 'administration',
      label: 'Administration',
      items: [
        { id: 'academic', label: 'Academic management', icon: BookOpen },
        { id: 'admin', label: 'Admin console', icon: ShieldCheck },
        { id: 'rooms-admin', label: 'Room management', icon: DoorOpen },
        { id: 'users', label: 'Users & permissions', icon: Users },
      ],
    });
  }

  return groups;
}
