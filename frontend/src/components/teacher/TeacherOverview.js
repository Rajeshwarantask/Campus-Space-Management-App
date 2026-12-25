import React, { useMemo } from 'react';
import {
  activePeriodsFor,
  currentPeriodState,
  facultyDayTimetable,
  facultyScheduleSummary,
  isCompleteScope,
  operationalRestrictions,
  ownReservations,
  timetableScopeStatus,
} from '../../domain/teacherWorkspace';
import { clockLabel, dateOnlyLabel, instantLabel, roomName, shortTime } from './format';

const PROFILE_FIELD_MESSAGES = {
  loading: 'Loading…',
  restricted: 'Not available to your account',
  unavailable: 'Not available',
  idle: 'Not available to your account',
};

export default function TeacherOverview({
  identity, staffIdentifier, department, profileFieldStatus,
  term, yearName, entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], closures = [], closuresError = '',
  bookings = [], requests = [], userId, now, timeZone,
  bookingsLoading = false, bookingsError = '', requestsError = '', roomDataError = '',
  onOpenArea, onOpenDay, onInspectRoom, onRetry,
}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const facultyId = identity.facultyId;
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const entriesReady = entriesStatus === 'ready';
  const entriesLoading = entriesStatus === 'loading' || entriesStatus === 'idle';
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, term?.id), [periodsAll, term?.id]);
  const sectionsById = useMemo(() => new Map((academicData.sections || []).map((section) => [section.id, section])), [academicData.sections]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);

  const day = useMemo(() => facultyDayTimetable({ facultyId, term, periods: periodsAll, entries, completeness, date: today, dataReady: entriesReady }), [facultyId, term, periodsAll, entries, completeness, today, entriesReady]);
  const summary = useMemo(() => facultyScheduleSummary({ facultyId, term, periods: periodsAll, entries, now, timeZone }), [facultyId, term, periodsAll, entries, now, timeZone]);
  const current = useMemo(() => currentPeriodState({ periods: termPeriods, now, timeZone }), [termPeriods, now, timeZone]);
  const own = useMemo(() => ownReservations({ bookings, requests, userId, now }), [bookings, requests, userId, now]);
  const restrictions = useMemo(() => operationalRestrictions({ todayClasses: summary.todayClasses, ownBookings: own.ownBookings, rooms, closures, closuresReady: !closuresError, now }), [summary.todayClasses, own.ownBookings, rooms, closures, closuresError, now]);

  const assignedRooms = useMemo(() => {
    if (!facultyId || !term) return { rooms: [], unresolved: 0 };
    const ids = [...new Set(entries.filter((entry) => entry.is_active !== false && entry.term_id === term.id && entry.faculty_id === facultyId && entry.room_id).map((entry) => entry.room_id))];
    const resolved = ids.map((id) => roomsById.get(id)).filter(Boolean);
    return { rooms: resolved, unresolved: ids.length - resolved.length };
  }, [entries, facultyId, term, roomsById]);

  const fieldValue = (value) => {
    if (profileFieldStatus === 'available') return value || 'Not recorded';
    return PROFILE_FIELD_MESSAGES[profileFieldStatus] || 'Not available to your account';
  };
  const periodText = current.status === 'in-period'
    ? `${current.period.display_name} · ${shortTime(current.period.starts_at)}–${shortTime(current.period.ends_at)}`
    : current.status === 'between'
      ? (current.nextPeriod ? `Between periods · next: ${current.nextPeriod.display_name} at ${shortTime(current.nextPeriod.starts_at)}` : 'Between periods · no further period is configured today')
      : 'No canonical periods configured';

  const scopeStatus = timetableScopeStatus(completeness, term?.id, 'institution');
  const complete = isCompleteScope(scopeStatus);
  const sectionCode = (entry) => sectionsById.get(entry?.section_id)?.code || null;
  const entryLabel = (entry) => entry?.subject || 'Subject not recorded';
  const entryRoom = (entry) => roomsById.get(entry?.room_id) || null;
  const itemFor = (item) => ({
    date: item.date,
    dateLabel: dateOnlyLabel(item.date, { weekday: 'short', month: 'short', day: 'numeric' }),
    time: `${shortTime(item.entry.starts_at)}–${shortTime(item.entry.ends_at)}`,
    subject: entryLabel(item.entry),
    section: sectionCode(item.entry),
    sectionId: item.entry?.section_id,
    room: entryRoom(item.entry),
    period: item.period?.display_name || null,
    isCurrent: summary.currentClass && item.entry.id === summary.currentClass.entry.id && item.date === summary.currentClass.date,
    key: `${item.date}-${item.entry.id}`,
  });
  const todayRows = summary.todayClasses.map(itemFor);
  const upcomingRows = summary.upcomingClasses.slice(0, 5).map(itemFor);

  const renderClassActions = (row) => <span className="teacher-class-actions">
    {row.sectionId && <button type="button" className="teacher-link" onClick={() => onOpenArea('sections')}>{row.section || 'Section'} →</button>}
    {row.room && <button type="button" className="teacher-link" onClick={() => onInspectRoom(row.room.id, { date: today, termId: term?.id })}>Inspect {row.room.code} →</button>}
  </span>;

  return <div className="teacher-overview">
    <section className="teacher-card teacher-identity-card" aria-labelledby="teacher-identity-heading">
      <p className="eyebrow">FACULTY PROFILE</p>
      <h3 id="teacher-identity-heading">{identity.displayName}</h3>
      <dl className="teacher-facts">
        <div><dt>Staff identifier</dt><dd>{fieldValue(staffIdentifier)}</dd></div>
        <div><dt>Department</dt><dd>{fieldValue(department)}</dd></div>
        <div><dt>Academic term</dt><dd>{term ? `${yearName ? `${yearName} · ` : ''}${term.name}` : 'No term configured'}</dd></div>
        <div><dt>Campus date and time</dt><dd>{dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {clockLabel(now, timeZone)} {timeZone}</dd></div>
        <div><dt>Current academic period</dt><dd>{periodText}</dd></div>
      </dl>
      {profileFieldStatus !== 'available' && <p className="teacher-note">Staff identifier and department are stored in faculty profiles that are not readable by teacher accounts under current database policies. They will appear here once a teacher-scoped read policy is added.</p>}
    </section>

    <div className="teacher-overview-grid">
      <section className="teacher-card" aria-labelledby="teacher-next-heading">
        <p className="eyebrow">NEXT SCHEDULED CLASS</p>
        <h3 id="teacher-next-heading">{summary.currentClass ? 'Currently scheduled' : 'Up next'}</h3>
        {entriesLoading && <p role="status">Loading your term timetable…</p>}
        {entriesError && <div className="teacher-alert" role="alert">{entriesError}{onRetry && <button type="button" className="teacher-link" onClick={onRetry}>Retry</button>}</div>}
        {!entriesLoading && !entriesError && !term && <p className="teacher-muted">No academic term is configured.</p>}
        {!entriesLoading && !entriesError && term && !summary.todayInTerm && <p className="teacher-muted">Today ({dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}) is outside {term.name} ({term.starts_on} to {term.ends_on}).</p>}
        {!entriesLoading && !entriesError && summary.todayInTerm && summary.currentClass && <p className="teacher-scheduled-now">Scheduled now: {entryLabel(summary.currentClass.entry)} · {shortTime(summary.currentClass.entry.starts_at)}–{shortTime(summary.currentClass.entry.ends_at)}</p>}
        {!entriesLoading && !entriesError && summary.todayInTerm && summary.nextClass && <div className="teacher-next-class">
          <strong>{dateOnlyLabel(summary.nextClass.date, { weekday: 'long', month: 'long', day: 'numeric' })} · {shortTime(summary.nextClass.entry.starts_at)}–{shortTime(summary.nextClass.entry.ends_at)}</strong>
          <p>{entryLabel(summary.nextClass.entry)}{summary.nextClass.period ? ` · ${summary.nextClass.period.display_name}` : ''}</p>
          <p className="teacher-muted">{sectionCode(summary.nextClass.entry) || 'Section not recorded'} · {roomName(entryRoom(summary.nextClass.entry))}</p>
          <span className="teacher-class-actions">
            <button type="button" className="teacher-link" onClick={() => onOpenDay(summary.nextClass.date)}>Open day timetable →</button>
            {summary.nextClass.entry?.room_id && <button type="button" className="teacher-link" onClick={() => onInspectRoom(summary.nextClass.entry.room_id, { date: summary.nextClass.date, termId: term?.id })}>Inspect room →</button>}
          </span>
        </div>}
        {!entriesLoading && !entriesError && summary.todayInTerm && !summary.nextClass && <p className="teacher-muted">No upcoming scheduled class is recorded for the remainder of {term.name}.{summary.termEntryCount === 0 ? ' No timetable entries are assigned to you in this term.' : ''}</p>}
        <p className="teacher-note">Scheduled teaching entries are shown. They do not confirm attendance or physical occupancy.</p>
      </section>

      <section className="teacher-card" aria-labelledby="teacher-today-heading">
        <div className="teacher-card-heading">
          <div><p className="eyebrow">TODAY · {dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h3 id="teacher-today-heading">Today&apos;s assigned classes</h3></div>
          <span className="teacher-state teaching">Scheduled only</span>
        </div>
        {entriesLoading && <p role="status">Loading today&apos;s classes…</p>}
        {entriesError && <div className="teacher-alert" role="alert">{entriesError}</div>}
        {!entriesLoading && !entriesError && !term && <p className="teacher-muted">No academic term is configured.</p>}
        {!entriesLoading && !entriesError && term && !summary.todayInTerm && <p className="teacher-muted">Today is outside {term.name}; no class schedule applies.</p>}
        {!entriesLoading && !entriesError && summary.todayInTerm && todayRows.length === 0 && <p className="teacher-muted">No classes are scheduled for today.{!complete ? ` Timetable completeness is ${String(scopeStatus).replaceAll('_', ' ')}, so this list may be incomplete.` : ''}</p>}
        {!entriesLoading && !entriesError && summary.todayInTerm && todayRows.length > 0 && <ul className="teacher-class-list">
          {todayRows.map((row) => <li className={row.isCurrent ? 'teacher-class-row current' : 'teacher-class-row'} key={row.key}>
            <span className="teacher-class-time">{row.time}</span>
            <div className="teacher-class-meta">
              <strong>{row.subject}</strong>
              <span>{row.period ? `${row.period} · ` : ''}{row.section || 'Section not recorded'} · {roomName(row.room)}</span>
              {renderClassActions(row)}
            </div>
            {row.isCurrent && <span className="teacher-state current">Current period</span>}
          </li>)}
        </ul>}
        <p className="teacher-note">Scheduled timetable entries only. This is not attendance or evidence of physical occupancy.</p>
      </section>
    </div>

    <div className="teacher-overview-grid">
      <section className="teacher-card" aria-labelledby="teacher-free-heading">
        <p className="eyebrow">FREE ACADEMIC PERIODS TODAY</p>
        <h3 id="teacher-free-heading">{complete && day.status === 'ready' && day.dateInTerm ? `${day.free.length} free period${day.free.length === 1 ? '' : 's'}` : 'Not established'}</h3>
        {entriesLoading && <p role="status">Loading timetable evidence…</p>}
        {entriesError && <div className="teacher-alert" role="alert">{entriesError}</div>}
        {!entriesLoading && !entriesError && !term && <p className="teacher-muted">No academic term is configured.</p>}
        {!entriesLoading && !entriesError && term && !termPeriods.length && <p className="teacher-muted">No canonical periods are configured for this term.</p>}
        {!entriesLoading && !entriesError && term && termPeriods.length > 0 && day.status === 'ready' && !day.dateInTerm && <p className="teacher-muted">Today is outside {term.name}. Free periods cannot be inferred for a date outside the term.</p>}
        {!entriesLoading && !entriesError && term && termPeriods.length > 0 && day.status === 'ready' && day.dateInTerm && !complete && <div className="teacher-muted">
          <p>Timetable completeness for this term is <strong>{String(scopeStatus).replaceAll('_', ' ')}</strong>. Periods without a recorded class are treated as unknown, not free.</p>
          {day.unknown.length > 0 && <p>Unknown periods: {day.unknown.map((row) => row.period.display_name).join(', ')}.</p>}
        </div>}
        {!entriesLoading && !entriesError && term && day.status === 'ready' && day.dateInTerm && complete && <>
          {day.free.length > 0 ? <ul className="teacher-period-chips">{day.free.map((row) => <li key={row.period.id}><strong>{row.period.display_name}</strong><span>{shortTime(row.period.starts_at)}–{shortTime(row.period.ends_at)}</span></li>)}</ul> : <p className="teacher-muted">No free academic periods today: every configured period has a scheduled class.</p>}
          {day.unknown.length > 0 && <p className="teacher-muted">Unknown periods: {day.unknown.map((row) => row.period.display_name).join(', ')}.</p>}
        </>}
        <p className="teacher-note">A free academic period means no class is scheduled in a complete timetable scope. It does not mean the teacher is physically present or available for meetings.</p>
      </section>

      <section className="teacher-card" aria-labelledby="teacher-upcoming-heading">
        <div className="teacher-card-heading">
          <div><p className="eyebrow">UPCOMING</p><h3 id="teacher-upcoming-heading">Upcoming classes</h3></div>
          <button type="button" className="teacher-link" onClick={() => onOpenArea('timetable')}>Open timetable →</button>
        </div>
        {entriesLoading && <p role="status">Loading upcoming classes…</p>}
        {entriesError && <div className="teacher-alert" role="alert">{entriesError}</div>}
        {!entriesLoading && !entriesError && upcomingRows.length === 0 && <p className="teacher-muted">No upcoming scheduled class is recorded.</p>}
        {!entriesLoading && !entriesError && upcomingRows.length > 0 && <ul className="teacher-class-list">
          {upcomingRows.map((row) => <li className="teacher-class-row" key={row.key}>
            <span className="teacher-class-time">{row.dateLabel}</span>
            <div className="teacher-class-meta"><strong>{row.subject}</strong><span>{row.time} · {row.section || 'Section not recorded'} · {roomName(row.room)}</span></div>
          </li>)}
        </ul>}
      </section>
    </div>

    <div className="teacher-overview-grid">
      <section className="teacher-card" aria-labelledby="teacher-rooms-heading">
        <p className="eyebrow">ASSIGNED RESOURCES</p>
        <h3 id="teacher-rooms-heading">Classrooms and laboratories</h3>
        {entriesLoading && <p role="status">Loading assigned rooms…</p>}
        {entriesError && <div className="teacher-alert" role="alert">{entriesError}</div>}
        {!entriesLoading && !entriesError && assignedRooms.rooms.length === 0 && assignedRooms.unresolved === 0 && <p className="teacher-muted">No rooms are assigned to your classes in this term.</p>}
        {!entriesLoading && !entriesError && (assignedRooms.rooms.length > 0 || assignedRooms.unresolved > 0) && <ul className="teacher-room-list">
          {assignedRooms.rooms.map((room) => <li key={room.id}>
            <div><strong>{room.code} · {room.name}</strong><span>{room.category === 'laboratory' ? 'Laboratory' : room.category === 'classroom' ? 'Classroom' : 'Unclassified'} · {room.building || 'Building not recorded'} · {room.capacity ?? 'Unknown'} seats</span></div>
            <button type="button" className="teacher-link" onClick={() => onInspectRoom(room.id, { date: today, termId: term?.id })}>Inspect →</button>
          </li>)}
          {assignedRooms.unresolved > 0 && <li><div><strong>{assignedRooms.unresolved} assigned room record{assignedRooms.unresolved === 1 ? '' : 's'} unavailable</strong><span>Room details could not be resolved from the room directory.</span></div></li>}
        </ul>}
      </section>

      <section className="teacher-card" aria-labelledby="teacher-reservations-heading">
        <div className="teacher-card-heading">
          <div><p className="eyebrow">PERSONAL RESERVATIONS</p><h3 id="teacher-reservations-heading">Upcoming reservations</h3></div>
          <button type="button" className="teacher-link" onClick={() => onOpenArea('reservations')}>View all →</button>
        </div>
        {bookingsLoading && own.ownBookings.length === 0 && <p role="status">Loading reservations…</p>}
        {bookingsError && <div className="teacher-alert" role="alert">{bookingsError}</div>}
        {!bookingsLoading && !bookingsError && own.upcoming.length === 0 && own.current.length === 0 && <p className="teacher-muted">No upcoming personal reservations.</p>}
        {(own.current.length > 0 || own.upcoming.length > 0) && <ul className="teacher-class-list">
          {[...own.current, ...own.upcoming].slice(0, 3).map((booking) => <li className="teacher-class-row" key={booking.id}>
            <span className="teacher-class-time">{instantLabel(booking.starts_at, timeZone, { month: 'short', day: 'numeric' })}</span>
            <div className="teacher-class-meta"><strong>{booking.title || 'Room reservation'}</strong><span>{instantLabel(booking.starts_at, timeZone, { hour: 'numeric', minute: '2-digit' })}–{instantLabel(booking.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })} · {roomName(roomsById.get(booking.room_id))}</span></div>
            <span className={`status ${booking.status}`}>{String(booking.status || 'unknown').replaceAll('_', ' ')}</span>
          </li>)}
        </ul>}
        <div className="teacher-subsection">
          <h4>Pending requests</h4>
          {requestsError && <div className="teacher-alert" role="alert">{requestsError}</div>}
          {!requestsError && own.pendingRequests.length === 0 && <p className="teacher-muted">No pending reservation requests.</p>}
          {own.pendingRequests.length > 0 && <ul className="teacher-class-list">
            {own.pendingRequests.slice(0, 3).map((request) => <li className="teacher-class-row" key={request.id}>
              <span className="teacher-class-time">{instantLabel(request.starts_at, timeZone, { month: 'short', day: 'numeric' })}</span>
              <div className="teacher-class-meta"><strong>{request.title || 'Reservation request'}</strong><span>{roomName(roomsById.get(request.room_id))} · {instantLabel(request.starts_at, timeZone, { hour: 'numeric', minute: '2-digit' })}–{instantLabel(request.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })} · awaiting administrator review</span></div>
              <span className="status pending">pending</span>
            </li>)}
          </ul>}
        </div>
      </section>
    </div>

    <section className="teacher-card" aria-labelledby="teacher-restrictions-heading">
      <p className="eyebrow">OPERATIONAL RESTRICTIONS</p>
      <h3 id="teacher-restrictions-heading">Affecting scheduled or reserved resources</h3>
      {restrictions.items.length > 0 ? <ul className="teacher-restriction-list">
        {restrictions.items.map((item, index) => <li key={`${item.kind}-${item.closureId || `${item.roomId}-${item.reason}-${index}`}`}>
          <div>
            <strong>{item.roomCode} · {item.reason}</strong>
            <span>{item.kind === 'class' ? `Assigned class: ${item.record?.subject || 'Class'}` : `Personal reservation: ${item.record?.title || 'Room reservation'}`} · {instantLabel(item.startsAt, timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}–{instantLabel(item.endsAt, timeZone, { hour: 'numeric', minute: '2-digit' })}</span>
          </div>
          {item.roomId && <button type="button" className="teacher-link" onClick={() => onInspectRoom(item.roomId, { date: today, termId: term?.id })}>Inspect room →</button>}
        </li>)}
      </ul> : <p className="teacher-muted">{closuresError ? 'Closure records could not be loaded, so closure coverage is unverified. ' : ''}{entriesLoading ? 'Class restrictions may be incomplete while the timetable loads. ' : ''}{!roomDataError && !entriesError ? 'No room-status restriction was found for today’s remaining classes or your upcoming reservations.' : ''}</p>}
      {closuresError && restrictions.items.length > 0 && <p className="teacher-note">Closure records could not be loaded; only room-status restrictions and visible data are shown.</p>}
      {roomDataError && <p className="teacher-note">{roomDataError}</p>}
      <p className="teacher-note">Restrictions reflect recorded closures and room operational status. A missing closure record does not prove that none exists.</p>
    </section>
  </div>;
}
