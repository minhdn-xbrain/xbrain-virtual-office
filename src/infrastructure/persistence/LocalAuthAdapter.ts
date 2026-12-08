import type { AvatarCustomization, SessionUser } from '../../kernel/types/identity';
import { AVATAR_PRESETS, CLOTHING_COLORS, getAvatarPresetById } from '../../world/config/avatars';
import { EMPLOYEE_SESSION_TTL_MS, type AuthAdapter, type LocalDevEmployeeAccount } from '../../kernel/ports/AuthPort';
import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';
import {
  EMPLOYEE_SESSION_KEY,
  GUEST_SESSION_KEY,
  isRecord,
  readSchemaRecord,
  withBrandStorageKeys,
} from './storageSchema';

const SEEDED_LOCAL_ACCOUNTS: readonly LocalDevEmployeeAccount[] = [
  {
    id: 'employee-minh',
    username: 'minh',
    password: 'minh123',
    displayName: 'Minh Tuấn',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1_735_689_600_000,
  },
  {
    id: 'employee-linh',
    username: 'linh',
    password: 'linh123',
    displayName: 'Thảo Linh',
    roles: ['employee'],
    avatarPresetId: 'linh',
    clothingColorId: 'sand',
    createdAt: 1_735_689_600_000,
  },
  {
    id: 'employee-admin',
    username: 'admin',
    password: 'admin123',
    displayName: 'Quản trị viên',
    roles: ['employee', 'admin'],
    avatarPresetId: 'huy',
    clothingColorId: 'slate',
    createdAt: 1_735_689_600_000,
  },
];

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface LocalAuthAdapterOptions {
  localStorage?: StorageLike | null;
  sessionStorage?: StorageLike | null;
  accounts?: readonly LocalDevEmployeeAccount[];
}

function resolveBrowserStorage(
  kind: 'localStorage' | 'sessionStorage',
  provided: StorageLike | null | undefined,
): StorageLike | null {
  if (provided !== undefined) return provided;
  if (typeof window === 'undefined') return null;
  try {
    return window[kind];
  } catch {
    return null;
  }
}

function configuredAccounts(): readonly LocalDevEmployeeAccount[] {
  // Never ship the seeded development credentials in a production Vite bundle.
  return import.meta.env?.DEV === false ? [] : SEEDED_LOCAL_ACCOUNTS;
}

function toSessionUser(account: LocalDevEmployeeAccount, avatarPresetId: string, clothingColorId: string): SessionUser {
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    accountType: 'employee',
    roles: [...account.roles],
    avatarPresetId,
    clothingColorId,
    createdAt: account.createdAt,
  };
}

function parseSession(raw: string | null, accounts: readonly LocalDevEmployeeAccount[]): SessionUser | null {
  const record = readSchemaRecord(raw);
  const user = record?.user;
  if (
    !isRecord(user) ||
    typeof user.id !== 'string' ||
    typeof user.displayName !== 'string' ||
    !Array.isArray(user.roles) ||
    !user.roles.every((role) => typeof role === 'string') ||
    typeof user.avatarPresetId !== 'string' ||
    typeof user.clothingColorId !== 'string' ||
    typeof user.createdAt !== 'number' ||
    !Number.isFinite(user.createdAt)
  ) {
    return null;
  }

  const profile = {
    id: user.id,
    displayName: user.displayName,
    avatarPresetId: user.avatarPresetId,
    clothingColorId: user.clothingColorId,
    ...(typeof user.hasGlasses === 'boolean' && { hasGlasses: user.hasGlasses }),
    ...(typeof user.hasHeadphones === 'boolean' && { hasHeadphones: user.hasHeadphones }),
    createdAt: user.createdAt,
  };

  if (user.accountType === 'guest' && user.id.startsWith('guest:')) {
    return { ...profile, accountType: 'guest', roles: ['guest'] };
  }
  if (user.accountType === 'employee' && typeof user.username === 'string') {
    // Legacy local sessions had no issuance time. Require sign-in rather than extend an unknown lifetime.
    const expiresAt = record?.expiresAt;
    if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
    const account = accounts.find((entry) => entry.id === user.id);
    if (account) {
      return { ...profile, username: user.username, accountType: 'employee', roles: [...account.roles] };
    }
  }
  return null;
}

function makeEphemeralId(): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `guest:${random}`;
}

/**
 * Browser-local identity provider for development.
 * Cloudflare Workers and D1 can provide credential verification and session issuance.
 * The AuthAdapter interface keeps session callers independent of the transport.
 */
export class LocalAuthAdapter implements AuthAdapter {
  private readonly localStorage: StorageLike | null;
  private readonly sessionStorage: StorageLike | null;
  private readonly accounts: readonly LocalDevEmployeeAccount[];

  constructor(options: LocalAuthAdapterOptions = {}) {
    this.localStorage = withBrandStorageKeys(resolveBrowserStorage('localStorage', options.localStorage));
    this.sessionStorage = withBrandStorageKeys(resolveBrowserStorage('sessionStorage', options.sessionStorage));
    this.accounts = options.accounts ?? configuredAccounts();
  }

  async createGuestSession(
    displayName: string,
    avatarPresetId: string,
    clothingColorId: string,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }> {
    const cleanName = displayName.trim().slice(0, 24);
    if (!cleanName) return { ok: false, errorVi: 'Vui lòng nhập tên hiển thị trước khi vào văn phòng.' };
    const user: SessionUser = {
      id: makeEphemeralId(),
      displayName: cleanName,
      accountType: 'guest',
      roles: ['guest'],
      avatarPresetId,
      clothingColorId,
      createdAt: Date.now(),
    };
    this.localStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    this.sessionStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    this.sessionStorage?.setItem(GUEST_SESSION_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, user }));
    return { ok: true, user };
  }

  async authenticateEmployee(
    username: string,
    password: string,
    avatarPresetId?: string,
    clothingColorId?: string,
    rememberMe = true,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }> {
    const normalizedUsername = username.trim().toLowerCase();
    const account = this.accounts.find(
      (candidate) => candidate.username.toLowerCase() === normalizedUsername && candidate.password === password,
    );
    if (!account) {
      return { ok: false, errorVi: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' };
    }
    const user = toSessionUser(
      account,
      avatarPresetId || account.avatarPresetId,
      clothingColorId || account.clothingColorId,
    );
    this.sessionStorage?.removeItem(GUEST_SESSION_KEY);
    // Local development has no signed cookie; sessionStorage is its tab-scoped approximation.
    const storage = rememberMe ? this.localStorage : this.sessionStorage;
    const otherStorage = rememberMe ? this.sessionStorage : this.localStorage;
    otherStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    storage?.setItem(
      EMPLOYEE_SESSION_KEY,
      JSON.stringify({ schemaVersion: SCHEMA_VERSION, user, expiresAt: Date.now() + EMPLOYEE_SESSION_TTL_MS }),
    );
    return { ok: true, user };
  }

  async getCurrentSession(): Promise<SessionUser | null> {
    const guest = parseSession(this.sessionStorage?.getItem(GUEST_SESSION_KEY) ?? null, this.accounts);
    if (guest?.accountType === 'guest') return guest;
    const employee =
      parseSession(this.sessionStorage?.getItem(EMPLOYEE_SESSION_KEY) ?? null, this.accounts) ??
      parseSession(this.localStorage?.getItem(EMPLOYEE_SESSION_KEY) ?? null, this.accounts);
    return employee?.accountType === 'employee' ? employee : null;
  }

  async saveSessionAppearance(appearance: Partial<AvatarCustomization>): Promise<AvatarCustomization> {
    const { avatarPresetId, clothingColorId, hasGlasses, hasHeadphones } = appearance;
    if (
      (avatarPresetId !== undefined && !AVATAR_PRESETS.some((entry) => entry.id === avatarPresetId)) ||
      (clothingColorId !== undefined && !CLOTHING_COLORS.some((entry) => entry.id === clothingColorId)) ||
      (hasGlasses !== undefined && typeof hasGlasses !== 'boolean') ||
      (hasHeadphones !== undefined && typeof hasHeadphones !== 'boolean') ||
      [avatarPresetId, clothingColorId, hasGlasses, hasHeadphones].every((value) => value === undefined)
    )
      throw new Error('Invalid session appearance');
    for (const [storage, key] of [
      [this.sessionStorage, GUEST_SESSION_KEY],
      [this.sessionStorage, EMPLOYEE_SESSION_KEY],
      [this.localStorage, EMPLOYEE_SESSION_KEY],
    ] as const) {
      if (!storage) continue;
      const raw = storage.getItem(key);
      const record = readSchemaRecord(raw);
      const user = parseSession(raw, this.accounts);
      if (!record || !user) continue;
      const nextAvatar = avatarPresetId ?? user.avatarPresetId;
      const result = {
        avatarPresetId: nextAvatar,
        clothingColorId: clothingColorId ?? user.clothingColorId,
        hasGlasses: hasGlasses ?? user.hasGlasses ?? getAvatarPresetById(nextAvatar).hasGlasses,
        hasHeadphones: hasHeadphones ?? user.hasHeadphones ?? false,
      };
      const changedUser = {
        ...user,
        ...(avatarPresetId !== undefined && { avatarPresetId }),
        ...(clothingColorId !== undefined && { clothingColorId }),
        ...(hasGlasses !== undefined && { hasGlasses }),
        ...(hasHeadphones !== undefined && { hasHeadphones }),
      };
      storage.setItem(key, JSON.stringify({ ...record, user: changedUser }));
      return result;
    }
    throw new Error('Active session required');
  }

  async logout(): Promise<void> {
    this.localStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    this.sessionStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    this.sessionStorage?.removeItem(GUEST_SESSION_KEY);
  }

  async listEmployees(): Promise<SessionUser[]> {
    return this.accounts.map((account) => toSessionUser(account, account.avatarPresetId, account.clothingColorId));
  }
}
