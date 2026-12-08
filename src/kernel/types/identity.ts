import type { EmployeeId, SystemRole } from './actor';
export type AccountType = 'guest' | 'employee';

export type RoleId = SystemRole;

export type PermissionId =
  | 'world.move'
  | 'world.sit'
  | 'world.interact.basic'
  | 'world.object.place'
  | 'world.object.edit.own'
  | 'world.object.remove.own'
  | 'world.object.manage.any'
  | 'world.block.edit'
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
  | 'admin.catalog.manage'
  | 'admin.gift.campaign'
  | 'admin.market.moderate'
  | 'admin.economy.manage'
  | 'admin.announcement.broadcast'
  | 'admin.event.trigger'
  | 'admin.roles.view'
  | 'admin.employees.manage'
  | (string & {});

export interface SessionUser {
  id: EmployeeId;
  username?: string;
  displayName: string;
  accountType: AccountType;
  roles: RoleId[];
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  createdAt: number;
}

export interface OwnershipContext {
  resourceType: 'desk' | 'item' | 'world-object';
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

export type HairStyle = 'short' | 'parted' | 'bob' | 'bun' | 'curly';

export interface AvatarPreset {
  id: string;
  nameVi: string;
  roleVi: string;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  pantsColor: string;
  shoeColor: string;
  hasGlasses: boolean;
  hasTie: boolean;
  defaultShirtId: string;
}

export interface ClothingColorOption {
  id: string;
  nameVi: string;
  primary: string;
  accent: string;
}

export type WorkingStatus = 'available' | 'focus' | 'meeting' | 'coffee';

export interface WorkingStatusDefinition {
  id: WorkingStatus;
  labelVi: string;
  color: string;
  bgTint: string;
}

export interface AvatarCustomization {
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
}
