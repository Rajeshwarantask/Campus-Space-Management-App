import React, { useCallback, useEffect, useMemo, useState } from 'react';
import CampusAvailability from './CampusAvailability';
import StudentOverview from './student/StudentOverview';
import StudentTimetable from './student/StudentTimetable';
import StudentSections from './student/StudentSections';
import useTermTimetable from '../hooks/useTermTimetable';
import { campusDate } from '../domain/bookingWindow';
import { weekdayForDate } from '../domain/teacherWorkspace';
import {
  activeTermSections,
  defaultStudentTerm,
  resolveStudentIdentity,
  sectionCatalog,
} from '../domain/studentWorkspace';
import { DEFAULT_TIME_ZONE } from './shared/format';
import './StudentWorkspace.css';

export default function StudentWorkspace({
  session,
  rooms = [], availabilityRooms = [], bookings = [], closures = [],
  academicData: source = {}, academicSchema = {}, timeZone = DEFAULT_TIME_ZONE,
  timetableEntries = [], timetableSelection = null, timetableLoading = false,
  section: controlledSection, onSectionChange,
  onScheduleQuery, onReservationSearch, onRefresh, onSearchRooms,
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
  const sectionsAll = useMemo(() => academicData.sections || [], [academicData.sections]);
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const today = campusDate(now, timeZone);
  const enrolledTerms = terms.filter(item => sectionsAll.some(section =>
    section.term_id === item.id && section.is_active !== false));
  const selectableTerms = area === 'timetable' && enrolledTerms.length ? enrolledTerms : terms;
  const fallbackTerm = useMemo(() => defaultStudentTerm(academicData, today), [academicData, today]);
  const [termChoice, setTermChoice] = useState('');
  const term = selectableTerms.find(item => item.id === termChoice)
    || selectableTerms.find(item => item.id === fallbackTerm?.id)
    || selectableTerms[0] || null;
  const termId = term?.id || '';
  const [timetableDate, setTimetableDate] = useState(() => campusDate(new Date(), timeZone));
  const [sectionChoice, setSectionChoice] = useState('');
  const termSections = useMemo(() => activeTermSections({ termId, sections: sectionsAll }), [termId, sectionsAll]);
  const selectedSection = termSections.find(item => item.id === sectionChoice) || termSections[0] || null;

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
    const options = selectableTerms.filter((item) => item.academic_year_id === nextYearId);
    const next = options.find((item) => item.status === 'active') || options[0];
    if (next) changeTerm(next.id);
    else { setTermChoice(''); setSectionChoice(''); }
  }, [selectableTerms, changeTerm]);

  const {
    entries: loadedEntries,
    status: entriesStatus,
    error: entriesError,
    retry: retryTimetable,
  } = useTermTimetable(termId, {
    errorMessage: 'Timetable unavailable.',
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
    if (onSearchRooms) {
      onSearchRooms(nextContext);
      return;
    }
    if (targetTermId && targetDate && onScheduleQuery) onScheduleQuery(targetTermId, weekdayForDate(targetDate));
    setFindState((current) => ({ view, context: nextContext, nonce: current.nonce + 1 }));
    changeArea('find');
  }, [terms, term, today, termId, onScheduleQuery, changeArea, onSearchRooms]);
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

  return <section className="page-content student-workspace">
    <div className="student-panel">
      {area === 'sections' && <button type="button" className="cancel-button" onClick={() => changeArea('overview')}>← Back to overview</button>}
      {area === 'overview' && <StudentOverview
        identity={identity}
        term={term}
        now={now}
        timeZone={timeZone}
        entries={entries}
        entriesStatus={entriesStatus}
        entriesError={entriesError}
        academicData={academicData}
        rooms={allRooms}
        selectedSection={selectedSection}
        selectedInfo={selectedInfo}
        onOpenDay={openDay}
        onRetry={retryTimetable}
        onRefresh={onRefresh}
      />}
      {area === 'timetable' && <StudentTimetable
        academicData={academicData}
        term={term}
        termId={termId}
        enrolledTerms={enrolledTerms}
        date={term && (timetableDate < term.starts_on || timetableDate > term.ends_on) ? term.starts_on : timetableDate}
        onDateChange={setTimetableDate}
        sections={termSections}
        sectionId={selectedSection?.id || ''}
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
