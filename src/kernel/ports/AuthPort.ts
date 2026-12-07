import type { EmployeeId } from '../types/actor';
import type { EmployeeAccount, EmployeeFields, EmployeePage, EmployeeQuery } from '../types/employee';
import type { AvatarCustomization, SessionUser } from '../types/identity';

export const EMPLOYEE_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Authentication abstraction for local and hosted session providers.
 * Cloudflare Workers and D1 can implement this contract independently of stores and UI.
 */
export interface AuthSessionService {
  createGuestSession(
    displayName: string,
    avatarPresetId: string,
    clothingColorId: string,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }>;
  authenticateEmployee(
    username: string,
    password: string,
    avatarPresetId?: string,
    clothingColorId?: string,
    rememberMe?: boolean,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }>;
  getCurrentSession(actorId?: EmployeeId): Promise<SessionUser | null>;
  saveSessionAppearance(appearance: Partial<AvatarCustomization>): Promise<AvatarCustomization>;
  logout(actorId?: EmployeeId): Promise<void>;
}

export interface EmployeeDirectoryService {
  listEmployees(actorId?: EmployeeId): Promise<SessionUser[]>;
  listGiftRecipients?(): Promise<{ id: string; displayName: string }[]>;
}

export interface EmployeeManagementService {
  list(query: EmployeeQuery): Promise<EmployeePage>;
  create(fields: EmployeeFields & { password: string }): Promise<EmployeeAccount>;
  update(id: EmployeeId, fields: Partial<EmployeeFields> & { revision: number }): Promise<EmployeeAccount>;
  resetPassword(id: EmployeeId, revision: number, password: string): Promise<EmployeeAccount>;
}

export interface AuthAdapter extends AuthSessionService, EmployeeDirectoryService {
  readonly employeeManagement?: EmployeeManagementService;
}

export interface LocalDevEmployeeAccount {
  id: string;
  username: string;
  password: string;
  displayName: string;
  roles: Array<'employee' | 'admin'>;
  avatarPresetId: string;
  clothingColorId: string;
  createdAt: number;
}
