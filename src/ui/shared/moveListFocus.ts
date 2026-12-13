import type { KeyboardEvent } from 'react';

/** Move focus within a menu or tab list while leaving activation to the control. */
export function moveListFocus(
  event: KeyboardEvent<HTMLElement>,
  selector: string,
  axis: 'horizontal' | 'vertical' | 'both',
): boolean {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) {
    return false;
  }

  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(selector));
  const from = items.indexOf(event.target as HTMLElement);
  if (from < 0) return false;

  let next: number;
  if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  else if (
    (axis !== 'vertical' && event.key === 'ArrowRight') ||
    (axis !== 'horizontal' && event.key === 'ArrowDown')
  ) {
    next = (from + 1) % items.length;
  } else if ((axis !== 'vertical' && event.key === 'ArrowLeft') || (axis !== 'horizontal' && event.key === 'ArrowUp')) {
    next = (from - 1 + items.length) % items.length;
  } else return false;

  event.preventDefault();
  items[next].focus();
  return true;
}
