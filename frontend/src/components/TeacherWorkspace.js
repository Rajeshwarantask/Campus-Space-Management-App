import React, { useCallback, useEffect, useMemo, useState } from 'react';
import CampusAvailability from './CampusAvailability';
import BookingWorkspace from './BookingWorkspace';
import PlanningWorkspace from './PlanningWorkspace';
import Reservations from './Reservations';
import TeacherOverview from './teacher/TeacherOverview';
import TeacherTimetable from './teacher/TeacherTimetable';
import TeacherSections from './teacher/TeacherSections';
import { campusDate } from '../domain/bookingWindow';
import {
  bookingEligibility,
  defaultTeacherTerm,
  resolveFacultyIdentity,
  termForDate,
  weekdayForDate,
} from '../domain/teacherWorkspace';
import { loadOwnFacultyProfile, loadTermTimetableEntries } from '../services/academicService';
import { clockLabel, dateOnlyLabel, DEFAULT_TIME_ZONE } from './teacher/format';
import './TeacherWorkspace.css';

const AREAS = [
  ['overview', 'Overview'],
  ['timetable', 'My Timetable'],
  ['find', 'Find Resources'],
  ['book', 'Book Resources'],
  ['reservations', 'My Reservations'],
  ['planning', 'Academic Planning'],
  ['sections', 'My Sections'],
];

const PERSONAL_UNAVAILABLE = 'Personalized teaching information is unavailable: today’s classes, next scheduled class, free academic periods, your timetable and your sections.';

export default function TeacherWorkspace({
  session, identity, role = 'user', roleVerified = false,
  rooms = [], availabilityRooms = [], bookings = [], bookingRequests = [], closures = [],
  closuresError = '', requestsError = '', bookingsLoading = false, bookingsError = '',
  academicData = {}, academicSchema = {}, timeZone = DEFAULT_TIME_ZONE, policy = {},
  timetableEntries = [], timetableSelection = null, timetableLoading = false,
  mode = 'normal', setMode, safeTimeZone, getBookingWindowStatus,
  section: controlledSection, onSectionChange,
  onScheduleQuery, onReservationSearch, onReserve, onCancel, onCheckIn, onRefresh, onBookingsRefresh,
  onNavigatePage, onOpenSectionTimetable,
}) {
  const userId = session?.user?.id || '';
  const resolvedIdentity = useMemo(() => identity || resolveFacultyIdentity({ userId, academicData, academicSchema }), [identity, userId, academicData, academicSchema]);
  const facultyId = resolvedIdentity.status === 'verified' ? resolvedIdentity.facultyId : null;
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
  const years = academicData.years || [];
  const today = campusDate(now, timeZone);
  const fallbackTerm = useMemo(() => defaultTeacherTerm(academicData, today), [academicData, today]);
  const [termChoice, setTermChoice] = useState('');
  const term = terms.find((item) => item.id === termChoice) || fallbackTerm || null;
  const termId = term?.id || '';
  const yearName = years.find((year) => year.id === term?.academic_year_id)?.name || '';
  const [timetableDate, setTimetableDate] = useState(() => campusDate(new Date(), timeZone));

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const changeTerm = useCallback((nextTermId) => {
    const next = terms.find((item) => item.id === nextTermId);
    if (!next) { setTermChoice(''); return; }
    setTermChoice(next.id);
    const currentCampusDate = campusDate(new Date(), timeZone);
    if (timetableDate < next.starts_on || timetableDate > next.ends_on) {
      setTimetableDate(currentCampusDate >= next.starts_on && currentCampusDate <= next.ends_on ? currentCampusDate : next.starts_on);
    }
  }, [terms, timetableDate, timeZone]);
  const changeYear = useCallback((nextYearId) => {
    const options = terms.filter((item) => item.academic_year_id === nextYearId);
    const next = options.find((item) => item.status === 'active') || options[0];
    if (next) changeTerm(next.id);
    else setTermChoice('');
  }, [terms, changeTerm]);

  const [timetableState, setTimetableState] = useState({ termId: '', status: 'idle', entries: [], error: '' });
  const [timetableReload, setTimetableReload] = useState(0);
  useEffect(() => {
    if (!facultyId || !termId) {
      setTimetableState({ termId: termId || '', status: termId ? 'unavailable' : 'idle', entries: [], error: '' });
      return undefined;
    }
    let cancelled = false;
    setTimetableState({ termId, status: 'loading', entries: [], error: '' });
    loadTermTimetableEntries(termId).then((result) => {
      if (cancelled) return;
      if (result?.error) setTimetableState({ termId, status: 'error', entries: [], error: 'Your term timetable could not be loaded. Classes, free periods and sections remain unknown.' });
      else setTimetableState({ termId, status: 'ready', entries: result?.data || [], error: '' });
    }).catch(() => {
      if (!cancelled) setTimetableState({ termId, status: 'error', entries: [], error: 'Your term timetable could not be loaded. Classes, free periods and sections remain unknown.' });
    });
    return () => { cancelled = true; };
  }, [facultyId, termId, timetableReload]);
  const stateMatchesTerm = timetableState.termId === termId;
  const entries = stateMatchesTerm ? timetableState.entries : [];
  const entriesStatus = stateMatchesTerm ? timetableState.status : (facultyId && termId ? 'loading' : 'idle');
  const entriesError = stateMatchesTerm && timetableState.status === 'error' ? timetableState.error : '';
  const retryTimetable = () => setTimetableReload((value) => value + 1);

  const [profileState, setProfileState] = useState({ status: 'idle', record: null });
  useEffect(() => {
    if (resolvedIdentity.status !== 'verified' || resolvedIdentity.profileFields !== 'restricted' || !facultyId) {
      setProfileState({ status: resolvedIdentity.profileFields === 'available' ? 'available' : 'idle', record: null });
      return undefined;
    }
    let cancelled = false;
    setProfileState({ status: 'loading', record: null });
    loadOwnFacultyProfile(facultyId).then((result) => {
      if (cancelled) return;
      if (result?.error) setProfileState({ status: 'unavailable', record: null });
      else if (result?.data) setProfileState({ status: 'available', record: result.data });
      else setProfileState({ status: 'restricted', record: null });
    }).catch(() => { if (!cancelled) setProfileState({ status: 'unavailable', record: null }); });
    return () => { cancelled = true; };
  }, [resolvedIdentity.status, resolvedIdentity.profileFields, facultyId]);
  const profileFieldStatus = resolvedIdentity.profileFields === 'available' ? 'available'
    : profileState.status === 'available' ? 'available'
      : profileState.status === 'restricted' ? 'restricted'
        : profileState.status === 'unavailable' ? 'unavailable' : 'loading';
  const staffIdentifier = resolvedIdentity.staffIdentifier ?? profileState.record?.staff_identifier ?? null;
  const department = resolvedIdentity.department ?? profileState.record?.department ?? null;

  const [findState, setFindState] = useState({ view: 'rooms', context: null, nonce: 0 });
  const openFind = useCallback((context, view = 'rooms') => {
    const selectedTerm = terms.find((item) => item.id === context?.termId) || term;
    let targetDate = context?.date || today;
    if (selectedTerm && (targetDate < selectedTerm.starts_on || targetDate > selectedTerm.ends_on)) {
      targetDate = today >= selectedTerm.starts_on && today <= selectedTerm.ends_on ? today : selectedTerm.starts_on;
    }
    const targetTermId = context?.termId || termForDate(terms, targetDate)?.id || termId;
    const nextContext = { ...(context || {}), date: targetDate, termId: targetTermId };
    if (targetTermId && targetDate && onScheduleQuery) onScheduleQuery(targetTermId, weekdayForDate(targetDate));
    setFindState((current) => ({ view, context: nextContext, nonce: current.nonce + 1 }));
    changeArea('find');
  }, [terms, term, today, termId, onScheduleQuery, changeArea]);
  const inspectRoom = useCallback((roomId, context) => {
    openFind({ ...(context || {}), roomId, termId: context?.termId || termId }, 'rooms');
  }, [openFind, termId]);

  const [sectionFocusId, setSectionFocusId] = useState('');
  const openSection = useCallback((sectionId) => {
    setSectionFocusId(sectionId || '');
    changeArea('sections');
  }, [changeArea]);
  const openDay = useCallback((nextDate) => {
    if (nextDate) setTimetableDate(nextDate);
    changeArea('timetable');
  }, [changeArea]);

  const [bookingHandoff, setBookingHandoff] = useState(null);
  const handoffToBooking = useCallback((room, selection) => {
    setBookingHandoff({ room, selection });
    changeArea('book');
  }, [changeArea]);

  if (resolvedIdentity.status === 'unauthenticated') {
    return <section className="page-content teacher-workspace">
      <div className="teacher-gate" role="alert">
        <p className="eyebrow">TEACHER WORKSPACE</p>
        <h2>Sign in required</h2>
        <p>Sign in with an account linked to an institutional faculty profile to use the Teacher Workspace.</p>
      </div>
    </section>;
  }

  if (resolvedIdentity.status !== 'verified') {
    const unverified = resolvedIdentity.status === 'unverified';
    return <section className="page-content teacher-workspace" aria-labelledby="teacher-gate-title">
      <div className="teacher-gate" role={unverified ? 'status' : 'alert'}>
        <p className="eyebrow">TEACHER WORKSPACE</p>
        <h2 id="teacher-gate-title">{unverified ? 'Teacher Workspace is not available for this account' : 'Teacher identity could not be verified'}</h2>
        <p>{resolvedIdentity.reason}</p>
        {unverified && <p>Northstar did not select or infer a faculty member for this sign-in.</p>}
        <p>{PERSONAL_UNAVAILABLE} No other user’s private reservation details are accessible.</p>
        <p className="teacher-gate-note">Teacher access requires an institution administrator to link your sign-in to a faculty profile. This workspace does not grant booking or administrative permissions.</p>
        <div className="teacher-gate-actions">
          {onNavigatePage && <button type="button" className="secondary-button" onClick={() => onNavigatePage('rooms')}>Search campus resources</button>}
          {onNavigatePage && <button type="button" className="secondary-button" onClick={() => onNavigatePage('plan')}>Open planning</button>}
          {onRefresh && <button type="button" className="primary-button" onClick={onRefresh}>Refresh account data</button>}
        </div>
      </div>
    </section>;
  }

  const eligibility = bookingEligibility({ role, roleVerified });
  const fieldSummary = profileFieldStatus === 'available'
    ? [department || 'Department not recorded', staffIdentifier || 'Staff identifier not recorded'].join(' · ')
    : profileFieldStatus === 'loading' ? 'Loading faculty profile fields…'
      : profileFieldStatus === 'unavailable' ? 'Profile fields unavailable'
        : 'Profile fields not available to your account';
  const selection = bookingHandoff?.selection;
  const handoffKey = bookingHandoff
    ? `${bookingHandoff.room?.id || 'room'}-${selection?.date || ''}-${(selection?.startPeriodNumber ?? selection?.start) || ''}-${(selection?.endPeriodNumber ?? selection?.end) || ''}`
    : 'no-handoff';

  return <section className="page-content teacher-workspace">
    <div className="teacher-masthead">
      <div>
        <p className="eyebrow">TEACHER WORKSPACE{term ? ` · ${yearName ? `${yearName} · ` : ''}${term.name}` : ''}</p>
        <h2>{resolvedIdentity.displayName}</h2>
        <p>{fieldSummary}</p>
      </div>
      <div className="teacher-clock" aria-label={`Campus date and time: ${dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${clockLabel(now, timeZone)} ${timeZone}`}>
        <span>{dateOnlyLabel(today, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
        <strong>{clockLabel(now, timeZone)}</strong>
        <small>{timeZone} · campus time</small>
      </div>
    </div>
    <div className="teacher-tabs" role="tablist" aria-label="Teacher workspace areas">
      {AREAS.map(([key, label]) => <button
        key={key}
        type="button"
        role="tab"
        id={`teacher-tab-${key}`}
        aria-selected={area === key}
        aria-controls={`teacher-panel-${key}`}
        className={area === key ? 'active' : ''}
        onClick={() => {
          if (key === 'find') setFindState((current) => ({ view: 'rooms', context: null, nonce: current.nonce + 1 }));
          if (key === 'book') setBookingHandoff(null);
          changeArea(key);
        }}
      >{label}</button>)}
    </div>
    <div className="teacher-panel" id={`teacher-panel-${area}`} role="tabpanel" aria-labelledby={`teacher-tab-${area}`}>
      {area === 'overview' && <TeacherOverview
        identity={resolvedIdentity}
        staffIdentifier={staffIdentifier}
        department={department}
        profileFieldStatus={profileFieldStatus}
        term={term}
        yearName={yearName}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        closures={closures}
        closuresError={closuresError}
        bookings={bookings}
        requests={bookingRequests}
        userId={userId}
        now={now}
        timeZone={timeZone}
        bookingsLoading={bookingsLoading}
        bookingsError={bookingsError}
        requestsError={requestsError}
        roomDataError={academicSchema.roomDataError || ''}
        onOpenArea={changeArea}
        onOpenDay={openDay}
        onInspectRoom={inspectRoom}
        onRetry={retryTimetable}
      />}
      {area === 'timetable' && <TeacherTimetable
        academicData={academicData}
        identity={resolvedIdentity}
        term={term}
        termId={termId}
        date={timetableDate}
        onDateChange={setTimetableDate}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        rooms={allRooms}
        now={now}
        timeZone={timeZone}
        onYearChange={changeYear}
        onTermChange={changeTerm}
        onRetry={retryTimetable}
        onInspectRoom={inspectRoom}
        onOpenSection={openSection}
      />}
      {area === 'find' && <CampusAvailability
        key={`teacher-find-${findState.nonce}`}
        initialContext={findState.context || undefined}
        view={findState.view}
        rooms={allRooms}
        entries={timetableEntries}
        bookings={activeBookings}
        closures={closures}
        academicData={academicData}
        academicSchema={academicSchema}
        timetableLoading={timetableLoading}
        timetableSelection={timetableSelection}
        timeZone={timeZone}
        onScheduleQuery={onScheduleQuery}
        onReservationSearch={onReservationSearch}
        onReserve={handoffToBooking}
        onViewChange={(nextView, context) => {
          if (nextView === 'timetable') {
            if (onOpenSectionTimetable) onOpenSectionTimetable({ termId: context?.termId || termId, dayOfWeek: context?.dayOfWeek || 1, roomId: context?.roomId || undefined });
            else if (context?.date) openDay(context.date);
            return;
          }
          setFindState((current) => ({ ...current, view: nextView }));
        }}
      />}
      {area === 'book' && <div className="teacher-book">
        <div className="teacher-section-head">
          <div>
            <p className="eyebrow">BOOK RESOURCES</p>
            <h2>Reserve a classroom or laboratory.</h2>
            <p>This is the shared booking workspace. Faculty status does not grant booking permission: eligibility comes from your verified account role and the existing reservation policy.</p>
          </div>
        </div>
        <p className="availability-notice">Academic availability, operational restrictions and reservation availability stay separate. Outside submission hours you can still inspect availability in Find Resources.</p>
        {!eligibility.allowed
          ? <div className="teacher-gate teacher-gate-inline" role="alert">
            <h3>Reservation submission unavailable</h3>
            <p>{eligibility.reason}</p>
            <button type="button" className="secondary-button" onClick={() => changeArea('find')}>Inspect availability in Find Resources</button>
          </div>
          : <BookingWorkspace
            key={handoffKey}
            rooms={rooms}
            academicData={academicData}
            academicSchema={academicSchema}
            bookings={bookings}
            closures={closures}
            role={role}
            policy={policy}
            mode={mode}
            setMode={setMode}
            preferredRoom={bookingHandoff?.room || null}
            initialDate={bookingHandoff?.selection?.date || null}
            initialSelection={bookingHandoff?.selection || null}
            onReserve={onReserve}
            safeTimeZone={safeTimeZone}
            getBookingWindowStatus={getBookingWindowStatus}
          />}
      </div>}
      {area === 'reservations' && <Reservations
        embedded
        bookings={bookings}
        requests={bookingRequests}
        rooms={allRooms}
        userId={userId}
        loading={bookingsLoading}
        error={bookingsError}
        requestsError={requestsError}
        timeZone={timeZone}
        onRefresh={onBookingsRefresh || onRefresh}
        onCancel={onCancel}
        onCheckIn={onCheckIn}
      />}
      {area === 'planning' && <div className="teacher-planning">
        <div className="teacher-section-head">
          <div>
            <p className="eyebrow">ACADEMIC PLANNING</p>
            <h2>Plan before you book.</h2>
            <p>Evaluate rooms, faculty, sections, reservations and operational restrictions with the shared planning workspace. Planning is advisory and never creates a reservation on its own.</p>
          </div>
        </div>
        <PlanningWorkspace
          rooms={allRooms}
          bookings={activeBookings}
          closures={closures}
          academicData={academicData}
          academicSchema={academicSchema}
          timeZone={timeZone}
          onReservationSearch={onReservationSearch}
          onReserve={handoffToBooking}
        />
      </div>}
      {area === 'sections' && <TeacherSections
        academicData={academicData}
        identity={resolvedIdentity}
        term={term}
        yearName={yearName}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        rooms={allRooms}
        focusSectionId={sectionFocusId}
        onInspectRoom={inspectRoom}
        onOpenSectionTimetable={onOpenSectionTimetable}
        onRetry={retryTimetable}
      />}
    </div>
  </section>;
}
