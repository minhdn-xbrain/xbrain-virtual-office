import { z } from 'zod';
import { EMPLOYEE_STATUSES } from '../../../kernel/types/employee';
import type { AuthAdapter, EmployeeManagementService } from '../../../kernel/ports/AuthPort';
import type { AvatarCustomization } from '../../../kernel/types/identity';
import { CLOUDFLARE_REST_ENDPOINTS as api, employeePath } from '../../persistence/CloudflareAdapterContract';
import { cloudApi, CloudflareApiError, invalidResponse, sessionUserSchema } from '../api';

const appearanceSchema = z.strictObject({
  avatarPresetId: z.string(),
  clothingColorId: z.string(),
  hasGlasses: z.boolean(),
  hasHeadphones: z.boolean(),
});

const employeeSchema = z.intersection(
  sessionUserSchema,
  z.object({
    accountType: z.literal('employee'),
    username: z.string(),
    department: z.string().nullable(),
    jobTitle: z.string().nullable(),
    status: z.enum(EMPLOYEE_STATUSES),
    revision: z.number().int().nonnegative(),
  }),
);
const employeePageSchema = z.object({
  employees: z.array(employeeSchema),
  departments: z.array(z.string()),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

function validated<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload);
  if (!result.success) throw invalidResponse();
  return result.data;
}

function responseFailureCause(cause: unknown): string | undefined {
  if (cause instanceof DOMException && cause.name === 'TimeoutError') return 'timeout';
  if (cause instanceof DOMException && cause.name === 'AbortError') return 'abort';
  if (cause instanceof SyntaxError) return 'syntax-error';
  if (cause instanceof TypeError) return 'type-error';
  return cause === undefined ? undefined : 'other';
}

export class CloudflareAuthAdapter implements AuthAdapter {
  createGuestSession(displayName: string, avatarPresetId: string, clothingColorId: string) {
    return this.signIn(api.guest, { displayName: displayName.trim().slice(0, 24), avatarPresetId, clothingColorId });
  }

  authenticateEmployee(
    username: string,
    password: string,
    avatarPresetId?: string,
    clothingColorId?: string,
    rememberMe?: boolean,
  ) {
    return this.signIn(api.login, { username, password, avatarPresetId, clothingColorId, rememberMe });
  }

  private async signIn(path: string, body: Record<string, string | boolean | undefined>) {
    try {
      const result = sessionUserSchema.safeParse((await cloudApi(path, 'POST', body)).user);
      if (!result.success) throw invalidResponse();
      return { ok: true, user: result.data } as const;
    } catch (error) {
      if (!(error instanceof CloudflareApiError)) throw error;
      const localized: Record<string, string> = {
        INVALID_CREDENTIALS: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.',
        GUEST_ACCESS_DISABLED: 'Quyền truy cập Khách hiện đang tạm tắt.',
        AUTH_RATE_LIMIT: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi một phút.',
      };
      return { ok: false, errorVi: localized[error.code] ?? error.message } as const;
    }
  }

  async getCurrentSession() {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const { user } = await cloudApi(api.session);
        return validated(sessionUserSchema.nullable(), user);
      } catch (error) {
        if (!(error instanceof CloudflareApiError)) throw error;
        if (error.status === 401) return null;
        const { readFailure, status } = error;
        console.warn('Office session read failed', {
          attempt,
          phase: readFailure?.phase ?? (error.code === 'INVALID_RESPONSE' ? 'schema' : 'http'),
          responseStatus:
            readFailure?.responseStatus ?? (error.code === 'INVALID_RESPONSE' ? undefined : status || undefined),
          elapsedMs: readFailure ? Math.round(readFailure.elapsedMs) : undefined,
          cause: responseFailureCause(error.cause),
        });
        if (attempt === 1 && status === 0) continue;
        throw error;
      }
    }
  }

  async saveSessionAppearance(appearance: Partial<AvatarCustomization>) {
    return validated(appearanceSchema, (await cloudApi(api.sessionAppearance, 'PATCH', appearance)).appearance);
  }

  async logout(): Promise<void> {
    if ((await cloudApi(api.logout, 'POST')).ok !== true) throw invalidResponse();
  }

  readonly employeeManagement: EmployeeManagementService = {
    async list(query) {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') search.set(key, String(value));
      }
      return validated(employeePageSchema, await cloudApi(`${api.employees}?${search}`));
    },
    async create(fields) {
      return validated(employeeSchema, (await cloudApi(api.employees, 'POST', fields)).employee);
    },
    async update(id, fields) {
      return validated(employeeSchema, (await cloudApi(employeePath(id), 'PATCH', fields)).employee);
    },
    async resetPassword(id, revision, password) {
      return validated(
        employeeSchema,
        (await cloudApi(`${employeePath(id)}/reset-password`, 'POST', { revision, password })).employee,
      );
    },
  };

  async listGiftRecipients() {
    return validated(
      z.array(z.strictObject({ id: z.string(), displayName: z.string() })),
      (await cloudApi(api.giftDirectory)).recipients,
    );
  }

  async listEmployees() {
    const result = z.array(sessionUserSchema).safeParse((await cloudApi(api.employees)).employees);
    if (!result.success) throw invalidResponse();
    return result.data;
  }
}
