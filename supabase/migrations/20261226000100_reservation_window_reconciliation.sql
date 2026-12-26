BEGIN;

-- Reservation window reconciliation.
--
-- Both reservation functions hard-coded a legacy "same calendar day, 09:00-14:00 campus time"
-- submission gate for ordinary (normal) bookings. That made every booking form useless outside a
-- five-hour window and blocked ordinary availability discovery for all other dates, while the
-- configurable booking_policies row already defines the operative limits (horizon, operating days,
-- academic hours, duration bounds). The same-day gate is removed here; every other rule stays
-- enforced server-side: authentication, future intervals, booking horizon, operating days,
-- academic hours, duration bounds, room status, room closures, timetable conflicts, priority
-- protection and overlapping reservations.
--
-- The timetable conflict checks now also ignore inactive timetable entries, so retracted classes
-- no longer reserve a room forever. Priority (next-day) rules are unchanged.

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
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at THEN
    RAISE EXCEPTION 'invalid_window';
  END IF;

  SELECT * INTO v_policy FROM public.booking_policies WHERE id = true;
  v_start_local := p_starts_at AT TIME ZONE v_policy.timezone;
  v_end_local := p_ends_at AT TIME ZONE v_policy.timezone;
  v_now_local := now() AT TIME ZONE v_policy.timezone;
  v_target_day := v_start_local::date;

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
     AND NOT EXISTS (
       SELECT 1 FROM public.timetable_entries t
        WHERE t.room_id = r.id AND t.is_active
          AND t.day_of_week = extract(isodow FROM v_start_local)::int
          AND t.starts_at < v_end_local::time AND t.ends_at > v_start_local::time
     )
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

CREATE OR REPLACE FUNCTION public.reserve_booking(
  p_room_id uuid,
  p_title text,
  p_purpose text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_booking_type text DEFAULT 'normal'
)
RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_role text := public.current_role();
  v_policy public.booking_policies;
  v_priority public.priority_allocations;
  v_booking public.bookings;
  v_code text;
  v_local_start timestamp;
  v_local_end timestamp;
  v_now_local timestamp;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;
  IF p_ends_at <= p_starts_at OR p_starts_at < now() THEN
    RAISE EXCEPTION 'invalid_window';
  END IF;

  SELECT * INTO v_policy FROM public.booking_policies WHERE id = true;
  v_local_start := p_starts_at AT TIME ZONE v_policy.timezone;
  v_local_end := p_ends_at AT TIME ZONE v_policy.timezone;
  v_now_local := now() AT TIME ZONE v_policy.timezone;

  IF p_ends_at - p_starts_at < make_interval(mins => v_policy.min_duration_minutes)
     OR p_ends_at - p_starts_at > make_interval(mins => v_policy.max_duration_minutes) THEN
    RAISE EXCEPTION 'invalid_duration';
  END IF;
  IF p_ends_at - now() > make_interval(days => v_policy.normal_horizon_days) THEN
    RAISE EXCEPTION 'outside_horizon';
  END IF;
  IF NOT (extract(isodow FROM v_local_start)::int = ANY (v_policy.operating_days)) THEN
    RAISE EXCEPTION 'outside_operating_days';
  END IF;
  IF v_local_start::time < v_policy.academic_open_time OR v_local_end::time > v_policy.academic_close_time THEN
    RAISE EXCEPTION 'outside_academic_hours';
  END IF;

  IF p_booking_type = 'priority' AND NOT (v_local_start::date = v_now_local::date + 1
     AND v_now_local::time >= time '09:00' AND v_now_local::time < time '16:00') THEN
    RAISE EXCEPTION 'priority_submission_closed';
  END IF;
  IF p_booking_type = 'priority' AND NOT (v_role = ANY (v_policy.eligible_roles) OR v_role = 'admin') THEN
    RAISE EXCEPTION 'priority_not_eligible';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.rooms r
     WHERE r.id = p_room_id AND (NOT r.is_active OR r.operational_status <> 'available')
  ) THEN
    RAISE EXCEPTION 'room_unavailable';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.timetable_entries t
     WHERE t.room_id = p_room_id AND t.is_active
       AND t.day_of_week = extract(isodow FROM v_local_start)::int
       AND t.starts_at < v_local_end::time AND t.ends_at > v_local_start::time
  ) THEN
    RAISE EXCEPTION 'timetable_conflict';
  END IF;

  IF p_booking_type = 'normal' AND EXISTS (
    SELECT 1 FROM public.priority_allocations pa
     WHERE pa.room_id = p_room_id AND pa.claimed_booking_id IS NULL AND now() < pa.release_at
       AND tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'priority_protected';
  END IF;

  IF p_booking_type = 'priority' THEN
    SELECT * INTO v_priority
      FROM public.priority_allocations pa
     WHERE pa.room_id = p_room_id AND pa.claimed_booking_id IS NULL
       AND now() BETWEEN pa.release_at AND pa.starts_at
       AND (pa.eligible_role = v_role OR v_role = 'admin')
       AND tstzrange(pa.starts_at, pa.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
     LIMIT 1;
    IF v_priority.id IS NULL THEN
      RAISE EXCEPTION 'priority_unavailable';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.room_closures rc
     WHERE rc.room_id = p_room_id
       AND tstzrange(rc.starts_at, rc.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'room_closed';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.bookings b
     WHERE b.room_id = p_room_id AND b.status IN ('confirmed', 'checked_in')
       AND tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'room_conflict';
  END IF;

  v_code := 'CLS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  INSERT INTO public.bookings (room_id, user_id, title, purpose, starts_at, ends_at,
    confirmation_code, booking_type, status, updated_at)
  VALUES (p_room_id, v_user, p_title, p_purpose, p_starts_at, p_ends_at, v_code,
    p_booking_type, 'confirmed', now())
  RETURNING * INTO v_booking;

  IF v_priority.id IS NOT NULL THEN
    UPDATE public.priority_allocations SET claimed_booking_id = v_booking.id
     WHERE id = v_priority.id AND claimed_booking_id IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'priority_claim_race';
    END IF;
  END IF;

  RETURN v_booking;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'room_conflict';
END;
$function$;

COMMIT;
