BEGIN;

-- faculty_profiles only had an administrator policy, so a signed-in teacher could not read their
-- own staff identifier or department for the Teacher Workspace even though the directory view
-- already exposes their display name. This adds a read-only self policy; writes stay
-- administrator-only and other people's faculty rows stay hidden.

CREATE POLICY faculty_profiles_self_read ON public.faculty_profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

COMMIT;
