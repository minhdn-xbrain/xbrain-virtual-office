import type { OfficeTransaction } from '../../../../kernel/contracts/OfficeTransaction';
import type { DomainEventBus } from '../../../../kernel/events/DomainEventBus';
import type { PlayerStatsCounters } from '../../../../kernel/types/activity';
import { evaluateUnlockedAchievements } from '../domain/achievements';

export function trackAchievements(events: DomainEventBus, tx: Pick<OfficeTransaction, 'profile'>): void {
  const progress = (change: (stats: PlayerStatsCounters) => Partial<PlayerStatsCounters>) => {
    const profile = tx.profile;
    const next = { ...profile, stats: { ...profile.stats, ...change(profile.stats) } };
    tx.profile = { ...next, unlockedAchievements: evaluateUnlockedAchievements(next) };
  };

  events.subscribe('commerce.itemPurchased', ({ quantity }) =>
    progress((stats) => ({ itemsPurchased: stats.itemsPurchased + quantity })),
  );
  events.subscribe('minigame.completed', ({ won }) =>
    progress((stats) => ({ gamesPlayed: stats.gamesPlayed + 1, gamesWon: stats.gamesWon + Number(won) })),
  );
  events.subscribe('customization.deskUpdated', ({ placedCount }) =>
    progress((stats) => ({ decorPlacedCount: Math.max(stats.decorPlacedCount, placedCount) })),
  );
  events.subscribe('inventory.petEquipped', () => {
    tx.profile = { ...tx.profile, unlockedAchievements: evaluateUnlockedAchievements(tx.profile) };
  });
  events.subscribe('quests.hiddenObjectCollected', () =>
    progress((stats) => ({ hiddenObjectsFound: stats.hiddenObjectsFound + 1 })),
  );
  events.subscribe('social.giftSent', () => progress((stats) => ({ giftsSent: stats.giftsSent + 1 })));
  events.subscribe('office.activityRecorded', ({ kind }) => {
    if (kind === 'friendly') progress((stats) => ({ wavesSent: stats.wavesSent + 1 }));
    if (kind === 'overtime') progress((stats) => ({ overtimeMinutes: stats.overtimeMinutes + 1 }));
  });
}
