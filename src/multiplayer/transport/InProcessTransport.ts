import { messageText, type RoomCommand, type RoomEvent } from '../../../shared/multiplayer/protocol/messages';
import type { NetworkJoinPayload } from '../../kernel/ports/NetworkPort';
import type { ReliableRoomTransport, RoomTransportListener } from '../../kernel/ports/MultiplayerTransportPort';

export interface InProcessRoom {
  open(join: NetworkJoinPayload, receive: (event: RoomEvent | Uint8Array) => void): void;
  receive(command: RoomCommand): void;
  close(): void;
  tick?(dt: number): void;
}

export class InProcessTransport implements ReliableRoomTransport {
  private listener?: RoomTransportListener;

  constructor(private readonly room: InProcessRoom) {}

  open(listener: RoomTransportListener, join: NetworkJoinPayload): void {
    this.close();
    this.listener = listener;
    this.room.open(join, (event) => {
      if (this.listener === listener) listener.receive(event instanceof Uint8Array ? event : messageText(event));
    });
    listener.open();
  }

  send(command: RoomCommand): boolean {
    if (!this.listener) return false;
    this.room.receive(command);
    return true;
  }

  tick(dt: number): void {
    this.room.tick?.(dt);
  }

  close(): void {
    if (!this.listener) return;
    this.listener = undefined;
    this.room.close();
  }
}
