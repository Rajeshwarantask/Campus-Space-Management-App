import React from 'react';
import { CalendarDays } from 'lucide-react';

const tones = ['lavender', 'powder', 'sage', 'butter'];

export default function OverviewStats({ label, items, weekly, onRangeChange, children }) {
  return <section className="overview-stats" aria-label={label}>
    {onRangeChange && <div className="period-range" role="group" aria-label="Statistics range">
      <button type="button" aria-pressed={!weekly} onClick={() => onRangeChange(false)}>Daily</button>
      <button type="button" aria-pressed={weekly} onClick={() => onRangeChange(true)}>Weekly</button>
    </div>}
    <div className="stat-strip">
      {items.map(({ label: title, value, icon: Icon = CalendarDays, onClick }, index) => {
        const Tile = onClick ? 'button' : 'div';
        return <Tile key={title} className={`stat-tile stat-tile--${tones[index % tones.length]}`}
          type={onClick ? 'button' : undefined} onClick={onClick}>
          <span className="stat-icon"><Icon size={18} aria-hidden="true" /></span>
          <strong className="stat-value">{typeof value === 'number'
            ? value.toLocaleString(undefined, { maximumFractionDigits: 1 }) : value ?? '—'}</strong>
          <span className="stat-label">{title}</span>
        </Tile>;
      })}
    </div>
    {children}
  </section>;
}
