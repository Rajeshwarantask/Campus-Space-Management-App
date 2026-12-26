/*
 * Institutional people directory derived from authoritative records only:
 * student_profiles + admission_cohorts + section_enrollments + user_roles, and
 * faculty_profiles + department_hod_assignments + user_roles.
 *
 * No count of departments, programmes, years or sections is assumed; every list comes from the
 * records the signed-in account is allowed to read.
 */
const list = (value) => (Array.isArray(value) ? value : []);

export function buildPeopleDirectory({
  departments = [], programmes = [], cohorts = [], sections = [], terms = [],
  facultyProfiles = [], studentProfiles = [], enrollments = [], roleAssignments = [], departmentAssignments = [],
} = {}) {
  const departmentById = new Map(list(departments).map((row) => [row.id, row]));
  const programmeById = new Map(list(programmes).map((row) => [row.id, row]));
  const cohortById = new Map(list(cohorts).map((row) => [row.id, row]));
  const sectionById = new Map(list(sections).map((row) => [row.id, row]));
  const roleByUser = new Map(list(roleAssignments).map((row) => [row.user_id, row]));
  const activeAssignments = list(departmentAssignments).filter((row) => row && row.is_active !== false && row.hod_user_id);
  const activeTerm = list(terms).find((term) => term && term.status === 'active') || null;

  const students = list(studentProfiles).map((profile) => {
    const role = roleByUser.get(profile.id) || null;
    const cohort = profile.admission_cohort_id ? cohortById.get(profile.admission_cohort_id) : null;
    const programme = cohort ? programmeById.get(cohort.programme_id) : null;
    const programmeDepartment = programme ? departmentById.get(programme.department_id) : null;
    const studentEnrollments = list(enrollments).filter((row) => row && row.student_id === profile.id && row.is_active !== false);
    const enrollment = (activeTerm && studentEnrollments.find((row) => row.term_id === activeTerm.id)) || studentEnrollments[0] || null;
    const section = enrollment ? sectionById.get(enrollment.section_id) : null;
    const sectionDepartment = section ? departmentById.get(section.department_id) : null;
    const department = sectionDepartment || programmeDepartment || null;
    return {
      id: profile.id,
      name: profile.display_name || 'Student',
      registrationNumber: profile.registration_number || '',
      departmentId: department?.id || null,
      departmentName: department?.name || '',
      departmentCode: department?.code || '',
      programmeId: programme?.id || section?.programme_id || null,
      programmeName: programme?.name || '',
      programmeCode: programme?.code || '',
      cohortId: cohort?.id || section?.cohort_id || null,
      cohortLabel: cohort?.label || '',
      yearOfStudy: section?.year_of_study ?? null,
      sectionId: section?.id || null,
      sectionCode: section?.code || '',
      sectionName: section?.name || '',
      termId: enrollment?.term_id || null,
      enrollmentRecordId: enrollment?.id || null,
      accountStatus: role?.account_status || 'unassigned',
      role: role?.role || null,
    };
  }).sort((left, right) => `${left.registrationNumber || left.name}`.localeCompare(`${right.registrationNumber || right.name}`));

  const faculty = list(facultyProfiles).map((profile) => {
    const role = roleByUser.get(profile.id) || null;
    const department = (profile.department_id && departmentById.get(profile.department_id))
      || list(departments).find((row) => row.code === profile.department)
      || null;
    const assignment = activeAssignments.find((row) => row.hod_user_id === profile.id) || null;
    return {
      id: profile.id,
      name: profile.display_name || 'Faculty member',
      staffIdentifier: profile.staff_identifier || '',
      departmentId: department?.id || profile.department_id || null,
      departmentName: department?.name || '',
      departmentCode: department?.code || profile.department || '',
      accountStatus: role?.account_status || 'unassigned',
      role: role?.role || null,
      isHod: Boolean(assignment),
      hodAssignmentId: assignment?.id || null,
      hodDepartmentId: assignment?.department_id || null,
    };
  }).sort((left, right) => `${left.name}`.localeCompare(`${right.name}`));

  const hods = list(departments).map((department) => {
    const assignment = activeAssignments.find((row) => row.department_id === department.id) || null;
    const holder = assignment ? faculty.find((person) => person.id === assignment.hod_user_id) : null;
    const candidates = faculty.filter((person) => person.departmentId === department.id
      && ['faculty', 'hod'].includes(person.role || '')
      && person.accountStatus === 'active');
    return {
      departmentId: department.id,
      departmentCode: department.code,
      departmentName: department.name,
      assignmentId: assignment?.id || null,
      hodUserId: assignment?.hod_user_id || null,
      hodName: holder?.name || '',
      hodStaffIdentifier: holder?.staffIdentifier || '',
      candidates,
    };
  }).sort((left, right) => `${left.departmentCode}`.localeCompare(`${right.departmentCode}`));

  return { students, faculty, hods };
}

const includesText = (value, query) => `${value || ''}`.toLowerCase().includes(query);

export function filterStudents(rows, { query = '', departmentId = '', programmeId = '', year = '', sectionId = '' } = {}) {
  const text = query.trim().toLowerCase();
  return list(rows).filter((row) => {
    if (departmentId && row.departmentId !== departmentId) return false;
    if (programmeId && row.programmeId !== programmeId) return false;
    if (year !== '' && year !== null && year !== undefined && Number(row.yearOfStudy) !== Number(year)) return false;
    if (sectionId && row.sectionId !== sectionId) return false;
    if (!text) return true;
    return includesText(row.name, text) || includesText(row.registrationNumber, text);
  });
}

export function filterFaculty(rows, { query = '', departmentId = '' } = {}) {
  const text = query.trim().toLowerCase();
  return list(rows).filter((row) => {
    if (departmentId && row.departmentId !== departmentId) return false;
    if (!text) return true;
    return includesText(row.name, text) || includesText(row.staffIdentifier, text);
  });
}

export function sectionsForProgramme(sections = [], programmeId = '') {
  if (!programmeId) return [];
  return list(sections)
    .filter((section) => section && section.programme_id === programmeId && section.is_active !== false)
    .slice()
    .sort((left, right) => Number(left.year_of_study || 0) - Number(right.year_of_study || 0) || `${left.code || ''}`.localeCompare(`${right.code || ''}`));
}

// Year options are derived from the configured sections of the selected programme/cohort.
export function yearOptionsFromSections(sections = []) {
  return [...new Set(list(sections)
    .map((section) => Number(section?.year_of_study))
    .filter((year) => Number.isInteger(year) && year >= 1))].sort((left, right) => left - right);
}

export function programmesForDepartment(programmes = [], departmentId = '') {
  if (!departmentId) return [];
  return list(programmes).filter((programme) => programme && programme.department_id === departmentId && programme.is_active !== false);
}

export function accountStatusTone(status) {
  if (status === 'active') return 'mint';
  if (status === 'suspended') return 'clay';
  return 'sand';
}
