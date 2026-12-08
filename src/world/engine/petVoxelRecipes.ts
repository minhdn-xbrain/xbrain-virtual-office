import type { VoxelBoxSpecData, VoxelMaterial, VoxelModelPalette, VoxelPrimitive } from '../../kernel/types/voxel';
import type { PetSpecies } from './petPersonality';
import { deriveToneRamp } from './voxelStyle';

type Point = VoxelBoxSpecData['pos'];
export type PetPartName =
  | 'body'
  | 'head'
  | 'eyes'
  | 'earLeft'
  | 'earRight'
  | 'tail'
  | 'tailTip'
  | 'frontLeft'
  | 'frontRight'
  | 'rearLeft'
  | 'rearRight'
  | 'wingLeft'
  | 'wingRight';

export interface PetRigPart {
  name: PetPartName;
  parent?: PetPartName;
  pivot: Point;
  boxes: VoxelBoxSpecData[];
}

function partBox(
  pos: Point,
  scale: Point,
  color: string,
  opts?: {
    primitive?: VoxelPrimitive;
    material?: VoxelMaterial;
    rotX?: number;
    rotY?: number;
    rotZ?: number;
    detail?: boolean;
  },
): VoxelBoxSpecData {
  return {
    pos,
    scale,
    color,
    primitive: opts?.primitive ?? 'bevel',
    ...(opts?.material ? { material: opts.material } : {}),
    ...(opts?.rotX !== undefined ? { rotX: opts.rotX } : {}),
    ...(opts?.rotY !== undefined ? { rotY: opts.rotY } : {}),
    ...(opts?.rotZ !== undefined ? { rotZ: opts.rotZ } : {}),
    ...(opts?.detail ? { detail: true } : {}),
  };
}

function eyes(y: number, z: number, width: number): PetRigPart {
  return {
    name: 'eyes',
    parent: 'head',
    pivot: [0, y, z],
    boxes: [-1, 1].flatMap((side) => [
      partBox([side * width, 0, 0], [0.032, 0.038, 0.014], '#1e2128', {
        primitive: 'chamfer',
        material: 'glossyPlastic',
      }),
      partBox([side * width + 0.005, 0.008, 0.008], [0.01, 0.011, 0.005], '#fff9f0', {
        primitive: 'box',
        material: 'glossyPlastic',
        detail: true,
      }),
      partBox([side * width - 0.006, -0.009, 0.008], [0.006, 0.006, 0.004], '#d7e6f5', {
        primitive: 'box',
        material: 'glossyPlastic',
        detail: true,
      }),
    ]),
  };
}

/**
 * Handcrafted stepped voxel ears (layered blocky silhouette rather than smooth cones).
 */
function steppedEars(
  x: number,
  y: number,
  z: number,
  height: number,
  width: number,
  outerColor: string,
  innerColor: string,
  pointed: boolean,
): PetRigPart[] {
  const outer = deriveToneRamp(outerColor);
  const inner = deriveToneRamp(innerColor);
  return [-1, 1].map((side) => {
    const tilt = -side * (pointed ? 0.14 : 0.16);
    const tier1H = height * 0.44;
    const tier2H = height * 0.34;
    const tier3H = height * 0.24;
    const depth = width * 0.62;
    return {
      name: side < 0 ? 'earLeft' : 'earRight',
      parent: 'head',
      pivot: [x * side, y, z],
      boxes: [
        // Lower ear base block
        partBox([side * 0.006, tier1H * 0.48, 0], [width, tier1H, depth], outer.base, {
          primitive: 'chamfer',
          rotZ: tilt,
        }),
        // Mid stepped ear tier
        partBox(
          [side * 0.01, tier1H + tier2H * 0.44, 0],
          [width * (pointed ? 0.72 : 0.86), tier2H, depth * 0.86],
          outer.light,
          { primitive: 'chamfer', rotZ: tilt },
        ),
        // Upper ear tip block
        partBox(
          [side * 0.013, tier1H + tier2H + tier3H * 0.38, 0],
          [width * (pointed ? 0.42 : 0.64), tier3H, depth * 0.68],
          outer.mid,
          { primitive: 'chamfer', rotZ: tilt },
        ),
        // Recessed inner ear pad
        partBox([side * 0.008, height * 0.38, depth * 0.38], [width * 0.54, height * 0.54, 0.012], inner.base, {
          primitive: 'box',
          rotZ: tilt,
        }),
      ],
    };
  });
}

function quadrupedLegs(
  x: number,
  y: number,
  z: number,
  width: number,
  primaryHex: string,
  secondaryHex: string,
): PetRigPart[] {
  const p = deriveToneRamp(primaryHex);
  const s = deriveToneRamp(secondaryHex);
  const positions: [PetPartName, number, number, boolean][] = [
    ['frontLeft', -x, z, true],
    ['frontRight', x, z, true],
    ['rearLeft', -x, -z, false],
    ['rearRight', x, -z, false],
  ];
  return positions.map(([name, px, pz, isFront]) => ({
    name,
    pivot: [px, y, pz],
    boxes: [
      // Upper thigh/shoulder sleeve
      partBox([0, -y * 0.24, 0], [width * 1.08, y * 0.58, width * 1.02], isFront ? p.base : p.mid, {
        primitive: 'bevel',
      }),
      // Lower ankle/sock segment
      partBox([0, -y * 0.66, 0.004], [width * 0.92, y * 0.44, width * 0.88], s.base, {
        primitive: 'chamfer',
      }),
      // Grounded blocky paw with forward toe volume (bottom sits cleanly at world y = 0)
      partBox([0, -y + 0.016, 0.016], [width * 1.06, 0.032, width * 1.24], s.highlight, {
        primitive: 'chamfer',
      }),
    ],
  }));
}

const recipes: Record<PetSpecies, (p: VoxelModelPalette) => PetRigPart[]> = {
  pet_corgi: (palette) => {
    const p = deriveToneRamp(palette.primary);
    const s = deriveToneRamp(palette.secondary);
    return [
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          // Core elongated corgi loaf torso
          partBox([0, 0.188, -0.017], [0.256, 0.174, 0.382], p.base),
          // Warm back saddle layer for multi-tone coat depth
          partBox([0, 0.268, -0.026], [0.214, 0.028, 0.296], p.mid, { primitive: 'chamfer' }),
          // Creamy underbelly & plump fluffy chest ruff
          partBox([0, 0.142, 0.032], [0.222, 0.088, 0.308], s.base),
          partBox([0, 0.194, 0.162], [0.216, 0.132, 0.088], s.highlight),
          partBox([0, 0.168, 0.196], [0.162, 0.084, 0.042], s.light, { primitive: 'chamfer' }),
          // Fluffy hind rump floof
          partBox([0, 0.186, -0.194], [0.21, 0.122, 0.046], s.base, { primitive: 'chamfer' }),
        ],
      },
      {
        name: 'head',
        pivot: [0, 0.294, 0.185],
        boxes: [
          // Blocky sculpted corgi cranium + lighter cheek puffs
          partBox([0, 0.013, 0.008], [0.23, 0.192, 0.208], p.base),
          partBox([0, 0.098, 0.004], [0.184, 0.024, 0.168], p.light, { primitive: 'chamfer' }),
          partBox([-0.104, -0.028, 0.036], [0.042, 0.076, 0.128], s.light, { primitive: 'chamfer' }),
          partBox([0.104, -0.028, 0.036], [0.042, 0.076, 0.128], s.light, { primitive: 'chamfer' }),
          // Classic corgi blaze stripe between eyes
          partBox([0, 0.052, 0.108], [0.042, 0.084, 0.018], s.highlight, { primitive: 'chamfer' }),
          // Layered snout + chin + glossy black nose + happy mouth dot
          partBox([0, -0.032, 0.114], [0.144, 0.078, 0.098], s.base),
          partBox([0, -0.06, 0.122], [0.096, 0.026, 0.068], s.highlight, { primitive: 'chamfer' }),
          partBox([0, -0.014, 0.166], [0.048, 0.032, 0.026], '#23252d', {
            primitive: 'chamfer',
            material: 'glossyPlastic',
          }),
          partBox([0, -0.046, 0.164], [0.026, 0.01, 0.008], '#403437', { primitive: 'box', detail: true }),
          // Expressive brow tufts
          partBox([-0.058, 0.066, 0.11], [0.032, 0.016, 0.012], p.highlight, { primitive: 'box', detail: true }),
          partBox([0.058, 0.066, 0.11], [0.032, 0.016, 0.012], p.highlight, { primitive: 'box', detail: true }),
        ],
      },
      eyes(0.031, 0.115, 0.059),
      ...steppedEars(0.074, 0.092, -0.02, 0.116, 0.078, palette.primary, palette.accent, false),
      {
        name: 'tail',
        pivot: [0, 0.219, -0.184],
        boxes: [
          partBox([0, 0.014, -0.032], [0.082, 0.078, 0.092], p.light, { primitive: 'bevel' }),
          partBox([0, 0.026, -0.068], [0.062, 0.06, 0.044], s.highlight, { primitive: 'chamfer' }),
        ],
      },
      ...quadrupedLegs(0.084, 0.124, 0.113, 0.06, palette.primary, palette.secondary),
    ];
  },

  pet_cat: (palette) => {
    const p = deriveToneRamp(palette.primary);
    const s = deriveToneRamp(palette.secondary);
    const a = deriveToneRamp(palette.accent);
    return [
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          // Trim feline torso + chest bib + soft cream belly
          partBox([0, 0.2, -0.009], [0.214, 0.166, 0.34], p.base),
          partBox([0, 0.16, 0.024], [0.172, 0.074, 0.274], s.base),
          partBox([0, 0.2, 0.144], [0.156, 0.114, 0.066], s.highlight, { primitive: 'chamfer' }),
          // Stepped tabby back stripes
          partBox([0, 0.278, 0.054], [0.166, 0.018, 0.036], a.base, { primitive: 'box' }),
          partBox([0, 0.278, -0.018], [0.176, 0.018, 0.04], a.shadow, { primitive: 'box' }),
          partBox([0, 0.278, -0.088], [0.154, 0.018, 0.034], a.base, { primitive: 'box' }),
        ],
      },
      {
        name: 'head',
        pivot: [0, 0.308, 0.176],
        boxes: [
          // Sculpted blocky feline head + forehead tabby stripe
          partBox([0, 0.01, 0], [0.216, 0.172, 0.184], p.base),
          partBox([0, 0.084, 0.014], [0.162, 0.022, 0.146], p.light, { primitive: 'chamfer' }),
          partBox([0, 0.062, 0.094], [0.02, 0.04, 0.01], a.shadow, { primitive: 'box', detail: true }),
          partBox([-0.032, 0.066, 0.094], [0.016, 0.032, 0.01], a.base, { primitive: 'box', detail: true }),
          partBox([0.032, 0.066, 0.094], [0.016, 0.032, 0.01], a.base, { primitive: 'box', detail: true }),
          // Twin plump whisker pads + chin + rosy pink nose
          partBox([-0.044, -0.032, 0.086], [0.086, 0.058, 0.056], s.highlight, { primitive: 'chamfer' }),
          partBox([0.044, -0.032, 0.086], [0.086, 0.058, 0.056], s.highlight, { primitive: 'chamfer' }),
          partBox([0, -0.054, 0.082], [0.072, 0.022, 0.048], s.base, { primitive: 'box' }),
          partBox([0, -0.014, 0.118], [0.032, 0.022, 0.016], '#d18282', {
            primitive: 'chamfer',
            material: 'glossyPlastic',
          }),
          // Subtle side cheek tufts
          partBox([-0.104, -0.026, 0.022], [0.024, 0.046, 0.076], p.light, { primitive: 'box', detail: true }),
          partBox([0.104, -0.026, 0.022], [0.024, 0.046, 0.076], p.light, { primitive: 'box', detail: true }),
        ],
      },
      eyes(0.023, 0.092, 0.056),
      ...steppedEars(0.07, 0.076, -0.014, 0.102, 0.078, palette.primary, '#e2a3a3', true),
      {
        name: 'tail',
        pivot: [0, 0.215, -0.164],
        boxes: [
          partBox([0, 0.042, -0.022], [0.048, 0.096, 0.048], p.base, { primitive: 'chamfer' }),
          partBox([0, 0.112, -0.034], [0.044, 0.082, 0.046], p.light, { primitive: 'chamfer' }),
        ],
      },
      {
        name: 'tailTip',
        parent: 'tail',
        pivot: [0, 0.143, -0.03],
        boxes: [
          partBox([0, 0.016, 0.022], [0.044, 0.052, 0.086], a.base, { primitive: 'chamfer' }),
          partBox([0, 0.024, 0.066], [0.036, 0.04, 0.042], s.highlight, { primitive: 'chamfer' }),
        ],
      },
      ...quadrupedLegs(0.074, 0.152, 0.103, 0.048, palette.primary, palette.secondary),
    ];
  },

  pet_shiba: (palette) => {
    const p = deriveToneRamp(palette.primary);
    const s = deriveToneRamp(palette.secondary);
    return [
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          // Athletic Shiba body + dorsal coat highlight + plush urajiro cream chest & belly
          partBox([0, 0.219, 0], [0.244, 0.192, 0.354], p.base),
          partBox([0, 0.304, -0.014], [0.196, 0.026, 0.278], p.mid, { primitive: 'chamfer' }),
          partBox([0, 0.204, 0.156], [0.212, 0.156, 0.094], s.highlight),
          partBox([0, 0.172, 0.192], [0.158, 0.094, 0.04], s.light, { primitive: 'chamfer' }),
          partBox([0, 0.156, 0.036], [0.188, 0.064, 0.224], s.base),
        ],
      },
      {
        name: 'head',
        pivot: [0, 0.342, 0.184],
        boxes: [
          // Iconic broad Shiba head with plush cream cheeks & tapered muzzle
          partBox([0, 0.008, 0.007], [0.236, 0.202, 0.202], p.base),
          partBox([0, 0.096, 0.002], [0.186, 0.026, 0.168], p.light, { primitive: 'chamfer' }),
          partBox([-0.108, -0.034, 0.036], [0.042, 0.088, 0.126], s.highlight, { primitive: 'chamfer' }),
          partBox([0.108, -0.034, 0.036], [0.042, 0.088, 0.126], s.highlight, { primitive: 'chamfer' }),
          partBox([0, -0.042, 0.092], [0.18, 0.094, 0.092], s.base),
          partBox([0, -0.044, 0.132], [0.112, 0.066, 0.042], s.highlight, { primitive: 'chamfer' }),
          // Glossy dark nose + Shiba smile line
          partBox([0, -0.024, 0.152], [0.046, 0.032, 0.026], '#23252d', {
            primitive: 'chamfer',
            material: 'glossyPlastic',
          }),
          partBox([0, -0.056, 0.151], [0.032, 0.01, 0.008], '#453738', { primitive: 'box', detail: true }),
          // Signature Shiba cream eyebrow dots
          ...[-1, 1].map((side) =>
            partBox([side * 0.058, 0.054, 0.11], [0.036, 0.022, 0.014], s.highlight, { primitive: 'box' }),
          ),
        ],
      },
      eyes(0.023, 0.111, 0.056),
      ...steppedEars(0.078, 0.094, -0.018, 0.102, 0.076, palette.primary, palette.secondary, true),
      {
        name: 'tail',
        pivot: [0, 0.248, -0.166],
        boxes: [
          // Curled fluffy Shiba donut tail
          partBox([0, 0.058, -0.034], [0.08, 0.136, 0.08], p.base),
          partBox([0, 0.124, 0.006], [0.084, 0.072, 0.132], p.light),
          partBox([0, 0.096, -0.056], [0.068, 0.072, 0.044], p.mid, { primitive: 'chamfer' }),
        ],
      },
      {
        name: 'tailTip',
        parent: 'tail',
        pivot: [0, 0.121, 0.061],
        boxes: [
          partBox([0, -0.018, 0.008], [0.082, 0.08, 0.07], s.highlight, { primitive: 'bevel' }),
          partBox([0, -0.048, -0.012], [0.064, 0.042, 0.052], s.base, { primitive: 'chamfer' }),
        ],
      },
      ...quadrupedLegs(0.083, 0.158, 0.113, 0.062, palette.primary, palette.secondary),
    ];
  },

  pet_duck: (palette) => {
    const p = deriveToneRamp(palette.primary);
    const s = deriveToneRamp(palette.secondary);
    const a = deriveToneRamp(palette.accent);
    return [
      {
        name: 'body',
        pivot: [0, 0, 0],
        boxes: [
          // Plump rounded-block duck body + warm chest plumage + subtle back feather step
          partBox([0, 0.148, -0.014], [0.262, 0.208, 0.324], p.base),
          partBox([0, 0.24, -0.022], [0.204, 0.034, 0.248], p.light, { primitive: 'chamfer' }),
          partBox([0, 0.152, 0.094], [0.198, 0.152, 0.148], p.highlight),
          partBox([0, 0.122, 0.142], [0.152, 0.096, 0.056], s.highlight, { primitive: 'chamfer' }),
        ],
      },
      {
        name: 'head',
        pivot: [0, 0.305, 0.106],
        boxes: [
          // Blocky duck head + playful double feather crest tuft
          partBox([0, 0.009, 0.004], [0.198, 0.18, 0.188], p.base),
          partBox([0, 0.096, 0], [0.156, 0.022, 0.152], p.light, { primitive: 'chamfer' }),
          partBox([0, 0.112, -0.004], [0.042, 0.034, 0.066], s.base, { primitive: 'chamfer', rotZ: -0.14 }),
          partBox([0.014, 0.128, -0.022], [0.028, 0.024, 0.044], p.highlight, { primitive: 'box', rotZ: -0.22 }),
          // Rosy cheek blushes
          partBox([-0.088, -0.018, 0.068], [0.026, 0.022, 0.036], '#f2a49c', { primitive: 'box', detail: true }),
          partBox([0.088, -0.018, 0.068], [0.026, 0.022, 0.036], '#f2a49c', { primitive: 'box', detail: true }),
          // Layered sculpted orange duck bill (upper, flared tip, lower mandible, nostrils)
          partBox([0, -0.014, 0.116], [0.124, 0.042, 0.106], a.base, {
            primitive: 'chamfer',
            material: 'mattePlastic',
          }),
          partBox([0, -0.018, 0.162], [0.108, 0.03, 0.032], a.light, {
            primitive: 'chamfer',
            material: 'mattePlastic',
          }),
          partBox([0, -0.042, 0.112], [0.104, 0.024, 0.09], a.shadow, {
            primitive: 'chamfer',
            material: 'mattePlastic',
          }),
          ...[-1, 1].map((side) =>
            partBox([side * 0.026, 0.008, 0.124], [0.012, 0.007, 0.014], a.deep, {
              primitive: 'box',
              material: 'mattePlastic',
              detail: true,
            }),
          ),
        ],
      },
      eyes(0.034, 0.099, 0.056),
      {
        name: 'tail',
        pivot: [0, 0.192, -0.155],
        boxes: [
          partBox([0, 0.024, -0.024], [0.122, 0.092, 0.09], p.base, { primitive: 'chamfer' }),
          partBox([0, 0.052, -0.064], [0.084, 0.056, 0.056], s.light, { primitive: 'chamfer', rotX: 0.25 }),
        ],
      },
      ...([-1, 1] as const).flatMap<PetRigPart>((side) => [
        {
          name: side < 0 ? 'wingLeft' : 'wingRight',
          pivot: [side * 0.123, 0.203, 0.043],
          boxes: [
            // Layered 3-step blocky wing feathers
            partBox([side * 0.01, -0.032, -0.054], [0.062, 0.124, 0.212], s.base, { primitive: 'bevel' }),
            partBox([side * 0.03, -0.024, -0.068], [0.036, 0.084, 0.16], p.light, { primitive: 'chamfer' }),
            partBox([side * 0.036, -0.054, -0.118], [0.028, 0.044, 0.096], s.shadow, { primitive: 'chamfer' }),
          ],
        },
        {
          name: side < 0 ? 'frontLeft' : 'frontRight',
          pivot: [side * 0.071, 0.055, 0.013],
          boxes: [
            // Ankle + grounded webbed foot with stepped toe silhouette (world bottom = 0.000)
            partBox([0, -0.016, 0.006], [0.038, 0.032, 0.038], a.shadow, {
              primitive: 'chamfer',
              material: 'mattePlastic',
            }),
            partBox([0, -0.041, 0.02], [0.084, 0.028, 0.118], a.base, {
              primitive: 'chamfer',
              material: 'mattePlastic',
            }),
            partBox([0, -0.044, 0.076], [0.066, 0.022, 0.028], a.light, { primitive: 'box', material: 'mattePlastic' }),
          ],
        },
      ]),
    ];
  },
};

export function buildPetRigParts(species: PetSpecies, palette: VoxelModelPalette) {
  return recipes[species](palette);
}

export function flattenPetRig(parts: PetRigPart[]): VoxelBoxSpecData[] {
  const pivots = new Map<PetPartName, Point>();
  return parts.flatMap((part) => {
    const parent = part.parent ? pivots.get(part.parent) : undefined;
    const pivot: Point = [
      part.pivot[0] + (parent?.[0] ?? 0),
      part.pivot[1] + (parent?.[1] ?? 0),
      part.pivot[2] + (parent?.[2] ?? 0),
    ];
    pivots.set(part.name, pivot);
    return part.boxes.map((box) => ({
      ...box,
      pos: [box.pos[0] + pivot[0], box.pos[1] + pivot[1], box.pos[2] + pivot[2]],
      material: box.material ?? 'fur',
    }));
  });
}
