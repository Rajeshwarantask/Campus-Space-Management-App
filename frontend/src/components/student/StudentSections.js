import React, { useMemo } from 'react';
import { roomName, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

export default function StudentSections({
  academicData = {}, term, termId, catalog = [],
  entriesStatus = 'idle', entriesError = '',
  focusSectionId = '', selectedSectionId = '',
  onYearChange, onTermChange, onRetry, onOpenSectionTimetable,
}) {
  const years = useMemo(() => academicData.years || [], [academicData.years]);
  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);
  const yearId = term?.academic_year_id || years.find((year) => year.status === 'active')?.id || years[0]?.id || '';
  const yearTerms = terms.filter((item) => item.academic_year_id === yearId);
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');

  return <div className="student-sections">
    <div className="student-section-head">
      <div>
        <p className="eyebrow">SECTION INFORMATION</p>
        <h2>Explore sections.</h2>
        <p>Section details are derived from the shared academic timetable for the selected term. The Student Workspace is read-only and grants no section management capability.</p>
      </div>
    </div>

    <div className="student-notice" role="note">
      <strong>Your own section is not shown.</strong> Northstar stores no student-to-section relationship or registration-number mapping for this sign-in, so no section is assigned to your account here.
    </div>

    {entriesLoading && <div className="availability-empty" role="status"><strong>Loading section information…</strong><p>Sections and their scheduled periods are not shown until the selected term timetable loads.</p></div>}
    {!entriesLoading && entriesError && <div className="student-alert" role="alert"><strong>Section information unavailable.</strong> {entriesError}{onRetry && <button type="button" className="student-link" onClick={onRetry}>Retry</button>}</div>}

    {!entriesLoading && !entriesError && <>
      <div className="student-toolbar">
        <label>Academic year<select value={yearId} onChange={(event) => onYearChange(event.target.value)}><option value="">Choose a year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
        <label>Term<select value={termId} onChange={(event) => onTermChange(event.target.value)}><option value="">Choose a term</option>{yearTerms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>

      {!term && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Sections can only be listed for a configured academic term.</p></div>}

      {term && catalog.length === 0 && <div className="availability-empty" role="status">
        <strong>No active sections are configured for {term.name}.</strong>
        <p>An administrator must configure sections before section information can be shown.</p>
      </div>}

      {term && catalog.length > 0 && <>
        <div className="availability-notice" role="status">Read-only section information · {term.name} · {catalog.length} active section{catalog.length === 1 ? '' : 's'}. Registration numbers, student lists, attendance and grades are not stored in Northstar and are not shown here.</div>
        <div className="student-section-list">
          {catalog.map((item) => {
            const titleId = `student-section-title-${item.sectionId}`;
            const highlighted = (focusSectionId && focusSectionId === item.sectionId) || (selectedSectionId && selectedSectionId === item.sectionId);
            return <article className={highlighted ? 'student-card student-section-card focused' : 'student-card student-section-card'} aria-labelledby={titleId} key={item.sectionId}>
              <div className="student-card-heading">
                <div>
                  <p className="eyebrow">SECTION</p>
                  <h3 id={titleId}>{item.code} · {item.name}</h3>
                  <p className="student-muted">{item.yearOfStudy ? `Year of study ${item.yearOfStudy}` : 'Year of study not recorded'} · {item.schedule.length} scheduled period{item.schedule.length === 1 ? '' : 's'} · {term.name}</p>
                </div>
                <span className={item.complete ? 'student-state teaching' : 'student-state unknown'}>{item.complete ? 'Timetable complete' : `Completeness ${labelFor(item.scopeStatus)}`}</span>
              </div>
              <dl className="student-facts">
                <div><dt>Timetable completeness</dt><dd>{labelFor(item.scopeStatus)}</dd></div>
                <div><dt>Faculty</dt><dd>{item.faculty.length > 0 ? item.faculty.join(', ') : item.unresolvedFaculty ? 'Faculty directory details unavailable' : 'No faculty recorded'}</dd></div>
              </dl>
              <div className="student-section-subjects">
                <h4>Subjects</h4>
                {item.subjects.length > 0
                  ? <ul className="student-tags">{item.subjects.map((subject) => <li key={subject.id}>{subject.code ? `${subject.code} · ` : ''}{subject.name}</li>)}</ul>
                  : <p className="student-muted">{item.dataReady ? 'No subject is recorded for this section in the selected term.' : 'Subjects could not be resolved because the term timetable is unavailable.'}</p>}
              </div>
              <div className="student-section-schedule">
                <h4>Scheduled periods</h4>
                {item.schedule.length > 0
                  ? <ul className="student-class-list">{item.schedule.map((slot, index) => <li className="student-class-row" key={`${slot.dayOfWeek}-${slot.period?.id || slot.entry.period}-${slot.entry.id || index}`}>
                    <span className="student-class-time">{slot.day}<br />{slot.period ? `${slot.period.display_name} · ` : ''}{shortTime(slot.startsAt)}–{shortTime(slot.endsAt)}</span>
                    <div className="student-class-meta">
                      <strong>{slot.subjectName}</strong>
                      <span>{roomName(slot.room)}</span>
                    </div>
                  </li>)}</ul>
                  : <p className="student-muted">{!item.dataReady ? 'Scheduled periods could not be loaded.' : item.complete ? `No class is scheduled for this section in ${term.name}.` : `No class is recorded for this section, but its timetable completeness is ${labelFor(item.scopeStatus)}, so the schedule is unknown rather than free.`}</p>}
              </div>
              <div className="student-card-actions">
                <button type="button" className="secondary-button" onClick={() => onOpenSectionTimetable(item.sectionId)}>{item.sectionId === selectedSectionId ? 'Open section timetable →' : 'View section timetable →'}</button>
              </div>
              <p className="student-note">Section information is read-only. Student rosters and registration numbers are managed by your institution; attendance and grades are not displayed, and schedules are institutional timetable records, not evidence of physical presence.</p>
            </article>;
          })}
        </div>
      </>}
    </>}
  </div>;
}
