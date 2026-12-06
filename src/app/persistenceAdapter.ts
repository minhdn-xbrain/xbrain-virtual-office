import { playerRuntime } from '../world/engine/playerRuntime';
import { useWorldStore } from '../world/store/useWorldStore';
import { useIdentityStore } from '../modules/identity';
import { createLocalOfficePersistence } from './localPersistence';
import type { PersistencePort } from '../kernel/ports/PersistencePort';

import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { authAdapter } from './authAdapter';
import { runtimeMode, type RuntimeMode } from './runtimeMode';

export function createPersistenceAdapter(mode: RuntimeMode = runtimeMode): PersistencePort {
  if (mode === 'cloudflare') return new CloudflarePersistenceAdapter();
  return createLocalOfficePersistence({
    supportsDemoNPCs: true,
    isMarketSellerActive: async (id) =>
      (await authAdapter.listEmployees()).some((account) => account.id === id && account.accountType === 'employee'),
    findAssetGiftRecipientById: async (id) =>
      (await authAdapter.listEmployees()).find((account) => account.accountType === 'employee' && account.id === id) ??
      null,
    findAssetGiftRecipient: async (username) =>
      (await authAdapter.listEmployees()).find(
        (account) => account.accountType === 'employee' && account.username?.toLowerCase() === username,
      ) ?? null,
    timeZone: import.meta.env?.VITE_OFFICE_BUSINESS_TIME_ZONE,
    currentSession: () => useIdentityStore.getState().sessionUser,
    position: (actorId) => {
      const world = useWorldStore.getState();
      if (world.screen !== 'playing' || useIdentityStore.getState().sessionUser?.id !== actorId) return null;
      const { x, y, z, isMoving } = playerRuntime;
      return { x, y, z, isMoving, sittingChairId: world.sittingChairId };
    },
    currentActorId: () => useIdentityStore.getState().sessionUser?.id,
  });
}

/** Injectable persistence boundary; Cloudflare D1 can replace the local adapter. */
export let persistenceAdapter: PersistencePort = createPersistenceAdapter();

export function setPersistenceAdapter(adapter: PersistencePort): void {
  persistenceAdapter = adapter;
}
