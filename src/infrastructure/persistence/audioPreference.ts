import { BRAND } from '../../kernel/config/brand';
import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';
import { readSchemaRecord } from './storageSchema';

export const AUDIO_PREFERENCE_KEY = BRAND.storagePrefix + '.audio';
type AudioStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function createAudioPreference(getStorage: () => AudioStorage | undefined = () => globalThis.localStorage) {
  return {
    load(): boolean {
      try {
        const saved = readSchemaRecord(getStorage()?.getItem(AUDIO_PREFERENCE_KEY) ?? null);
        return typeof saved?.enabled === 'boolean' ? saved.enabled : true;
      } catch {
        // Browser storage can be unavailable or blocked by privacy settings.
        return true;
      }
    },
    save(enabled: boolean): void {
      try {
        getStorage()?.setItem(AUDIO_PREFERENCE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, enabled }));
      } catch {
        // The current page still honors the setting even when it cannot persist.
      }
    },
  };
}
