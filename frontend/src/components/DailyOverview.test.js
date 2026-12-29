import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import DailyOverview, { dailyCounts, scheduleCounts, highlights } from './DailyOverview';

const term = { id: 't', starts_on: '2026-01-01', ends_on: '2026-12-31' };
const periods = [1, 2, 3].map(n => ({
  id: 'p' + n, term_id: 't', period_number: n, is_active: true,
  starts_at: (10 + n) + ':00:00', ends_at: (11 + n) + ':00:00',
}));
const entry = { ...periods[0], id: 'e', day_of_week: 1, faculty_id: 'f', section_id: 's', room_id: 'lab' };
const booking = { user_id: 'f', status: 'confirmed', starts_at: '2026-03-02T12:00Z', ends_at: '2026-03-02T13:00Z' };
const academic = { periods, completeness: [
  { term_id: 't', scope_type: 'institution', status: 'published' },
  { term_id: 't', scope_type: 'section', section_id: 's', status: 'complete' },
] };
const context = {
  term, academic, meetings: [], date: '2026-03-02', timeZone: 'UTC', userId: 'f', identities: ['f'],
  rooms: [{ id: 'lab', category: 'laboratory' }], bookingsReady: true,
  bookings: [booking, { ...booking, user_id: 'other' }, { ...booking, status: 'cancelled' }],
  entries: [entry, { ...entry, id: 'other', section_id: 'other', faculty_id: 'other', starts_at: '13:00:00', ends_at: '14:00:00' }],
};

test('only own classes and bookings block faculty periods', () => {
  expect(dailyCounts(context)).toEqual({ Handling: 1, 'Free periods': 1, Meetings: 0, 'Lab periods': 1 });
});
test('lab is one class period and incomplete schedules never imply free time', () => {
  const student = { ...context, student: true, identities: ['s'] };
  expect(dailyCounts(student)).toEqual({ 'Active periods': 1, 'Free periods': 2, 'Lab periods': 1, 'Theory periods': 0 });
  expect(dailyCounts({ ...student, academic: { periods } })['Free periods']).toBe('—');
  expect(dailyCounts({ ...student, identities: [] })).toBeNull();
});
test('preview ranks all open items and reads older dated records', () => {
  expect(highlights([
    { kind: 'note', body: 'Plain' },
    { kind: 'reminder', done: true, body: 'Done' },
    { kind: 'note', body: 'northstar-priority-v1:Medium\nReview' },
    { kind: 'reminder', body: 'northstar-dates-v1:2026-03-02T10:00:00.000Z:\nnorthstar-priority-v1:Important\nExam' },
    { kind: 'profile', body: 'Private' },
    { kind: 'note', body: 'Fourth' },
  ]).map(item => item.body)).toEqual(['Exam', 'Review', 'Plain', 'Fourth']);
});

test('weekly totals respect campus days, term boundaries and theory classes', () => {
  const options = { ...context, student: true, identities: ['s'], date: '2026-03-04',
    entries: [entry, { ...entry, day_of_week: 2, room_id: 'classroom' }] };
  expect(scheduleCounts(options, true)).toEqual({
    'Active periods': 2, 'Free periods': 13, 'Lab periods': 1, 'Theory periods': 1,
  });
  expect(scheduleCounts({ ...options, term: { ...term, starts_on: '2026-03-03' } }, true)['Free periods']).toBe(11);
  expect(scheduleCounts(options, false)['Active periods']).toBe(0);
});

test('faculty range counts personal meetings once and includes weekend teaching', () => {
  const options = { ...context,
    entries: [...context.entries, { ...entry, day_of_week: 6 }],
    bookings: [
      { ...booking, purpose: 'Staff Meeting' },
      { ...booking, title: 'Meeting', user_id: 'other' },
      { ...booking, title: 'Meeting', status: 'cancelled' },
    ],
    meetings: [
      booking,
      { ...booking, title: 'Planning meeting', starts_at: '2026-03-07T23:00Z', ends_at: '2026-03-08T01:00Z' },
    ],
  };
  expect(scheduleCounts(options, false)).toEqual({ Handling: 1, 'Free periods': 1, Meetings: 1, 'Lab periods': 1 });
  expect(scheduleCounts(options, true)).toEqual({ Handling: 2, 'Free periods': 15, Meetings: 2, 'Lab periods': 2 });
  expect(scheduleCounts({ ...options, meetings: false }, true)).toMatchObject({ Meetings: '—', 'Free periods': '—' });
});

test.each([true, false])('overview keeps four placeholders without a linked timetable (student=%s)', student => {
  render(<DailyOverview academic={{}} student={student} userId="u" timeZone="UTC" />);
  expect(screen.getAllByText('—')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
  expect(screen.getAllByText('—')).toHaveLength(4);
});
