import { campusCurrentInterval, filterSearchRooms, resolveSearchInterval } from './resourceSearch';

const rooms = [
  { id: '1', code: 'A204', name: 'Lecture 204', building: 'A', floor: 2, category: 'classroom', capacity: 60, equipment: ['Projector'], is_active: true },
  { id: '2', code: 'B204', name: 'Computer lab', building: 'B', floor: 2, category: 'laboratory', capacity: 30, equipment: ['Computers'], is_active: true },
  { id: '3', code: 'C001', name: 'Closed room', building: 'C', floor: 0, category: null, capacity: null, is_active: false },
];

test('supports exact and partial lookup without hiding ambiguous room codes', () => {
  expect(filterSearchRooms(rooms, { building: 'A', floor: 2, query: '204' }).map((item) => item.id)).toEqual(['1']);
  expect(filterSearchRooms(rooms, { query: '204' }).map((item) => item.id)).toEqual(['1', '2']);
  expect(filterSearchRooms(rooms, { query: 'missing' })).toEqual([]);
  expect(filterSearchRooms(rooms, { query: 'closed', includeInactive: true })).toHaveLength(1);
});

test('combines category, location, equipment and capacity filters without inventing values', () => {
  expect(filterSearchRooms(rooms, { category: 'classroom', minimumCapacity: 60, equipment: 'Projector' })).toHaveLength(1);
  expect(filterSearchRooms(rooms, { category: 'laboratory', building: 'B', floor: 2, equipment: 'Computers' })).toHaveLength(1);
  expect(filterSearchRooms(rooms, { minimumCapacity: -1 })).toEqual([]);
  expect(filterSearchRooms(rooms, { category: 'unclassified' })).toEqual([]);
});

test('uses campus time for the current snapshot and resolves selected local intervals', () => {
  expect(campusCurrentInterval(new Date('2026-03-01T20:00:00Z'), 'Asia/Kolkata')).toEqual({ date: '2026-03-02', start: '01:30:00', end: '01:31:00' });
  expect(resolveSearchInterval('2026-03-02', '10:00', '11:30', 'Asia/Kolkata')).toEqual(expect.objectContaining({ startsAt: '2026-03-02T04:30:00.000Z', endsAt: '2026-03-02T06:00:00.000Z' }));
  expect(resolveSearchInterval('2026-03-02', '11:30', '10:00', 'Asia/Kolkata')).toBeNull();
  expect(resolveSearchInterval('2026-03-02', '00:00:00', '24:00:00', 'Asia/Kolkata')).toEqual(expect.objectContaining({ startsAt: '2026-03-01T18:30:00.000Z', endsAt: '2026-03-02T18:30:00.000Z' }));
  expect(campusCurrentInterval(new Date('2026-03-02T18:29:30Z'), 'Asia/Kolkata')).toEqual({ date: '2026-03-02', start: '23:59:00', end: '24:00:00' });
});
