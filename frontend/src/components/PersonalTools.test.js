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
      terms: [{ id: 'term', status: 'active' }], studentProfile: { id: 'u' },
      studentEnrollments: [{ student_id: 'u', section_id: 'a' }, { student_id: 'other', section_id: 'b' }],
      sections: [{ id: 'a', term_id: 'term', code: 'IT-A', year_of_study: 2 }, { id: 'b', term_id: 'term', code: 'IT-B' }],
    }} />);
  expect(await screen.findByLabelText('Bio')).toHaveValue('Existing bio');
  expect(screen.getByText('IT-A')).toBeVisible();
  expect(screen.getByText('2')).toBeVisible();
  expect(screen.queryByText('IT-B')).toBeNull();
  fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Alex' } });
  fireEvent.change(screen.getByLabelText('Office or location'), { target: { value: 'East wing' } });
  fireEvent.click(screen.getByText('Save profile'));
  expect(await screen.findByText('Saved.')).toBeInTheDocument();
  expect(update).toHaveBeenCalledWith({ data: { display_name: 'Alex' } });
  expect(query.update.mock.calls[0][0].body).toContain('East wing');
  expect(screen.getByLabelText('Bio')).toHaveValue('Existing bio');
});
