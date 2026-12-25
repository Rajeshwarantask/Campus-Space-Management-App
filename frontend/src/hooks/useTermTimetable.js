import { useEffect, useState } from 'react';
import { loadTermTimetableEntries } from '../services/academicService';

const DEFAULT_ERROR = 'The term timetable could not be loaded. Classes and free periods remain unknown.';

// Loads every active timetable entry for one term through the shared academic service.
// `disabled` keeps workspace-specific gates working without duplicating the request lifecycle.
export default function useTermTimetable(termId, { disabled = false, errorMessage = DEFAULT_ERROR } = {}) {
  const [state, setState] = useState({ termId: '', status: 'idle', entries: [], error: '' });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!termId) {
      setState({ termId: '', status: 'idle', entries: [], error: '' });
      return undefined;
    }
    if (disabled) {
      setState({ termId, status: 'unavailable', entries: [], error: '' });
      return undefined;
    }
    let cancelled = false;
    setState({ termId, status: 'loading', entries: [], error: '' });
    loadTermTimetableEntries(termId).then((result) => {
      if (cancelled) return;
      if (result?.error) setState({ termId, status: 'error', entries: [], error: errorMessage });
      else setState({ termId, status: 'ready', entries: result?.data || [], error: '' });
    }).catch(() => {
      if (!cancelled) setState({ termId, status: 'error', entries: [], error: errorMessage });
    });
    return () => { cancelled = true; };
  }, [termId, disabled, reload, errorMessage]);

  const matches = state.termId === termId;
  return {
    entries: matches ? state.entries : [],
    status: matches ? state.status : (termId && !disabled ? 'loading' : 'idle'),
    error: matches && state.status === 'error' ? state.error : '',
    retry: () => setReload((value) => value + 1),
  };
}
