import { create } from 'zustand';
import {
  cycleHotbarSlot,
  shouldAcceptHotbarWheel,
  toggleHotbarSlot,
  type HotbarSlotIndex,
} from './hotbarLogic';

interface HotbarStoreState {
  activeSlot: HotbarSlotIndex | null;
  /** Increments on every equip/switch action to restart the ~2s auto-fade label timer */
  labelPulseSeq: number;
  lastWheelAtMs: number;
  toggleSlot: (slot: HotbarSlotIndex) => HotbarSlotIndex | null;
  cycleSlotByWheel: (deltaY: number, nowMs?: number) => boolean;
  triggerLabelPulse: () => void;
  clearSlot: () => void;
}

export const useHotbarStore = create<HotbarStoreState>((set, get) => ({
  activeSlot: null,
  labelPulseSeq: 0,
  lastWheelAtMs: 0,

  toggleSlot: (slot) => {
    const prev = get().activeSlot;
    const next = toggleHotbarSlot(prev, slot);
    set((state) => ({
      activeSlot: next,
      labelPulseSeq: next !== null ? state.labelPulseSeq + 1 : state.labelPulseSeq,
    }));
    return next;
  },

  cycleSlotByWheel: (deltaY, nowMs = Date.now()) => {
    const state = get();
    if (!shouldAcceptHotbarWheel(nowMs, state.lastWheelAtMs, deltaY)) {
      return false;
    }
    const next = cycleHotbarSlot(state.activeSlot, deltaY);
    set({
      activeSlot: next,
      lastWheelAtMs: nowMs,
      labelPulseSeq: state.labelPulseSeq + 1,
    });
    return true;
  },

  triggerLabelPulse: () => {
    set((state) => ({ labelPulseSeq: state.labelPulseSeq + 1 }));
  },

  clearSlot: () => {
    set({ activeSlot: null });
  },
}));
