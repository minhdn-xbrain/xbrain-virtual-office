import type { RoomCommand } from '../../../shared/multiplayer/protocol/messages';
import type { RoomTransform, VisualPacket } from '../../../shared/multiplayer/types/world';
import type { NetworkJoinPayload } from './NetworkPort';

export interface RoomTransportListener {
  open(): void;
  close(code: number): void;
  receive(data: string | Uint8Array): void;
}

export interface ReliableRoomTransport {
  open(listener: RoomTransportListener, join: NetworkJoinPayload): void;
  send(command: RoomCommand): boolean;
  isOpen?(): boolean;
  close(): void;
  reconnect?(): void;
}

export interface MovementCheckpointPort {
  checkpoint(sequence: number, transform: RoomTransform): boolean;
}

export interface VisualStatePort {
  readonly ready: boolean;
  send(packet: VisualPacket): boolean;
}
