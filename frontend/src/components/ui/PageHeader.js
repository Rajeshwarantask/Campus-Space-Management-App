import React from 'react';

export function PageHeader({ eyebrow, title, date, actions }) {
  return (
    <div className="page-header">
      <div className="page-header-title">
        {eyebrow ? <p className="page-header-eyebrow">{eyebrow}</p> : null}
        <h1 className="page-header-heading">{title}</h1>
      </div>
      {date ? <span className="page-header-date">{date}</span> : null}
      {actions ? <div className="page-header-actions">{actions}</div> : null}
    </div>
  );
}

/*
 * Compact header for operational workspaces: a functional view title, optional metadata chip
 * and the few controls that belong to the whole screen. Replaces the former marketing bands.
 */
export function PageHead({ title, meta, lead, actions, className = '' }) {
  return (
    <header className={`page-head${className ? ` ${className}` : ''}`}>
      <div className="page-head-main">
        <div className="page-head-heading">
          <h2 className="page-head-title">{title}</h2>
          {meta ? <span className="page-head-meta">{meta}</span> : null}
        </div>
        {lead ? <p className="page-head-lead">{lead}</p> : null}
      </div>
      {actions ? <div className="page-head-actions">{actions}</div> : null}
    </header>
  );
}

export function Avatar({ name, label }) {
  const initials = String(name || label || '')
    .trim()
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <span className="avatar" aria-hidden="true">
      {initials || '?'}
    </span>
  );
}
