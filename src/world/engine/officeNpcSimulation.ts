import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { computeSafeStandPosition } from './interaction';
import { findZoneAtPosition, PLAYER_RADIUS, resolveMovementWithCollision } from './movement';
import { findWalkablePath, type GridPoint } from './navigation';
import type { WorkingStatus } from '../../kernel/types/identity';
import type { HeldItemType, NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';

interface NpcRoutineStop {
  zoneId: ZoneId;
  x: number;
  z: number;
  chairId?: string;
  workingStatus: WorkingStatus;
  actionLabelVi: string;
  heldItem: HeldItemType;
  dwellSeconds: number;
  linesVi: string[];
}

export interface OfficeNpcAgent {
  snapshot: NetworkPlayerSnapshot;
  stops: NpcRoutineStop[];
  stopIndex: number;
  state: 'dwelling' | 'walking';
  dwellTimer: number;
  chatTimer: number;
  lineCursor: number;
  path: GridPoint[];
  speed: number;
  routeFailures?: number;
  blockedFor?: number;
}

function getChairPose(
  chairId: string,
  fallbackX: number,
  fallbackZ: number,
  fallbackYaw: number,
): { x: number; z: number; yaw: number } {
  const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === chairId);
  if (!chair) {
    return { x: fallbackX, z: fallbackZ, yaw: fallbackYaw };
  }
  return { x: chair.x, z: chair.z, yaw: chair.facingYaw };
}

export function createInitialNpcAgents(): OfficeNpcAgent[] {
  const minhDesk = getChairPose('chair-p3-s-2', 1.125, -2.5625, Math.PI);
  const linhCafe = getChairPose('chair-cafe-1', -13.0, -1.125, 0);
  const linhDesk = getChairPose('chair-p4-s-3', 11.625, -2.5625, Math.PI);
  const huyMeeting = getChairPose('chair-meeting-south-3', -11.0, 8.625, Math.PI);
  const huyManager = getChairPose('chair-manager-exec', -11.25, -10.5, 0);

  const agents: OfficeNpcAgent[] = [
    {
      snapshot: {
        id: 'npc-minh',
        nickname: 'Minh',
        avatarPresetId: 'minh',
        clothingColorId: 'sky',
        x: minhDesk.x,
        y: 0,
        z: minhDesk.z,
        rotationY: minhDesk.yaw,
        sittingChairId: 'chair-p3-s-2',
        emote: null,
        heldItem: null,
        workingStatus: 'focus',
        hasGlasses: true,
        hasHeadphones: true,
        isNpc: true,
        isMoving: false,
        actionLabelVi: 'Đang tập trung lập trình',
        zoneId: 'A02',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A02',
          x: minhDesk.x,
          z: minhDesk.z,
          chairId: 'chair-p3-s-2',
          workingStatus: 'focus',
          actionLabelVi: 'Đang tập trung lập trình',
          heldItem: null,
          dwellSeconds: 18,
          linesVi: [
            'Mình vừa cập nhật xong bản dựng mới cho 50 bàn A02 rồi nhé!',
            'Khu làm việc A02 hôm nay rộng rãi và tập trung quá.',
          ],
        },
        {
          zoneId: 'A04',
          x: -9.5,
          z: -2.75,
          workingStatus: 'coffee',
          actionLabelVi: 'Đang pha cà phê ở Góc cà phê A04',
          heldItem: 'coffee',
          dwellSeconds: 11,
          linesVi: [
            'Làm một ly cà phê ở Góc cà phê A04 cho tỉnh táo nào!',
            'Cà phê ở quầy A04 hôm nay thơm quá.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 14,
      chatTimer: 7,
      lineCursor: 0,
      path: [],
      speed: 2.35,
    },
    {
      snapshot: {
        id: 'npc-linh',
        nickname: 'Linh',
        avatarPresetId: 'linh',
        clothingColorId: 'sage',
        x: linhCafe.x,
        y: 0,
        z: linhCafe.z,
        rotationY: linhCafe.yaw,
        sittingChairId: 'chair-cafe-1',
        emote: null,
        heldItem: 'coffee',
        workingStatus: 'coffee',
        hasGlasses: false,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        actionLabelVi: 'Đang nghỉ giải lao ở Góc cà phê A04',
        zoneId: 'A04',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A04',
          x: linhCafe.x,
          z: linhCafe.z,
          chairId: 'chair-cafe-1',
          workingStatus: 'coffee',
          actionLabelVi: 'Đang nghỉ giải lao ở Góc cà phê A04',
          heldItem: 'coffee',
          dwellSeconds: 15,
          linesVi: [
            'Mọi người uống cà phê chưa? Ghé Góc cà phê A04 chơi chút nhé!',
            'Ánh sáng hoàng hôn qua cửa kính văn phòng nhìn dịu mắt thật.',
          ],
        },
        {
          zoneId: 'A02',
          x: linhDesk.x,
          z: linhDesk.z,
          chairId: 'chair-p4-s-3',
          workingStatus: 'focus',
          actionLabelVi: 'Đang hoàn thiện thiết kế',
          heldItem: null,
          dwellSeconds: 19,
          linesVi: [
            'Mình đang tinh chỉnh bảng màu giao diện mới ở cụm bàn số 4.',
            'Đã gửi bản mẫu mới để cả nhóm góp ý rồi đó.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 16,
      chatTimer: 9,
      lineCursor: 0,
      path: [],
      speed: 2.25,
    },
    {
      snapshot: {
        id: 'npc-an',
        nickname: 'An',
        avatarPresetId: 'thao',
        clothingColorId: 'coral',
        x: 13.75,
        y: 0,
        z: 8.75,
        rotationY: -Math.PI * 0.72,
        sittingChairId: null,
        emote: null,
        heldItem: null,
        workingStatus: 'available',
        hasGlasses: false,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        actionLabelVi: 'Đang đón tiếp tại Lễ tân A01',
        zoneId: 'A01',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A01',
          x: 13.75,
          z: 8.75,
          workingStatus: 'available',
          actionLabelVi: 'Đang đón tiếp tại Lễ tân A01',
          heldItem: null,
          dwellSeconds: 16,
          linesVi: [
            'Chào mừng bạn đến văn phòng! Xem bảng thông báo A01 nhé.',
            'Chiều thứ Sáu có giao lưu Cờ Caro ở Khu giao lưu A06 đó!',
          ],
        },
        {
          zoneId: 'A06',
          x: 1.0,
          z: 7.25,
          workingStatus: 'available',
          actionLabelVi: 'Đang thư giãn tại Khu giao lưu A06',
          heldItem: null,
          dwellSeconds: 14,
          linesVi: [
            'Có ai muốn thử một ván Cờ Caro 9x9 không?',
            'Khu giao lưu A06 hôm nay thoải mái quá.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 18,
      chatTimer: 5,
      lineCursor: 0,
      path: [],
      speed: 2.2,
    },
    {
      snapshot: {
        id: 'npc-huy',
        nickname: 'Huy',
        avatarPresetId: 'huy',
        clothingColorId: 'slate',
        x: huyMeeting.x,
        y: 0,
        z: huyMeeting.z,
        rotationY: huyMeeting.yaw,
        sittingChairId: 'chair-meeting-south-3',
        emote: null,
        heldItem: null,
        workingStatus: 'meeting',
        hasGlasses: true,
        hasHeadphones: false,
        isNpc: true,
        isMoving: false,
        actionLabelVi: 'Đang họp tại Phòng họp A03',
        zoneId: 'A03',
        speechBubble: null,
      },
      stops: [
        {
          zoneId: 'A03',
          x: huyMeeting.x,
          z: huyMeeting.z,
          chairId: 'chair-meeting-south-3',
          workingStatus: 'meeting',
          actionLabelVi: 'Đang họp tại Phòng họp A03',
          heldItem: null,
          dwellSeconds: 22,
          linesVi: [
            'Chào mọi người trong phòng họp A03, mở máy chiếu xem ghi chú nhé!',
            'Kênh phòng họp A03 riêng tư nên cứ trao đổi thoải mái.',
          ],
        },
        {
          zoneId: 'A05',
          x: huyManager.x,
          z: huyManager.z,
          chairId: 'chair-manager-exec',
          workingStatus: 'focus',
          actionLabelVi: 'Đang tổng hợp kế hoạch tại Phòng quản lý A05',
          heldItem: 'laptop',
          dwellSeconds: 15,
          linesVi: [
            'Mình đang rà soát kế hoạch Sprint 14 ở Phòng quản lý A05.',
            'Lát nữa quay lại phòng họp A03 tổng kết nhé.',
          ],
        },
      ],
      stopIndex: 0,
      state: 'dwelling',
      dwellTimer: 22,
      chatTimer: 6,
      lineCursor: 0,
      path: [],
      speed: 2.15,
    },
  ];
  for (const { snapshot } of agents) snapshot.animation = snapshot.sittingChairId ? 'sit' : 'idle';
  return agents;
}

export function reserveNpcChairs(
  agents: OfficeNpcAgent[], occupiedChairs: Record<string, string>, map = OFFICE_MAP_DATA,
): void {
  for (const { snapshot } of agents) {
    const chairId = snapshot.sittingChairId;
    if (!chairId) continue;
    if (!occupiedChairs[chairId] || occupiedChairs[chairId] === snapshot.id) {
      occupiedChairs[chairId] = snapshot.id;
      continue;
    }
    const chair = map.chairs.find((entry) => entry.id === chairId);
    if (chair) Object.assign(snapshot, computeSafeStandPosition(chair, map));
    snapshot.sittingChairId = null;
    snapshot.animation = 'idle';
    snapshot.actionLabelVi = 'Đang chờ gần bàn';
  }
}

function retryRoute(npc: OfficeNpcAgent): void {
  npc.blockedFor = 0;
  npc.routeFailures = Math.min((npc.routeFailures ?? 0) + 1, 4);
  npc.dwellTimer = 2 ** npc.routeFailures;
  npc.snapshot.actionLabelVi = 'Đang chờ lối đi';
}

export function advanceOfficeNpcs(
  agents: OfficeNpcAgent[],
  occupiedChairs: Record<string, string>,
  dt: number,
  now: number,
  dialogue?: (npc: OfficeNpcAgent, text: string, now: number) => void,
  map = OFFICE_MAP_DATA,
): { stateChanged: boolean; occupancyChanged: boolean } {
  let occupancyChanged = false;
  let stateChanged = false;

  for (const npc of agents) {
    const snap = npc.snapshot;
    const previousX = snap.x;
    const previousZ = snap.z;

    // Expire speech bubbles cleanly
    if (snap.speechBubble && now >= snap.speechBubble.expiresAt) {
      snap.speechBubble = null;
      stateChanged = true;
    }

    if (npc.state === 'dwelling') {
      snap.isMoving = false;
      npc.dwellTimer -= dt;
      npc.chatTimer -= dt;

      // Periodic natural Vietnamese dialogue filtered by proximity & A03 channel
      if (npc.chatTimer <= 0) {
        const stop = npc.stops[npc.stopIndex];
        const line = stop.linesVi[npc.lineCursor % stop.linesVi.length];
        npc.lineCursor += 1;
        npc.chatTimer = 18 + (npc.lineCursor % 3) * 5;
        dialogue?.(npc, line, now);
        stateChanged = true;
      }

      // Move to next routine stop when dwell timer completes
      if (npc.dwellTimer <= 0 && npc.stops.length > 1) {
        // Release current chair cleanly before walking
        if (snap.sittingChairId) {
          const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === snap.sittingChairId);
          if (occupiedChairs[snap.sittingChairId] === snap.id) {
            delete occupiedChairs[snap.sittingChairId];
            occupancyChanged = true;
          }
          if (chair) {
            const stand = computeSafeStandPosition(chair, map);
            snap.x = stand.x;
            snap.z = stand.z;
          }
          snap.sittingChairId = null;
        }

        const nextIndex = (npc.stopIndex + 1) % npc.stops.length;
        const nextStop = npc.stops[nextIndex];

        // Compute destination point (if chair stop, approach safe stand spot first)
        let destX = nextStop.x;
        let destZ = nextStop.z;
        if (nextStop.chairId) {
          const nextChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === nextStop.chairId);
          if (nextChair) {
            const stand = computeSafeStandPosition(nextChair, map);
            destX = stand.x;
            destZ = stand.z;
          }
        }

        const path = findWalkablePath(snap.x, snap.z, destX, destZ, map);
        if (path.length > 0) {
          npc.stopIndex = nextIndex;
          npc.path = path;
          npc.state = 'walking';
          snap.isMoving = true;
          snap.actionLabelVi = `Đang đi tới ${nextStop.zoneId}`;
          stateChanged = true;
        } else {
          retryRoute(npc);
          stateChanged = true;
        }
      }
    } else if (npc.state === 'walking') {
      const waypoint = npc.path[0];
      if (!waypoint) {
        // Arrived at routine stop
        const stop = npc.stops[npc.stopIndex];
        snap.isMoving = false;
        snap.workingStatus = stop.workingStatus;
        snap.actionLabelVi = stop.actionLabelVi;
        snap.heldItem = stop.heldItem;
        npc.state = 'dwelling';
        npc.dwellTimer = stop.dwellSeconds;
        npc.routeFailures = 0;

        if (stop.chairId) {
          const holder = occupiedChairs[stop.chairId];
          const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === stop.chairId);
          if (chair && (!holder || holder === snap.id)) {
            occupiedChairs[stop.chairId] = snap.id;
            snap.sittingChairId = stop.chairId;
            snap.x = chair.x;
            snap.z = chair.z;
            snap.rotationY = chair.facingYaw;
            occupancyChanged = true;
          } else {
            // Chair is occupied by local player or another NPC — stand respectfully nearby
            snap.sittingChairId = null;
            snap.actionLabelVi = 'Đang chờ gần bàn';
          }
        }

        snap.zoneId = findZoneAtPosition(snap.x, snap.z, OFFICE_MAP_DATA.zones)?.id ?? stop.zoneId;
        stateChanged = true;
      } else {
        const dx = waypoint.x - snap.x;
        const dz = waypoint.z - snap.z;
        const dist = Math.hypot(dx, dz);
        const step = npc.speed * dt;

        const delta = dist > step ? step / dist : 1;
        const next = resolveMovementWithCollision(snap.x, snap.z, dx * delta, dz * delta, PLAYER_RADIUS, map);
        const moved = Math.hypot(next.x - snap.x, next.z - snap.z);
        snap.x = next.x;
        snap.z = next.z;
        if (dist > 0.001) snap.rotationY = Math.atan2(dx, dz);
        const remaining = Math.hypot(waypoint.x - next.x, waypoint.z - next.z);
        npc.blockedFor = remaining < dist - 0.001 ? 0 : (npc.blockedFor ?? 0) + dt;
        if (remaining <= 0.035) {
          npc.path.shift();
        } else if (npc.blockedFor >= 0.35) {
          npc.path.length = 0;
          npc.state = 'dwelling';
          npc.stopIndex = (npc.stopIndex + npc.stops.length - 1) % npc.stops.length;
          retryRoute(npc);
        }
        snap.isMoving = npc.state === 'walking' && moved > 0.001;
        snap.zoneId = findZoneAtPosition(snap.x, snap.z, OFFICE_MAP_DATA.zones)?.id ?? snap.zoneId;
        stateChanged = true;
      }
    }
    snap.vx = snap.isMoving && dt > 0 ? (snap.x - previousX) / dt : 0;
    snap.vz = snap.isMoving && dt > 0 ? (snap.z - previousZ) / dt : 0;
    snap.animation = snap.sittingChairId ? 'sit' : snap.isMoving ? 'walk' : 'idle';
  }
  return { stateChanged, occupancyChanged };
}
