import React, { useId, useRef } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { useFocusTrap } from './useFocusTrap';

/*
 * Accessible modal dialog: labelled by its title, closes on Escape or backdrop click,
 * keeps keyboard focus inside while open and restores focus to the trigger on close.
 */
export function Dialog({ eyebrow, title, description, onClose, onSubmit, children, footer, closeLabel = 'Close dialog' }) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const handleKeyDown = useFocusTrap(dialogRef, { onEscape: onClose });

  const Container = onSubmit ? 'form' : 'div';

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Container
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        ref={dialogRef}
        tabIndex={-1}
        onSubmit={onSubmit}
        onKeyDown={handleKeyDown}
      >
        <div className="dialog-header">
          <div>
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            <h2 className="dialog-title" id={titleId}>
              {title}
            </h2>
            {description ? (
              <p className="dialog-description" id={descriptionId}>
                {description}
              </p>
            ) : null}
          </div>
          <IconButton className="dialog-close" label={closeLabel} icon={<X />} onClick={onClose} />
        </div>
        <div className="dialog-body">{children}</div>
        {footer ? <div className="dialog-footer">{footer}</div> : null}
      </Container>
    </div>
  );
}
