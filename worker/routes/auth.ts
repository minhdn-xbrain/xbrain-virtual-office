import { z } from 'zod';
import type { SessionUser } from '../../src/kernel/types/identity';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../src/world/config/avatars';
import type { Env } from '../env';
import { ApiError, json, readJson } from '../middleware/http';
import { resolveOffice } from '../realtime/roomRegistry';
import {
  employeeUser,
  issueSession,
  matchesSecret,
  readSession,
  requireSession,
  updateSessionAppearance,
  readTokenHash,
  sessionCookie,
  throttleAuth,
  type EmployeeRow,
} from '../services/auth';
import { loadWorld } from '../database/officeRepository';

import { avatar, displayName, username, employeePassword } from '../services/identityValidation';

const guestInput = avatar.extend({ displayName });
const loginInput = avatar.partial().extend({
  username,
  password: z.string().min(1).max(256),
  rememberMe: z.boolean().optional(),
});
const sessionAppearanceInput = z
  .strictObject({
    avatarPresetId: avatar.shape.avatarPresetId.refine((id) => AVATAR_PRESETS.some((preset) => preset.id === id)),
    clothingColorId: avatar.shape.clothingColorId.refine((id) => CLOTHING_COLORS.some((color) => color.id === id)),
    hasGlasses: z.boolean(),
    hasHeadphones: z.boolean(),
  })
  .partial()
  .refine((values) => Object.keys(values).length > 0);
const bootstrapInput = avatar.extend({ username, displayName, password: employeePassword });

async function startSession(
  request: Request,
  env: Env,
  user: SessionUser,
  employeeRevision?: number,
  rememberMe?: boolean,
): Promise<Response> {
  const { cookie, previous } = await issueSession(request, env.DB, user, employeeRevision, rememberMe);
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
  if (!(await loadWorld(env.DB, env.OFFICE_BUSINESS_TIME_ZONE)).world.guestAccessEnabled) {
    throw new ApiError(403, 'GUEST_ACCESS_DISABLED', 'Guest access is currently disabled.');
  }
  const user: SessionUser = {
    id: `guest:${crypto.randomUUID()}`,
    accountType: 'guest',
    roles: ['guest'],
    displayName,
    avatarPresetId,
    clothingColorId,
    createdAt: Date.now(),
  };
  return startSession(request, env, user);
}

export async function login(request: Request, env: Env): Promise<Response> {
  const inputs = loginInput.safeParse(await readJson(request));
  const invalid = new ApiError(401, 'INVALID_CREDENTIALS', 'The username or password is incorrect.');
  if (!inputs.success) throw invalid;
  const { username, password, avatarPresetId, clothingColorId, rememberMe } = inputs.data;
  await throttleAuth(request, env.DB, 'employee', 90, username);
  const account = await env.DB.prepare('SELECT * FROM employee_accounts WHERE username = ?')
    .bind(username)
    .first<EmployeeRow & { password_hash: string }>();
  if (
    !(await resolveOffice(env).verifyEmployeePassword(password, account?.password_hash ?? null)) ||
    account?.status !== 'active'
  ) {
    throw invalid;
  }
  return startSession(
    request,
    env,
    {
      ...employeeUser(account),
      avatarPresetId: avatarPresetId ?? account.avatar_preset_id,
      clothingColorId: clothingColorId ?? account.clothing_color_id,
    },
    account.revision,
    rememberMe,
  );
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

export async function saveSessionAppearance(request: Request, env: Env): Promise<Response> {
  const session = await requireSession(request, env.DB);
  if (
    session.user.accountType === 'guest' &&
    (await env.DB.prepare(
      "SELECT json_extract(state_json, '$.guestAccessEnabled') AS enabled FROM office_world WHERE id = 1",
    ).first<number>('enabled')) !== 1
  )
    throw new ApiError(403, 'GUEST_ACCESS_DISABLED', 'Guest access is currently disabled.');
  const change = sessionAppearanceInput.parse(await readJson(request));
  return json({ appearance: await updateSessionAppearance(env.DB, session, change) });
}

export async function bootstrapAdmin(request: Request, env: Env): Promise<Response> {
  const secret = env.FIRST_ADMIN_SECRET;
  const supplied = request.headers.get('Authorization') ?? '';
  if (!secret || secret.length < 32 || supplied.length > 1024 || !(await matchesSecret(supplied, `Bearer ${secret}`))) {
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
      env.DB.prepare(
        `INSERT INTO employee_accounts
        (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
      ).bind(id, input.username, input.displayName, hash, input.avatarPresetId, input.clothingColorId, Date.now()),
    ]);
  } catch (error) {
    if (await setupFlag.first()) throw completed;
    throw error;
  }
  return json({ id }, 201);
}
