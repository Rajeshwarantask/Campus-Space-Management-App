import { recordLabel } from '../domain/recordLabels';
import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, Building2, CalendarClock, ShieldAlert } from 'lucide-react';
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
    {embedded && <PageHead meta="Institution-wide · Read-only" title={analytics ? 'Analytics' : 'Campus overview'} actions={<button className="text-button" type="button" onClick={() => onNavigate(analytics ? 'overview' : 'analytics')}>{analytics ? 'Campus overview' : 'Analytics'}</button>} />}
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
    {(!matching && term && !timetableLoading) && <div className="monitor-alert" role="status">Timetable not loaded. <button onClick={() => loadSelection(term.id, date)}>Load timetable</button></div>}
    {(academicSchema.error || academicSchema.timetableError || academicSchema.academicDataError || roomError || bookingsError || closuresError) && <div className="monitor-alert" role="alert">Some sources could not be loaded; affected metrics show —. {academicSchema.timetableError || academicSchema.error || bookingsError || closuresError || roomError}</div>}
    {!inTerm && <div className="monitor-alert">Outside term · Schedule unknown</div>}
    {timetableLoading && <div className="monitor-alert" role="status">Loading timetable…</div>}
    <div className="monitor-grid overview-bento">
      <Panel title="Campus resources" action={() => onNavigate('rooms')} actionLabel="Search resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active rooms'], [snapshot.inventory.classrooms, 'Classrooms'], [snapshot.inventory.labs, 'Laboratories'], [snapshot.inventory.seminarHalls, 'Seminar halls'], [snapshot.inventory.other, 'Other'], [snapshot.inventory.unclassified, 'Unclassified']]} />}</Panel>
      <Panel title="Scheduled assignments" action={() => onNavigate('timetable', { termId: term?.id, dayOfWeek: weekdayForDate(date) })} actionLabel="Open timetable">{snapshot.academic && !roomError ? <><Metrics items={[[snapshot.academic.assignments, 'Assignments'], [snapshot.academic.rooms, 'Rooms'], [snapshot.academic.faculty, 'Faculty'], [snapshot.academic.sections, 'Sections'], [snapshot.academic.unknown, 'Unknown status']]} />{snapshot.academic.assignments === 0 ? <p className="monitor-coverage-note">No classes today.</p> : null}</> : <Unavailable loading={timetableLoading} />}</Panel>
      <Panel title="Reservation activity" action={() => onNavigate('bookings')} actionLabel="My bookings">{snapshot.reservations && !roomError ? <><Metrics items={[[snapshot.reservations.total, 'In window'], [snapshot.reservations.current, 'Active now'], [snapshot.reservations.upcoming, 'Upcoming']]} /><div className="monitor-statuses">{Object.entries(snapshot.reservations.statuses).map(([key, count]) => <span key={key}>{key.replaceAll('_', ' ')} <strong>{count}</strong></span>)}</div></> : <Unavailable loading={bookingsLoading} />}</Panel>
      <Panel title="Resource status" action={() => onNavigate('rooms')} actionLabel="Inspect resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active'], [snapshot.inventory.inactive, 'Inactive'], [snapshot.inventory.unknown, 'Status unknown'], [snapshot.inventory.restricted, 'Restricted'], [snapshot.closures ?? '—', 'Closures']]} />}</Panel>
    </div>
    <div className="coverage-strip" role="group" aria-label="Data coverage">
      <span>Timetable <strong>{!academicSchema.available || academicSchema.academicDataError ? 'Unavailable' : scope?.status || 'Not configured'}</strong></span>
      <span>Sections <strong>{!academicSchema.available || academicSchema.academicDataError ? 'Unavailable' :
        Object.entries(sectionCounts).map(([status, count]) => count + ' ' + status.replaceAll('_', ' ')).join(' · ') || 'None'}</strong></span>
      <span>Physical occupancy <strong>Not measured</strong></span>
    </div>
    <section className="monitor-panel">
    <div className="monitor-heading"><h3>Rooms · {roomError || bookingsLoading ? "—" : rooms.length}</h3></div>
      {roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : rooms.length ?
        <div className="monitor-room-list" role="region" aria-label="Room status" tabIndex={0}>
          {snapshot.rooms.map(({ room, academic, operational }) => (
            <div className="monitor-room" key={room.id}>
              <div>
                <strong>{recordLabel(room)}</strong>
                <p>{[room.building, room.floor != null && 'Floor ' + room.floor, room.category?.replaceAll('_', ' ') || 'Unclassified'].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="room-signals">
                <span data-signal={academic.status}>{academic.status === 'occupied' ? 'Scheduled' : academic.status === 'free' ? 'No classes' : 'Schedule unknown'}</span>
                <span data-signal={operational.status}>{operational.status === 'available' ? 'Operational' : operational.status === 'unknown' ? 'Status unknown' : 'Restricted'}</span>
              </div>
              <button className="text-button" onClick={() => onNavigate('rooms', { roomId: room.id, date, termId: term?.id, start, end })}>View resource →</button>
            </div>
          ))}
        </div> : <p>No rooms found.</p>}
    </section>
  </section>;
}
function Panel({ title, action, actionLabel, children }) { return <section className="monitor-panel"><div className="monitor-heading"><div><h3>{title}</h3></div><button className="text-button" onClick={action}>{actionLabel} →</button></div>{children}</section>; }
function Metrics({ items }) {
  const max = Math.max(1, ...items.map(([count]) => Number(count) || 0));
  return <div className="metric-bars">{items.map(([value, label]) => (
    <div key={label}>
      <span>{label}</span>
      <div aria-hidden="true"><i style={{ width: `${100 * (Number(value) || 0) / max}%` }} /></div>
      <strong>{value}</strong>
    </div>
  ))}</div>;
}
function Unavailable({ loading }) { return <p role="status">{loading ? 'Loading…' : 'Unavailable'}</p>; }
