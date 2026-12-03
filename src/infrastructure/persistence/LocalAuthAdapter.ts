import type { RoleId, SessionUser } from '../../kernel/types/identity';
import type { AuthAdapter, LocalDevEmployeeAccount } from '../../kernel/ports/AuthPort';

const EMPLOYEE_SESSION_KEY = 'xbrain.identity.employee-session.v1';
const GUEST_SESSION_KEY = 'xbrain.identity.guest-session.v1';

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
    roles: [...account.roles] as RoleId[],
    avatarPresetId,
    clothingColorId,
    createdAt: account.createdAt,
  };
}

function parseSession(raw: string | null, accounts: readonly LocalDevEmployeeAccount[]): SessionUser | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const user = parsed as Partial<SessionUser>;
    if (
      typeof user.id !== 'string' ||
      typeof user.displayName !== 'string' ||
      (user.accountType !== 'guest' && user.accountType !== 'employee') ||
      !Array.isArray(user.roles) ||
      typeof user.avatarPresetId !== 'string' ||
      typeof user.clothingColorId !== 'string' ||
      typeof user.createdAt !== 'number'
    ) {
      return null;
    }
    if (user.accountType === 'guest' && user.id.startsWith('guest:')) {
      return { ...user, roles: ['guest'] } as SessionUser;
    }
    if (user.accountType === 'employee' && typeof user.username === 'string') {
      const account = accounts.find((entry) => entry.id === user.id);
      if (!account) return null;
      return {
        ...user,
        roles: [...account.roles] as RoleId[],
      } as SessionUser;
    }
    return null;
  } catch {
    return null;
  }
}

function makeEphemeralId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `guest:${random}`;
}

/**
 * Browser-local identity provider for V1 testing.
 * V3.0 moves credential verification and session issuance to Cloudflare Workers + D1;
 * this adapter deliberately keeps the AuthAdapter surface independent of that transport.
 */
export class LocalAuthAdapter implements AuthAdapter {
  private readonly localStorage: StorageLike | null;
  private readonly sessionStorage: StorageLike | null;
  private readonly accounts: readonly LocalDevEmployeeAccount[];

  constructor(options: LocalAuthAdapterOptions = {}) {
    this.localStorage = resolveBrowserStorage('localStorage', options.localStorage);
    this.sessionStorage = resolveBrowserStorage('sessionStorage', options.sessionStorage);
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
    this.sessionStorage?.setItem(GUEST_SESSION_KEY, JSON.stringify(user));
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
    this.localStorage?.setItem(EMPLOYEE_SESSION_KEY, JSON.stringify(user));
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

