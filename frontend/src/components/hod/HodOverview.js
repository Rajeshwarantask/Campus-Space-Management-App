import React, { useMemo } from 'react';
import { HOD_WORKSPACE_LIMITS, departmentOverview } from '../../domain/hodWorkspace';
import { clockLabel, dateOnlyLabel, shortTime } from '../shared/format';

const labelFor = (status) => String(status || 'not_configured').replaceAll('_', ' ');

function Unavailable({ reason }) {
  return <div className="hod-unavailable" role="status">
    <strong>Unavailable</strong>
    <p>{reason}</p>
  </div>;
}

export default function HodOverview({ weeklyReports,
  scope, term, yearName, now, timeZone, today,
  entries = [], entriesStatus = 'idle', entriesError = '',
  academicData = {}, rooms = [], bookings = [], closures = [],
  onOpenArea, onRetry,
}) {
  const overview = useMemo(() => departmentOverview({ scope, term, entries, entriesStatus, academicData, rooms, bookings, closures, now, timeZone }), [scope, term, entries, entriesStatus, academicData, rooms, bookings, closures, now, timeZone]);
  const current = overview.currentPeriod;
  const periodText = current.status === 'in-period'
    ? `${current.period.display_name} · ${shortTime(current.period.starts_at)}–${shortTime(current.period.ends_at)}`
    : current.status === 'between'
      ? (current.nextPeriod ? `Between periods · next: ${current.nextPeriod.display_name} at ${shortTime(current.nextPeriod.starts_at)}` : 'Between periods · no further period is configured today')
      : 'No canonical periods configured';
  const termLabel = term ? `${yearName ? `${yearName} · ` : ''}${term.name}` : 'No term configured';
  const entriesLoading = Boolean(term?.id) && (entriesStatus === 'loading' || entriesStatus === 'idle');

  return <div className="hod-overview">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">DEPARTMENT OVERVIEW</p>
        <h2>{scope.departmentName} at a glance.</h2>
        <p>Department-level summaries below use authoritative department relationships only. Each summary opens its detailed view. Institution-wide context is kept separate and never presented as department data.</p>
      </div>
    </div>

    {entriesError && <div className="hod-alert" role="alert">{entriesError}{onRetry && <button type="button" className="hod-link" onClick={onRetry}>Retry</button>}</div>}
    {entriesLoading && !entriesError && <div className="hod-notice" role="status">Loading the department term timetable… Periods without an assignment stay unknown until it loads.</div>}

    <section className="hod-card" aria-labelledby="hod-context-heading">
      <p className="eyebrow">DEPARTMENT CONTEXT</p>
      <h3 id="hod-context-heading">Who this workspace belongs to</h3>
      <dl className="hod-facts">
        <div><dt>Department</dt><dd>{scope.departmentName}</dd></div>
        <div><dt>Head of Department</dt><dd>{scope.hodDisplayName}</dd></div>
        <div><dt>Academic year and term</dt><dd>{termLabel}</dd></div>
        <div><dt>Campus date and time</dt><dd>{dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {clockLabel(now, timeZone)} {timeZone}</dd></div>
        <div><dt>Current academic period</dt><dd>{periodText}</dd></div>
        <div><dt>Department scope source</dt><dd>Authoritative department assignment</dd></div>
      </dl>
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
          <p className="hod-note">Snapshot for {overview.rooms.interval ? `${dateOnlyLabel(overview.rooms.interval.date, { weekday: 'short', month: 'short', day: 'numeric' })} ${shortTime(overview.rooms.interval.start)}–${shortTime(overview.rooms.interval.end)} ${timeZone}` : 'the current campus minute'}. Schedules are not physical occupancy.</p>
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
        {weeklyReports ? <p>View scheduled meetings and events booked by department staff, including room and purpose.</p> : <>
        <div className="hod-unavailable" role="status">
          <strong>Restricted</strong>
          <p>{overview.reservations.reason}</p>
        </div>
        <p className="hod-note">Current and upcoming department reservations, pending requests and operational conflicts are not shown because no authorized department-scoped source exists. Your own reservations remain available in My bookings.</p>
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
        <p className="hod-note">Empty periods are academically free only inside a complete or published scope. Missing timetable data stays unknown. Schedules, reservations and check-in are not proof of presence.</p>
      </section>
    </div>

    <section className="hod-card" aria-labelledby="hod-relationships-heading">
      <p className="eyebrow">DEPARTMENT SCOPE</p>
      <h3 id="hod-relationships-heading">Relationships behind these numbers</h3>
      <p className="hod-muted">Each summary above depends on an authoritative relationship. Where a relationship is unavailable, the summary shows an unavailable state instead of an institution-wide substitute.</p>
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
      <p className="hod-muted">The existing institution-level Monitor and Analytics are available in a read-only context. They show campus-wide information limited to records visible to your account: institution-level academic activity, resource availability, reservation activity and operational restrictions. They are not department metrics and expose no administrator controls or cross-department management actions.</p>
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
