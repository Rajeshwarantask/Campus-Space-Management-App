/*
 * One central institutional role → capability → navigation architecture.
 *
 * Northstar has four institutional roles: Student, Faculty, Head of Department and Institution
 * Administrator. The role comes only from the authoritative database resolution
 * (`current_role()`, which fails closed to `suspended` or `unassigned`). Nothing is inferred from
 * email, display name or client state. Unverified, suspended or unassigned accounts receive no
 * destinations or capabilities.
 *
 * Destinations with a planned capability (Notes) are documented here but never rendered until the
 * feature exists — no placeholder pages or buttons are produced.
 */
export const ROLE_IDS = Object.freeze({
  ADMIN: 'admin',
  HOD: 'hod',
  FACULTY: 'faculty',
  STUDENT: 'student',
  RESTRICTED: 'restricted',
});

export const CAPABILITIES = Object.freeze({
  'overview.institution': { label: 'Institution overview', status: 'implemented' },
  'overview.department': { label: 'Department overview', status: 'implemented' },
  'overview.faculty': { label: 'Faculty teaching overview', status: 'implemented' },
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
    label: 'Institution Administrator',
    capabilities: ['overview.institution', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'manage.institution', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'manage', 'notes'],
  },
  hod: {
    label: 'Head of Department',
    capabilities: ['overview.department', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'department.view', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'department', 'notes'],
  },
  faculty: {
    label: 'Faculty',
    capabilities: ['overview.faculty', 'book.reserve', 'search.discover', 'timetable.read', 'plan.assess', 'notes.personal'],
    destinations: ['overview', 'book', 'search', 'timetable', 'plan', 'notes'],
  },
  student: {
    label: 'Student',
    capabilities: ['overview.learning', 'search.discover', 'timetable.read', 'notes.personal'],
    destinations: ['overview', 'search', 'timetable', 'notes'],
  },
  restricted: {
    label: 'No institutional access',
    capabilities: [],
    destinations: [],
  },
});

const OVERVIEW_CAPABILITY = Object.freeze({
  admin: 'overview.institution',
  hod: 'overview.department',
  faculty: 'overview.faculty',
  student: 'overview.learning',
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
    plan: { page: 'hod', section: 'planning' },
    department: { page: 'hod', section: 'faculty' },
  },
  faculty: {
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
});

function restrictedReason(role) {
  if (role === 'suspended') return 'This account is suspended. Institutional access is paused until an administrator reactivates it.';
  if (role === 'unassigned') return 'No institutional role is assigned to this account. Access is issued by your institution.';
  return 'Your institutional role could not be verified.';
}

export function resolveRoleProfile({ role, roleVerified = false, bookingAllowed } = {}) {
  const knownRole = Object.prototype.hasOwnProperty.call(ROLE_DEFINITIONS, role) && role !== 'restricted';
  if (!roleVerified || !knownRole) {
    const id = ROLE_IDS.RESTRICTED;
    return {
      id,
      label: ROLE_DEFINITIONS.restricted.label,
      role: role || 'unassigned',
      roleVerified: false,
      capabilities: [],
      destinations: [],
      targets: [],
      overviewTarget: { page: 'overview' },
      restricted: true,
      restrictedReason: restrictedReason(role),
    };
  }
  const definition = ROLE_DEFINITIONS[role];
  const mayBook = bookingAllowed === undefined ? true : Boolean(bookingAllowed);
  const capabilities = definition.capabilities.filter((capability) => capability !== 'book.reserve' || mayBook);
  const destinations = definition.destinations.filter((destinationId) => {
    const destination = DESTINATIONS[destinationId];
    if (!destination || destination.status !== 'implemented') return false;
    if (destinationId === 'overview') return capabilities.includes(OVERVIEW_CAPABILITY[role]);
    return capabilities.includes(DESTINATION_REQUIREMENT[destinationId]);
  });
  const targets = ROLE_TARGETS[role];
  return {
    id: role,
    label: definition.label,
    role,
    roleVerified: true,
    capabilities,
    destinations,
    targets: destinations.map((destinationId) => ({ id: destinationId, ...targets[destinationId] })),
    overviewTarget: targets.overview,
    restricted: false,
    restrictedReason: '',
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
  hod: { overview: 'overview', monitor: 'department', faculty: 'department', students: 'department', sections: 'department', rooms: 'department', reservations: 'department', planning: 'plan', institution: 'overview' },
});

// Internal workspace pages belong to exactly one institutional role.
const WORKSPACE_ROLE = Object.freeze({ student: 'student', teacher: 'faculty', hod: 'hod' });

export function activeDestination(profile, page, section = '') {
  if (!profile) return 'overview';
  if (WORKSPACE_DESTINATIONS[page]) {
    return WORKSPACE_DESTINATIONS[page][section] || 'overview';
  }
  return PAGE_DESTINATIONS[page] || 'overview';
}

export function canAccessPage(profile, page) {
  if (!profile || profile.restricted) return false;
  if (WORKSPACE_DESTINATIONS[page]) return profile.id === WORKSPACE_ROLE[page];
  const destination = PAGE_DESTINATIONS[page];
  if (!destination) return false;
  return profile.destinations.includes(destination);
}

export function canUseDestination(profile, destinationId) {
  return Boolean(profile?.destinations?.includes(destinationId));
}
