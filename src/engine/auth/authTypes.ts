/**
 * Pure identity, authorization, and ownership domain contracts.
 * Keep this module framework- and browser-independent.
 */
export type AccountType = 'guest' | 'employee';
export type RoleId =
  | 'guest'
  | 'employee'
  | 'admin'
  | 'moderator'
  | 'event_manager'
  | 'hr_manager'
  | (string & {});

export type PermissionId =
  | 'world.move'
  | 'world.sit'
  | 'world.interact.basic'
  | 'chat.public'
  | 'chat.meeting'
  | 'emote.use'
  | 'npc.view'
  | 'minigame.play'
  | 'economy.earn'
  | 'shop.purchase'
  | 'inventory.manage'
  | 'desk.claim'
  | 'desk.edit.own'
  | 'pet.manage'
  | 'gift.send'
  | 'quest.claim'
  | 'admin.console.access'
  | 'admin.office.configure'
  | 'admin.announcement.broadcast'
  | 'admin.event.trigger'
  | 'admin.roles.view'
  | (string & {});

export interface SessionUser {
  id: string;
  username?: string;
  displayName: string;
  accountType: AccountType;
  roles: RoleId[];
  avatarPresetId: string;
  clothingColorId: string;
  createdAt: number;
}

export interface OwnershipContext {
  resourceType: 'desk' | 'item';
  ownerId: string | null;
}

export interface PermissionEvaluator {
  getEffectivePermissions(user: SessionUser | null): ReadonlySet<PermissionId>;
  hasPermission(user: SessionUser | null, permission: PermissionId): boolean;
  canAccessChatChannel(user: SessionUser | null, channel: 'proximity' | 'meeting:A03'): boolean;
  canPerformWorldAction(user: SessionUser | null, actionId: string, ownership?: OwnershipContext): boolean;
}

export interface OwnershipPolicyHook {
  canEditDesk(user: SessionUser | null, ownerId: string | null): boolean;
  canEditOwnedResource(user: SessionUser | null, ownership: OwnershipContext): boolean;
}

