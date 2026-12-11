import { z } from 'zod';
import { isRecord } from '../persistence/storageSchema';

export class CloudflareApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export const sessionUserSchema = z
  .object({
    id: z.string(),
    username: z.string().optional(),
    displayName: z.string(),
    accountType: z.enum(['guest', 'employee']),
    roles: z.array(z.enum(['guest', 'employee', 'admin'])),
    avatarPresetId: z.string(),
    clothingColorId: z.string(),
    hasGlasses: z.boolean().optional(),
    hasHeadphones: z.boolean().optional(),
    createdAt: z.number(),
  })
  .refine(({ accountType, roles }) =>
    accountType === 'guest'
      ? roles.length === 1 && roles[0] === 'guest'
      : roles.includes('employee') && !roles.includes('guest'),
  );

export const invalidResponse = (cause?: unknown) =>
  new CloudflareApiError(502, 'INVALID_RESPONSE', 'Phản hồi máy chủ không hợp lệ.', { cause });

export async function cloudApi(path: string, method = 'GET', body?: unknown): Promise<Record<string, unknown>> {
  let response: Response;
  let responseBody: string;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    responseBody = await response.text();
  } catch (cause) {
    throw new CloudflareApiError(0, 'NETWORK_ERROR', 'Không thể kết nối máy chủ văn phòng. Vui lòng thử lại.', {
      cause,
    });
  }
  let value: unknown;
  try {
    value = JSON.parse(responseBody);
  } catch (cause) {
    throw invalidResponse(cause);
  }
  if (!isRecord(value)) throw invalidResponse();
  if (!response.ok) {
    const error = value.error;
    if (!isRecord(error) || typeof error.code !== 'string' || typeof error.message !== 'string')
      throw invalidResponse();
    throw new CloudflareApiError(response.status, error.code, error.message);
  }
  return value;
}
