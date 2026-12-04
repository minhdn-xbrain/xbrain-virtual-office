import type { EmployeeId } from '../../../kernel/types/actor';
import type { DeskSlotId } from '../../../kernel/types/customization';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

export function createCustomizationActions(resolveClient: () => OfficeClientPort) {
  return {
    claimDesk: async (deskId: string, playerName: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'desk.claim')) {
        const errorVi = client.permissionDeniedReason('desk.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'CLAIM_DESK', { deskId: string; playerName: string }> = {
        idempotencyKey: client.makeCommandKey('claim-desk', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'CLAIM_DESK',
        payload: { deskId, playerName },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playItemPlace');
        client.notify(actorId, 'Đã nhận bàn làm việc của riêng bạn!', 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },

    releaseDesk: async (requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'desk.claim')) {
        const errorVi = client.permissionDeniedReason('desk.claim');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const profile = client.profile(actorId);
      const cmd: EconomyCommandEnvelope<'RELEASE_DESK', { deskId?: string | null }> = {
        idempotencyKey: client.makeCommandKey('release-desk', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'RELEASE_DESK',
        payload: { deskId: profile.claimedDeskId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.notify(actorId, 'Đã trả lại bàn làm việc.', 'info');
      }
      return res;
    },

    saveDeskLayout: async (deskId: string, slots: Record<DeskSlotId, string | null>, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;

      const ownerId = client.deskLayout(actorId, deskId)?.ownerId ?? null;
      if (!client.canEditDesk(actorId, ownerId)) {
        const errorVi = client.permissionDeniedReason('desk.edit.own');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<
        'SAVE_DESK_LAYOUT',
        { deskId: string; slots: Record<DeskSlotId, string | null> }
      > = {
        idempotencyKey: client.makeCommandKey('save-desk', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'SAVE_DESK_LAYOUT',
        payload: { deskId, slots },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playItemPlace');
        client.notify(actorId, 'Đã lưu trang trí bàn làm việc!', 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },
  };
}
