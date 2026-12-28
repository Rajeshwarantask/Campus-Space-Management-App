import React, { useMemo } from 'react';
import { sectionScheduleSummary } from '../../domain/studentWorkspace';
import { dateOnlyLabel, roomName, shortTime } from '../shared/format';


export default function StudentOverview({
  identity, term, now, timeZone,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], selectedSection = null, selectedInfo = null,
  onOpenDay, onRetry, onRefresh,
}) {
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const subjects = useMemo(() => academicData.subjects || [], [academicData.subjects]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);
  const entriesLoading = Boolean(term?.id) && (entriesStatus === 'loading' || entriesStatus === 'idle');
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
  const todayClasses = selectedSection ? summary.todayClasses : [];

  return <div className="student-overview">
      {identity.status === 'unavailable' && <div role="alert">
        <strong>Personal record unavailable</strong>
        <p>{identity.reason}</p>
        {onRefresh && <button className="secondary-button" onClick={onRefresh}>Refresh account data</button>}
      </div>}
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
          {selectedInfo?.complete ? 'No classes scheduled.' : 'Schedule incomplete.'}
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
                {isCurrent && <span className="student-class-actions">
                  <span className="student-state current">Current period</span>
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

  </div>;
}
