import type { EmployeeId, SystemRole } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface PayrollCycle {
  period: string;
  employeeId: EmployeeId;
  baseSalaryOc: number;
  attendanceMultiplier: number;
}

export interface AdminCoinAdjustment {
  actorId: EmployeeId;
  role: SystemRole;
  employeeId: EmployeeId;
  amountOc: number;
  direction: 'grant' | 'deduct';
  reason: string;
  idempotencyKey: string;
}
