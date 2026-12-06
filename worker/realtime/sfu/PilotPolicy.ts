import type { Env } from '../../env';

export const MAX_SFU_PILOT_ACTORS = 5;

export function hasSfuPilotConfig(env: Env): boolean {
  return [
    env.REALTIME_SFU_PILOT_ENABLED,
    env.REALTIME_SFU_PILOT_ACTOR_IDS,
    env.REALTIME_SFU_PILOT_EXPIRES_AT,
    env.REALTIME_SFU_PILOT_MAX_HZ,
    env.REALTIME_SFU_PILOT_ORIGIN,
  ].some((value) => value !== undefined);
}
const MAX_LEASE_MS = 30 * 60_000;

export interface SfuPilotPolicy {
  actors: ReadonlySet<string>;
  expiresAt: number;
  capHz: 20 | 40;
  origin: string;
}

export function sfuPilotPolicy(env: Env, now = Date.now()): SfuPilotPolicy | null {
  if (env.REALTIME_SFU_ENABLED !== 'true' || env.REALTIME_SFU_PILOT_ENABLED !== 'true') return null;
  if (!env.REALTIME_SFU_APP_ID?.trim() || !env.REALTIME_SFU_APP_SECRET?.trim()) return null;
  const origin = env.REALTIME_SFU_PILOT_ORIGIN ?? '';
  // An explicitly configured develop Preview hostname is the only allowed
  // ingress; a production or unrelated preview configuration cannot opt in.
  if (!/^https:\/\/develop-[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin)) return null;
  const expires = env.REALTIME_SFU_PILOT_EXPIRES_AT ?? '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(expires)) return null;
  const expiresAt = Date.parse(expires);
  const canonical = expires.includes('.') ? expires : expires.replace(/Z$/, '.000Z');
  if (
    !Number.isFinite(expiresAt) ||
    new Date(expiresAt).toISOString() !== canonical ||
    expiresAt <= now ||
    expiresAt - now > MAX_LEASE_MS
  )
    return null;
  const cap = env.REALTIME_SFU_PILOT_MAX_HZ ?? '20';
  if (cap !== '20' && cap !== '40') return null;
  const budget = Number(env.REALTIME_SFU_DAILY_BYTES);
  if (!Number.isSafeInteger(budget) || budget <= 0) return null;

  const ids = (env.REALTIME_SFU_PILOT_ACTOR_IDS ?? '').split(',').map((id) => id.trim());
  if (
    ids.length < 2 ||
    ids.length > MAX_SFU_PILOT_ACTORS ||
    ids.some((id) => !/^guest:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    return null;
  return { actors: new Set(ids), expiresAt, capHz: cap === '40' ? 40 : 20, origin };
}

export function sfuPilotCohort<T>(
  policy: SfuPilotPolicy | null,
  members: T[],
  actorId: (member: T) => string,
  originOf: (member: T) => string | undefined,
): T[] {
  if (!policy) return [];
  const eligible = members.filter((member) => originOf(member) === policy.origin && policy.actors.has(actorId(member)));
  if (
    eligible.length < 2 ||
    eligible.length > MAX_SFU_PILOT_ACTORS ||
    new Set(eligible.map(actorId)).size !== eligible.length
  )
    return [];
  return eligible;
}

/** Distinguish a former cohort client (safe zero-rate notification) from a
 * never-admitted client (no SFU event or pilot membership information). */
export function sfuPilotDelivery<T>(member: T, cohort: T[], hz: number, wasAdvertised: boolean) {
  return hz > 0 && cohort.includes(member) ? 'private' : wasAdvertised ? 'revoke' : 'none';
}

/** Advertise absolute and relative expiry so the browser can use both wall
 * time and its monotonic receipt clock. Ordinary WebSocket clients omit both. */
export function sfuPilotLeaseFields(hz: number, deadline: number, now = Date.now()) {
  const remaining = deadline - now;
  return hz > 0 && Number.isSafeInteger(deadline) && remaining > 0 && remaining <= 60_000
    ? { sfuExpiresAt: deadline, sfuLeaseMs: remaining }
    : {};
}
