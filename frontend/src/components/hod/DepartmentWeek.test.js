import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import DepartmentWeek from './DepartmentWeek';

const props = {
  scope: { departmentId: 'dept', members: { roomIds: ['r1', 'r2'], facultyIds: ['f'] } },
  rooms: [{ id: 'r1', code: 'B701', floor: 7 }, { id: 'r2', code: 'B801', floor: 8 }],
  today: '2026-03-02', timeZone: 'UTC', term: { id: 't' }, ready: true,
  entries: [{ faculty_id: 'f', term_id: 't', day_of_week: 1, room_id: 'r1', starts_at: '09:00', ends_at: '10:00' }],
  academicData: { facultyProfiles: [{ id: 'f', display_name: 'Dr John' }] },
};
const slot = { day: props.today, term: 't', period: 1, start: '09:00', end: '10:00' };

test('reports unknown slots separately and filters the selected period by floor', async () => {
  const load = async () => ({ data: { department: 'dept', events: [], slots: [
    { ...slot, room: 'r1', status: 'occupied' }, { ...slot, room: 'r2', status: 'unknown' },
  ] } });
  render(<DepartmentWeek {...props} load={load} />);
  expect(await screen.findByText(/1 occupied of 2 room-periods · 1 unknown/)).toBeInTheDocument();
  expect(screen.getByText(/Dr John · occupied · B701/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Floor'), { target: { value: '8' } });
  expect(screen.getByText(/0 occupied of 1 room-periods · 1 unknown/)).toBeInTheDocument();
});

test('rejects reports for a different department', async () => {
  const load = async () => ({ data: { department: 'other', slots: [], events: [{ title: 'Private' }] } });
  render(<DepartmentWeek {...props} eventsOnly load={load} />);
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByText(/Private/)).toBeNull();
});
