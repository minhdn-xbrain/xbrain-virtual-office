import { PropSlotState, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import type { OfficePropAction, OfficePropSlot } from '../../shared/multiplayer/types/world';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import { applySnapSlotPickup, applySnapSlotPlacement } from '../../src/world/engine/interaction';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';

export class OfficeProps {
  constructor(
    private readonly sql: SqlStorage,
    private readonly state: WorldState,
  ) {}

  load(): void {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS office_prop_slots (
      id TEXT PRIMARY KEY, item TEXT, owner_id TEXT
    )`);
    for (const slot of OFFICE_MAP_DATA.snapSlots) {
      this.state.slots.set(
        slot.slotId,
        new PropSlotState({ item: slot.initialItem ?? '', ownerId: slot.initialItem ? 'office-default' : '' }),
      );
    }
    for (const { id, item, owner_id } of this.sql.exec<{ id: string; item: string | null; owner_id: string | null }>(
      'SELECT id, item, owner_id FROM office_prop_slots',
    )) {
      if (this.state.slots.has(id))
        this.state.slots.set(id, new PropSlotState({ item: item ?? '', ownerId: owner_id ?? '' }));
    }
  }

  apply(player: NetworkPlayerSnapshot, action: OfficePropAction): NetworkPlayerSnapshot | undefined {
    const held = player.heldItem ?? null;
    if (action.type === 'coffee') {
      const machine = OFFICE_MAP_DATA.interactables.find((entry) => entry.kind === 'coffee-machine');
      if (held || !machine || Math.hypot(player.x - machine.x, player.z - machine.z) > machine.interactRadius + 0.25)
        return;
      return { ...player, heldItem: 'coffee' };
    }
    const slot = OFFICE_MAP_DATA.snapSlots.find((entry) => entry.slotId === action.slotId);
    if (!slot || Math.hypot(player.x - slot.position.x, player.z - slot.position.z) > slot.interactRadius + 0.25)
      return;
    const slots = Object.fromEntries(
      Array.from(this.state.slots, ([slotId, entry]): [string, OfficePropSlot] => [
        slotId,
        {
          slotId,
          currentItem: (entry.item || null) as OfficePropSlot['currentItem'],
          occupiedBy: entry.ownerId || null,
        },
      ]),
    );
    const updated =
      action.type === 'take'
        ? applySnapSlotPickup(slot.slotId, held, slots)
        : held
          ? applySnapSlotPlacement(slot.slotId, held, player.id, OFFICE_MAP_DATA.snapSlots, slots)
          : undefined;
    if (!updated?.success) return;
    this.save(updated.nextSlotStates[slot.slotId]);
    return { ...player, heldItem: updated.nextHeldItem };
  }

  release(player: NetworkPlayerSnapshot, origin?: string): void {
    if (player.heldItem !== 'laptop') return;
    const target =
      OFFICE_MAP_DATA.snapSlots.find((slot) => slot.slotId === origin && !this.state.slots.get(slot.slotId)?.item) ??
      OFFICE_MAP_DATA.snapSlots.find(
        (slot) => slot.acceptedItems.includes('laptop') && !this.state.slots.get(slot.slotId)?.item,
      );
    if (target) this.save({ slotId: target.slotId, currentItem: 'laptop', occupiedBy: 'office-default' });
  }

  private save({ slotId, currentItem, occupiedBy }: OfficePropSlot): void {
    this.sql.exec('INSERT OR REPLACE INTO office_prop_slots VALUES (?, ?, ?)', slotId, currentItem, occupiedBy);
    const slot = this.state.slots.get(slotId)!;
    slot.item = currentItem ?? '';
    slot.ownerId = occupiedBy ?? '';
    this.state.slotRevision++;
  }
}
