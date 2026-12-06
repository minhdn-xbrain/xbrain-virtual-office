import type { SessionUser } from './identity';

export const EMPLOYEE_STATUSES = ['active', 'suspended', 'deactivated'] as const;
export const EMPLOYEE_ROLES = ['employee', 'admin'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
export type EmployeeRole = (typeof EMPLOYEE_ROLES)[number];

export interface EmployeeAccount extends SessionUser {
  accountType: 'employee';
  username: string;
  department: string | null;
  jobTitle: string | null;
  status: EmployeeStatus;
  revision: number;
}

export interface EmployeeFields {
  username: string;
  displayName: string;
  department: string | null;
  jobTitle: string | null;
  role: EmployeeRole;
  status: EmployeeStatus;
  avatarPresetId: string;
  clothingColorId: string;
}

export interface EmployeeQuery {
  page: number;
  pageSize?: number;
  q?: string;
  status?: EmployeeStatus;
  role?: EmployeeRole;
  department?: string;
}

export interface EmployeePage {
  employees: EmployeeAccount[];
  departments: string[];
  total: number;
  page: number;
  pageSize: number;
}
