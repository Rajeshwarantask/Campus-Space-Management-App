import { supabase } from '../lib/supabase';

const missingSchemaCodes = new Set(['42P01', '42703', 'PGRST200', 'PGRST204', 'PGRST205']);
export const SUPABASE_PAGE_SIZE = 500;

export async function fetchAllRows(query, pageSize = SUPABASE_PAGE_SIZE) {
  if (!query || typeof query.range !== 'function') {
    const result = await query;
    return { ...result, data: result?.data || null, complete: !result?.error };
  }
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const result = await query.range(offset, offset + pageSize - 1);
    if (result.error) return { ...result, data: null, complete: false };
    const page = result.data || [];
    rows.push(...page);
    if (page.length < pageSize) return { ...result, data: rows, complete: true };
  }
}

export function isAcademicSchemaMissing(error) {
  const message = String(error?.message || '').toLowerCase();
  return missingSchemaCodes.has(error?.code) || message.includes('does not exist') || message.includes('schema cache');
}

export function academicSchemaMessage(error) {
  if (isAcademicSchemaMissing(error)) {
    return 'Academic management is waiting for its database migration. No academic data was changed.';
  }
  return 'Academic data could not be loaded. Check the migration deployment and administrator permissions, then retry.';
}

// New organisation columns are additive, so a database with only the earlier academic migration
// must still load its records. Retry with the base column list when a column is not yet deployed.
async function optionalColumnRows(table, extendedColumns, baseColumns, order) {
  const extended = await fetchAllRows(order(supabase.from(table).select(extendedColumns)));
  if (!extended.error || !isAcademicSchemaMissing(extended.error)) return extended;
  return fetchAllRows(order(supabase.from(table).select(baseColumns)));
}

async function loadAcademicStructure() {
  const empty = { institutions: [], departments: [], programmes: [], cohorts: [], departmentAssignments: [] };
  const probe = await supabase.from('institutions').select('id').limit(1);
  if (probe.error) {
    return {
      available: false,
      schemaMissing: isAcademicSchemaMissing(probe.error),
      error: isAcademicSchemaMissing(probe.error)
        ? 'Institutional structure is waiting for its database migration. No academic data was changed.'
        : 'Institutional structure could not be loaded. Check permissions and retry.',
      failed: [{ key: 'institutions', error: probe.error }],
      data: empty,
    };
  }
  const queries = [
    ['institutions', supabase.from('institutions').select('id,code,name,is_active,created_at').order('name').order('id')],
    ['departments', supabase.from('departments').select('id,institution_id,code,name,is_active,created_at').order('name').order('id')],
    ['programmes', supabase.from('academic_programmes').select('id,department_id,code,name,duration_years,is_active,created_at').order('name').order('id')],
    ['cohorts', supabase.from('admission_cohorts').select('id,programme_id,label,admission_academic_year_id,is_active,created_at').order('label').order('id')],
    ['departmentAssignments', supabase.from('department_hod_assignments').select('id,department_id,hod_user_id,is_active,assigned_by,assigned_at').eq('is_active', true).order('id')],
  ];
  const results = await Promise.all(queries.map(([, query]) => fetchAllRows(query)));
  const data = { ...empty };
  const failed = [];
  results.forEach((result, index) => {
    const [key] = queries[index];
    if (result.error) failed.push({ key, error: result.error });
    else data[key] = result.data || [];
  });
  return {
    available: true,
    schemaMissing: false,
    error: failed.length ? 'Institutional structure could not be fully loaded. Some relationships may be missing.' : '',
    failed,
    data,
  };
}

export async function loadAcademicData(includeFacultyProfiles, studentUserId = null, includeInstitutionPeople = false) {
  const probe = await supabase.from('academic_years').select('id').limit(1);
  if (probe.error) {
    return { available: false, error: academicSchemaMessage(probe.error), schemaMissing: isAcademicSchemaMissing(probe.error), data: emptyAcademicData() };
  }

  const queries = [
    ['years', () => supabase.from('academic_years').select('id,name,starts_on,ends_on,status,created_at').order('starts_on', { ascending: false }).order('id')],
    ['terms', () => supabase.from('academic_terms').select('id,academic_year_id,name,starts_on,ends_on,status,created_at').order('starts_on').order('id')],
    ['sections', () => optionalColumnRows(
      'academic_sections',
      'id,academic_year_id,term_id,code,name,year_of_study,is_active,created_at,department_id,programme_id,cohort_id',
      'id,academic_year_id,term_id,code,name,year_of_study,is_active,created_at',
      (query) => query.order('name').order('id')
    )],
    ['subjects', () => optionalColumnRows(
      'academic_subjects',
      'id,code,name,department_id,is_active,created_at',
      'id,code,name,is_active,created_at',
      (query) => query.order('name').order('id')
    )],
    ['periods', () => supabase.from('academic_periods').select('id,term_id,period_number,display_name,starts_at,ends_at,is_active,created_at').order('period_number').order('id')],
    ['completeness', () => supabase.from('timetable_completeness').select('id,term_id,scope_type,section_id,status,updated_by,updated_at,published_at').order('id')],
    ['facultyProfiles', () => (includeFacultyProfiles
      ? optionalColumnRows(
        'faculty_profiles',
        'id,display_name,staff_identifier,department_id',
        'id,display_name,staff_identifier',
        (query) => query.order('display_name').order('id')
      )
      : optionalColumnRows(
        'faculty_directory',
        'id,display_name,department_id',
        'id,display_name',
        (query) => query.order('display_name').order('id')
      ))],
  ];

  const results = await Promise.all(queries.map(([, build]) => build()));
  const data = emptyAcademicData();
  const failed = [];
  results.forEach((result, index) => {
    const [key] = queries[index];
    if (result.error) failed.push({ key, error: result.error });
    else data[key] = result.data || [];
  });

  // The signed-in student's own profile and section enrolment. Row-level security returns only
  // rows owned by this account, and the result is still matched to the verified user id.
  if (studentUserId) {
    const profile = await supabase.from('student_profiles')
      .select('id,display_name,registration_number,admission_cohort_id')
      .eq('id', studentUserId)
      .maybeSingle();
    if (profile.error) failed.push({ key: 'studentProfile', error: profile.error });
    else if (profile.data && profile.data.id === studentUserId) data.studentProfile = profile.data;
    const enrollments = await fetchAllRows(supabase.from('section_enrollments')
      .select('id,section_id,term_id,student_id,is_active')
      .eq('student_id', studentUserId)
      .eq('is_active', true)
      .order('id'));
    if (enrollments.error) failed.push({ key: 'studentEnrollments', error: enrollments.error });
    else data.studentEnrollments = enrollments.data || [];
  }

  // Administrators and HODs load institutional people records. Row-level security narrows HOD
  // results to their own department; no client-side filtering is treated as a security boundary.
  if (includeInstitutionPeople) {
    const peopleQueries = [
      ['studentProfiles', supabase.from('student_profiles').select('id,display_name,registration_number,admission_cohort_id').order('display_name').order('id')],
      ['enrollments', supabase.from('section_enrollments').select('id,section_id,term_id,student_id,is_active').order('id')],
      ['roleAssignments', supabase.from('user_roles').select('user_id,role,account_status').order('user_id')],
    ];
    const peopleResults = await Promise.all(peopleQueries.map(([, query]) => fetchAllRows(query)));
    peopleResults.forEach((result, index) => {
      const [key] = peopleQueries[index];
      if (result.error) failed.push({ key, error: result.error });
      else data[key] = result.data || [];
    });
  }

  const structure = await loadAcademicStructure();
  Object.assign(data, structure.data);
  data.structure = { available: structure.available, schemaMissing: structure.schemaMissing, error: structure.error };

  return {
    available: true,
    schemaMissing: false,
    error: failed.length ? academicSchemaMessage(failed[0].error) : '',
    failed,
    data,
  };
}

export function emptyAcademicData() {
  return {
    years: [],
    terms: [],
    sections: [],
    subjects: [],
    facultyProfiles: [],
    periods: [],
    completeness: [],
    institutions: [],
    departments: [],
    programmes: [],
    cohorts: [],
    departmentAssignments: [],
    studentProfile: null,
    studentEnrollments: [],
    studentProfiles: [],
    enrollments: [],
    roleAssignments: [],
    structure: { available: false, schemaMissing: true, error: '' },
  };
}

export async function loadRoomsWithCategory() {
  const scoped = await fetchAllRows(supabase.from('rooms')
    .select('id,code,name,building,floor,capacity,equipment,is_active,operational_status,category,department_id')
    .order('code').order('id'));
  // The room assignment column and the new RPCs are installed in one transaction.
  if (!scoped.error || !isAcademicSchemaMissing(scoped.error)) {
    return { ...scoped, resourceFeatures: !scoped.error };
  }
  const extended = await fetchAllRows(supabase.from('rooms')
    .select('id,code,name,building,floor,capacity,equipment,is_active,operational_status,category')
    .order('code').order('id'));
  if (!extended.error || !isAcademicSchemaMissing(extended.error)) return extended;
  return fetchAllRows(supabase.from('rooms')
    .select('id,code,name,building,floor,capacity,equipment,is_active,operational_status')
    .order('code').order('id'));
}

// Timetable reads go through the derived `timetable_schedule` view: subject names and
// period numbers/timings are resolved from academic_subjects and academic_periods.
const TIMETABLE_SCHEDULE_COLUMNS = 'faculty_name,id,room_id,faculty_id,subject,day_of_week,period,starts_at,ends_at,term_id,section_id,subject_id,academic_period_id,is_active';

// Timetable reads are shared by every workspace and are only changed by academic administration.
// The cache deduplicates simultaneous requests and is invalidated explicitly after timetable
// edits, imports, completeness changes and when the signed-in account changes.
const TIMETABLE_CACHE_TTL_MS = 5 * 60 * 1000;
const dayTimetableCache = new Map();
const termTimetableCache = new Map();

function cachedRead(cache, key, loader, ttlMs = TIMETABLE_CACHE_TTL_MS) {
  const existing = cache.get(key);
  if (existing && Date.now() - existing.storedAt < ttlMs) return existing.promise;
  if (existing) cache.delete(key);
  const promise = Promise.resolve()
    .then(loader)
    .then((result) => {
      if (result?.error) cache.delete(key);
      return result;
    })
    .catch((error) => {
      cache.delete(key);
      throw error;
    });
  cache.set(key, { promise, storedAt: Date.now() });
  return promise;
}

export function invalidateTimetableCache(termId) {
  if (!termId) {
    termTimetableCache.clear();
    dayTimetableCache.clear();
    return;
  }
  termTimetableCache.delete(termId);
  for (const key of dayTimetableCache.keys()) {
    if (key.startsWith(`${termId}:`)) dayTimetableCache.delete(key);
  }
}

// Clears every cached academic read so a new sign-in never receives data fetched under another
// account's permissions.
export function resetAcademicCache() {
  invalidateTimetableCache();
}

export async function loadTimetableEntries(termId, dayOfWeek) {
  if (!termId || !Number.isInteger(Number(dayOfWeek))) return { data: [], error: null };
  const day = Number(dayOfWeek);
  return cachedRead(dayTimetableCache, `${termId}:${day}`, () => {
    const scoped = (query) => query.eq('term_id', termId).eq('day_of_week', day).order('period').order('id');
    return fetchAllRows(scoped(supabase.from('timetable_schedule').select(TIMETABLE_SCHEDULE_COLUMNS)));
  });
}

export async function loadTermTimetableEntries(termId) {
  if (!termId) return { data: [], error: null };
  return cachedRead(termTimetableCache, termId, () => fetchAllRows(supabase.from('timetable_schedule')
    .select(TIMETABLE_SCHEDULE_COLUMNS)
    .eq('term_id', termId)
    .order('day_of_week').order('period').order('id')));
}

// faculty_profiles rows are readable by administrators only under current RLS.
// A null row without an error therefore means the fields exist but are not exposed
// to this account (faculty identity was already verified from faculty_directory).
export async function loadOwnFacultyProfile(userId) {
  if (!userId) return { data: null, error: null, restricted: false };
  const result = await supabase.from('faculty_profiles')
    .select('id,display_name,staff_identifier,department_id')
    .eq('id', userId)
    .maybeSingle();
  if (result?.error) return { data: null, error: result.error, restricted: false };
  return { data: result?.data || null, error: null, restricted: !result?.data };
}
