import React from 'react';
import { render, screen, within } from '@testing-library/react';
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

test('failed inventory and booking reads are not reported as zero', () => {
  render(<AdminOverview academicSchema={{ available: true, roomDataError: 'offline' }} bookingsError="offline" />);
  expect(screen.getByText('Room data unavailable')).toBeInTheDocument();
  expect(screen.getByText('Confirmed & checked in').parentElement).toHaveTextContent('—');
});
