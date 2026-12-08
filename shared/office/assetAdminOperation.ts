import type { AssetAdminRequest, AssetInspection } from '../../src/kernel/types/assetAdministration';
import type { AssetGiftParty } from '../../src/kernel/types/assetGift';
import type { EconomyCommandEnvelope, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../src/kernel/types/inventory';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { inventoryFromAssets, migrateInventoryAssets } from '../../src/modules/inventory/domain/inventoryAssets';
import { isInventoryAssetReserved } from '../../src/modules/inventory/domain/assetReservations';
import { ownedAvatarCosmetics } from '../../src/modules/customization/domain/avatarCosmetics';

export async function prepareAssetAdminOperation(options: {
  command: EconomyCommandEnvelope<'ADMIN_ASSET_ACTION'>;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  now: number;
  findAccount(username: string): Promise<AssetGiftParty | null>;
  loadProfile(id: string): Promise<PlayerProfileState>;
}) {
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  const { command, profile, world, now } = options;
  const request: AssetAdminRequest = command.payload;
  if (
    !request ||
    typeof request.username !== 'string' ||
    typeof request.reason !== 'string' ||
    profile.playerId !== command.playerId
  ) {
    return fail('Thông tin quản trị không hợp lệ.');
  }
  const username = request.username.trim().toLowerCase();
  const reason = request.reason.trim();
  if (!/^[\w.-]{1,80}$/.test(username) || reason.length < 3 || reason.length > 240) {
    return fail('Cần tên đăng nhập hợp lệ và lý do từ 3 đến 240 ký tự.');
  }
  const subject = await options.findAccount(username);
  if (!subject) return fail('Không tìm thấy nhân viên đang hoạt động.');
  const original = subject.id === profile.playerId ? profile : await options.loadProfile(subject.id);
  if (original.playerId !== subject.id) return fail('Không xác minh được hồ sơ nhân viên.');
  let next = original;
  const assets = original.inventoryAssets ?? migrateInventoryAssets(subject.id, original.inventory);
  let details = '';
  let inspection: AssetInspection | undefined;
  switch (request.action) {
    case 'inspect':
      inspection = {
        playerId: subject.id,
        displayName: subject.displayName,
        assets: assets.slice(0, 250),
        protectedItemIds: original.protectedCatalogItemIds ?? [],
        openGiftReferences: (original.assetGifts ?? [])
          .filter((gift) => gift.sender.id === subject.id && gift.status === 'pending')
          .map((gift) => ({
            id: gift.id,
            lines: gift.lines.map(({ itemId, quantity }) => ({ itemId, quantity })),
            trade: Boolean(gift.trade),
          })),
        openListings: (original.marketListings ?? [])
          .filter((row) => row.sellerId === subject.id && row.status === 'open')
          .map(({ id, itemId, quantity }) => ({ id, itemId, quantity })),
        orderIds: (original.recentShopOrders ?? []).map((order) => order.id),
      };
      break;
    case 'grant': {
      const item = getItemDefinition(request.itemId, world.catalogRevisions);
      if (
        !item ||
        item.lifecycle !== 'active' ||
        !Number.isSafeInteger(request.quantity) ||
        request.quantity < 1 ||
        request.quantity > MAX_SHOP_PURCHASE_QUANTITY ||
        (item.ownershipKind === 'entitlement' &&
          (request.quantity !== 1 || assets.some((asset) => asset.itemId === item.id)))
      ) {
        return fail('Vật phẩm hoặc số lượng cấp phát không hợp lệ.');
      }
      const draft = {
        read(id: string) {
          if (id !== subject.id) throw new Error('Wrong grant recipient');
          return next;
        },
        write(id: string, value: PlayerProfileState) {
          if (id !== subject.id || value.playerId !== id) throw new Error('Wrong grant recipient');
          next = value;
        },
      };
      createInventoryPort(draft, world.catalogRevisions).addItem(subject.id, item.id, now, request.quantity, 'admin');
      details = `${request.quantity} × ${item.id}`;
      break;
    }
    case 'revoke': {
      const target = assets.find((asset) => asset.assetId === request.assetId);
      if (!target) return fail('Không thấy bản thể trong kho. Tài sản ký quỹ phải được giải quyết từ giao dịch gốc.');
      if (isInventoryAssetReserved(original, world, target))
        return fail('Không được thu hồi vật phẩm đang đặt hoặc đang trang bị.');
      const kept = assets.filter((asset) => asset.assetId !== target.assetId);
      next = { ...original, inventoryAssets: kept, inventory: inventoryFromAssets(kept) };
      if (next.avatarCosmetics) {
        next.avatarCosmetics = ownedAvatarCosmetics(next, (id) => getItemDefinition(id, world.catalogRevisions));
      }
      details = target.assetId;
      break;
    }
    default:
      return fail('Thao tác quản trị không hợp lệ.');
  }
  return {
    ok: true as const,
    profile: subject.id === profile.playerId ? next : profile,
    peerChange: subject.id !== profile.playerId && next !== original ? { before: original, after: next } : null,
    inspection,
    world: {
      ...world,
      auditLogs: [
        ...world.auditLogs,
        {
          id: JSON.stringify(['asset-admin', profile.playerId, command.idempotencyKey]),
          timestamp: now,
          actorId: profile.playerId,
          action: `asset-admin.${request.action}`,
          detail: `${subject.id} ${details} · ${reason}`,
        },
      ].slice(-250),
    },
  };
}
