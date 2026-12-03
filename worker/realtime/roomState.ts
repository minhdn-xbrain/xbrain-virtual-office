import type { NetworkPlayerSnapshot } from '../../src/kernel/types/world';
import type { RoomConnection } from './roomTypes';

export function restoreConnections(sockets: WebSocket[]): Map<WebSocket, RoomConnection> {
  return new Map(sockets.flatMap((socket) => {
    const connection: RoomConnection | null = socket.deserializeAttachment();
    return connection ? [[socket, connection]] : [];
  }));
}

export function joinedSockets(connections: Map<WebSocket, RoomConnection>, except?: WebSocket) {
  const now = Date.now();
  return [...connections].flatMap(([socket, connection]) => (
    socket !== except && connection.player && socket.readyState === WebSocket.OPEN && connection.identity.expiresAt > now
      ? [{ socket, connection, player: connection.player }]
      : []
  ));
}

export function isVisible(a: NetworkPlayerSnapshot, b: NetworkPlayerSnapshot, radius: number): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) <= radius;
}

export function occupiedChairs(players: NetworkPlayerSnapshot[]): Record<string, string> {
  return Object.fromEntries(players.flatMap((player) => (
    player.sittingChairId ? [[player.sittingChairId, player.id]] : []
  )));
}
