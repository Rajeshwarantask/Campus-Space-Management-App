begin;

create or replace function public.current_faculty_department()
returns uuid language sql stable security definer set search_path='' as $$
  select d.id from public.faculty_profiles f
  join public.user_roles ur on ur.user_id=f.id and ur.institution_id=f.institution_id
  join public.departments d on d.id=f.department_id and d.institution_id=ur.institution_id
  where f.id=auth.uid() and ur.role='faculty' and ur.account_status='active' and d.is_active
    and not exists(select from public.department_hod_assignments h where h.hod_user_id=f.id and h.is_active)
$$;

create or replace function public.can_book()
returns boolean language sql stable security definer set search_path='' as $$
  select case public.current_role()
    when 'admin' then true
    when 'hod' then public.current_hod_department() is not null
    when 'faculty' then public.current_faculty_department() is not null
    else false end
$$;

-- Unassigned rooms are shared campus resources.
create function public.can_use_room_department(p_department uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select case public.current_role()
    when 'admin' then true
    when 'hod' then p_department is null or p_department=public.current_hod_department()
    when 'faculty' then p_department is null or p_department=public.current_faculty_department()
    when 'student' then p_department is null or public.student_in_department(auth.uid(),p_department)
    else false end
$$;
revoke all on function public.can_use_room_department(uuid) from public,anon;
grant execute on function public.can_use_room_department(uuid) to authenticated;

create policy rooms_department_scope on public.rooms as restrictive for select to authenticated
  using (public.can_use_room_department(department_id));

create or replace function public.enforce_booking_eligibility()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and (public.can_book() is not true or not exists (
    select 1 from public.rooms r where r.id=new.room_id
      and public.can_use_room_department(r.department_id)
  )) then raise exception 'booking_not_authorized'; end if;
  return new;
end;
$$;

create trigger booking_requests_department_guard before insert on public.booking_requests
for each row execute function public.enforce_booking_eligibility();

alter policy academic_sections_role_scope on public.academic_sections using (
  public.current_role()='admin'
  or (public.current_role()='faculty' and department_id=public.current_faculty_department())
  or (public.current_role()='hod' and department_id=public.current_hod_department())
  or (public.current_role()='student' and is_active and exists (
    select 1 from public.section_enrollments e
    where e.student_id=auth.uid() and e.is_active
      and e.section_id=academic_sections.id and e.term_id=academic_sections.term_id
  ))
);

create policy faculty_student_department_scope on public.student_profiles as restrictive for select to authenticated
  using (public.current_role()<>'faculty' or public.student_in_department(id,public.current_faculty_department()));

create policy faculty_enrolment_department_scope on public.section_enrollments as restrictive for select to authenticated
  using (public.current_role()<>'faculty' or public.section_in_department(section_id,public.current_faculty_department()));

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
          and public.student_in_department(s.id,public.current_faculty_department())
          and exists(select from public.faculty_profiles p where p.id=me.user_id and p.institution_id=me.institution_id)
          and not exists(select from public.department_hod_assignments a where a.hod_user_id=me.user_id and a.is_active)))
$$;
revoke all on function public.meeting_candidates() from public, anon, authenticated;

create or replace view public.timetable_schedule
with (security_invoker=false, security_barrier=true) as
with viewer as materialized (
  select auth.uid() uid, public.current_role() viewer_role, case when public.current_role()='faculty' then public.current_faculty_department()
    else public.current_hod_department() end dept
), scoped as (
  select t.*,
    ((v.viewer_role = 'admin')
      or (v.viewer_role in ('faculty','hod') and a.department_id=v.dept and a.is_active)
      or (v.viewer_role='student' and exists (
      select 1 from public.section_enrollments e
      join public.academic_sections a on a.id=e.section_id and a.term_id=e.term_id and a.is_active
      join public.student_profiles sp on sp.id=e.student_id
      where e.student_id=v.uid and e.is_active and e.term_id=t.term_id and e.section_id=t.section_id
    ))) as class_visible,
    (v.viewer_role='admin' or (v.viewer_role in ('faculty','hod') and t.faculty_id=v.uid)
      or (v.viewer_role='hod' and a.department_id=v.dept and a.is_active)
      or (v.viewer_role='hod' and exists (
        select 1 from public.faculty_profiles f where f.id=t.faculty_id and f.department_id=v.dept
          and not exists (select 1 from public.department_hod_assignments h
                          where h.hod_user_id=f.id and h.is_active)
      ))) as teacher_visible
  from public.timetable_entries t
  left join public.academic_sections a on a.id=t.section_id and a.term_id=t.term_id
  cross join viewer v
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
  case when class_visible then t.created_at end as created_at,
  case when teacher_visible and class_visible then f.display_name end as faculty_name
from scoped t
join public.academic_periods p on p.id=t.academic_period_id
join public.academic_subjects s on s.id=t.subject_id
join public.rooms r on r.id=t.room_id
left join public.faculty_profiles f on f.id=t.faculty_id
where class_visible or teacher_visible or public.can_use_room_department(r.department_id);
revoke all on public.timetable_schedule from public,anon;
grant select on public.timetable_schedule to authenticated;

create or replace function public.room_snapshot(p_starts_at timestamptz,p_ends_at timestamptz)
returns table(room_id uuid,availability_status text)
language plpgsql stable security definer set search_path='' as $$
declare
  zone_name text := (select timezone from public.booking_policies where id=true);
  s timestamp := p_starts_at at time zone zone_name;
  e timestamp := p_ends_at at time zone zone_name;
  span tstzrange := tstzrange(p_starts_at,p_ends_at,'[)');
  covered boolean;
begin
  if public.current_role() in ('student','faculty','hod','admin') is not true then raise exception 'not_authorized'; end if;
  if s is null or e is null or e<=s or e::date<>s::date then raise exception 'invalid_window'; end if;
  covered := public.calendar_complete(s::date);
  return query select r.id,case
    when not r.is_active or r.operational_status <> 'available' or exists (
      select from public.room_closures x where x.room_id=r.id and tstzrange(x.starts_at,x.ends_at,'[)') && span
    ) then 'closed'
    when public.class_conflict(r.id,s,e) or exists (
      select from public.bookings b where b.room_id=r.id and b.status in ('confirmed','checked_in')
        and tstzrange(b.starts_at,b.ends_at,'[)') && span
    ) then 'occupied'
    when exists (select from public.priority_allocations a where a.room_id=r.id and a.claimed_booking_id is null
      and now()<a.release_at and tstzrange(a.starts_at,a.ends_at,'[)') && span) then 'protected'
    when covered and r.is_active and r.operational_status='available' then 'available'
    else 'unknown' end from public.rooms r where public.can_use_room_department(r.department_id);
end;
$$;

CREATE OR REPLACE FUNCTION public.search_room_availability(
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_min_capacity integer DEFAULT 0,
  p_required_equipment text[] DEFAULT '{}'::text[],
  p_building text DEFAULT NULL,
  p_booking_type text DEFAULT 'normal'
)
RETURNS TABLE(room_id uuid, code text, name text, building text, floor integer, capacity integer,
  equipment text[], availability_status text, reason_code text, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_policy public.booking_policies;
  v_start_local timestamp;
  v_end_local timestamp;
  v_now_local timestamp;
  v_target_day date;
  v_role text := public.current_role();
BEGIN
  IF v_role IN ('student','faculty','hod','admin') IS NOT TRUE THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at THEN
    RAISE EXCEPTION 'invalid_window';
  END IF;

  SELECT * INTO v_policy FROM public.booking_policies WHERE id = true;
  v_start_local := p_starts_at AT TIME ZONE v_policy.timezone;
  v_end_local := p_ends_at AT TIME ZONE v_policy.timezone;
  v_now_local := now() AT TIME ZONE v_policy.timezone;
  v_target_day := v_start_local::date;

  IF v_start_local IS NULL OR v_start_local::date <> v_end_local::date THEN
    RAISE EXCEPTION 'invalid_window';
  END IF;
  IF p_starts_at < now() THEN
    RAISE EXCEPTION 'past_interval';
  END IF;
  IF p_ends_at > now() + make_interval(days => v_policy.normal_horizon_days) THEN
    RAISE EXCEPTION 'outside_horizon';
  END IF;
  IF p_ends_at - p_starts_at < make_interval(mins => v_policy.min_duration_minutes)
     OR p_ends_at - p_starts_at > make_interval(mins => v_policy.max_duration_minutes) THEN
    RAISE EXCEPTION 'invalid_duration';
  END IF;
  IF v_start_local::time < v_policy.academic_open_time
     OR v_end_local::time > v_policy.academic_close_time
     OR NOT (extract(isodow FROM v_start_local)::int = ANY (v_policy.operating_days)) THEN
    RAISE EXCEPTION 'outside_academic_hours';
  END IF;

  IF p_booking_type = 'priority' AND NOT (v_target_day = v_now_local::date + 1
     AND v_now_local::time >= time '09:00' AND v_now_local::time < time '16:00') THEN
    RAISE EXCEPTION 'priority_submission_closed';
  END IF;
  IF p_booking_type = 'priority' AND NOT (v_role = ANY (v_policy.eligible_roles) OR v_role = 'admin') THEN
    RAISE EXCEPTION 'priority_not_eligible';
  END IF;

  IF NOT public.calendar_complete(v_target_day) THEN
    RAISE EXCEPTION 'incomplete_timetable';
  END IF;
  RETURN QUERY
  SELECT r.id, r.code, r.name, r.building, r.floor, r.capacity, r.equipment,
         'available'::text, 'available'::text, 'Room is available for the full requested block.'::text
    FROM public.rooms r
   WHERE public.can_use_room_department(r.department_id)
     AND r.is_active
     AND r.operational_status = 'available'
     AND (p_building IS NULL OR r.building = p_building)
     AND r.capacity >= greatest(coalesce(p_min_capacity, 0), 0)
     AND (coalesce(array_length(p_required_equipment, 1), 0) = 0 OR r.equipment @> p_required_equipment)
     AND NOT EXISTS (
       SELECT 1 FROM public.room_closures c
        WHERE c.room_id = r.id
          AND tstzrange(c.starts_at, c.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.bookings b
        WHERE b.room_id = r.id AND b.status IN ('confirmed', 'checked_in')
          AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     )
     AND NOT public.class_conflict(r.id, v_start_local, v_end_local)
     AND (p_booking_type = 'priority' OR NOT EXISTS (
       SELECT 1 FROM public.priority_allocations pa
        WHERE pa.room_id = r.id AND pa.claimed_booking_id IS NULL AND now() < pa.release_at
          AND tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     ))
     AND (p_booking_type <> 'priority' OR EXISTS (
       SELECT 1 FROM public.priority_allocations pa
        WHERE pa.room_id = r.id AND pa.claimed_booking_id IS NULL
          AND now() BETWEEN pa.release_at AND pa.starts_at
          AND (pa.eligible_role = v_role OR v_role = 'admin')
          AND tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     ))
   ORDER BY r.capacity, r.code;
END;
$function$;

commit;
