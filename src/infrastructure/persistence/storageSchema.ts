import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';

export const PROFILE_STORAGE_PREFIX = 'xbrain.virtual-office.profile.';
export const WORLD_STORAGE_KEY = 'xbrain.virtual-office.world';
export const GRAPHICS_STORAGE_KEY = 'xbrain.virtual-office.graphics';
export const EMPLOYEE_SESSION_KEY = 'xbrain.identity.employee-session';
export const GUEST_SESSION_KEY = 'xbrain.identity.guest-session';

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
