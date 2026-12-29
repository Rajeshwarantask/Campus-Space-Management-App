import { recordLabel } from './recordLabels';

test.each([
  [{ code: 'CSE-Y1-B', name: 'CSE Year 1 Section B' }, 'CSE-Y1-B'],
  [{ code: 'IT-A', name: 'IT Section A' }, 'IT-A'],
  [{ code: 'IT-Y1-A', name: 'IT Year 1 A' }, 'IT-Y1-A'],
  [{ code: 'B1-107', name: 'Classroom B1 107' }, 'B1-107'],
  [{ code: ' B1-107 ', name: 'b1 107' }, 'B1-107'],
  [{ code: 'A-101', name: 'Orchard Hall' }, 'A-101 · Orchard Hall'],
  [{ code: 'IT', name: 'Information Technology' }, 'IT · Information Technology'],
  [{ name: 'Orchard Hall' }, 'Orchard Hall'],
])('formats the code and name in %j', (record, expected) => {
  expect(recordLabel(record)).toBe(expected);
});
