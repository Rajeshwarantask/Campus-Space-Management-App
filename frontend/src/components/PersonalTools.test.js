import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { supabase } from '../lib/supabase';
import PersonalTools from './PersonalTools';

afterEach(() => jest.restoreAllMocks());

test('personal notes use the signed-in owner and reflect only confirmed changes', async () => {
  const note = { id: 'n', kind: 'note', body: 'Lab keys' };
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [] }),
    insert: jest.fn().mockReturnThis(), update: jest.fn().mockReturnThis(), delete: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValueOnce({ error: Error() }).mockResolvedValueOnce({ data: note })
      .mockResolvedValueOnce({ data: { ...note, body: 'Return keys' } }).mockResolvedValueOnce({ data: note }),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  render(<PersonalTools kind="note" account={{ id: 'owner' }} onClose={() => {}} />);
  const input = await screen.findByLabelText('Note');
  expect(query.eq).toHaveBeenCalledWith('owner_id', 'owner');
  fireEvent.change(input, { target: { value: note.body } });
  fireEvent.click(screen.getByText('Save note'));
  expect(await screen.findByText(/Change not saved/)).toBeInTheDocument();
  expect(screen.queryByText('Edit')).toBeNull();
  fireEvent.click(screen.getByText('Save note'));
  fireEvent.click(await screen.findByText('Edit'));
  fireEvent.change(input, { target: { value: 'Return keys' } });
  fireEvent.click(screen.getByText('Save note'));
  expect(await screen.findByText('Return keys', { selector: 'p' })).toBeInTheDocument();
  jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(screen.getByText('Delete'));
  expect(query.delete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Delete'));
  expect(await screen.findByText('Deleted.')).toBeInTheDocument();
  expect(screen.queryByText('Edit')).toBeNull();
});

test('profile shows the signed-in student’s active section and edits private details separately from the name', async () => {
  const row = { id: 'p', kind: 'profile', body: 'Existing bio' };
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [row] }),
    update: jest.fn().mockReturnThis(), single: jest.fn(async () => ({ data: { ...row, ...query.update.mock.calls[0][0] } })),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  const update = jest.spyOn(supabase.auth, 'updateUser').mockResolvedValue({ error: null });
  render(<PersonalTools kind="profile" account={{ id: 'u', name: 'Student', role: 'student' }}
    academicSchema={{ available: true }} academicData={{
      terms: [{ id: 'term', status: 'active' }], studentProfile: { id: 'u', registration_number: 'ST25Y2IT0012' },
      studentEnrollments: [{ student_id: 'u', section_id: 'a', term_id: 'term', is_active: true }, { student_id: 'other', section_id: 'b' }],
      sections: [{ id: 'a', term_id: 'term', is_active: true, code: 'IT-A', year_of_study: 2 }, { id: 'b', term_id: 'term', code: 'IT-B' }],
    }} />);
  expect(await screen.findByText('Existing bio')).toBeVisible();
  expect(screen.queryByLabelText('Bio')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(screen.getByLabelText('Bio')).toHaveValue('Existing bio');
  expect(screen.getByText('IT-A')).toBeVisible();
  expect(screen.getByText('ST25Y2IT0012')).toBeVisible();
  expect(screen.getByText('Current academic period')).toBeVisible();
  expect(screen.getByText('2')).toBeVisible();
  expect(screen.queryByText('IT-B')).toBeNull();
  fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText('Office or location'), { target: { value: 'East wing' } });
  fireEvent.click(screen.getByText('Save profile'));
  expect(await screen.findByText('Saved.')).toBeInTheDocument();
  expect(update).toHaveBeenCalledWith({ data: { display_name: 'Alex' } });
  expect(query.update.mock.calls[0][0].body).toContain('East wing');
  expect(screen.getByText('Alex')).toBeVisible();
  expect(screen.getByText('East wing')).toBeVisible();
  expect(screen.queryByLabelText('Bio')).toBeNull();
  expect(screen.getByLabelText('Contact')).toBeVisible();
});

test.each(['note', 'reminder'])('%s saves and edits a local date range', async kind => {
  const start = '2027-01-08T09:00';
  const end = '2027-01-10';
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [] }),
    insert: jest.fn().mockReturnThis(),
    single: jest.fn(async () => ({ data: { id: '1', ...query.insert.mock.calls[0][0] } })),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  render(<PersonalTools kind={kind} account={{ id: 'owner' }} />);
  fireEvent.change(await screen.findByLabelText(/^(Note|Reminder)$/), { target: { value: 'Lab keys' } });
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: start } });
  const finish = screen.getByLabelText('End date');
  fireEvent.change(finish, { target: { value: '2027-01-07' } });
  expect(finish.validity.rangeUnderflow).toBe(true);
  fireEvent.change(finish, { target: { value: end } });
  fireEvent.click(screen.getByText('Save ' + kind));
  fireEvent.click(await screen.findByText('Edit'));
  expect(query.insert).toHaveBeenCalledWith({
    body: 'Lab keys', kind, starts_at: new Date(start).toISOString(), end_date: end,
    ...(kind === 'reminder' && { due_at: new Date(end + 'T23:59:59.999').toISOString() }),
  });
  expect(screen.getByLabelText('Start date').value).toBe(start);
  expect(finish.value).toBe(end);
});

test('existing reminders retain their local due time when editing', async () => {
  const due = '2027-03-10T14:00';
  jest.spyOn(supabase, 'from').mockReturnValue({
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [{ id: 'old', body: 'Keys', due_at: new Date(due).toISOString() }] }),
  });
  render(<PersonalTools kind="reminder" account={{ id: 'owner' }} />);
  fireEvent.click(await screen.findByText('Edit'));
  expect(screen.getByLabelText('Start date').value).toBe(due);
  expect(screen.getByLabelText('End date').value).toBe('');
});

test.each(['note', 'reminder'])('%s preserves dates after reloading on the original schema', async kind => {
  let row;
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn(async () => ({ data: row ? [row] : [] })),
    insert: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValueOnce({ error: { code: 'PGRST204', message: 'Missing starts_at column' } })
      .mockImplementation(async () => {
        row = { id: 'old', ...query.insert.mock.calls[1][0] };
        return { data: row };
      }),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  const page = <PersonalTools kind={kind} account={{ id: 'owner' }} />;
  const view = render(page);
  fireEvent.change(await screen.findByLabelText(/^(Note|Reminder)$/), { target: { value: 'Review' } });
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-02-03T12:00' } });
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2027-02-05' } });
  fireEvent.click(screen.getByText('Save ' + kind));
  await screen.findByText('Saved.');
  expect(row).not.toHaveProperty('starts_at');
  expect(row).not.toHaveProperty('end_date');
  if (kind === 'reminder') expect(row.due_at).toBe(new Date('2027-02-05T23:59:59.999').toISOString());
  view.unmount();
  render(page);
  fireEvent.click(await screen.findByText('Edit'));
  expect(screen.getByLabelText(/^(Note|Reminder)$/)).toHaveValue('Review');
  expect(screen.getByLabelText('Start date').value).toBe('2027-02-03T12:00');
  expect(screen.getByLabelText('End date').value).toBe('2027-02-05');
});

test('permission failures keep the draft and never trigger a second insert', async () => {
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [] }), insert: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ error: { code: '42501', message: 'Denied starts_at' } }),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  render(<PersonalTools kind="reminder" account={{ id: 'owner' }} />);
  const input = await screen.findByLabelText('Reminder');
  fireEvent.change(input, { target: { value: 'Review' } });
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-02-03T12:00' } });
  fireEvent.click(screen.getByText('Save reminder'));
  await screen.findByText(/lacks permission/);
  expect(input).toHaveValue('Review');
  expect(query.insert).toHaveBeenCalledTimes(1);
});

test('only missing fields appear until completion, then edits can be cancelled and sign out remains available', async () => {
  const row = { id: 'p', kind: 'profile', body: 'northstar-profile-v1:{"contact":"123","office":"Library","bio":""}' };
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [row] }), update: jest.fn().mockReturnThis(),
    single: jest.fn(async () => ({ data: { ...row, ...query.update.mock.calls[0][0] } })),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  const signOut = jest.fn();
  render(<PersonalTools kind="profile" account={{ id: 'u', name: 'Alex' }} onSignOut={signOut} />);
  const bio = await screen.findByLabelText('Bio');
  expect(screen.getAllByRole('textbox')).toHaveLength(1);
  fireEvent.change(bio, { target: { value: 'Librarian' } });
  fireEvent.click(screen.getByText('Save profile'));
  expect(await screen.findByText('Librarian', { selector: 'dd' })).toBeVisible();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(screen.getByLabelText('Contact')).toHaveValue('123');
  fireEvent.change(screen.getByLabelText('Bio'), { target: { value: 'Draft' } });
  fireEvent.click(screen.getByText('Cancel edit'));
  expect(screen.getByText('Librarian')).toBeVisible();
  fireEvent.click(screen.getByText('Sign out'));
  expect(signOut).toHaveBeenCalledTimes(1);
});

test('saved priority survives editing without changing the visible text', async () => {
  const query = {
    select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockResolvedValue({ data: [] }),
    insert: jest.fn(values => ({ select: () => ({ single: async () => ({ data: { id: 'a', ...values } }) }) })),
  };
  jest.spyOn(supabase, 'from').mockReturnValue(query);
  render(<PersonalTools kind="note" account={{ id: 'owner' }} />);
  fireEvent.change(await screen.findByLabelText('Note'), { target: { value: 'Return books' } });
  fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'Important' } });
  fireEvent.click(screen.getByText('Save note'));
  fireEvent.click(await screen.findByText('Edit'));
  expect(screen.getByLabelText('Priority')).toHaveValue('Important');
  expect(screen.getByLabelText('Note')).toHaveValue('Return books');
});
