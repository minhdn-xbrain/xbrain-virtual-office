import { getEmotePose } from '../engine/avatarEmotePose';
import { useWorldProjection } from '../store/useWorldProjection';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getAvatarPresetById, getClothingColorById } from '../config/avatars';
import { playerRuntime } from '../engine/playerRuntime';
import { useWorldStore } from '../store/useWorldStore';
import type { HeldItemType } from '../../kernel/types/world';
import { SoftVoxelMesh } from './SoftVoxelMesh';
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
  hitbox?: React.ReactNode;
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
  hitbox,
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
      shoeSole: getSharedStandardMaterial('#ebe8e0', 0.72, 0.04),
      shirt: getSharedStandardMaterial(clothing.primary, 0.76, 0.04),
      shirtTrim: getSharedStandardMaterial(clothing.accent, 0.65, 0.05),
      tie: getSharedStandardMaterial(clothing.accent, 0.5, 0.05),
      belt: getSharedStandardMaterial('#27272a', 0.5, 0.05),
      beltBuckle: getSharedStandardMaterial(OFFICE_PALETTE.metalSilver, 0.3, 0.75),
      collar: getSharedStandardMaterial('#f5f3ee', 0.7, 0.04),
      skin: getSharedStandardMaterial(preset.skinColor, 0.72, 0.04),
      eye: getSharedStandardMaterial('#1e2229', 0.3, 0.05),
      eyeGlint: getSharedStandardMaterial('#ffffff', 0.2, 0.1),
      mouth: getSharedStandardMaterial('#a66855', 0.8, 0.04),
      glasses: getSharedStandardMaterial('#272c36', 0.35, 0.4),
      hpBand: getSharedStandardMaterial('#222730', 0.4, 0.5),
      hpCup: getSharedStandardMaterial(OFFICE_PALETTE.burntOrange, 0.38, 0.25),
      hair: getSharedStandardMaterial(preset.hairColor, 0.82, 0.04),
      hairCurly: getSharedStandardMaterial(preset.hairColor, 0.86, 0.04),
      watch: getSharedStandardMaterial(OFFICE_PALETTE.metalDark, 0.35, 0.65),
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
      {hitbox}
      {/* LEFT LEG (hip at y = 0.625m) + Two-Tone Sneaker/Shoe */}
      <group ref={leftLegRef} name="avatar-left-leg" position={[-0.125, 0.625, 0]}>
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.pants}
          position={[0, -0.25, 0]}
          scale={[0.1875, 0.5, 0.1875]}
          castShadow
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shoe}
          position={[0, -0.545, 0.03]}
          scale={[0.195, 0.092, 0.25]}
          castShadow
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.shoeSole}
          position={[0, -0.608, 0.03]}
          scale={[0.202, 0.034, 0.26]}
        />
      </group>

      {/* RIGHT LEG (hip at y = 0.625m) + Two-Tone Sneaker/Shoe */}
      <group ref={rightLegRef} position={[0.125, 0.625, 0]}>
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.pants}
          position={[0, -0.25, 0]}
          scale={[0.1875, 0.5, 0.1875]}
          castShadow
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shoe}
          position={[0, -0.545, 0.03]}
          scale={[0.195, 0.092, 0.25]}
          castShadow
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.shoeSole}
          position={[0, -0.608, 0.03]}
          scale={[0.202, 0.034, 0.26]}
        />
      </group>

      {/* TORSO (y = 0.625m to 1.1875m, height = 0.5625m) */}
      <SoftVoxelMesh
        primitive="bevel"
        material={mats.shirt}
        position={[0, 0.90625, 0]}
        scale={[0.46, 0.5625, 0.26]}
        castShadow
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shirtTrim}
        position={[0, 0.8, 0.131]}
        scale={[0.018, 0.215, 0.007]}
      />
      {/* Belt + metallic buckle */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.belt} position={[0, 0.65, 0]} scale={[0.47, 0.0625, 0.27]} />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.beltBuckle}
        position={[0, 0.65, 0.138]}
        scale={[0.075, 0.048, 0.015]}
      />
      {/* Crisp collar + subtle chest pocket & pen accent */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, 1.162, 0.05]} scale={[0.26, 0.0625, 0.2]} />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shirtTrim}
        position={[-0.125, 1.01, 0.132]}
        scale={[0.095, 0.088, 0.014]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.collar}
        position={[-0.105, 1.052, 0.136]}
        scale={[0.016, 0.038, 0.014]}
      />
      {preset.hasTie ? (
        <mesh geometry={UNIT_BOX_GEO} material={mats.tie} position={[0, 0.96, 0.135]} scale={[0.075, 0.34, 0.03]} />
      ) : (
        <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, 0.95, 0.132]} scale={[0.042, 0.38, 0.012]} />
      )}

      {/* LEFT ARM (shoulder at y = 1.125m) + Cuffed Sleeve + Subtle Wristwatch */}
      <group ref={leftArmRef} position={[-0.31, 1.125, 0]}>
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shirt}
          position={[0, -0.18, 0]}
          scale={[0.15, 0.36, 0.16]}
          castShadow
        />
        <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, -0.365, 0]} scale={[0.156, 0.035, 0.166]} />
        <SoftVoxelMesh
          primitive="soft"
          material={mats.skin}
          position={[0, -0.44, 0]}
          scale={[0.135, 0.14, 0.14]}
          castShadow
        />
        <mesh geometry={UNIT_BOX_GEO} material={mats.watch} position={[0, -0.395, 0]} scale={[0.146, 0.028, 0.15]} />
      </group>

      {/* RIGHT ARM (shoulder at y = 1.125m) + Cuffed Sleeve + Attached Held Item */}
      <group ref={rightArmRef} position={[0.31, 1.125, 0]}>
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shirt}
          position={[0, -0.18, 0]}
          scale={[0.15, 0.36, 0.16]}
          castShadow
        />
        <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, -0.365, 0]} scale={[0.156, 0.035, 0.166]} />
        <SoftVoxelMesh
          primitive="soft"
          material={mats.skin}
          position={[0, -0.44, 0]}
          scale={[0.135, 0.14, 0.14]}
          castShadow
        />

        {/* Multi-layer Folded Laptop attached to right hand */}
        {heldItem === 'laptop' && (
          <group position={[0.04, -0.46, 0.12]} rotation={[0.25, 0.15, 0.1]}>
            <SoftVoxelMesh primitive="bevel" material={mats.laptopBody} scale={[0.052, 0.28, 0.36]} castShadow />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.laptopLogo}
              position={[0, 0.142, 0]}
              scale={[0.056, 0.018, 0.28]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.laptopLogo}
              position={[0.028, 0, 0]}
              scale={[0.008, 0.06, 0.08]}
            />
          </group>
        )}

        {/* Steaming Coffee Cup attached to right hand */}
        {heldItem === 'coffee' && (
          <group position={[0, -0.47, 0.11]} rotation={[0.85, 0, 0]}>
            <SoftVoxelMesh primitive="cylinder" material={mats.cup} scale={[0.095, 0.125, 0.095]} castShadow />
            <SoftVoxelMesh
              primitive="cylinder"
              material={mats.sleeve}
              position={[0, -0.005, 0]}
              scale={[0.102, 0.046, 0.102]}
            />
            <SoftVoxelMesh
              primitive="cylinder"
              material={mats.coffee}
              position={[0, 0.064, 0]}
              scale={[0.078, 0.01, 0.078]}
            />
            <VoxelCoffeeSteam baseY={0.08} />
          </group>
        )}
      </group>

      {/* NECK */}
      <SoftVoxelMesh primitive="soft" material={mats.skin} position={[0, 1.21875, 0]} scale={[0.16, 0.0625, 0.16]} />

      {/* HEAD GROUP (y = 1.25m..1.75m -> total character height 1.75m) */}
      <group ref={headGroupRef} position={[0, 1.46875, 0]}>
        <SoftVoxelMesh primitive="soft" material={mats.skin} scale={[0.4375, 0.4375, 0.4375]} castShadow />

        {/* Expressive Eyes with subtle glint + Smile */}
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eye}
          position={[-0.095, 0.02, 0.222]}
          scale={[0.055, 0.065, 0.02]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eyeGlint}
          position={[-0.082, 0.036, 0.233]}
          scale={[0.018, 0.018, 0.006]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eye}
          position={[0.095, 0.02, 0.222]}
          scale={[0.055, 0.065, 0.02]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eyeGlint}
          position={[0.108, 0.036, 0.233]}
          scale={[0.018, 0.018, 0.006]}
        />
        <mesh geometry={UNIT_BOX_GEO} material={mats.mouth} position={[0, -0.09, 0.222]} scale={[0.11, 0.026, 0.015]} />

        {/* Customizable Glasses */}
        {showGlasses && (
          <group position={[0, 0.025, 0.232]}>
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.glasses}
              position={[-0.095, 0, 0]}
              scale={[0.125, 0.09, 0.02]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.glasses}
              position={[0.095, 0, 0]}
              scale={[0.125, 0.09, 0.02]}
            />
            <mesh geometry={UNIT_BOX_GEO} material={mats.glasses} position={[0, 0.01, 0]} scale={[0.07, 0.025, 0.02]} />
          </group>
        )}

        {/* Customizable Over-Ear Voxel Headphones */}
        {hasHeadphones && (
          <group name="avatar-headphones">
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpBand} position={[0, 0.295, 0]} scale={[0.52, 0.05, 0.09]} />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.hpBand}
              position={[-0.255, 0.14, 0]}
              scale={[0.045, 0.28, 0.07]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.hpBand}
              position={[0.255, 0.14, 0]}
              scale={[0.045, 0.28, 0.07]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hpCup}
              position={[-0.265, 0.01, 0]}
              scale={[0.075, 0.17, 0.17]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hpCup}
              position={[0.265, 0.01, 0]}
              scale={[0.075, 0.17, 0.17]}
            />
          </group>
        )}

        {/* Layered Hair Variations (crown volume + refined sideburn & bangs silhouette) */}
        <SoftVoxelMesh
          primitive="soft"
          material={mats.hair}
          position={[0, 0.23, -0.01]}
          scale={[0.47, 0.105, 0.47]}
          castShadow
        />
        <SoftVoxelMesh primitive="soft" material={mats.hair} position={[0, 0.282, -0.02]} scale={[0.38, 0.038, 0.38]} />
        <SoftVoxelMesh
          primitive="soft"
          material={mats.hair}
          position={[0, 0.06, -0.225]}
          scale={[0.46, 0.36, 0.07]}
          castShadow
        />
        {/* Subtle sideburns */}
        <SoftVoxelMesh
          primitive="soft"
          material={mats.hair}
          position={[-0.225, 0.12, 0.04]}
          scale={[0.036, 0.16, 0.18]}
        />
        <SoftVoxelMesh
          primitive="soft"
          material={mats.hair}
          position={[0.225, 0.12, 0.04]}
          scale={[0.036, 0.16, 0.18]}
        />

        {preset.hairStyle === 'short' && (
          <>
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0, 0.165, 0.212]}
              scale={[0.45, 0.09, 0.06]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[-0.08, 0.135, 0.218]}
              scale={[0.14, 0.045, 0.045]}
            />
          </>
        )}

        {preset.hairStyle === 'parted' && (
          <>
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[-0.08, 0.17, 0.215]}
              scale={[0.28, 0.115, 0.06]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0.16, 0.18, 0.215]}
              scale={[0.12, 0.085, 0.06]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[-0.14, 0.13, 0.22]}
              scale={[0.11, 0.05, 0.04]}
            />
          </>
        )}

        {preset.hairStyle === 'bob' && (
          <>
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[-0.235, -0.03, -0.02]}
              scale={[0.068, 0.44, 0.42]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0.235, -0.03, -0.02]}
              scale={[0.068, 0.44, 0.42]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0, 0.16, 0.215]}
              scale={[0.44, 0.095, 0.055]}
            />
          </>
        )}

        {preset.hairStyle === 'bun' && (
          <>
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0, 0.25, -0.26]}
              scale={[0.19, 0.19, 0.17]}
              castShadow
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.shirtTrim}
              position={[0, 0.25, -0.21]}
              scale={[0.205, 0.045, 0.06]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hair}
              position={[0, 0.17, 0.215]}
              scale={[0.44, 0.085, 0.05]}
            />
          </>
        )}

        {preset.hairStyle === 'curly' && (
          <>
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hairCurly}
              position={[-0.12, 0.275, 0.08]}
              scale={[0.21, 0.12, 0.21]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hairCurly}
              position={[0.11, 0.285, -0.04]}
              scale={[0.22, 0.125, 0.22]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hairCurly}
              position={[-0.22, 0.12, 0]}
              scale={[0.085, 0.21, 0.36]}
            />
            <SoftVoxelMesh
              primitive="soft"
              material={mats.hairCurly}
              position={[0.22, 0.12, 0]}
              scale={[0.085, 0.21, 0.36]}
            />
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
  const screen = useWorldStore((s) => s.screen);
  const avatarPresetId = useWorldProjection((s) => s.avatarPresetId);
  const clothingColorId = useWorldProjection((s) => s.clothingColorId);
  const hasGlasses = useWorldProjection((s) => s.hasGlasses);
  const hasHeadphones = useWorldProjection((s) => s.hasHeadphones);
  const heldItem = useWorldStore((s) => s.heldItem);
  const activeEmote = useWorldProjection((s) => s.activeEmote);
  const cameraMode = useWorldStore((s) => s.cameraMode);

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
      const pose = getEmotePose(emote.type, (Date.now() - emote.startedAt) / 1000, playerRuntime.sitting);
      rigY += pose.lift ?? 0;
      lArmX = pose.lArmX ?? lArmX;
      rArmX = pose.rArmX ?? rArmX;
      lArmZ = pose.lArmZ ?? lArmZ;
      rArmZ = pose.rArmZ ?? rArmZ;
      headRotX = pose.headRotX ?? headRotX;
      headRotZ = pose.headRotZ ?? headRotZ;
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
