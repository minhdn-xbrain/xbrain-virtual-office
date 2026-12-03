import { create } from 'zustand';

export interface ToastNotice {
  id: string;
  textVi: string;
  tone: 'success' | 'info' | 'warning';
  createdAt: number;
}

interface NotificationState {
  toasts: ToastNotice[];
  pushToast: (textVi: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  toasts: [],

  pushToast: (textVi, tone = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: ToastNotice = { id, textVi, tone, createdAt: Date.now() };
    set((s) => ({ toasts: [...s.toasts.slice(-3), next] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 4200);
    }
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));
