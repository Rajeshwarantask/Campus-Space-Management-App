BEGIN;

-- Students are read-only campus members: the product grants reservations to teaching, HOD and
-- administrative roles only. reserve_booking() is SECURITY DEFINER, so the role capability model
-- alone could not stop a signed-in student from calling the RPC directly. This guard enforces the
-- same rule in the database for every insert path while leaving trusted server-side seeds
-- (no auth.uid()) and faculty/administrator accounts untouched.

CREATE OR REPLACE FUNCTION public.enforce_booking_eligibility()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_admin()
     AND EXISTS (SELECT 1 FROM public.student_profiles sp WHERE sp.id = auth.uid())
     AND NOT EXISTS (SELECT 1 FROM public.faculty_profiles fp WHERE fp.id = auth.uid()) THEN
    RAISE EXCEPTION 'booking_not_authorized';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_booking_eligibility() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_eligibility_guard ON public.bookings;
CREATE TRIGGER bookings_eligibility_guard
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_eligibility();

COMMIT;
