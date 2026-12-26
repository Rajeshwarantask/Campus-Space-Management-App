-- Northstar: academic timetable normalisation.
--
-- The academic timetable is the single source of academic scheduling information.
-- Descriptive data (subject name, period number) is derived through relational
-- joins; the interval (starts_at/ends_at) and term_id retained on timetable_entries
-- exist only because the PostgreSQL exclusion constraints require them, and are
-- now written by the database itself so they cannot diverge from the canonical
-- academic_periods / academic_sections rows.

-- 0. Backup of affected records (kept outside the API surface for rollback safety).
create schema if not exists migration_backup;
revoke all on schema migration_backup from public;
revoke all on schema migration_backup from anon, authenticated;
create table if not exists migration_backup.timetable_entries_20261228 as table public.timetable_entries;
create table if not exists migration_backup.academic_subjects_20261228 as table public.academic_subjects;
create table if not exists migration_backup.faculty_profiles_20261228 as table public.faculty_profiles;
create table if not exists migration_backup.academic_sections_20261228 as table public.academic_sections;
create table if not exists migration_backup.section_enrollments_20261228 as table public.section_enrollments;
create table if not exists migration_backup.academic_periods_20261228 as table public.academic_periods;

-- 1. Canonical timetable references.
--    term_id  <- academic_sections.term_id
--    starts_at / ends_at <- academic_periods interval for the section's term
create or replace function public.enforce_timetable_academic_references()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_section_term uuid;
  v_period public.academic_periods;
begin
  if new.section_id is null or new.subject_id is null or new.academic_period_id is null then
    raise exception 'timetable_academic_links_required';
  end if;

  select s.term_id into v_section_term
    from public.academic_sections s
   where s.id = new.section_id;
  if v_section_term is null then
    raise exception 'timetable_section_not_found';
  end if;
  new.term_id := v_section_term;

  select * into v_period
    from public.academic_periods p
   where p.id = new.academic_period_id
     and p.term_id = v_section_term;
  if v_period.id is null or not v_period.is_active then
    raise exception 'timetable_period_not_available';
  end if;
  new.starts_at := v_period.starts_at;
  new.ends_at := v_period.ends_at;

  if not exists (select 1 from public.academic_subjects s where s.id = new.subject_id) then
    raise exception 'timetable_subject_not_found';
  end if;
  if not exists (select 1 from public.faculty_profiles f where f.id = new.faculty_id) then
    raise exception 'timetable_faculty_not_found';
  end if;
  if new.is_active is null then
    new.is_active := true;
  end if;
  return new;
end;
$function$;

-- 2. Timetable import only writes canonical relationships; the trigger derives
--    term and interval values and the existing exclusion constraints still apply.
create or replace function public.import_timetable_entries(p_term_id uuid, p_entries jsonb)
returns integer
language plpgsql
set search_path = ''
as $function$
declare
  v_entry jsonb;
  v_day smallint;
  v_period_number smallint;
  v_section_id uuid;
  v_subject_id uuid;
  v_faculty_id uuid;
  v_room_id uuid;
  v_period_id uuid;
  v_count integer := 0;
begin
  if not public.is_admin() then
    raise exception 'timetable_import_not_authorized';
  end if;
  if p_term_id is null or pg_catalog.jsonb_typeof(p_entries) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_entries) < 1
     or pg_catalog.jsonb_array_length(p_entries) > 1000 then
    raise exception 'timetable_import_invalid_batch';
  end if;

  perform 1 from public.academic_terms t where t.id = p_term_id;
  if not found then raise exception 'timetable_import_term_not_found'; end if;

  for v_entry in select element from pg_catalog.jsonb_array_elements(p_entries) as items(element) loop
    v_day := (v_entry->>'day_of_week')::smallint;
    v_period_number := (v_entry->>'period')::smallint;
    v_section_id := (v_entry->>'section_id')::uuid;
    v_subject_id := (v_entry->>'subject_id')::uuid;
    v_faculty_id := (v_entry->>'faculty_id')::uuid;
    v_room_id := (v_entry->>'room_id')::uuid;

    if v_day is null or v_day not between 1 and 7
       or v_period_number is null or v_period_number not between 1 and 12
       or v_section_id is null or v_subject_id is null or v_faculty_id is null or v_room_id is null then
      raise exception 'timetable_import_invalid_row';
    end if;

    select p.id into v_period_id
      from public.academic_periods p
     where p.term_id = p_term_id and p.period_number = v_period_number and p.is_active;
    if not found then raise exception 'timetable_import_period_not_found'; end if;

    perform 1 from public.academic_sections s
     where s.id = v_section_id and s.term_id = p_term_id and s.is_active;
    if not found then raise exception 'timetable_import_section_not_found'; end if;
    perform 1 from public.academic_subjects s where s.id = v_subject_id and s.is_active;
    if not found then raise exception 'timetable_import_subject_not_found'; end if;
    perform 1 from public.faculty_profiles f where f.id = v_faculty_id;
    if not found then raise exception 'timetable_import_faculty_not_found'; end if;
    perform 1 from public.rooms r
     where r.id = v_room_id and r.is_active is true
       and r.operational_status is distinct from 'retired';
    if not found then raise exception 'timetable_import_room_not_found'; end if;

    insert into public.timetable_entries (
      section_id, subject_id, academic_period_id, day_of_week, faculty_id, room_id, is_active
    ) values (
      v_section_id, v_subject_id, v_period_id, v_day, v_faculty_id, v_room_id, true
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

-- 3. Re-bind the guard trigger to the canonical reference columns (the removed
--    period column was part of the original trigger column list).
drop trigger if exists timetable_entries_academic_references_guard on public.timetable_entries;
create trigger timetable_entries_academic_references_guard
  before insert or update of term_id, section_id, subject_id, academic_period_id, faculty_id, starts_at, ends_at
  on public.timetable_entries
  for each row execute function public.enforce_timetable_academic_references();

-- 4. Remove duplicated descriptive columns from timetable_entries.
alter table public.timetable_entries alter column term_id set not null;
alter table public.timetable_entries drop constraint if exists timetable_entries_period_check;
alter table public.timetable_entries drop constraint if exists timetable_entries_faculty_id_fkey;
alter table public.timetable_entries drop column period;
alter table public.timetable_entries drop column subject;

alter table public.timetable_entries validate constraint timetable_entries_academic_links_required;
alter table public.timetable_entries validate constraint timetable_entries_faculty_profile_fkey;
alter table public.timetable_entries validate constraint timetable_entries_period_term_fkey;
alter table public.timetable_entries validate constraint timetable_entries_section_term_fkey;

-- 5. Indexes follow the query patterns of the normalised model.
drop index if exists public.timetable_entries_term_idx;
create index if not exists timetable_entries_term_day_idx
  on public.timetable_entries (term_id, day_of_week);
create index if not exists timetable_faculty_slot_idx
  on public.timetable_entries (faculty_id, day_of_week, academic_period_id) where is_active;
create index if not exists timetable_room_slot_idx
  on public.timetable_entries (room_id, day_of_week, academic_period_id) where is_active;

-- 6. Derived read model: consumers read the timetable with subject names and
--    period numbers/timings resolved through the authoritative relationships.
create or replace view public.timetable_schedule
with (security_invoker = true) as
select
  t.id,
  t.term_id,
  t.section_id,
  t.day_of_week,
  p.period_number as period,
  p.display_name as period_name,
  t.academic_period_id,
  p.starts_at,
  p.ends_at,
  t.subject_id,
  s.code as subject_code,
  s.name as subject,
  t.faculty_id,
  t.room_id,
  r.code as room_code,
  r.name as room_name,
  t.is_active,
  t.created_at
from public.timetable_entries t
join public.academic_periods p on p.id = t.academic_period_id
join public.academic_subjects s on s.id = t.subject_id
join public.rooms r on r.id = t.room_id;

revoke all on public.timetable_schedule from anon;
grant select on public.timetable_schedule to authenticated;

-- 7. Remove free-text department copies; department_id is the single authority.
do $patch$
declare
  v_src text;
begin
  v_src := pg_get_functiondef('public.admin_change_faculty_department(uuid,uuid)'::regprocedure);
  v_src := regexp_replace(v_src, 'department = v_dept\.code,\s*', '', 'g');
  execute v_src;

  v_src := pg_get_functiondef('public.admin_provision_identity(uuid,text,text,text,uuid,uuid,uuid,uuid,uuid)'::regprocedure);
  v_src := regexp_replace(v_src, 'staff_identifier, department, department_id', 'staff_identifier, department_id');
  v_src := regexp_replace(v_src, 'v_identifier, v_department_code, v_dept', 'v_identifier, v_dept');
  v_src := regexp_replace(v_src, 'select d\.institution_id, d\.code into v_institution, v_department_code', 'select d.institution_id into v_institution');
  v_src := regexp_replace(v_src, '\s*v_department_code text;', '');
  execute v_src;
end
$patch$;

alter table public.academic_subjects drop column department;
alter table public.faculty_profiles drop column department;

-- 8. Enrolment term is owned by the section that the student is enrolled in.
update public.section_enrollments se
   set term_id = s.term_id
  from public.academic_sections s
 where s.id = se.section_id
   and se.term_id is distinct from s.term_id;

create or replace function public.enforce_section_enrollment_structure()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_section public.academic_sections;
  v_student_cohort uuid;
begin
  select * into v_section
    from public.academic_sections s
   where s.id = new.section_id;
  if v_section.id is null then
    raise exception 'section_not_found';
  end if;
  new.term_id := v_section.term_id;

  select sp.admission_cohort_id into v_student_cohort
    from public.student_profiles sp
   where sp.id = new.student_id;
  if v_section.cohort_id is not null and v_student_cohort is not null and v_section.cohort_id <> v_student_cohort then
    raise exception 'student_enrollment_cohort_mismatch';
  end if;
  return new;
end;
$function$;

alter table public.section_enrollments alter column term_id set not null;
