import type { OfficeCommandHandlers } from '../../../../kernel/contracts/OfficeTransaction';
import { ACHIEVEMENT_DEFINITIONS, evaluateUnlockedAchievements } from '../domain/achievements';

export const achievementsCommands = {
  CLAIM_ACHIEVEMENT: (tx, command, now) => {
    let { profile, world } = tx;
    const { achievementId } = command.payload;
    const def = ACHIEVEMENT_DEFINITIONS.find((a) => a.id === achievementId);
    if (!def) {
      return { ok: false, errorVi: 'Thành tích không tồn tại.', profile, world };
    }
    if (!evaluateUnlockedAchievements(profile).includes(achievementId)) {
      return { ok: false, errorVi: 'Bạn chưa mở khóa thành tích này.', profile, world };
    }
    if (profile.claimedAchievements.includes(achievementId)) {
      return { ok: false, errorVi: 'Bạn đã nhận thưởng thành tích này rồi.', profile, world };
    }
    profile = {
      ...profile,
      claimedAchievements: [...profile.claimedAchievements, achievementId],
    };
    tx.profile = profile;
    tx.rewards.grant(command.playerId, {
      amount: def.rewardOc,
      source: 'achievement',
      labelVi: `Thành tích: ${def.titleVi}`,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;
    return { ok: true, coinsDelta: def.rewardOc, profile, world };
  },

  EQUIP_BADGE: (tx, command, now) => {
    let { profile, world } = tx;
    const { achievementId } = command.payload;
    let unlockedAchievements = profile.unlockedAchievements;
    if (achievementId !== null) {
      unlockedAchievements = evaluateUnlockedAchievements(profile);
      if (!unlockedAchievements.includes(achievementId)) {
        return { ok: false, errorVi: 'Bạn chưa mở khóa huy hiệu này.', profile, world };
      }
    }
    profile = {
      ...profile,
      unlockedAchievements,
      activeBadgeId: achievementId,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    return { ok: true, coinsDelta: 0, profile, world };
  },
} satisfies OfficeCommandHandlers<'CLAIM_ACHIEVEMENT' | 'EQUIP_BADGE'>;
