import React, { useEffect, useMemo, useRef, useState } from 'react';
import { campusDate } from '../../domain/bookingWindow';
import { resolveSearchInterval } from '../../domain/resourceSearch';
import { activePeriodsFor, weekdayForDate } from '../../domain/teacherWorkspace';
import { departmentRoomsView } from '../../domain/hodWorkspace';
import { dateOnlyLabel, instantLabel, shortTime } from '../shared/format';

const overallLabel = (status) => {
  if (status === 'free') return 'Free';
  if (status === 'occupied') return 'Occupied';
  if (status === 'operationally_unavailable') return 'Operationally unavailable';
  return 'Unknown';
};
const overallClass = (status) => (status === 'free' ? 'free' : status === 'occupied' ? 'occupied' : status === 'operationally_unavailable' ? 'restricted' : 'unknown');

export default function HodResources({
  scope, term, termId, entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, academicSchema = {}, rooms = [], bookings = [], closures = [],
  now = new Date(), timeZone = 'Asia/Kolkata', initialContext = null,
  onReservationSearch, onOpenTimetable, onOpenMonitor, onOpenInstitution, onRetry,
}) {
  const today = useMemo(() => campusDate(now, timeZone), [now, timeZone]);
  const [date, setDate] = useState(initialContext?.date || today);
  const [timeMode, setTimeMode] = useState('full');
  const [periodId, setPeriodId] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [category, setCategory] = useState('all');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [minimumCapacity, setMinimumCapacity] = useState('');
  const [equipment, setEquipment] = useState('');
  const [query, setQuery] = useState('');
  const [academicStatus, setAcademicStatus] = useState('all');
  const [operationalStatus, setOperationalStatus] = useState('all');
  const [roomId, setRoomId] = useState(initialContext?.roomId || '');
  const [reservationState, setReservationState] = useState({ key: '', results: null, error: '' });
  const reservationRequest = useRef(0);

  const periods = useMemo(() => activePeriodsFor(academicData.periods || [], term?.id), [academicData.periods, term?.id]);
  const selectedPeriod = periods.find((item) => item.id === periodId) || null;
  const start = timeMode === 'period' ? selectedPeriod?.starts_at || '00:00:00' : timeMode === 'custom' ? customStart : '00:00:00';
  const end = timeMode === 'period' ? selectedPeriod?.ends_at || '24:00:00' : timeMode === 'custom' ? customEnd : '24:00:00';
  const interval = resolveSearchInterval(date, start, end, timeZone);
  const requestedStart = interval?.startsAt || '';
  const requestedEnd = interval?.endsAt || '';
  const dateInTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const dataReady = entriesStatus === 'ready';
  const capacityValid = minimumCapacity === '' || (Number.isInteger(Number(minimumCapacity)) && Number(minimumCapacity) >= 0);
  const reservationKey = JSON.stringify([termId, date, start, end, building, minimumCapacity, equipment]);
  const canSearch = Boolean(interval) && capacityValid && dateInTerm && dataReady && typeof onReservationSearch === 'function';

  useEffect(() => {
    const requestId = ++reservationRequest.current;
    if (!canSearch) {
      setReservationState({ key: '', results: null, error: '' });
      return undefined;
    }
    setReservationState((current) => (current.key === reservationKey ? current : { key: reservationKey, results: null, error: '' }));
    const options = { building: building || null, minCapacity: Number(minimumCapacity) || 0, equipment: equipment || null };
    Promise.resolve()
      .then(() => onReservationSearch(requestedStart, requestedEnd, options))
      .then((result) => {
        if (requestId !== reservationRequest.current) return;
        if (result?.error) setReservationState({ key: reservationKey, results: null, error: typeof result.error === 'string' ? result.error : 'The reservation search failed.' });
        else setReservationState({ key: reservationKey, results: Object.fromEntries((result?.data || []).map((row) => [row.room_id, row])), error: '' });
      })
      .catch(() => {
        if (requestId !== reservationRequest.current) return;
        setReservationState({ key: reservationKey, results: null, error: 'Reservation availability could not be loaded.' });
      });
    return () => { reservationRequest.current += 1; };
  }, [canSearch, reservationKey, requestedStart, requestedEnd, building, minimumCapacity, equipment, onReservationSearch]);

  const fresh = reservationState.key === reservationKey;
  const view = useMemo(() => departmentRoomsView({
    scope, term, rooms, entries: dataReady ? entries : [], completeness: academicData.completeness || [],
    date, start, end, startsAt: requestedStart, endsAt: requestedEnd, dataReady, dateInTerm,
    bookings, closures,
    reservationRows: fresh ? reservationState.results : null,
    reservationError: !fresh || Boolean(reservationState.error),
    now, timeZone,
    filters: { category, building, floor, roomId, query, minimumCapacity, equipment, academicStatus, operationalStatus },
  }), [scope, term, rooms, entries, dataReady, academicData.completeness, date, start, end, requestedStart, requestedEnd, dateInTerm, bookings, closures, fresh, reservationState, now, timeZone, category, building, floor, roomId, query, minimumCapacity, equipment, academicStatus, operationalStatus]);

  const ownedRoomIds = useMemo(() => scope?.members?.roomIds || null, [scope]);
  const inventoryRooms = useMemo(() => (ownedRoomIds ? rooms.filter((room) => ownedRoomIds.includes(room.id)) : rooms), [rooms, ownedRoomIds]);
  const buildings = useMemo(() => [...new Set(inventoryRooms.map((room) => room.building).filter(Boolean))].sort(), [inventoryRooms]);
  const floors = useMemo(() => [...new Set(inventoryRooms.filter((room) => !building || room.building === building).map((room) => room.floor).filter((value) => value != null))].sort((left, right) => Number(left) - Number(right)), [inventoryRooms, building]);
  const equipmentOptions = useMemo(() => [...new Set(inventoryRooms.flatMap((room) => (Array.isArray(room.equipment) ? room.equipment : [])))].sort(), [inventoryRooms]);
  const roomOptions = useMemo(() => inventoryRooms.filter((room) => (!building || room.building === building) && (floor === '' || String(room.floor) === String(floor))), [inventoryRooms, building, floor]);

  const subjects = academicData.subjects || [];
  const sectionsAll = academicData.sections || [];
  const facultyProfiles = academicData.facultyProfiles || [];
  const subjectName = (entry) => subjects.find((subject) => subject.id === entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const sectionName = (entry) => {
    const section = sectionsAll.find((item) => item.id === entry?.section_id);
    return section ? `${section.code} · ${section.name}` : entry?.section || 'Section not recorded';
  };
  const facultyName = (entry) => facultyProfiles.find((person) => person.id === entry?.faculty_id)?.display_name || 'Faculty not recorded';
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');
  const requestedDayOfWeek = weekdayForDate(date);
  const departmentUsage = view.departmentUsage;
  const owned = view.inventoryScope.kind === 'department';

  const reservationLabel = (booking) => `${booking.title || 'Reservation'} (${String(booking.status || 'unknown').replaceAll('_', ' ')} · ${instantLabel(booking.starts_at, timeZone, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}–${instantLabel(booking.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })})`;

  return <div className="hod-resources">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">ROOMS AND LABORATORIES</p>
        <h2>Department resource intelligence.</h2>
        <p>Classroom and laboratory discovery over the existing room inventory and the shared availability engine. Ownership is shown only when an authoritative relationship records it; availability explanations keep academic, operational and reservation evidence separate.</p>
      </div>
      <div className="hod-actions">
        <button type="button" className="secondary-button" onClick={onOpenMonitor}>Department monitor →</button>
        <button type="button" className="secondary-button" onClick={onOpenInstitution}>Institution overview (read-only) →</button>
      </div>
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading the term timetable… Academic assignments and availability stay unknown until it loads.</div>}
    {!term && !entriesLoading && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Term-scoped availability and assignments cannot be evaluated without a configured term.</p></div>}
    {(!academicSchema.available || academicSchema.academicDataError || academicSchema.roomDataError) && <div className="hod-alert" role="alert">Academic reference data is unavailable{academicSchema.academicDataError || academicSchema.roomDataError || academicSchema.error ? `: ${academicSchema.academicDataError || academicSchema.roomDataError || academicSchema.error}` : '.'} Academic availability is unknown, not free.</div>}

    {term && <>
      <div className="hod-notice" role="note"><strong>{view.inventoryScope.label}.</strong> {view.inventoryScope.note}</div>

      <section className="hod-card" aria-labelledby="hod-classification-heading">
        <p className="eyebrow">RESOURCE CLASSIFICATION</p>
        <h3 id="hod-classification-heading">Ownership and department usage</h3>
        <dl className="hod-facts">
          <div><dt>Inventory shown</dt><dd>{owned ? 'Department-associated resources' : 'Shared institution-wide inventory'}</dd></div>
          <div><dt>Department ownership</dt><dd>{view.ownership.status === 'available' ? 'Authoritative department membership' : 'Not recorded — unavailable'}</dd></div>
          <div><dt>Department academic usage</dt><dd>{departmentUsage.status === 'available' ? `${departmentUsage.roomIds.length} room${departmentUsage.roomIds.length === 1 ? '' : 's'} used by department assignments` : 'Unavailable'}</dd></div>
        </dl>
        {view.ownership.status !== 'available' && <p className="hod-note">{view.ownership.reason}</p>}
        {departmentUsage.status === 'available'
          ? <p className="hod-note">Rooms used by department classes are not department-owned. Operational status and restrictions come from the shared institutional inventory.</p>
          : <p className="hod-note">{departmentUsage.reason}</p>}
      </section>

      <div className="hod-toolbar" aria-label="Resource filters">
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Time selection<select value={timeMode} onChange={(event) => setTimeMode(event.target.value)}><option value="full">Full campus day</option><option value="period">Canonical period</option><option value="custom">Custom interval</option></select></label>
        {timeMode === 'period' && <label>Period<select value={periodId} onChange={(event) => setPeriodId(event.target.value)}><option value="">Choose a period</option>{periods.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {shortTime(item.starts_at)}–{shortTime(item.ends_at)}</option>)}</select></label>}
        {timeMode === 'custom' && <>
          <label>Start time<input type="time" step="1" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label>
          <label>End time<input type="time" step="1" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label>
        </>}
        <label>Resource category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option><option value="classroom">Classrooms</option><option value="laboratory">Laboratories</option><option value="seminar_hall">Seminar halls</option><option value="unclassified">Unclassified</option></select></label>
        <label>Building<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor(''); }}><option value="">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="">All floors</option>{floors.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label>Room<select value={roomId} onChange={(event) => setRoomId(event.target.value)}><option value="">All rooms</option>{roomOptions.map((room) => <option key={room.id} value={room.id}>{room.code}</option>)}</select></label>
        <label>Minimum capacity<input type="number" min="0" value={minimumCapacity} onChange={(event) => setMinimumCapacity(event.target.value)} /></label>
        <label>Equipment<select value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="">Any equipment</option>{equipmentOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label>Search room<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Code or name" /></label>
        <label>Academic availability<select value={academicStatus} onChange={(event) => setAcademicStatus(event.target.value)}><option value="all">All academic statuses</option><option value="free">Academically free</option><option value="occupied">Scheduled</option><option value="unknown">Unknown</option></select></label>
        <label>Operational status<select value={operationalStatus} onChange={(event) => setOperationalStatus(event.target.value)}><option value="all">All operational statuses</option><option value="available">Available</option><option value="operationally_unavailable">Restricted</option><option value="unknown">Unknown</option></select></label>
      </div>

      <p className="hod-context-line">{dateOnlyLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {start}–{end} {timeZone} · intervals overlap the selected window. Room availability is for the selected window, not a historical snapshot.</p>
      {!capacityValid && <div className="hod-alert" role="alert">Minimum capacity must be a non-negative whole number.</div>}
      {!interval && <div className="hod-alert" role="alert">Enter a valid interval with an end time after its start time.</div>}
      {timeMode === 'period' && !selectedPeriod && <div className="hod-alert" role="status">No period is selected, so the full campus day is evaluated.</div>}
      {!dateInTerm && <div className="hod-alert" role="status">The selected date is outside {term.name}. Academic availability is unknown for this date.</div>}
      {reservationState.error && fresh && <div className="hod-alert" role="alert">Reservation availability could not be established: {reservationState.error} Reservation status shows as unknown, not free.</div>}
      {canSearch && reservationState.key !== reservationKey && <div className="hod-notice" role="status">Checking reservation availability for the selected window…</div>}
      {view.missingRoomIds.length > 0 && <div className="hod-alert" role="status">{view.missingRoomIds.length} department-associated room record{view.missingRoomIds.length === 1 ? ' is' : 's are'} not present in the inventory visible to your account and {view.missingRoomIds.length === 1 ? 'is' : 'are'} not shown.</div>}

      {view.items.length === 0
        ? <div className="availability-empty" role="status">
          <strong>No rooms or laboratories match the current filters.</strong>
          <p>{view.totalBeforeStatusFilters > 0 ? `${view.totalBeforeStatusFilters} resource${view.totalBeforeStatusFilters === 1 ? '' : 's'} match the other filters but were excluded by the availability status filters.` : owned ? 'No department-associated resource matches these filters.' : 'No visible resource matches these filters.'}</p>
        </div>
        : <div className="hod-card-list">
          {view.items.map((item) => {
            const { room, availability, dayAssignments, upcomingAssignments, activeReservations, upcomingReservations, closures: roomClosures } = item;
            const headingId = `hod-resource-heading-${room.id}`;
            const usedByDepartment = departmentUsage.status === 'available' && departmentUsage.roomIds.includes(room.id);
            return <article className="hod-card hod-resource-card" aria-labelledby={headingId} key={room.id}>
              <div className="hod-card-heading">
                <div>
                  <p className="eyebrow">RESOURCE</p>
                  <h3 id={headingId}>{room.code} · {room.name}</h3>
                  <p className="hod-muted">{room.building || 'Building not recorded'} · Floor {room.floor ?? '—'} · {room.category || 'Unclassified'} · {room.capacity ?? 'Unknown'} seats</p>
                </div>
                <span className={`hod-state ${overallClass(availability.status)}`}>{overallLabel(availability.status)}</span>
              </div>
              <dl className="hod-facts">
                <div><dt>Ownership classification</dt><dd>{owned ? 'Department-associated (authoritative membership)' : 'Shared institutional inventory — ownership not recorded'}</dd></div>
                <div><dt>Department academic usage</dt><dd>{departmentUsage.status === 'available' ? (usedByDepartment ? 'Used by department academic assignments' : 'Not used by recorded department assignments') : 'Unavailable'}</dd></div>
                <div><dt>Equipment</dt><dd>{(room.equipment || []).join(' · ') || 'No equipment listed'}</dd></div>
                <div><dt>Operational status</dt><dd>{String(room.operational_status || 'not recorded').replaceAll('_', ' ')}{room.is_active === false ? ' · inactive' : ''}</dd></div>
              </dl>

              <div className="hod-evidence">
                <span><strong>Academic:</strong> {String(availability.academic.status).replaceAll('_', ' ')} — {availability.academic.reason}</span>
                <span><strong>Operational:</strong> {String(availability.operational.status).replaceAll('_', ' ')} — {availability.operational.reason}</span>
                <span><strong>Reservation:</strong> {String(availability.reservation.status).replaceAll('_', ' ')} — {availability.reservation.reason}</span>
                {availability.contradictions.map((reason) => <span role="alert" key={reason}>{reason}</span>)}
              </div>

              <div className="hod-subsection">
                <h4>Academic assignments on {dateOnlyLabel(date, { weekday: 'long', month: 'short', day: 'numeric' })}</h4>
                {!dataReady ? <p className="hod-muted">Assignments are unavailable because the term timetable could not be loaded.</p>
                  : dayAssignments.length === 0 ? <p className="hod-muted">{availability.academic.reason}</p>
                  : <ul className="hod-assignment-list">{dayAssignments.map((entry) => <li key={entry.id}>
                    <span>{shortTime(entry.starts_at)}–{shortTime(entry.ends_at)}</span>
                    <strong>{subjectName(entry)}</strong>
                    <span>{sectionName(entry)} · {facultyName(entry)}</span>
                  </li>)}</ul>}
                {upcomingAssignments.length > 0 && <p className="hod-row-meta">Later on this date: {upcomingAssignments.map((entry) => `${shortTime(entry.starts_at)} ${subjectName(entry)}`).join(' · ')}</p>}
              </div>

              <div className="hod-subsection">
                <h4>Reservation evidence</h4>
                <p className="hod-row-meta">Visible reservation search: {availability.reservation.status === 'free' ? 'no blocking restriction found for this window' : availability.reservation.status === 'occupied' ? 'an active reservation overlaps this window' : 'not established'}. Reservation search results and visible records are limited to what your account may see.</p>
                {activeReservations.length > 0 && <p className="hod-row-meta">Visible active reservations overlapping this window: {activeReservations.map(reservationLabel).join('; ')}.</p>}
                {upcomingReservations.length > 0 && <p className="hod-row-meta">Visible reservations on this date: {upcomingReservations.map(reservationLabel).join('; ')}.</p>}
                {activeReservations.length === 0 && upcomingReservations.length === 0 && <p className="hod-row-meta">No reservation record visible to your account overlaps this window. An empty list does not establish that the room is unreserved.</p>}
                {roomClosures.length > 0 && <p className="hod-row-meta">Recorded closures in this window: {roomClosures.map((closure) => `${closure.reason || 'Closure recorded'} (${instantLabel(closure.starts_at, timeZone, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}–${instantLabel(closure.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })})`).join('; ')}.</p>}
              </div>

              <div className="hod-actions">
                {onOpenTimetable && <button type="button" className="secondary-button" onClick={() => onOpenTimetable({ termId: term.id, roomId: room.id, dayOfWeek: requestedDayOfWeek })}>Open timetable →</button>}
              </div>
              <p className="hod-note">Availability keeps academic, operational and reservation evidence separate. A free academic period is not proof of physical vacancy; closure coverage is not independently verified.</p>
            </article>;
          })}
        </div>}
    </>}
  </div>;
}
