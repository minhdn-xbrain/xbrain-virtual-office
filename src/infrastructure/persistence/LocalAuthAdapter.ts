import type { SessionUser } from '../../kernel/types/identity';
import type { AuthAdapter, LocalDevEmployeeAccount } from '../../kernel/ports/AuthPort';
import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';
import { EMPLOYEE_SESSION_KEY, GUEST_SESSION_KEY, isRecord, readSchemaRecord, withBrandStorageKeys } from './storageSchema';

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

function parseDevAccounts(raw: string | undefined): LocalDevEmployeeAccount[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const accounts = parsed.filter((entry): entry is LocalDevEmployeeAccount => {
      if (!entry || typeof entry !== 'object') return false;
      const account = entry as Partial<LocalDevEmployeeAccount>;
      return Boolean(
        typeof account.id === 'string' &&
        typeof account.username === 'string' &&
        typeof account.password === 'string' &&
        typeof account.displayName === 'string' &&
        Array.isArray(account.roles) &&
        account.roles.every((role) => role === 'employee' || role === 'admin'),
      );
    });
    return accounts.length > 0 ? accounts : null;
  } catch {
    return null;
  }
}

function configuredAccounts(): readonly LocalDevEmployeeAccount[] {
  const override = parseDevAccounts(import.meta.env?.VITE_DEV_ACCOUNTS_JSON);
  if (override) return override;
  // Never ship the seeded development credentials in a production Vite bundle.
  return import.meta.env?.DEV === false ? [] : SEEDED_LOCAL_ACCOUNTS;
}

function toSessionUser(
  account: LocalDevEmployeeAccount,
  avatarPresetId: string,
  clothingColorId: string,
): SessionUser {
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
  const user = readSchemaRecord(raw)?.user;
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
    createdAt: user.createdAt,
  };

  if (user.accountType === 'guest' && user.id.startsWith('guest:')) {
    return { ...profile, accountType: 'guest', roles: ['guest'] };
  }
  if (user.accountType === 'employee' && typeof user.username === 'string') {
    const account = accounts.find((entry) => entry.id === user.id);
    if (account) {
      return { ...profile, username: user.username, accountType: 'employee', roles: [...account.roles] };
    }
  }
  return null;
}

function makeEphemeralId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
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
    this.sessionStorage?.setItem(GUEST_SESSION_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, user }));
    return { ok: true, user };
  }

  async authenticateEmployee(
    username: string,
    password: string,
    avatarPresetId: string,
    clothingColorId: string,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }> {
    const normalizedUsername = username.trim().toLowerCase();
    const account = this.accounts.find(
      (candidate) => candidate.username.toLowerCase() === normalizedUsername && candidate.password === password,
    );
    if (!account) {
      return { ok: false, errorVi: 'Tên đăng nhập hoặc mật khẩu chưa chính xác.' };
    }
    const user = toSessionUser(account, avatarPresetId || account.avatarPresetId, clothingColorId || account.clothingColorId);
    this.sessionStorage?.removeItem(GUEST_SESSION_KEY);
    this.localStorage?.setItem(EMPLOYEE_SESSION_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, user }));
    return { ok: true, user };
  }

  async getCurrentSession(): Promise<SessionUser | null> {
    const guest = parseSession(this.sessionStorage?.getItem(GUEST_SESSION_KEY) ?? null, this.accounts);
    if (guest?.accountType === 'guest') return guest;
    const employee = parseSession(this.localStorage?.getItem(EMPLOYEE_SESSION_KEY) ?? null, this.accounts);
    return employee?.accountType === 'employee' ? employee : null;
  }

  async logout(): Promise<void> {
    this.localStorage?.removeItem(EMPLOYEE_SESSION_KEY);
    this.sessionStorage?.removeItem(GUEST_SESSION_KEY);
  }

  async listEmployees(): Promise<SessionUser[]> {
    return this.accounts.map((account) => toSessionUser(
      account,
      account.avatarPresetId,
      account.clothingColorId,
    ));
  }
}

