import React, { useMemo } from 'react';
import { Users, GraduationCap, Building2, CalendarCheck } from 'lucide-react';
import './AdminOverview.css';


function Stat({ label, value, icon: Icon, tone, onClick }) {
  const Tile = onClick ? 'button' : 'div';
  return <Tile type={onClick ? 'button' : undefined} onClick={onClick} className={`stat-tile stat-tile--${tone}`}>
    <span className="stat-icon"><Icon size={18} aria-hidden="true" /></span>
    <strong className="stat-value">{value ?? '—'}</strong>
    <span className="stat-label">{label}</span>
  </Tile>;
}

function RoomChart({ rooms }) {
  const categories = [
    ['classroom', 'Classrooms', '#7153b6'],
    ['laboratory', 'Laboratories', '#35857c'],
    ['seminar_hall', 'Seminar halls', '#d78b38'],
    ['other', 'Other', '#a8a3b7'],
  ];
  const counts = [0, 0, 0, 0];
  rooms.forEach(room => {
    const index = categories.findIndex(([key]) => key === room.category);
    counts[index < 0 ? 3 : index]++;
  });
  let edge = 0;
  const stops = categories.map(([, , color], index) => {
    const start = edge;
    edge += counts[index] / (rooms.length || 1) * 100;
    return `${color} ${start}% ${edge}%`;
  });
  return <div className="room-breakdown">
    <div className="room-ring" style={{ background: rooms.length ? `conic-gradient(${stops.join(',')})` : 'var(--line)' }}>
      <div><strong>{rooms.length}</strong>Rooms</div>
    </div>
    <ul>{categories.map(([key, label, color], index) => <li key={key}>
      <i style={{ background: color }} />{label}<strong>{counts[index]}</strong>
    </li>)}</ul>
  </div>;
}

/*
 * Institution-wide operational overview for the Administrator, built only from records the
 * account can read. Missing data is shown as unavailable rather than as zero.
 */
export default function AdminOverview({ academicData = {}, academicSchema = {}, rooms = [], bookings = [], requests = [], bookingsError, requestsError, onNavigate, upcomingMeetingCount, personalPreview, onMeetings }) {
  const available = Boolean(academicSchema.available) && !academicSchema.academicDataError;
  const departments = useMemo(() => academicData.departments || [], [academicData.departments]);
  const programmes = useMemo(() => academicData.programmes || [], [academicData.programmes]);
  const cohorts = useMemo(() => academicData.cohorts || [], [academicData.cohorts]);
  const sections = useMemo(() => academicData.sections || [], [academicData.sections]);
  const faculty = useMemo(() => academicData.facultyProfiles || [], [academicData.facultyProfiles]);
  const students = useMemo(() => academicData.studentProfiles || [], [academicData.studentProfiles]);
  const terms = useMemo(() => academicData.terms || [], [academicData.terms]);
  const years = useMemo(() => academicData.years || [], [academicData.years]);
  const activeTerm = terms.find((term) => term.status === 'active') || null;
  const activeYear = years.find((year) => year.status === 'active') || null;
  const activeRooms = rooms.filter((room) => room.is_active !== false);
  const pendingRequests = requests.filter((request) => request.status === 'pending');

  const studentsByDept = useMemo(() => {
    const programmeById = new Map(programmes.map((programme) => [programme.id, programme]));
    const cohortById = new Map(cohorts.map((cohort) => [cohort.id, cohort]));
    const counts = new Map(departments.map((department) => [department.id, 0]));
    students.forEach((student) => {
      const cohort = cohortById.get(student.admission_cohort_id);
      const programme = cohort ? programmeById.get(cohort.programme_id) : null;
      if (programme && counts.has(programme.department_id)) counts.set(programme.department_id, counts.get(programme.department_id) + 1);
    });
    return counts;
  }, [students, programmes, cohorts, departments]);

  const facultyByDept = useMemo(() => {
    const counts = new Map(departments.map((department) => [department.id, 0]));
    faculty.forEach((person) => {
      if (counts.has(person.department_id)) counts.set(person.department_id, counts.get(person.department_id) + 1);
    });
    return counts;
  }, [faculty, departments]);

  if (!available) return <section className="page-content" role="alert">
    {academicSchema.error || 'Academic records unavailable.'}
  </section>;

  const structureReady = academicData.structure?.available !== false;
  const peak = Math.max(1, ...facultyByDept.values(), ...studentsByDept.values());
  const termLabel = [activeYear?.name, activeTerm?.name].filter(Boolean).join(' · ');
  return <section className="page-content admin-overview">
    <div className="stat-strip" role="group" aria-label="Institutional totals">
      <Stat label="Faculty" value={faculty.length} icon={Users} tone="lavender" />
      <Stat label="Students" value={students.length} icon={GraduationCap} tone="powder" />
      <Stat label="Active rooms" value={academicSchema.roomDataError ? null : activeRooms.length} icon={Building2} tone="sage" />
      <Stat label="Upcoming meetings" value={upcomingMeetingCount} onClick={onMeetings} icon={CalendarCheck} tone="butter" />
    </div>

    {personalPreview}

    <div className="overview-charts">
      <section className="overview-block">
        <header><h2>People by department</h2>
          <button className="text-button" onClick={() => onNavigate('users')}>Open people →</button>
        </header>
        {!structureReady ? <p>Departments unavailable</p> : !departments.length ? <p>No departments</p> : <>
          <div className="chart-key"><span>Faculty</span><span>Students</span></div>
          <div className="department-bars" role="region" aria-label="Department counts" tabIndex={0}>
            {departments.map(dept => <div className="department-bar" key={dept.id}>
              <strong>{dept.code} · {dept.name}</strong>
              {[facultyByDept, studentsByDept].map((counts, i) => <div key={i} className="bar-track">
                <div><i style={{ width: `${100 * counts.get(dept.id) / peak}%` }} /></div>
                <span><span className="sr-only">{i ? 'Students' : 'Faculty'} </span>{counts.get(dept.id)}</span>
              </div>)}
            </div>)}
          </div>
        </>}
      </section>
      <section className="overview-block">
        <header><h2>Room types</h2>
          <button className="text-button" onClick={() => onNavigate('rooms')}>Search rooms →</button>
        </header>
        {academicSchema.roomDataError ? <p>Room data unavailable</p> : <RoomChart rooms={activeRooms} />}
      </section>
    </div>

    <section className="overview-block">
      <header><h2>Academic structure</h2><span>{termLabel}</span>
        <button className="text-button" onClick={() => onNavigate('academic')}>Open academics →</button>
      </header>
      <dl className="overview-counts">
        {[
          ['Departments', structureReady ? departments.length : '—'],
          ['Programmes', structureReady ? programmes.length : '—'],
          ['Cohorts', structureReady ? cohorts.length : '—'],
          ['Sections', sections.length], ['Terms', terms.length],
        ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
      </dl>
    </section>
    <div className="overview-bookings">
      <strong>Reservations</strong>
      <span>{bookingsError ? 'Unavailable' : `${bookings.length} total`}</span>
      <span>{requestsError ? 'Requests unavailable' : `${pendingRequests.length} pending requests`}</span>
      <button className="text-button" onClick={() => onNavigate('admin')}>Review requests →</button>
    </div>
  </section>;
}
