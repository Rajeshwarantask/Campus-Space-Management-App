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

export async function loadAcademicData(includeFacultyProfiles) {
  const probe = await supabase.from('academic_years').select('id').limit(1);
  if (probe.error) {
    return { available: false, error: academicSchemaMessage(probe.error), schemaMissing: isAcademicSchemaMissing(probe.error), data: emptyAcademicData() };
  }

  const queries = [
    ['years', supabase.from('academic_years').select('id,name,starts_on,ends_on,status,created_at').order('starts_on', { ascending: false }).order('id')],
    ['terms', supabase.from('academic_terms').select('id,academic_year_id,name,starts_on,ends_on,status,created_at').order('starts_on').order('id')],
    ['sections', supabase.from('academic_sections').select('id,academic_year_id,term_id,code,name,year_of_study,is_active,created_at').order('name').order('id')],
    ['subjects', supabase.from('academic_subjects').select('id,code,name,department,is_active,created_at').order('name').order('id')],
    ['periods', supabase.from('academic_periods').select('id,term_id,period_number,display_name,starts_at,ends_at,is_active,created_at').order('period_number').order('id')],
    ['completeness', supabase.from('timetable_completeness').select('id,term_id,scope_type,section_id,status,updated_by,updated_at,published_at').order('id')],
  ];
  queries.push(['facultyProfiles', includeFacultyProfiles
    ? supabase.from('faculty_profiles').select('id,display_name,staff_identifier,department').order('display_name').order('id')
    : supabase.from('faculty_directory').select('id,display_name').order('display_name').order('id')]);

  const results = await Promise.all(queries.map(([, query]) => fetchAllRows(query)));
  const data = emptyAcademicData();
  const failed = [];
  results.forEach((result, index) => {
    const [key] = queries[index];
    if (result.error) failed.push({ key, error: result.error });
    else data[key] = result.data || [];
  });

  return {
    available: true,
    schemaMissing: false,
    error: failed.length ? academicSchemaMessage(failed[0].error) : '',
    failed,
    data,
  };
}

export function emptyAcademicData() {
  return { years: [], terms: [], sections: [], subjects: [], facultyProfiles: [], periods: [], completeness: [] };
}

export async function loadRoomsWithCategory() {
  const extended = await fetchAllRows(supabase.from('rooms')
    .select('id,code,name,building,floor,capacity,equipment,is_active,operational_status,category')
    .order('code').order('id'));
  if (!extended.error || !isAcademicSchemaMissing(extended.error)) return extended;
  return fetchAllRows(supabase.from('rooms')
    .select('id,code,name,building,floor,capacity,equipment,is_active,operational_status')
    .order('code').order('id'));
}

export async function loadTimetableEntries(termId, dayOfWeek) {
  if (!termId || !Number.isInteger(Number(dayOfWeek))) return { data: [], error: null };
  const scoped = (query) => query.eq('term_id', termId).eq('day_of_week', Number(dayOfWeek)).order('period').order('id');
  return fetchAllRows(scoped(supabase.from('timetable_entries')
    .select('id,room_id,faculty_id,subject,day_of_week,period,starts_at,ends_at,term_id,section_id,subject_id,academic_period_id,is_active')));
}

export async function loadTermTimetableEntries(termId) {
  if (!termId) return { data: [], error: null };
  return fetchAllRows(supabase.from('timetable_entries')
    .select('id,room_id,faculty_id,subject,day_of_week,period,starts_at,ends_at,term_id,section_id,subject_id,academic_period_id,is_active')
    .eq('term_id', termId)
    .order('day_of_week').order('period').order('id'));
}

// faculty_profiles rows are readable by administrators only under current RLS.
// A null row without an error therefore means the fields exist but are not exposed
// to this account (faculty identity was already verified from faculty_directory).
export async function loadOwnFacultyProfile(userId) {
  if (!userId) return { data: null, error: null, restricted: false };
  const result = await supabase.from('faculty_profiles')
    .select('id,display_name,staff_identifier,department')
    .eq('id', userId)
    .maybeSingle();
  if (result?.error) return { data: null, error: result.error, restricted: false };
  return { data: result?.data || null, error: null, restricted: !result?.data };
}
