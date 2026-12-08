import { createWorldWriter, writeTransform, type WorldState } from '../../shared/multiplayer/schema/WorldState';

// Preserve global presence and chair ownership while removing offscreen movement.
// This coordinate is outside every supported room radius around the office map.
export const OFFSCREEN_COORDINATE = 1_000_000;

export function roomVisibilityFrame(source: WorldState) {
  return {
    players: Array.from(source.players, ([id, entry]) => ({ id, entry, data: entry.toJSON() })),
    pets: Array.from(source.entities)
      .filter(([, entry]) => entry.kind === 'pet')
      .map(([id, entry]) => ({ id, entry, data: entry.toJSON() })),
  };
}

export class RoomVisibility {
  private readonly writer = createWorldWriter();
  private worldRevision = -1;
  private slotRevision = -1;

  project(source: WorldState, playerId: string, radius: number, frame = roomVisibilityFrame(source)): void {
    const target = this.writer.state;
    const origin = source.players.get(playerId)?.transform;
    const visible = new Set<string>();
    for (const { id, entry, data } of frame.players) {
      const near =
        id === playerId || !origin || Math.hypot(origin.x - entry.transform.x, origin.z - entry.transform.z) <= radius;
      if (near) visible.add(id);
      const { transform, equippedPet, ...metadata } = data;
      const existing = target.players.get(id);
      const actor = existing ?? entry.clone();
      Object.assign(actor, near ? metadata : { ...metadata, sequence: 0, isMoving: false, walkPhase: 0 });
      Object.assign(actor.equippedPet, equippedPet);
      if (near) Object.assign(actor.transform, transform);
      else writeTransform(actor.transform, { x: OFFSCREEN_COORDINATE, y: 0, z: OFFSCREEN_COORDINATE, rotationY: 0 });
      if (!existing) target.players.set(id, actor);
    }
    for (const id of target.players.keys()) if (!source.players.has(id)) target.players.delete(id);

    if (source.revision !== this.worldRevision) {
      target.zoneInstanceId = source.zoneInstanceId;
      for (const [id, chunk] of source.chunks) {
        if (target.chunks.get(id)?.revision !== chunk.revision) target.chunks.set(id, chunk.clone());
      }
      for (const id of target.chunks.keys()) if (!source.chunks.has(id)) target.chunks.delete(id);
      for (const [id, entry] of source.entities) {
        if (entry.kind !== 'pet') target.entities.set(id, entry.clone());
      }
      for (const [id, obj] of source.objects) {
        const existing = target.objects.get(id);
        if (!existing || existing.revision !== obj.revision) target.objects.set(id, obj.clone());
      }
      for (const id of target.objects.keys()) if (!source.objects.has(id)) target.objects.delete(id);
      this.worldRevision = target.revision = source.revision;
    }
    for (const { id, entry, data } of frame.pets) {
      if (!visible.has(entry.ownerId)) continue;
      const pet = target.entities.get(id);
      if (!pet) target.entities.set(id, entry.clone());
      else {
        const { transform, ...metadata } = data;
        Object.assign(pet, metadata);
        Object.assign(pet.transform, transform);
      }
    }
    for (const [id, entry] of target.entities) {
      if (!source.entities.has(id) || (entry.kind === 'pet' && !visible.has(entry.ownerId))) target.entities.delete(id);
    }
    if (source.slotRevision !== this.slotRevision) {
      for (const [id, slot] of source.slots) {
        const existing = target.slots.get(id);
        if (!existing) target.slots.set(id, slot.clone());
        else {
          existing.item = slot.item;
          existing.ownerId = slot.ownerId;
        }
      }
      for (const id of target.slots.keys()) if (!source.slots.has(id)) target.slots.delete(id);
      this.slotRevision = target.slotRevision = source.slotRevision;
    }
    target.npcEnabled = source.npcEnabled;
    if (this.writer.changed()) target.time = source.time;
  }

  full(): Uint8Array<ArrayBuffer> {
    const frame = this.writer.full();
    this.writer.discard();
    return frame;
  }

  patch(): Uint8Array<ArrayBuffer> | undefined {
    if (!this.writer.changed()) return;
    const frame = this.writer.patch();
    this.writer.discard();
    return frame;
  }
}
