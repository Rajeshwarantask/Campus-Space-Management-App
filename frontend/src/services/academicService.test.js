jest.mock('../lib/supabase', () => ({ supabase: { from: jest.fn() } }));

import { supabase } from '../lib/supabase';
import { fetchAllRows, invalidateTimetableCache, loadTermTimetableEntries, loadTimetableEntries, resetAcademicCache } from './academicService';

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

const scheduleChain = (result) => {
  const query = {};
  ['select', 'eq', 'order'].forEach((method) => { query[method] = jest.fn(() => query); });
  query.range = jest.fn(() => Promise.resolve(result));
  return query;
};

beforeEach(() => {
  jest.clearAllMocks();
  resetAcademicCache();
});

test('deduplicates simultaneous and repeated timetable day reads', async () => {
  const rows = [{ id: 'e1' }];
  supabase.from.mockImplementation(() => scheduleChain({ data: rows, error: null }));
  const [first, second] = await Promise.all([loadTimetableEntries('t-cache-1', 1), loadTimetableEntries('t-cache-1', 1)]);
  expect(first.data).toEqual(rows);
  expect(second.data).toEqual(rows);
  await loadTimetableEntries('t-cache-1', 1);
  expect(supabase.from).toHaveBeenCalledTimes(1);
  await loadTimetableEntries('t-cache-1', 2);
  expect(supabase.from).toHaveBeenCalledTimes(2);
});

test('term timetable reads are cached until the term is invalidated', async () => {
  supabase.from.mockImplementation(() => scheduleChain({ data: [{ id: 'e1' }], error: null }));
  await loadTermTimetableEntries('t-cache-2');
  await loadTermTimetableEntries('t-cache-2');
  expect(supabase.from).toHaveBeenCalledTimes(1);
  invalidateTimetableCache('t-cache-2');
  await loadTermTimetableEntries('t-cache-2');
  expect(supabase.from).toHaveBeenCalledTimes(2);
});

test('invalidating a term clears both its full-term and per-day caches', async () => {
  supabase.from.mockImplementation(() => scheduleChain({ data: [], error: null }));
  await loadTermTimetableEntries('t-cache-3');
  await loadTimetableEntries('t-cache-3', 1);
  expect(supabase.from).toHaveBeenCalledTimes(2);
  invalidateTimetableCache('t-cache-3');
  await loadTermTimetableEntries('t-cache-3');
  await loadTimetableEntries('t-cache-3', 1);
  expect(supabase.from).toHaveBeenCalledTimes(4);
});

test('failed timetable reads are never cached', async () => {
  supabase.from
    .mockImplementationOnce(() => scheduleChain({ data: null, error: { message: 'denied' } }))
    .mockImplementationOnce(() => scheduleChain({ data: [{ id: 'e1' }], error: null }));
  const failed = await loadTimetableEntries('t-cache-4', 1);
  expect(failed.error).toBeTruthy();
  const recovered = await loadTimetableEntries('t-cache-4', 1);
  expect(recovered.data).toEqual([{ id: 'e1' }]);
  expect(supabase.from).toHaveBeenCalledTimes(2);
});

test('resetAcademicCache clears cached reads when the signed-in account changes', async () => {
  supabase.from.mockImplementation(() => scheduleChain({ data: [], error: null }));
  await loadTermTimetableEntries('t-cache-5');
  resetAcademicCache();
  await loadTermTimetableEntries('t-cache-5');
  expect(supabase.from).toHaveBeenCalledTimes(2);
});
