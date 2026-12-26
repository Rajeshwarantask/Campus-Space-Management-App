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
