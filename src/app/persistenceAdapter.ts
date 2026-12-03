import { useIdentityStore } from '../modules/identity';
import { createLocalOfficePersistence } from './localPersistence';
import type { PersistencePort } from '../kernel/ports/PersistencePort';

import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createPersistenceAdapter(mode: RuntimeMode = runtimeMode): PersistencePort {
  if (mode === 'cloudflare') return new CloudflarePersistenceAdapter();
  return createLocalOfficePersistence({
    supportsDemoNPCs: true,
    currentActorId: () => useIdentityStore.getState().sessionUser?.id,
  });
}

/** Injectable persistence boundary; Cloudflare D1 can replace the local adapter. */
export let persistenceAdapter: PersistencePort = createPersistenceAdapter();

export function setPersistenceAdapter(adapter: PersistencePort): void {
  persistenceAdapter = adapter;
}
