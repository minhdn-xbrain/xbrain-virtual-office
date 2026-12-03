import type { EmployeeId } from '../../../../kernel/types/actor';
import type { AchievementId } from '../../../../kernel/types/activity';
import type { EconomyCommandEnvelope } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';

export function createAchievementsActions(resolveClient: () => OfficeClientPort) {
  return {
    claimAchievement: async (achievementId: AchievementId, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'quest.claim')) {
        const errorVi = client.permissionDeniedReason('quest.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'CLAIM_ACHIEVEMENT', { achievementId: AchievementId }> = {
        idempotencyKey: client.makeCommandKey(`ach-${achievementId}`, actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'CLAIM_ACHIEVEMENT',
        payload: { achievementId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.play(actorId, 'playAchievementUnlock');
        client.notify(actorId, `Mở khóa thưởng thành tích (+${res.coinsDelta ?? 0} OC)!`, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },

    equipBadge: async (achievementId: AchievementId | null, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'inventory.manage')) {
        const errorVi = client.permissionDeniedReason('inventory.manage');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'EQUIP_BADGE', { achievementId: AchievementId | null }> = {
        idempotencyKey: client.makeCommandKey('badge', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'EQUIP_BADGE',
        payload: { achievementId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok) {
        client.notify(actorId, 
          achievementId ? 'Đã gắn huy hiệu lên bảng tên!' : 'Đã gỡ huy hiệu.',
          'info',
        );
      }
      return res;
    },
  };
}
