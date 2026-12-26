begin;

alter table public.rooms add column department_id uuid references public.departments(id);
create index rooms_department_idx on public.rooms(department_id);

-- Additional restrictive policy preserves existing permissive owner checks.
create policy requests_pending_only on public.booking_requests as restrictive
for insert to authenticated with check (
  status='pending' and user_id=auth.uid() and public.can_book()
  and decided_by is null and decided_at is null and decision_reason is null
);

create function public.guard_room_assignment() returns trigger language plpgsql set search_path='' as $$
begin
  if auth.uid() is not null and public.is_admin() is not true and
    (case when tg_op='INSERT' then new.department_id is not null
          else new.department_id is distinct from old.department_id end)
  then raise exception 'not_authorized'; end if;
  return new;
end;
$$;
create trigger guard_room_assignment before insert or update of department_id on public.rooms
for each row execute function public.guard_room_assignment();

create table public.personal_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('note','reminder','profile')),
  body text not null check (length(trim(body)) between 1 and 4000),
  due_at timestamptz,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind='reminder') = (due_at is not null)),
  check (kind='reminder' or not done)
);
create unique index one_personal_profile on public.personal_items(owner_id) where kind='profile';
create index personal_items_owner on public.personal_items(owner_id,kind,due_at);
alter table public.personal_items enable row level security;
revoke all on public.personal_items from public,anon,authenticated;
grant select,delete,insert(kind,body,due_at),update(body,due_at,done) on public.personal_items to authenticated;
create policy personal_owner on public.personal_items for all to authenticated
using (owner_id=auth.uid() and public.current_role() in ('student','faculty','hod','admin'))
with check (owner_id=auth.uid() and public.current_role() in ('student','faculty','hod','admin'));

-- Keep the denormalized conflict interval aligned with the schedule view.
create function public.sync_period_times() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.timetable_entries set starts_at=new.starts_at, ends_at=new.ends_at
  where academic_period_id=new.id;
  return new;
end;
$$;
create trigger sync_period_times after update of starts_at,ends_at on public.academic_periods
for each row when (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at)
execute function public.sync_period_times();

-- All overlapping terms count, including concurrent programmes.
create function public.class_conflict(space uuid, local_start timestamp, local_end timestamp)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.timetable_entries t
    join public.academic_terms a on a.id=t.term_id
    join public.academic_periods p on p.id=t.academic_period_id
    where t.room_id=space and t.is_active and local_start::date between a.starts_on and a.ends_on
      and t.day_of_week=extract(isodow from local_start)::int
      and p.starts_at<local_end::time and p.ends_at>local_start::time
  )
$$;
revoke all on function public.class_conflict(uuid,timestamp,timestamp) from public,anon,authenticated;

create function public.calendar_complete(day_key date)
returns boolean language sql stable set search_path='' as $$
  select coalesce(bool_and(coalesce(c.status in ('complete','published'),false)),false)
    from public.academic_terms a left join public.timetable_completeness c
    on c.term_id=a.id and c.scope_type='institution' where day_key between a.starts_on and a.ends_on;
$$;
revoke all on function public.calendar_complete(date) from public,anon,authenticated;

-- Discovery accepts current and short intervals independently of booking submission rules.
-- Return only room state, never other users' booking details.
create function public.room_snapshot(p_starts_at timestamptz,p_ends_at timestamptz)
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
    else 'unknown' end from public.rooms r;
end;
$$;
revoke all on function public.room_snapshot(timestamptz,timestamptz) from public,anon;
grant execute on function public.room_snapshot(timestamptz,timestamptz) to authenticated;

create function public.department_week(p_start date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  dept uuid := public.current_hod_department();
  tz text := (select timezone from public.booking_policies where id=true);
begin
  if dept is null or public.current_role() is distinct from 'hod' then raise exception 'not_authorized'; end if;
  if p_start is null or tz is null then raise exception 'missing_calendar'; end if;
  return (select jsonb_build_object('department',dept,'slots',(
    select coalesce(jsonb_agg(jsonb_build_object('day',d,'period',p.period_number,'term',a.id,
      'start',p.starts_at,'end',p.ends_at,'room',r.id,'status',snap.availability_status)), '[]'::jsonb)
    from (select p_start+i as d from generate_series(0,6) i) days
    join public.academic_terms a on d between a.starts_on and a.ends_on
    join public.academic_periods p on p.term_id=a.id and p.is_active
    cross join lateral public.room_snapshot((d+p.starts_at) at time zone tz,(d+p.ends_at) at time zone tz) snap
    join public.rooms r on r.id=snap.room_id and r.department_id=dept
  ),'events',(
    select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'room',r.code,'title',b.title,'purpose',b.purpose,
      'start',b.starts_at,'end',b.ends_at,'created',b.created_at) order by b.starts_at),'[]'::jsonb)
    from public.bookings b join public.faculty_profiles f on f.id=b.user_id
    join public.rooms r on r.id=b.room_id
    where f.department_id=dept and b.status in ('confirmed','checked_in')
      and b.starts_at < ((p_start+7)::timestamp at time zone tz) and b.ends_at > (p_start::timestamp at time zone tz)
  )));
end;
$$;
revoke all on function public.department_week(date) from public,anon;
grant execute on function public.department_week(date) to authenticated;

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
   WHERE r.is_active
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
  if public.can_book() is not true then
    raise exception 'booking_not_authorized';
  end if;
  if p_ends_at <= p_starts_at or p_starts_at < now() then
    raise exception 'invalid_window';
  end if;

  select * into v_policy from public.booking_policies where id = true;
  v_local_start := p_starts_at at time zone v_policy.timezone;
  v_local_end := p_ends_at at time zone v_policy.timezone;
  v_now_local := now() at time zone v_policy.timezone;

  if v_local_start is null or v_local_end is null or v_local_start::date <> v_local_end::date then
    raise exception 'invalid_window';
  end if;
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

  if p_booking_type is null or p_booking_type not in ('normal','priority') then
    raise exception 'invalid_booking_type';
  end if;
  if not public.calendar_complete(v_local_start::date) then
    raise exception 'incomplete_timetable';
  end if;
  perform 1 from public.rooms r
    where r.id=p_room_id and r.is_active and r.operational_status='available' for update;
  if not found then raise exception 'room_unavailable'; end if;

  if public.class_conflict(p_room_id, v_local_start, v_local_end) then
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

CREATE OR REPLACE FUNCTION public.approve_booking_request(
  p_request_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS public.booking_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.booking_requests;
  v_booking public.bookings;
  v_policy public.booking_policies;
  v_room public.rooms;
  v_local_start timestamp;
  v_local_end timestamp;
  v_code text;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'not_authorized';
  END IF;

  SELECT r.* INTO v_request
    FROM public.booking_requests AS r
   WHERE r.id = p_request_id
   FOR UPDATE;
  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'request_not_found';
  END IF;
  IF v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'request_already_decided';
  END IF;

  IF p_decision = 'rejected' THEN
    UPDATE public.booking_requests AS r
       SET status = 'rejected',
           decision_reason = nullif(pg_catalog.btrim(p_reason), ''),
           decided_by = auth.uid(),
           decided_at = pg_catalog.now()
     WHERE r.id = v_request.id
     RETURNING r.* INTO v_request;
    RETURN v_request;
  END IF;
  IF p_decision IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'invalid_decision';
  END IF;

  SELECT p.* INTO v_policy FROM public.booking_policies AS p WHERE p.id = true;
  v_local_start := v_request.starts_at AT TIME ZONE v_policy.timezone;
  v_local_end := v_request.ends_at AT TIME ZONE v_policy.timezone;
  IF v_local_start IS NULL OR v_local_end IS NULL OR v_local_start::date <> v_local_end::date OR v_request.ends_at <= v_request.starts_at OR v_request.starts_at < pg_catalog.now() THEN
    RAISE EXCEPTION 'invalid_window';
  END IF;

  IF NOT public.calendar_complete(v_local_start::date) THEN
    RAISE EXCEPTION 'incomplete_timetable';
  END IF;
  SELECT r.* INTO v_room
    FROM public.rooms AS r
   WHERE r.id = v_request.room_id
   FOR UPDATE;
  IF v_room.id IS NULL OR NOT v_room.is_active OR v_room.operational_status <> 'available' THEN
    RAISE EXCEPTION 'room_unavailable';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.room_closures AS c
     WHERE c.room_id = v_request.room_id
       AND pg_catalog.tstzrange(c.starts_at, c.ends_at, '[)') && pg_catalog.tstzrange(v_request.starts_at, v_request.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'room_closed';
  END IF;
  IF public.class_conflict(v_request.room_id, v_local_start, v_local_end) THEN
    RAISE EXCEPTION 'timetable_conflict';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.bookings AS b
     WHERE b.room_id = v_request.room_id
       AND b.status IN ('confirmed', 'checked_in')
       AND pg_catalog.tstzrange(b.starts_at, b.ends_at, '[)') && pg_catalog.tstzrange(v_request.starts_at, v_request.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'room_conflict';
  END IF;

  v_code := 'CLS-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 6));
  INSERT INTO public.bookings (room_id, user_id, title, purpose, starts_at, ends_at, confirmation_code, booking_type, status, updated_at)
  VALUES (v_request.room_id, v_request.user_id, v_request.title, v_request.purpose, v_request.starts_at, v_request.ends_at, v_code, CASE WHEN v_request.category = 'emergency' THEN 'emergency' ELSE 'normal' END, 'confirmed', pg_catalog.now())
  RETURNING * INTO v_booking;

  UPDATE public.booking_requests AS r
     SET status = 'approved', decided_by = auth.uid(), decided_at = pg_catalog.now()
   WHERE r.id = v_request.id
   RETURNING r.* INTO v_request;
  INSERT INTO public.admin_audit_events (actor_id, action, entity_type, entity_id, details)
  VALUES (auth.uid(), 'approve_request', 'booking_request', v_request.id, pg_catalog.jsonb_build_object('booking_id', v_booking.id));
  RETURN v_request;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'room_conflict';
END;
$function$;

commit;
