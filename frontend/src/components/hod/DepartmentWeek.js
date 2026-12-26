import React, { useEffect, useState } from 'react';
import { shiftCampusDate, weekdayForDate } from '../../domain/bookingWindow';
import { academicAvailability, createAvailabilityIndex } from '../../domain/availability';
import { filterSearchRooms } from '../../domain/resourceSearch';
import { shortTime } from '../shared/format';

const states = ['available', 'occupied', 'closed', 'protected', 'unknown'];
const count = (rows, status) => rows.filter(row => row.status === status).length;

export default function DepartmentWeek({ load, scope, rooms, today, timeZone, term, eventsOnly, entries, ready, academicData }) {
  const [start, setStart] = useState(today);
  const [filters, setFilters] = useState({ building: '', floor: '', category: 'all' });
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [order, setOrder] = useState('start');
  const [selection, setSelection] = useState('');
  const key = [scope.departmentId, start, revision].join('/');
  const data = result?.key === key ? result : null;
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const { data, error } = await load(start);
        if (error || data?.department !== scope.departmentId || !Array.isArray(data.slots) || !Array.isArray(data.events)) throw Error();
        if (active) setResult({ ...data, key });
      } catch {
        if (active) setResult({ error: true, key });
      }
    }
    refresh();
    return () => { active = false; };
  }, [key, start, load, scope.departmentId]);

  const inventory = rooms.filter(room => scope.members.roomIds?.includes(room.id));
  const visible = filterSearchRooms(inventory, { ...filters, includeInactive: true });
  const byId = new Map(visible.map(room => [room.id, room]));
  const slots = (data?.slots || []).filter(slot => slot.term === term?.id && byId.has(slot.room));
  const groups = new Map();
  for (const slot of slots) {
    const id = slot.day + '/' + slot.period;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(slot);
  }
  const ordered = [...groups].sort(([, [a]], [, [b]]) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  const chosen = groups.get(selection) || ordered[0]?.[1];
  const slot = chosen?.[0];
  const index = slot && ready && createAvailabilityIndex({ entries: entries.filter(entry =>
    entry.term_id === term.id && Number(entry.day_of_week) === (weekdayForDate(slot.day) || 7)) });
  const faculty = index && scope.members.facultyIds?.map(id => {
    const result = academicAvailability({ index, termId: term.id, kind: 'faculty', identity: id,
      start: slot.start, end: slot.end, completeness: academicData.completeness });
    const name = academicData.facultyProfiles?.find(person => person.id === id)?.display_name;
    return { id, name, ...result };
  });
  const events = [...(data?.events || [])].sort((a, b) => order === 'start'
    ? Date.parse(a.start) - Date.parse(b.start) : Date.parse(b.created) - Date.parse(a.created));
  const format = value => new Date(value).toLocaleString(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' });
  return <section className="hod-card weekly-report">
    <h3>{eventsOnly ? 'Department meetings and events' : 'Seven-day room use'}</h3>
    <div className="hod-context">
      <label>Week starting<input type="date" value={start} onChange={event => event.target.value && setStart(event.target.value)} /></label>
      <button className="secondary-button" onClick={() => setStart(shiftCampusDate(start, -7))}>Previous week</button>
      <button className="secondary-button" onClick={() => setStart(shiftCampusDate(start, 7))}>Next week</button>
      <button className="secondary-button" onClick={() => setRevision(revision + 1)}>Refresh report</button>
    </div>
    {!data ? <p role="status">Loading department report…</p> : data.error
      ? <p role="alert">Department report unavailable. Check access and retry.</p>
      : eventsOnly ? <>
        <p>Confirmed and checked-in bookings by department staff · {timeZone}</p>
        <label>Sort events<select value={order} onChange={event => setOrder(event.target.value)}>
          <option value="start">Scheduled time</option><option value="created">Recently created</option>
        </select></label>
        {!events.length && <p>No confirmed department events for this week.</p>}
        {events.map(event => <article className="personal-item" key={event.id}>
          <strong>{event.title} · {event.room}</strong>
          <p>{format(event.start)} – {format(event.end)}</p><p>{event.purpose}</p>
          {event.created && <small>Created {format(event.created)}</small>}
        </article>)}
      </> : <>
        <p>Assigned rooms only · Scheduled use by period, including confirmed bookings. Counts are room-periods.</p>
        <div className="hod-context">
          {['building', 'floor', 'category'].map(field => <label key={field}>
            {{ building: 'Block', floor: 'Floor', category: 'Room type' }[field]}
            <select value={filters[field]} onChange={event => setFilters({ ...filters, [field]: event.target.value })}>
              <option value={field === 'category' ? 'all' : ''}>All</option>
              {[...new Set(inventory.map(room => room[field]).filter(value => value != null))].map(value =>
                <option key={value} value={value}>{String(value).replaceAll('_', ' ')}</option>)}
            </select></label>)}
        </div>
        {!inventory.length ? <p>Department room assignments unavailable.</p> : !slot
          ? <p>No periods match this term, week and inventory.</p>
          : <>
            <p>{visible.length} spaces · {count(slots, 'occupied')} occupied of {slots.length} room-periods · {count(slots, 'unknown')} unknown</p>
            <div className="week-scroll"><table><thead><tr><th>Day · Period</th>{states.map(state => <th key={state}>{state}</th>)}</tr></thead>
              <tbody>{ordered.map(([id, rows]) => <tr key={id}>
                <td><button className="text-button" aria-pressed={rows === chosen} onClick={() => setSelection(id)}>
                  {rows[0].day} · P{rows[0].period}</button></td>
                {states.map(state => <td key={state}>{count(rows, state)}</td>)}
              </tr>)}</tbody></table></div>
            <h4>{slot.day} · Period {slot.period} · {shortTime(slot.start)}–{shortTime(slot.end)}</h4>
            {states.map(state => count(chosen, state) > 0 && <p key={state}>{state} · {chosen.filter(row => row.status === state).map(row => byId.get(row.room).code).join(', ')}</p>)}
            {!faculty ? <p>Department faculty coverage unavailable.</p> : <details>
              <summary>Faculty · {count(faculty, 'free')} free · {count(faculty, 'occupied')} teaching · {count(faculty, 'unknown')} unknown</summary>
              {faculty.map(person => <p key={person.id}>{person.name} · {person.status} · {person.assignments.map(entry =>
                rooms.find(room => room.id === entry.room_id)?.code || 'Location unknown').join(', ') || 'Location unknown'}</p>)}
            </details>}
          </>}
      </>}
  </section>;
}
