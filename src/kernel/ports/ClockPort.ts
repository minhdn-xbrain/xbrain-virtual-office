import type { EmployeeId } from '../types/actor';

export interface ClockPort {
  now(actorId: EmployeeId): number;
}
