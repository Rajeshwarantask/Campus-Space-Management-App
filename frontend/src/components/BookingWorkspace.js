import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { bookingInterval, bookingWindow, campusDate, dateInBookingWindow, shiftCampusDate } from '../domain/bookingWindow';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { resourceAvailability } from '../domain/availability';
import { loadTimetableEntries } from '../services/academicService';
import { PageHead } from './ui';
import { isBookableResourceCategory, roomCategoryPlural } from '../domain/resourceCategories';

const shortTime = (value) => String(value || '').slice(0, 5);
const weekdayOfDate = (date) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
const nextOperatingDate = (date, operatingDays) => {
  let candidate = date;
  for (let index = 0; index < 8; index += 1) {
    if (operatingDays.includes(weekdayOfDate(candidate))) return candidate;
    candidate = shiftCampusDate(candidate, 1);
  }
  return date;
};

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
  const [capacity, setCapacity] = useState('');
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const request = useRef(0);
  const timetableCache = useRef({ key: '', promise: null });
  const terms = (academicData.terms || []).filter((term) => date >= term.starts_on && date <= term.ends_on);
  const term = terms.length === 1 ? terms[0] : null;
  const periods = (academicData.periods || []).filter((period) => period.term_id === term?.id && period.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number));
  const start = periods[startIndex]?.starts_at || '';
  const end = periods[endIndex]?.ends_at || '';
  const validRange = startIndex <= endIndex && Boolean(periods[startIndex] && periods[endIndex]);
  const interval = bookingInterval(date, start, end, timeZone, now);
  const eligibleDate = dateInBookingWindow(date, window);
  const operatingDate = operatingDays.includes(weekdayOfDate(date));
  const authorized = role !== 'blocked';
  const canSearch = eligibleDate && operatingDate && authorized && validRange && !interval.error && term && academicSchema.available && !academicSchema.academicDataError;
  const searchKey = JSON.stringify([date, start, end, category, building, floor, capacity, mode, term?.id, canSearch, retry]);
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
      ? searchAvailability({ startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(), minCapacity: Number(capacity) || 0, equipment: '', building, mode, category })
      : supabase.rpc('search_room_availability', { p_starts_at: interval.startsAt.toISOString(), p_ends_at: interval.endsAt.toISOString(), p_min_capacity: Number(capacity) || 0, p_required_equipment: [], p_building: building === 'all' ? null : building, p_booking_type: mode });
    Promise.all([reservation, timetableCache.current.promise]).then(([reservationResult, timetableResult]) => {
      if (request.current !== requestId) return;
      if (reservationResult.error || timetableResult.error) {
        const reasonMessages = { past_interval: 'Choose a future period.', outside_horizon: 'Choose a date within the booking horizon.', invalid_duration: 'Choose a duration within the configured booking limits.', outside_academic_hours: 'Choose periods inside the campus academic day.', invalid_window: 'Choose a valid period range.' };
        setResult({ key: searchKey, error: reasonMessages[reservationResult.error?.message] || 'Reservation or timetable data could not be loaded.' });
        return;
      }
      const byRoom = new Map((reservationResult.data || []).map((item) => [item.room_id, item]));
      const matching = rooms.filter((room) => room.category === category && (building === 'all' || room.building === building) && (floor === 'all' || Number(room.floor) === Number(floor)) && Number(room.capacity || 0) >= (Number(capacity) || 0)).sort((a, b) => Number(b.id === preferredRoom?.id) - Number(a.id === preferredRoom?.id));
      const rows = matching.map((room) => ({ room, result: resourceAvailability({ room, start, end, entries: timetableResult.data || [], completeness: academicData.completeness || [], termId: term.id, reservationResult: byRoom.get(room.id), reservations: bookings, startsAt: interval.startsAt.toISOString(), endsAt: interval.endsAt.toISOString(), closures }) }));
      setResult({ key: searchKey, rows });
    }).catch(() => { if (request.current === requestId) setResult({ key: searchKey, error: 'Reservation or timetable data could not be loaded.' }); });
    return () => { request.current += 1; };
    // The key represents the selected interval and filters; reference-data changes also require reevaluation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, academicData, academicSchema, rooms, bookings, closures]);

  const changeDate = (value) => { setDate(value); setStartIndex(0); setEndIndex(0); };
  const selection = { date, start, end, startPeriod: startIndex, startPeriodNumber: periods[startIndex]?.period_number, endPeriodNumber: periods[endIndex]?.period_number, duration: endIndex - startIndex + 1, mode };
  return <section className="page-content">
    <PageHead title={roomCategoryPlural(category)} />
    <form className="booking-search" onSubmit={(event) => { event.preventDefault(); setRetry((value) => value + 1); }}>
      <label>Booking date<input type="date" value={date} min={window.first} max={window.last} onChange={(event) => changeDate(event.target.value)} /></label>
      <label>Block<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor('all'); }}><option value="all">All blocks</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="all">All floors</option>{floors.map((item) => <option key={item} value={item}>Floor {item}</option>)}</select></label>
      <label>Start period<select value={startIndex} onChange={(event) => { const next = Number(event.target.value); setStartIndex(next); if (next > endIndex) setEndIndex(next); }} disabled={!periods.length}>{periods.map((period, index) => <option value={index} key={period.id}>{period.display_name || `Period ${period.period_number}`} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</option>)}</select></label>
      <label>End period<select value={endIndex} onChange={(event) => { const next = Number(event.target.value); setEndIndex(next < startIndex ? startIndex : next); }} disabled={!periods.length}>{periods.map((period, index) => <option value={index} key={period.id}>{period.display_name || `Period ${period.period_number}`} · {shortTime(period.starts_at)}–{shortTime(period.ends_at)}</option>)}</select></label>
      <label>Minimum capacity<input type="number" min="0" value={capacity} onChange={(event) => setCapacity(event.target.value)} /></label>
      <button className="primary-button" type="submit">Find rooms</button>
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
    {selectedResult?.rows && <div className="availability-list">{selectedResult.rows.length === 0 && <p>No resources match these filters.</p>}{selectedResult.rows.map(({ room, result: availability }) => <article className="availability-room" key={room.id}><div className="availability-room-main"><div><strong>{room.code} · {room.name}</strong><p>{room.building} · Floor {room.floor} · {room.capacity} seats</p><small>{(room.equipment || []).join(' · ') || 'No equipment listed'}</small></div></div><div className="availability-room-action"><span>Academic: {availability.academic.status} · {availability.academic.reason}<br />Operational: {availability.operational.status} · {availability.operational.reason}<br />Reservation: {availability.reservation.status} · {availability.reservation.reason}</span>{availability.contradictions.length > 0 && <span role="alert">Availability evidence disagree: {availability.contradictions.join(' ')}</span>}{availability.suitable && <button type="button" className="secondary-button" onClick={() => onReserve(room, selection)}>Reserve this room</button>}</div></article>)}</div>}
  </section>;
}
