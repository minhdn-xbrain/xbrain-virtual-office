import type { VoxelBoxSpecData, VoxelModelPalette, VoxelPrimitive } from '../../kernel/types/voxel';
import type { PetSpecies } from './petPersonality';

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

function fur(
  pos: Point,
  scale: Point,
  color: string,
  primitive: VoxelPrimitive = 'soft',
  rotZ?: number,
): VoxelBoxSpecData {
  return { pos, scale, color, primitive, rotZ };
}

function eyes(y: number, z: number, width: number): PetRigPart {
  return {
    name: 'eyes',
    parent: 'head',
    pivot: [0, y, z],
    boxes: [-1, 1].flatMap((side) => [
      fur([side * width, 0, 0], [0.031, 0.038, 0.015], '#20232b', 'bevel'),
      { ...fur([side * width + 0.005, 0.008, 0.009], [0.009, 0.01, 0.005], '#fff8ee', 'box'), detail: true },
    ]),
  };
}

function ears(
  x: number,
  y: number,
  z: number,
  height: number,
  width: number,
  palette: VoxelModelPalette,
  pointed: boolean,
): PetRigPart[] {
  return [-1, 1].map((side) => {
    const tint = pointed ? 0.17 : 0.13;
    return {
      name: side < 0 ? 'earLeft' : 'earRight',
      parent: 'head',
      pivot: [x * side, y, z],
      boxes: [
        fur(
          [side * 0.009, height * 0.41, 0],
          [width, height, width * 0.72],
          palette.primary,
          pointed ? 'cone' : 'soft',
          -side * tint,
        ),
        fur(
          [side * 0.009, height * 0.4, width * 0.3],
          [width * 0.55, height * 0.65, 0.012],
          palette.accent,
          pointed ? 'cone' : 'soft',
          -side * tint,
        ),
      ],
    };
  });
}

function legs(x: number, y: number, z: number, width: number, palette: VoxelModelPalette): PetRigPart[] {
  const positions: [PetPartName, number, number][] = [
    ['frontLeft', -x, z],
    ['frontRight', x, z],
    ['rearLeft', -x, -z],
    ['rearRight', x, -z],
  ];
  return positions.map(([name, px, pz]) => ({
    name,
    pivot: [px, y, pz],
    boxes: [
      fur([0, -y * 0.43, 0], [width, y * 1.14, width * 0.91], palette.primary),
      fur([0, -y + 0.017, 0.015], [width * 1.04, 0.034, width * 1.22], palette.secondary),
    ],
  }));
}

const recipes: Record<PetSpecies, (p: VoxelModelPalette) => PetRigPart[]> = {
  pet_corgi: (p) => [
    {
      name: 'body',
      pivot: [0, 0, 0],
      boxes: [
        fur([0, 0.188, -0.017], [0.257, 0.18, 0.387], p.primary),
        fur([0, 0.147, 0.035], [0.221, 0.095, 0.307], p.secondary),
        fur([0, 0.195, 0.157], [0.214, 0.128, 0.088], p.secondary),
      ],
    },
    {
      name: 'head',
      pivot: [0, 0.294, 0.185],
      boxes: [
        fur([0, 0.013, 0.008], [0.231, 0.195, 0.21], p.primary),
        fur([0, -0.033, 0.112], [0.146, 0.081, 0.099], p.secondary),
        fur([0, -0.016, 0.164], [0.046, 0.031, 0.024], '#272831'),
        fur([0, 0.054, 0.108], [0.038, 0.076, 0.018], p.secondary),
      ],
    },
    eyes(0.031, 0.115, 0.059),
    ...ears(0.074, 0.09, -0.023, 0.109, 0.072, p, false),
    { name: 'tail', pivot: [0, 0.219, -0.184], boxes: [fur([0, 0.015, -0.036], [0.081, 0.079, 0.1], p.secondary)] },
    ...legs(0.084, 0.124, 0.113, 0.059, p),
  ],
  pet_cat: (p) => [
    {
      name: 'body',
      pivot: [0, 0, 0],
      boxes: [
        fur([0, 0.2, -0.009], [0.217, 0.169, 0.343], p.primary),
        fur([0, 0.162, 0.025], [0.175, 0.075, 0.275], p.secondary),
        fur([0, 0.277, 0.033], [0.16, 0.019, 0.038], p.accent),
        fur([0, 0.277, -0.065], [0.166, 0.019, 0.038], p.accent),
      ],
    },
    {
      name: 'head',
      pivot: [0, 0.308, 0.176],
      boxes: [
        fur([0, 0.01, 0], [0.217, 0.173, 0.184], p.primary),
        fur([-0.044, -0.032, 0.087], [0.084, 0.062, 0.06], p.secondary),
        fur([0.044, -0.032, 0.087], [0.084, 0.062, 0.06], p.secondary),
        fur([0, -0.014, 0.119], [0.032, 0.022, 0.015], '#c47876'),
      ],
    },
    eyes(0.023, 0.092, 0.056),
    ...ears(0.07, 0.073, -0.014, 0.103, 0.079, { ...p, accent: '#e1a0a0' }, true),
    { name: 'tail', pivot: [0, 0.215, -0.164], boxes: [fur([0, 0.067, -0.03], [0.049, 0.165, 0.05], p.primary)] },
    {
      name: 'tailTip',
      parent: 'tail',
      pivot: [0, 0.143, -0.03],
      boxes: [fur([0, 0.017, 0.03], [0.045, 0.056, 0.105], p.accent)],
    },
    ...legs(0.074, 0.152, 0.103, 0.048, p),
  ],
  pet_shiba: (p) => [
    {
      name: 'body',
      pivot: [0, 0, 0],
      boxes: [
        fur([0, 0.219, 0], [0.244, 0.194, 0.358], p.primary),
        fur([0, 0.201, 0.156], [0.207, 0.154, 0.095], p.secondary),
        fur([0, 0.158, 0.043], [0.187, 0.062, 0.206], p.secondary),
      ],
    },
    {
      name: 'head',
      pivot: [0, 0.342, 0.184],
      boxes: [
        fur([0, 0.008, 0.007], [0.236, 0.204, 0.203], p.primary),
        fur([0, -0.043, 0.092], [0.178, 0.096, 0.09], p.secondary),
        fur([0, -0.025, 0.141], [0.045, 0.031, 0.026], '#272831'),
        ...[-1, 1].map((side) => fur([side * 0.058, 0.054, 0.109], [0.035, 0.022, 0.013], p.secondary)),
      ],
    },
    eyes(0.023, 0.111, 0.056),
    ...ears(0.078, 0.092, -0.018, 0.102, 0.076, { ...p, accent: p.secondary }, true),
    {
      name: 'tail',
      pivot: [0, 0.248, -0.166],
      boxes: [
        fur([0, 0.064, -0.036], [0.081, 0.146, 0.084], p.primary),
        fur([0, 0.126, 0.008], [0.085, 0.073, 0.136], p.primary),
      ],
    },
    {
      name: 'tailTip',
      parent: 'tail',
      pivot: [0, 0.121, 0.061],
      boxes: [fur([0, -0.02, 0.008], [0.081, 0.083, 0.069], p.secondary)],
    },
    ...legs(0.083, 0.158, 0.113, 0.062, p),
  ],
  pet_duck: (p) => [
    {
      name: 'body',
      pivot: [0, 0, 0],
      boxes: [
        fur([0, 0.15, -0.014], [0.266, 0.219, 0.328], p.primary),
        fur([0, 0.151, 0.083], [0.192, 0.149, 0.157], p.primary),
      ],
    },
    {
      name: 'head',
      pivot: [0, 0.305, 0.106],
      boxes: [
        fur([0, 0.009, 0.004], [0.198, 0.181, 0.19], p.primary),
        fur([0, 0.102, -0.006], [0.045, 0.032, 0.068], p.secondary, 'soft', -0.14),
        fur([0, -0.017, 0.119], [0.126, 0.045, 0.111], p.accent),
        fur([0, -0.044, 0.115], [0.107, 0.024, 0.093], '#b86136'),
        ...[-1, 1].map((side) => ({
          ...fur([side * 0.026, 0.007, 0.124], [0.012, 0.006, 0.012], '#a05735', 'box'),
          detail: true,
        })),
      ],
    },
    eyes(0.034, 0.099, 0.056),
    { name: 'tail', pivot: [0, 0.192, -0.155], boxes: [fur([0, 0.027, -0.026], [0.123, 0.099, 0.094], p.primary)] },
    ...([-1, 1] as const).flatMap<PetRigPart>((side) => [
      {
        name: side < 0 ? 'wingLeft' : 'wingRight',
        pivot: [side * 0.123, 0.203, 0.043],
        boxes: [
          fur([side * 0.009, -0.034, -0.056], [0.064, 0.128, 0.215], p.secondary),
          fur([side * 0.031, -0.03, -0.07], [0.037, 0.078, 0.148], p.primary),
        ],
      },
      {
        name: side < 0 ? 'frontLeft' : 'frontRight',
        pivot: [side * 0.071, 0.055, 0.013],
        boxes: [fur([0, -0.035, 0.024], [0.081, 0.04, 0.128], p.accent)],
      },
    ]),
  ],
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
      material: 'fur',
    }));
  });
}
