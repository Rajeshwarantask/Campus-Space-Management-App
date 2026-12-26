import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, Building2, CalendarClock, ChevronDown, ShieldAlert } from 'lucide-react';
import { campusDate, weekdayForDate } from '../domain/bookingWindow';
import { resolveSearchInterval } from '../domain/resourceSearch';
import { monitorSnapshot } from '../domain/monitor';
import { PageHead } from './ui';

import './Monitor.css';

export default function Monitor({ analytics, embedded = false, rooms, bookings, closures, academicData, academicSchema, timetableSelection, timetableLoading, entries, bookingsLoading, bookingsError, closuresError, timeZone, onScheduleQuery, onNavigate }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(timer); }, []);
  const date = campusDate(now, timeZone);
  const terms = academicData.terms || [];
  const term = terms.find(item => item.status === 'active') || terms[0];
  const start = '00:00:00';
  const end = '24:00:00';
  const interval = resolveSearchInterval(date, start, end, timeZone);
  const inTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const matching = timetableSelection?.termId === term?.id && Number(timetableSelection?.dayOfWeek) === weekdayForDate(date);
  const academicReady = Boolean(academicSchema.available && !academicSchema.academicDataError && !academicSchema.timetableError && !timetableLoading && matching && interval);

  const snapshot = useMemo(() => monitorSnapshot({ rooms, entries: matching ? entries : [], bookings, closures, completeness: academicData.completeness, termId: term?.id, start, end, startsAt: interval?.startsAt, endsAt: interval?.endsAt, reservationStatus: 'all', academicReady, dateInTerm: inTerm, bookingsReady: !bookingsLoading && !bookingsError, closuresReady: !closuresError && !bookingsLoading, now }), [rooms, entries, bookings, closures, academicData.completeness, term?.id, start, end, interval?.startsAt, interval?.endsAt, academicReady, inTerm, bookingsLoading, bookingsError, closuresError, matching, now]);
  const scope = (academicData.completeness || []).find((item) => item.term_id === term?.id && item.scope_type === 'institution');
  const sectionScopes = (academicData.sections || []).filter((item) => item.term_id === term?.id && item.is_active).map((section) => ({ section, status: (academicData.completeness || []).find((item) => item.term_id === term?.id && item.scope_type === 'section' && item.section_id === section.id)?.status || 'not configured' }));
  const sectionCounts = sectionScopes.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});

  const loadSelection = (nextTerm, nextDate) => { if (nextTerm && nextDate) onScheduleQuery(nextTerm, weekdayForDate(nextDate)); };
  const roomError = academicSchema.roomDataError;
  return <section className="page-content monitor-page">
    {embedded && <PageHead title={analytics ? 'Analytics' : 'Campus overview'} actions={<button className="text-button" type="button" onClick={() => onNavigate(analytics ? 'overview' : 'analytics')}>{analytics ? 'Campus overview' : 'Analytics'}</button>} />}
    <div className="stat-strip">
      <article className="stat-tile stat-tile--lavender">
        <div className="stat-tile-top"><span className="stat-icon"><Building2 size={17} aria-hidden="true" /></span></div>
        <span className={roomError || bookingsLoading ? 'stat-value stat-value--muted' : 'stat-value'}>{roomError || bookingsLoading ? '—' : snapshot.inventory.active}</span>
        <span className="stat-label">Active rooms</span>
      </article>
      <article className="stat-tile stat-tile--sage">
        <div className="stat-tile-top"><span className="stat-icon"><CalendarClock size={17} aria-hidden="true" /></span></div>
        <span className={snapshot.academic && !roomError ? 'stat-value' : 'stat-value stat-value--muted'}>{snapshot.academic && !roomError ? snapshot.academic.assignments : '—'}</span>
        <span className="stat-label">Scheduled assignments</span>
      </article>
      <article className="stat-tile stat-tile--powder">
        <div className="stat-tile-top"><span className="stat-icon"><BookmarkCheck size={17} aria-hidden="true" /></span></div>
        <span className={snapshot.reservations && !roomError ? 'stat-value' : 'stat-value stat-value--muted'}>{snapshot.reservations && !roomError ? snapshot.reservations.total : '—'}</span>
        <span className="stat-label">Reservations</span>
      </article>
      <article className="stat-tile stat-tile--butter">
        <div className="stat-tile-top"><span className="stat-icon"><ShieldAlert size={17} aria-hidden="true" /></span></div>
        <span className={roomError || snapshot.closures == null ? 'stat-value stat-value--muted' : 'stat-value'}>{roomError || snapshot.closures == null ? '—' : snapshot.closures}</span>
        <span className="stat-label">Closures</span>
      </article>
    </div>

    {(!matching && term && !timetableLoading) && <div className="monitor-alert" role="status">The selected timetable has not been loaded. <button onClick={() => loadSelection(term.id, date)}>Load timetable</button></div>}
    {(academicSchema.error || academicSchema.timetableError || academicSchema.academicDataError || roomError || bookingsError || closuresError) && <div className="monitor-alert" role="alert">Some sources could not be loaded; affected metrics show —. {academicSchema.timetableError || academicSchema.error || bookingsError || closuresError || roomError}</div>}
    {!inTerm && <div className="monitor-alert">This date is outside the selected term. Academic status is unknown.</div>}
    {timetableLoading && <div className="monitor-alert" role="status">Loading timetable…</div>}
    <div className="monitor-grid overview-bento">
      <Panel title="Campus resources" action={() => onNavigate('rooms')} actionLabel="Search resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active rooms'], [snapshot.inventory.classrooms, 'Classrooms'], [snapshot.inventory.labs, 'Laboratories'], [snapshot.inventory.seminarHalls, 'Seminar halls'], [snapshot.inventory.other, 'Other'], [snapshot.inventory.unclassified, 'Unclassified']]} />}</Panel>
      <Panel title="Scheduled assignments" action={() => onNavigate('timetable', { termId: term?.id, dayOfWeek: weekdayForDate(date) })} actionLabel="Open timetable">{snapshot.academic && !roomError ? <><Metrics items={[[snapshot.academic.assignments, 'Assignments'], [snapshot.academic.rooms, 'Rooms'], [snapshot.academic.faculty, 'Faculty'], [snapshot.academic.sections, 'Sections'], [snapshot.academic.unknown, 'Unknown status']]} />{snapshot.academic.assignments === 0 ? <p className="monitor-coverage-note">No classes are scheduled on {date}.</p> : null}</> : <Unavailable loading={timetableLoading} />}</Panel>
      <Panel title="Reservation activity" action={() => onNavigate('bookings')} actionLabel="My bookings">{snapshot.reservations && !roomError ? <><Metrics items={[[snapshot.reservations.total, 'In window'], [snapshot.reservations.current, 'Active now'], [snapshot.reservations.upcoming, 'Upcoming']]} /><div className="monitor-statuses">{Object.entries(snapshot.reservations.statuses).map(([key, count]) => <span key={key}>{key.replaceAll('_', ' ')} <strong>{count}</strong></span>)}</div></> : <Unavailable loading={bookingsLoading} />}</Panel>
      <Panel title="Resource status" action={() => onNavigate('rooms')} actionLabel="Inspect resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active'], [snapshot.inventory.inactive, 'Inactive'], [snapshot.inventory.unknown, 'Status unknown'], [snapshot.inventory.restricted, 'Restricted'], [snapshot.closures ?? '—', 'Closures']]} />}</Panel>
    </div>
    <details className="info-disclosure monitor-reliability">
      <summary><span>Data coverage</span><ChevronDown className="filter-chevron" size={16} aria-hidden="true" /></summary>
      <div className="info-disclosure-body">
        <div className="monitor-reliability-grid">
          <div><strong>Institution timetable</strong><p>{academicSchema.academicDataError || !academicSchema.available ? 'Unavailable' : scope?.status || 'Not configured'} · Empty periods are free only in a complete or published scope.</p></div>
          <div><strong>Section scopes</strong><p>{academicSchema.academicDataError || !academicSchema.available ? 'Unavailable' : sectionScopes.length ? Object.entries(sectionCounts).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`).join(' · ') : 'No active sections configured'}</p></div>
          <div><strong>Physical occupancy</strong><p>Not measured. Schedules and reservations are not proof of physical occupancy.</p></div>
        </div>
        <p className="monitor-coverage-note">Counts are limited to records visible to your account. Room status is current, not a historical snapshot. Reservation records are active when confirmed or checked in.</p>
      </div>
    </details>
    <section className="monitor-panel">
      <div className="monitor-heading"><div><h3>Rooms in this selection</h3></div></div>
      {roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : rooms.length ? <><div className="monitor-room-list">{(analytics ? snapshot.rooms : snapshot.rooms.slice(0, 6)).map(({ room, academic, operational }) => <div className="monitor-room" key={room.id}><div><strong>{room.code} · {room.name}</strong><p>{room.building || 'Building not recorded'} · Floor {room.floor ?? '—'} · {room.category || 'Unclassified'}</p></div><div><span>Academic: {academic.status === 'occupied' ? 'scheduled' : academic.status}</span><span>Operational: {operational.status.replaceAll('_', ' ')}</span></div><button className="text-button" onClick={() => onNavigate('rooms', { roomId: room.id, date, termId: term?.id, start, end })}>View resource →</button></div>)}</div>{!analytics && snapshot.rooms.length > 6 ? <p className="monitor-coverage-note">Showing 6 of {snapshot.rooms.length} rooms. <button className="text-button" type="button" onClick={() => onNavigate('rooms')}>Browse all rooms →</button></p> : null}</> : <p>No rooms match the selected filters.</p>}
    </section>
    {analytics && <details className="info-disclosure">
      <summary><span>Metric definitions</span><ChevronDown className="filter-chevron" size={16} aria-hidden="true" /></summary>
      <div className="info-disclosure-body">
        <p className="monitor-coverage-note">Assignments count timetable rows, not people. Rooms, faculty and sections count distinct recorded IDs. Reservation statuses count visible records overlapping the window. Utilization is not calculated until complete historical coverage exists.</p>
      </div>
    </details>}
  </section>;
}

function Panel({ title, action, actionLabel, children }) { return <section className="monitor-panel"><div className="monitor-heading"><div><h3>{title}</h3></div><button className="text-button" onClick={action}>{actionLabel} →</button></div>{children}</section>; }
function Metrics({ items }) { return <div className="monitor-metrics">{items.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>; }
function Unavailable({ loading }) { return <p role="status">{loading ? 'Loading source data…' : 'Unavailable for this selection.'}</p>; }
