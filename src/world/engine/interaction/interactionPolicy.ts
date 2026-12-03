import type { OwnershipContext, PermissionEvaluator, PermissionId } from '../../../kernel/types/identity';
import type { DeskCandidate } from '../../../kernel/contracts/OfficeTransaction';
import type { InteractionActionId } from './interactionTypes';

interface InteractionPolicy {
  permissionEvaluator: PermissionEvaluator;
  getPermissionDeniedReason(permission: PermissionId): string;
  getWorldActionPermission(action: InteractionActionId, ownership?: OwnershipContext): PermissionId | null;
  getDeskDisplayLabelVi(deskId: string): string;
  isClaimableA02Desk(desk: DeskCandidate): boolean;
}

export let interactionPolicy: InteractionPolicy;

export function configureInteractionPolicy(policy: InteractionPolicy): void {
  interactionPolicy = policy;
}
