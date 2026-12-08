import type { DeskSlotId } from '../../../kernel/types/customization';
import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import { claimDeskInWorld, releaseDeskInWorld, updateDeskSlotsInWorld } from '../domain/deskSystem';
import { cleanShowcaseSettings, voteForDesk } from '../domain/deskShowcase';
import { avatarCosmeticItemMatches, ownedAvatarCosmetics } from '../domain/avatarCosmetics';
import {
  MAX_CUSTOMIZATION_NAME,
  MAX_CUSTOMIZATION_PRESETS,
  type AvatarLoadout,
  type DeskLayout,
  type DeskPreset,
} from '../../../kernel/types/customization';
import type { EconomyCommandResult, OfficeCommandPayloads } from '../../../kernel/ports/officeSave';

function editPresets<T extends { id: string; name: string }>(
  presets: readonly T[],
  request: OfficeCommandPayloads['MANAGE_DESK_PRESET'],
  create: (name: string) => T | undefined,
): T[] | undefined {
  if (request.action === 'delete') return presets.filter((entry) => entry.id !== request.id);
  if (request.action === 'apply') return undefined;
  const name = request.name.trim();
  if (!name || name.length > MAX_CUSTOMIZATION_NAME) return undefined;
  if (request.action === 'rename') {
    if (!presets.some((entry) => entry.id === request.id)) return undefined;
    return presets.map((entry) => (entry.id === request.id ? { ...entry, name } : entry));
  }
  if (presets.length >= MAX_CUSTOMIZATION_PRESETS) return undefined;
  const entry = create(name);
  return entry ? [...presets, entry] : undefined;
}

const saveDeskLayout: OfficeCommandHandlers<'SAVE_DESK_LAYOUT'>['SAVE_DESK_LAYOUT'] = (tx, command, now) => {
  let { profile, world } = tx;
  const { deskId, slots, slotAssets, expectedVersion } = command.payload;
  const current = world.deskLayouts[deskId];
  if (expectedVersion !== undefined && current?.ownerId === command.playerId && current.version !== expectedVersion) {
    return {
      ok: false,
      errorCode: 'DESK_LAYOUT_CONFLICT',
      errorVi: 'Bố cục bàn đã thay đổi. Hãy xem lại trước khi lưu.',
      profile,
      world,
    };
  }
  const ownedSet = new Set(profile.inventory.filter((item) => item.quantity > 0).map((item) => item.itemId));
  const canPlace = (itemId: string) =>
    tx.inventory.getCatalogItem(command.playerId, itemId)?.capabilities.place === true;
  const res = updateDeskSlotsInWorld(world.deskLayouts, command.playerId, deskId, slots, ownedSet, now, canPlace);
  if (!res.ok) return { ok: false, errorVi: res.errorVi, profile, world };
  const layout = res.deskLayouts[deskId];
  const assets = tx.inventory.assets(command.playerId);
  const reserved = new Map(tx.inventory.reservations(command.playerId, { deskId }));
  const assetById = new Map(assets.map((asset) => [asset.assetId, asset]));
  const slotEnhancements: Partial<Record<DeskSlotId, number>> = {};
  const slotDefinitionVersions: Partial<Record<DeskSlotId, number>> = {};
  const slotInstances: NonNullable<DeskLayout['slotInstances']> = {};
  const previousLayout = world.deskLayouts[deskId];
  const previousByAsset = new Map(
    Object.entries(profile.deskPlacementAssetIds ?? {}).map(([slot, assetId]) => [
      assetId,
      previousLayout?.slotInstances?.[slot as DeskSlotId],
    ]),
  );
  const placementAssetIds: Partial<Record<DeskSlotId, string>> = {};
  const unavailable = {
    ok: false,
    errorVi: 'Bản thể không khả dụng hoặc không đủ số lượng để đặt cùng lúc.',
    profile,
    world,
  };
  function place(slot: DeskSlotId, asset: (typeof assets)[number]) {
    reserved.set(asset.assetId, (reserved.get(asset.assetId) ?? 0) + 1);
    if (asset.kind === 'instance') {
      placementAssetIds[slot] = asset.assetId;
      const item = tx.inventory.getCatalogItem(command.playerId, asset.itemId, asset.definitionVersion || undefined);
      const existing = previousByAsset.get(asset.assetId);
      const instance =
        item &&
        (existing?.definitionVersion === item.definitionVersion
          ? existing
          : tx.itemBehaviors.initialize(`placed:${crypto.randomUUID()}`, item));
      if (instance) {
        slotInstances[slot] = instance;
        slotDefinitionVersions[slot] = instance.definitionVersion;
      }
    }
    if (asset.definitionVersion > 0) slotDefinitionVersions[slot] = asset.definitionVersion;
    if (asset.enhancement > 0) slotEnhancements[slot] = Math.min(10, asset.enhancement);
  }
  for (const [key, assetId] of Object.entries(slotAssets ?? {})) {
    const slot = key as DeskSlotId;
    const asset = assetById.get(assetId);
    if (!asset || asset.kind !== 'instance' || layout.slots[slot] !== asset.itemId || reserved.has(asset.assetId))
      return unavailable;
    place(slot, asset);
  }
  const eligible = (asset: (typeof assets)[number], itemId: string) =>
    asset.itemId === itemId && asset.quantity > (reserved.get(asset.assetId) ?? 0);
  if (profile.claimedDeskId === deskId) {
    for (const [key, assetId] of Object.entries(profile.deskPlacementAssetIds ?? {})) {
      const slot = key as DeskSlotId;
      const itemId = layout.slots[slot];
      const asset = assetById.get(assetId);
      if (itemId && !placementAssetIds[slot] && asset && eligible(asset, itemId)) place(slot, asset);
    }
  }
  for (const [key, itemId] of Object.entries(layout.slots)) {
    const slot = key as DeskSlotId;
    if (!itemId || placementAssetIds[slot]) continue;
    const asset = assets.find((candidate) => eligible(candidate, itemId));
    if (!asset) return unavailable;
    place(slot, asset);
  }
  world = {
    ...world,
    deskLayouts: {
      ...res.deskLayouts,
      [deskId]: { ...layout, slotEnhancements, slotDefinitionVersions, slotInstances },
    },
  };
  profile = {
    ...profile,
    deskPlacementAssetIds: placementAssetIds,
    processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
  };
  tx.publish('customization.deskUpdated', {
    actorId: command.playerId,
    occurredAt: now,
    deskId,
    placedCount: res.placedCount,
  });
  return { ok: true, coinsDelta: 0, profile, world };
};

export const customizationCommands = {
  CLAIM_DESK: (tx, command, now) => {
    let { profile, world } = tx;
    const { deskId, playerName } = command.payload;
    const claim = claimDeskInWorld(
      world.deskLayouts,
      tx.desks,
      command.playerId,
      playerName,
      deskId,
      now,
      profile.claimedDeskId,
    );
    if (!claim.ok || !claim.claimedDeskId) {
      return { ok: false, errorVi: claim.errorVi, profile, world };
    }
    const retainsPlacementAssets =
      (profile.claimedDeskId === claim.claimedDeskId && Boolean(world.deskLayouts[deskId])) ||
      (claim.carriedFromDeskId !== undefined && profile.claimedDeskId === claim.carriedFromDeskId);
    world = {
      ...world,
      deskLayouts: claim.deskLayouts,
      deskOwners: tx.deskOwners(claim.deskLayouts),
      auditLogs: [
        ...world.auditLogs,
        tx.createAuditEntry(command.playerId, 'desk.claim', `Nhận bàn ${deskId} (${playerName})`, now),
      ].slice(-250),
    };
    profile = {
      ...profile,
      claimedDeskId: claim.claimedDeskId,
      ...(retainsPlacementAssets ? {} : { deskPlacementAssetIds: {} }),
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    tx.publish('customization.deskClaimed', { actorId: command.playerId, occurredAt: now, deskId });
    return { ok: true, coinsDelta: 0, profile, world };
  },

  RELEASE_DESK: (tx, command, now) => {
    let { profile, world } = tx;
    const { deskId } = command.payload ?? {};
    if (deskId && deskId !== profile.claimedDeskId) {
      return { ok: false, errorVi: 'Bàn này không thuộc về bạn.', profile, world };
    }
    const rel = releaseDeskInWorld(world.deskLayouts, command.playerId, deskId);
    world = {
      ...world,
      deskLayouts: rel.deskLayouts,
      deskOwners: tx.deskOwners(rel.deskLayouts),
    };
    profile = {
      ...profile,
      claimedDeskId: null,
      deskPlacementAssetIds: {},
      processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
    };
    return { ok: true, coinsDelta: 0, profile, world };
  },

  SAVE_DESK_LAYOUT: saveDeskLayout,

  SET_DESK_SHOWCASE: (tx, command, now) => {
    const { profile, world } = tx;
    const deskId = profile.claimedDeskId;
    const layout = deskId ? world.deskLayouts[deskId] : undefined;
    const request = command.payload;
    const settings = request?.visible === true ? cleanShowcaseSettings(request) : undefined;
    if (!deskId || !layout || layout.ownerId !== command.playerId || (!settings && request?.visible !== false))
      return { ok: false, world, profile, errorVi: 'Hãy nhận bàn và chọn tiêu đề hợp lệ.' };
    if (settings && !layout.showcase)
      tx.publish('customization.deskPublished', { actorId: command.playerId, deskId, occurredAt: now });
    const next = {
      ...layout,
      version: layout.version + 1,
      updatedAt: now,
      showcase: settings ? { ...settings, publishedAt: layout.showcase?.publishedAt ?? now } : undefined,
    };
    return {
      ok: true,
      world: { ...world, deskLayouts: { ...world.deskLayouts, [deskId]: next } },
      profile: {
        ...profile,
        deskShowcaseSettings: settings ?? profile.deskShowcaseSettings,
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },

  VOTE_DESK_SHOWCASE: (tx, command, now) => {
    const { profile, world } = tx;
    const { deskId } = command.payload;
    const vote = voteForDesk(
      Object.hasOwn(world.deskLayouts, deskId) ? world.deskLayouts[deskId] : undefined,
      command.playerId,
      profile.deskShowcaseVotes,
      now,
      tx.timeZone,
    );
    if (!vote)
      return { ok: false, world, profile, errorVi: 'Bàn này không khả dụng hoặc bạn đã bình chọn trong tuần.' };
    if (vote.milestone)
      tx.publish('customization.showcaseMilestone', { actorId: command.playerId, deskId, occurredAt: now });
    return {
      ok: true,
      world: { ...world, deskLayouts: { ...world.deskLayouts, [deskId]: vote.layout } },
      profile: {
        ...profile,
        deskShowcaseVotes: vote.votes,
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
    };
  },

  MANAGE_DESK_PRESET: (tx, command, now) => {
    const { profile, world } = tx;
    const request = command.payload;
    const presets = profile.deskPresets ?? [];
    const deskId = profile.claimedDeskId;
    const layout = deskId ? world.deskLayouts[deskId] : undefined;
    const failure: EconomyCommandResult = {
      ok: false,
      profile,
      world,
      errorVi: 'Không thể lưu hoặc áp dụng bố cục này.',
    };
    if (request.action === 'apply') {
      const preset = presets.find((entry) => entry.id === request.id);
      if (!deskId || layout?.ownerId !== command.playerId || !preset) return failure;
      return saveDeskLayout(
        tx,
        { ...command, type: 'SAVE_DESK_LAYOUT', payload: { deskId, slots: preset.slots } },
        now,
      );
    }
    const next = editPresets<DeskPreset>(presets, request, (name) =>
      layout?.ownerId === command.playerId ? { id: crypto.randomUUID(), name, slots: { ...layout.slots } } : undefined,
    );
    return next
      ? {
          ok: true,
          profile: {
            ...profile,
            deskPresets: next,
            processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
          },
          world,
        }
      : failure;
  },

  SET_AVATAR_COSMETIC: (tx, command) => {
    const { profile, world } = tx;
    const { slot, itemId } = command.payload;
    const catalog = (id: string) => tx.inventory.getCatalogItem(command.playerId, id);
    const cosmetics = ownedAvatarCosmetics(profile, catalog);
    if (itemId === null) delete cosmetics[slot];
    else if (tx.inventory.quantity(command.playerId, itemId) > 0 && avatarCosmeticItemMatches(catalog(itemId), slot))
      cosmetics[slot] = itemId;
    else return { ok: false, errorVi: 'Bạn chưa sở hữu trang phục phù hợp.', profile, world };
    return {
      ok: true,
      profile: {
        ...profile,
        avatarCosmetics: cosmetics,
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      },
      world,
    };
  },

  MANAGE_AVATAR_LOADOUT: (tx, command) => {
    const { profile, world } = tx;
    const request = command.payload;
    const loadouts = profile.avatarLoadouts ?? [];
    const catalog = (id: string) => tx.inventory.getCatalogItem(command.playerId, id);
    const failure: EconomyCommandResult = {
      ok: false,
      profile,
      world,
      errorVi: 'Trang phục không còn đầy đủ hoặc danh sách đã đầy.',
    };
    if (request.action === 'apply') {
      const loadout = loadouts.find((entry) => entry.id === request.id);
      if (!loadout) return failure;
      const cosmetics = ownedAvatarCosmetics({ ...profile, avatarCosmetics: loadout.cosmetics }, catalog);
      if (Object.keys(cosmetics).length !== Object.keys(loadout.cosmetics).length) return failure;
      return {
        ok: true,
        profile: {
          ...profile,
          avatarCosmetics: cosmetics,
          processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
        },
        world,
      };
    }
    const next = editPresets<AvatarLoadout>(loadouts, request, (name) => ({
      id: crypto.randomUUID(),
      name,
      cosmetics: ownedAvatarCosmetics(profile, catalog),
    }));
    return next
      ? {
          ok: true,
          profile: {
            ...profile,
            avatarLoadouts: next,
            processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
          },
          world,
        }
      : failure;
  },
} satisfies OfficeCommandHandlers<
  | 'CLAIM_DESK'
  | 'RELEASE_DESK'
  | 'SAVE_DESK_LAYOUT'
  | 'SET_DESK_SHOWCASE'
  | 'VOTE_DESK_SHOWCASE'
  | 'MANAGE_DESK_PRESET'
  | 'SET_AVATAR_COSMETIC'
  | 'MANAGE_AVATAR_LOADOUT'
>;
