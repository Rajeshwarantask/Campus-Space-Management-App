/*
 * Institutional people directory derived from authoritative records only:
 * student_profiles + admission_cohorts + section_enrollments + user_roles, and
 * faculty_profiles + department_hod_assignments + user_roles.
 *
 * No count of departments, programmes, years or sections is assumed; every list comes from the
 * records the signed-in account is allowed to read.
 */
const list = (value) => (Array.isArray(value) ? value : []);

// Directory labels follow the current enrolment or role. Keep account identifiers
// intact and allocate suffixes before filtering, sorting by immutable profile ID.
function assignDirectoryIds(rows, student) {
  const hasContext = row => row.departmentCode.trim() && (!student || (row.batch && row.yearOfStudy));
  const used = new Set(rows.filter(row => !hasContext(row)).map(row =>
    (student ? row.registrationNumber : row.staffIdentifier).toUpperCase().replace(/^(FAC|HOD) /, '')
  ));
  const pending = [];
  const next = new Map();
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const original = student ? row.registrationNumber : row.staffIdentifier;
    const dept = row.departmentCode.trim().toUpperCase();
    row.directoryId = original;
    if (!hasContext(row)) continue;
    const prefix = student ? `ST${row.batch}Y${row.yearOfStudy}${dept}` : `${dept} `;
    const format = number => prefix + String(number).padStart(student ? 4 : 2, '0');
    const serial = Number(original.match(/\d+$/)?.[0]);
    const setId = number => {
      const key = format(number);
      used.add(key);
      row.directoryId = student ? key : `${row.isHod ? 'HOD' : 'FAC'} ${key}`;
    };
    // Reserve existing numeric suffixes first, including across HOD changes.
    if (Number.isSafeInteger(serial) && serial > 0 && !used.has(format(serial))) setId(serial);
    else pending.push({ prefix, format, setId });
  }
  for (const { prefix, format, setId } of pending) {
    let number = next.get(prefix) || 1;
    while (used.has(format(number))) number++;
    setId(number);
    next.set(prefix, number + 1);
  }
}

function academicLabel(programme, department, section) {
  const dept = department?.code?.trim().toUpperCase();
  const year = section?.year_of_study ? `Y${section.year_of_study}` : '';
  const course = (programme?.code || programme?.name || '').split(/[-_\s]+/);
  if (dept && course[course.length - 1].toUpperCase() === dept) course.pop();
  const degree = course.join(' ').replace(/^BTECH$/i, 'B.Tech').replace(/^MTECH$/i, 'M.Tech');
  const parts = (section?.code || '').split(/[-_\s]+/);
  if (dept && parts[0]?.toUpperCase() === dept) parts.shift();
  if (year && parts[0]?.toUpperCase() === year) parts.shift();
  return [degree, dept, year, parts.join(' ')].filter(Boolean).join(' ') || 'No enrolment';
}

export function buildPeopleDirectory({
  departments = [], programmes = [], cohorts = [], sections = [], terms = [], years = [],
  facultyProfiles = [], studentProfiles = [], enrollments = [], roleAssignments = [], departmentAssignments = [],
} = {}) {
  const departmentById = new Map(list(departments).map((row) => [row.id, row]));
  const programmeById = new Map(list(programmes).map((row) => [row.id, row]));
  const yearById = new Map(list(years).map(row => [row.id, row.starts_on]));
  const cohortById = new Map(list(cohorts).map((row) => [row.id, row]));
  const sectionById = new Map(list(sections).map((row) => [row.id, row]));
  const roleByUser = new Map(list(roleAssignments).map((row) => [row.user_id, row]));
  const activeAssignments = list(departmentAssignments).filter((row) => row && row.is_active !== false && row.hod_user_id);
  const activeTerm = list(terms).find((term) => term && term.status === 'active') || null;

  const students = list(studentProfiles).map((profile) => {
    const role = roleByUser.get(profile.id) || null;
    const studentEnrollments = list(enrollments).filter((row) => row && row.student_id === profile.id && row.is_active !== false);
    const enrollment = (activeTerm && studentEnrollments.find((row) => row.term_id === activeTerm.id)) || studentEnrollments[0] || null;
    const section = enrollment ? sectionById.get(enrollment.section_id) : null;
    const cohort = cohortById.get(profile.admission_cohort_id) || cohortById.get(section?.cohort_id);
    const programme = programmeById.get(section?.programme_id) || programmeById.get(cohort?.programme_id);
    const programmeDepartment = departmentById.get(programme?.department_id);
    const admission = yearById.get(cohort?.admission_academic_year_id) || cohort?.label || '';
    const batch = admission.match(/(?:19|20)\d{2}/)?.[0].slice(-2)
      || profile.registration_number?.match(/(?:^|[-_])(?:19|20)(\d{2})[-_]/i)?.[1]
      || profile.registration_number?.match(/^ST(\d{2})Y/i)?.[1];
    const sectionDepartment = section ? departmentById.get(section.department_id) : null;
    const department = sectionDepartment || programmeDepartment || null;
    return {
      id: profile.id,
      name: profile.display_name || 'Student',
      batch,
      academicLabel: academicLabel(programme, department, section),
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
    const department = (profile.department_id && departmentById.get(profile.department_id)) || null;
    const assignment = activeAssignments.find((row) => row.hod_user_id === profile.id) || null;
    return {
      id: profile.id,
      name: profile.display_name || 'Faculty member',
      staffIdentifier: profile.staff_identifier || '',
      departmentId: department?.id || profile.department_id || null,
      departmentName: department?.name || '',
      departmentCode: department?.code || '',
      accountStatus: role?.account_status || 'unassigned',
      role: role?.role || null,
      isHod: Boolean(assignment),
      hodAssignmentId: assignment?.id || null,
      hodDepartmentId: assignment?.department_id || null,
    };
  }).sort((left, right) => `${left.name}`.localeCompare(`${right.name}`));

  assignDirectoryIds(students, true);
  assignDirectoryIds(faculty, false);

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
      hodDirectoryId: holder?.directoryId || '',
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
    return includesText(row.name, text) || includesText(row.directoryId?.replace(/\s/g, ''), text.replace(/\s/g, '')) || includesText(row.registrationNumber, text);
  });
}

export function filterFaculty(rows, { query = '', departmentId = '' } = {}) {
  const text = query.trim().toLowerCase();
  return list(rows).filter((row) => {
    if (departmentId && row.departmentId !== departmentId) return false;
    if (!text) return true;
    return includesText(row.name, text) || includesText(row.directoryId?.replace(/\s/g, ''), text.replace(/\s/g, '')) || includesText(row.staffIdentifier, text);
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
