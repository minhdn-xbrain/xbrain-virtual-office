import { BRAND, OFFICE_WELCOME_ANNOUNCEMENT } from '../../kernel/config/brand';
import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';

export const PROFILE_STORAGE_PREFIX = `${BRAND.storagePrefix}.profile.`;
export const WORLD_STORAGE_KEY = `${BRAND.storagePrefix}.world`;
export const GRAPHICS_STORAGE_KEY = `${BRAND.storagePrefix}.graphics`;
export const EMPLOYEE_SESSION_KEY = `${BRAND.storagePrefix}.employee-session`;
export const GUEST_SESSION_KEY = `${BRAND.storagePrefix}.guest-session`;

const previousKeys = new Map([
  [WORLD_STORAGE_KEY, 'xbrain.virtual-office.world'],
  [GRAPHICS_STORAGE_KEY, 'xbrain.virtual-office.graphics'],
  [EMPLOYEE_SESSION_KEY, 'xbrain.identity.employee-session'],
  [GUEST_SESSION_KEY, 'xbrain.identity.guest-session'],
]);
const previousProfilePrefix = 'xbrain.virtual-office.profile.';
const previousWelcomeAnnouncement =
  'Chào mừng bạn đến với XBrain Virtual Office. Chúc mọi người một ngày làm việc hiệu quả!';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readSchemaRecord(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isRecord(value) && value.schemaVersion === SCHEMA_VERSION ? value : null;
  } catch {
    return null;
  }
}

function previousStorageKey(key: string): string | undefined {
  if (key.startsWith(PROFILE_STORAGE_PREFIX)) {
    return previousProfilePrefix + key.slice(PROFILE_STORAGE_PREFIX.length);
  }
  return previousKeys.get(key);
}

export function withBrandStorageKeys(storage: StorageLike | null): StorageLike | null {
  if (!storage) return null;

  return {
    getItem(key) {
      const current = storage.getItem(key);
      if (current !== null) return current;

      const previousKey = previousStorageKey(key);
      if (!previousKey) return null;

      const previous = storage.getItem(previousKey);
      const record = readSchemaRecord(previous);
      if (previous === null || record === null) return null;

      const value =
        key === WORLD_STORAGE_KEY && record.announcementMessage === previousWelcomeAnnouncement
          ? JSON.stringify({ ...record, announcementMessage: OFFICE_WELCOME_ANNOUNCEMENT })
          : previous;
      try {
        storage.setItem(key, value);
        storage.removeItem(previousKey);
      } catch {
        // A quota or access error can prevent rekeying even when the saved record is still readable.
      }
      return value;
    },

    setItem(key, value) {
      storage.setItem(key, value);
      const previousKey = previousStorageKey(key);
      if (previousKey) storage.removeItem(previousKey);
    },

    removeItem(key) {
      // Remove the previous session too so sign-out cannot restore it on the next load.
      const previousKey = previousStorageKey(key);
      if (previousKey) storage.removeItem(previousKey);
      storage.removeItem(key);
    },
  };
}
