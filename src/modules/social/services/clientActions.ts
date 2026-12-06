import type { AssetGiftDecision, AssetGiftRequest } from '../../../kernel/types/assetGift';
import type { OfficeCommandPayloads } from '../../../kernel/ports/officeSave';
import type { EmployeeId } from '../../../kernel/types/actor';
import type { GiftEventPayload } from '../../../kernel/types/social';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import type { GiftBurstNotice } from './giftPresentation';

export function createGiftsActions(
  resolveClient: () => OfficeClientPort,
  showGiftBurst: (burst: GiftBurstNotice) => void,
) {
  async function submitAssetGift<
    K extends 'SEND_ASSET_GIFT' | 'SETTLE_ASSET_GIFT' | 'SET_ASSET_GIFT_PREFERENCE' | 'THANK_ASSET_GIFT',
  >(type: K, payload: OfficeCommandPayloads[K]) {
    const client = resolveClient();
    const actorId = client.session()?.id;
    const permission = type === 'SEND_ASSET_GIFT' ? 'gift.send' : 'inventory.manage';
    if (!actorId || !client.identity.hasPermission(actorId, permission)) return false;
    const command: EconomyCommandEnvelope<K> = {
      type,
      payload,
      playerId: actorId,
      idempotencyKey: client.makeCommandKey('asset-gift', actorId),
      clientTimestamp: client.clock.now(actorId),
    };
    const result = await client.submit(command, actorId);
    if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    if (result.ok && !result.deduplicated && type === 'SEND_ASSET_GIFT') {
      client.notify(
        actorId,
        'trade' in payload && payload.trade ? 'Đã gửi đề nghị trao đổi.' : 'Đã gửi quà.',
        'success',
      );
    }
    return result.ok;
  }
  return {
    manageGiftCampaign: async (payload: import('../../../kernel/types/giftCampaignSchedule').ManageGiftCampaign) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.gift.campaign')) return false;
      const result = await client.submit(
        {
          type: 'MANAGE_GIFT_CAMPAIGN',
          payload,
          playerId: actorId,
          idempotencyKey: client.makeCommandKey('campaign-schedule', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    launchGiftCampaign: async (payload: import('../../../kernel/types/assetGift').GiftCampaignRequest) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.gift.campaign')) return false;
      const result = await client.submit(
        {
          type: 'LAUNCH_GIFT_CAMPAIGN',
          payload,
          playerId: actorId,
          idempotencyKey: client.makeCommandKey('gift-campaign', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    thankAssetGift: (giftId: string) => submitAssetGift('THANK_ASSET_GIFT', { giftId }),
    sendAssetGift: (request: AssetGiftRequest) => submitAssetGift('SEND_ASSET_GIFT', request),
    settleAssetGift: (giftId: string, decision: AssetGiftDecision) =>
      submitAssetGift('SETTLE_ASSET_GIFT', { giftId, decision }),
    setAcceptsAssetGifts: (accepts: boolean) => submitAssetGift('SET_ASSET_GIFT_PREFERENCE', { accepts }),
    sendGiftToColleague: async (
      itemId: string,
      fromPlayerName: string,
      toPlayerId: string,
      toPlayerName: string,
      requestedActorId?: EmployeeId,
    ) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'gift.send')) {
        const errorVi = client.permissionDeniedReason('gift.send');
        client.notify(actorId, errorVi, 'warning');
        return { result: { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) } };
      }
      const now = client.clock.now(actorId);
      const cmd: EconomyCommandEnvelope<'SEND_GIFT', { itemId: string; toPlayerId: string; toPlayerName: string }> = {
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
