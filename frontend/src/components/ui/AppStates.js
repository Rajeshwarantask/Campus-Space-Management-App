import React from 'react';
import { Inbox, Loader2, Sparkle } from 'lucide-react';
import { Button } from './Button';

export function LoadingScreen() {
  return (
    <main className="loading-screen" aria-busy="true" aria-live="polite">
      <span className="brand-mark" aria-hidden="true">
        <Sparkle size={18} strokeWidth={1.75} />
      </span>
      <Loader2 className="loading-spinner" size={20} aria-hidden="true" />
      <p>Loading Northstar...</p>
      <div className="loading-skeleton" aria-hidden="true">
        <span className="skeleton" />
        <span className="skeleton skeleton--short" />
      </div>
    </main>
  );
}

export function EmptyState({ title, description, icon }) {
  return (
    <div className="empty-state" role="status">
      <span className="empty-state-icon" aria-hidden="true">
        {icon || <Inbox size={20} strokeWidth={1.75} />}
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry, title = 'Something went wrong' }) {
  return (
    <div className="error-state" role="alert">
      <strong>{title}</strong>
      <p>{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
