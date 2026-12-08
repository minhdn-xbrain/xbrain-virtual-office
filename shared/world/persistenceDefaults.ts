import { OFFICE_WELCOME_ANNOUNCEMENT } from '../../src/kernel/config/brand';
import { INITIAL_WALLET_COINS } from '../../src/modules/economy/domain/wallet';
import { createSeededNpcLeaderboards } from '../../src/modules/activities/minigames/domain/leaderboard';
import { getLocalDateKey } from '../../src/kernel/types/dateKeys';
import { createInitialCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import { createInitialDailyQuests } from '../../src/modules/activities/quests/domain/dailyQuests';

import { SCHEMA_VERSION, type OfficeWorldState, type PlayerProfileState } from '../../src/kernel/ports/officeSave';

export function createDefaultPlayerProfile(
  playerId: string,
  nowMs = Date.now(),
  timeZone?: string,
): PlayerProfileState {
  const todayKey = getLocalDateKey(nowMs, timeZone);
  return {
    schemaVersion: SCHEMA_VERSION,
    playerId,
    walletBalance: INITIAL_WALLET_COINS,
    transactions: [
      {
        id: `tx-init-${nowMs}`,
        idempotencyKey: `init-${playerId}`,
        type: 'earn',
        amount: INITIAL_WALLET_COINS,
        source: 'initial_grant',
        labelVi: 'Quỹ khởi đầu nhân viên mới',
        createdAt: nowMs,
      },
    ],
    inventory: [
      // Gift starter so players can test Desk Editor / Gifts immediately or buy more with 500 OC
      { itemId: 'decor-cactus-mini', quantity: 1, acquiredAt: nowMs },
      { itemId: 'gift-iced-milk-coffee', quantity: 1, acquiredAt: nowMs },
    ],
    equippedPet: null,
    activeBadgeId: 'ach_newcomer',
    claimedDeskId: null,
    dailyCaps: {
      dateKey: todayKey,
      gameCoinsEarned: 0,
      lastRewardAtByGame: {},
    },
    questsDateKey: todayKey,
    quests: createInitialDailyQuests(),
    collectedHiddenIdsDateKey: todayKey,
    collectedHiddenIds: [],
    unlockedAchievements: ['ach_newcomer'],
    claimedAchievements: [],
    stats: {
      gamesPlayed: 0,
      gamesWon: 0,
      itemsPurchased: 0,
      decorPlacedCount: 0,
      hiddenObjectsFound: 0,
      giftsSent: 0,
      wavesSent: 0,
      overtimeMinutes: 0,
    },
    processedIdempotencyKeys: [],
  };
}

export function createEphemeralGuestProfile(
  playerId: string,
  nowMs = Date.now(),
  timeZone?: string,
): PlayerProfileState {
  const profile = createDefaultPlayerProfile(playerId, nowMs, timeZone);
  return {
    ...profile,
    walletBalance: 0,
    transactions: [],
    inventory: [],
    equippedPet: null,
    activeBadgeId: null,
    claimedDeskId: null,
    unlockedAchievements: [],
    claimedAchievements: [],
    collectedHiddenIds: [],
    processedIdempotencyKeys: [],
  };
}

export function createDefaultOfficeWorldState(
  supportsDemoNPCs: boolean,
  nowMs = Date.now(),
  timeZone?: string,
): OfficeWorldState {
  return {
    schemaVersion: SCHEMA_VERSION,
    deskLayouts: {},
    deskOwners: {},
    leaderboards: createSeededNpcLeaderboards(supportsDemoNPCs, nowMs),
    activeSeasonalEvent: 'normal',
    communityGoal: createInitialCommunityGoal(supportsDemoNPCs, nowMs, timeZone),
    guestAccessEnabled: true,
    announcementMessage: OFFICE_WELCOME_ANNOUNCEMENT,
    auditLogs: [],
  };
}
