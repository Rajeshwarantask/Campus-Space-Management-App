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
  const rpc = jest.spyOn(supabase, 'rpc').mockImplementation(async name => {
    if (name === 'meeting_lookup_sections') return { data: [{ section_id: 's4', code: 'IT-Y4-A', year_of_study: 4 }] };
    if (name === 'search_meeting_participants') return { data: [{ person: 's', label: 'Rajesh', identifier: 'ST01' }] };
    return { data: 'm' };
  });
  const refresh = jest.fn();
  render(<Meetings role="hod" timeZone="Asia/Kolkata" calendar={{ rows: [], refresh }} />);
  const enter = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByText('New meeting'));
  enter('Title', 'Review');
  enter('Starts', '2099-04-01T09:00');
  enter('Ends', '2099-04-01T10:00');
  expect(screen.queryByLabelText('Year')).toBeNull();
  expect(screen.queryByLabelText('Section')).toBeNull();
  enter('Invitee type', 'student');
  await screen.findByRole('option', { name: 'Year 4' });
  enter('Year', '4');
  enter('Section', 's4');
  enter('Name, ID or email', 'Rajesh');
  fireEvent.click(screen.getByText('Search'));
  fireEvent.click(await screen.findByLabelText('Add Rajesh'));
  expect(rpc).toHaveBeenCalledWith('search_meeting_participants', { p_key: 'Rajesh', p_year: 4, p_section: 's4', p_role: 'student', p_department: null });
  enter('Description', 'Agenda');
  fireEvent.click(screen.getByText('Schedule meeting'));
  await screen.findByText('Meeting scheduled.');
  expect(rpc).toHaveBeenCalledWith('schedule_meeting', expect.objectContaining({
    p_start: '2099-04-01T03:30:00.000Z', p_people: ['s'], p_description: 'Agenda',
  }));
  expect(refresh).toHaveBeenCalled();
});
