import { useState } from 'react';

export const INCREMENTAL_PAGE_SIZE = 25;

// Bounds long directories and histories: only the first page is rendered until the user asks for
// more. The visible count resets automatically when the caller's filter key changes.
export default function useIncrementalList(items = [], resetKey = '', pageSize = INCREMENTAL_PAGE_SIZE) {
  const key = String(resetKey);
  const [state, setState] = useState({ key, count: pageSize });
  const count = state.key === key ? state.count : pageSize;
  return {
    visible: items.length > count ? items.slice(0, count) : items,
    total: items.length,
    hasMore: items.length > count,
    showMore: () => setState({ key, count: count + pageSize }),
  };
}
