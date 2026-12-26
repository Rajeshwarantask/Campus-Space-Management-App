import React from 'react';

export default function AvailabilityBadge({ result }) {
  const label = result.suitable ? 'Free'
    : result.status === 'occupied' ? 'Occupied'
    : result.status === 'operationally_unavailable' || result.reservation.status === 'protected'
      ? 'Unavailable' : 'Unknown';
  return <span className="booking-state" data-status={label}>{label}</span>;
}
