import React, { useEffect, useRef, useState } from 'react';
import { campusDate, weekdayForDate } from '../domain/bookingWindow';
import { alternativePeriods, evaluatePlan, planningHandoff, validatePlan } from '../domain/planning';
import { loadTimetableEntries } from '../services/academicService';
import { PageHead } from './ui';
import './CampusAvailability.css';
import './PlanningWorkspace.css';

export default function PlanningWorkspace({ rooms, bookings, closures, academicData, academicSchema, timeZone, onReservationSearch, onReserve }) {
  const [form, setForm] = useState({ activity: '', category: 'classroom', date: campusDate(new Date(), timeZone), timeMode: 'period', startPeriod: '', endPeriod: '', start: '', end: '', count: '1', capacity: '', equipment: '', building: '', facultyId: '', sectionId: '' });
  const [state, setState] = useState({});
  const requestId = useRef(0);
  const timetableCache = useRef(new Map());
  useEffect(() => () => { requestId.current += 1; }, []);
  useEffect(() => { requestId.current += 1; timetableCache.current.clear(); setState({}); }, [rooms, bookings, closures, academicData, academicSchema, timeZone]);
  const update = (name, value) => { requestId.current += 1; setState({}); setForm((current) => ({ ...current, [name]: value, ...(['date', 'termId'].includes(name) ? { startPeriod: '', endPeriod: '', sectionId: '' } : {}) })); };
  const terms = academicData.terms || [];
  const termsForDate = terms.filter((item) => form.date >= item.starts_on && form.date <= item.ends_on);
  const term = termsForDate.length === 1 ? termsForDate[0] : termsForDate.find(item => item.id === form.termId);
  const periods = (academicData.periods || []).filter((item) => item.term_id === term?.id && item.is_active).slice().sort((a, b) => Number(a.period_number) - Number(b.period_number));
  const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))].sort();
  const equipmentOptions = [...new Set(rooms.flatMap((room) => Array.isArray(room.equipment) ? room.equipment : []))].sort();
  const sections = (academicData.sections || []).filter((item) => item.term_id === term?.id && item.is_active);

  async function evaluate(event) {
    event.preventDefault();
    const id = ++requestId.current;
    const validation = validatePlan(form, terms, academicData.periods || [], timeZone);
    if (!academicSchema.available || academicSchema.academicDataError || academicSchema.roomDataError) validation.errors.push('Campus reference data is unavailable; planning cannot establish availability.');
    if (validation.errors.length) { setState({ errors: validation.errors }); return; }
    setState({ loading: true });
    const day = weekdayForDate(form.date);
    const key = `${validation.term.id}:${day}`;
    if (!timetableCache.current.has(key)) timetableCache.current.set(key, loadTimetableEntries(validation.term.id, day));
    try {
      const schedule = await timetableCache.current.get(key);
      if (id !== requestId.current) return;
      if (schedule.error) { timetableCache.current.delete(key); setState({ errors: ['The timetable could not be loaded. Availability is unknown.'] }); return; }
      const candidates = [{ interval: validation.interval }, ...alternativePeriods(validation.termPeriods, validation.interval, form.date, timeZone)];
      const searches = await Promise.all(candidates.map(({ interval }) => Promise.resolve(onReservationSearch(interval.startsAt, interval.endsAt, { building: null, minCapacity: 0, equipment: null })).catch(() => ({ error: true }))));
      if (id !== requestId.current) return;
      const results = candidates.map((candidate, index) => ({ ...candidate, result: evaluatePlan({ request: form, term: validation.term, interval: candidate.interval, rooms, entries: schedule.data || [], completeness: academicData.completeness || [], reservations: bookings, closures, reservationRows: searches[index]?.data, reservationError: Boolean(searches[index]?.error) }) }));
      setState({ result: results[0].result, alternatives: results.slice(1).filter((item) => item.result.enough), interval: validation.interval, request: { ...form }, searchError: Boolean(searches[0]?.error) });
    } catch {
      timetableCache.current.delete(key);
      if (id === requestId.current) setState({ errors: ['Campus availability could not be loaded. Try again before making a decision.'] });
    }
  }
  // The handoff is offered only when the host workspace provides a booking continuation.
  // Read-only hosts (for example the HOD Workspace) use planning as an advisory-only tool.
  const canHandoff = typeof onReserve === 'function';
  const continueToBooking = (room, date, interval, periodRange) => { if (!canHandoff) return; const handoff = planningHandoff(room, date, interval, periodRange); onReserve(handoff.room, { ...handoff.selection, termId: term.id }); };
  return <section className="page-content planning-workspace">
    <PageHead
      title="Find options"
      meta={form.date}
      actions={<div className="planning-advisory"><strong>Planning is advisory</strong><span>No room is held or booked here. Availability is checked again when you book.</span></div>}
    />
    <form onSubmit={evaluate} className="planning-form">
      <section className="planning-section">
        <h3>Requirements</h3>
        <div className="planning-fields">
          <label>Date<input type="date" required value={form.date} onChange={(e) => update('date', e.target.value)} /></label>
          {termsForDate.length > 1 && <label>Academic term<select required value={term?.id || ''} onChange={e => update('termId', e.target.value)}>
            <option value="">Choose term for period times</option>
            {termsForDate.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
          <label>Time selection<select value={form.timeMode} onChange={(e) => update('timeMode', e.target.value)}><option value="period">Academic period range</option><option value="custom">Custom interval</option></select></label>
          {form.timeMode === 'period' ? <><label>Start period<select required value={form.startPeriod} onChange={(e) => update('startPeriod', e.target.value)}><option value="">Choose start</option>{periods.map((period) => <option key={period.id} value={period.period_number}>{period.display_name} · {String(period.starts_at || '').slice(0, 5)}–{String(period.ends_at || '').slice(0, 5)}</option>)}</select></label><label>End period<select required value={form.endPeriod} onChange={(e) => update('endPeriod', e.target.value)}><option value="">Choose end</option>{periods.map((period) => <option key={period.id} value={period.period_number}>{period.display_name} · {String(period.starts_at || '').slice(0, 5)}–{String(period.ends_at || '').slice(0, 5)}</option>)}</select></label></> : <><label>Start time<input type="time" step="1" required value={form.start} onChange={(e) => update('start', e.target.value)} /></label><label>End time<input type="time" step="1" required value={form.end} onChange={(e) => update('end', e.target.value)} /></label></>}
          <label>Number of rooms<input type="number" min="1" max="50" required value={form.count} onChange={(e) => update('count', e.target.value)} /></label>
          <label>Space type<select value={form.category} onChange={(e) => update('category', e.target.value)}><option value="classroom">Classroom</option><option value="laboratory">Laboratory</option><option value="seminar_hall">Seminar hall</option></select></label>
          <label>Minimum capacity per room<input type="number" min="0" value={form.capacity} onChange={(e) => update('capacity', e.target.value)} placeholder="Any capacity" /></label>
        </div>
      </section>
      <section className="planning-section">
        <h3>Preferences</h3>
        <div className="planning-fields">
          <label>Activity<input value={form.activity} maxLength="120" onChange={(e) => update('activity', e.target.value)} placeholder="Optional · e.g. Department workshop" /></label>
          <label>Equipment<select value={form.equipment} onChange={(e) => update('equipment', e.target.value)}><option value="">Any equipment</option>{equipmentOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label>Preferred building<select value={form.building} onChange={(e) => update('building', e.target.value)}><option value="">Any building</option>{buildings.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        </div>
      </section>
      <div className="planning-pair">
        <section className="planning-section">
          <h3>Faculty</h3>
          <div className="planning-fields">
            <label>Faculty<select value={form.facultyId} onChange={(e) => update('facultyId', e.target.value)}><option value="">Any</option>{(academicData.facultyProfiles || []).map((item) => <option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>
          </div>
        </section>
        <section className="planning-section">
          <h3>Section</h3>
          <div className="planning-fields">
            <label>Section<select value={form.sectionId} onChange={(e) => update('sectionId', e.target.value)}><option value="">Any</option>{sections.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          </div>
        </section>
      </div>
      <div className="planning-form-footer"><button className="primary-button" disabled={state.loading}>{state.loading ? 'Checking availability…' : 'Find options'}</button></div>
    </form>
    {state.errors && <div className="availability-empty" role="alert">{state.errors.map((error) => <p key={error}>{error}</p>)}</div>}
    {state.loading && <p role="status">Checking availability…</p>}
    {state.result && <section className="planning-results" aria-live="polite"><div className="planning-section-heading"><div><h3>{state.result.enough ? 'Suitable options' : 'Not enough confirmed options'}</h3><p>{state.result.suitable.length} of {state.request.count} requested rooms meet the selected criteria for {state.interval.start.slice(0, 5)}–{state.interval.end.slice(0, 5)}.</p></div></div>
      {state.searchError && <p role="alert">Reservation search failed. Reservation availability is unknown.</p>}
      <div className="planning-participants">{[['Faculty', state.result.faculty], ['Section', state.result.section]].filter(([, value]) => value).map(([label, value]) => <div key={label}><strong>{label}: {value.status}</strong><span>{value.reason}</span></div>)}</div>
      <p className="planning-note">Academic availability is not physical presence. Only a confirmed booking reserves a room.</p>
      {!state.result.rows.length && <div className="availability-empty">No rooms in this category were found in the available inventory.</div>}
      <div className="availability-list">{state.result.rows.map(({ room, availability, reasons, suitable }) => <article className="availability-room planning-room" key={room.id}><div className="availability-room-main"><div><strong>{room.code} · {room.name}</strong><p>{room.building || 'Building not recorded'} · {room.capacity ?? 'Unknown'} seats</p><small>{(room.equipment || []).join(' · ') || 'No equipment listed'}</small></div></div><div className="planning-evidence"><strong>{suitable ? 'Suitable for this request' : 'Not established as suitable'}</strong>{reasons.map((reason) => <span key={reason}>{reason}</span>)}<span>Academic: {availability.academic.status} — {availability.academic.reason}</span><span>Operational: {availability.operational.status} — {availability.operational.reason}</span><span>Reservation: {availability.reservation.status} — {availability.reservation.reason}</span>{availability.contradictions.map((reason) => <span role="alert" key={reason}>{reason}</span>)}{suitable && canHandoff && <button type="button" className="secondary-button" onClick={() => continueToBooking(room, state.request.date, state.interval, state.request.timeMode === 'period' ? { startPeriodNumber: Number(state.request.startPeriod), endPeriodNumber: Number(state.request.endPeriod) } : null)}>Continue to booking</button>}</div></article>)}</div>
      {(state.result.outsideBuilding.length > 0 || state.alternatives.length > 0) && <div className="planning-alternatives"><h3>Alternatives to consider</h3>{state.result.outsideBuilding.length > 0 && <p>Other buildings: {state.result.outsideBuilding.map(({ room }) => `${room.code} (${room.building || 'building not recorded'})`).join(', ')}. Clear the preferred building to include them.</p>}{state.alternatives.map(({ period, interval, result }) => <div className="planning-alternative" key={period.id}><div><strong>{period.display_name} · {interval.start.slice(0, 5)}–{interval.end.slice(0, 5)}</strong><p>{result.suitable.length} rooms meet all selected constraints at this interval.</p></div>{canHandoff && <button type="button" className="secondary-button" onClick={() => continueToBooking(result.suitable[0].room, state.request.date, interval, { startPeriodNumber: Number(period.period_number), endPeriodNumber: Number(period.period_number) })}>Continue with {result.suitable[0].room.code}</button>}</div>)}</div>}
      {!state.result.enough && !state.result.outsideBuilding.length && !state.alternatives.length && <p className="planning-note">No verified alternative was found among the checked same-duration academic periods. Try adjusting the requirements or date.</p>}
    </section>}
  </section>;
}
