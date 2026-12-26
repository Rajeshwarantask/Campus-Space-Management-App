import React, { useMemo } from 'react';
import { activePeriodsFor, currentPeriodState, isCompleteScope, timetableScopeStatus } from '../../domain/teacherWorkspace';
import { STUDENT_WORKSPACE_LIMITS, sectionScheduleSummary } from '../../domain/studentWorkspace';
import { clockLabel, dateOnlyLabel, roomName, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

export default function StudentOverview({
  identity, term, yearName, now, timeZone, today,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], selectedSection = null, selectedInfo = null,
  onOpenArea, onOpenDay, onInspectRoom, onRetry, onRefresh,
}) {
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const subjects = useMemo(() => academicData.subjects || [], [academicData.subjects]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, term?.id), [periodsAll, term?.id]);
  const entriesReady = entriesStatus === 'ready';
  const entriesLoading = Boolean(term?.id) && (entriesStatus === 'loading' || entriesStatus === 'idle');
  const current = useMemo(() => currentPeriodState({ periods: termPeriods, now, timeZone }), [termPeriods, now, timeZone]);
  const sectionId = selectedSection?.id || '';
  const summary = useMemo(() => sectionScheduleSummary({
    sectionId,
    term,
    periods: periodsAll,
    entries,
    now,
    timeZone,
  }), [sectionId, term, periodsAll, entries, now, timeZone]);

  const institutionStatus = timetableScopeStatus(completeness, term?.id, 'institution');
  const institutionComplete = isCompleteScope(institutionStatus);
  const sectionCode = selectedInfo?.code || selectedSection?.code || 'Section';
  const subjectName = (entry) => subjectById.get(entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const roomFor = (entry) => roomsById.get(entry?.room_id) || null;
  const periodText = current.status === 'in-period'
    ? `${current.period.display_name} · ${shortTime(current.period.starts_at)}–${shortTime(current.period.ends_at)}`
    : current.status === 'between'
      ? (current.nextPeriod ? `Between periods · next: ${current.nextPeriod.display_name} at ${shortTime(current.nextPeriod.starts_at)}` : 'Between periods · no further period is configured today')
      : 'No canonical periods configured';

  const recordHeading = identity.status === 'not_linked' ? 'Personal record not linked'
    : identity.status === 'unavailable' ? 'Personal record unavailable'
      : identity.status === 'unauthenticated' ? 'Sign in required'
        : 'Student record';
  const todayClasses = selectedSection ? summary.todayClasses : [];
  const scopeLabel = selectedInfo ? labelFor(selectedInfo.scopeStatus) : 'choose a section';

  return <div className="student-overview">
    <div className="student-overview-grid">
      <section className="student-card" aria-labelledby="student-record-heading">
        <p className="eyebrow">STUDENT RECORD</p>
        <h3 id="student-record-heading">{recordHeading}</h3>
        <p className="student-muted">{identity.reason || (identity.status === 'verified' ? 'Verified student record.' : 'Personal academic identity is unavailable.')}</p>
        <dl className="student-facts">
          <div><dt>Registration number</dt><dd>{identity.registrationNumber || 'Not available'}</dd></div>
          <div><dt>Your section</dt><dd>{selectedSection?.code || selectedSection?.name || 'Not linked'}</dd></div>
          <div><dt>Academic term</dt><dd>{term ? `${yearName ? `${yearName} · ` : ''}${term.name}` : 'No term configured'}</dd></div>
          <div><dt>Campus date and time</dt><dd>{dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {clockLabel(now, timeZone)} {timeZone}</dd></div>
          <div><dt>Current academic period</dt><dd>{periodText}</dd></div>
        </dl>
        {identity.status === 'unavailable' && onRefresh && <button type="button" className="secondary-button" onClick={onRefresh}>Refresh account data</button>}
        <p className="student-note">Northstar does not infer a student, registration number or section from your email or account role. Those details appear only when an authoritative student record exists.</p>
      </section>

      <section className="student-card" aria-labelledby="student-today-heading">
        <div className="student-card-heading">
          <div>
            <p className="eyebrow">TODAY · {dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            <h3 id="student-today-heading">Section classes today</h3>
          </div>
          {selectedInfo && <span className="student-state">{sectionCode}</span>}
        </div>
        {entriesLoading && <p className="student-muted" role="status">Loading the term timetable…</p>}
        {!entriesLoading && entriesError && <div className="student-alert" role="alert">{entriesError}{onRetry && <button type="button" className="student-link" onClick={onRetry}>Retry</button>}</div>}
        {!entriesLoading && !entriesError && !term && <p className="student-muted">No academic term is configured.</p>}
        {!entriesLoading && !entriesError && term && !selectedSection && <>
          <p className="student-muted">Personal timetable unavailable: Northstar has no student-to-section link for this account. Choose a section to inspect its timetable.</p>
          <button type="button" className="secondary-button" onClick={() => onOpenArea('sections')}>Browse section information →</button>
        </>}
        {!entriesLoading && !entriesError && term && selectedSection && !summary.todayInTerm && <p className="student-muted">Today is outside {term.name}; no class is evaluated for {sectionCode}.</p>}
        {!entriesLoading && !entriesError && term && selectedSection && summary.todayInTerm && todayClasses.length === 0 && <p className="student-muted">
          No class is recorded for {sectionCode} today.{!selectedInfo?.complete ? ` This section’s timetable completeness is ${scopeLabel}, so the day is not confirmed complete.` : ''}
        </p>}
        {!entriesLoading && !entriesError && term && selectedSection && summary.todayInTerm && todayClasses.length > 0 && <ul className="student-class-list">
          {todayClasses.map((item) => {
            const room = roomFor(item.entry);
            const isCurrent = Boolean(summary.currentClass) && summary.currentClass.entry.id === item.entry.id && summary.currentClass.date === item.date;
            return <li className={isCurrent ? 'student-class-row current' : 'student-class-row'} key={`${item.date}-${item.entry.id}`}>
              <span className="student-class-time">{shortTime(item.entry.starts_at)}–{shortTime(item.entry.ends_at)}</span>
              <div className="student-class-meta">
                <strong>{subjectName(item.entry)}</strong>
                <span>{item.period ? `${item.period.display_name} · ` : ''}{roomName(room)}</span>
                {(isCurrent || (item.entry.room_id && onInspectRoom)) && <span className="student-class-actions">
                  {item.entry.room_id && onInspectRoom && <button type="button" className="student-link" onClick={() => onInspectRoom(item.entry.room_id, { date: item.date, termId: term?.id })}>Check room availability →</button>}
                  {isCurrent && <span className="student-state current">Current period</span>}
                </span>}
              </div>
            </li>;
          })}
        </ul>}
        {!entriesLoading && !entriesError && term && selectedSection && summary.todayInTerm && (
          summary.nextClass
            ? <div className="student-next-class">
              <strong>Next scheduled class</strong>
              <p>{dateOnlyLabel(summary.nextClass.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {shortTime(summary.nextClass.entry.starts_at)}–{shortTime(summary.nextClass.entry.ends_at)} · {subjectName(summary.nextClass.entry)}</p>
              <p className="student-muted">{summary.nextClass.period ? `${summary.nextClass.period.display_name} · ` : ''}{roomName(roomFor(summary.nextClass.entry))}</p>
              <button type="button" className="student-link" onClick={() => onOpenDay(summary.nextClass.date)}>Open day timetable →</button>
            </div>
            : <p className="student-muted">No upcoming class is recorded for {sectionCode} for the remainder of {term.name}.</p>
        )}
        <p className="student-note">Scheduled classes for the chosen section only. This is not attendance or proof of physical presence.</p>
      </section>

      <section className="student-card" aria-labelledby="student-section-heading">
        <div className="student-card-heading">
          <div>
            <p className="eyebrow">SECTION ACCESS</p>
            <h3 id="student-section-heading">{selectedInfo ? `${selectedInfo.code} · ${selectedInfo.name}` : 'No section selected'}</h3>
          </div>
          {selectedInfo && <span className="student-state">{selectedInfo.complete ? 'Complete timetable scope' : 'Completeness not confirmed'}</span>}
        </div>
        {!selectedInfo ? <>
          <p className="student-muted">Choose any active section for the selected term to view its subjects, scheduled periods and timetable evidence. The choice is not stored as your section.</p>
          <div className="student-card-actions">
            <button type="button" className="secondary-button" onClick={() => onOpenArea('sections')}>Open section information →</button>
            <button type="button" className="secondary-button" onClick={() => onOpenArea('timetable')}>Open section timetable →</button>
          </div>
        </> : <>
          <p className="student-muted">{selectedInfo.yearOfStudy ? `Year of study ${selectedInfo.yearOfStudy}` : 'Year of study not recorded'} · {selectedInfo.schedule.length} scheduled period{selectedInfo.schedule.length === 1 ? '' : 's'} · {term?.name}</p>
          {selectedInfo.subjects.length > 0
            ? <ul className="student-tags">{selectedInfo.subjects.map((subject) => <li key={subject.id}>{subject.code ? `${subject.code} · ` : ''}{subject.name}</li>)}</ul>
            : <p className="student-muted">{entriesReady ? `No subject is recorded for this section in ${term?.name}.` : 'Subjects could not be loaded because the term timetable is unavailable.'}</p>}
          <div className="student-card-actions">
            <button type="button" className="secondary-button" onClick={() => onOpenArea('timetable')}>Open section timetable →</button>
            <button type="button" className="secondary-button" onClick={() => onOpenArea('sections')}>Section information →</button>
          </div>
        </>}
        <p className="student-note">Section information is read-only. It never lists students, registration numbers, attendance or grades.</p>
      </section>

      <section className="student-card" aria-labelledby="student-evidence-heading">
        <p className="eyebrow">TIMETABLE EVIDENCE</p>
        <h3 id="student-evidence-heading">Completeness and free periods</h3>
        <dl className="student-facts">
          <div><dt>Institution scope</dt><dd>{labelFor(institutionStatus)}</dd></div>
          <div><dt>Selected section scope</dt><dd>{scopeLabel}</dd></div>
        </dl>
        <p className="student-muted">{institutionComplete
          ? 'The institutional timetable scope is complete or published for this term.'
          : 'The institutional timetable scope is not complete, so unrecorded periods stay unknown rather than free.'}</p>
        <p className="student-note">Free periods are inferred only when the matching scope is complete or published. Missing timetable data is shown as unknown, never free.</p>
      </section>
    </div>

    <section className="student-card" aria-labelledby="student-limits-heading">
      <p className="eyebrow">WORKSPACE BOUNDARIES</p>
      <h3 id="student-limits-heading">What stays outside the Student Workspace</h3>
      <ul className="student-limits">{STUDENT_WORKSPACE_LIMITS.map((limit) => <li key={limit}>{limit}</li>)}</ul>
    </section>
  </div>;
}
