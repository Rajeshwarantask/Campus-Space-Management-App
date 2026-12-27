import React, { useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button, Dialog, Field } from '../ui';
import { accountStatusTone, buildPeopleDirectory } from '../../domain/people';

const emptyForm = { displayName: '', registrationNumber: '', email: '', password: '', sectionId: '' };

/*
 * Department students for the HOD: Department → Programme → Year → Section → Students, built from
 * student_profiles + admission_cohorts + section_enrollments and limited by row-level security to
 * the HOD's own department. HODs may provision students and change enrolments inside their own
 * department; those operations are enforced by the database and the provisioning Edge Function.
 */
export default function HodStudents({ scope, academicData = {}, onToast = () => {}, onRefresh }) {
  const [query, setQuery] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [enrolment, setEnrolment] = useState({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' });

  const directory = useMemo(() => buildPeopleDirectory({
    years: academicData.years,
    departments: academicData.departments || [],
    programmes: academicData.programmes || [],
    cohorts: academicData.cohorts || [],
    sections: academicData.sections || [],
    terms: academicData.terms || [],
    facultyProfiles: [],
    studentProfiles: academicData.studentProfiles || [],
    enrollments: academicData.enrollments || [],
    roleAssignments: academicData.roleAssignments || [],
    departmentAssignments: [],
  }), [academicData.years, academicData.departments, academicData.programmes, academicData.cohorts, academicData.sections, academicData.terms, academicData.studentProfiles, academicData.enrollments, academicData.roleAssignments]);

  const departmentId = scope?.departmentId || null;
  const departmentStudents = useMemo(
    () => directory.students.filter((student) => student.departmentId === departmentId),
    [directory.students, departmentId],
  );

  const programmes = useMemo(() => {
    const ids = [...new Set(departmentStudents.map((student) => student.programmeId).filter(Boolean))];
    return (academicData.programmes || []).filter((programme) => ids.includes(programme.id));
  }, [departmentStudents, academicData.programmes]);

  const sectionOptions = useMemo(() => (academicData.sections || [])
    .filter((section) => section && section.is_active !== false && section.department_id === departmentId)
    .slice()
    .sort((left, right) => `${left.code || ''}`.localeCompare(`${right.code || ''}`)), [academicData.sections, departmentId]);

  const years = useMemo(() => [...new Set(departmentStudents
    .filter((student) => !programmeFilter || student.programmeId === programmeFilter)
    .map((student) => Number(student.yearOfStudy))
    .filter((year) => Number.isInteger(year) && year >= 1))].sort((left, right) => left - right), [departmentStudents, programmeFilter]);

  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return departmentStudents.filter((student) => {
      if (programmeFilter && student.programmeId !== programmeFilter) return false;
      if (yearFilter && Number(student.yearOfStudy) !== Number(yearFilter)) return false;
      if (sectionFilter && student.sectionId !== sectionFilter) return false;
      if (!text) return true;
      return `${student.name} ${student.directoryId} ${student.registrationNumber}`.toLowerCase().includes(text);
    });
  }, [departmentStudents, query, programmeFilter, yearFilter, sectionFilter]);

  const hierarchy = useMemo(() => {
    const programmeList = programmes.length ? programmes : [{ id: 'unassigned', code: 'Unassigned', name: 'No programme recorded' }];
    return programmeList.map((programme) => {
      const students = visible.filter((student) => (programme.id === 'unassigned' ? !student.programmeId : student.programmeId === programme.id));
      const yearNumbers = [...new Set(students.map((student) => student.yearOfStudy ?? 0))].sort((a, b) => a - b);
      return {
        programme,
        years: yearNumbers.map((year) => ({
          year: year || null,
          sections: [...new Set(students.filter((student) => (student.yearOfStudy ?? 0) === year).map((student) => student.sectionId || 'unassigned'))].map((sectionId) => ({
            sectionId,
            label: students.find((student) => (student.sectionId || 'unassigned') === sectionId)?.sectionCode || 'No section',
            students: students.filter((student) => (student.sectionId || 'unassigned') === sectionId),
          })),
        })),
      };
    }).filter((entry) => entry.years.length > 0);
  }, [programmes, visible]);

  const formSection = sectionOptions.find((section) => section.id === form.sectionId) || null;

  async function submitProvision(event) {
    event.preventDefault();
    if (busy) return;
    if (form.password.length < 12) return onToast('Use a temporary password of at least 12 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return onToast('Enter a valid institutional email.');
    if (!form.sectionId || !formSection) return onToast('Choose a section in your department.');
    if (formSection.department_id !== departmentId) return onToast('Choose a section in your department.');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('institutional-accounts', {
      body: {
        role: 'student',
        displayName: form.displayName.trim(),
        email: form.email.trim(),
        password: form.password,
        identifier: form.registrationNumber.trim(),
        sectionId: form.sectionId,
        termId: formSection.term_id,
        programmeId: formSection.programme_id,
        cohortId: formSection.cohort_id,
      },
    });
    setBusy(false);
    if (error || !data?.identity) return onToast('The student account could not be provisioned. Check the details or ask an administrator.');
    onToast(`Student account provisioned · ${data.identity.identifier || ''}`);
    setForm(emptyForm);
    setFormOpen(false);
    if (onRefresh) onRefresh();
  }

  async function submitEnrolment(event) {
    event.preventDefault();
    if (busy || !enrolment.sectionId) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('admin_update_student_enrolment', { p_student_id: enrolment.studentId, p_section_id: enrolment.sectionId });
    setBusy(false);
    if (error) return onToast(error.message === 'not_authorized' ? 'Only enrolments inside your department can be changed.' : 'The enrolment change could not be completed.');
    if (data) onToast(`${enrolment.name} moved to the new section.`);
    setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' });
    if (onRefresh) onRefresh();
  }

  const enrolmentSections = sectionOptions.filter((section) => (!enrolment.programmeId || section.programme_id === enrolment.programmeId)
    && (!enrolment.year || Number(section.year_of_study) === Number(enrolment.year)));

  return (
    <div className="hod-students">
      <div className="hod-section-head">
        <div>
          <p className="eyebrow">STUDENTS</p>
          <h2>Department students.</h2>
          <p>Students enrolled in {scope?.departmentName || 'your department'} through the authoritative section and admission cohort records. Names, registration numbers, year, section and account status are shown for authorized departmental management; unrelated private records stay hidden.</p>
        </div>
        <div className="hod-actions">
          <Button type="button" onClick={() => { setForm(emptyForm); setFormOpen(true); }}>Provision student</Button>
        </div>
      </div>

      <div className="hod-toolbar" aria-label="Student search and filters">
        <label>Search students<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or student ID" /></label>
        <label>Programme
          <select value={programmeFilter} onChange={(event) => { setProgrammeFilter(event.target.value); setYearFilter(''); setSectionFilter(''); }}>
            <option value="">All programmes</option>
            {programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.code}</option>)}
          </select>
        </label>
        <label>Year
          <select value={yearFilter} onChange={(event) => { setYearFilter(event.target.value); setSectionFilter(''); }}>
            <option value="">All years</option>
            {years.map((year) => <option key={year} value={`${year}`}>Year {year}</option>)}
          </select>
        </label>
        <label>Section
          <select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)}>
            <option value="">All sections</option>
            {sectionOptions.map((section) => <option key={section.id} value={section.id}>{section.code}</option>)}
          </select>
        </label>
      </div>

      <p className="hod-context-line">{visible.length} of {departmentStudents.length} student{departmentStudents.length === 1 ? '' : 's'} in {scope?.departmentName || 'the department'}</p>
      {departmentStudents.length === 0 && <div className="availability-empty" role="status"><strong>No students are recorded in this department.</strong><p>Department membership comes from authoritative programme and section enrolment records.</p></div>}
      {departmentStudents.length > 0 && visible.length === 0 && <div className="availability-empty" role="status"><strong>No students match the current search or filters.</strong></div>}

      {hierarchy.map((entry) => (
        <section className="hod-card" key={entry.programme.id} aria-label={`Programme ${entry.programme.code}`}>
          <div className="hod-card-heading">
            <div>
              <p className="eyebrow">PROGRAMME</p>
              <h3>{entry.programme.code} · {entry.programme.name}</h3>
            </div>
          </div>
          {entry.years.map((yearGroup) => (
            <div className="hod-subsection" key={`${entry.programme.id}-${yearGroup.year || 'none'}`}>
              <h4>{yearGroup.year ? `Year ${yearGroup.year}` : 'Year not recorded'}</h4>
              {yearGroup.sections.map((section) => (
                <div key={`${entry.programme.id}-${yearGroup.year || 'none'}-${section.sectionId}`} className="hod-student-section">
                  <p className="hod-row-meta"><strong>{section.label}</strong> · {section.students.length} student{section.students.length === 1 ? '' : 's'}</p>
                  <div className="people-table" role="table" aria-label={`Students in ${section.label}`}>
                    {section.students.map((student) => (
                      <div className="people-row" role="row" key={student.id}>
                        <div className="people-cell people-cell-main">
                          <strong>{student.name}</strong>
                          <span>{student.directoryId || 'No student ID'}</span>
                        </div>
                        <span className={`pill ${accountStatusTone(student.accountStatus)}`}>{student.accountStatus}</span>
                        <div className="people-actions">
                          <button type="button" className="text-button" onClick={() => setEnrolment({ open: true, studentId: student.id, name: student.name, programmeId: student.programmeId || '', year: student.yearOfStudy ? `${student.yearOfStudy}` : '', sectionId: student.sectionId || '' })}>Change enrolment</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}

      {formOpen && (
        <Dialog
          eyebrow="DEPARTMENT STUDENT ACCOUNT"
          title="Provision a student account"
          description="Creates a Supabase Auth identity and enrols the student in a section of your department. Only sections in your department can be chosen; the database enforces the same boundary."
          onClose={() => setFormOpen(false)}
          onSubmit={submitProvision}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" loading={busy}>Provision student</Button>
            </>
          }
        >
          <Field id="hod-student-name" label="Full name">
            <input className="input" required value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
          </Field>
          <Field id="hod-student-registration" label="Registration number">
            <input className="input" required value={form.registrationNumber} onChange={(event) => setForm({ ...form, registrationNumber: event.target.value })} />
          </Field>
          <Field id="hod-student-email" label="Institutional email">
            <input className="input" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field id="hod-student-password" label="Temporary password" hint="At least 12 characters. Share it through an approved channel; it is never stored in plaintext or shown again.">
            <input className="input" type="password" minLength={12} required autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
          </Field>
          <Field id="hod-student-section" label="Section in your department">
            <select className="input" required value={form.sectionId} onChange={(event) => setForm({ ...form, sectionId: event.target.value })}>
              <option value="">Choose a section</option>
              {sectionOptions.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}
            </select>
          </Field>
        </Dialog>
      )}

      {enrolment.open && (
        <Dialog
          eyebrow="ENROLMENT CHANGE"
          title={`Change enrolment · ${enrolment.name}`}
          description="Choose another section in your department and programme. The change is recorded against the section's term and previous enrolments stay as history."
          onClose={() => setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' })}
          onSubmit={submitEnrolment}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setEnrolment({ open: false, studentId: '', name: '', programmeId: '', year: '', sectionId: '' })}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={!enrolment.sectionId}>Save enrolment</Button>
            </>
          }
        >
          <Field id="hod-enrolment-year" label="Year of study">
            <select className="input" value={enrolment.year} onChange={(event) => setEnrolment({ ...enrolment, year: event.target.value, sectionId: '' })}>
              <option value="">Choose a year</option>
              {[...new Set(sectionOptions.filter((section) => !enrolment.programmeId || section.programme_id === enrolment.programmeId).map((section) => Number(section.year_of_study)).filter((year) => Number.isInteger(year)))].sort((a, b) => a - b).map((year) => <option key={year} value={`${year}`}>Year {year}</option>)}
            </select>
          </Field>
          <Field id="hod-enrolment-section" label="Section">
            <select className="input" required value={enrolment.sectionId} onChange={(event) => setEnrolment({ ...enrolment, sectionId: event.target.value })}>
              <option value="">Choose a section</option>
              {enrolmentSections.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}
            </select>
          </Field>
        </Dialog>
      )}
    </div>
  );
}
