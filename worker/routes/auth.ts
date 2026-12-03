import { z } from 'zod';
import type { SessionUser } from '../../src/kernel/types/identity';
import type { Env } from '../env';
import { ApiError, json, readJson } from '../middleware/http';
import { resolveOffice } from '../realtime/roomRegistry';
import {
  employeeUser, issueSession, matchesSecret, readSession, readTokenHash, requireAdmin, requireSession, sessionCookie,
  throttleAuth, type EmployeeRow,
} from '../services/auth';
import { loadWorld } from '../database/officeRepository';

const avatar = z.object({
  avatarPresetId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  clothingColorId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
});
const displayName = z.string().trim().min(1).max(24).regex(/^[^\p{Cc}]+$/u);
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{1,64}$/);
const guestInput = avatar.extend({ displayName });
const loginInput = avatar.extend({ username, password: z.string().min(1).max(256) });
const bootstrapInput = loginInput.extend({ displayName, password: z.string().min(14).max(256) });

async function startSession(request: Request, env: Env, user: SessionUser): Promise<Response> {
  const { cookie, previous } = await issueSession(request, env.DB, user);
  if (previous) await closeRevokedConnection(env, previous);
  return json({ user }, 200, { 'Set-Cookie': cookie });
}

async function closeRevokedConnection(env: Env, tokenHash: string): Promise<void> {
  try {
    await resolveOffice(env).revokeRoomSession(tokenHash);
  } catch {
    // The database revocation remains committed. Room traffic is also bounded by session expiry.
    console.error('Unable to close room connection during session revocation');
  }
}

export async function createGuest(request: Request, env: Env): Promise<Response> {
  const { displayName, avatarPresetId, clothingColorId } = guestInput.parse(await readJson(request));
  await throttleAuth(request, env.DB, 'guest', 90);
  if (!(await loadWorld(env.DB)).world.guestAccessEnabled) {
    throw new ApiError(403, 'GUEST_ACCESS_DISABLED', 'Guest access is currently disabled.');
  }
  const user: SessionUser = {
    id: `guest:${crypto.randomUUID()}`, accountType: 'guest', roles: ['guest'],
    displayName, avatarPresetId, clothingColorId, createdAt: Date.now(),
  };
  return startSession(request, env, user);
}

export async function login(request: Request, env: Env): Promise<Response> {
  const inputs = loginInput.safeParse(await readJson(request));
  const invalid = new ApiError(401, 'INVALID_CREDENTIALS', 'The username or password is incorrect.');
  if (!inputs.success) throw invalid;
  const { username, password, avatarPresetId, clothingColorId } = inputs.data;
  await throttleAuth(request, env.DB, 'employee', 90, username);
  const account = await env.DB.prepare('SELECT * FROM employee_accounts WHERE username = ?')
    .bind(username).first<EmployeeRow & { password_hash: string }>();
  if (!await resolveOffice(env).verifyEmployeePassword(password, account?.password_hash ?? null) || !account) {
    throw invalid;
  }
  return startSession(request, env, { ...employeeUser(account), avatarPresetId, clothingColorId });
}

export async function logout(request: Request, env: Env): Promise<Response> {
  const tokenHash = await readTokenHash(request);
  if (tokenHash) {
    await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(tokenHash).run();
    await closeRevokedConnection(env, tokenHash);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) });
}

export async function restoreSession(request: Request, env: Env): Promise<Response> {
  return json({ user: (await readSession(request, env.DB))?.user ?? null });
}

export async function employeeDirectory(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  requireAdmin(user);
  const { results } = await env.DB.prepare(`
    SELECT id, username, display_name, is_admin, avatar_preset_id, clothing_color_id, created_at
    FROM employee_accounts ORDER BY username
  `).all<EmployeeRow>();
  return json({ employees: results.map(employeeUser) });
}

export async function bootstrapAdmin(request: Request, env: Env): Promise<Response> {
  const secret = env.FIRST_ADMIN_SECRET;
  const supplied = request.headers.get('Authorization') ?? '';
  if (!secret || secret.length < 32 || supplied.length > 1024 ||
      !await matchesSecret(supplied, `Bearer ${secret}`)) {
    throw new ApiError(403, 'FORBIDDEN', 'Administrator provisioning is unavailable.');
  }
  const setupFlag = env.DB.prepare("SELECT value FROM system_settings WHERE key = 'first_admin_provisioned'");
  const completed = new ApiError(409, 'ALREADY_PROVISIONED', 'The first administrator has already been provisioned.');
  if (await setupFlag.first()) throw completed;
  const input = bootstrapInput.parse(await readJson(request));
  const hash = await resolveOffice(env).hashEmployeePassword(input.password);
  const id = `employee:${crypto.randomUUID()}`;
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO system_settings (key, value) VALUES ('first_admin_provisioned', 'true')"),
      env.DB.prepare(`INSERT INTO employee_accounts
        (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)`).bind(
        id, input.username, input.displayName, hash, input.avatarPresetId, input.clothingColorId, Date.now(),
      ),
    ]);
  } catch (error) {
    if (await setupFlag.first()) throw completed;
    throw error;
  }
  return json({ id }, 201);
}
