import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_VOXEL_BASE_MODELS,
  buildPetAccessoryBoxes,
  getVoxelAssetBoxes,
  type VoxelRecipeDescriptor,
} from '../world/engine/voxelAssetFactory';
import { buildPetRigParts, flattenPetRig } from '../world/engine/petVoxelRecipes';
import type { PetSpecies } from '../world/engine/petPersonality';
import { enhancedVoxelParts, getItemPreviewParts } from '../world/engine/enhancedVoxelAssets';
import {
  buildFoliageCluster,
  buildRectFrameZ,
  buildRectangularTray,
  buildSteppedPot,
  deriveToneRamp,
  mixHex,
  shadeHex,
} from '../world/engine/voxelStyle';
import {
  ALL_DESK_VARIANTS,
  getDeskVariantForId,
  resolveVisibleDefaultDeskProps,
} from '../modules/customization/domain/deskVariants';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import type { PetAccessoryStyle } from '../kernel/types/inventory';

const HEX6 = /^#[0-9a-f]{6}$/i;

const SAMPLE_PALETTE: VoxelRecipeDescriptor['palette'] = {
  primary: '#7ba668',
  secondary: '#c98863',
  accent: '#e8b661',
};

test('voxelStyle color and composition helpers are deterministic and valid', () => {
  assert.equal(mixHex('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mixHex('#123456', '#abcdef', 0), '#123456');
  assert.equal(mixHex('#123456', '#abcdef', 1), '#abcdef');
  assert.match(shadeHex('#c87952', -0.2), HEX6);
  assert.match(shadeHex('#c87952', 0.25), HEX6);

  const ramp = deriveToneRamp('#8a9f6b');
  assert.match(ramp.highlight, HEX6);
  assert.match(ramp.light, HEX6);
  assert.match(ramp.base, HEX6);
  assert.match(ramp.mid, HEX6);
  assert.match(ramp.shadow, HEX6);
  assert.match(ramp.deep, HEX6);
  assert.notEqual(ramp.highlight, ramp.shadow);

  const pot = buildSteppedPot({
    width: 0.16,
    height: 0.12,
    color: '#c77c58',
    soilColor: '#564336',
  });
  assert.ok(pot.length >= 5);
  for (const box of pot) {
    assert.ok(box.pos[1] - box.scale[1] / 2 >= -0.001, 'pot box must be grounded');
    assert.match(box.color, HEX6);
  }

  const tray = buildRectangularTray({
    width: 0.2,
    height: 0.04,
    depth: 0.14,
    color: '#8f694a',
  });
  assert.ok(tray.length >= 7);

  const cluster = buildFoliageCluster({
    x: 0,
    y: 0.2,
    z: 0,
    rx: 0.1,
    ry: 0.08,
    rz: 0.1,
    baseColor: '#6f9c5d',
  });
  assert.equal(cluster.length, 5);

  const frame = buildRectFrameZ(0, 0.1, 0.02, 0.16, 0.12, 0.015, 0.014, '#7f5e42');
  assert.equal(frame.length, 4);
});

test('all 25 catalog base models produce grounded, finite, well-formed voxel recipes', () => {
  assert.equal(ALL_VOXEL_BASE_MODELS.length, 25);
  for (const baseModel of ALL_VOXEL_BASE_MODELS) {
    const boxes = getVoxelAssetBoxes({
      id: `test-${baseModel}`,
      baseModel,
      palette: SAMPLE_PALETTE,
      scale: 1,
    });
    assert.ok(boxes.length >= 6, `${baseModel} should have rich multi-part geometry`);
    for (const box of boxes) {
      assert.ok(box.pos.every(Number.isFinite), `${baseModel} pos must be finite`);
      assert.ok(
        box.scale.every((v) => Number.isFinite(v) && v > 0),
        `${baseModel} scale must be positive`,
      );
      assert.match(box.color, HEX6, `${baseModel} color ${box.color} must be 6-digit hex`);
      assert.ok(box.pos[1] - box.scale[1] / 2 >= -0.003, `${baseModel} has box sinking below y=0`);
      assert.ok(box.primitive, `${baseModel} box should specify primitive`);
    }
  }
});

test('all 4 pet species rigs and 5 pet accessories produce grounded multi-part voxel geometry', () => {
  const speciesList: PetSpecies[] = ['pet_corgi', 'pet_cat', 'pet_shiba', 'pet_duck'];
  for (const species of speciesList) {
    const parts = buildPetRigParts(species, SAMPLE_PALETTE);
    assert.ok(parts.some((p) => p.name === 'body'));
    assert.ok(parts.some((p) => p.name === 'head'));
    assert.ok(parts.some((p) => p.name === 'eyes'));
    assert.ok(parts.some((p) => p.name === 'tail'));
    const flattened = flattenPetRig(parts);
    assert.ok(flattened.length >= 16, `${species} should have rich layered voxel geometry`);
    const minBottom = Math.min(...flattened.map((b) => b.pos[1] - b.scale[1] / 2));
    assert.ok(minBottom >= -0.004 && minBottom <= 0.01, `${species} should be cleanly grounded (bottom=${minBottom})`);
    for (const box of flattened) {
      assert.ok(box.pos.every(Number.isFinite));
      assert.ok(box.scale.every((v) => Number.isFinite(v) && v > 0));
      assert.match(box.color, HEX6);
      assert.ok(box.material, `${species} flattened box should have material`);
    }
  }

  const accessories: PetAccessoryStyle[] = ['bow', 'sunglasses', 'party_hat', 'scarf', 'bell'];
  for (const accessory of accessories) {
    const boxes = buildPetAccessoryBoxes(accessory, SAMPLE_PALETTE, 'pet_corgi');
    assert.ok(boxes.length >= 3, `${accessory} should have multi-part geometry`);
    for (const box of boxes) {
      assert.ok(box.pos.every(Number.isFinite));
      assert.ok(box.scale.every((v) => Number.isFinite(v) && v > 0));
      assert.match(box.color, HEX6);
    }
  }
});

test('enhancement progression and static preview parts remain valid and deterministic', () => {
  const fan: VoxelRecipeDescriptor = { id: 'test-fan', baseModel: 'mini_fan', palette: SAMPLE_PALETTE, scale: 1 };
  const aquarium: VoxelRecipeDescriptor = {
    id: 'test-aquarium',
    baseModel: 'aquarium',
    palette: SAMPLE_PALETTE,
    scale: 1,
  };
  const livingPlant: VoxelRecipeDescriptor = {
    id: 'test-living-plant',
    baseModel: 'living_plant',
    palette: SAMPLE_PALETTE,
    scale: 1,
  };

  for (const item of [fan, aquarium, livingPlant]) {
    const base = enhancedVoxelParts(item, 0);
    const preview = getItemPreviewParts(item, 0);
    assert.ok(preview.body.length > base.body.length, `${item.baseModel} preview should include animated details`);
    for (const level of [0, 1, 4, 7, 10]) {
      const enhanced = enhancedVoxelParts(item, level);
      assert.ok(enhanced.body.every((b) => HEX6.test(b.color)));
      assert.ok(enhanced.effects.every((b) => HEX6.test(b.color) && b.pos.every(Number.isFinite)));
    }
  }
});

test('all 6 deterministic desk variants stay grounded and inside desk footprint', () => {
  assert.equal(ALL_DESK_VARIANTS.length, 6);
  for (const variantId of ALL_DESK_VARIANTS) {
    const sampleDesk = OFFICE_MAP_DATA.desks.find((d) => getDeskVariantForId(d.id) === variantId);
    assert.ok(sampleDesk, `Expected at least one desk for variant ${variantId}`);
    const pieces = resolveVisibleDefaultDeskProps(sampleDesk.id, {});
    assert.ok(pieces.length >= 2, `${variantId} should produce desk prop pieces`);
    for (const piece of pieces) {
      for (const box of piece.boxes) {
        assert.ok(box.pos.every(Number.isFinite));
        assert.ok(box.scale.every((v) => Number.isFinite(v) && v > 0));
        assert.match(box.color, HEX6);
        assert.ok(Math.abs(box.pos[0]) <= 0.6, `${variantId} prop X out of desk bounds: ${box.pos[0]}`);
        assert.ok(Math.abs(box.pos[2]) <= 0.36, `${variantId} prop Z out of desk bounds: ${box.pos[2]}`);
        assert.ok(box.pos[1] - box.scale[1] / 2 >= -0.002, `${variantId} prop sinks into desk`);
      }
    }
  }
});
