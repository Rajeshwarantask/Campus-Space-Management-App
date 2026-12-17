jest.mock('../lib/supabase', () => ({ supabase: {} }));

import { fetchAllRows } from './academicService';

test('collects every page and stops after the first partial page', async () => {
  const pages = [[{ id: 1 }, { id: 2 }], [{ id: 3 }]];
  const query = { range: jest.fn((start) => Promise.resolve({ data: pages[start / 2] || [], error: null })) };

  await expect(fetchAllRows(query, 2)).resolves.toMatchObject({ data: [{ id: 1 }, { id: 2 }, { id: 3 }], complete: true });
  expect(query.range.mock.calls).toEqual([[0, 1], [2, 3]]);
});

test('does not return partial rows as a complete result after a page error', async () => {
  const query = { range: jest.fn().mockResolvedValue({ data: null, error: { message: 'permission denied' } }) };

  await expect(fetchAllRows(query, 2)).resolves.toMatchObject({ data: null, error: { message: 'permission denied' }, complete: false });
});
