begin;

-- Northstar institutional identity, role-based access control and database authorization.
--
-- Canonical institutional roles: student, faculty, hod, admin. `user_roles` stays the single
-- authoritative role table. Legacy role values (`user`, `event_organizer`, `blocked`) are removed
-- from the constraint: unassigned accounts keep no row, suspended accounts keep their role with
-- account_status = 'suspended'. Nothing is promoted through a fallback role.
--
-- Existing profile tables stay authoritative:
--   faculty_profiles        -> faculty / HOD staff identity (id = auth.users.id)
--   student_profiles        -> student identity (id = auth.users.id)
--   section_enrollments     -> authoritative student section + term enrolment
--   department_hod_assignments -> authoritative HOD department assignment
--   timetable_entries       -> faculty teaching assignments
--   academic_sections       -> department / programme / cohort / year of study

-- ---------------------------------------------------------------- recoverable backup
create schema if not exists rbac_backup_20261227;

create table if not exists rbac_backup_20261227.user_roles as select * from public.user_roles;
create table if not exists rbac_backup_20261227.faculty_profiles as select * from public.faculty_profiles;
create table if not exists rbac_backup_20261227.student_profiles as select * from public.student_profiles;
create table if not exists rbac_backup_20261227.section_enrollments as select * from public.section_enrollments;
create table if not exists rbac_backup_20261227.department_hod_assignments as select * from public.department_hod_assignments;

revoke all on schema rbac_backup_20261227 from public, anon, authenticated;

-- ------------------------------------------------------------- legacy role reconciliation
do $$
begin
  if exists (select 1 from public.user_roles where role not in ('admin', 'user', 'event_organizer', 'blocked')) then
    raise exception 'Unsupported role value present; reconcile before migrating.';
  end if;
  if exists (select 1 from public.user_roles where role = 'blocked') then
    -- Legacy blocked accounts become suspended institutional accounts only when they also have a
    -- verified institutional profile; otherwise they lose their row (unassigned, fail closed).
    delete from public.user_roles ur
     where ur.role = 'blocked'
       and not exists (select 1 from public.faculty_profiles fp where fp.id = ur.user_id)
       and not exists (select 1 from public.student_profiles sp where sp.id = ur.user_id);
  end if;
  -- Legacy general users and event organizers are not institutional roles. They become
  -- unassigned (no row) rather than being reclassified as Faculty.
  delete from public.user_roles where role in ('user', 'event_organizer', 'blocked');
end $$;

alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check check (role in ('student', 'faculty', 'hod', 'admin'));

alter table public.user_roles add column if not exists account_status text not null default 'active';
alter table public.user_roles drop constraint if exists user_roles_account_status_check;
alter table public.user_roles add constraint user_roles_account_status_check check (account_status in ('active', 'suspended'));

alter table public.user_roles add column if not exists institution_id uuid references public.institutions(id) on delete restrict;
alter table public.user_roles add column if not exists updated_at timestamptz not null default now();

-- Faculty profiles carry an explicit institution reference derived from their authoritative department.
alter table public.faculty_profiles add column if not exists institution_id uuid references public.institutions(id) on delete restrict;
update public.faculty_profiles fp
   set institution_id = d.institution_id
  from public.departments d
 where d.id = fp.department_id and fp.institution_id is null;
alter table public.faculty_profiles alter column institution_id set not null;

update public.user_roles ur
   set institution_id = coalesce(
     (select fp.institution_id from public.faculty_profiles fp where fp.id = ur.user_id),
     (select d.institution_id
        from public.student_profiles sp
        join public.admission_cohorts c on c.id = sp.admission_cohort_id
        join public.academic_programmes p on p.id = c.programme_id
        join public.departments d on d.id = p.department_id
       where sp.id = ur.user_id),
     (select i.id from public.institutions i order by i.created_at limit 1)
   )
 where ur.institution_id is null;

alter table public.user_roles alter column institution_id set not null;

create index if not exists user_roles_institution_idx on public.user_roles (institution_id);
create index if not exists user_roles_role_idx on public.user_roles (role);

create unique index if not exists department_hod_assignments_one_active_per_department
  on public.department_hod_assignments (department_id) where is_active;
create unique index if not exists department_hod_assignments_one_active_per_user
  on public.department_hod_assignments (hod_user_id) where is_active;

create index if not exists section_enrollments_student_active_idx on public.section_enrollments (student_id) where is_active;
create index if not exists timetable_entries_faculty_section_idx on public.timetable_entries (faculty_id, section_id) where is_active;

-- ------------------------------------------------------- login attempt rate-limit ledger
create table if not exists public.auth_attempts (
  id bigserial primary key,
  identifier text not null,
  succeeded boolean not null default false,
  attempted_at timestamptz not null default now()
);
alter table public.auth_attempts enable row level security;
revoke all on table public.auth_attempts from public, anon, authenticated;
create index if not exists auth_attempts_identifier_time_idx on public.auth_attempts (identifier, attempted_at desc);

-- ------------------------------------------------------------- role resolution functions
create or replace function public.current_role()
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select case when ur.account_status = 'active' then ur.role else 'suspended' end
       from public.user_roles ur where ur.user_id = auth.uid()),
    'unassigned'
  )
$$;

create or replace function public.account_status()
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select ur.account_status from public.user_roles ur where ur.user_id = auth.uid()), 'unassigned')
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
     where ur.user_id = auth.uid() and ur.role = 'admin' and ur.account_status = 'active'
  )
$$;

create or replace function public.current_hod_department()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select a.department_id
    from public.department_hod_assignments a
   where a.hod_user_id = auth.uid()
     and a.is_active
     and exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'hod' and ur.account_status = 'active')
   limit 1
$$;

create or replace function public.is_hod()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.current_hod_department() is not null
$$;

create or replace function public.current_faculty_department()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select fp.department_id
    from public.faculty_profiles fp
   where fp.id = auth.uid()
     and public.account_status() = 'active'
   limit 1
$$;

-- Booking requires an active institutional teaching, HOD or administrator account.
create or replace function public.can_book()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.current_role() in ('faculty', 'hod', 'admin')
$$;

-- A faculty member may read students only in sections they are timetabled to teach in the active term.
create or replace function public.teaches_section(p_section_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.timetable_entries t
      join public.academic_terms term on term.id = t.term_id and term.status = 'active'
     where t.section_id = p_section_id
       and t.faculty_id = auth.uid()
       and t.is_active
       and public.account_status() = 'active'
  )
$$;

create or replace function public.teaches_student(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
      from public.section_enrollments e
     where e.student_id = p_student_id
       and e.is_active
       and public.teaches_section(e.section_id)
  )
$$;

create or replace function public.section_in_department(p_section_id uuid, p_department_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academic_sections s where s.id = p_section_id and s.department_id = p_department_id
  )
$$;

create or replace function public.student_in_department(p_student_id uuid, p_department_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_department_id is not null and (
    exists (
      select 1
        from public.student_profiles sp
        join public.admission_cohorts c on c.id = sp.admission_cohort_id
        join public.academic_programmes p on p.id = c.programme_id
       where sp.id = p_student_id and p.department_id = p_department_id
    )
    or exists (
      select 1
        from public.section_enrollments e
        join public.academic_sections s on s.id = e.section_id
       where e.student_id = p_student_id and e.is_active and s.department_id = p_department_id
    )
  )
$$;

create or replace function public.hod_can_see_account(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_hod() and (
    exists (
      select 1 from public.faculty_profiles fp
       where fp.id = p_user_id and fp.department_id = public.current_hod_department()
    )
    or public.student_in_department(p_user_id, public.current_hod_department())
  )
$$;

-- Faculty identifier generator: up to two name initials + up to two department initials + a
-- two-digit sequence (e.g. John Peter, Information Technology -> JPIT01). Server-controlled,
-- collision-safe and never used as a primary key. Existing identifiers are never rewritten.
create or replace function public.generate_faculty_identifier(p_department_id uuid, p_full_name text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_dept text;
  v_initials text;
  v_seq integer;
  v_candidate text;
begin
  select upper(substr(regexp_replace(coalesce(d.code, ''), '[^A-Za-z]', '', 'g'), 1, 2))
    into v_dept
    from public.departments d where d.id = p_department_id;
  if v_dept is null or v_dept = '' then
    raise exception 'department_required';
  end if;

  select upper(substr(coalesce(string_agg(left(w.word, 1), '' order by w.ord), ''), 1, 2))
    into v_initials
    from regexp_split_to_table(btrim(coalesce(p_full_name, '')), '\s+') with ordinality as w(word, ord)
   where btrim(w.word) <> ''
     and w.word !~* '^(dr|prof|mr|mrs|ms|miss|sir)\.?$';
  if v_initials is null or length(v_initials) < 2 then
    v_initials := rpad(coalesce(nullif(v_initials, ''), 'F'), 2, 'X');
  end if;

  v_candidate := null;
  for v_seq in 1..99 loop
    if not exists (
      select 1 from public.faculty_profiles fp
       where upper(fp.staff_identifier) = v_initials || v_dept || lpad(v_seq::text, 2, '0')
    ) then
      v_candidate := v_initials || v_dept || lpad(v_seq::text, 2, '0');
      exit;
    end if;
  end loop;
  if v_candidate is null then
    raise exception 'identifier_sequence_exhausted';
  end if;
  return v_candidate;
end;
$$;

revoke all on function public.generate_faculty_identifier(uuid, text) from public, anon, authenticated;

-- --------------------------------------------------------------- protected admin invariant
create or replace function public.protect_final_active_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (tg_op = 'DELETE' and old.role = 'admin' and old.account_status = 'active')
     or (tg_op = 'UPDATE' and old.role = 'admin' and old.account_status = 'active'
         and (new.role <> 'admin' or new.account_status <> 'active')) then
    if not exists (
      select 1 from public.user_roles ur
       where ur.user_id <> old.user_id and ur.role = 'admin' and ur.account_status = 'active'
    ) then
      raise exception 'final_admin_protected';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists user_roles_final_admin_guard on public.user_roles;
create trigger user_roles_final_admin_guard
  before update or delete on public.user_roles
  for each row execute function public.protect_final_active_admin();

-- ------------------------------------------------------------------- row level security
drop policy if exists faculty_profiles_hod_read on public.faculty_profiles;
create policy faculty_profiles_hod_read on public.faculty_profiles
  for select to authenticated
  using (public.is_hod() and department_id = public.current_hod_department());

drop policy if exists student_profiles_hod_read on public.student_profiles;
create policy student_profiles_hod_read on public.student_profiles
  for select to authenticated
  using (public.is_hod() and public.student_in_department(id, public.current_hod_department()));

drop policy if exists student_profiles_faculty_read on public.student_profiles;
create policy student_profiles_faculty_read on public.student_profiles
  for select to authenticated
  using (public.teaches_student(id));

drop policy if exists section_enrollments_hod_read on public.section_enrollments;
create policy section_enrollments_hod_read on public.section_enrollments
  for select to authenticated
  using (public.is_hod() and public.section_in_department(section_id, public.current_hod_department()));

drop policy if exists section_enrollments_faculty_read on public.section_enrollments;
create policy section_enrollments_faculty_read on public.section_enrollments
  for select to authenticated
  using (public.teaches_section(section_id));

drop policy if exists department_hod_assignments_hod_read on public.department_hod_assignments;
create policy department_hod_assignments_hod_read on public.department_hod_assignments
  for select to authenticated
  using (public.is_hod() and department_id = public.current_hod_department());

drop policy if exists user_roles_hod_read on public.user_roles;
create policy user_roles_hod_read on public.user_roles
  for select to authenticated
  using (public.hod_can_see_account(user_id));

drop policy if exists bookings_hod_read on public.bookings;
create policy bookings_hod_read on public.bookings
  for select to authenticated
  using (
    public.is_hod()
    and exists (
      select 1 from public.faculty_profiles fp
       where fp.id = bookings.user_id and fp.department_id = public.current_hod_department()
    )
  );

drop policy if exists booking_requests_hod_read on public.booking_requests;
create policy booking_requests_hod_read on public.booking_requests
  for select to authenticated
  using (
    public.is_hod()
    and exists (
      select 1 from public.faculty_profiles fp
       where fp.id = booking_requests.user_id and fp.department_id = public.current_hod_department()
    )
  );

-- Reservation requests are limited to booking-capable institutional roles.
drop policy if exists booking_requests_create_self on public.booking_requests;
create policy booking_requests_create_self on public.booking_requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.can_book()
    and category = any (array['special'::text, 'emergency'::text, 'event'::text])
  );

-- Students may not insert bookings directly; only the reserve_booking RPC creates them and it is
-- limited to booking-capable roles as well. The trigger closes every other insert path.
create or replace function public.enforce_booking_eligibility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if not public.can_book() then
    raise exception 'booking_not_authorized';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_booking_eligibility() from public, anon, authenticated;
drop trigger if exists bookings_eligibility_guard on public.bookings;
create trigger bookings_eligibility_guard
  before insert on public.bookings
  for each row execute function public.enforce_booking_eligibility();

-- reserve_booking keeps every existing policy check and adds the role capability boundary.
create or replace function public.reserve_booking(
  p_room_id uuid,
  p_title text,
  p_purpose text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_type text default 'normal'
)
returns public.bookings
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_role text := public.current_role();
  v_policy public.booking_policies;
  v_priority public.priority_allocations;
  v_booking public.bookings;
  v_code text;
  v_local_start timestamp;
  v_local_end timestamp;
  v_now_local timestamp;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  if not public.can_book() then
    raise exception 'booking_not_authorized';
  end if;
  if p_ends_at <= p_starts_at or p_starts_at < now() then
    raise exception 'invalid_window';
  end if;

  select * into v_policy from public.booking_policies where id = true;
  v_local_start := p_starts_at at time zone v_policy.timezone;
  v_local_end := p_ends_at at time zone v_policy.timezone;
  v_now_local := now() at time zone v_policy.timezone;

  if p_ends_at - p_starts_at < make_interval(mins => v_policy.min_duration_minutes)
     or p_ends_at - p_starts_at > make_interval(mins => v_policy.max_duration_minutes) then
    raise exception 'invalid_duration';
  end if;
  if p_ends_at - now() > make_interval(days => v_policy.normal_horizon_days) then
    raise exception 'outside_horizon';
  end if;
  if not (extract(isodow from v_local_start)::int = any (v_policy.operating_days)) then
    raise exception 'outside_operating_days';
  end if;
  if v_local_start::time < v_policy.academic_open_time or v_local_end::time > v_policy.academic_close_time then
    raise exception 'outside_academic_hours';
  end if;

  if p_booking_type = 'priority' and not (v_local_start::date = v_now_local::date + 1
     and v_now_local::time >= time '09:00' and v_now_local::time < time '16:00') then
    raise exception 'priority_submission_closed';
  end if;
  if p_booking_type = 'priority' and not (v_role = any (v_policy.eligible_roles) or v_role = 'admin') then
    raise exception 'priority_not_eligible';
  end if;

  if exists (
    select 1 from public.rooms r
     where r.id = p_room_id and (not r.is_active or r.operational_status <> 'available')
  ) then
    raise exception 'room_unavailable';
  end if;

  if exists (
    select 1 from public.timetable_entries t
     where t.room_id = p_room_id and t.is_active
       and t.day_of_week = extract(isodow from v_local_start)::int
       and t.starts_at < v_local_end::time and t.ends_at > v_local_start::time
  ) then
    raise exception 'timetable_conflict';
  end if;

  if p_booking_type = 'normal' and exists (
    select 1 from public.priority_allocations pa
     where pa.room_id = p_room_id and pa.claimed_booking_id is null and now() < pa.release_at
       and tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) then
    raise exception 'priority_protected';
  end if;

  if p_booking_type = 'priority' then
    select * into v_priority
      from public.priority_allocations pa
     where pa.room_id = p_room_id and pa.claimed_booking_id is null
       and now() between pa.release_at and pa.starts_at
       and (pa.eligible_role = v_role or v_role = 'admin')
       and tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     limit 1;
    if v_priority.id is null then
      raise exception 'priority_unavailable';
    end if;
  end if;

  if exists (
    select 1 from public.room_closures rc
     where rc.room_id = p_room_id
       and tstzrange(rc.starts_at, rc.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) then
    raise exception 'room_closed';
  end if;

  if exists (
    select 1 from public.bookings b
     where b.room_id = p_room_id and b.status in ('confirmed', 'checked_in')
       and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) then
    raise exception 'room_conflict';
  end if;

  v_code := 'CLS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.bookings (room_id, user_id, title, purpose, starts_at, ends_at,
    confirmation_code, booking_type, status, updated_at)
  values (p_room_id, v_user, p_title, p_purpose, p_starts_at, p_ends_at, v_code,
    p_booking_type, 'confirmed', now())
  returning * into v_booking;

  if v_priority.id is not null then
    update public.priority_allocations set claimed_booking_id = v_booking.id
     where id = v_priority.id and claimed_booking_id is null;
    if not found then
      raise exception 'priority_claim_race';
    end if;
  end if;

  return v_booking;
exception when exclusion_violation then
  raise exception 'room_conflict';
end;
$$;

-- ------------------------------------------------------------- institutional operations RPCs

-- Public department list for the identifier sign-in form. Contains no identifiers or accounts.
create or replace function public.public_login_departments()
returns table(id uuid, code text, name text)
language sql stable security definer set search_path = ''
as $$
  select d.id, d.code, d.name from public.departments d where d.is_active order by d.name
$$;
grant execute on function public.public_login_departments() to anon, authenticated;

create or replace function public.admin_provision_identity(
  p_user_id uuid,
  p_role text,
  p_display_name text,
  p_identifier text default null,
  p_department_id uuid default null,
  p_programme_id uuid default null,
  p_cohort_id uuid default null,
  p_section_id uuid default null,
  p_term_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_hod_dept uuid := public.current_hod_department();
  v_identifier text := nullif(btrim(coalesce(p_identifier, '')), '');
  v_name text := nullif(btrim(coalesce(p_display_name, '')), '');
  v_section public.academic_sections;
  v_dept uuid := p_department_id;
  v_institution uuid;
  v_department_code text;
  v_assignment_id uuid;
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if p_role is null or p_role not in ('student', 'faculty') then raise exception 'invalid_role'; end if;
  if v_name is null then raise exception 'display_name_required'; end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then raise exception 'account_not_found'; end if;
  if exists (select 1 from public.user_roles ur where ur.user_id = p_user_id)
     or exists (select 1 from public.faculty_profiles fp where fp.id = p_user_id)
     or exists (select 1 from public.student_profiles sp where sp.id = p_user_id) then
    raise exception 'identity_already_exists';
  end if;

  if p_role = 'faculty' then
    if not v_admin then raise exception 'not_authorized'; end if;
    select d.institution_id, d.code into v_institution, v_department_code
      from public.departments d where d.id = v_dept and d.is_active;
    if v_institution is null then raise exception 'department_required'; end if;
    v_identifier := upper(coalesce(v_identifier, public.generate_faculty_identifier(v_dept, v_name)));

    insert into public.faculty_profiles (id, display_name, staff_identifier, department, department_id, institution_id)
    values (p_user_id, v_name, v_identifier, v_department_code, v_dept, v_institution);
    insert into public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
    values (p_user_id, 'faculty', v_institution, 'active', v_actor, now());
    insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
    values (v_actor, 'provision_faculty', 'faculty_profile', p_user_id,
            jsonb_build_object('identifier', v_identifier, 'department_id', v_dept));
    return jsonb_build_object('user_id', p_user_id, 'role', 'faculty', 'identifier', v_identifier, 'department_id', v_dept);
  end if;

  -- Student provisioning
  if p_section_id is null then raise exception 'section_required'; end if;
  select * into v_section from public.academic_sections s where s.id = p_section_id and s.is_active;
  if v_section.id is null then raise exception 'section_not_found'; end if;
  if v_section.cohort_id is null then raise exception 'section_without_cohort'; end if;
  if p_term_id is not null and p_term_id <> v_section.term_id then raise exception 'section_term_mismatch'; end if;
  if p_programme_id is not null and p_programme_id <> v_section.programme_id then raise exception 'section_programme_mismatch'; end if;
  if p_cohort_id is not null and p_cohort_id <> v_section.cohort_id then raise exception 'section_cohort_mismatch'; end if;
  v_dept := v_section.department_id;
  if v_dept is null then raise exception 'section_department_missing'; end if;
  if not v_admin and (v_hod_dept is null or v_hod_dept <> v_dept) then raise exception 'not_authorized'; end if;
  if v_identifier is null then raise exception 'registration_number_required'; end if;

  select d.institution_id into v_institution from public.departments d where d.id = v_dept;

  insert into public.student_profiles (id, display_name, registration_number, admission_cohort_id)
  values (p_user_id, v_name, upper(v_identifier), v_section.cohort_id);
  insert into public.section_enrollments (section_id, term_id, student_id, is_active)
  values (p_section_id, v_section.term_id, p_user_id, true);
  insert into public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
  values (p_user_id, 'student', v_institution, 'active', v_actor, now());
  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'provision_student', 'student_profile', p_user_id,
          jsonb_build_object('registration_number', upper(v_identifier), 'section_id', p_section_id));
  return jsonb_build_object('user_id', p_user_id, 'role', 'student', 'identifier', upper(v_identifier), 'section_id', p_section_id);
exception
  when unique_violation then
    raise exception 'identifier_or_identity_taken';
end;
$$;
revoke all on function public.admin_provision_identity(uuid, text, text, text, uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_provision_identity(uuid, text, text, text, uuid, uuid, uuid, uuid, uuid) to authenticated;

create or replace function public.admin_set_account_status(p_user_id uuid, p_status text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  if p_status is null or p_status not in ('active', 'suspended') then raise exception 'invalid_status'; end if;
  update public.user_roles ur
     set account_status = p_status, updated_at = now()
   where ur.user_id = p_user_id;
  if not found then raise exception 'account_not_found'; end if;
  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'set_account_status', 'user_role', p_user_id, jsonb_build_object('account_status', p_status));
  return jsonb_build_object('user_id', p_user_id, 'account_status', p_status);
exception
  when raise_exception then
    if sqlerrm = 'final_admin_protected' then raise exception 'final_admin_protected'; end if;
    raise;
end;
$$;
revoke all on function public.admin_set_account_status(uuid, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;

create or replace function public.admin_assign_hod(p_department_id uuid, p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_faculty_dept uuid;
  v_assignment uuid;
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  if not exists (select 1 from public.departments d where d.id = p_department_id and d.is_active) then
    raise exception 'department_not_found';
  end if;
  select fp.department_id into v_faculty_dept from public.faculty_profiles fp where fp.id = p_user_id;
  if v_faculty_dept is null then raise exception 'faculty_profile_required'; end if;
  if v_faculty_dept <> p_department_id then raise exception 'faculty_not_in_department'; end if;
  if not exists (
    select 1 from public.user_roles ur
     where ur.user_id = p_user_id and ur.account_status = 'active' and ur.role in ('faculty', 'hod')
  ) then
    raise exception 'account_not_assignable';
  end if;

  update public.department_hod_assignments a
     set is_active = false
   where a.is_active and (a.department_id = p_department_id or a.hod_user_id = p_user_id);

  update public.user_roles ur
     set role = 'faculty', updated_at = now()
   where ur.role = 'hod'
     and ur.user_id <> p_user_id
     and exists (select 1 from public.faculty_profiles fp where fp.id = ur.user_id)
     and not exists (select 1 from public.department_hod_assignments a where a.hod_user_id = ur.user_id and a.is_active);

  insert into public.department_hod_assignments (department_id, hod_user_id, is_active, assigned_by, assigned_at)
  values (p_department_id, p_user_id, true, v_actor, now())
  returning id into v_assignment;

  update public.user_roles ur set role = 'hod', updated_at = now() where ur.user_id = p_user_id;

  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'assign_hod', 'department_hod_assignment', v_assignment,
          jsonb_build_object('department_id', p_department_id, 'user_id', p_user_id));
  return jsonb_build_object('assignment_id', v_assignment, 'department_id', p_department_id, 'hod_user_id', p_user_id);
end;
$$;
revoke all on function public.admin_assign_hod(uuid, uuid) from public, anon;
grant execute on function public.admin_assign_hod(uuid, uuid) to authenticated;

create or replace function public.admin_end_hod(p_assignment_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_user uuid;
  v_dept uuid;
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  update public.department_hod_assignments a
     set is_active = false
   where a.id = p_assignment_id and a.is_active
  returning a.hod_user_id, a.department_id into v_user, v_dept;
  if v_user is null then raise exception 'assignment_not_found'; end if;

  update public.user_roles ur
     set role = 'faculty', updated_at = now()
   where ur.user_id = v_user
     and ur.role = 'hod'
     and exists (select 1 from public.faculty_profiles fp where fp.id = v_user)
     and not exists (select 1 from public.department_hod_assignments a where a.hod_user_id = v_user and a.is_active);

  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'end_hod', 'department_hod_assignment', p_assignment_id,
          jsonb_build_object('department_id', v_dept, 'user_id', v_user));
  return jsonb_build_object('assignment_id', p_assignment_id, 'ended', true);
end;
$$;
revoke all on function public.admin_end_hod(uuid) from public, anon;
grant execute on function public.admin_end_hod(uuid) to authenticated;

create or replace function public.admin_update_student_enrolment(p_student_id uuid, p_section_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_hod_dept uuid := public.current_hod_department();
  v_section public.academic_sections;
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if not v_admin and v_hod_dept is null then raise exception 'not_authorized'; end if;
  select * into v_section from public.academic_sections s where s.id = p_section_id and s.is_active;
  if v_section.id is null then raise exception 'section_not_found'; end if;
  if not v_admin then
    if v_section.department_id <> v_hod_dept then raise exception 'not_authorized'; end if;
    if not public.student_in_department(p_student_id, v_hod_dept) then raise exception 'not_authorized'; end if;
  end if;
  if not exists (select 1 from public.student_profiles sp where sp.id = p_student_id)
     or not exists (select 1 from public.user_roles ur where ur.user_id = p_student_id and ur.role = 'student') then
    raise exception 'student_not_found';
  end if;

  if v_section.cohort_id is not null then
    update public.student_profiles sp
       set admission_cohort_id = v_section.cohort_id, updated_at = now()
     where sp.id = p_student_id;
  end if;
  update public.section_enrollments e
     set is_active = false
   where e.student_id = p_student_id and e.term_id = v_section.term_id and e.is_active;
  insert into public.section_enrollments (section_id, term_id, student_id, is_active)
  values (p_section_id, v_section.term_id, p_student_id, true)
  on conflict (section_id, student_id) do update set is_active = true, term_id = excluded.term_id;

  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'update_student_enrolment', 'student_profile', p_student_id,
          jsonb_build_object('section_id', p_section_id, 'term_id', v_section.term_id));
  return jsonb_build_object('student_id', p_student_id, 'section_id', p_section_id, 'term_id', v_section.term_id);
end;
$$;
revoke all on function public.admin_update_student_enrolment(uuid, uuid) from public, anon;
grant execute on function public.admin_update_student_enrolment(uuid, uuid) to authenticated;

create or replace function public.admin_change_faculty_department(p_user_id uuid, p_department_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_dept public.departments;
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  select * into v_dept from public.departments d where d.id = p_department_id and d.is_active;
  if v_dept.id is null then raise exception 'department_not_found'; end if;
  if not exists (select 1 from public.faculty_profiles fp where fp.id = p_user_id) then
    raise exception 'faculty_profile_required';
  end if;
  if exists (
    select 1 from public.department_hod_assignments a where a.hod_user_id = p_user_id and a.is_active
  ) then
    raise exception 'end_hod_assignment_first';
  end if;

  update public.faculty_profiles fp
     set department_id = v_dept.id, department = v_dept.code, institution_id = v_dept.institution_id, updated_at = now()
   where fp.id = p_user_id;
  update public.user_roles ur
     set institution_id = v_dept.institution_id, updated_at = now()
   where ur.user_id = p_user_id;

  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, 'change_faculty_department', 'faculty_profile', p_user_id,
          jsonb_build_object('department_id', v_dept.id));
  return jsonb_build_object('user_id', p_user_id, 'department_id', v_dept.id);
end;
$$;
revoke all on function public.admin_change_faculty_department(uuid, uuid) from public, anon;
grant execute on function public.admin_change_faculty_department(uuid, uuid) to authenticated;

-- Function execution hygiene: internal/trigger helpers are never callable by clients.
revoke all on function public.protect_final_active_admin() from public, anon, authenticated;
revoke all on function public.teaches_section(uuid) from public, anon;
revoke all on function public.teaches_student(uuid) from public, anon;
revoke all on function public.section_in_department(uuid, uuid) from public, anon;
revoke all on function public.student_in_department(uuid, uuid) from public, anon;
revoke all on function public.hod_can_see_account(uuid) from public, anon;
revoke all on function public.current_hod_department() from public, anon;
revoke all on function public.current_faculty_department() from public, anon;

-- RLS policies and RPC bodies evaluate these helpers as the signed-in role.
grant execute on function public.teaches_section(uuid) to authenticated;
grant execute on function public.teaches_student(uuid) to authenticated;
grant execute on function public.section_in_department(uuid, uuid) to authenticated;
grant execute on function public.student_in_department(uuid, uuid) to authenticated;
grant execute on function public.hod_can_see_account(uuid) to authenticated;
grant execute on function public.current_hod_department() to authenticated;
grant execute on function public.current_faculty_department() to authenticated;

commit;
