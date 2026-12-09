import { officeItemFixtures } from '../../shared/world/worldItemAuthority';
import type { PlayerProfileState } from '../../src/kernel/ports/officeSave';
import type { DeskLayout } from '../../src/kernel/types/customization';
import type { SessionUser } from '../../src/kernel/types/identity';
import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { AABB } from '../../src/world/types/worldTypes';
import {
  blockKey,
  chunkKey,
  type WorldAction,
  type WorldBlock,
  type WorldEntity,
} from '../../shared/multiplayer/types/world';
import {
  BlockState,
  ChunkState,
  writeEntity,
  writeWorldObject,
  type WorldState,
} from '../../shared/multiplayer/schema/WorldState';
import {
  computeBlockAABB,
  computeObjectAABB,
  getObjectDefinitionById,
  isWorldObject,
  type WorldObject,
} from '../../shared/world/objects';
import { executeWorldCommand, type WorldCommandMutation } from '../../shared/world/worldCommandService';
import { DEFAULT_OFFICE_ZONE_DEFINITION, DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../shared/world/zone';
import { OFFICE_MEETING_DOOR } from '../../src/world/map/officeMapData';
import {
  isRevisionConflict,
  loadCommandSnapshot,
  loadProfile,
  loadWorld,
  profileWrites,
  worldWrites,
} from '../database/officeRepository';

export type WorldAuthorityResult = {
  ok: boolean;
  error?: string;
  inventoryChanged?: boolean;
  committed?: boolean;
  deskLayout?: DeskLayout;
  fixtureChanged?: boolean;
  objectId?: string;
  objectRevision?: number;
  ownerIdChanged?: string;
  revision?: number;
};

interface CachedActionReceipt {
  inventoryChanged?: boolean;
  objectId?: string;
  objectRevision?: number;
}

/**
 * Thin Cloudflare server-side command & persistence adapter for a single finite ZoneInstance.
 * Delegates all world validation, permissions, placement, and inventory/world transitions
 * to the shared `executeWorldCommand` domain service.
 */
export class WorldAuthority {
  readonly zoneInstanceId = DEFAULT_OFFICE_ZONE_INSTANCE_ID;
  readonly zone = DEFAULT_OFFICE_ZONE_DEFINITION;

  private fixtures = new Map<string, WorldEntity>();
  private entities = new Map<string, WorldEntity>();
  private objects = new Map<string, WorldObject>();
  private blocks = new Map<string, WorldBlock>();
  private dynamicColliders: AABB[] = [];

  constructor(
    private readonly db: D1Database,
    private readonly state: WorldState,
    private readonly timeZone?: string,
  ) {}

  getDynamicColliders(): readonly AABB[] {
    return this.dynamicColliders;
  }

  async load(): Promise<void> {
    this.state.zoneInstanceId = this.zoneInstanceId;
    const [entitiesRes, chunksRes, blocksRes, objectsRes] = await this.db.batch<{
      payload: string;
      chunk_id: string;
      revision: number;
    }>([
      this.db.prepare('SELECT payload FROM multiplayer_entities WHERE zone_instance_id = ?').bind(this.zoneInstanceId),
      this.db
        .prepare('SELECT chunk_id, revision FROM multiplayer_chunks WHERE zone_instance_id = ?')
        .bind(this.zoneInstanceId),
      this.db.prepare('SELECT payload FROM multiplayer_blocks WHERE zone_instance_id = ?').bind(this.zoneInstanceId),
      this.db.prepare('SELECT payload FROM world_objects WHERE zone_instance_id = ?').bind(this.zoneInstanceId),
    ]);

    this.entities.clear();
    this.objects.clear();
    this.blocks.clear();

    const door: WorldEntity = {
      ...OFFICE_MEETING_DOOR,
      zoneInstanceId: this.zoneInstanceId,
      rotationY: -Math.PI / 2,
      kind: 'door',
      active: true,
    };
    this.entities.set(door.id, door);
    writeEntity(this.state, door);

    this.fixtures = new Map(
      officeItemFixtures().map((fixture) => [fixture.id, { ...fixture, zoneInstanceId: this.zoneInstanceId }]),
    );
    const persistedFixtures = new Set<string>();
    for (const { payload } of entitiesRes.results) {
      const entity: WorldEntity = JSON.parse(String(payload));
      const fixture = this.fixtures.get(entity.id);
      if (fixture) {
        if (entity.kind === 'fixture' && entity.instance) {
          this.fixtures.set(entity.id, { ...fixture, instance: entity.instance });
          persistedFixtures.add(entity.id);
        } else if (typeof entity.active === 'boolean' && fixture.instance) {
          this.fixtures.set(entity.id, {
            ...fixture,
            instance: {
              ...fixture.instance,
              version: 1,
              behaviors: { ...fixture.instance.behaviors, power: entity.active },
            },
          });
        }
      } else {
        const scoped = { ...entity, zoneInstanceId: entity.zoneInstanceId ?? this.zoneInstanceId };
        this.entities.set(scoped.id, scoped);
        writeEntity(this.state, scoped);
      }
    }

    const missing = [...this.fixtures.values()].filter((fixture) => !persistedFixtures.has(fixture.id));
    if (missing.length) {
      await this.db.batch(missing.flatMap((fixture) => this.writes({ entity: fixture }, 0)));
    }
    for (const fixture of this.fixtures.values()) {
      this.entities.set(fixture.id, fixture);
      writeEntity(this.state, fixture);
    }

    for (const { payload } of objectsRes.results) {
      const parsed: unknown = JSON.parse(String(payload));
      if (!isWorldObject(parsed)) continue;
      this.objects.set(parsed.id, parsed);
      writeWorldObject(this.state, parsed);
    }

    for (const { chunk_id, revision } of chunksRes.results) {
      const chunk = new ChunkState({ revision: Number(revision) });
      this.state.chunks.set(String(chunk_id), chunk);
      this.state.revision = Math.max(this.state.revision, chunk.revision);
    }
    for (const { payload } of blocksRes.results) {
      const block: WorldBlock = JSON.parse(String(payload));
      const scoped: WorldBlock = { ...block, zoneInstanceId: block.zoneInstanceId ?? this.zoneInstanceId };
      this.blocks.set(blockKey(scoped), scoped);
      this.state.chunks.get(chunkKey(scoped))?.blocks.set(blockKey(scoped), new BlockState(scoped));
    }

    this.rebuildDynamicColliders();
    // Use the same monotonic revision as inventory transactions, including after a DO wake.
    this.state.revision = (await loadWorld(this.db, this.timeZone)).revision;
  }

  async apply(
    user: SessionUser,
    player: NetworkPlayerSnapshot,
    key: string,
    action: WorldAction,
  ): Promise<WorldAuthorityResult> {
    const fingerprint = JSON.stringify(action);
    const now = Date.now();
    const needsActorProfile =
      action.type === 'drop' ||
      action.type === 'pickup' ||
      action.type === 'place-object' ||
      action.type === 'remove-object' ||
      (action.type === 'item-behavior' && !this.fixtures.has(action.instanceId));

    for (let attempt = 0; attempt < 4; attempt++) {
      const previous = await this.db
        .prepare('SELECT fingerprint, result_json FROM multiplayer_actions WHERE player_id = ? AND action_key = ?')
        .bind(user.id, key)
        .first<{ fingerprint: string; result_json: string | null }>();
      if (previous !== null) {
        if (previous.fingerprint !== fingerprint) return { ok: false, error: 'IDEMPOTENCY_CONFLICT' };
        const cached = parseCachedReceipt(previous.result_json);
        return {
          ok: true,
          inventoryChanged:
            cached?.inventoryChanged ??
            (action.type === 'drop' || action.type === 'pickup' || action.type === 'place-object'),
          objectId: cached?.objectId,
          objectRevision: cached?.objectRevision,
        };
      }

      const snapshot =
        needsActorProfile && user.accountType === 'employee'
          ? await loadCommandSnapshot(this.db, user.id, 'world:' + key, now, this.timeZone)
          : null;
      const { world, revision } = snapshot ?? (await loadWorld(this.db, this.timeZone));
      const beforeActor = snapshot?.profile;
      let beforeOwner: PlayerProfileState | undefined;

      const players = Array.from(this.state.players, ([id, entry]) => ({
        id,
        x: entry.transform.x,
        z: entry.transform.z,
      }));

      const outcome = await executeWorldCommand({
        user,
        player,
        action,
        now,
        world,
        actorProfile: beforeActor,
        state: {
          zoneInstanceId: this.zoneInstanceId,
          zone: this.zone,
          players,
          entities: this.entities,
          fixtures: this.fixtures,
          objects: this.objects,
          blocks: this.blocks,
        },
        loadOwnerProfile: async (ownerId) => {
          beforeOwner = await loadProfile(this.db, ownerId, now, this.timeZone);
          return beforeOwner;
        },
        readHeldEntityAsset: async (entityId) => {
          const hold = await this.db
            .prepare('SELECT owner_id, asset_id, payload FROM multiplayer_asset_holds WHERE entity_id = ?')
            .bind(entityId)
            .first<{ owner_id: string; asset_id: string; payload: string }>();
          if (!hold) return null;
          return { ownerId: hold.owner_id, assetId: hold.asset_id, asset: JSON.parse(hold.payload) };
        },
        readHeldObjectAsset: async (objectId) => {
          const hold = await this.db
            .prepare('SELECT owner_id, asset_id, payload FROM world_object_asset_holds WHERE object_id = ?')
            .bind(objectId)
            .first<{ owner_id: string; asset_id: string; payload: string }>();
          if (!hold) return null;
          return { ownerId: hold.owner_id, assetId: hold.asset_id, asset: JSON.parse(hold.payload) };
        },
      });

      if (!outcome.ok) return outcome;

      const { mutation } = outcome;
      const nextRevision = revision + 1;
      const receiptJson = JSON.stringify({
        inventoryChanged: outcome.inventoryChanged,
        objectId: outcome.objectId,
        objectRevision: outcome.objectRevision,
      } satisfies CachedActionReceipt);

      try {
        await this.db.batch([
          ...worldWrites(this.db, revision, world, mutation.nextWorld ?? world, now),
          ...(beforeActor && mutation.nextActorProfile
            ? profileWrites(this.db, beforeActor, mutation.nextActorProfile, now)
            : []),
          ...(beforeOwner && mutation.nextOwnerProfile
            ? profileWrites(this.db, beforeOwner, mutation.nextOwnerProfile, now)
            : []),
          ...this.writes(mutation, nextRevision, now),
          this.db
            .prepare('UPDATE world_zones SET revision = ?, updated_at = ? WHERE zone_instance_id = ?')
            .bind(nextRevision, now, this.zoneInstanceId),
          this.db
            .prepare(
              'INSERT INTO multiplayer_actions (player_id, action_key, fingerprint, created_at, zone_instance_id, result_json) VALUES (?, ?, ?, ?, ?, ?)',
            )
            .bind(user.id, key, fingerprint, now, this.zoneInstanceId, receiptJson),
        ]);
      } catch (error) {
        if (isRevisionConflict(error)) continue;
        throw error;
      }

      this.commit(mutation, nextRevision);
      return {
        ok: true,
        inventoryChanged: outcome.inventoryChanged,
        committed: true,
        deskLayout: mutation.layout,
        fixtureChanged: outcome.fixtureChanged,
        objectId: outcome.objectId,
        objectRevision: outcome.objectRevision,
        ownerIdChanged: mutation.nextOwnerProfile?.playerId,
        revision: nextRevision,
      };
    }

    return { ok: false, error: 'WORLD_RETRY' };
  }

  private writes(mutation: WorldCommandMutation, revision: number, now = Date.now()): D1PreparedStatement[] {
    const db = this.db;
    const statements: D1PreparedStatement[] = [];

    if (mutation.entity) {
      statements.push(
        db
          .prepare(
            'INSERT OR REPLACE INTO multiplayer_entities (entity_id, payload, zone_instance_id) VALUES (?, ?, ?)',
          )
          .bind(mutation.entity.id, JSON.stringify(mutation.entity), this.zoneInstanceId),
      );
    }
    if (mutation.entity?.kind === 'item' && mutation.heldEntityAsset && mutation.entity.ownerId) {
      statements.push(
        db
          .prepare('INSERT INTO multiplayer_asset_holds (entity_id, owner_id, asset_id, payload) VALUES (?, ?, ?, ?)')
          .bind(
            mutation.entity.id,
            mutation.entity.ownerId,
            mutation.heldEntityAsset.assetId,
            JSON.stringify(mutation.heldEntityAsset),
          ),
      );
    }
    if (mutation.removeEntityId) {
      statements.push(db.prepare('DELETE FROM multiplayer_entities WHERE entity_id = ?').bind(mutation.removeEntityId));
    }

    if (mutation.object) {
      const obj = mutation.object;
      statements.push(
        db
          .prepare(
            `INSERT INTO world_objects
              (object_id, zone_instance_id, definition_id, owner_id, revision, payload, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(object_id) DO UPDATE SET
              revision = excluded.revision,
              payload = excluded.payload,
              updated_at = excluded.updated_at`,
          )
          .bind(
            obj.id,
            obj.zoneInstanceId,
            obj.definitionId,
            obj.ownerId,
            obj.revision,
            JSON.stringify(obj),
            obj.createdAt,
            obj.updatedAt || now,
          ),
      );
      if (mutation.heldObjectAsset) {
        statements.push(
          db
            .prepare(
              'INSERT OR REPLACE INTO world_object_asset_holds (object_id, owner_id, asset_id, payload) VALUES (?, ?, ?, ?)',
            )
            .bind(obj.id, obj.ownerId, mutation.heldObjectAsset.assetId, JSON.stringify(mutation.heldObjectAsset)),
        );
      }
    }
    if (mutation.removeObjectId) {
      statements.push(
        db.prepare('DELETE FROM world_object_asset_holds WHERE object_id = ?').bind(mutation.removeObjectId),
      );
      statements.push(db.prepare('DELETE FROM world_objects WHERE object_id = ?').bind(mutation.removeObjectId));
    }

    if (mutation.chunkId) {
      statements.push(
        db
          .prepare('INSERT OR REPLACE INTO multiplayer_chunks (chunk_id, revision, zone_instance_id) VALUES (?, ?, ?)')
          .bind(mutation.chunkId, revision, this.zoneInstanceId),
      );
      if (mutation.block) {
        statements.push(
          db
            .prepare(
              'INSERT OR REPLACE INTO multiplayer_blocks (block_id, chunk_id, payload, zone_instance_id) VALUES (?, ?, ?, ?)',
            )
            .bind(blockKey(mutation.block), mutation.chunkId, JSON.stringify(mutation.block), this.zoneInstanceId),
        );
      }
      if (mutation.removeBlockKey) {
        statements.push(db.prepare('DELETE FROM multiplayer_blocks WHERE block_id = ?').bind(mutation.removeBlockKey));
      }
    }
    return statements;
  }

  private commit(mutation: WorldCommandMutation, revision: number): void {
    this.state.revision = revision;
    let colliderChanged = false;

    if (mutation.entity) {
      if (mutation.entity.kind === 'fixture') this.fixtures.set(mutation.entity.id, mutation.entity);
      this.entities.set(mutation.entity.id, mutation.entity);
      writeEntity(this.state, mutation.entity);
    }
    if (mutation.removeEntityId) {
      this.entities.delete(mutation.removeEntityId);
      this.state.entities.delete(mutation.removeEntityId);
    }

    if (mutation.object) {
      this.objects.set(mutation.object.id, mutation.object);
      writeWorldObject(this.state, mutation.object);
      colliderChanged = true;
    }
    if (mutation.removeObjectId) {
      this.objects.delete(mutation.removeObjectId);
      this.state.objects.delete(mutation.removeObjectId);
      colliderChanged = true;
    }

    if (mutation.chunkId) {
      const chunk = this.state.chunks.get(mutation.chunkId) ?? new ChunkState();
      chunk.revision = revision;
      if (mutation.block) {
        const key = blockKey(mutation.block);
        this.blocks.set(key, mutation.block);
        chunk.blocks.set(key, new BlockState(mutation.block));
        colliderChanged = true;
      }
      if (mutation.removeBlockKey) {
        this.blocks.delete(mutation.removeBlockKey);
        chunk.blocks.delete(mutation.removeBlockKey);
        colliderChanged = true;
      }
      if (!this.state.chunks.has(mutation.chunkId)) this.state.chunks.set(mutation.chunkId, chunk);
    }

    if (colliderChanged) this.rebuildDynamicColliders();
  }

  private rebuildDynamicColliders(): void {
    const next: AABB[] = [];
    for (const obj of this.objects.values()) {
      const def = getObjectDefinitionById(obj.definitionId, undefined, obj.itemDefinitionVersion);
      if (def && !def.collision.blocksMovement) continue;
      if (obj.placementSurface === 'wall' && obj.y >= 1.0) continue;
      const box = def
        ? computeObjectAABB(
            obj.id,
            def,
            obj,
            obj.rotationQuarterTurns,
            obj.scale,
            obj.placementSurface ?? 'floor',
            obj.surfaceNormal,
          )
        : {
            id: obj.id,
            minX: obj.x - 0.24,
            maxX: obj.x + 0.24,
            minY: obj.y,
            maxY: obj.y + 0.85,
            minZ: obj.z - 0.24,
            maxZ: obj.z + 0.24,
          };
      next.push({
        id: `dyn-obj-${obj.id}`,
        minX: box.minX,
        maxX: box.maxX,
        minZ: box.minZ,
        maxZ: box.maxZ,
        label: obj.definitionId,
      });
    }
    for (const block of this.blocks.values()) {
      if (block.y < 1) continue;
      const box = computeBlockAABB(block);
      next.push({
        id: `dyn-blk-${blockKey(block)}`,
        minX: box.minX,
        maxX: box.maxX,
        minZ: box.minZ,
        maxZ: box.maxZ,
        label: 'voxel-block',
      });
    }
    this.dynamicColliders = next;
  }
}

function parseCachedReceipt(raw: string | null): CachedActionReceipt | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as CachedActionReceipt;
  } catch {
    return null;
  }
  return null;
}
