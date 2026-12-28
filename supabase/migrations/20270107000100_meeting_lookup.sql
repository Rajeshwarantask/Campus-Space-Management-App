begin;
alter table public.campus_meetings add column description text not null default '' check (length(description)<=2000);

create function public.meeting_student_sections()
returns table(person uuid, section_id uuid, code text, year_of_study integer)
language sql stable security definer set search_path='' as $$
  select distinct c.person,s.id,s.code,s.year_of_study::integer
  from public.meeting_candidates() c
  join public.user_roles r on r.user_id=c.person and r.role='student'
  join public.section_enrollments e on e.student_id=c.person and e.is_active
  join public.academic_sections s on s.id=e.section_id and s.term_id=e.term_id and s.is_active
  join public.academic_terms t on t.id=e.term_id and t.status='active'
$$;
revoke all on function public.meeting_student_sections() from public, anon, authenticated;

create function public.meeting_lookup_sections()
returns table(section_id uuid, code text, year_of_study integer)
language sql stable security definer set search_path='' as $$
  select distinct s.section_id,s.code,s.year_of_study
  from public.meeting_student_sections() s order by s.year_of_study,s.code
$$;

create function public.meeting_lookup_departments()
returns table(department_id uuid, label text)
language sql stable security definer set search_path='' as $$
  select distinct d.id,d.name
  from public.meeting_candidates() c
  join public.user_roles r on r.user_id=c.person and r.role='hod'
  join public.department_hod_assignments h on h.hod_user_id=c.person and h.is_active
  join public.departments d on d.id=h.department_id and d.institution_id=r.institution_id
  where d.is_active order by d.name,d.id
$$;

create function public.search_meeting_participants(p_key text,p_year integer,p_section uuid,
  p_role text default null,p_department uuid default null)
returns table(person uuid,label text,identifier text,sections text[])
language sql stable security definer set search_path='' as $$
  with lookup as (select lower(btrim(p_key)) as key),
  sections as materialized (select * from public.meeting_student_sections())
  select c.person,c.label,c.identifier,array(
    select distinct s.code from sections s where s.person=c.person order by s.code)
  from public.meeting_candidates() c join public.user_roles r on r.user_id=c.person cross join lookup
  where (p_role is null or r.role=p_role)
    and (p_department is null or (r.role='hod' and exists (
      select from public.department_hod_assignments h
      join public.departments d on d.id=h.department_id and d.institution_id=r.institution_id and d.is_active
      where h.hod_user_id=c.person and h.is_active and h.department_id=p_department
    )))
    and length(lookup.key)<=320
    and ((lookup.key='' and p_role='hod' and p_department is not null) or (lookup.key<>'' and (position(lookup.key in lower(c.label))>0 or lookup.key in (lower(c.email),lower(c.identifier)))))
    and ((p_year is null and p_section is null) or exists (
      select from sections s where s.person=c.person
        and (p_year is null or s.year_of_study=p_year)
        and (p_section is null or s.section_id=p_section)
    ))
  order by (lookup.key in (lower(c.email),lower(c.identifier))) desc nulls last,c.label,c.person
  limit 31
$$;

create function public.schedule_meeting(p_title text,p_location text,p_start timestamptz,p_end timestamptz,
  p_people uuid[],p_description text)
returns uuid language plpgsql security definer set search_path='' as $$
declare meeting_id uuid;
begin
  meeting_id := public.schedule_meeting(p_title,p_location,p_start,p_end,p_people);
  update public.campus_meetings set description=btrim(coalesce(p_description,'')) where id=meeting_id;
  return meeting_id;
end $$;

create function public.list_meetings(p_history boolean)
returns table(id uuid,title text,location text,starts_at timestamptz,ends_at timestamptz,
  hosting boolean,host_name text,guests text[],description text,cancelled boolean)
language sql stable security definer set search_path='' as $$
  select m.id,m.title,m.location,m.starts_at,m.ends_at,m.organizer=auth.uid(),
    coalesce(f.display_name,'Institution')::text,
    case when m.organizer=auth.uid() then array(
      select coalesce(fp.display_name,sp.display_name,'Unavailable')::text
      from unnest(m.participants) as p(uid)
      left join public.faculty_profiles fp on fp.id=p.uid
      left join public.student_profiles sp on sp.id=p.uid
    ) end,m.description,m.cancelled_at is not null
  from public.campus_meetings m
  join public.user_roles me on me.user_id=auth.uid() and me.institution_id=m.institution_id and me.account_status='active'
  left join public.faculty_profiles f on f.id=m.organizer
  where (m.organizer=auth.uid() or auth.uid()=any(m.participants))
    and case when p_history then m.cancelled_at is not null or m.ends_at<=now()
      else m.cancelled_at is null and m.ends_at>=now()-interval '8 days' end
  order by case when p_history then m.starts_at end desc, m.starts_at,m.id
$$;


revoke all on function public.meeting_lookup_sections(),public.meeting_lookup_departments(),
  public.search_meeting_participants(text,integer,uuid,text,uuid),
  public.schedule_meeting(text,text,timestamptz,timestamptz,uuid[],text),public.list_meetings(boolean) from public,anon;
grant execute on function public.meeting_lookup_sections(),public.meeting_lookup_departments(),
  public.search_meeting_participants(text,integer,uuid,text,uuid),
  public.schedule_meeting(text,text,timestamptz,timestamptz,uuid[],text),public.list_meetings(boolean) to authenticated;
commit;
