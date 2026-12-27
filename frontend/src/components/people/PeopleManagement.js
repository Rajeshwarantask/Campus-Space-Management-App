import React, { useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button, Dialog, Field } from '../ui';
import useIncrementalList from '../ui/useIncrementalList';
import {
  accountStatusTone,
  buildPeopleDirectory,
  filterFaculty,
  filterStudents,
  programmesForDepartment,
  sectionsForProgramme,
} from '../../domain/people';
import './PeopleManagement.css';

const TABS = [
  { id: 'students', label: 'Students' },
  { id: 'faculty', label: 'Faculty' },
  { id: 'hods', label: 'HODs' },
];

const RPC_ERRORS = {
  not_authorized: 'Your account is not authorized for this institutional operation.',
  final_admin_protected: 'The final active administrator cannot be suspended.',
  account_not_found: 'That account record no longer exists.',
  identifier_or_identity_taken: 'That registration number or staff identifier is already in use.',
  section_not_found: 'Choose an active section.',
  section_term_mismatch: 'The section does not belong to the selected term.',
  faculty_not_in_department: 'Choose an active Faculty member from that department.',
  account_not_assignable: 'Only active Faculty accounts in that department can be appointed HOD.',
  faculty_profile_required: 'That account has no authoritative faculty profile.',
  end_hod_assignment_first: 'End the active HOD assignment before moving this faculty member to another department.',
  student_not_found: 'That student identity or enrolment could not be found.',
  department_not_found: 'Choose an active department.',
  assignment_not_found: 'That HOD assignment is no longer active.',
  invalid_status: 'Choose a valid account status.',
};

const PROVISION_ERRORS = {
  not_authorized: 'Your account is not authorized for this institutional operation.',
  weak_password: 'Use a password of at least 12 characters.',
  account_create_failed: 'That institutional email is already in use.',
  identifier_or_identity_taken: 'That registration number or staff identifier is already in use.',
  section_without_cohort: 'Choose a section linked to an admission cohort.',
  section_cohort_mismatch: 'The section does not match the selected cohort.',
  section_programme_mismatch: 'The section does not match the selected programme.',
  department_required: 'Choose an active department.',
  invalid_account_details: 'Enter a display name and a valid institutional email.',
  registration_number_required: 'Enter the student registration number.',
};

async function invokeProvisioning(body) {
  const { data, error } = await supabase.functions.invoke('institutional-accounts', { body });
  if (error) {
    let code = '';
    try { code = (await error.context.json())?.error || ''; } catch { code = ''; }
    return { error: PROVISION_ERRORS[code] || 'The account could not be provisioned. Check the details and try again.' };
  }
  if (!data?.identity) return { error: 'The account could not be provisioned. Check the details and try again.' };
  return { identity: data.identity };
}

const emptyStudentForm = { displayName: '', registrationNumber: '', email: '', password: '', departmentId: '', programmeId: '', cohortId: '', yearOfStudy: '', sectionId: '' };
const emptyFacultyForm = { displayName: '', email: '', password: '', departmentId: '', staffIdentifier: '' };

export default function PeopleManagement({ academicData = {}, academicSchema = {}, onToast = () => {}, onRefresh }) {
  const [tab, setTab] = useState('students');
  const [studentQuery, setStudentQuery] = useState('');
  const [studentDept, setStudentDept] = useState('');
  const [studentProgramme, setStudentProgramme] = useState('');
  const [studentYear, setStudentYear] = useState('');
  const [studentSection, setStudentSection] = useState('');
  const [facultyQuery, setFacultyQuery] = useState('');
  const [facultyDept, setFacultyDept] = useState('');
  const departmentSelect = useRef(null);
  const [hodDepartment, setHodDepartment] = useState('');
  const [hodCandidate, setHodCandidate] = useState('');
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(null);
  const [provision, setProvision] = useState({ open: false, role: 'student' });
  const [studentForm, setStudentForm] = useState(emptyStudentForm);
  const [facultyForm, setFacultyForm] = useState(emptyFacultyForm);
  const [enrolment, setEnrolment] = useState({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' });
  const [departmentChange, setDepartmentChange] = useState({ open: false, userId: '', name: '', departmentId: '' });

  const departments = useMemo(() => academicData.departments || [], [academicData.departments]);
  const programmes = useMemo(() => academicData.programmes || [], [academicData.programmes]);
  const cohorts = useMemo(() => academicData.cohorts || [], [academicData.cohorts]);
  const sections = useMemo(() => academicData.sections || [], [academicData.sections]);
  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);

  const directory = useMemo(() => buildPeopleDirectory({
    departments,
    programmes,
    cohorts,
    sections,
    terms,
    facultyProfiles: academicData.facultyProfiles || [],
    studentProfiles: academicData.studentProfiles || [],
    enrollments: academicData.enrollments || [],
    roleAssignments: academicData.roleAssignments || [],
    departmentAssignments: academicData.departmentAssignments || [],
  }), [departments, programmes, cohorts, sections, terms, academicData.facultyProfiles, academicData.studentProfiles, academicData.enrollments, academicData.roleAssignments, academicData.departmentAssignments]);

  const studentProgrammes = useMemo(() => programmesForDepartment(programmes, studentDept), [programmes, studentDept]);
  const studentSectionOptions = useMemo(() => {
    const base = sections.filter((section) => section && section.is_active !== false)
      .filter((section) => !studentDept || section.department_id === studentDept)
      .filter((section) => !studentProgramme || section.programme_id === studentProgramme);
    return base.slice().sort((left, right) => `${left.code || ''}`.localeCompare(`${right.code || ''}`));
  }, [sections, studentDept, studentProgramme]);
  const studentYearOptions = useMemo(() => [...new Set(directory.students
    .filter((row) => (!studentDept || row.departmentId === studentDept) && (!studentProgramme || row.programmeId === studentProgramme))
    .map((row) => Number(row.yearOfStudy))
    .filter((year) => Number.isInteger(year) && year >= 1))].sort((left, right) => left - right), [directory.students, studentDept, studentProgramme]);

  const visibleStudents = useMemo(() => filterStudents(directory.students, {
    query: studentQuery, departmentId: studentDept, programmeId: studentProgramme, year: studentYear, sectionId: studentSection,
  }), [directory.students, studentQuery, studentDept, studentProgramme, studentYear, studentSection]);

  const visibleFaculty = useMemo(() => filterFaculty(directory.faculty, { query: facultyQuery, departmentId: facultyDept }), [directory.faculty, facultyQuery, facultyDept]);
  const studentList = useIncrementalList(visibleStudents, `${studentQuery}|${studentDept}|${studentProgramme}|${studentYear}|${studentSection}`);
  const facultyList = useIncrementalList(visibleFaculty, `${facultyQuery}|${facultyDept}`);

  const provisionProgrammes = programmesForDepartment(programmes, studentForm.departmentId);
  const provisionSections = useMemo(() => sectionsForProgramme(sections, studentForm.programmeId)
    .filter((section) => section.department_id === studentForm.departmentId && section.is_active !== false), [sections, studentForm.programmeId, studentForm.departmentId]);
  const provisionCohorts = useMemo(() => {
    if (!studentForm.programmeId) return [];
    const sectionCohortIds = new Set(provisionSections.map((section) => section.cohort_id).filter(Boolean));
    return cohorts.filter((cohort) => cohort.programme_id === studentForm.programmeId && (sectionCohortIds.size === 0 || sectionCohortIds.has(cohort.id)));
  }, [cohorts, studentForm.programmeId, provisionSections]);
  const provisionCohortSections = useMemo(() => provisionSections
    .filter((section) => !studentForm.cohortId || section.cohort_id === studentForm.cohortId), [provisionSections, studentForm.cohortId]);
  const provisionYearOptions = useMemo(() => [...new Set(provisionCohortSections
    .map((section) => Number(section.year_of_study))
    .filter((year) => Number.isInteger(year) && year >= 1))].sort((left, right) => left - right), [provisionCohortSections]);
  const provisionSectionOptions = useMemo(() => provisionCohortSections
    .filter((section) => !studentForm.yearOfStudy || Number(section.year_of_study) === Number(studentForm.yearOfStudy)), [provisionCohortSections, studentForm.yearOfStudy]);

  const enrolmentProgrammes = useMemo(() => {
    const student = directory.students.find((row) => row.id === enrolment.studentId);
    return programmesForDepartment(programmes, student?.departmentId || '');
  }, [directory.students, enrolment.studentId, programmes]);
  const enrolmentSections = useMemo(() => sectionsForProgramme(sections, enrolment.programmeId)
    .filter((section) => section.is_active !== false), [sections, enrolment.programmeId]);
  const enrolmentYears = useMemo(() => [...new Set(enrolmentSections.map((section) => Number(section.year_of_study)).filter((year) => Number.isInteger(year)))].sort((a, b) => a - b), [enrolmentSections]);
  const enrolmentSectionOptions = useMemo(() => enrolmentSections.filter((section) => !enrolment.year || Number(section.year_of_study) === Number(enrolment.year)), [enrolmentSections, enrolment.year]);

  async function runRpc(fn, args, message) {
    if (busy) return null;
    setBusy(true);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) {
      onToast(RPC_ERRORS[error.message] || 'The operation could not be completed.');
      return null;
    }
    onToast(typeof message === 'function' ? message(data) : message);
    if (onRefresh) onRefresh();
    return data;
  }

  async function setAccountStatus(person) {
    const nextStatus = person.accountStatus === 'active' ? 'suspended' : 'active';
    const verb = nextStatus === 'suspended' ? 'Suspend' : 'Reactivate';
    if (!window.confirm(`${verb} ${person.name}? ${nextStatus === 'suspended' ? 'Institutional access stops immediately.' : 'Institutional access resumes with the same role.'}`)) return;
    await runRpc('admin_set_account_status', { p_user_id: person.id, p_status: nextStatus }, `${person.name} ${nextStatus === 'suspended' ? 'suspended' : 'reactivated'}.`);
  }

  async function submitProvision(event) {
    event.preventDefault();
    const isStudent = provision.role === 'student';
    const email = (isStudent ? studentForm.email : facultyForm.email).trim();
    const password = isStudent ? studentForm.password : facultyForm.password;
    const displayName = (isStudent ? studentForm.displayName : facultyForm.displayName).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return onToast('Enter a valid institutional email.');
    if (password.length < 12) return onToast('Use a temporary password of at least 12 characters.');
    if (!displayName) return onToast('Enter the full name.');
    let body;
    if (isStudent) {
      if (!studentForm.registrationNumber.trim()) return onToast('Enter the student registration number.');
      if (!studentForm.sectionId) return onToast('Choose the section for the student.');
      const section = sections.find((row) => row.id === studentForm.sectionId);
      body = { role: 'student', displayName, email, password, identifier: studentForm.registrationNumber.trim(), sectionId: studentForm.sectionId, termId: section?.term_id || null, programmeId: studentForm.programmeId || section?.programme_id || null, cohortId: studentForm.cohortId || section?.cohort_id || null };
    } else {
      if (!facultyForm.departmentId) return onToast('Choose a department for the faculty member.');
      body = { role: 'faculty', displayName, email, password, identifier: facultyForm.staffIdentifier.trim() || null, departmentId: facultyForm.departmentId };
    }
    setBusy(true);
    const result = await invokeProvisioning(body);
    setBusy(false);
    if (result.error) return onToast(result.error);
    onToast(`Account provisioned · ${result.identity.identifier || result.identity.role}`);
    setProvision({ open: false, role: provision.role });
    setStudentForm(emptyStudentForm);
    setFacultyForm(emptyFacultyForm);
    if (onRefresh) onRefresh();
  }

  async function submitEnrolment(event) {
    event.preventDefault();
    if (!enrolment.sectionId) return onToast('Choose a section.');
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_update_student_enrolment', { p_student_id: enrolment.studentId, p_section_id: enrolment.sectionId });
    setBusy(false);
    if (error) return onToast(RPC_ERRORS[error.message] || 'The enrolment change could not be completed.');
    onToast(`${enrolment.name} moved to the new section.`);
    setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' });
    if (onRefresh) onRefresh();
  }

  async function submitDepartmentChange(event) {
    event.preventDefault();
    if (!departmentChange.departmentId) return onToast('Choose a department.');
    if (!window.confirm(`Move ${departmentChange.name} to the selected department? Teaching assignments are not changed.`)) return;
    const result = await runRpc('admin_change_faculty_department', { p_user_id: departmentChange.userId, p_department_id: departmentChange.departmentId }, `${departmentChange.name} moved to the new department.`);
    if (result) setDepartmentChange({ open: false, userId: '', name: '', departmentId: '' });
  }

  async function assignHod(department) {
    if (!hodCandidate) return onToast('Select an eligible faculty member first.');
    const candidate = department.candidates.find((person) => person.id === hodCandidate);
    if (!candidate || candidate.isHod) return onToast('Select an eligible faculty member first.');
    const replacing = department.hodName ? ` This replaces ${department.hodName}, who keeps their faculty role.` : '';
    if (!window.confirm(`Appoint ${candidate.name} as Head of Department for ${department.departmentName}?${replacing}`)) return;
    const result = await runRpc('admin_assign_hod', { p_department_id: department.departmentId, p_user_id: candidate.id }, `${candidate.name} appointed HOD of ${department.departmentName}.`);
    if (result) setHodCandidate('');
  }

  async function endHod(department) {
    if (!department.assignmentId) return;
    if (!window.confirm(`End ${department.hodName}'s HOD assignment for ${department.departmentName}? Their faculty role and teaching assignments remain.`)) return;
    await runRpc('admin_end_hod', { p_assignment_id: department.assignmentId }, `${department.hodName} is no longer HOD of ${department.departmentName}.`);
  }

  const selectedDepartment = directory.hods.find((row) => row.departmentId === hodDepartment) || null;
  const profileStudent = profile?.kind === 'student' ? directory.students.find((row) => row.id === profile.id) : null;
  const profileFaculty = profile?.kind === 'faculty' ? directory.faculty.find((row) => row.id === profile.id) : null;

  return (
    <section className="page-content people-management" aria-label="People management">


      {!academicSchema.available && (
        <p className="people-alert" role="alert">{academicSchema.error || 'Institutional records could not be loaded.'}</p>
      )}

      <div className="people-tabs" role="tablist" aria-label="People categories">
        {TABS.map((item) => (
          <button key={item.id} type="button" role="tab" id={`people-tab-${item.id}`} aria-selected={tab === item.id} aria-controls={`people-panel-${item.id}`} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'students' && (
        <div className="people-panel" id="people-panel-students" role="tabpanel" aria-labelledby="people-tab-students">
          <div className="people-toolbar">
            <label>Search students<input type="search" value={studentQuery} onChange={(event) => setStudentQuery(event.target.value)} placeholder="Name or registration number" /></label>
            <label>Department
              <select value={studentDept} onChange={(event) => { setStudentDept(event.target.value); setStudentProgramme(''); setStudentYear(''); setStudentSection(''); }}>
                <option value="">All departments</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
              </select>
            </label>
            <label>Programme
              <select value={studentProgramme} onChange={(event) => { setStudentProgramme(event.target.value); setStudentYear(''); setStudentSection(''); }}>
                <option value="">All programmes</option>
                {(studentDept ? studentProgrammes : programmes).map((programme) => <option key={programme.id} value={programme.id}>{programme.code}</option>)}
              </select>
            </label>
            <label>Year
              <select value={studentYear} onChange={(event) => { setStudentYear(event.target.value); setStudentSection(''); }}>
                <option value="">All years</option>
                {studentYearOptions.map((year) => <option key={year} value={`${year}`}>Year {year}</option>)}
              </select>
            </label>
            <label>Section
              <select value={studentSection} onChange={(event) => setStudentSection(event.target.value)}>
                <option value="">All sections</option>
                {studentSectionOptions.map((section) => <option key={section.id} value={section.id}>{section.code}</option>)}
              </select>
            </label>
            <Button type="button" onClick={() => { setStudentForm(emptyStudentForm); setProvision({ open: true, role: 'student' }); }}>Provision student</Button>
          </div>

          <p className="people-count">{visibleStudents.length} of {directory.students.length} student identity{directory.students.length === 1 ? '' : 'ies'}</p>
          {directory.students.length === 0 && <p className="people-empty">No student identities are recorded or visible to this account.</p>}
          {directory.students.length > 0 && visibleStudents.length === 0 && <p className="people-empty">No students match the current filters.</p>}

          <div className="people-table" role="table" aria-label="Students">
            {studentList.visible.map((student) => (
              <div className="people-row" role="row" key={student.id}>
                <div className="people-cell people-cell-main">
                  <strong>{student.name}</strong>
                  <span>{student.registrationNumber || 'No registration number'}</span>
                </div>
                <div className="people-cell">
                  <span>{student.departmentCode || 'No department'}{student.programmeCode ? ` · ${student.programmeCode}` : ''}</span>
                  <span>{student.yearOfStudy ? `Year ${student.yearOfStudy}` : 'Year not recorded'}{student.sectionCode ? ` · ${student.sectionCode}` : ' · No section'}</span>
                </div>
                <span className={`pill ${accountStatusTone(student.accountStatus)}`}>{student.accountStatus}</span>
                <div className="people-actions">
                  <button type="button" className="text-button" onClick={() => setProfile({ kind: 'student', id: student.id })}>View</button>
                  <button type="button" className="text-button" onClick={() => setEnrolment({ open: true, studentId: student.id, name: student.name, programmeId: student.programmeId || '', year: student.yearOfStudy ? `${student.yearOfStudy}` : '', sectionId: student.sectionId || '' })}>Change enrolment</button>
                  {student.role && (
                    <button type="button" className="text-button" onClick={() => setAccountStatus(student)}>
                      {student.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {studentList.hasMore && (
            <div className="people-more">
              <span>Showing {studentList.visible.length} of {studentList.total} students</span>
              <Button type="button" variant="secondary" onClick={studentList.showMore}>Show more students</Button>
            </div>
          )}
        </div>
      )}

      {tab === 'faculty' && (
        <div className="people-panel" id="people-panel-faculty" role="tabpanel" aria-labelledby="people-tab-faculty">
          <div className="people-toolbar">
            <label>Search faculty<input type="search" value={facultyQuery} onChange={(event) => setFacultyQuery(event.target.value)} placeholder="Name or staff identifier" /></label>
            <label>Department
              <select value={facultyDept} onChange={(event) => setFacultyDept(event.target.value)}>
                <option value="">All departments</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
              </select>
            </label>
            <Button type="button" onClick={() => { setFacultyForm(emptyFacultyForm); setProvision({ open: true, role: 'faculty' }); }}>Provision faculty</Button>
          </div>

          <p className="people-count">{visibleFaculty.length} of {directory.faculty.length} faculty identit{directory.faculty.length === 1 ? 'y' : 'ies'}</p>
          {directory.faculty.length === 0 && <p className="people-empty">No faculty profiles are recorded or visible to this account.</p>}

          <div className="people-table" role="table" aria-label="Faculty">
            {facultyList.visible.map((person) => (
              <div className="people-row" role="row" key={person.id}>
                <div className="people-cell people-cell-main">
                  <strong>{person.name}</strong>
                  <span>{person.staffIdentifier || 'No staff identifier'}</span>
                </div>
                <div className="people-cell">
                  <span>{person.departmentCode ? `${person.departmentCode} · ${person.departmentName}` : 'No department'}</span>
                  <span>{person.isHod ? 'Head of Department' : person.role === 'faculty' ? 'Faculty' : person.role || 'No institutional role'}</span>
                </div>
                <span className={`pill ${accountStatusTone(person.accountStatus)}`}>{person.accountStatus}</span>
                <div className="people-actions">
                  <button type="button" className="text-button" onClick={() => setProfile({ kind: 'faculty', id: person.id })}>View</button>
                  <button type="button" className="text-button" onClick={() => setDepartmentChange({ open: true, userId: person.id, name: person.name, departmentId: person.departmentId || '' })}>Change department</button>
                  {person.role && (
                    <button type="button" className="text-button" onClick={() => setAccountStatus(person)}>
                      {person.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {facultyList.hasMore && (
            <div className="people-more">
              <span>Showing {facultyList.visible.length} of {facultyList.total} faculty</span>
              <Button type="button" variant="secondary" onClick={facultyList.showMore}>Show more faculty</Button>
            </div>
          )}
        </div>
      )}

      {tab === 'hods' && (
        <div className="people-panel" id="people-panel-hods" role="tabpanel" aria-labelledby="people-tab-hods">
          <div className="people-toolbar">
            <label>Department
              <select ref={departmentSelect} disabled={busy} value={hodDepartment} onChange={(event) => { setHodDepartment(event.target.value); setHodCandidate(''); }}>
                <option value="">Choose a department</option>
                {directory.hods.map((department) => <option key={department.departmentId} value={department.departmentId}>{department.departmentCode} · {department.departmentName}</option>)}
              </select>
            </label>
          </div>

          {selectedDepartment && (
            <div className="people-card">
              <div className="card-heading">
                <div>
                  <p className="eyebrow">HEAD OF DEPARTMENT</p>
                  <h3>{selectedDepartment.departmentName}</h3>
                </div>
                <span className={`pill ${selectedDepartment.assignmentId ? 'mint' : 'sand'}`}>{selectedDepartment.assignmentId ? 'Assigned' : 'Vacant'}</span>
              </div>
              {selectedDepartment.assignmentId ? (
                <>
                  <p><strong>{selectedDepartment.hodName}</strong>{selectedDepartment.hodStaffIdentifier ? ` · ${selectedDepartment.hodStaffIdentifier}` : ''}</p>
                  <Button type="button" variant="secondary" onClick={() => endHod(selectedDepartment)} loading={busy}>End assignment</Button>
                </>
              ) : (
                <p className="muted">No active HOD assignment is recorded for this department.</p>
              )}
              <div className="people-assign">
                <label htmlFor="hod-candidate">Eligible faculty in this department
                  <select id="hod-candidate" disabled={busy} value={hodCandidate} onChange={(event) => setHodCandidate(event.target.value)}>
                    <option value="">Select a faculty member</option>
                    {selectedDepartment.candidates.map((person) => <option key={person.id} value={person.id} disabled={person.isHod}>{person.name}{person.staffIdentifier ? ` · ${person.staffIdentifier}` : ''}{person.isHod ? ' (current HOD)' : ''}</option>)}
                  </select>
                </label>
                <Button type="button" onClick={() => assignHod(selectedDepartment)} loading={busy} disabled={!hodCandidate}>{selectedDepartment.assignmentId ? 'Replace HOD' : 'Assign HOD'}</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => {
                  setHodCandidate('');
                  setHodDepartment('');
                  departmentSelect.current?.focus();
                }}>Cancel</Button>
              </div>
            </div>
          )}

          <div className="people-table" role="table" aria-label="Current HOD assignments">
            {directory.hods.map((department) => (
              <div className="people-row" role="row" key={department.departmentId}>
                <div className="people-cell people-cell-main">
                  <strong>{department.departmentCode} · {department.departmentName}</strong>
                  <span>{department.hodName ? `${department.hodName}${department.hodStaffIdentifier ? ` · ${department.hodStaffIdentifier}` : ''}` : 'Vacant'}</span>
                </div>
                <span className={`pill ${department.assignmentId ? 'mint' : 'sand'}`}>{department.assignmentId ? 'Active assignment' : 'No assignment'}</span>
                <div className="people-actions">
                  <button type="button" className="text-button" disabled={busy} onClick={() => { setHodDepartment(department.departmentId); setHodCandidate(''); }}>Manage</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {profile && (profileStudent || profileFaculty) && (
        <Dialog
          eyebrow={profile.kind === 'student' ? 'STUDENT IDENTITY' : 'FACULTY IDENTITY'}
          title={profileStudent ? profileStudent.name : profileFaculty.name}
          description="Authoritative institutional record. Account credentials and authentication email addresses are never shown here."
          onClose={() => setProfile(null)}
          footer={<Button type="button" variant="secondary" onClick={() => setProfile(null)}>Close</Button>}
        >
          {profileStudent && (
            <dl className="dialog-summary">
              <div><dt>Registration number</dt><dd>{profileStudent.registrationNumber || 'Not recorded'}</dd></div>
              <div><dt>Department</dt><dd>{profileStudent.departmentName || 'Not recorded'}</dd></div>
              <div><dt>Programme</dt><dd>{profileStudent.programmeName || 'Not recorded'}</dd></div>
              <div><dt>Admission cohort</dt><dd>{profileStudent.cohortLabel || 'Not recorded'}</dd></div>
              <div><dt>Year and section</dt><dd>{profileStudent.yearOfStudy ? `Year ${profileStudent.yearOfStudy}` : 'Year not recorded'}{profileStudent.sectionCode ? ` · ${profileStudent.sectionCode}` : ''}</dd></div>
              <div><dt>Account status</dt><dd>{profileStudent.accountStatus}{profileStudent.role ? ` · ${profileStudent.role}` : ' · No institutional role'}</dd></div>
            </dl>
          )}
          {profileFaculty && (
            <dl className="dialog-summary">
              <div><dt>Staff identifier</dt><dd>{profileFaculty.staffIdentifier || 'Not recorded'}</dd></div>
              <div><dt>Department</dt><dd>{profileFaculty.departmentName || 'Not recorded'}</dd></div>
              <div><dt>Institutional role</dt><dd>{profileFaculty.isHod ? 'Head of Department' : profileFaculty.role || 'No institutional role'}</dd></div>
              <div><dt>Account status</dt><dd>{profileFaculty.accountStatus}</dd></div>
            </dl>
          )}
        </Dialog>
      )}

      {provision.open && (
        <Dialog
          eyebrow="ACCOUNT PROVISIONING"
          title={provision.role === 'student' ? 'Provision a student account' : 'Provision a faculty account'}
          description={provision.role === 'student'
            ? 'Creates a Supabase Auth identity and the linked student profile, enrolment and Student role. The student signs in with their registration number and department.'
            : 'Creates a Supabase Auth identity and the linked faculty profile, staff identifier and Faculty role. Faculty sign in with their staff identifier.'}
          onClose={() => { setProvision({ open: false, role: provision.role }); }}
          onSubmit={submitProvision}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setProvision({ open: false, role: provision.role })}>Cancel</Button>
              <Button type="submit" loading={busy}>Provision account</Button>
            </>
          }
        >
          {provision.role === 'student' ? (
            <>
              <Field id="provision-student-name" label="Full name">
                <input className="input" required value={studentForm.displayName} onChange={(event) => setStudentForm({ ...studentForm, displayName: event.target.value })} />
              </Field>
              <Field id="provision-student-registration" label="Registration number">
                <input className="input" required value={studentForm.registrationNumber} onChange={(event) => setStudentForm({ ...studentForm, registrationNumber: event.target.value })} placeholder="e.g. NSIT-2026-IT-0007" />
              </Field>
              <Field id="provision-student-email" label="Institutional email">
                <input className="input" type="email" required value={studentForm.email} onChange={(event) => setStudentForm({ ...studentForm, email: event.target.value })} />
              </Field>
              <Field id="provision-student-password" label="Temporary password" hint="At least 12 characters. Share it through an approved channel; it is never stored in plaintext or shown again.">
                <input className="input" type="password" minLength={12} required autoComplete="new-password" value={studentForm.password} onChange={(event) => setStudentForm({ ...studentForm, password: event.target.value })} />
              </Field>
              <Field id="provision-student-department" label="Department">
                <select className="input" required value={studentForm.departmentId} onChange={(event) => setStudentForm({ ...studentForm, departmentId: event.target.value, programmeId: '', cohortId: '', yearOfStudy: '', sectionId: '' })}>
                  <option value="">Choose a department</option>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                </select>
              </Field>
              <Field id="provision-student-programme" label="Programme">
                <select className="input" required value={studentForm.programmeId} onChange={(event) => setStudentForm({ ...studentForm, programmeId: event.target.value, cohortId: '', yearOfStudy: '', sectionId: '' })} disabled={!studentForm.departmentId}>
                  <option value="">Choose a programme</option>
                  {provisionProgrammes.map((programme) => <option key={programme.id} value={programme.id}>{programme.code} · {programme.name}</option>)}
                </select>
              </Field>
              <Field id="provision-student-cohort" label="Admission cohort">
                <select className="input" value={studentForm.cohortId} onChange={(event) => setStudentForm({ ...studentForm, cohortId: event.target.value, yearOfStudy: '', sectionId: '' })} disabled={!studentForm.programmeId}>
                  <option value="">Choose an admission cohort</option>
                  {provisionCohorts.map((cohort) => <option key={cohort.id} value={cohort.id}>{cohort.label}</option>)}
                </select>
              </Field>
              <Field id="provision-student-year" label="Year of study">
                <select className="input" value={studentForm.yearOfStudy || ''} onChange={(event) => setStudentForm({ ...studentForm, yearOfStudy: event.target.value, sectionId: '' })} disabled={!studentForm.programmeId}>
                  <option value="">Choose a year</option>
                  {provisionYearOptions.map((year) => <option key={year} value={`${year}`}>Year {year}</option>)}
                </select>
              </Field>
              <Field id="provision-student-section" label="Section">
                <select className="input" required value={studentForm.sectionId} onChange={(event) => setStudentForm({ ...studentForm, sectionId: event.target.value })} disabled={!studentForm.programmeId}>
                  <option value="">Choose a section</option>
                  {provisionSectionOptions.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}
                </select>
              </Field>
            </>
          ) : (
            <>
              <Field id="provision-faculty-name" label="Full name">
                <input className="input" required value={facultyForm.displayName} onChange={(event) => setFacultyForm({ ...facultyForm, displayName: event.target.value })} />
              </Field>
              <Field id="provision-faculty-email" label="Institutional email">
                <input className="input" type="email" required value={facultyForm.email} onChange={(event) => setFacultyForm({ ...facultyForm, email: event.target.value })} />
              </Field>
              <Field id="provision-faculty-password" label="Temporary password" hint="At least 12 characters. Share it through an approved channel; it is never stored in plaintext or shown again.">
                <input className="input" type="password" minLength={12} required autoComplete="new-password" value={facultyForm.password} onChange={(event) => setFacultyForm({ ...facultyForm, password: event.target.value })} />
              </Field>
              <Field id="provision-faculty-department" label="Department">
                <select className="input" required value={facultyForm.departmentId} onChange={(event) => setFacultyForm({ ...facultyForm, departmentId: event.target.value })}>
                  <option value="">Choose a department</option>
                  {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                </select>
              </Field>
              <Field id="provision-faculty-identifier" label="Staff identifier" hint="Leave blank to generate one from the name initials, department and sequence (for example JPIT01). Existing identifiers are never replaced.">
                <input className="input" value={facultyForm.staffIdentifier} onChange={(event) => setFacultyForm({ ...facultyForm, staffIdentifier: event.target.value })} placeholder="Generated automatically" />
              </Field>
            </>
          )}
        </Dialog>
      )}

      {enrolment.open && (
        <Dialog
          eyebrow="ENROLMENT CHANGE"
          title={`Change enrolment · ${enrolment.name}`}
          description="Moves the student to the selected section and admission cohort for that section's term. Previous enrolments are kept as inactive history."
          onClose={() => setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' })}
          onSubmit={submitEnrolment}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' })}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={!enrolment.sectionId}>Save enrolment</Button>
            </>
          }
        >
          <Field id="enrolment-programme" label="Programme">
            <select className="input" required value={enrolment.programmeId} onChange={(event) => setEnrolment({ ...enrolment, programmeId: event.target.value, year: '', sectionId: '' })}>
              <option value="">Choose a programme</option>
              {enrolmentProgrammes.map((programme) => <option key={programme.id} value={programme.id}>{programme.code} · {programme.name}</option>)}
            </select>
          </Field>
          <Field id="enrolment-year" label="Year of study">
            <select className="input" value={enrolment.year} onChange={(event) => setEnrolment({ ...enrolment, year: event.target.value, sectionId: '' })} disabled={!enrolment.programmeId}>
              <option value="">Choose a year</option>
              {enrolmentYears.map((year) => <option key={year} value={`${year}`}>Year {year}</option>)}
            </select>
          </Field>
          <Field id="enrolment-section" label="Section">
            <select className="input" required value={enrolment.sectionId} onChange={(event) => setEnrolment({ ...enrolment, sectionId: event.target.value })} disabled={!enrolment.programmeId}>
              <option value="">Choose a section</option>
              {enrolmentSectionOptions.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}
            </select>
          </Field>
        </Dialog>
      )}

      {departmentChange.open && (
        <Dialog
          eyebrow="FACULTY DEPARTMENT"
          title={`Department assignment · ${departmentChange.name}`}
          description="Changes the authoritative department on the faculty profile. Active HOD assignments must be ended first."
          onClose={() => setDepartmentChange({ open: false, userId: '', name: '', departmentId: '' })}
          onSubmit={submitDepartmentChange}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setDepartmentChange({ open: false, userId: '', name: '', departmentId: '' })}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={!departmentChange.departmentId}>Save department</Button>
            </>
          }
        >
          <Field id="faculty-department" label="Department">
            <select className="input" required value={departmentChange.departmentId} onChange={(event) => setDepartmentChange({ ...departmentChange, departmentId: event.target.value })}>
              <option value="">Choose a department</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
            </select>
          </Field>
        </Dialog>
      )}
    </section>
  );
}
