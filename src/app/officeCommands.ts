import type { OfficeCommandHandlers, OfficeTransaction, ProfileDraft } from '../kernel/contracts/OfficeTransaction';
import type { DomainEventMap } from '../kernel/events/DomainEventMap';
import type {
  EconomyCommandEnvelope, EconomyCommandResult, EconomyCommandType, OfficeWorldState, PlayerProfileState,
} from '../kernel/ports/officeSave';
import { achievementsCommands } from '../modules/activities/achievements';
import { minigamesCommands } from '../modules/activities/minigames';
import { questsCommands, seasonalCommands } from '../modules/activities/quests';
import { commerceCommands } from '../modules/commerce';
import { customizationCommands } from '../modules/customization';
import { createEconomyPort, evaluateGameReward, normalizeDailyCaps } from '../modules/economy';
import { buildDeskOwnerRegistry, createInventoryPort, inventoryCommands } from '../modules/inventory';
import { createRewardPort, hasIdempotencyKey, recordIdempotencyKey, rewardsCommands } from '../modules/rewards';
import { socialCommands } from '../modules/social';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { normalizeCommunityGoal } from '../modules/activities/quests/domain/communityGoal';
import { normalizeDailyQuestsAndHidden } from '../modules/activities/quests/domain/dailyQuests';
import { createOfficeEventBus } from './eventWiring';

const handlers: OfficeCommandHandlers<EconomyCommandType> = {
  ...achievementsCommands,
  ...commerceCommands,
  ...customizationCommands,
  ...seasonalCommands,
  ...inventoryCommands,
  ...minigamesCommands,
  ...questsCommands,
  ...rewardsCommands,
  ...socialCommands,
};

export function applyOfficeCommand<K extends EconomyCommandType>(
  profile: PlayerProfileState,
  world: OfficeWorldState,
  command: EconomyCommandEnvelope<K>,
  now: number,
  timeZone?: string,
): EconomyCommandResult {
  if (hasIdempotencyKey(profile, command.idempotencyKey)) {
    return { ok: true, deduplicated: true, coinsDelta: 0, profile, world };
  }

  profile = normalizeDailyQuestsAndHidden(profile, now, timeZone);
  world = { ...world, communityGoal: normalizeCommunityGoal(world.communityGoal, now, timeZone) };
  const draft: ProfileDraft = {
    read(actorId) {
      if (actorId !== command.playerId) throw new Error('Actor does not own command draft');
      return tx.profile;
    },
    write(actorId, next) {
      if (actorId !== command.playerId) throw new Error('Actor does not own command draft');
      tx.profile = next;
    },
  };
  const economy = createEconomyPort(draft);
  // Keep progression in the same persistence commit as the command that earned it.
  const pending: Array<() => void> = [];
  const tx: OfficeTransaction = {
    profile,
    world,
    timeZone,
    economy,
    inventory: createInventoryPort(draft),
    rewards: createRewardPort(economy, draft),
    desks: OFFICE_MAP_DATA.desks,
    deskOwners: buildDeskOwnerRegistry,
    gameRewards: {
      normalizeCaps: (caps, at) => normalizeDailyCaps(caps, at, timeZone),
      evaluate: (caps, proof, at, cooldown) => evaluateGameReward(caps, proof, at, cooldown, timeZone),
    },
    createAuditEntry: (actorId, action, detail, timestamp) => ({
      id: `audit-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp, actorId, action, detail,
    }),
    publish<K extends keyof DomainEventMap>(event: K, data: DomainEventMap[K]) {
      pending.push(() => events.publish(event, data));
    },
    recordCommand: (actorId, key) => recordIdempotencyKey(draft.read(actorId).processedIdempotencyKeys, key),
  };
  const events = createOfficeEventBus(tx);
  const result = handlers[command.type](tx, command, now);
  if (!result.ok) return result;
  tx.profile = result.profile;
  tx.world = result.world;
  for (const publish of pending) publish();
  return { ...result, profile: tx.profile, world: tx.world };
}
