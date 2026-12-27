/*
 * Generates supabase/seed/development_seed.sql — a repeatable, idempotent development dataset.
 *
 * Run:  node supabase/seed/generate-development-seed.mjs
 * Then apply it to a DEVELOPMENT database only (never production):
 *      psql "$DATABASE_URL" -f supabase/seed/development_seed.sql
 *
 * The script is deterministic: the same output is produced on every run, and the SQL uses
 * natural keys with ON CONFLICT DO NOTHING / NOT EXISTS guards so it can be re-applied.
 *
 * Auth identities are provisioned separately by create-development-accounts.mjs so that
 * passwords are never written into a committed SQL file.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const INSTITUTION = { code: 'NSIT', name: 'Northstar Institute of Technology' };
const DEPARTMENTS = [
  { code: 'IT', name: 'Information Technology', programmeCode: 'BTECH-IT', programmeName: 'B.Tech in Information Technology' },
  { code: 'CSE', name: 'Computer Science and Engineering', programmeCode: 'BTECH-CSE', programmeName: 'B.Tech in Computer Science and Engineering' },
  { code: 'ECE', name: 'Electronics and Communication Engineering', programmeCode: 'BTECH-ECE', programmeName: 'B.Tech in Electronics and Communication Engineering' },
];
const COHORTS_BY_YEAR = [
  [1, '2026 Intake'],
  [2, '2025 Intake'],
  [3, '2024 Intake'],
  [4, '2023 Intake'],
];
const SECTION_LETTERS = ['A', 'B'];
const ACADEMIC_YEARS = [
  ['2025-2026', '2025-06-01', '2026-05-31', 'completed'],
  ['2026-2027', '2026-06-01', '2027-05-31', 'active'],
];
const TERMS = [
  ['2025-2026', 'Semester 1', '2025-06-15', '2025-11-30', 'completed'],
  ['2025-2026', 'Semester 2', '2025-12-01', '2026-04-30', 'completed'],
  ['2026-2027', 'Semester 1', '2026-06-15', '2026-11-30', 'completed'],
  ['2026-2027', 'Semester 2', '2026-12-01', '2027-04-30', 'active'],
];
const ACTIVE_TERM = 'Semester 2';
const PERIODS = [
  [1, 'Period 1', '09:00', '09:50'],
  [2, 'Period 2', '09:50', '10:40'],
  [3, 'Period 3', '10:50', '11:40'],
  [4, 'Period 4', '11:40', '12:30'],
  [5, 'Period 5', '13:20', '14:10'],
  [6, 'Period 6', '14:10', '15:00'],
  [7, 'Period 7', '15:10', '16:00'],
];
const TEACHING_DAYS = [1, 2, 3, 4, 5];
const CLASSES_PER_DAY = 4;

const SUBJECT_NAMES = {
  IT: [
    'Programming Fundamentals', 'Data Structures', 'Database Systems', 'Computer Networks',
    'Web Technologies', 'Operating Systems', 'Software Engineering', 'Cloud Computing',
    'Information Security', 'Data Analytics', 'Machine Learning Basics', 'Systems Administration',
    'Python Programming', 'Discrete Mathematics', 'IT Project Management', 'Mobile Application Development',
  ],
  CSE: [
    'Programming in C', 'Object Oriented Programming', 'Design and Analysis of Algorithms', 'Advanced Data Structures',
    'Computer Architecture', 'Operating System Internals', 'Compiler Design', 'Computer Networking',
    'Database Management Systems', 'Artificial Intelligence', 'Machine Learning', 'Software Testing',
    'Distributed Systems', 'Theory of Computation', 'Web Engineering', 'Cyber Security',
  ],
  ECE: [
    'Basic Electronics', 'Circuit Theory', 'Signals and Systems', 'Digital Electronics',
    'Analog Communication', 'Electromagnetic Fields', 'Microprocessors', 'Digital Signal Processing',
    'VLSI Design', 'Embedded Systems', 'Control Systems', 'Antenna Theory',
    'Wireless Communication', 'Power Electronics', 'Instrumentation Engineering', 'IoT Systems',
  ],
};
const LAB_SUBJECT_NAMES = {
  IT: ['Information Technology Laboratory', 'Applied Computing Laboratory'],
  CSE: ['Computer Science Laboratory', 'Programming Laboratory'],
  ECE: ['Electronics Laboratory', 'Circuits Laboratory'],
};

const FACULTY_NAMES = {
  IT: ['Prof. Anil Kumar', 'Prof. Divya Nair', 'Dr. Ramesh Iyer', 'Prof. Sneha Patil', 'Dr. Vikram Rao', 'Prof. Priya Menon', 'Dr. Suresh Babu', 'Prof. Kavitha Rangan'],
  CSE: ['Dr. Arjun Mehta', 'Prof. Nisha Verma', 'Dr. Karthik Subramanian', 'Prof. Pooja Deshmukh', 'Dr. Sanjay Gupta', 'Prof. Lakshmi Narayan', 'Dr. Rahul Bose', 'Prof. Ananya Reddy'],
  ECE: ['Dr. Prakash Jha', 'Prof. Swati Kulkarni', 'Dr. Mohan Das', 'Prof. Rekha Pillai', 'Dr. Ashok Chandra', 'Prof. Neha Tiwari', 'Dr. Girish Prasad', 'Prof. Shalini Nambiar'],
};
const HOD = { email: 'hod.it@northstar.dev', name: 'Dr. Meera Krishnan', staff: 'FAC-IT-HOD', department: 'IT' };
const STUDENT = { email: 'student.it@northstar.dev', name: 'Aarav Sharma', registration: 'NSIT-2026-IT-0001', department: 'IT', year: 1, sectionLetter: 'A' };
const ADMIN_EMAIL = 'admin@northstar.dev';

// Head of Department appointments: each uses an existing authoritative faculty identity.
const HOD_APPOINTMENTS = [
  { department: 'IT', email: HOD.email },
  { department: 'CSE', email: 'fac-cse-01@northstar.dev' },
  { department: 'ECE', email: 'fac-ece-01@northstar.dev' },
];

// Development students across departments, years and sections. Each has an Auth identity so the
// personal timetable and section-scoped access can be verified with real signed-in accounts.
const STUDENTS = [
  { ...STUDENT, cohortYear: 1 },
  { email: 'student.it.b@northstar.dev', name: 'Isha Nair', registration: 'NSIT-2026-IT-0002', department: 'IT', year: 1, sectionLetter: 'B', cohortYear: 1 },
  { email: 'student.it.y2@northstar.dev', name: 'Rohan Verma', registration: 'NSIT-2025-IT-0001', department: 'IT', year: 2, sectionLetter: 'A', cohortYear: 2 },
  { email: 'student.cse@northstar.dev', name: 'Ananya Iyer', registration: 'NSIT-2025-CSE-0001', department: 'CSE', year: 2, sectionLetter: 'A', cohortYear: 2 },
  { email: 'student.cse.b@northstar.dev', name: 'Kabir Singh', registration: 'NSIT-2026-CSE-0001', department: 'CSE', year: 1, sectionLetter: 'B', cohortYear: 1 },
  { email: 'student.ece@northstar.dev', name: 'Meera Das', registration: 'NSIT-2026-ECE-0001', department: 'ECE', year: 1, sectionLetter: 'B', cohortYear: 1 },
];

// Development accounts for access-denial testing.
const SUSPENDED_FACULTY = { email: 'suspended.faculty@northstar.dev', name: 'Prof. Tarun Malhotra', staff: 'FAC-IT-SUSP', department: 'IT' };
const UNASSIGNED_ACCOUNT = { email: 'unassigned@northstar.dev', name: 'Unassigned Account' };

const facultyEmail = (department, index) => `fac-${department.toLowerCase()}-${String(index).padStart(2, '0')}@northstar.dev`;
const facultyStaff = (department, index) => `FAC-${department}-${String(index).padStart(2, '0')}`;

const CLASSROOM_BLOCKS = [
  { code: 'B1', building: 'Main Block' },
  { code: 'B2', building: 'Science Block' },
  { code: 'B3', building: 'Technology Block' },
];
const LAB_NAMES = [
  'Networks Laboratory', 'Systems Laboratory', 'Data Laboratory', 'Embedded Laboratory', 'Design Laboratory',
  'Computing Laboratory', 'Electronics Laboratory', 'Programming Laboratory', 'Analytics Laboratory', 'Robotics Laboratory',
  'Signal Processing Laboratory', 'VLSI Laboratory', 'Cloud Laboratory', 'Security Laboratory', 'Project Laboratory',
];
const SEMINAR_HALLS = [
  ['SH-01', 'Seminar Hall 1', 120],
  ['SH-02', 'Seminar Hall 2', 150],
  ['SH-03', 'Seminar Hall 3', 180],
  ['SH-04', 'Seminar Hall 4', 200],
];

const quote = (value) => `'${String(value).replace(/'/g, "''")}'`;
const valuesList = (rows) => rows.map((row) => `    (${row.map((cell) => (typeof cell === 'number' ? String(cell) : quote(cell))).join(', ')})`).join(',\n');

/* ------------------------------------------------------------------ rooms */

function buildRooms() {
  const classrooms = [];
  CLASSROOM_BLOCKS.forEach((block, blockIndex) => {
    for (let floor = 1; floor <= 3; floor += 1) {
      for (let room = 1; room <= 7; room += 1) {
        const code = `${block.code}-${floor}${String(room).padStart(2, '0')}`;
        classrooms.push({
          code,
          name: `Classroom ${block.code} ${floor}${String(room).padStart(2, '0')}`,
          building: block.building,
          floor,
          capacity: [60, 66, 72][(room + floor + blockIndex) % 3],
          equipment: ['Projector', 'Whiteboard'],
          category: 'classroom',
        });
      }
    }
  });

  const laboratories = [];
  for (let floor = 1; floor <= 3; floor += 1) {
    for (let room = 1; room <= 5; room += 1) {
      const index = (floor - 1) * 5 + (room - 1);
      const code = `L-${floor}${String(room).padStart(2, '0')}`;
      laboratories.push({
        code,
        name: LAB_NAMES[index],
        building: 'Innovation Labs',
        floor,
        capacity: [36, 42, 48][room % 3],
        equipment: ['Computers', 'Projector'],
        category: 'laboratory',
      });
    }
  }

  const seminarHalls = SEMINAR_HALLS.map(([code, name, capacity]) => ({
    code,
    name,
    building: 'Convention Centre',
    floor: 1,
    capacity,
    equipment: ['Projector', 'Audio System'],
    category: 'seminar_hall',
  }));

  return { classrooms, laboratories, seminarHalls, all: [...classrooms, ...laboratories, ...seminarHalls] };
}

/* -------------------------------------------------------------- timetable */

function buildTimetable(rooms) {
  const sections = [];
  DEPARTMENTS.forEach((department) => {
    for (let year = 1; year <= 4; year += 1) {
      SECTION_LETTERS.forEach((letter) => {
        sections.push({
          code: `${department.code}-Y${year}-${letter}`,
          name: `${department.code} Year ${year} Section ${letter}`,
          yearOfStudy: year,
          programmeCode: department.programmeCode,
          cohortLabel: COHORTS_BY_YEAR[year - 1][1],
          departmentCode: department.code,
        });
      });
    }
  });

  const subjects = [];
  DEPARTMENTS.forEach((department) => {
    for (let year = 1; year <= 4; year += 1) {
      for (let index = 0; index < 4; index += 1) {
        subjects.push({
          code: `${department.code}-S${year}${index + 1}`,
          name: SUBJECT_NAMES[department.code][(year - 1) * 4 + index],
          department: department.code,
          year,
          isLab: false,
        });
      }
      subjects.push({
        code: `${department.code}-LAB${year}`,
        name: `${LAB_SUBJECT_NAMES[department.code][(year - 1) % 2]} ${year}`,
        department: department.code,
        year,
        isLab: true,
      });
    }
  });

  const faculty = [];
  DEPARTMENTS.forEach((department) => {
    FACULTY_NAMES[department.code].forEach((name, index) => {
      faculty.push({
        email: facultyEmail(department.code, index + 1),
        staff: facultyStaff(department.code, index + 1),
        name,
        department: department.code,
      });
    });
  });

  // Each subject is owned by one faculty member of its department; the timetable may fall back to
  // another free member of the same department when the owner is already teaching.
  const facultyByDepartment = new Map(DEPARTMENTS.map((department) => [department.code, faculty.filter((member) => member.department === department.code)]));
  const ownerBySubject = new Map();
  DEPARTMENTS.forEach((department) => {
    const pool = facultyByDepartment.get(department.code);
    subjects.filter((subject) => subject.department === department.code).forEach((subject, index) => {
      ownerBySubject.set(subject.code, pool[index % pool.length]);
    });
  });

  const homeRoomBySection = new Map();
  sections.forEach((section, index) => homeRoomBySection.set(section.code, rooms.classrooms[index % 24]));

  const facultyBusy = new Set();
  const roomBusy = new Set();
  const entries = [];
  let labCursor = 0;

  sections.forEach((section, sectionIndex) => {
    const sectionSubjects = subjects.filter((subject) => subject.department === section.departmentCode && subject.year === section.yearOfStudy);
    const homeRoom = homeRoomBySection.get(section.code);
    let weeklySlot = 0;

    TEACHING_DAYS.forEach((day) => {
      const startPeriod = ((sectionIndex + day) % (PERIODS.length - CLASSES_PER_DAY + 1)) + 1;
      for (let offset = 0; offset < CLASSES_PER_DAY; offset += 1) {
        const period = startPeriod + offset;
        let subject = sectionSubjects[weeklySlot % sectionSubjects.length];
        weeklySlot += 1;
        if (subject.isLab && period < 5) subject = sectionSubjects[0];
        const slotKey = `${day}-${period}`;

        let chosenFaculty = null;
        const owner = ownerBySubject.get(subject.code);
        const pool = [owner, ...facultyByDepartment.get(subject.department).filter((member) => member !== owner)];
        for (const candidate of pool) {
          if (!facultyBusy.has(`${candidate.staff}|${slotKey}`)) { chosenFaculty = candidate; break; }
        }
        if (!chosenFaculty) continue;

        let room = homeRoom;
        if (subject.isLab) {
          room = null;
          for (let attempt = 0; attempt < rooms.laboratories.length; attempt += 1) {
            const candidate = rooms.laboratories[(labCursor + attempt) % rooms.laboratories.length];
            if (!roomBusy.has(`${candidate.code}|${slotKey}`)) { room = candidate; labCursor += attempt + 1; break; }
          }
          if (!room) continue;
        } else if (roomBusy.has(`${room.code}|${slotKey}`)) {
          continue;
        }

        facultyBusy.add(`${chosenFaculty.staff}|${slotKey}`);
        roomBusy.add(`${room.code}|${slotKey}`);
        entries.push({
          sectionCode: section.code,
          subjectCode: subject.code,
          staff: chosenFaculty.staff,
          roomCode: room.code,
          day,
          period,
        });
      }
    });
  });

  return { sections, subjects, faculty, entries, homeRoomBySection };
}

/* -------------------------------------------------------------------- SQL */

const rooms = buildRooms();
const timetable = buildTimetable(rooms);
const sql = [];

sql.push(`-- Development dataset for Northstar. APPLY TO A DEVELOPMENT DATABASE ONLY.
-- Generated by supabase/seed/generate-development-seed.mjs. Deterministic and idempotent.
BEGIN;

INSERT INTO public.institutions (code, name)
VALUES (${quote(INSTITUTION.code)}, ${quote(INSTITUTION.name)})
ON CONFLICT DO NOTHING;

INSERT INTO public.departments (institution_id, code, name)
SELECT i.id, v.code, v.name
FROM public.institutions i
JOIN (VALUES
${valuesList(DEPARTMENTS.map((department) => [department.code, department.name]))}
) AS v(code, name) ON true
WHERE i.code = ${quote(INSTITUTION.code)}
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_programmes (department_id, code, name, duration_years)
SELECT d.id, v.code, v.name, 4
FROM public.departments d
JOIN (VALUES
${valuesList(DEPARTMENTS.map((department) => [department.code, department.programmeCode, department.programmeName]))}
) AS v(department_code, code, name) ON v.department_code = d.code
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_years (name, starts_on, ends_on, status) VALUES
${valuesList(ACADEMIC_YEARS.map(([name, starts, ends, status]) => [name, starts, ends, status]))}
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_terms (academic_year_id, name, starts_on, ends_on, status)
SELECT y.id, v.name, v.starts_on::date, v.ends_on::date, v.status
FROM public.academic_years y
JOIN (VALUES
${valuesList(TERMS.map(([year, name, starts, ends, status]) => [year, name, starts, ends, status]))}
) AS v(year_name, name, starts_on, ends_on, status) ON v.year_name = y.name
ON CONFLICT DO NOTHING;

INSERT INTO public.admission_cohorts (programme_id, label)
SELECT p.id, v.label
FROM public.academic_programmes p
CROSS JOIN (VALUES ${COHORTS_BY_YEAR.map(([, label]) => `(${quote(label)})`).join(', ')}) AS v(label)
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_periods (term_id, period_number, display_name, starts_at, ends_at)
SELECT t.id, v.period_number, v.display_name, v.starts_at::time, v.ends_at::time
FROM public.academic_terms t
JOIN (VALUES
${valuesList(PERIODS)}
) AS v(period_number, display_name, starts_at, ends_at) ON true
WHERE t.name = ${quote(ACTIVE_TERM)} AND t.status = 'active'
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_subjects (code, name, department, department_id)
SELECT v.code, v.name, v.department, d.id
FROM (VALUES
${valuesList(timetable.subjects.map((subject) => [subject.code, subject.name, subject.department]))}
) AS v(code, name, department)
JOIN public.departments d ON d.code = v.department
ON CONFLICT DO NOTHING;

INSERT INTO public.academic_sections (academic_year_id, term_id, code, name, year_of_study, department_id, programme_id, cohort_id)
SELECT t.academic_year_id, t.id, v.code, v.name, v.year_of_study, p.department_id, p.id, c.id
FROM (VALUES
${valuesList(timetable.sections.map((section) => [section.code, section.name, section.yearOfStudy, section.programmeCode, section.cohortLabel]))}
) AS v(code, name, year_of_study, programme_code, cohort_label)
JOIN public.academic_terms t ON t.status = 'active'
JOIN public.academic_programmes p ON p.code = v.programme_code
JOIN public.admission_cohorts c ON c.programme_id = p.id AND c.label = v.cohort_label
ON CONFLICT DO NOTHING;

INSERT INTO public.faculty_profiles (id, display_name, staff_identifier, department, department_id, institution_id)
SELECT u.id, v.display_name, v.staff_identifier, v.department, d.id, d.institution_id
FROM (VALUES
${valuesList([...timetable.faculty.map((member) => [member.email, member.name, member.staff, member.department]), [HOD.email, HOD.name, HOD.staff, HOD.department], [SUSPENDED_FACULTY.email, SUSPENDED_FACULTY.name, SUSPENDED_FACULTY.staff, SUSPENDED_FACULTY.department]])}
) AS v(email, display_name, staff_identifier, department)
JOIN auth.users u ON lower(u.email) = v.email
JOIN public.departments d ON d.code = v.department
ON CONFLICT DO NOTHING;

INSERT INTO public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
SELECT u.id, 'admin', i.id, 'active', u.id, now()
FROM auth.users u
CROSS JOIN public.institutions i
WHERE lower(u.email) = ${quote(ADMIN_EMAIL)} AND i.code = ${quote(INSTITUTION.code)}
ON CONFLICT (user_id) DO NOTHING;

-- Every authoritative faculty profile receives the Faculty role. Suspended development accounts
-- are seeded separately below with account_status = 'suspended'.
INSERT INTO public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
SELECT u.id, 'faculty', d.institution_id, 'active', u.id, now()
FROM public.faculty_profiles fp
JOIN auth.users u ON u.id = fp.id
JOIN public.departments d ON d.id = fp.department_id
WHERE lower(u.email) <> ${quote(SUSPENDED_FACULTY.email)}
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
SELECT u.id, 'faculty', d.institution_id, 'suspended', u.id, now()
FROM auth.users u
JOIN public.faculty_profiles fp ON fp.id = u.id
JOIN public.departments d ON d.id = fp.department_id
WHERE lower(u.email) = ${quote(SUSPENDED_FACULTY.email)}
ON CONFLICT (user_id) DO UPDATE SET account_status = 'suspended' WHERE public.user_roles.account_status <> 'suspended';

-- HOD appointments: one active assignment per department, never duplicated on re-run.
INSERT INTO public.department_hod_assignments (department_id, hod_user_id, is_active)
SELECT d.id, u.id, true
FROM (VALUES
${valuesList(HOD_APPOINTMENTS.map((appointment) => [appointment.department, appointment.email]))}
) AS v(department_code, email)
JOIN public.departments d ON d.code = v.department_code
JOIN auth.users u ON lower(u.email) = v.email
WHERE NOT EXISTS (
  SELECT 1 FROM public.department_hod_assignments a WHERE a.department_id = d.id AND a.is_active
)
ON CONFLICT DO NOTHING;

UPDATE public.user_roles ur
   SET role = 'hod', updated_at = now()
  FROM auth.users u
 WHERE u.id = ur.user_id
   AND lower(u.email) IN (${HOD_APPOINTMENTS.map((appointment) => quote(appointment.email)).join(', ')})
   AND ur.role <> 'hod'
   AND EXISTS (SELECT 1 FROM public.department_hod_assignments a WHERE a.hod_user_id = u.id AND a.is_active);

INSERT INTO public.student_profiles (id, display_name, registration_number, admission_cohort_id)
SELECT u.id, v.display_name, v.registration_number, c.id
FROM (VALUES
${valuesList(STUDENTS.map((student) => [student.email, student.name, student.registration, DEPARTMENTS.find((department) => department.code === student.department).programmeCode, COHORTS_BY_YEAR[student.cohortYear - 1][1]]))}
) AS v(email, display_name, registration_number, programme_code, cohort_label)
JOIN auth.users u ON lower(u.email) = v.email
JOIN public.academic_programmes p ON p.code = v.programme_code
JOIN public.admission_cohorts c ON c.programme_id = p.id AND c.label = v.cohort_label
ON CONFLICT DO NOTHING;

INSERT INTO public.section_enrollments (section_id, term_id, student_id, is_active)
SELECT s.id, s.term_id, sp.id, true
FROM (VALUES
${valuesList(STUDENTS.map((student) => [student.registration, `${student.department}-Y${student.year}-${student.sectionLetter}`]))}
) AS v(registration_number, section_code)
JOIN public.student_profiles sp ON sp.registration_number = v.registration_number
JOIN public.academic_terms t ON t.status = 'active'
JOIN public.academic_sections s ON s.code = v.section_code AND s.term_id = t.id
ON CONFLICT DO NOTHING;

INSERT INTO public.user_roles (user_id, role, institution_id, account_status, granted_by, updated_at)
SELECT sp.id, 'student', d.institution_id, 'active', sp.id, now()
FROM public.student_profiles sp
JOIN public.admission_cohorts c ON c.id = sp.admission_cohort_id
JOIN public.academic_programmes p ON p.id = c.programme_id
JOIN public.departments d ON d.id = p.department_id
ON CONFLICT (user_id) DO NOTHING;

`);

const roomRows = rooms.all
  .map((room) => `  (${quote(room.code)}, ${quote(room.name)}, ${quote(room.building)}, ${room.floor}, ${room.capacity}, ARRAY[${room.equipment.map(quote).join(', ')}]::text[], ${quote(room.category)}, 'available', true)`)
  .join(',\n');
sql.push(`INSERT INTO public.rooms (code, name, building, floor, capacity, equipment, category, operational_status, is_active)
VALUES
${roomRows}
ON CONFLICT DO NOTHING;`);

sql.push(`WITH src(section_code, subject_code, staff_identifier, room_code, day_of_week, period_number) AS (VALUES
${valuesList(timetable.entries.map((entry) => [entry.sectionCode, entry.subjectCode, entry.staff, entry.roomCode, entry.day, entry.period]))}
)
INSERT INTO public.timetable_entries (term_id, section_id, subject_id, academic_period_id, day_of_week, period, subject, faculty_id, room_id, starts_at, ends_at, is_active)
SELECT t.id, s.id, su.id, p.id, src.day_of_week, p.period_number, su.name, f.id, r.id, p.starts_at, p.ends_at, true
FROM src
JOIN public.academic_terms t ON t.name = ${quote(ACTIVE_TERM)} AND t.status = 'active'
JOIN public.academic_sections s ON s.term_id = t.id AND s.code = src.section_code
JOIN public.academic_subjects su ON su.code = src.subject_code
JOIN public.academic_periods p ON p.term_id = t.id AND p.period_number = src.period_number
JOIN auth.users teacher ON lower(teacher.email) = lower(src.staff_identifier) || '@northstar.dev'
JOIN public.faculty_profiles f ON f.id = teacher.id
JOIN public.rooms r ON r.code = src.room_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.timetable_entries e
  WHERE e.term_id = t.id AND e.section_id = s.id AND e.day_of_week = src.day_of_week AND e.period = p.period_number
)
ON CONFLICT DO NOTHING;`);

sql.push(`INSERT INTO public.timetable_completeness (term_id, scope_type, status, published_at)
SELECT t.id, 'institution', 'published', now()
FROM public.academic_terms t
WHERE t.name = ${quote(ACTIVE_TERM)} AND t.status = 'active'
ON CONFLICT DO NOTHING;

INSERT INTO public.timetable_completeness (term_id, scope_type, section_id, status)
SELECT t.id, 'section', s.id, 'complete'
FROM public.academic_sections s
JOIN public.academic_terms t ON t.id = s.term_id
WHERE t.name = ${quote(ACTIVE_TERM)} AND t.status = 'active'
ON CONFLICT DO NOTHING;`);

sql.push(`INSERT INTO public.room_closures (room_id, reason, starts_at, ends_at, created_by)
SELECT r.id, 'Scheduled maintenance', '2026-12-29T09:00:00+05:30'::timestamptz, '2026-12-29T16:00:00+05:30'::timestamptz, u.id
FROM public.rooms r
JOIN auth.users u ON lower(u.email) = ${quote(ADMIN_EMAIL)}
WHERE r.code = 'L-105'
  AND NOT EXISTS (SELECT 1 FROM public.room_closures c WHERE c.room_id = r.id AND c.reason = 'Scheduled maintenance');`);

const SEEDED_BOOKINGS = [
  ['B3-305', 'fac-cse-01@northstar.dev', 'Project review meeting', 'Faculty review', '2026-12-28T14:10:00+05:30', '2026-12-28T15:00:00+05:30', 'confirmed', 'DEV-C001'],
  ['B3-306', 'fac-it-02@northstar.dev', 'Industry guest lecture', 'Department event', '2026-12-29T11:40:00+05:30', '2026-12-29T12:30:00+05:30', 'confirmed', 'DEV-C002'],
  ['B3-307', 'fac-ece-03@northstar.dev', 'Placement briefing', 'Student support', '2026-12-18T13:20:00+05:30', '2026-12-18T14:10:00+05:30', 'completed', 'DEV-C003'],
  ['B3-305', 'fac-cse-01@northstar.dev', 'Department seminar', 'Department event', '2026-12-22T15:10:00+05:30', '2026-12-22T16:00:00+05:30', 'cancelled', 'DEV-C004'],
];
sql.push(`INSERT INTO public.bookings (room_id, user_id, title, purpose, starts_at, ends_at, status, confirmation_code, booking_type)
SELECT r.id, u.id, v.title, v.purpose, v.starts_at::timestamptz, v.ends_at::timestamptz, v.status, v.confirmation_code, 'normal'
FROM (VALUES
${valuesList(SEEDED_BOOKINGS)}
) AS v(room_code, email, title, purpose, starts_at, ends_at, status, confirmation_code)
JOIN public.rooms r ON r.code = v.room_code
JOIN auth.users u ON lower(u.email) = v.email
ON CONFLICT DO NOTHING;

COMMIT;
`);

const output = join(here, 'development_seed.sql');
writeFileSync(output, sql.join('\n'));

const accounts = [
  { email: ADMIN_EMAIL, displayName: 'Northstar Administrator' },
  { email: HOD.email, displayName: HOD.name },
  ...STUDENTS.map((student) => ({ email: student.email, displayName: student.name })),
  ...timetable.faculty.map((member) => ({ email: member.email, displayName: member.name })),
  { email: SUSPENDED_FACULTY.email, displayName: SUSPENDED_FACULTY.name },
  { email: UNASSIGNED_ACCOUNT.email, displayName: UNASSIGNED_ACCOUNT.name },
];
writeFileSync(join(here, 'development_accounts.json'), `${JSON.stringify(accounts, null, 2)}\n`);
console.log(`wrote ${output}`);
console.log(`classrooms=${rooms.classrooms.length} laboratories=${rooms.laboratories.length} seminarHalls=${rooms.seminarHalls.length}`);
console.log(`sections=${timetable.sections.length} subjects=${timetable.subjects.length} faculty=${timetable.faculty.length} timetableEntries=${timetable.entries.length}`);
