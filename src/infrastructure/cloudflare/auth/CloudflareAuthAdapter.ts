import { z } from 'zod';
import type { AuthAdapter } from '../../../kernel/ports/AuthPort';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../persistence/CloudflareAdapterContract';
import { cloudApi, CloudflareApiError, invalidResponse, sessionUserSchema } from '../api';

export class CloudflareAuthAdapter implements AuthAdapter {
  createGuestSession(displayName: string, avatarPresetId: string, clothingColorId: string) {
    return this.signIn(api.guest, { displayName: displayName.trim().slice(0, 24), avatarPresetId, clothingColorId });
  }

  authenticateEmployee(username: string, password: string, avatarPresetId: string, clothingColorId: string) {
    return this.signIn(api.login, { username, password, avatarPresetId, clothingColorId });
  }

  private async signIn(path: string, body: Record<string, string>) {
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
    try {
      const { user } = await cloudApi(api.session);
      const result = sessionUserSchema.nullable().safeParse(user);
      if (!result.success) throw invalidResponse();
      return result.data;
    } catch (error) {
      if (error instanceof CloudflareApiError && error.status === 401) return null;
      throw error;
    }
  }

  async logout(): Promise<void> {
    if ((await cloudApi(api.logout, 'POST')).ok !== true) throw invalidResponse();
  }

  async listEmployees() {
    const result = z.array(sessionUserSchema).safeParse((await cloudApi(api.employees)).employees);
    if (!result.success) throw invalidResponse();
    return result.data;
  }
}
