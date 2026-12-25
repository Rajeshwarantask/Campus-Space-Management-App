import React from 'react';
import { CircleAlert } from 'lucide-react';

const TONE_CLASS = { clay: 'alert--clay', powder: 'alert--powder', sage: 'alert--sage' };

export function Alert({ tone = 'sand', icon, children, action, className = '', role = 'status' }) {
  return (
    <div className={['alert', TONE_CLASS[tone], className].filter(Boolean).join(' ')} role={role}>
      <span className="alert-icon" aria-hidden="true">
        {icon || <CircleAlert size={18} />}
      </span>
      <div className="alert-body">{children}</div>
      {action}
    </div>
  );
}
