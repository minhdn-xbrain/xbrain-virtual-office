import type { EmployeeId } from '../../../kernel/types/actor';
import type { DeskSlotId } from '../../../kernel/types/customization';
import type { EconomyCommandEnvelope, OfficeCommandPayloads } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

export function createCustomizationActions(resolveClient: () => OfficeClientPort) {
  async function customize<
    K extends
      | 'MANAGE_DESK_PRESET'
      | 'MANAGE_AVATAR_LOADOUT'
      | 'SET_AVATAR_COSMETIC'
      | 'SET_DESK_SHOWCASE'
      | 'VOTE_DESK_SHOWCASE',
  >(type: K, payload: OfficeCommandPayloads[K]) {
    const client = resolveClient();
    const actorId = client.session()?.id;
    const permission =
      type === 'MANAGE_DESK_PRESET' || type === 'SET_DESK_SHOWCASE'
        ? 'desk.edit.own'
        : type === 'VOTE_DESK_SHOWCASE'
          ? 'world.interact.basic'
          : 'inventory.manage';
    if (!actorId || !client.identity.hasPermission(actorId, permission)) return;
    const result = await client.submit(
      {
        type,
        payload,
        playerId: actorId,
        idempotencyKey: client.makeCommandKey(type, actorId),
        clientTimestamp: client.clock.now(actorId),
      },
      actorId,
    );
    if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    return result;
  }
  return {
    setDeskShowcase: (payload: OfficeCommandPayloads['SET_DESK_SHOWCASE']) => customize('SET_DESK_SHOWCASE', payload),
    voteDeskShowcase: (deskId: string) => customize('VOTE_DESK_SHOWCASE', { deskId }),
    manageDeskPreset: (payload: OfficeCommandPayloads['MANAGE_DESK_PRESET']) =>
      customize('MANAGE_DESK_PRESET', payload),
    manageAvatarLoadout: (payload: OfficeCommandPayloads['MANAGE_AVATAR_LOADOUT']) =>
      customize('MANAGE_AVATAR_LOADOUT', payload),
    setAvatarCosmetic: (payload: OfficeCommandPayloads['SET_AVATAR_COSMETIC']) =>
      customize('SET_AVATAR_COSMETIC', payload),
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

    saveDeskLayout: async (
      deskId: string,
      slots: Record<DeskSlotId, string | null>,
      requestedActorId?: EmployeeId,
      slotAssets?: Partial<Record<DeskSlotId, string>>,
      expectedVersion?: number,
    ) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;

      const ownerId = client.deskLayout(actorId, deskId)?.ownerId ?? null;
      if (!client.canEditDesk(actorId, ownerId)) {
        const errorVi = client.permissionDeniedReason('desk.edit.own');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'SAVE_DESK_LAYOUT'> = {
        idempotencyKey: client.makeCommandKey('save-desk', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'SAVE_DESK_LAYOUT',
        payload: {
          deskId,
          slots,
          ...(slotAssets ? { slotAssets } : {}),
          ...(expectedVersion === undefined ? {} : { expectedVersion }),
        },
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
