import React, { useMemo, useState } from 'react';
import { HOD_WORKSPACE_LIMITS, departmentOverview, departmentPeriodStats } from '../../domain/hodWorkspace';
import { dateOnlyLabel, shortTime } from '../shared/format';

import { campusDate } from '../../domain/bookingWindow';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

function Unavailable({ reason }) {
  return <div className="hod-unavailable" role="status">
    <strong>Unavailable</strong>
    <p>{reason}</p>
  </div>;
}

export default function HodOverview({ weeklyReports,
  scope, term, now, timeZone, operatingDays,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], bookings = [], closures = [],
  onOpenArea, onRetry,
}) {
  const overview = useMemo(() => departmentOverview({ scope, term, entries, entriesStatus, academicData, rooms, bookings, closures, now, timeZone }), [scope, term, entries, entriesStatus, academicData, rooms, bookings, closures, now, timeZone]);
  const [weekly, setWeekly] = useState(false);
  const date = campusDate(now, timeZone);
  const stats = useMemo(() => departmentPeriodStats({
    scope, term, rooms, entries, academicData, date, weekly, operatingDays,
    dataReady: entriesStatus === 'ready',
  }), [scope, term, rooms, entries, academicData, date, weekly, operatingDays, entriesStatus]);
  const entriesLoading = Boolean(term?.id) && (entriesStatus === 'loading' || entriesStatus === 'idle');

  return <div className="hod-overview">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">DEPARTMENT OVERVIEW</p>
        <h2>{scope.departmentName} at a glance.</h2>
        <p>Department records only</p>
      </div>
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading department timetable…</div>}

    <section className="schedule-counts hod-period-stats" aria-label="Department period statistics">
      <div className="period-range" role="group" aria-label="Statistics range">
        <button type="button" aria-pressed={!weekly} onClick={() => setWeekly(false)}>Daily</button>
        <button type="button" aria-pressed={weekly} onClick={() => setWeekly(true)}>Weekly</button>
      </div>
      <div className="metric-grid">
        {[
          ['Active rooms', stats.rooms.active],
          ['Free rooms', stats.rooms.free],
          ['Active staff', stats.staff.active],
          ['Free staff', stats.staff.free],
          ['Avg. free room periods per day', stats.rooms.average],
          ['Avg. free staff periods per day', stats.staff.average],
        ].map(([label, value], index) => <div className="metric-card" data-tone={index % 4 + 1} key={label}>
          <span>{label}</span><strong>{value == null ? '—' : value.toLocaleString(undefined, { maximumFractionDigits: 1 })}</strong>
        </div>)}
      </div>
      <p className="hod-note">Free counts include rooms and staff with at least one timetable gap. Averages divide total free periods by {stats.days === 7 ? 'seven days' : 'one day'}.</p>
    </section>

    <div className="hod-grid">
      <section className="hod-card" aria-labelledby="hod-faculty-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">FACULTY</p>
            <h3 id="hod-faculty-heading">Department faculty</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('faculty')}>Open faculty →</button>
        </div>
        {overview.faculty.status === 'available' ? <>
          <div className="hod-metrics">
            <div><strong>{overview.faculty.count}</strong><span>Faculty members</span></div>
            <div><strong>{overview.faculty.withAssignmentToday}</strong><span>With assignments today</span></div>
            <div><strong>{overview.faculty.teachingToday}</strong><span>Teaching today</span></div>
            <div><strong>{overview.faculty.freeToday}</strong><span>Academically free today</span></div>
            <div><strong>{overview.faculty.unknownToday}</strong><span>Availability unknown</span></div>
          </div>
          <p className="hod-note">Today{overview.faculty.todayInTerm ? '' : ' is outside the selected term'}. Free periods are inferred only when the institution timetable scope is complete or published ({labelFor(overview.faculty.scopeStatus)}).</p>
        </> : <Unavailable reason={overview.faculty.reason} />}
      </section>

      <section className="hod-card" aria-labelledby="hod-sections-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">ACADEMIC SECTIONS</p>
            <h3 id="hod-sections-heading">Department sections</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('sections')}>Open sections →</button>
        </div>
        {overview.sections.status === 'available' ? <>
          <div className="hod-metrics">
            <div><strong>{overview.sections.count}</strong><span>Sections</span></div>
            <div><strong>{overview.sections.completeCount}</strong><span>Complete timetable scopes</span></div>
            <div><strong>{overview.sections.incompleteCount}</strong><span>Incomplete scopes</span></div>
          </div>
          <p className="hod-note">Sections come from authoritative department membership. Student identities are listed in the Students area from enrolment records; attendance and performance metrics are not stored{overview.sections.unresolvedMemberIds.length ? `; ${overview.sections.unresolvedMemberIds.length} department section record(s) are missing from this term’s configuration` : ''}.</p>
        </> : <Unavailable reason={overview.sections.reason} />}
      </section>

      <section className="hod-card" aria-labelledby="hod-rooms-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">ROOMS AND LABORATORIES</p>
            <h3 id="hod-rooms-heading">Department resources right now</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('rooms')}>Open rooms and labs →</button>
        </div>
        {overview.rooms.status === 'available' ? <>
          <div className="hod-metrics">
            <div><strong>{overview.rooms.count}</strong><span>Department resources</span></div>
            <div><strong>{overview.rooms.classrooms}</strong><span>Classrooms</span></div>
            <div><strong>{overview.rooms.laboratories}</strong><span>Laboratories</span></div>
            <div><strong>{overview.rooms.academicallyAvailable}</strong><span>Academically available now</span></div>
            <div><strong>{overview.rooms.academicallyOccupied}</strong><span>Scheduled now</span></div>
            <div><strong>{overview.rooms.restricted}</strong><span>Operationally restricted</span></div>
            <div><strong>{overview.rooms.academicallyUnknown}</strong><span>Unknown availability</span></div>
          </div>
          <p className="hod-note">Snapshot for {overview.rooms.interval ? `${dateOnlyLabel(overview.rooms.interval.date, { weekday: 'short', month: 'short', day: 'numeric' })} ${shortTime(overview.rooms.interval.start)}–${shortTime(overview.rooms.interval.end)}` : 'the current campus minute'}. Schedules are not physical occupancy.</p>
        </> : <Unavailable reason={overview.rooms.reason} />}
      </section>

      <section className="hod-card" aria-labelledby="hod-assignments-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">ACADEMIC SCHEDULE</p>
            <h3 id="hod-assignments-heading">Today’s department assignments</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('monitor')}>Open live monitor →</button>
        </div>
        {overview.assignments.status === 'available' ? <>
          <div className="hod-metrics">
            <div><strong>{overview.assignments.todayCount}</strong><span>Assignments today</span></div>
            <div><strong>{overview.assignments.todayFaculty ?? 0}</strong><span>Faculty teaching</span></div>
            <div><strong>{overview.assignments.todaySections ?? 0}</strong><span>Sections scheduled</span></div>
            <div><strong>{overview.assignments.todayRooms ?? 0}</strong><span>Rooms in use</span></div>
          </div>
          <p className="hod-note">{overview.assignments.todayInTerm ? '' : 'Today is outside the selected term, so no assignment is evaluated for today. '}Counts cover active timetable entries for department faculty or sections in {term ? term.name : 'the selected term'}. They are academic records, not attendance.</p>
        </> : <Unavailable reason={overview.assignments.reason} />}
      </section>

      <section className="hod-card" aria-labelledby="hod-reservations-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">RESERVATIONS</p>
            <h3 id="hod-reservations-heading">Department reservation monitoring</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('reservations')}>Open reservations →</button>
        </div>
        {weeklyReports ? <p>Department staff bookings</p> : <>
        <div className="hod-unavailable" role="status">
          <strong>Restricted</strong>
          <p>{overview.reservations.reason}</p>
        </div>
        <p className="hod-note">Current and upcoming reservations</p>
        </>}
      </section>

      <section className="hod-card" aria-labelledby="hod-completeness-heading">
        <div className="hod-card-heading">
          <div>
            <p className="eyebrow">TIMETABLE COMPLETENESS</p>
            <h3 id="hod-completeness-heading">Data reliability</h3>
          </div>
          <button type="button" className="hod-link" onClick={() => onOpenArea('monitor')}>Review in monitor →</button>
        </div>
        <dl className="hod-facts">
          <div><dt>Institution timetable scope</dt><dd>{labelFor(overview.institutionScopeStatus)}</dd></div>
          <div><dt>Department section scopes</dt><dd>{overview.sections.status === 'available' ? `${overview.sections.completeCount} complete · ${overview.sections.incompleteCount} incomplete` : 'Unavailable'}</dd></div>
          <div><dt>Department timetable data</dt><dd>{entriesLoading ? 'Loading' : entriesError ? 'Unavailable' : entriesStatus === 'ready' ? 'Loaded for this term' : 'Unknown'}</dd></div>
          <div><dt>Physical occupancy</dt><dd>Not measured</dd></div>
        </dl>
        <p className="hod-note">Incomplete periods stay unknown</p>
      </section>
    </div>

    <section className="hod-card" aria-labelledby="hod-relationships-heading">
      <p className="eyebrow">DEPARTMENT SCOPE</p>
      <h3 id="hod-relationships-heading">Relationships behind these numbers</h3>
      <p className="hod-muted">Verified department records only</p>
      <ul className="hod-relationship-list">
        {overview.relationships.filter(item => !weeklyReports || item.key !== "reservations").map((item) => {
          const available = item.status === 'available';
          return <li key={item.key}>
            <div className="hod-relationship-head">
              <strong>{item.label}</strong>
              <span className={available ? 'hod-state teaching' : item.status === 'restricted' ? 'hod-state restricted' : 'hod-state unknown'}>{item.status === 'restricted' ? 'Restricted' : available ? 'Available' : 'Unavailable'}</span>
            </div>
            {!available && <p className="hod-row-meta">{item.reason}</p>}
            {!available && <p className="hod-note">Required: {item.requirement}</p>}
          </li>;
        })}
      </ul>
    </section>

    <section className="hod-card hod-institution-panel" aria-labelledby="hod-institution-heading">
      <p className="eyebrow">INSTITUTION-WIDE · NOT DEPARTMENT-FILTERED</p>
      <h3 id="hod-institution-heading">Read-only institution overview</h3>
      <div className="hod-actions">
        <button type="button" className="secondary-button" onClick={() => onOpenArea('institution')}>Open institution overview →</button>
      </div>
    </section>

    <section className="hod-card" aria-labelledby="hod-limits-heading">
      <p className="eyebrow">WORKSPACE BOUNDARIES</p>
      <h3 id="hod-limits-heading">What stays outside the HOD Workspace</h3>
      <ul className="hod-limits">{HOD_WORKSPACE_LIMITS.map((limit) => <li key={limit}>{limit}</li>)}</ul>
    </section>
  </div>;
}
