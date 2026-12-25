import {
  buildAcademicStructure,
  formatSectionIdentity,
  groupSectionsByYear,
  programmeYearOptions,
  resolveDepartmentMembership,
  validateAdmissionCohort,
  validateDepartment,
  validateInstitution,
  validateProgramme,
  validateSectionStructure,
} from './academicStructure';

test('structure validation requires configured parents instead of assuming a fixed hierarchy', () => {
  expect(validateInstitution({ code: '', name: 'Northstar Institute' })).toMatch(/code and name/i);
  expect(validateInstitution({ code: 'NSI', name: 'Northstar Institute' })).toBe('');
  expect(validateDepartment({ code: 'IT', name: 'Information Technology' })).toMatch(/institution/i);
  expect(validateDepartment({ institutionId: 'i1', code: 'IT', name: 'Information Technology' })).toBe('');
  expect(validateProgramme({ departmentId: 'd1', code: 'BTECH-IT', name: 'B.Tech IT', durationYears: 0 })).toMatch(/whole number/i);
  expect(validateProgramme({ departmentId: 'd1', code: 'BTECH-IT', name: 'B.Tech IT', durationYears: '4' })).toBe('');
  expect(validateAdmissionCohort({ label: '2026 intake' })).toMatch(/programme/i);
  expect(validateAdmissionCohort({ programmeId: 'p1', label: '2026 intake' })).toBe('');
});

test('programme duration is configurable and is not hardcoded to four years', () => {
  expect(programmeYearOptions({ duration_years: 4 })).toEqual([1, 2, 3, 4]);
  expect(programmeYearOptions({ duration_years: 5 })).toEqual([1, 2, 3, 4, 5]);
  expect(programmeYearOptions({ duration_years: 2 })).toEqual([1, 2]);
  expect(programmeYearOptions({ duration_years: 6 })).toHaveLength(6);
  expect(programmeYearOptions({})).toEqual([]);
  expect(programmeYearOptions({ duration_years: 0 })).toEqual([]);
});

test('section relationships must stay consistent with programme, cohort and duration', () => {
  const programmes = [{ id: 'p1', department_id: 'd1', duration_years: 3 }, { id: 'p2', department_id: 'd2', duration_years: 5 }];
  const cohorts = [{ id: 'c1', programme_id: 'p1', label: '2026 intake' }];

  expect(validateSectionStructure({ cohortId: 'c1', programmes, cohorts })).toMatch(/programme/i);
  expect(validateSectionStructure({ programmeId: 'p1', programmes, cohorts })).toMatch(/department/i);
  expect(validateSectionStructure({ departmentId: 'd2', programmeId: 'p1', programmes, cohorts })).toMatch(/different department/i);
  expect(validateSectionStructure({ departmentId: 'd1', programmeId: 'p1', cohortId: 'c1', yearOfStudy: 4, programmes, cohorts })).toMatch(/duration of 3 years/i);
  expect(validateSectionStructure({ departmentId: 'd1', programmeId: 'p1', cohortId: 'c1', yearOfStudy: 3, programmes, cohorts })).toBe('');
  expect(validateSectionStructure({ departmentId: 'd2', programmeId: 'p2', cohorts, cohortId: 'c1', programmes })).toMatch(/different programme/i);
  expect(validateSectionStructure({ departmentId: 'd2', programmeId: 'p2', yearOfStudy: 5, programmes, cohorts })).toBe('');
  expect(validateSectionStructure({ yearOfStudy: 0, programmes, cohorts })).toMatch(/whole number/i);
});

test('groups any number of sections per year and keeps unrecorded years separate', () => {
  const sections = [
    { id: 's4', code: 'IT-D', year_of_study: 1 },
    { id: 's1', code: 'IT-A', year_of_study: 2 },
    { id: 's2', code: 'IT-B', year_of_study: 2 },
    { id: 's3', code: 'IT-C', year_of_study: 2 },
    { id: 'sx', code: 'UNKNOWN' },
  ];
  const grouped = groupSectionsByYear(sections);
  expect(grouped.map((group) => group.yearOfStudy)).toEqual([1, 2, null]);
  expect(grouped[0].sections.map((section) => section.code)).toEqual(['IT-D']);
  expect(grouped[1].sections.map((section) => section.code)).toEqual(['IT-A', 'IT-B', 'IT-C']);
  expect(grouped[2].sections.map((section) => section.code)).toEqual(['UNKNOWN']);
});

test('builds the institution → department → programme → cohort → year → section hierarchy from stored data', () => {
  const institutions = [{ id: 'i1', code: 'NSI', name: 'Northstar Institute' }];
  const departments = [{ id: 'd1', institution_id: 'i1', code: 'IT', name: 'Information Technology' }];
  const programmes = [{ id: 'p1', department_id: 'd1', code: 'BTECH-IT', name: 'B.Tech IT', duration_years: 4 }];
  const cohorts = [{ id: 'c1', programme_id: 'p1', label: '2026 intake' }];
  const sections = [];
  for (let year = 1; year <= 4; year += 1) {
    ['A', 'B', 'C', 'D'].forEach((code) => {
      sections.push({ id: `y${year}-${code}`, department_id: 'd1', programme_id: 'p1', cohort_id: 'c1', year_of_study: year, code: `IT-${year}${code}`, name: `Year ${year} Section ${code}` });
    });
  }

  const structure = buildAcademicStructure({ institutions, departments, programmes, cohorts, sections });
  expect(structure.totals).toEqual({ institutions: 1, departments: 1, programmes: 1, cohorts: 1, sections: 16, years: 4 });
  const departmentTree = structure.institutions[0].departments[0];
  expect(departmentTree.department.code).toBe('IT');
  const cohortTree = departmentTree.programmes[0].cohorts[0];
  expect(cohortTree.cohort.label).toBe('2026 intake');
  expect(cohortTree.years.map((group) => group.yearOfStudy)).toEqual([1, 2, 3, 4]);
  expect(cohortTree.years.every((group) => group.sections.length === 4)).toBe(true);

  const compact = buildAcademicStructure({
    departments: [{ id: 'd2', code: 'MGT', name: 'Management' }],
    programmes: [{ id: 'p2', department_id: 'd2', code: 'BBA', name: 'BBA', duration_years: 3 }],
    cohorts: [{ id: 'c2', programme_id: 'p2', label: '2025 intake' }],
    sections: [
      { id: 'a', department_id: 'd2', programme_id: 'p2', cohort_id: 'c2', year_of_study: 1, code: 'BBA-A' },
      { id: 'b', department_id: 'd2', programme_id: 'p2', cohort_id: 'c2', year_of_study: 3, code: 'BBA-B' },
    ],
  });
  expect(compact.totals.sections).toBe(2);
  expect(compact.departments[0].programmes[0].cohorts[0].years.map((group) => group.yearOfStudy)).toEqual([1, 3]);
});

test('department membership is derived only from authoritative department references', () => {
  const membership = resolveDepartmentMembership({
    departmentId: 'd1',
    facultyProfiles: [
      { id: 'f1', department_id: 'd1' },
      { id: 'f2', department_id: 'd2' },
      { id: 'f3', department: 'IT free text' },
    ],
    sections: [
      { id: 's1', department_id: 'd1' },
      { id: 's2', department_id: 'd2' },
    ],
  });
  expect(membership).toEqual({ facultyIds: ['f1'], sectionIds: ['s1'] });
  expect(resolveDepartmentMembership({ departmentId: 'd3', facultyProfiles: [{ id: 'f1', department_id: 'd1' }], sections: [] })).toEqual({});
  expect(resolveDepartmentMembership({ departmentId: null })).toEqual({});
});

test('section identity separates programme, cohort, year and section code', () => {
  const section = { code: 'IT-2A', year_of_study: 2 };
  expect(formatSectionIdentity(section, {
    programme: { code: 'BTECH-IT' },
    cohort: { label: '2025 intake' },
  })).toBe('BTECH-IT · 2025 intake · Year 2 · IT-2A');
  expect(formatSectionIdentity(section)).toBe('No programme · No cohort · Year 2 · IT-2A');
});
