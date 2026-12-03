import type { ClockPort } from '../ports/ClockPort';
import type { EconomyCommandEnvelope, EconomyCommandResult, OfficeWorldPatch, OfficeWorldState, PlayerProfileState } from '../ports/officeSave';
import type { EmployeeId } from '../types/actor';
import type { DeskLayout } from '../types/customization';
import type { PermissionId, SessionUser } from '../types/identity';
import type { IdentityPort } from './IdentityPort';

export type ToastTone = 'success' | 'info' | 'warning';
export type OfficeSound = 'playItemPickup' | 'playCoinEarned' | 'playItemPlace' | 'playWave'
  | 'playHiddenCollect' | 'playAchievementUnlock' | 'playGiftSent';

export interface OfficeClientPort {
  identity: IdentityPort;
  clock: ClockPort;
  session(actorId?: EmployeeId): SessionUser | null;
  profile(actorId?: EmployeeId): PlayerProfileState;
  world(actorId?: EmployeeId): OfficeWorldState;
  deskLayout(actorId: EmployeeId, deskId: string): DeskLayout | undefined;
  canEditDesk(actorId: EmployeeId, ownerId: EmployeeId | null): boolean;
  permissionDeniedReason(permission: PermissionId): string;
  submit(command: EconomyCommandEnvelope, actorId: EmployeeId): Promise<EconomyCommandResult>;
  updateWorld(actorId: EmployeeId, patch: OfficeWorldPatch): Promise<OfficeWorldState>;
  makeCommandKey(prefix: string, actorId: EmployeeId): string;
  notify(actorId: EmployeeId, textVi: string, tone?: ToastTone): void;
  play(actorId: EmployeeId, sound: OfficeSound): void;
  getItemName(actorId: EmployeeId, itemId: string): string | undefined;
}
