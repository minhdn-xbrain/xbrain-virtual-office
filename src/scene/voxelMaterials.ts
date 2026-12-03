import * as THREE from 'three';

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
    });
  }
  return _sharedContactShadowMat;
}

/**
 * Generates a tileable architectural grey carpet tile texture matching the reference office.
 */
export function createCarpetTileTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#626568';
    ctx.fillRect(0, 0, size, size);

    const tile = size / 2;
    for (let gx = 0; gx < 2; gx++) {
      for (let gy = 0; gy < 2; gy++) {
        const ox = gx * tile;
        const oy = gy * tile;
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = alt ? '#666a6e' : '#5d6064';
        ctx.fillRect(ox + 1, oy + 1, tile - 2, tile - 2);

        // Subtle geometric corporate carpet tile striations
        ctx.fillStyle = alt ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.042)';
        for (let i = 4; i < tile - 4; i += 6) {
          if (alt) {
            ctx.fillRect(ox + i, oy + 2, 2, tile - 4);
          } else {
            ctx.fillRect(ox + 2, oy + i, tile - 4, 2);
          }
        }

        // Subtle carpet tile seam
        ctx.strokeStyle = 'rgba(26, 28, 32, 0.25)';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox + 1, oy + 1, tile - 2, tile - 2);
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
 * Generates a smooth pale light-stone tile texture (#D8D8D3) for Reception (A01) and Pantry (A04).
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

        // Very fine stone grain specks
        ctx.fillStyle = 'rgba(130, 128, 122, 0.045)';
        ctx.fillRect(ox + 18, oy + 24, 28, 10);
        ctx.fillRect(ox + 64, oy + 82, 34, 8);

        // Clean fine tile grout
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
 * Generates a warm natural oak wood plank texture (#D8BB8E).
 */
export function createWoodFloorTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#d8bb8e';
    ctx.fillRect(0, 0, size, size);

    const planks = 6;
    const plankH = size / planks;
    const shades = ['#dabe93', '#d2b487', '#dfc59c', '#ceb083', '#d7ba8d', '#d1b386'];

    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(0, y, size, plankH);

      ctx.fillStyle = 'rgba(135, 95, 52, 0.08)';
      ctx.fillRect(0, y + plankH * 0.25, size, 2);
      ctx.fillRect(0, y + plankH * 0.68, size, 1.5);

      ctx.fillStyle = 'rgba(110, 78, 44, 0.22)';
      ctx.fillRect(0, y, size, 1.5);

      const seamX = ((i * 89) % (size - 40)) + 20;
      ctx.fillRect(seamX, y, 1.5, plankH);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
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
 * Generates a soft radial contact shadow disc for grounding characters and furniture.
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
 * Exact real-office palette from 03_style_and_assets.yaml
 */
export const OFFICE_PALETTE = {
  ceilingCharcoal: '#202124',
  wallWarmWhite: '#f1f0ec',
  wallCutawayTop: '#282c30',
  plinthBase: '#282c30',
  carpetGrey: '#626568',
  stoneLight: '#d8d8d3',
  woodOak: '#d8bb8e',
  woodOakLight: '#e2c9a0',
  woodOakDark: '#b89463',
  softWarmGrey: '#c9c7c1',
  metalWhite: '#eeede9',
  metalSilver: '#c9c7c1',
  metalDark: '#282c30',
  matteBlack: '#17191b',
  burntOrange: '#df7138',
  sprinklerRed: '#c8342e',
  counterDark: '#282c30',
  fridgeSteel: '#9ea3a8',
  laptopBody: '#282c30',
  laptopScreen: '#282c30', // Powered-off matte dark grey by default
  plantPot: '#f1f0ec',
  plantSoil: '#5a4332',
  leafDark: '#3f7646',
  leafMid: '#518f54',
  leafLight: '#6ca868',
  fanOrange: '#df7138',
  softBlue: '#6d94b8',
  warmBeige: '#d8d8d3',
  whiteboard: '#f5f6f7',
  marbleWhite: '#ecebe7',
  marbleVein: '#c9c7c1',
};
