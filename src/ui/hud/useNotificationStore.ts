import { create } from 'zustand';
import type { ToastKind, ToastMeta, ToastTone } from '../../kernel/contracts/OfficeClientPort';

export interface ToastNotice {
  id: string;
  textVi: string;
  tone: ToastTone;
  kind: ToastKind;
  titleVi?: string;
  rewardOc?: number;
  closing?: boolean;
  createdAt: number;
}

interface NotificationState {
  toasts: ToastNotice[];
  pushToast: (textVi: string, tone?: ToastTone, meta?: ToastMeta) => void;
  dismissToast: (id: string) => void;
}

const DEFAULT_TOAST_DURATION_MS = 4200;
const CELEBRATION_TOAST_DURATION_MS = 5400;
const EXIT_ANIMATION_MS = 220;

const autoDismissTimers = new Map<string, number>();
const removeTimers = new Map<string, number>();

function clearToastTimers(id: string): void {
  if (typeof window === 'undefined') return;
  const autoTimer = autoDismissTimers.get(id);
  if (autoTimer !== undefined) {
    window.clearTimeout(autoTimer);
    autoDismissTimers.delete(id);
  }
  const removeTimer = removeTimers.get(id);
  if (removeTimer !== undefined) {
    window.clearTimeout(removeTimer);
    removeTimers.delete(id);
  }
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  toasts: [],

  pushToast: (textVi, tone = 'info', meta) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const kind: ToastKind = meta?.kind ?? 'default';
    const next: ToastNotice = {
      id,
      textVi,
      tone: kind === 'achievement' || kind === 'reward' ? 'success' : tone,
      kind,
      titleVi: meta?.titleVi,
      rewardOc: meta?.rewardOc,
      closing: false,
      createdAt: Date.now(),
    };

    set((s) => {
      const evicted = s.toasts.slice(0, Math.max(0, s.toasts.length - 2));
      for (const old of evicted) clearToastTimers(old.id);
      return { toasts: [...s.toasts.slice(-2), next] };
    });

    if (typeof window !== 'undefined') {
      const duration =
        meta?.durationMs ??
        (kind === 'achievement' || kind === 'reward' ? CELEBRATION_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS);
      const timer = window.setTimeout(() => {
        autoDismissTimers.delete(id);
        get().dismissToast(id);
      }, duration);
      autoDismissTimers.set(id, timer);
    }
  },

  dismissToast: (id) => {
    const existing = get().toasts.find((t) => t.id === id);
    if (!existing) {
      clearToastTimers(id);
      return;
    }
    if (typeof window === 'undefined') {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      return;
    }
    if (existing.closing) return;
    const autoTimer = autoDismissTimers.get(id);
    if (autoTimer !== undefined) {
      window.clearTimeout(autoTimer);
      autoDismissTimers.delete(id);
    }
    set((s) => ({
      toasts: s.toasts.map((t) => (t.id === id ? { ...t, closing: true } : t)),
    }));
    const removeTimer = window.setTimeout(() => {
      removeTimers.delete(id);
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, EXIT_ANIMATION_MS);
    removeTimers.set(id, removeTimer);
  },
}));
