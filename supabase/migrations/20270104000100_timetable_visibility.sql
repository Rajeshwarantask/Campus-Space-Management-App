begin;
-- Only admins need direct table access. Room availability still needs every
-- occupied interval, so redact protected fields in the owner-run read view.
alter table public.timetable_entries enable row level security;
drop policy if exists timetable_entries_authenticated_read on public.timetable_entries;
create policy timetable_raw_admin_only on public.timetable_entries as restrictive
for select to authenticated using (public.is_admin());

create or replace view public.timetable_schedule
with (security_invoker=false, security_barrier=true) as
with viewer as materialized (
  select auth.uid() uid, public.current_role() viewer_role, public.current_hod_department() dept
), scoped as (
  select t.*,
    (v.viewer_role <> 'student' or exists (
      select 1 from public.section_enrollments e
      join public.academic_sections a on a.id=e.section_id and a.term_id=e.term_id and a.is_active
      join public.student_profiles sp on sp.id=e.student_id
      where e.student_id=v.uid and e.is_active and e.term_id=t.term_id and e.section_id=t.section_id
    )) as class_visible,
    (v.viewer_role='admin' or (v.viewer_role in ('faculty','hod') and t.faculty_id=v.uid)
      or (v.viewer_role='hod' and exists (
        select 1 from public.faculty_profiles f where f.id=t.faculty_id and f.department_id=v.dept
          and not exists (select 1 from public.department_hod_assignments h
                          where h.hod_user_id=f.id and h.is_active)
      ))) as teacher_visible
  from public.timetable_entries t cross join viewer v
  where v.uid is not null and v.viewer_role in ('student','faculty','hod','admin')
    and (v.viewer_role='admin' or t.is_active)
)
select t.id,t.term_id,case when class_visible then t.section_id end as section_id,
  t.day_of_week,p.period_number as period,p.display_name as period_name,
  t.academic_period_id,p.starts_at,p.ends_at,
  case when class_visible then t.subject_id end as subject_id,
  case when class_visible then s.code end as subject_code,
  case when class_visible then s.name end as subject,
  case when teacher_visible then t.faculty_id end as faculty_id,
  t.room_id,r.code as room_code,r.name as room_name,t.is_active,
  case when class_visible then t.created_at end as created_at
from scoped t
join public.academic_periods p on p.id=t.academic_period_id
join public.academic_subjects s on s.id=t.subject_id
join public.rooms r on r.id=t.room_id;
revoke all on public.timetable_schedule from public,anon;
grant select on public.timetable_schedule to authenticated;
commit;
