import React from 'react';

/*
 * A single polite live region for transient confirmations. It stays mounted so assistive
 * technology announces each new message instead of a newly inserted node.
 */
export function ToastRegion({ message }) {
  return (
    <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
      {message ? <div className="toast">{message}</div> : null}
    </div>
  );
}
