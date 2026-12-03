import { useIdentityStore } from '../modules/identity';
import { createLocalOfficePersistence } from './localPersistence';
import type { PersistencePort } from '../kernel/ports/PersistencePort';

/** Injectable persistence boundary; Cloudflare D1 can replace the local adapter in V3.0. */
export let persistenceAdapter: PersistencePort = createLocalOfficePersistence({
  supportsDemoNPCs: true,
  currentActorId: () => useIdentityStore.getState().sessionUser?.id,
});

export function setPersistenceAdapter(adapter: PersistencePort): void {
  persistenceAdapter = adapter;
}
