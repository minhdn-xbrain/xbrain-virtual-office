import { legacyPlacementId } from '../../../kernel/types/customization';
import type { ItemBehaviorDefinition, ItemInstanceState } from '../../../kernel/types/itemBehavior';
import { OFFICE_MAP_DATA } from '../../map/officeMapData';
import { renderBindings } from '../../store/renderBindings';
import type { useWorldProjection } from '../../store/useWorldProjection';
import type { InteractionTarget } from './interactionTypes';

export interface PlacedItemTargetData {
  instance: ItemInstanceState;
  behaviors: readonly ItemBehaviorDefinition[];
  ownerId?: string;
  rotationY: number;
  scale: number;
}

type Projection = ReturnType<typeof useWorldProjection.getState>;
let cache:
  | {
      desks: Projection['deskLayouts'];
      entities: Projection['replicatedWorld']['entities'];
      catalog: number;
      targets: InteractionTarget[];
    }
  | undefined;

export function getPlacedItemTargets(projection: Projection): InteractionTarget[] {
  const {
    deskLayouts: desks,
    replicatedWorld: { entities },
    catalogVisualRevision: catalog,
  } = projection;
  if (cache && cache.desks === desks && cache.entities === entities && cache.catalog === catalog) return cache.targets;
  const targets: InteractionTarget[] = [];
  const add = (
    itemId: string,
    instance: ItemInstanceState | undefined,
    transform: { x: number; y: number; z: number; rotationY: number },
    legacyId: string,
    version: number | undefined,
    radius: number,
    ownerId?: string,
  ) => {
    const item = renderBindings.getItemAppearance(itemId, instance?.definitionVersion ?? (version || undefined));
    if (!item?.behaviors?.length) return;
    const data: PlacedItemTargetData = {
      instance: instance ?? { id: legacyId, definitionVersion: version || 1, version: 0, behaviors: {} },
      behaviors: item.behaviors,
      ownerId,
      rotationY: transform.rotationY,
      scale: item.scale,
    };
    targets.push({
      id: data.instance.id,
      type: 'placed-item',
      labelVi: item.nameVi,
      worldX: transform.x,
      worldY: transform.y,
      worldZ: transform.z,
      interactRadius: radius,
      clickPolicy: 'approach-then-interact',
      metadata: { placedItem: data },
    });
  };
  for (const fixture of entities) {
    if (fixture.kind !== 'fixture' || !fixture.itemId || !fixture.instance) continue;
    const radius = OFFICE_MAP_DATA.deskLamps.find(({ id }) => id === fixture.id)?.interactRadius ?? 1.75;
    add(fixture.itemId, fixture.instance, fixture, fixture.id, fixture.itemDefinitionVersion, radius);
  }
  for (const desk of OFFICE_MAP_DATA.desks) {
    const layout = desks[desk.id];
    if (!layout) continue;
    for (const slot of renderBindings.deskSlotIds) {
      const itemId = layout.slots[slot];
      if (itemId)
        add(
          itemId,
          layout.slotInstances?.[slot],
          renderBindings.getDeskSlotWorldTransform(desk, slot),
          legacyPlacementId(layout, slot),
          layout.slotDefinitionVersions?.[slot],
          1.75,
          layout.ownerId,
        );
    }
  }
  cache = { desks, entities, catalog, targets };
  return targets;
}
