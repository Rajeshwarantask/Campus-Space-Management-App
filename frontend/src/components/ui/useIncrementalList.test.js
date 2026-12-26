import { act, renderHook } from '@testing-library/react';
import useIncrementalList from './useIncrementalList';

const items = Array.from({ length: 60 }, (_, index) => ({ id: index }));

test('renders one page, reveals more on demand and resets when the filter key changes', () => {
  const { result, rerender } = renderHook(
    ({ list, resetKey }) => useIncrementalList(list, resetKey, 25),
    { initialProps: { list: items, resetKey: 'all' } },
  );
  expect(result.current.visible).toHaveLength(25);
  expect(result.current.total).toBe(60);
  expect(result.current.hasMore).toBe(true);

  act(() => result.current.showMore());
  expect(result.current.visible).toHaveLength(50);
  expect(result.current.hasMore).toBe(true);

  act(() => result.current.showMore());
  expect(result.current.visible).toHaveLength(60);
  expect(result.current.hasMore).toBe(false);

  rerender({ list: items, resetKey: 'filtered' });
  expect(result.current.visible).toHaveLength(25);
  expect(result.current.hasMore).toBe(true);
});
