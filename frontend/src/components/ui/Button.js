import React from 'react';
import { Loader2 } from 'lucide-react';

const VARIANT_CLASS = {
  primary: 'primary-button',
  secondary: 'secondary-button',
  quiet: 'text-button',
  danger: 'cancel-button',
  success: 'checkin-button',
};

const SIZE_CLASS = { sm: 'button-sm', lg: 'button-lg' };

export function Button({
  variant = 'primary',
  size,
  loading = false,
  icon,
  iconAfter,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}) {
  const classes = [VARIANT_CLASS[variant] || VARIANT_CLASS.primary, SIZE_CLASS[size], className]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Loader2 className="loading-spinner" size={16} aria-hidden="true" /> : icon}
      {children}
      {loading ? null : iconAfter}
    </button>
  );
}

export function IconButton({ label, icon, size = 'md', className = '', type = 'button', ...rest }) {
  const classes = ['icon-btn', size === 'sm' ? 'icon-btn--sm' : '', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} aria-label={label} title={label} {...rest}>
      {React.cloneElement(icon, { size: size === 'sm' ? 16 : 18, 'aria-hidden': true, focusable: 'false' })}
    </button>
  );
}
