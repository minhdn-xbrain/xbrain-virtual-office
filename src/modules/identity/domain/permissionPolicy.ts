import type {
  OwnershipContext,
  OwnershipPolicyHook,
  PermissionId,
  PermissionEvaluator,
  RoleId,
  SessionUser,
} from '../../../kernel/types/identity';

const GUEST_PERMISSIONS: readonly PermissionId[] = [
  'world.move',
  'world.sit',
  'world.interact.basic',
  'chat.public',
  'emote.use',
  'npc.view',
  'minigame.play',
];

const EMPLOYEE_PERMISSIONS: readonly PermissionId[] = [
  'world.object.place',
  'world.object.edit.own',
  'world.object.remove.own',
  'chat.meeting',
  'economy.earn',
  'shop.purchase',
  'inventory.manage',
  'desk.claim',
  'desk.edit.own',
  'pet.manage',
  'gift.send',
  'quest.claim',
];

const ADMIN_PERMISSIONS: readonly PermissionId[] = [
  'world.object.manage.any',
  'world.block.edit',
  'admin.console.access',
  'admin.office.configure',
  'admin.catalog.manage',
  'admin.gift.campaign',
  'admin.market.moderate',
  'admin.economy.manage',
  'admin.announcement.broadcast',
  'admin.event.trigger',
  'admin.roles.view',
  'admin.employees.manage',
];

/** Central RBAC matrix: add future roles or permissions here, not in UI components. */
export const ROLE_PERMISSIONS: Readonly<Record<string, readonly PermissionId[]>> = {
  guest: GUEST_PERMISSIONS,
  employee: [...GUEST_PERMISSIONS, ...EMPLOYEE_PERMISSIONS],
  admin: ADMIN_PERMISSIONS,
  moderator: [],
  event_manager: [],
  hr_manager: [],
};

export function getEffectivePermissions(user: SessionUser | null): ReadonlySet<PermissionId> {
  if (!user) return new Set<PermissionId>();
  const roles = new Set<RoleId>(
    user.accountType === 'guest' ? ['guest'] : ['employee', ...user.roles.filter((role) => role !== 'guest')],
  );
  const permissions = new Set<PermissionId>();
  for (const role of roles) {
    for (const permission of ROLE_PERMISSIONS[role] ?? []) permissions.add(permission);
  }
  return permissions;
}

export function hasPermission(user: SessionUser | null, permission: PermissionId): boolean {
  return getEffectivePermissions(user).has(permission);
}

export function canAccessChatChannel(user: SessionUser | null, channel: 'proximity' | 'meeting:A03'): boolean {
  return hasPermission(user, channel === 'proximity' ? 'chat.public' : 'chat.meeting');
}

const ACTION_PERMISSIONS: Readonly<Record<string, PermissionId>> = {
  StandFromChair: 'world.sit',
  SitOnChair: 'world.sit',
  PlaceLaptop: 'world.interact.basic',
  PlaceCoffee: 'world.interact.basic',
  PickUpLaptop: 'world.interact.basic',
  PickUpCoffee: 'world.interact.basic',
  UseCoffeeMachine: 'world.interact.basic',
  InteractWithItem: 'world.interact.basic',
  OpenAnnouncementBoard: 'world.interact.basic',
  OpenMeetingProjector: 'world.interact.basic',
  OpenGomokuGame: 'minigame.play',
  OpenArcadeStation: 'minigame.play',
  CollectHiddenObject: 'quest.claim',
  SelectCharacter: 'npc.view',
  InspectDesk: 'npc.view',
  ApproachCharacter: 'world.move',
  GiftCharacter: 'gift.send',
  PetInteract: 'pet.manage',
};

/** Evaluates a world action by capability, including the desk ownership boundary. */
export function getWorldActionPermission(actionId: string, ownership?: OwnershipContext): PermissionId | null {
  if (actionId === 'OpenDeskEditor') {
    return ownership?.ownerId ? 'desk.edit.own' : 'desk.claim';
  }
  return ACTION_PERMISSIONS[actionId] ?? null;
}

export function canPerformWorldAction(
  user: SessionUser | null,
  actionId: string,
  ownership?: OwnershipContext,
): boolean {
  if (actionId === 'OpenDeskEditor') {
    if (!user || !ownership || ownership.resourceType !== 'desk') return false;
    if (ownership.ownerId === user.id) return canEditDesk(user, ownership.ownerId);
    return ownership.ownerId === null && hasPermission(user, 'desk.claim');
  }
  const permission = getWorldActionPermission(actionId, ownership);
  return permission ? hasPermission(user, permission) : false;
}

const DENIED_REASONS: Readonly<Record<string, string>> = {
  'world.move': 'Bạn chưa được cấp quyền di chuyển trong văn phòng.',
  'world.sit': 'Bạn chưa được cấp quyền sử dụng chỗ ngồi này.',
  'world.interact.basic': 'Bạn chưa được cấp quyền tương tác với chức năng này.',
  'world.object.place': 'Chế độ xây dựng và đặt vật thể chỉ dành cho tài khoản Nhân viên.',
  'world.object.edit.own': 'Bạn chỉ có thể di chuyển hoặc xoay vật thể do mình đặt.',
  'world.object.remove.own': 'Bạn chỉ có thể gỡ vật thể do mình đặt.',
  'world.object.manage.any': 'Chỉ quản trị viên mới có thể quản lý vật thể của người khác.',
  'world.block.edit': 'Chỉ quản trị viên mới có thể chỉnh sửa khối voxel kiến trúc.',
  'chat.public': 'Bạn chưa được cấp quyền trò chuyện khu vực.',
  'chat.meeting': 'Kênh họp A03 chỉ dành cho tài khoản Nhân viên.',
  'emote.use': 'Bạn chưa được cấp quyền sử dụng biểu cảm.',
  'npc.view': 'Bạn chưa được cấp quyền xem hồ sơ đồng nghiệp.',
  'minigame.play': 'Bạn chưa được cấp quyền tham gia trò chơi.',
  'economy.earn': 'Chế độ Khách không lưu điểm thưởng OC.',
  'shop.purchase': 'Tính năng Cửa hàng dành cho tài khoản Nhân viên.',
  'inventory.manage': 'Kho đồ cá nhân chỉ dành cho tài khoản Nhân viên.',
  'desk.claim': 'Bạn cần đăng nhập bằng tài khoản Nhân viên để nhận bàn làm việc.',
  'desk.edit.own': 'Bạn chỉ có thể chỉnh sửa bàn làm việc thuộc sở hữu của mình.',
  'pet.manage': 'Tính năng thú cưng dành cho tài khoản Nhân viên.',
  'gift.send': 'Bạn cần tài khoản Nhân viên để gửi quà và sử dụng OC.',
  'quest.claim': 'Nhận nhiệm vụ và vật phẩm thưởng OC cần tài khoản Nhân viên.',
  'admin.console.access': 'Chức năng này chỉ dành cho quản trị viên.',
  'admin.office.configure': 'Bạn không có quyền cấu hình văn phòng.',
  'admin.announcement.broadcast': 'Bạn không có quyền phát thông báo toàn văn phòng.',
  'admin.event.trigger': 'Bạn không có quyền điều khiển sự kiện văn phòng.',
  'admin.employees.manage': 'Bạn không có quyền quản lý tài khoản nhân viên.',
  'admin.roles.view': 'Bạn không có quyền xem danh sách nhân sự và quyền hạn.',
};

export function getPermissionDeniedReason(permission: PermissionId): string {
  return DENIED_REASONS[permission] ?? 'Bạn chưa được cấp quyền thực hiện thao tác này.';
}

export function getRoleDisplayLabel(user: SessionUser | null): string {
  if (!user) return 'Chưa đăng nhập';
  if (hasPermission(user, 'admin.console.access')) return 'Admin';
  if (hasPermission(user, 'shop.purchase')) return 'Nhân viên';
  return 'Khách';
}

export function canEditDesk(user: SessionUser | null, ownerId: string | null): boolean {
  return Boolean(user && ownerId === user.id && hasPermission(user, 'desk.edit.own'));
}

export function canEditOwnedResource(user: SessionUser | null, ownership: OwnershipContext): boolean {
  if (ownership.resourceType === 'desk') return canEditDesk(user, ownership.ownerId);
  return Boolean(user && ownership.ownerId === user.id && hasPermission(user, 'inventory.manage'));
}

export const ownershipPolicy: OwnershipPolicyHook = { canEditDesk, canEditOwnedResource };

export const permissionEvaluator: PermissionEvaluator = {
  getEffectivePermissions,
  hasPermission,
  canAccessChatChannel,
  canPerformWorldAction,
};
