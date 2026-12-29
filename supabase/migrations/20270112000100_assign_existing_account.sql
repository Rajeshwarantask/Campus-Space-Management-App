begin;

create function northstar_private.create_institutional_identity(
  p_existing_account boolean,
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
  v_identifier text;
  v_name text := nullif(btrim(coalesce(p_display_name, '')), '');
  v_section public.academic_sections;
  v_dept uuid := p_department_id;
  v_institution uuid;
  v_faculty_dept uuid := public.current_faculty_department();
begin
  if v_actor is null then raise exception 'not_authenticated'; end if;
  if p_role is null or p_role not in ('student', 'faculty') then raise exception 'invalid_role'; end if;
  if p_existing_account and not (
    v_admin or coalesce(v_hod_dept = p_department_id, false)
      or (p_role = 'student' and coalesce(v_faculty_dept = p_department_id, false))
  ) then raise exception 'not_authorized'; end if;
  if v_name is null then raise exception 'display_name_required'; end if;
  perform 1 from auth.users u
    where u.id = p_user_id and (not p_existing_account or u.email_confirmed_at is not null)
    for update;
  if not found then raise exception 'account_not_found'; end if;
  if exists (select 1 from public.user_roles ur where ur.user_id = p_user_id)
     or exists (select 1 from public.faculty_profiles fp where fp.id = p_user_id)
     or exists (select 1 from public.student_profiles sp where sp.id = p_user_id) then
    raise exception 'identity_already_exists';
  end if;

  if p_role = 'faculty' then
    if not v_admin and not (p_existing_account and coalesce(v_hod_dept = v_dept, false)) then
      raise exception 'not_authorized';
    end if;
    select d.institution_id into v_institution
      from public.departments d where d.id = v_dept and d.is_active;
    if v_institution is null then raise exception 'department_required'; end if;

    insert into public.faculty_profiles (id, display_name, staff_identifier, department_id, institution_id)
    values (p_user_id, v_name, v_identifier, v_dept, v_institution) returning staff_identifier into v_identifier;
    insert into public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
    values (p_user_id, 'faculty', v_institution, 'active', v_actor, now());
    insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
    values (v_actor, case when p_existing_account then 'assign_faculty' else 'provision_faculty' end, 'faculty_profile', p_user_id,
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
  if p_existing_account and p_department_id is distinct from v_dept then
    raise exception 'section_department_mismatch';
  end if;
  if not v_admin and not coalesce(v_hod_dept = v_dept, false)
    and not (p_existing_account and coalesce(v_faculty_dept = v_dept, false)) then
    raise exception 'not_authorized';
  end if;

  select d.institution_id into v_institution from public.departments d where d.id = v_dept and d.is_active;
  if v_institution is null then raise exception 'department_required'; end if;

  insert into public.student_profiles (id, display_name, registration_number, admission_cohort_id)
  values (p_user_id, v_name, upper(v_identifier), v_section.cohort_id);
  insert into public.section_enrollments (section_id, term_id, student_id, is_active)
  values (p_section_id, v_section.term_id, p_user_id, true);
  select registration_number into v_identifier from public.student_profiles where id=p_user_id;
  if v_identifier is null then raise exception 'missing_admission_year_or_study_year'; end if;
  insert into public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
  values (p_user_id, 'student', v_institution, 'active', v_actor, now());
  insert into public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  values (v_actor, case when p_existing_account then 'assign_student' else 'provision_student' end, 'student_profile', p_user_id,
          jsonb_build_object('registration_number', upper(v_identifier), 'section_id', p_section_id));
  return jsonb_build_object('user_id', p_user_id, 'role', 'student', 'identifier', upper(v_identifier), 'section_id', p_section_id);
exception
  when unique_violation then
    raise exception 'identifier_or_identity_taken';
end;
$$;
revoke all on function northstar_private.create_institutional_identity(boolean, uuid, text, text, text, uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.admin_provision_identity(
  p_user_id uuid, p_role text, p_display_name text, p_identifier text default null,
  p_department_id uuid default null, p_programme_id uuid default null, p_cohort_id uuid default null,
  p_section_id uuid default null, p_term_id uuid default null
)
returns jsonb language sql security definer set search_path = '' as $$
  select northstar_private.create_institutional_identity(false, p_user_id, p_role, p_display_name,
    p_identifier, p_department_id, p_programme_id, p_cohort_id, p_section_id, p_term_id);
$$;

create function public.find_unassigned_account(p_lookup text)
returns table (id uuid, email text, campus_id text)
language plpgsql stable security definer set search_path = '' as $$
declare
  lookup text := lower(trim(p_lookup));
begin
  if not (public.is_admin() or public.current_hod_department() is not null
    or public.current_faculty_department() is not null) then raise exception 'not_authorized'; end if;

  if lookup is null or length(lookup) not between 4 and 320 then return; end if;
  return query
    select u.id, u.email::text, r.campus_id from auth.users u
    left join northstar_private.signup_identity_requests r on r.user_id = u.id
    where u.id <> auth.uid() and u.email_confirmed_at is not null
      and (lower(u.email) = lookup or u.id::text = lookup)
      and not exists (select 1 from public.user_roles ur where ur.user_id = u.id)
      and not exists (select 1 from public.faculty_profiles f where f.id = u.id)
      and not exists (select 1 from public.student_profiles s where s.id = u.id)
    limit 2;
end;
$$;

create function public.assign_existing_account(
  p_user_id uuid, p_role text, p_display_name text, p_department_id uuid, p_section_id uuid default null
)
returns jsonb language sql security definer set search_path = '' as $$
  select northstar_private.create_institutional_identity(true, p_user_id, p_role, p_display_name,
    null, p_department_id, null, null, p_section_id, null);
$$;

revoke all on function public.find_unassigned_account(text),
  public.assign_existing_account(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.find_unassigned_account(text),
  public.assign_existing_account(uuid, text, text, uuid, uuid) to authenticated;

commit;
