import type { EmployeeId } from '../../../../kernel/types/actor';
import type { ActivityKind, DailyQuestId, HiddenObjectSpawn } from '../../../../kernel/types/activity';
import type { EconomyCommandEnvelope } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';

export function createQuestsActions(resolveClient: () => OfficeClientPort) {
  return {
    collectHiddenObject: async (hiddenId: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'quest.claim')) {
        const errorVi = client.permissionDeniedReason('quest.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'COLLECT_HIDDEN_OBJECT', { hiddenId: string }> = {
        idempotencyKey: client.makeCommandKey(`hidden-${hiddenId}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'COLLECT_HIDDEN_OBJECT',
        payload: { hiddenId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.play(actorId, 'playHiddenCollect');
        const obj = res.meta?.hiddenObject as HiddenObjectSpawn | undefined;
        client.notify(actorId, 
          `Tìm thấy ${obj?.nameVi ?? 'vật phẩm ẩn'} (+${res.coinsDelta ?? 25} OC)!`,
          'success',
        );
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },

    claimQuest: async (questId: DailyQuestId, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'quest.claim')) {
        const errorVi = client.permissionDeniedReason('quest.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'CLAIM_QUEST', { questId: DailyQuestId }> = {
        idempotencyKey: client.makeCommandKey(`quest-${questId}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'CLAIM_QUEST',
        payload: { questId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.play(actorId, 'playCoinEarned');
        client.notify(actorId, `Đã nhận thưởng nhiệm vụ (+${res.coinsDelta ?? 0} OC)!`, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },

    claimCommunityGoal: async (requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'quest.claim')) {
        const errorVi = client.permissionDeniedReason('quest.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'CLAIM_COMMUNITY_GOAL', Record<string, never>> = {
        idempotencyKey: client.makeCommandKey('community-goal', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'CLAIM_COMMUNITY_GOAL',
        payload: {},
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.play(actorId, 'playAchievementUnlock');
        client.notify(actorId, `Nhận thưởng Mục tiêu Cộng đồng (+${res.coinsDelta ?? 0} OC)!`, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },

    recordActivityEvent: async (kind: ActivityKind, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'economy.earn')) return;
      const cmd: EconomyCommandEnvelope<'RECORD_ACTIVITY_EVENT', { kind: typeof kind }> = {
        idempotencyKey: client.makeCommandKey(`act-${kind}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'RECORD_ACTIVITY_EVENT',
        payload: { kind },
      };
      await client.submit(cmd, actorId);
    },
  };
}
