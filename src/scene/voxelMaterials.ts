import * as THREE from 'three';

export const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_PLANE_GEO = new THREE.PlaneGeometry(1, 1);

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
    ctx.fillStyle = '#5c626d';
    ctx.fillRect(0, 0, size, size);

    const tile = size / 2;
    for (let gx = 0; gx < 2; gx++) {
      for (let gy = 0; gy < 2; gy++) {
        const ox = gx * tile;
        const oy = gy * tile;
        const alt = (gx + gy) % 2 === 0;
        ctx.fillStyle = alt ? '#606671' : '#575d68';
        ctx.fillRect(ox + 1, oy + 1, tile - 2, tile - 2);

        // Subtle woven carpet striations
        ctx.fillStyle = alt ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
        for (let i = 4; i < tile - 4; i += 6) {
          if (alt) {
            ctx.fillRect(ox + i, oy + 2, 2, tile - 4);
          } else {
            ctx.fillRect(ox + 2, oy + i, tile - 4, 2);
          }
        }

        // Subtle carpet tile seam
        ctx.strokeStyle = 'rgba(30, 34, 42, 0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(ox + 1, oy + 1, tile - 2, tile - 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 12);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a warm natural oak wood plank texture for Coffee Corner & Reception accents.
 */
export function createWoodFloorTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#d7ba92';
    ctx.fillRect(0, 0, size, size);

    const planks = 6;
    const plankH = size / planks;
    const shades = ['#d9be97', '#d1b389', '#dec59f', '#ccb087', '#d6ba93', '#d0b48c'];

    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(0, y, size, plankH);

      // Subtle wood grain streaks
      ctx.fillStyle = 'rgba(135, 95, 52, 0.08)';
      ctx.fillRect(0, y + plankH * 0.25, size, 2);
      ctx.fillRect(0, y + plankH * 0.68, size, 1.5);

      // Plank horizontal seam
      ctx.fillStyle = 'rgba(110, 78, 44, 0.22)';
      ctx.fillRect(0, y, size, 1.5);

      // Staggered vertical seam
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
 * Generates a soft daylight sky + green park + city horizon panorama for the North windows.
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
    skyGrad.addColorStop(0, '#8ec5ef');
    skyGrad.addColorStop(0.65, '#c6e2f7');
    skyGrad.addColorStop(1, '#e7f1f8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft blocky voxel clouds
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

    // Distant minimalist city silhouette
    ctx.fillStyle = '#a4b9cc';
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

    // Lush park treetops in lower foreground (matching the reference photo's green window view!)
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
 * Generates a crisp Reception welcome plaque texture.
 */
export function createReceptionSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#24303e';
    ctx.fillRect(0, 0, 512, 128);

    // Warm oak trim border
    ctx.strokeStyle = '#d7b487';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = '#f8f5ef';
    ctx.font = '700 40px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VIRTUAL OFFICE', 256, 54);

    ctx.fillStyle = '#9cc2e6';
    ctx.font = '500 18px "Be Vietnam Pro", sans-serif';
    ctx.fillText('KHÔNG GIAN LÀM VIỆC 3D', 256, 92);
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

export const OFFICE_PALETTE = {
  wallWarmWhite: '#f1eee7',
  wallCutawayTop: '#2c313a',
  plinthBase: '#3a414d',
  woodOak: '#dbb98c',
  woodOakLight: '#e4c79e',
  woodOakDark: '#b99262',
  metalSilver: '#c7cfd8',
  metalDark: '#2a2f38',
  counterDark: '#2f343d',
  fridgeSteel: '#8d96a1',
  laptopBody: '#2b303a',
  laptopScreen: '#46729c',
  plantPot: '#edeae4',
  plantSoil: '#5a4332',
  leafDark: '#3f7646',
  leafMid: '#518f54',
  leafLight: '#6ca868',
  fanOrange: '#e66027',
  softBlue: '#6d94b8',
  warmBeige: '#e7dfd3',
  whiteboard: '#f7f9fb',
};
