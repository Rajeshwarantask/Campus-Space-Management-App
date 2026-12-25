import React, { useMemo, useState } from 'react';
import { campusDate, shiftCampusDate } from '../../domain/bookingWindow';
import {
  activePeriodsFor,
  currentPeriodState,
  facultyDayTimetable,
  facultyWeekTimetable,
  isCompleteScope,
  timetableScopeStatus,
  weekdayForDate,
} from '../../domain/teacherWorkspace';
import { dateOnlyLabel, shortTime } from './format';

export default function TeacherTimetable({
  academicData = {}, identity, term, termId, date, onDateChange,
  entries = [], entriesStatus = 'idle', entriesError = '',
  rooms = [], now = new Date(), timeZone,
  onYearChange, onTermChange, onRetry, onInspectRoom, onOpenSection,
}) {
  const [viewMode, setViewMode] = useState('day');
  const years = useMemo(() => academicData.years || [], [academicData.years]);
  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);
  const periodsAll = useMemo(() => academicData.periods || [], [academicData.periods]);
  const completeness = useMemo(() => academicData.completeness || [], [academicData.completeness]);
  const sectionsById = useMemo(() => new Map((academicData.sections || []).map((section) => [section.id, section])), [academicData.sections]);
  const roomsById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);
  const today = campusDate(now, timeZone);
  const yearId = term?.academic_year_id || years.find((year) => year.status === 'active')?.id || years[0]?.id || '';
  const yearTerms = terms.filter((item) => item.academic_year_id === yearId);
  const termPeriods = useMemo(() => activePeriodsFor(periodsAll, termId), [periodsAll, termId]);
  const entriesReady = entriesStatus === 'ready';
  const entriesLoading = entriesStatus === 'loading' || entriesStatus === 'idle';
  const facultyId = identity.facultyId;
  const day = useMemo(() => facultyDayTimetable({ facultyId, term, periods: periodsAll, entries, completeness, date, dataReady: entriesReady }), [facultyId, term, periodsAll, entries, completeness, date, entriesReady]);
  const week = useMemo(() => facultyWeekTimetable({ facultyId, term, periods: periodsAll, entries, completeness, dataReady: entriesReady }), [facultyId, term, periodsAll, entries, completeness, entriesReady]);
  const scopeStatus = timetableScopeStatus(completeness, termId, 'institution');
  const complete = isCompleteScope(scopeStatus);
  const current = currentPeriodState({ periods: termPeriods, now, timeZone });
  const currentPeriodId = date === today ? current.period?.id || null : null;
  const scopeLabel = String(scopeStatus).replaceAll('_', ' ');
  const dateInTerm = Boolean(term && date >= term.starts_on && date <= term.ends_on);
  const weekStart = shiftCampusDate(date, 1 - weekdayForDate(date));
  const weekDateFor = (dayOfWeek) => shiftCampusDate(weekStart, Number(dayOfWeek) - 1);
  const canGoBack = !term || date > term.starts_on;
  const canGoForward = !term || date < term.ends_on;
  const changeDate = (next) => { if (next) onDateChange(next); };
  const entryDetails = (entry) => ({
    subject: entry?.subject || 'Subject not recorded',
    section: entry?.section_id ? sectionsById.get(entry.section_id) || null : null,
    room: entry?.room_id ? roomsById.get(entry.room_id) || null : null,
  });
  const roomButton = (room, contextDate) => room
    ? <button type="button" className="teacher-link" onClick={() => onInspectRoom(room.id, { date: contextDate, termId, roomId: room.id })}>{room.code} · {room.name}</button>
    : <span>Room not recorded</span>;
  const sectionButton = (section) => section
    ? <button type="button" className="teacher-link" onClick={() => onOpenSection(section.id)}>{section.code} · {section.name}</button>
    : <span>Section not recorded</span>;

  return <div className="teacher-timetable">
    <div className="teacher-section-head">
      <div>
        <p className="eyebrow">MY TIMETABLE</p>
        <h2>Your teaching week.</h2>
        <p>Scheduled classes come from the shared academic timetable. This view is read-only and never changes institutional timetable records.</p>
      </div>
    </div>
    {entriesLoading && <div className="availability-empty" role="status"><strong>Loading this term&apos;s timetable…</strong><p>Periods and classes are not shown until the selected term timetable loads.</p></div>}
    {!entriesLoading && entriesError && <div className="teacher-alert" role="alert"><strong>Timetable unavailable.</strong> {entriesError}{onRetry && <button type="button" className="teacher-link" onClick={onRetry}>Retry</button>}</div>}
    {!entriesLoading && !entriesError && <>
      <div className="teacher-toolbar">
        <label>Academic year<select value={yearId} onChange={(event) => onYearChange(event.target.value)}><option value="">Choose a year</option>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
        <label>Term<select value={termId} onChange={(event) => onTermChange(event.target.value)}><option value="">Choose a term</option>{yearTerms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="teacher-view-toggle" role="group" aria-label="Timetable view">
          <button type="button" className={viewMode === 'day' ? 'active' : ''} aria-pressed={viewMode === 'day'} onClick={() => setViewMode('day')}>Day</button>
          <button type="button" className={viewMode === 'week' ? 'active' : ''} aria-pressed={viewMode === 'week'} onClick={() => setViewMode('week')}>Week</button>
        </div>
      </div>
      {viewMode === 'day' && <div className="teacher-toolbar teacher-date-nav">
        <button type="button" className="secondary-button" disabled={!canGoBack} onClick={() => changeDate(shiftCampusDate(date, -1))}>Previous day</button>
        <label>Timetable date<input type="date" value={date} min={term?.starts_on} max={term?.ends_on} onChange={(event) => changeDate(event.target.value)} /></label>
        <button type="button" className="secondary-button" disabled={!canGoForward} onClick={() => changeDate(shiftCampusDate(date, 1))}>Next day</button>
        <button type="button" className="text-button" onClick={() => changeDate(today)}>Today</button>
        <span className="teacher-date-label">{dateOnlyLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · {timeZone}</span>
      </div>}
      {!term && <div className="availability-empty" role="status"><strong>No academic term is configured.</strong><p>Choose an available term when one has been configured by an administrator.</p></div>}
      {term && <>
        <div className="availability-notice" role="status">
          Timetable completeness: <strong>{scopeLabel}</strong>. {complete ? 'Free periods are inferred only because this scope is complete or published.' : 'Periods without a recorded class are shown as unknown, not free.'}
        </div>
        <div className="teacher-legend" aria-label="Timetable legend">
          <span><i className="teacher-legend-swatch teaching" aria-hidden="true" /> Scheduled class</span>
          <span><i className="teacher-legend-swatch free" aria-hidden="true" /> Free academic period</span>
          <span><i className="teacher-legend-swatch unknown" aria-hidden="true" /> Unknown or incomplete</span>
        </div>
        {!termPeriods.length && <div className="availability-empty" role="status"><strong>No canonical periods are configured for this term.</strong><p>Period times are required before a timetable can be displayed.</p></div>}
        {viewMode === 'day' && termPeriods.length > 0 && !dateInTerm && <div className="availability-empty" role="status"><strong>No timetable applies to this date.</strong><p>Choose a date inside {term.starts_on} to {term.ends_on}. Dates outside the term are never shown as free.</p></div>}
        {viewMode === 'day' && termPeriods.length > 0 && dateInTerm && <ol className="teacher-period-list" aria-label="Daily teaching timetable">
          {day.rows.map((row) => {
            const isCurrent = row.period.id === currentPeriodId;
            const details = row.entry ? entryDetails(row.entry) : null;
            return <li className={`teacher-period-row ${row.status}${isCurrent ? ' current' : ''}`} key={row.period.id}>
              <div className="teacher-period-time">
                <strong>{row.period.display_name}</strong>
                <span>{shortTime(row.period.starts_at)}–{shortTime(row.period.ends_at)}</span>
              </div>
              <div className="teacher-period-body">
                {row.status === 'teaching' && details && <>
                  <div className="teacher-slot-head">
                    <strong>{details.subject}</strong>
                    <span className="teacher-state teaching">Scheduled class</span>
                    {isCurrent && <span className="teacher-state current">Current period</span>}
                  </div>
                  <span className="teacher-slot-meta">{sectionButton(details.section)}{' · '}{roomButton(details.room, date)}</span>
                </>}
                {row.status === 'free' && <>
                  <div className="teacher-slot-head"><strong>Free academic period</strong><span className="teacher-state free">No scheduled class</span></div>
                  <span className="teacher-slot-meta">No class is scheduled in this complete timetable scope. This does not indicate physical presence.</span>
                </>}
                {row.status === 'unknown' && <>
                  <div className="teacher-slot-head"><strong>Unknown</strong><span className="teacher-state unknown">Not established</span></div>
                  <span className="teacher-slot-meta">{complete ? (row.reason || 'No assignment is recorded, but availability could not be established.') : `Timetable completeness is ${scopeLabel}. Periods without a recorded class are not treated as free.`}</span>
                </>}
              </div>
            </li>;
          })}
        </ol>}
        {viewMode === 'week' && termPeriods.length > 0 && <div className="teacher-week-scroll">
          <div className="teacher-week-grid" role="table" aria-label="Weekly teaching timetable">
            <div className="teacher-week-row" role="row">
              <div className="teacher-week-corner" role="columnheader">Period</div>
              {week.days.map((dayColumn) => <div className="teacher-week-head" role="columnheader" key={dayColumn.dayOfWeek}>
                <strong>{dayColumn.short}</strong>
                <small>{dateOnlyLabel(weekDateFor(dayColumn.dayOfWeek), { day: 'numeric' })}</small>
              </div>)}
            </div>
            {termPeriods.map((period) => <div className="teacher-week-row" role="row" key={period.id}>
              <div className="teacher-week-period" role="rowheader"><strong>{period.display_name}</strong><small>{shortTime(period.starts_at)}–{shortTime(period.ends_at)}</small></div>
              {week.days.map((dayColumn) => {
                const cell = dayColumn.cells.find((item) => item.period.id === period.id);
                const cellDateCandidate = weekDateFor(dayColumn.dayOfWeek);
                const cellDate = term && cellDateCandidate >= term.starts_on && cellDateCandidate <= term.ends_on ? cellDateCandidate : undefined;
                const cellDetails = cell?.entry ? entryDetails(cell.entry) : null;
                const cellIsCurrent = Boolean(currentPeriodId) && period.id === currentPeriodId && weekdayForDate(today) === dayColumn.dayOfWeek;
                const status = cell?.status || 'unknown';
                return <div className={`teacher-week-cell ${status}${cellIsCurrent ? ' current' : ''}`} role="cell" key={`${dayColumn.dayOfWeek}-${period.id}`} aria-label={`${dayColumn.label}, ${period.display_name}: ${status === 'teaching' ? 'scheduled class' : status === 'free' ? 'free academic period' : 'unknown'}`}>
                  {status === 'teaching' && cellDetails && <>
                    <strong>{cellDetails.subject}</strong>
                    <span>{cellDetails.section?.code || 'Section'}</span>
                    {cellDetails.room ? <button type="button" className="teacher-link" onClick={() => onInspectRoom(cellDetails.room.id, { roomId: cellDetails.room.id, date: cellDate, termId })}>{cellDetails.room.code}</button> : <span>Room not recorded</span>}
                  </>}
                  {status === 'free' && <span className="teacher-week-slot">Free</span>}
                  {status === 'unknown' && <span className="teacher-week-slot">Unknown</span>}
                </div>;
              })}
            </div>)}
          </div>
        </div>}
        {viewMode === 'week' && week.days.length === 0 && <div className="availability-empty" role="status"><strong>Weekly timetable unavailable.</strong><p>{week.reason || 'The selected term timetable could not be evaluated.'}</p></div>}
      </>}
    </>}
  </div>;
}
