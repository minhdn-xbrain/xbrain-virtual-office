import type { EmployeeId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface CheckInState {
  employeeId: EmployeeId;
  lastDateKey: string;
  streak: number;
}

export interface CheckInRequest {
  actorId: EmployeeId;
  idempotencyKey: string;
}
