import React, { useCallback, useEffect, useMemo, useState } from 'react';
import CampusAvailability from './CampusAvailability';
import StudentOverview from './student/StudentOverview';
import StudentTimetable from './student/StudentTimetable';
import StudentSections from './student/StudentSections';
import useTermTimetable from '../hooks/useTermTimetable';
import { campusDate } from '../domain/bookingWindow';
import { weekdayForDate } from '../domain/teacherWorkspace';
import {
  STUDENT_AREAS,
  activeTermSections,
  defaultStudentTerm,
  resolveStudentIdentity,
  sectionCatalog,
} from '../domain/studentWorkspace';
import { clockLabel, dateOnlyLabel, DEFAULT_TIME_ZONE } from './shared/format';
import './StudentWorkspace.css';

export default function StudentWorkspace({
  session,
  rooms = [], availabilityRooms = [], bookings = [], closures = [],
  academicData: source = {}, academicSchema = {}, timeZone = DEFAULT_TIME_ZONE,
  timetableEntries = [], timetableSelection = null, timetableLoading = false,
  section: controlledSection, onSectionChange,
  onScheduleQuery, onReservationSearch, onOpenSectionTimetable, onRefresh,
}) {
  const userId = session?.user?.id || '';
  const identity = useMemo(() => resolveStudentIdentity({ userId, academicSchema, academicData: source }), [userId, academicSchema, source]);
  const academicData = useMemo(() => ({
    ...source,
    sections: (source.sections || []).filter(section => identity.sectionIds.includes(section.id)),
    facultyProfiles: [],
  }), [source, identity]);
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
  const sectionsAll = useMemo(() => academicData.sections || [], [academicData.sections]);
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const today = campusDate(now, timeZone);
  const fallbackTerm = useMemo(() => defaultStudentTerm(academicData, today), [academicData, today]);
  const [termChoice, setTermChoice] = useState('');
  const term = terms.find((item) => item.id === termChoice) || fallbackTerm || null;
  const termId = term?.id || '';
  const yearName = years.find((year) => year.id === term?.academic_year_id)?.name || '';
  const [timetableDate, setTimetableDate] = useState(() => campusDate(new Date(), timeZone));
  const [sectionChoice, setSectionChoice] = useState('');
  const termSections = useMemo(() => activeTermSections({ termId, sections: sectionsAll }), [termId, sectionsAll]);
  const selectedSection = termSections.find((item) => item.id === sectionChoice) || null;
  const enrolledSectionId = (identity.sectionIds || []).find((id) => termSections.some((section) => section.id === id)) || '';

  useEffect(() => {
    if (!selectedSection && enrolledSectionId) setSectionChoice(enrolledSectionId);
  }, [selectedSection, enrolledSectionId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const changeTerm = useCallback((nextTermId) => {
    const next = terms.find((item) => item.id === nextTermId);
    setSectionChoice('');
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
    else { setTermChoice(''); setSectionChoice(''); }
  }, [terms, changeTerm]);

  const {
    entries: loadedEntries,
    status: entriesStatus,
    error: entriesError,
    retry: retryTimetable,
  } = useTermTimetable(termId, {
    errorMessage: 'The term timetable could not be loaded. Classes, free periods and sections remain unknown.',
  });

  const entries = useMemo(() => loadedEntries.filter(entry =>
    termSections.some(section => section.id === entry.section_id && section.term_id === entry.term_id)
  ), [loadedEntries, termSections]);

  const catalog = useMemo(() => sectionCatalog({
    term,
    sections: sectionsAll,
    entries,
    subjects: academicData.subjects || [],
    rooms: allRooms,
    periods: periodsAll,
    completeness,
    facultyProfiles: academicData.facultyProfiles || [],
    dataReady: entriesStatus === 'ready',
  }), [term, sectionsAll, entries, academicData.subjects, academicData.facultyProfiles, allRooms, periodsAll, completeness, entriesStatus]);
  const selectedInfo = catalog.find((item) => item.sectionId === selectedSection?.id) || null;

  const [findState, setFindState] = useState({ view: 'rooms', context: null, nonce: 0 });
  const openFind = useCallback((context, view = 'rooms') => {
    const contextTerm = terms.find((item) => item.id === context?.termId) || term;
    let targetDate = context?.date || today;
    if (contextTerm && (targetDate < contextTerm.starts_on || targetDate > contextTerm.ends_on)) {
      targetDate = today >= contextTerm.starts_on && today <= contextTerm.ends_on ? today : contextTerm.starts_on;
    }
    const targetTermId = context?.termId || termId;
    const nextContext = { ...(context || {}), date: targetDate, termId: targetTermId };
    if (targetTermId && targetDate && onScheduleQuery) onScheduleQuery(targetTermId, weekdayForDate(targetDate));
    setFindState((current) => ({ view, context: nextContext, nonce: current.nonce + 1 }));
    changeArea('find');
  }, [terms, term, today, termId, onScheduleQuery, changeArea]);
  const inspectRoom = useCallback((roomId, context) => {
    openFind({ ...(context || {}), roomId, termId: context?.termId || termId }, 'rooms');
  }, [openFind, termId]);

  const openSectionTimetable = useCallback((sectionId, nextDate) => {
    if (!termSections.some((section) => section.id === sectionId)) return;
    setSectionChoice(sectionId);
    if (nextDate) setTimetableDate(nextDate);
    changeArea('timetable');
  }, [termSections, changeArea]);
  const openDay = useCallback((nextDate) => {
    if (nextDate) setTimetableDate(nextDate);
    changeArea('timetable');
  }, [changeArea]);

  const heading = identity.status === 'not_linked' ? 'Student record not linked'
    : identity.status === 'unavailable' ? 'Academic records unavailable'
      : identity.status === 'unauthenticated' ? 'Sign in required'
        : (identity.displayName || 'Student workspace');
  const subtitle = identity.status === 'not_linked'
    ? 'No authoritative student profile or section link is stored for this sign-in.'
    : identity.status === 'unavailable'
      ? 'Personal academic information cannot be checked right now. Section timetables and resource discovery remain available.'
      : identity.reason || 'Read-only student academic workspace.';

  return <section className="page-content student-workspace">
    <div className="student-masthead">
      <div>
        <p className="eyebrow">{[yearName, term?.name].filter(Boolean).join(' · ')}</p>
        <h2>{heading}</h2>
        <p>{session?.user?.email ? `${session.user.email} · ` : ''}{subtitle}</p>
      </div>
      <div className="student-clock" aria-label={`Campus date and time: ${dateOnlyLabel(today, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${clockLabel(now, timeZone)} ${timeZone}`}>
        <span>{dateOnlyLabel(today, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
        <strong>{clockLabel(now, timeZone)}</strong>
        <small>{timeZone} · campus time</small>
      </div>
    </div>
    <div className="student-tabs" role="tablist" aria-label="Student workspace areas">
      {STUDENT_AREAS.map(([key, label]) => <button
        key={key}
        type="button"
        role="tab"
        id={`student-tab-${key}`}
        aria-selected={area === key}
        aria-controls={`student-panel-${key}`}
        className={area === key ? 'active' : ''}
        onClick={() => {
          if (key === 'find') setFindState((current) => ({ view: 'rooms', context: null, nonce: current.nonce + 1 }));
          changeArea(key);
        }}
      >{label}</button>)}
    </div>
    <div className="student-panel" id={`student-panel-${area}`} role="tabpanel" aria-labelledby={`student-tab-${area}`}>
      {area === 'overview' && <StudentOverview
        identity={identity}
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
        selectedSection={selectedSection}
        selectedInfo={selectedInfo}
        onOpenArea={changeArea}
        onOpenDay={openDay}
        onInspectRoom={inspectRoom}
        onRetry={retryTimetable}
        onRefresh={onRefresh}
      />}
      {area === 'timetable' && <StudentTimetable
        academicData={academicData}
        term={term}
        termId={termId}
        date={timetableDate}
        onDateChange={setTimetableDate}
        sections={termSections}
        sectionId={selectedSection?.id || ''}
        onSectionChange={setSectionChoice}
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
        onOpenSections={() => changeArea('sections')}
      />}
      {area === 'find' && <div className="student-find">
        <CampusAvailability
          key={`student-find-${findState.nonce}`}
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
          onViewChange={(nextView, context) => {
            if (nextView === 'timetable') {
              if (onOpenSectionTimetable) {
                onOpenSectionTimetable({
                  termId: context?.termId || termId,
                  dayOfWeek: context?.dayOfWeek || 1,
                  sectionId: context?.sectionId || undefined,
                  roomId: context?.roomId || undefined,
                });
              }
              return;
            }
            setFindState((current) => ({ ...current, view: nextView }));
          }}
        />
      </div>}
      {area === 'sections' && <StudentSections
        academicData={academicData}
        term={term}
        termId={termId}
        catalog={catalog}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        focusSectionId={selectedSection?.id || ''}
        selectedSectionId={selectedSection?.id || ''}
        onYearChange={changeYear}
        onTermChange={changeTerm}
        onRetry={retryTimetable}
        onOpenSectionTimetable={(sectionId) => openSectionTimetable(sectionId)}
      />}
    </div>
  </section>;
}
