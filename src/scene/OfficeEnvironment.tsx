import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getLightingPreset } from '../engine/lighting';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import type { CurvedCornerSpec, DeskUnit, PropItem, WallSegment } from '../types/game';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import {
  createCarpetTileTexture,
  createStoneFloorTexture,
  createWindowBackdropTexture,
  OFFICE_PALETTE,
  UNIT_BOX_GEO,
} from './voxelMaterials';

interface VoxelBuckets {
  matte: VoxelBoxSpec[];
  wood: VoxelBoxSpec[];
  metal: VoxelBoxSpec[];
  screens: VoxelBoxSpec[];
  emissive: VoxelBoxSpec[];
  glass: Array<{
    pos: [number, number, number];
    scale: [number, number, number];
    rotY?: number;
  }>;
}

/**
 * Builds the exact 18m x 14m floorplan 2D shape with the quarter-circle curved NW corner.
 * In 2D shape space (u, v), rotating the mesh by [-Math.PI/2, 0, 0] maps (u, v) -> world (X = u, Z = -v).
 */
export function createOfficeFootprintShape(inset = 0): THREE.Shape {
  const hw = OFFICE_MAP_DATA.halfWidth - inset;
  const hd = OFFICE_MAP_DATA.halfDepth - inset;
  const cc = OFFICE_MAP_DATA.curvedCorner;
  const shape = new THREE.Shape();

  if (cc && cc.quadrant === 'NW') {
    const r = Math.max(0.5, cc.radius - inset);
    const cu = cc.centerX;
    const cv = -cc.centerZ; // v = -Z
    shape.moveTo(-hw, -hd); // SW: (-9, +7)
    shape.lineTo(hw, -hd); // SE: (+9, +7)
    shape.lineTo(hw, hd); // NE: (+9, -7)
    shape.lineTo(cu, cv + r); // North curve end: (-3, -7)
    shape.absarc(cu, cv, r, Math.PI / 2, Math.PI, false); // NW quarter-circle arc to (-9, -1)
    shape.lineTo(-hw, -hd);
    shape.closePath();
  } else {
    shape.moveTo(-hw, -hd);
    shape.lineTo(hw, -hd);
    shape.lineTo(hw, hd);
    shape.lineTo(-hw, hd);
    shape.closePath();
  }

  return shape;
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

function buildCurvedNwFacade(cc: CurvedCornerSpec, buckets: VoxelBuckets) {
  const height = 3.0;
  const curbH = 0.34;
  const headerH = 0.22;
  const radius = cc.radius - cc.wallThickness / 2;
  const segs = cc.segments;

  for (let i = 0; i < segs; i++) {
    const a0 = Math.PI + (Math.PI / 2) * (i / segs);
    const a1 = Math.PI + (Math.PI / 2) * ((i + 1) / segs);

    const x0 = cc.centerX + Math.cos(a0) * radius;
    const z0 = cc.centerZ + Math.sin(a0) * radius;
    const x1 = cc.centerX + Math.cos(a1) * radius;
    const z1 = cc.centerZ + Math.sin(a1) * radius;

    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const chord = Math.hypot(x1 - x0, z1 - z0);
    // Tangent along (x1-x0, z1-z0); BoxGeometry local X aligns with tangent when rotY = -atan2(dz, dx)
    const rotY = -Math.atan2(z1 - z0, x1 - x0);

    // Lower dark architectural curb
    buckets.metal.push({
      pos: [mx, curbH / 2, mz],
      scale: [chord + 0.04, curbH, cc.wallThickness],
      rotY,
      color: OFFICE_PALETTE.metalDark,
    });

    // Upper dark architectural header
    buckets.metal.push({
      pos: [mx, height - headerH / 2, mz],
      scale: [chord + 0.04, headerH, cc.wallThickness],
      rotY,
      color: OFFICE_PALETTE.metalDark,
    });

    // Mid-height dark aluminum transom rail
    buckets.metal.push({
      pos: [mx, 1.56, mz],
      scale: [chord + 0.02, 0.055, 0.09],
      rotY,
      color: OFFICE_PALETTE.metalDark,
    });

    // Vertical dark aluminum mullion at start vertex
    buckets.metal.push({
      pos: [x0, height / 2, z0],
      scale: [0.085, height, 0.14],
      rotY,
      color: OFFICE_PALETTE.metalDark,
    });

    // Curved facade glass pane
    const glassH = height - curbH - headerH;
    buckets.glass.push({
      pos: [mx, curbH + glassH / 2, mz],
      scale: [chord - 0.04, glassH, 0.035],
      rotY,
    });
  }

  // Closing mullion at the North tangent joint (-3.0, -6.875)
  buckets.metal.push({
    pos: [cc.centerX, height / 2, cc.centerZ - radius],
    scale: [0.09, height, 0.16],
    color: OFFICE_PALETTE.metalDark,
  });
}

function buildWallVoxels(wall: WallSegment, buckets: VoxelBuckets) {
  const { x, z, width, depth, height, kind } = wall;

  if (kind === 'column') {
    // Structural floor-to-ceiling square column (A23) with crisp dark architectural finish
    buckets.matte.push({
      pos: [x, height / 2, z],
      scale: [width, height, depth],
      color: '#34383e',
    });
    buckets.matte.push({
      pos: [x, 0.0625, z],
      scale: [width + 0.02, 0.125, depth + 0.02],
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.matte.push({
      pos: [x, height + 0.03, z],
      scale: [width + 0.02, 0.06, depth + 0.02],
      color: OFFICE_PALETTE.matteBlack,
    });
    return;
  }

  if (kind === 'slats') {
    // Vertical light-oak timber-slat divider (A17)
    const alongZ = depth >= width;
    const span = alongZ ? depth : width;
    const step = 0.14;
    const count = Math.max(2, Math.floor(span / step));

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
        scale: [alongZ ? 0.11 : 0.055, height - 0.125, alongZ ? 0.055 : 0.11],
        color: i % 2 === 0 ? OFFICE_PALETTE.woodOak : OFFICE_PALETTE.woodOakLight,
      });
    }
    return;
  }

  if (kind === 'entrance') {
    // SE Glazed Black-Framed Entrance Doorway (A19) matching Visual Anchor Sheet
    const frameW = 0.09;
    // Left & right door jambs
    buckets.metal.push({
      pos: [x - width / 2 + frameW / 2, height / 2, z],
      scale: [frameW, height, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.metal.push({
      pos: [x + width / 2 - frameW / 2, height / 2, z],
      scale: [frameW, height, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Top transom header
    buckets.metal.push({
      pos: [x, height - 0.1, z],
      scale: [width, 0.2, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Threshold sill
    buckets.metal.push({
      pos: [x, 0.025, z],
      scale: [width, 0.05, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Fixed sidelight glass + slightly ajar outward-swinging glass door leaf
    const doorLeafW = 0.92;
    const pivotX = x + width / 2 - frameW;
    const swingAngle = 0.95; // Open outward ~55 deg toward South like Visual Anchor Sheet
    const leafCenterX = pivotX - Math.cos(swingAngle) * (doorLeafW / 2);
    const leafCenterZ = z + Math.sin(swingAngle) * (doorLeafW / 2);
    const leafH = height - 0.28;

    buckets.metal.push({
      pos: [leafCenterX, 0.08, leafCenterZ],
      scale: [doorLeafW, 0.09, 0.05],
      rotY: swingAngle,
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.metal.push({
      pos: [leafCenterX, leafH + 0.04, leafCenterZ],
      scale: [doorLeafW, 0.08, 0.05],
      rotY: swingAngle,
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.glass.push({
      pos: [leafCenterX, leafH / 2 + 0.04, leafCenterZ],
      scale: [doorLeafW - 0.06, leafH - 0.1, 0.03],
      rotY: swingAngle,
    });
    // Fixed left glass panel
    const fixedW = width - doorLeafW - frameW * 2;
    if (fixedW > 0.2) {
      buckets.glass.push({
        pos: [x - width / 2 + frameW + fixedW / 2, leafH / 2 + 0.04, z],
        scale: [fixedW, leafH - 0.08, 0.03],
      });
    }
    return;
  }

  if (kind === 'glass') {
    // Sleek interior architectural glass partition (A03 Meeting Room & A05 Manager Office)
    const alongX = width >= depth;
    const span = alongX ? width : depth;
    const curbH = 0.28;
    const headerH = 0.14;
    const glassH = Math.max(0.4, height - curbH - headerH);
    const glassY = curbH + glassH / 2;

    buckets.metal.push({
      pos: [x, curbH / 2, z],
      scale: [width, curbH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.metal.push({
      pos: [x, height - headerH / 2, z],
      scale: [width, headerH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    const panels = Math.max(1, Math.round(span / 1.4));
    for (let i = 0; i <= panels; i += 1) {
      const offset = -span / 2 + (span * i) / panels;
      buckets.metal.push({
        pos: [alongX ? x + offset : x, height / 2, alongX ? z : z + offset],
        scale: [alongX ? 0.065 : width * 0.72, height, alongX ? depth * 0.72 : 0.065],
        color: OFFICE_PALETTE.metalDark,
      });
    }
    buckets.glass.push({
      pos: [x, glassY, z],
      scale: [
        alongX ? Math.max(0.05, width - 0.06) : 0.035,
        glassH - 0.04,
        alongX ? 0.035 : Math.max(0.05, depth - 0.06),
      ],
    });
    return;
  }

  if (wall.hasWindow) {
    // Full-height dark aluminum glazed curtain wall (supports X-axis and Z-axis walls)
    const alongX = wall.windowAxis ? wall.windowAxis === 'x' : width >= depth;
    const span = alongX ? width : depth;
    const sillH = height < 2.0 ? 0.28 : 0.34;
    const headerH = height < 2.0 ? 0.12 : 0.22;
    const winH = Math.max(0.4, height - sillH - headerH);
    const winCenterY = sillH + winH / 2;

    // Lower dark curb
    buckets.metal.push({
      pos: [x, sillH / 2, z],
      scale: [width, sillH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Header beam
    buckets.metal.push({
      pos: [x, height - headerH / 2, z],
      scale: [width, headerH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Mid horizontal transom (for full-height windows)
    if (height >= 2.2) {
      buckets.metal.push({
        pos: [x, 1.56, z],
        scale: [alongX ? width : 0.09, 0.055, alongX ? 0.09 : depth],
        color: OFFICE_PALETTE.metalDark,
      });
    }

    // Subtle roller blind valances on North & West Meeting Room windows
    if (height >= 2.5 && (wall.id.includes('meeting') || wall.id.includes('north'))) {
      buckets.matte.push({
        pos: [
          alongX ? x : x + 0.11,
          height - headerH - 0.08,
          alongX ? z + 0.11 : z,
        ],
        scale: [alongX ? width - 0.14 : 0.08, 0.11, alongX ? 0.08 : depth - 0.14],
        color: OFFICE_PALETTE.softWarmGrey,
      });
    }

    // Vertical dark aluminum mullions every ~1.25m
    const panes = Math.max(1, Math.round(span / 1.25));
    for (let i = 0; i <= panes; i++) {
      const offset = -span / 2 + (span * i) / panes;
      buckets.metal.push({
        pos: [alongX ? x + offset : x, height / 2, alongX ? z : z + offset],
        scale: [alongX ? 0.075 : width * 0.72, height, alongX ? depth * 0.72 : 0.075],
        color: OFFICE_PALETTE.metalDark,
      });
    }

    // Translucent glass pane
    buckets.glass.push({
      pos: [x, winCenterY, z],
      scale: [
        alongX ? Math.max(0.05, width - 0.08) : 0.035,
        winH - 0.04,
        alongX ? 0.035 : Math.max(0.05, depth - 0.08),
      ],
    });
    return;
  }

  // Standard solid or cutaway architectural wall (warm off-white #F1F0EC or custom Matte Black #17191B)
  const wallColor = wall.color ?? OFFICE_PALETTE.wallWarmWhite;
  const isDarkFeature = wallColor.toLowerCase() === OFFICE_PALETTE.matteBlack.toLowerCase();

  buckets.matte.push({
    pos: [x, height / 2, z],
    scale: [width, height, depth],
    color: wallColor,
  });

  // Baseboard trim
  buckets.matte.push({
    pos: [x, 0.055, z],
    scale: [width + 0.015, 0.11, depth + 0.015],
    color: isDarkFeature ? '#101214' : '#e0ded8',
  });

  // Dark cutaway top cap
  buckets.matte.push({
    pos: [x, height + 0.025, z],
    scale: [width + 0.01, 0.05, depth + 0.01],
    color: isDarkFeature ? '#25282c' : OFFICE_PALETTE.wallCutawayTop,
  });

  // Optional Burnt-Orange architectural accent panel on the North face (Z06 South wall)
  if (wall.accentNorthColor) {
    buckets.matte.push({
      pos: [x, height * 0.5, z - depth / 2 - 0.012],
      scale: [width - 0.16, height - 0.16, 0.024],
      color: wall.accentNorthColor,
    });
  }
}

function buildDeskVoxels(desk: DeskUnit, buckets: VoxelBuckets) {
  const { x, z, width, depth, hasLaptop, isExecutive, laptopOffsets } = desk;
  const height = isExecutive ? 0.76 : 0.75;
  const rotY = desk.rotationY ?? 0;

  if (isExecutive) {
    // Z06 Executive Desk (A07): dark charcoal pedestal body + warm light-oak top
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      height - 0.035,
      0,
      width,
      0.07,
      depth,
      OFFICE_PALETTE.woodOak,
    );
    // Left & right matte dark pedestal drawers
    for (const sx of [-width / 2 + 0.24, width / 2 - 0.24]) {
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotY,
        sx,
        (height - 0.07) / 2,
        0,
        0.44,
        height - 0.07,
        depth - 0.08,
        OFFICE_PALETTE.metalDark,
      );
    }
    // Dark front modesty panel (on +Z side facing lounge)
    addLocalBox(
      buckets.matte,
      x,
      z,
      rotY,
      0,
      (height - 0.07) * 0.55,
      depth / 2 - 0.08,
      width - 0.92,
      (height - 0.07) * 0.72,
      0.06,
      '#222529',
    );
  } else {
    // Shared Light-Oak Workstation Bench (#D8BB8E top + clean white powder-coated metal frame)
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      height - 0.03125,
      0,
      width,
      0.0625,
      depth,
      OFFICE_PALETTE.woodOak,
    );
    // Slim center cable-management trough bar
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0,
      height + 0.01,
      0,
      width - 0.16,
      0.02,
      0.06,
      OFFICE_PALETTE.metalWhite,
    );
    // White metal under-frame beam
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0,
      height - 0.085,
      0,
      width - 0.14,
      0.05,
      depth - 0.22,
      OFFICE_PALETTE.metalWhite,
    );
    // 4 crisp white metal legs
    const lx = width / 2 - 0.08;
    const lz = depth / 2 - 0.08;
    for (const sx of [-lx, lx]) {
      for (const sz of [-lz, lz]) {
        addLocalBox(
          buckets.metal,
          x,
          z,
          rotY,
          sx,
          (height - 0.0625) / 2,
          sz,
          0.055,
          height - 0.0625,
          0.055,
          OFFICE_PALETTE.metalWhite,
        );
      }
    }
  }

  // Workstation desktop monitor + keyboard OR laptop (all instanced!)
  if (desk.hasMonitor && !desk.isExecutive) {
    // Monitor stand base & neck
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.014, -0.18, 0.22, 0.025, 0.16, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.12, -0.2, 0.055, 0.18, 0.055, OFFICE_PALETTE.metalDark);
    // Monitor bezel casing
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.28, -0.17, 0.56, 0.32, 0.032, OFFICE_PALETTE.laptopBody);
    // Monitor screen surface (instanced in buckets.screens)
    addLocalBox(buckets.screens, x, z, rotY, 0, height + 0.28, -0.15, 0.5, 0.26, 0.014, OFFICE_PALETTE.laptopScreen);
    // Compact mechanical keyboard + mouse
    addLocalBox(buckets.metal, x, z, rotY, -0.04, height + 0.014, 0.1, 0.36, 0.024, 0.13, '#333840');
    addLocalBox(buckets.metal, x, z, rotY, 0.24, height + 0.014, 0.11, 0.065, 0.024, 0.1, '#3d434d');
  } else if (hasLaptop) {
    const offsets =
      laptopOffsets && laptopOffsets.length > 0
        ? laptopOffsets
        : [{ x: 0, z: 0.08, facingYaw: 0 }];
    for (const off of offsets) {
      const lyaw = rotY + off.facingYaw;
      const wx = x + off.x;
      const wz = z + off.z;
      // Laptop keyboard base
      addLocalBox(
        buckets.metal,
        wx,
        wz,
        lyaw,
        0,
        height + 0.016,
        0,
        0.38,
        0.03,
        0.26,
        OFFICE_PALETTE.laptopBody,
      );
      // Laptop lid frame
      addLocalBox(
        buckets.metal,
        wx,
        wz,
        lyaw,
        0,
        height + 0.14,
        -0.12,
        0.38,
        0.23,
        0.028,
        OFFICE_PALETTE.laptopBody,
      );
      // Screen surface
      addLocalBox(
        buckets.screens,
        wx,
        wz,
        lyaw,
        0,
        height + 0.14,
        -0.102,
        0.33,
        0.185,
        0.012,
        OFFICE_PALETTE.laptopScreen,
      );
    }
  }
}

function buildPropVoxels(prop: PropItem, buckets: VoxelBuckets) {
  const { x, z, width = 1, depth = 1, height = 1, rotationY = 0 } = prop;

  switch (prop.kind) {
    case 'reception-counter': {
      // A03: Crisp White Lacquered Reception Counter with Warm Light-Oak Front Inset (zero logos!)
      buckets.matte.push({
        pos: [x, height / 2, z],
        scale: [width, height, depth],
        color: OFFICE_PALETTE.wallWarmWhite,
      });
      // Top ledge cap
      buckets.matte.push({
        pos: [x, height + 0.02, z],
        scale: [width + 0.04, 0.04, depth + 0.04],
        color: '#f8f7f4',
      });
      // Warm light-oak recessed front accent panel facing South entrance (+Z)
      buckets.wood.push({
        pos: [x, height * 0.44, z + depth / 2 + 0.015],
        scale: [width * 0.72, height * 0.46, 0.03],
        color: OFFICE_PALETTE.woodOak,
      });
      // Dark recessed toe-kick base
      buckets.matte.push({
        pos: [x, 0.05, z],
        scale: [width - 0.08, 0.1, depth - 0.08],
        color: OFFICE_PALETTE.metalDark,
      });
      // Powered-off receptionist monitor on inner North shelf
      buckets.metal.push({
        pos: [x, 0.96, z - 0.06],
        scale: [0.36, 0.025, 0.24],
        color: OFFICE_PALETTE.laptopBody,
      });
      buckets.screens.push({
        pos: [x, 1.08, z + 0.04],
        scale: [0.34, 0.21, 0.025],
        color: OFFICE_PALETTE.laptopScreen,
      });
      break;
    }

    case 'conference-table': {
      // A04: Large Rectangular Light-Oak Conference Table with dark recessed pedestal legs
      buckets.wood.push({
        pos: [x, height - 0.035, z],
        scale: [width, 0.07, depth],
        color: OFFICE_PALETTE.woodOak,
      });
      // Subtle center power/cable grommet
      buckets.metal.push({
        pos: [x, height + 0.005, z],
        scale: [0.46, 0.015, 0.18],
        color: OFFICE_PALETTE.metalDark,
      });
      for (const lx of [-width / 2 + 0.48, width / 2 - 0.48]) {
        buckets.metal.push({
          pos: [x + lx, (height - 0.07) / 2, z],
          scale: [0.14, height - 0.07, depth - 0.44],
          color: OFFICE_PALETTE.metalDark,
        });
      }
      break;
    }

    case 'wall-display': {
      // A06: Sleek Powered-Off Matte Dark Grey Wall-Mounted Display
      const centerY = 1.5;
      const frameW = Math.max(width, depth);
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        0,
        centerY,
        0,
        frameW + 0.06,
        height + 0.06,
        0.055,
        OFFICE_PALETTE.matteBlack,
      );
      addLocalBox(
        buckets.screens,
        x,
        z,
        rotationY,
        0,
        centerY,
        0.032,
        frameW,
        height,
        0.016,
        OFFICE_PALETTE.laptopScreen,
      );
      break;
    }

    case 'pantry-counter': {
      // A13: White Lower Cabinets + Light Stone Countertop + Stainless Sink + Coffee Machine + BURNT-ORANGE Upper Cabinets!
      buckets.matte.push({
        pos: [x, 0.42, z],
        scale: [width, 0.84, depth],
        color: OFFICE_PALETTE.wallWarmWhite,
      });
      // Toe kick
      buckets.matte.push({
        pos: [x, 0.04, z],
        scale: [width - 0.04, 0.08, depth - 0.04],
        color: OFFICE_PALETTE.metalDark,
      });
      // Pale stone countertop (#D8D8D3)
      buckets.matte.push({
        pos: [x, 0.875, z],
        scale: [width + 0.04, 0.07, depth + 0.04],
        color: OFFICE_PALETTE.stoneLight,
      });
      // Clean white tile backsplash
      buckets.matte.push({
        pos: [x, 1.28, z - depth / 2 + 0.02],
        scale: [width, 0.78, 0.03],
        color: '#f7f6f2',
      });
      // Stainless sink & chrome faucet (centered)
      buckets.metal.push({
        pos: [x - 0.25, 0.915, z],
        scale: [0.64, 0.02, 0.42],
        color: '#b6bcc2',
      });
      buckets.metal.push({
        pos: [x - 0.25, 1.08, z - 0.2],
        scale: [0.05, 0.28, 0.05],
        color: '#d4dade',
      });
      buckets.metal.push({
        pos: [x - 0.25, 1.21, z - 0.12],
        scale: [0.045, 0.045, 0.18],
        color: '#d4dade',
      });
      // Voxel Espresso Coffee Machine positioned dynamically from OFFICE_MAP_DATA interactables
      const cmAnchor = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'coffee-machine');
      const cmX = cmAnchor ? cmAnchor.x : x + width / 2 - 0.85;
      buckets.metal.push({
        pos: [cmX, 1.11, z - 0.04],
        scale: [0.42, 0.4, 0.34],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.metal.push({
        pos: [cmX, 1.22, z + 0.14],
        scale: [0.3, 0.12, 0.035],
        color: OFFICE_PALETTE.metalSilver,
      });
      buckets.matte.push({
        pos: [cmX + 0.34, 0.98, z + 0.1],
        scale: [0.09, 0.11, 0.09],
        color: '#f6f5f0',
      });
      // SIGNATURE BURNT-ORANGE UPPER WALL CABINETS (#DF7138) spanning full pantry wall!
      buckets.matte.push({
        pos: [x, 1.92, z - 0.11],
        scale: [width, 0.62, 0.4],
        color: OFFICE_PALETTE.burntOrange,
      });
      // Subtle cabinet door divider seams
      const doorCount = 6;
      for (let i = 1; i < doorCount; i++) {
        const dx = -width / 2 + (width * i) / doorCount;
        buckets.matte.push({
          pos: [x + dx, 1.92, z + 0.095],
          scale: [0.018, 0.6, 0.015],
          color: '#b85624',
        });
      }
      // Subtle warm under-cabinet strip
      buckets.emissive.push({
        pos: [x, 1.6, z - 0.12],
        scale: [width - 0.18, 0.025, 0.07],
        color: '#fff0d6',
      });
      break;
    }

    case 'coffee-table': {
      // A14: Narrow Light-Oak Pantry Dining Table on slim dark metal legs
      buckets.wood.push({
        pos: [x, height - 0.035, z],
        scale: [width, 0.07, depth],
        color: OFFICE_PALETTE.woodOak,
      });
      for (const sx of [-width / 2 + 0.1, width / 2 - 0.1]) {
        for (const sz of [-depth / 2 + 0.08, depth / 2 - 0.08]) {
          buckets.metal.push({
            pos: [x + sx, (height - 0.07) / 2, z + sz],
            scale: [0.055, height - 0.07, 0.055],
            color: OFFICE_PALETTE.metalDark,
          });
        }
      }
      break;
    }

    case 'pantry-bench': {
      // A14: Matching Narrow Light-Oak Wooden Bench tucked along Pantry Table
      buckets.wood.push({
        pos: [x, height - 0.028, z],
        scale: [width, 0.055, depth],
        color: OFFICE_PALETTE.woodOak,
      });
      for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
        buckets.metal.push({
          pos: [x + sx, (height - 0.055) / 2, z],
          scale: [0.05, height - 0.055, depth - 0.06],
          color: OFFICE_PALETTE.metalDark,
        });
      }
      // Center stretcher rail
      buckets.metal.push({
        pos: [x, 0.14, z],
        scale: [width - 0.28, 0.035, 0.04],
        color: OFFICE_PALETTE.metalDark,
      });
      break;
    }

    case 'marble-cabinet': {
      // A12: Tall Architectural Marble-Look Storage Cabinet inside Z06
      buckets.matte.push({
        pos: [x, height / 2, z],
        scale: [width, height, depth],
        color: OFFICE_PALETTE.marbleWhite,
      });
      // Subtle warm-grey architectural stone banding & vertical door seam
      buckets.matte.push({
        pos: [x - width / 2 - 0.008, height * 0.5, z],
        scale: [0.016, height - 0.08, 0.025],
        color: OFFICE_PALETTE.marbleVein,
      });
      buckets.matte.push({
        pos: [x - width / 2 - 0.006, height * 0.68, z - 0.22],
        scale: [0.012, 0.18, 0.65],
        color: '#dfddd7',
      });
      buckets.matte.push({
        pos: [x - width / 2 - 0.006, height * 0.34, z + 0.24],
        scale: [0.012, 0.16, 0.58],
        color: '#dfddd7',
      });
      // Slim dark vertical pulls
      buckets.metal.push({
        pos: [x - width / 2 - 0.02, height * 0.48, z - 0.08],
        scale: [0.025, 0.34, 0.025],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.metal.push({
        pos: [x - width / 2 - 0.02, height * 0.48, z + 0.08],
        scale: [0.025, 0.34, 0.025],
        color: OFFICE_PALETTE.metalDark,
      });
      // Base plinth
      buckets.matte.push({
        pos: [x, 0.045, z],
        scale: [width - 0.04, 0.09, depth - 0.04],
        color: OFFICE_PALETTE.metalDark,
      });
      break;
    }

    case 'sofa-3seat': {
      // A09: 3-Seat Light-Grey Upholstered Sofa (#C9C7C1) facing North (-Z)
      const col = OFFICE_PALETTE.softWarmGrey;
      for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
        for (const sz of [-depth / 2 + 0.14, depth / 2 - 0.14]) {
          buckets.wood.push({
            pos: [x + sx, 0.08, z + sz],
            scale: [0.07, 0.16, 0.07],
            color: OFFICE_PALETTE.woodOakDark,
          });
        }
      }
      // Base frame + 3 distinct seat cushions
      buckets.matte.push({
        pos: [x, 0.24, z],
        scale: [width, 0.16, depth],
        color: '#bab8b2',
      });
      const cushionW = (width - 0.38) / 3;
      for (let i = -1; i <= 1; i++) {
        buckets.matte.push({
          pos: [x + i * (cushionW + 0.02), 0.37, z - 0.04],
          scale: [cushionW - 0.02, 0.13, depth - 0.24],
          color: col,
        });
      }
      // Backrest (on +Z side since sofa backs against Z06 South wall)
      buckets.matte.push({
        pos: [x, 0.62, z + depth / 2 - 0.13],
        scale: [width, 0.48, 0.24],
        color: col,
      });
      // Side armrests
      for (const sx of [-width / 2 + 0.1, width / 2 - 0.1]) {
        buckets.matte.push({
          pos: [x + sx, 0.5, z - 0.03],
          scale: [0.18, 0.36, depth - 0.08],
          color: col,
        });
      }
      break;
    }

    case 'gomoku-table': {
      // A11: Round Pale-Wood Coffee Table in Z06 Lounge hosting the interactive 9x9 Gomoku Board!
      const topY = height ?? 0.46;
      // Central oak pedestal & tripod feet
      buckets.wood.push({
        pos: [x, (topY - 0.05) / 2, z],
        scale: [0.16, topY - 0.05, 0.16],
        color: OFFICE_PALETTE.woodOakDark,
      });
      buckets.wood.push({
        pos: [x, 0.04, z],
        scale: [0.52, 0.05, 0.12],
        color: OFFICE_PALETTE.woodOakDark,
      });
      buckets.wood.push({
        pos: [x, 0.04, z],
        scale: [0.12, 0.05, 0.52],
        color: OFFICE_PALETTE.woodOakDark,
      });
      // Octagonal round pale-oak tabletop
      buckets.wood.push({
        pos: [x, topY - 0.028, z],
        scale: [width, 0.055, depth * 0.72],
        color: OFFICE_PALETTE.woodOakLight,
      });
      buckets.wood.push({
        pos: [x, topY - 0.028, z],
        scale: [width * 0.72, 0.055, depth],
        color: OFFICE_PALETTE.woodOakLight,
      });
      // Raised 9x9 Gomoku Bamboo Board + Black & White Voxel Stones
      buckets.wood.push({
        pos: [x, topY + 0.018, z],
        scale: [0.54, 0.034, 0.54],
        color: '#e5c185',
      });
      buckets.wood.push({
        pos: [x, topY + 0.038, z - 0.23],
        scale: [0.48, 0.008, 0.014],
        color: '#6b4c2a',
      });
      buckets.wood.push({
        pos: [x, topY + 0.038, z + 0.23],
        scale: [0.48, 0.008, 0.014],
        color: '#6b4c2a',
      });
      const sampleStones: Array<[number, number, string]> = [
        [-0.07, -0.07, '#17191b'],
        [0, 0, '#17191b'],
        [0.07, 0.07, '#17191b'],
        [-0.07, 0.07, '#f7f8fa'],
        [0.07, -0.07, '#f7f8fa'],
        [0, -0.07, '#f7f8fa'],
      ];
      for (const [sx, sz, col] of sampleStones) {
        buckets.matte.push({
          pos: [x + sx, topY + 0.048, z + sz],
          scale: [0.048, 0.02, 0.048],
          color: col,
        });
      }
      break;
    }

    case 'announcement-board': {
      // Clean Frameless Architectural Announcement Board mounted on East Reception Wall (zero fake logos!)
      const centerY = 1.62;
      const boardW = Math.max(width, depth);
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        0,
        centerY,
        0,
        boardW + 0.08,
        height + 0.08,
        0.055,
        OFFICE_PALETTE.woodOak,
      );
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        0,
        centerY,
        0.03,
        boardW,
        height,
        0.025,
        OFFICE_PALETTE.wallWarmWhite,
      );
      // Minimalist pinned notice cards (clean unbranded geometry)
      const cards: Array<[number, number, number, number, string]> = [
        [-0.36, 0.18, 0.34, 0.3, '#ffffff'],
        [0.05, 0.2, 0.3, 0.26, '#f6efe4'],
        [0.42, 0.14, 0.28, 0.34, '#e9eff5'],
        [-0.22, -0.22, 0.38, 0.26, '#eef4ec'],
        [0.24, -0.22, 0.34, 0.26, '#ffffff'],
      ];
      for (const [cx, cy, cw, ch, col] of cards) {
        addLocalBox(buckets.matte, x, z, rotationY, cx, centerY + cy, 0.05, cw, ch, 0.014, col);
        addLocalBox(
          buckets.matte,
          x,
          z,
          rotationY,
          cx,
          centerY + cy + ch * 0.38,
          0.06,
          0.032,
          0.032,
          0.016,
          OFFICE_PALETTE.burntOrange,
        );
      }
      break;
    }

    case 'printer': {
      buckets.matte.push({
        pos: [x, 0.32, z],
        scale: [width * 0.9, 0.64, depth * 0.9],
        color: '#e5e7ea',
      });
      buckets.metal.push({
        pos: [x, 0.74, z],
        scale: [width * 0.94, 0.2, depth * 0.92],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.matte.push({
        pos: [x, 0.89, z],
        scale: [width * 0.92, 0.09, depth * 0.9],
        color: OFFICE_PALETTE.wallWarmWhite,
      });
      break;
    }

    case 'water-dispenser': {
      buckets.matte.push({
        pos: [x, 0.46, z],
        scale: [width * 0.86, 0.92, depth * 0.86],
        color: OFFICE_PALETTE.wallWarmWhite,
      });
      buckets.metal.push({
        pos: [x, 0.66, z + depth * 0.36],
        scale: [width * 0.58, 0.24, 0.1],
        color: OFFICE_PALETTE.metalDark,
      });
      // Hot (red) & Cold (blue) water taps
      buckets.matte.push({
        pos: [x - 0.08, 0.72, z + depth * 0.42],
        scale: [0.045, 0.06, 0.04],
        color: '#dc2626',
      });
      buckets.matte.push({
        pos: [x + 0.08, 0.72, z + depth * 0.42],
        scale: [0.045, 0.06, 0.04],
        color: '#2563eb',
      });
      buckets.matte.push({
        pos: [x, 1.16, z],
        scale: [width * 0.64, 0.42, depth * 0.64],
        color: '#8ecae6',
      });
      break;
    }

    case 'fridge': {
      buckets.metal.push({
        pos: [x, height / 2, z],
        scale: [width * 0.92, height, depth * 0.92],
        color: '#cfd6de',
      });
      // Upper/lower door seam
      buckets.metal.push({
        pos: [x, height * 0.64, z + depth * 0.46],
        scale: [width * 0.92, 0.025, 0.02],
        color: '#88929e',
      });
      // Chrome vertical door handles
      buckets.metal.push({
        pos: [x + width * 0.34, height * 0.76, z + depth * 0.48],
        scale: [0.035, 0.32, 0.035],
        color: '#4b5563',
      });
      buckets.metal.push({
        pos: [x + width * 0.34, height * 0.44, z + depth * 0.48],
        scale: [0.035, 0.42, 0.035],
        color: '#4b5563',
      });
      break;
    }

    case 'cafe-table': {
      buckets.wood.push({
        pos: [x, height - 0.035, z],
        scale: [width, 0.07, depth],
        color: OFFICE_PALETTE.woodOak,
      });
      for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
        for (const sz of [-depth / 2 + 0.12, depth / 2 - 0.12]) {
          buckets.metal.push({
            pos: [x + sx, (height - 0.07) / 2, z + sz],
            scale: [0.06, height - 0.07, 0.06],
            color: OFFICE_PALETTE.metalDark,
          });
        }
      }
      break;
    }

    case 'kanban-board': {
      // Freestanding Kanban Whiteboard with colorful instanced sticky notes
      const boardW = Math.max(width, depth);
      const boardH = 1.05;
      const boardY = 1.32;
      // Legs & stabilizer feet
      for (const sx of [-boardW / 2 + 0.12, boardW / 2 - 0.12]) {
        addLocalBox(buckets.metal, x, z, rotationY, sx, 0.92, 0, 0.055, 1.84, 0.055, OFFICE_PALETTE.metalDark);
        addLocalBox(buckets.metal, x, z, rotationY, sx, 0.03, 0, 0.06, 0.05, 0.36, OFFICE_PALETTE.metalDark);
      }
      // Aluminum frame & white dry-erase surface
      addLocalBox(buckets.metal, x, z, rotationY, 0, boardY, 0, boardW - 0.08, boardH + 0.08, 0.055, OFFICE_PALETTE.metalDark);
      addLocalBox(buckets.matte, x, z, rotationY, 0, boardY, 0, boardW - 0.16, boardH, 0.065, '#f8fafc');
      // Marker tray
      addLocalBox(buckets.metal, x, z, rotationY, 0, boardY - boardH / 2 - 0.02, 0.055, boardW - 0.3, 0.035, 0.08, OFFICE_PALETTE.metalSilver);
      // 3 Kanban column header strips + colorful instanced sticky notes (both faces readable!)
      const colColors = ['#f59e0b', '#3b82f6', '#10b981'];
      const noteColors = ['#fde047', '#fdba74', '#93c5fd', '#86efac', '#fda4af', '#c4b5fd'];
      for (let colIdx = 0; colIdx < 3; colIdx += 1) {
        const cx = (colIdx - 1) * ((boardW - 0.42) / 3);
        addLocalBox(buckets.matte, x, z, rotationY, cx, boardY + 0.36, 0.038, 0.42, 0.075, 0.012, colColors[colIdx]);
        addLocalBox(buckets.matte, x, z, rotationY, cx, boardY + 0.36, -0.038, 0.42, 0.075, 0.012, colColors[colIdx]);
        for (let r = 0; r < 3; r += 1) {
          for (let c = 0; c < 2; c += 1) {
            if ((colIdx + r + c) % 4 === 3) continue;
            const nx = cx + (c - 0.5) * 0.19;
            const ny = boardY + 0.18 - r * 0.2;
            const nCol = noteColors[(colIdx * 3 + r * 2 + c) % noteColors.length];
            addLocalBox(buckets.matte, x, z, rotationY, nx, ny, 0.04, 0.14, 0.13, 0.01, nCol);
            addLocalBox(buckets.matte, x, z, rotationY, nx, ny, -0.04, 0.14, 0.13, 0.01, nCol);
          }
        }
      }
      break;
    }

    case 'bookshelf': {
      // Multi-color voxel bookshelf (all shelves & books instanced)
      const shelfW = Math.max(width, depth);
      const shelfD = Math.min(width, depth);
      const shelfH = height;
      // Outer oak casing (sides, top, bottom, back)
      addLocalBox(buckets.wood, x, z, rotationY, -shelfW / 2 + 0.035, shelfH / 2, 0, 0.07, shelfH, shelfD, OFFICE_PALETTE.woodOakDark);
      addLocalBox(buckets.wood, x, z, rotationY, shelfW / 2 - 0.035, shelfH / 2, 0, 0.07, shelfH, shelfD, OFFICE_PALETTE.woodOakDark);
      addLocalBox(buckets.wood, x, z, rotationY, 0, shelfH - 0.035, 0, shelfW, 0.07, shelfD, OFFICE_PALETTE.woodOak);
      addLocalBox(buckets.wood, x, z, rotationY, 0, 0.045, 0, shelfW, 0.09, shelfD, OFFICE_PALETTE.woodOakDark);
      addLocalBox(buckets.wood, x, z, rotationY, 0, shelfH / 2, -shelfD / 2 + 0.025, shelfW - 0.06, shelfH - 0.06, 0.04, '#b89b72');

      const bookPalette = ['#2563eb', '#dc2626', '#0d9488', '#d97706', '#4f46e5', '#16a34a', '#475569', '#e11d48'];
      const levels = 4;
      for (let lvl = 0; lvl < levels; lvl += 1) {
        const sy = 0.09 + ((shelfH - 0.2) / levels) * lvl;
        if (lvl > 0) {
          addLocalBox(buckets.wood, x, z, rotationY, 0, sy, 0, shelfW - 0.12, 0.045, shelfD - 0.05, OFFICE_PALETTE.woodOak);
        }
        const slots = Math.max(4, Math.floor((shelfW - 0.28) / 0.14));
        for (let b = 0; b < slots; b += 1) {
          if ((lvl * 5 + b) % 5 === 4) continue;
          const bx = -shelfW / 2 + 0.16 + b * ((shelfW - 0.32) / Math.max(1, slots - 1));
          const bh = 0.22 + ((lvl + b * 3) % 3) * 0.045;
          const bCol = bookPalette[(lvl * 7 + b) % bookPalette.length];
          addLocalBox(buckets.matte, x, z, rotationY, bx, sy + 0.025 + bh / 2, 0.04, 0.085, bh, shelfD - 0.16, bCol);
        }
      }
      break;
    }

    case 'wall-painting': {
      const artW = Math.max(width, depth);
      const artH = height;
      const centerY = 1.62;
      addLocalBox(buckets.wood, x, z, rotationY, 0, centerY, 0, artW + 0.08, artH + 0.08, 0.05, OFFICE_PALETTE.woodOakDark);
      addLocalBox(buckets.matte, x, z, rotationY, 0, centerY, 0.025, artW, artH, 0.025, '#f5f2eb');
      const isSunset = prop.variant === 'sunset-hills';
      addLocalBox(buckets.matte, x, z, rotationY, 0, centerY + artH * 0.16, 0.042, artW - 0.14, artH * 0.42, 0.012, isSunset ? '#f59e0b' : '#3b82f6');
      addLocalBox(buckets.matte, x, z, rotationY, -artW * 0.16, centerY - artH * 0.16, 0.044, artW * 0.48, artH * 0.36, 0.014, isSunset ? '#ea580c' : '#1e3a8a');
      addLocalBox(buckets.matte, x, z, rotationY, artW * 0.18, centerY - artH * 0.2, 0.046, artW * 0.42, artH * 0.28, 0.014, isSunset ? '#2d6a4f' : '#0ea5e9');
      addLocalBox(buckets.matte, x, z, rotationY, artW * 0.2, centerY + artH * 0.18, 0.048, 0.18, 0.18, 0.014, '#fef08a');
      break;
    }

    case 'meeting-projector': {
      // Wall-mounted Meeting Room Projection Screen (A03)
      const scrW = Math.max(width, depth);
      const centerY = 1.52;
      // Top roller housing
      addLocalBox(buckets.metal, x, z, rotationY, 0, centerY + height / 2 + 0.05, 0.02, scrW + 0.16, 0.09, 0.1, OFFICE_PALETTE.metalDark);
      // Matte frame
      addLocalBox(buckets.metal, x, z, rotationY, 0, centerY, 0, scrW + 0.08, height + 0.06, 0.04, OFFICE_PALETTE.matteBlack);
      // Projection canvas (emissive slightly in overtime via screens bucket)
      addLocalBox(buckets.screens, x, z, rotationY, 0, centerY, 0.025, scrW, height, 0.016, '#2e3846');
      // Subtle presentation chart bars on screen
      addLocalBox(buckets.matte, x, z, rotationY, -scrW * 0.25, centerY + 0.18, 0.036, scrW * 0.35, 0.09, 0.01, '#60a5fa');
      addLocalBox(buckets.matte, x, z, rotationY, -scrW * 0.22, centerY - 0.12, 0.036, 0.16, 0.34, 0.01, '#34d399');
      addLocalBox(buckets.matte, x, z, rotationY, -scrW * 0.08, centerY - 0.06, 0.036, 0.16, 0.46, 0.01, '#fbbf24');
      addLocalBox(buckets.matte, x, z, rotationY, scrW * 0.06, centerY - 0.02, 0.036, 0.16, 0.54, 0.01, '#f87171');
      break;
    }

    case 'rug': {
      buckets.matte.push({
        pos: [x, 0.014, z],
        scale: [width, 0.014, depth],
        color: prop.color ?? '#d5dbe2',
      });
      break;
    }

    case 'welcome-mat': {
      buckets.matte.push({
        pos: [x, 0.016, z],
        scale: [width, 0.018, depth],
        color: '#2b313a',
      });
      buckets.matte.push({
        pos: [x, 0.026, z],
        scale: [width - 0.18, 0.008, depth - 0.18],
        color: '#3f4754',
      });
      break;
    }

    case 'plant-tall': {
      const potH = 0.38;
      const potW = 0.38;
      buckets.matte.push({
        pos: [x, potH / 2, z],
        scale: [potW, potH, potW],
        color: OFFICE_PALETTE.plantPot,
      });
      buckets.matte.push({
        pos: [x, potH + 0.018, z],
        scale: [potW - 0.08, 0.036, potW - 0.08],
        color: OFFICE_PALETTE.plantSoil,
      });
      buckets.wood.push({
        pos: [x, potH + 0.26, z],
        scale: [0.08, 0.52, 0.08],
        color: '#6e5239',
      });
      const leafY = potH + 0.52;
      buckets.matte.push({
        pos: [x, leafY + 0.14, z],
        scale: [0.48, 0.42, 0.48],
        color: OFFICE_PALETTE.leafDark,
      });
      buckets.matte.push({
        pos: [x + 0.12, leafY + 0.3, z - 0.1],
        scale: [0.36, 0.32, 0.36],
        color: OFFICE_PALETTE.leafMid,
      });
      buckets.matte.push({
        pos: [x - 0.12, leafY + 0.24, z + 0.1],
        scale: [0.32, 0.28, 0.32],
        color: OFFICE_PALETTE.leafLight,
      });
      break;
    }

    case 'plant-small': {
      const potH = 0.3;
      const potW = 0.34;
      buckets.matte.push({
        pos: [x, potH / 2, z],
        scale: [potW, potH, potW],
        color: '#d9c5b2',
      });
      buckets.matte.push({
        pos: [x, potH + 0.16, z],
        scale: [0.44, 0.3, 0.44],
        color: OFFICE_PALETTE.leafMid,
      });
      buckets.matte.push({
        pos: [x + 0.08, potH + 0.28, z - 0.06],
        scale: [0.28, 0.22, 0.28],
        color: OFFICE_PALETTE.leafLight,
      });
      break;
    }

    case 'trash-bin': {
      buckets.metal.push({
        pos: [x, 0.16, z],
        scale: [width, 0.32, depth],
        color: '#464a50',
      });
      buckets.metal.push({
        pos: [x, 0.33, z],
        scale: [width + 0.02, 0.025, depth + 0.02],
        color: OFFICE_PALETTE.metalDark,
      });
      break;
    }

    default:
      break;
  }
}

/**
 * Wall-mounted ventilation fan (A15) with spinning orange voxel blades.
 */
function AnimatedWallFan({ prop }: { prop: PropItem }) {
  const bladesRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (bladesRef.current) {
      bladesRef.current.rotation.z -= Math.min(delta, 0.05) * 6.5;
    }
  });

  const y = prop.height ?? 2.35;
  const rotY = prop.rotationY ?? 0;

  return (
    <group position={[prop.x, y, prop.z]} rotation={[0, rotY, 0]}>
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.04]} scale={[0.14, 0.18, 0.08]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0.04, 0.14]} scale={[0.14, 0.14, 0.16]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0.24, 0.24]} scale={[0.42, 0.03, 0.06]}>
        <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, -0.16, 0.24]} scale={[0.42, 0.03, 0.06]}>
        <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0.2, 0.04, 0.24]} scale={[0.03, 0.42, 0.06]}>
        <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.2, 0.04, 0.24]} scale={[0.03, 0.42, 0.06]}>
        <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.4} metalness={0.5} />
      </mesh>
      <group ref={bladesRef} position={[0, 0.04, 0.23]}>
        <mesh geometry={UNIT_BOX_GEO} scale={[0.34, 0.09, 0.025]}>
          <meshStandardMaterial color={OFFICE_PALETTE.fanOrange} roughness={0.42} />
        </mesh>
        <mesh geometry={UNIT_BOX_GEO} scale={[0.09, 0.34, 0.025]}>
          <meshStandardMaterial color={OFFICE_PALETTE.fanOrange} roughness={0.42} />
        </mesh>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.02]} scale={[0.09, 0.09, 0.03]}>
          <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.5} />
        </mesh>
      </group>
    </group>
  );
}

export function OfficeEnvironment() {
  const { gl } = useThree();
  const lightingMode = useGameStore((s) => s.lightingMode);
  const lightingPreset = getLightingPreset(lightingMode);
  const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const textures = useMemo(() => {
    const carpet = createCarpetTileTexture(maxAniso);
    // ShapeGeometry uses world-meter UVs, so repeat sets tiles-per-meter (~0.65 = ~0.77m tile grid)
    carpet.repeat.set(0.65, 0.65);

    const stone = createStoneFloorTexture(maxAniso);
    stone.repeat.set(4, 2.5);

    return {
      carpet,
      stone,
      windowView: createWindowBackdropTexture(),
    };
  }, [maxAniso]);

  useEffect(() => {
    return () => {
      textures.carpet.dispose();
      textures.stone.dispose();
      textures.windowView.dispose();
    };
  }, [textures]);

  // Curved NW architectural floor & extruded diorama plinth geometries
  const { floorGeo, plinthGeo } = useMemo(() => {
    const floorShape = createOfficeFootprintShape(0);
    const fGeo = new THREE.ShapeGeometry(floorShape, 24);

    const plinthShape = createOfficeFootprintShape(-0.22);
    const pGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.44,
      bevelEnabled: false,
      curveSegments: 24,
    });
    return { floorGeo: fGeo, plinthGeo: pGeo };
  }, []);

  useEffect(() => {
    return () => {
      floorGeo.dispose();
      plinthGeo.dispose();
    };
  }, [floorGeo, plinthGeo]);

  const buckets = useMemo(() => {
    const b: VoxelBuckets = {
      matte: [],
      wood: [],
      metal: [],
      screens: [],
      emissive: [],
      glass: [],
    };

    if (OFFICE_MAP_DATA.curvedCorner) {
      buildCurvedNwFacade(OFFICE_MAP_DATA.curvedCorner, b);
    }
    for (const wall of OFFICE_MAP_DATA.walls) {
      buildWallVoxels(wall, b);
    }
    for (const desk of OFFICE_MAP_DATA.desks) {
      buildDeskVoxels(desk, b);
    }
    for (const prop of OFFICE_MAP_DATA.props) {
      buildPropVoxels(prop, b);
    }

    return b;
  }, []);

  const glassBoxes = useMemo<VoxelBoxSpec[]>(
    () => buckets.glass.map((g) => ({ ...g, color: '#cde3f5' })),
    [buckets],
  );

  const wallFans = useMemo(
    () => OFFICE_MAP_DATA.props.filter((p) => p.kind === 'wall-fan'),
    [],
  );

  return (
    <group name="office-environment">
      {/* Curved-NW Architectural Diorama Base Plinth (sits cleanly from y=-0.44 to y=0) */}
      <mesh
        geometry={plinthGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.44, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={OFFICE_PALETTE.plinthBase}
          roughness={0.86}
          metalness={0.08}
        />
      </mesh>

      {/* Main Geometric Grey Carpet Tile Floor (#626568, curved NW contour) */}
      <mesh
        geometry={floorGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.002, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          map={textures.carpet}
          color="#ffffff"
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {/* A04 Coffee Corner / Pantry Smooth Pale Light-Stone Floor (#D8D8D3) */}
      {(() => {
        const zA04 = OFFICE_MAP_DATA.zones.find((z) => z.id === 'A04');
        if (!zA04) return null;
        const w = zA04.maxX - zA04.minX - 0.2;
        const d = zA04.maxZ - zA04.minZ - 0.15;
        return (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[(zA04.minX + zA04.maxX) / 2 + 0.08, 0.018, (zA04.minZ + zA04.maxZ) / 2]}
            receiveShadow
          >
            <planeGeometry args={[w, d]} />
            <meshStandardMaterial
              map={textures.stone}
              color="#ffffff"
              roughness={0.76}
              metalness={0.04}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-1}
            />
          </mesh>
        );
      })()}

      {/* A01 Entry / Reception Smooth Pale Light-Stone Floor (#D8D8D3) */}
      {(() => {
        const zA01 = OFFICE_MAP_DATA.zones.find((z) => z.id === 'A01');
        if (!zA01) return null;
        const w = zA01.maxX - zA01.minX - 0.2;
        const d = zA01.maxZ - zA01.minZ - 0.2;
        return (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[(zA01.minX + zA01.maxX) / 2 - 0.08, 0.018, (zA01.minZ + zA01.maxZ) / 2 - 0.08]}
            receiveShadow
          >
            <planeGeometry args={[w, d]} />
            <meshStandardMaterial
              map={textures.stone}
              color="#ffffff"
              roughness={0.76}
              metalness={0.04}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-1}
            />
          </mesh>
        );
      })()}

      {/* Soft Daylight Horizon Backdrop outside North Glazed Windows (dynamically sized to WORLD_WIDTH) */}
      <mesh position={[0, 1.5, -OFFICE_MAP_DATA.halfDepth - 0.18]}>
        <planeGeometry args={[OFFICE_MAP_DATA.width, 2.45]} />
        <meshBasicMaterial map={textures.windowView} color={lightingPreset.windowTint} />
      </mesh>

      {/* Instanced Static Voxel Geometry Batches */}
      <VoxelInstancedGroup boxes={buckets.matte} roughness={0.86} metalness={0.03} />
      <VoxelInstancedGroup boxes={buckets.wood} roughness={0.62} metalness={0.04} />
      <VoxelInstancedGroup boxes={buckets.metal} roughness={0.34} metalness={0.62} />
      {/* Powered-off matte dark grey displays by default (emissiveIntensity = 0) */}
      <VoxelInstancedGroup
        boxes={buckets.screens}
        roughness={0.28}
        metalness={0.12}
        emissive={lightingPreset.screenEmissiveColor}
        emissiveIntensity={lightingPreset.screenBaseIntensity}
        castShadow={false}
      />
      <VoxelInstancedGroup
        boxes={buckets.emissive}
        roughness={0.3}
        metalness={0}
        emissive="#fff1d6"
        emissiveIntensity={lightingMode === 'overtime' ? 1.25 : 0.75}
        castShadow={false}
        receiveShadow={false}
      />

      {/* Architectural Glazing & Curved NW Curtain Wall Glass Panes (Single Instanced Draw Call) */}
      <VoxelInstancedGroup
        boxes={glassBoxes}
        roughness={0.1}
        metalness={0.18}
        transparent
        opacity={0.24}
        depthWrite={false}
        castShadow={false}
        receiveShadow={false}
        renderOrder={2}
      />

      {/* Wall-Mounted Orange Ventilation Fans (A15) */}
      {wallFans.map((fan) => (
        <AnimatedWallFan key={fan.id} prop={fan} />
      ))}
    </group>
  );
}
