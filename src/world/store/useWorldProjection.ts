import type { WorldProjectionSnapshot } from '../../../shared/multiplayer/types/world';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../../shared/world/zone';
import { create } from 'zustand';
import type { DeskLayout } from '../../kernel/types/customization';
import type { EquippedPetLoadout } from '../../kernel/types/inventory';
import type { ActiveEmote } from '../../kernel/types/social';
import type { GraphicsQuality, NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';
import type { SeasonalEventId } from '../../kernel/types/activity';

interface WorldProjection {
  activeSeasonalEvent: SeasonalEventId;
  collectedHiddenIds: string[];
  collectedHiddenIdsDateKey: string;
  claimedDeskId: string | null;
  deskLayouts: Record<string, DeskLayout>;
  catalogVisualRevision: number;
  equippedPet: EquippedPetLoadout | null;
  graphicsQuality: GraphicsQuality;
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
  activeEmote: ActiveEmote | null;
  remotePlayers: NetworkPlayerSnapshot[];
  chatOpen: boolean;
  replicatedWorld: WorldProjectionSnapshot;
  npcEnabled: boolean | null;
  roomMovementReady: boolean;
  pendingTravelZone: ZoneId | null;
}

export const useWorldProjection = create<WorldProjection>(() => ({
  activeSeasonalEvent: 'normal',
  collectedHiddenIds: [],
  collectedHiddenIdsDateKey: '',
  claimedDeskId: null,
  deskLayouts: {},
  catalogVisualRevision: 0,
  equippedPet: null,
  graphicsQuality: 'high',
  avatarPresetId: '',
  clothingColorId: '',
  hasGlasses: false,
  hasHeadphones: false,
  activeEmote: null,
  remotePlayers: [],
  chatOpen: false,
  npcEnabled: null,
  roomMovementReady: true,
  pendingTravelZone: null,
  replicatedWorld: {
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    revision: -1,
    chunks: {},
    entities: [],
    objects: [],
    slots: {},
  },
}));
