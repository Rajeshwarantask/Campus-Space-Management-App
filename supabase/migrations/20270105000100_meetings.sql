begin;
create table public.campus_meetings (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id),
  organizer uuid not null references auth.users(id) on delete cascade,
  participants uuid[] not null check (cardinality(participants)>0),
  title text not null check (length(btrim(title)) between 1 and 120),
  location text not null check (length(location)<=200),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at>starts_at),
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index campus_meeting_dates on public.campus_meetings(ends_at) where cancelled_at is null;
alter table public.campus_meetings enable row level security;
revoke all on public.campus_meetings from public, anon, authenticated;

-- Internal directory. No client can enumerate it or read email addresses.
create function public.meeting_candidates()
returns table(person uuid, label text, identifier text, email text)
language sql stable security definer set search_path='' as $$
  select r.user_id, coalesce(f.display_name,s.display_name)::text,
    (case when r.role='student' then s.registration_number else f.staff_identifier end)::text, u.email::text
  from public.user_roles me
  join public.user_roles r on r.institution_id=me.institution_id and r.user_id<>me.user_id
  join auth.users u on u.id=r.user_id
  left join public.faculty_profiles f on f.id=r.user_id and f.institution_id=r.institution_id
  left join public.student_profiles s on s.id=r.user_id
  left join public.department_hod_assignments h on h.hod_user_id=r.user_id and h.is_active
  where me.user_id=auth.uid() and me.account_status='active' and r.account_status='active'
    and ((me.role='admin' and r.role='hod' and h.department_id=f.department_id)
      or (me.role='hod' and r.role='faculty' and h.hod_user_id is null and f.department_id=public.current_hod_department())
      or (me.role='faculty' and r.role='student' and s.id is not null
          and exists(select from public.faculty_profiles p where p.id=me.user_id and p.institution_id=me.institution_id)
          and not exists(select from public.department_hod_assignments a where a.hod_user_id=me.user_id and a.is_active)))
$$;
revoke all on function public.meeting_candidates() from public, anon, authenticated;

create function public.find_meeting_participant(p_key text)
returns table(person uuid,label text,identifier text)
language sql stable security definer set search_path='' as $$
  select c.person,c.label,c.identifier from public.meeting_candidates() c
  where length(btrim(p_key))>0 and lower(btrim(p_key)) in (lower(c.email),lower(c.identifier))
$$;

create function public.schedule_meeting(p_title text,p_location text,p_start timestamptz,p_end timestamptz,p_people uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not isfinite(p_start) or not isfinite(p_end) or p_start<=now() or p_start>=p_end then
    raise exception 'Invalid meeting time';
  end if;
  if coalesce(cardinality(p_people),0)=0 or array_ndims(p_people)<>1 or
    (select count(distinct person) from public.meeting_candidates() where person=any(p_people))<>cardinality(p_people)
  then raise exception 'Invalid participants'; end if;
  insert into public.campus_meetings(institution_id,organizer,participants,title,location,starts_at,ends_at)
    values ((select institution_id from public.user_roles where user_id=auth.uid()),auth.uid(),
      p_people,btrim(p_title),btrim(p_location),p_start,p_end) returning id into result;
  return result;
end $$;

create function public.my_meetings()
returns table(id uuid,title text,location text,starts_at timestamptz,ends_at timestamptz,
  hosting boolean,host_name text,guests text[])
language sql stable security definer set search_path='' as $$
  select m.id,m.title,m.location,m.starts_at,m.ends_at,m.organizer=auth.uid(),
    coalesce(f.display_name,'Institution')::text,
    case when m.organizer=auth.uid() then array(
      select coalesce(fp.display_name,sp.display_name,'Unavailable')::text
      from unnest(m.participants) as p(uid)
      left join public.faculty_profiles fp on fp.id=p.uid
      left join public.student_profiles sp on sp.id=p.uid
    ) end
  from public.campus_meetings m
  join public.user_roles me on me.user_id=auth.uid() and me.institution_id=m.institution_id and me.account_status='active'
  left join public.faculty_profiles f on f.id=m.organizer
  where m.cancelled_at is null and (m.organizer=auth.uid() or auth.uid()=any(m.participants))
    and m.ends_at>=now()-interval '8 days'
  order by m.starts_at,m.id
$$;

create function public.cancel_meeting(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.campus_meetings m set cancelled_at=now()
    where m.id=p_id and m.organizer=auth.uid() and m.ends_at>now() and m.cancelled_at is null
      and exists(select from public.user_roles r where r.user_id=auth.uid() and r.account_status='active'
        and r.institution_id=m.institution_id and r.role in ('admin','hod','faculty'));
  if not found then raise exception 'Cannot cancel meeting'; end if;
end $$;

revoke all on function public.find_meeting_participant(text), public.schedule_meeting(text,text,timestamptz,timestamptz,uuid[]),
  public.my_meetings(), public.cancel_meeting(uuid) from public,anon;
grant execute on function public.find_meeting_participant(text), public.schedule_meeting(text,text,timestamptz,timestamptz,uuid[]),
  public.my_meetings(), public.cancel_meeting(uuid) to authenticated;
commit;
