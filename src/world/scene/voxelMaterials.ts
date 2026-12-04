import * as THREE from 'three';
import { CORPORATE_COZY_PALETTE } from '../engine/palette';

export const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_PLANE_GEO = new THREE.PlaneGeometry(1, 1);
export const UNIT_CIRCLE_GEO = new THREE.CircleGeometry(1, 20);
export const UNIT_RING_GEO = new THREE.RingGeometry(0.75, 1, 24);
export const UNIT_RING_THIN_GEO = new THREE.RingGeometry(0.66, 1, 20);

const _standardMatCache = new Map<string, THREE.MeshStandardMaterial>();
export function getSharedStandardMaterial(
  color: string,
  roughness = 0.78,
  metalness = 0.05,
): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let mat = _standardMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    _standardMatCache.set(key, mat);
  }
  return mat;
}

const _basicMatCache = new Map<string, THREE.MeshBasicMaterial>();
export function getSharedBasicMaterial(
  color: string,
  opacity = 1,
  transparent = false,
  depthWrite = true,
): THREE.MeshBasicMaterial {
  const key = `${color}|${opacity}|${transparent}|${depthWrite}`;
  let mat = _basicMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color, opacity, transparent, depthWrite });
    _basicMatCache.set(key, mat);
  }
  return mat;
}

export const INVISIBLE_HITBOX_MAT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
});

let _sharedContactShadowTex: THREE.CanvasTexture | null = null;
let _sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;
let _sharedFurnitureShadowTex: THREE.CanvasTexture | null = null;
let _sharedFurnitureShadowMat: THREE.MeshBasicMaterial | null = null;

export function getSharedContactShadowTexture(): THREE.CanvasTexture {
  if (!_sharedContactShadowTex) {
    _sharedContactShadowTex = createContactShadowTexture();
  }
  return _sharedContactShadowTex;
}

export function getSharedContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (!_sharedContactShadowMat) {
    _sharedContactShadowMat = new THREE.MeshBasicMaterial({
      map: getSharedContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }
  return _sharedContactShadowMat;
}

/**
 * Soft rounded-rect voxel contact shadow texture for grounding desks, sofas, tables,
 * cabinets, and chairs via a single InstancedMesh draw call (no harsh rectangular artifacts).
 */
export function createFurnitureContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // Soft multi-layer rounded radial falloff
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.14,
      size / 2,
      size / 2,
      size * 0.49,
    );
    grad.addColorStop(0, 'rgba(39, 31, 27, 0.31)');
    grad.addColorStop(0.58, 'rgba(39, 31, 27, 0.15)');
    grad.addColorStop(0.84, 'rgba(39, 31, 27, 0.04)');
    grad.addColorStop(1, 'rgba(39, 31, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function getSharedFurnitureShadowMaterial(): THREE.MeshBasicMaterial {
  if (!_sharedFurnitureShadowMat) {
    _sharedFurnitureShadowTex = createFurnitureContactShadowTexture();
    _sharedFurnitureShadowMat = new THREE.MeshBasicMaterial({
      map: _sharedFurnitureShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }
  return _sharedFurnitureShadowMat;
}

/**
 * Generates a tileable Corporate Cozy multi-tone gray woven carpet texture (4x4 tile variation)
 * using exact palette shades (#6E7276, #626568, #55585C, #484B4F) without repetitive checkerboard glare.
 */
export function createCarpetTileTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const { light, base, darkWoven, border } = CORPORATE_COZY_PALETTE.officeCarpet;
    const tonePattern = [
      [base, light, base, darkWoven],
      [darkWoven, base, light, base],
      [base, darkWoven, base, light],
      [light, base, darkWoven, base],
    ];

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    const tile = size / 4;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const ox = gx * tile;
        const oy = gy * tile;
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = tonePattern[gy][gx];
        ctx.globalAlpha = 0.47;
        ctx.fillRect(ox + 1, oy + 1, tile - 2, tile - 2);
        ctx.globalAlpha = 1;

        // Restrained woven carpet striations alternating direction per tile
        ctx.fillStyle = alt ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.036)';
        for (let i = 4; i < tile - 4; i += 6) {
          if (alt) {
            ctx.fillRect(ox + i, oy + 2, 2, tile - 4);
          } else {
            ctx.fillRect(ox + 2, oy + i, tile - 4, 2);
          }
        }

        // Subtle tile border seam
        ctx.strokeStyle = border;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ox + 0.75, oy + 0.75, tile - 1.5, tile - 1.5);
        ctx.globalAlpha = 1;
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a smooth pale light-stone tile texture (#D8D8D3).
 */
export function createStoneFloorTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#d8d8d3';
    ctx.fillRect(0, 0, size, size);

    const tile = size / 2;
    for (let gx = 0; gx < 2; gx++) {
      for (let gy = 0; gy < 2; gy++) {
        const ox = gx * tile;
        const oy = gy * tile;
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = alt ? '#dcdcd7' : '#d5d5d0';
        ctx.fillRect(ox + 1, oy + 1, tile - 2, tile - 2);

        ctx.fillStyle = 'rgba(130, 128, 122, 0.045)';
        ctx.fillRect(ox + 18, oy + 24, 28, 10);
        ctx.fillRect(ox + 64, oy + 82, 34, 8);

        ctx.strokeStyle = 'rgba(155, 155, 148, 0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox + 1, oy + 1, tile - 2, tile - 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a Corporate Cozy Warm Oak Wood plank floor texture for A01 Reception & A04 Coffee Corner
 * using exact palette shades (#E5CFA9, #D8BB8E, #C7A676, #A88659) with clean staggered plank seams.
 */
export function createWoodFloorTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const { light, base, grain, darkTrim } = CORPORATE_COZY_PALETTE.warmOak;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    const planks = 8;
    const plankH = size / planks;
    const shades = [light, base, '#DEC49A', grain, base, light, '#D3B485', base];

    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      const seamX = ((i * 157 + 64) % (size - 80)) + 40;

      // Left plank segment
      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(0, y, seamX, plankH);

      // Right plank segment (slightly shifted warm tone for natural plank variation)
      ctx.fillStyle = shades[(i + 3) % shades.length];
      ctx.fillRect(seamX, y, size - seamX, plankH);

      // Subtle wood grain fibers
      ctx.fillStyle = 'rgba(168, 134, 89, 0.14)';
      ctx.fillRect(0, y + plankH * 0.24, size, 2);
      ctx.fillRect(0, y + plankH * 0.62, size, 1.5);
      ctx.fillStyle = 'rgba(229, 207, 169, 0.18)';
      ctx.fillRect(0, y + plankH * 0.44, size, 1.5);

      // Clean plank horizontal seam & vertical stagger butt-joint
      ctx.fillStyle = darkTrim;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(0, y, size, 2);
      ctx.fillRect(seamX, y, 2, plankH);
      ctx.globalAlpha = 1;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 2.5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft daylight sky + green park + city horizon panorama for exterior windows.
 */
export function createWindowBackdropTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
    skyGrad.addColorStop(0, '#93c8f0');
    skyGrad.addColorStop(0.65, '#c9e4f8');
    skyGrad.addColorStop(1, '#eaf2f8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    const clouds = [
      [48, 34, 68, 18],
      [62, 22, 38, 14],
      [210, 44, 84, 16],
      [230, 32, 42, 14],
      [378, 28, 72, 18],
      [398, 18, 34, 12],
    ];
    for (const [cx, cy, cw, ch] of clouds) {
      ctx.fillRect(cx, cy, cw, ch);
    }

    ctx.fillStyle = '#a8bccf';
    const buildings = [
      [10, 126, 32, 70],
      [46, 108, 28, 88],
      [82, 132, 40, 64],
      [130, 96, 36, 100],
      [174, 120, 44, 76],
      [226, 104, 30, 92],
      [264, 128, 48, 68],
      [320, 92, 38, 104],
      [366, 118, 42, 78],
      [416, 102, 34, 94],
      [458, 124, 46, 72],
    ];
    for (const [bx, by, bw, bh] of buildings) {
      ctx.fillRect(bx, by, bw, bh);
    }

    ctx.fillStyle = '#5c915b';
    ctx.fillRect(0, 178, w, 78);
    const treeTops = [
      [14, 164, 46, 26, '#6aa164'],
      [58, 170, 56, 22, '#548754'],
      [118, 160, 52, 28, '#70a868'],
      [178, 168, 64, 24, '#5a8f58'],
      [250, 162, 54, 28, '#6ca366'],
      [312, 170, 58, 24, '#518252'],
      [376, 162, 62, 28, '#6ea668'],
      [444, 168, 64, 26, '#588c56'],
    ] as const;
    for (const [tx, ty, tw, th, col] of treeTops) {
      ctx.fillStyle = col;
      ctx.fillRect(tx, ty, tw, th);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft radial contact shadow disc for grounding characters and pets.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.48,
    );
    grad.addColorStop(0, 'rgba(18, 24, 34, 0.46)');
    grad.addColorStop(0.55, 'rgba(18, 24, 34, 0.22)');
    grad.addColorStop(1, 'rgba(18, 24, 34, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Unified Corporate Cozy Office Palette synced directly with src/engine/palette.ts
 */
export const OFFICE_PALETTE = {
  ceilingCharcoal: CORPORATE_COZY_PALETTE.industrialCeiling.base,
  ceilingDeep: CORPORATE_COZY_PALETTE.industrialCeiling.deep,
  ceilingBeam: CORPORATE_COZY_PALETTE.industrialCeiling.charcoal,
  wallWarmWhite: CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite,
  wallSecondary: CORPORATE_COZY_PALETTE.wallsAndMetals.secondaryWall,
  wallCutawayTop: '#282c30',
  plinthBase: '#25282c',
  carpetGrey: CORPORATE_COZY_PALETTE.officeCarpet.base,
  stoneLight: '#d8d8d3',
  woodOak: CORPORATE_COZY_PALETTE.warmOak.base,
  woodOakLight: CORPORATE_COZY_PALETTE.warmOak.light,
  woodOakGrain: CORPORATE_COZY_PALETTE.warmOak.grain,
  woodOakDark: CORPORATE_COZY_PALETTE.warmOak.darkTrim,
  softWarmGrey: '#c9c7c1',
  metalWhite: '#eeede9',
  metalSilver: CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver,
  metalDark: CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal,
  metalSecondary: CORPORATE_COZY_PALETTE.wallsAndMetals.secondaryMetal,
  matteBlack: CORPORATE_COZY_PALETTE.industrialCeiling.deep,
  burntOrange: CORPORATE_COZY_PALETTE.brandOrange.base,
  burntOrangeLight: CORPORATE_COZY_PALETTE.brandOrange.highlight,
  burntOrangeMid: CORPORATE_COZY_PALETTE.brandOrange.mid,
  burntOrangeDeep: CORPORATE_COZY_PALETTE.brandOrange.deep,
  sprinklerRed: CORPORATE_COZY_PALETTE.ceilingPipes.mainRed,
  sprinklerRedDark: CORPORATE_COZY_PALETTE.ceilingPipes.darkRed,
  counterDark: CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal,
  fridgeSteel: '#aeb6bf',
  laptopBody: CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal,
  laptopScreen: CORPORATE_COZY_PALETTE.screens.offBg,
  plantPot: CORPORATE_COZY_PALETTE.botanical.ceramicPot,
  plantPotTerracotta: CORPORATE_COZY_PALETTE.botanical.terracottaPot,
  plantPotSlate: CORPORATE_COZY_PALETTE.botanical.slatePot,
  plantSoil: CORPORATE_COZY_PALETTE.botanical.soil,
  leafDark: CORPORATE_COZY_PALETTE.botanical.deepLeaf,
  leafMid: CORPORATE_COZY_PALETTE.botanical.baseLeaf,
  leafLight: CORPORATE_COZY_PALETTE.botanical.midLeaf,
  leafHighlight: CORPORATE_COZY_PALETTE.botanical.highlightLeaf,
  fanOrange: CORPORATE_COZY_PALETTE.brandOrange.base,
  softBlue: '#6d94b8',
  warmBeige: '#d8d8d3',
  whiteboard: '#f5f6f7',
  marbleWhite: '#ecebe7',
  marbleVein: '#c9c7c1',
};
