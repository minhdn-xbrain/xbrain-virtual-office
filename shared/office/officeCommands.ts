import type {
  OfficeCommandHandlers,
  OfficeTransaction,
  ProfileDraft,
} from '../../src/kernel/contracts/OfficeTransaction';
import { DEFAULT_COMMERCE_POLICY } from '../../src/kernel/types/economy';
import type { DomainEventMap } from '../../src/kernel/events/DomainEventMap';
import type {
  EconomyCommandEnvelope,
  EconomyCommandResult,
  EconomyCommandType,
  OfficeWorldState,
  PlayerProfileState,
} from '../../src/kernel/ports/officeSave';
import { achievementsCommands } from '../../src/modules/activities/achievements/services/commands';
import { minigamesCommands } from '../../src/modules/activities/minigames/services/commands';
import { normalizeCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import { normalizeDailyQuestsAndHidden } from '../../src/modules/activities/quests/domain/dailyQuests';
import { questsCommands } from '../../src/modules/activities/quests/services/commands';
import { seasonalCommands } from '../../src/modules/activities/quests/services/seasonalCommands';
import { commerceCommands } from '../../src/modules/commerce/services/commands';
import { customizationCommands } from '../../src/modules/customization/services/commands';
import { createEconomyPort } from '../../src/modules/economy/services/walletPort';
import { evaluateGameReward, normalizeDailyCaps } from '../../src/modules/economy/domain/gameCaps';
import { buildDeskOwnerRegistry } from '../../src/modules/inventory/domain/deskOwnership';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { inventoryCommands } from '../../src/modules/inventory/services/commands';
import { createRewardPort } from '../../src/modules/rewards/services/grantCoins';
import { hasIdempotencyKey, recordIdempotencyKey } from '../../src/modules/rewards/domain/idempotency';
import { rewardsCommands } from '../../src/modules/rewards/services/commands';
import { socialCommands } from '../../src/modules/social/services/commands';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { publishCatalogItem, saveCatalogDraft } from './catalogOperation';
import { itemBehaviorService } from '../../src/modules/inventory/services/itemBehaviorService';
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
  ADMIN_ASSET_ACTION: ({ profile, world }) => ({
    ok: false,
    profile,
    world,
    errorVi: 'Thiếu ngữ cảnh quản trị tài sản.',
  }),
  SAVE_CATALOG_DRAFT: saveCatalogDraft,
  PUBLISH_CATALOG_ITEM: publishCatalogItem,
  MANAGE_GIFT_CAMPAIGN: ({ profile, world }) => ({
    ok: false,
    profile,
    world,
    errorVi: 'Thiếu ngữ cảnh lịch chiến dịch.',
  }),
  LAUNCH_GIFT_CAMPAIGN: ({ profile, world }) => ({
    ok: false,
    profile,
    world,
    errorVi: 'Thiếu ngữ cảnh chiến dịch quà.',
  }),
  PUBLISH_SHOP_OFFER: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh ưu đãi.' }),
  CLOSE_SHOP_OFFER: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh ưu đãi.' }),
  SEND_OFFER_GIFT: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh quà ưu đãi.' }),
  REDEEM_SHOP_OFFER: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh ưu đãi.' }),
  SET_COMMERCE_POLICY: (tx, command, now) => {
    const { profile, world } = tx;
    const previous = world.commercePolicy ?? DEFAULT_COMMERCE_POLICY;
    const requested = command.payload;
    const bounded = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
    if (
      !requested ||
      requested.revision !== previous.revision ||
      !bounded(requested.marketFeePercent, 15) ||
      !bounded(requested.gestureReward, 10) ||
      !bounded(requested.rewardedGesturesPerDay, 5) ||
      (requested.giftLifetimeDays !== undefined &&
        (!bounded(requested.giftLifetimeDays, 90) || requested.giftLifetimeDays < 1))
    ) {
      return { ok: false, world, profile, errorVi: 'Chính sách không hợp lệ hoặc đã đổi phiên bản.' };
    }
    const commercePolicy = {
      marketFeePercent: requested.marketFeePercent,
      giftLifetimeDays: requested.giftLifetimeDays ?? previous.giftLifetimeDays ?? 30,
      gestureReward: requested.gestureReward,
      rewardedGesturesPerDay: requested.rewardedGesturesPerDay,
      revision: previous.revision + 1,
    };
    return {
      ok: true,
      profile: { ...profile, processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey) },
      world: {
        ...world,
        commercePolicy,
        auditLogs: [
          ...world.auditLogs,
          {
            id: JSON.stringify(['commerce-policy', command.playerId, command.idempotencyKey]),
            timestamp: now,
            actorId: command.playerId,
            action: command.type,
            detail: JSON.stringify({ previous, next: commercePolicy }),
          },
        ].slice(-250),
      },
    };
  },
  MODERATE_MARKET_LISTING: ({ profile, world }) => ({
    ok: false,
    profile,
    world,
    errorVi: 'Thiếu ngữ cảnh kiểm duyệt.',
  }),
  LIST_MARKET_ITEM: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh giữ tài sản.' }),
  SETTLE_MARKET_ITEM: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh thanh toán.' }),
  SEND_ASSET_GIFT: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh giữ quà.' }),
  THANK_ASSET_GIFT: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh lời cảm ơn.' }),
  SETTLE_ASSET_GIFT: ({ profile, world }) => ({ ok: false, profile, world, errorVi: 'Thiếu ngữ cảnh giữ quà.' }),
  SET_ASSET_GIFT_PREFERENCE: (tx, command) => {
    const accepts = command.payload?.accepts;
    if (typeof accepts !== 'boolean')
      return { ok: false, world: tx.world, profile: tx.profile, errorVi: 'Tùy chọn quà không hợp lệ.' };
    return {
      ok: true,
      world: tx.world,
      profile: {
        ...tx.profile,
        acceptsAssetGifts: accepts,
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },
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
    itemBehaviors: itemBehaviorService,
    inventory: createInventoryPort(draft, world.catalogRevisions, world),
    rewards: createRewardPort(economy, draft),
    desks: OFFICE_MAP_DATA.desks,
    deskOwners: buildDeskOwnerRegistry,
    gameRewards: {
      normalizeCaps: (caps, at) => normalizeDailyCaps(caps, at, timeZone),
      evaluate: (caps, proof, at, cooldown) => evaluateGameReward(caps, proof, at, cooldown, timeZone),
    },
    createAuditEntry: (actorId, action, detail, timestamp) => ({
      id: `audit-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      actorId,
      action,
      detail,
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
