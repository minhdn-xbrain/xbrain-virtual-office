import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import { PartySocketTransport } from '../multiplayer/transport/PartySocketTransport';
import { useIdentityStore } from '../modules/identity';
import { sanitizeChatMessage } from '../modules/social';
import { persistenceAdapter } from './persistenceAdapter';
import { LocalPersistenceAdapter } from '../infrastructure/persistence/LocalPersistenceAdapter';
import { createLocalOfficeNetwork } from './localNetwork';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createOfficeNetwork(mode: RuntimeMode = runtimeMode) {
  return mode === 'cloudflare'
    ? new MultiplayerEngine(new PartySocketTransport(), undefined, false, undefined, sanitizeChatMessage)
    : createLocalOfficeNetwork(
        undefined,
        () => (persistenceAdapter instanceof LocalPersistenceAdapter ? persistenceAdapter : undefined),
        () => useIdentityStore.getState().sessionUser,
      );
}
