begin;
create or replace function public.meeting_candidates()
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
      or (r.role='faculty' and f.id is not null and h.hod_user_id is null
          and (me.role='admin' or (me.role='hod' and f.department_id=public.current_hod_department())))
      or (r.role='student' and s.id is not null and (me.role='admin' or
          (me.role='hod' and public.student_in_department(s.id,public.current_hod_department()))))
      or (me.role='faculty' and r.role='student' and s.id is not null
          and exists(select from public.faculty_profiles p where p.id=me.user_id and p.institution_id=me.institution_id)
          and not exists(select from public.department_hod_assignments a where a.hod_user_id=me.user_id and a.is_active)))
$$;
revoke all on function public.meeting_candidates() from public, anon, authenticated;

commit;
