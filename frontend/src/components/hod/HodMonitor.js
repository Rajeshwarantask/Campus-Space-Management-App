import React, { useEffect, useMemo, useRef, useState } from 'react';
import { campusDate } from '../../domain/bookingWindow';
import { resolveSearchInterval } from '../../domain/resourceSearch';
import { activePeriodsFor } from '../../domain/teacherWorkspace';
import { departmentMonitorSnapshot } from '../../domain/hodWorkspace';
import { dateOnlyLabel, instantLabel, shortTime } from '../shared/format';

const statusLabel = (status, noun = 'period') => {
  if (status === 'occupied') return `Scheduled ${noun}`;
  if (status === 'free') return 'Academically free';
  return 'Availability unknown';
};
const statusClass = (status) => (status === 'occupied' ? 'teaching' : status === 'free' ? 'free' : 'unknown');
const overallLabel = (status) => {
  if (status === 'free') return 'Free';
  if (status === 'occupied') return 'Occupied';
  if (status === 'operationally_unavailable') return 'Operationally unavailable';
  return 'Unknown';
};
const overallClass = (status) => (status === 'free' ? 'free' : status === 'occupied' ? 'occupied' : status === 'operationally_unavailable' ? 'restricted' : 'unknown');

export default function HodMonitor({
  scope, term, termId, entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], bookings = [], closures = [], now = new Date(), timeZone = 'Asia/Kolkata',
  onReservationSearch, onOpenInstitution, onOpenResources, onInspectRoom, onOpenTimetable, onRetry,
}) {
  const [date, setDate] = useState(() => campusDate(new Date(), timeZone));
  const [timeMode, setTimeMode] = useState('full');
  const [periodId, setPeriodId] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [category, setCategory] = useState('all');
  const [academicStatus, setAcademicStatus] = useState('all');
  const [operationalStatus, setOperationalStatus] = useState('all');
  const [reservationStatus, setReservationStatus] = useState('all');
  const [reservationState, setReservationState] = useState({ status: 'idle', results: null, error: '' });
  const reservationRequest = useRef(0);

  const periods = useMemo(() => activePeriodsFor(academicData.periods || [], term?.id), [academicData.periods, term?.id]);
  const selectedPeriod = periods.find((item) => item.id === periodId) || null;
  const start = timeMode === 'period' ? selectedPeriod?.starts_at || '00:00:00' : timeMode === 'custom' ? customStart : '00:00:00';
  const end = timeMode === 'period' ? selectedPeriod?.ends_at || '24:00:00' : timeMode === 'custom' ? customEnd : '24:00:00';
  const interval = resolveSearchInterval(date, start, end, timeZone);
  const dateInTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const entriesReady = entriesStatus === 'ready';

  const snapshot = useMemo(() => departmentMonitorSnapshot({
    scope, term, academicData, entries: entriesReady ? entries : [], entriesReady,
    date, start, end, startsAt: interval?.startsAt, endsAt: interval?.endsAt, dateInTerm,
    rooms, bookings, closures,
    reservationRows: reservationState.results,
    reservationError: Boolean(reservationState.error),
    filters: { category, building, floor, academicStatus, operationalStatus, reservationStatus },
    now, timeZone,
  }), [scope, term, academicData, entries, entriesReady, date, start, end, interval?.startsAt, interval?.endsAt, dateInTerm, rooms, bookings, closures, reservationState, category, building, floor, academicStatus, operationalStatus, reservationStatus, now, timeZone]);

  const roomScope = snapshot.rooms?.roomScope || { status: 'unavailable', kind: 'none', ids: [] };
  const roomScopeKey = roomScope.status === 'available' ? (roomScope.ids || []).join('|') : '';
  const canSearchReservations = snapshot.rooms?.status === 'available' && entriesReady && dateInTerm && Boolean(interval) && Boolean(roomScopeKey) && typeof onReservationSearch === 'function';
  const requestedStart = interval?.startsAt || '';
  const requestedEnd = interval?.endsAt || '';

  useEffect(() => {
    const requestId = ++reservationRequest.current;
    if (!canSearchReservations) {
      setReservationState({ status: 'idle', results: null, error: '' });
      return undefined;
    }
    setReservationState({ status: 'loading', results: null, error: '' });
    Promise.resolve()
      .then(() => onReservationSearch(requestedStart, requestedEnd, { building: building || null, minCapacity: 0, equipment: null }))
      .then((result) => {
        if (requestId !== reservationRequest.current) return;
        if (result?.error) setReservationState({ status: 'error', results: null, error: typeof result.error === 'string' ? result.error : 'The reservation search failed.' });
        else setReservationState({ status: 'ready', results: Object.fromEntries((result?.data || []).map((row) => [row.room_id, row])), error: '' });
      })
      .catch(() => {
        if (requestId !== reservationRequest.current) return;
        setReservationState({ status: 'error', results: null, error: 'Reservation availability could not be loaded.' });
      });
    return () => { reservationRequest.current += 1; };
  }, [canSearchReservations, requestedStart, requestedEnd, building, onReservationSearch]);

  const facultyAvailable = snapshot.faculty?.status === 'available';
  const sectionsAvailable = snapshot.sections?.status === 'available';
  const roomsAvailable = snapshot.rooms?.status === 'available';
  const anyPanel = facultyAvailable || sectionsAvailable || roomsAvailable;
  const scopedRooms = roomsAvailable ? rooms.filter((room) => (roomScope.ids || []).includes(room.id)) : [];
  const buildings = [...new Set(scopedRooms.map((room) => room.building).filter(Boolean))].sort();
  const floors = [...new Set(scopedRooms.filter((room) => !building || room.building === building).map((room) => room.floor).filter((value) => value != null))].sort((left, right) => Number(left) - Number(right));
  const reservationStatuses = [...new Set(bookings.map((booking) => booking.status).filter(Boolean))].sort();
  const dayOfWeek = snapshot.dayOfWeek || 1;
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');

  return <div className="hod-monitor">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">LIVE DEPARTMENT MONITOR</p>
        <h2>Department activity, explained.</h2>
        <p>Current and selected-period monitoring of department faculty, academic sections and department resources. Department matching uses authoritative relationships only; institution-wide data is never substituted. Schedules are not attendance and reservations are not physical occupancy.</p>
      </div>
      <div className="hod-actions">
        <button type="button" className="secondary-button" onClick={onOpenInstitution}>Institution overview (read-only) →</button>
      </div>
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading the department term timetable… Faculty, section and room availability stay unknown until it loads.</div>}
    {!term && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Department monitoring needs a configured academic term, canonical periods and timetable scope.</p></div>}

    {term && !anyPanel && <>
      <section className="hod-card hod-unavailable-panel" aria-labelledby="hod-monitor-unavailable-heading" role="status">
        <p className="eyebrow">DEPARTMENT MONITORING UNAVAILABLE</p>
        <h3 id="hod-monitor-unavailable-heading">Department-scoped monitoring cannot be established</h3>
        <p className="hod-muted">Live monitoring needs at least one authoritative department relationship. Nothing is substituted from institution-wide data, and filters are not shown while they would control no data.</p>
        <ul className="hod-limits">
          <li><strong>Faculty:</strong> {snapshot.faculty.reason}</li>
          <li><strong>Academic sections:</strong> {snapshot.sections.reason}</li>
          <li><strong>Rooms and laboratories:</strong> {snapshot.rooms.reason}</li>
        </ul>
        <div className="hod-actions">
          <button type="button" className="secondary-button" onClick={onOpenInstitution}>Open institution overview (read-only) →</button>
          <button type="button" className="secondary-button" onClick={onOpenResources}>Open rooms and laboratories →</button>
        </div>
      </section>
    </>}

    {term && anyPanel && <>
      <div className="hod-toolbar" aria-label="Department monitor filters">
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Time selection<select value={timeMode} onChange={(event) => setTimeMode(event.target.value)}><option value="full">Full campus day</option><option value="period">Canonical period</option><option value="custom">Custom interval</option></select></label>
        {timeMode === 'period' && <label>Period<select value={periodId} onChange={(event) => setPeriodId(event.target.value)}><option value="">Choose a period</option>{periods.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {shortTime(item.starts_at)}–{shortTime(item.ends_at)}</option>)}</select></label>}
        {timeMode === 'custom' && <>
          <label>Start time<input type="time" step="1" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label>
          <label>End time<input type="time" step="1" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label>
        </>}
        {roomsAvailable && <>
          <label>Resource category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option><option value="classroom">Classrooms</option><option value="laboratory">Laboratories</option><option value="unclassified">Unclassified</option></select></label>
          <label>Building<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor(''); }}><option value="">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="">All floors</option>{floors.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label>Academic availability<select value={academicStatus} onChange={(event) => setAcademicStatus(event.target.value)}><option value="all">All academic statuses</option><option value="free">Academically free</option><option value="occupied">Scheduled</option><option value="unknown">Unknown</option></select></label>
          <label>Operational status<select value={operationalStatus} onChange={(event) => setOperationalStatus(event.target.value)}><option value="all">All operational statuses</option><option value="available">Available</option><option value="operationally_unavailable">Restricted</option><option value="unknown">Unknown</option></select></label>
          <label>Reservation status<select value={reservationStatus} onChange={(event) => setReservationStatus(event.target.value)}><option value="all">All reservation statuses</option>{reservationStatuses.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
        </>}
      </div>
      <p className="hod-context-line">{dateOnlyLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {start}–{end} {timeZone} · intervals overlap the selected window. Room availability is current, not a historical snapshot. Counts are limited to department relationships and to records visible to your account.</p>
      {!interval && <div className="hod-alert" role="alert">Enter a valid interval with an end time after its start time.</div>}
      {timeMode === 'period' && !selectedPeriod && <div className="hod-alert" role="status">No period is selected, so the full campus day is evaluated. Choose a period to narrow the window.</div>}
      {term && !dateInTerm && <div className="hod-alert" role="status">The selected date is outside {term.name}. Academic availability is unknown for this date.</div>}
      {reservationState.error && <div className="hod-alert" role="alert">Reservation availability could not be established: {reservationState.error} Room reservation status shows as unknown, not free.</div>}
      {reservationState.status === 'loading' && roomsAvailable && <div className="hod-notice" role="status">Checking reservation availability for the selected window…</div>}

      <section className="hod-card" aria-labelledby="hod-monitor-sections-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">ACADEMIC SECTIONS</p>
            <h3 id="hod-monitor-sections-heading">Scheduled and free periods</h3>
          </div>
          {sectionsAvailable && <span className="hod-state unknown">{snapshot.sections.summary.count} sections</span>}
        </div>
        {!sectionsAvailable ? <div className="hod-unavailable" role="status"><strong>Unavailable</strong><p>{snapshot.sections.reason}</p></div> : <>
          <div className="hod-metrics">
            <div><strong>{snapshot.sections.summary.scheduled}</strong><span>Scheduled in window</span></div>
            <div><strong>{snapshot.sections.summary.free}</strong><span>Academically free</span></div>
            <div><strong>{snapshot.sections.summary.unknown}</strong><span>Unknown availability</span></div>
            <div><strong>{snapshot.sections.summary.completeScopes}</strong><span>Complete section scopes</span></div>
          </div>
          {snapshot.sections.rows.length === 0 ? <p className="hod-muted">No active department section is configured for {term.name}.</p> : <ul className="hod-row-list">
            {snapshot.sections.rows.map((row) => <li className="hod-row" key={row.sectionId}>
              <div className="hod-row-head">
                <strong>{row.code} · {row.name}</strong>
                <span className={`hod-state ${statusClass(row.status)}`}>{statusLabel(row.status)}</span>
              </div>
              <p className="hod-row-meta">{row.yearOfStudy ? `Year of study ${row.yearOfStudy}` : 'Year of study not recorded'} · Timetable completeness: {String(row.scopeStatus || 'not_configured').replaceAll('_', ' ')}</p>
              {row.assignments.length > 0 && <ul className="hod-assignment-list">
                {row.assignments.map(({ entry, subject, faculty, room }) => <li key={entry.id}>
                  <span>{shortTime(entry.starts_at)}–{shortTime(entry.ends_at)}</span>
                  <strong>{subject}</strong>
                  <span>{faculty?.display_name || 'Faculty not recorded'} · {room ? `${room.code} · ${room.name}` : 'Room not recorded'}</span>
                </li>)}
              </ul>}
              <p className="hod-row-meta">Academic evidence: {row.reason}</p>
              {row.unknownPeriods > 0 && row.status !== 'unknown' && <p className="hod-row-meta">{row.unknownPeriods} period{row.unknownPeriods === 1 ? '' : 's'} today remain unknown because the section timetable scope is not complete.</p>}
              {row.upcoming.length > 0 && <p className="hod-row-meta">Upcoming: {row.upcoming.map((item) => `${item.period.display_name} at ${shortTime(item.period.starts_at)}`).join(' · ')}</p>}
              {onOpenTimetable && term && <button type="button" className="hod-link" onClick={() => onOpenTimetable({ termId: term.id, sectionId: row.sectionId, dayOfWeek })}>Open section timetable →</button>}
            </li>)}
          </ul>}
          <p className="hod-note">Section availability reflects timetable rows for {term.name}. Empty periods are academically free only when that section’s timetable scope is complete or published. No section management action is offered.</p>
        </>}
      </section>

      <section className="hod-card" aria-labelledby="hod-monitor-faculty-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">FACULTY</p>
            <h3 id="hod-monitor-faculty-heading">Teaching and academically free periods</h3>
          </div>
          {facultyAvailable && <span className="hod-state unknown">{snapshot.faculty.summary.count} faculty</span>}
        </div>
        {!facultyAvailable ? <div className="hod-unavailable" role="status"><strong>Unavailable</strong><p>{snapshot.faculty.reason}</p></div> : <>
          <div className="hod-metrics">
            <div><strong>{snapshot.faculty.summary.scheduled}</strong><span>Scheduled in window</span></div>
            <div><strong>{snapshot.faculty.summary.free}</strong><span>Academically free</span></div>
            <div><strong>{snapshot.faculty.summary.unknown}</strong><span>Unknown availability</span></div>
            <div><strong>{snapshot.faculty.summary.teachingLaterToday}</strong><span>Teaching later today</span></div>
          </div>
          <ul className="hod-row-list">
            {snapshot.faculty.rows.map((row) => <li className="hod-row" key={row.facultyId}>
              <div className="hod-row-head">
                <strong>{row.displayName}</strong>
                <span className={`hod-state ${statusClass(row.status)}`}>{statusLabel(row.status)}</span>
              </div>
              {row.assignments.length > 0 && <ul className="hod-assignment-list">
                {row.assignments.map(({ entry, subject, section, room }) => <li key={entry.id}>
                  <span>{shortTime(entry.starts_at)}–{shortTime(entry.ends_at)}</span>
                  <strong>{subject}</strong>
                  <span>{section ? `${section.code} · ${section.name}` : 'Section not recorded'} · {room ? `${room.code} · ${room.name}` : 'Room not recorded'}</span>
                </li>)}
              </ul>}
              <p className="hod-row-meta">Academic evidence: {row.reason}</p>
              <p className="hod-row-meta">Today: {row.freePeriods} academically free period{row.freePeriods === 1 ? '' : 's'} · {row.unknownPeriods} unknown</p>
              {row.upcoming.length > 0 && <p className="hod-row-meta">Later today: {row.upcoming.map((item) => `${item.period.display_name} at ${shortTime(item.period.starts_at)}`).join(' · ')}</p>}
              {onOpenTimetable && term && <button type="button" className="hod-link" onClick={() => onOpenTimetable({ termId: term.id, facultyId: row.facultyId, dayOfWeek })}>Open faculty timetable →</button>}
            </li>)}
          </ul>
          <p className="hod-note">Faculty availability is derived from timetable assignments only. It does not establish staff presence, attendance or supervision.</p>
        </>}
      </section>

      <section className="hod-card" aria-labelledby="hod-monitor-rooms-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">CLASSROOMS AND LABORATORIES</p>
            <h3 id="hod-monitor-rooms-heading">Department resources</h3>
          </div>
          {roomsAvailable && <span className="hod-state unknown">{roomScope.kind === 'owned' ? 'Department-associated' : 'Department academic usage'}</span>}
        </div>
        {!roomsAvailable ? <>
          <div className="hod-unavailable" role="status"><strong>Unavailable</strong><p>{snapshot.rooms.reason}</p></div>
          <div className="hod-actions">
            <button type="button" className="secondary-button" onClick={onOpenResources}>Open rooms and laboratories →</button>
          </div>
        </> : <>
          <div className="hod-notice" role="note"><strong>{roomScope.label}.</strong> {roomScope.note}</div>
          <div className="hod-metrics">
            <div><strong>{snapshot.rooms.summary.total}</strong><span>Resources in selection</span></div>
            <div><strong>{snapshot.rooms.summary.classrooms}</strong><span>Classrooms</span></div>
            <div><strong>{snapshot.rooms.summary.laboratories}</strong><span>Laboratories</span></div>
            <div><strong>{snapshot.rooms.summary.academicallyFree}</strong><span>Academically free</span></div>
            <div><strong>{snapshot.rooms.summary.academicallyOccupied}</strong><span>Scheduled</span></div>
            <div><strong>{snapshot.rooms.summary.academicallyUnknown}</strong><span>Unknown availability</span></div>
            <div><strong>{snapshot.rooms.summary.operationallyRestricted}</strong><span>Operationally restricted</span></div>
            <div><strong>{snapshot.rooms.summary.availableAndUnreserved}</strong><span>Available and unreserved</span></div>
          </div>
          {snapshot.rooms.items.length === 0
            ? <p className="hod-muted">{snapshot.rooms.totalBeforeStatusFilters > 0 ? `${snapshot.rooms.totalBeforeStatusFilters} resource${snapshot.rooms.totalBeforeStatusFilters === 1 ? '' : 's'} match the other filters but were excluded by the availability status filters.` : roomScope.kind === 'usage' ? `No room is recorded for department academic assignments in ${term.name}.` : 'No department resource matches the selected filters.'}</p>
            : <ul className="hod-row-list">
              {snapshot.rooms.items.map(({ room, availability, visibleReservations }) => <li className="hod-row" key={room.id}>
                <div className="hod-row-head">
                  <strong>{room.code} · {room.name}</strong>
                  <span className={`hod-state ${overallClass(availability.status)}`}>{overallLabel(availability.status)}</span>
                </div>
                <p className="hod-row-meta">{room.building || 'Building not recorded'} · Floor {room.floor ?? '—'} · {room.category || 'Unclassified'} · {room.capacity ?? 'Unknown'} seats · {(room.equipment || []).join(' · ') || 'No equipment listed'}</p>
                <div className="hod-evidence">
                  <span><strong>Academic:</strong> {String(availability.academic.status).replaceAll('_', ' ')} — {availability.academic.reason}</span>
                  <span><strong>Operational:</strong> {String(availability.operational.status).replaceAll('_', ' ')} — {availability.operational.reason}</span>
                  <span><strong>Reservation:</strong> {String(availability.reservation.status).replaceAll('_', ' ')} — {availability.reservation.reason}</span>
                  {availability.contradictions.map((reason) => <span role="alert" key={reason}>{reason}</span>)}
                </div>
                {visibleReservations.length > 0 && <p className="hod-row-meta">Visible reservation records overlapping the window: {visibleReservations.map((booking) => `${booking.title || 'Reservation'} (${String(booking.status || 'unknown').replaceAll('_', ' ')} · ${instantLabel(booking.starts_at, timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}–${instantLabel(booking.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })}`).join('; ')}. These are records visible to your account, not a department-wide reservation register.</p>}
                {onInspectRoom && <button type="button" className="hod-link" onClick={() => onInspectRoom(room.id, { date, termId: term.id })}>Inspect resource →</button>}
              </li>)}
            </ul>}
          <p className="hod-note">Academic, operational and reservation evidence stay separate. “Available and unreserved” requires the existing availability search to confirm no reservation restriction; visible reservation records alone never establish that a room is unreserved. Closures are shown only when recorded and visible; no visible closure does not establish that none exists.</p>
        </>}
      </section>

      <section className="hod-card" aria-labelledby="hod-monitor-reliability-heading">
        <p className="eyebrow">DATA RELIABILITY</p>
        <h3 id="hod-monitor-reliability-heading">Understand the coverage</h3>
        <dl className="hod-facts">
          <div><dt>Institution timetable scope</dt><dd>{String(snapshot.completeness.institution || 'not_configured').replaceAll('_', ' ')}</dd></div>
          <div><dt>Department section scopes</dt><dd>{sectionsAvailable ? `${snapshot.sections.summary.completeScopes} of ${snapshot.sections.summary.count} complete or published` : 'Unavailable'}</dd></div>
          <div><dt>Physical occupancy</dt><dd>Not measured</dd></div>
        </dl>
        <p className="hod-note">Empty periods are academically free only inside a complete or published timetable scope. Reservation evidence combines records visible to your account with the existing search_room_availability function when the search ran; coverage depends on source permissions. No utilisation percentage is calculated.</p>
      </section>
    </>}
  </div>;
}
