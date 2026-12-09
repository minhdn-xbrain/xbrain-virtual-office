import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FOCUS_RING } from '../hud/hudTheme';

export interface PortalMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  title?: string;
  badge?: string | number;
  testId?: string;
  onSelect: () => void;
}

interface PortalMenuProps {
  triggerLabel: string;
  triggerContent: React.ReactNode;
  triggerClassName?: string;
  triggerTestId?: string;
  triggerTitle?: string;
  menuLabel: string;
  menuTestId?: string;
  items: readonly PortalMenuItem[];
  align?: 'left' | 'right';
}

interface MenuPosition {
  top: number;
  left: number;
  maxHeight: number;
}

const VIEWPORT_MARGIN = 10;
const MENU_GAP = 6;
const ESTIMATED_MENU_WIDTH = 216;

export function PortalMenu({
  triggerLabel,
  triggerContent,
  triggerClassName = '',
  triggerTestId,
  triggerTitle,
  menuLabel,
  menuTestId,
  items,
  align = 'right',
}: PortalMenuProps) {
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);
  const open = portalRoot !== null;
  const menuId = useId();
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuEl = menuRef.current;
    const menuWidth = menuEl?.offsetWidth || ESTIMATED_MENU_WIDTH;
    const menuHeight = menuEl?.offsetHeight || Math.min(320, items.length * 40 + 12);

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const spaceBelow = vh - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;

    let top = rect.bottom + MENU_GAP;
    let maxHeight = Math.max(120, spaceBelow);

    if (spaceBelow < menuHeight && spaceAbove > spaceBelow) {
      maxHeight = Math.max(120, spaceAbove);
      const effectiveHeight = Math.min(menuHeight, maxHeight);
      top = Math.max(VIEWPORT_MARGIN, rect.top - MENU_GAP - effectiveHeight);
    } else if (top + menuHeight > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - VIEWPORT_MARGIN - Math.min(menuHeight, vh - 2 * VIEWPORT_MARGIN));
    }

    let left = align === 'right' ? rect.right - menuWidth : rect.left;
    if (left + menuWidth > vw - VIEWPORT_MARGIN) {
      left = vw - VIEWPORT_MARGIN - menuWidth;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    setPosition({ top, left, maxHeight });
  }, [align, items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const raf = requestAnimationFrame(computePosition);
    window.addEventListener('resize', computePosition);
    window.addEventListener('scroll', computePosition, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', computePosition);
      window.removeEventListener('scroll', computePosition, true);
    };
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setPortalRoot(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        setPortalRoot(null);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') {
      setPortalRoot(null);
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? [],
    );
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      buttons[(currentIndex + 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      buttons[(currentIndex - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const first = menuRef.current?.querySelector<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)');
      (first ?? menuRef.current)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={triggerTitle ?? triggerLabel}
        data-testid={triggerTestId}
        onClick={(event) => {
          // An open native modal makes everything outside its DOM subtree inert.
          setPortalRoot(open ? null : (event.currentTarget.closest('dialog[open]') ?? document.body));
        }}
        className={`${triggerClassName} ${FOCUS_RING}`}
      >
        {triggerContent}
      </button>
      {portalRoot &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            tabIndex={-1}
            aria-label={menuLabel}
            data-testid={menuTestId}
            onKeyDown={handleMenuKeyDown}
            style={
              position
                ? {
                    position: 'fixed',
                    top: `${position.top}px`,
                    left: `${position.left}px`,
                    maxHeight: `${position.maxHeight}px`,
                    zIndex: 120,
                  }
                : { position: 'fixed', top: '-9999px', left: '-9999px', zIndex: 120 }
            }
            className="pointer-events-auto min-w-[200px] max-w-[260px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.title ?? item.label}
                data-testid={item.testId}
                onClick={() => {
                  if (item.disabled) return;
                  setPortalRoot(null);
                  triggerRef.current?.focus({ preventScroll: true });
                  item.onSelect();
                }}
                className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${FOCUS_RING} ${
                  item.disabled
                    ? 'cursor-not-allowed text-slate-400'
                    : item.destructive
                      ? 'text-rose-700 hover:bg-rose-50 focus-visible:bg-rose-50'
                      : item.active
                        ? 'bg-[#223042] text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.icon && (
                    <span className="shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`shrink-0 font-mono-num text-[11px] font-semibold ${
                      item.active ? 'text-slate-200' : 'text-slate-500'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>,
          portalRoot,
        )}
    </>
  );
}
