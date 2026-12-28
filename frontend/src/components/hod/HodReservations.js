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
        <p>Department reservations restricted</p>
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
            <li>Your bookings and requests</li>
            <li>Room reservation status</li>
            <li>Room search and booking</li>
          </ul>
        </div>
        <div>
          <h4>Not available here</h4>
          <ul className="hod-limits">
            <li>Department booking lists</li>
            <li>Booking approvals and overrides</li>
            <li>Unverified department attribution</li>
          </ul>
        </div>
      </div>
      <div className="hod-actions">
        {onOpenMyBookings && <button type="button" className="secondary-button" onClick={onOpenMyBookings}>Open my reservations →</button>}
        {onOpenRooms && <button type="button" className="secondary-button" onClick={onOpenRooms}>Open rooms and laboratories →</button>}
        {onOpenMonitor && <button type="button" className="secondary-button" onClick={onOpenMonitor}>Open live department monitor →</button>}
      </div>
      <p className="hod-note">Booking checks apply</p>
    </section>}
  </div>;
}
