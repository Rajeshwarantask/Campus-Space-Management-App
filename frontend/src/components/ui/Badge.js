import React from 'react';

const TONES = ['sage', 'lavender', 'powder', 'sand', 'clay', 'quiet'];

export function Badge({ tone = 'neutral', dot = false, className = '', children }) {
  const toneClass = TONES.includes(tone) ? `badge--${tone}` : '';
  return (
    <span className={['badge', toneClass, className].filter(Boolean).join(' ')}>
      {dot ? <span className="badge-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
