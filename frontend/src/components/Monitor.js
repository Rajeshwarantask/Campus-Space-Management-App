import React, { useEffect, useMemo, useState } from 'react';
import { BookmarkCheck, Building2, CalendarClock, ChevronDown, ShieldAlert } from 'lucide-react';
import { campusDate } from '../domain/bookingWindow';
import { resolveSearchInterval, filterSearchRooms } from '../domain/resourceSearch';
import { monitorSnapshot } from '../domain/monitor';
import './Monitor.css';

const dayFor = (date) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
const short = (time) => String(time || '').slice(0, 5);

export default function Monitor({ analytics, rooms, bookings, closures, academicData, academicSchema, timetableSelection, timetableLoading, entries, bookingsLoading, bookingsError, closuresError, timeZone, onScheduleQuery, onNavigate }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(timer); }, []);
  const [date, setDate] = useState(() => campusDate(now, timeZone));
  const [termChoice, setTermChoice] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [reservationStatus, setReservationStatus] = useState('all');
  const terms = academicData.terms || [];
  const term = terms.find((item) => item.id === termChoice) || terms.find((item) => item.status === 'active') || terms[0];
  const periods = (academicData.periods || []).filter((item) => item.term_id === term?.id && item.is_active).sort((a, b) => a.period_number - b.period_number);
  const period = periods.find((item) => item.id === periodId);
  const customInterval = periodId === 'custom';
  const start = customInterval ? customStart : period?.starts_at || '00:00:00';
  const end = customInterval ? customEnd : period?.ends_at || '24:00:00';
  const interval = resolveSearchInterval(date, start, end, timeZone);
  const inTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const matching = timetableSelection?.termId === term?.id && Number(timetableSelection?.dayOfWeek) === dayFor(date);
  const academicReady = Boolean(academicSchema.available && !academicSchema.academicDataError && !academicSchema.timetableError && !timetableLoading && matching && interval);
  const filteredRooms = useMemo(() => filterSearchRooms(rooms, { category, building, floor, includeInactive: true }).filter((room) => status === 'all' || (status === 'active' ? room.is_active === true : status === 'inactive' ? room.is_active === false : room.operational_status === status)), [rooms, category, building, floor, status]);
  const snapshot = useMemo(() => monitorSnapshot({ rooms: filteredRooms, entries: matching ? entries : [], bookings, closures, completeness: academicData.completeness, termId: term?.id, start, end, startsAt: interval?.startsAt, endsAt: interval?.endsAt, reservationStatus, academicReady, dateInTerm: inTerm, bookingsReady: !bookingsLoading && !bookingsError, closuresReady: !closuresError && !bookingsLoading, now }), [filteredRooms, entries, bookings, closures, academicData.completeness, term?.id, start, end, interval?.startsAt, interval?.endsAt, reservationStatus, academicReady, inTerm, bookingsLoading, bookingsError, closuresError, matching, now]);
  const scope = (academicData.completeness || []).find((item) => item.term_id === term?.id && item.scope_type === 'institution');
  const sectionScopes = (academicData.sections || []).filter((item) => item.term_id === term?.id && item.is_active).map((section) => ({ section, status: (academicData.completeness || []).find((item) => item.term_id === term?.id && item.scope_type === 'section' && item.section_id === section.id)?.status || 'not configured' }));
  const sectionCounts = sectionScopes.reduce((acc, item) => ({ ...acc, [item.status]: (acc[item.status] || 0) + 1 }), {});
  const buildings = [...new Set(rooms.map((room) => room.building).filter(Boolean))].sort();
  const floors = [...new Set(rooms.filter((room) => !building || room.building === building).map((room) => room.floor).filter((value) => value != null))].sort();
  const loadSelection = (nextTerm, nextDate) => { if (nextTerm && nextDate) onScheduleQuery(nextTerm, dayFor(nextDate)); };
  const roomError = academicSchema.roomDataError;
  const label = date < campusDate(now, timeZone) ? 'Historical date · recurring schedule, not a historical snapshot' : date > campusDate(now, timeZone) ? 'Future date · recurring schedule' : 'Today · recurring schedule';
  return <section className="page-content monitor-page">
    <div className="hero-band">
      <div className="hero-band-copy">
        <p className="hero-band-eyebrow">{analytics ? 'Analytics' : 'Campus overview'} · {label}</p>
        <h2 className="hero-band-title">{analytics ? <>Campus activity, <em>explained.</em></> : <>A clearer <em>campus picture.</em></>}</h2>
        <p className="hero-band-lead">Schedule, reservations and operational status sit side by side as separate signals — and they are not proof of physical occupancy.</p>
        <div className="hero-band-actions">
          <button className="primary-button" type="button" onClick={() => onNavigate(analytics ? 'timetable' : 'rooms')}>{analytics ? 'Open timetable' : 'Search resources'}</button>
          <button className="secondary-button" type="button" onClick={() => onNavigate('book')}>Book a room</button>
          <button className="hero-band-link" type="button" onClick={() => onNavigate(analytics ? 'overview' : 'analytics')}>{analytics ? 'Campus overview' : 'Explore analytics'} →</button>
        </div>
        <p className="hero-band-meta">
          <span>{rooms.length} rooms in scope</span>
          <span>{timeZone}</span>
        </p>
      </div>
      <figure className="hero-band-visual">
        <img src="/images/courtyard.webp" alt="Illustration of a sunlit campus courtyard with arcades, stairs and shade trees" width="1200" height="675" decoding="async" />
        <figcaption className="hero-band-caption">Campus atlas · illustration</figcaption>
      </figure>
    </div>
    <div className="stat-strip">
      <article className="stat-tile stat-tile--lavender">
        <div className="stat-tile-top"><span className="stat-icon"><Building2 size={17} aria-hidden="true" /></span><span className="stat-kicker">Inventory</span></div>
        <span className={roomError || bookingsLoading ? 'stat-value stat-value--muted' : 'stat-value'}>{roomError || bookingsLoading ? '—' : snapshot.inventory.active}</span>
        <span className="stat-label">Active rooms</span>
        <p className="stat-note">Rooms marked active inside this selection.</p>
      </article>
      <article className="stat-tile stat-tile--sage">
        <div className="stat-tile-top"><span className="stat-icon"><CalendarClock size={17} aria-hidden="true" /></span><span className="stat-kicker">Academic schedule</span></div>
        <span className={snapshot.academic && !roomError ? 'stat-value' : 'stat-value stat-value--muted'}>{snapshot.academic && !roomError ? snapshot.academic.assignments : '—'}</span>
        <span className="stat-label">Scheduled assignments</span>
        <p className="stat-note">Recurring timetable rows overlapping this window.</p>
      </article>
      <article className="stat-tile stat-tile--powder">
        <div className="stat-tile-top"><span className="stat-icon"><BookmarkCheck size={17} aria-hidden="true" /></span><span className="stat-kicker">Reservations</span></div>
        <span className={snapshot.reservations && !roomError ? 'stat-value' : 'stat-value stat-value--muted'}>{snapshot.reservations && !roomError ? snapshot.reservations.total : '—'}</span>
        <span className="stat-label">Records in this window</span>
        <p className="stat-note">{snapshot.reservations && !roomError ? `${snapshot.reservations.current} active now · ${snapshot.reservations.upcoming} upcoming` : 'Reservation evidence is unavailable for this selection.'}</p>
      </article>
      <article className="stat-tile stat-tile--butter">
        <div className="stat-tile-top"><span className="stat-icon"><ShieldAlert size={17} aria-hidden="true" /></span><span className="stat-kicker">Operations</span></div>
        <span className={roomError || snapshot.closures == null ? 'stat-value stat-value--muted' : 'stat-value'}>{roomError || snapshot.closures == null ? '—' : snapshot.closures}</span>
        <span className="stat-label">Overlapping closures</span>
        <p className="stat-note">Visible closure records; coverage is not verified.</p>
      </article>
    </div>
    <details className="filter-disclosure">
      <summary><span>Refine date, term and rooms</span><span><span className="filter-count">Filters</span><ChevronDown className="filter-chevron" size={16} aria-hidden="true" /></span></summary>
      <div className="filter-disclosure-body">
        <div className="monitor-filters" aria-label="Monitor filters">
      <label>Date<input type="date" value={date} onChange={(event) => { setDate(event.target.value); loadSelection(term?.id, event.target.value); }} /></label>
      <label>Academic term<select value={term?.id || ''} onChange={(event) => { setTermChoice(event.target.value); setPeriodId(''); loadSelection(event.target.value, date); }}><option value="">No term</option>{terms.map((item) => <option key={item.id} value={item.id}>{(academicData.years || []).find((year) => year.id === item.academic_year_id)?.name} · {item.name}</option>)}</select></label>
      <label>Time range<select value={customInterval ? 'custom' : period?.id || ''} onChange={(event) => setPeriodId(event.target.value)}><option value="">Full campus day</option>{periods.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {short(item.starts_at)}–{short(item.ends_at)}</option>)}<option value="custom">Custom interval</option></select></label>
      {customInterval && <><label>Start time<input type="time" step="1" value={customStart} onChange={(event) => setCustomStart(event.target.value)} /></label><label>End time<input type="time" step="1" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} /></label></>}
      <label>Building<select value={building} onChange={(event) => { setBuilding(event.target.value); setFloor(''); }}><option value="">All buildings</option>{buildings.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Floor<select value={floor} onChange={(event) => setFloor(event.target.value)}><option value="">All floors</option>{floors.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option><option value="classroom">Classrooms</option><option value="laboratory">Laboratories</option><option value="unclassified">Unclassified</option></select></label>
      <label>Room status<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>{[...new Set(rooms.map((room) => room.operational_status).filter(Boolean))].map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Reservation status<select value={reservationStatus} onChange={(event) => setReservationStatus(event.target.value)}><option value="all">All reservation statuses</option>{[...new Set(bookings.map((booking) => booking.status).filter(Boolean))].sort().map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
        </div>
      </div>
    </details>
    <div className="monitor-context">{label} · {start}–{end} {timeZone} · intervals overlap the selected window. Room status is current, not a historical snapshot. Counts are limited to records visible to your account; dataset coverage depends on successful pagination.</div>
    {customInterval && !interval && <div className="monitor-alert" role="alert">Enter a valid custom interval with an end time after its start time.</div>}
    {(!matching && term && !timetableLoading) && <div className="monitor-alert" role="status">The selected timetable has not been loaded. <button onClick={() => loadSelection(term.id, date)}>Load timetable</button></div>}
    {(academicSchema.error || academicSchema.timetableError || academicSchema.academicDataError || roomError || bookingsError || closuresError) && <div className="monitor-alert" role="alert">Some sources could not be loaded. Affected metrics are unavailable, not zero. {academicSchema.timetableError || academicSchema.error || bookingsError || closuresError || roomError}</div>}
    {!inTerm && <div className="monitor-alert">The selected date is outside the selected term or no term is configured. Academic status is unknown.</div>}
    {timetableLoading && <div className="monitor-alert" role="status">Loading the selected timetable…</div>}
    <div className="monitor-grid overview-bento">
      <Panel eyebrow="INVENTORY" title="Campus resources" action={() => onNavigate('rooms')} actionLabel="Search resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active rooms'], [snapshot.inventory.classrooms, 'Classrooms'], [snapshot.inventory.labs, 'Laboratories'], [snapshot.inventory.other, 'Other categories'], [snapshot.inventory.unclassified, 'Unclassified']]} />}<p>Categories include active and inactive inventory. Active means is_active is true.</p></Panel>
      <Panel eyebrow="ACADEMIC SCHEDULE" title="Scheduled assignments" action={() => onNavigate('timetable', { termId: term?.id, dayOfWeek: dayFor(date) })} actionLabel="Open timetable">{snapshot.academic && !roomError ? <Metrics items={[[snapshot.academic.assignments, 'Assignments'], [snapshot.academic.rooms, 'Scheduled rooms'], [snapshot.academic.faculty, 'Faculty assigned'], [snapshot.academic.sections, 'Sections assigned'], [snapshot.academic.unknown, 'Rooms with unknown academic status']]} /> : <Unavailable loading={timetableLoading} />}<p>Active recurring timetable rows overlapping the selected window and filtered rooms. Counts can be incomplete; classes are not attendance.</p></Panel>
      <Panel eyebrow="RESERVATIONS" title="Visible reservation activity" action={() => onNavigate('bookings')} actionLabel="My bookings">{snapshot.reservations && !roomError ? <><Metrics items={[[snapshot.reservations.total, 'Records in window'], [snapshot.reservations.current, 'Active now'], [snapshot.reservations.upcoming, 'Upcoming active']]} /><div className="monitor-statuses">{Object.entries(snapshot.reservations.statuses).map(([key, count]) => <span key={key}>{key.replaceAll('_', ' ')} <strong>{count}</strong></span>)}</div></> : <Unavailable loading={bookingsLoading} />}<p>Active means confirmed or checked in. Counts are RLS-visible records, not campus-wide occupancy; cancelled records are not active.</p></Panel>
      <Panel eyebrow="OPERATIONS" title="Resource status" action={() => onNavigate('rooms')} actionLabel="Inspect resources">{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : <Metrics items={[[snapshot.inventory.active, 'Active'], [snapshot.inventory.inactive, 'Inactive'], [snapshot.inventory.unknown, 'Active status unknown'], [snapshot.inventory.restricted, 'Known restrictions'], [snapshot.closures ?? '—', 'Visible overlapping closures']]} />}<p>Restrictions reflect recorded room status and visible closures. Closure coverage is not verified; no visible closure does not establish that none exist.</p></Panel>
    </div>
    <section className="monitor-panel monitor-reliability"><p className="eyebrow">DATA RELIABILITY</p><h3>Understand the coverage</h3><div className="monitor-reliability-grid"><div><strong>Institution timetable</strong><p>{academicSchema.academicDataError || !academicSchema.available ? 'Unavailable' : scope?.status || 'Not configured'} · Empty periods are free only in a complete or published scope.</p></div><div><strong>Section scopes</strong><p>{academicSchema.academicDataError || !academicSchema.available ? 'Unavailable' : sectionScopes.length ? Object.entries(sectionCounts).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`).join(' · ') : 'No active sections configured'}</p></div><div><strong>Physical occupancy</strong><p>Not measured. Schedules, reservations and check-in do not establish physical presence.</p></div></div></section>
    <section className="monitor-panel"><div className="monitor-heading"><div><p className="eyebrow">RESOURCE DRILL-DOWN</p><h3>Rooms in this selection</h3></div></div>{roomError || bookingsLoading ? <Unavailable loading={bookingsLoading} /> : filteredRooms.length ? <div className="monitor-room-list">{snapshot.rooms.map(({ room, academic, operational }) => <div className="monitor-room" key={room.id}><div><strong>{room.code} · {room.name}</strong><p>{room.building || 'Building not recorded'} · Floor {room.floor ?? '—'} · {room.category || 'Unclassified'}</p></div><div><span>Academic: {academic.status === 'occupied' ? 'scheduled' : academic.status}</span><span>Operational: {operational.status.replaceAll('_', ' ')} · closure coverage unverified</span></div><button className="text-button" onClick={() => onNavigate('rooms', { roomId: room.id, date, termId: term?.id, start, end })}>View resource →</button></div>)}</div> : <p>No rooms match the selected filters.</p>}</section>
    {analytics && <section className="monitor-panel"><p className="eyebrow">METRIC DEFINITIONS</p><h3>What these numbers mean</h3><p>Assignments count timetable rows, not occupied people. Scheduled rooms, faculty and sections count distinct recorded IDs in those rows. Reservation statuses count visible records overlapping the window. No utilization percentage is calculated: complete historical coverage and a defensible room-period denominator have not been established.</p></section>}
  </section>;
}
function Panel({ eyebrow, title, action, actionLabel, children }) { return <section className="monitor-panel"><div className="monitor-heading"><div><p className="eyebrow">{eyebrow}</p><h3>{title}</h3></div><button className="text-button" onClick={action}>{actionLabel} →</button></div>{children}</section>; }
function Metrics({ items }) { return <div className="monitor-metrics">{items.map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>; }
function Unavailable({ loading }) { return <p role="status">{loading ? 'Loading source data…' : 'Unavailable for this selection.'}</p>; }
