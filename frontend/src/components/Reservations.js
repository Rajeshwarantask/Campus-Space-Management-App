import React, { useMemo, useState } from 'react';
import { campusDate } from '../domain/bookingWindow';
import { reservationLifecycle } from '../domain/teacherWorkspace';
import { ChevronDown } from 'lucide-react';
import useIncrementalList from './ui/useIncrementalList';
import './Reservations.css';

const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
const FILTERS = [['all', 'All'], ['upcoming', 'Upcoming'], ['current', 'Current'], ['pending', 'Pending'], ['confirmed', 'Confirmed'], ['completed', 'Ended'], ['cancelled', 'Cancelled'], ['rejected', 'Rejected']];

const validDate = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

function formatInstant(value, timeZone, options) {
  const date = validDate(value);
  return date ? new Intl.DateTimeFormat('en-US', { timeZone, ...options }).format(date) : 'Unavailable';
}

export default function Reservations({ bookings = [], requests = [], rooms = [], userId, loading = false, error = '', requestsError = '', timeZone = DEFAULT_TIME_ZONE, onRefresh, onCancel, onCheckIn, embedded = false }) {
  const [filter, setFilter] = useState('all');
  const [category, setCategory] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [expanded, setExpanded] = useState(null);
  const now = new Date();
  const roomById = useMemo(() => new Map(rooms.map((room) => [room.id, room])), [rooms]);

  const items = useMemo(() => {
    if (!userId) return [];
    const ownBookings = bookings.filter((booking) => booking && booking.user_id === userId)
      .map((booking) => ({ kind: 'booking', key: `booking-${booking.id}`, record: booking, startsAt: booking.starts_at, endsAt: booking.ends_at }));
    const ownRequests = requests.filter((request) => request && request.user_id === userId)
      .map((request) => ({ kind: 'request', key: `request-${request.id}`, record: request, startsAt: request.starts_at, endsAt: request.ends_at }));
    return [...ownBookings, ...ownRequests].filter((item) => validDate(item.startsAt));
  }, [bookings, requests, userId]);

  const lifecycle = (booking) => reservationLifecycle(booking, now);
  const matchesStatus = (item, value) => {
    if (value === 'all') return true;
    const record = item.record;
    if (item.kind === 'booking') {
      const stage = lifecycle(record);
      if (value === 'upcoming') return stage === 'upcoming' && record.status !== 'cancelled';
      if (value === 'current') return stage === 'current' && record.status !== 'cancelled';
      if (value === 'confirmed') return ['confirmed', 'checked_in'].includes(record.status) && stage !== 'completed';
      if (value === 'completed') return stage === 'completed' && record.status !== 'cancelled';
      if (value === 'cancelled') return record.status === 'cancelled';
      return false;
    }
    if (value === 'pending') return record.status === 'pending';
    if (value === 'rejected') return record.status === 'rejected';
    if (value === 'cancelled') return record.status === 'cancelled';
    return false;
  };
  const matchesCategory = (item, value) => {
    if (value === 'all') return true;
    const roomCategory = roomById.get(item.record.room_id)?.category || null;
    return value === 'unclassified' ? !roomCategory : roomCategory === value;
  };
  const matchesDate = (item, value) => {
    if (!value) return true;
    const date = validDate(item.startsAt);
    return Boolean(date) && campusDate(date, timeZone) >= value;
  };
  const countFor = (value) => items.filter((item) => matchesStatus(item, value)).length;
  const priority = item => {
    if (item.kind === 'request') return item.record.status === 'pending' ? 2 : 3;
    const stage = lifecycle(item.record);
    return stage === 'current' ? 0 : stage === 'upcoming' ? 1 : 3;
  };
  const visible = items.filter((item) => matchesStatus(item, filter) && matchesCategory(item, category) && matchesDate(item, fromDate))
    .sort((left, right) => {
      const rank = priority(left);
      const groupOrder = rank - priority(right);
      if (groupOrder) return groupOrder;
      const byDate = new Date(left.startsAt) - new Date(right.startsAt);
      return rank === 3 ? -byDate : byDate;
    });
  const bookingItems = items.filter((item) => item.kind === 'booking');
  const list = useIncrementalList(visible, `${filter}|${category}|${fromDate}`);
  const filtersActive = filter !== 'all' || category !== 'all' || fromDate !== '';
  const clearFilters = () => { setFilter('all'); setCategory('all'); setFromDate(''); };
  const nameForRoom = (item) => { const room = roomById.get(item.record.room_id); return room ? `${room.code} · ${room.name}` : 'Room details unavailable'; };
  const rangeLabel = (record) => `${formatInstant(record.starts_at, timeZone, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · ${formatInstant(record.starts_at, timeZone, { hour: 'numeric', minute: '2-digit' })}–${formatInstant(record.ends_at, timeZone, { hour: 'numeric', minute: '2-digit' })}`;

  return <section className={embedded ? 'reservation-workspace embedded' : 'page-content reservation-workspace'}>
    {embedded && <h2>Reservations</h2>}
    <div className="reservation-controls" aria-label="Filter reservations">
      <div className="reservation-selects">
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}>
          {FILTERS.map(([value, label]) => <option key={value} value={value}>{label} · {countFor(value)}</option>)}
        </select></label>
        <label>Resource category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option><option value="classroom">Classroom</option><option value="laboratory">Laboratory</option><option value="seminar_hall">Seminar hall</option><option value="unclassified">Unclassified or unavailable</option></select></label>
        <label>Starts on or after<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
        {onRefresh && <button className="secondary-button" type="button" onClick={onRefresh} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>}
        {filtersActive && <button type="button" className="text-button" onClick={clearFilters}>Clear filters</button>}
      </div>
    </div>
    {error && bookingItems.length === 0 && !loading && <div className="reservation-error" role="alert">Reservations could not be loaded. {onRefresh ? 'Use Refresh reservations to try again.' : 'Try again later.'}</div>}
    {error && bookingItems.length > 0 && <div className="reservation-warning" role="alert">Reservations may be incomplete because they could not be refreshed.</div>}
    {requestsError && <div className="reservation-warning" role="alert">Approval requests could not be loaded. Pending and rejected requests may be missing.</div>}
    {loading && items.length === 0 ? <div className="empty-state" role="status"><h3>Loading your reservations…</h3></div>
      : visible.length ? <div className="booking-list" role="region" aria-label="My reservations" tabIndex={0} key={`${filter}|${category}|${fromDate}`}>
        {list.visible.map((item) => {
          const record = item.record;
          const isBooking = item.kind === 'booking';
          const stage = isBooking ? lifecycle(record) : record.status;
          const isOpen = expanded === item.key;
          const actionsAllowed = isBooking && record.status === 'confirmed' && stage !== 'completed' && stage !== 'cancelled';
          return <article className="booking-row reservation-row" data-stage={stage} key={item.key}>
            <div className="date-block"><strong>{formatInstant(item.startsAt, timeZone, { day: '2-digit' })}</strong><span>{formatInstant(item.startsAt, timeZone, { month: 'short' }).toUpperCase()}</span></div>
            <div className="booking-info">
              <div className="booking-title">
                <h3>
                  <button type="button" className="reservation-title" aria-expanded={isOpen}
                    onClick={() => setExpanded(isOpen ? null : item.key)}>
                    {record.title || (isBooking ? 'Room reservation' : 'Reservation request')}
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                </h3>
                <span className="booking-state" data-status={stage}>
                  {({ current: 'In progress', completed: 'Completed', upcoming: 'Upcoming' })[stage] || stage}
                </span>
              </div>
              <p>{nameForRoom(item)} · {rangeLabel(record)}</p>
              {isBooking
                ? <small>Confirmation <strong>{record.confirmation_code || 'Not available'}</strong></small>
                : record.status === 'pending'
                  ? <small>Awaiting administrator review. No room is reserved until the request is approved.</small>
                  : record.status === 'rejected'
                    ? <small>Request rejected{record.decision_reason ? `: ${record.decision_reason}` : '.'}</small>
                    : record.status === 'approved'
                      ? <small>Request approved. A confirmed booking is listed separately when one was created.</small>
                      : <small>Request {String(record.status || 'recorded').replaceAll('_', ' ')}.</small>}
              {isOpen && <div className="reservation-details">
                <span><strong>Purpose</strong>{record.purpose || 'Not provided'}</span>
                <span><strong>Type</strong>{isBooking ? (record.booking_type || 'standard').replaceAll('_', ' ') : (record.category || 'approval request').replaceAll('_', ' ')}</span>
                {isBooking && record.checked_in_at && <span><strong>Checked in</strong>{formatInstant(record.checked_in_at, timeZone, { month: 'short', day: 'numeric' })} · {formatInstant(record.checked_in_at, timeZone, { hour: 'numeric', minute: '2-digit' })}</span>}
                {!isBooking && record.created_at && <span><strong>Submitted</strong>{formatInstant(record.created_at, timeZone, { month: 'short', day: 'numeric' })}</span>}
              </div>}
            </div>
            {actionsAllowed && <div className="booking-actions">
              {record.confirmation_code && onCheckIn && <button type="button" className="checkin-button" aria-label={`Check in ${record.title || 'reservation'}`} onClick={() => onCheckIn(record.confirmation_code)}>Check in</button>}
              {onCancel && <button type="button" className="cancel-button" aria-label={`Cancel ${record.title || 'reservation'}`} onClick={() => onCancel(record)}>Cancel</button>}
            </div>}
          </article>;
        })}
        {list.hasMore && <div className="reservation-more"><span>Showing {list.visible.length} of {list.total} reservations</span><button type="button" className="secondary-button" onClick={list.showMore}>Show more reservations</button></div>}
      </div>
      : <div className="empty-state"><span>▣</span><h3>{filtersActive ? 'No reservations match these filters.' : 'No reservations to show.'}</h3><p>{filtersActive ? 'Try another status, category or date.' : 'Reserve a room when you are ready to get started.'}</p></div>}
    {bookingItems.length > 0 && !items.some((item) => item.kind === 'request') && requests.length > 0 && requestsError && <p className="reservation-footnote">Requests are hidden because their source could not be loaded.</p>}
  </section>;
}
