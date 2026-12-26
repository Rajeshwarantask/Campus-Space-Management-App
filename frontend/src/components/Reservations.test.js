import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Reservations from './Reservations';

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-03-02T08:00:00Z')); });
afterEach(() => jest.useRealTimers());

const rooms = [
  { id: 'r1', code: 'A101', name: 'Lecture Hall', category: 'classroom' },
  { id: 'r2', code: 'L201', name: 'Science Lab', category: 'laboratory' },
];
const ownUpcoming = { id: 'b1', user_id: 'u1', room_id: 'r1', title: 'Algorithms review', starts_at: '2026-03-02T09:00:00Z', ends_at: '2026-03-02T10:00:00Z', status: 'confirmed', confirmation_code: 'ABC123', purpose: 'Revision', booking_type: 'normal' };
const ownCurrent = { id: 'b2', user_id: 'u1', room_id: 'r2', title: 'Lab session', starts_at: '2026-03-02T07:30:00Z', ends_at: '2026-03-02T08:30:00Z', status: 'confirmed', confirmation_code: 'LAB999' };
const ownCompleted = { id: 'b3', user_id: 'u1', room_id: 'r1', title: 'Past reservation', starts_at: '2026-03-01T09:00:00Z', ends_at: '2026-03-01T10:00:00Z', status: 'confirmed', confirmation_code: 'OLD111' };
const ownCancelled = { id: 'b4', user_id: 'u1', room_id: 'r1', title: 'Cancelled reservation', starts_at: '2026-03-03T09:00:00Z', ends_at: '2026-03-03T10:00:00Z', status: 'cancelled', confirmation_code: 'CAN000' };
const otherBooking = { id: 'b5', user_id: 'u2', room_id: 'r1', title: 'Another user private meeting', starts_at: '2026-03-02T11:00:00Z', ends_at: '2026-03-02T12:00:00Z', status: 'confirmed', confirmation_code: 'OTHER1' };
const ownPending = { id: 'q1', user_id: 'u1', room_id: 'r2', title: 'Workshop request', starts_at: '2026-03-04T09:00:00Z', ends_at: '2026-03-04T10:00:00Z', status: 'pending', purpose: 'Workshop', category: 'event', created_at: '2026-03-01T10:00:00Z' };
const ownRejected = { id: 'q2', user_id: 'u1', room_id: 'r1', title: 'Rejected request', starts_at: '2026-03-05T09:00:00Z', ends_at: '2026-03-05T10:00:00Z', status: 'rejected', decision_reason: 'Room unavailable for that purpose', created_at: '2026-03-01T09:00:00Z' };
const otherRequest = { id: 'q3', user_id: 'u2', room_id: 'r1', title: 'Other user request', starts_at: '2026-03-06T09:00:00Z', ends_at: '2026-03-06T10:00:00Z', status: 'pending' };

const props = (overrides = {}) => ({
  bookings: [ownUpcoming, ownCurrent, ownCompleted, ownCancelled, otherBooking],
  requests: [ownPending, ownRejected, otherRequest],
  rooms,
  userId: 'u1',
  timeZone: 'UTC',
  onRefresh: jest.fn(),
  onCancel: jest.fn(),
  onCheckIn: jest.fn(),
  ...overrides,
});

test('shows only reservations and requests owned by the signed-in user', () => {
  render(<Reservations {...props()} />);
  expect(screen.getByText('Algorithms review')).toBeInTheDocument();
  expect(screen.getByText('Lab session')).toBeInTheDocument();
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.queryByText('Another user private meeting')).not.toBeInTheDocument();
  expect(screen.queryByText('Other user request')).not.toBeInTheDocument();
  expect(screen.getByText("Upcoming")).toHaveAttribute("data-status", "upcoming");
});

test('exposes check-in and cancel only for owned active confirmed reservations', () => {
  const input = props();
  render(<Reservations {...input} />);
  const checkIns = screen.getAllByRole('button', { name: /Check in/i });
  expect(checkIns.map((button) => button.getAttribute('aria-label'))).toEqual(['Check in Lab session', 'Check in Algorithms review']);
  fireEvent.click(screen.getByRole('button', { name: 'Check in Algorithms review' }));
  expect(input.onCheckIn).toHaveBeenCalledWith('ABC123');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel Algorithms review' }));
  expect(input.onCancel).toHaveBeenCalledWith(ownUpcoming);
  expect(screen.queryByRole('button', { name: 'Cancel Past reservation' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Cancel Cancelled reservation' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Check in Workshop request/i })).not.toBeInTheDocument();
});

test('filters by lifecycle and approval status with counts and distinct status presentation', () => {
  render(<Reservations {...props()} />);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'current' } });
  expect(screen.getByText('Lab session')).toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.getByText(/Awaiting administrator review. No room is reserved/i)).toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'rejected' } });
  expect(screen.getByText('Rejected request')).toBeInTheDocument();
  expect(screen.getByText(/Request rejected: Room unavailable for that purpose/i)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'cancelled' } });
  expect(screen.getByText('Cancelled reservation')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'completed' } });
  expect(screen.getByText('Past reservation')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'confirmed' } });
  expect(screen.getByText('Algorithms review')).toBeInTheDocument();
  expect(screen.queryByText('Cancelled reservation')).not.toBeInTheDocument();
  expect(screen.queryByText('Past reservation')).not.toBeInTheDocument();
});

test('filters by resource category and start date and can clear filters', () => {
  render(<Reservations {...props()} />);
  fireEvent.change(screen.getByLabelText('Resource category'), { target: { value: 'laboratory' } });
  expect(screen.getByText('Lab session')).toBeInTheDocument();
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Clear filters/i }));
  fireEvent.change(screen.getByLabelText('Starts on or after'), { target: { value: '2026-03-04' } });
  expect(screen.getByText('Workshop request')).toBeInTheDocument();
  expect(screen.getByText('Rejected request')).toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Clear filters/i })).toBeInTheDocument();
});

test('reports loading, source errors, request errors and empty ownership states', () => {
  const { rerender } = render(<Reservations {...props({ bookings: [], requests: [], loading: true })} />);
  expect(screen.getByText(/Loading your reservations/i)).toBeInTheDocument();
  rerender(<Reservations {...props({ bookings: [], requests: [], loading: false, error: 'Database unavailable' })} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/Reservations could not be loaded/i);
  rerender(<Reservations {...props({ bookings: [ownUpcoming], requests: [], requestsError: 'Requests offline' })} />);
  expect(screen.getByRole('alert')).toHaveTextContent(/Approval requests could not be loaded/i);
  rerender(<Reservations {...props({ userId: 'nobody', bookings: [ownUpcoming], requests: [ownPending] })} />);
  expect(screen.getByText(/No reservations to show/i)).toBeInTheDocument();
  expect(screen.queryByText('Algorithms review')).not.toBeInTheDocument();
});

test('orders active bookings and pending requests before recent history and opens details from titles', () => {
  const later = { ...ownUpcoming, id: 'later', title: 'Later meeting', starts_at: '2026-03-04T09:00:00Z', ends_at: '2026-03-04T10:00:00Z' };
  render(<Reservations {...props({ bookings: [ownCancelled, ownCompleted, later, ownUpcoming, ownCurrent] })} />);
  expect(screen.getAllByRole('heading', { level: 3 }).map(el => el.textContent)).toEqual([
    'Lab session', 'Algorithms review', 'Later meeting', 'Workshop request',
    'Rejected request', 'Cancelled reservation', 'Past reservation',
  ]);
  expect(screen.queryByText('Room messages')).not.toBeInTheDocument();
  expect(screen.queryByText('View details')).not.toBeInTheDocument();
  const title = screen.getByRole('button', { name: 'Algorithms review' });
  fireEvent.click(title);
  expect(title).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Purpose')).toBeVisible();
});
