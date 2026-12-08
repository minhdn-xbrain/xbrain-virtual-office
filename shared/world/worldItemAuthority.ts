import type { OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { legacyPlacementId, type DeskLayout } from '../../src/kernel/types/customization';
import type { ItemBehaviorRequest } from '../../src/kernel/types/itemBehavior';
import { DESK_SLOT_IDS, getDeskSlotWorldTransform } from '../../src/modules/customization/domain/deskSystem';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { itemBehaviorService } from '../../src/modules/inventory/services/itemBehaviorService';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import type { WorldEntity } from '../multiplayer/types/world';

export type PlacedItemMutation =
  | { ok: true; fixture: WorldEntity; layout?: never }
  | { ok: true; layout: DeskLayout; profile?: PlayerProfileState; fixture?: never }
  | { ok: false; error: string };

export function officeItemFixtures(): WorldEntity[] {
  const item = getItemDefinition('decor-lamp-warm-led', undefined, 1)!;
  return OFFICE_MAP_DATA.deskLamps.map(({ id, x, y, z }) => ({
    id,
    x,
    y,
    z,
    rotationY: 0,
    kind: 'fixture',
    itemId: item.id,
    itemDefinitionVersion: item.definitionVersion,
    instance: itemBehaviorService.initialize(id, item),
  }));
}

export function interactWithPlacedItem(
  actorId: string,
  position: { x: number; z: number },
  request: ItemBehaviorRequest,
  world: OfficeWorldState,
  profile: PlayerProfileState | undefined,
  fixture: WorldEntity | undefined,
  now: number,
): PlacedItemMutation {
  if (fixture?.kind === 'fixture' && fixture.itemId && fixture.instance) {
    const item = getItemDefinition(fixture.itemId, world.catalogRevisions, fixture.instance.definitionVersion);
    if (!item) return { ok: false, error: 'ITEM_UNAVAILABLE' };
    const radius = OFFICE_MAP_DATA.deskLamps.find(({ id }) => id === fixture.id)?.interactRadius ?? 1.75;
    const result = itemBehaviorService.execute(item, fixture.instance, request, {
      actorId,
      distance: Math.hypot(fixture.x - position.x, fixture.z - position.z),
      radius: radius + 0.2,
    });
    return result.ok ? { ok: true, fixture: { ...fixture, instance: result.instance } } : result;
  }

  const layout = profile?.claimedDeskId && world.deskLayouts[profile.claimedDeskId];
  if (!profile || profile.playerId !== actorId || !layout || layout.ownerId !== actorId)
    return { ok: false, error: 'ITEM_UNAVAILABLE' };
  const slot = DESK_SLOT_IDS.find(
    (id) => (layout.slotInstances?.[id]?.id ?? legacyPlacementId(layout, id)) === request.instanceId,
  );
  const desk = OFFICE_MAP_DATA.desks.find(({ id }) => id === layout.deskId);
  const itemId = slot && layout.slots[slot];
  if (!desk || !slot || !itemId) return { ok: false, error: 'ITEM_UNAVAILABLE' };

  const inventory = createInventoryPort({ read: () => profile, write: () => {} }, world.catalogRevisions, world);
  const placements = { ...profile.deskPlacementAssetIds };
  const used = new Set([
    ...inventory.reservations(actorId, { deskId: layout.deskId }).keys(),
    ...Object.values(placements),
  ]);
  const assets = inventory.assets(actorId);
  for (const candidateSlot of DESK_SLOT_IDS) {
    if (placements[candidateSlot]) continue;
    const candidate = assets.find(
      (entry) => entry.kind === 'instance' && entry.itemId === layout.slots[candidateSlot] && !used.has(entry.assetId),
    );
    if (candidate) {
      placements[candidateSlot] = candidate.assetId;
      used.add(candidate.assetId);
    }
  }
  const asset = assets.find(
    (candidate) =>
      candidate.assetId === placements[slot] && candidate.itemId === itemId && candidate.kind === 'instance',
  );
  const instance = layout.slotInstances?.[slot];
  if (!asset) return { ok: false, error: 'ITEM_UNAVAILABLE' };
  const item = inventory.getCatalogItem(
    actorId,
    itemId,
    instance?.definitionVersion ?? (asset.definitionVersion || undefined),
  );
  const initial = instance ?? (item && itemBehaviorService.initialize(request.instanceId, item));
  if (!item?.capabilities.place || !initial) return { ok: false, error: 'ITEM_UNAVAILABLE' };
  const target = getDeskSlotWorldTransform(desk, slot);
  const result = itemBehaviorService.execute(item, initial, request, {
    actorId,
    ownerId: layout.ownerId,
    distance: Math.hypot(target.x - position.x, target.z - position.z),
    radius: 1.95,
  });
  return result.ok
    ? {
        ok: true,
        profile: profile.deskPlacementAssetIds?.[slot] ? undefined : { ...profile, deskPlacementAssetIds: placements },
        layout: {
          ...layout,
          version: layout.version + 1,
          updatedAt: now,
          slotInstances: { ...layout.slotInstances, [slot]: result.instance },
        },
      }
    : result;
}

export function applyPlacedItemMutation(world: OfficeWorldState, layout: DeskLayout): OfficeWorldState {
  return { ...world, deskLayouts: { ...world.deskLayouts, [layout.deskId]: layout } };
}
