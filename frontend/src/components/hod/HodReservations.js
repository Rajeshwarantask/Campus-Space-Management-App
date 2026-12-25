import React from 'react';
import { departmentReservationMonitoring, departmentRelationshipReport } from '../../domain/hodWorkspace';

export default function HodReservations({ scope, onOpenMyBookings, onOpenRooms, onOpenMonitor }) {
  const monitoring = departmentReservationMonitoring({ scope });
  const reservationsRelationship = departmentRelationshipReport(scope).find((item) => item.key === 'reservations');
  const restricted = monitoring.status !== 'granted';

  return <div className="hod-reservations">
    <div className="hod-section-head">
      <div>
        <p className="eyebrow">RESERVATIONS</p>
        <h2>Department reservation monitoring.</h2>
        <p>Department reservation visibility depends on an authorized department-scoped data source. Personal reservations keep their existing owner-only boundary and the shared booking flow remains the only way to create a reservation.</p>
      </div>
    </div>

    {restricted && <section className="hod-card hod-restricted" aria-labelledby="hod-reservation-restricted-heading">
      <p className="eyebrow">RESTRICTED</p>
      <h3 id="hod-reservation-restricted-heading">Department-wide reservation visibility is restricted</h3>
      <p className="hod-muted">{monitoring.reason}</p>
      <p className="hod-note">Required dependency: {reservationsRelationship?.requirement || 'A server-side department-scoped reservation policy.'}</p>
      <div className="hod-restriction-grid">
        <div>
          <h4>Permitted today</h4>
          <ul className="hod-limits">
            <li>Your own reservations and approval requests in My bookings, filtered to your signed-in account exactly as before.</li>
            <li>Room-level reservation evidence in the Live Department Monitor and Rooms and Laboratories, limited to records visible to your account and the existing availability search.</li>
            <li>Shared availability search and booking in Book a room, Search resources and Academic Planning.</li>
          </ul>
        </div>
        <div>
          <h4>Not available here</h4>
          <ul className="hod-limits">
            <li>Department-wide reservation lists, upcoming and active reservation registers, and pending approval requests.</li>
            <li>HOD approval, cancellation, modification or override actions — none are implemented.</li>
            <li>Attributing a reservation to a department from a requester’s display name or from the department associated with a classroom.</li>
          </ul>
        </div>
      </div>
      <div className="hod-actions">
        {onOpenMyBookings && <button type="button" className="secondary-button" onClick={onOpenMyBookings}>Open my reservations →</button>}
        {onOpenRooms && <button type="button" className="secondary-button" onClick={onOpenRooms}>Open rooms and laboratories →</button>}
        {onOpenMonitor && <button type="button" className="secondary-button" onClick={onOpenMonitor}>Open live department monitor →</button>}
      </div>
      <p className="hod-note">The existing reserve_booking function remains authoritative for every reservation. The HOD Workspace never submits, approves, modifies or cancels a reservation, and it never widens the personal Reservations component beyond the signed-in account.</p>
    </section>}
  </div>;
}
