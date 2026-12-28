import React, { useMemo } from 'react';
import { activePeriodsFor, currentPeriodState } from '../../domain/teacherWorkspace';
import { sectionScheduleSummary } from '../../domain/studentWorkspace';
import { dateOnlyLabel, roomName, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

export default function StudentOverview({
  identity, term, yearName, now, timeZone,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], selectedSection = null, selectedInfo = null,
  onOpenArea, onOpenDay, onInspectRoom, onRetry, onRefresh,
}) {
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const subjects = useMemo(() => academicData.subjects || [], [academicData.subjects]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, term?.id), [periodsAll, term?.id]);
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
        <div className="student-card-heading">
          <h3 id="student-record-heading">{identity.displayName || recordHeading}</h3>
          <button type="button" className="student-link" onClick={() => onOpenArea('sections')}>Section information →</button>
        </div>
        {identity.status === 'unavailable' && <p role="alert">{identity.reason}</p>}
        <dl className="student-facts">
          <div><dt>Registration number</dt><dd>{identity.registrationNumber || 'Not available'}</dd></div>
          <div><dt>Your section</dt><dd>{selectedSection?.code || selectedSection?.name || 'Not linked'}</dd></div>
          <div><dt>Academic term</dt><dd>{term ? `${yearName ? `${yearName} · ` : ''}${term.name}` : 'No term configured'}</dd></div>
          <div><dt>Current academic period</dt><dd>{periodText}</dd></div>
        </dl>
        {identity.status === 'unavailable' && onRefresh && <button type="button" className="secondary-button" onClick={onRefresh}>Refresh account data</button>}
      </section>

      <section className="student-card" aria-labelledby="student-today-heading">
        <div className="student-card-heading">
          <div>
            <h3 id="student-today-heading">Today’s classes</h3>
          </div>
        </div>
        {entriesLoading && <p className="student-muted" role="status">Loading the term timetable…</p>}
        {!entriesLoading && entriesError && <div className="student-alert" role="alert">{entriesError}{onRetry && <button type="button" className="student-link" onClick={onRetry}>Retry</button>}</div>}
        {!entriesLoading && !entriesError && !term && <p className="student-muted">No academic term is configured.</p>}
        {!entriesLoading && !entriesError && term && !selectedSection && <>
          <p className="student-muted">No active enrolment. Contact your department.</p>
        </>}
        {!entriesLoading && !entriesError && term && selectedSection && !summary.todayInTerm && <p className="student-muted">Outside the academic term.</p>}
        {!entriesLoading && !entriesError && term && selectedSection && summary.todayInTerm && todayClasses.length === 0 && <p className="student-muted">
          No classes scheduled.{!selectedInfo?.complete ? ` This section’s timetable completeness is ${scopeLabel}, so the day is not confirmed complete.` : ''}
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
        {!entriesLoading && !entriesError && term && selectedSection && summary.todayInTerm && (summary.nextClass || todayClasses.length > 0) && (
          summary.nextClass
            ? <div className="student-next-class">
              <strong>Next scheduled class</strong>
              <p>{dateOnlyLabel(summary.nextClass.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {shortTime(summary.nextClass.entry.starts_at)}–{shortTime(summary.nextClass.entry.ends_at)} · {subjectName(summary.nextClass.entry)}</p>
              <p className="student-muted">{summary.nextClass.period ? `${summary.nextClass.period.display_name} · ` : ''}{roomName(roomFor(summary.nextClass.entry))}</p>
              <button type="button" className="student-link" onClick={() => onOpenDay(summary.nextClass.date)}>Open day timetable →</button>
            </div>
            : <p className="student-muted">No more classes this term.</p>
        )}
      </section>

    </div>
  </div>;
}
