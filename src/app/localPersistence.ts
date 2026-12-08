import {
  LocalPersistenceAdapter,
  type LocalPersistenceAdapterOptions,
} from '../infrastructure/persistence/LocalPersistenceAdapter';
import type { ClockPort } from '../kernel/ports/ClockPort';
import { evaluateUnlockedAchievements } from '../modules/activities/achievements';
import { normalizeDailyQuestsAndHidden } from '../modules/activities/quests';
import { buildDeskOwnerRegistry } from '../modules/inventory';
import { normalizeDailyCaps } from '../modules/economy';
import { DEFAULT_GRAPHICS_QUALITY, isValidGraphicsQuality } from '../world/engine/graphicsSettings';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import {
  createDefaultOfficeWorldState,
  createDefaultPlayerProfile,
  createEphemeralGuestProfile,
} from '../../shared/world/persistenceDefaults';

export const clock: ClockPort = { now: () => Date.now() };

export function createLocalOfficePersistence(options?: LocalPersistenceAdapterOptions): LocalPersistenceAdapter {
  return new LocalPersistenceAdapter(
    {
      clock: options?.clock ?? clock,
      deskOwners: buildDeskOwnerRegistry,
      createGuest: createEphemeralGuestProfile,
      createProfile: createDefaultPlayerProfile,
      createWorld: createDefaultOfficeWorldState,
      normalizeQuests: normalizeDailyQuestsAndHidden,
      normalizeCaps: normalizeDailyCaps,
      evaluateAchievements: evaluateUnlockedAchievements,
      parseGraphicsQuality: (value) => (isValidGraphicsQuality(value) ? value : DEFAULT_GRAPHICS_QUALITY),
      applyCommand: applyOfficeCommand,
    },
    options,
  );
}
