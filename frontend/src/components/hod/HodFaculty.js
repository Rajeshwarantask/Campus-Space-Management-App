import React, { useMemo, useState } from 'react';
import { campusDate } from '../../domain/bookingWindow';
import { weekdayForDate } from '../../domain/teacherWorkspace';
import { departmentFacultyRoster } from '../../domain/hodWorkspace';
import { dateOnlyLabel, roomName, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');
const ACTIVITY_FILTERS = [
  ['all', 'All faculty'],
  ['teaching', 'Teaching today'],
  ['free', 'Academically free today'],
  ['unknown', 'Availability unknown'],
  ['upcoming', 'Upcoming teaching'],
];

export default function HodFaculty({
  scope, term, termId, yearName,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], now = new Date(), timeZone = 'Asia/Kolkata',
  onOpenTimetable, onOpenResourceDiscovery, onRetry,
}) {
  const [query, setQuery] = useState('');
  const [activity, setActivity] = useState('all');
  const dataReady = entriesStatus === 'ready';
  const today = useMemo(() => campusDate(now, timeZone), [now, timeZone]);
  const subjects = useMemo(() => academicData.subjects || [], [academicData.subjects]);
  const sections = useMemo(() => academicData.sections || [], [academicData.sections]);
  const roster = useMemo(() => departmentFacultyRoster({
    scope, term, entries: dataReady ? entries : [], facultyProfiles: academicData.facultyProfiles || [],
    subjects, sections, rooms, periods: academicData.periods || [], completeness: academicData.completeness || [],
    now, timeZone, dataReady,
  }), [scope, term, entries, dataReady, academicData.facultyProfiles, academicData.periods, academicData.completeness, subjects, sections, rooms, now, timeZone]);
  const subjectById = useMemo(() => new Map(subjects.map((subject) => [subject.id, subject])), [subjects]);
  const sectionById = useMemo(() => new Map(sections.map((section) => [section.id, section])), [sections]);
  const roomById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const subjectName = (entry) => subjectById.get(entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');

  const text = query.trim().toLowerCase();
  const visible = roster.status === 'available' ? roster.rows.filter((row) => {
    if (activity === 'teaching' && !(row.today && row.today.teaching > 0)) return false;
    if (activity === 'free' && !(row.today && row.today.free > 0)) return false;
    if (activity === 'unknown' && !(row.today && row.today.unknown > 0)) return false;
    if (activity === 'upcoming' && row.upcoming.length === 0) return false;
    if (!text) return true;
    return [row.displayName, ...row.subjects.map((item) => `${item.code} ${item.name}`), ...row.sections.map((item) => `${item.code} ${item.name}`)]
      .join(' ').toLowerCase().includes(text);
  }) : [];

  return <div className="hod-faculty">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">FACULTY</p>
        <h2>Department faculty directory.</h2>
        <p>Built from existing authorized faculty directory records and department timetable assignments. This view is read-only: private faculty reservation details, personal information and account credentials are not accessible here, and no faculty account or profile management is offered.</p>
      </div>
      {onOpenResourceDiscovery && <div className="hod-actions"><button type="button" className="secondary-button" onClick={onOpenResourceDiscovery}>Search campus resources →</button></div>}
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading {yearName ? `${yearName} · ` : ''}{term ? term.name : 'the selected term'} timetable… Today’s schedules, free periods and upcoming teaching stay unknown until it loads.</div>}

    {roster.status !== 'available' && <section className="hod-card hod-unavailable-panel" role="status">
      <p className="eyebrow">DEPARTMENT FACULTY UNAVAILABLE</p>
      <h3>Department faculty membership cannot be established</h3>
      <p className="hod-muted">{roster.reason}</p>
      <p className="hod-note">No faculty list is inferred from display names, email addresses, staff identifiers or free-text department fields. Institution-wide faculty availability remains available through the shared Faculty availability view.</p>
      <div className="hod-actions">
        {onOpenResourceDiscovery && <button type="button" className="secondary-button" onClick={onOpenResourceDiscovery}>Search campus resources →</button>}
      </div>
    </section>}

    {roster.status === 'available' && <>
      <div className="hod-toolbar" aria-label="Faculty search and filters">
        <label>Search faculty<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, subject or section" /></label>
        <label>Today’s activity<select value={activity} onChange={(event) => setActivity(event.target.value)}>{ACTIVITY_FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      </div>
      <p className="hod-context-line">{roster.rows.length} faculty member{roster.rows.length === 1 ? '' : 's'} in {scope.departmentName} · {yearName ? `${yearName} · ` : ''}{term ? term.name : 'no term selected'} · institution timetable scope: {labelFor(roster.scopeStatus)}</p>

      {roster.rows.length === 0 && <div className="availability-empty" role="status"><strong>No department faculty are recorded.</strong><p>Department membership comes from an authoritative relationship; no other list is substituted.</p></div>}
      {roster.rows.length > 0 && visible.length === 0 && <div className="availability-empty" role="status"><strong>No faculty match the current search or filter.</strong><p>Clear the search text or choose “All faculty” to see every department faculty member.</p></div>}

      <div className="hod-card-list">
        {visible.map((row) => {
          const headingId = `hod-faculty-heading-${row.facultyId}`;
          const badge = row.today
            ? row.today.teaching > 0 ? ['Teaching today', 'teaching'] : row.today.free > 0 ? ['Academically free today', 'free'] : ['Availability unknown', 'unknown']
            : ['Timetable not evaluated', 'unknown'];
          return <article className="hod-card hod-faculty-card" aria-labelledby={headingId} key={row.facultyId}>
            <div className="hod-card-heading">
              <div>
                <p className="eyebrow">FACULTY MEMBER</p>
                <h3 id={headingId}>{row.displayName}</h3>
                <p className="hod-muted">{row.subjects.length} subject{row.subjects.length === 1 ? '' : 's'} · {row.sections.length} section{row.sections.length === 1 ? '' : 's'} · {row.entryCount} timetable assignment{row.entryCount === 1 ? '' : 's'}{term ? ` in ${term.name}` : ''}</p>
              </div>
              <span className={`hod-state ${badge[1]}`}>{badge[0]}</span>
            </div>
            <dl className="hod-facts">
              <div><dt>Staff identifier</dt><dd>{row.staffIdentifier || 'Not available to your account'}</dd></div>
              <div><dt>Department</dt><dd>Not verified — no authoritative faculty-to-department relationship</dd></div>
              <div><dt>Timetable completeness</dt><dd>{labelFor(row.timetableCompleteness)}</dd></div>
              <div><dt>Today</dt><dd>{row.today ? `${row.today.teaching} teaching · ${row.today.free} academically free · ${row.today.unknown} unknown` : 'Not evaluated'}</dd></div>
            </dl>

            <div className="hod-subsection">
              <h4>Assigned subjects</h4>
              {row.subjects.length > 0
                ? <ul className="hod-tags">{row.subjects.map((subject) => <li key={`${subject.id || subject.name}`}>{subject.code ? `${subject.code} · ` : ''}{subject.name}</li>)}</ul>
                : <p className="hod-muted">{row.dataReady ? `No subject is recorded for this faculty member in ${term?.name || 'the selected term'}.` : 'Assigned subjects could not be resolved because the term timetable is unavailable.'}</p>}
            </div>

            <div className="hod-subsection">
              <h4>Assigned sections</h4>
              {row.sections.length > 0
                ? <ul className="hod-tags">{row.sections.map((section) => <li key={`${section.id || section.name}`}>
                  <button type="button" className="hod-tag-button" onClick={() => onOpenTimetable && onOpenTimetable({ termId, sectionId: section.id, dayOfWeek: weekdayForDate(today) })}>{section.code ? `${section.code} · ` : ''}{section.name}</button>
                </li>)}</ul>
                : <p className="hod-muted">{row.dataReady ? `No section is recorded for this faculty member in ${term?.name || 'the selected term'}.` : 'Assigned sections could not be resolved because the term timetable is unavailable.'}</p>}
            </div>

            <div className="hod-subsection">
              <h4>Today’s academic schedule · {dateOnlyLabel(today, { weekday: 'long', month: 'short', day: 'numeric' })}</h4>
              {!row.today && <p className="hod-muted">{entriesLoading ? 'Loading the term timetable…' : entriesError ? 'Today’s schedule is unavailable because the term timetable could not be loaded.' : !term ? 'No academic term is configured.' : !dataReady ? 'Today’s schedule is unavailable.' : 'Today’s schedule could not be evaluated.'}</p>}
              {row.today && !row.today.inTerm && <p className="hod-muted">Today is outside {term.name}; no period is evaluated.</p>}
              {row.today && row.today.inTerm && <ul className="hod-schedule-list">
                {row.today.rows.map((slot) => <li className={`hod-schedule-row ${slot.status}`} key={slot.period.id}>
                  <span className="hod-schedule-time">{slot.period.display_name}<br />{shortTime(slot.period.starts_at)}–{shortTime(slot.period.ends_at)}</span>
                  <div className="hod-schedule-body">
                    {slot.status === 'teaching'
                      ? <><strong>{subjectName(slot.entry)}</strong><span>{slot.entry?.section_id ? (sectionById.get(slot.entry.section_id)?.code || 'Section') : 'Section not recorded'} · {roomName(roomById.get(slot.entry?.room_id))}</span></>
                      : <span>{slot.status === 'free' ? 'Academically free period' : 'Availability unknown'} — {slot.reason}</span>}
                  </div>
                </li>)}
              </ul>}
            </div>

            {row.upcoming.length > 0 && <div className="hod-subsection">
              <h4>Upcoming teaching</h4>
              <ul className="hod-upcoming-list">
                {row.upcoming.map((item, index) => <li key={`${item.date}-${item.period?.id || index}`}>
                  <span className="hod-upcoming-date">{dateOnlyLabel(item.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                  <strong>{item.subject}</strong>
                  <span>{item.period ? `${item.period.display_name} · ` : ''}{shortTime(item.startsAt)}–{shortTime(item.endsAt)} · {item.room ? `${item.room.code} · ${item.room.name}` : 'Room not recorded'}</span>
                </li>)}
              </ul>
            </div>}

            <div className="hod-actions">
              {onOpenTimetable && term && <button type="button" className="secondary-button" onClick={() => onOpenTimetable({ termId: term.id, facultyId: row.facultyId, dayOfWeek: weekdayForDate(today) })}>Open faculty timetable →</button>}
              {onOpenResourceDiscovery && <button type="button" className="secondary-button" onClick={onOpenResourceDiscovery}>Find resources →</button>}
            </div>
            <p className="hod-note">Faculty account provisioning, profile management, department assignment and account activation or suspension are not offered here: no verified backend mechanism or department-scoped authorization exists for them. Schedules are academic records, not attendance.</p>
          </article>;
        })}
      </div>
    </>}
  </div>;
}
