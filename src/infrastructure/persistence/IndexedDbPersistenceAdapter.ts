import type { PersistencePort } from '../../kernel/ports/PersistencePort';

// TODO(future): Store profile and shared-office writes in one IndexedDB transaction.
export interface IndexedDbPersistenceAdapter extends PersistencePort {
  readonly mode: 'indexed-db';
}
