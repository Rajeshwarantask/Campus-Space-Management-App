import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { campusDate, shiftCampusDate, weekdayForDate } from '../domain/bookingWindow';
import { campusLocalToUtc } from '../domain/roomAvailability';
import { personDayTimetable } from '../domain/teacherWorkspace';
import useTermTimetable from '../hooks/useTermTimetable';
import { readPersonalItem } from './PersonalTools';

function ownBookings({ bookings, userId, timeZone }, start, end) {
  return bookings.filter(b => b.user_id === userId && ['confirmed', 'checked_in'].includes(b.status)
    && campusDate(new Date(b.starts_at), timeZone) <= end
    && campusDate(new Date(Date.parse(b.ends_at) - 1), timeZone) >= start);
}

function meetingsInRange(meetings, start, end, timeZone) {
  return (meetings || []).filter(m => campusDate(new Date(m.starts_at), timeZone) <= end &&
    campusDate(new Date(Date.parse(m.ends_at) - 1), timeZone) >= start);
}

export function dailyCounts({ academic, student, identities, term, entries, date, timeZone, rooms, bookings, userId, bookingsReady, meetings }) {
  const days = identities.map(identity => personDayTimetable({
    identity, kind: student ? 'section' : 'faculty', date, term, entries,
    periods: academic.periods, completeness: academic.completeness,
  }));
  if (!days[0]?.rows.length) return null;
  const scheduled = meetingsInRange(meetings, date, date, timeZone);
  const reserved = student ? scheduled : scheduled.concat(ownBookings({ bookings, userId, timeZone }, date, date));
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
    [student ? 'Active periods' : 'Handling']: classes,
    'Free periods': incomplete || !meetings || (!student && !bookingsReady) ? '—' : free,
    ...(student ? { 'Lab periods': labs, 'Theory periods': classes - labs } : { Meetings: meetings ? scheduled.length : '—', 'Lab periods': labs }),
  };
}

export function scheduleCounts(options, weekly) {
  const { date, term, entries, identities, operatingDays = [1, 2, 3, 4, 5] } = options;
  const monday = shiftCampusDate(date, 1 - weekdayForDate(date));
  const dates = weekly ? Array.from({ length: 7 }, (_, i) => shiftCampusDate(monday, i)) : [date];
  const totals = options.student ? { 'Active periods': 0, 'Free periods': 0, 'Lab periods': 0, 'Theory periods': 0 }
    : { Handling: 0, 'Free periods': 0, Meetings: 0, 'Lab periods': 0 };
  if (!options.student) {
    // Count each booking once, including meetings outside teaching days.
    const start = dates[0] < term.starts_on ? term.starts_on : dates[0];
    const last = dates[dates.length - 1];
    const end = last > term.ends_on ? term.ends_on : last;
    totals.Meetings = options.meetings ? meetingsInRange(options.meetings, start, end, options.timeZone).length : '—';
  }
  for (const day of dates) {
    if (day < term.starts_on || day > term.ends_on) continue;
    const weekday = weekdayForDate(day);
    // Include scheduled classes even outside normal campus hours.
    if (!operatingDays.includes(weekday) && !entries.some(entry => entry.term_id === term.id &&
      entry.is_active !== false && Number(entry.day_of_week) === weekday && identities.includes(options.student ? entry.section_id : entry.faculty_id))) continue;
    const counts = dailyCounts({ ...options, date: day });
    if (!counts) return null;
    for (const key of Object.keys(totals)) {
      if (key === 'Meetings') continue;
      totals[key] = totals[key] === '—' || counts[key] === '—' ? '—' : totals[key] + counts[key];
    }
  }
  return totals;
}

export default function DailyOverview(props) {
  const { academic, student, userId, facultyId, timeZone } = props;
  const [weekly, setWeekly] = useState(false);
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
  const options = { ...props, term, entries, date, identities };
  const counts = status === 'ready' && scheduleCounts(options, weekly);
  return <section className="schedule-counts" aria-label={weekly ? 'This week’s schedule' : "Today's schedule"}>
    <div className="period-range" role="group" aria-label="Schedule range">
      {['Daily', 'Weekly'].map((label, index) => <button key={label} type="button"
        aria-pressed={weekly === Boolean(index)} onClick={() => setWeekly(Boolean(index))}>{label}</button>)}
    </div>
    {counts ? <div className="metric-grid">{Object.entries(counts).map(([label, value], index) =>
      <div className="metric-card" data-tone={index + 1} key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      : status === 'error' ? <button className="text-button" onClick={retry}>Retry schedule</button>
        : <p>{status === 'ready' ? 'Schedule unavailable' : 'Loading schedule…'}</p>}
  </section>;
}

const rank = { Important: 0, Medium: 1, Normal: 2 };
export function highlights(rows) {
  return rows.filter(row => row.kind === 'note' || (row.kind === 'reminder' && !row.done))
    .map(readPersonalItem).sort((a, b) => rank[a.priority] - rank[b.priority]
      || (Date.parse(a.due_at) || Infinity) - (Date.parse(b.due_at) || Infinity)
      || Date.parse(b.created_at) - Date.parse(a.created_at));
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
  return <div className="overview-lists">
    {['reminder', 'note'].map(kind => {
      const title = kind === 'note' ? 'Notes' : 'Reminders';
      const rows = items ? items.filter(item => item.kind === kind) : [];
      return <section key={kind} className="personal-card personal-preview" aria-label={title}>
        <h2>{title}</h2>
        <div className="preview-scroll">
          {rows.length ? rows.map(item => {
            const stamp = item.due_at || item.starts_at || item.created_at;
            return <button key={item.id} onClick={() => open(kind)}>
              <span title={item.body}>{item.body}</span>
              <small className="priority-label" data-level={item.priority}>{item.priority}</small>
              {stamp && <small>{new Date(stamp).toLocaleDateString()}</small>}
            </button>;
          }) : <small>{items === false ? 'Preview unavailable' : items ? 'No ' + title.toLowerCase() : 'Loading…'}</small>}
        </div>
      </section>;
    })}
  </div>;
}
