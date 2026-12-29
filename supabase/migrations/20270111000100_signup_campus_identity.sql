begin;

create function public.signup_departments()
returns table (id uuid, code text, name text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.code, d.name
  from public.departments d
  join public.institutions i on i.id = d.institution_id
  where d.is_active and i.is_active
  order by d.name, d.id;
$$;

create function public.validate_signup_campus_id(p_department_id uuid, p_campus_id text)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  department_code text;
  claimed_code text;
  campus_id text := upper(regexp_replace(trim(p_campus_id), '[[:space:]-]+', '', 'g'));
begin
  select upper(regexp_replace(code, '[[:space:]-]+', '', 'g')) into department_code
  from public.signup_departments() where id = p_department_id;
  if department_code is null then return 'invalid_department'; end if;
  if campus_id is null or length(p_campus_id) > 64 then return 'invalid_campus_id'; end if;

  claimed_code := coalesce(
    substring(campus_id from '^(?:FAC|HOD)([A-Z]+)[0-9]{2,}$'),
    substring(campus_id from '^ST[0-9]{2}Y[0-9]+([A-Z]+)[0-9]{4,}$'),
    substring(upper(trim(p_campus_id)) from '^NSIT-[0-9]{4}-([A-Z]+)-[0-9]+$'),
    substring(upper(trim(p_campus_id)) from '^FAC-([A-Z]+)-HOD$')
  );
  if claimed_code is null then return 'invalid_campus_id'; end if;
  if claimed_code <> department_code then return 'department_mismatch'; end if;
  return 'ok';
end;
$$;

revoke all on function public.signup_departments(), public.validate_signup_campus_id(uuid, text) from public;
grant execute on function public.signup_departments(), public.validate_signup_campus_id(uuid, text) to anon, authenticated;

create table northstar_private.signup_identity_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  campus_id text not null,
  directory_email_matches boolean not null,
  submitted_at timestamptz not null default now()
);

create function northstar_private.record_signup_identity()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  claim jsonb := new.raw_user_meta_data -> 'campus_identity';
  selected_department_id uuid;
  campus_id text;
  compact_id text;
  validation text;
begin
  -- Accounts created through institutional provisioning do not submit a self-service claim.
  if claim is null then return new; end if;
  if coalesce(claim ->> 'department_id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'invalid_department';
  end if;
  selected_department_id := (claim ->> 'department_id')::uuid;
  campus_id := upper(trim(claim ->> 'campus_id'));
  validation := public.validate_signup_campus_id(selected_department_id, campus_id);
  if validation <> 'ok' then raise exception '%', validation; end if;
  compact_id := regexp_replace(campus_id, '[[:space:]-]+', '', 'g');

  -- Keep directory matching private. An email match at signup is not proof of ownership
  -- and this request never creates or modifies institutional permissions.
  insert into northstar_private.signup_identity_requests
    (user_id, department_id, campus_id, directory_email_matches)
  values (new.id, selected_department_id, campus_id, exists (
    select 1
    from public.faculty_profiles f
    join auth.users u on u.id = f.id
    where f.department_id = selected_department_id
      and regexp_replace(upper(f.staff_identifier), '[[:space:]-]+', '', 'g') = compact_id
      and lower(u.email) = lower(new.email)
    union all
    select 1
    from public.student_profiles s
    join auth.users u on u.id = s.id
    join public.section_enrollments e on e.student_id = s.id and e.is_active
    join public.academic_sections a on a.id = e.section_id
    where a.department_id = selected_department_id
      and regexp_replace(upper(s.registration_number), '[[:space:]-]+', '', 'g') = compact_id
      and lower(u.email) = lower(new.email)
  ));
  return new;
end;
$$;

revoke all on function northstar_private.record_signup_identity() from public, anon, authenticated;

create trigger record_signup_identity after insert on auth.users
for each row execute function northstar_private.record_signup_identity();

commit;
