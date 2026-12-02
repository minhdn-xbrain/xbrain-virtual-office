import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import type { ChairData, DeskUnit, PropItem, WallSegment } from '../types/game';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import {
  createCarpetTileTexture,
  createReceptionSignTexture,
  createWindowBackdropTexture,
  createWoodFloorTexture,
  OFFICE_PALETTE,
  UNIT_BOX_GEO,
} from './voxelMaterials';

interface VoxelBuckets {
  matte: VoxelBoxSpec[];
  wood: VoxelBoxSpec[];
  metal: VoxelBoxSpec[];
  screens: VoxelBoxSpec[];
  emissive: VoxelBoxSpec[];
  glass: Array<{ pos: [number, number, number]; scale: [number, number, number] }>;
}

function addLocalBox(
  target: VoxelBoxSpec[],
  originX: number,
  originZ: number,
  rotY: number,
  lx: number,
  ly: number,
  lz: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
) {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const wx = originX + lx * cos + lz * sin;
  const wz = originZ - lx * sin + lz * cos;
  target.push({
    pos: [wx, ly, wz],
    scale: [sx, sy, sz],
    rotY,
    color,
  });
}

function buildWallVoxels(wall: WallSegment, buckets: VoxelBuckets) {
  const { x, z, width, depth, height, kind, hasWindow } = wall;

  if (kind === 'glass') {
    // Black architectural aluminum frame + transparent glass pane
    const frameThick = 0.0625;
    // Bottom track & top rail
    buckets.metal.push({
      pos: [x, frameThick / 2, z],
      scale: [width, frameThick, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.metal.push({
      pos: [x, height - frameThick / 2, z],
      scale: [width, frameThick, depth],
      color: OFFICE_PALETTE.metalDark,
    });

    // Vertical mullions every ~1.25m
    const alongX = width >= depth;
    const span = alongX ? width : depth;
    const segments = Math.max(1, Math.round(span / 1.25));
    for (let i = 0; i <= segments; i++) {
      const t = -span / 2 + (span * i) / segments;
      const mx = alongX ? x + t : x;
      const mz = alongX ? z : z + t;
      buckets.metal.push({
        pos: [mx, height / 2, mz],
        scale: [frameThick, height, frameThick],
        color: OFFICE_PALETTE.metalDark,
      });
    }

    // Translucent glass pane
    buckets.glass.push({
      pos: [x, height / 2, z],
      scale: [
        alongX ? Math.max(0.05, width - 0.06) : 0.03,
        height - frameThick * 2,
        alongX ? 0.03 : Math.max(0.05, depth - 0.06),
      ],
    });
    return;
  }

  if (kind === 'slats') {
    // Signature vertical oak wood slat partition from reference image
    const alongZ = depth >= width;
    const span = alongZ ? depth : width;
    const step = 0.15;
    const count = Math.max(2, Math.floor(span / step));
    // Top & bottom oak headers
    buckets.wood.push({
      pos: [x, 0.0625, z],
      scale: [width, 0.125, depth],
      color: OFFICE_PALETTE.woodOakDark,
    });
    buckets.wood.push({
      pos: [x, height - 0.0625, z],
      scale: [width, 0.125, depth],
      color: OFFICE_PALETTE.woodOakDark,
    });
    for (let i = 0; i <= count; i++) {
      const offset = -span / 2 + (span * i) / count;
      buckets.wood.push({
        pos: [alongZ ? x : x + offset, height / 2, alongZ ? z + offset : z],
        scale: [alongZ ? 0.125 : 0.0625, height - 0.125, alongZ ? 0.0625 : 0.125],
        color: i % 2 === 0 ? OFFICE_PALETTE.woodOak : OFFICE_PALETTE.woodOakLight,
      });
    }
    return;
  }

  if (hasWindow) {
    // Lower knee wall (0..0.75m)
    const sillH = 0.75;
    buckets.matte.push({
      pos: [x, sillH / 2, z],
      scale: [width, sillH, depth],
      color: OFFICE_PALETTE.wallWarmWhite,
    });
    // Header beam (2.625..2.875m)
    const headerH = height - 2.625;
    buckets.matte.push({
      pos: [x, 2.625 + headerH / 2, z],
      scale: [width, headerH, depth],
      color: OFFICE_PALETTE.wallWarmWhite,
    });
    // Dark top cap
    buckets.matte.push({
      pos: [x, height + 0.03, z],
      scale: [width, 0.06, depth + 0.02],
      color: OFFICE_PALETTE.wallCutawayTop,
    });
    // Rolled beige window blinds tucked under header
    buckets.matte.push({
      pos: [x, 2.53, z + 0.06],
      scale: [width - 0.12, 0.12, 0.12],
      color: '#dfd5c3',
    });
    // Window frame & mullions
    const winH = 2.625 - sillH;
    const winCenterY = sillH + winH / 2;
    buckets.metal.push({
      pos: [x, sillH + 0.03, z],
      scale: [width, 0.06, depth + 0.02],
      color: OFFICE_PALETTE.metalDark,
    });
    const panes = Math.max(2, Math.round(width / 1.8));
    for (let i = 0; i <= panes; i++) {
      const mx = x - width / 2 + (width * i) / panes;
      buckets.metal.push({
        pos: [mx, winCenterY, z],
        scale: [0.0625, winH, depth * 0.7],
        color: OFFICE_PALETTE.metalDark,
      });
    }
    // Slight tinted window glass
    buckets.glass.push({
      pos: [x, winCenterY, z],
      scale: [width - 0.08, winH - 0.08, 0.03],
    });
    return;
  }

  // Standard solid or cutaway architectural wall
  buckets.matte.push({
    pos: [x, height / 2, z],
    scale: [width, height, depth],
    color: OFFICE_PALETTE.wallWarmWhite,
  });
  // Baseboard trim
  buckets.matte.push({
    pos: [x, 0.0625, z],
    scale: [width + 0.02, 0.125, depth + 0.02],
    color: '#dcd7ce',
  });
  // Architectural cutaway dark cap on top (signature dollhouse look from reference!)
  buckets.matte.push({
    pos: [x, height + 0.03, z],
    scale: [width + 0.01, 0.06, depth + 0.01],
    color: OFFICE_PALETTE.wallCutawayTop,
  });
}

function buildDeskVoxels(desk: DeskUnit, buckets: VoxelBuckets) {
  const { x, z, width, depth, rotationY, hasLaptop, hasMonitor, hasLamp, isReception, hasEndCap } =
    desk;

  if (isReception) {
    // Warm oak slat reception counter
    const h = 1.0625;
    addLocalBox(buckets.matte, x, z, rotationY, 0, 0.45, 0, width - 0.08, 0.9, depth - 0.08, '#ece8e0');
    // Top counter surface
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotationY,
      0.06,
      h - 0.04,
      0,
      width + 0.08,
      0.08,
      depth + 0.04,
      OFFICE_PALETTE.woodOak,
    );
    // Work surface inside
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotationY,
      -0.14,
      0.74,
      0,
      width * 0.65,
      0.0625,
      depth - 0.16,
      OFFICE_PALETTE.woodOakLight,
    );
    // Vertical decorative wood slats along the East-facing front
    const slatCount = 12;
    for (let i = 0; i < slatCount; i++) {
      const sz = -depth / 2 + 0.12 + ((depth - 0.24) * i) / (slatCount - 1);
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        width / 2 + 0.01,
        0.5,
        sz,
        0.05,
        0.95,
        0.075,
        i % 2 === 0 ? OFFICE_PALETTE.woodOak : OFFICE_PALETTE.woodOakDark,
      );
    }
    // Receptionist laptop
    addLocalBox(buckets.metal, x, z, rotationY, -0.15, 0.79, -0.25, 0.3125, 0.035, 0.4375, OFFICE_PALETTE.laptopBody);
    addLocalBox(buckets.screens, x, z, rotationY, -0.02, 0.92, -0.25, 0.035, 0.25, 0.42, OFFICE_PALETTE.laptopScreen);
    // Small ceramic flower pot on counter
    addLocalBox(buckets.matte, x, z, rotationY, 0.12, h + 0.1, 0.85, 0.22, 0.2, 0.22, OFFICE_PALETTE.plantPot);
    addLocalBox(buckets.matte, x, z, rotationY, 0.12, h + 0.28, 0.85, 0.3, 0.24, 0.3, OFFICE_PALETTE.leafMid);
    return;
  }

  // Standard workstation or executive desk (height 0.75m = 6 voxels)
  const topY = 0.75;
  addLocalBox(
    buckets.wood,
    x,
    z,
    rotationY,
    0,
    topY - 0.03125,
    0,
    width,
    0.0625,
    depth,
    OFFICE_PALETTE.woodOakLight,
  );
  // Under-frame beam
  addLocalBox(
    buckets.metal,
    x,
    z,
    rotationY,
    0,
    topY - 0.09,
    0,
    width - 0.16,
    0.06,
    depth - 0.24,
    OFFICE_PALETTE.metalSilver,
  );

  // 4 clean metal legs
  const lx = width / 2 - 0.09;
  const lz = depth / 2 - 0.09;
  for (const sx of [-lx, lx]) {
    for (const sz of [-lz, lz]) {
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        sx,
        (topY - 0.0625) / 2,
        sz,
        0.0625,
        topY - 0.0625,
        0.0625,
        OFFICE_PALETTE.metalSilver,
      );
    }
  }

  // Oak end-cap sideboard box (straight from the reference photo!)
  if (hasEndCap) {
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotationY,
      -width / 2 - 0.22,
      0.47,
      0,
      0.38,
      0.94,
      depth + 0.04,
      OFFICE_PALETTE.woodOak,
    );
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotationY,
      -width / 2 - 0.22,
      0.95,
      0,
      0.32,
      0.04,
      depth - 0.06,
      OFFICE_PALETTE.woodOakDark,
    );
  }

  if (hasLaptop) {
    const lapX = hasMonitor ? -0.45 : 0;
    const lapZ = 0.08;
    // Laptop base
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotationY,
      lapX,
      topY + 0.02,
      lapZ,
      0.44,
      0.035,
      0.31,
      OFFICE_PALETTE.laptopBody,
    );
    // Laptop lid/screen
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotationY,
      lapX,
      topY + 0.16,
      lapZ - 0.14,
      0.44,
      0.26,
      0.035,
      OFFICE_PALETTE.laptopBody,
    );
    addLocalBox(
      buckets.screens,
      x,
      z,
      rotationY,
      lapX,
      topY + 0.16,
      lapZ - 0.118,
      0.38,
      0.21,
      0.015,
      OFFICE_PALETTE.laptopScreen,
    );
    // Mouse & notepad
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotationY,
      lapX + 0.34,
      topY + 0.02,
      lapZ + 0.05,
      0.08,
      0.035,
      0.12,
      '#242931',
    );
    addLocalBox(
      buckets.matte,
      x,
      z,
      rotationY,
      lapX - 0.42,
      topY + 0.015,
      lapZ + 0.06,
      0.22,
      0.025,
      0.28,
      '#f5f2eb',
    );
  }

  if (hasMonitor) {
    // External widescreen display on stand
    addLocalBox(buckets.metal, x, z, rotationY, 0.35, topY + 0.02, -0.18, 0.26, 0.03, 0.18, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, rotationY, 0.35, topY + 0.16, -0.22, 0.06, 0.24, 0.06, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, rotationY, 0.35, topY + 0.34, -0.18, 0.72, 0.4, 0.05, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.screens, x, z, rotationY, 0.35, topY + 0.34, -0.15, 0.66, 0.34, 0.015, '#5589b8');
  }

  if (hasLamp) {
    addLocalBox(buckets.metal, x, z, rotationY, -0.85, topY + 0.025, -0.25, 0.18, 0.04, 0.18, '#b58d52');
    addLocalBox(buckets.metal, x, z, rotationY, -0.85, topY + 0.24, -0.25, 0.045, 0.4, 0.045, '#b58d52');
    addLocalBox(buckets.emissive, x, z, rotationY, -0.8, topY + 0.42, -0.2, 0.22, 0.1, 0.22, '#ffe8b6');
  }
}

function buildChairVoxels(chair: ChairData, buckets: VoxelBuckets) {
  if (!chair.renderMesh) return;
  const { x, z, facingYaw, color, kind } = chair;

  if (kind === 'office' || kind === 'executive') {
    const isExec = kind === 'executive';
    const backH = isExec ? 0.68 : 0.54;

    // 5-point swivel base (cross bars)
    addLocalBox(buckets.metal, x, z, facingYaw, 0, 0.06, 0, 0.52, 0.06, 0.08, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, facingYaw, 0, 0.06, 0, 0.08, 0.06, 0.52, OFFICE_PALETTE.metalDark);
    // Hydraulic cylinder
    addLocalBox(buckets.metal, x, z, facingYaw, 0, 0.24, 0, 0.09, 0.34, 0.09, OFFICE_PALETTE.metalDark);
    // Seat cushion
    addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.44, 0.02, 0.52, 0.09, 0.5, color);
    // Backrest (at -Z in local chair space because chair faces +Z at yaw=0)
    addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.48 + backH / 2, -0.22, 0.48, backH, 0.08, color);
    if (isExec) {
      // Headrest block
      addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.48 + backH + 0.08, -0.22, 0.34, 0.14, 0.09, '#1b1f26');
    }
    // Armrests
    for (const sx of [-0.26, 0.26]) {
      addLocalBox(buckets.metal, x, z, facingYaw, sx, 0.56, 0, 0.06, 0.22, 0.06, OFFICE_PALETTE.metalDark);
      addLocalBox(buckets.matte, x, z, facingYaw, sx, 0.66, 0.02, 0.07, 0.05, 0.36, color);
    }
    return;
  }

  if (kind === 'cafe') {
    // 4 tapered dark legs + soft curved voxel shell
    for (const sx of [-0.18, 0.18]) {
      for (const sz of [-0.18, 0.18]) {
        addLocalBox(buckets.metal, x, z, facingYaw, sx, 0.21, sz, 0.05, 0.42, 0.05, '#3a3f48');
      }
    }
    addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.44, 0, 0.48, 0.08, 0.46, color);
    addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.68, -0.2, 0.48, 0.42, 0.08, color);
    return;
  }

  // Lounge armchair
  for (const sx of [-0.28, 0.28]) {
    for (const sz of [-0.28, 0.28]) {
      addLocalBox(buckets.wood, x, z, facingYaw, sx, 0.1, sz, 0.07, 0.2, 0.07, OFFICE_PALETTE.woodOakDark);
    }
  }
  addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.32, 0, 0.72, 0.24, 0.7, color);
  addLocalBox(buckets.matte, x, z, facingYaw, 0, 0.64, -0.28, 0.72, 0.46, 0.16, color);
  addLocalBox(buckets.matte, x, z, facingYaw, -0.32, 0.52, 0.04, 0.12, 0.28, 0.58, color);
  addLocalBox(buckets.matte, x, z, facingYaw, 0.32, 0.52, 0.04, 0.12, 0.28, 0.58, color);
}

function buildPropVoxels(prop: PropItem, buckets: VoxelBuckets) {
  const { x, z, width = 1, depth = 1, height = 1, color } = prop;

  switch (prop.kind) {
    case 'conference-table': {
      buckets.wood.push({
        pos: [x, 0.72, z],
        scale: [width, 0.08, depth],
        color: OFFICE_PALETTE.woodOakLight,
      });
      // Center cable box
      buckets.metal.push({
        pos: [x, 0.765, z],
        scale: [0.5, 0.02, 0.22],
        color: OFFICE_PALETTE.metalDark,
      });
      // 2 sturdy pedestal legs
      for (const lx of [-width / 2 + 0.45, width / 2 - 0.45]) {
        buckets.metal.push({
          pos: [x + lx, 0.34, z],
          scale: [0.14, 0.68, depth - 0.45],
          color: OFFICE_PALETTE.metalDark,
        });
      }
      break;
    }

    case 'whiteboard': {
      const y = prop.y ?? 1.55;
      buckets.metal.push({
        pos: [x, y, z],
        scale: [0.06, height + 0.08, depth + 0.08],
        color: '#9aa4b2',
      });
      buckets.matte.push({
        pos: [x + 0.03, y, z],
        scale: [0.03, height, depth],
        color: OFFICE_PALETTE.whiteboard,
      });
      // Marker tray
      buckets.metal.push({
        pos: [x + 0.07, y - height / 2 - 0.02, z],
        scale: [0.09, 0.04, depth * 0.6],
        color: '#8892a0',
      });
      break;
    }

    case 'pantry-counter': {
      // Lower oak cabinets
      buckets.wood.push({
        pos: [x, 0.44, z],
        scale: [width, 0.88, depth],
        color: OFFICE_PALETTE.woodOak,
      });
      // Dark stone countertop
      buckets.matte.push({
        pos: [x, 0.91, z],
        scale: [width + 0.04, 0.07, depth + 0.04],
        color: OFFICE_PALETTE.counterDark,
      });
      // Stainless sink basin & chrome faucet
      buckets.metal.push({
        pos: [x + 0.45, 0.95, z],
        scale: [0.64, 0.02, 0.44],
        color: '#adb6c0',
      });
      buckets.metal.push({
        pos: [x + 0.45, 1.12, z - 0.22],
        scale: [0.06, 0.3, 0.06],
        color: '#d4dce4',
      });
      buckets.metal.push({
        pos: [x + 0.45, 1.25, z - 0.14],
        scale: [0.05, 0.05, 0.2],
        color: '#d4dce4',
      });
      // Voxel Espresso machine & coffee cups
      buckets.metal.push({
        pos: [x - 0.95, 1.14, z - 0.08],
        scale: [0.42, 0.4, 0.36],
        color: '#2c313a',
      });
      buckets.metal.push({
        pos: [x - 0.95, 1.24, z + 0.11],
        scale: [0.32, 0.14, 0.04],
        color: '#c9d1da',
      });
      buckets.matte.push({
        pos: [x - 0.48, 1.01, z + 0.12],
        scale: [0.1, 0.12, 0.1],
        color: '#f5f2eb',
      });
      buckets.matte.push({
        pos: [x - 0.34, 1.01, z + 0.16],
        scale: [0.1, 0.12, 0.1],
        color: '#d16d4c',
      });
      // Upper oak wall cabinets (floating cleanly at y = 1.65..2.35)
      buckets.wood.push({
        pos: [x, 2.0, z - 0.12],
        scale: [width, 0.72, 0.42],
        color: OFFICE_PALETTE.woodOakLight,
      });
      // Warm under-cabinet light strip
      buckets.emissive.push({
        pos: [x, 1.63, z - 0.12],
        scale: [width - 0.2, 0.03, 0.08],
        color: '#ffebd0',
      });
      break;
    }

    case 'fridge': {
      // Brushed steel tall double-door refrigerator
      buckets.metal.push({
        pos: [x, height / 2, z],
        scale: [width, height, depth],
        color: OFFICE_PALETTE.fridgeSteel,
      });
      // Door seam & vertical handles
      buckets.metal.push({
        pos: [x, 1.25, z + depth / 2 + 0.01],
        scale: [width - 0.04, 0.025, 0.02],
        color: '#464d57',
      });
      buckets.metal.push({
        pos: [x - width * 0.34, 1.56, z + depth / 2 + 0.04],
        scale: [0.05, 0.42, 0.04],
        color: '#c8d0d8',
      });
      buckets.metal.push({
        pos: [x - width * 0.34, 0.92, z + depth / 2 + 0.04],
        scale: [0.05, 0.38, 0.04],
        color: '#c8d0d8',
      });
      break;
    }

    case 'cafe-table': {
      // Octagonal/voxel round oak cafe table on central black pedestal
      buckets.metal.push({
        pos: [x, 0.04, z],
        scale: [0.56, 0.06, 0.56],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.metal.push({
        pos: [x, 0.38, z],
        scale: [0.11, 0.66, 0.11],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.wood.push({
        pos: [x, 0.73, z],
        scale: [width, 0.07, depth * 0.78],
        color: OFFICE_PALETTE.woodOakLight,
      });
      buckets.wood.push({
        pos: [x, 0.73, z],
        scale: [width * 0.78, 0.07, depth],
        color: OFFICE_PALETTE.woodOakLight,
      });
      // Small ceramic mug on table
      buckets.matte.push({
        pos: [x + 0.16, 0.82, z - 0.12],
        scale: [0.1, 0.11, 0.1],
        color: '#f5f2eb',
      });
      break;
    }

    case 'sofa-3seat': {
      const col = color ?? OFFICE_PALETTE.softBlue;
      // Legs
      for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
        for (const sz of [-depth / 2 + 0.14, depth / 2 - 0.14]) {
          buckets.wood.push({
            pos: [x + sx, 0.09, z + sz],
            scale: [0.08, 0.18, 0.08],
            color: OFFICE_PALETTE.woodOakDark,
          });
        }
      }
      // Base seat cushion
      buckets.matte.push({
        pos: [x, 0.31, z],
        scale: [width, 0.26, depth],
        color: col,
      });
      // Backrest (on +Z side because sofa faces North -Z)
      buckets.matte.push({
        pos: [x, 0.66, z + depth / 2 - 0.14],
        scale: [width, 0.52, 0.24],
        color: col,
      });
      // Side armrests
      for (const sx of [-width / 2 + 0.12, width / 2 - 0.12]) {
        buckets.matte.push({
          pos: [x + sx, 0.52, z - 0.04],
          scale: [0.22, 0.34, depth - 0.12],
          color: col,
        });
      }
      // Accent throw pillows
      buckets.matte.push({
        pos: [x - width * 0.32, 0.56, z + 0.14],
        scale: [0.34, 0.3, 0.16],
        rotY: 0.25,
        color: '#e5d4b7',
      });
      buckets.matte.push({
        pos: [x + width * 0.32, 0.56, z + 0.14],
        scale: [0.34, 0.3, 0.16],
        rotY: -0.22,
        color: '#d98a64',
      });
      break;
    }

    case 'coffee-table': {
      for (const sx of [-width / 2 + 0.12, width / 2 - 0.12]) {
        for (const sz of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
          buckets.wood.push({
            pos: [x + sx, 0.19, z + sz],
            scale: [0.08, 0.38, 0.08],
            color: OFFICE_PALETTE.woodOakDark,
          });
        }
      }
      buckets.wood.push({
        pos: [x, 0.41, z],
        scale: [width, 0.07, depth],
        color: OFFICE_PALETTE.woodOakLight,
      });
      // Stacked design books & tray
      buckets.matte.push({
        pos: [x - 0.34, 0.47, z + 0.05],
        scale: [0.34, 0.05, 0.26],
        rotY: 0.12,
        color: '#4a7eb8',
      });
      buckets.matte.push({
        pos: [x - 0.34, 0.515, z + 0.05],
        scale: [0.28, 0.04, 0.22],
        rotY: -0.08,
        color: '#f2ece1',
      });
      buckets.matte.push({
        pos: [x + 0.36, 0.49, z - 0.06],
        scale: [0.1, 0.1, 0.1],
        color: '#f5f2eb',
      });
      break;
    }

    case 'bookshelf': {
      // Natural oak frame
      buckets.wood.push({
        pos: [x, height / 2, z],
        scale: [width, height, 0.08],
        color: OFFICE_PALETTE.woodOak,
      });
      buckets.wood.push({
        pos: [x, height / 2, z - depth / 2 + 0.04],
        scale: [width, height, 0.08],
        color: OFFICE_PALETTE.woodOak,
      });
      buckets.wood.push({
        pos: [x, height / 2, z + depth / 2 - 0.04],
        scale: [width, height, 0.08],
        color: OFFICE_PALETTE.woodOak,
      });
      buckets.wood.push({
        pos: [x + width / 2 - 0.03, height / 2, z],
        scale: [0.06, height, depth],
        color: OFFICE_PALETTE.woodOakDark,
      });
      // 4 shelves + colorful voxel books & decor
      const shelfHeights = [0.12, 0.62, 1.12, 1.62, height - 0.04];
      const bookColors = ['#4a7eb8', '#d16d4c', '#568c72', '#c9a67d', '#5d6b7d'];
      shelfHeights.forEach((sy, sIdx) => {
        buckets.wood.push({
          pos: [x, sy, z],
          scale: [width - 0.04, 0.06, depth - 0.06],
          color: OFFICE_PALETTE.woodOakLight,
        });
        if (sIdx < 4) {
          for (let b = 0; b < 5; b++) {
            const bz = z - depth / 2 + 0.28 + b * 0.38;
            buckets.matte.push({
              pos: [x - 0.05, sy + 0.18, bz],
              scale: [0.28, 0.28 + ((sIdx + b) % 2) * 0.05, 0.14],
              color: bookColors[(sIdx * 3 + b) % bookColors.length],
            });
          }
        }
      });
      break;
    }

    case 'plant-tall':
    case 'plant-small': {
      const tall = prop.kind === 'plant-tall';
      const potH = tall ? 0.42 : 0.3;
      const potW = tall ? 0.42 : 0.34;
      // Ceramic pot + soil
      buckets.matte.push({
        pos: [x, potH / 2, z],
        scale: [potW, potH, potW],
        color: OFFICE_PALETTE.plantPot,
      });
      buckets.matte.push({
        pos: [x, potH + 0.02, z],
        scale: [potW - 0.08, 0.04, potW - 0.08],
        color: OFFICE_PALETTE.plantSoil,
      });
      // Stem / trunk
      const trunkH = tall ? 0.62 : 0.24;
      buckets.wood.push({
        pos: [x, potH + trunkH / 2, z],
        scale: [0.09, trunkH, 0.09],
        color: '#6e5239',
      });
      // Multi-voxel layered foliage clusters
      const baseLeafY = potH + trunkH;
      const clusterSize = tall ? 0.56 : 0.42;
      buckets.matte.push({
        pos: [x, baseLeafY + 0.16, z],
        scale: [clusterSize, clusterSize * 0.85, clusterSize],
        color: OFFICE_PALETTE.leafDark,
      });
      buckets.matte.push({
        pos: [x + 0.14, baseLeafY + 0.34, z - 0.12],
        scale: [clusterSize * 0.75, clusterSize * 0.65, clusterSize * 0.75],
        color: OFFICE_PALETTE.leafMid,
      });
      buckets.matte.push({
        pos: [x - 0.14, baseLeafY + 0.28, z + 0.13],
        scale: [clusterSize * 0.68, clusterSize * 0.62, clusterSize * 0.68],
        color: OFFICE_PALETTE.leafLight,
      });
      if (tall) {
        buckets.matte.push({
          pos: [x, baseLeafY + 0.56, z],
          scale: [0.36, 0.32, 0.36],
          color: OFFICE_PALETTE.leafLight,
        });
      }
      break;
    }

    case 'rug':
    case 'welcome-mat': {
      buckets.matte.push({
        pos: [x, 0.022, z],
        scale: [width, 0.024, depth],
        color: color ?? '#d4e2ec',
      });
      // Inner trim stripe for rug
      if (prop.kind === 'rug') {
        buckets.matte.push({
          pos: [x, 0.036, z],
          scale: [width - 0.28, 0.008, depth - 0.28],
          color: '#e1ebf2',
        });
      }
      break;
    }

    case 'ceiling-light': {
      // Subtle translucent ceiling panel strip (only subtle glow, doesn't block view)
      break;
    }

    default:
      break;
  }
}

/**
 * Iconic orange wall-mounted office fan inspired directly by the user's reference photos.
 */
function AnimatedWallFan({ prop }: { prop: PropItem }) {
  const bladesRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (bladesRef.current) {
      bladesRef.current.rotation.z -= Math.min(delta, 0.05) * 6.5;
    }
  });

  const y = prop.y ?? 2.15;
  const rotY = prop.rotationY ?? 0;

  return (
    <group position={[prop.x, y, prop.z]} rotation={[0, rotY, 0]}>
      {/* Wall mounting bracket */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.04]} scale={[0.14, 0.18, 0.08]}>
        <meshStandardMaterial color="#252930" roughness={0.5} metalness={0.3} />
      </mesh>
      {/* Motor housing */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0.04, 0.14]} scale={[0.14, 0.14, 0.16]}>
        <meshStandardMaterial color="#252930" roughness={0.5} metalness={0.3} />
      </mesh>
      {/* Outer protective cage ring (4 voxel segments) */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0.24, 0.24]} scale={[0.42, 0.03, 0.06]}>
        <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, -0.16, 0.24]} scale={[0.42, 0.03, 0.06]}>
        <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0.2, 0.04, 0.24]} scale={[0.03, 0.42, 0.06]}>
        <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.2, 0.04, 0.24]} scale={[0.03, 0.42, 0.06]}>
        <meshStandardMaterial color="#1f2329" roughness={0.4} metalness={0.5} />
      </mesh>
      {/* Spinning orange voxel blades */}
      <group ref={bladesRef} position={[0, 0.04, 0.23]}>
        <mesh geometry={UNIT_BOX_GEO} scale={[0.34, 0.09, 0.025]}>
          <meshStandardMaterial color={OFFICE_PALETTE.fanOrange} roughness={0.42} />
        </mesh>
        <mesh geometry={UNIT_BOX_GEO} scale={[0.09, 0.34, 0.025]}>
          <meshStandardMaterial color={OFFICE_PALETTE.fanOrange} roughness={0.42} />
        </mesh>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.02]} scale={[0.09, 0.09, 0.03]}>
          <meshStandardMaterial color="#1f2329" roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Subtle glowing selection indicator beneath the nearest interactable chair.
 */
function ChairInteractHighlight() {
  const nearbyChairId = useGameStore((s) => s.nearbyChairId);
  const sittingChairId = useGameStore((s) => s.sittingChairId);
  const ringRef = useRef<THREE.Mesh>(null);

  const targetChair = useMemo(() => {
    if (sittingChairId || !nearbyChairId) return null;
    return OFFICE_MAP_DATA.chairs.find((c) => c.id === nearbyChairId) ?? null;
  }, [nearbyChairId, sittingChairId]);

  useFrame(({ clock }) => {
    if (ringRef.current) {
      const s = 1 + Math.sin(clock.getElapsedTime() * 4.2) * 0.06;
      ringRef.current.scale.set(s, s, 1);
    }
  });

  if (!targetChair) return null;

  return (
    <mesh
      ref={ringRef}
      position={[targetChair.x, 0.045, targetChair.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[0.36, 0.48, 24]} />
      <meshBasicMaterial color="#3b82f6" transparent opacity={0.78} depthWrite={false} />
    </mesh>
  );
}

export function OfficeEnvironment() {
  const { gl } = useThree();
  const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const textures = useMemo(() => {
    return {
      carpet: createCarpetTileTexture(maxAniso),
      woodFloor: createWoodFloorTexture(maxAniso),
      windowView: createWindowBackdropTexture(),
      receptionSign: createReceptionSignTexture(),
    };
  }, [maxAniso]);

  useEffect(() => {
    return () => {
      textures.carpet.dispose();
      textures.woodFloor.dispose();
      textures.windowView.dispose();
      textures.receptionSign.dispose();
    };
  }, [textures]);

  const buckets = useMemo(() => {
    const b: VoxelBuckets = {
      matte: [],
      wood: [],
      metal: [],
      screens: [],
      emissive: [],
      glass: [],
    };

    for (const wall of OFFICE_MAP_DATA.walls) {
      buildWallVoxels(wall, b);
    }
    for (const desk of OFFICE_MAP_DATA.desks) {
      buildDeskVoxels(desk, b);
    }
    for (const chair of OFFICE_MAP_DATA.chairs) {
      buildChairVoxels(chair, b);
    }
    for (const prop of OFFICE_MAP_DATA.props) {
      buildPropVoxels(prop, b);
    }

    return b;
  }, []);

  const wallFans = useMemo(
    () => OFFICE_MAP_DATA.props.filter((p) => p.kind === 'wall-fan'),
    [],
  );

  return (
    <group name="office-environment">
      {/* Architectural Diorama Base Plinth (sits beneath y=0) */}
      <mesh position={[0, -0.22, 0]} receiveShadow>
        <boxGeometry args={[OFFICE_MAP_DATA.width + 0.5, 0.44, OFFICE_MAP_DATA.depth + 0.5]} />
        <meshStandardMaterial color={OFFICE_PALETTE.plinthBase} roughness={0.85} metalness={0.08} />
      </mesh>

      {/* Main Carpet Tile Floor (24m x 18m) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[OFFICE_MAP_DATA.width, OFFICE_MAP_DATA.depth]} />
        <meshStandardMaterial
          map={textures.carpet}
          color="#ffffff"
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {/* Coffee Corner (A04) Warm Natural Wood Floor Accent */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-8.15, 0.018, 0.5]} receiveShadow>
        <planeGeometry args={[7.1, 4.9]} />
        <meshStandardMaterial
          map={textures.woodFloor}
          color="#ffffff"
          roughness={0.72}
          metalness={0.05}
        />
      </mesh>

      {/* Reception (A01) Light Stone/Beige Floor Tile Zone */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-8.15, 0.018, 6.0]} receiveShadow>
        <planeGeometry args={[7.1, 5.4]} />
        <meshStandardMaterial color="#dfd8cc" roughness={0.78} metalness={0.04} />
      </mesh>

      {/* Panoramic City & Park View Backdrop behind North Windows */}
      <mesh position={[0, 1.68, -9.08]}>
        <planeGeometry args={[22.4, 2.05]} />
        <meshBasicMaterial map={textures.windowView} />
      </mesh>

      {/* Reception Sign on West Wall behind Reception Desk */}
      <mesh position={[-11.71, 1.85, 5.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.3, 0.58]} />
        <meshBasicMaterial map={textures.receptionSign} />
      </mesh>

      {/* Instanced Static Voxel Geometry Batches */}
      <VoxelInstancedGroup boxes={buckets.matte} roughness={0.84} metalness={0.03} />
      <VoxelInstancedGroup boxes={buckets.wood} roughness={0.62} metalness={0.05} />
      <VoxelInstancedGroup boxes={buckets.metal} roughness={0.34} metalness={0.65} />
      <VoxelInstancedGroup
        boxes={buckets.screens}
        roughness={0.2}
        metalness={0.15}
        emissive="#254d73"
        emissiveIntensity={0.42}
        castShadow={false}
      />
      <VoxelInstancedGroup
        boxes={buckets.emissive}
        roughness={0.3}
        metalness={0}
        emissive="#fff1d6"
        emissiveIntensity={0.9}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Architectural Glass Partition Panes */}
      {buckets.glass.map((pane, idx) => (
        <mesh
          key={`glass-${idx}`}
          geometry={UNIT_BOX_GEO}
          position={pane.pos}
          scale={pane.scale}
          renderOrder={2}
        >
          <meshStandardMaterial
            color="#b7d5ea"
            transparent
            opacity={0.24}
            roughness={0.12}
            metalness={0.18}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Animated Orange Wall Fans */}
      {wallFans.map((fan) => (
        <AnimatedWallFan key={fan.id} prop={fan} />
      ))}

      {/* Nearby Chair Floor Highlight */}
      <ChairInteractHighlight />
    </group>
  );
}
