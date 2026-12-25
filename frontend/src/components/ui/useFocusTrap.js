import { useCallback, useEffect, useRef } from 'react';

export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/*
 * Moves focus into an overlay while it is active, keeps Tab inside it, closes it on Escape
 * and returns focus to the element that opened it. The page behind it does not scroll.
 */
export function useFocusTrap(containerRef, { active = true, onEscape, restoreFocus = true } = {}) {
  const restoreRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    restoreRef.current = document.activeElement;
    const node = containerRef.current;
    if (node) {
      const first = node.querySelector(FOCUSABLE_SELECTOR);
      (first || node).focus();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      if (restoreFocus && restoreRef.current && typeof restoreRef.current.focus === 'function') {
        restoreRef.current.focus();
      }
    };
  }, [active, containerRef, restoreFocus]);

  return useCallback(
    (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (onEscape) onEscape();
        return;
      }
      if (event.key !== 'Tab') return;
      const node = containerRef.current;
      if (!node) return;
      const items = Array.from(node.querySelectorAll(FOCUSABLE_SELECTOR));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [containerRef, onEscape]
  );
}
