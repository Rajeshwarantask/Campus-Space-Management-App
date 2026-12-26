import React, { useEffect, useMemo, useRef, useState } from 'react';
import './CampusAvailability.css';
import { resolvePeriodRange } from '../domain/roomAvailability';
import { academicAvailability, createAvailabilityIndex, personPeriodAvailability, resourceAvailability } from '../domain/availability';
import { campusDate, weekdayForDate } from '../domain/bookingWindow';
import { isCompleteTimetableScope as complete } from '../domain/timetable';
import { campusCurrentInterval, filterSearchRooms, resolveSearchInterval } from '../domain/resourceSearch';
import { PageHead } from './ui';
import { shortTime } from './shared/format';
import { categoryForSearchView, isBookableResourceCategory } from '../domain/resourceCategories';

const EMPTY_COMPLETENESS = [];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function CampusAvailability({ initialContext, view, rooms = [], entries = [], bookings = [], closures = [], academicData = {}, academicSchema = {}, timetableLoading = false, timetableSelection, timeZone = 'Asia/Kolkata', onScheduleQuery, onReservationSearch, onReserve, onViewChange }) {
  const initialYear = (academicData.years || []).find((item) => item.status === 'active') || (academicData.years || [])[0];
  const initialAvailabilityTerm = (academicData.terms || []).find((item) => item.academic_year_id === initialYear?.id && item.status === 'active') || (academicData.terms || []).find((item) => item.academic_year_id === initialYear?.id);
  const firstPeriod = (academicData.periods || []).filter((item) => item.is_active && item.term_id === initialAvailabilityTerm?.id).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number))[0]?.period_number;
  const today = campusDate(new Date(), timeZone);
  const [date, setDate] = useState(initialContext?.date || today);
  const [searchMode, setSearchMode] = useState(view === 'rooms' ? 'lookup' : 'discover');
  const [timeMode, setTimeMode] = useState(initialContext?.start ? 'custom' : 'period');
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [customStart, setCustomStart] = useState(initialContext?.start || '');
  const [customEnd, setCustomEnd] = useState(initialContext?.end || '');
  const [roomQuery, setRoomQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [periodNumber, setPeriodNumber] = useState('');
  const [startPeriodNumber, setStartPeriodNumber] = useState(firstPeriod ? String(firstPeriod) : '');
  const [endPeriodNumber, setEndPeriodNumber] = useState(firstPeriod ? String(firstPeriod) : '');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [roomId, setRoomId] = useState(initialContext?.roomId || '');
  const [category, setCategory] = useState(categoryForSearchView(view));
  const [minimumCapacity, setMinimumCapacity] = useState('');
  const [equipment, setEquipment] = useState('');
  const [reservationResults, setReservationResults] = useState(null);
  const [reservationLoading, setReservationLoading] = useState(false);
  const [reservationError, setReservationError] = useState('');
  const [completedReservationKey, setCompletedReservationKey] = useState('');
  const reservationRequest = useRef(0);
  const [facultyId, setFacultyId] = useState('');
  const [sectionId, setSectionId] = useState(initialContext?.sectionId || '');
  const [yearIdInput, setYearIdInput] = useState('');
  const [termIdInput, setTermIdInput] = useState(initialContext?.termId || '');
  const years = academicData.years || [];
  const terms = academicData.terms || [];
  const selectedYearId = yearIdInput || terms.find((item) => item.id === termIdInput)?.academic_year_id || years.find((item) => item.status === 'active')?.id || years[0]?.id || '';
  const yearTerms = terms.filter((item) => !selectedYearId || item.academic_year_id === selectedYearId);
  const initialTerm = yearTerms.find((item) => item.status === 'active') || yearTerms[0];
  const termId = yearTerms.some((item) => item.id === termIdInput) ? termIdInput : initialTerm?.id || '';
  const term = terms.find((item) => item.id === termId) || null;
  const periods = (academicData.periods || []).filter((item) => item.term_id === termId && item.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number));
  const weekday = weekdayForDate(date);
  const timetableDay = weekday;
  const queryMatches = timetableSelection ? timetableSelection.termId === termId && Number(timetableSelection.dayOfWeek) === timetableDay : !onScheduleQuery;
  const scheduleUnavailable = timetableLoading || !queryMatches || Boolean(academicSchema.timetableError || academicSchema.academicDataError || academicSchema.roomDataError);
  const requestSchedule = (nextTermId, nextDate = date) => {
    if (!nextTermId || !onScheduleQuery) return;
    const nextWeekday = weekdayForDate(nextDate) || 7;
    onScheduleQuery(nextTermId, nextWeekday);
  };
  const dayEntries = useMemo(() => queryMatches ? entries.filter((entry) => entry.term_id === termId && entry.is_active !== false && Number(entry.day_of_week) === timetableDay) : [], [queryMatches, entries, termId, timetableDay]);
  const availabilityIndex = useMemo(() => createAvailabilityIndex({ entries: dayEntries, reservations: bookings, closures }), [dayEntries, bookings, closures]);
  const completeness = academicData.completeness || EMPTY_COMPLETENESS;
  const institutionStatus = completeness.find((item) => item.term_id === termId && item.scope_type === 'institution')?.status;
  const termSections = (academicData.sections || []).filter((item) => item.term_id === termId && item.is_active);
  const selectedSection = termSections.find((item) => item.id === sectionId) || null;
  const sectionStatus = completeness.find((item) => item.term_id === termId && item.scope_type === 'section' && item.section_id === selectedSection?.id)?.status;
  const dateInTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const roomView = view === 'classrooms' || view === 'labs' || view === 'halls' || view === 'rooms';
  const facultyView = view === 'faculty';
  const studentView = view === 'students';
  const roomCategory = category;
  const categorizedRooms = useMemo(() => filterSearchRooms(rooms, { category: roomCategory, includeInactive: searchMode === 'lookup' }), [rooms, roomCategory, searchMode]);
  const filteredPeriods = periods.filter((period) => !periodNumber || Number(period.period_number) === Number(periodNumber));
  const currentInterval = campusCurrentInterval(currentTime, timeZone);
  const periodInterval = resolvePeriodRange(periods, startPeriodNumber, endPeriodNumber);
  const interval = timeMode === 'period' ? periodInterval : timeMode === 'current' ? currentInterval : { start: customStart, end: customEnd };
  const intervalStart = interval?.start;
  const intervalEnd = interval?.end;
  const resolvedInterval = resolveSearchInterval(date, intervalStart, intervalEnd, timeZone);
  const requestedStart = resolvedInterval?.startsAt || '';
  const requestedEnd = resolvedInterval?.endsAt || '';
  const capacityValid = !roomView || minimumCapacity === '' || (Number.isInteger(Number(minimumCapacity)) && Number(minimumCapacity) >= 0);
  const intervalValid = Boolean(dateInTerm && resolvedInterval && capacityValid && (timeMode !== 'current' || date === currentInterval.date));
  const selectedScopeStatus = studentView ? sectionStatus : institutionStatus;
  const facultyProfiles = academicData.facultyProfiles || [];
  const [facultyQuery, setFacultyQuery] = useState('');
  const visibleFaculty = facultyProfiles.filter(person =>
    [person.display_name, person.staff_identifier].some(value => value?.toLowerCase().includes(facultyQuery.trim().toLowerCase())));
  const roomRows = useMemo(() => filterSearchRooms(categorizedRooms, { building, floor, roomId, query: roomQuery, minimumCapacity, equipment, includeInactive: searchMode === 'lookup' }), [categorizedRooms, roomId, roomQuery, searchMode, building, floor, minimumCapacity, equipment]);
  const buildings = [...new Set(categorizedRooms.map((room) => room.building).filter(Boolean))].sort();
  const floors = [...new Set(categorizedRooms.filter((room) => !building || room.building === building).map((room) => room.floor).filter((value) => value !== null && value !== undefined))].sort((a, b) => Number(a) - Number(b));
  const equipmentOptions = [...new Set(categorizedRooms.flatMap((room) => room.equipment || []))].sort();
  const reservationOptions = useMemo(() => ({ building: building || null, minCapacity: Number(minimumCapacity) || 0, equipment: equipment || null }), [building, minimumCapacity, equipment]);
  const reservationKey = JSON.stringify([termId, timetableDay, requestedStart, requestedEnd, reservationOptions]);
  const hasRoomRows = roomRows.length > 0;
  const reservationFresh = completedReservationKey === reservationKey;
  useEffect(() => { setCategory(categoryForSearchView(view)); setSearchMode(view === 'rooms' ? 'lookup' : 'discover'); setRoomId(view === 'rooms' ? initialContext?.roomId || '' : ''); setSectionId(initialContext?.sectionId || ''); setRoomQuery(''); setStatusFilter('all'); }, [view, initialContext]);
  useEffect(() => {
    if (timeMode !== 'current' && !facultyView) return undefined;
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, [timeMode, facultyView]);
  useEffect(() => {
    if (timeMode === 'current' && currentInterval.date !== date) {
      setDate(currentInterval.date);
      if (termId && onScheduleQuery) onScheduleQuery(termId, weekdayForDate(currentInterval.date) || 7);
    }
  }, [timeMode, currentInterval.date, date, termId, onScheduleQuery]);
  useEffect(() => {
    const requestId = ++reservationRequest.current;
    setReservationResults(null);
    setReservationError('');
    if (!roomView || !intervalValid || !onReservationSearch || scheduleUnavailable || !hasRoomRows) { setReservationLoading(false); return undefined; }
    setReservationLoading(true);
    Promise.resolve().then(() => onReservationSearch(requestedStart, requestedEnd, reservationOptions)).then((result) => {
      if (requestId !== reservationRequest.current) return;
      if (result?.error) {
        const code = typeof result.error === 'string' ? result.error : result.error?.message;
        const reasons = {
          outside_academic_hours: 'The selected interval is outside campus operating days or academic hours, so reservation availability is not evaluated.',
          past_interval: 'The selected interval is in the past, so reservation availability is not evaluated.',
          outside_horizon: 'The selected interval is outside the booking horizon, so reservation availability is not evaluated.',
          invalid_duration: 'The selected interval length is outside the booking limits, so reservation availability is not evaluated.',
        };
        setReservationError(reasons[code] || (typeof result.error === 'string' ? result.error : 'The reservation search failed.'));
      } else setReservationResults(Object.fromEntries((result?.data || []).map((row) => [row.room_id, row])));
      setCompletedReservationKey(reservationKey);
      setReservationLoading(false);
    }).catch(() => {
      if (requestId !== reservationRequest.current) return;
      setReservationError('Reservation availability could not be loaded.');
      setCompletedReservationKey(reservationKey);
      setReservationLoading(false);
    });
    return () => { reservationRequest.current += 1; };
  }, [roomView, intervalValid, requestedStart, requestedEnd, onReservationSearch, scheduleUnavailable, reservationOptions, reservationKey, hasRoomRows]);

  const roomResults = roomRows.map((room) => {
    const result = resourceAvailability({ room, start: intervalStart, end: intervalEnd, entries: dayEntries, completeness, termId, dataReady: !scheduleUnavailable, dateInTerm, reservationResult: reservationFresh ? reservationResults?.[room.id] : undefined, reservationError: !reservationFresh || Boolean(reservationError), reservations: bookings, closures, startsAt: requestedStart, endsAt: requestedEnd, index: availabilityIndex });
    return { room, status: result.academic.status, assignments: result.academic.assignments, result };
  }).filter(({ result }) => statusFilter === 'all' || result.status === statusFilter);

  if (!academicSchema.available) return <section className="page-content campus-availability"><AvailabilityHeader view={view} onViewChange={onViewChange} searchMode={searchMode} onModeChange={setSearchMode} /><div className="availability-empty" role="status"><strong>{academicSchema.schemaMissing ? 'Academic availability needs the academic database migration.' : 'Academic availability is not available.'}</strong><p>{academicSchema.error || 'Academic schedule data could not be loaded. Empty records are never treated as proof of availability.'}</p></div></section>;

  return <section className="page-content campus-availability">
    <AvailabilityHeader view={view} onViewChange={onViewChange} searchMode={searchMode} onModeChange={setSearchMode} />
    <div className="availability-filters">
      <label>Academic year<select value={selectedYearId} onChange={(event) => { const nextYearId = event.target.value; const options = terms.filter((item) => item.academic_year_id === nextYearId); const nextTerm = options.find((item) => item.status === 'active') || options[0]; setYearIdInput(nextYearId); setTermIdInput(''); setPeriodNumber(''); setSectionId(''); requestSchedule(nextTerm?.id); }}><option value="">Choose a year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
      <label>Term<select value={termId} onChange={(event) => { setTermIdInput(event.target.value); setPeriodNumber(''); setSectionId(''); requestSchedule(event.target.value); }}><option value="">Choose a term</option>{yearTerms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Day<input type="date" value={date} min={term?.starts_on} max={term?.ends_on} disabled={timeMode === 'current'} onChange={(event) => { setDate(event.target.value); requestSchedule(termId, event.target.value); }} /></label>
      <label>Time selection<select value={timeMode} onChange={(event) => { const next = event.target.value; setTimeMode(next); if (next === 'current') { const now = new Date(); const nextDate = campusDate(now, timeZone); setCurrentTime(now); setDate(nextDate); requestSchedule(termId, nextDate); } }}><option value="period">Academic period range</option><option value="custom">Selected time interval</option><option value="current">Current campus time</option></select></label>
      {timeMode === 'custom' && <><label>Start time<input type="time" step="1" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label><label>End time<input type="time" step="1" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label></>}
      {roomView && timeMode === 'period' && <><label>Start period<select aria-label="Start period" value={startPeriodNumber} onChange={(event) => { setStartPeriodNumber(event.target.value); if (!endPeriodNumber || Number(event.target.value) > Number(endPeriodNumber)) setEndPeriodNumber(event.target.value); }}><option value="">Choose start</option>{periods.map((period) => <option key={period.id} value={period.period_number}>{period.display_name} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</option>)}</select></label><label>End period<select aria-label="End period" value={endPeriodNumber} onChange={(event) => setEndPeriodNumber(event.target.value)}><option value="">Choose end</option>{periods.map((period) => <option key={period.id} value={period.period_number}>{period.display_name} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</option>)}</select></label></>}
      {(facultyView || studentView) && timeMode === 'period' && <label>Period<select value={periodNumber} onChange={(event) => setPeriodNumber(event.target.value)}><option value="">All periods</option>{periods.map((period) => <option key={period.id} value={period.period_number}>{period.display_name} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</option>)}</select></label>}
      {roomView && searchMode === 'lookup' && <label>Room code or name<input type="search" value={roomQuery} onChange={(event) => { setRoomQuery(event.target.value); setRoomId(''); }} placeholder="e.g. 204 or Lab 3" /></label>}
      {(roomView || facultyView || studentView) && <label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="free">Free</option><option value="occupied">Occupied</option><option value="unknown">Unknown</option>{roomView && <option value="operationally_unavailable">Operationally unavailable</option>}</select></label>}
      {roomView && <><label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option><option value="classroom">Classroom</option><option value="laboratory">Laboratory</option><option value="seminar_hall">Seminar hall</option><option value="unclassified">Unclassified</option></select></label><label>Building<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor(''); }}><option value="">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label><label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="">All floors</option>{floors.map((item) => <option key={String(item)} value={item}>{item}</option>)}</select></label><label>Room<select value={roomId} onChange={(event) => setRoomId(event.target.value)}><option value="">All rooms</option>{categorizedRooms.filter((room) => (!building || room.building === building) && (!floor || String(room.floor) === String(floor))).map((room) => <option key={room.id} value={room.id}>{room.code}</option>)}</select></label><label>Minimum capacity<input type="number" min="0" value={minimumCapacity} onChange={(event) => setMinimumCapacity(event.target.value)} /></label><label>Equipment<select value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="">Any equipment</option>{equipmentOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><button type="button" className="secondary-button" onClick={() => { setStartPeriodNumber(''); setEndPeriodNumber(''); setCategory(categoryForSearchView(view)); setBuilding(''); setFloor(''); setRoomId(''); setRoomQuery(''); setMinimumCapacity(''); setEquipment(''); setStatusFilter('all'); setCustomStart(''); setCustomEnd(''); setTimeMode('period'); setYearIdInput(''); setTermIdInput(''); setDate(today); requestSchedule(initialAvailabilityTerm?.id, today); }}>Clear filters</button></>}
      {facultyView && <label>Find faculty<input type="search" value={facultyQuery} onChange={event => {
        setFacultyQuery(event.target.value);
        setFacultyId('');
      }} placeholder={facultyProfiles.some(person => person.staff_identifier) ? 'Name or staff ID' : 'Faculty name'} /></label>}
      {facultyView && <label>Faculty member<select value={facultyId} onChange={(event) => setFacultyId(event.target.value)}><option value="">All faculty</option>{visibleFaculty.map((item) => <option key={item.id} value={item.id}>{item.display_name}{item.staff_identifier ? ` · ${item.staff_identifier}` : ''}</option>)}</select></label>}
      {studentView && <label>Student section<select value={selectedSection?.id || ''} onChange={(event) => setSectionId(event.target.value)}><option value="">All sections</option>{termSections.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>}
      {(facultyView || studentView) && <button type="button" className="secondary-button" onClick={() => { setFacultyQuery(''); setFacultyId(''); setSectionId(''); setPeriodNumber(''); setStatusFilter('all'); setTimeMode('period'); setCustomStart(''); setCustomEnd(''); setYearIdInput(''); setTermIdInput(''); setDate(today); requestSchedule(initialAvailabilityTerm?.id, today); }}>Clear filters</button>}
    </div>
    {!capacityValid && <div className="availability-empty" role="alert"><strong>Enter a valid capacity.</strong><p>Minimum capacity must be a non-negative whole number.</p></div>}
    {timetableLoading && <div className="availability-empty" role="status"><strong>Loading selected timetable…</strong><p>Results from another term or day are not shown while this schedule loads.</p></div>}
    {!timetableLoading && !queryMatches && !academicSchema.timetableError && !academicSchema.academicDataError && !academicSchema.roomDataError && <div className="availability-empty" role="status"><strong>Timetable selection is not loaded.</strong><p>Choose a term and day to load the matching academic schedule.</p></div>}
    {academicSchema.timetableError && <div className="availability-empty" role="alert"><strong>Timetable assignments could not be loaded.</strong><p>{academicSchema.timetableError} Availability is not calculated from a failed query.</p></div>}
    {academicSchema.academicDataError && <div className="availability-empty" role="alert"><strong>Academic reference data could not be loaded.</strong><p>{academicSchema.academicDataError} Missing references are not interpreted as free.</p></div>}
    {academicSchema.roomDataError && <div className="availability-empty" role="alert"><strong>Room records could not be loaded.</strong><p>{academicSchema.roomDataError}</p></div>}
      {!term ? <Empty title="No academic term is configured." text="An administrator must configure a term before availability can be shown." /> : <>
      <div className="availability-notice" role="status">{years.find((item) => item.id === term.academic_year_id)?.name} · {term.name} · {dateInTerm ? WEEKDAYS[weekday % 7] : 'Selected day is outside this term'} · {scopeLabel(selectedScopeStatus)}</div>
      {!dateInTerm ? <Empty title="No timetable applies to this date." text={`Choose a date inside ${term.starts_on}–${term.ends_on}.`} /> : !periods.length && timeMode === 'period' ? <Empty title="No periods are configured." text="Configure period times for this term, or use a custom interval." /> : null}
      {roomView && dateInTerm && (periods.length > 0 || timeMode !== 'period') && <>
        {intervalValid && <div className="availability-notice" role="status">{timeMode === 'current' ? 'Current campus time' : 'Requested interval'}: {shortTime(interval.start)}–{shortTime(interval.end)} · {date} · {timeZone}</div>}
        {!intervalValid && <Empty title="Choose a valid start and end time." text="Select an ordered period range or a same-day interval." />}
        {scheduleUnavailable ? <Empty title="Timetable is not ready for this selection." text="Results from another term or date are not used." /> : intervalValid && roomRows.length > 0 && (!reservationFresh || reservationLoading) ? <div className="availability-empty" role="status"><strong>Checking reservation availability…</strong><p>Previous results are cleared while the selected interval and filters are checked.</p></div> : reservationFresh && reservationError ? <div className="availability-empty" role="status"><strong>Reservation availability is not shown for this selection.</strong><p>{reservationError} Academic and operational evidence is shown separately; reservation status remains unknown unless a visible conflict exists.</p></div> : null}
        {intervalValid && !scheduleUnavailable && (!roomRows.length || (reservationFresh && !reservationLoading && !roomResults.length)) ? <Empty title="No rooms match these filters." text="Try another room code, status or clear a filter." /> : intervalValid && !scheduleUnavailable && reservationFresh && !reservationLoading && <div className="availability-list">{roomResults.map(({ room, status, assignments, result }) => {
          const operational = result.operational.status === 'available';
          const reservationAvailable = result.reservation.status === 'free';
          const assignmentInfo = assignments.map((entry) => `${entry.subject || 'Subject not recorded'} · ${termSections.find((section) => section.id === entry.section_id)?.code || 'Section not recorded'} · ${facultyProfiles.find((person) => person.id === entry.faculty_id)?.display_name || 'Faculty not available'} · Period ${entry.period ?? '—'} · ${shortTime(entry.starts_at)}–${shortTime(entry.ends_at)}`).join(' / ');
          const canContinue = result.suitable && timeMode !== 'current' && isBookableResourceCategory(room.category);
          const categoryLabel = room.category || 'Unclassified';
          const reservationLabel = reservationAvailable ? 'available' : result.reservation.status;
          return <article className="availability-room" key={room.id}><div className="availability-room-main"><span className={`availability-indicator ${result.status !== 'free' ? 'busy' : ''}`} /><div><strong>{room.code} · {room.name}</strong><p>{room.building || 'Building not set'} · Floor {room.floor ?? '—'} · {room.capacity ?? '—'} seats · {categoryLabel}</p><small>{room.equipment?.length ? `Equipment: ${room.equipment.join(', ')}` : 'No equipment listed'}{status === 'occupied' ? ` · ${assignmentInfo}` : ` · ${result.academic.reason}`}</small></div></div><div className="availability-room-action"><span>Academic availability: {status}<br />Operational: {operational ? 'available' : result.operational.status === 'unknown' ? 'unknown' : room.operational_status && room.operational_status !== 'available' ? room.operational_status : 'unavailable'} · {result.operational.reason}<br />Reservation: {reservationLabel} · {result.reservation.reason}{result.contradictions.length > 0 && <><br />{result.contradictions.join(' ')}</>}</span><button type="button" className="secondary-button" onClick={() => onViewChange('timetable', { roomId: room.id, termId, dayOfWeek: timetableDay })}>Open timetable</button>{canContinue && onReserve && <button type="button" className="secondary-button" onClick={() => onReserve(room, { termId, date, start: interval.start, end: interval.end, startPeriod: interval.startPeriod, startPeriodNumber: interval.startPeriod, endPeriod: interval.endPeriod, endPeriodNumber: interval.endPeriod, duration: timeMode === 'period' ? periods.findIndex((item) => Number(item.period_number) === interval.endPeriod) - periods.findIndex((item) => Number(item.period_number) === interval.startPeriod) + 1 : null, mode: 'normal' })}>Continue to booking</button>}</div></article>;
        })}</div>}
      </>}
      {(facultyView || studentView) && dateInTerm && !scheduleUnavailable && (timeMode === 'period' ? periods.length > 0 : intervalValid) && <PersonResults clock={date === today ? currentInterval : null} allPeriods={periods} kind={facultyView ? 'faculty' : 'section'} people={facultyView ? visibleFaculty.filter((item) => !facultyId || item.id === facultyId) : termSections.filter((item) => !sectionId || item.id === sectionId)} periods={filteredPeriods} interval={timeMode === 'period' ? null : interval} entries={dayEntries} completeness={completeness} termId={termId} rooms={rooms} sections={termSections} faculty={facultyProfiles} statusFilter={statusFilter} dayOfWeek={timetableDay} onViewChange={onViewChange} />}
      {(facultyView || studentView) && timeMode !== 'period' && dateInTerm && !intervalValid && <Empty title="Choose a valid start and end time." text="Enter an ordered same-day interval in the campus time zone." />}
      {(facultyView || studentView) && timeMode !== 'period' && intervalValid && <div className="availability-notice">{timeMode === 'current' ? 'Current campus time snapshot' : 'Selected interval'}: {shortTime(interval.start)}–{shortTime(interval.end)} · {date} · {timeZone}</div>}
    </>}
  </section>;
}

function scopeLabel(status) { return complete(status) ? `Timetable completeness: ${status}` : `Timetable completeness: ${String(status || 'missing').replaceAll('_', ' ')}. Empty periods are unknown.`; }
function Empty({ title, text }) { return <div className="availability-empty"><strong>{title}</strong><p>{text}</p></div>; }
function ScheduleRow({ period, status, detail, emptyText }) { return <article className="availability-room"><div><strong>{period.display_name} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</strong><p>{status === 'occupied' ? detail : status === 'free' ? emptyText : 'No assignment recorded; completeness is not confirmed'}</p></div><span className={status === 'occupied' ? 'occupied-text' : 'row-status'}>{status === 'occupied' ? 'Occupied' : status === 'free' ? 'Free' : 'Unknown'}</span></article>; }

function PersonResults({ clock, allPeriods, kind, people, periods, interval, entries, completeness, termId, rooms, sections, faculty, statusFilter, dayOfWeek, onViewChange }) {
  const field = kind === 'faculty' ? 'faculty_id' : 'section_id';
  const grouped = new Map();
  entries.forEach((entry) => { if (entry[field]) grouped.set(entry[field], [...(grouped.get(entry[field]) || []), entry]); });
  const rows = people.map((person) => {
    const relevant = grouped.get(person.id) || [];
    const matches = interval ? (() => { const result = academicAvailability({ kind, identity: person.id, start: interval.start, end: interval.end, entries: relevant, completeness, termId }); return [{ period: { id: 'interval', display_name: 'Selected interval', starts_at: interval.start, ends_at: interval.end }, ...result, entry: result.assignments[0] || null }]; })() : personPeriodAvailability({ kind, identity: person.id, periods, entries: relevant, completeness, termId });
    const reference = interval || (periods.length === 1 ? { start: periods[0].starts_at, end: periods[0].ends_at } : clock);
    let summary = null;
    if (kind === 'faculty' && reference && matches.length && (matches.length === 1 || statusFilter === 'all')) {
      const timeline = personPeriodAvailability({ kind, identity: person.id, periods: allPeriods, entries: relevant, completeness, termId });
      const next = timeline.find(row => row.period.starts_at >= reference.end && row.status === 'free');
      const current = allPeriods.find(item => item.starts_at <= reference.start && item.ends_at >= reference.end);
      const focus = interval || periods.length === 1 ? matches[0] : academicAvailability({
        kind, identity: person.id, start: reference.start, end: reference.end, entries: relevant, completeness, termId,
      });
      const locations = focus.assignments.map(entry => {
        const room = rooms.find(item => item.id === entry.room_id);
        return room?.code ? [room.code, room.building, room.floor != null && 'Floor ' + room.floor].filter(Boolean).join(' · ') : 'Location unknown';
      });
      summary = <div className="availability-notice">
        <strong>{!interval && periods.length > 1 && "Now · "}{focus.status === 'occupied' ? 'Teaching' : focus.status === 'free' ? 'Free on timetable' : 'Schedule unknown'}</strong>
        {current && ' · Period ' + current.period_number} · {locations.join(' / ') || 'Location unknown'}
        <p>{next ? 'Next verified free period: ' + next.period.period_number + ' · ' + shortTime(next.period.starts_at) : 'No later free period verified on this day.'}</p>
      </div>;
    }
    return { person, summary, periods: matches.filter((item) => statusFilter === 'all' || item.status === statusFilter) };
  }).filter((item) => item.periods.length);
  if (!rows.length) return <Empty title="No matching schedules found." text={people.length ? 'Try another period or status. Unknown schedules are not counted as free.' : kind === 'faculty' ? 'The accessible faculty directory has no matching records; timetable assignments alone cannot enumerate all faculty.' : 'No active sections are recorded for this term.'} />;
  return <><div className="availability-notice">Scheduled availability does not establish physical presence. Free periods require {kind === 'section' ? 'the section’s own' : 'institutional'} completeness.</div><div className="availability-list">{rows.map(({ person, summary, periods: personPeriods }) => <article className="availability-room search-person" key={person.id}><div className="search-person-heading"><strong>{kind === 'faculty' ? person.display_name : `${person.code} · ${person.name}`}</strong><button type="button" className="secondary-button" onClick={() => onViewChange('timetable', { termId, dayOfWeek, [kind === 'faculty' ? 'facultyId' : 'sectionId']: person.id })}>Open timetable</button></div>{summary}{personPeriods.map(({ period, assignments, status }) => <ScheduleRow key={period.id} period={period} status={status} detail={(assignments || []).map((entry) => `${entry.subject || 'Subject not recorded'} · ${kind === 'faculty' ? sections.find((item) => item.id === entry.section_id)?.code || 'Section not recorded' : faculty.find((item) => item.id === entry.faculty_id)?.display_name || 'Faculty not available'} · ${rooms.find((room) => room.id === entry.room_id)?.code || 'Room not recorded'} · Period ${entry.period ?? '—'} · ${shortTime(entry.starts_at)}–${shortTime(entry.ends_at)}`).join(' / ')} emptyText="No assignment in the complete timetable scope" />)}</article>)}</div></>;
}
const SEARCH_VIEW_TITLES = {
  rooms: 'Explore',
  classrooms: 'Classrooms',
  labs: 'Laboratories',
  halls: 'Seminar halls',
  faculty: 'Faculty',
  students: 'Sections',
};

function AvailabilityHeader({ view, onViewChange, searchMode, onModeChange }) {
  const roomView = ['rooms', 'classrooms', 'labs', 'halls'].includes(view);
  return (
    <PageHead
      title={SEARCH_VIEW_TITLES[view] || 'Explore'}
      actions={
        <div className="availability-tabs" aria-label="Search modes">
          <button type="button" className={roomView && searchMode === 'lookup' ? 'active' : ''} aria-pressed={roomView && searchMode === 'lookup'} onClick={() => { if (!roomView) onViewChange('rooms'); onModeChange('lookup'); }}>Specific lookup</button>
          <button type="button" className={searchMode === 'discover' ? 'active' : ''} aria-pressed={searchMode === 'discover'} onClick={() => onModeChange('discover')}>Open discovery</button>
        </div>
      }
    />
  );
}
