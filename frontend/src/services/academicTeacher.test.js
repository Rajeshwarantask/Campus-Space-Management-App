jest.mock('../lib/supabase', () => ({ supabase: { from: jest.fn() } }));

import { supabase } from '../lib/supabase';
import { loadOwnFacultyProfile, loadTermTimetableEntries } from './academicService';

const chain = (result) => {
  const query = {};
  ['select', 'eq', 'order', 'limit'].forEach((method) => { query[method] = jest.fn(() => query); });
  query.range = jest.fn(() => Promise.resolve(result));
  query.maybeSingle = jest.fn(() => Promise.resolve(result));
  return query;
};

beforeEach(() => { jest.clearAllMocks(); });

test('loads every page of a term timetable from the derived schedule view', async () => {
  const rows = [{ id: 'e1' }, { id: 'e2' }];
  const query = chain({ data: rows, error: null });
  supabase.from.mockReturnValue(query);
  const result = await loadTermTimetableEntries('t1');
  expect(supabase.from).toHaveBeenCalledWith('timetable_schedule');
  expect(query.select).toHaveBeenCalledWith('faculty_name,id,room_id,faculty_id,subject,day_of_week,period,starts_at,ends_at,term_id,section_id,subject_id,academic_period_id,is_active');
  expect(query.eq).toHaveBeenCalledWith('term_id', 't1');
  expect(result).toMatchObject({ data: rows, error: null, complete: true });
  expect(query.range).toHaveBeenCalledWith(0, 499);
});

test('does not query when no term is supplied', async () => {
  await expect(loadTermTimetableEntries('')).resolves.toEqual({ data: [], error: null });
  expect(supabase.from).not.toHaveBeenCalled();
});

test('reports an unreadable self-profile as restricted rather than fabricated', async () => {
  const query = chain({ data: null, error: null });
  supabase.from.mockReturnValue(query);
  const result = await loadOwnFacultyProfile('u1');
  expect(query.eq).toHaveBeenCalledWith('id', 'u1');
  expect(result).toEqual({ data: null, error: null, restricted: true });
  expect(await loadOwnFacultyProfile('')).toEqual({ data: null, error: null, restricted: false });
});

test('returns exposed profile fields and surfaces query errors', async () => {
  const record = { id: 'u1', display_name: 'Dr. John Peter', staff_identifier: 'JPIT01', department_id: 'dept-it' };
  supabase.from.mockReturnValueOnce(chain({ data: record, error: null }));
  await expect(loadOwnFacultyProfile('u1')).resolves.toEqual({ data: record, error: null, restricted: false });
  supabase.from.mockReturnValueOnce(chain({ data: null, error: { message: 'permission denied' } }));
  const failed = await loadOwnFacultyProfile('u1');
  expect(failed.data).toBeNull();
  expect(failed.error.message).toBe('permission denied');
});
