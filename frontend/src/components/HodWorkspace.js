import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PlanningWorkspace from './PlanningWorkspace';
import HodOverview from './hod/HodOverview';
import HodMonitor from './hod/HodMonitor';
import HodFaculty from './hod/HodFaculty';
import HodStudents from './hod/HodStudents';
import HodSections from './hod/HodSections';
import HodResources from './hod/HodResources';
import DepartmentWeek from './hod/DepartmentWeek';
import HodReservations from './hod/HodReservations';
import HodInstitutionOverview from './hod/HodInstitutionOverview';
import useTermTimetable from '../hooks/useTermTimetable';
import { campusDate } from '../domain/bookingWindow';
import { defaultAcademicTerm } from '../domain/teacherWorkspace';
import { DEPARTMENT_DEPENDENCIES, HOD_AREAS } from '../domain/hodWorkspace';
import { clockLabel, dateOnlyLabel, DEFAULT_TIME_ZONE } from './shared/format';
import './HodWorkspace.css';

const WORKSPACE_UNAVAILABLE = 'Department faculty, sections, rooms and reservations are unavailable until authoritative department relationships exist. Institution-wide data stays labelled as institution-wide.';

export default function HodWorkspace({
  session, identity, departmentScope,
  rooms = [], availabilityRooms = [], bookings = [], closures = [], closuresError = '',
  bookingsLoading = false, bookingsError = '',
  academicData = {}, academicSchema = {}, timeZone = DEFAULT_TIME_ZONE,
  timetableEntries = [], timetableSelection = null, timetableLoading = false,
  section: controlledSection, onSectionChange,
  loadWeek, onScheduleQuery, onPlanningSearch, onReservationSearch, onOpenTimetable, onNavigatePage, onRefresh, onToast,
}) {
  const allRooms = availabilityRooms.length ? availabilityRooms : rooms;
  const activeBookings = useMemo(() => bookings.filter((booking) => booking.status !== 'cancelled'), [bookings]);
  const [now, setNow] = useState(() => new Date());
  const [internalArea, setInternalArea] = useState(controlledSection || 'overview');
  const controlled = typeof controlledSection === 'string' && typeof onSectionChange === 'function';
  const area = controlled ? controlledSection : internalArea;
  const changeArea = useCallback((next) => {
    if (controlled) onSectionChange(next);
    else setInternalArea(next);
  }, [controlled, onSectionChange]);

  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);
  const years = useMemo(() => academicData.years || [], [academicData.years]);
  const today = campusDate(now, timeZone);
  const fallbackTerm = useMemo(() => defaultAcademicTerm(academicData, today), [academicData, today]);
  const [termChoice, setTermChoice] = useState('');
  const term = terms.find((item) => item.id === termChoice) || fallbackTerm || null;
  const termId = term?.id || '';
  const yearId = term?.academic_year_id || years.find((year) => year.status === 'active')?.id || years[0]?.id || '';
  const yearTerms = terms.filter((item) => item.academic_year_id === yearId);
  const yearName = years.find((year) => year.id === term?.academic_year_id)?.name || '';
  const [resourceContext, setResourceContext] = useState(null);
  const [institutionMode, setInstitutionMode] = useState('overview');

  const verified = identity?.status === 'verified' && departmentScope?.status === 'verified';

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const changeTerm = useCallback((nextTermId) => {
    const next = terms.find((item) => item.id === nextTermId);
    setResourceContext(null);
    if (!next) { setTermChoice(''); return; }
    setTermChoice(next.id);
  }, [terms]);
  const changeYear = useCallback((nextYearId) => {
    const options = terms.filter((item) => item.academic_year_id === nextYearId);
    const next = options.find((item) => item.status === 'active') || options[0];
    if (next) changeTerm(next.id);
    else setTermChoice('');
  }, [terms, changeTerm]);

  const {
    entries,
    status: entriesStatus,
    error: entriesError,
    retry: retryTimetable,
  } = useTermTimetable(termId, {
    disabled: !verified,
    errorMessage: 'The department term timetable could not be loaded. Classes, free periods and availability remain unknown.',
  });

  const inspectRoom = useCallback((roomId, context) => {
    setResourceContext({ ...(context || {}), roomId });
    changeArea('rooms');
  }, [changeArea]);

  if (!identity || identity.status === 'unauthenticated') {
    return <section className="page-content hod-workspace">
      <div className="hod-gate" role="alert">
        <p className="eyebrow">HOD WORKSPACE</p>
        <h2>Sign in required</h2>
        <p>Sign in with an account linked to an authoritative Head of Department assignment to use the HOD Workspace.</p>
      </div>
    </section>;
  }

  if (identity.status !== 'verified') {
    const unverified = identity.status === 'unverified';
    return <section className="page-content hod-workspace" aria-labelledby="hod-gate-title">
      <div className="hod-gate" role={unverified ? 'status' : 'alert'}>
        <p className="eyebrow">HOD WORKSPACE</p>
        <h2 id="hod-gate-title">{unverified ? 'HOD Workspace is not available for this account' : 'Department identity could not be verified'}</h2>
        <p>{identity.reason}</p>
        <p>{WORKSPACE_UNAVAILABLE}</p>
        <div className="hod-gate-actions">
          {onNavigatePage && <button type="button" className="secondary-button" onClick={() => onNavigatePage('rooms')}>Search campus resources</button>}
          {onNavigatePage && <button type="button" className="secondary-button" onClick={() => onNavigatePage('plan')}>Open planning</button>}
          {onRefresh && <button type="button" className="primary-button" onClick={onRefresh}>Refresh account data</button>}
        </div>
        <div className="hod-gate-dependencies">
          <h3>Relationships required to enable the HOD Workspace</h3>
          <ul className="hod-limits">{DEPARTMENT_DEPENDENCIES.slice(0, 2).map((item) => <li key={item.key}><strong>{item.label}.</strong> {item.requirement}</li>)}</ul>
        </div>
      </div>
    </section>;
  }

  if (departmentScope?.status !== 'verified') {
    return <section className="page-content hod-workspace" aria-labelledby="hod-gate-title">
      <div className="hod-gate" role="alert">
        <p className="eyebrow">HOD WORKSPACE</p>
        <h2 id="hod-gate-title">Department scope unavailable</h2>
        <p>{departmentScope?.reason || 'The department scope could not be verified.'}</p>
        <p>{WORKSPACE_UNAVAILABLE}</p>
        <div className="hod-gate-dependencies">
          <h3>Relationships required to enable department-level views</h3>
          <ul className="hod-limits">{DEPARTMENT_DEPENDENCIES.map((item) => <li key={item.key}><strong>{item.label}.</strong> {item.requirement}</li>)}</ul>
        </div>
      </div>
    </section>;
  }

  const institutionNavigate = (nextPage, context) => {
    if (nextPage === 'overview' || nextPage === 'analytics') {
      setInstitutionMode(nextPage === 'analytics' ? 'analytics' : 'overview');
      return;
    }
    if (onNavigatePage) onNavigatePage(nextPage, context);
  };

  return <section className="page-content hod-workspace">
    <div className="hod-masthead">
      <div>
        <p className="eyebrow">HOD WORKSPACE · {yearName ? `${yearName} · ` : ''}{term ? term.name : 'No term selected'}</p>
        <h2>{departmentScope.departmentName}</h2>
        <p>Head of Department: {departmentScope.hodDisplayName}{session?.user?.email ? ` · ${session.user.email}` : ''}</p>
      </div>
      <div className="hod-clock" aria-label={`Campus date and time: ${dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${clockLabel(now, timeZone)} ${timeZone}`}>
        <span>{dateOnlyLabel(today, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
        <strong>{clockLabel(now, timeZone)}</strong>
        <small>{timeZone} · campus time</small>
      </div>
    </div>
    <div className="hod-context" aria-label="Academic context">
      <label>Academic year<select value={yearId} onChange={(event) => changeYear(event.target.value)}><option value="">Choose a year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
      <label>Term<select value={termId} onChange={(event) => changeTerm(event.target.value)}><option value="">Choose a term</option>{yearTerms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <p>Department scope is fixed by your assigned department. Data is limited to records visible to your account.</p>
    </div>
    <div className="hod-tabs" role="tablist" aria-label="HOD workspace areas">
      {HOD_AREAS.map(([key, label]) => <button
        key={key}
        type="button"
        role="tab"
        id={`hod-tab-${key}`}
        aria-selected={area === key}
        aria-controls={`hod-panel-${key}`}
        className={area === key ? 'active' : ''}
        onClick={() => changeArea(key)}
      >{label}</button>)}
    </div>
    <div className="hod-panel" id={`hod-panel-${area}`} role="tabpanel" aria-labelledby={`hod-tab-${area}`}>
      {area === 'overview' && <HodOverview weeklyReports={Boolean(loadWeek)}
        scope={departmentScope}
        term={term}
        yearName={yearName}
        now={now}
        timeZone={timeZone}
        today={today}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        bookings={bookings}
        closures={closures}
        onOpenArea={changeArea}
        onInspectRoom={inspectRoom}
        onRetry={retryTimetable}
        onRefresh={onRefresh}
      />}
      {area === 'monitor' && <HodMonitor
        scope={departmentScope}
        term={term}
        termId={termId}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        bookings={bookings}
        closures={closures}
        now={now}
        timeZone={timeZone}
        onReservationSearch={onReservationSearch}
        onOpenInstitution={() => changeArea('institution')}
        onOpenResources={() => changeArea('rooms')}
        onInspectRoom={inspectRoom}
        onOpenTimetable={onOpenTimetable}
        onRetry={retryTimetable}
      />}
      {area === 'faculty' && <HodFaculty
        scope={departmentScope}
        term={term}
        termId={termId}
        yearName={yearName}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        now={now}
        timeZone={timeZone}
        onOpenTimetable={onOpenTimetable}
        onOpenResourceDiscovery={() => onNavigatePage && onNavigatePage('rooms')}
        onRetry={retryTimetable}
      />}
      {area === 'students' && <HodStudents
        scope={departmentScope}
        academicData={academicData}
        onToast={onToast || (() => {})}
        onRefresh={onRefresh}
      />}
      {area === 'sections' && <HodSections
        scope={departmentScope}
        term={term}
        termId={termId}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        now={now}
        timeZone={timeZone}
        onOpenTimetable={onOpenTimetable}
        onInspectRoom={inspectRoom}
        onRetry={retryTimetable}
      />}
      {area === 'rooms' && <HodResources
        scope={departmentScope}
        term={term}
        termId={termId}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        academicSchema={academicSchema}
        rooms={allRooms}
        bookings={bookings}
        closures={closures}
        now={now}
        timeZone={timeZone}
        initialContext={resourceContext}
        onReservationSearch={onReservationSearch}
        onOpenTimetable={onOpenTimetable}
        onOpenMonitor={() => changeArea('monitor')}
        onOpenInstitution={() => changeArea('institution')}
        onRetry={retryTimetable}
      />}
      {loadWeek && ['overview', 'rooms', 'reservations'].includes(area) && <DepartmentWeek
        key={departmentScope.departmentId} scope={departmentScope} rooms={allRooms} term={term}
        today={today} timeZone={timeZone} load={loadWeek} eventsOnly={area === 'reservations'}
        entries={entries} ready={entriesStatus === 'ready'} academicData={academicData} />}
      {!loadWeek && area === 'reservations' && <HodReservations
        scope={departmentScope}
        onOpenMyBookings={() => onNavigatePage && onNavigatePage('bookings')}
        onOpenRooms={() => changeArea('rooms')}
        onOpenMonitor={() => changeArea('monitor')}
      />}
      {area === 'planning' && <div className="hod-planning">
        <div className="hod-section-head">
          <div>
            <h2>Plan department activities.</h2>
            <p>Advisory only: it never reserves a room, changes a timetable or grants booking privileges from HOD status.</p>
          </div>
        </div>
        <PlanningWorkspace
          rooms={allRooms}
          bookings={activeBookings}
          closures={closures}
          academicData={academicData}
          academicSchema={academicSchema}
          timeZone={timeZone}
          onReservationSearch={onPlanningSearch || onReservationSearch}
        />
      </div>}
      {area === 'institution' && <HodInstitutionOverview
        mode={institutionMode}
        rooms={allRooms}
        bookings={bookings}
        closures={closures}
        closuresError={closuresError}
        academicData={academicData}
        academicSchema={academicSchema}
        timetableEntries={timetableEntries}
        timetableSelection={timetableSelection}
        timetableLoading={timetableLoading}
        bookingsLoading={bookingsLoading}
        bookingsError={bookingsError}
        timeZone={timeZone}
        onScheduleQuery={onScheduleQuery}
        onNavigate={institutionNavigate}
      />}
    </div>
  </section>;
}
