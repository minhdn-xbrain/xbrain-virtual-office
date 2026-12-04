import type { EmployeeId } from '../../../kernel/types/actor';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

export function createCommerceActions(resolveClient: () => OfficeClientPort) {
  return {
    purchaseItem: async (itemId: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'shop.purchase')) {
        const errorVi = client.permissionDeniedReason('shop.purchase');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'PURCHASE_ITEM', { itemId: string }> = {
        idempotencyKey: client.makeCommandKey('buy', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'PURCHASE_ITEM',
        payload: { itemId },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playItemPickup');
        client.notify(actorId, `Đã mua ${client.getItemName(actorId, itemId) ?? itemId}!`, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },
  };
}
