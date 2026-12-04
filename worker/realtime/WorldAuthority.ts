import { isInventoryAsset } from '../../src/infrastructure/persistence/officeSaveValidation';
import type { InventoryAsset } from '../../src/kernel/types/inventoryAsset';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { SessionUser } from '../../src/kernel/types/identity';
import type { WorldAction, WorldBlock, WorldEntity } from '../../shared/multiplayer/types/world';
import { blockKey, chunkKey } from '../../shared/multiplayer/types/world';
import { BlockState, ChunkState, writeEntity, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import { createInventoryPort, getItemDefinition } from '../../src/modules/inventory';
import { hasPermission } from '../../src/modules/identity';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR, VOXEL_SIZE } from '../../src/world/map/officeMapData';
import { isRevisionConflict, loadCommandSnapshot, loadWorld, profileWrites, worldWrites } from '../database/officeRepository';

const MAX_BLOCKS = 256;
const MAX_ITEMS = 100;
const INTERACT_DISTANCE = 2.5;

type Mutation = { entity?: WorldEntity; heldAsset?: InventoryAsset; removeEntity?: string; block?: WorldBlock; removeBlock?: string; chunk?: string };
type Result = { ok: boolean; error?: string; inventoryChanged?: boolean; committed?: boolean };

export class WorldAuthority {
  constructor(private readonly db: D1Database, private readonly state: WorldState, private readonly timeZone?: string) {}

  async load(): Promise<void> {
    const [entities, chunks, blocks] = await this.db.batch<{ payload: string; chunk_id: string; revision: number }>([
      this.db.prepare('SELECT payload FROM multiplayer_entities'),
      this.db.prepare('SELECT chunk_id, revision FROM multiplayer_chunks'),
      this.db.prepare('SELECT payload FROM multiplayer_blocks'),
    ]);
    const door = OFFICE_MEETING_DOOR;
    writeEntity(this.state, { ...door, rotationY: -Math.PI / 2, kind: 'door', active: true });
    for (const { payload } of entities.results) writeEntity(this.state, JSON.parse(String(payload)));
    for (const { chunk_id, revision } of chunks.results) {
      const chunk = new ChunkState({ revision: Number(revision) });
      this.state.chunks.set(String(chunk_id), chunk);
      this.state.revision = Math.max(this.state.revision, chunk.revision);
    }
    for (const { payload } of blocks.results) {
      const block: WorldBlock = JSON.parse(String(payload));
      this.state.chunks.get(chunkKey(block))?.blocks.set(blockKey(block), new BlockState(block));
    }
    // Use the same monotonic revision as inventory transactions, including after a DO wake.
    this.state.revision = (await loadWorld(this.db, this.timeZone)).revision;
  }

  async apply(user: SessionUser, player: NetworkPlayerSnapshot, key: string, action: WorldAction): Promise<Result> {
    const inventoryChanged = action.type === 'drop' || action.type === 'pickup';
    const permission = inventoryChanged ? 'inventory.manage'
      : action.type === 'interact' ? 'world.interact.basic' : 'admin.office.configure';
    if ((inventoryChanged && user.accountType !== 'employee') || !hasPermission(user, permission)) {
      return { ok: false, error: 'WORLD_FORBIDDEN' };
    }
    const fingerprint = JSON.stringify(action);
    const now = Date.now();
    for (let attempt = 0; attempt < 4; attempt++) {
      const previous = await this.db.prepare('SELECT fingerprint FROM multiplayer_actions WHERE player_id = ? AND action_key = ?')
        .bind(user.id, key).first<string>('fingerprint');
      if (previous !== null) return previous === fingerprint
        ? { ok: true, inventoryChanged } : { ok: false, error: 'IDEMPOTENCY_CONFLICT' };

      const snapshot = inventoryChanged ? await loadCommandSnapshot(this.db, user.id, 'world:' + key, now, this.timeZone) : null;
      const { world, revision } = snapshot ?? await loadWorld(this.db, this.timeZone);
      const before = snapshot?.profile;
      let profile = before;
      const inventory = before && createInventoryPort({ read: () => profile!, write: (_, next) => { profile = next; } }, world.catalogRevisions, world);
      let mutation: Mutation;
      switch (action.type) {
        case 'drop': {
          const equipped = before?.equippedPet;
          const reserved = Number(equipped?.petId === action.itemId || equipped?.accessoryId === action.itemId) +
            Object.values(world.deskLayouts).filter((layout) => layout.ownerId === user.id).flatMap((layout) =>
              Object.values(layout.slots)).filter((id) => id === action.itemId).length;
          if ([...this.state.entities.values()].filter((entity) => entity.kind === 'item').length >= MAX_ITEMS) {
            return { ok: false, error: 'WORLD_ITEM_LIMIT' };
          }
          const heldAsset = inventory?.takeWorldItem(user.id, action.itemId, reserved);
          if (!heldAsset) return { ok: false, error: 'ITEM_NOT_OWNED' };
          mutation = { heldAsset, entity: {
            id: `item:${crypto.randomUUID()}`, kind: 'item', itemId: action.itemId, ownerId: user.id, quantity: 1,
            itemEnhancement: Math.min(10, heldAsset.enhancement), itemDefinitionVersion: heldAsset.definitionVersion,
            x: player.x, y: 0.12, z: player.z, rotationY: player.rotationY,
          } };
          break;
        }
        case 'pickup': {
          const entity = this.state.entities.get(action.entityId);
          if (!entity || entity.kind !== 'item' || !getItemDefinition(entity.itemId, world.catalogRevisions)) return { ok: false, error: 'ITEM_UNAVAILABLE' };
          if (entity.ownerId && entity.ownerId !== user.id) return { ok: false, error: 'ITEM_NOT_OWNED' };
          if (!this.near(player, entity.transform.x, entity.transform.z)) return { ok: false, error: 'OUT_OF_REACH' };
          const hold = await this.db.prepare('SELECT owner_id, asset_id, payload FROM multiplayer_asset_holds WHERE entity_id = ?')
            .bind(action.entityId).first<{ owner_id: string; asset_id: string; payload: string }>();
          if (hold) {
            const asset: unknown = JSON.parse(hold.payload);
            if (hold.owner_id !== user.id || !isInventoryAsset(asset) || hold.asset_id !== asset.assetId ||
                asset.itemId !== entity.itemId || asset.quantity !== entity.quantity) return { ok: false, error: 'ITEM_UNAVAILABLE' };
            inventory!.restoreWorldItem(user.id, asset);
          } else {
            const item = getItemDefinition(entity.itemId, world.catalogRevisions);
            if (item?.category === 'avatar_style' &&
                (entity.quantity !== 1 || inventory!.quantity(user.id, entity.itemId) > 0)) return { ok: false, error: 'ITEM_UNAVAILABLE' };
            inventory!.addItem(user.id, entity.itemId, now, entity.quantity, 'pickup');
          }
          mutation = { removeEntity: action.entityId };
          break;
        }
        case 'interact': {
          const lamp = OFFICE_MAP_DATA.deskLamps.find((entry) => entry.id === action.entityId);
          const target = this.state.entities.get(action.entityId);
          if (!lamp && target?.kind !== 'door' && target?.kind !== 'furniture') return { ok: false, error: 'OBJECT_UNAVAILABLE' };
          if (target?.kind === 'door' && !action.active && [...this.state.players.values()].some((other) =>
            Math.abs(other.transform.x - target.transform.x) < 0.45 && Math.abs(other.transform.z - target.transform.z) < 1.3)) {
            return { ok: false, error: 'DOOR_OCCUPIED' };
          }
          const position = lamp ? { ...lamp, rotationY: 0 } : target!.transform;
          if (!this.near(player, position.x, position.z, lamp?.interactRadius)) return { ok: false, error: 'OUT_OF_REACH' };
          mutation = { entity: {
            id: action.entityId, kind: target?.kind === 'door' ? 'door' : 'furniture',
            x: position.x, y: position.y, z: position.z,
            rotationY: target?.kind === 'door' ? (action.active ? -Math.PI / 2 : 0) : position.rotationY,
            active: action.active,
          } };
          break;
        }
        default: {
          const { position } = action;
          const x = position.x * VOXEL_SIZE;
          const z = position.z * VOXEL_SIZE;
          if (Math.abs(x) >= OFFICE_MAP_DATA.halfWidth || Math.abs(z) >= OFFICE_MAP_DATA.halfDepth ||
            !this.near(player, x, z) || position.y * VOXEL_SIZE > 1.5) {
            return { ok: false, error: 'OUT_OF_REACH' };
          }
          const chunk = chunkKey(position);
          const id = blockKey(position);
          const existing = this.state.chunks.get(chunk)?.blocks.get(id);
          if (action.type === 'place-block') {
            const count = [...this.state.chunks.values()].reduce((total, entry) => total + entry.blocks.size, 0);
            if (existing || count >= MAX_BLOCKS) return { ok: false, error: 'BLOCK_UNAVAILABLE' };
            mutation = { chunk, block: { ...position, material: action.material, rotation: action.rotation, active: action.active } };
          } else {
            if (!existing) return { ok: false, error: 'BLOCK_UNAVAILABLE' };
            mutation = action.type === 'remove-block' ? { chunk, removeBlock: id }
              : { chunk, block: { ...position, material: existing.material as WorldBlock['material'], rotation: action.rotation, active: action.active } };
          }
        }
      }

      try {
        await this.db.batch([
          ...worldWrites(this.db, revision, world, world, now),
          ...(before && profile ? profileWrites(this.db, before, profile, now) : []),
          ...this.writes(mutation, revision + 1),
          this.db.prepare('INSERT INTO multiplayer_actions VALUES (?, ?, ?, ?)').bind(user.id, key, fingerprint, now),
        ]);
      } catch (error) {
        if (isRevisionConflict(error)) continue;
        throw error;
      }
      this.commit(mutation, revision + 1);
      return { ok: true, inventoryChanged, committed: true };
    }
    return { ok: false, error: 'WORLD_RETRY' };
  }

  private near(player: NetworkPlayerSnapshot, x: number, z: number, radius = INTERACT_DISTANCE): boolean {
    return Math.hypot(x - player.x, z - player.z) <= radius + 0.2;
  }

  private writes(mutation: Mutation, revision: number): D1PreparedStatement[] {
    const db = this.db;
    const statements: D1PreparedStatement[] = [];
    if (mutation.entity) statements.push(db.prepare('INSERT OR REPLACE INTO multiplayer_entities VALUES (?, ?)')
      .bind(mutation.entity.id, JSON.stringify(mutation.entity)));
    if (mutation.entity?.kind === 'item' && mutation.heldAsset && mutation.entity.ownerId) {
      statements.push(db.prepare('INSERT INTO multiplayer_asset_holds (entity_id, owner_id, asset_id, payload) VALUES (?, ?, ?, ?)')
        .bind(mutation.entity.id, mutation.entity.ownerId, mutation.heldAsset.assetId, JSON.stringify(mutation.heldAsset)));
    }
    if (mutation.removeEntity) statements.push(db.prepare('DELETE FROM multiplayer_entities WHERE entity_id = ?').bind(mutation.removeEntity));
    if (mutation.chunk) {
      statements.push(db.prepare('INSERT OR REPLACE INTO multiplayer_chunks VALUES (?, ?)').bind(mutation.chunk, revision));
      if (mutation.block) statements.push(db.prepare('INSERT OR REPLACE INTO multiplayer_blocks VALUES (?, ?, ?)')
        .bind(blockKey(mutation.block), mutation.chunk, JSON.stringify(mutation.block)));
      if (mutation.removeBlock) statements.push(db.prepare('DELETE FROM multiplayer_blocks WHERE block_id = ?').bind(mutation.removeBlock));
    }
    return statements;
  }

  private commit(mutation: Mutation, revision: number): void {
    this.state.revision = revision;
    if (mutation.entity) writeEntity(this.state, mutation.entity);
    if (mutation.removeEntity) this.state.entities.delete(mutation.removeEntity);
    if (mutation.chunk) {
      const chunk = this.state.chunks.get(mutation.chunk) ?? new ChunkState();
      chunk.revision = revision;
      if (mutation.block) chunk.blocks.set(blockKey(mutation.block), new BlockState(mutation.block));
      if (mutation.removeBlock) chunk.blocks.delete(mutation.removeBlock);
      if (!this.state.chunks.has(mutation.chunk)) this.state.chunks.set(mutation.chunk, chunk);
    }
  }
}
