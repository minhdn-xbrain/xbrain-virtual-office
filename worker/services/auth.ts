import { timingSafeEqual } from 'node:crypto';
import { EMPLOYEE_SESSION_TTL_MS } from '../../src/kernel/ports/AuthPort';
import type { EmployeeStatus } from '../../src/kernel/types/employee';
import type { AvatarCustomization, SessionUser } from '../../src/kernel/types/identity';
import { getAvatarPresetById } from '../../src/world/config/avatars';
import { ApiError } from '../middleware/http';

const GUEST_TTL = 8 * 60 * 60 * 1000;

export interface EmployeeRow {
  id: string;
  username: string;
  display_name: string;
  is_admin: number;
  avatar_preset_id: string;
  clothing_color_id: string;
  created_at: number;
  department: string | null;
  job_title: string | null;
  status: EmployeeStatus;
  revision: number;
}

interface SessionRow extends EmployeeRow {
  guest_json: string | null;
  expires_at: number;
  session_avatar: string;
  session_clothing: string;
  has_glasses: number | null;
  has_headphones: number | null;
}

export interface AuthenticatedSession {
  user: SessionUser;
  tokenHash: string;
  expiresAt: number;
}

export function employeeUser(row: EmployeeRow): SessionUser & { accountType: 'employee'; username: string } {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    accountType: 'employee',
    roles: row.is_admin ? ['employee', 'admin'] : ['employee'],
    avatarPresetId: row.avatar_preset_id,
    clothingColorId: row.clothing_color_id,
    createdAt: row.created_at,
  };
}

function secureRequest(request: Request): boolean {
  return new URL(request.url).protocol === 'https:';
}

function cookieName(request: Request): string {
  return secureRequest(request) ? '__Host-xbrain_session' : 'xbrain_session';
}

export function sessionCookie(request: Request, token: string, maxAge?: number): string {
  const secure = secureRequest(request) ? '; Secure' : '';
  const lifetime = maxAge === undefined ? '' : `; Max-Age=${maxAge}`;
  return `${cookieName(request)}=${token}; Path=/; HttpOnly; SameSite=Strict${lifetime}${secure}`;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

export async function matchesSecret(candidate: string, secret: string): Promise<boolean> {
  const [left, right] = await Promise.all([digest(candidate), digest(secret)]);
  return timingSafeEqual(left, right);
}

export async function readTokenHash(request: Request): Promise<string | null> {
  const prefix = cookieName(request) + '=';
  const token = request.headers
    .get('Cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
  return token && /^[a-f0-9]{64}$/.test(token) ? hex(await digest(token)) : null;
}

export async function readSession(request: Request, db: D1Database): Promise<AuthenticatedSession | null> {
  const tokenHash = await readTokenHash(request);
  return tokenHash ? readSessionByHash(tokenHash, db) : null;
}

export async function readSessionByHash(tokenHash: string, db: D1Database): Promise<AuthenticatedSession | null> {
  const row = await db
    .prepare(
      `
    SELECT e.*, s.guest_json, s.expires_at,
      s.avatar_preset_id AS session_avatar, s.clothing_color_id AS session_clothing, s.has_glasses, s.has_headphones
    FROM auth_sessions s LEFT JOIN employee_accounts e ON e.id = s.employee_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND (s.employee_id IS NULL OR e.status = 'active')
  `,
    )
    .bind(tokenHash, Date.now())
    .first<SessionRow>();
  if (!row) return null;
  const user: SessionUser = row.guest_json === null ? employeeUser(row) : JSON.parse(row.guest_json);
  return {
    user: {
      ...user,
      avatarPresetId: row.session_avatar,
      clothingColorId: row.session_clothing,
      ...(row.has_glasses !== null && { hasGlasses: row.has_glasses === 1 }),
      ...(row.has_headphones !== null && { hasHeadphones: row.has_headphones === 1 }),
    },
    tokenHash,
    expiresAt: row.expires_at,
  };
}

export async function requireSession(request: Request, db: D1Database): Promise<AuthenticatedSession> {
  const session = await readSession(request, db);
  if (!session) throw new ApiError(401, 'SESSION_REQUIRED', 'Please sign in to continue.');
  return session;
}

export async function updateSessionAppearance(
  db: D1Database,
  session: AuthenticatedSession,
  appearance: Partial<AvatarCustomization>,
): Promise<AvatarCustomization> {
  // Recheck expiry and eligibility in the write itself for races with logout and account changes.
  // Never upsert, prolong a session, or accept the token hash from caller JSON.
  // Atomic partial updates also prevent one tab's stale copy from overwriting other fields.
  const saved = await db
    .prepare(
      `UPDATE auth_sessions SET avatar_preset_id = coalesce(?, avatar_preset_id),
        clothing_color_id = coalesce(?, clothing_color_id),
        has_glasses = coalesce(?, has_glasses), has_headphones = coalesce(?, has_headphones)
      WHERE token_hash = ? AND expires_at > ?
        AND (
          (employee_id IS NULL AND EXISTS (
            SELECT 1 FROM office_world WHERE id = 1 AND json_extract(state_json, '$.guestAccessEnabled') = 1
          )) OR EXISTS (
            SELECT 1 FROM employee_accounts WHERE id = auth_sessions.employee_id AND status = 'active'
          )
        )
      RETURNING avatar_preset_id, clothing_color_id, has_glasses, has_headphones`,
    )
    .bind(
      appearance.avatarPresetId ?? null,
      appearance.clothingColorId ?? null,
      appearance.hasGlasses === undefined ? null : Number(appearance.hasGlasses),
      appearance.hasHeadphones === undefined ? null : Number(appearance.hasHeadphones),
      session.tokenHash,
      Date.now(),
    )
    .first<Pick<SessionRow, 'avatar_preset_id' | 'clothing_color_id' | 'has_glasses' | 'has_headphones'>>();
  if (!saved) throw new ApiError(401, 'SESSION_REQUIRED', 'Please sign in to continue.');
  return {
    avatarPresetId: saved.avatar_preset_id,
    clothingColorId: saved.clothing_color_id,
    hasGlasses:
      saved.has_glasses === null ? getAvatarPresetById(saved.avatar_preset_id).hasGlasses : saved.has_glasses === 1,
    hasHeadphones: saved.has_headphones === 1,
  };
}

export function requireAdmin(user: SessionUser): void {
  if (user.accountType !== 'employee' || !user.roles.includes('admin')) {
    throw new ApiError(403, 'FORBIDDEN', 'Administrator access is required.');
  }
}

export async function issueSession(
  request: Request,
  db: D1Database,
  user: SessionUser,
  employeeRevision?: number,
  rememberMe = true,
) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = hex(await digest(token));
  const previous = await readTokenHash(request);
  const now = Date.now();
  const ttl = user.accountType === 'guest' ? GUEST_TTL : EMPLOYEE_SESSION_TTL_MS;
  const insert =
    user.accountType === 'employee'
      ? db
          .prepare(
            `INSERT INTO auth_sessions (token_hash, employee_id, avatar_preset_id, clothing_color_id, expires_at)
        SELECT ?, id, ?, ?, ? FROM employee_accounts WHERE id = ? AND status = 'active' AND revision = ?`,
          )
          .bind(tokenHash, user.avatarPresetId, user.clothingColorId, now + ttl, user.id, employeeRevision ?? -1)
      : db
          .prepare(
            `INSERT INTO auth_sessions (token_hash, guest_json, avatar_preset_id, clothing_color_id, expires_at)
        VALUES (?, ?, ?, ?, ?)`,
          )
          .bind(tokenHash, JSON.stringify(user), user.avatarPresetId, user.clothingColorId, now + ttl);
  const [session] = await db.batch([
    insert,
    db
      .prepare(
        'DELETE FROM auth_sessions WHERE token_hash = ? AND EXISTS (SELECT 1 FROM auth_sessions WHERE token_hash = ?)',
      )
      .bind(previous, tokenHash),
    db
      .prepare(
        `DELETE FROM auth_sessions WHERE token_hash IN (
      SELECT token_hash FROM auth_sessions WHERE expires_at <= ? LIMIT 32
    )`,
      )
      .bind(now),
  ]);
  if (!session.meta.changes) throw new ApiError(401, 'INVALID_CREDENTIALS', 'The username or password is incorrect.');
  const maxAge = user.accountType === 'employee' && !rememberMe ? undefined : ttl / 1000;
  return { cookie: sessionCookie(request, token, maxAge), previous };
}

export async function throttleAuth(
  request: Request,
  db: D1Database,
  action: string,
  ipLimit: number,
  account?: string,
): Promise<void> {
  const now = Date.now();
  const buckets = [{ scope: `${action}:ip:${request.headers.get('CF-Connecting-IP') ?? 'local'}`, limit: ipLimit }];
  if (account) buckets.push({ scope: `${action}:account:${account}`, limit: 8 });
  const checks = await Promise.all(
    buckets.map(async ({ scope, limit }) =>
      db
        .prepare(
          `INSERT INTO auth_rate_limits (key, expires_at, attempts) VALUES (?1, ?2, 1)
      ON CONFLICT(key) DO UPDATE SET
        attempts = CASE WHEN expires_at <= ?3 THEN 1 ELSE min(attempts + 1, ?4) END,
        expires_at = CASE WHEN expires_at <= ?3 THEN excluded.expires_at ELSE expires_at END
      RETURNING attempts`,
        )
        .bind(hex(await digest(scope)), now + 60_000, now, limit + 1),
    ),
  );
  const [, ...results] = await db.batch<{ attempts: number }>([
    db
      .prepare(
        `DELETE FROM auth_rate_limits WHERE key IN (
      SELECT key FROM auth_rate_limits WHERE expires_at <= ? LIMIT 32
    )`,
      )
      .bind(now),
    ...checks,
  ]);
  if (results.some((result, index) => !result.results[0] || result.results[0].attempts > buckets[index].limit)) {
    throw new ApiError(429, 'AUTH_RATE_LIMIT', 'Too many sign-in attempts. Please try again in a minute.');
  }
}
