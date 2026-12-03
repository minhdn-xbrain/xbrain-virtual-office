import type { ActorContext, EmployeeId } from '../types/actor';
import type { PermissionId, SessionUser } from '../types/identity';

export interface IdentityPort {
  currentActor(): ActorContext | null;
  getSession(actorId: EmployeeId): SessionUser | null;
  hasPermission(actorId: EmployeeId, permission: PermissionId): boolean;
}
