import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { supabase } from '../lib/supabase';
import Meetings from './Meetings';

afterEach(() => jest.restoreAllMocks());

test('students see invitations without organizer actions', () => {
  const rows = [{ id: 'm', title: 'Review', starts_at: '2099-04-01T09:00Z', ends_at: '2099-04-01T10:00Z', host_name: 'Professor' }];
  render(<Meetings role="student" timeZone="UTC" calendar={{ rows }} />);
  expect(screen.getByText('Review')).toBeInTheDocument();
  expect(screen.queryByText('New meeting')).toBeNull();
  expect(screen.queryByText('Cancel meeting')).toBeNull();
});

test('HOD verifies a participant and schedules in campus time', async () => {
  const rpc = jest.spyOn(supabase, 'rpc').mockResolvedValueOnce({ data: [
    { person: 'f', label: 'Sam', identifier: 'FAC IT 01' },
  ] }).mockResolvedValueOnce({ data: 'm' });
  const refresh = jest.fn();
  render(<Meetings role="hod" timeZone="Asia/Kolkata" calendar={{ rows: [], refresh }} />);
  const enter = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByText('New meeting'));
  enter('Title', 'Review');
  enter('Starts', '2099-04-01T09:00');
  enter('Ends', '2099-04-01T10:00');
  enter(/Staff ID, registration number or email/, 'FAC IT 01');
  fireEvent.click(screen.getByText('Add'));
  await screen.findByLabelText('Remove Sam');
  fireEvent.click(screen.getByText('Schedule meeting'));
  await screen.findByText('Meeting scheduled.');
  expect(rpc).toHaveBeenCalledWith('schedule_meeting', expect.objectContaining({
    p_start: '2099-04-01T03:30:00.000Z', p_people: ['f'],
  }));
  expect(refresh).toHaveBeenCalled();
});
