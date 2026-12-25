import React, { useMemo, useState } from 'react';
import { campusDate, shiftCampusDate } from '../../domain/bookingWindow';
import {
  activePeriodsFor,
  currentPeriodState,
  isCompleteScope,
  weekdayForDate,
} from '../../domain/teacherWorkspace';
import {
  sectionDayTimetable,
  sectionScopeStatus,
  sectionWeekTimetable,
} from '../../domain/studentWorkspace';
import { dateOnlyLabel, shortTime } from '../shared/format';

export default function StudentTimetable({
  academicData = {}, term, termId, date, onDateChange,
  sections = [], sectionId = '', onSectionChange,
  entries = [], entriesStatus = 'idle', entriesError = '',
  rooms = [], now = new Date(), timeZone,
  onYearChange, onTermChange, onRetry, onInspectRoom, onOpenSections,
}) {
  const [viewMode, setViewMode] = useState('day');
  const years = useMemo(() => academicData.years || [], [academicData.years]);
  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const subjectsById = useMemo(() => new Map((academicData.subjects || []).map((subject) => [subject.id, subject])), [academicData.subjects]);
  const facultyById = useMemo(() => new Map((academicData.facultyProfiles || []).map((person) => [person.id, person])), [academicData.facultyProfiles]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const today = campusDate(now, timeZone);
  const yearId = term?.academic_year_id || years.find((year) => year.status === 'active')?.id || years[0]?.id || '';
  const yearTerms = terms.filter((item) => item.academic_year_id === yearId);
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, termId), [periodsAll, termId]);
  const entriesReady = entriesStatus === 'ready';
  const entriesLoading = Boolean(termId) && (entriesStatus === 'loading' || entriesStatus === 'idle');
  const selected = sections.find((section) => section.id === sectionId) || null;
  const scopeStatus = selected ? sectionScopeStatus({ completeness, termId, sectionId }) : 'not_configured';
  const complete = isCompleteScope(scopeStatus);
  const scopeLabel = String(scopeStatus || 'not_configured').replaceAll('_', ' ');
  const day = useMemo(() => sectionDayTimetable({
    sectionId: selected ? sectionId : '',
    term,
    periods: periodsAll,
    entries,
    completeness,
    date,
    dataReady: entriesReady,
  }), [selected, sectionId, term, periodsAll, entries, completeness, date, entriesReady]);
  const week = useMemo(() => sectionWeekTimetable({
    sectionId: selected ? sectionId : '',
    term,
    periods: periodsAll,
    entries,
    completeness,
    dataReady: entriesReady,
  }), [selected, sectionId, term, periodsAll, entries, completeness, entriesReady]);
  const current = currentPeriodState({ periods: termPeriods, now, timeZone });
  const currentPeriodId = selected && date === today ? current.period?.id || null : null;
  const dateInTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const weekStart = shiftCampusDate(date, 1 - weekdayForDate(date));
  const weekDateFor = (dayOfWeek) => shiftCampusDate(weekStart, Number(dayOfWeek) - 1);
  const canGoBack = !term || date > term.starts_on;
  const canGoForward = !term || date < term.ends_on;
  const changeDate = (next) => { if (next) onDateChange(next); };
  const subjectFor = (entry) => subjectsById.get(entry?.subject_id)?.name || entry?.subject || 'Subject not recorded';
  const roomFor = (entry) => roomsById.get(entry?.room_id) || null;
  const facultyFor = (entry) => {
    if (!entry?.faculty_id) return 'Faculty not recorded';
    return facultyById.get(entry.faculty_id)?.display_name || 'Faculty not available';
  };
  const roomButton = (room) => room
    ? <button type="button" className="student-link" onClick={() => onInspectRoom && onInspectRoom(room.id, { roomId: room.id, date, termId })}>{room.code} · {room.name}</button>
    : <span>Room not recorded</span>;

  return <div className="student-timetable">
    <div className="student-section-head">
      <div>
        <p className="eyebrow">MY TIMETABLE</p>
        <h2>Section timetable.</h2>
        <p>Choose a section to view its published academic timetable. Timetables come from the shared academic data and are read-only.</p>
      </div>
    </div>

    <div className="student-notice" role="note">
      <strong>Personal timetable unavailable.</strong> Northstar has no student-to-section link for this sign-in. Nothing here is inferred as your own section; the timetable below belongs only to the section you choose.
    </div>

    {entriesLoading && <div className="availability-empty" role="status"><strong>Loading this term’s timetable…</strong><p>Periods and classes are not shown until the selected term timetable loads.</p></div>}
    {!entriesLoading && entriesError && <div className="student-alert" role="alert"><strong>Timetable unavailable.</strong> {entriesError}{onRetry && <button type="button" className="student-link" onClick={onRetry}>Retry</button>}</div>}

    {!entriesLoading && !entriesError && <>
      <div className="student-toolbar">
        <label>Academic year<select value={yearId} onChange={(event) => onYearChange(event.target.value)}><option value="">Choose a year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
        <label>Term<select value={termId} onChange={(event) => onTermChange(event.target.value)}><option value="">Choose a term</option>{yearTerms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Section<select aria-label="Section" value={sectionId} onChange={(event) => onSectionChange(event.target.value)}><option value="">Choose a section</option>{sections.map((section) => <option key={section.id} value={section.id}>{section.code} · {section.name}</option>)}</select></label>
        <div className="student-view-toggle" role="group" aria-label="Timetable view">
          <button type="button" className={viewMode === 'day' ? 'active' : ''} aria-pressed={viewMode === 'day'} onClick={() => setViewMode('day')}>Day</button>
          <button type="button" className={viewMode === 'week' ? 'active' : ''} aria-pressed={viewMode === 'week'} onClick={() => setViewMode('week')}>Week</button>
        </div>
      </div>

      {!term && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Choose an available term when one has been configured by an administrator.</p></div>}

      {term && sections.length === 0 && <div className="availability-empty" role="status">
        <strong>No active sections are configured for {term.name}.</strong>
        <p>Section timetables can only be shown for sections configured in the selected term.</p>
        {onOpenSections && <button type="button" className="secondary-button" onClick={onOpenSections}>Open section information →</button>}
      </div>}

      {term && sections.length > 0 && !selected && <div className="availability-empty" role="status">
        <strong>Choose a section to view its timetable.</strong>
        <p>Personal timetables cannot be shown because Northstar stores no student-to-section relationship. Select a section below; the choice is not saved as your section.</p>
        <div className="student-section-picker">
          {sections.map((section) => <button key={section.id} type="button" className="student-picker-button" onClick={() => onSectionChange(section.id)}>{section.code} · {section.name}</button>)}
        </div>
      </div>}

      {term && selected && <>
        <div className="availability-notice" role="status">
          {term.name} · {selected.code} · {selected.name}. Section timetable completeness: <strong>{scopeLabel}</strong>. {complete ? 'Periods without a recorded class are shown as free only because this section’s scope is complete or published.' : 'Periods without a recorded class are shown as unknown, not free.'}
        </div>
        <div className="student-legend" aria-label="Timetable legend">
          <span><i className="student-legend-swatch teaching" aria-hidden="true" /> Scheduled class</span>
          <span><i className="student-legend-swatch free" aria-hidden="true" /> Free academic period</span>
          <span><i className="student-legend-swatch unknown" aria-hidden="true" /> Unknown or incomplete</span>
        </div>

        {!termPeriods.length && <div className="availability-empty" role="status"><strong>No canonical periods are configured for this term.</strong><p>Period times are required before a timetable can be displayed.</p></div>}

        {viewMode === 'day' && termPeriods.length > 0 && <>
          <div className="student-toolbar student-date-nav">
            <button type="button" className="secondary-button" disabled={!canGoBack} onClick={() => changeDate(shiftCampusDate(date, -1))}>Previous day</button>
            <label>Timetable date<input type="date" value={date} min={term.starts_on} max={term.ends_on} onChange={(event) => changeDate(event.target.value)} /></label>
            <button type="button" className="secondary-button" disabled={!canGoForward} onClick={() => changeDate(shiftCampusDate(date, 1))}>Next day</button>
            <button type="button" className="text-button" onClick={() => changeDate(today)}>Today</button>
            <span className="student-date-label">{dateOnlyLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {timeZone}</span>
          </div>
          {!dateInTerm && <div className="availability-empty" role="status"><strong>No timetable applies to this date.</strong><p>Choose a date inside {term.starts_on} to {term.ends_on}. Dates outside the term are never shown as free.</p></div>}
          {dateInTerm && <ol className="student-period-list" aria-label="Daily section timetable">
            {day.rows.map((row) => {
              const isCurrent = row.period.id === currentPeriodId;
              const entry = row.entry;
              const room = entry ? roomFor(entry) : null;
              return <li className={`student-period-row ${row.status}${isCurrent ? ' current' : ''}`} key={row.period.id}>
                <div className="student-period-time">
                  <strong>{row.period.display_name}</strong>
                  <span>{shortTime(row.period.starts_at)}–{shortTime(row.period.ends_at)}</span>
                </div>
                <div className="student-period-body">
                  {row.status === 'teaching' && entry && <>
                    <div className="student-slot-head">
                      <strong>{subjectFor(entry)}</strong>
                      <span className="student-state teaching">Scheduled class</span>
                      {isCurrent && <span className="student-state current">Current period</span>}
                    </div>
                    <span className="student-slot-meta">{roomButton(room)}{' · '}{facultyFor(entry)}</span>
                  </>}
                  {row.status === 'free' && <>
                    <div className="student-slot-head"><strong>Free academic period</strong><span className="student-state free">No scheduled class</span></div>
                    <span className="student-slot-meta">No class is scheduled for {selected.code} in this complete section timetable scope. This does not indicate attendance or physical presence.</span>
                  </>}
                  {row.status === 'unknown' && <>
                    <div className="student-slot-head"><strong>Unknown</strong><span className="student-state unknown">Not established</span></div>
                    <span className="student-slot-meta">{complete ? (row.reason || 'No class is recorded, but availability could not be established.') : `This section’s timetable completeness is ${scopeLabel}. Periods without a recorded class are not treated as free.`}</span>
                  </>}
                </div>
              </li>;
            })}
          </ol>}
        </>}

        {viewMode === 'week' && termPeriods.length > 0 && <div className="student-week-scroll">
          <div className="student-week-grid" role="table" aria-label="Weekly section timetable">
            <div className="student-week-row" role="row">
              <div className="student-week-corner" role="columnheader">Period</div>
              {week.days.map((dayColumn) => <div className="student-week-head" role="columnheader" key={dayColumn.dayOfWeek}>
                <strong>{dayColumn.short}</strong>
                <small>{dateOnlyLabel(weekDateFor(dayColumn.dayOfWeek), { day: 'numeric' })}</small>
              </div>)}
            </div>
            {termPeriods.map((period) => <div className="student-week-row" role="row" key={period.id}>
              <div className="student-week-period" role="rowheader"><strong>{period.display_name}</strong><small>{shortTime(period.starts_at)}–{shortTime(period.ends_at)}</small></div>
              {week.days.map((dayColumn) => {
                const cell = dayColumn.cells.find((item) => item.period.id === period.id);
                const cellDateCandidate = weekDateFor(dayColumn.dayOfWeek);
                const cellDate = term && cellDateCandidate >= term.starts_on && cellDateCandidate <= term.ends_on ? cellDateCandidate : undefined;
                const cellEntry = cell?.entry || null;
                const cellRoom = cellEntry ? roomFor(cellEntry) : null;
                const cellIsCurrent = Boolean(currentPeriodId) && period.id === currentPeriodId && weekdayForDate(today) === dayColumn.dayOfWeek;
                const status = cell?.status || 'unknown';
                return <div className={`student-week-cell ${status}${cellIsCurrent ? ' current' : ''}`} role="cell" key={`${dayColumn.dayOfWeek}-${period.id}`} aria-label={`${dayColumn.label}, ${period.display_name}: ${status === 'teaching' ? 'scheduled class' : status === 'free' ? 'free academic period' : 'unknown'}`}>
                  {status === 'teaching' && cellEntry && <>
                    <strong>{subjectFor(cellEntry)}</strong>
                    {cellRoom ? <button type="button" className="student-link" onClick={() => onInspectRoom && onInspectRoom(cellRoom.id, { roomId: cellRoom.id, date: cellDate, termId })}>{cellRoom.code}</button> : <span>Room not recorded</span>}
                  </>}
                  {status === 'free' && <span className="student-week-slot">Free</span>}
                  {status === 'unknown' && <span className="student-week-slot">Unknown</span>}
                </div>;
              })}
            </div>)}
          </div>
        </div>}
      </>}
    </>}
  </div>;
}
