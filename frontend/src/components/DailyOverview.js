import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { campusDate } from '../domain/bookingWindow';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { personDayTimetable } from '../domain/teacherWorkspace';
import useTermTimetable from '../hooks/useTermTimetable';
import { readPersonalItem } from './PersonalTools';

export function dailyCounts({ academic, student, identities, term, entries, date, timeZone, rooms, bookings, userId, bookingsReady }) {
  const days = identities.map(identity => personDayTimetable({
    identity, kind: student ? 'section' : 'faculty', date, term, entries,
    periods: academic.periods, completeness: academic.completeness,
  }));
  if (!days[0]?.rows.length) return null;
  const reserved = student ? [] : bookings.filter(b => b.user_id === userId &&
    ['confirmed', 'checked_in'].includes(b.status) && campusDate(new Date(b.starts_at), timeZone) <= date &&
    campusDate(new Date(Date.parse(b.ends_at) - 1), timeZone) >= date);
  let classes = 0, free = 0, labs = 0;
  let incomplete = false;
  days[0].rows.forEach(({ period }, index) => {
    const rows = days.map(day => day.rows[index]);
    if (rows.some(row => row.status === 'teaching')) {
      classes++;
      if (rows.some(row => row.assignments.some(entry =>
        rooms.some(room => room.id === entry.room_id && room.category === 'laboratory')))) labs++;
    } else if (rows.every(row => row.status === 'free')) {
      if (!reserved.some(b => Date.parse(b.starts_at) < campusLocalToUtc(date, period.ends_at, timeZone)
        && Date.parse(b.ends_at) > campusLocalToUtc(date, period.starts_at, timeZone))) free++;
    } else incomplete = true;
  });
  return {
    [student ? 'Class periods' : 'Teaching periods']: classes,
    'Free periods': incomplete || (!student && !bookingsReady) ? '—' : free,
    ...(student ? { 'Lab periods': labs } : { 'Room bookings': bookingsReady ? reserved.length : '—' }),
  };
}

export default function DailyOverview(props) {
  const { academic, student, userId, facultyId, timeZone } = props;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const date = campusDate(now, timeZone);
  const term = academic.terms?.find(t => t.status === 'active' && t.starts_on <= date && date <= t.ends_on);
  // App scopes sections to the signed-in student's active enrolments.
  const identities = student ? (academic.sections || []).filter(s => academic.studentProfile?.id === userId && s.term_id === term?.id).map(s => s.id)
    : [facultyId].filter(Boolean);
  const { entries, status, retry } = useTermTimetable(term?.id, { disabled: !identities.length || !term });
  if (!identities.length || !term) return null;
  const counts = status === 'ready' && dailyCounts({ ...props, term, entries, date, identities });
  return <section className="availability-summary" aria-label="Today's schedule">
    <p className="eyebrow">Today · {now.toLocaleDateString('en', { weekday: 'long', timeZone })}</p>
    {counts ? <div className="metric-grid">{Object.entries(counts).map(([label, value]) =>
      <div className="metric-card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      : status === 'error' ? <button className="text-button" onClick={retry}>Retry schedule</button>
        : <p>{status === 'ready' ? 'Schedule unavailable' : 'Loading schedule…'}</p>}
  </section>;
}

const rank = { Important: 0, Medium: 1, Normal: 2 };
export function highlights(rows) {
  return rows.filter(row => row.kind === 'note' || (row.kind === 'reminder' && !row.done))
    .map(readPersonalItem).sort((a, b) => rank[a.priority] - rank[b.priority]
      || (Date.parse(a.due_at) || Infinity) - (Date.parse(b.due_at) || Infinity)
      || Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, 3);
}

export function PersonalPreview({ userId, open }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = await supabase.from('personal_items').select('*')
          .eq('owner_id', userId).in('kind', ['note', 'reminder']);
        if (error) throw error;
        if (active) setItems(highlights(data));
      } catch {
        if (active) setItems(false);
      }
    }
    load();
    return () => { active = false; };
  }, [userId]);
  return <section className="personal-card personal-preview">
    <h2>Notes &amp; reminders</h2>
    {items?.length ? items.map(item => <button key={item.id} onClick={() => open(item.kind)}>
      <small className="priority-label" data-level={item.priority}>{item.priority}</small>
      <span>{item.body}</span>
      <small>{item.kind === 'note' ? 'Note' : 'Reminder'}{item.due_at && ' · ' + new Date(item.due_at).toLocaleDateString()}</small>
    </button>) : <small>{items === false ? 'Preview unavailable' : items ? 'Nothing pending' : 'Loading…'}</small>}
  </section>;
}
