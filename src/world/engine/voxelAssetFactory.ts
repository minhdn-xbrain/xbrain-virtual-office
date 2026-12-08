import { resolvePetSpecies, type PetSpecies } from './petPersonality';
import { buildPetRigParts, flattenPetRig } from './petVoxelRecipes';
import {
  buildFoliageCluster,
  buildRectFrameZ,
  buildRectangularTray,
  buildSteppedPot,
  deriveToneRamp,
  mixHex,
  shadeHex,
  voxelBox as box,
} from './voxelStyle';
import type { PetAccessoryStyle } from '../../kernel/types/inventory';
import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';

export interface VoxelRecipeDescriptor {
  id: string;
  baseModel: VoxelBaseModelId;
  scale: number;
  palette: VoxelModelPalette;
}

export const ALL_VOXEL_BASE_MODELS: readonly VoxelBaseModelId[] = [
  'plant_cactus',
  'plant_bonsai',
  'plant_monstera',
  'lamp_modern',
  'lamp_retro',
  'figure_robot',
  'figure_cat',
  'mug_artisan',
  'book_stack',
  'photo_frame',
  'mini_speaker',
  'mini_fan',
  'digital_clock',
  'aquarium',
  'desk_radio',
  'living_plant',
  'globe',
  'pet_corgi',
  'pet_cat',
  'pet_shiba',
  'pet_duck',
  'seasonal_lantern',
  'seasonal_tree',
  'seasonal_banner',
  'gift_box',
] as const;

const boxCache = new Map<string, readonly VoxelBoxSpecData[]>();

/**
 * Pure procedural voxel model builder ("Refined Blocky – Corporate Cozy").
 * Every model pivots at bottom-center (y = 0) so props sit flush on desks/floors without floating.
 */
function buildRecipe(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] {
  const { primary, secondary, accent } = palette;
  const p = deriveToneRamp(primary);
  const s = deriveToneRamp(secondary);
  const a = deriveToneRamp(accent);

  switch (baseModel) {
    case 'plant_cactus':
      return [
        // Handcrafted stepped terracotta/ceramic pot with recessed rim & pebbles
        ...buildSteppedPot({ width: 0.138, height: 0.095, color: secondary, material: 'ceramic' }),
        // Ribbed main cactus column (core + 4 subtle vertical ridge ribs + crown cap)
        box(0, 0.18, 0, 0.064, 0.17, 0.064, p.base, { primitive: 'bevel', material: 'foliage' }),
        box(0, 0.182, 0, 0.074, 0.154, 0.03, p.light, { primitive: 'chamfer', material: 'foliage' }),
        box(0, 0.182, 0, 0.03, 0.154, 0.074, p.mid, { primitive: 'chamfer', material: 'foliage' }),
        box(0, 0.268, 0, 0.052, 0.02, 0.052, p.highlight, { primitive: 'bevel', material: 'foliage' }),
        // Left stepped cactus arm with elbow & vertical rib
        box(-0.052, 0.172, 0, 0.044, 0.032, 0.034, p.mid, { primitive: 'chamfer', material: 'foliage' }),
        box(-0.074, 0.212, 0, 0.036, 0.088, 0.036, p.base, { primitive: 'bevel', material: 'foliage' }),
        box(-0.074, 0.214, 0, 0.042, 0.072, 0.018, p.light, { primitive: 'box', material: 'foliage', detail: true }),
        box(-0.074, 0.258, 0, 0.028, 0.014, 0.028, p.highlight, { primitive: 'bevel', material: 'foliage' }),
        // Right lower stepped arm
        box(0.05, 0.152, 0.004, 0.04, 0.03, 0.032, p.shadow, { primitive: 'chamfer', material: 'foliage' }),
        box(0.07, 0.188, 0.004, 0.034, 0.072, 0.034, p.base, { primitive: 'bevel', material: 'foliage' }),
        box(0.07, 0.226, 0.004, 0.026, 0.012, 0.026, p.light, { primitive: 'bevel', material: 'foliage' }),
        // Tiny offshoot pup near base
        box(0.018, 0.118, 0.042, 0.026, 0.044, 0.026, p.light, {
          primitive: 'bevel',
          material: 'foliage',
          detail: true,
        }),
        // Layered blocky cactus blossom (4 petals + bright pollen center)
        box(0, 0.284, 0, 0.036, 0.016, 0.022, a.base, { primitive: 'chamfer', material: 'foliage' }),
        box(0, 0.284, 0, 0.022, 0.016, 0.036, a.light, { primitive: 'chamfer', material: 'foliage' }),
        box(0, 0.293, 0, 0.016, 0.012, 0.016, a.highlight, { primitive: 'box', material: 'foliage', detail: true }),
      ];

    case 'plant_bonsai':
      return [
        // Rectangular footed ceramic bonsai tray + moss accents
        ...buildRectangularTray({ width: 0.205, height: 0.066, depth: 0.138, color: secondary }),
        box(-0.048, 0.07, 0.02, 0.048, 0.012, 0.036, p.shadow, { primitive: 'box', material: 'foliage', detail: true }),
        box(0.052, 0.07, -0.018, 0.042, 0.012, 0.034, p.mid, { primitive: 'box', material: 'foliage', detail: true }),
        // Root flare & stepped organic bonsai trunk
        box(-0.024, 0.078, 0.002, 0.05, 0.022, 0.044, a.shadow, { primitive: 'chamfer', material: 'walnut' }),
        box(-0.022, 0.114, 0, 0.034, 0.062, 0.034, a.base, { primitive: 'chamfer', material: 'walnut' }),
        box(-0.004, 0.156, -0.004, 0.032, 0.054, 0.03, a.light, { primitive: 'chamfer', material: 'walnut' }),
        box(0.018, 0.194, -0.006, 0.026, 0.052, 0.026, a.base, { primitive: 'chamfer', material: 'walnut' }),
        // Left & right angular geometric branches
        box(-0.052, 0.15, 0.01, 0.056, 0.02, 0.022, a.mid, { primitive: 'chamfer', material: 'walnut' }),
        box(-0.074, 0.168, 0.014, 0.022, 0.03, 0.02, a.light, { primitive: 'box', material: 'walnut' }),
        box(0.052, 0.184, 0.006, 0.048, 0.018, 0.02, a.mid, { primitive: 'chamfer', material: 'walnut' }),
        // Three sculpted multi-block cubic foliage cloud pads
        ...buildFoliageCluster({
          x: -0.076,
          y: 0.196,
          z: 0.016,
          rx: 0.088,
          ry: 0.048,
          rz: 0.076,
          baseColor: p.mid,
          rotY: 0.12,
        }),
        ...buildFoliageCluster({
          x: 0.068,
          y: 0.214,
          z: 0.008,
          rx: 0.078,
          ry: 0.044,
          rz: 0.07,
          baseColor: p.base,
          rotY: -0.18,
        }),
        ...buildFoliageCluster({
          x: 0.012,
          y: 0.252,
          z: -0.008,
          rx: 0.118,
          ry: 0.058,
          rz: 0.096,
          baseColor: p.light,
          rotY: 0.06,
        }),
      ];

    case 'plant_monstera': {
      // Helper for notched blocky monstera leaf composed of 3 stepped rectangular segments + vein
      const leaf = (
        x: number,
        y: number,
        z: number,
        w: number,
        d: number,
        rotY: number,
        rotZ: number,
        color: string,
        veinColor: string,
      ): VoxelBoxSpecData[] => [
        box(x, y, z, w, 0.016, d * 0.56, color, { primitive: 'chamfer', material: 'foliage', rotY, rotZ }),
        box(
          x + Math.cos(rotY) * w * 0.18,
          y + 0.005,
          z - Math.sin(rotY) * w * 0.18,
          w * 0.64,
          0.015,
          d * 0.86,
          shadeHex(color, 0.08),
          {
            primitive: 'chamfer',
            material: 'foliage',
            rotY,
            rotZ,
          },
        ),
        box(x, y + 0.009, z, w * 0.78, 0.008, 0.012, veinColor, {
          primitive: 'box',
          material: 'foliage',
          rotY,
          rotZ,
          detail: true,
        }),
      ];

      return [
        ...buildSteppedPot({ width: 0.145, height: 0.112, color: secondary, material: 'ceramic' }),
        // Moss stake + multi-stem woody/green stalks
        box(-0.008, 0.175, -0.012, 0.022, 0.13, 0.022, '#7d6348', { primitive: 'chamfer', material: 'oak' }),
        box(-0.028, 0.165, 0.014, 0.016, 0.11, 0.016, a.base, { primitive: 'box', material: 'foliage', rotZ: 0.28 }),
        box(0.032, 0.172, -0.01, 0.016, 0.125, 0.016, a.mid, { primitive: 'box', material: 'foliage', rotZ: -0.26 }),
        box(0.004, 0.19, -0.026, 0.016, 0.15, 0.016, a.base, { primitive: 'box', material: 'foliage', rotX: -0.18 }),
        box(0.012, 0.155, 0.036, 0.015, 0.095, 0.015, a.light, { primitive: 'box', material: 'foliage', rotX: 0.32 }),
        // Layered broad blocky monstera leaves in 4 distinct greens
        ...leaf(-0.068, 0.214, 0.032, 0.096, 0.082, 0.34, 0.28, p.base, p.highlight),
        ...leaf(0.072, 0.232, -0.018, 0.102, 0.086, -0.38, -0.26, p.light, p.highlight),
        ...leaf(0.002, 0.272, -0.044, 0.108, 0.092, 0.14, 0.08, p.highlight, p.light),
        ...leaf(0.018, 0.194, 0.072, 0.086, 0.074, -0.22, -0.14, p.mid, p.light),
        ...leaf(-0.056, 0.254, -0.032, 0.08, 0.068, 0.62, 0.22, p.shadow, p.base),
      ];
    }

    case 'lamp_modern':
      // Bulb glow from FunctionalDeskItems sits at [0, 0.234, 0.085]
      return [
        // Stepped weighted base + anti-slip foot pad + power switch toggle
        box(0, 0.006, 0, 0.146, 0.012, 0.146, s.shadow, { primitive: 'chamfer', material: 'mattePlastic' }),
        box(0, 0.02, 0, 0.132, 0.02, 0.132, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.033, -0.02, 0.058, 0.012, 0.058, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.036, 0.034, 0.034, 0.018, 0.01, 0.022, a.base, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        // Articulated twin-segment arm with brass elbow joint
        box(0, 0.108, -0.032, 0.022, 0.15, 0.022, s.mid, { primitive: 'chamfer', material: 'powderCoat', rotX: -0.14 }),
        box(0, 0.184, -0.042, 0.032, 0.028, 0.032, '#c8a978', { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.238, -0.012, 0.02, 0.125, 0.02, s.base, { primitive: 'chamfer', material: 'powderCoat', rotX: 0.48 }),
        box(0, 0.284, 0.034, 0.028, 0.024, 0.028, '#c8a978', { primitive: 'chamfer', material: 'brushedMetal' }),
        // Layered rectangular studio shade hood + top cooling vents + inner diffuser above [0, 0.234, 0.085]
        box(0, 0.278, 0.085, 0.118, 0.014, 0.068, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.262, 0.085, 0.142, 0.026, 0.084, p.base, { primitive: 'bevel', material: 'powderCoat' }),
        box(0, 0.249, 0.085, 0.136, 0.008, 0.078, p.shadow, { primitive: 'box', material: 'powderCoat' }),
        box(0, 0.244, 0.085, 0.108, 0.01, 0.056, a.highlight, { primitive: 'box', material: 'frostedGlass' }),
        // Cooling vent bars on top of hood
        ...[-0.032, 0, 0.032].map((vx) =>
          box(vx, 0.287, 0.085, 0.014, 0.005, 0.036, s.shadow, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
        ),
      ];

    case 'lamp_retro':
      // Bulb glow from FunctionalDeskItems sits at [0, 0.157, 0]
      return [
        // Tiered vintage pedestal base
        box(0, 0.012, 0, 0.132, 0.024, 0.132, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.034, 0, 0.106, 0.022, 0.106, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.054, 0, 0.068, 0.02, 0.068, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Fluted stem + decorative mid collar
        box(0, 0.108, 0, 0.038, 0.095, 0.038, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.104, 0, 0.054, 0.02, 0.054, a.base, { primitive: 'chamfer', material: 'ceramic' }),
        // Brass socket & dangling pull-chain
        box(0, 0.158, 0, 0.044, 0.024, 0.044, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.044, 0.142, 0.022, 0.008, 0.044, 0.008, s.light, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        box(0.044, 0.118, 0.022, 0.015, 0.015, 0.015, a.highlight, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        // Layered stepped blocky fabric shade (tapered 2-tier cozy drum with crisp ribs)
        box(0, 0.172, 0, 0.174, 0.014, 0.174, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.212, 0, 0.168, 0.072, 0.168, p.base, { primitive: 'bevel', material: 'fabric' }),
        box(0, 0.256, 0, 0.152, 0.032, 0.152, p.light, { primitive: 'chamfer', material: 'fabric' }),
        // Pleat ribs around shade perimeter for handcrafted voxel texture
        ...[-0.048, 0, 0.048].flatMap((offset) => [
          box(offset, 0.218, 0.086, 0.014, 0.078, 0.008, p.mid, { primitive: 'box', material: 'fabric', detail: true }),
          box(offset, 0.218, -0.086, 0.014, 0.078, 0.008, p.shadow, {
            primitive: 'box',
            material: 'fabric',
            detail: true,
          }),
        ]),
        // Warm inner glow core + upper trim ring + stepped finial
        box(0, 0.17, 0, 0.144, 0.012, 0.144, a.highlight, { primitive: 'box', material: 'frostedGlass' }),
        box(0, 0.276, 0, 0.156, 0.012, 0.156, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.292, 0, 0.038, 0.022, 0.038, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.308, 0, 0.022, 0.014, 0.022, a.highlight, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
      ];

    case 'mini_fan':
      // Spinning blades from FunctionalDeskItems sit at [0, 0.19, 0.023] (radius ~0.07)
      return [
        // Stepped desk base + 3 tactile speed buttons
        box(0, 0.01, 0, 0.184, 0.02, 0.146, s.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.028, -0.004, 0.164, 0.022, 0.128, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
        box(-0.034, 0.041, 0.034, 0.02, 0.01, 0.018, a.shadow, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
        box(0, 0.041, 0.034, 0.02, 0.01, 0.018, a.base, { primitive: 'box', material: 'glossyPlastic', detail: true }),
        box(0.034, 0.041, 0.034, 0.02, 0.01, 0.018, a.highlight, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
        // Neck stand + oscillation hinge collar
        box(0, 0.098, -0.022, 0.034, 0.126, 0.034, s.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.155, -0.022, 0.044, 0.024, 0.044, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Rear motor pod & cooling cap (strictly behind z = 0.005 so blades at z = 0.023 spin freely)
        box(0, 0.19, -0.028, 0.072, 0.072, 0.056, p.shadow, { primitive: 'bevel', material: 'powderCoat' }),
        box(0, 0.19, -0.058, 0.048, 0.048, 0.014, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Rear safety guard backing crossbars behind blades
        box(0, 0.19, 0.004, 0.156, 0.012, 0.008, s.mid, { primitive: 'box', material: 'brushedMetal' }),
        box(0, 0.19, 0.004, 0.012, 0.156, 0.008, s.mid, { primitive: 'box', material: 'brushedMetal' }),
        // Crisp 8-segment blocky octagonal outer safety cage around [0, 0.19, 0.022]
        box(0, 0.276, 0.02, 0.088, 0.015, 0.048, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.104, 0.02, 0.088, 0.015, 0.048, p.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
        box(-0.086, 0.19, 0.02, 0.015, 0.088, 0.048, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0.086, 0.19, 0.02, 0.015, 0.088, 0.048, p.mid, { primitive: 'chamfer', material: 'powderCoat' }),
        box(-0.062, 0.252, 0.02, 0.068, 0.015, 0.046, p.light, {
          primitive: 'chamfer',
          material: 'powderCoat',
          rotZ: Math.PI / 4,
        }),
        box(0.062, 0.252, 0.02, 0.068, 0.015, 0.046, p.base, {
          primitive: 'chamfer',
          material: 'powderCoat',
          rotZ: -Math.PI / 4,
        }),
        box(-0.062, 0.128, 0.02, 0.068, 0.015, 0.046, p.mid, {
          primitive: 'chamfer',
          material: 'powderCoat',
          rotZ: -Math.PI / 4,
        }),
        box(0.062, 0.128, 0.02, 0.068, 0.015, 0.046, p.shadow, {
          primitive: 'chamfer',
          material: 'powderCoat',
          rotZ: Math.PI / 4,
        }),
        // Front center badge cap right in front of blade hub
        box(0, 0.19, 0.036, 0.034, 0.034, 0.014, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.19, 0.044, 0.018, 0.018, 0.006, a.highlight, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
      ];

    case 'digital_clock':
      // Live ClockDisplay canvas sits at [0, 0.066, 0.057], size [0.184, 0.076]
      return [
        // Twin rubberized feet
        box(-0.082, 0.007, 0, 0.042, 0.014, 0.072, s.deep, { primitive: 'box', material: 'mattePlastic' }),
        box(0.082, 0.007, 0, 0.042, 0.014, 0.072, s.deep, { primitive: 'box', material: 'mattePlastic' }),
        // Main wooden/matte desktop chassis
        box(0, 0.068, -0.002, 0.244, 0.116, 0.094, s.base, { primitive: 'bevel', material: 'oak' }),
        // Top cap trim + side acoustic slits
        box(0, 0.128, -0.002, 0.236, 0.012, 0.088, s.light, { primitive: 'chamfer', material: 'oak' }),
        box(-0.124, 0.068, -0.002, 0.008, 0.072, 0.052, s.shadow, {
          primitive: 'box',
          material: 'walnut',
          detail: true,
        }),
        box(0.124, 0.068, -0.002, 0.008, 0.072, 0.052, s.shadow, {
          primitive: 'box',
          material: 'walnut',
          detail: true,
        }),
        // Recessed 4-rail front bezel framing live ClockDisplay cleanly behind z = 0.056
        ...buildRectFrameZ(0, 0.066, 0.05, 0.222, 0.104, 0.014, 0.012, s.mid, 'walnut', 'chamfer'),
        // Dark matte glass backing panel behind z = 0.056
        box(0, 0.066, 0.048, 0.198, 0.082, 0.008, p.deep, { primitive: 'box', material: 'screen' }),
        // Top tactile snooze bar + 2 small set buttons
        box(0, 0.138, 0.004, 0.076, 0.014, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(-0.068, 0.137, 0.004, 0.022, 0.011, 0.022, s.shadow, {
          primitive: 'box',
          material: 'mattePlastic',
          detail: true,
        }),
        box(0.068, 0.137, 0.004, 0.022, 0.011, 0.022, s.shadow, {
          primitive: 'box',
          material: 'mattePlastic',
          detail: true,
        }),
      ];

    case 'aquarium':
      // AquariumLife swims inside x ∈ [-0.076, 0.076], y ∈ [0.108, 0.16], z ∈ [-0.032, 0.032]
      return [
        // Stepped tabletop plinth base
        box(0, 0.009, 0, 0.292, 0.018, 0.182, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.028, 0, 0.28, 0.024, 0.17, s.base, { primitive: 'chamfer', material: 'oak' }),
        box(0, 0.042, 0, 0.286, 0.008, 0.176, p.shadow, { primitive: 'box', material: 'powderCoat' }),
        // Four crisp corner pillars
        ...[-0.134, 0.134].flatMap((x) =>
          [-0.079, 0.079].map((z) =>
            box(x, 0.134, z, 0.014, 0.196, 0.014, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
          ),
        ),
        // Stepped top hood + built-in LED light bar + feeding hatch
        box(0, 0.23, 0, 0.286, 0.018, 0.176, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.244, 0, 0.262, 0.014, 0.152, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0.07, 0.252, 0.02, 0.068, 0.006, 0.048, s.light, {
          primitive: 'box',
          material: 'mattePlastic',
          detail: true,
        }),
        box(0, 0.219, 0, 0.2, 0.008, 0.026, '#e8f7ff', { primitive: 'box', material: 'frostedGlass' }),
        // Layered sandy riverbed + decorative river pebbles
        box(0, 0.052, 0, 0.252, 0.02, 0.142, '#d8bc8b', { primitive: 'box', material: 'soil' }),
        box(-0.075, 0.064, -0.028, 0.072, 0.014, 0.056, '#c7a774', { primitive: 'chamfer', material: 'soil' }),
        box(0.088, 0.066, -0.036, 0.046, 0.024, 0.042, '#82878c', { primitive: 'chamfer', material: 'stone' }),
        box(0.056, 0.062, -0.048, 0.028, 0.018, 0.028, '#9ca0a4', {
          primitive: 'box',
          material: 'stone',
          detail: true,
        }),
        // Left driftwood + layered aquatic kelp stalks (positioned safely outside swim core)
        box(-0.098, 0.092, -0.042, 0.018, 0.068, 0.018, '#7a593f', {
          primitive: 'chamfer',
          material: 'walnut',
          rotZ: -0.22,
        }),
        box(-0.086, 0.114, -0.044, 0.034, 0.014, 0.016, '#8b684b', {
          primitive: 'box',
          material: 'walnut',
          rotZ: 0.35,
        }),
        box(-0.104, 0.106, 0.028, 0.016, 0.088, 0.016, '#5ea16d', { primitive: 'box', material: 'foliage' }),
        box(-0.092, 0.132, 0.024, 0.028, 0.018, 0.016, '#7ac489', {
          primitive: 'box',
          material: 'foliage',
          rotZ: 0.32,
        }),
        box(-0.108, 0.118, 0.036, 0.024, 0.016, 0.014, '#4c8859', {
          primitive: 'box',
          material: 'foliage',
          rotZ: -0.28,
        }),
        // Right aquatic coral/plant tuft tucked near rear right corner
        box(0.098, 0.1, -0.032, 0.018, 0.064, 0.018, a.base, { primitive: 'chamfer', material: 'foliage' }),
        box(0.106, 0.124, -0.026, 0.026, 0.026, 0.022, a.light, { primitive: 'box', material: 'foliage' }),
        box(0.086, 0.116, -0.04, 0.02, 0.024, 0.018, a.shadow, { primitive: 'box', material: 'foliage', detail: true }),
      ];

    case 'desk_radio':
      // Tuner glow indicator plane from FunctionalDeskItems sits at [0.043, 0.104, 0.07], size [0.065, 0.018]
      return [
        // Four low isolation feet
        ...[-0.088, 0.088].flatMap((x) =>
          [-0.036, 0.036].map((z) =>
            box(x, 0.007, z, 0.026, 0.014, 0.024, p.deep, { primitive: 'box', material: 'mattePlastic' }),
          ),
        ),
        // Warm retro wood cabinet body + top chamfered bezel
        box(0, 0.08, 0, 0.242, 0.136, 0.112, p.base, { primitive: 'bevel', material: 'paintedWood' }),
        box(0, 0.148, 0, 0.234, 0.012, 0.104, p.light, { primitive: 'chamfer', material: 'paintedWood' }),
        // Recessed front faceplate
        box(0, 0.08, 0.056, 0.222, 0.118, 0.008, s.highlight, { primitive: 'chamfer', material: 'mattePlastic' }),
        // Left speaker grille frame + horizontal acoustic slats
        ...buildRectFrameZ(-0.058, 0.08, 0.062, 0.092, 0.098, 0.009, 0.008, p.shadow, 'walnut', 'box'),
        box(-0.058, 0.08, 0.059, 0.078, 0.084, 0.006, s.shadow, { primitive: 'box', material: 'fabric' }),
        ...[-0.028, -0.01, 0.008, 0.026].map((dy) =>
          box(-0.058, 0.08 + dy, 0.063, 0.074, 0.006, 0.006, s.light, {
            primitive: 'box',
            material: 'oak',
            detail: true,
          }),
        ),
        // Right tuner display bezel + dark recessed dial glass behind z = 0.070
        ...buildRectFrameZ(0.043, 0.104, 0.062, 0.092, 0.046, 0.009, 0.01, p.mid, 'walnut', 'box'),
        box(0.043, 0.104, 0.06, 0.076, 0.032, 0.006, '#173836', { primitive: 'box', material: 'screen' }),
        // Dual stepped tuning & volume knobs + preset push buttons
        box(0.024, 0.05, 0.064, 0.028, 0.028, 0.016, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.024, 0.05, 0.073, 0.014, 0.014, 0.006, a.highlight, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        box(0.066, 0.05, 0.064, 0.026, 0.026, 0.016, a.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.066, 0.05, 0.073, 0.012, 0.012, 0.006, a.highlight, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        // Carry handle brackets & top bar
        box(-0.076, 0.164, 0, 0.014, 0.024, 0.018, s.mid, { primitive: 'box', material: 'brushedMetal' }),
        box(0.076, 0.164, 0, 0.014, 0.024, 0.018, s.mid, { primitive: 'box', material: 'brushedMetal' }),
        box(0, 0.176, 0, 0.166, 0.013, 0.018, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Telescopic angled antenna + tip bead
        box(0.088, 0.194, -0.034, 0.01, 0.104, 0.01, '#cfd5dc', {
          primitive: 'box',
          material: 'brushedMetal',
          rotZ: -0.3,
        }),
        box(0.104, 0.242, -0.034, 0.016, 0.016, 0.016, a.highlight, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
      ];

    case 'living_plant':
      // Growth stages 1 & 2 mount at y >= 0.12 in FunctionalDeskItems
      return [
        ...buildSteppedPot({ width: 0.146, height: 0.094, color: secondary, material: 'ceramic' }),
        // Starter central stem + twin playful voxel sprout leaves
        box(0, 0.118, 0, 0.02, 0.054, 0.02, p.shadow, { primitive: 'chamfer', material: 'foliage' }),
        box(-0.024, 0.144, 0.008, 0.042, 0.018, 0.032, p.base, {
          primitive: 'bevel',
          material: 'foliage',
          rotZ: 0.34,
          rotY: 0.2,
        }),
        box(0.024, 0.15, -0.008, 0.044, 0.018, 0.032, a.light, {
          primitive: 'bevel',
          material: 'foliage',
          rotZ: -0.32,
          rotY: -0.22,
        }),
        box(0, 0.16, 0, 0.024, 0.022, 0.024, a.highlight, { primitive: 'bevel', material: 'foliage', detail: true }),
      ];

    case 'figure_robot':
      return [
        // Stepped display plinth with nameplate trim
        box(0, 0.008, 0, 0.132, 0.016, 0.112, s.deep, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.021, 0, 0.118, 0.012, 0.098, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.016, 0.053, 0.046, 0.01, 0.008, a.base, { primitive: 'box', material: 'brushedMetal', detail: true }),
        // Articulated blocky feet, shins, knee joints, and pelvis
        ...[-0.03, 0.03].flatMap((x) => [
          box(x, 0.036, 0.008, 0.038, 0.018, 0.054, s.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
          box(x, 0.066, 0, 0.03, 0.044, 0.034, s.mid, { primitive: 'chamfer', material: 'powderCoat' }),
          box(x, 0.068, 0.019, 0.022, 0.014, 0.008, a.mid, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
        ]),
        box(0, 0.094, 0, 0.092, 0.018, 0.058, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Segmented boxy torso + backpack unit + recessed chest gauge & micro indicators
        box(0, 0.144, 0, 0.11, 0.088, 0.07, p.base, { primitive: 'bevel', material: 'powderCoat' }),
        box(0, 0.184, 0, 0.096, 0.014, 0.062, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
        box(0, 0.146, -0.042, 0.076, 0.062, 0.022, s.mid, { primitive: 'chamfer', material: 'powderCoat' }),
        // Recessed chest screen frame + core light + 2 status buttons
        ...buildRectFrameZ(0, 0.148, 0.037, 0.068, 0.048, 0.008, 0.008, s.base, 'brushedMetal', 'box'),
        box(0, 0.148, 0.036, 0.052, 0.032, 0.006, '#1a2733', { primitive: 'box', material: 'screen' }),
        box(-0.014, 0.148, 0.041, 0.014, 0.014, 0.006, a.highlight, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
        box(0.012, 0.152, 0.041, 0.018, 0.006, 0.006, a.base, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
        box(0.012, 0.141, 0.041, 0.012, 0.006, 0.006, p.highlight, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
        // Pauldrons, segmented arms, and pincer hands
        ...[-1, 1].flatMap((side) => [
          box(side * 0.072, 0.17, 0, 0.034, 0.03, 0.04, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(side * 0.076, 0.132, 0.004, 0.026, 0.052, 0.028, s.base, {
            primitive: 'chamfer',
            material: 'brushedMetal',
          }),
          box(side * 0.076, 0.1, 0.012, 0.028, 0.022, 0.03, s.shadow, { primitive: 'box', material: 'powderCoat' }),
        ]),
        // Neck collar + friendly CRT-style blocky robot head + recessed visor + glowing pixel eyes
        box(0, 0.194, 0, 0.042, 0.016, 0.042, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.236, 0, 0.098, 0.076, 0.082, p.base, { primitive: 'bevel', material: 'powderCoat' }),
        box(0, 0.275, 0, 0.082, 0.01, 0.068, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
        // Ear dials
        box(-0.054, 0.236, 0, 0.014, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.054, 0.236, 0, 0.014, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Recessed visor bezel + glowing eyes
        ...buildRectFrameZ(0, 0.236, 0.043, 0.08, 0.044, 0.007, 0.008, s.base, 'brushedMetal', 'box'),
        box(0, 0.236, 0.041, 0.068, 0.032, 0.006, '#15202b', { primitive: 'box', material: 'screen' }),
        box(-0.018, 0.238, 0.045, 0.015, 0.015, 0.005, a.highlight, { primitive: 'box', material: 'glossyPlastic' }),
        box(0.018, 0.238, 0.045, 0.015, 0.015, 0.005, a.highlight, { primitive: 'box', material: 'glossyPlastic' }),
        // Antenna stem + beacon cube
        box(0, 0.292, 0, 0.012, 0.03, 0.012, s.light, { primitive: 'box', material: 'brushedMetal' }),
        box(0, 0.312, 0, 0.022, 0.022, 0.022, a.highlight, { primitive: 'chamfer', material: 'glossyPlastic' }),
      ];

    case 'figure_cat':
      return [
        // Quilted display cushion with corner tassels
        box(0, 0.012, 0, 0.142, 0.024, 0.142, s.shadow, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.028, 0, 0.132, 0.014, 0.132, s.base, { primitive: 'bevel', material: 'fabric' }),
        ...[-0.068, 0.068].flatMap((x) =>
          [-0.068, 0.068].map((z) =>
            box(x, 0.012, z, 0.016, 0.012, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
          ),
        ),
        // Sitting lucky cat body + belly patch + tucked haunches + rear curled tail
        box(0, 0.088, -0.002, 0.098, 0.106, 0.088, p.base, { primitive: 'bevel', material: 'ceramic' }),
        box(0, 0.078, 0.038, 0.066, 0.076, 0.02, p.highlight, { primitive: 'chamfer', material: 'ceramic' }),
        box(-0.044, 0.056, 0.016, 0.032, 0.04, 0.046, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        box(0.044, 0.056, 0.016, 0.032, 0.04, 0.046, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        box(0, 0.062, -0.054, 0.028, 0.058, 0.026, p.mid, { primitive: 'chamfer', material: 'ceramic', rotX: -0.25 }),
        // Gold koban lucky coin held on chest
        box(-0.014, 0.082, 0.052, 0.036, 0.046, 0.012, '#e2b64c', { primitive: 'chamfer', material: 'brushedMetal' }),
        box(-0.014, 0.082, 0.059, 0.02, 0.028, 0.004, '#f5d47a', {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
        // Raised beckoning paw + resting paw
        box(0.056, 0.132, 0.02, 0.03, 0.062, 0.03, p.light, { primitive: 'bevel', material: 'ceramic', rotZ: -0.2 }),
        box(0.062, 0.164, 0.026, 0.032, 0.024, 0.028, p.highlight, { primitive: 'chamfer', material: 'ceramic' }),
        box(-0.036, 0.084, 0.046, 0.026, 0.026, 0.028, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        // Red/accent collar + golden bell
        box(0, 0.14, 0.006, 0.094, 0.018, 0.088, a.base, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.13, 0.052, 0.024, 0.024, 0.022, '#e8be52', { primitive: 'chamfer', material: 'brushedMetal' }),
        // Sculpted blocky head + chubby cheeks + stepped ears + happy eyes & nose
        box(0, 0.184, 0.004, 0.096, 0.076, 0.084, p.base, { primitive: 'bevel', material: 'ceramic' }),
        box(-0.038, 0.172, 0.022, 0.032, 0.034, 0.054, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        box(0.038, 0.172, 0.022, 0.032, 0.034, 0.054, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        // Stepped triangular-silhouette blocky ears
        ...[-1, 1].flatMap((side) => [
          box(side * 0.034, 0.228, 0.004, 0.028, 0.026, 0.024, p.base, { primitive: 'chamfer', material: 'ceramic' }),
          box(side * 0.036, 0.244, 0.004, 0.018, 0.016, 0.018, p.light, { primitive: 'box', material: 'ceramic' }),
          box(side * 0.034, 0.228, 0.015, 0.014, 0.018, 0.006, '#e2a3a3', {
            primitive: 'box',
            material: 'ceramic',
            detail: true,
          }),
        ]),
        // Eyes, pink nose, and whisker marks
        box(-0.022, 0.19, 0.047, 0.016, 0.014, 0.008, '#1e2229', { primitive: 'box', material: 'glossyPlastic' }),
        box(0.022, 0.19, 0.047, 0.016, 0.014, 0.008, '#1e2229', { primitive: 'box', material: 'glossyPlastic' }),
        box(0, 0.178, 0.049, 0.012, 0.009, 0.008, '#d48686', { primitive: 'box', material: 'ceramic', detail: true }),
        box(-0.044, 0.178, 0.048, 0.018, 0.005, 0.004, '#5a5f69', {
          primitive: 'box',
          material: 'ceramic',
          detail: true,
        }),
        box(0.044, 0.178, 0.048, 0.018, 0.005, 0.004, '#5a5f69', {
          primitive: 'box',
          material: 'ceramic',
          detail: true,
        }),
      ];

    case 'mug_artisan':
      return [
        // Stepped walnut coaster with recessed inner ring
        box(0, 0.007, 0, 0.132, 0.014, 0.132, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.016, 0, 0.118, 0.008, 0.118, s.base, { primitive: 'chamfer', material: 'oak' }),
        // Glazed artisan mug (unglazed clay foot, main body, accent stripe, crisp rim)
        box(0, 0.028, 0, 0.082, 0.018, 0.082, '#c8a784', { primitive: 'chamfer', material: 'ceramic' }),
        box(0, 0.076, 0, 0.094, 0.082, 0.094, p.base, { primitive: 'bevel', material: 'ceramic' }),
        box(0, 0.068, 0, 0.098, 0.024, 0.098, a.base, { primitive: 'chamfer', material: 'ceramic' }),
        box(0, 0.121, 0, 0.099, 0.014, 0.099, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        // Crisp 3-part blocky D-handle
        box(0.058, 0.1, 0, 0.032, 0.016, 0.02, p.light, { primitive: 'chamfer', material: 'ceramic' }),
        box(0.058, 0.052, 0, 0.032, 0.016, 0.02, p.shadow, { primitive: 'chamfer', material: 'ceramic' }),
        box(0.072, 0.076, 0, 0.016, 0.056, 0.02, p.base, { primitive: 'chamfer', material: 'ceramic' }),
        // Coffee surface + micro latte foam art
        box(0, 0.125, 0, 0.078, 0.008, 0.078, '#5a3622', { primitive: 'box', material: 'glossyPlastic' }),
        box(0, 0.13, 0, 0.036, 0.004, 0.03, '#efe0c8', { primitive: 'box', material: 'ceramic', detail: true }),
        box(0.006, 0.131, 0.01, 0.016, 0.004, 0.016, '#f8efe0', {
          primitive: 'box',
          material: 'ceramic',
          detail: true,
        }),
      ];

    case 'book_stack': {
      // Helper to build a single hardcover voxel book with separate bottom/top covers, spine + bands, and recessed pages
      const book = (
        x: number,
        yBottom: number,
        z: number,
        w: number,
        h: number,
        d: number,
        rotY: number,
        coverHex: string,
        bandHex: string,
        pageHex: string,
      ): VoxelBoxSpecData[] => {
        const c = deriveToneRamp(coverHex);
        const cos = Math.cos(rotY);
        const sin = Math.sin(rotY);
        const at = (
          lx: number,
          ly: number,
          lz: number,
          sx: number,
          sy: number,
          sz: number,
          col: string,
          extra?: Partial<VoxelBoxSpecData>,
        ) =>
          box(x + lx * cos + lz * sin, yBottom + ly, z - lx * sin + lz * cos, sx, sy, sz, col, {
            primitive: 'chamfer',
            material: 'fabric',
            rotY,
            ...extra,
          });
        const coverT = 0.007;
        const pageH = h - coverT * 2;
        return [
          // Bottom cover, top cover, spine
          at(0, coverT / 2, 0, w, coverT, d, c.shadow),
          at(0, h - coverT / 2, 0, w, coverT, d, c.light),
          at(-w / 2 + 0.008, h / 2, 0, 0.016, h, d, c.base),
          // Recessed page block
          at(0.006, h / 2, 0, w - 0.018, pageH, d - 0.012, pageHex, { primitive: 'box', material: 'paper' }),
          // Spine decorative bands
          at(-w / 2 + 0.004, h / 2, -d * 0.28, 0.01, h * 0.86, 0.012, bandHex, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          at(-w / 2 + 0.004, h / 2, d * 0.28, 0.01, h * 0.86, 0.012, bandHex, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
        ];
      };

      return [
        ...book(0, 0, 0, 0.188, 0.042, 0.14, 0, primary, a.highlight, '#f5f0e4'),
        ...book(-0.006, 0.042, -0.004, 0.17, 0.038, 0.128, 0.13, secondary, p.highlight, '#ece2ce'),
        ...book(0.006, 0.08, 0.004, 0.154, 0.036, 0.116, -0.1, accent, s.highlight, '#f6efe0'),
        // Cover title plate + protruding bookmark ribbon on top book
        box(0.012, 0.118, 0.004, 0.068, 0.005, 0.042, '#f4ead2', {
          primitive: 'box',
          material: 'paper',
          rotY: -0.1,
          detail: true,
        }),
        box(0.064, 0.098, 0.056, 0.014, 0.006, 0.038, p.highlight, {
          primitive: 'box',
          material: 'fabric',
          rotY: -0.1,
          detail: true,
        }),
      ];
    }

    case 'photo_frame':
      // Dynamic scene planes from FunctionalDeskItems sit at z = 0.026..0.027 centered on [0, 0.098] size ~[0.096, 0.117]
      return [
        // Angled easel stand + hinged back brace
        box(0, 0.056, -0.044, 0.036, 0.112, 0.018, s.shadow, { primitive: 'chamfer', material: 'walnut', rotX: -0.34 }),
        box(0, 0.044, -0.018, 0.03, 0.014, 0.044, s.mid, { primitive: 'box', material: 'walnut' }),
        // Solid backing board
        box(0, 0.098, 0.004, 0.15, 0.186, 0.014, p.shadow, { primitive: 'chamfer', material: 'paintedWood' }),
        // 4-rail stepped mitered outer frame creating genuine shadow recess around artwork
        ...buildRectFrameZ(0, 0.098, 0.018, 0.162, 0.198, 0.019, 0.022, primary, 'paintedWood', 'chamfer'),
        // Crisp inner accent liner
        ...buildRectFrameZ(0, 0.098, 0.02, 0.126, 0.162, 0.005, 0.01, s.light, 'brushedMetal', 'box'),
        // Off-white archival mat + minimalist voxel landscape tucked safely behind z = 0.025
        box(0, 0.098, 0.016, 0.118, 0.154, 0.008, '#f7f3eb', { primitive: 'box', material: 'paper' }),
        box(0, 0.098, 0.021, 0.092, 0.116, 0.004, mixHex(accent, '#e8f1f8', 0.45), {
          primitive: 'box',
          material: 'paper',
        }),
        box(-0.016, 0.072, 0.023, 0.052, 0.042, 0.004, s.base, { primitive: 'box', material: 'paper', detail: true }),
        box(0.02, 0.068, 0.023, 0.044, 0.032, 0.004, s.shadow, { primitive: 'box', material: 'paper', detail: true }),
        box(0.022, 0.128, 0.023, 0.022, 0.022, 0.004, a.highlight, {
          primitive: 'box',
          material: 'paper',
          detail: true,
        }),
      ];

    case 'mini_speaker':
      return [
        // Isolation base pads
        box(-0.058, 0.007, 0, 0.034, 0.014, 0.078, p.deep, { primitive: 'box', material: 'mattePlastic' }),
        box(0.058, 0.007, 0, 0.034, 0.014, 0.078, p.deep, { primitive: 'box', material: 'mattePlastic' }),
        // Main acoustic cabinet + recessed front baffle
        box(0, 0.076, 0, 0.18, 0.128, 0.098, p.base, { primitive: 'bevel', material: 'mattePlastic' }),
        ...buildRectFrameZ(0, 0.076, 0.05, 0.172, 0.12, 0.01, 0.01, p.light, 'mattePlastic', 'chamfer'),
        box(0, 0.076, 0.048, 0.154, 0.102, 0.006, s.shadow, { primitive: 'box', material: 'fabric' }),
        // Dual stepped concentric blocky speaker drivers (outer ring + mid cone + dust cap)
        ...[-0.042, 0.042].flatMap((dx) => [
          box(dx, 0.074, 0.052, 0.062, 0.062, 0.008, s.base, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(dx, 0.074, 0.056, 0.046, 0.046, 0.008, s.deep, { primitive: 'chamfer', material: 'fabric' }),
          box(dx, 0.074, 0.061, 0.022, 0.022, 0.008, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        ]),
        // Top control deck bar + 3 tactile buttons + power LED
        box(0, 0.144, 0, 0.132, 0.01, 0.046, a.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
        ...[-0.032, 0, 0.032].map((bx, idx) =>
          box(bx, 0.151, 0, 0.018, 0.007, 0.018, idx === 1 ? a.highlight : p.light, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
        ),
        box(0.066, 0.112, 0.053, 0.012, 0.008, 0.006, '#8ee6b2', {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
      ];

    case 'globe':
      return [
        // Turned stepped wooden/brass pedestal base
        box(0, 0.01, 0, 0.132, 0.02, 0.132, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.027, 0, 0.098, 0.016, 0.098, s.base, { primitive: 'chamfer', material: 'oak' }),
        box(0, 0.054, 0, 0.028, 0.042, 0.028, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
        // C-shaped blocky brass meridian arc & polar axles
        box(0.038, 0.074, 0, 0.09, 0.014, 0.018, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.082, 0.152, 0, 0.016, 0.156, 0.018, '#d4af67', { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0.038, 0.23, 0, 0.09, 0.014, 0.018, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.084, 0, 0.014, 0.02, 0.014, '#a68242', { primitive: 'box', material: 'brushedMetal' }),
        box(0, 0.22, 0, 0.014, 0.02, 0.014, '#a68242', { primitive: 'box', material: 'brushedMetal' }),
        // Multi-tier stepped voxel Earth sphere (cross-cuboid core for authentic rounded-block silhouette)
        box(0, 0.152, 0, 0.104, 0.104, 0.104, p.base, { primitive: 'chamfer', material: 'mattePlastic' }),
        box(0, 0.152, 0, 0.122, 0.082, 0.082, p.mid, { primitive: 'chamfer', material: 'mattePlastic' }),
        box(0, 0.152, 0, 0.082, 0.122, 0.082, p.light, { primitive: 'chamfer', material: 'mattePlastic' }),
        box(0, 0.152, 0, 0.082, 0.082, 0.122, p.base, { primitive: 'chamfer', material: 'mattePlastic' }),
        // Polar ice caps
        box(0, 0.214, 0, 0.048, 0.01, 0.048, '#f0f5fa', { primitive: 'box', material: 'mattePlastic' }),
        box(0, 0.09, 0, 0.048, 0.01, 0.048, '#e3ebf2', { primitive: 'box', material: 'mattePlastic' }),
        // Raised voxel continents wrapping all 4 sides
        box(-0.024, 0.168, 0.058, 0.044, 0.038, 0.014, a.base, { primitive: 'box', material: 'foliage' }),
        box(0.028, 0.132, 0.058, 0.038, 0.036, 0.014, a.light, { primitive: 'box', material: 'foliage' }),
        box(0.008, 0.164, -0.058, 0.052, 0.04, 0.014, a.mid, { primitive: 'box', material: 'foliage' }),
        box(-0.058, 0.152, -0.012, 0.014, 0.044, 0.042, a.base, { primitive: 'box', material: 'foliage' }),
        box(0.058, 0.166, 0.014, 0.014, 0.034, 0.036, a.light, { primitive: 'box', material: 'foliage' }),
      ];

    case 'pet_corgi':
    case 'pet_cat':
    case 'pet_shiba':
    case 'pet_duck':
      return flattenPetRig(buildPetRigParts(baseModel, palette));

    case 'seasonal_lantern':
      return [
        // Weighted silk tassel drop + knot
        box(0, 0.024, 0, 0.032, 0.048, 0.032, a.shadow, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.052, 0, 0.044, 0.016, 0.044, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
        // Stepped wooden lower cap
        box(0, 0.072, 0, 0.104, 0.024, 0.104, s.base, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.088, 0, 0.128, 0.014, 0.128, s.light, { primitive: 'chamfer', material: 'walnut' }),
        // Glowing stepped blocky lantern chamber (inner paper glow + 4 corner frame ribs + waist band)
        box(0, 0.168, 0, 0.154, 0.148, 0.154, p.base, { primitive: 'bevel', material: 'frostedGlass' }),
        box(0, 0.168, 0, 0.166, 0.112, 0.132, p.light, { primitive: 'chamfer', material: 'frostedGlass' }),
        box(0, 0.168, 0, 0.132, 0.112, 0.166, p.light, { primitive: 'chamfer', material: 'frostedGlass' }),
        ...[-0.078, 0.078].flatMap((x) =>
          [-0.078, 0.078].map((z) =>
            box(x, 0.168, z, 0.016, 0.152, 0.016, s.shadow, { primitive: 'box', material: 'walnut' }),
          ),
        ),
        box(0, 0.168, 0, 0.176, 0.026, 0.176, a.base, { primitive: 'chamfer', material: 'paper' }),
        // Stepped top crown cap + hanging loop
        box(0, 0.248, 0, 0.128, 0.014, 0.128, s.light, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.264, 0, 0.104, 0.024, 0.104, s.base, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.286, 0, 0.052, 0.02, 0.052, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.308, 0, 0.022, 0.03, 0.022, a.base, { primitive: 'box', material: 'brushedMetal' }),
      ];

    case 'seasonal_tree':
      return [
        // Stepped festive planter pot + soil + woody trunk
        ...buildSteppedPot({ width: 0.165, height: 0.112, color: secondary, material: 'ceramic', pebbles: false }),
        box(0, 0.16, 0, 0.052, 0.11, 0.052, '#6b492f', { primitive: 'chamfer', material: 'walnut' }),
        // 4 tiered blocky foliage/blossom layers (handcrafted stepped voxel silhouette, zero smooth cones)
        box(0, 0.222, 0, 0.236, 0.058, 0.236, p.shadow, { primitive: 'bevel', material: 'foliage' }),
        box(0, 0.232, 0, 0.202, 0.056, 0.202, p.base, { primitive: 'bevel', material: 'foliage', rotY: Math.PI / 4 }),
        box(0, 0.288, 0, 0.184, 0.054, 0.184, p.base, { primitive: 'bevel', material: 'foliage' }),
        box(0, 0.296, 0, 0.156, 0.052, 0.156, p.light, { primitive: 'bevel', material: 'foliage', rotY: Math.PI / 4 }),
        box(0, 0.348, 0, 0.132, 0.05, 0.132, p.light, { primitive: 'bevel', material: 'foliage' }),
        box(0, 0.398, 0, 0.082, 0.044, 0.082, p.highlight, { primitive: 'bevel', material: 'foliage' }),
        // Festive voxel ornaments/blossoms nestled along tiers
        box(-0.098, 0.226, 0.092, 0.032, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'glossyPlastic' }),
        box(0.096, 0.226, -0.082, 0.032, 0.032, 0.032, a.highlight, {
          primitive: 'chamfer',
          material: 'glossyPlastic',
        }),
        box(0.084, 0.292, 0.072, 0.028, 0.028, 0.028, a.light, { primitive: 'chamfer', material: 'glossyPlastic' }),
        box(-0.076, 0.294, -0.068, 0.028, 0.028, 0.028, a.base, { primitive: 'chamfer', material: 'glossyPlastic' }),
        box(-0.052, 0.352, 0.054, 0.026, 0.026, 0.026, a.highlight, {
          primitive: 'chamfer',
          material: 'glossyPlastic',
        }),
        // Layered geometric voxel star topper
        box(0, 0.448, 0, 0.052, 0.022, 0.024, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
        box(0, 0.448, 0, 0.022, 0.052, 0.024, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
      ];

    case 'seasonal_banner':
      return [
        // Stepped stand feet
        ...[-0.094, 0.094].flatMap((x) => [
          box(x, 0.01, 0, 0.064, 0.02, 0.086, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(x, 0.025, 0, 0.044, 0.012, 0.056, s.base, { primitive: 'chamfer', material: 'oak' }),
          // Vertical timber poles + finial caps
          box(x, 0.168, 0, 0.02, 0.278, 0.02, s.base, { primitive: 'chamfer', material: 'oak' }),
          box(x, 0.314, 0, 0.03, 0.022, 0.03, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
        ]),
        // Upper & lower hanging crossbars
        box(0, 0.284, 0, 0.228, 0.018, 0.024, s.light, { primitive: 'chamfer', material: 'walnut' }),
        box(0, 0.148, 0, 0.208, 0.016, 0.022, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
        // Layered banner fabric + accent border bands + center emblem diamond
        box(0, 0.216, 0, 0.172, 0.124, 0.018, p.base, { primitive: 'bevel', material: 'fabric' }),
        box(0, 0.268, 0, 0.176, 0.016, 0.024, a.base, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.164, 0, 0.176, 0.016, 0.024, a.mid, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.216, 0.011, 0.046, 0.046, 0.008, a.highlight, {
          primitive: 'chamfer',
          material: 'fabric',
          rotZ: Math.PI / 4,
        }),
        box(0, 0.216, -0.011, 0.046, 0.046, 0.008, a.highlight, {
          primitive: 'chamfer',
          material: 'fabric',
          rotZ: Math.PI / 4,
        }),
        // Hanging corner tassels
        box(-0.076, 0.128, 0, 0.016, 0.026, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
        box(0.076, 0.128, 0, 0.016, 0.026, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
      ];

    case 'gift_box':
      return [
        // Main gift cube with subtle lower base step + overhanging lid
        box(0, 0.008, 0, 0.146, 0.016, 0.146, p.shadow, { primitive: 'chamfer', material: 'paper' }),
        box(0, 0.072, 0, 0.152, 0.116, 0.152, p.base, { primitive: 'bevel', material: 'paper' }),
        box(0, 0.144, 0, 0.17, 0.036, 0.17, s.base, { primitive: 'bevel', material: 'paper' }),
        box(0, 0.163, 0, 0.162, 0.008, 0.162, s.light, { primitive: 'chamfer', material: 'paper' }),
        // Proud satin cross ribbons wrapping box & lid
        box(0, 0.085, 0, 0.174, 0.164, 0.032, a.base, { primitive: 'chamfer', material: 'fabric' }),
        box(0, 0.085, 0, 0.032, 0.164, 0.174, a.mid, { primitive: 'chamfer', material: 'fabric' }),
        // Sculptural 4-part blocky bow loops + central knot + ribbon tails + gift tag
        box(0, 0.178, 0, 0.034, 0.028, 0.034, a.highlight, { primitive: 'chamfer', material: 'fabric' }),
        box(-0.04, 0.184, 0, 0.056, 0.036, 0.036, a.light, { primitive: 'bevel', material: 'fabric', rotZ: 0.24 }),
        box(0.04, 0.184, 0, 0.056, 0.036, 0.036, a.light, { primitive: 'bevel', material: 'fabric', rotZ: -0.24 }),
        box(-0.028, 0.169, 0.038, 0.022, 0.012, 0.044, a.shadow, { primitive: 'box', material: 'fabric', rotY: 0.35 }),
        box(0.028, 0.169, 0.038, 0.022, 0.012, 0.044, a.shadow, { primitive: 'box', material: 'fabric', rotY: -0.35 }),
        box(0.044, 0.168, -0.042, 0.036, 0.006, 0.026, '#f6efe0', {
          primitive: 'box',
          material: 'paper',
          rotY: 0.4,
          detail: true,
        }),
      ];
  }
}

const MODEL_FINISH: Partial<Record<VoxelBaseModelId, Pick<VoxelBoxSpecData, 'primitive' | 'material'>>> = {
  plant_cactus: { primitive: 'bevel', material: 'foliage' },
  plant_monstera: { primitive: 'bevel', material: 'foliage' },
  plant_bonsai: { primitive: 'bevel', material: 'foliage' },
  living_plant: { primitive: 'bevel', material: 'foliage' },
  lamp_modern: { primitive: 'chamfer', material: 'powderCoat' },
  lamp_retro: { primitive: 'chamfer', material: 'brushedMetal' },
  mini_fan: { primitive: 'chamfer', material: 'powderCoat' },
  digital_clock: { primitive: 'bevel', material: 'oak' },
  aquarium: { primitive: 'chamfer', material: 'powderCoat' },
  desk_radio: { primitive: 'bevel', material: 'paintedWood' },
  figure_robot: { primitive: 'chamfer', material: 'powderCoat' },
  figure_cat: { primitive: 'bevel', material: 'ceramic' },
  mug_artisan: { primitive: 'bevel', material: 'ceramic' },
  book_stack: { primitive: 'chamfer', material: 'fabric' },
  photo_frame: { primitive: 'chamfer', material: 'paintedWood' },
  mini_speaker: { primitive: 'bevel', material: 'mattePlastic' },
  globe: { primitive: 'chamfer', material: 'mattePlastic' },
  seasonal_lantern: { primitive: 'bevel', material: 'paper' },
  seasonal_tree: { primitive: 'bevel', material: 'foliage' },
  seasonal_banner: { primitive: 'bevel', material: 'fabric' },
  gift_box: { primitive: 'bevel', material: 'paper' },
};

export function buildBaseVoxelBoxes(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] {
  const recipe = buildRecipe(baseModel, palette);
  const finish = MODEL_FINISH[baseModel];
  return finish ? recipe.map((part) => ({ ...finish, ...part })) : recipe;
}

/**
 * Generates and caches scaled VoxelBoxSpecData[] for any catalog item descriptor.
 */
export function getVoxelAssetBoxes(descriptor: VoxelRecipeDescriptor): readonly VoxelBoxSpecData[] {
  const key = `${descriptor.id}|${descriptor.baseModel}|${descriptor.scale}|${descriptor.palette.primary}|${descriptor.palette.secondary}|${descriptor.palette.accent}`;
  const cached = boxCache.get(key);
  if (cached) return cached;

  const raw = buildBaseVoxelBoxes(descriptor.baseModel, descriptor.palette);
  const s = descriptor.scale;
  const scaled: VoxelBoxSpecData[] = raw.map((b) => ({
    ...b,
    pos: [b.pos[0] * s, b.pos[1] * s, b.pos[2] * s],
    scale: [b.scale[0] * s, b.scale[1] * s, b.scale[2] * s],
  }));

  if (boxCache.size >= 384) {
    const oldest = boxCache.keys().next().value;
    if (oldest !== undefined) boxCache.delete(oldest);
  }
  boxCache.set(key, scaled);
  return scaled;
}

/**
 * Generates accessory voxels positioned cleanly on the pet's head/neck anchor.
 */
const ACCESSORY_ANCHORS = {
  pet_corgi: { eyeY: 0.326, faceZ: 0.325, crownY: 0.4, headZ: 0.184, neckY: 0.243, neckZ: 0.133 },
  pet_cat: { eyeY: 0.331, faceZ: 0.29, crownY: 0.401, headZ: 0.176, neckY: 0.246, neckZ: 0.116 },
  pet_shiba: { eyeY: 0.365, faceZ: 0.317, crownY: 0.449, headZ: 0.187, neckY: 0.275, neckZ: 0.139 },
  pet_duck: { eyeY: 0.339, faceZ: 0.232, crownY: 0.406, headZ: 0.111, neckY: 0.245, neckZ: 0.103 },
} satisfies Record<PetSpecies, Record<string, number>>;

export function buildPetAccessoryBoxes(
  style: PetAccessoryStyle,
  palette: VoxelModelPalette,
  petModel: VoxelBaseModelId,
): VoxelBoxSpecData[] {
  const { eyeY, faceZ, crownY, headZ, neckY, neckZ } = ACCESSORY_ANCHORS[resolvePetSpecies(petModel)];
  const p = deriveToneRamp(palette.primary);
  const s = deriveToneRamp(palette.secondary);
  const a = deriveToneRamp(palette.accent);
  const fabric = { primitive: 'bevel', material: 'fabric' } as const;
  const frame = { primitive: 'chamfer', material: 'mattePlastic' } as const;
  const lenses = { primitive: 'box', material: 'glossyPlastic' } as const;
  const metal = { primitive: 'chamfer', material: 'brushedMetal' } as const;

  switch (style) {
    case 'bow':
      return [
        // Neck band + sculpted twin bow wings + center knot + twin ribbon tails
        box(0, neckY + 0.004, neckZ + 0.018, 0.208, 0.026, 0.146, s.base, fabric),
        box(-0.05, neckY, neckZ + 0.102, 0.062, 0.044, 0.026, p.base, { ...fabric, rotZ: 0.12 }),
        box(0.05, neckY, neckZ + 0.102, 0.062, 0.044, 0.026, p.light, { ...fabric, rotZ: -0.12 }),
        box(0, neckY, neckZ + 0.11, 0.034, 0.032, 0.03, a.base, fabric),
        box(-0.024, neckY - 0.032, neckZ + 0.102, 0.022, 0.034, 0.014, p.shadow, { ...fabric, rotZ: -0.18 }),
        box(0.024, neckY - 0.032, neckZ + 0.102, 0.022, 0.034, 0.014, p.shadow, { ...fabric, rotZ: 0.18 }),
      ];
    case 'sunglasses':
      return [
        // Crisp blocky wayfarer frames + glossy dark lenses + nose bridge + side temples
        box(-0.06, eyeY, faceZ - 0.002, 0.084, 0.056, 0.018, a.base, frame),
        box(0.06, eyeY, faceZ - 0.002, 0.084, 0.056, 0.018, a.base, frame),
        box(-0.06, eyeY - 0.002, faceZ + 0.006, 0.068, 0.042, 0.01, p.deep, lenses),
        box(0.06, eyeY - 0.002, faceZ + 0.006, 0.068, 0.042, 0.01, p.deep, lenses),
        box(-0.074, eyeY + 0.009, faceZ + 0.012, 0.016, 0.008, 0.004, '#e8f4ff', { ...lenses, detail: true }),
        box(0.046, eyeY + 0.009, faceZ + 0.012, 0.016, 0.008, 0.004, '#e8f4ff', { ...lenses, detail: true }),
        box(0, eyeY + 0.008, faceZ, 0.046, 0.014, 0.016, a.light, frame),
        box(-0.102, eyeY + 0.006, faceZ - 0.046, 0.012, 0.014, 0.086, a.shadow, frame),
        box(0.102, eyeY + 0.006, faceZ - 0.046, 0.012, 0.014, 0.086, a.shadow, frame),
      ];
    case 'party_hat':
      return [
        // Stepped voxel party hat pyramid (cohesive blocky tiers instead of smooth cone) + pom-pom
        box(0, crownY + 0.008, headZ, 0.128, 0.022, 0.128, p.base, fabric),
        box(0, crownY + 0.034, headZ, 0.104, 0.032, 0.104, s.base, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.066, headZ, 0.08, 0.032, 0.08, p.light, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.096, headZ, 0.056, 0.03, 0.056, s.light, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.122, headZ, 0.034, 0.024, 0.034, a.base, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.146, headZ, 0.038, 0.034, 0.038, a.highlight, fabric),
      ];
    case 'scarf':
      return [
        // Layered cozy knit collar wrap + striped scarf tail + fringe tips
        box(0, neckY + 0.014, neckZ + 0.01, 0.228, 0.046, 0.166, p.base, fabric),
        box(0, neckY + 0.022, neckZ + 0.014, 0.232, 0.016, 0.17, s.base, fabric),
        box(0.068, neckY - 0.046, neckZ + 0.088, 0.058, 0.096, 0.032, p.light, fabric),
        box(0.068, neckY - 0.072, neckZ + 0.09, 0.06, 0.02, 0.034, s.light, fabric),
        box(0.054, neckY - 0.102, neckZ + 0.088, 0.016, 0.022, 0.024, a.highlight, { ...fabric, detail: true }),
        box(0.082, neckY - 0.102, neckZ + 0.088, 0.016, 0.022, 0.024, a.highlight, { ...fabric, detail: true }),
      ];
    case 'bell':
      return [
        // Stitched leather/fabric collar + brass buckle + faceted golden bell + clapper
        box(0, neckY + 0.01, neckZ + 0.01, 0.224, 0.036, 0.156, s.base, fabric),
        box(0, neckY + 0.012, neckZ + 0.09, 0.034, 0.04, 0.014, a.light, metal),
        box(0, neckY - 0.024, neckZ + 0.098, 0.05, 0.046, 0.05, a.base, metal),
        box(0, neckY - 0.032, neckZ + 0.101, 0.054, 0.012, 0.052, a.highlight, metal),
        box(0, neckY - 0.05, neckZ + 0.098, 0.022, 0.014, 0.022, a.shadow, { ...metal, detail: true }),
      ];
  }
}

/**
 * Transforms local voxel boxes into world space around an anchor (x, y, z, rotY).
 */
export function transformVoxelBoxesToWorld(
  boxes: readonly VoxelBoxSpecData[],
  originX: number,
  originY: number,
  originZ: number,
  rotY = 0,
): VoxelBoxSpecData[] {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return boxes.map((b) => {
    const lx = b.pos[0];
    const ly = b.pos[1];
    const lz = b.pos[2];
    return {
      ...b,
      pos: [originX + lx * cos + lz * sin, originY + ly, originZ - lx * sin + lz * cos],
      rotY: rotY + (b.rotY ?? 0),
    };
  });
}

export function clearVoxelAssetCache(): void {
  boxCache.clear();
}
