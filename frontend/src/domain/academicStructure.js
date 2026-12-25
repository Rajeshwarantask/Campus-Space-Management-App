/*
 * Institutional academic structure:
 * Institution → Departments → Academic programmes → Admission cohorts → Years of study → Sections → Students.
 *
 * Academic years and terms (when a programme is taught) are calendar records and stay separate from
 * a student's year of study (how far through a programme the cohort has progressed). Academic
 * sections are student groups, never physical rooms; rooms are referenced only by timetable
 * entries and scheduled resource assignments.
 *
 * No count of departments, programmes, cohorts, years or sections is assumed. Every list below is
 * derived from configured records, so a department can run four sections per year, two, or sixteen.
 */

const text = (value) => (typeof value === 'string' ? value.trim() : '');

export function validateInstitution({ code, name } = {}) {
  if (!text(code) || !text(name)) return 'Enter both an institution code and name.';
  return '';
}

export function validateDepartment({ institutionId, code, name } = {}) {
  if (!text(institutionId)) return 'Create or choose an institution before adding a department.';
  if (!text(code) || !text(name)) return 'Enter both a department code and name.';
  return '';
}

export function validateProgramme({ departmentId, code, name, durationYears } = {}) {
  if (!text(departmentId)) return 'Choose a department for the programme.';
  if (!text(code) || !text(name)) return 'Enter both a programme code and name.';
  const duration = Number(durationYears);
  if (!Number.isInteger(duration) || duration < 1) return 'Programme duration must be a whole number of years (1 or more).';
  return '';
}

export function validateAdmissionCohort({ programmeId, label } = {}) {
  if (!text(programmeId)) return 'Choose a programme for the admission cohort.';
  if (!text(label)) return 'Enter an admission cohort label.';
  return '';
}

export function validateSectionStructure({ departmentId, programmeId, cohortId, yearOfStudy, programmes = [], cohorts = [] } = {}) {
  if (cohortId && !programmeId) return 'Choose an academic programme before linking an admission cohort.';
  if (programmeId && !departmentId) return 'Choose a department before linking an academic programme.';

  const programme = programmeId ? (programmes || []).find((item) => item && item.id === programmeId) : null;
  if (programme && programme.department_id && departmentId && programme.department_id !== departmentId) {
    return 'The selected programme belongs to a different department.';
  }

  const cohort = cohortId ? (cohorts || []).find((item) => item && item.id === cohortId) : null;
  if (cohort && cohort.programme_id && cohort.programme_id !== programmeId) {
    return 'The selected admission cohort belongs to a different programme.';
  }

  if (yearOfStudy !== '' && yearOfStudy !== null && yearOfStudy !== undefined) {
    const year = Number(yearOfStudy);
    if (!Number.isInteger(year) || year < 1) return 'Year of study must be a whole number of 1 or more.';
    const duration = Number(programme?.duration_years);
    if (Number.isInteger(duration) && duration >= 1 && year > duration) {
      return `Year of study cannot exceed the programme duration of ${duration} year${duration === 1 ? '' : 's'}.`;
    }
  }
  return '';
}

// Year options come from the configured programme duration; nothing here assumes four years.
export function programmeYearOptions(programme) {
  const duration = Number(programme?.duration_years);
  if (!Number.isInteger(duration) || duration < 1) return [];
  return Array.from({ length: duration }, (_, index) => index + 1);
}

export function groupSectionsByYear(sections = []) {
  const groups = new Map();
  (sections || []).forEach((section) => {
    if (!section) return;
    const raw = section.year_of_study;
    const year = raw === null || raw === undefined || raw === '' ? null : Number(raw);
    const valid = Number.isInteger(year) && year >= 1;
    const key = valid ? String(year) : 'unassigned';
    if (!groups.has(key)) groups.set(key, { yearOfStudy: valid ? year : null, sections: [] });
    groups.get(key).sections.push(section);
  });
  return [...groups.values()]
    .map((group) => ({
      ...group,
      sections: group.sections.slice().sort((left, right) => `${left.code || left.name || ''}`.localeCompare(`${right.code || right.name || ''}`)),
    }))
    .sort((left, right) => {
      if (left.yearOfStudy === null) return 1;
      if (right.yearOfStudy === null) return -1;
      return left.yearOfStudy - right.yearOfStudy;
    });
}

export function buildAcademicStructure({ institutions = [], departments = [], programmes = [], cohorts = [], sections = [] } = {}) {
  const sectionYears = (list) => groupSectionsByYear(list);
  const programmesFor = (departmentId) => (programmes || [])
    .filter((programme) => programme && programme.department_id === departmentId)
    .map((programme) => ({
      programme,
      cohorts: (cohorts || [])
        .filter((cohort) => cohort && cohort.programme_id === programme.id)
        .map((cohort) => ({
          cohort,
          years: sectionYears((sections || []).filter((section) => section && section.cohort_id === cohort.id)),
        })),
      unassignedYears: sectionYears((sections || []).filter((section) => section && section.programme_id === programme.id && !section.cohort_id)),
    }));
  const departmentsTree = (departments || []).map((department) => ({
    department,
    programmes: programmesFor(department.id),
    unassignedYears: sectionYears((sections || []).filter((section) => section && section.department_id === department.id && !section.programme_id)),
  }));

  return {
    institutions: (institutions || []).map((institution) => ({
      institution,
      departments: departmentsTree.filter((entry) => entry.department.institution_id === institution.id),
    })),
    departments: departmentsTree,
    unassignedYears: sectionYears((sections || []).filter((section) => section && !section.department_id)),
    totals: {
      institutions: (institutions || []).length,
      departments: (departments || []).length,
      programmes: (programmes || []).length,
      cohorts: (cohorts || []).length,
      sections: (sections || []).length,
      years: new Set((sections || [])
        .map((section) => section?.year_of_study)
        .filter((year) => year !== null && year !== undefined && year !== '' && Number.isInteger(Number(year)) && Number(year) >= 1)).size,
    },
  };
}

// Authoritative department membership comes only from stored department references on faculty
// profiles and academic sections. Rooms are deliberately excluded: a department teaching in a
// room does not make that room department-owned.
export function resolveDepartmentMembership({ departmentId, facultyProfiles = [], sections = [] } = {}) {
  if (!departmentId) return {};
  const facultyIds = (facultyProfiles || [])
    .filter((profile) => profile && profile.department_id === departmentId && profile.id)
    .map((profile) => profile.id);
  const sectionIds = (sections || [])
    .filter((section) => section && section.department_id === departmentId && section.id)
    .map((section) => section.id);
  return {
    ...(facultyIds.length ? { facultyIds } : {}),
    ...(sectionIds.length ? { sectionIds } : {}),
  };
}

export function formatSectionIdentity(section, { programme, cohort } = {}) {
  if (!section) return 'Section';
  const parts = [
    programme?.code || programme?.name || 'No programme',
    cohort?.label || 'No cohort',
    section.year_of_study ? `Year ${section.year_of_study}` : 'Year not recorded',
    section.code || section.name || 'Section',
  ];
  return parts.join(' · ');
}
