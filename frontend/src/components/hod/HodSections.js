import React, { useMemo } from 'react';
import { campusDate } from '../../domain/bookingWindow';
import { activePeriodsFor, currentPeriodState, weekdayForDate } from '../../domain/teacherWorkspace';
import { departmentSectionRoster } from '../../domain/hodWorkspace';
import { roomName, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

export default function HodSections({
  scope, term, termId, entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], now = new Date(), timeZone = 'Asia/Kolkata',
  onOpenTimetable, onInspectRoom, onRetry,
}) {
  const dataReady = entriesStatus === 'ready';
  const today = useMemo(() => campusDate(now, timeZone), [now, timeZone]);
  const subjects = useMemo(() => academicData.subjects || [], [academicData.subjects]);
  const sectionsAll = useMemo(() => academicData.sections || [], [academicData.sections]);
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, term?.id), [periodsAll, term?.id]);
  const current = useMemo(() => currentPeriodState({ periods: termPeriods, now, timeZone }), [termPeriods, now, timeZone]);
  const roster = useMemo(() => departmentSectionRoster({
    scope, term, sections: sectionsAll, entries: dataReady ? entries : [], subjects, rooms, periods: periodsAll,
    completeness, facultyProfiles: academicData.facultyProfiles || [], date: today, dataReady,
  }), [scope, term, sectionsAll, entries, dataReady, subjects, rooms, periodsAll, completeness, academicData.facultyProfiles, today]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);
  const roomById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const subjectName = (entry) => subjectById.get(entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');
  const years = academicData.years || [];
  const yearName = years.find((year) => year.id === term?.academic_year_id)?.name || '';
  const upcomingNumber = current.status === 'in-period' ? Number(current.period.period_number) + 1
    : current.status === 'between' && current.nextPeriod ? Number(current.nextPeriod.period_number) : null;

  return <div className="hod-sections">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">ACADEMIC SECTIONS</p>
        <h2>Department sections.</h2>
        <p>Section details are derived from the shared academic timetable for the selected term and limited to authoritative department section membership. Section names never establish department membership; student identities are listed in the Students area, and attendance or performance data is not stored.</p>
      </div>
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading the term timetable… Scheduled periods, free periods and faculty assignments stay unknown until it loads.</div>}
    {!term && !entriesLoading && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Department sections can only be listed for a configured academic term.</p></div>}

    {roster.status !== 'available' && <section className="hod-card hod-unavailable-panel" role="status">
      <p className="eyebrow">DEPARTMENT SECTIONS UNAVAILABLE</p>
      <h3>Department section membership cannot be established</h3>
      <p className="hod-muted">{roster.reason}</p>
      <p className="hod-note">Sections are never attributed to a department from their code, name or timetable usage. Institution-wide section information remains available through Student free time and the academic timetable.</p>
    </section>}

    {roster.status === 'available' && term && <>
      <p className="hod-context-line">{roster.count} department section{roster.count === 1 ? '' : 's'} · {yearName ? `${yearName} · ` : ''}{term.name} · {roster.completeCount} complete timetable scope{roster.completeCount === 1 ? '' : 's'} · {roster.incompleteCount} incomplete</p>
      {roster.unresolvedMemberIds.length > 0 && <div className="hod-alert" role="status">{roster.unresolvedMemberIds.length} department section record{roster.unresolvedMemberIds.length === 1 ? ' is' : 's are'} not present in this term’s configuration, so {roster.unresolvedMemberIds.length === 1 ? 'it is' : 'they are'} not listed.</div>}
      {roster.rows.length === 0 && <div className="availability-empty" role="status"><strong>No active department sections are configured for {term.name}.</strong><p>An administrator must configure sections before department section information can be shown.</p></div>}

      <div className="hod-card-list">
        {roster.rows.map((row) => {
          const headingId = `hod-section-heading-${row.sectionId}`;
          const day = row.today;
          const facultyList = row.faculty.length > 0 ? row.faculty.join(', ') : row.unresolvedFaculty ? 'Faculty directory details unavailable' : 'No faculty recorded';
          const roomLabels = [...new Map(row.schedule.filter((slot) => slot.room).map((slot) => [slot.room.id, `${slot.room.code} · ${slot.room.name}`])).values()];
          const upcoming = day ? day.rows.filter((slot) => slot.status === 'teaching' && upcomingNumber !== null && Number(slot.period.period_number) >= upcomingNumber) : [];
          return <article className="hod-card hod-section-card" aria-labelledby={headingId} key={row.sectionId}>
            <div className="hod-card-heading">
              <div>
                <p className="eyebrow">SECTION</p>
                <h3 id={headingId}>{row.code} · {row.name}</h3>
                <p className="hod-muted">{row.yearOfStudy ? `Year of study ${row.yearOfStudy}` : 'Year of study not recorded'} · {row.schedule.length} scheduled period{row.schedule.length === 1 ? '' : 's'} · {yearName ? `${yearName} · ` : ''}{term.name}</p>
              </div>
              <span className={row.complete ? 'hod-state teaching' : 'hod-state unknown'}>{row.complete ? 'Timetable complete' : `Completeness ${labelFor(row.scopeStatus)}`}</span>
            </div>
            <dl className="hod-facts">
              <div><dt>Academic year and term</dt><dd>{yearName ? `${yearName} · ` : ''}{term.name}</dd></div>
              <div><dt>Timetable completeness</dt><dd>{labelFor(row.scopeStatus)}</dd></div>
              <div><dt>Assigned faculty</dt><dd>{facultyList}</dd></div>
              <div><dt>Assigned rooms</dt><dd>{roomLabels.length > 0 ? roomLabels.join(', ') : 'No room recorded'}</dd></div>
            </dl>

            <div className="hod-subsection">
              <h4>Assigned subjects</h4>
              {row.subjects.length > 0
                ? <ul className="hod-tags">{row.subjects.map((subject) => <li key={subject.id}>{subject.code ? `${subject.code} · ` : ''}{subject.name}</li>)}</ul>
                : <p className="hod-muted">{row.dataReady ? `No subject is recorded for this section in ${term.name}.` : 'Subjects could not be resolved because the term timetable is unavailable.'}</p>}
            </div>

            <div className="hod-subsection">
              <h4>Today’s periods · {current.status === 'in-period' ? `${current.period.display_name} is in progress` : current.status === 'between' && current.nextPeriod ? `Next: ${current.nextPeriod.display_name} at ${shortTime(current.nextPeriod.starts_at)}` : 'Between periods'}</h4>
              {!dataReady && <p className="hod-muted">{entriesLoading ? 'Loading the term timetable…' : 'Today’s periods are unavailable because the term timetable could not be loaded.'}</p>}
              {dataReady && day && !(today >= term.starts_on && today <= term.ends_on) && <p className="hod-muted">Today is outside {term.name}; no period is evaluated.</p>}
              {dataReady && day && today >= term.starts_on && today <= term.ends_on && <ul className="hod-schedule-list">
                {day.rows.map((slot) => {
                  const isCurrent = current.status === 'in-period' && current.period.id === slot.period.id;
                  return <li className={`hod-schedule-row ${slot.status} ${isCurrent ? 'current' : ''}`} key={slot.period.id}>
                    <span className="hod-schedule-time">{slot.period.display_name}<br />{shortTime(slot.period.starts_at)}–{shortTime(slot.period.ends_at)}</span>
                    <div className="hod-schedule-body">
                      {slot.status === 'teaching'
                        ? <>
                          <strong>{subjectName(slot.entry)}</strong>
                          <span>{slot.entry?.faculty_id ? (academicData.facultyProfiles || []).find((person) => person.id === slot.entry.faculty_id)?.display_name || 'Faculty directory details unavailable' : 'Faculty not recorded'} · {roomName(roomById.get(slot.entry?.room_id))}</span>
                          {slot.entry?.room_id && onInspectRoom && <button type="button" className="hod-link" onClick={() => onInspectRoom(slot.entry.room_id, { date: today, termId: term.id })}>Inspect {roomById.get(slot.entry.room_id)?.code || 'room'} →</button>}
                        </>
                        : <span>{slot.status === 'free' ? 'Academically free period' : 'Availability unknown'} — {slot.reason}</span>}
                    </div>
                  </li>;
                })}
              </ul>}
              {dataReady && day && today >= term.starts_on && today <= term.ends_on && <p className="hod-row-meta">Academically free periods today: {day.free.length} · unknown: {day.unknown.length}. {row.complete ? '' : `This section’s timetable scope is ${labelFor(row.scopeStatus)}, so unrecorded periods are unknown rather than free.`}</p>}
              {upcoming.length > 0 && <p className="hod-row-meta">Upcoming today: {upcoming.map((slot) => `${slot.period.display_name} at ${shortTime(slot.period.starts_at)}`).join(' · ')}</p>}
            </div>

            {row.schedule.length > 0 && <div className="hod-subsection">
              <h4>Weekly schedule</h4>
              <ul className="hod-schedule-list">
                {row.schedule.map((slot, index) => <li className="hod-schedule-row teaching" key={`${slot.dayOfWeek}-${slot.period?.id || slot.entry.period}-${slot.entry.id || index}`}>
                  <span className="hod-schedule-time">{slot.day}<br />{slot.period ? `${slot.period.display_name} · ` : ''}{shortTime(slot.startsAt)}–{shortTime(slot.endsAt)}</span>
                  <div className="hod-schedule-body">
                    <strong>{slot.subjectName}</strong>
                    <span>{roomName(slot.room)}</span>
                  </div>
                </li>)}
              </ul>
            </div>}

            <div className="hod-actions">
              {onOpenTimetable && <button type="button" className="secondary-button" onClick={() => onOpenTimetable({ termId: term.id, sectionId: row.sectionId, dayOfWeek: weekdayForDate(today) })}>Open section timetable →</button>}
            </div>
            <p className="hod-note">Read-only section timetable view. Student identities are listed in the Students area from authoritative enrolment records; attendance and performance data are not stored or shown. Section and timetable modifications remain administrator operations.</p>
          </article>;
        })}
      </div>
    </>}
  </div>;
}
