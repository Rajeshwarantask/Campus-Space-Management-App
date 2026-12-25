import React, { useMemo } from 'react';
import { assignedSections, isCompleteScope, timetableScopeStatus } from '../../domain/teacherWorkspace';
import { roomName, shortTime } from './format';

export default function TeacherSections({
  academicData = {}, identity, term, yearName,
  entries = [], entriesStatus = 'idle', entriesError = '',
  rooms = [], focusSectionId = '', onInspectRoom, onOpenSectionTimetable, onRetry,
}) {
  const facultyId = identity.facultyId;
  const entriesReady = entriesStatus === 'ready';
  const entriesLoading = entriesStatus === 'loading' || entriesStatus === 'idle';
  const scopeStatus = timetableScopeStatus(academicData.completeness || [], term?.id, 'institution');
  const complete = isCompleteScope(scopeStatus);
  const sections = useMemo(() => assignedSections({
    facultyId,
    term,
    entries,
    sections: academicData.sections || [],
    subjects: academicData.subjects || [],
    rooms,
    periods: academicData.periods || [],
  }), [facultyId, term, entries, academicData.sections, academicData.subjects, rooms, academicData.periods]);

  return <div className="teacher-sections">
    <div className="teacher-section-head">
      <div>
        <p className="eyebrow">MY SECTIONS</p>
        <h2>Sections you teach.</h2>
        <p>Derived from active timetable entries assigned to you in the selected term. Teaching a section does not grant management or student-record access.</p>
      </div>
    </div>
    {entriesLoading && <div className="availability-empty" role="status"><strong>Loading your sections…</strong><p>Assigned sections are derived from the selected term timetable.</p></div>}
    {!entriesLoading && entriesError && <div className="teacher-alert" role="alert"><strong>Assigned sections unavailable.</strong> {entriesError}{onRetry && <button type="button" className="teacher-link" onClick={onRetry}>Retry</button>}</div>}
    {!entriesLoading && !entriesError && !term && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Assigned sections can only be derived from a configured academic term timetable.</p></div>}
    {!entriesLoading && !entriesError && term && entriesReady && sections.length === 0 && <div className="availability-empty" role="status">
      <strong>No assigned sections are recorded for you in {term.name}.</strong>
      <p>{complete ? 'The term timetable scope is complete or published, and no active timetable entry is assigned to your faculty profile for this term.' : `Timetable completeness is ${String(scopeStatus).replaceAll('_', ' ')}. This list may be incomplete.`}</p>
    </div>}
    {!entriesLoading && !entriesError && term && sections.length > 0 && <>
      <div className="availability-notice" role="status">Section information is read-only and reflects your timetable assignments. {yearName ? `${yearName} · ` : ''}{term.name}.</div>
      <div className="teacher-section-list">
        {sections.map((section) => {
          const headingId = `teacher-section-heading-${section.sectionId}`;
          const focus = focusSectionId && focusSectionId === section.sectionId;
          return <article id={`teacher-section-${section.sectionId}`} className={focus ? 'teacher-card teacher-section-card focused' : 'teacher-card teacher-section-card'} aria-labelledby={headingId} key={section.sectionId}>
            <div className="teacher-card-heading">
              <div>
                <p className="eyebrow">SECTION</p>
                <h3 id={headingId}>{section.code} · {section.name}</h3>
                <p className="teacher-muted">{section.yearOfStudy ? `Year of study ${section.yearOfStudy}` : 'Year of study not recorded'} · {yearName ? `${yearName} · ` : ''}{term.name} · {section.schedule.length} scheduled period{section.schedule.length === 1 ? '' : 's'}</p>
              </div>
              <span className="teacher-state teaching">Teaching assignment · read-only</span>
            </div>
            <div className="teacher-section-subjects">
              <h4>Subjects taught</h4>
              {section.subjects.length > 0 ? <ul className="teacher-tags">{section.subjects.map((subject) => <li key={subject.id}>{subject.code ? `${subject.code} · ` : ''}{subject.name}</li>)}</ul> : <p className="teacher-muted">No subject is recorded for these assignments.</p>}
            </div>
            <div className="teacher-section-schedule">
              <h4>Scheduled teaching periods</h4>
              <ul className="teacher-class-list">
                {section.schedule.map((slot, index) => <li className="teacher-class-row" key={`${slot.dayOfWeek}-${slot.period?.id || slot.entry.period}-${slot.entry.id || index}`}>
                  <span className="teacher-class-time">{slot.day}<br />{slot.period ? `${slot.period.display_name} · ` : ''}{shortTime(slot.startsAt)}–{shortTime(slot.endsAt)}</span>
                  <div className="teacher-class-meta">
                    <strong>{slot.subjectName}</strong>
                    <span>{roomName(slot.room)}</span>
                    {slot.room && <button type="button" className="teacher-link" onClick={() => onInspectRoom(slot.room.id, { roomId: slot.room.id, termId: term.id })}>Inspect {slot.room.code} →</button>}
                  </div>
                </li>)}
              </ul>
            </div>
            <div className="teacher-section-actions">
              <button type="button" className="secondary-button" onClick={() => onOpenSectionTimetable({ termId: term.id, sectionId: section.sectionId, dayOfWeek: section.schedule[0]?.dayOfWeek || 1 })}>Open section timetable →</button>
            </div>
            <p className="teacher-note">You teach this section. This does not authorize you to manage the section, edit its timetable, or access student records. Student lists, registration numbers, attendance and performance are not implemented in Northstar and are not shown here.</p>
          </article>;
        })}
      </div>
    </>}
  </div>;
}
