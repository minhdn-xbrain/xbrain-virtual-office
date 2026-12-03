import type { NetworkPort } from '../../kernel/ports/NetworkPort';

// TODO(future): Bind the room connection to an authenticated Durable Object WebSocket.
export interface CloudflareNetworkAdapter extends NetworkPort {
  readonly mode: 'multiplayer';
}
