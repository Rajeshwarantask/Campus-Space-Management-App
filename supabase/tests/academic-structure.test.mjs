/*
 * Local migration test for the two additive academic-structure migrations.
 *
 * PGlite (PostgreSQL compiled to WebAssembly) runs the real migration SQL against minimal
 * prerequisite stubs of the pre-existing academic schema. This validates constraints, triggers,
 * grants and row-level security of the new migrations without touching any deployed database.
 * It does not claim that earlier migrations or the live Supabase project are deployed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const readMigration = (name) => readFileSync(join(migrationsDir, name), 'utf8');

const PREREQUISITES = `
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;

CREATE TABLE public.user_roles (user_id uuid PRIMARY KEY, role text NOT NULL);
CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid()) AND role = 'admin')
$$;

CREATE TABLE public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'planned'
);
CREATE TABLE public.academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id),
  name text NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'planned',
  CONSTRAINT academic_terms_id_year_unique UNIQUE (id, academic_year_id)
);
CREATE TABLE public.academic_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL,
  term_id uuid NOT NULL REFERENCES public.academic_terms(id),
  code text NOT NULL,
  name text NOT NULL,
  year_of_study smallint CHECK (year_of_study BETWEEN 1 AND 10),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT academic_sections_term_code_unique UNIQUE (term_id, code),
  CONSTRAINT academic_sections_id_term_unique UNIQUE (id, term_id)
);
CREATE TABLE public.academic_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE,
  name text NOT NULL,
  department text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.faculty_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  staff_identifier text UNIQUE,
  department text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE VIEW public.faculty_directory AS SELECT id, display_name FROM public.faculty_profiles;
GRANT SELECT ON public.faculty_directory TO authenticated;

CREATE TABLE public.rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  building text,
  floor integer,
  capacity integer,
  equipment text[],
  is_active boolean NOT NULL DEFAULT true,
  operational_status text
);
ALTER TABLE public.rooms ADD COLUMN category text;
ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_category_valid CHECK (category IS NULL OR category IN ('classroom', 'laboratory'));
INSERT INTO public.rooms (id, code, name, building, floor, capacity, equipment, is_active, operational_status, category)
VALUES ('00000000-0000-4000-8000-000000000001', 'C-101', 'Lecture Hall', 'A', 1, 40, ARRAY['Projector'], true, 'available', 'classroom');
`;

const db = new PGlite();
await db.exec(PREREQUISITES);
await db.exec(readMigration('20261225000100_institutional_academic_structure.sql'));
await db.exec(readMigration('20261225000200_seminar_hall_resource_category.sql'));

const results = [];
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok - ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.error(`not ok - ${name}`);
    console.error(String(error.message || error).split('\n')[0]);
  }
}

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const insert = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const expectFailure = async (sql, params, pattern) => {
  await assert.rejects(() => db.query(sql, params), (error) => {
    assert.match(String(error.message), pattern);
    return true;
  });
};

const ids = {
  admin: '10000000-0000-4000-8000-000000000001',
  hod: '10000000-0000-4000-8000-000000000002',
  otherHod: '10000000-0000-4000-8000-000000000003',
  student: '10000000-0000-4000-8000-000000000004',
  otherStudent: '10000000-0000-4000-8000-000000000005',
};

await db.query('INSERT INTO auth.users (id) VALUES ($1), ($2), ($3), ($4), ($5)',
  [ids.admin, ids.hod, ids.otherHod, ids.student, ids.otherStudent]);
await db.query("INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin')", [ids.admin]);

const year = await insert(
  "INSERT INTO public.academic_years (name, starts_on, ends_on, status) VALUES ('2026–2027', '2026-06-01', '2027-05-31', 'active') RETURNING id"
);
const term = await insert(
  "INSERT INTO public.academic_terms (academic_year_id, name, starts_on, ends_on, status) VALUES ($1, 'Semester 1', '2026-06-01', '2026-10-31', 'active') RETURNING id",
  [year.id]
);
const institution = await insert("INSERT INTO public.institutions (code, name) VALUES ('NSI', 'Northstar Institute') RETURNING id");
const department = await insert(
  "INSERT INTO public.departments (institution_id, code, name) VALUES ($1, 'IT', 'Information Technology') RETURNING id",
  [institution.id]
);
const otherDepartment = await insert(
  "INSERT INTO public.departments (institution_id, code, name) VALUES ($1, 'MGT', 'Management Studies') RETURNING id",
  [institution.id]
);
const programme = await insert(
  "INSERT INTO public.academic_programmes (department_id, code, name, duration_years) VALUES ($1, 'BTECH-IT', 'B.Tech Information Technology', 5) RETURNING id",
  [department.id]
);
const cohort = await insert(
  "INSERT INTO public.admission_cohorts (programme_id, label, admission_academic_year_id) VALUES ($1, '2026 intake', $2) RETURNING id",
  [programme.id, year.id]
);

await test('academic years and terms remain separate from a student\'s year of study and configurable programme duration', async () => {
  const section = await insert(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id, cohort_id)
     VALUES ($1, $2, 'IT-5A', 'Year 5 Section A', 5, $3, $4, $5) RETURNING *`,
    [year.id, term.id, department.id, programme.id, cohort.id]
  );
  assert.equal(section.year_of_study, 5);
  assert.equal(section.term_id, term.id);
  assert.equal(section.academic_year_id, year.id);

  const twelveYear = await insert(
    "INSERT INTO public.academic_programmes (department_id, code, name, duration_years) VALUES ($1, 'MBBS', 'Medicine', 12) RETURNING id",
    [department.id]
  );
  const upperYear = await insert(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id)
     VALUES ($1, $2, 'MED-12A', 'Year 12 Section A', 12, $3, $4) RETURNING year_of_study`,
    [year.id, term.id, department.id, twelveYear.id]
  );
  assert.equal(upperYear.year_of_study, 12, 'year of study is not capped at ten');
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id)
     VALUES ($1, $2, 'MED-13A', 'Year 13 Section A', 13, $3, $4)`,
    [year.id, term.id, department.id, twelveYear.id],
    /section_year_exceeds_programme_duration/
  );
});

await test('existing sections stay valid and unlinked sections can be linked later', async () => {
  const legacy = await insert(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study)
     VALUES ($1, $2, 'LEGACY-A', 'Legacy Section A', 4) RETURNING *`,
    [year.id, term.id]
  );
  assert.equal(legacy.department_id, null);
  const linked = await insert(
    `UPDATE public.academic_sections SET department_id = $1, programme_id = $2, cohort_id = $3 WHERE id = $4 RETURNING *`,
    [department.id, programme.id, cohort.id, legacy.id]
  );
  assert.equal(linked.code, 'LEGACY-A');
  assert.equal(linked.programme_id, programme.id);
});

await test('section relationships must respect programme, department, cohort and year limits', async () => {
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id)
     VALUES ($1, $2, 'BAD-1', 'Wrong department', 1, $3, $4)`,
    [year.id, term.id, otherDepartment.id, programme.id],
    /academic_section_programme_outside_department/
  );
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id)
     VALUES ($1, $2, 'BAD-2', 'Missing department', 1, NULL, $3)`,
    [year.id, term.id, programme.id],
    /academic_section_programme_outside_department|academic_sections_structure_required/
  );
  const otherProgramme = await insert(
    "INSERT INTO public.academic_programmes (department_id, code, name, duration_years) VALUES ($1, 'BBA', 'BBA', 3) RETURNING id",
    [otherDepartment.id]
  );
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id, cohort_id)
     VALUES ($1, $2, 'BAD-3', 'Wrong cohort', 1, $3, $4, $5)`,
    [year.id, term.id, otherDepartment.id, otherProgramme.id, cohort.id],
    /academic_section_cohort_outside_programme/
  );
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id, cohort_id)
     VALUES ($1, $2, 'BAD-4', 'Cohort without programme', 1, NULL, NULL, $3)`,
    [year.id, term.id, cohort.id],
    /academic_section_cohort_outside_programme|academic_sections_structure_required/
  );
  await expectFailure(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id)
     VALUES ($1, $2, 'BAD-5', 'Year zero', 0, $3, $4)`,
    [year.id, term.id, department.id, programme.id],
    /academic_sections_year_positive/
  );
});

await test('programme duration can be extended but not shortened below existing section years', async () => {
  await expectFailure('UPDATE public.academic_programmes SET duration_years = 4 WHERE id = $1', [programme.id], /programme_duration_excludes_existing_sections/);
  const extended = await insert('UPDATE public.academic_programmes SET duration_years = 6 WHERE id = $1 RETURNING duration_years', [programme.id]);
  assert.equal(extended.duration_years, 6);
  const restored = await insert('UPDATE public.academic_programmes SET duration_years = 5 WHERE id = $1 RETURNING duration_years', [programme.id]);
  assert.equal(restored.duration_years, 5);
});

await test('normalized institution and department codes are unique', async () => {
  await expectFailure("INSERT INTO public.institutions (code, name) VALUES (' nsi ', 'Another name')", [], /institutions_normalized_code_uidx/);
  await expectFailure("INSERT INTO public.departments (institution_id, code, name) VALUES ($1, ' it ', 'Duplicate')", [institution.id], /departments_normalized_code_uidx/);
  await expectFailure("INSERT INTO public.academic_programmes (department_id, code, name, duration_years) VALUES ($1, ' btech-it ', 'Duplicate', 4)", [department.id], /academic_programmes_normalized_code_uidx/);
  await expectFailure("INSERT INTO public.admission_cohorts (programme_id, label) VALUES ($1, ' 2026   INTAKE ')", [programme.id], /admission_cohorts_normalized_label_uidx/);
});

await test('department-scoped subject and faculty references are optional additive links', async () => {
  const subject = await insert(
    "INSERT INTO public.academic_subjects (code, name, department, department_id) VALUES ('CS101', 'Data Structures', 'IT', $1) RETURNING *",
    [department.id]
  );
  assert.equal(subject.department_id, department.id);
  await db.query("INSERT INTO public.faculty_profiles (id, display_name) VALUES ($1, 'Dr. Ada Lovelace')", [ids.hod]);
  const directory = await one(
    'UPDATE public.faculty_profiles SET department_id = $1 WHERE id = $2 RETURNING id, display_name, department_id',
    [department.id, ids.hod]
  );
  assert.equal(directory.department_id, department.id);
  const view = await db.query('SELECT id, display_name, department_id FROM public.faculty_directory WHERE id = $1', [ids.hod]);
  assert.equal(view.rows[0].department_id, department.id);
});

await test('a department has at most one active HOD and an HOD leads at most one department', async () => {
  await db.query('INSERT INTO public.department_hod_assignments (department_id, hod_user_id) VALUES ($1, $2)', [department.id, ids.hod]);
  await expectFailure(
    'INSERT INTO public.department_hod_assignments (department_id, hod_user_id) VALUES ($1, $2)',
    [department.id, ids.otherHod],
    /department_hod_assignments_one_active_hod_uidx/
  );
  await expectFailure(
    'INSERT INTO public.department_hod_assignments (department_id, hod_user_id) VALUES ($1, $2)',
    [otherDepartment.id, ids.hod],
    /department_hod_assignments_one_active_department_uidx/
  );
  await expectFailure(
    'INSERT INTO public.department_hod_assignments (department_id, hod_user_id) VALUES ($1, $2)',
    [department.id, ids.hod],
    /department_hod_assignments_department_user_unique/
  );
});

await test('students join sections through cohort-consistent enrollments and one active section per term', async () => {
  const otherCohort = await insert(
    "INSERT INTO public.admission_cohorts (programme_id, label) VALUES ($1, '2025 intake') RETURNING id",
    [programme.id]
  );
  await db.query("INSERT INTO public.student_profiles (id, display_name, registration_number, admission_cohort_id) VALUES ($1, 'Student One', 'REG-001', $2)", [ids.student, cohort.id]);
  await db.query("INSERT INTO public.student_profiles (id, display_name, registration_number, admission_cohort_id) VALUES ($1, 'Student Two', 'REG-002', $2)", [ids.otherStudent, otherCohort.id]);

  const section = await one("SELECT id FROM public.academic_sections WHERE code = 'IT-5A'");
  const secondSection = await insert(
    `INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id, cohort_id)
     VALUES ($1, $2, 'IT-5B', 'Year 5 Section B', 5, $3, $4, $5) RETURNING id`,
    [year.id, term.id, department.id, programme.id, cohort.id]
  );
  await db.query('INSERT INTO public.section_enrollments (section_id, term_id, student_id) VALUES ($1, $2, $3)', [section.id, term.id, ids.student]);
  await expectFailure(
    'INSERT INTO public.section_enrollments (section_id, term_id, student_id) VALUES ($1, $2, $3)',
    [secondSection.id, term.id, ids.student],
    /section_enrollments_one_active_section_uidx/
  );
  await expectFailure(
    'INSERT INTO public.section_enrollments (section_id, term_id, student_id) VALUES ($1, $2, $3)',
    [secondSection.id, term.id, ids.otherStudent],
    /student_enrollment_cohort_mismatch/
  );
});

await test('seminar halls reuse the shared rooms table and existing room rows are preserved', async () => {
  const existing = await one("SELECT code, category FROM public.rooms WHERE code = 'C-101'");
  assert.equal(existing.category, 'classroom');
  const hall = await insert(
    "INSERT INTO public.rooms (code, name, building, floor, capacity, equipment, is_active, operational_status, category) VALUES ('S-01', 'Senate Hall', 'A', 1, 180, ARRAY['Projector'], true, 'available', 'seminar_hall') RETURNING *"
  );
  assert.equal(hall.category, 'seminar_hall');
  await expectFailure(
    "INSERT INTO public.rooms (code, name, category) VALUES ('X-01', 'Invalid category', 'amphitheatre')",
    [],
    /rooms_category_valid/
  );
});

await test('row-level security limits HOD assignments and student records to the owning account', async () => {
  await db.exec('SET ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [ids.hod]);
  const ownAssignment = await db.query('SELECT department_id, hod_user_id FROM public.department_hod_assignments');
  assert.equal(ownAssignment.rows.length, 1);
  assert.equal(ownAssignment.rows[0].hod_user_id, ids.hod);

  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [ids.otherHod]);
  const otherAssignments = await db.query('SELECT id FROM public.department_hod_assignments');
  assert.equal(otherAssignments.rows.length, 0);
  const directory = await db.query('SELECT id FROM public.departments');
  assert.equal(directory.rows.length, 2, 'directory tables stay readable to authenticated accounts');

  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [ids.student]);
  const ownProfile = await db.query('SELECT id FROM public.student_profiles');
  assert.equal(ownProfile.rows.length, 1);
  assert.equal(ownProfile.rows[0].id, ids.student);
  const ownEnrollment = await db.query('SELECT student_id FROM public.section_enrollments');
  assert.equal(ownEnrollment.rows.length, 1);
  const otherProfile = await db.query('SELECT id FROM public.student_profiles WHERE id = $1', [ids.otherStudent]);
  assert.equal(otherProfile.rows.length, 0);

  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [ids.admin]);
  const adminAssignments = await db.query('SELECT id FROM public.department_hod_assignments');
  assert.equal(adminAssignments.rows.length, 1);

  await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  await db.exec('RESET ROLE');
});

await db.close();

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} migration tests passed`);
if (failed.length) process.exit(1);
