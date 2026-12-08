import { hasPermission } from '../../src/modules/identity/domain/permissionPolicy';
import { z } from 'zod';
import { EMPLOYEE_ROLES, EMPLOYEE_STATUSES } from '../../src/kernel/types/employee';
import { AVATAR_PRESETS, CLOTHING_COLORS } from '../../src/world/config/avatars';
import { addEmployee, findEmployees, listEmployees, updateEmployee } from '../database/employeeRepository';
import type { Env } from '../env';
import { ApiError, json, readJson } from '../middleware/http';
import { resolveOffice } from '../realtime/roomRegistry';
import { requireAdmin, requireSession } from '../services/auth';
import { displayName, employeePassword, username } from '../services/identityValidation';

const organizationField = z
  .string()
  .trim()
  .max(80)
  .regex(/^[^\p{Cc}]*$/u)
  .nullable()
  .transform((value) => value || null);
const fields = z.strictObject({
  username,
  displayName,
  department: organizationField,
  jobTitle: organizationField,
  role: z.enum(EMPLOYEE_ROLES),
  status: z.enum(EMPLOYEE_STATUSES),
  avatarPresetId: z.string().refine((id) => AVATAR_PRESETS.some((preset) => preset.id === id)),
  clothingColorId: z.string().refine((id) => CLOTHING_COLORS.some((color) => color.id === id)),
});
const revision = z.number().int().min(0);
const createInput = fields.extend({
  role: fields.shape.role.default('employee'),
  status: fields.shape.status.default('active'),
  department: organizationField.default(null),
  jobTitle: organizationField.default(null),
  avatarPresetId: fields.shape.avatarPresetId.default(AVATAR_PRESETS[0].id),
  clothingColorId: fields.shape.clothingColorId.default(CLOTHING_COLORS[0].id),
  password: employeePassword,
});
const updateInput = fields
  .partial()
  .extend({ revision })
  .refine((input) => Object.keys(input).length > 1);
const resetInput = z.strictObject({ revision, password: employeePassword });
const queryInput = z.strictObject({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
  q: z.string().trim().max(100).optional(),
  status: z.enum(EMPLOYEE_STATUSES).optional(),
  role: z.enum(EMPLOYEE_ROLES).optional(),
  department: z.string().trim().min(1).max(80).optional(),
});

async function administrator(request: Request, env: Env) {
  const session = await requireSession(request, env.DB);
  requireAdmin(session.user);
  return session;
}

export async function giftDirectory(request: Request, env: Env): Promise<Response> {
  const { user } = await requireSession(request, env.DB);
  if (!hasPermission(user, 'gift.send')) throw new ApiError(403, 'FORBIDDEN', 'Gift directory is for employees.');
  const rows = await env.DB.prepare(
    "SELECT id, display_name AS displayName FROM employee_accounts WHERE status = 'active' AND id <> ? ORDER BY display_name, id LIMIT 100",
  )
    .bind(user.id)
    .all<{ id: string; displayName: string }>();
  return new Response(JSON.stringify({ recipients: rows.results }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  });
}

export async function employeeDirectory(request: Request, env: Env): Promise<Response> {
  await administrator(request, env);
  const { searchParams } = new URL(request.url);
  if (!searchParams.size) return json({ employees: await listEmployees(env.DB) });
  return json(await findEmployees(env.DB, queryInput.parse(Object.fromEntries(searchParams))));
}

export async function createEmployee(request: Request, env: Env): Promise<Response> {
  const session = await administrator(request, env);
  const { password, ...employee } = createInput.parse(await readJson(request));
  const hash = await resolveOffice(env).hashEmployeePassword(password);
  const result = await addEmployee(env.DB, session, employee, hash);
  return json({ employee: result.employee }, 201);
}

export async function changeEmployee(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  id: string,
  reset: boolean,
): Promise<Response> {
  const session = await administrator(request, env);
  const body = await readJson(request);
  const { revision, ...details } = (reset ? resetInput : updateInput).parse(body);
  const result =
    'password' in details
      ? await updateEmployee(
          env.DB,
          session,
          id,
          revision,
          {},
          await resolveOffice(env).hashEmployeePassword(details.password),
        )
      : await updateEmployee(env.DB, session, id, revision, details);
  if (result.revoked.length) {
    const room = resolveOffice(env);
    try {
      await room.revokeRoomSessions(result.revoked);
    } catch {
      ctx.waitUntil(
        resolveOffice(env)
          .revokeRoomSessions(result.revoked)
          .catch(() => console.error('Unable to close revoked employee connections')),
      );
    }
  }
  return json({ employee: result.employee });
}

export function decodeEmployeeId(value: string): string {
  try {
    return z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-z0-9:_-]+$/i)
      .parse(decodeURIComponent(value));
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST', 'The employee identifier is invalid.');
  }
}
