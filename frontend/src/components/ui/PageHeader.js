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
