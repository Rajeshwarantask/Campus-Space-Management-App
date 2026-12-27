-- Run once, as the database owner. Back up first. UUIDs and Auth records stay intact.
begin;
create schema if not exists northstar_private;
revoke all on schema northstar_private from public, anon, authenticated;
create table northstar_private.directory_numbers (
  scope text not null, person uuid not null, serial integer not null, original text,
  primary key(scope,person), unique(scope,serial)
);

-- Reserve numbers across promotions and HOD rotations, including simultaneous inserts.
create function northstar_private.allocate(k text, uid uuid, prior text, width integer)
returns text language plpgsql set search_path='' as $$
declare n integer; candidate integer;
begin
  if substring(prior from '([0-9]+)$')::numeric between 1 and 999999 then
    candidate := substring(prior from '([0-9]+)$')::integer;
  end if;
  loop
    select serial into n from northstar_private.directory_numbers where scope=k and person=uid;
    exit when found;
    if candidate is null then
      select coalesce(max(serial),0)+1 into candidate from northstar_private.directory_numbers where scope=k;
    end if;
    insert into northstar_private.directory_numbers values(k,uid,candidate,prior)
      on conflict do nothing returning serial into n;
    exit when found;
    candidate := null;
  end loop;
  return lpad(n::text,greatest(width,length(n::text)),'0');
end $$;

create function northstar_private.format_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare dept text; batch text; yr integer; prior text; prefix text;
begin
  if tg_table_name='faculty_profiles' then
    select upper(trim(code)) into dept from public.departments where id=new.department_id;
    if dept is null then return new; end if;
    prefix := case when exists(select from public.department_hod_assignments
      where hod_user_id=new.id and is_active) then 'HOD ' else 'FAC ' end;
    prior := case when tg_op='UPDATE' then old.staff_identifier else new.staff_identifier end;
    new.staff_identifier := prefix || dept || ' ' ||
      northstar_private.allocate('F:'||dept,new.id,prior,2);
  else
    prior := case when tg_op='UPDATE' then old.registration_number else new.registration_number end;
    select upper(trim(d.code)), s.year_of_study,
      coalesce(to_char(y.starts_on,'YY'),right(substring(c.label from '(19[0-9]{2}|20[0-9]{2})'),2),
        substring(prior from '^ST([0-9]{2})Y'),substring(prior from '-[12][90]([0-9]{2})-'))
      into dept,yr,batch
    from public.section_enrollments e
    join public.academic_sections s on s.id=e.section_id
    join public.academic_terms t on t.id=e.term_id
    join public.departments d on d.id=s.department_id
    left join public.admission_cohorts c on c.id=coalesce(new.admission_cohort_id,s.cohort_id)
    left join public.academic_years y on y.id=c.admission_academic_year_id
    where e.student_id=new.id and e.is_active
    order by (t.status='active') desc, t.starts_on desc, s.id limit 1;
    if dept is null or yr is null or batch is null then return new; end if;
    new.registration_number := 'ST'||batch||'Y'||yr||dept||
      northstar_private.allocate('S:'||batch||':'||dept,new.id,prior,4);
  end if;
  return new;
end $$;

create trigger format_staff before insert or update of department_id,staff_identifier
on public.faculty_profiles for each row execute function northstar_private.format_identity();
create trigger format_student before insert or update of admission_cohort_id,registration_number
on public.student_profiles for each row execute function northstar_private.format_identity();

create function northstar_private.refresh_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='department_hod_assignments' then
    update public.faculty_profiles set staff_identifier=staff_identifier
      where id in (old.hod_user_id,new.hod_user_id);
  elsif tg_table_name='section_enrollments' then
    update public.student_profiles set registration_number=registration_number
      where id in (old.student_id,new.student_id);
  elsif tg_table_name='academic_sections' then
    update public.student_profiles set registration_number=registration_number
      where id in (select student_id from public.section_enrollments where section_id=new.id and is_active);
  else
    update public.student_profiles set registration_number=registration_number
      where id in (select student_id from public.section_enrollments where term_id=new.id and is_active);
  end if;
  return null;
end $$;
create trigger sync_head after insert or update or delete on public.department_hod_assignments
for each row execute function northstar_private.refresh_identity();
create trigger sync_enrolment after insert or update or delete on public.section_enrollments
for each row execute function northstar_private.refresh_identity();
create trigger sync_section after update of year_of_study,department_id,cohort_id on public.academic_sections
for each row execute function northstar_private.refresh_identity();
create trigger sync_term after update of status on public.academic_terms
for each row execute function northstar_private.refresh_identity();

-- Give numbered records priority over legacy names such as FAC-IT-HOD.
do $$
declare r record;
begin
  for r in select id from public.faculty_profiles order by (staff_identifier ~ '[0-9]$') desc nulls last,id loop
    update public.faculty_profiles set staff_identifier=staff_identifier where id=r.id;
  end loop;
  for r in select id from public.student_profiles order by (registration_number ~ '[0-9]$') desc nulls last,id loop
    update public.student_profiles set registration_number=registration_number where id=r.id;
  end loop;
end $$;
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
  v_identifier text;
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

    insert into public.faculty_profiles (id, display_name, staff_identifier, department, department_id, institution_id)
    values (p_user_id, v_name, v_identifier, v_department_code, v_dept, v_institution) returning staff_identifier into v_identifier;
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

  select d.institution_id into v_institution from public.departments d where d.id = v_dept;

  insert into public.student_profiles (id, display_name, registration_number, admission_cohort_id)
  values (p_user_id, v_name, upper(v_identifier), v_section.cohort_id);
  insert into public.section_enrollments (section_id, term_id, student_id, is_active)
  values (p_section_id, v_section.term_id, p_user_id, true);
  select registration_number into v_identifier from public.student_profiles where id=p_user_id;
  if v_identifier is null then raise exception 'missing_admission_year_or_study_year'; end if;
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
commit;

-- Review any profiles missing academic links before rollout.
select 'student' as profile_type, count(*) as needs_review from public.student_profiles
 where coalesce(registration_number,'') !~ '^ST[0-9]{2}Y[0-9]+.+[0-9]{4}$'
union all
select 'staff',count(*) from public.faculty_profiles
 where coalesce(staff_identifier,'') !~ '^(FAC|HOD) .+ [0-9]{2,}$';
