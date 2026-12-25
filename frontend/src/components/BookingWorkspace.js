import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { bookingInterval, bookingWindow, campusDate, dateInBookingWindow, shiftCampusDate } from '../domain/bookingWindow';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { resourceAvailability } from '../domain/availability';
import { loadTimetableEntries } from '../services/academicService';

export default function BookingWorkspace({ rooms, academicData, academicSchema, bookings = [], closures = [], role, policy, mode, setMode, preferredRoom, initialDate, initialSelection, onReserve, safeTimeZone, getBookingWindowStatus, searchAvailability, loadSchedule }) {
  const timeZone = safeTimeZone(policy.timezone);
  const [now, setNow] = useState(() => new Date());
  const window = bookingWindow(now, timeZone, mode, policy);
  const [date, setDate] = useState(initialDate || window.first);
  const [category, setCategory] = useState(preferredRoom?.category === 'laboratory' ? 'laboratory' : 'classroom');
  const [startIndex, setStartIndex] = useState(0);
  const [endIndex, setEndIndex] = useState(0);
  const [custom, setCustom] = useState(Boolean(initialSelection?.start && !initialSelection?.startPeriodNumber));
  const [customStart, setCustomStart] = useState(initialSelection?.start || '');
  const [customEnd, setCustomEnd] = useState(initialSelection?.end || '');
  const [building, setBuilding] = useState('all');
  const [capacity, setCapacity] = useState('');
  const [equipment, setEquipment] = useState('all');
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const request = useRef(0);
  const timetableCache = useRef({ key: '', promise: null });
  const terms = (academicData.terms || []).filter((term) => date >= term.starts_on && date <= term.ends_on);
  const term = terms.length === 1 ? terms[0] : null;
  const periods = (academicData.periods || []).filter((period) => period.term_id === term?.id && period.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number));
  const start = custom ? customStart : periods[startIndex]?.starts_at || '';
  const end = custom ? customEnd : periods[endIndex]?.ends_at || '';
  const validRange = custom || (startIndex <= endIndex && Boolean(periods[startIndex] && periods[endIndex]));
  const interval = bookingInterval(date, start, end, timeZone, now);
  const eligibleDate = dateInBookingWindow(date, window);
  const windowState = getBookingWindowStatus(mode, now, timeZone, date, policy);
  const authorized = mode === 'normal' ? role !== 'blocked' : role === 'event_organizer' || role === 'admin';
  const canSearch = eligibleDate && windowState.status === 'OPEN' && authorized && validRange && !interval.error && term && academicSchema.available && !academicSchema.academicDataError;
  const searchKey = JSON.stringify([date, start, end, category, building, capacity, equipment, mode, term?.id, canSearch, retry]);
  const selectedResult = result?.key === searchKey ? result : null;
  const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))];
  const equipmentOptions = [...new Set(rooms.flatMap((room) => room.equipment || []))];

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
    if (!initialSelection?.startPeriodNumber || !periods.length) return;
    const first = periods.findIndex((item) => Number(item.period_number) === Number(initialSelection.startPeriodNumber));
    const last = periods.findIndex((item) => Number(item.period_number) === Number(initialSelection.endPeriodNumber || initialSelection.startPeriodNumber));
    if (first >= 0 && last >= first) { setStartIndex(first); setEndIndex(last); }
    // Apply discovery handoff once for the selected term.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term?.id]);

  useEffect(() => {
    const requestId = ++request.current;
    if (!canSearch) return undefined;
    const day = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
    const cacheKey = `${term.id}:${date}`;
    if (timetableCache.current.key !== cacheKey || !timetableCache.current.promise) {
      const promise = (loadSchedule || loadTimetableEntries)(term.id, day);
      timetableCache.current = { key: cacheKey, promise };
      promise.then((response) => { if (response.error && timetableCache.current.promise === promise) timetableCache.current = { key: '', promise: null }; }).catch(() => { if (timetableCache.current.promise === promise) timetableCache.current = { key: '', promise: null }; });
    }
    const reservation = searchAvailability
      ? searchAvailability({ startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(), minCapacity: Number(capacity) || 0, equipment, building, mode, category })
      : supabase.rpc('search_room_availability', { p_starts_at: interval.startsAt.toISOString(), p_ends_at: interval.endsAt.toISOString(), p_min_capacity: Number(capacity) || 0, p_required_equipment: equipment === 'all' ? [] : [equipment], p_building: building === 'all' ? null : building, p_booking_type: mode });
    Promise.all([reservation, timetableCache.current.promise]).then(([reservationResult, timetableResult]) => {
      if (request.current !== requestId) return;
      if (reservationResult.error || timetableResult.error) { setResult({ key: searchKey, error: 'Reservation or timetable data could not be loaded.' }); return; }
      const byRoom = new Map((reservationResult.data || []).map((item) => [item.room_id, item]));
      const matching = rooms.filter((room) => room.category === category && (building === 'all' || room.building === building) && Number(room.capacity || 0) >= (Number(capacity) || 0) && (equipment === 'all' || (room.equipment || []).includes(equipment))).sort((a, b) => Number(b.id === preferredRoom?.id) - Number(a.id === preferredRoom?.id));
      const rows = matching.map((room) => ({ room, result: resourceAvailability({ room, start, end, entries: timetableResult.data || [], completeness: academicData.completeness || [], termId: term.id, reservationResult: byRoom.get(room.id), reservations: bookings, startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(), closures }) }));
      setResult({ key: searchKey, rows });
    }).catch(() => { if (request.current === requestId) setResult({ key: searchKey, error: 'Reservation or timetable data could not be loaded.' }); });
    return () => { request.current += 1; };
    // The key represents the selected interval and filters; reference-data changes also require reevaluation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, academicData, academicSchema, rooms, bookings, closures]);

  const changeDate = (value) => { setDate(value); setStartIndex(0); setEndIndex(0); };
  const selectMode = (value) => { setMode(value); changeDate(bookingWindow(now, timeZone, value, policy).first); };
  const selection = { date, start, end, startPeriod: custom ? null : startIndex, startPeriodNumber: custom ? null : periods[startIndex]?.period_number, endPeriodNumber: custom ? null : periods[endIndex]?.period_number, duration: custom ? null : endIndex - startIndex + 1, mode };
  return <section className="page-content">
    <div className="hero-band hero-band--butter booking-hero">
      <div className="hero-band-copy">
        <p className="hero-band-eyebrow">Book · {category === 'laboratory' ? 'Laboratories' : 'Classrooms'}</p>
        <h2 className="hero-band-title">Book a <em>resource</em></h2>
        <p className="hero-band-lead">Choose a classroom or laboratory, then check the exact interval before reserving.</p>
        <div className="booking-hero-actions">
          <div className="booking-window-badge" role="status"><strong>{windowState.status}</strong><span> · {windowState.message}</span></div>
          <div className="booking-tabs" role="tablist" aria-label="Booking type"><button type="button" role="tab" aria-selected={mode === 'normal'} className={mode === 'normal' ? 'active' : ''} onClick={() => selectMode('normal')}>Normal</button><button type="button" role="tab" aria-selected={mode === 'priority'} className={mode === 'priority' ? 'active' : ''} onClick={() => selectMode('priority')}>Priority</button></div>
        </div>
      </div>
      <figure className="hero-band-visual">
        <img src="/images/studio.webp" alt="Illustration of a flexible learning studio with movable tables and tall windows" width="1200" height="675" decoding="async" />
      </figure>
    </div>
    <p className="booking-notice">Dates follow campus time ({timeZone}). The displayed target-day limit preserves the existing interface; the database makes the final policy decision.</p>
    <div className="booking-search">
      <label>Resource category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="classroom">Classrooms</option><option value="laboratory">Laboratories</option></select></label>
      <label>Booking day<input type="date" value={date} min={window.first} max={window.last} onChange={(event) => changeDate(event.target.value)} /></label>
      <div className="date-shortcuts"><button type="button" disabled={!dateInBookingWindow(window.today, window)} onClick={() => changeDate(window.today)}>Today</button><button type="button" disabled={!dateInBookingWindow(shiftCampusDate(window.today, 1), window)} onClick={() => changeDate(shiftCampusDate(window.today, 1))}>Tomorrow</button></div>
      <label>Interval type<select value={custom ? 'custom' : 'period'} onChange={(event) => setCustom(event.target.value === 'custom')}><option value="period">Academic periods</option><option value="custom">Custom time</option></select></label>
      {custom ? <><label>Start time<input type="time" step="1" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label><label>End time<input type="time" step="1" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label></> : <><label>Start period<select value={startIndex} onChange={(event) => { const next = Number(event.target.value); setStartIndex(next); if (next > endIndex) setEndIndex(next); }} disabled={!periods.length}>{periods.map((period, index) => <option value={index} key={period.id}>{period.display_name || `Period ${period.period_number}`} · {period.starts_at}–{period.ends_at}</option>)}</select></label><label>End period<select value={endIndex} onChange={(event) => setEndIndex(Number(event.target.value))} disabled={!periods.length}>{periods.map((period, index) => <option value={index} key={period.id}>{period.display_name || `Period ${period.period_number}`} · {period.starts_at}–{period.ends_at}</option>)}</select></label></>}
      <label>Building<select value={building} onChange={(event) => setBuilding(event.target.value)}><option value="all">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label><label>Minimum capacity<input type="number" min="0" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label><label>Equipment<select value={equipment} onChange={(event) => setEquipment(event.target.value)}><option value="all">Any equipment</option>{equipmentOptions.map((item) => <option key={item}>{item}</option>)}</select></label>
    </div>
    <p className="booking-notice">Selected: {date} · {start || 'start'}–{end || 'end'} ({timeZone}). Period ranges include any gaps between periods. Duration and opening-hour rules are checked by the database.</p>
    {preferredRoom && <p className="booking-notice">Room selected in search: {preferredRoom.code} · {preferredRoom.name}. Check the selected interval and reserve this room from the results below.</p>}
    {initialDate && date === initialDate && !eligibleDate && <p role="alert">The selected date {initialDate} is outside the current booking window. It has been preserved; choose an eligible date to continue.</p>}
    {initialDate && date !== initialDate && <p role="alert">The selected date has changed from {initialDate}; review the interval before reserving.</p>}
    {!eligibleDate && <p role="alert">This date is outside the currently supported booking window.</p>}
    {eligibleDate && !authorized && <p role="alert">Your account cannot use this booking mode.</p>}
    {eligibleDate && authorized && windowState.status !== 'OPEN' && <p className="window-closed">{windowState.message}</p>}
    {eligibleDate && authorized && windowState.status === 'OPEN' && (!validRange || interval.error) && <p role="alert">{!validRange ? 'Choose a valid period range.' : interval.error}</p>}
    {eligibleDate && authorized && windowState.status === 'OPEN' && !term && <p role="alert">An applicable academic term is required to establish availability.</p>}
    {eligibleDate && authorized && windowState.status === 'OPEN' && term && (!academicSchema.available || academicSchema.academicDataError) && <p role="alert">Academic data could not be loaded; availability is unknown.</p>}
    {canSearch && !selectedResult && <p role="status">Checking availability…</p>}
    {selectedResult?.error && <div className="availability-error" role="alert"><strong>Could not load room availability.</strong><span>{selectedResult.error}</span><button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
    {selectedResult?.rows && <div className="availability-list">{selectedResult.rows.length === 0 && <p>No resources match these filters.</p>}{selectedResult.rows.map(({ room, result: availability }) => <article className="availability-room" key={room.id}><div className="availability-room-main"><div><strong>{room.code} · {room.name}</strong><p>{room.building} · Floor {room.floor} · {room.capacity} seats</p><small>{(room.equipment || []).join(' · ') || 'No equipment listed'}</small></div></div><div className="availability-room-action"><span>Academic: {availability.academic.status} · {availability.academic.reason}<br />Operational: {availability.operational.status} · {availability.operational.reason}<br />Reservation: {availability.reservation.status} · {availability.reservation.reason}</span>{availability.contradictions.length > 0 && <span role="alert">Availability evidence disagree: {availability.contradictions.join(' ')}</span>}{availability.suitable && <button type="button" className="secondary-button" onClick={() => onReserve(room, selection)}>Reserve this room</button>}</div></article>)}</div>}
  </section>;
}
