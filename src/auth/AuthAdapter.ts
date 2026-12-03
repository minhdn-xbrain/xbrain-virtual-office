import type { SessionUser } from '../engine/auth/authTypes';

/**
 * Authentication abstraction. LocalAuthAdapter is the V1 local implementation;
 * V3.0 Cloudflare Workers + D1 can implement this contract without changing stores or UI.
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
    avatarPresetId: string,
    clothingColorId: string,
  ): Promise<{ ok: true; user: SessionUser } | { ok: false; errorVi: string }>;
  getCurrentSession(): Promise<SessionUser | null>;
  logout(): Promise<void>;
}

export interface EmployeeDirectoryService {
  listEmployees(): Promise<SessionUser[]>;
}

export interface AuthAdapter extends AuthSessionService, EmployeeDirectoryService {}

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
