import { LocalPersistenceAdapter } from './LocalPersistenceAdapter';
import type { EconomyPersistenceAdapter } from './EconomyPersistenceAdapter';

/** Injectable persistence boundary; Cloudflare D1 can replace the local adapter in V3.0. */
export let persistenceAdapter: EconomyPersistenceAdapter = new LocalPersistenceAdapter({
  supportsDemoNPCs: true,
});

export function setPersistenceAdapter(adapter: EconomyPersistenceAdapter): void {
  persistenceAdapter = adapter;
}
