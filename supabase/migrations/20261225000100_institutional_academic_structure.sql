BEGIN;

-- Prerequisite: 20261124000200_academic_timetable_data_model.sql.
-- Additive only: new tables start empty and existing academic_sections rows stay valid with
-- null organisation links until an administrator assigns them. Nothing is inferred from names,
-- codes, emails, account roles or free-text department fields.
--
-- Institution → Departments → Academic programmes → Admission cohorts → Years of study
-- → Academic sections → Students.
-- Academic years and terms remain separate calendar records. Year of study is unbounded by a
-- fixed maximum and is validated against the configured programme duration. Academic sections
-- are student groups; physical rooms stay in public.rooms and are never used as sections.

CREATE TABLE public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX institutions_normalized_code_uidx
  ON public.institutions (lower(regexp_replace(btrim(code), '[[:space:]]+', ' ', 'g')));
CREATE UNIQUE INDEX institutions_normalized_name_uidx
  ON public.institutions (lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')));

CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES public.institutions(id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX departments_normalized_code_uidx
  ON public.departments (institution_id, lower(regexp_replace(btrim(code), '[[:space:]]+', ' ', 'g')));
CREATE UNIQUE INDEX departments_normalized_name_uidx
  ON public.departments (institution_id, lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')));
CREATE INDEX departments_institution_idx ON public.departments (institution_id);

CREATE TABLE public.academic_programmes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  code text NOT NULL CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  duration_years smallint NOT NULL CHECK (duration_years >= 1),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_programmes_id_department_unique UNIQUE (id, department_id)
);
CREATE UNIQUE INDEX academic_programmes_normalized_code_uidx
  ON public.academic_programmes (department_id, lower(regexp_replace(btrim(code), '[[:space:]]+', ' ', 'g')));
CREATE UNIQUE INDEX academic_programmes_normalized_name_uidx
  ON public.academic_programmes (department_id, lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')));
CREATE INDEX academic_programmes_department_idx ON public.academic_programmes (department_id);

CREATE TABLE public.admission_cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id uuid NOT NULL REFERENCES public.academic_programmes(id) ON DELETE RESTRICT,
  label text NOT NULL CHECK (btrim(label) <> ''),
  admission_academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admission_cohorts_id_programme_unique UNIQUE (id, programme_id)
);
CREATE UNIQUE INDEX admission_cohorts_normalized_label_uidx
  ON public.admission_cohorts (programme_id, lower(regexp_replace(btrim(label), '[[:space:]]+', ' ', 'g')));
CREATE INDEX admission_cohorts_programme_idx ON public.admission_cohorts (programme_id);

ALTER TABLE public.academic_sections
  ADD COLUMN department_id uuid,
  ADD COLUMN programme_id uuid,
  ADD COLUMN cohort_id uuid,
  ADD CONSTRAINT academic_sections_department_fkey
    FOREIGN KEY (department_id) REFERENCES public.departments(id) ON DELETE RESTRICT,
  ADD CONSTRAINT academic_sections_programme_department_fkey
    FOREIGN KEY (programme_id, department_id)
    REFERENCES public.academic_programmes(id, department_id) ON DELETE RESTRICT,
  ADD CONSTRAINT academic_sections_cohort_programme_fkey
    FOREIGN KEY (cohort_id, programme_id)
    REFERENCES public.admission_cohorts(id, programme_id) ON DELETE RESTRICT,
  ADD CONSTRAINT academic_sections_structure_required CHECK (
    (programme_id IS NULL OR department_id IS NOT NULL) AND
    (cohort_id IS NULL OR programme_id IS NOT NULL)
  );

ALTER TABLE public.academic_sections DROP CONSTRAINT IF EXISTS academic_sections_year_of_study_check;
ALTER TABLE public.academic_sections
  ADD CONSTRAINT academic_sections_year_positive CHECK (year_of_study IS NULL OR year_of_study >= 1);

CREATE INDEX academic_sections_department_idx ON public.academic_sections (department_id);
CREATE INDEX academic_sections_programme_idx ON public.academic_sections (programme_id);
CREATE INDEX academic_sections_cohort_idx ON public.academic_sections (cohort_id);

CREATE FUNCTION public.enforce_academic_section_structure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_department_id uuid;
  v_duration_years smallint;
BEGIN
  IF NEW.programme_id IS NOT NULL THEN
    SELECT p.department_id, p.duration_years
      INTO v_department_id, v_duration_years
      FROM public.academic_programmes AS p
     WHERE p.id = NEW.programme_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'academic_programme_not_found';
    END IF;
    IF NEW.department_id IS DISTINCT FROM v_department_id THEN
      RAISE EXCEPTION 'academic_section_programme_outside_department';
    END IF;
    IF NEW.year_of_study IS NOT NULL AND NEW.year_of_study > v_duration_years THEN
      RAISE EXCEPTION 'section_year_exceeds_programme_duration';
    END IF;
  END IF;

  IF NEW.cohort_id IS NOT NULL THEN
    IF NEW.programme_id IS NULL OR NOT EXISTS (
      SELECT 1
        FROM public.admission_cohorts AS c
       WHERE c.id = NEW.cohort_id
         AND c.programme_id = NEW.programme_id
    ) THEN
      RAISE EXCEPTION 'academic_section_cohort_outside_programme';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.enforce_academic_section_structure() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER academic_sections_structure_guard
  BEFORE INSERT OR UPDATE OF department_id, programme_id, cohort_id, year_of_study
  ON public.academic_sections
  FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_section_structure();

CREATE FUNCTION public.prevent_programme_duration_conflict()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.duration_years < OLD.duration_years AND EXISTS (
    SELECT 1
      FROM public.academic_sections AS s
     WHERE s.programme_id = OLD.id
       AND s.year_of_study IS NOT NULL
       AND s.year_of_study > NEW.duration_years
  ) THEN
    RAISE EXCEPTION 'programme_duration_excludes_existing_sections';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.prevent_programme_duration_conflict() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER academic_programmes_duration_guard
  BEFORE UPDATE OF duration_years
  ON public.academic_programmes
  FOR EACH ROW EXECUTE FUNCTION public.prevent_programme_duration_conflict();

ALTER TABLE public.academic_subjects
  ADD COLUMN department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT;
ALTER TABLE public.faculty_profiles
  ADD COLUMN department_id uuid REFERENCES public.departments(id) ON DELETE RESTRICT;
CREATE INDEX academic_subjects_department_idx ON public.academic_subjects (department_id);
CREATE INDEX faculty_profiles_department_idx ON public.faculty_profiles (department_id);

-- The directory view already exists with (id, display_name). Append the authoritative
-- department reference so HOD scope can be derived from stored relationships, not guesses.
CREATE OR REPLACE VIEW public.faculty_directory AS
  SELECT id, display_name, department_id FROM public.faculty_profiles;
GRANT SELECT ON public.faculty_directory TO authenticated;

CREATE TABLE public.department_hod_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  hod_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT department_hod_assignments_department_user_unique UNIQUE (department_id, hod_user_id)
);
CREATE UNIQUE INDEX department_hod_assignments_one_active_hod_uidx
  ON public.department_hod_assignments (department_id) WHERE is_active;
CREATE UNIQUE INDEX department_hod_assignments_one_active_department_uidx
  ON public.department_hod_assignments (hod_user_id) WHERE is_active;

CREATE TABLE public.student_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  registration_number text UNIQUE CHECK (registration_number IS NULL OR btrim(registration_number) <> ''),
  admission_cohort_id uuid REFERENCES public.admission_cohorts(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX student_profiles_cohort_idx ON public.student_profiles (admission_cohort_id);

CREATE TABLE public.section_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL,
  term_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT section_enrollments_section_term_fkey
    FOREIGN KEY (section_id, term_id)
    REFERENCES public.academic_sections(id, term_id) ON DELETE RESTRICT,
  CONSTRAINT section_enrollments_section_student_unique UNIQUE (section_id, student_id)
);
CREATE UNIQUE INDEX section_enrollments_one_active_section_uidx
  ON public.section_enrollments (student_id, term_id) WHERE is_active;
CREATE INDEX section_enrollments_section_idx ON public.section_enrollments (section_id);
CREATE INDEX section_enrollments_student_idx ON public.section_enrollments (student_id);

CREATE FUNCTION public.enforce_section_enrollment_structure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_section_cohort uuid;
  v_student_cohort uuid;
BEGIN
  SELECT s.cohort_id INTO v_section_cohort
    FROM public.academic_sections AS s
   WHERE s.id = NEW.section_id;
  SELECT sp.admission_cohort_id INTO v_student_cohort
    FROM public.student_profiles AS sp
   WHERE sp.id = NEW.student_id;
  IF v_section_cohort IS NOT NULL AND v_student_cohort IS NOT NULL AND v_section_cohort <> v_student_cohort THEN
    RAISE EXCEPTION 'student_enrollment_cohort_mismatch';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.enforce_section_enrollment_structure() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER section_enrollments_structure_guard
  BEFORE INSERT OR UPDATE OF section_id, student_id
  ON public.section_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_section_enrollment_structure();

ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_programmes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_hod_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.section_enrollments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.institutions, public.departments, public.academic_programmes,
  public.admission_cohorts, public.department_hod_assignments, public.student_profiles,
  public.section_enrollments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.institutions, public.departments,
  public.academic_programmes, public.admission_cohorts, public.department_hod_assignments,
  public.student_profiles, public.section_enrollments TO authenticated;

CREATE POLICY institutions_authenticated_read ON public.institutions
  FOR SELECT TO authenticated USING (true);
CREATE POLICY institutions_admin_manage ON public.institutions
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY departments_authenticated_read ON public.departments
  FOR SELECT TO authenticated USING (true);
CREATE POLICY departments_admin_manage ON public.departments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY academic_programmes_authenticated_read ON public.academic_programmes
  FOR SELECT TO authenticated USING (true);
CREATE POLICY academic_programmes_admin_manage ON public.academic_programmes
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY admission_cohorts_authenticated_read ON public.admission_cohorts
  FOR SELECT TO authenticated USING (true);
CREATE POLICY admission_cohorts_admin_manage ON public.admission_cohorts
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY department_hod_assignments_self_read ON public.department_hod_assignments
  FOR SELECT TO authenticated USING (hod_user_id = (SELECT auth.uid()) OR public.is_admin());
CREATE POLICY department_hod_assignments_admin_manage ON public.department_hod_assignments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY student_profiles_self_read ON public.student_profiles
  FOR SELECT TO authenticated USING (id = (SELECT auth.uid()) OR public.is_admin());
CREATE POLICY student_profiles_admin_manage ON public.student_profiles
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY section_enrollments_self_read ON public.section_enrollments
  FOR SELECT TO authenticated USING (student_id = (SELECT auth.uid()) OR public.is_admin());
CREATE POLICY section_enrollments_admin_manage ON public.section_enrollments
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

COMMIT;
