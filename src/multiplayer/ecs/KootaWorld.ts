import { createWorld, trait, type Entity } from 'koota';
import type { NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { RoomTransform, WorldEntity } from '../../../shared/multiplayer/types/world';

const Identity = trait({ id: '' });
const Transform = trait({ x: 0, y: 0, z: 0 });
const Orientation = trait({ rotationY: 0, headYaw: 0, headPitch: 0, lookYaw: 0, lookPitch: 0 });
const Velocity = trait({ vx: 0, vy: 0, vz: 0 });
const Animation = trait({ isMoving: false, animation: 'idle' as RoomTransform['animation'] });
type AppearanceData = Omit<
  NetworkPlayerSnapshot,
  keyof RoomTransform | 'isMoving' | 'heldItem' | 'equippedPet' | 'sittingChairId'
>;
const Appearance = trait(() => ({}) as AppearanceData);
const Equipment = trait(() => ({}) as Pick<NetworkPlayerSnapshot, 'heldItem' | 'equippedPet'>);
const Interaction = trait({ chair: null as string | null, active: false });
const EntityKind = trait({ kind: 'moving' as WorldEntity['kind'] });
const ItemIdentity = trait({ itemId: '', quantity: 0, durability: -1, definitionVersion: 0, enhancement: 0 });
const Ownership = trait({ ownerId: '' });
const Behavior = trait(() => ({ value: '', instance: undefined as WorldEntity['instance'] }));

export class KootaWorld {
  private readonly world = createWorld();
  private readonly byId = new Map<string, Entity>();

  setPlayer(player: NetworkPlayerSnapshot): void {
    const {
      id,
      x,
      y,
      z,
      rotationY,
      vx,
      vy,
      vz,
      headYaw,
      headPitch,
      lookYaw,
      lookPitch,
      isMoving,
      animation,
      heldItem,
      equippedPet,
      sittingChairId,
      ...appearance
    } = player;
    const entity = this.entity(id);
    if (!entity.has(Appearance)) entity.add(Appearance, Equipment);
    this.setPose(
      entity,
      { x, y, z, rotationY, vx, vy, vz, headYaw, headPitch, lookYaw, lookPitch, animation },
      Boolean(isMoving),
    );
    entity.set(Appearance, { id, ...appearance });
    entity.set(Equipment, { heldItem, equippedPet });
    entity.set(Interaction, { chair: sittingChairId, active: false });
  }

  setEntity(value: WorldEntity): void {
    const entity = this.entity(value.id);
    if (!entity.has(EntityKind)) entity.add(EntityKind, ItemIdentity, Ownership, Behavior);
    this.setPose(entity, value, value.animation === 'walk' || value.animation === 'run');
    entity.set(EntityKind, { kind: value.kind });
    entity.set(ItemIdentity, {
      itemId: value.itemId ?? '',
      quantity: value.quantity ?? 0,
      durability: value.durability ?? -1,
      definitionVersion: value.itemDefinitionVersion ?? 0,
      enhancement: value.itemEnhancement ?? 0,
    });
    entity.set(Ownership, { ownerId: value.ownerId ?? '' });
    entity.set(Behavior, { value: value.behavior ?? '', instance: value.instance });
    entity.set(Interaction, { chair: null, active: value.active ?? false });
  }

  player(id: string): NetworkPlayerSnapshot | undefined {
    const entity = this.byId.get(id);
    return entity?.has(Appearance) ? this.readPlayer(entity) : undefined;
  }

  players(): NetworkPlayerSnapshot[] {
    return this.world.query(Appearance).map((entity) => this.readPlayer(entity));
  }

  entities(): WorldEntity[] {
    return this.world.query(EntityKind).map((entity) => {
      const { itemId, quantity, durability, definitionVersion, enhancement } = entity.get(ItemIdentity)!;
      const behavior = entity.get(Behavior)!;
      return {
        id: entity.get(Identity)!.id,
        ...entity.get(EntityKind)!,
        ...this.readPose(entity),
        itemId: itemId || undefined,
        quantity: quantity || undefined,
        durability: durability < 0 ? undefined : durability,
        ownerId: entity.get(Ownership)!.ownerId || undefined,
        active: entity.get(Interaction)!.active,
        itemDefinitionVersion: definitionVersion || undefined,
        itemEnhancement: enhancement || undefined,
        behavior: behavior.value || undefined,
        instance: behavior.instance,
      };
    });
  }

  remove(id: string): void {
    this.byId.get(id)?.destroy();
    this.byId.delete(id);
  }

  clear(): void {
    for (const id of this.byId.keys()) this.remove(id);
  }

  private entity(id: string): Entity {
    const existing = this.byId.get(id);
    if (existing !== undefined) return existing;
    const entity = this.world.spawn(Identity({ id }), Transform, Orientation, Velocity, Animation, Interaction);
    this.byId.set(id, entity);
    return entity;
  }

  private setPose(entity: Entity, pose: RoomTransform, isMoving: boolean): void {
    entity.set(Transform, { x: pose.x, y: pose.y, z: pose.z });
    entity.set(Orientation, {
      rotationY: pose.rotationY,
      headYaw: pose.headYaw ?? 0,
      headPitch: pose.headPitch ?? 0,
      lookYaw: pose.lookYaw ?? pose.rotationY,
      lookPitch: pose.lookPitch ?? 0,
    });
    entity.set(Velocity, { vx: pose.vx ?? 0, vy: pose.vy ?? 0, vz: pose.vz ?? 0 });
    entity.set(Animation, { isMoving, animation: pose.animation });
  }

  private readPose(entity: Entity): RoomTransform {
    return {
      ...entity.get(Transform)!,
      ...entity.get(Orientation)!,
      ...entity.get(Velocity)!,
      animation: entity.get(Animation)!.animation,
    };
  }

  private readPlayer(entity: Entity): NetworkPlayerSnapshot {
    return {
      ...entity.get(Appearance)!,
      ...this.readPose(entity),
      ...entity.get(Equipment)!,
      sittingChairId: entity.get(Interaction)!.chair,
      isMoving: entity.get(Animation)!.isMoving,
    };
  }
}
