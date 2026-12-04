import type { EmployeeId } from '../../../kernel/types/actor';
import type { GiftEventPayload } from '../../../kernel/types/social';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import type { GiftBurstNotice } from './giftPresentation';

export function createGiftsActions(resolveClient: () => OfficeClientPort, showGiftBurst: (burst: GiftBurstNotice) => void) {
  return {
    sendGiftToColleague: async (itemId: string,
      fromPlayerName: string,
      toPlayerId: string,
      toPlayerName: string, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'gift.send')) {
        const errorVi = client.permissionDeniedReason('gift.send');
        client.notify(actorId, errorVi, 'warning');
        return { result: { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) } };
      }
      const now = client.clock.now(actorId);
      const cmd: EconomyCommandEnvelope<
        'SEND_GIFT',
        { itemId: string; toPlayerId: string; toPlayerName: string }
      > = {
        idempotencyKey: client.makeCommandKey(`gift-${toPlayerId}`, actorId),
        playerId: actorId,
        clientTimestamp: now,
        type: 'SEND_GIFT',
        payload: { itemId, toPlayerId, toPlayerName },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playGiftSent');
        const itemNameVi = client.getItemName(actorId, itemId) ?? 'Quà tặng';
        const giftPayload: GiftEventPayload = {
          id: cmd.idempotencyKey,
          fromPlayerId: actorId,
          fromPlayerName,
          toPlayerId,
          toPlayerName,
          itemId,
          itemNameVi,
          createdAt: now,
        };
        const burst: GiftBurstNotice = {
          id: giftPayload.id,
          toPlayerId,
          toPlayerName,
          itemNameVi,
          expiresAt: now + 4500,
        };
        if (client.session()?.id === actorId) showGiftBurst(burst);
        const reward = typeof res.coinsDelta === 'number' ? ` (+${res.coinsDelta} OC)` : '';
        client.notify(actorId, `Đã tặng ${itemNameVi} cho ${toPlayerName}${reward}!`, 'success');
        return { result: res, giftPayload };
      }
      if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return { result: res };
    },
  };
}
