import type { LocalWorldItemsPort } from '../kernel/contracts/LocalWorldItemsPort';
import type { SessionUser } from '../kernel/types/identity';
import { createLocalOfficePersistence } from './localPersistence';
import { officeItemFixtures } from '../../shared/world/worldItemAuthority';
import {
  BlockState,
  ChunkState,
  createWorldWriter,
  writeEntity,
  writePlayer,
  writeWorldObject,
} from '../../shared/multiplayer/schema/WorldState';
import { PRIMARY_OFFICE_ROOM_ID } from '../../shared/multiplayer/protocol/version';
import type { RoomEvent } from '../../shared/multiplayer/protocol/messages';
import { blockKey, chunkKey } from '../../shared/multiplayer/types/world';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../shared/world/zone';
import { LocalOfficeSimulation, type LocalOfficeOptions } from '../world/engine/LocalOfficeSimulation';
import { OFFICE_MEETING_DOOR } from '../world/map/officeMapData';
import { getCatalogItemById } from '../modules/inventory';
import {
  getChannelForZone,
  getNpcGiftThankYouLine,
  sanitizeChatMessage,
  shouldDeliverChatMessage,
} from '../modules/social';
import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import { InProcessTransport } from '../multiplayer/transport/InProcessTransport';

function fallbackSessionUser(actorId: string, nickname: string): SessionUser {
  const isGuest = actorId.startsWith('guest:');
  return {
    id: actorId,
    displayName: nickname || actorId,
    accountType: isGuest ? 'guest' : 'employee',
    roles: isGuest ? ['guest'] : ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 0,
  };
}

export function createLocalOfficeNetwork(
  options?: LocalOfficeOptions,
  getItems?: () => LocalWorldItemsPort | undefined,
  getSessionUser?: () => SessionUser | null,
): MultiplayerEngine {
  const ownPersistence = getItems ? undefined : createLocalOfficePersistence(options);
  const itemsPort = getItems ?? (() => ownPersistence);
  const demo = new LocalOfficeSimulation(
    {
      getChannelForZone,
      sanitizeChatMessage,
      shouldDeliverChatMessage,
      getNpcGiftThankYouLine: (nickname, itemId) =>
        getNpcGiftThankYouLine(nickname, itemId, getCatalogItemById(itemId)),
    },
    options,
  );
  let receive: ((event: RoomEvent | Uint8Array) => void) | undefined;
  let writer = createWorldWriter();
  let joined = false;
  let worldQueue: Promise<unknown> = Promise.resolve();

  const publish = (full = false) => {
    const player = demo.player();
    if (!player || !receive || !joined) return;
    writePlayer(writer.state, player, 'local');
    for (const npc of demo.getRemotePlayers()) writePlayer(writer.state, npc);
    if (!full && !writer.changed()) return;
    writer.state.time = Date.now();
    const frame = full ? writer.full() : writer.patch();
    writer.discard();
    receive(frame);
  };

  const transport = new InProcessTransport({
    open(join, listener) {
      joined = false;
      writer = createWorldWriter();
      writer.state.zoneInstanceId = DEFAULT_OFFICE_ZONE_INSTANCE_ID;
      writer.state.npcEnabled = demo.supportsDemoNPCs;
      demo.connect(join, {
        onChatMessage: (message) =>
          receive?.({
            type: 'CHAT_MESSAGE',
            message: {
              ...message,
              channel: message.channel ?? 'proximity',
              senderX: message.senderX ?? 0,
              senderZ: message.senderZ ?? 0,
            },
          }),
        onGiftReceived: (gift) => receive?.({ type: 'GIFT_RECEIVED', gift }),
        onRemotePlayersChange: () => publish(),
        onChairOccupancyChange: () => publish(),
      });
      receive = listener;
    },
    receive(command) {
      switch (command.type) {
        case 'JOIN_ROOM': {
          const listener = receive;
          const currentWriter = writer;
          const actorId = demo.localPlayerId;
          const items = itemsPort();
          const loadZone = items?.loadZoneWorldState
            ? items.loadZoneWorldState(DEFAULT_OFFICE_ZONE_INSTANCE_ID)
            : (items?.loadWorldFixtures(actorId) ?? Promise.resolve(officeItemFixtures())).then((fixtures) => ({
                zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
                revision: 0,
                fixtures,
                entities: [
                  {
                    ...OFFICE_MEETING_DOOR,
                    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
                    rotationY: -Math.PI / 2,
                    kind: 'door' as const,
                    active: true,
                  },
                ],
                objects: [],
                chunks: {},
                blocks: [],
              }));
          void loadZone
            .then((snapshot) => {
              if (!listener || receive !== listener || writer !== currentWriter) return;
              writer.state.zoneInstanceId = snapshot.zoneInstanceId;
              writer.state.revision = snapshot.revision;
              for (const entity of snapshot.entities) writeEntity(writer.state, entity);
              for (const fixture of snapshot.fixtures) writeEntity(writer.state, fixture);
              for (const obj of snapshot.objects) writeWorldObject(writer.state, obj);
              for (const [chunkId, revision] of Object.entries(snapshot.chunks)) {
                writer.state.chunks.set(chunkId, new ChunkState({ revision }));
              }
              for (const block of snapshot.blocks) {
                const cKey = chunkKey(block);
                const chunk = writer.state.chunks.get(cKey) ?? new ChunkState({ revision: snapshot.revision });
                chunk.blocks.set(blockKey(block), new BlockState(block));
                if (!writer.state.chunks.has(cKey)) writer.state.chunks.set(cKey, chunk);
              }
              joined = true;
              listener({
                type: 'ROOM_SNAPSHOT',
                roomId: PRIMARY_OFFICE_ROOM_ID,
                playerId: actorId,
                epoch: 'local',
                visibilityRadius: 10000,
                sfuHz: 0,
              });
              publish(true);
            })
            .catch(() => {
              if (!listener || receive !== listener) return;
              listener({ type: 'ERROR', code: 'WORLD_RETRY', message: 'Không thể tải vật phẩm văn phòng.' });
            });
          break;
        }
        case 'MOVEMENT': {
          const { x, y, z, rotationY } = command.transform;
          demo.updateLocalTransform(x, y, z, rotationY);
          break;
        }
        case 'REQUEST_SIT':
          receive?.({
            type: 'CHAIR_RESULT',
            chairId: command.chairId,
            requestId: command.requestId,
            accepted: demo.requestSitChair(command.chairId),
          });
          break;
        case 'RELEASE_CHAIR':
          demo.releaseChair(command.chairId);
          break;
        case 'CHAT_MESSAGE':
          demo.sendChatMessage(command.text, command.channel);
          break;
        case 'TRIGGER_EMOTE':
          demo.triggerEmote(command.emote);
          break;
        case 'UPDATE_PROFILE':
          demo.updateLocalProfile(command.profile);
          if (command.profile.heldItem !== undefined) demo.setHeldItem(command.profile.heldItem);
          break;
        case 'WORLD_ACTION': {
          const items = itemsPort();
          const listener = receive;
          const currentWriter = writer;
          const player = demo.player();
          if (!items || !player) {
            receive?.({ type: 'WORLD_RESULT', key: command.key, ok: false, error: 'JOIN_REQUIRED' });
            break;
          }

          const task = worldQueue.then(async () => {
            if (!listener || receive !== listener || writer !== currentWriter) return;
            const livePlayer = demo.player();
            if (!livePlayer) {
              listener({ type: 'WORLD_RESULT', key: command.key, ok: false, error: 'JOIN_REQUIRED' });
              return;
            }

            if (items.applyWorldAction) {
              const resolvedUser = getSessionUser?.() ?? fallbackSessionUser(livePlayer.id, livePlayer.nickname);
              const allPlayers = [
                { id: livePlayer.id, x: livePlayer.x, z: livePlayer.z },
                ...demo.getRemotePlayers().map((p) => ({ id: p.id, x: p.x, z: p.z })),
              ];
              const result = await items.applyWorldAction(
                resolvedUser,
                livePlayer,
                allPlayers,
                command.key,
                command.action,
              );
              if (!listener || receive !== listener || writer !== currentWriter) return;

              let worldMutated = false;
              if (result.fixture) {
                writeEntity(writer.state, result.fixture);
                worldMutated = true;
              }
              if (result.entity) {
                writeEntity(writer.state, result.entity);
                worldMutated = true;
              }
              if (result.removeEntityId) {
                writer.state.entities.delete(result.removeEntityId);
                worldMutated = true;
              }
              if (result.object) {
                writeWorldObject(writer.state, result.object);
                worldMutated = true;
              }
              if (result.removeObjectId) {
                writer.state.objects.delete(result.removeObjectId);
                worldMutated = true;
              }
              if (result.chunkId) {
                const chunk = writer.state.chunks.get(result.chunkId) ?? new ChunkState();
                chunk.revision = result.revision ?? writer.state.revision + 1;
                if (result.block) chunk.blocks.set(blockKey(result.block), new BlockState(result.block));
                if (result.removeBlockKey) chunk.blocks.delete(result.removeBlockKey);
                if (!writer.state.chunks.has(result.chunkId)) writer.state.chunks.set(result.chunkId, chunk);
                worldMutated = true;
              }

              if (worldMutated) {
                writer.state.revision =
                  result.revision !== undefined
                    ? Math.max(writer.state.revision + 1, result.revision)
                    : writer.state.revision + 1;
                publish();
              }

              if (result.layout && result.revision !== undefined) {
                listener({
                  type: 'DESK_LAYOUT_UPDATED',
                  deskId: result.layout.deskId,
                  layout: result.layout,
                  revision: result.revision,
                });
              }

              listener({
                type: 'WORLD_RESULT',
                key: command.key,
                ok: result.ok,
                error: result.error,
                inventoryChanged: result.inventoryChanged,
                objectId: result.objectId,
                objectRevision: result.objectRevision,
              });
              return;
            }

            if (command.action.type !== 'item-behavior') {
              listener({ type: 'WORLD_RESULT', key: command.key, ok: false, error: 'WORLD_ACTION_UNAVAILABLE_LOCAL' });
              return;
            }
            const result = await demo.interactWithItem(command.key, command.action, items);
            if (!listener || receive !== listener || writer !== currentWriter) return;
            if (result.fixture) {
              writeEntity(writer.state, result.fixture);
              writer.state.revision += 1;
              publish();
            }
            if (result.layout && result.revision !== undefined) {
              listener({
                type: 'DESK_LAYOUT_UPDATED',
                deskId: result.layout.deskId,
                layout: result.layout,
                revision: result.revision,
              });
            }
            listener({ type: 'WORLD_RESULT', key: command.key, ok: result.ok, error: result.error });
          });

          worldQueue = task.catch(() => {
            if (receive === listener) {
              listener?.({ type: 'WORLD_RESULT', key: command.key, ok: false, error: 'WORLD_RETRY' });
            }
          });
          break;
        }
      }
    },
    close() {
      joined = false;
      receive = undefined;
      demo.disconnect();
    },
    tick(dt) {
      demo.tickSimulation(dt);
    },
  });
  return new MultiplayerEngine(
    transport,
    {
      tick: (dt) => transport.tick(dt),
      sanitize: sanitizeChatMessage,
      channel: () => demo.getActiveChannel(),
      setChannel: (channel) => demo.setChatChannel(channel),
      metadata: (meta) => demo.updateLocalOfficeMetadata(meta),
      gift: (gift) => demo.sendGiftEvent(gift),
    },
    demo.supportsDemoNPCs,
  );
}
