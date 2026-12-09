import { create } from 'zustand';
import {
  getObjectDefinitionById,
  getObjectDefinitionByItemId,
  normalizeQuarterTurns,
  snapPositionForSurface,
  snapPositionToGrid,
  supportsWallPlacement,
  wallNormalToQuarterTurns,
  type PlacementSurfaceKind,
  type QuarterTurns,
  type SurfaceNormal,
  type WorldObject,
} from '../../../shared/world/objects';
import { evaluateObjectPermission } from '../../../shared/world/permissions';
import { validateWorldObjectPlacement, type PlacementValidationResult } from '../../../shared/world/placement';
import { DEFAULT_OFFICE_ZONE_DEFINITION, DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../../shared/world/zone';
import type { ZoneWallSurface } from '../../kernel/types/zone';
import { audioManager } from '../engine/audioManager';
import { playerRuntime } from '../engine/playerRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldProjection } from './useWorldProjection';
import { networkAdapter, worldBindings } from './worldBindings';

export type BuildModeTool = 'place' | 'select' | 'move';

export interface BuildPreviewPosition {
  x: number;
  y: number;
  z: number;
}

export interface EnterBuildModeOptions {
  quickPlacement?: boolean;
}

interface BuildModeState {
  active: boolean;
  quickPlacement: boolean;
  tool: BuildModeTool;
  selectedItemId: string | null;
  selectedObjectId: string | null;
  previewPosition: BuildPreviewPosition;
  previewSurface: PlacementSurfaceKind;
  previewWallSurfaceId: string | null;
  previewNormal: SurfaceNormal | null;
  rotationQuarterTurns: QuarterTurns;
  busy: boolean;
  lastErrorVi: string | null;

  enterBuildMode: (initialItemId?: string | null, options?: EnterBuildModeOptions) => boolean;
  exitBuildMode: () => void;
  toggleBuildMode: (initialItemId?: string | null, options?: EnterBuildModeOptions) => boolean;
  selectPlaceItem: (itemId: string | null) => void;
  selectPlacedObject: (objectId: string | null) => void;
  startMoveSelected: () => void;
  cancelMove: () => void;
  setPreviewPosition: (x: number, z: number, y?: number) => void;
  setWallPreview: (wallSurface: ZoneWallSurface, x: number, y: number, z: number) => void;
  nudgePreview: (dx: number, dz: number) => void;
  rotatePreview: (delta?: number) => void;
  clearError: () => void;

  placeCurrentObject: () => Promise<boolean>;
  moveSelectedObject: () => Promise<boolean>;
  rotateSelectedObject: (delta?: number) => Promise<boolean>;
  removeSelectedObject: () => Promise<boolean>;
}

const DEFAULT_PREVIEW_POS: BuildPreviewPosition = { x: 13.5, y: 0, z: 7.5 };

function pickInitialPreviewPosition(): BuildPreviewPosition {
  const px = playerRuntime.x;
  const pz = playerRuntime.z;
  let best = DEFAULT_PREVIEW_POS;
  let bestDist = Infinity;

  for (const region of DEFAULT_OFFICE_ZONE_DEFINITION.buildableRegions) {
    if (!region.allowObjects) continue;
    const clampedX = Math.max(region.minX + 0.5, Math.min(region.maxX - 0.5, px));
    const clampedZ = Math.max(region.minZ + 0.5, Math.min(region.maxZ - 0.5, pz));
    const snapped = snapPositionToGrid(
      { x: clampedX, y: 0, z: clampedZ },
      DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize,
    );
    const dist = Math.hypot(snapped.x - px, snapped.z - pz);
    if (dist < bestDist) {
      bestDist = dist;
      best = snapped;
    }
  }
  return best;
}

function nextAllowedQuarterTurns(current: QuarterTurns, allowed: readonly QuarterTurns[], delta: number): QuarterTurns {
  if (allowed.length <= 1) return allowed[0] ?? current;
  const step = delta >= 0 ? 1 : -1;
  for (let offset = 1; offset <= 4; offset++) {
    const candidate = normalizeQuarterTurns(current + step * offset);
    if (allowed.includes(candidate)) return candidate;
  }
  return current;
}

function mapWorldErrorVi(error?: string): string {
  switch (error) {
    case 'WORLD_FORBIDDEN':
      return 'Thao tác xây dựng này yêu cầu tài khoản nhân viên hoặc quyền sở hữu.';
    case 'UNSUPPORTED_SURFACE':
      return 'Vật thể này chỉ đặt được trên sàn, không hỗ trợ gắn tường.';
    case 'INVALID_WALL_SURFACE':
      return 'Hãy gắn vật thể lên mảng tường đặc cho phép (tránh cửa sổ, vách kính và cửa ra vào).';
    case 'INVALID_TRANSFORM':
      return 'Vị trí, góc xoay hoặc tỷ lệ vật thể không hợp lệ.';
    case 'OUT_OF_BOUNDS':
      return 'Vị trí nằm ngoài ranh giới văn phòng.';
    case 'PROTECTED_REGION':
      return 'Không thể đặt vật thể trên hành lang hoặc cửa ra vào được bảo vệ.';
    case 'OUTSIDE_BUILDABLE_REGION':
      return 'Hãy đặt vật thể bên trong các khu vực xây dựng được đánh dấu.';
    case 'OUT_OF_REACH':
      return 'Vị trí đặt quá xa nhân vật. Hãy di chuyển lại gần hơn.';
    case 'COLLISION_STATIC':
      return 'Vị trí bị vướng tường, bàn làm việc hoặc nội thất cố định.';
    case 'COLLISION_CHAIR':
      return 'Vị trí quá sát ghế ngồi. Hãy giữ khoảng trống xung quanh ghế.';
    case 'COLLISION_OBJECT':
      return 'Vị trí đã có vật thể khác chiếm chỗ.';
    case 'COLLISION_BLOCK':
      return 'Vị trí bị vướng khối voxel.';
    case 'ZONE_OBJECT_LIMIT':
      return 'Khu vực đã đạt giới hạn vật thể đặt.';
    case 'PLAYER_OBJECT_LIMIT':
      return 'Bạn đã đạt giới hạn số vật thể cá nhân trong khu vực này.';
    case 'ITEM_NOT_OWNED':
      return 'Bạn không còn vật phẩm khả dụng trong kho để đặt.';
    case 'REVISION_CONFLICT':
      return 'Vật thể vừa được cập nhật bởi thao tác khác. Hãy thử lại.';
    case 'OBJECT_UNAVAILABLE':
      return 'Vật thể không còn tồn tại trong khu vực.';
    case 'IDEMPOTENCY_CONFLICT':
      return 'Yêu cầu bị trùng mã thao tác.';
    default:
      return 'Không thể thực hiện thao tác xây dựng lúc này.';
  }
}

export function getSelectedWorldObject(objectId: string | null): WorldObject | undefined {
  if (!objectId) return undefined;
  return useWorldProjection.getState().replicatedWorld.objects.find((obj) => obj.id === objectId);
}

export function evaluateLiveBuildPlacement(state: {
  tool: BuildModeTool;
  selectedItemId: string | null;
  selectedObjectId: string | null;
  previewPosition: BuildPreviewPosition;
  previewSurface?: PlacementSurfaceKind;
  previewWallSurfaceId?: string | null;
  previewNormal?: SurfaceNormal | null;
  rotationQuarterTurns: QuarterTurns;
}): PlacementValidationResult | null {
  const actor = worldBindings?.identity.getSession(networkAdapter?.localPlayerId) ?? null;
  const replicated = useWorldProjection.getState().replicatedWorld;
  const blocks = Object.values(replicated.chunks).flatMap((c) => c.blocks);
  const surface = state.previewSurface ?? 'floor';

  if (state.tool === 'place') {
    if (!state.selectedItemId) return null;
    const def = getObjectDefinitionByItemId(state.selectedItemId);
    if (!def) return null;
    return validateWorldObjectPlacement({
      mode: 'place',
      actor,
      actorPosition: { x: playerRuntime.x, z: playerRuntime.z },
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      definition: def,
      position: state.previewPosition,
      rotationQuarterTurns: state.rotationQuarterTurns,
      scale: 1,
      placementSurface: surface,
      wallSurfaceId: surface === 'wall' ? (state.previewWallSurfaceId ?? undefined) : undefined,
      surfaceNormal: surface === 'wall' ? (state.previewNormal ?? undefined) : undefined,
      existingObjects: replicated.objects,
      existingBlocks: blocks,
      staticColliders: OFFICE_MAP_DATA.colliders,
      chairs: OFFICE_MAP_DATA.chairs,
      resolveDefinition: (id, version) => getObjectDefinitionById(id, undefined, version),
    });
  }

  if (state.tool === 'move' && state.selectedObjectId) {
    const obj = replicated.objects.find((o) => o.id === state.selectedObjectId);
    if (!obj) return null;
    const def = getObjectDefinitionById(obj.definitionId, undefined, obj.itemDefinitionVersion);
    if (!def) return null;
    return validateWorldObjectPlacement({
      mode: 'move',
      actor,
      actorPosition: { x: playerRuntime.x, z: playerRuntime.z },
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      definition: def,
      position: state.previewPosition,
      rotationQuarterTurns: state.rotationQuarterTurns,
      scale: obj.scale,
      placementSurface: surface,
      wallSurfaceId: surface === 'wall' ? (state.previewWallSurfaceId ?? undefined) : undefined,
      surfaceNormal: surface === 'wall' ? (state.previewNormal ?? undefined) : undefined,
      existingObjects: replicated.objects,
      existingBlocks: blocks,
      staticColliders: OFFICE_MAP_DATA.colliders,
      chairs: OFFICE_MAP_DATA.chairs,
      ignoreObjectId: obj.id,
      targetObject: obj,
      resolveDefinition: (id, version) => getObjectDefinitionById(id, undefined, version),
    });
  }

  return null;
}

export const useBuildModeStore = create<BuildModeState>((set, get) => ({
  active: false,
  quickPlacement: false,
  tool: 'place',
  selectedItemId: null,
  selectedObjectId: null,
  previewPosition: DEFAULT_PREVIEW_POS,
  previewSurface: 'floor',
  previewWallSurfaceId: null,
  previewNormal: null,
  rotationQuarterTurns: 0,
  busy: false,
  lastErrorVi: null,

  enterBuildMode: (initialItemId, options) => {
    const user = worldBindings?.identity.getSession(networkAdapter?.localPlayerId) ?? null;
    const perm = evaluateObjectPermission(user, 'place', { zone: DEFAULT_OFFICE_ZONE_DEFINITION });
    if (!perm.allowed) {
      worldBindings?.notify(perm.reasonVi ?? 'Chế độ xây dựng chỉ dành cho nhân viên.', 'warning');
      return false;
    }
    const nextItemId = initialItemId !== undefined ? initialItemId : get().selectedItemId;
    const isAdmin = Boolean(user?.roles.includes('admin'));
    const quickPlacement = options?.quickPlacement ?? !isAdmin;
    set({
      active: true,
      quickPlacement,
      tool: nextItemId ? 'place' : 'select',
      selectedItemId: nextItemId ?? null,
      selectedObjectId: null,
      previewPosition: pickInitialPreviewPosition(),
      previewSurface: 'floor',
      previewWallSurfaceId: null,
      previewNormal: null,
      rotationQuarterTurns: 0,
      lastErrorVi: null,
    });
    return true;
  },

  exitBuildMode: () => {
    set({
      active: false,
      quickPlacement: false,
      tool: 'place',
      selectedObjectId: null,
      previewSurface: 'floor',
      previewWallSurfaceId: null,
      previewNormal: null,
      busy: false,
      lastErrorVi: null,
    });
  },

  toggleBuildMode: (initialItemId, options) => {
    if (get().active) {
      get().exitBuildMode();
      return false;
    }
    return get().enterBuildMode(initialItemId, options);
  },

  selectPlaceItem: (itemId) => {
    const def = itemId ? getObjectDefinitionByItemId(itemId) : undefined;
    const cur = get();
    const keepWall = cur.previewSurface === 'wall' && supportsWallPlacement(def);
    set({
      tool: itemId ? 'place' : 'select',
      selectedItemId: itemId,
      selectedObjectId: null,
      previewSurface: keepWall ? 'wall' : 'floor',
      previewWallSurfaceId: keepWall ? cur.previewWallSurfaceId : null,
      previewNormal: keepWall ? cur.previewNormal : null,
      previewPosition: keepWall ? cur.previewPosition : { ...cur.previewPosition, y: 0 },
      rotationQuarterTurns:
        keepWall && cur.previewNormal
          ? wallNormalToQuarterTurns(cur.previewNormal)
          : def && !def.placement.allowedQuarterTurns.includes(cur.rotationQuarterTurns)
            ? (def.placement.allowedQuarterTurns[0] ?? 0)
            : cur.rotationQuarterTurns,
      lastErrorVi: null,
    });
  },

  selectPlacedObject: (objectId) => {
    if (!objectId) {
      set({
        selectedObjectId: null,
        tool: get().selectedItemId ? 'place' : 'select',
        previewSurface: 'floor',
        previewWallSurfaceId: null,
        previewNormal: null,
        lastErrorVi: null,
      });
      return;
    }
    const obj = getSelectedWorldObject(objectId);
    const isWall = obj?.placementSurface === 'wall';
    set({
      selectedObjectId: objectId,
      tool: 'select',
      previewPosition: obj ? { x: obj.x, y: obj.y, z: obj.z } : get().previewPosition,
      previewSurface: isWall ? 'wall' : 'floor',
      previewWallSurfaceId: isWall ? (obj?.wallSurfaceId ?? null) : null,
      previewNormal: isWall ? (obj?.surfaceNormal ?? null) : null,
      rotationQuarterTurns: obj ? obj.rotationQuarterTurns : get().rotationQuarterTurns,
      lastErrorVi: null,
    });
  },

  startMoveSelected: () => {
    const obj = getSelectedWorldObject(get().selectedObjectId);
    if (!obj) return;
    const isWall = obj.placementSurface === 'wall';
    set({
      tool: 'move',
      previewPosition: { x: obj.x, y: obj.y, z: obj.z },
      previewSurface: isWall ? 'wall' : 'floor',
      previewWallSurfaceId: isWall ? (obj.wallSurfaceId ?? null) : null,
      previewNormal: isWall ? (obj.surfaceNormal ?? null) : null,
      rotationQuarterTurns: obj.rotationQuarterTurns,
      lastErrorVi: null,
    });
  },

  cancelMove: () => {
    const obj = getSelectedWorldObject(get().selectedObjectId);
    const isWall = obj?.placementSurface === 'wall';
    set({
      tool: obj ? 'select' : get().selectedItemId ? 'place' : 'select',
      previewPosition: obj ? { x: obj.x, y: obj.y, z: obj.z } : get().previewPosition,
      previewSurface: isWall ? 'wall' : 'floor',
      previewWallSurfaceId: isWall ? (obj?.wallSurfaceId ?? null) : null,
      previewNormal: isWall ? (obj?.surfaceNormal ?? null) : null,
      rotationQuarterTurns: obj ? obj.rotationQuarterTurns : get().rotationQuarterTurns,
      lastErrorVi: null,
    });
  },

  setPreviewPosition: (x, z, y = 0) => {
    const snapped = snapPositionToGrid({ x, y, z }, DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize);
    const cur = get();
    if (
      cur.previewSurface === 'floor' &&
      cur.previewPosition.x === snapped.x &&
      cur.previewPosition.y === snapped.y &&
      cur.previewPosition.z === snapped.z
    ) {
      return;
    }
    set({
      previewPosition: snapped,
      previewSurface: 'floor',
      previewWallSurfaceId: null,
      previewNormal: null,
      lastErrorVi: null,
    });
  },

  setWallPreview: (wallSurface, x, y, z) => {
    const clampedY = Math.max(wallSurface.minY, Math.min(wallSurface.maxY, y));
    const clampedPos =
      wallSurface.plane === 'z'
        ? {
            x: Math.max(wallSurface.minSpan, Math.min(wallSurface.maxSpan, x)),
            y: clampedY,
            z: wallSurface.planeCoord,
          }
        : {
            x: wallSurface.planeCoord,
            y: clampedY,
            z: Math.max(wallSurface.minSpan, Math.min(wallSurface.maxSpan, z)),
          };
    const snapped = snapPositionForSurface(
      clampedPos,
      'wall',
      wallSurface,
      DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize,
    );
    const turns = wallNormalToQuarterTurns(wallSurface.normal);
    const cur = get();
    if (
      cur.previewSurface === 'wall' &&
      cur.previewWallSurfaceId === wallSurface.id &&
      cur.previewPosition.x === snapped.x &&
      cur.previewPosition.y === snapped.y &&
      cur.previewPosition.z === snapped.z &&
      cur.rotationQuarterTurns === turns
    ) {
      return;
    }
    set({
      previewPosition: snapped,
      previewSurface: 'wall',
      previewWallSurfaceId: wallSurface.id,
      previewNormal: wallSurface.normal,
      rotationQuarterTurns: turns,
      lastErrorVi: null,
    });
  },

  nudgePreview: (dx, dz) => {
    const step = DEFAULT_OFFICE_ZONE_DEFINITION.rules.buildGridSize;
    const cur = get();
    const snapped = snapPositionToGrid(
      { x: cur.previewPosition.x + dx * step, y: 0, z: cur.previewPosition.z + dz * step },
      step,
    );
    set({
      previewPosition: snapped,
      previewSurface: 'floor',
      previewWallSurfaceId: null,
      previewNormal: null,
      lastErrorVi: null,
    });
  },

  rotatePreview: (delta = 1) => {
    const state = get();
    if (state.tool === 'select' && state.selectedObjectId) {
      void state.rotateSelectedObject(delta);
      return;
    }
    if (state.previewSurface === 'wall') {
      return;
    }
    const def =
      state.tool === 'place' && state.selectedItemId
        ? getObjectDefinitionByItemId(state.selectedItemId)
        : state.selectedObjectId
          ? (() => {
              const obj = getSelectedWorldObject(state.selectedObjectId);
              return obj ? getObjectDefinitionById(obj.definitionId, undefined, obj.itemDefinitionVersion) : undefined;
            })()
          : undefined;
    if (def && !def.placement.rotatable) return;
    const allowed = def?.placement.allowedQuarterTurns ?? ([0, 1, 2, 3] as const);
    const nextTurns = nextAllowedQuarterTurns(state.rotationQuarterTurns, allowed, delta);
    audioManager.playItemSwitch(true);
    set({
      rotationQuarterTurns: nextTurns,
      lastErrorVi: null,
    });
  },

  clearError: () => set({ lastErrorVi: null }),

  placeCurrentObject: async () => {
    const state = get();
    if (!state.active || state.busy || !state.selectedItemId) return false;
    const def = getObjectDefinitionByItemId(state.selectedItemId);
    if (!def) {
      set({ lastErrorVi: 'Vật phẩm này không hỗ trợ đặt trong thế giới.' });
      return false;
    }

    const previewCheck = evaluateLiveBuildPlacement(state);
    if (previewCheck && !previewCheck.ok) {
      set({ lastErrorVi: previewCheck.reasonVi });
      worldBindings?.notify(previewCheck.reasonVi, 'warning');
      return false;
    }

    set({ busy: true, lastErrorVi: null });
    try {
      const isWall = state.previewSurface === 'wall';
      const result = await networkAdapter.submitWorldAction?.({
        type: 'place-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        definitionId: def.id,
        itemId: def.itemId,
        position: state.previewPosition,
        rotationQuarterTurns: state.rotationQuarterTurns,
        scale: 1,
        ...(isWall
          ? {
              placementSurface: 'wall' as const,
              wallSurfaceId: state.previewWallSurfaceId ?? undefined,
              surfaceNormal: state.previewNormal ? ([...state.previewNormal] as [number, number, number]) : undefined,
            }
          : { placementSurface: 'floor' as const }),
      });

      if (!result?.ok) {
        const msg = mapWorldErrorVi(result?.error);
        set({ busy: false, lastErrorVi: msg });
        worldBindings?.notify(msg, 'warning');
        return false;
      }

      audioManager.playItemPlace();
      worldBindings?.notify(
        isWall ? `Đã gắn ${def.nameVi} lên tường.` : `Đã đặt ${def.nameVi} vào văn phòng.`,
        'success',
      );
      set({
        busy: false,
        selectedObjectId: result.objectId ?? null,
        tool: result.objectId ? 'select' : state.tool,
        lastErrorVi: null,
      });
      return true;
    } catch {
      const msg = 'Không thể đặt vật thể lúc này.';
      set({ busy: false, lastErrorVi: msg });
      worldBindings?.notify(msg, 'warning');
      return false;
    }
  },

  moveSelectedObject: async () => {
    const state = get();
    if (!state.active || state.busy || !state.selectedObjectId) return false;
    const obj = getSelectedWorldObject(state.selectedObjectId);
    if (!obj) {
      set({ selectedObjectId: null, tool: 'select' });
      return false;
    }

    const previewCheck = evaluateLiveBuildPlacement({ ...state, tool: 'move' });
    if (previewCheck && !previewCheck.ok) {
      set({ lastErrorVi: previewCheck.reasonVi });
      worldBindings?.notify(previewCheck.reasonVi, 'warning');
      return false;
    }

    set({ busy: true, lastErrorVi: null });
    try {
      const isWall = state.previewSurface === 'wall';
      const result = await networkAdapter.submitWorldAction?.({
        type: 'move-object',
        zoneInstanceId: obj.zoneInstanceId,
        objectId: obj.id,
        expectedRevision: obj.revision,
        position: state.previewPosition,
        rotationQuarterTurns: state.rotationQuarterTurns,
        placementSurface: isWall ? 'wall' : 'floor',
        ...(isWall
          ? {
              wallSurfaceId: state.previewWallSurfaceId ?? undefined,
              surfaceNormal: state.previewNormal ? ([...state.previewNormal] as [number, number, number]) : undefined,
            }
          : {}),
      });

      if (!result?.ok) {
        const msg = mapWorldErrorVi(result?.error);
        set({ busy: false, lastErrorVi: msg });
        worldBindings?.notify(msg, 'warning');
        return false;
      }

      audioManager.playItemPlace();
      worldBindings?.notify('Đã di chuyển vật thể.', 'success');
      set({ busy: false, tool: 'select', lastErrorVi: null });
      return true;
    } catch {
      const msg = 'Không thể di chuyển vật thể.';
      set({ busy: false, lastErrorVi: msg });
      worldBindings?.notify(msg, 'warning');
      return false;
    }
  },

  rotateSelectedObject: async (delta = 1) => {
    const state = get();
    if (!state.active || state.busy || !state.selectedObjectId) return false;
    const obj = getSelectedWorldObject(state.selectedObjectId);
    if (!obj) {
      set({ selectedObjectId: null, tool: 'select' });
      return false;
    }
    if (obj.placementSurface === 'wall') {
      return false;
    }
    const def = getObjectDefinitionById(obj.definitionId, undefined, obj.itemDefinitionVersion);
    if (def && !def.placement.rotatable) {
      return false;
    }
    const allowed = def?.placement.allowedQuarterTurns ?? ([0, 1, 2, 3] as const);
    const nextTurns = nextAllowedQuarterTurns(obj.rotationQuarterTurns, allowed, delta);
    if (nextTurns === obj.rotationQuarterTurns) return false;

    set({ busy: true, lastErrorVi: null });
    try {
      const result = await networkAdapter.submitWorldAction?.({
        type: 'rotate-object',
        zoneInstanceId: obj.zoneInstanceId,
        objectId: obj.id,
        expectedRevision: obj.revision,
        rotationQuarterTurns: nextTurns,
      });

      if (!result?.ok) {
        const msg = mapWorldErrorVi(result?.error);
        set({ busy: false, lastErrorVi: msg });
        worldBindings?.notify(msg, 'warning');
        return false;
      }

      audioManager.playItemSwitch(true);
      set({ busy: false, rotationQuarterTurns: nextTurns, lastErrorVi: null });
      return true;
    } catch {
      const msg = 'Không thể xoay vật thể.';
      set({ busy: false, lastErrorVi: msg });
      worldBindings?.notify(msg, 'warning');
      return false;
    }
  },

  removeSelectedObject: async () => {
    const state = get();
    if (!state.active || state.busy || !state.selectedObjectId) return false;
    const obj = getSelectedWorldObject(state.selectedObjectId);
    if (!obj) {
      set({ selectedObjectId: null, tool: 'select' });
      return false;
    }

    set({ busy: true, lastErrorVi: null });
    try {
      const result = await networkAdapter.submitWorldAction?.({
        type: 'remove-object',
        zoneInstanceId: obj.zoneInstanceId,
        objectId: obj.id,
        expectedRevision: obj.revision,
      });

      if (!result?.ok) {
        const msg = mapWorldErrorVi(result?.error);
        set({ busy: false, lastErrorVi: msg });
        worldBindings?.notify(msg, 'warning');
        return false;
      }

      audioManager.playItemPickup();
      worldBindings?.notify('Đã gỡ vật thể và hoàn trả vào kho.', 'success');
      set({
        busy: false,
        selectedObjectId: null,
        tool: state.selectedItemId ? 'place' : 'select',
        previewSurface: 'floor',
        previewWallSurfaceId: null,
        previewNormal: null,
        lastErrorVi: null,
      });
      return true;
    } catch {
      const msg = 'Không thể gỡ vật thể.';
      set({ busy: false, lastErrorVi: msg });
      worldBindings?.notify(msg, 'warning');
      return false;
    }
  },
}));
