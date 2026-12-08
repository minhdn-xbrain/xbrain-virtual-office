import PartySocket from 'partysocket';
import { messageText, type RoomCommand } from '../../../shared/multiplayer/protocol/messages';
import { PRIMARY_OFFICE_ROOM_ID, type SupportedRoomId } from '../../../shared/multiplayer/protocol/version';
import type { ReliableRoomTransport, RoomTransportListener } from '../../kernel/ports/MultiplayerTransportPort';
import { roomWebSocketPath } from '../../infrastructure/persistence/CloudflareAdapterContract';

export class PartySocketTransport implements ReliableRoomTransport {
  private socket?: PartySocket;
  private listener?: RoomTransportListener;

  constructor(
    readonly roomId: SupportedRoomId = PRIMARY_OFFICE_ROOM_ID,
    private readonly origin = () => location.origin,
    private readonly WebSocketImpl?: typeof WebSocket,
  ) {}

  get websocketUrl(): string {
    const url = new URL(roomWebSocketPath(this.roomId), this.origin());
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.href;
  }

  open(listener: RoomTransportListener): void {
    this.close();
    this.listener = listener;
    const url = new URL(this.websocketUrl);
    const socket = new PartySocket({
      host: url.host,
      protocol: url.protocol === 'wss:' ? 'wss' : 'ws',
      basePath: url.pathname.slice(1),
      WebSocket: this.WebSocketImpl,
      maxEnqueuedMessages: 0,
      minReconnectionDelay: 750 + Math.random() * 500,
      maxReconnectionDelay: 16_000,
      reconnectionDelayGrowFactor: 1.7,
      shouldReconnectOnClose: (event) => event.code !== 4001 && event.code !== 4401,
    });
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('open', () => {
      if (this.socket === socket) this.listener?.open();
    });
    socket.addEventListener('close', (event) => {
      if (this.socket === socket) this.listener?.close(event.code);
    });
    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      if (typeof event.data === 'string') this.listener?.receive(event.data);
      else if (event.data instanceof ArrayBuffer) this.listener?.receive(new Uint8Array(event.data));
    });
  }

  isOpen(): boolean {
    return this.socket?.readyState === PartySocket.OPEN;
  }

  send(command: RoomCommand): boolean {
    if (this.socket?.readyState !== 1 || this.socket.bufferedAmount > 64 * 1024) return false;
    this.socket.send(messageText(command));
    return true;
  }

  reconnect(): void {
    this.socket?.reconnect(4000, 'Heartbeat timed out');
  }

  close(): void {
    const socket = this.socket;
    this.socket = undefined;
    this.listener = undefined;
    socket?.close(1000, 'Leaving office');
  }
}
