import type { OfficeCommandHandlers } from '../../../../kernel/contracts/OfficeTransaction';
import { getLocalDateKey } from '../../../../kernel/types/dateKeys';
import { DAILY_QUEST_DEFINITIONS, getDailyHiddenObjects } from '../domain/dailyQuests';

export const questsCommands = {
  COLLECT_HIDDEN_OBJECT: (tx, command, now) => {
    let { profile, world } = tx;
    const { hiddenId } = command.payload;
    const todayKey = getLocalDateKey(now, tx.timeZone);
    const spawns = getDailyHiddenObjects(todayKey);
    const target = spawns.find((s) => s.id === hiddenId);
    if (!target) {
      return { ok: false, errorVi: 'Vật phẩm ẩn không còn hiệu lực hôm nay.', profile, world };
    }
    if (profile.collectedHiddenIds.includes(hiddenId)) {
      return { ok: false, errorVi: 'Bạn đã thu thập vật phẩm này hôm nay rồi.', profile, world };
    }
    profile = {
      ...profile,
      collectedHiddenIdsDateKey: todayKey,
      collectedHiddenIds: [...profile.collectedHiddenIds, hiddenId],
    };
    tx.profile = profile;
    tx.rewards.grant(command.playerId, {
      amount: target.rewardOc,
      source: 'hidden_object',
      labelVi: `Tìm thấy ${target.nameVi} (${target.zoneId})`,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;
    tx.publish('quests.hiddenObjectCollected', { actorId: command.playerId, occurredAt: now, objectId: hiddenId });
    return {
      ok: true,
      coinsDelta: target.rewardOc,
      profile,
      world,
      meta: { hiddenObject: target },
    };
  },

  CLAIM_QUEST: (tx, command, now) => {
    let { profile, world } = tx;
    const { questId, dateKey } = command.payload;
    if (dateKey && dateKey !== profile.questsDateKey) {
      return { ok: false, errorVi: 'Nhiệm vụ ngày này đã hết hạn.', profile, world };
    }
    const def = DAILY_QUEST_DEFINITIONS.find((q) => q.id === questId);
    const prog = profile.quests[questId];
    if (!def || !prog) {
      return { ok: false, errorVi: 'Nhiệm vụ không tồn tại.', profile, world };
    }
    if (prog.claimed) {
      return { ok: false, errorVi: 'Bạn đã nhận thưởng nhiệm vụ này rồi.', profile, world };
    }
    if (prog.progress < def.target) {
      return { ok: false, errorVi: 'Bạn chưa hoàn thành mục tiêu nhiệm vụ.', profile, world };
    }
    profile = {
      ...profile,
      quests: {
        ...profile.quests,
        [questId]: { ...prog, claimed: true },
      },
    };
    tx.profile = profile;
    tx.rewards.grant(command.playerId, {
      amount: def.rewardOc,
      source: 'daily_quest',
      labelVi: `Hoàn thành nhiệm vụ: ${def.titleVi}`,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;
    tx.publish('quests.questClaimed', { actorId: command.playerId, occurredAt: now });
    return { ok: true, coinsDelta: def.rewardOc, profile, world };
  },

  CLAIM_COMMUNITY_GOAL: (tx, command, now) => {
    let { profile, world } = tx;
    if (profile.communityClaimWeek === world.communityGoal.weekKey) {
      return { ok: false, errorVi: 'Bạn đã nhận thưởng mục tiêu tuần này rồi.', profile, world };
    }
    if (world.communityGoal.currentCount < world.communityGoal.targetCount) {
      return { ok: false, errorVi: 'Mục tiêu cộng đồng tuần này chưa hoàn thành.', profile, world };
    }
    const bonus = world.communityGoal.bonusOc;
    tx.profile = { ...profile, communityClaimWeek: world.communityGoal.weekKey };
    tx.rewards.grant(command.playerId, {
      amount: bonus,
      source: 'community_goal',
      labelVi: 'Thưởng hoàn thành Mục tiêu Cộng đồng tuần',
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
    profile = tx.profile;
    return { ok: true, coinsDelta: bonus, profile, world };
  },

  RECORD_ACTIVITY_EVENT: (tx, command, now) => {
    let { profile, world } = tx;
    const { kind } = command.payload;
    profile = {
      ...profile,
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    tx.publish('office.activityRecorded', { actorId: command.playerId, occurredAt: now, kind });
    return { ok: true, coinsDelta: 0, profile, world };
  },
} satisfies OfficeCommandHandlers<
  'COLLECT_HIDDEN_OBJECT' | 'CLAIM_QUEST' | 'CLAIM_COMMUNITY_GOAL' | 'RECORD_ACTIVITY_EVENT'
>;
