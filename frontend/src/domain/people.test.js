import {
  buildPeopleDirectory,
  filterFaculty,
  filterStudents,
  programmesForDepartment,
  sectionsForProgramme,
  yearOptionsFromSections,
} from './people';

const fixture = {
  departments: [
    { id: 'd-it', code: 'IT', name: 'Information Technology' },
    { id: 'd-cse', code: 'CSE', name: 'Computer Science' },
  ],
  programmes: [
    { id: 'p-it', department_id: 'd-it', code: 'BTECH-IT', name: 'B.Tech IT', is_active: true },
    { id: 'p-cse', department_id: 'd-cse', code: 'BTECH-CSE', name: 'B.Tech CSE', is_active: true },
  ],
  cohorts: [
    { id: 'c-2026-it', programme_id: 'p-it', label: '2026 Intake' },
    { id: 'c-2025-it', programme_id: 'p-it', label: '2025 Intake' },
    { id: 'c-2026-cse', programme_id: 'p-cse', label: '2026 Intake' },
  ],
  terms: [{ id: 't1', name: 'Semester 2', status: 'active' }],
  sections: [
    { id: 's-a', term_id: 't1', code: 'IT-Y1-A', name: 'IT Year 1 A', year_of_study: 1, department_id: 'd-it', programme_id: 'p-it', cohort_id: 'c-2026-it', is_active: true },
    { id: 's-b', term_id: 't1', code: 'IT-Y1-B', name: 'IT Year 1 B', year_of_study: 1, department_id: 'd-it', programme_id: 'p-it', cohort_id: 'c-2026-it', is_active: true },
    { id: 's-y2', term_id: 't1', code: 'IT-Y2-A', name: 'IT Year 2 A', year_of_study: 2, department_id: 'd-it', programme_id: 'p-it', cohort_id: 'c-2025-it', is_active: true },
    { id: 's-cse', term_id: 't1', code: 'CSE-Y1-B', name: 'CSE Year 1 B', year_of_study: 1, department_id: 'd-cse', programme_id: 'p-cse', cohort_id: 'c-2026-cse', is_active: true },
  ],
  facultyProfiles: [
    { id: 'f1', display_name: 'Prof. Anil Kumar', staff_identifier: 'AKIT01', department: 'IT', department_id: 'd-it' },
    { id: 'f2', display_name: 'Prof. Divya Nair', staff_identifier: 'DNIT02', department: 'IT', department_id: 'd-it' },
    { id: 'f3', display_name: 'Dr. Arjun Mehta', staff_identifier: 'AMCS01', department: 'CSE', department_id: 'd-cse' },
  ],
  studentProfiles: [
    { id: 'u1', display_name: 'Aarav Sharma', registration_number: 'NSIT-2026-IT-0001', admission_cohort_id: 'c-2026-it' },
    { id: 'u2', display_name: 'Isha Nair', registration_number: 'NSIT-2026-IT-0002', admission_cohort_id: 'c-2026-it' },
    { id: 'u3', display_name: 'Rohan Verma', registration_number: 'NSIT-2025-IT-0001', admission_cohort_id: 'c-2025-it' },
    { id: 'u4', display_name: 'Kabir Singh', registration_number: 'NSIT-2026-CSE-0001', admission_cohort_id: 'c-2026-cse' },
  ],
  enrollments: [
    { id: 'e1', student_id: 'u1', section_id: 's-a', term_id: 't1', is_active: true },
    { id: 'e2', student_id: 'u2', section_id: 's-b', term_id: 't1', is_active: true },
    { id: 'e3', student_id: 'u3', section_id: 's-y2', term_id: 't1', is_active: true },
    { id: 'e4', student_id: 'u4', section_id: 's-cse', term_id: 't1', is_active: true },
  ],
  roleAssignments: [
    { user_id: 'u1', role: 'student', account_status: 'active' },
    { user_id: 'u2', role: 'student', account_status: 'suspended' },
    { user_id: 'u3', role: 'student', account_status: 'active' },
    { user_id: 'u4', role: 'student', account_status: 'active' },
    { user_id: 'f1', role: 'hod', account_status: 'active' },
    { user_id: 'f2', role: 'faculty', account_status: 'active' },
    { user_id: 'f3', role: 'faculty', account_status: 'active' },
  ],
  departmentAssignments: [{ id: 'hod-1', department_id: 'd-it', hod_user_id: 'f1', is_active: true }],
};

describe('buildPeopleDirectory', () => {
  const directory = buildPeopleDirectory(fixture);

  test('resolves each student through admission cohort, programme, section and role', () => {
    const aarav = directory.students.find((row) => row.id === 'u1');
    expect(aarav).toMatchObject({
      name: 'Aarav Sharma', registrationNumber: 'NSIT-2026-IT-0001',
      departmentId: 'd-it', departmentCode: 'IT', programmeId: 'p-it', cohortLabel: '2026 Intake',
      yearOfStudy: 1, sectionCode: 'IT-Y1-A', accountStatus: 'active', role: 'student',
    });
    expect(directory.students.find((row) => row.id === 'u2').accountStatus).toBe('suspended');
    expect(directory.students.find((row) => row.id === 'u4').departmentCode).toBe('CSE');
  });

  test('students in different sections of the same year stay distinct', () => {
    const yearOne = filterStudents(directory.students, { departmentId: 'd-it', year: 1 });
    expect(yearOne.map((row) => row.sectionCode).sort()).toEqual(['IT-Y1-A', 'IT-Y1-B']);
  });

  test('faculty rows carry department, role and HOD status', () => {
    expect(directory.faculty.find((row) => row.id === 'f1')).toMatchObject({ staffIdentifier: 'AKIT01', departmentCode: 'IT', role: 'hod', isHod: true });
    expect(directory.faculty.find((row) => row.id === 'f2')).toMatchObject({ role: 'faculty', isHod: false });
  });

  test('HOD tab lists current assignment and only active same-department faculty as candidates', () => {
    const it = directory.hods.find((row) => row.departmentId === 'd-it');
    expect(it).toMatchObject({ hodUserId: 'f1', hodName: 'Prof. Anil Kumar', assignmentId: 'hod-1' });
    expect(it.candidates.map((row) => row.id)).toEqual(['f1', 'f2']);
    const cse = directory.hods.find((row) => row.departmentId === 'd-cse');
    expect(cse.assignmentId).toBeNull();
    expect(cse.candidates.map((row) => row.id)).toEqual(['f3']);
  });
});

describe('people filters and option helpers', () => {
  const directory = buildPeopleDirectory(fixture);

  test('student search matches name or registration number', () => {
    expect(filterStudents(directory.students, { query: 'isha' }).map((row) => row.id)).toEqual(['u2']);
    expect(filterStudents(directory.students, { query: '2025-IT' }).map((row) => row.id)).toEqual(['u3']);
    expect(filterStudents(directory.students, { departmentId: 'd-cse' }).map((row) => row.id)).toEqual(['u4']);
  });

  test('faculty search matches name or staff identifier', () => {
    expect(filterFaculty(directory.faculty, { query: 'DNIT02' }).map((row) => row.id)).toEqual(['f2']);
    expect(filterFaculty(directory.faculty, { departmentId: 'd-cse' }).map((row) => row.id)).toEqual(['f3']);
  });

  test('programme, section and year options derive from configured records only', () => {
    expect(programmesForDepartment(fixture.programmes, 'd-it').map((row) => row.id)).toEqual(['p-it']);
    expect(sectionsForProgramme(fixture.sections, 'p-it').map((row) => row.code)).toEqual(['IT-Y1-A', 'IT-Y1-B', 'IT-Y2-A']);
    expect(yearOptionsFromSections(fixture.sections)).toEqual([1, 2]);
    expect(yearOptionsFromSections([])).toEqual([]);
  });
});

test('compact IDs follow admission year, study year and active assignment', () => {
  const directory = buildPeopleDirectory({
    ...fixture,
    years: [{ id: 'admission', starts_on: '2026-07-01' }],
    cohorts: fixture.cohorts.map(c => c.id === 'c-2025-it' ? { ...c, admission_academic_year_id: 'admission' } : c),
  });
  expect(filterStudents(directory.students, { query: 'st26y2it0001' })).toMatchObject([
    { id: 'u3', academicLabel: 'B.Tech IT Y2 A', registrationNumber: 'NSIT-2025-IT-0001' },
  ]);
  expect(filterFaculty(directory.faculty, { query: 'hodit01' })).toMatchObject([{ id: 'f1' }]);
  expect(directory.hods.find(row => row.departmentCode === 'IT').hodDirectoryId).toBe('HOD IT 01');
});

test('duplicate suffixes and legacy nonnumeric IDs remain distinct regardless of input order', () => {
  const staff = ['FAC-IT-07', 'OTHER07', 'FAC-IT-HOD'].map((staff_identifier, i) =>
    ({ id: 'f' + (i + 1), department_id: 'd-it', staff_identifier }));
  const ids = facultyProfiles => buildPeopleDirectory({ ...fixture, facultyProfiles }).faculty
    .map(row => [row.id, row.directoryId]).sort();
  expect(ids(staff)).toEqual([['f1', 'HOD IT 07'], ['f2', 'FAC IT 01'], ['f3', 'FAC IT 02']]);
  expect(ids([...staff].reverse())).toEqual(ids(staff));
  expect(ids(staff.map(person => ({ ...person, department_id: null })))[0][1]).toBe('FAC-IT-07');
});

test('student IDs avoid collisions with existing numbers even when enrolment is missing', () => {
  const { students } = buildPeopleDirectory({
    ...fixture,
    studentProfiles: [
      ...fixture.studentProfiles,
      { id: 'unassigned', registration_number: 'ST26Y1IT0001' },
    ],
  });
  expect(new Set(students.map(row => row.directoryId)).size).toBe(students.length);
  expect(students.find(row => row.id === 'unassigned').directoryId).toBe('ST26Y1IT0001');
  expect(students.find(row => row.id === 'u1').directoryId).toBe('ST26Y1IT0003');
});
