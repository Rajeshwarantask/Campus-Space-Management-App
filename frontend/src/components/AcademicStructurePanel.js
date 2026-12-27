import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { explainAcademicError } from '../domain/academic';
import {
  formatSectionIdentity,
  validateAdmissionCohort,
  validateDepartment,
  validateInstitution,
  validateProgramme,
  validateSectionStructure,
} from '../domain/academicStructure';
import './AcademicManagement.css';

const emptyInstitution = { code: '', name: '' };
const emptyDepartment = { institutionId: '', code: '', name: '' };
const emptyProgramme = { departmentId: '', code: '', name: '', durationYears: '' };
const emptyCohort = { programmeId: '', label: '', admissionYearId: '' };
const emptySectionLinks = { sectionId: '', departmentId: '', programmeId: '', cohortId: '', yearOfStudy: '' };

const byId = (items) => new Map((items || []).map((item) => [item.id, item]));

function StructureHeading({ eyebrow, title }) {
  return (
    <div className="academic-card-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h3>{title}</h3>
    </div>
  );
}

export default function AcademicStructurePanel({ academicData = {}, onRefresh, onToast }) {
  const structure = academicData.structure || { available: false, schemaMissing: true, error: '' };
  const institutions = academicData.institutions || [];
  const departments = academicData.departments || [];
  const programmes = academicData.programmes || [];
  const cohorts = academicData.cohorts || [];
  const sections = academicData.sections || [];
  const years = academicData.years || [];

  const institutionById = byId(institutions);
  const departmentById = byId(departments);
  const programmeById = byId(programmes);
  const cohortById = byId(cohorts);

  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [institutionForm, setInstitutionForm] = useState(emptyInstitution);
  const [departmentForm, setDepartmentForm] = useState(emptyDepartment);
  const [programmeForm, setProgrammeForm] = useState(emptyProgramme);
  const [cohortForm, setCohortForm] = useState(emptyCohort);
  const [sectionForm, setSectionForm] = useState(emptySectionLinks);

  const chosenProgramme = programmeById.get(sectionForm.programmeId) || null;

  async function persist(key, table, payload, message, reset) {
    setError('');
    setSaving(key);
    const { error: saveError } = await supabase.from(table).insert(payload);
    setSaving('');
    if (saveError) {
      setError(explainAcademicError(saveError));
      return;
    }
    reset();
    if (onToast) onToast(message);
    if (onRefresh) onRefresh();
  }

  function addInstitution(event) {
    event.preventDefault();
    const validation = validateInstitution({ code: institutionForm.code, name: institutionForm.name });
    if (validation) return setError(validation);
    return persist('institution', 'institutions', {
      code: institutionForm.code.trim(),
      name: institutionForm.name.trim(),
    }, 'Institution saved.', () => setInstitutionForm(emptyInstitution));
  }

  function addDepartment(event) {
    event.preventDefault();
    const validation = validateDepartment(departmentForm);
    if (validation) return setError(validation);
    return persist('department', 'departments', {
      institution_id: departmentForm.institutionId,
      code: departmentForm.code.trim(),
      name: departmentForm.name.trim(),
    }, 'Department saved.', () => setDepartmentForm({ ...emptyDepartment, institutionId: departmentForm.institutionId }));
  }

  function addProgramme(event) {
    event.preventDefault();
    const validation = validateProgramme(programmeForm);
    if (validation) return setError(validation);
    return persist('programme', 'academic_programmes', {
      department_id: programmeForm.departmentId,
      code: programmeForm.code.trim(),
      name: programmeForm.name.trim(),
      duration_years: Number(programmeForm.durationYears),
    }, 'Academic programme saved.', () => setProgrammeForm({ ...emptyProgramme, departmentId: programmeForm.departmentId }));
  }

  function addCohort(event) {
    event.preventDefault();
    const validation = validateAdmissionCohort(cohortForm);
    if (validation) return setError(validation);
    return persist('cohort', 'admission_cohorts', {
      programme_id: cohortForm.programmeId,
      label: cohortForm.label.trim(),
      admission_academic_year_id: cohortForm.admissionYearId || null,
    }, 'Admission cohort saved.', () => setCohortForm({ ...emptyCohort, programmeId: cohortForm.programmeId }));
  }

  function editSectionLinks(section) {
    setError('');
    setSectionForm({
      sectionId: section.id,
      departmentId: section.department_id || '',
      programmeId: section.programme_id || '',
      cohortId: section.cohort_id || '',
      yearOfStudy: section.year_of_study ?? '',
    });
  }

  async function saveSectionLinks(event) {
    event.preventDefault();
    setError('');
    if (!sectionForm.sectionId) return setError('Choose a section to link.');
    const validation = validateSectionStructure({
      departmentId: sectionForm.departmentId,
      programmeId: sectionForm.programmeId,
      cohortId: sectionForm.cohortId,
      yearOfStudy: sectionForm.yearOfStudy,
      programmes,
      cohorts,
    });
    if (validation) return setError(validation);
    setSaving('section');
    const { error: saveError } = await supabase.from('academic_sections').update({
      department_id: sectionForm.departmentId || null,
      programme_id: sectionForm.programmeId || null,
      cohort_id: sectionForm.cohortId || null,
      year_of_study: sectionForm.yearOfStudy === '' ? null : Number(sectionForm.yearOfStudy),
    }).eq('id', sectionForm.sectionId);
    setSaving('');
    if (saveError) return setError(explainAcademicError(saveError));
    if (onToast) onToast('Section structure updated.');
    if (onRefresh) onRefresh();
  }

  function chooseDepartment(nextDepartmentId) {
    const programme = programmeById.get(sectionForm.programmeId);
    const keepProgramme = programme && programme.department_id === nextDepartmentId;
    const cohort = cohortById.get(sectionForm.cohortId);
    setSectionForm({
      ...sectionForm,
      departmentId: nextDepartmentId,
      programmeId: keepProgramme ? sectionForm.programmeId : '',
      cohortId: keepProgramme && cohort && cohort.programme_id === sectionForm.programmeId ? sectionForm.cohortId : '',
    });
  }

  function chooseProgramme(nextProgrammeId) {
    const programme = programmeById.get(nextProgrammeId);
    const cohort = cohortById.get(sectionForm.cohortId);
    setSectionForm({
      ...sectionForm,
      programmeId: nextProgrammeId,
      departmentId: programme?.department_id || sectionForm.departmentId,
      cohortId: cohort && cohort.programme_id === nextProgrammeId ? sectionForm.cohortId : '',
    });
  }

  if (!structure.available) {
    return (
      <div className="academic-layout">
        <div className="academic-card">
          <StructureHeading eyebrow="INSTITUTIONAL STRUCTURE" title="Structure migration required" />
          <div className="academic-schema-state compact" role="status">
            <div>
              <strong>Academic structure management is unavailable.</strong>
              <p>{structure.error || 'Apply the institutional academic structure migration to manage departments, programmes, admission cohorts, student enrolments and section links.'}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const institutionOptions = institutions.filter((item) => item.is_active !== false);
  const departmentOptions = departments.filter((item) => item.is_active !== false);
  const programmeOptions = programmes.filter((item) => item.is_active !== false);
  const cohortOptions = cohorts.filter((item) => item.is_active !== false);
  const sectionProgrammes = programmeOptions.filter((item) => !sectionForm.departmentId || item.department_id === sectionForm.departmentId);
  const sectionCohorts = cohortOptions.filter((item) => !sectionForm.programmeId || item.programme_id === sectionForm.programmeId);

  return (
    <div className="academic-structure">
      <div className="academic-summary">
        <div><span>Institutions</span><strong>{institutions.length}</strong></div>
        <div><span>Departments</span><strong>{departments.length}</strong></div>
        <div><span>Academic programmes</span><strong>{programmes.length}</strong></div>
        <div><span>Admission cohorts</span><strong>{cohorts.length}</strong></div>
      </div>
      {error && <div className="academic-inline-error" role="alert">{error}</div>}

      <div className="academic-layout">
        <form className="academic-card" aria-label="Add institution" onSubmit={addInstitution}>
          <StructureHeading eyebrow="ROOT ORGANISATION" title="Add institution" />
          <div className="academic-form-grid">
            <label>Institution code<input required maxLength="24" value={institutionForm.code} onChange={(event) => setInstitutionForm({ ...institutionForm, code: event.target.value })} placeholder="NSI" /></label>
            <label>Institution name<input required maxLength="120" value={institutionForm.name} onChange={(event) => setInstitutionForm({ ...institutionForm, name: event.target.value })} placeholder="Northstar Institute" /></label>
          </div>
          <div className="academic-form-actions"><button type="submit" className="primary-button" disabled={saving === 'institution'}>{saving === 'institution' ? 'Saving…' : 'Save institution'}</button>
            <button type="button" className="secondary-button" disabled={!!saving} onClick={() => { setError(''); setInstitutionForm(emptyInstitution); }}>Cancel</button>
          </div>
        </form>
        <div className="academic-card">
          <StructureHeading eyebrow="INSTITUTIONS" title="Configured institutions" />
          {institutions.length ? <div className="academic-record-list">{institutions.map((item) => <article className="academic-record" key={item.id}><div><strong>{item.code} · {item.name}</strong><p>{departments.filter((department) => department.institution_id === item.id).length} department(s)</p></div></article>)}</div> : <p className="academic-helper">No institution is configured yet.</p>}
        </div>
      </div>

      <div className="academic-layout">
        <form className="academic-card" aria-label="Add department" onSubmit={addDepartment}>
          <StructureHeading eyebrow="DEPARTMENT" title="Add department" />
          <label>Parent institution<select required value={departmentForm.institutionId} onChange={(event) => setDepartmentForm({ ...departmentForm, institutionId: event.target.value })}><option value="">Choose an institution</option>{institutionOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <div className="academic-form-grid">
            <label>Department code<input required maxLength="24" value={departmentForm.code} onChange={(event) => setDepartmentForm({ ...departmentForm, code: event.target.value })} placeholder="IT" /></label>
            <label>Department name<input required maxLength="120" value={departmentForm.name} onChange={(event) => setDepartmentForm({ ...departmentForm, name: event.target.value })} placeholder="Information Technology" /></label>
          </div>
          <div className="academic-form-actions"><button type="submit" className="primary-button" disabled={saving === 'department'}>{saving === 'department' ? 'Saving…' : 'Add department'}</button>
            <button type="button" className="secondary-button" disabled={!!saving} onClick={() => { setError(''); setDepartmentForm(emptyDepartment); }}>Cancel</button>
          </div>
        </form>
        <div className="academic-card">
          <StructureHeading eyebrow="DEPARTMENTS" title="Departments" />
          {departments.length ? <div className="academic-record-list">{departments.map((item) => <article className="academic-record" key={item.id}><div><strong>{item.code} · {item.name}</strong><p>{institutionById.get(item.institution_id)?.name || 'Institution not recorded'} · {programmes.filter((programme) => programme.department_id === item.id).length} programme(s)</p></div></article>)}</div> : <p className="academic-helper">No department is configured yet.</p>}
        </div>
      </div>

      <div className="academic-layout">
        <form className="academic-card" aria-label="Add academic programme" onSubmit={addProgramme}>
          <StructureHeading eyebrow="ACADEMIC PROGRAMME" title="Add programme" />
          <label>Programme department<select required value={programmeForm.departmentId} onChange={(event) => setProgrammeForm({ ...programmeForm, departmentId: event.target.value })}><option value="">Choose a department</option>{departmentOptions.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <div className="academic-form-grid">
            <label>Programme code<input required maxLength="24" value={programmeForm.code} onChange={(event) => setProgrammeForm({ ...programmeForm, code: event.target.value })} placeholder="BTECH-IT" /></label>
            <label>Duration in years<input type="number" required min="1" step="1" value={programmeForm.durationYears} onChange={(event) => setProgrammeForm({ ...programmeForm, durationYears: event.target.value })} placeholder="4" /></label>
          </div>
          <label>Programme name<input required maxLength="120" value={programmeForm.name} onChange={(event) => setProgrammeForm({ ...programmeForm, name: event.target.value })} placeholder="B.Tech Information Technology" /></label>
          <div className="academic-form-actions"><button type="submit" className="primary-button" disabled={saving === 'programme'}>{saving === 'programme' ? 'Saving…' : 'Add programme'}</button>
            <button type="button" className="secondary-button" disabled={!!saving} onClick={() => { setError(''); setProgrammeForm(emptyProgramme); }}>Cancel</button>
          </div>
        </form>
        <div className="academic-card">
          <StructureHeading eyebrow="PROGRAMMES" title="Academic programmes" />
          {programmes.length ? <div className="academic-record-list">{programmes.map((item) => <article className="academic-record" key={item.id}><div><strong>{item.code} · {item.name}</strong><p>{departmentById.get(item.department_id)?.name || 'Department not recorded'} · {item.duration_years} year(s)</p></div></article>)}</div> : <p className="academic-helper">No academic programme is configured yet. Duration comes from each programme, not a fixed four years.</p>}
        </div>
      </div>

      <div className="academic-layout">
        <form className="academic-card" aria-label="Add admission cohort" onSubmit={addCohort}>
          <StructureHeading eyebrow="ADMISSION COHORT" title="Add admission cohort" />
          <label>Cohort programme<select required value={cohortForm.programmeId} onChange={(event) => setCohortForm({ ...cohortForm, programmeId: event.target.value })}><option value="">Choose a programme</option>{programmeOptions.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <div className="academic-form-grid">
            <label>Admission cohort label<input required maxLength="60" value={cohortForm.label} onChange={(event) => setCohortForm({ ...cohortForm, label: event.target.value })} placeholder="2026 intake" /></label>
            <label>Admission academic year<select value={cohortForm.admissionYearId} onChange={(event) => setCohortForm({ ...cohortForm, admissionYearId: event.target.value })}><option value="">Not linked</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
          </div>
          <div className="academic-form-actions"><button type="submit" className="primary-button" disabled={saving === 'cohort'}>{saving === 'cohort' ? 'Saving…' : 'Add admission cohort'}</button>
            <button type="button" className="secondary-button" disabled={!!saving} onClick={() => { setError(''); setCohortForm(emptyCohort); }}>Cancel</button>
          </div>
        </form>
        <div className="academic-card">
          <StructureHeading eyebrow="COHORTS" title="Admission cohorts" />
          {cohorts.length ? <div className="academic-record-list">{cohorts.map((item) => <article className="academic-record" key={item.id}><div><strong>{item.label}</strong><p>{programmeById.get(item.programme_id)?.name || 'Programme not recorded'}{item.admission_academic_year_id ? ` · admitted ${years.find((year) => year.id === item.admission_academic_year_id)?.name || ''}` : ''}</p></div></article>)}</div> : <p className="academic-helper">No admission cohort is configured yet.</p>}
        </div>
      </div>

      <div className="academic-layout">
        <form className="academic-card" aria-label="Link section to structure" onSubmit={saveSectionLinks}>
          <StructureHeading eyebrow="ACADEMIC SECTION LINKS" title="Link a section" />
          <label>Section<select value={sectionForm.sectionId} onChange={(event) => { const section = sections.find((item) => item.id === event.target.value); if (section) editSectionLinks(section); else setSectionForm(emptySectionLinks); }}><option value="">Choose a section</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}</select></label>
          <div className="academic-form-grid">
            <label>Section department<select value={sectionForm.departmentId} onChange={(event) => chooseDepartment(event.target.value)}><option value="">Not linked</option>{departmentOptions.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
            <label>Section programme<select value={sectionForm.programmeId} onChange={(event) => chooseProgramme(event.target.value)} disabled={!sectionForm.departmentId}><option value="">Not linked</option>{sectionProgrammes.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          </div>
          <div className="academic-form-grid">
            <label>Section admission cohort<select value={sectionForm.cohortId} onChange={(event) => setSectionForm({ ...sectionForm, cohortId: event.target.value })} disabled={!sectionForm.programmeId}><option value="">Not linked</option>{sectionCohorts.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>Section year of study<input type="number" min="1" step="1" value={sectionForm.yearOfStudy} max={chosenProgramme?.duration_years || undefined} onChange={(event) => setSectionForm({ ...sectionForm, yearOfStudy: event.target.value })} placeholder={chosenProgramme ? `1–${chosenProgramme.duration_years}` : 'Any year'} /></label>
          </div>
          <p className="academic-helper">An academic section is a student group. Physical classrooms, laboratories and seminar halls stay separate in the room inventory.</p>
          <div className="academic-form-actions"><button type="submit" className="primary-button" disabled={saving === 'section' || !sectionForm.sectionId}>{saving === 'section' ? 'Saving…' : 'Save section links'}</button>
            <button type="button" className="secondary-button" disabled={!!saving} onClick={() => { setError(''); setSectionForm(emptySectionLinks); }}>Cancel</button>
          </div>
        </form>
        <div className="academic-card">
          <StructureHeading eyebrow="SECTIONS" title="Section structure" />
          {sections.length ? <div className="academic-record-list">{sections.map((section) => {
            const programme = programmeById.get(section.programme_id);
            const cohort = cohortById.get(section.cohort_id);
            return (
              <article className="academic-record" key={section.id}>
                <div>
                  <strong>{formatSectionIdentity(section, { programme, cohort })}</strong>
                  <p>{section.name}{section.department_id ? ` · ${departmentById.get(section.department_id)?.name || 'Department not recorded'}` : ' · No department linked'}</p>
                </div>
                <button type="button" className="text-button" onClick={() => editSectionLinks(section)}>Edit links</button>
              </article>
            );
          })}</div> : <p className="academic-helper">Create an academic section first, then link it to a programme, cohort and year of study.</p>}
        </div>
      </div>
    </div>
  );
}
