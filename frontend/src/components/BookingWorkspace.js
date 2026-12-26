import React, { useEffect, useRef, useState } from 'react';
import { TriangleAlert, ChevronDown, SlidersHorizontal, Search } from 'lucide-react';
import './BookingWorkspace.css';
import { supabase } from '../lib/supabase';
import { bookingInterval, bookingWindow, campusDate, dateInBookingWindow, nextOperatingDate, shiftCampusDate, weekdayForDate } from '../domain/bookingWindow';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { createAvailabilityIndex, resourceAvailability } from '../domain/availability';
import { loadTimetableEntries } from '../services/academicService';
import { PageHead } from './ui';
import { shortTime } from './shared/format';
import { RESOURCE_CATEGORIES, isBookableResourceCategory, roomCategoryPlural } from '../domain/resourceCategories';

export default function BookingWorkspace({ rooms, academicData, academicSchema, bookings = [], closures = [], role, policy, preferredRoom, initialCategory, initialDate, initialSelection, onReserve, safeTimeZone, searchAvailability, loadSchedule }) {
  const timeZone = safeTimeZone(policy.timezone);
  const mode = 'normal';
  const [now, setNow] = useState(() => new Date());
  const window = bookingWindow(now, timeZone, mode, policy);
  const operatingDays = policy.operating_days || [1, 2, 3, 4, 5];
  const [date, setDate] = useState(() => initialDate || nextOperatingDate(window.first, operatingDays));
  const [category, setCategory] = useState(() => {
    if (isBookableResourceCategory(preferredRoom?.category)) return preferredRoom.category;
    if (isBookableResourceCategory(initialCategory)) return initialCategory;
    const categories = new Set((rooms || []).map((room) => room.category).filter(isBookableResourceCategory));
    if (categories.size === 1) return [...categories][0];
    return 'classroom';
  });
  const [startIndex, setStartIndex] = useState(0);
  const [endIndex, setEndIndex] = useState(0);
  const [building, setBuilding] = useState('all');
  const [floor, setFloor] = useState('all');
  const [equipment, setEquipment] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [capacity, setCapacity] = useState('');
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const request = useRef(0);
  const timetableCache = useRef({ key: '', promise: null });
  const terms = (academicData.terms || []).filter((term) => date >= term.starts_on && date <= term.ends_on);
  const [termChoice, setTermChoice] = useState(initialSelection?.termId || '');
  const term = terms.length === 1 ? terms[0] : terms.find(item => item.id === termChoice);
  const periods = (academicData.periods || []).filter((period) => period.term_id === term?.id && period.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number));
  const start = periods[startIndex]?.starts_at || '';
  const end = periods[endIndex]?.ends_at || '';
  const validRange = startIndex <= endIndex && Boolean(periods[startIndex] && periods[endIndex]);
  const interval = bookingInterval(date, start, end, timeZone, now);
  const eligibleDate = dateInBookingWindow(date, window);
  const operatingDate = operatingDays.includes(weekdayForDate(date));
  const authorized = role !== 'blocked';
  const canSearch = eligibleDate && operatingDate && authorized && validRange && !interval.error && term && academicSchema.available && !academicSchema.academicDataError;
  const searchKey = JSON.stringify([date, start, end, category, building, floor, capacity, equipment, mode, term?.id, canSearch, retry]);
  const selectedResult = result?.key === searchKey ? result : null;
  const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))];
  const floors = [...new Set(rooms.filter((room) => building === 'all' || room.building === building).map((room) => room.floor).filter((value) => value !== null && value !== undefined))].sort((left, right) => Number(left) - Number(right));

  useEffect(() => {
    let timer;
    const tick = () => {
      const current = new Date();
      setNow(current);
      const midnight = campusLocalToUtc(shiftCampusDate(campusDate(current, timeZone), 1), '00:00:00', timeZone);
      const delay = midnight ? Math.min(30000, Math.max(50, midnight.getTime() - current.getTime() + 50)) : 30000;
      timer = setTimeout(tick, delay);
    };
    tick();
    return () => clearTimeout(timer);
  }, [timeZone]);
  useEffect(() => { if (date < window.first && date !== initialDate) { setDate(window.first); setStartIndex(0); setEndIndex(0); } }, [date, window.first, initialDate]);
  useEffect(() => {
    if (isBookableResourceCategory(initialCategory)) setCategory(initialCategory);
  }, [initialCategory]);
  useEffect(() => {
    if (!initialSelection?.startPeriodNumber || !periods.length || (initialSelection.termId && initialSelection.termId !== term.id)) return;
    const first = periods.findIndex((item) => Number(item.period_number) === Number(initialSelection.startPeriodNumber));
    const last = periods.findIndex((item) => Number(item.period_number) === Number(initialSelection.endPeriodNumber || initialSelection.startPeriodNumber));
    if (first >= 0 && last >= first) { setStartIndex(first); setEndIndex(last); }
    // Apply discovery handoff once for the selected term.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term?.id]);

  useEffect(() => {
    const requestId = ++request.current;
    if (!canSearch) return undefined;
    setResult(null);
    const day = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
    const cacheKey = `${term.id}:${date}`;
    if (timetableCache.current.key !== cacheKey || !timetableCache.current.promise) {
      const promise = (loadSchedule || loadTimetableEntries)(term.id, day);
      timetableCache.current = { key: cacheKey, promise };
      promise.then((response) => { if (response.error && timetableCache.current.promise === promise) timetableCache.current = { key: '', promise: null }; }).catch(() => { if (timetableCache.current.promise === promise) timetableCache.current = { key: '', promise: null }; });
    }
    const search = (interval) => searchAvailability
      ? searchAvailability({ startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(), minCapacity: Number(capacity) || 0, equipment, building, mode, category })
      : supabase.rpc('search_room_availability', { p_starts_at: interval.startsAt.toISOString(), p_ends_at: interval.endsAt.toISOString(), p_min_capacity: Number(capacity) || 0, p_required_equipment: equipment ? [equipment] : [], p_building: building === 'all' ? null : building, p_booking_type: mode });
    Promise.all([search(interval), timetableCache.current.promise]).then(async ([reservationResult, timetableResult]) => {
      if (request.current !== requestId) return;
      if (reservationResult.error || timetableResult.error) {
        const reasonMessages = { incomplete_timetable: 'The timetable is incomplete. Availability cannot be verified.', past_interval: 'Choose a future period.', outside_horizon: 'Choose a date within the booking horizon.', invalid_duration: 'Choose a duration within the configured booking limits.', outside_academic_hours: 'Choose periods inside the campus academic day.', invalid_window: 'Choose a valid period range.' };
        setResult({ key: searchKey, error: reasonMessages[reservationResult.error?.message] || 'Reservation or timetable data could not be loaded.' });
        return;
      }

      const availabilityIndex = createAvailabilityIndex({ entries: timetableResult.data || [], reservations: bookings, closures });
      const matching = rooms.filter((room) => room.category === category && (!equipment || room.equipment?.includes(equipment)) && (building === 'all' || room.building === building) && (floor === 'all' || String(room.floor) === floor) && Number(room.capacity || 0) >= (Number(capacity) || 0)).sort((a, b) => Number(b.id === preferredRoom?.id) - Number(a.id === preferredRoom?.id));
      function evaluate(response, interval, start, end) {
        const byRoom = new Map((response.data || []).map(item => [item.room_id, item]));
        return matching.map(room => ({ room, result: resourceAvailability({
          room, start, end, index: availabilityIndex, termId: term.id,
          completeness: academicData.completeness, reservationResult: byRoom.get(room.id),
          startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(),
        }) }));
      }
      const rows = evaluate(reservationResult, interval, start, end);
      if (!rows.length || rows.some(row => row.result.suitable)) {
        setResult({ key: searchKey, rows });
        return;
      }
      setResult({ key: searchKey, rows, checking: true });
      const width = endIndex - startIndex;
      let failed = false;
      for (let i = startIndex + 1; i + width < periods.length; i++) {
        const from = periods[i].starts_at;
        const to = periods[i + width].ends_at;
        const candidate = bookingInterval(date, from, to, timeZone, now);
        if (candidate.error || candidate.endsAt - candidate.startsAt !== interval.endsAt - interval.startsAt) continue;
        try {
          const response = await search(candidate);
          if (request.current !== requestId) return;
          if (response.error) { failed = true; continue; }
          const options = evaluate(response, candidate, from, to).filter(row => row.result.suitable);
          if (options.length) {
            setResult({ key: searchKey, rows, alternative: { first: i, last: i + width, options } });
            return;
          }
        } catch {
          if (request.current !== requestId) return;
          failed = true;
        }
      }
      setResult({ key: searchKey, rows, failed, exhausted: true });
    }).catch(() => { if (request.current === requestId) setResult({ key: searchKey, error: 'Reservation or timetable data could not be loaded.' }); });
    return () => { request.current += 1; };
    // The key represents the selected interval and filters; reference-data changes also require reevaluation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, academicData, academicSchema, rooms, bookings, closures]);

  const changeDate = (value) => { setDate(value); setStartIndex(0); setEndIndex(0); };
  const selection = { termId: term?.id, date, start, end, startPeriod: startIndex, startPeriodNumber: periods[startIndex]?.period_number, endPeriodNumber: periods[endIndex]?.period_number, duration: endIndex - startIndex + 1, mode };
  const filterCount = [building !== 'all', floor !== 'all', equipment, capacity].filter(Boolean).length;
  const periodOptions = periods.map((period, index) =>
    <option value={index} key={period.id}>
      {period.display_name || `Period ${period.period_number}`} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}
    </option>);
  const rows = selectedResult?.rows;
  const freeCount = rows?.filter(row => row.result.suitable).length;
  return <section className="page-content booking-page">
    <PageHead title={roomCategoryPlural(category)} actions={
      <button type="button" className="secondary-button booking-toggle" aria-expanded={filtersOpen}
        aria-controls="room-filters" onClick={() => setFiltersOpen(open => !open)}>
        <SlidersHorizontal size={16} aria-hidden="true" /> Filters{filterCount > 0 && ' (' + filterCount + ')'}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
    } />
    <form className="booking-search" onSubmit={event => { event.preventDefault(); setRetry(value => value + 1); }}>
      <div className="booking-times">
        {!initialCategory && <label>Room type<select value={category} onChange={event => setCategory(event.target.value)}>
          {RESOURCE_CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>}
        <label>Booking date<input type="date" value={date} min={window.first} max={window.last} onChange={(event) => changeDate(event.target.value)} /></label>
        {terms.length > 1 && <label>Academic term<select value={term?.id || ''} onChange={event => {
          setTermChoice(event.target.value);
          setStartIndex(0);
          setEndIndex(0);
        }}>
          <option value="">Choose term for period times</option>
          {terms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <label>Start period<select value={startIndex} onChange={event => {
          const next = Number(event.target.value);
          setStartIndex(next);
          if (endIndex === startIndex || next > endIndex) setEndIndex(next);
        }} disabled={!periods.length}>{periodOptions}</select></label>
        <label><span>End period <small aria-hidden="true">Optional</small></span>
          <select aria-label="End period" value={endIndex} disabled={!periods.length}
            onChange={event => setEndIndex(Math.max(startIndex, Number(event.target.value)))}>
            <option value={startIndex}>Single period</option>
            {periodOptions.slice(startIndex + 1)}
          </select>
        </label>
        <button className="primary-button" type="submit"><Search size={16} aria-hidden="true" />Find rooms</button>
      </div>
      <div id="room-filters" hidden={!filtersOpen}>
        <div className="booking-filter-heading">
          <strong>Optional filters</strong>
          <button className="text-button" type="button" disabled={!filterCount} onClick={() => {
            setBuilding('all'); setFloor('all'); setEquipment(''); setCapacity('');
          }}>Clear filters</button>
        </div>
        <div className="booking-options">
          <label>Block<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor('all'); }}><option value="all">All blocks</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="all">All floors</option>{floors.map((item) => <option key={item} value={item}>Floor {item}</option>)}</select></label>
          {rooms.some(room => room.equipment?.length) && <label>Equipment<select value={equipment} onChange={event => setEquipment(event.target.value)}>
            <option value="">Any equipment</option>
            {[...new Set(rooms.flatMap(room => room.equipment || []))].sort().map(item => <option key={item}>{item}</option>)}
          </select></label>}
          <label>Minimum capacity<input type="number" min="0" placeholder="Any capacity" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label>
        </div>
      </div>
    </form>
    {preferredRoom && <p className="booking-notice">Room selected in search: {preferredRoom.code} · {preferredRoom.name}.</p>}
    {!eligibleDate && <p role="alert">Choose a booking date from {window.first} to {window.last}.</p>}
    {eligibleDate && !operatingDate && <p role="alert">Reservations are only accepted on campus operating days. Choose another date, such as {nextOperatingDate(date, operatingDays)}.</p>}
    {eligibleDate && operatingDate && !authorized && <p role="alert">Your account is not permitted to submit reservations.</p>}
    {eligibleDate && operatingDate && authorized && (!validRange || interval.error) && <p role="alert">{!validRange ? 'Choose a valid period range.' : interval.error}</p>}
    {eligibleDate && operatingDate && authorized && validRange && !term && <p role="alert">An applicable academic term is required to establish availability.</p>}
    {eligibleDate && operatingDate && authorized && validRange && term && (!academicSchema.available || academicSchema.academicDataError) && <p role="alert">Academic data could not be loaded; availability is unknown.</p>}
    {canSearch && !selectedResult && <p role="status">Checking availability…</p>}
    {selectedResult?.error && <div className="availability-error" role="alert"><strong>Could not load room availability.</strong><span>{selectedResult.error}</span><button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {selectedResult?.checking && <p role="status">Checking later periods with the same filters…</p>}
    {selectedResult?.exhausted && <p role="status">{selectedResult.failed
      ? 'Some later periods could not be verified. Retry or choose another day.'
      : 'No later matching space verified today. Try another day or adjust filters.'}</p>}
    {selectedResult?.alternative && <div className="availability-notice" role="status">
      <strong>Available later · {date} · Period {periods[selectedResult.alternative.first].period_number}</strong>
      <p>{shortTime(periods[selectedResult.alternative.first].starts_at)}–{shortTime(periods[selectedResult.alternative.last].ends_at)} · {selectedResult.alternative.options.map(({ room }) => room.code).join(', ')}</p>
      <button className="secondary-button" type="button" onClick={() => {
        setStartIndex(selectedResult.alternative.first);
        setEndIndex(selectedResult.alternative.last);
      }}>Check these rooms</button>
    </div>}
    {rows && (rows.length === 0 ? <p role="status">No resources match these filters.</p> : <>
      <div className="booking-summary" role="status">
        <strong>{rows.length} {rows.length === 1 ? 'room' : 'rooms'}</strong>
        <span>{freeCount} free</span>
      </div>
      <div className="booking-results" role="region" aria-label="Room results" tabIndex={0} key={searchKey}>
        {rows.map(({ room, result }) => <RoomResult key={room.id} room={room} result={result}
          onReserve={() => onReserve(room, selection)} />)}
      </div>
    </>)}
  </section>;
}

function RoomResult({ room, result, onReserve }) {
  const status = result.suitable ? 'Free' : result.status === 'occupied' ? 'Occupied'
    : result.status === 'operationally_unavailable' || result.reservation.status === 'protected' ? 'Unavailable' : 'Unknown';
  const info = [room.building, room.floor != null && 'Floor ' + room.floor,
    room.capacity != null && room.capacity + ' seats'].filter(Boolean);
  return <article className="booking-result">
    <div className="booking-space">
      <strong>{room.code} · {room.name}</strong>
      <p>{info.join(' · ')}</p>
      {room.equipment?.length > 0 && <small>{room.equipment.join(' · ')}</small>}
    </div>
    <details className="booking-evidence">
      <summary title="Show availability details">
        <span className="booking-state" data-status={status}>{status}</span>
        {result.contradictions.length > 0 && <TriangleAlert size={15} className="booking-conflict" aria-label="Conflicting availability data" />}
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div>
        {result.contradictions.length > 0 && <span className="booking-conflict" role="alert">Availability evidence disagree: {result.contradictions.join(' ')}</span>}
        <p>Academic: {result.academic.status} · {result.academic.reason}</p>
        <p>Operational: {result.operational.status} · {result.operational.reason}</p>
        <p>Reservation: {result.reservation.status} · {result.reservation.reason}</p>
      </div>
    </details>
    {result.suitable && <button type="button" className="primary-button booking-reserve" onClick={onReserve}>Reserve this room</button>}

  </article>;
}
