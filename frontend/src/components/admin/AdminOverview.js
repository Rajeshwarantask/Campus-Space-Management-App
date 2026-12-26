import React, { useMemo } from 'react';
import { PageHead } from '../ui';

const activeReservation = (booking) => ['confirmed', 'checked_in'].includes(booking?.status);

function Stat({ label, value, hint, available = true }) {
  return (
    <div className="admin-stat">
      <p className="eyebrow">{label}</p>
      <strong>{available ? value : 'Unavailable'}</strong>
      {hint ? <span className="muted">{hint}</span> : null}
    </div>
  );
}

/*
 * Institution-wide operational overview for the Administrator, built only from records the
 * account can read. Missing data is shown as unavailable rather than as zero.
 */
export default function AdminOverview({ academicData = {}, academicSchema = {}, rooms = [], bookings = [], requests = [], onNavigate }) {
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
  const activeBookings = bookings.filter(activeReservation);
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

  if (!available) {
    return (
      <section className="page-content admin-overview">
        <PageHead title="Institution overview" actions={<span className="pill mint">Administrator</span>} />
        <div className="utilization-card">
          <p className="eyebrow">ACADEMIC RECORDS UNAVAILABLE</p>
          <p>{academicSchema.error || 'Institutional records could not be loaded. Counts are not shown rather than shown as zero.'}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="page-content admin-overview">
      <PageHead title="Institution overview" actions={<span className="pill mint">Administrator</span>} />
      <div className="admin-stat-grid" aria-label="Institutional totals">
        <Stat label="Departments" value={departments.length} hint={departments.map((department) => department.code).join(' · ')} />
        <Stat label="Programmes" value={programmes.length} hint={`${cohorts.length} admission cohorts`} />
        <Stat label="Faculty" value={faculty.length} hint={`Across ${departments.length} department${departments.length === 1 ? '' : 's'}`} />
        <Stat label="Students" value={students.length} hint="Registered student identities" />
        <Stat label="Academic sections" value={sections.length} hint={activeTerm ? `${activeYear?.name || 'Active year'} · ${activeTerm.name}` : 'No active term'} />
        <Stat label="Campus resources" value={activeRooms.length} hint={`${activeRooms.filter((room) => room.category === 'classroom').length} classrooms · ${activeRooms.filter((room) => room.category === 'laboratory').length} laboratories · ${activeRooms.filter((room) => room.category === 'seminar_hall').length} seminar halls`} />
        <Stat label="Reservations" value={activeBookings.length} hint={`${bookings.length} records · ${pendingRequests.length} pending request${pendingRequests.length === 1 ? '' : 's'}`} />
        <Stat label="Academic terms" value={terms.length} hint={activeTerm ? `Active: ${activeTerm.name}` : 'No active term configured'} />
      </div>

      <div className="admin-grid">
        <div className="utilization-card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">DEPARTMENTS</p>
              <h3>Academic structure</h3>
            </div>
            <button type="button" className="secondary-button" onClick={() => onNavigate && onNavigate('academic')}>Open academics</button>
          </div>
          {departments.length === 0 ? <p className="muted">No departments are configured.</p> : departments.map((department) => (
            <div className="empty-row" key={department.id}>
              <div>
                <strong>{department.code} · {department.name}</strong>
                <p>{facultyByDept.get(department.id) || 0} faculty · {studentsByDept.get(department.id) || 0} students</p>
              </div>
            </div>
          ))}
        </div>
        <div className="utilization-card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">PEOPLE</p>
              <h3>Institutional identities</h3>
            </div>
            <button type="button" className="secondary-button" onClick={() => onNavigate && onNavigate('users')}>Open people</button>
          </div>
          <div className="empty-row">
            <div>
              <strong>{faculty.length} faculty identities</strong>
              <p>Departments, teaching assignments and account status are managed in People.</p>
            </div>
          </div>
          <div className="empty-row">
            <div>
              <strong>{students.length} student identities</strong>
              <p>Enrolments follow the authoritative section and admission cohort.</p>
            </div>
          </div>
          <div className="empty-row">
            <div>
              <strong>{activeBookings.length} active reservations</strong>
              <p>Reservation records remain owned by their booking account.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
