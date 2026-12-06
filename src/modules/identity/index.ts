import { lazy } from 'react';

export {
  getEffectivePermissions,
  hasPermission,
  canAccessChatChannel,
  getWorldActionPermission,
  canPerformWorldAction,
  getPermissionDeniedReason,
  getRoleDisplayLabel,
  canEditDesk,
  permissionEvaluator,
} from './domain/permissionPolicy';
export { createIdentityPort } from './services/identityPort';
export { connectIdentityNetwork, useIdentityStore, setIdentitySession } from './store/useIdentityStore';
export { connectOfficeAdminClient, useOfficeAdminStore } from './store/useOfficeAdminStore';
export { ProfilePopover } from './ui/ProfilePopover';

export const LazyAdminConsoleModal = lazy(() => import('./ui/AdminConsoleModal'));
