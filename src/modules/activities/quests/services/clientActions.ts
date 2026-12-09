import type { EmployeeId } from '../../../../kernel/types/actor';
import type { DailyQuestId, HiddenObjectSpawn } from '../../../../kernel/types/activity';
import type { OfficeCommandRequest } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';
import { LogicalOperations } from '../../../../app/logicalOperations';

export function createQuestsActions(resolveClient: () => OfficeClientPort) {
  const operations = new LogicalOperations();
  type QuestIntent = Pick<OfficeCommandRequest, 'type' | 'payload'>;

  function run(action: QuestIntent, target: string, actorOverride?: EmployeeId, interactionId?: string) {
    const client = resolveClient();
    const actorId = actorOverride ?? client.session()?.id ?? client.profile().playerId;
    const session = client.session();
    const logicalKey = JSON.stringify([actorId, action.type, target]);
    return operations.run(logicalKey, async () => {
      if (!client.identity.hasPermission(actorId, 'quest.claim')) {
        const errorVi = client.permissionDeniedReason('quest.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      // Daily/weekly targets retain their identity across tabs, reconnects and a lost response.
      const commandId = `quest:${action.type}:${target}`;
      const result = await client.submit(
        {
          ...action,
          idempotencyKey: commandId,
          interactionId,
          playerId: actorId,
          clientTimestamp: client.clock.now(actorId),
        } as OfficeCommandRequest,
        actorId,
      );
      if (client.session() !== session || result.deduplicated) return result;
      if (!result.ok) {
        if (result.errorVi)
          operations.terminal(`${logicalKey}:rejected`, () => client.notify(actorId, result.errorVi!, 'warning'));
        return result;
      }
      if (typeof result.coinsDelta !== 'number') return result;
      const amount = result.coinsDelta;
      operations.terminal(`${logicalKey}:committed`, () => {
        if (action.type === 'COLLECT_HIDDEN_OBJECT') {
          const object = result.meta?.hiddenObject as HiddenObjectSpawn | undefined;
          const objectName = object?.nameVi ?? 'vật phẩm ẩn';
          const isBadge = /^Huy hiệu\s+/i.test(objectName);
          const badgeShortName = objectName.replace(/^Huy hiệu\s+/i, '');
          const titleVi = isBadge ? `Huy hiệu mới: ${badgeShortName}` : `Khám phá: ${objectName}`;
          client.play(actorId, 'playHiddenCollect');
          client.notify(actorId, `Tìm thấy ${objectName}`, 'success', {
            kind: isBadge ? 'achievement' : 'reward',
            titleVi,
            rewardOc: amount,
          });
        } else if (action.type === 'CLAIM_COMMUNITY_GOAL') {
          client.play(actorId, 'playAchievementUnlock');
          client.notify(actorId, 'Hoàn thành Mục tiêu Cộng đồng', 'success', {
            kind: 'achievement',
            titleVi: 'Thưởng Mục tiêu Cộng đồng',
            rewardOc: amount,
          });
        } else {
          client.play(actorId, 'playCoinEarned');
          client.notify(actorId, 'Hoàn thành nhiệm vụ hàng ngày', 'success', {
            kind: 'reward',
            titleVi: 'Nhận thưởng nhiệm vụ',
            rewardOc: amount,
          });
        }
      });
      return result;
    });
  }

  return {
    collectHiddenObject: (hiddenId: string, actorId?: EmployeeId, interactionId?: string) =>
      run({ type: 'COLLECT_HIDDEN_OBJECT', payload: { hiddenId } }, hiddenId, actorId, interactionId),
    claimQuest: (questId: DailyQuestId, actorId?: EmployeeId) => {
      const date = resolveClient().profile(actorId).questsDateKey;
      return run({ type: 'CLAIM_QUEST', payload: { questId, dateKey: date } }, `${date}:${questId}`, actorId);
    },
    claimCommunityGoal: (actorId?: EmployeeId) => {
      const weekKey = resolveClient().world(actorId).communityGoal.weekKey;
      return run({ type: 'CLAIM_COMMUNITY_GOAL', payload: { weekKey } }, weekKey, actorId);
    },
    resetQuestOperations: () => operations.clear(),
  };
}
