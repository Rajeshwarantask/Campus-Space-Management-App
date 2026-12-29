import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import AdminOverview from './AdminOverview';

test('room chart accounts for uncategorized inventory and excludes inactive rooms', () => {
  render(<AdminOverview academicSchema={{ available: true }} rooms={[
    { category: 'classroom', is_active: true }, { category: null, is_active: true },
    { category: 'classroom', is_active: false },
  ]} />);
  const chart = within(screen.getByRole('list'));
  expect(chart.getByText('Classrooms')).toHaveTextContent('Classrooms1');
  expect(chart.getByText('Other')).toHaveTextContent('Other1');
});

test('unavailable inventory and meeting counts stay unknown', () => {
  render(<AdminOverview academicSchema={{ available: true, roomDataError: 'offline' }} bookingsError="offline" />);
  expect(screen.getByText('Room data unavailable')).toBeInTheDocument();
  expect(screen.getByText('Upcoming meetings').parentElement).toHaveTextContent('—');
});

test('upcoming meetings opens the calendar and personal previews follow the totals', () => {
  const onMeetings = jest.fn();
  render(<AdminOverview academicSchema={{ available: true }} upcomingMeetingCount={5}
    onMeetings={onMeetings} personalPreview={<div>Reminders and notes</div>} />);
  const meetings = screen.getByRole('button', { name: /5 Upcoming meetings/ });
  expect(meetings.closest('.overview-stats').nextElementSibling).toHaveTextContent('Reminders and notes');
  fireEvent.click(meetings);
  expect(onMeetings).toHaveBeenCalledTimes(1);
});
