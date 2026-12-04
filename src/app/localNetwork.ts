import { createWorldWriter, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import { PRIMARY_OFFICE_ROOM_ID } from '../../shared/multiplayer/protocol/version';
import type { RoomEvent } from '../../shared/multiplayer/protocol/messages';
import { LocalOfficeSimulation, type LocalOfficeOptions } from '../world/engine/LocalOfficeSimulation';
import { getCatalogItemById } from '../modules/inventory';
import { getChannelForZone, getNpcGiftThankYouLine, sanitizeChatMessage, shouldDeliverChatMessage } from '../modules/social';
import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import { InProcessTransport } from '../multiplayer/transport/InProcessTransport';

export function createLocalOfficeNetwork(options?: LocalOfficeOptions): MultiplayerEngine {
  const demo = new LocalOfficeSimulation({
    getChannelForZone, sanitizeChatMessage, shouldDeliverChatMessage,
    getNpcGiftThankYouLine: (nickname, itemId) => getNpcGiftThankYouLine(nickname, itemId, getCatalogItemById(itemId)),
  }, options);
  let receive: ((event: RoomEvent | Uint8Array) => void) | undefined;
  let writer = createWorldWriter();
  const publish = (full = false) => {
    const player = demo.player();
    if (!player || !receive) return;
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
      writer = createWorldWriter();
      writer.state.npcEnabled = demo.supportsDemoNPCs;
      demo.connect(join, {
        onChatMessage: (message) => receive?.({ type: 'CHAT_MESSAGE', message: {
          ...message, channel: message.channel ?? 'proximity', senderX: message.senderX ?? 0, senderZ: message.senderZ ?? 0,
        } }),
        onGiftReceived: (gift) => receive?.({ type: 'GIFT_RECEIVED', gift }),
        onRemotePlayersChange: () => publish(),
        onChairOccupancyChange: () => publish(),
      });
      receive = listener;
    },
    receive(command) {
      switch (command.type) {
        case 'JOIN_ROOM':
          receive?.({
            type: 'ROOM_SNAPSHOT', roomId: PRIMARY_OFFICE_ROOM_ID, playerId: demo.localPlayerId,
            epoch: 'local', visibilityRadius: 10000, sfuHz: 0,
          });
          publish(true);
          break;
        case 'MOVEMENT': {
          const { x, y, z, rotationY } = command.transform;
          demo.updateLocalTransform(x, y, z, rotationY);
          break;
        }
        case 'REQUEST_SIT':
          receive?.({ type: 'CHAIR_RESULT', chairId: command.chairId, requestId: command.requestId, accepted: demo.requestSitChair(command.chairId) });
          break;
        case 'RELEASE_CHAIR': demo.releaseChair(command.chairId); break;
        case 'CHAT_MESSAGE': demo.sendChatMessage(command.text, command.channel); break;
        case 'TRIGGER_EMOTE': demo.triggerEmote(command.emote); break;
        case 'UPDATE_PROFILE':
          demo.updateLocalProfile(command.profile);
          if (command.profile.heldItem !== undefined) demo.setHeldItem(command.profile.heldItem);
          break;
        case 'WORLD_ACTION':
          receive?.({ type: 'WORLD_RESULT', key: command.key, ok: false, error: 'WORLD_ACTION_UNAVAILABLE_LOCAL' });
          break;
      }
    },
    close() { receive = undefined; demo.disconnect(); },
    tick(dt) { demo.tickSimulation(dt); },
  });
  return new MultiplayerEngine(transport, {
    tick: (dt) => transport.tick(dt), sanitize: sanitizeChatMessage,
    channel: () => demo.getActiveChannel(), setChannel: (channel) => demo.setChatChannel(channel),
    metadata: (meta) => demo.updateLocalOfficeMetadata(meta), gift: (gift) => demo.sendGiftEvent(gift),
  }, demo.supportsDemoNPCs);
}
