import type { CatalogDraftRequest, CatalogPublishRequest } from '../../../kernel/types/catalogManagement';
import type { AssetAdminRequest, AssetInspection } from '../../../kernel/types/assetAdministration';
import type { EmployeeId } from '../../../kernel/types/actor';
import type { EquippedPetLoadout } from '../../../kernel/types/inventory';
import type { EconomyCommandEnvelope, OfficeCommandPayloads } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

function normalizePetNickname(value: string): string {
  // The Worker counts UTF-16 code units; iterate whole code points to avoid splitting an emoji.
  let nickname = '';
  for (const character of value.trim()) {
    if (nickname.length + character.length > 18) break;
    nickname += character;
  }
  return nickname.trimEnd();
}

export function createInventoryActions(resolveClient: () => OfficeClientPort) {
  async function submitAssetProgression(
    type: 'ENHANCE_ASSET' | 'RECYCLE_ASSET',
    assetId: string,
    expectedLevel: number,
  ) {
    const client = resolveClient();
    const actorId = client.session()?.id;
    if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return false;
    const command: EconomyCommandEnvelope<typeof type> = {
      idempotencyKey: client.makeCommandKey('asset-progress', actorId),
      playerId: actorId,
      type,
      payload: { assetId, expectedLevel },
      clientTimestamp: client.clock.now(actorId),
    };
    const result = await client.submit(command, actorId);
    if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    if (result.ok && !result.deduplicated)
      client.notify(actorId, type === 'ENHANCE_ASSET' ? 'Đã nâng cấp vật phẩm.' : 'Đã tái chế vật phẩm.', 'success');
    return result.ok;
  }
  return {
    saveCatalogDraft: async (payload: CatalogDraftRequest) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.catalog.manage')) return false;
      const result = await client.submit(
        {
          type: 'SAVE_CATALOG_DRAFT',
          playerId: actorId,
          payload,
          clientTimestamp: client.clock.now(actorId),
          idempotencyKey: client.makeCommandKey('catalog-draft', actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    publishCatalogItem: async (payload: CatalogPublishRequest) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.catalog.manage')) return false;
      const result = await client.submit(
        {
          type: 'PUBLISH_CATALOG_ITEM',
          playerId: actorId,
          payload,
          clientTimestamp: client.clock.now(actorId),
          idempotencyKey: client.makeCommandKey('catalog-admin', actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    adminAssetAction: async (payload: AssetAdminRequest) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.employees.manage')) return { ok: false };
      const command: EconomyCommandEnvelope<'ADMIN_ASSET_ACTION'> = {
        type: 'ADMIN_ASSET_ACTION',
        playerId: actorId,
        payload,
        clientTimestamp: client.clock.now(actorId),
        idempotencyKey: client.makeCommandKey('asset-admin', actorId),
      };
      const result = await client.submit(command, actorId);
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      if (result.ok && payload.action !== 'inspect' && !result.deduplicated)
        client.notify(actorId, 'Đã ghi thay đổi tài sản vào nhật ký.', 'success');
      return { ok: result.ok, inspection: result.meta?.assetInspection as AssetInspection | undefined };
    },
    enhanceAsset: (assetId: string, level: number) => submitAssetProgression('ENHANCE_ASSET', assetId, level),
    recycleAsset: (assetId: string, level: number) => submitAssetProgression('RECYCLE_ASSET', assetId, level),
    craftItem: async (payload: OfficeCommandPayloads['CRAFT_ITEM']) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return;
      const command: EconomyCommandEnvelope<'CRAFT_ITEM'> = {
        type: 'CRAFT_ITEM',
        playerId: actorId,
        payload,
        idempotencyKey: client.makeCommandKey('craft', actorId),
        clientTimestamp: client.clock.now(actorId),
      };
      const result = await client.submit(command, actorId);
      if (result.ok && !result.deduplicated) client.notify(actorId, 'Đã chế tạo vật phẩm.', 'success');
      else if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    setItemProtection: async (itemId: string, protect: boolean) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return;
      const command: EconomyCommandEnvelope<'SET_ITEM_PROTECTION'> = {
        type: 'SET_ITEM_PROTECTION',
        playerId: actorId,
        payload: { itemId, protected: protect },
        idempotencyKey: client.makeCommandKey('item-protection', actorId),
        clientTimestamp: client.clock.now(actorId),
      };
      const result = await client.submit(command, actorId);
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    },
    setQuickbar: async (itemIds: string[]) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return false;
      const result = await client.submit(
        {
          type: 'SET_INVENTORY_QUICKBAR',
          playerId: actorId,
          payload: { itemIds },
          idempotencyKey: client.makeCommandKey('inventory-quickbar', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    setInventoryFavorite: async (itemIds: string[], favorite: boolean) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return;
      const result = await client.submit(
        {
          type: 'SET_INVENTORY_FAVORITE',
          playerId: actorId,
          payload: { itemIds: [...new Set(itemIds)].sort(), favorite },
          idempotencyKey: client.makeCommandKey('inventory-favorite', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    equipPet: async (loadout: EquippedPetLoadout | null, requestedActorId?: EmployeeId) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'pet.manage')) {
        const errorVi = client.permissionDeniedReason('pet.manage');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const prevProfile = client.profile(actorId);
      const prevPet = prevProfile.equippedPet;
      const normalizedLoadout = loadout ? { ...loadout, nickname: normalizePetNickname(loadout.nickname) } : null;
      const cmd: EconomyCommandEnvelope<'EQUIP_PET', EquippedPetLoadout | null> = {
        idempotencyKey: client.makeCommandKey('equip-pet', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'EQUIP_PET',
        payload: normalizedLoadout,
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playWave');
        let msg = 'Đã cất thú cưng vào kho.';
        if (normalizedLoadout) {
          const { petId, accessoryId } = normalizedLoadout;
          const nickname = res.profile.equippedPet?.nickname ?? normalizedLoadout.nickname;
          if (prevPet && prevPet.petId === petId && prevPet.accessoryId !== accessoryId) {
            msg = accessoryId ? `Đã đeo phụ kiện cho ${nickname}!` : `Đã tháo phụ kiện cho ${nickname}.`;
          } else {
            msg = `Đã dẫn ${nickname} đi cùng trong văn phòng!`;
          }
        }
        client.notify(actorId, msg, 'success');
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },
  };
}
