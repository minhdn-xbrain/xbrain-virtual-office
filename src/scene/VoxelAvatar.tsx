import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getAvatarPresetById, getClothingColorById } from '../config/avatars';
import { playerRuntime } from '../engine/playerRuntime';
import { useGameStore } from '../store/useGameStore';
import type { HeldItemType } from '../types/game';
import { VoxelCoffeeSteam } from './InteractiveWorldObjects';
import {
  getSharedContactShadowMaterial,
  getSharedStandardMaterial,
  OFFICE_PALETTE,
  UNIT_BOX_GEO,
  UNIT_CIRCLE_GEO,
} from './voxelMaterials';

const _targetQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

export interface VoxelCharacterMeshProps {
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  heldItem?: HeldItemType;
  visible?: boolean;
  bodyRigRef: React.RefObject<THREE.Group | null>;
  headGroupRef: React.RefObject<THREE.Group | null>;
  leftArmRef: React.RefObject<THREE.Group | null>;
  rightArmRef: React.RefObject<THREE.Group | null>;
  leftLegRef: React.RefObject<THREE.Group | null>;
  rightLegRef: React.RefObject<THREE.Group | null>;
}

/**
 * Reusable 1.75m composite voxel character mesh shared by local player and NPC/remote players.
 * Reuses cached MeshStandardMaterials across avatars to minimize GPU material & program churn.
 */
export function VoxelCharacterRig({
  avatarPresetId,
  clothingColorId,
  hasGlasses,
  hasHeadphones = false,
  heldItem = null,
  visible = true,
  bodyRigRef,
  headGroupRef,
  leftArmRef,
  rightArmRef,
  leftLegRef,
  rightLegRef,
}: VoxelCharacterMeshProps) {
  const preset = useMemo(() => getAvatarPresetById(avatarPresetId), [avatarPresetId]);
  const clothing = useMemo(() => getClothingColorById(clothingColorId), [clothingColorId]);
  const showGlasses = hasGlasses ?? preset.hasGlasses;

  const mats = useMemo(
    () => ({
      pants: getSharedStandardMaterial(preset.pantsColor, 0.82, 0.04),
      shoe: getSharedStandardMaterial(preset.shoeColor, 0.55, 0.05),
      shirt: getSharedStandardMaterial(clothing.primary, 0.76, 0.04),
      tie: getSharedStandardMaterial(clothing.accent, 0.5, 0.05),
      belt: getSharedStandardMaterial('#27272a', 0.5, 0.05),
      collar: getSharedStandardMaterial('#f5f3ee', 0.7, 0.04),
      skin: getSharedStandardMaterial(preset.skinColor, 0.72, 0.04),
      eye: getSharedStandardMaterial('#1e2229', 0.3, 0.05),
      mouth: getSharedStandardMaterial('#a66855', 0.8, 0.04),
      glasses: getSharedStandardMaterial('#272c36', 0.35, 0.4),
      hpBand: getSharedStandardMaterial('#222730', 0.4, 0.5),
      hpCup: getSharedStandardMaterial('#3b82f6', 0.35, 0.3),
      hair: getSharedStandardMaterial(preset.hairColor, 0.82, 0.04),
      hairCurly: getSharedStandardMaterial(preset.hairColor, 0.86, 0.04),
      laptopBody: getSharedStandardMaterial(OFFICE_PALETTE.laptopBody, 0.34, 0.6),
      laptopLogo: getSharedStandardMaterial('#cfd7e0', 0.25, 0.75),
      cup: getSharedStandardMaterial('#f7f3eb', 0.45, 0.05),
      sleeve: getSharedStandardMaterial('#c87941', 0.78, 0.02),
      coffee: getSharedStandardMaterial('#4a2c18', 0.3, 0.05),
    }),
    [preset, clothing],
  );

  return (
    <group ref={bodyRigRef} visible={visible}>
      {/* LEFT LEG (hip at y = 0.625m) */}
      <group ref={leftLegRef} position={[-0.125, 0.625, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={mats.pants} position={[0, -0.25, 0]} scale={[0.1875, 0.5, 0.1875]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={mats.shoe} position={[0, -0.5625, 0.03]} scale={[0.195, 0.125, 0.25]} castShadow />
      </group>

      {/* RIGHT LEG (hip at y = 0.625m) */}
      <group ref={rightLegRef} position={[0.125, 0.625, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={mats.pants} position={[0, -0.25, 0]} scale={[0.1875, 0.5, 0.1875]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={mats.shoe} position={[0, -0.5625, 0.03]} scale={[0.195, 0.125, 0.25]} castShadow />
      </group>

      {/* TORSO (y = 0.625m to 1.1875m, height = 0.5625m) */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.shirt} position={[0, 0.90625, 0]} scale={[0.46, 0.5625, 0.26]} castShadow />
      <mesh geometry={UNIT_BOX_GEO} material={mats.belt} position={[0, 0.65, 0]} scale={[0.47, 0.0625, 0.27]} />
      <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, 1.16, 0.06]} scale={[0.24, 0.0625, 0.18]} />
      {preset.hasTie && (
        <mesh geometry={UNIT_BOX_GEO} material={mats.tie} position={[0, 0.96, 0.135]} scale={[0.075, 0.34, 0.03]} />
      )}

      {/* LEFT ARM (shoulder at y = 1.125m) */}
      <group ref={leftArmRef} position={[-0.31, 1.125, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={mats.shirt} position={[0, -0.19, 0]} scale={[0.15, 0.38, 0.16]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={mats.skin} position={[0, -0.44, 0]} scale={[0.135, 0.14, 0.14]} castShadow />
      </group>

      {/* RIGHT ARM (shoulder at y = 1.125m) + Attached Held Item */}
      <group ref={rightArmRef} position={[0.31, 1.125, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={mats.shirt} position={[0, -0.19, 0]} scale={[0.15, 0.38, 0.16]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={mats.skin} position={[0, -0.44, 0]} scale={[0.135, 0.14, 0.14]} castShadow />

        {/* Folded Laptop attached to right hand */}
        {heldItem === 'laptop' && (
          <group position={[0.04, -0.46, 0.12]} rotation={[0.25, 0.15, 0.1]}>
            <mesh geometry={UNIT_BOX_GEO} material={mats.laptopBody} scale={[0.055, 0.28, 0.36]} castShadow />
            <mesh geometry={UNIT_BOX_GEO} material={mats.laptopLogo} position={[0.03, 0, 0]} scale={[0.008, 0.06, 0.08]} />
          </group>
        )}

        {/* Steaming Coffee Cup attached to right hand */}
        {heldItem === 'coffee' && (
          <group position={[0, -0.47, 0.11]} rotation={[0.85, 0, 0]}>
            <mesh geometry={UNIT_BOX_GEO} material={mats.cup} scale={[0.095, 0.125, 0.095]} castShadow />
            <mesh geometry={UNIT_BOX_GEO} material={mats.sleeve} position={[0, -0.005, 0]} scale={[0.102, 0.046, 0.102]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.coffee} position={[0, 0.064, 0]} scale={[0.078, 0.01, 0.078]} />
            <VoxelCoffeeSteam baseY={0.08} />
          </group>
        )}
      </group>

      {/* NECK */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.skin} position={[0, 1.21875, 0]} scale={[0.16, 0.0625, 0.16]} />

      {/* HEAD GROUP (y = 1.25m..1.75m -> total character height 1.75m) */}
      <group ref={headGroupRef} position={[0, 1.46875, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={mats.skin} scale={[0.4375, 0.4375, 0.4375]} castShadow />

        {/* Eyes & Smile */}
        <mesh geometry={UNIT_BOX_GEO} material={mats.eye} position={[-0.095, 0.02, 0.222]} scale={[0.055, 0.065, 0.02]} />
        <mesh geometry={UNIT_BOX_GEO} material={mats.eye} position={[0.095, 0.02, 0.222]} scale={[0.055, 0.065, 0.02]} />
        <mesh geometry={UNIT_BOX_GEO} material={mats.mouth} position={[0, -0.09, 0.222]} scale={[0.12, 0.028, 0.015]} />

        {/* Customizable Glasses */}
        {showGlasses && (
          <group position={[0, 0.025, 0.232]}>
            <mesh geometry={UNIT_BOX_GEO} material={mats.glasses} position={[-0.095, 0, 0]} scale={[0.125, 0.09, 0.02]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.glasses} position={[0.095, 0, 0]} scale={[0.125, 0.09, 0.02]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.glasses} position={[0, 0.01, 0]} scale={[0.07, 0.025, 0.02]} />
          </group>
        )}

        {/* Customizable Over-Ear Voxel Headphones */}
        {hasHeadphones && (
          <group name="avatar-headphones">
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpBand} position={[0, 0.29, 0]} scale={[0.52, 0.05, 0.09]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpBand} position={[-0.255, 0.14, 0]} scale={[0.045, 0.28, 0.07]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpBand} position={[0.255, 0.14, 0]} scale={[0.045, 0.28, 0.07]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpCup} position={[-0.265, 0.01, 0]} scale={[0.075, 0.17, 0.17]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpCup} position={[0.265, 0.01, 0]} scale={[0.075, 0.17, 0.17]} />
          </group>
        )}

        {/* Hair Variations */}
        <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.23, -0.01]} scale={[0.47, 0.1, 0.47]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.06, -0.225]} scale={[0.46, 0.36, 0.07]} castShadow />

        {preset.hairStyle === 'short' && (
          <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.16, 0.21]} scale={[0.45, 0.09, 0.06]} />
        )}

        {preset.hairStyle === 'parted' && (
          <>
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[-0.08, 0.17, 0.215]} scale={[0.28, 0.11, 0.06]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0.16, 0.18, 0.215]} scale={[0.12, 0.08, 0.06]} />
          </>
        )}

        {preset.hairStyle === 'bob' && (
          <>
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[-0.235, -0.03, -0.02]} scale={[0.065, 0.44, 0.42]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0.235, -0.03, -0.02]} scale={[0.065, 0.44, 0.42]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.16, 0.215]} scale={[0.44, 0.09, 0.055]} />
          </>
        )}

        {preset.hairStyle === 'bun' && (
          <>
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.25, -0.26]} scale={[0.18, 0.18, 0.16]} castShadow />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hair} position={[0, 0.17, 0.215]} scale={[0.44, 0.08, 0.05]} />
          </>
        )}

        {preset.hairStyle === 'curly' && (
          <>
            <mesh geometry={UNIT_BOX_GEO} material={mats.hairCurly} position={[-0.12, 0.27, 0.08]} scale={[0.2, 0.11, 0.2]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hairCurly} position={[0.11, 0.28, -0.04]} scale={[0.22, 0.12, 0.22]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hairCurly} position={[-0.22, 0.12, 0]} scale={[0.08, 0.2, 0.36]} />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hairCurly} position={[0.22, 0.12, 0]} scale={[0.08, 0.2, 0.36]} />
          </>
        )}
      </group>
    </group>
  );
}

/**
 * 1.75m composite voxel human avatar (bottom-center pivoted at y = 0).
 * Reads high-frequency transform directly from playerRuntime inside useFrame
 * so walking/idle/sitting/typing/held-item/emote animations run at 60fps with zero React re-renders.
 */
export function VoxelAvatar() {
  const screen = useGameStore((s) => s.screen);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const heldItem = useGameStore((s) => s.heldItem);
  const activeEmote = useGameStore((s) => s.activeEmote);
  const cameraMode = useGameStore((s) => s.cameraMode);

  const isFirstPerson = screen === 'playing' && cameraMode === 'firstPerson';
  const shadowMat = useMemo(() => getSharedContactShadowMaterial(), []);

  const rootRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  const activeEmoteRef = useRef(activeEmote);
  activeEmoteRef.current = activeEmote;

  const heldItemRef = useRef(heldItem);
  heldItemRef.current = heldItem;

  const isFirstPersonRef = useRef(isFirstPerson);
  isFirstPersonRef.current = isFirstPerson;

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const root = rootRef.current;
    const bodyRig = bodyRigRef.current;
    const head = headGroupRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;

    if (!root || !bodyRig || !head || !lArm || !rArm || !lLeg || !rLeg) return;

    root.position.set(playerRuntime.x, playerRuntime.y, playerRuntime.z);
    _targetQuat.setFromAxisAngle(_yAxis, playerRuntime.rotationY);
    root.quaternion.slerp(_targetQuat, 1 - Math.exp(-18 * dt));

    const damp = 1 - Math.exp(-12 * dt);

    let rigY = 0;
    let rigZ = 0;
    let headRotZ = 0;
    let headRotX = 0;
    let lArmX = 0;
    let lArmZ = 0.05;
    let rArmX = 0;
    let rArmZ = -0.05;
    let lLegX = 0;
    let rLegX = 0;

    if (playerRuntime.sitting) {
      rigY = playerRuntime.seatY - 0.62;
      rigZ = 0.08;
      lLegX = -Math.PI * 0.46;
      rLegX = -Math.PI * 0.46;

      if (playerRuntime.isTyping) {
        const typeLeft = Math.sin(t * 14.0) * 0.14;
        const typeRight = Math.sin(t * 14.0 + Math.PI * 0.85) * 0.14;
        lArmX = -1.05 + typeLeft;
        rArmX = -1.05 + typeRight;
        lArmZ = -0.14;
        rArmZ = 0.14;
        headRotX = 0.12 + Math.sin(t * 2.1) * 0.03;
      } else {
        lArmX = -0.35;
        rArmX = -0.35;
        headRotX = Math.sin(t * 1.6) * 0.03;
      }
    } else if (playerRuntime.isMoving) {
      const swing = Math.sin(playerRuntime.walkPhase);
      rigY = Math.abs(Math.cos(playerRuntime.walkPhase)) * 0.055;
      lLegX = swing * 0.68;
      rLegX = -swing * 0.68;
      lArmX = -swing * 0.58;
      rArmX = swing * 0.58;
      headRotZ = swing * 0.03;
    } else {
      rigY = Math.sin(t * 2.3) * 0.014;
      lArmZ = 0.06 + Math.sin(t * 2.3) * 0.025;
      rArmZ = -0.06 - Math.sin(t * 2.3) * 0.025;
    }

    const held = heldItemRef.current;
    if (held === 'coffee') {
      rArmX = -0.88 + Math.sin(t * 2.4) * 0.03;
      rArmZ = -0.06;
    } else if (held === 'laptop') {
      rArmX = -0.22;
      rArmZ = -0.14;
    }

    const pickupElapsed = Date.now() - playerRuntime.pickupAnimStartedAt;
    if (pickupElapsed >= 0 && pickupElapsed < 280) {
      const p = Math.sin((pickupElapsed / 280) * Math.PI);
      rArmX -= p * 0.45;
      rigY += p * 0.035;
    }

    const emote = activeEmoteRef.current;
    if (emote && Date.now() < emote.expiresAt) {
      const et = (Date.now() - emote.startedAt) / 1000;
      if (emote.type === 'wave') {
        rArmX = -2.65;
        rArmZ = -0.35 + Math.sin(et * 12) * 0.35;
        headRotZ = 0.12;
      } else if (emote.type === 'happy') {
        if (!playerRuntime.sitting) {
          rigY += Math.abs(Math.sin(et * 7.5)) * 0.24;
        }
        lArmX = -2.55;
        rArmX = -2.55;
        lArmZ = 0.32;
        rArmZ = -0.32;
      } else if (emote.type === 'clap') {
        const clapWave = Math.abs(Math.sin(et * 11));
        lArmX = -1.25;
        rArmX = -1.25;
        lArmZ = -0.38 + clapWave * 0.28;
        rArmZ = 0.38 - clapWave * 0.28;
      } else if (emote.type === 'thumbsup') {
        rArmX = -1.55;
        rArmZ = -0.18;
        headRotX = -0.08;
      }
    }

    bodyRig.position.y += (rigY - bodyRig.position.y) * damp;
    bodyRig.position.z += (rigZ - bodyRig.position.z) * damp;
    head.rotation.z += (headRotZ - head.rotation.z) * damp;
    head.rotation.x += (headRotX - head.rotation.x) * damp;
    lArm.rotation.x += (lArmX - lArm.rotation.x) * damp;
    lArm.rotation.z += (lArmZ - lArm.rotation.z) * damp;
    rArm.rotation.x += (rArmX - rArm.rotation.x) * damp;
    rArm.rotation.z += (rArmZ - rArm.rotation.z) * damp;
    lLeg.rotation.x += (lLegX - lLeg.rotation.x) * damp;
    rLeg.rotation.x += (rLegX - rLeg.rotation.x) * damp;

    if (shadowRef.current) {
      shadowRef.current.visible = !playerRuntime.sitting && !isFirstPersonRef.current;
    }
  });

  return (
    <group ref={rootRef} name="local-player-avatar">
      {/* Grounding Contact Shadow Disc */}
      <mesh
        ref={shadowRef}
        geometry={UNIT_CIRCLE_GEO}
        material={shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.024, 0]}
        scale={[0.42, 0.42, 1]}
      />

      <VoxelCharacterRig
        avatarPresetId={avatarPresetId}
        clothingColorId={clothingColorId}
        hasGlasses={hasGlasses}
        hasHeadphones={hasHeadphones}
        heldItem={heldItem}
        visible={!isFirstPerson}
        bodyRigRef={bodyRigRef}
        headGroupRef={headGroupRef}
        leftArmRef={leftArmRef}
        rightArmRef={rightArmRef}
        leftLegRef={leftLegRef}
        rightLegRef={rightLegRef}
      />
    </group>
  );
}
