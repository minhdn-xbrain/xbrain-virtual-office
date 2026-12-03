import type { PlayerProfileState } from '../../../kernel/ports/officeSave';

export const MAX_IDEMPOTENCY_KEYS = 250;

export function recordIdempotencyKey(existing: string[], key: string): string[] {
  if (existing.includes(key)) return existing;
  const next = [...existing, key];
  if (next.length > MAX_IDEMPOTENCY_KEYS) {
    return next.slice(next.length - MAX_IDEMPOTENCY_KEYS);
  }
  return next;
}

export function hasIdempotencyKey(profile: PlayerProfileState, key: string): boolean {
  return profile.processedIdempotencyKeys.includes(key);
}
