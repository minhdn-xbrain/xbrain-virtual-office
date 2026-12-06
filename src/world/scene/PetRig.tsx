import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PetAccessoryStyle } from '../../kernel/types/inventory';
import type { VoxelModelPalette } from '../../kernel/types/voxel';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import type { PetPresentation } from '../engine/petBehavior';
import { hashStringDeterministic } from '../engine/palette';
import { PET_PERSONALITIES, type PetSpecies } from '../engine/petPersonality';
import { buildPetRigParts, type PetPartName, type PetRigPart } from '../engine/petVoxelRecipes';
import { cameraRuntime } from '../engine/playerRuntime';
import { getAmbientAnimationScale } from '../engine/visualLod';
import { buildPetAccessoryBoxes, type VoxelRecipeDescriptor } from '../engine/voxelAssetFactory';
import { useWorldProjection } from '../store/useWorldProjection';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';

interface RigProps {
  species: PetSpecies;
  item: VoxelRecipeDescriptor;
  accessory?: { style: PetAccessoryStyle; palette: VoxelModelPalette };
  animation: RefObject<PetPresentation>;
  seed: string;
}

const legs: readonly [PetPartName, number, number][] = [
  ['frontLeft', 0, 1],
  ['frontRight', Math.PI, -1],
  ['rearLeft', Math.PI, 1],
  ['rearRight', 0, -1],
];

const ears: readonly [PetPartName, number][] = [
  ['earLeft', 1],
  ['earRight', -1],
];
const wings: readonly [PetPartName, number][] = [
  ['wingLeft', 1],
  ['wingRight', -1],
];
const damp = THREE.MathUtils.damp;

function attachAccessory(parts: PetRigPart[], species: PetSpecies, accessory: NonNullable<RigProps['accessory']>) {
  const { style, palette } = accessory;
  const mount = style === 'sunglasses' || style === 'party_hat' ? 'head' : 'body';
  const part = parts.find((candidate) => candidate.name === mount);
  if (!part) return;
  const shapes = buildPetAccessoryBoxes(style, palette, species);
  part.boxes.push(
    ...shapes.map((box): PetRigPart['boxes'][number] => ({
      ...box,
      pos: [box.pos[0] - part.pivot[0], box.pos[1] - part.pivot[1], box.pos[2] - part.pivot[2]],
    })),
  );
}

export function PetRig({ species, item, accessory, animation, seed }: RigProps) {
  const quality = useWorldProjection((state) => state.graphicsQuality);
  const minimalMotion = getGraphicsPreset(quality).petAnimLod === 'minimal';
  const body = useRef<THREE.Group>(null);
  const elements = useRef<Partial<Record<PetPartName, THREE.Group>>>({});
  const blend = useRef({ walk: 0, rest: 0, sleep: 0, reaction: 0, clock: 0 });
  const parts = useMemo(() => {
    const recipe = buildPetRigParts(species, item.palette);
    if (accessory) attachAccessory(recipe, species, accessory);
    return recipe;
  }, [species, item.palette, accessory]);
  const legPivots = useMemo(() => new Map(parts.map((part) => [part.name, part.pivot[1]])), [parts]);
  const p = PET_PERSONALITIES[species];
  const offset = useMemo(() => (hashStringDeterministic(seed) % 97) / 17, [seed]);

  useFrame((_state, rawDelta) => {
    const root = body.current;
    if (!root) return;
    const dt = Math.min(rawDelta, 0.1);
    const motion = animation.current;
    const state = blend.current;
    const nodes = elements.current;
    const t = (state.clock += dt);
    const movement = Math.min(1, motion.speed / 2.25);
    state.walk = damp(state.walk, movement, 12, dt);
    state.rest = damp(state.rest, motion.rest, 6, dt);
    state.sleep = damp(state.sleep, motion.sleep, 4.5, dt);
    state.reaction = damp(state.reaction, motion.reaction, 15, dt);
    const { walk, rest, sleep, reaction } = state;
    const phase = motion.walkPhase;
    const gait = Math.sin(phase);
    const secondary =
      getAmbientAnimationScale(quality, 'pet') * (minimalMotion || cameraRuntime.lodTier === 'far' ? 0.48 : 1);
    const isDuck = p.wingFlap > 0;
    const alert = motion.expression === 'curious' ? 1 : motion.expression === 'excited' ? 0.7 : 0.4;
    const breathing = Math.sin((t + offset) * (2.4 - 0.65 * rest)) * (0.008 + 0.013 * rest) * secondary;
    root.scale.set(1 + rest * 0.035, 1 - rest * (0.21 + p.curl * 0.15) + breathing, 1 - sleep * p.curl * 0.1);
    root.position.y =
      Math.abs(isDuck ? gait : Math.sin(phase * 2)) * p.bounce * walk +
      reaction * p.greeting * 0.079 +
      motion.wake * 0.025;
    root.rotation.x = -reaction * 0.19 + rest * (0.075 - p.curl * 0.08);
    root.rotation.z = gait * walk * p.roll + sleep * p.curl * 0.13;

    const head = nodes.head;
    if (head) {
      head.rotation.x = damp(
        head.rotation.x,
        rest * 0.12 + sleep * 0.32 - reaction * 0.23 - motion.wake * 0.21 + gait * walk * (isDuck ? 0.16 : 0.045),
        9,
        dt,
      );
      head.rotation.y = damp(
        head.rotation.y,
        motion.lookYaw * (1 - sleep) * (1 - walk * 0.75) + sleep * p.curl * 0.64,
        7,
        dt,
      );
      head.rotation.z = damp(
        head.rotation.z,
        reaction * p.headTilt + Math.sin(t * 1.25 + offset) * alert * secondary * 0.11 * (1 - rest),
        8,
        dt,
      );
    }
    if (nodes.eyes) {
      const blinkWindow = p.curl > 0.5 ? 0.25 : 0.16;
      const blinkTime = (t + offset) % p.blinkEvery;
      const blink = blinkTime < blinkWindow ? Math.sin((Math.PI * blinkTime) / blinkWindow) : 0;
      const closing = Math.max(sleep, blink * (1 - motion.wake), p.curl > 0.5 ? reaction * 0.77 : 0);
      nodes.eyes.scale.y = Math.max(0.1, 1 - closing * 0.9);
    }
    if (nodes.tail) {
      nodes.tail.rotation.y =
        Math.sin(t * (3.4 + reaction * 7) + offset) *
          p.tailSwing *
          (secondary * (0.22 + walk * 0.52) + reaction * 0.95) *
          (1 - sleep) -
        sleep * p.curl * 0.78;
      nodes.tail.rotation.x = -rest * (0.36 + p.curl * 0.49) + reaction * 0.25;
      nodes.tail.rotation.z = -sleep * p.curl * 0.84 + gait * walk * 0.06;
    }
    if (nodes.tailTip) {
      nodes.tailTip.rotation.x = -sleep * p.curl * 0.65 + Math.sin(t * 3.1 + offset) * secondary * 0.17;
    }
    for (const [name, sign] of ears) {
      const ear = nodes[name];
      if (ear)
        ear.rotation.z =
          sign * (sleep * 0.24 + Math.sin(t * 2.4 + offset) * secondary * alert * 0.08 - motion.wake * 0.15);
    }
    for (const [name, sign] of wings) {
      const wing = nodes[name];
      if (wing)
        wing.rotation.z = sign * p.wingFlap * (reaction * (0.38 + 0.55 * Math.abs(Math.sin(t * 31))) + walk * 0.095);
    }
    for (const [name, strideOffset, side] of legs) {
      const leg = nodes[name];
      if (!leg) continue;
      const stride = Math.sin(phase + strideOffset);
      leg.rotation.x = stride * p.legSwing * walk + rest * (isDuck ? 0.26 : name.startsWith('front') ? -0.65 : 0.86);
      leg.rotation.z = side * rest * p.curl * 0.19;
      leg.position.y = (legPivots.get(name) ?? 0) + Math.max(0, stride) * (isDuck ? 0.021 : 0.038) * walk;
    }
  });

  function renderPart(part: PetRigPart) {
    return (
      <group
        key={part.name}
        name={`pet-${part.name}`}
        position={part.pivot}
        ref={(node) => {
          if (node) elements.current[part.name] = node;
          else delete elements.current[part.name];
        }}
      >
        <VoxelInstancedGroup boxes={part.boxes} material="fur" />
        {parts.filter((child) => child.parent === part.name).map(renderPart)}
      </group>
    );
  }

  return (
    <group scale={item.scale}>
      <group ref={body}>{parts.filter((part) => !part.parent).map(renderPart)}</group>
    </group>
  );
}
