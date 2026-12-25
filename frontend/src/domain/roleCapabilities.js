/*
 * One central role → capability → navigation architecture.
 *
 * Roles are resolved only from the authoritative inputs the application already verifies
 * (verified account role, verified faculty profile, verified student access, verified HOD
 * assignment). Nothing is inferred from email, display name or free text. Unverified or
 * blocked accounts receive the restricted member profile and never administration access.
 *
 * Destinations with a planned capability (Notes) are documented here but are never rendered
 * until the feature exists — no placeholder pages or buttons are produced.
 */
export const ROLE_IDS = Object.freeze({
  ADMIN: 'admin',
  HOD: 'hod',
  TEACHER: 'teacher',
  STUDENT: 'student',
  MEMBER: 'member',
});

export const CAPABILITIES = Object.freeze({
  'overview.institution': { label: 'Institution overview', status: 'implemented' },
  'overview.department': { label: 'Department overview', status: 'implemented' },
  'overview.teaching': { label: 'Teaching overview', status: 'implemented' },
  'overview.learning': { label: 'Student overview', status: 'implemented' },
  'book.reserve': { label: 'Reserve shared resources', status: 'implemented' },
  'search.discover': { label: 'Search resources and faculty', status: 'implemented' },
  'timetable.read': { label: 'Read timetables', status: 'implemented' },
  'plan.assess': { label: 'Assess resource options', status: 'implemented' },
  'department.view': { label: 'Department workspace', status: 'implemented' },
  'manage.institution': { label: 'Institution administration', status: 'implemented' },
  'notes.personal': { label: 'Personal notes and reminders', status: 'planned' },
});

export const DESTINATIONS = Object.freeze({
  overview: { id: 'overview', label: 'Overview', status: 'implemented' },
  book: { id: 'book', label: 'Book', status: 'implemented' },
  search: { id: 'search', label: 'Search', status: 'implemented' },
  timetable: { id: 'timetable', label: 'Timetable', status: 'implemented' },
  plan: { id: 'plan', label: 'Plan', status: 'implemented' },
  department: { id: 'department', label: 'Department', status: 'implemented' },
  manage: { id: 'manage', label: 'Manage', status: 'implemented' },
  notes: { id: 'notes', label: 'Notes', status: 'planned' },
});

export const ROLE_DEFINITIONS = Object.freeze({
  admin: {
    label: 'Administrator',
    capabilities: ['overview.institution', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'manage.institution', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'manage', 'notes'],
  },
  hod: {
    label: 'Head of Department',
    capabilities: ['overview.department', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'department.view', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'department', 'notes'],
  },
  teacher: {
    label: 'Teacher',
    capabilities: ['overview.teaching', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'notes'],
  },
  student: {
    label: 'Student',
    capabilities: ['overview.learning', 'search.discover', 'timetable.read', 'notes.personal'],
    destinations: ['overview', 'search', 'timetable', 'notes'],
  },
  member: {
    label: 'Campus member',
    capabilities: ['overview.institution', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan'],
  },
});

const OVERVIEW_CAPABILITY = Object.freeze({
  admin: 'overview.institution',
  hod: 'overview.department',
  teacher: 'overview.teaching',
  student: 'overview.learning',
  member: 'overview.institution',
});

const DESTINATION_REQUIREMENT = Object.freeze({
  book: 'book.reserve',
  search: 'search.discover',
  timetable: 'timetable.read',
  plan: 'plan.assess',
  department: 'department.view',
  manage: 'manage.institution',
  notes: 'notes.personal',
});

/*
 * Every destination resolves to an existing, implemented surface. Role workspaces keep their
 * own internal tabs, so primary destinations lead into the role-appropriate area instead of
 * duplicating pages. Shared surfaces (Book, Search, Timetable, Plan, Manage) stay shared.
 */
const ROLE_TARGETS = Object.freeze({
  admin: {
    overview: { page: 'overview' },
    book: { page: 'book' },
    search: { page: 'rooms' },
    timetable: { page: 'timetable' },
    plan: { page: 'plan' },
    manage: { page: 'academic' },
  },
  hod: {
    overview: { page: 'hod', section: 'overview' },
    book: { page: 'book' },
    search: { page: 'rooms' },
    timetable: { page: 'timetable' },
    plan: { page: 'plan' },
    department: { page: 'hod', section: 'monitor' },
  },
  teacher: {
    overview: { page: 'teacher', section: 'overview' },
    book: { page: 'teacher', section: 'book' },
    search: { page: 'teacher', section: 'find' },
    timetable: { page: 'teacher', section: 'timetable' },
    plan: { page: 'teacher', section: 'planning' },
  },
  student: {
    overview: { page: 'student', section: 'overview' },
    search: { page: 'student', section: 'find' },
    timetable: { page: 'student', section: 'timetable' },
  },
  member: {
    overview: { page: 'overview' },
    book: { page: 'book' },
    search: { page: 'rooms' },
    timetable: { page: 'timetable' },
    plan: { page: 'plan' },
  },
});

export function resolveRoleProfile({ isAdmin = false, role = 'user', roleVerified = false, canTeach = false, canLearn = false, canLead = false, bookingAllowed } = {}) {
  const id = isAdmin ? ROLE_IDS.ADMIN
    : canLead ? ROLE_IDS.HOD
      : canTeach ? ROLE_IDS.TEACHER
        : canLearn ? ROLE_IDS.STUDENT
          : ROLE_IDS.MEMBER;
  const definition = ROLE_DEFINITIONS[id];
  const mayBook = bookingAllowed === undefined ? true : Boolean(bookingAllowed);
  const capabilities = definition.capabilities.filter((capability) => capability !== 'book.reserve' || mayBook);
  const destinations = definition.destinations.filter((destinationId) => {
    const destination = DESTINATIONS[destinationId];
    if (!destination || destination.status !== 'implemented') return false;
    if (destinationId === 'overview') return capabilities.includes(OVERVIEW_CAPABILITY[id]);
    return capabilities.includes(DESTINATION_REQUIREMENT[destinationId]);
  });
  const targets = ROLE_TARGETS[id] || ROLE_TARGETS.member;
  return {
    id,
    label: definition.label,
    role,
    roleVerified,
    capabilities,
    destinations,
    targets: destinations.map((destinationId) => ({ id: destinationId, ...targets[destinationId] })),
    overviewTarget: targets.overview,
  };
}

export function destinationTarget(profile, destinationId) {
  if (!profile || !profile.destinations?.includes(destinationId)) return null;
  return profile.targets?.find((target) => target.id === destinationId) || null;
}

const PAGE_DESTINATIONS = Object.freeze({
  overview: 'overview',
  analytics: 'overview',
  book: 'book',
  'book-labs': 'book',
  'book-halls': 'book',
  bookings: 'book',
  rooms: 'search',
  classrooms: 'search',
  labs: 'search',
  halls: 'search',
  faculty: 'search',
  students: 'search',
  plan: 'plan',
  timetable: 'timetable',
  academic: 'manage',
  'rooms-admin': 'manage',
  users: 'manage',
  admin: 'manage',
});

const WORKSPACE_DESTINATIONS = Object.freeze({
  student: { overview: 'overview', timetable: 'timetable', find: 'search', sections: 'search' },
  teacher: { overview: 'overview', timetable: 'timetable', find: 'search', book: 'book', reservations: 'book', planning: 'plan', sections: 'search' },
  hod: { overview: 'overview', monitor: 'department', faculty: 'department', sections: 'department', rooms: 'department', reservations: 'department', planning: 'department', institution: 'overview' },
});

export function activeDestination(profile, page, section = '') {
  if (!profile) return 'overview';
  if (WORKSPACE_DESTINATIONS[page]) {
    return WORKSPACE_DESTINATIONS[page][section] || 'overview';
  }
  return PAGE_DESTINATIONS[page] || 'overview';
}

export function canAccessPage(profile, page) {
  if (!profile) return false;
  if (WORKSPACE_DESTINATIONS[page]) return true;
  const destination = PAGE_DESTINATIONS[page];
  if (!destination) return false;
  return profile.destinations.includes(destination);
}

export function canUseDestination(profile, destinationId) {
  return Boolean(profile?.destinations?.includes(destinationId));
}
