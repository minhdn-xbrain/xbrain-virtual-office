import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import { PartySocketTransport } from '../multiplayer/transport/PartySocketTransport';
import { sanitizeChatMessage } from '../modules/social';
import { createLocalOfficeNetwork } from './localNetwork';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createOfficeNetwork(mode: RuntimeMode = runtimeMode) {
  return mode === 'cloudflare'
    ? new MultiplayerEngine(new PartySocketTransport(), undefined, false, undefined, sanitizeChatMessage)
    : createLocalOfficeNetwork();
}
