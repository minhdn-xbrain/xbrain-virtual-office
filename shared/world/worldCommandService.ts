import { applyPlacedItemMutation, interactWithPlacedItem } from './worldItemAuthority';
import type { OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import type { DeskLayout } from '../../src/kernel/types/customization';
import type { SessionUser } from '../../src/kernel/types/identity';
import { isInventoryAsset, type InventoryAsset } from '../../src/kernel/types/inventoryAsset';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { ZoneDefinition, ZoneInstanceId } from '../../src/kernel/types/zone';
import { hasPermission } from '../../src/modules/identity/domain/permissionPolicy';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { itemBehaviorService } from '../../src/modules/inventory/services/itemBehaviorService';
import { OFFICE_MAP_DATA, VOXEL_SIZE } from '../../src/world/map/officeMapData';
import { blockKey, chunkKey, type WorldAction, type WorldBlock, type WorldEntity } from '../multiplayer/types/world';
import {
  getObjectDefinitionById,
  initialObjectBehaviorState,
  normalizeQuarterTurns,
  quarterTurnsToRadians,
  snapPositionForSurface,
  wallNormalToQuarterTurns,
  type PlacementSurfaceKind,
  type WorldObject,
} from './objects';
import { evaluateObjectPermission } from './permissions';
import { validateWorldBlockOperation, validateWorldObjectPlacement } from './placement';
import {
  DEFAULT_OFFICE_ZONE_DEFINITION,
  findWallSurfaceById,
  isSupportedZoneInstanceId,
  resolveZoneInstanceId,
} from './zone';

export interface HeldAssetRecord {
  readonly ownerId: string;
  readonly assetId: string;
  readonly asset: unknown;
}

export interface WorldCommandReadState {
  readonly zoneInstanceId: ZoneInstanceId;
  readonly zone: ZoneDefinition;
  readonly players: readonly Pick<NetworkPlayerSnapshot, 'id' | 'x' | 'z'>[];
  readonly entities: ReadonlyMap<string, WorldEntity>;
  readonly fixtures: ReadonlyMap<string, WorldEntity>;
  readonly objects: ReadonlyMap<string, WorldObject>;
  readonly blocks: ReadonlyMap<string, WorldBlock>;
}

export interface WorldCommandMutation {
  readonly layout?: DeskLayout;
  readonly nextWorld?: OfficeWorldState;
  readonly nextActorProfile?: PlayerProfileState;
  readonly nextOwnerProfile?: PlayerProfileState;
  readonly entity?: WorldEntity;
  readonly heldEntityAsset?: InventoryAsset;
  readonly removeEntityId?: string;
  readonly object?: WorldObject;
  readonly heldObjectAsset?: InventoryAsset;
  readonly removeObjectId?: string;
  readonly block?: WorldBlock;
  readonly removeBlockKey?: string;
  readonly chunkId?: string;
}

export type WorldCommandExecutionResult =
  | {
      readonly ok: true;
      readonly mutation: WorldCommandMutation;
      readonly inventoryChanged: boolean;
      readonly fixtureChanged: boolean;
      readonly objectId?: string;
      readonly objectRevision?: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

export interface WorldCommandInput {
  readonly user: SessionUser;
  readonly player: Pick<NetworkPlayerSnapshot, 'id' | 'x' | 'y' | 'z' | 'rotationY'>;
  readonly action: WorldAction;
  readonly now: number;
  readonly world: OfficeWorldState;
  readonly state: WorldCommandReadState;
  readonly actorProfile?: PlayerProfileState;
  readonly loadOwnerProfile?: (ownerId: string) => Promise<PlayerProfileState | undefined>;
  readonly readHeldEntityAsset?: (entityId: string) => Promise<HeldAssetRecord | null>;
  readonly readHeldObjectAsset?: (objectId: string) => Promise<HeldAssetRecord | null>;
  readonly generateId?: () => string;
}

function near(
  player: Pick<NetworkPlayerSnapshot, 'x' | 'z'>,
  x: number,
  z: number,
  radius = DEFAULT_OFFICE_ZONE_DEFINITION.rules.maxInteractDistance,
): boolean {
  return Math.hypot(x - player.x, z - player.z) <= radius + 0.2;
}

function makeInventoryPort(
  profile: PlayerProfileState,
  world: OfficeWorldState,
  onWrite: (next: PlayerProfileState) => void,
) {
  let current = profile;
  return createInventoryPort(
    {
      read: () => current,
      write: (_, next) => {
        current = next;
        onWrite(next);
      },
    },
    world.catalogRevisions,
    world,
  );
}

/**
 * Pure, runtime-agnostic authoritative World Command execution service.
 * Used identically by Cloudflare Worker (`WorldAuthority`) and Local runtime (`localNetwork` / `LocalPersistenceAdapter`).
 */
export async function executeWorldCommand(input: WorldCommandInput): Promise<WorldCommandExecutionResult> {
  const { user, player, action, now, world, state } = input;
  const generateId = input.generateId ?? (() => crypto.randomUUID());

  if (player.id !== user.id) return { ok: false, error: 'WORLD_FORBIDDEN' };

  const requestedZoneId = resolveZoneInstanceId(action.zoneInstanceId);
  if (!isSupportedZoneInstanceId(requestedZoneId) || requestedZoneId !== state.zoneInstanceId) {
    return { ok: false, error: 'ZONE_UNAVAILABLE' };
  }

  let nextActorProfile = input.actorProfile;
  const actorInventory = () => {
    if (!nextActorProfile) return undefined;
    return makeInventoryPort(nextActorProfile, world, (updated) => {
      nextActorProfile = updated;
    });
  };

  switch (action.type) {
    case 'place-object': {
      const def = getObjectDefinitionById(action.definitionId, world.catalogRevisions);
      if (!def) return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      if (action.itemId && action.itemId !== def.itemId) return { ok: false, error: 'OBJECT_UNAVAILABLE' };

      const surface: PlacementSurfaceKind = action.placementSurface ?? 'floor';
      const wallSurface = surface === 'wall' ? findWallSurfaceById(action.wallSurfaceId, state.zone) : null;
      const snapped = snapPositionForSurface(action.position, surface, wallSurface, state.zone.rules.buildGridSize);
      const turns =
        surface === 'wall' && wallSurface
          ? wallNormalToQuarterTurns(wallSurface.normal)
          : normalizeQuarterTurns(action.rotationQuarterTurns);
      const scale = action.scale ?? 1;

      const validation = validateWorldObjectPlacement({
        mode: 'place',
        actor: user,
        actorPosition: { x: player.x, z: player.z },
        zone: state.zone,
        definition: def,
        position: snapped,
        rotationQuarterTurns: turns,
        scale,
        placementSurface: surface,
        wallSurfaceId: action.wallSurfaceId,
        surfaceNormal: action.surfaceNormal,
        existingObjects: [...state.objects.values()],
        existingBlocks: [...state.blocks.values()],
        staticColliders: OFFICE_MAP_DATA.colliders,
        chairs: OFFICE_MAP_DATA.chairs,
        reachSlack: 0.25,
        resolveDefinition: (id, version) => getObjectDefinitionById(id, world.catalogRevisions, version),
      });
      if (!validation.ok) return { ok: false, error: validation.code };

      const inventory = actorInventory();
      if (!inventory) return { ok: false, error: 'WORLD_FORBIDDEN' };
      const heldAsset = inventory.takeWorldItem(user.id, def.itemId, undefined, action.instance);
      if (!heldAsset) return { ok: false, error: 'ITEM_NOT_OWNED' };

      const objectId = `obj:${generateId()}`;
      const object: WorldObject = {
        id: objectId,
        definitionId: def.id,
        zoneInstanceId: requestedZoneId,
        itemId: def.itemId,
        itemAssetId: heldAsset.assetId,
        itemEnhancement: Math.min(10, heldAsset.enhancement),
        itemDefinitionVersion: heldAsset.definitionVersion,
        ownerId: user.id,
        creatorId: user.id,
        x: snapped.x,
        y: snapped.y,
        z: snapped.z,
        rotationY: quarterTurnsToRadians(turns),
        rotationQuarterTurns: turns,
        scale,
        ...(validation.surface === 'wall'
          ? {
              placementSurface: 'wall' as const,
              wallSurfaceId: validation.wallSurfaceId,
              surfaceNormal: validation.surfaceNormal,
            }
          : {}),
        behaviorState: initialObjectBehaviorState(def.itemId, world.catalogRevisions, heldAsset.definitionVersion),
        revision: 1,
        createdAt: now,
        updatedAt: now,
      };

      return {
        ok: true,
        inventoryChanged: true,
        fixtureChanged: false,
        objectId: object.id,
        objectRevision: object.revision,
        mutation: {
          object,
          heldObjectAsset: heldAsset,
          nextActorProfile,
        },
      };
    }

    case 'move-object': {
      const existing = state.objects.get(action.objectId);
      if (!existing || existing.zoneInstanceId !== requestedZoneId) {
        return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      }
      if (action.expectedRevision !== existing.revision) {
        return { ok: false, error: 'REVISION_CONFLICT' };
      }
      const def = getObjectDefinitionById(
        existing.definitionId,
        world.catalogRevisions,
        existing.itemDefinitionVersion,
      );
      if (!def) return { ok: false, error: 'OBJECT_UNAVAILABLE' };

      const surface: PlacementSurfaceKind = action.placementSurface ?? existing.placementSurface ?? 'floor';
      const requestedWallId = surface === 'wall' ? (action.wallSurfaceId ?? existing.wallSurfaceId) : undefined;
      const requestedNormal = surface === 'wall' ? (action.surfaceNormal ?? existing.surfaceNormal) : undefined;
      const wallSurface = surface === 'wall' ? findWallSurfaceById(requestedWallId, state.zone) : null;
      const snapped = snapPositionForSurface(action.position, surface, wallSurface, state.zone.rules.buildGridSize);
      const turns =
        surface === 'wall' && wallSurface
          ? wallNormalToQuarterTurns(wallSurface.normal)
          : action.rotationQuarterTurns !== undefined
            ? normalizeQuarterTurns(action.rotationQuarterTurns)
            : existing.rotationQuarterTurns;

      const validation = validateWorldObjectPlacement({
        mode: 'move',
        actor: user,
        actorPosition: { x: player.x, z: player.z },
        zone: state.zone,
        definition: def,
        position: snapped,
        rotationQuarterTurns: turns,
        scale: existing.scale,
        placementSurface: surface,
        wallSurfaceId: requestedWallId,
        surfaceNormal: requestedNormal,
        existingObjects: [...state.objects.values()],
        existingBlocks: [...state.blocks.values()],
        staticColliders: OFFICE_MAP_DATA.colliders,
        chairs: OFFICE_MAP_DATA.chairs,
        ignoreObjectId: existing.id,
        targetObject: existing,
        reachSlack: 0.25,
        resolveDefinition: (id, version) => getObjectDefinitionById(id, world.catalogRevisions, version),
      });
      if (!validation.ok) return { ok: false, error: validation.code };

      const {
        placementSurface: _prevSurface,
        wallSurfaceId: _prevWallId,
        surfaceNormal: _prevNormal,
        ...base
      } = existing;
      const updated: WorldObject = {
        ...base,
        x: snapped.x,
        y: snapped.y,
        z: snapped.z,
        rotationQuarterTurns: turns,
        rotationY: quarterTurnsToRadians(turns),
        ...(validation.surface === 'wall'
          ? {
              placementSurface: 'wall' as const,
              wallSurfaceId: validation.wallSurfaceId,
              surfaceNormal: validation.surfaceNormal,
            }
          : {}),
        revision: existing.revision + 1,
        updatedAt: now,
      };

      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: false,
        objectId: updated.id,
        objectRevision: updated.revision,
        mutation: { object: updated },
      };
    }

    case 'rotate-object': {
      const existing = state.objects.get(action.objectId);
      if (!existing || existing.zoneInstanceId !== requestedZoneId) {
        return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      }
      if (action.expectedRevision !== existing.revision) {
        return { ok: false, error: 'REVISION_CONFLICT' };
      }
      const def = getObjectDefinitionById(
        existing.definitionId,
        world.catalogRevisions,
        existing.itemDefinitionVersion,
      );
      if (!def) return { ok: false, error: 'OBJECT_UNAVAILABLE' };

      const turns = normalizeQuarterTurns(action.rotationQuarterTurns);
      const validation = validateWorldObjectPlacement({
        mode: 'rotate',
        actor: user,
        actorPosition: { x: player.x, z: player.z },
        zone: state.zone,
        definition: def,
        position: { x: existing.x, y: existing.y, z: existing.z },
        rotationQuarterTurns: turns,
        scale: existing.scale,
        placementSurface: existing.placementSurface,
        wallSurfaceId: existing.wallSurfaceId,
        surfaceNormal: existing.surfaceNormal,
        existingObjects: [...state.objects.values()],
        existingBlocks: [...state.blocks.values()],
        staticColliders: OFFICE_MAP_DATA.colliders,
        chairs: OFFICE_MAP_DATA.chairs,
        ignoreObjectId: existing.id,
        targetObject: existing,
        reachSlack: 0.25,
        resolveDefinition: (id, version) => getObjectDefinitionById(id, world.catalogRevisions, version),
      });
      if (!validation.ok) return { ok: false, error: validation.code };

      const updated: WorldObject = {
        ...existing,
        rotationQuarterTurns: turns,
        rotationY: quarterTurnsToRadians(turns),
        revision: existing.revision + 1,
        updatedAt: now,
      };

      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: false,
        objectId: updated.id,
        objectRevision: updated.revision,
        mutation: { object: updated },
      };
    }

    case 'remove-object': {
      const existing = state.objects.get(action.objectId);
      if (!existing || existing.zoneInstanceId !== requestedZoneId) {
        return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      }
      const def = getObjectDefinitionById(
        existing.definitionId,
        world.catalogRevisions,
        existing.itemDefinitionVersion,
      );
      const perm = evaluateObjectPermission(user, 'remove', {
        zone: state.zone,
        object: existing,
        definition: def,
      });
      if (!perm.allowed) return { ok: false, error: perm.errorCode ?? 'WORLD_FORBIDDEN' };

      if (action.expectedRevision !== existing.revision) {
        return { ok: false, error: 'REVISION_CONFLICT' };
      }

      const hold = input.readHeldObjectAsset ? await input.readHeldObjectAsset(existing.id) : null;
      const isSameOwner = existing.ownerId === user.id;
      let nextOwnerProfile: PlayerProfileState | undefined;

      if (isSameOwner) {
        const inventory = actorInventory();
        if (!inventory) return { ok: false, error: 'WORLD_FORBIDDEN' };
        if (hold && hold.ownerId === user.id && isInventoryAsset(hold.asset) && hold.asset.itemId === existing.itemId) {
          inventory.restoreWorldItem(user.id, hold.asset);
        } else {
          inventory.addItem(user.id, existing.itemId, now, 1, 'pickup');
        }
      } else if (input.loadOwnerProfile) {
        const ownerBefore = await input.loadOwnerProfile(existing.ownerId);
        if (ownerBefore) {
          nextOwnerProfile = ownerBefore;
          const ownerInventory = makeInventoryPort(ownerBefore, world, (updated) => {
            nextOwnerProfile = updated;
          });
          if (
            hold &&
            hold.ownerId === existing.ownerId &&
            isInventoryAsset(hold.asset) &&
            hold.asset.itemId === existing.itemId
          ) {
            ownerInventory.restoreWorldItem(existing.ownerId, hold.asset);
          } else {
            ownerInventory.addItem(existing.ownerId, existing.itemId, now, 1, 'pickup');
          }
        }
      }

      return {
        ok: true,
        inventoryChanged: isSameOwner,
        fixtureChanged: false,
        objectId: existing.id,
        mutation: {
          removeObjectId: existing.id,
          nextActorProfile: isSameOwner ? nextActorProfile : undefined,
          nextOwnerProfile,
        },
      };
    }

    case 'interact-object': {
      const existing = state.objects.get(action.objectId);
      if (!existing || existing.zoneInstanceId !== requestedZoneId) {
        return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      }
      const def = getObjectDefinitionById(
        existing.definitionId,
        world.catalogRevisions,
        existing.itemDefinitionVersion,
      );
      const perm = evaluateObjectPermission(user, 'interact', {
        zone: state.zone,
        object: existing,
        definition: def,
      });
      if (!perm.allowed) return { ok: false, error: perm.errorCode ?? 'WORLD_FORBIDDEN' };
      if (action.expectedRevision !== existing.revision) {
        return { ok: false, error: 'REVISION_CONFLICT' };
      }

      const item = getItemDefinition(existing.itemId, world.catalogRevisions, existing.itemDefinitionVersion);
      if (!item) return { ok: false, error: 'ITEM_UNAVAILABLE' };

      const instanceState = {
        id: existing.id,
        definitionVersion: existing.itemDefinitionVersion ?? item.definitionVersion,
        version: existing.revision,
        behaviors: existing.behaviorState,
      };
      const exec = itemBehaviorService.execute(
        item,
        instanceState,
        {
          instanceId: existing.id,
          behaviorId: action.behaviorId,
          expectedVersion: action.expectedRevision,
          input: action.input,
        },
        {
          actorId: user.id,
          ownerId: existing.ownerId,
          distance: Math.hypot(existing.x - player.x, existing.z - player.z),
          radius: (def?.interaction.radius ?? state.zone.rules.maxInteractDistance) + 0.25,
        },
      );
      if (!exec.ok) return exec;

      const updated: WorldObject = {
        ...existing,
        behaviorState: exec.instance.behaviors,
        revision: existing.revision + 1,
        updatedAt: now,
      };

      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: false,
        objectId: updated.id,
        objectRevision: updated.revision,
        mutation: { object: updated },
      };
    }

    case 'drop': {
      if (user.accountType !== 'employee' || !hasPermission(user, 'inventory.manage')) {
        return { ok: false, error: 'WORLD_FORBIDDEN' };
      }
      const inventory = actorInventory();
      if (!inventory) return { ok: false, error: 'WORLD_FORBIDDEN' };
      const droppedCount = [...state.entities.values()].filter((entity) => entity.kind === 'item').length;
      if (droppedCount >= state.zone.rules.maxItems) return { ok: false, error: 'WORLD_ITEM_LIMIT' };
      const heldAsset = inventory.takeWorldItem(user.id, action.itemId, undefined, action.instance);
      if (!heldAsset) return { ok: false, error: 'ITEM_NOT_OWNED' };

      return {
        ok: true,
        inventoryChanged: true,
        fixtureChanged: false,
        mutation: {
          nextActorProfile,
          heldEntityAsset: heldAsset,
          entity: {
            id: `item:${generateId()}`,
            zoneInstanceId: requestedZoneId,
            kind: 'item',
            itemId: action.itemId,
            ownerId: user.id,
            quantity: 1,
            itemEnhancement: Math.min(10, heldAsset.enhancement),
            itemDefinitionVersion: heldAsset.definitionVersion,
            x: player.x,
            y: 0.12,
            z: player.z,
            rotationY: player.rotationY,
          },
        },
      };
    }

    case 'pickup': {
      if (user.accountType !== 'employee' || !hasPermission(user, 'inventory.manage')) {
        return { ok: false, error: 'WORLD_FORBIDDEN' };
      }
      const inventory = actorInventory();
      if (!inventory) return { ok: false, error: 'WORLD_FORBIDDEN' };
      const entity = state.entities.get(action.entityId);
      if (
        !entity ||
        entity.kind !== 'item' ||
        !entity.itemId ||
        !getItemDefinition(entity.itemId, world.catalogRevisions)
      ) {
        return { ok: false, error: 'ITEM_UNAVAILABLE' };
      }
      if (entity.ownerId && entity.ownerId !== user.id) return { ok: false, error: 'ITEM_NOT_OWNED' };
      if (!near(player, entity.x, entity.z, state.zone.rules.maxInteractDistance)) {
        return { ok: false, error: 'OUT_OF_REACH' };
      }
      const hold = input.readHeldEntityAsset ? await input.readHeldEntityAsset(action.entityId) : null;
      if (hold) {
        if (
          hold.ownerId !== user.id ||
          !isInventoryAsset(hold.asset) ||
          hold.assetId !== hold.asset.assetId ||
          hold.asset.itemId !== entity.itemId ||
          hold.asset.quantity !== (entity.quantity ?? 1)
        ) {
          return { ok: false, error: 'ITEM_UNAVAILABLE' };
        }
        inventory.restoreWorldItem(user.id, hold.asset);
      } else {
        const item = getItemDefinition(entity.itemId, world.catalogRevisions);
        if (
          item?.category === 'avatar_style' &&
          ((entity.quantity ?? 1) !== 1 || inventory.quantity(user.id, entity.itemId) > 0)
        ) {
          return { ok: false, error: 'ITEM_UNAVAILABLE' };
        }
        inventory.addItem(user.id, entity.itemId, now, entity.quantity ?? 1, 'pickup');
      }

      return {
        ok: true,
        inventoryChanged: true,
        fixtureChanged: false,
        mutation: {
          nextActorProfile,
          removeEntityId: action.entityId,
        },
      };
    }

    case 'item-behavior': {
      if (!hasPermission(user, 'world.interact.basic')) return { ok: false, error: 'WORLD_FORBIDDEN' };
      const fixture = state.fixtures.get(action.instanceId);
      const deskInteraction = !fixture;
      if (deskInteraction && user.accountType !== 'employee') return { ok: false, error: 'WORLD_FORBIDDEN' };
      const result = interactWithPlacedItem(user.id, player, action, world, nextActorProfile, fixture, now);
      if (!result.ok) return result;
      if (result.layout && result.profile) nextActorProfile = result.profile;
      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: Boolean(result.fixture),
        mutation: result.fixture
          ? { entity: { ...result.fixture, zoneInstanceId: requestedZoneId } }
          : {
              layout: result.layout,
              nextWorld: result.layout ? applyPlacedItemMutation(world, result.layout) : undefined,
              nextActorProfile,
            },
      };
    }

    case 'interact': {
      if (!hasPermission(user, 'world.interact.basic')) return { ok: false, error: 'WORLD_FORBIDDEN' };
      const target = state.entities.get(action.entityId);
      if (target?.kind !== 'door' && target?.kind !== 'furniture') {
        return { ok: false, error: 'OBJECT_UNAVAILABLE' };
      }
      if (
        target.kind === 'door' &&
        !action.active &&
        state.players.some((other) => Math.abs(other.x - target.x) < 0.45 && Math.abs(other.z - target.z) < 1.3)
      ) {
        return { ok: false, error: 'DOOR_OCCUPIED' };
      }
      if (!near(player, target.x, target.z, state.zone.rules.maxInteractDistance)) {
        return { ok: false, error: 'OUT_OF_REACH' };
      }
      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: false,
        mutation: {
          entity: {
            ...target,
            id: action.entityId,
            zoneInstanceId: requestedZoneId,
            kind: target.kind === 'door' ? 'door' : 'furniture',
            rotationY: target.kind === 'door' ? (action.active ? -Math.PI / 2 : 0) : target.rotationY,
            active: action.active,
          },
        },
      };
    }

    case 'place-block':
    case 'edit-block':
    case 'remove-block': {
      const { position } = action;
      const chunk = chunkKey(position);
      const id = blockKey(position);
      const existing = state.blocks.get(id);
      const mode = action.type === 'place-block' ? 'place' : action.type === 'edit-block' ? 'edit' : 'remove';
      const check = validateWorldBlockOperation({
        mode,
        actor: user,
        actorPosition: { x: player.x, z: player.z },
        zone: state.zone,
        position,
        voxelSize: VOXEL_SIZE,
        existingBlock: existing,
        totalBlockCount: state.blocks.size,
        existingObjects: [...state.objects.values()],
        resolveDefinition: (defId, version) => getObjectDefinitionById(defId, world.catalogRevisions, version),
      });
      if (!check.ok) return check;

      if (action.type === 'place-block') {
        return {
          ok: true,
          inventoryChanged: false,
          fixtureChanged: false,
          mutation: {
            chunkId: chunk,
            block: {
              ...position,
              zoneInstanceId: requestedZoneId,
              material: action.material,
              rotation: action.rotation,
              active: action.active,
            },
          },
        };
      }
      if (action.type === 'remove-block') {
        return {
          ok: true,
          inventoryChanged: false,
          fixtureChanged: false,
          mutation: { chunkId: chunk, removeBlockKey: id },
        };
      }
      return {
        ok: true,
        inventoryChanged: false,
        fixtureChanged: false,
        mutation: {
          chunkId: chunk,
          block: {
            ...position,
            zoneInstanceId: requestedZoneId,
            material: existing!.material,
            rotation: action.rotation,
            active: action.active,
          },
        },
      };
    }
  }
}
