import { create } from 'zustand';
import type { InteractionTargetType } from './interactionTypes';

export interface HoveredWorldTarget {
  targetId: string;
  targetType: InteractionTargetType;
  labelVi: string;
  actionLabelVi: string;
  available: boolean;
  unavailableReasonVi?: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  screenX: number;
  screenY: number;
}

interface WorldHoverStoreState {
  hovered: HoveredWorldTarget | null;
  setHovered: (next: HoveredWorldTarget | null) => void;
  updateHoveredScreenPos: (screenX: number, screenY: number) => void;
  clearHovered: () => void;
}

/**
 * Lightweight hover target state for 3D raycast feedback & DOM hover tooltip.
 * Deduplicates unchanged hover states to avoid unnecessary React re-renders.
 */
export const useWorldHoverStore = create<WorldHoverStoreState>((set, get) => ({
  hovered: null,

  setHovered: (next) => {
    const prev = get().hovered;
    if (prev === null && next === null) return;
    if (
      prev &&
      next &&
      prev.targetId === next.targetId &&
      prev.actionLabelVi === next.actionLabelVi &&
      prev.available === next.available &&
      prev.unavailableReasonVi === next.unavailableReasonVi &&
      Math.abs(prev.screenX - next.screenX) < 3 &&
      Math.abs(prev.screenY - next.screenY) < 3
    ) {
      return;
    }
    set({ hovered: next });
  },

  updateHoveredScreenPos: (screenX, screenY) => {
    const prev = get().hovered;
    if (!prev) return;
    if (Math.abs(prev.screenX - screenX) < 3 && Math.abs(prev.screenY - screenY) < 3) {
      return;
    }
    set({ hovered: { ...prev, screenX, screenY } });
  },

  clearHovered: () => {
    if (get().hovered !== null) {
      set({ hovered: null });
    }
  },
}));
