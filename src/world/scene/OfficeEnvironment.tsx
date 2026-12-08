import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { type DeskConflictContext } from '../../kernel/types/deskPresentation';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import { getLightingPreset } from '../engine/lighting';
import { CORPORATE_COZY_PALETTE, hashStringDeterministic } from '../engine/palette';
import { cameraRuntime } from '../engine/playerRuntime';
import { areMicroDetailsVisible, getAmbientAnimationScale, shouldRenderVisualObject } from '../engine/visualLod';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldStore } from '../store/useWorldStore';
import type { CurvedCornerSpec, DeskUnit, PropItem, WallSegment } from '../types/worldTypes';
import { buildFoliageCluster, buildSteppedPot, deriveToneRamp, voxelBox } from '../engine/voxelStyle';
import { VoxelInstancedGroup, type VoxelBoxSpec } from './VoxelInstancedGroup';
import {
  createCarpetTileTexture,
  createWoodFloorTexture,
  createWindowBackdropTexture,
  getSharedFurnitureShadowMaterial,
  OFFICE_PALETTE,
  UNIT_BOX_GEO,
  UNIT_PLANE_GEO,
} from './voxelMaterials';

interface VoxelBuckets {
  matte: VoxelBoxSpec[];
  wood: VoxelBoxSpec[];
  metal: VoxelBoxSpec[];
  screens: VoxelBoxSpec[];
  emissive: VoxelBoxSpec[];
  foliage: VoxelBoxSpec[];
  glass: Array<{
    pos: [number, number, number];
    scale: [number, number, number];
    rotY?: number;
  }>;
}

const _shadowDummy = new THREE.Object3D();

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
  finish: Pick<VoxelBoxSpec, 'primitive' | 'material' | 'detail'> = {},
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
    ...finish,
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
    // Enhanced with dark slate perimeter frames, mid-height horizontal transom, and brushed silver glazing beads
    const alongX = width >= depth;
    const span = alongX ? width : depth;
    const curbH = 0.28;
    const headerH = 0.14;
    const glassH = Math.max(0.4, height - curbH - headerH);
    const glassY = curbH + glassH / 2;

    // Bottom dark metal curb + subtle silver top bead
    buckets.metal.push({
      pos: [x, curbH / 2, z],
      scale: [width, curbH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    buckets.metal.push({
      pos: [x, curbH + 0.012, z],
      scale: [alongX ? width : width * 0.78, 0.022, alongX ? depth * 0.78 : depth],
      color: OFFICE_PALETTE.metalSilver,
    });
    // Top header beam
    buckets.metal.push({
      pos: [x, height - headerH / 2, z],
      scale: [width, headerH, depth],
      color: OFFICE_PALETTE.metalDark,
    });
    // Mid-height horizontal architectural transom rail
    if (height >= 2.0) {
      buckets.metal.push({
        pos: [x, 1.48, z],
        scale: [alongX ? width : width * 0.56, 0.045, alongX ? depth * 0.56 : depth],
        color: OFFICE_PALETTE.metalDark,
      });
    }
    const panels = Math.max(1, Math.round(span / 1.4));
    for (let i = 0; i <= panels; i += 1) {
      const offset = -span / 2 + (span * i) / panels;
      buckets.metal.push({
        pos: [alongX ? x + offset : x, height / 2, alongX ? z : z + offset],
        scale: [alongX ? 0.068 : width * 0.76, height, alongX ? depth * 0.76 : 0.068],
        color: OFFICE_PALETTE.metalDark,
      });
      // Subtle vertical silver reveal strip on interior mullions
      if (i > 0 && i < panels) {
        buckets.metal.push({
          pos: [alongX ? x + offset : x, glassY, alongX ? z : z + offset],
          scale: [alongX ? 0.022 : width * 0.82, glassH - 0.08, alongX ? depth * 0.82 : 0.022],
          color: OFFICE_PALETTE.metalSilver,
        });
      }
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
        pos: [alongX ? x : x + 0.11, height - headerH - 0.08, alongX ? z + 0.11 : z],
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

  // Standard solid or cutaway architectural wall (Corporate Cozy warm off-white or matte dark)
  const wallColor = wall.color ?? OFFICE_PALETTE.wallWarmWhite;
  const isDarkFeature =
    wallColor.toLowerCase() === OFFICE_PALETTE.matteBlack.toLowerCase() || wallColor.toLowerCase() === '#17191b';

  buckets.matte.push({
    pos: [x, height / 2, z],
    scale: [width, height, depth],
    color: wallColor,
  });

  // Flush architectural baseboard trim (0.11m tall, subtle flush overhang, zero corridor intrusion)
  buckets.matte.push({
    pos: [x, 0.055, z],
    scale: [width + 0.016, 0.11, depth + 0.016],
    color: isDarkFeature ? '#101214' : CORPORATE_COZY_PALETTE.wallsAndMetals.secondaryWall,
  });
  buckets.wood.push({
    pos: [x, 0.112, z],
    scale: [width + 0.018, 0.016, depth + 0.018],
    color: isDarkFeature ? OFFICE_PALETTE.woodOakDark : OFFICE_PALETTE.woodOakGrain,
  });

  // Dark cutaway top cap
  buckets.matte.push({
    pos: [x, height + 0.025, z],
    scale: [width + 0.01, 0.05, depth + 0.01],
    color: isDarkFeature ? '#25282c' : OFFICE_PALETTE.wallCutawayTop,
  });

  // Optional Burnt-Orange architectural accent panel on the North face (A05 South wall)
  if (wall.accentNorthColor) {
    buckets.matte.push({
      pos: [x, height * 0.5, z - depth / 2 - 0.012],
      scale: [width - 0.16, height - 0.16, 0.024],
      color: wall.accentNorthColor,
    });
  }

  // Selective Corporate Cozy wainscoting & acoustic wood slats on key focal walls (flush <= 0.02m, zero collision impact)
  if (wall.id === 'part-reception-divider') {
    // A01 Reception dark privacy wall: warm vertical oak slats + subtle burnt-orange trim band facing South (+Z)
    const slatCount = 18;
    for (let i = 0; i < slatCount; i++) {
      const sx = x - width / 2 + 0.25 + ((width - 0.5) * i) / (slatCount - 1);
      buckets.wood.push({
        pos: [sx, height * 0.5, z + depth / 2 + 0.012],
        scale: [0.065, height - 0.24, 0.022],
        color: i % 2 === 0 ? OFFICE_PALETTE.woodOak : OFFICE_PALETTE.woodOakLight,
      });
    }
    buckets.matte.push({
      pos: [x, height - 0.14, z + depth / 2 + 0.016],
      scale: [width - 0.2, 0.045, 0.018],
      color: OFFICE_PALETTE.burntOrange,
    });
  } else if (wall.id === 'part-a04-east-north' || wall.id === 'part-a04-east-south') {
    // A04 Coffee Corner archway framing walls: warm oak lower wainscoting + burnt-orange trim rail
    buckets.wood.push({
      pos: [x, 0.54, z],
      scale: [width + 0.024, 0.84, depth - 0.06],
      color: OFFICE_PALETTE.woodOak,
    });
    buckets.wood.push({
      pos: [x, 0.98, z],
      scale: [width + 0.032, 0.045, depth - 0.04],
      color: OFFICE_PALETTE.woodOakDark,
    });
    // Clean archway jamb trim facing the open A04 doorway
    const jambZ = wall.id === 'part-a04-east-north' ? z + depth / 2 : z - depth / 2;
    buckets.wood.push({
      pos: [x, height / 2, jambZ],
      scale: [width + 0.02, height, 0.055],
      color: OFFICE_PALETTE.woodOakDark,
    });
  } else if (wall.id === 'part-a04-a03') {
    // South wall of A04 Coffee Corner: subtle warm-oak wainscot trim strip on North face (-Z)
    buckets.wood.push({
      pos: [x, 0.92, z - depth / 2 - 0.012],
      scale: [width - 0.24, 0.055, 0.022],
      color: OFFICE_PALETTE.woodOakGrain,
    });
    buckets.matte.push({
      pos: [x, 0.5, z - depth / 2 - 0.008],
      scale: [width - 0.24, 0.78, 0.016],
      color: CORPORATE_COZY_PALETTE.wallsAndMetals.secondaryWall,
    });
  }
}

function buildDeskVoxels(desk: DeskUnit, buckets: VoxelBuckets) {
  const { x, z, width, depth, hasLaptop, isExecutive, laptopOffsets } = desk;
  const height = isExecutive ? 0.76 : 0.75;
  const rotY = desk.rotationY ?? 0;
  const variant = renderBindings.getDeskVariantForId(desk.id);
  const variantMeta = renderBindings.deskVariantMeta[variant];

  if (isExecutive) {
    // A05 Executive Desk: dark charcoal pedestal body + layered warm oak desktop + silver pulls
    addLocalBox(buckets.wood, x, z, rotY, 0, height - 0.02, 0, width, 0.04, depth, OFFICE_PALETTE.woodOakLight);
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      height - 0.055,
      0,
      width - 0.02,
      0.032,
      depth - 0.02,
      OFFICE_PALETTE.woodOakGrain,
      { material: 'walnut' },
    );
    // Executive leather blotter pad
    addLocalBox(buckets.matte, x, z, rotY, 0, height + 0.004, 0.08, 0.86, 0.008, 0.36, '#23272e', {
      primitive: 'panel',
      material: 'leather',
    });
    // Left & right matte dark pedestal drawers with brushed silver handles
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
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotY,
        sx,
        height - 0.2,
        -depth / 2 + 0.035,
        0.14,
        0.02,
        0.02,
        OFFICE_PALETTE.metalSilver,
      );
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotY,
        sx,
        height - 0.42,
        -depth / 2 + 0.035,
        0.14,
        0.02,
        0.02,
        OFFICE_PALETTE.metalSilver,
      );
    }
    // Dark front modesty panel (on +Z side facing lounge) with warm oak inset trim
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
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      (height - 0.07) * 0.62,
      depth / 2 - 0.045,
      width - 1.1,
      0.045,
      0.016,
      OFFICE_PALETTE.woodOakDark,
    );
  } else {
    // Corporate Cozy A02 Workstation: Layered Warm Oak desktop + chamfered bevel + dark slate legs + crossbars + under-desk drawer pedestal
    // Top oak slab (#E5CFA9) + darker beveled underside lip (#C7A676)
    addLocalBox(buckets.wood, x, z, rotY, 0, height - 0.018, 0, width, 0.036, depth, OFFICE_PALETTE.woodOak);
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      height - 0.048,
      0,
      width - 0.025,
      0.026,
      depth - 0.025,
      OFFICE_PALETTE.woodOakGrain,
    );
    // Subtle front oak highlight edge
    addLocalBox(
      buckets.wood,
      x,
      z,
      rotY,
      0,
      height - 0.012,
      depth / 2 - 0.008,
      width - 0.02,
      0.016,
      0.016,
      OFFICE_PALETTE.woodOakLight,
    );

    // Recessed cable grommet at back edge of desktop
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0,
      height + 0.003,
      -depth / 2 + 0.075,
      0.16,
      0.008,
      0.055,
      OFFICE_PALETTE.metalDark,
      { primitive: 'panel' },
    );

    // Dark slate metal under-frame beam & rear modesty crossbar
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0,
      height - 0.084,
      0,
      width - 0.12,
      0.045,
      depth - 0.22,
      OFFICE_PALETTE.metalDark,
    );
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0,
      0.2,
      -depth / 2 + 0.09,
      width - 0.18,
      0.036,
      0.036,
      OFFICE_PALETTE.metalDark,
    );

    // 4 dark slate metal legs with side crossbar rails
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
          0.052,
          height - 0.0625,
          0.052,
          OFFICE_PALETTE.metalDark,
        );
      }
      addLocalBox(buckets.metal, x, z, rotY, sx, 0.18, 0, 0.035, 0.035, depth - 0.18, OFFICE_PALETTE.metalSecondary);
    }

    // Compact 2-drawer under-desk pedestal tucked cleanly on right side (strictly inside desk footprint)
    const pedX = width / 2 - 0.27;
    addLocalBox(buckets.matte, x, z, rotY, pedX, 0.34, -0.02, 0.3, 0.56, depth - 0.18, OFFICE_PALETTE.metalSecondary);
    // Drawer separator seam + two brushed silver pulls
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      pedX,
      0.35,
      depth / 2 - 0.105,
      0.28,
      0.014,
      0.014,
      OFFICE_PALETTE.matteBlack,
    );
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      pedX,
      0.48,
      depth / 2 - 0.098,
      0.11,
      0.018,
      0.022,
      OFFICE_PALETTE.metalSilver,
    );
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      pedX,
      0.22,
      depth / 2 - 0.098,
      0.11,
      0.018,
      0.022,
      OFFICE_PALETTE.metalSilver,
    );
  }

  // Multi-scale desktop monitor with stylized voxel UI + detailed keyboard & mouse
  if (desk.hasMonitor && !desk.isExecutive) {
    // Monitor stand base, brushed silver neck trim & VESA mount
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.012, -0.19, 0.24, 0.022, 0.16, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.125, -0.21, 0.056, 0.2, 0.048, OFFICE_PALETTE.metalDark);
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.125, -0.183, 0.026, 0.14, 0.01, OFFICE_PALETTE.metalSilver);

    // Layered dark bezel casing + subtle lower chin
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.285, -0.175, 0.58, 0.33, 0.043, OFFICE_PALETTE.matteBlack, {
      primitive: 'panel',
      material: 'mattePlastic',
    });
    addLocalBox(buckets.metal, x, z, rotY, 0, height + 0.132, -0.165, 0.58, 0.028, 0.036, OFFICE_PALETTE.metalDark);
    // Micro green power LED on bottom-right bezel
    addLocalBox(
      buckets.emissive,
      x,
      z,
      rotY,
      0.24,
      height + 0.132,
      -0.145,
      0.016,
      0.012,
      0.008,
      CORPORATE_COZY_PALETTE.screens.ledGreen,
      { detail: true },
    );

    // Monitor screen canvas (instanced in buckets.screens)
    addLocalBox(buckets.screens, x, z, rotY, 0, height + 0.292, -0.154, 0.52, 0.27, 0.012, OFFICE_PALETTE.laptopScreen);

    // Stylized voxel UI blocks on screen (varies by desk variant theme: code, charts, dashboard, design, docs)
    const { codeAccentA, codeAccentB, chartAccentA, dashAccent, codeBg } = CORPORATE_COZY_PALETTE.screens;
    if (variantMeta.screenTheme === 'code') {
      // Sidebar + staggered code lines
      addLocalBox(buckets.matte, x, z, rotY, -0.19, height + 0.292, -0.145, 0.09, 0.22, 0.006, codeBg);
      addLocalBox(buckets.matte, x, z, rotY, 0.01, height + 0.36, -0.145, 0.22, 0.024, 0.006, codeAccentA);
      addLocalBox(buckets.matte, x, z, rotY, 0.05, height + 0.315, -0.145, 0.18, 0.022, 0.006, codeAccentB);
      addLocalBox(buckets.matte, x, z, rotY, -0.02, height + 0.27, -0.145, 0.16, 0.022, 0.006, chartAccentA);
      addLocalBox(buckets.matte, x, z, rotY, 0.06, height + 0.225, -0.145, 0.2, 0.022, 0.006, codeAccentA);
    } else if (variantMeta.screenTheme === 'charts' || variantMeta.screenTheme === 'dashboard') {
      // Dashboard header + bar chart columns
      addLocalBox(buckets.matte, x, z, rotY, 0, height + 0.375, -0.145, 0.44, 0.032, 0.006, codeBg);
      addLocalBox(buckets.matte, x, z, rotY, -0.14, height + 0.245, -0.145, 0.06, 0.09, 0.006, codeAccentA);
      addLocalBox(buckets.matte, x, z, rotY, -0.05, height + 0.265, -0.145, 0.06, 0.13, 0.006, codeAccentB);
      addLocalBox(buckets.matte, x, z, rotY, 0.04, height + 0.285, -0.145, 0.06, 0.17, 0.006, chartAccentA);
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotY,
        0.14,
        height + 0.255,
        -0.145,
        0.08,
        0.11,
        0.006,
        OFFICE_PALETTE.burntOrangeLight,
      );
    } else if (variantMeta.screenTheme === 'design') {
      // Artboard canvas + palette swatches
      addLocalBox(buckets.matte, x, z, rotY, -0.04, height + 0.295, -0.145, 0.28, 0.19, 0.006, '#e5e7eb');
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotY,
        -0.05,
        height + 0.305,
        -0.141,
        0.12,
        0.11,
        0.005,
        OFFICE_PALETTE.burntOrange,
      );
      addLocalBox(buckets.matte, x, z, rotY, 0.18, height + 0.34, -0.145, 0.07, 0.05, 0.006, codeAccentA);
      addLocalBox(buckets.matte, x, z, rotY, 0.18, height + 0.26, -0.145, 0.07, 0.05, 0.006, chartAccentA);
    } else {
      // Clean document / executive layout
      addLocalBox(buckets.matte, x, z, rotY, -0.08, height + 0.355, -0.145, 0.24, 0.03, 0.006, '#dce6f2');
      addLocalBox(buckets.matte, x, z, rotY, -0.02, height + 0.305, -0.145, 0.36, 0.02, 0.006, dashAccent);
      addLocalBox(buckets.matte, x, z, rotY, -0.05, height + 0.26, -0.145, 0.3, 0.02, 0.006, codeBg);
      addLocalBox(buckets.matte, x, z, rotY, 0.15, height + 0.225, -0.145, 0.1, 0.036, 0.006, codeAccentB);
    }

    // Mechanical keyboard body + keycap clusters + spacebar + orange Esc/Enter accents
    addLocalBox(buckets.metal, x, z, rotY, -0.05, height + 0.017, 0.1, 0.37, 0.02, 0.135, '#2b3038', {
      primitive: 'panel',
      material: 'mattePlastic',
    });
    addLocalBox(buckets.matte, x, z, rotY, -0.06, height + 0.029, 0.085, 0.28, 0.01, 0.075, '#dedbd3');
    for (const keyRow of [0.061, 0.085, 0.109]) {
      for (let key = 0; key < 9; key++) {
        addLocalBox(
          buckets.matte,
          x,
          z,
          rotY,
          -0.184 + key * 0.031,
          height + 0.034,
          keyRow,
          0.026,
          0.009,
          0.018,
          key === 8 ? '#c7c9c6' : '#eeeae2',
          { primitive: 'box', detail: true },
        );
      }
    }
    addLocalBox(buckets.matte, x, z, rotY, -0.06, height + 0.029, 0.142, 0.14, 0.01, 0.022, '#d5d1c8');
    // Orange Esc key & Enter accent
    addLocalBox(
      buckets.matte,
      x,
      z,
      rotY,
      -0.205,
      height + 0.03,
      0.058,
      0.026,
      0.012,
      0.024,
      OFFICE_PALETTE.burntOrange,
    );
    addLocalBox(buckets.matte, x, z, rotY, 0.095, height + 0.03, 0.1, 0.038, 0.012, 0.026, OFFICE_PALETTE.burntOrange);
    // Sculpted voxel mouse + scroll wheel accent
    addLocalBox(
      buckets.metal,
      x,
      z,
      rotY,
      0.235,
      height + 0.019,
      0.105,
      0.066,
      0.025,
      0.102,
      OFFICE_PALETTE.metalDark,
      { primitive: 'soft', material: 'mattePlastic' },
    );
    addLocalBox(
      buckets.matte,
      x,
      z,
      rotY,
      0.235,
      height + 0.032,
      0.082,
      0.014,
      0.008,
      0.024,
      OFFICE_PALETTE.metalSilver,
      { detail: true },
    );
  } else if (hasLaptop) {
    const offsets = laptopOffsets && laptopOffsets.length > 0 ? laptopOffsets : [{ x: 0, z: 0.08, facingYaw: 0 }];
    for (const off of offsets) {
      const lyaw = rotY + off.facingYaw;
      const wx = x + off.x;
      const wz = z + off.z;
      // Laptop keyboard base + metallic hinge + keycap cluster
      addLocalBox(buckets.metal, wx, wz, lyaw, 0, height + 0.016, 0, 0.38, 0.03, 0.26, OFFICE_PALETTE.laptopBody, {
        primitive: 'panel',
        material: 'brushedMetal',
      });
      addLocalBox(buckets.matte, wx, wz, lyaw, 0, height + 0.033, 0.01, 0.31, 0.008, 0.14, '#242930');
      addLocalBox(
        buckets.metal,
        wx,
        wz,
        lyaw,
        0,
        height + 0.032,
        -0.115,
        0.28,
        0.018,
        0.024,
        OFFICE_PALETTE.metalSilver,
      );
      // Laptop lid frame
      addLocalBox(buckets.metal, wx, wz, lyaw, 0, height + 0.14, -0.12, 0.38, 0.23, 0.031, OFFICE_PALETTE.laptopBody, {
        primitive: 'panel',
        material: 'brushedMetal',
      });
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
        color: '#f8f3e9',
        primitive: 'panel',
        material: 'stone',
      });
      // Warm light-oak recessed front accent panel facing South entrance (+Z)
      buckets.wood.push({
        pos: [x, height * 0.44, z + depth / 2 + 0.015],
        scale: [width * 0.72, height * 0.46, 0.03],
        color: OFFICE_PALETTE.woodOak,
        primitive: 'panel',
      });
      for (let index = 1; index < 10; index++) {
        buckets.wood.push({
          pos: [x + width * 0.072 * (index - 5), height * 0.44, z + depth / 2 + 0.033],
          scale: [0.013, height * 0.42, 0.008],
          color: OFFICE_PALETTE.woodOakGrain,
          material: 'walnut',
          primitive: 'box',
          detail: true,
        });
      }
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
        color: '#d9d6cb',
        primitive: 'panel',
        material: 'stone',
      });
      for (const side of [-1, 1]) {
        buckets.matte.push({
          pos: [x + width * 0.22 * side, 0.45, z + depth / 2 + 0.011],
          scale: [width * 0.42, 0.66, 0.026],
          color: '#dfddd1',
          primitive: 'panel',
          material: 'paintedWood',
        });
        buckets.metal.push({
          pos: [x + width * 0.128 * side, 0.69, z + depth / 2 + 0.035],
          scale: [0.145, 0.016, 0.021],
          color: '#a28a67',
          material: 'brushedMetal',
        });
      }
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
      // Upgraded Corporate Cozy Espresso Coffee Machine (brushed metal body, dual spouts, drip tray, top cup warmer)
      const cmAnchor = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'coffee-machine');
      const cmX = cmAnchor ? cmAnchor.x : x + width / 2 - 0.85;
      // Main dark slate espresso housing + brushed silver front fascia
      buckets.metal.push({
        pos: [cmX, 1.12, z - 0.05],
        scale: [0.46, 0.42, 0.34],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.metal.push({
        pos: [cmX, 1.24, z + 0.125],
        scale: [0.42, 0.14, 0.03],
        color: OFFICE_PALETTE.metalSilver,
      });
      // Dual espresso brew spouts
      buckets.metal.push({
        pos: [cmX - 0.07, 1.13, z + 0.11],
        scale: [0.045, 0.07, 0.045],
        color: OFFICE_PALETTE.matteBlack,
      });
      buckets.metal.push({
        pos: [cmX + 0.07, 1.13, z + 0.11],
        scale: [0.045, 0.07, 0.045],
        color: OFFICE_PALETTE.matteBlack,
      });
      // Stainless drip tray at counter surface
      buckets.metal.push({
        pos: [cmX, 0.93, z + 0.12],
        scale: [0.42, 0.036, 0.14],
        color: OFFICE_PALETTE.metalSilver,
      });
      // Top cup warmer guard rail + stacked ceramic mugs
      buckets.metal.push({
        pos: [cmX, 1.35, z - 0.05],
        scale: [0.42, 0.025, 0.3],
        color: OFFICE_PALETTE.metalSilver,
      });
      buckets.matte.push({
        pos: [cmX - 0.1, 1.39, z - 0.04],
        scale: [0.08, 0.08, 0.08],
        color: '#f6f4ef',
      });
      buckets.matte.push({
        pos: [cmX + 0.02, 1.39, z - 0.05],
        scale: [0.08, 0.08, 0.08],
        color: OFFICE_PALETTE.burntOrangeLight,
      });
      buckets.matte.push({
        pos: [cmX + 0.12, 1.39, z - 0.04],
        scale: [0.08, 0.08, 0.08],
        color: '#f6f4ef',
      });
      // Waiting mug beside machine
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
      // Top highlight cornice & subtle cabinet door divider seams
      buckets.matte.push({
        pos: [x, 2.24, z - 0.11],
        scale: [width + 0.02, 0.035, 0.42],
        color: OFFICE_PALETTE.burntOrangeMid,
      });
      const doorCount = 6;
      for (let i = 1; i < doorCount; i++) {
        const dx = -width / 2 + (width * i) / doorCount;
        buckets.matte.push({
          pos: [x + dx, 1.92, z + 0.095],
          scale: [0.018, 0.6, 0.015],
          color: OFFICE_PALETTE.burntOrangeDeep,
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
      // A09: 3-Seat Corporate Cozy Upholstered Sofa facing North (-Z)
      const col = '#a8b5a6';
      const tone = deriveToneRamp(col);
      const seam = '#7c8c80';
      for (const sx of [-width / 2 + 0.14, width / 2 - 0.14]) {
        for (const sz of [-depth / 2 + 0.14, depth / 2 - 0.14]) {
          buckets.wood.push({
            pos: [x + sx, 0.08, z + sz],
            scale: [0.068, 0.16, 0.068],
            color: OFFICE_PALETTE.woodOakDark,
            primitive: 'chamfer',
          });
        }
      }
      // Tailored wood trim rail + upholstered base frame + 3 distinct beveled seat cushions
      buckets.wood.push({
        pos: [x, 0.165, z],
        scale: [width - 0.04, 0.036, depth - 0.04],
        color: OFFICE_PALETTE.woodOak,
        primitive: 'chamfer',
      });
      buckets.matte.push({
        pos: [x, 0.25, z],
        scale: [width, 0.14, depth],
        color: '#7c8b80',
        primitive: 'bevel',
        material: 'fabric',
      });
      const cushionW = (width - 0.38) / 3;
      for (let i = -1; i <= 1; i++) {
        buckets.matte.push({
          pos: [x + i * (cushionW + 0.02), 0.37, z - 0.04],
          scale: [cushionW - 0.02, 0.128, depth - 0.24],
          color: i === 0 ? tone.light : col,
          primitive: 'bevel',
          material: 'fabric',
        });
      }
      // Backrest (on +Z side since sofa backs against Z06 South wall)
      buckets.matte.push({
        pos: [x, 0.62, z + depth / 2 - 0.11],
        scale: [width, 0.48, 0.18],
        color: seam,
        primitive: 'bevel',
        material: 'fabric',
      });
      for (let i = -1; i <= 1; i++) {
        const center = x + i * (cushionW + 0.02);
        buckets.matte.push(
          {
            pos: [center, 0.65, z + depth / 2 - 0.23],
            scale: [cushionW - 0.025, 0.4, 0.16],
            color: col,
            primitive: 'bevel',
            material: 'fabric',
          },
          {
            pos: [center, 0.35, z - depth / 2 + 0.076],
            scale: [cushionW - 0.1, 0.008, 0.008],
            color: seam,
            material: 'fabric',
            primitive: 'box',
            detail: true,
          },
        );
      }
      for (const [side, color] of [
        [-1, '#c28466'],
        [1, '#e3d5be'],
      ] as const) {
        buckets.matte.push({
          pos: [x + side * (width / 2 - 0.37), 0.565, z + depth / 2 - 0.37],
          scale: [0.29, 0.29, 0.105],
          rotX: -0.25,
          rotZ: side * 0.16,
          color,
          primitive: 'bevel',
          material: 'fabric',
        });
      }
      // Crisp squared-bevel armrests
      for (const sx of [-width / 2 + 0.1, width / 2 - 0.1]) {
        buckets.matte.push({
          pos: [x + sx, 0.5, z - 0.03],
          scale: [0.18, 0.36, depth - 0.08],
          color: tone.mid,
          primitive: 'bevel',
          material: 'fabric',
        });
      }
      break;
    }

    case 'gomoku-table': {
      // A11: Sculpted Pale-Wood Lounge Coffee Table in Z06 hosting the interactive 9x9 Gomoku Board
      const topY = height ?? 0.46;
      // Central oak pedestal & crossed plinth feet
      buckets.wood.push({
        pos: [x, (topY - 0.06) / 2, z],
        scale: [0.16, topY - 0.06, 0.16],
        color: OFFICE_PALETTE.woodOakDark,
        primitive: 'chamfer',
      });
      buckets.wood.push({
        pos: [x, 0.036, z],
        scale: [0.54, 0.052, 0.12],
        color: OFFICE_PALETTE.woodOakDark,
        primitive: 'chamfer',
      });
      buckets.wood.push({
        pos: [x, 0.036, z],
        scale: [0.12, 0.052, 0.54],
        color: OFFICE_PALETTE.woodOakDark,
        primitive: 'chamfer',
      });
      // Stepped faceted octagonal-silhouette blocky oak tabletop (crisp voxel aesthetic)
      buckets.wood.push(
        {
          pos: [x, topY - 0.048, z],
          scale: [width * 0.92, 0.042, depth * 0.92],
          color: OFFICE_PALETTE.woodOakGrain,
          primitive: 'chamfer',
        },
        {
          pos: [x, topY - 0.02, z],
          scale: [width * 0.98, 0.038, depth * 0.74],
          color: OFFICE_PALETTE.woodOakLight,
          primitive: 'chamfer',
        },
        {
          pos: [x, topY - 0.02, z],
          scale: [width * 0.74, 0.038, depth * 0.98],
          color: OFFICE_PALETTE.woodOakLight,
          primitive: 'chamfer',
        },
        {
          pos: [x, topY - 0.02, z],
          scale: [width * 0.86, 0.038, depth * 0.86],
          rotY: Math.PI / 4,
          color: OFFICE_PALETTE.woodOak,
          primitive: 'chamfer',
        },
      );
      // Raised 9x9 Gomoku Bamboo Board + frame border + Black & White Voxel Stones
      buckets.wood.push({
        pos: [x, topY + 0.018, z],
        scale: [0.55, 0.034, 0.55],
        color: '#e5c185',
        primitive: 'chamfer',
      });
      for (const offset of [-0.24, 0.24]) {
        buckets.wood.push({
          pos: [x, topY + 0.038, z + offset],
          scale: [0.49, 0.008, 0.014],
          color: '#6b4c2a',
        });
        buckets.wood.push({
          pos: [x + offset, topY + 0.038, z],
          scale: [0.014, 0.008, 0.49],
          color: '#6b4c2a',
        });
      }
      const sampleStones: Array<[number, number, string]> = [
        [-0.07, -0.07, '#1b1f26'],
        [0, 0, '#1b1f26'],
        [0.07, 0.07, '#1b1f26'],
        [-0.07, 0.07, '#f7f4ec'],
        [0.07, -0.07, '#f7f4ec'],
        [0, -0.07, '#f7f4ec'],
      ];
      for (const [sx, sz, col] of sampleStones) {
        buckets.matte.push({
          pos: [x + sx, topY + 0.047, z + sz],
          scale: [0.044, 0.018, 0.044],
          color: col,
          primitive: 'chamfer',
          material: 'ceramic',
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
      // Upgraded multi-scale A02 office multifunction printer: paper cassette, visible white stack, output catch tray, control panel
      buckets.matte.push({
        pos: [x, 0.3, z],
        scale: [width * 0.9, 0.6, depth * 0.9],
        color: '#e5e3de',
      });
      // Lower paper drawer seam + recessed dark pull
      buckets.metal.push({
        pos: [x, 0.2, z + depth * 0.455],
        scale: [width * 0.66, 0.16, 0.018],
        color: OFFICE_PALETTE.metalSilver,
      });
      buckets.metal.push({
        pos: [x, 0.44, z + depth * 0.455],
        scale: [width * 0.66, 0.16, 0.018],
        color: OFFICE_PALETTE.metalSilver,
      });
      // Mid dark output bay + visible white printed paper stack
      buckets.metal.push({
        pos: [x, 0.7, z],
        scale: [width * 0.94, 0.2, depth * 0.92],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.matte.push({
        pos: [x - 0.06, 0.65, z + depth * 0.18],
        scale: [width * 0.44, 0.036, depth * 0.48],
        color: '#faf9f5',
      });
      // Scanner flatbed lid + top ADF document feeder
      buckets.matte.push({
        pos: [x, 0.86, z],
        scale: [width * 0.92, 0.09, depth * 0.9],
        color: OFFICE_PALETTE.wallWarmWhite,
      });
      buckets.matte.push({
        pos: [x - 0.04, 0.935, z - 0.06],
        scale: [width * 0.68, 0.055, depth * 0.56],
        color: '#d9d6cf',
      });
      // Front-right dark control panel console with micro buttons
      buckets.metal.push({
        pos: [x + width * 0.24, 0.89, z + depth * 0.44],
        scale: [0.28, 0.09, 0.09],
        color: OFFICE_PALETTE.matteBlack,
      });
      buckets.screens.push({
        pos: [x + width * 0.21, 0.905, z + depth * 0.488],
        scale: [0.14, 0.048, 0.012],
        color: CORPORATE_COZY_PALETTE.screens.codeAccentA,
      });
      break;
    }

    case 'water-dispenser': {
      // Base plinth + matte housing + recessed tap niche + stepped water jug
      buckets.metal.push({
        pos: [x, 0.035, z],
        scale: [width * 0.82, 0.07, depth * 0.82],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.matte.push({
        pos: [x, 0.49, z],
        scale: [width * 0.86, 0.86, depth * 0.86],
        color: OFFICE_PALETTE.wallWarmWhite,
        primitive: 'bevel',
      });
      buckets.metal.push({
        pos: [x, 0.66, z + depth * 0.37],
        scale: [width * 0.6, 0.24, 0.09],
        color: OFFICE_PALETTE.metalDark,
      });
      // Drip grate + hot (red) & cold (blue) tap levers
      buckets.metal.push({
        pos: [x, 0.56, z + depth * 0.42],
        scale: [width * 0.56, 0.022, 0.08],
        color: OFFICE_PALETTE.metalSilver,
      });
      buckets.matte.push({
        pos: [x - 0.08, 0.72, z + depth * 0.42],
        scale: [0.045, 0.06, 0.04],
        color: '#dc4536',
      });
      buckets.matte.push({
        pos: [x + 0.08, 0.72, z + depth * 0.42],
        scale: [0.045, 0.06, 0.04],
        color: '#3478c6',
      });
      // Jug neck collar + stepped cool blue water carboy
      buckets.matte.push({
        pos: [x, 0.955, z],
        scale: [width * 0.44, 0.07, depth * 0.44],
        color: '#dbe2e8',
        primitive: 'chamfer',
      });
      buckets.matte.push({
        pos: [x, 1.18, z],
        scale: [width * 0.64, 0.39, depth * 0.64],
        color: '#8ecae6',
        primitive: 'bevel',
        material: 'frostedGlass',
      });
      buckets.matte.push({
        pos: [x, 1.39, z],
        scale: [width * 0.52, 0.05, depth * 0.52],
        color: '#b5dff2',
        primitive: 'chamfer',
        material: 'frostedGlass',
      });
      break;
    }

    case 'fridge': {
      // Base kick + brushed stainless refrigerator body + freezer/fridge door relief + dispenser niche
      buckets.metal.push({
        pos: [x, 0.04, z],
        scale: [width * 0.88, 0.08, depth * 0.88],
        color: OFFICE_PALETTE.metalDark,
      });
      buckets.metal.push({
        pos: [x, height / 2 + 0.02, z],
        scale: [width * 0.92, height - 0.04, depth * 0.92],
        color: '#cfd6de',
        primitive: 'bevel',
        material: 'brushedMetal',
      });
      // Upper/lower door seam + dispenser recess
      buckets.metal.push({
        pos: [x, height * 0.64, z + depth * 0.462],
        scale: [width * 0.92, 0.024, 0.02],
        color: '#88929e',
      });
      buckets.metal.push({
        pos: [x - width * 0.14, height * 0.78, z + depth * 0.464],
        scale: [0.22, 0.28, 0.022],
        color: '#2b323b',
      });
      // Brushed vertical door handles with standoff pegs
      buckets.metal.push({
        pos: [x + width * 0.34, height * 0.77, z + depth * 0.485],
        scale: [0.032, 0.32, 0.032],
        color: '#4b5563',
        material: 'brushedMetal',
      });
      buckets.metal.push({
        pos: [x + width * 0.34, height * 0.43, z + depth * 0.485],
        scale: [0.032, 0.44, 0.032],
        color: '#4b5563',
        material: 'brushedMetal',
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
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        0,
        boardY,
        0,
        boardW - 0.08,
        boardH + 0.08,
        0.055,
        OFFICE_PALETTE.metalDark,
      );
      addLocalBox(buckets.matte, x, z, rotationY, 0, boardY, 0, boardW - 0.16, boardH, 0.065, '#f8fafc');
      // Marker tray
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        0,
        boardY - boardH / 2 - 0.02,
        0.055,
        boardW - 0.3,
        0.035,
        0.08,
        OFFICE_PALETTE.metalSilver,
      );
      // 3 Kanban column header strips + Corporate Cozy harmonized sticky notes (both faces readable!)
      const colColors = [
        OFFICE_PALETTE.burntOrange,
        CORPORATE_COZY_PALETTE.screens.codeAccentA,
        CORPORATE_COZY_PALETTE.botanical.baseLeaf,
      ];
      const noteColors = CORPORATE_COZY_PALETTE.stickyNotes;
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
      // Micro dry-erase markers on tray
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        -0.22,
        boardY - boardH / 2 + 0.01,
        0.06,
        0.13,
        0.022,
        0.022,
        OFFICE_PALETTE.burntOrange,
      );
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        -0.02,
        boardY - boardH / 2 + 0.01,
        0.06,
        0.13,
        0.022,
        0.022,
        OFFICE_PALETTE.metalDark,
      );
      break;
    }

    case 'bookshelf': {
      // Multi-color Corporate Cozy voxel bookshelf (layered warm oak + harmonized books + small decor stacks)
      const shelfW = Math.max(width, depth);
      const shelfD = Math.min(width, depth);
      const shelfH = height;
      // Outer oak casing (sides, top, bottom, back)
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        -shelfW / 2 + 0.035,
        shelfH / 2,
        0,
        0.07,
        shelfH,
        shelfD,
        OFFICE_PALETTE.woodOakDark,
      );
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        shelfW / 2 - 0.035,
        shelfH / 2,
        0,
        0.07,
        shelfH,
        shelfD,
        OFFICE_PALETTE.woodOakDark,
      );
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        0,
        shelfH - 0.035,
        0,
        shelfW,
        0.07,
        shelfD,
        OFFICE_PALETTE.woodOakLight,
      );
      addLocalBox(buckets.wood, x, z, rotationY, 0, 0.045, 0, shelfW, 0.09, shelfD, OFFICE_PALETTE.woodOakDark);
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        0,
        shelfH / 2,
        -shelfD / 2 + 0.025,
        shelfW - 0.06,
        shelfH - 0.06,
        0.04,
        OFFICE_PALETTE.woodOakGrain,
      );

      const bookPalette = CORPORATE_COZY_PALETTE.books;
      const levels = 4;
      for (let lvl = 0; lvl < levels; lvl += 1) {
        const sy = 0.09 + ((shelfH - 0.2) / levels) * lvl;
        if (lvl > 0) {
          addLocalBox(
            buckets.wood,
            x,
            z,
            rotationY,
            0,
            sy,
            0,
            shelfW - 0.12,
            0.045,
            shelfD - 0.05,
            OFFICE_PALETTE.woodOak,
          );
        }
        const slots = Math.max(4, Math.floor((shelfW - 0.28) / 0.13));
        for (let b = 0; b < slots; b += 1) {
          const bx = -shelfW / 2 + 0.16 + b * ((shelfW - 0.32) / Math.max(1, slots - 1));
          if ((lvl * 5 + b) % 5 === 4) {
            // Horizontal stacked books or small ceramic accent in empty gap
            if (b % 2 === 0) {
              addLocalBox(
                buckets.matte,
                x,
                z,
                rotationY,
                bx,
                sy + 0.042,
                0.03,
                0.13,
                0.034,
                shelfD - 0.2,
                bookPalette[(lvl + b) % bookPalette.length],
              );
              addLocalBox(
                buckets.matte,
                x,
                z,
                rotationY,
                bx,
                sy + 0.076,
                0.03,
                0.11,
                0.032,
                shelfD - 0.22,
                OFFICE_PALETTE.wallWarmWhite,
              );
            }
            continue;
          }
          const bh = 0.2 + ((lvl * 2 + b * 3) % 4) * 0.038;
          const bw = 0.065 + ((lvl + b) % 3) * 0.012;
          const bCol = bookPalette[(lvl * 7 + b) % bookPalette.length];
          addLocalBox(buckets.matte, x, z, rotationY, bx, sy + 0.025 + bh / 2, 0.04, bw, bh, shelfD - 0.16, bCol);
        }
      }
      break;
    }

    case 'wall-painting': {
      const artW = Math.max(width, depth);
      const artH = height;
      const centerY = 1.62;
      addLocalBox(
        buckets.wood,
        x,
        z,
        rotationY,
        0,
        centerY,
        0,
        artW + 0.08,
        artH + 0.08,
        0.05,
        OFFICE_PALETTE.woodOakDark,
      );
      addLocalBox(buckets.matte, x, z, rotationY, 0, centerY, 0.025, artW, artH, 0.025, '#f5f2eb');
      const isSunset = prop.variant === 'sunset-hills';
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        0,
        centerY + artH * 0.16,
        0.042,
        artW - 0.14,
        artH * 0.42,
        0.012,
        isSunset ? '#f59e0b' : '#3b82f6',
      );
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        -artW * 0.16,
        centerY - artH * 0.16,
        0.044,
        artW * 0.48,
        artH * 0.36,
        0.014,
        isSunset ? '#ea580c' : '#1e3a8a',
      );
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        artW * 0.18,
        centerY - artH * 0.2,
        0.046,
        artW * 0.42,
        artH * 0.28,
        0.014,
        isSunset ? '#2d6a4f' : '#0ea5e9',
      );
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        artW * 0.2,
        centerY + artH * 0.18,
        0.048,
        0.18,
        0.18,
        0.014,
        '#fef08a',
      );
      break;
    }

    case 'meeting-projector': {
      // Wall-mounted Meeting Room Projection Screen (A03)
      const scrW = Math.max(width, depth);
      const centerY = 1.52;
      // Top roller housing
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        0,
        centerY + height / 2 + 0.05,
        0.02,
        scrW + 0.16,
        0.09,
        0.1,
        OFFICE_PALETTE.metalDark,
      );
      // Matte frame
      addLocalBox(
        buckets.metal,
        x,
        z,
        rotationY,
        0,
        centerY,
        0,
        scrW + 0.08,
        height + 0.06,
        0.04,
        OFFICE_PALETTE.matteBlack,
      );
      // Projection canvas (emissive slightly in overtime via screens bucket)
      addLocalBox(buckets.screens, x, z, rotationY, 0, centerY, 0.025, scrW, height, 0.016, '#2e3846');
      // Subtle presentation chart bars on screen
      addLocalBox(
        buckets.matte,
        x,
        z,
        rotationY,
        -scrW * 0.25,
        centerY + 0.18,
        0.036,
        scrW * 0.35,
        0.09,
        0.01,
        '#60a5fa',
      );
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
      // Multi-shade Corporate Cozy indoor plant with handcrafted stepped voxel pot, branched woody trunk & cubic foliage clusters
      const styleHash = hashStringDeterministic(prop.id);
      const potColors = [OFFICE_PALETTE.plantPot, OFFICE_PALETTE.plantPotTerracotta, OFFICE_PALETTE.plantPotSlate];
      const potCol = potColors[styleHash % potColors.length];
      const potH = 0.38;
      const potW = 0.39;
      for (const pBox of buildSteppedPot({
        width: potW,
        height: potH,
        color: potCol,
        soilColor: OFFICE_PALETTE.plantSoil,
      })) {
        buckets.matte.push({
          ...pBox,
          pos: [x + pBox.pos[0], pBox.pos[1], z + pBox.pos[2]],
        });
      }
      // Multi-branch woody trunk with root flare
      buckets.wood.push(
        voxelBox(x, potH + 0.04, z, 0.11, 0.09, 0.11, '#5d432e', { primitive: 'chamfer', material: 'walnut' }),
        voxelBox(x, potH + 0.27, z, 0.072, 0.5, 0.072, '#6b4f38', { primitive: 'chamfer', material: 'walnut' }),
        voxelBox(x + 0.095, potH + 0.46, z - 0.06, 0.044, 0.24, 0.044, '#7a5a40', { primitive: 'chamfer', rotZ: -0.3 }),
        voxelBox(x - 0.088, potH + 0.42, z + 0.07, 0.044, 0.21, 0.044, '#7a5a40', { primitive: 'chamfer', rotZ: 0.28 }),
      );

      const leafY = potH + 0.52;
      const variantType = styleHash % 3;
      if (variantType === 0) {
        // Layered fiddle-leaf cubic clusters
        buckets.foliage.push(
          ...buildFoliageCluster({
            x,
            y: leafY + 0.14,
            z,
            rx: 0.44,
            ry: 0.32,
            rz: 0.44,
            baseColor: OFFICE_PALETTE.leafDark,
          }),
          ...buildFoliageCluster({
            x: x + 0.16,
            y: leafY + 0.3,
            z: z - 0.11,
            rx: 0.3,
            ry: 0.24,
            rz: 0.3,
            baseColor: OFFICE_PALETTE.leafMid,
            rotY: 0.2,
          }),
          ...buildFoliageCluster({
            x: x - 0.14,
            y: leafY + 0.26,
            z: z + 0.12,
            rx: 0.28,
            ry: 0.22,
            rz: 0.28,
            baseColor: OFFICE_PALETTE.leafLight,
            rotY: -0.25,
          }),
        );
      } else if (variantType === 1) {
        // Broad monstera-style stepped fronds
        buckets.foliage.push(
          ...buildFoliageCluster({
            x,
            y: leafY + 0.1,
            z,
            rx: 0.48,
            ry: 0.22,
            rz: 0.48,
            baseColor: OFFICE_PALETTE.leafDark,
          }),
          voxelBox(x + 0.19, leafY + 0.25, z + 0.08, 0.32, 0.08, 0.26, OFFICE_PALETTE.leafMid, {
            primitive: 'bevel',
            rotY: 0.4,
            rotZ: 0.26,
          }),
          voxelBox(x - 0.19, leafY + 0.28, z - 0.09, 0.3, 0.08, 0.28, OFFICE_PALETTE.leafLight, {
            primitive: 'bevel',
            rotY: -0.35,
            rotZ: -0.28,
          }),
          voxelBox(x + 0.02, leafY + 0.39, z + 0.04, 0.28, 0.1, 0.28, OFFICE_PALETTE.leafHighlight, {
            primitive: 'bevel',
            rotY: 0.2,
          }),
        );
      } else {
        // Tiered sculptural olive/ficus voxel canopy
        buckets.foliage.push(
          ...buildFoliageCluster({
            x,
            y: leafY + 0.12,
            z,
            rx: 0.44,
            ry: 0.24,
            rz: 0.44,
            baseColor: OFFICE_PALETTE.leafDark,
            rotY: 0.15,
          }),
          ...buildFoliageCluster({
            x: x + 0.04,
            y: leafY + 0.34,
            z: z - 0.03,
            rx: 0.34,
            ry: 0.24,
            rz: 0.34,
            baseColor: OFFICE_PALETTE.leafMid,
            rotY: 0.65,
          }),
          voxelBox(x - 0.02, leafY + 0.52, z + 0.02, 0.2, 0.14, 0.2, OFFICE_PALETTE.leafHighlight, {
            primitive: 'bevel',
            rotY: 0.3,
          }),
        );
      }
      break;
    }

    case 'plant-small': {
      const styleHash = hashStringDeterministic(prop.id);
      const potColors = [OFFICE_PALETTE.plantPotTerracotta, OFFICE_PALETTE.plantPot, OFFICE_PALETTE.plantPotSlate];
      const potH = 0.3;
      const potW = 0.35;
      for (const pBox of buildSteppedPot({
        width: potW,
        height: potH,
        color: potColors[styleHash % potColors.length],
        soilColor: OFFICE_PALETTE.plantSoil,
      })) {
        buckets.matte.push({
          ...pBox,
          pos: [x + pBox.pos[0], pBox.pos[1], z + pBox.pos[2]],
        });
      }
      buckets.foliage.push(
        ...buildFoliageCluster({
          x,
          y: potH + 0.18,
          z,
          rx: 0.4,
          ry: 0.28,
          rz: 0.4,
          baseColor: OFFICE_PALETTE.leafMid,
          rotY: (styleHash % 5) * 0.22,
        }),
      );
      break;
    }

    case 'trash-bin': {
      buckets.metal.push({
        pos: [x, 0.03, z],
        scale: [width * 0.88, 0.06, depth * 0.88],
        color: OFFICE_PALETTE.metalDark,
        primitive: 'chamfer',
      });
      buckets.metal.push({
        pos: [x, 0.18, z],
        scale: [width, 0.28, depth],
        color: '#464a50',
        primitive: 'bevel',
      });
      buckets.metal.push({
        pos: [x, 0.33, z],
        scale: [width + 0.028, 0.028, depth + 0.028],
        color: OFFICE_PALETTE.metalDark,
        primitive: 'chamfer',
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

/**
 * Corporate Cozy Voxel Wall Clock mounted cleanly on the East face of part-a04-east-south
 * facing +X into the Central Spine & A02/A06 (x=-5.855, y=1.95, z=2.0).
 * Updates real-time hands via local Three.js refs throttled to 1Hz (zero Zustand updates, zero allocations).
 */
function VoxelWallClock() {
  const hourRef = useRef<THREE.Group>(null);
  const minuteRef = useRef<THREE.Group>(null);
  const secondRef = useRef<THREE.Group>(null);
  const lastSecRef = useRef(-1);

  useFrame(() => {
    const now = new Date();
    const sec = now.getSeconds();
    if (sec === lastSecRef.current) return;
    lastSecRef.current = sec;

    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;

    if (hourRef.current) hourRef.current.rotation.z = -(hr / 12) * Math.PI * 2;
    if (minuteRef.current) minuteRef.current.rotation.z = -(min / 60) * Math.PI * 2;
    if (secondRef.current) secondRef.current.rotation.z = -(sec / 60) * Math.PI * 2;
  });

  return (
    <group name="voxel-wall-clock" position={[-5.855, 1.95, 2.0]} rotation={[0, Math.PI / 2, 0]}>
      {/* Warm oak outer frame + slate metal inner bezel */}
      <mesh geometry={UNIT_BOX_GEO} scale={[0.48, 0.48, 0.05]} castShadow>
        <meshStandardMaterial color={OFFICE_PALETTE.woodOakDark} roughness={0.62} metalness={0.05} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.014]} scale={[0.42, 0.42, 0.036]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.42} metalness={0.45} />
      </mesh>
      {/* Off-white clock face */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.026]} scale={[0.37, 0.37, 0.02]}>
        <meshStandardMaterial color={OFFICE_PALETTE.wallWarmWhite} roughness={0.82} />
      </mesh>
      {/* 12 / 3 / 6 / 9 cardinal hour markers */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0.145, 0.04]} scale={[0.024, 0.045, 0.01]}>
        <meshStandardMaterial color={OFFICE_PALETTE.burntOrange} roughness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0.145, 0, 0.04]} scale={[0.045, 0.022, 0.01]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[0, -0.145, 0.04]} scale={[0.022, 0.045, 0.01]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.5} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.145, 0, 0.04]} scale={[0.045, 0.022, 0.01]}>
        <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.5} />
      </mesh>
      {/* Hour hand */}
      <group ref={hourRef} position={[0, 0, 0.045]}>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.048, 0]} scale={[0.024, 0.11, 0.01]}>
          <meshStandardMaterial color={OFFICE_PALETTE.matteBlack} roughness={0.4} />
        </mesh>
      </group>
      {/* Minute hand */}
      <group ref={minuteRef} position={[0, 0, 0.05]}>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.072, 0]} scale={[0.018, 0.155, 0.01]}>
          <meshStandardMaterial color={OFFICE_PALETTE.metalDark} roughness={0.4} />
        </mesh>
      </group>
      {/* Burnt-orange second hand */}
      <group ref={secondRef} position={[0, 0, 0.055]}>
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.068, 0]} scale={[0.01, 0.16, 0.008]}>
          <meshStandardMaterial color={OFFICE_PALETTE.burntOrange} roughness={0.4} />
        </mesh>
      </group>
      {/* Center pin cap */}
      <mesh geometry={UNIT_BOX_GEO} position={[0, 0, 0.06]} scale={[0.032, 0.032, 0.016]}>
        <meshStandardMaterial color={OFFICE_PALETTE.burntOrange} roughness={0.35} metalness={0.3} />
      </mesh>
    </group>
  );
}

/**
 * Lightweight instanced foliage group that applies a subtle indoor AC breeze sway
 * when GraphicsQuality >= medium (disabled on low, zero per-frame allocations).
 */
function PlantFoliageSwayGroup({ boxes }: { boxes: VoxelBoxSpec[] }) {
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const groupRef = useRef<THREE.Group>(null);
  const swayScaleRef = useRef(1);
  swayScaleRef.current = getAmbientAnimationScale(graphicsQuality, 'plant_sway');

  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    const scale = swayScaleRef.current;
    if (scale <= 0) {
      if (g.position.x !== 0 || g.position.z !== 0) {
        g.position.set(0, 0, 0);
      }
      return;
    }
    const t = clock.getElapsedTime();
    g.position.x = Math.sin(t * 1.15) * 0.009 * scale;
    g.position.z = Math.cos(t * 0.85) * 0.007 * scale;
  });

  return (
    <group ref={groupRef} name="plant-foliage-sway">
      <VoxelInstancedGroup boxes={boxes} primitive="bevel" material="foliage" />
    </group>
  );
}

/**
 * Renders the 6 deterministic Corporate Cozy desk variants across all 50 A02 workstations
 * in 3 batched InstancedMesh draw calls (standard props + micro details + warm mini lamps).
 * Strictly obeys My Desk 8-slot ownership, interactive desk lamps, laptop/coffee snap-slots,
 * GraphicsQuality decorative detail ratio, and camera-aware LOD micro-detail visibility.
 */
function DefaultDeskVariantsLayer() {
  const deskLayouts = useWorldProjection((s) => s.deskLayouts);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const snapSlotStates = useWorldStore((s) => s.snapSlotStates);
  const lightingMode = useWorldStore((s) => s.lightingMode);

  const microGroupRef = useRef<THREE.Group>(null);
  const qualityRef = useRef(graphicsQuality);
  qualityRef.current = graphicsQuality;

  // Precompute static proximity lookup for desk lamps & snap-slots relative to each A02 desk
  const deskHardwareFlags = useMemo(() => {
    const flags = new Map<string, { hasDeskLamp: boolean; centerSlotIds: string[]; rightSlotIds: string[] }>();

    for (const desk of OFFICE_MAP_DATA.desks) {
      if (desk.isExecutive) continue;
      const rotY = desk.rotationY ?? 0;
      const cos = Math.cos(-rotY);
      const sin = Math.sin(-rotY);

      let hasDeskLamp = false;
      for (const lamp of OFFICE_MAP_DATA.deskLamps) {
        if (Math.hypot(lamp.x - desk.x, lamp.z - desk.z) < 0.72) {
          hasDeskLamp = true;
          break;
        }
      }

      const centerSlotIds: string[] = [];
      const rightSlotIds: string[] = [];
      for (const slot of OFFICE_MAP_DATA.snapSlots) {
        const dx = slot.position.x - desk.x;
        const dz = slot.position.z - desk.z;
        if (Math.hypot(dx, dz) > 0.78) continue;
        // Project slot into desk local X space
        const localX = dx * cos + dz * sin;
        if (localX > 0.2) {
          rightSlotIds.push(slot.slotId);
        } else {
          centerSlotIds.push(slot.slotId);
        }
      }

      flags.set(desk.id, { hasDeskLamp, centerSlotIds, rightSlotIds });
    }
    return flags;
  }, []);

  const { standardBoxes, microBoxes, emissiveBoxes } = useMemo(() => {
    const std: VoxelBoxSpec[] = [];
    const micro: VoxelBoxSpec[] = [];
    const emis: VoxelBoxSpec[] = [];
    const topY = 0.75;

    for (const desk of OFFICE_MAP_DATA.desks) {
      if (desk.isExecutive) continue;
      const rotY = desk.rotationY ?? 0;
      const hw = deskHardwareFlags.get(desk.id);
      const hasCenterSnapSlotItem = Boolean(hw?.centerSlotIds.some((id) => snapSlotStates[id]?.currentItem != null));
      const hasRightSnapSlotItem = Boolean(hw?.rightSlotIds.some((id) => snapSlotStates[id]?.currentItem != null));

      const variant = renderBindings.getDeskVariantForId(desk.id);
      const conflictCtx: DeskConflictContext = {
        deskLayout: deskLayouts[desk.id] ?? null,
        hasDeskLamp: hw?.hasDeskLamp ?? false,
        hasCenterSnapSlotItem,
        hasRightSnapSlotItem,
      };

      // 1. Flat soft voxel desk mat (always shown on standard desks unless center laptop occupies it)
      const matSpecs = renderBindings.getDeskMatSpecForVariant(variant, hasCenterSnapSlotItem);
      for (const m of matSpecs) {
        addLocalBox(
          std,
          desk.x,
          desk.z,
          rotY,
          m.pos[0],
          topY + m.pos[1],
          m.pos[2],
          m.scale[0],
          m.scale[1],
          m.scale[2],
          m.color,
          { primitive: 'panel', material: 'leather' },
        );
      }

      // 2. Deterministic variant props filtered by My Desk / Lamp / SnapSlot & GraphicsQuality ratio
      const visiblePieces = renderBindings.resolveVisibleDefaultDeskProps(desk.id, conflictCtx);
      for (const piece of visiblePieces) {
        const pieceId = `${desk.id}:${piece.pieceKey}`;
        const category = piece.detailTier === 'micro' ? 'micro_detail' : 'decorative_prop';
        if (!shouldRenderVisualObject(pieceId, category, graphicsQuality, 'near')) {
          continue;
        }
        const targetBucket = piece.detailTier === 'micro' ? micro : std;
        for (const box of piece.boxes) {
          const cos = Math.cos(rotY);
          const sin = Math.sin(rotY);
          const wx = desk.x + box.pos[0] * cos + box.pos[2] * sin;
          const wz = desk.z - box.pos[0] * sin + box.pos[2] * cos;
          targetBucket.push({
            ...box,
            pos: [wx, topY + box.pos[1], wz],
            scale: [box.scale[0], box.scale[1], box.scale[2]],
            rotY: rotY + (box.rotY ?? 0),
            color: box.color,
          });
        }
        if (piece.emissiveBoxes) {
          for (const ebox of piece.emissiveBoxes) {
            const cos = Math.cos(rotY);
            const sin = Math.sin(rotY);
            const wx = desk.x + ebox.pos[0] * cos + ebox.pos[2] * sin;
            const wz = desk.z - ebox.pos[0] * sin + ebox.pos[2] * cos;
            emis.push({
              pos: [wx, topY + ebox.pos[1], wz],
              scale: [ebox.scale[0], ebox.scale[1], ebox.scale[2]],
              rotY: rotY + (ebox.rotY ?? 0),
              color: ebox.color,
            });
          }
        }
      }
    }

    return { standardBoxes: std, microBoxes: micro, emissiveBoxes: emis };
  }, [deskLayouts, graphicsQuality, snapSlotStates, deskHardwareFlags]);

  // Dynamically toggle Level D micro-details based on live camera LOD tier (zero React re-renders!)
  useFrame(() => {
    const g = microGroupRef.current;
    if (!g) return;
    g.visible = areMicroDetailsVisible(qualityRef.current, cameraRuntime.lodTier);
  });

  return (
    <group name="default-desk-variants-layer">
      <VoxelInstancedGroup boxes={standardBoxes} primitive="bevel" material="mattePlastic" />
      <group ref={microGroupRef}>
        <VoxelInstancedGroup boxes={microBoxes} roughness={0.62} metalness={0.22} castShadow={false} />
      </group>
      <VoxelInstancedGroup
        boxes={emissiveBoxes}
        roughness={0.3}
        metalness={0}
        emissive="#ffdca0"
        emissiveIntensity={lightingMode === 'overtime' ? 1.4 : 0.45}
        castShadow={false}
        receiveShadow={false}
      />
    </group>
  );
}

interface ShadowPlacement {
  x: number;
  z: number;
  sx: number;
  sz: number;
  rotY: number;
}

/**
 * Single InstancedMesh rendering soft stylized contact shadows beneath desks, chairs,
 * sofas, tables, cabinets, bookshelves, and plants (1 draw call total, zero leaks).
 */
function ContactShadowInstances() {
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const enabled = getGraphicsPreset(graphicsQuality).contactShadowsEnabled;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const shadowMat = useMemo(() => getSharedFurnitureShadowMaterial(), []);

  const placements = useMemo<ShadowPlacement[]>(() => {
    const list: ShadowPlacement[] = [];

    // 1. All 51 desks
    for (const d of OFFICE_MAP_DATA.desks) {
      list.push({
        x: d.x,
        z: d.z,
        sx: d.width * 1.18,
        sz: d.depth * 1.24,
        rotY: d.rotationY ?? 0,
      });
    }

    // 2. All 81 rendered chairs
    for (const c of OFFICE_MAP_DATA.chairs) {
      if (!c.renderMesh) continue;
      const isArm = c.kind === 'armchair';
      list.push({
        x: c.x,
        z: c.z,
        sx: isArm ? 0.92 : 0.64,
        sz: isArm ? 0.9 : 0.64,
        rotY: c.facingYaw,
      });
    }

    // 3. Grounded furniture props (tables, sofas, cabinets, bookshelves, printer, fridge, plants)
    for (const p of OFFICE_MAP_DATA.props) {
      if (
        p.kind === 'rug' ||
        p.kind === 'welcome-mat' ||
        p.kind === 'wall-fan' ||
        p.kind === 'wall-display' ||
        p.kind === 'wall-painting' ||
        p.kind === 'announcement-board' ||
        p.kind === 'meeting-projector'
      ) {
        continue;
      }
      const w = p.width ?? 0.5;
      const d = p.depth ?? 0.5;
      list.push({
        x: p.x,
        z: p.z,
        sx: w * 1.16,
        sz: d * 1.16,
        rotY: p.rotationY ?? 0,
      });
    }

    return list;
  }, []);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || placements.length === 0) return;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      _shadowDummy.position.set(p.x, 0.022, p.z);
      _shadowDummy.rotation.set(-Math.PI / 2, 0, p.rotY);
      _shadowDummy.scale.set(p.sx, p.sz, 1);
      _shadowDummy.updateMatrix();
      mesh.setMatrixAt(i, _shadowDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [placements]);

  useEffect(() => {
    const mesh = meshRef.current;
    return () => {
      if (mesh) {
        mesh.dispose();
      }
    };
  }, [placements.length]);

  if (placements.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      name="furniture-contact-shadows"
      args={[UNIT_PLANE_GEO, shadowMat, placements.length]}
      visible={enabled}
      frustumCulled={false}
      renderOrder={1}
    />
  );
}

export function OfficeEnvironment() {
  const { gl } = useThree();
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const lightingPreset = getLightingPreset(lightingMode);
  const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const textures = useMemo(() => {
    const carpet = createCarpetTileTexture(maxAniso);
    // ShapeGeometry uses world-meter UVs, so repeat sets tiles-per-meter (~0.45 = crisp 4x4 corporate carpet tiles)
    carpet.repeat.set(0.45, 0.45);

    const wood = createWoodFloorTexture(maxAniso);
    wood.repeat.set(3.2, 2.4);

    return {
      carpet,
      wood,
      windowView: createWindowBackdropTexture(),
    };
  }, [maxAniso]);

  useEffect(() => {
    return () => {
      textures.carpet.dispose();
      textures.wood.dispose();
      textures.windowView.dispose();
    };
  }, [textures]);

  // Curved NW architectural floor & extruded diorama plinth geometries
  const { floorGeo, plinthGeo } = useMemo(() => {
    const floorShape = createOfficeFootprintShape(0);
    const fGeo = new THREE.ShapeGeometry(floorShape, 24);

    const plinthShape = createOfficeFootprintShape(-0.22);
    const pGeo = new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.39,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.035,
      bevelSegments: 1,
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
      foliage: [],
      glass: [],
    };

    if (OFFICE_MAP_DATA.curvedCorner) {
      buildCurvedNwFacade(OFFICE_MAP_DATA.curvedCorner, b);
    }
    for (const wall of OFFICE_MAP_DATA.walls) {
      buildWallVoxels(wall, b);
    }
    b.matte = b.matte.map((part) => ({ ...part, primitive: 'chamfer', material: 'paintedWood' }));
    for (const desk of OFFICE_MAP_DATA.desks) {
      buildDeskVoxels(desk, b);
    }
    for (const prop of OFFICE_MAP_DATA.props) {
      buildPropVoxels(prop, b);
    }

    // Subtle dark-oak floor threshold transition strips framing A04 Coffee Corner & A01 Reception warm wood floors
    const zA04 = OFFICE_MAP_DATA.zones.find((z) => z.id === 'A04');
    if (zA04) {
      b.wood.push({
        pos: [zA04.maxX - 0.04, 0.015, (zA04.minZ + zA04.maxZ) / 2],
        scale: [0.09, 0.012, zA04.maxZ - zA04.minZ - 0.15],
        color: OFFICE_PALETTE.woodOakDark,
      });
    }
    const zA01 = OFFICE_MAP_DATA.zones.find((z) => z.id === 'A01');
    if (zA01) {
      b.wood.push({
        pos: [zA01.minX + 0.04, 0.015, (zA01.minZ + zA01.maxZ) / 2 - 0.08],
        scale: [0.09, 0.012, zA01.maxZ - zA01.minZ - 0.2],
        color: OFFICE_PALETTE.woodOakDark,
      });
      b.wood.push({
        pos: [(zA01.minX + zA01.maxX) / 2 - 0.08, 0.015, zA01.minZ + 0.04],
        scale: [zA01.maxX - zA01.minX - 0.2, 0.012, 0.09],
        color: OFFICE_PALETTE.woodOakDark,
      });
    }

    return b;
  }, []);

  const glassBoxes = useMemo<VoxelBoxSpec[]>(() => buckets.glass.map((g) => ({ ...g, color: '#cde3f5' })), [buckets]);

  const wallFans = useMemo(() => OFFICE_MAP_DATA.props.filter((p) => p.kind === 'wall-fan'), []);

  return (
    <group name="office-environment">
      {/* Curved-NW Architectural Diorama Base Plinth (sits cleanly from y=-0.44 to y=0) */}
      <mesh geometry={plinthGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.415, 0]} receiveShadow>
        <meshStandardMaterial color="#64564c" roughness={0.86} metalness={0.08} />
      </mesh>

      {/* Main Multi-Tone Corporate Cozy Gray Carpet Tile Floor (curved NW contour) */}
      <mesh geometry={floorGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <meshStandardMaterial map={textures.carpet} color="#ffffff" roughness={0.92} metalness={0.02} />
      </mesh>

      {/* A04 Coffee Corner / Pantry Warm Oak Wood Plank Floor */}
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
              map={textures.wood}
              color="#ffffff"
              roughness={0.68}
              metalness={0.04}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-1}
            />
          </mesh>
        );
      })()}

      {/* A01 Entry / Reception Warm Oak Wood Plank Floor */}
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
              map={textures.wood}
              color="#ffffff"
              roughness={0.68}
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

      {/* Instanced Soft Stylized Contact Shadows beneath desks, chairs, sofas, tables & plants (1 draw call) */}
      <ContactShadowInstances />

      {/* Instanced Static Voxel Geometry Batches */}
      <VoxelInstancedGroup boxes={buckets.matte} primitive="bevel" material="mattePlastic" />
      <VoxelInstancedGroup boxes={buckets.wood} primitive="bevel" material="oak" />
      <VoxelInstancedGroup boxes={buckets.metal} primitive="chamfer" material="powderCoat" />
      {/* Stylized indoor plant foliage with subtle AC breeze sway (disabled on low quality) */}
      <PlantFoliageSwayGroup boxes={buckets.foliage} />
      {/* 6 Deterministic Corporate Cozy Desk Variants (respects My Desk 8-slot & SnapSlot priority + LOD) */}
      <DefaultDeskVariantsLayer />
      {/* Powered-off matte dark grey displays by default (emissiveIntensity = 0 in day, subtle glow in overtime) */}
      <VoxelInstancedGroup
        boxes={buckets.screens}
        primitive="panel"
        material="screen"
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
        material="glass"
        transparent
        opacity={0.24}
        depthWrite={false}
        castShadow={false}
        receiveShadow={false}
        renderOrder={2}
      />

      {/* Real-time Voxel Wall Clock facing Central Spine & A02/A06 */}
      <VoxelWallClock />

      {/* Wall-Mounted Orange Ventilation Fans (A15) */}
      {wallFans.map((fan) => (
        <AnimatedWallFan key={fan.id} prop={fan} />
      ))}
    </group>
  );
}
