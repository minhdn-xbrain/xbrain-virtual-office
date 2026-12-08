import type { SessionUser } from '../../src/kernel/types/identity';
import type { ZoneDefinition } from '../../src/kernel/types/zone';
import { hasPermission } from '../../src/modules/identity/domain/permissionPolicy';
import type { ObjectDefinition, WorldObject } from './objects';

export type WorldObjectPermissionAction = 'place' | 'move' | 'rotate' | 'remove' | 'edit' | 'interact' | 'use';

export interface ObjectPermissionContext {
  readonly zone: ZoneDefinition;
  readonly object?: Pick<WorldObject, 'ownerId' | 'protected'>;
  readonly definition?: Pick<ObjectDefinition, 'permissions' | 'placement'>;
}

export interface ObjectPermissionDecision {
  readonly allowed: boolean;
  readonly errorCode?: 'WORLD_FORBIDDEN' | 'OBJECT_PROTECTED';
  readonly reasonVi?: string;
}

export function isZoneAdmin(user: SessionUser | null): boolean {
  return Boolean(
    user &&
    user.accountType === 'employee' &&
    (hasPermission(user, 'admin.office.configure') || hasPermission(user, 'world.object.manage.any')),
  );
}

/**
 * Authoritative permission policy for placeable world objects and voxel building.
 * Shared identically between client UX feedback and server-side WorldCommandService.
 */
export function evaluateObjectPermission(
  user: SessionUser | null,
  action: WorldObjectPermissionAction,
  context: ObjectPermissionContext,
): ObjectPermissionDecision {
  const { zone, object, definition } = context;

  if (!user) {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Bạn cần đăng nhập để thực hiện thao tác này.',
    };
  }

  const admin = isZoneAdmin(user);

  if (action === 'interact' || action === 'use') {
    if (!hasPermission(user, 'world.interact.basic')) {
      return {
        allowed: false,
        errorCode: 'WORLD_FORBIDDEN',
        reasonVi: 'Bạn chưa có quyền tương tác với vật thể này.',
      };
    }
    if (definition?.permissions.interact === 'owner-or-admin' && object) {
      if (object.ownerId !== user.id && !(admin && zone.accessPolicy.adminBypassOwnership)) {
        return {
          allowed: false,
          errorCode: 'WORLD_FORBIDDEN',
          reasonVi: 'Chỉ chủ sở hữu mới có thể sử dụng vật thể này.',
        };
      }
    }
    return { allowed: true };
  }

  if (!zone.rules.allowBuilding) {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Khu vực này hiện không cho phép xây dựng.',
    };
  }

  if (zone.accessPolicy.buildRequiresEmployee && user.accountType !== 'employee') {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Chế độ xây dựng chỉ dành cho tài khoản Nhân viên.',
    };
  }

  if (action === 'place') {
    if (definition && !definition.placement.placeable) {
      return {
        allowed: false,
        errorCode: 'WORLD_FORBIDDEN',
        reasonVi: 'Vật phẩm này không thể đặt trong thế giới.',
      };
    }
    if (definition?.permissions.place === 'admin' && !admin) {
      return {
        allowed: false,
        errorCode: 'WORLD_FORBIDDEN',
        reasonVi: 'Vật thể này chỉ quản trị viên mới có thể đặt.',
      };
    }
    if (!hasPermission(user, 'world.object.place') && !admin) {
      return {
        allowed: false,
        errorCode: 'WORLD_FORBIDDEN',
        reasonVi: 'Bạn chưa có quyền đặt vật thể trong văn phòng.',
      };
    }
    return { allowed: true };
  }

  // Mutating existing objects: move, rotate, remove, edit
  if (object?.protected) {
    return {
      allowed: false,
      errorCode: 'OBJECT_PROTECTED',
      reasonVi: 'Vật thể hệ thống của văn phòng được bảo vệ, không thể chỉnh sửa hoặc gỡ bỏ.',
    };
  }

  if (action === 'move' && definition && !definition.placement.movable) {
    return { allowed: false, errorCode: 'WORLD_FORBIDDEN', reasonVi: 'Vật thể này không thể di chuyển.' };
  }
  if (action === 'rotate' && definition && !definition.placement.rotatable) {
    return { allowed: false, errorCode: 'WORLD_FORBIDDEN', reasonVi: 'Vật thể này không thể xoay.' };
  }
  if (action === 'remove' && definition && !definition.placement.removable) {
    return { allowed: false, errorCode: 'WORLD_FORBIDDEN', reasonVi: 'Vật thể này không thể gỡ bỏ.' };
  }

  const isOwner = Boolean(object && object.ownerId === user.id);
  const canAdminOverride = admin && zone.accessPolicy.adminBypassOwnership;

  if (action === 'remove') {
    if (definition?.permissions.remove === 'admin' && !admin) {
      return { allowed: false, errorCode: 'WORLD_FORBIDDEN', reasonVi: 'Chỉ quản trị viên mới có thể gỡ vật thể này.' };
    }
    if ((isOwner && hasPermission(user, 'world.object.remove.own')) || canAdminOverride) {
      return { allowed: true };
    }
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Bạn chỉ có thể gỡ vật thể do mình đặt.',
    };
  }

  // move, rotate, edit
  if (definition?.permissions.modify === 'admin' && !admin) {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Chỉ quản trị viên mới có thể chỉnh sửa vật thể này.',
    };
  }
  if ((isOwner && hasPermission(user, 'world.object.edit.own')) || canAdminOverride) {
    return { allowed: true };
  }

  return {
    allowed: false,
    errorCode: 'WORLD_FORBIDDEN',
    reasonVi: 'Bạn chỉ có thể di chuyển hoặc xoay vật thể do mình đặt.',
  };
}

export function evaluateBlockPermission(user: SessionUser | null, zone: ZoneDefinition): ObjectPermissionDecision {
  if (!user || user.accountType !== 'employee') {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Thao tác khối voxel chỉ dành cho quản trị viên.',
    };
  }
  if (!zone.rules.allowVoxelBlocks) {
    return { allowed: false, errorCode: 'WORLD_FORBIDDEN', reasonVi: 'Khu vực này không bật chỉnh sửa khối voxel.' };
  }
  if (!hasPermission(user, 'admin.office.configure') && !hasPermission(user, 'world.block.edit')) {
    return {
      allowed: false,
      errorCode: 'WORLD_FORBIDDEN',
      reasonVi: 'Chỉ quản trị viên mới có thể đặt/chỉnh sửa khối voxel.',
    };
  }
  return { allowed: true };
}
