import { getEmotePose } from '../engine/avatarEmotePose';
import { deriveToneRamp } from '../engine/voxelStyle';
import { useWorldProjection } from '../store/useWorldProjection';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getAvatarPresetById, getClothingColorById } from '../config/avatars';
import { playerRuntime } from '../engine/playerRuntime';
import { useWorldStore } from '../store/useWorldStore';
import type { HeldItemType } from '../../kernel/types/world';
import { SoftVoxelMesh } from './SoftVoxelMesh';
import { VoxelCoffeeSteam } from './VoxelCoffeeSteam';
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
 * Crafted in the Refined Blocky – Corporate Cozy art direction while reusing cached MeshStandardMaterials.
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

  const mats = useMemo(() => {
    const shirtTone = deriveToneRamp(clothing.primary);
    const pantsTone = deriveToneRamp(preset.pantsColor);
    const hairTone = deriveToneRamp(preset.hairColor);
    const skinTone = deriveToneRamp(preset.skinColor);
    const shoeTone = deriveToneRamp(preset.shoeColor);

    return {
      pants: getSharedStandardMaterial(pantsTone.base, 0.84, 0.04),
      pantsCuff: getSharedStandardMaterial(pantsTone.shadow, 0.86, 0.04),
      shoe: getSharedStandardMaterial(shoeTone.base, 0.56, 0.06),
      shoeAccent: getSharedStandardMaterial(shoeTone.light, 0.52, 0.06),
      shoeSole: getSharedStandardMaterial('#efeae0', 0.72, 0.04),
      shoeTread: getSharedStandardMaterial('#2c303a', 0.82, 0.04),
      shirt: getSharedStandardMaterial(shirtTone.base, 0.78, 0.04),
      shirtLight: getSharedStandardMaterial(shirtTone.light, 0.76, 0.04),
      shirtShadow: getSharedStandardMaterial(shirtTone.shadow, 0.8, 0.04),
      shirtTrim: getSharedStandardMaterial(clothing.accent, 0.66, 0.05),
      tie: getSharedStandardMaterial(clothing.accent, 0.54, 0.05),
      belt: getSharedStandardMaterial('#2c2725', 0.52, 0.06),
      beltBuckle: getSharedStandardMaterial(OFFICE_PALETTE.metalSilver, 0.28, 0.74),
      collar: getSharedStandardMaterial('#f6f2ea', 0.72, 0.04),
      button: getSharedStandardMaterial('#e6dfd2', 0.45, 0.12),
      skin: getSharedStandardMaterial(skinTone.base, 0.74, 0.04),
      skinShadow: getSharedStandardMaterial(skinTone.mid, 0.76, 0.04),
      eye: getSharedStandardMaterial('#1c2028', 0.26, 0.08),
      eyeGlint: getSharedStandardMaterial('#ffffff', 0.18, 0.1),
      mouth: getSharedStandardMaterial('#a96c5a', 0.8, 0.04),
      glasses: getSharedStandardMaterial('#292f3a', 0.34, 0.42),
      hpBand: getSharedStandardMaterial('#242933', 0.42, 0.48),
      hpSlider: getSharedStandardMaterial('#aeb7c2', 0.28, 0.76),
      hpCup: getSharedStandardMaterial(OFFICE_PALETTE.burntOrange, 0.4, 0.22),
      hpPad: getSharedStandardMaterial('#343942', 0.84, 0.04),
      hair: getSharedStandardMaterial(hairTone.base, 0.82, 0.04),
      hairLight: getSharedStandardMaterial(hairTone.light, 0.8, 0.04),
      hairShadow: getSharedStandardMaterial(hairTone.shadow, 0.86, 0.04),
      watchStrap: getSharedStandardMaterial(OFFICE_PALETTE.metalDark, 0.46, 0.35),
      watchDial: getSharedStandardMaterial('#f4efe6', 0.25, 0.15),
      laptopBody: getSharedStandardMaterial(OFFICE_PALETTE.laptopBody, 0.34, 0.6),
      laptopLogo: getSharedStandardMaterial('#d2dae2', 0.25, 0.75),
      cup: getSharedStandardMaterial('#f7f3eb', 0.44, 0.05),
      cupLid: getSharedStandardMaterial('#e5dfd3', 0.48, 0.04),
      sleeve: getSharedStandardMaterial('#c87941', 0.78, 0.02),
      coffee: getSharedStandardMaterial('#4a2c18', 0.3, 0.05),
    };
  }, [preset, clothing]);

  const renderLeg = (ref: React.RefObject<THREE.Group | null>, xPos: number, name?: string) => (
    <group ref={ref} name={name} position={[xPos, 0.625, 0]}>
      {/* Tailored trouser leg */}
      <SoftVoxelMesh
        primitive="bevel"
        material={mats.pants}
        position={[0, -0.23, 0]}
        scale={[0.186, 0.455, 0.188]}
        castShadow
      />
      {/* Rolled trouser hem cuff */}
      <SoftVoxelMesh
        primitive="chamfer"
        material={mats.pantsCuff}
        position={[0, -0.478, 0]}
        scale={[0.196, 0.05, 0.198]}
      />
      {/* Layered two-tone sneaker: upper, toe cap, white midsole, dark rubber tread */}
      <SoftVoxelMesh
        primitive="chamfer"
        material={mats.shoe}
        position={[0, -0.545, 0.026]}
        scale={[0.194, 0.088, 0.244]}
        castShadow
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shoeAccent}
        position={[0, -0.556, 0.14]}
        scale={[0.172, 0.046, 0.036]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shoeSole}
        position={[0, -0.598, 0.028]}
        scale={[0.204, 0.024, 0.256]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shoeTread}
        position={[0, -0.616, 0.028]}
        scale={[0.2, 0.014, 0.25]}
      />
    </group>
  );

  return (
    <group ref={bodyRigRef} visible={visible}>
      {hitbox}
      {/* LEFT & RIGHT LEGS (hip at y = 0.625m) */}
      {renderLeg(leftLegRef, -0.125, 'avatar-left-leg')}
      {renderLeg(rightLegRef, 0.125)}

      {/* TORSO (y = 0.625m to 1.1875m, height = 0.5625m) */}
      <SoftVoxelMesh
        primitive="bevel"
        material={mats.shirt}
        position={[0, 0.90625, 0]}
        scale={[0.456, 0.556, 0.256]}
        castShadow
      />
      {/* Subtle shoulder yoke highlight & tailored lower shirt hem */}
      <SoftVoxelMesh
        primitive="chamfer"
        material={mats.shirtLight}
        position={[0, 1.158, 0]}
        scale={[0.464, 0.06, 0.262]}
      />
      <mesh geometry={UNIT_BOX_GEO} material={mats.shirtShadow} position={[0, 0.692, 0]} scale={[0.462, 0.03, 0.262]} />
      {/* Front button placket + micro buttons */}
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shirtShadow}
        position={[0, 0.905, 0.13]}
        scale={[0.044, 0.44, 0.008]}
      />
      {!preset.hasTie &&
        [1.04, 0.93, 0.82].map((by) => (
          <mesh
            key={by}
            geometry={UNIT_BOX_GEO}
            material={mats.button}
            position={[0, by, 0.136]}
            scale={[0.016, 0.016, 0.008]}
          />
        ))}

      {/* Belt, belt loops & metallic buckle */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.belt} position={[0, 0.65, 0]} scale={[0.472, 0.058, 0.27]} />
      {[-0.14, 0.14].map((lx) => (
        <mesh
          key={lx}
          geometry={UNIT_BOX_GEO}
          material={mats.pantsCuff}
          position={[lx, 0.65, 0.136]}
          scale={[0.028, 0.066, 0.014]}
        />
      ))}
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.beltBuckle}
        position={[0, 0.65, 0.14]}
        scale={[0.078, 0.048, 0.016]}
      />

      {/* Two-piece structured collar lapels + chest pocket with pen clip */}
      <mesh geometry={UNIT_BOX_GEO} material={mats.collar} position={[0, 1.174, -0.02]} scale={[0.25, 0.046, 0.19]} />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.collar}
        position={[-0.088, 1.158, 0.118]}
        rotation={[0, 0, -0.22]}
        scale={[0.102, 0.054, 0.046]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.collar}
        position={[0.088, 1.158, 0.118]}
        rotation={[0, 0, 0.22]}
        scale={[0.102, 0.054, 0.046]}
      />
      {/* Chest pocket + trim band + pen */}
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shirtTrim}
        position={[-0.125, 1.005, 0.133]}
        scale={[0.098, 0.092, 0.014]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.shirtLight}
        position={[-0.125, 1.044, 0.137]}
        scale={[0.1, 0.016, 0.01]}
      />
      <mesh
        geometry={UNIT_BOX_GEO}
        material={mats.collar}
        position={[-0.098, 1.06, 0.138]}
        scale={[0.015, 0.042, 0.014]}
      />
      {/* Tie with knot & clip OR crisp open collar undershirt */}
      {preset.hasTie ? (
        <>
          <mesh
            geometry={UNIT_BOX_GEO}
            material={mats.tie}
            position={[0, 1.132, 0.138]}
            scale={[0.064, 0.054, 0.026]}
          />
          <mesh geometry={UNIT_BOX_GEO} material={mats.tie} position={[0, 0.945, 0.136]} scale={[0.068, 0.32, 0.022]} />
          <mesh
            geometry={UNIT_BOX_GEO}
            material={mats.beltBuckle}
            position={[0, 0.96, 0.149]}
            scale={[0.072, 0.014, 0.008]}
          />
        </>
      ) : (
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.collar}
          position={[0, 1.135, 0.131]}
          scale={[0.092, 0.078, 0.012]}
        />
      )}

      {/* LEFT ARM (shoulder at y = 1.125m) + Cuffed Sleeve + Detailed Wristwatch */}
      <group ref={leftArmRef} position={[-0.31, 1.125, 0]}>
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.shirtLight}
          position={[0, -0.04, 0]}
          scale={[0.16, 0.095, 0.168]}
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shirt}
          position={[0, -0.2, 0]}
          scale={[0.15, 0.3, 0.158]}
          castShadow
        />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.collar}
          position={[0, -0.362, 0]}
          scale={[0.158, 0.042, 0.166]}
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.skin}
          position={[0, -0.442, 0]}
          scale={[0.132, 0.136, 0.136]}
          castShadow
        />
        {/* Wristwatch strap + silver bezel + dial */}
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.watchStrap}
          position={[0, -0.396, 0]}
          scale={[0.144, 0.026, 0.148]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.beltBuckle}
          position={[-0.074, -0.396, 0.006]}
          scale={[0.014, 0.042, 0.044]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.watchDial}
          position={[-0.08, -0.396, 0.006]}
          scale={[0.006, 0.028, 0.03]}
        />
      </group>

      {/* RIGHT ARM (shoulder at y = 1.125m) + Cuffed Sleeve + Attached Held Item */}
      <group ref={rightArmRef} name="avatar-right-arm" position={[0.31, 1.125, 0]}>
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.shirtLight}
          position={[0, -0.04, 0]}
          scale={[0.16, 0.095, 0.168]}
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.shirt}
          position={[0, -0.2, 0]}
          scale={[0.15, 0.3, 0.158]}
          castShadow
        />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.collar}
          position={[0, -0.362, 0]}
          scale={[0.158, 0.042, 0.166]}
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.skin}
          position={[0, -0.442, 0]}
          scale={[0.132, 0.136, 0.136]}
          castShadow
        />

        {/* Multi-layer Folded Laptop attached to right hand */}
        {heldItem === 'laptop' && (
          <group position={[0.04, -0.46, 0.12]} rotation={[0.25, 0.15, 0.1]}>
            <SoftVoxelMesh primitive="chamfer" material={mats.laptopBody} scale={[0.052, 0.28, 0.36]} castShadow />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.watchStrap}
              position={[0, 0.144, 0]}
              scale={[0.058, 0.018, 0.3]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.laptopLogo}
              position={[0.028, 0, 0]}
              scale={[0.008, 0.058, 0.074]}
            />
          </group>
        )}

        {/* Steaming Artisan Coffee Cup attached to right hand */}
        {heldItem === 'coffee' && (
          <group position={[0, -0.47, 0.11]} rotation={[0.85, 0, 0]}>
            <SoftVoxelMesh primitive="bevel" material={mats.cup} scale={[0.092, 0.124, 0.092]} castShadow />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.sleeve}
              position={[0, -0.004, 0]}
              scale={[0.1, 0.048, 0.1]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.cupLid}
              position={[0, 0.068, 0]}
              scale={[0.102, 0.018, 0.102]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.coffee}
              position={[0, 0.078, 0.024]}
              scale={[0.026, 0.006, 0.018]}
            />
            <VoxelCoffeeSteam baseY={0.088} />
          </group>
        )}
      </group>

      {/* NECK */}
      <SoftVoxelMesh
        primitive="chamfer"
        material={mats.skinShadow}
        position={[0, 1.21875, 0]}
        scale={[0.158, 0.064, 0.158]}
      />

      {/* HEAD GROUP (y = 1.25m..1.75m -> total character height 1.75m) */}
      <group ref={headGroupRef} position={[0, 1.46875, 0]}>
        {/* Crisp Refined Blocky Head + Subtle Side Ears */}
        <SoftVoxelMesh primitive="bevel" material={mats.skin} scale={[0.436, 0.436, 0.436]} castShadow />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.skinShadow}
          position={[-0.228, -0.012, 0.005]}
          scale={[0.04, 0.088, 0.072]}
        />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.skinShadow}
          position={[0.228, -0.012, 0.005]}
          scale={[0.04, 0.088, 0.072]}
        />

        {/* Hair-matched Eyebrows + Expressive Eyes with Glint + Nose + Smile */}
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.hairShadow}
          position={[-0.095, 0.078, 0.222]}
          scale={[0.074, 0.02, 0.016]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.hairShadow}
          position={[0.095, 0.078, 0.222]}
          scale={[0.074, 0.02, 0.016]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eye}
          position={[-0.095, 0.02, 0.222]}
          scale={[0.056, 0.066, 0.018]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eyeGlint}
          position={[-0.082, 0.036, 0.233]}
          scale={[0.019, 0.019, 0.006]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eye}
          position={[0.095, 0.02, 0.222]}
          scale={[0.056, 0.066, 0.018]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.eyeGlint}
          position={[0.108, 0.036, 0.233]}
          scale={[0.019, 0.019, 0.006]}
        />
        {/* Subtle blocky nose bridge + friendly smile */}
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.skinShadow}
          position={[0, -0.032, 0.224]}
          scale={[0.034, 0.038, 0.02]}
        />
        <mesh
          geometry={UNIT_BOX_GEO}
          material={mats.mouth}
          position={[0, -0.094, 0.222]}
          scale={[0.104, 0.024, 0.014]}
        />

        {/* Customizable 4-Rail Open-Frame Glasses (eyes remain clearly visible inside!) */}
        {showGlasses && (
          <group position={[0, 0.022, 0.234]}>
            {[-0.098, 0.098].map((gx) => (
              <group key={gx} position={[gx, 0, 0]}>
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.glasses}
                  position={[0, 0.044, 0]}
                  scale={[0.132, 0.018, 0.02]}
                />
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.glasses}
                  position={[0, -0.044, 0]}
                  scale={[0.132, 0.016, 0.02]}
                />
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.glasses}
                  position={[-0.058, 0, 0]}
                  scale={[0.016, 0.09, 0.02]}
                />
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.glasses}
                  position={[0.058, 0, 0]}
                  scale={[0.016, 0.09, 0.02]}
                />
              </group>
            ))}
            {/* Bridge + side temple arms */}
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.glasses}
              position={[0, 0.02, 0]}
              scale={[0.066, 0.018, 0.018]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.glasses}
              position={[-0.222, 0.02, -0.115]}
              scale={[0.014, 0.018, 0.23]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.glasses}
              position={[0.222, 0.02, -0.115]}
              scale={[0.014, 0.018, 0.23]}
            />
          </group>
        )}

        {/* Customizable Cushioned Over-Ear Voxel Headphones */}
        {hasHeadphones && (
          <group name="avatar-headphones">
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hpBand}
              position={[0, 0.296, 0]}
              scale={[0.52, 0.048, 0.092]}
            />
            <mesh geometry={UNIT_BOX_GEO} material={mats.hpPad} position={[0, 0.268, 0]} scale={[0.34, 0.022, 0.072]} />
            {[-1, 1].map((side) => (
              <group key={side}>
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.hpSlider}
                  position={[side * 0.256, 0.15, 0]}
                  scale={[0.036, 0.255, 0.056]}
                />
                <SoftVoxelMesh
                  primitive="chamfer"
                  material={mats.hpPad}
                  position={[side * 0.238, 0.008, 0]}
                  scale={[0.044, 0.178, 0.178]}
                />
                <SoftVoxelMesh
                  primitive="bevel"
                  material={mats.hpCup}
                  position={[side * 0.278, 0.008, 0]}
                  scale={[0.056, 0.162, 0.162]}
                />
                <mesh
                  geometry={UNIT_BOX_GEO}
                  material={mats.hpSlider}
                  position={[side * 0.308, 0.008, 0]}
                  scale={[0.012, 0.066, 0.066]}
                />
              </group>
            ))}
          </group>
        )}

        {/* Layered Refined Blocky Hair Base (stepped crown, subtle highlight ridge, back volume, sideburns) */}
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.hair}
          position={[0, 0.228, -0.012]}
          scale={[0.472, 0.102, 0.472]}
          castShadow
        />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.hairLight}
          position={[0.02, 0.284, -0.018]}
          scale={[0.378, 0.042, 0.376]}
        />
        <SoftVoxelMesh
          primitive="bevel"
          material={mats.hairShadow}
          position={[0, 0.056, -0.226]}
          scale={[0.464, 0.364, 0.074]}
          castShadow
        />
        {/* Layered sideburns */}
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.hair}
          position={[-0.228, 0.118, 0.044]}
          scale={[0.038, 0.168, 0.174]}
        />
        <SoftVoxelMesh
          primitive="chamfer"
          material={mats.hair}
          position={[0.228, 0.118, 0.044]}
          scale={[0.038, 0.168, 0.174]}
        />

        {preset.hairStyle === 'short' && (
          <>
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[0, 0.166, 0.214]}
              scale={[0.454, 0.088, 0.064]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairLight}
              position={[-0.082, 0.132, 0.22]}
              scale={[0.148, 0.048, 0.044]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[0.112, 0.142, 0.218]}
              scale={[0.112, 0.036, 0.04]}
            />
          </>
        )}

        {preset.hairStyle === 'parted' && (
          <>
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[-0.082, 0.17, 0.216]}
              scale={[0.284, 0.112, 0.064]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairLight}
              position={[-0.14, 0.128, 0.222]}
              scale={[0.124, 0.056, 0.044]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[0.162, 0.18, 0.216]}
              scale={[0.124, 0.084, 0.062]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairLight}
              position={[-0.04, 0.296, 0.052]}
              scale={[0.22, 0.036, 0.22]}
            />
          </>
        )}

        {preset.hairStyle === 'bob' && (
          <>
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hair}
              position={[-0.238, -0.028, -0.018]}
              scale={[0.07, 0.448, 0.422]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hair}
              position={[0.238, -0.028, -0.018]}
              scale={[0.07, 0.448, 0.422]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairShadow}
              position={[0, -0.154, -0.228]}
              scale={[0.486, 0.132, 0.084]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[0, 0.162, 0.216]}
              scale={[0.448, 0.094, 0.058]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairLight}
              position={[0.05, 0.168, 0.224]}
              scale={[0.18, 0.032, 0.03]}
            />
          </>
        )}

        {preset.hairStyle === 'bun' && (
          <>
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hair}
              position={[0, 0.252, -0.264]}
              scale={[0.194, 0.192, 0.172]}
              castShadow
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hairLight}
              position={[0, 0.308, -0.278]}
              scale={[0.132, 0.056, 0.12]}
            />
            <mesh
              geometry={UNIT_BOX_GEO}
              material={mats.shirtTrim}
              position={[0, 0.252, -0.208]}
              scale={[0.214, 0.048, 0.056]}
            />
            <SoftVoxelMesh
              primitive="chamfer"
              material={mats.hair}
              position={[0, 0.172, 0.216]}
              scale={[0.448, 0.084, 0.054]}
            />
          </>
        )}

        {preset.hairStyle === 'curly' && (
          <>
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hair}
              position={[-0.124, 0.278, 0.078]}
              scale={[0.212, 0.118, 0.212]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hairLight}
              position={[0.114, 0.292, -0.036]}
              scale={[0.218, 0.124, 0.216]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hair}
              position={[0.02, 0.282, 0.168]}
              scale={[0.184, 0.096, 0.124]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hairShadow}
              position={[-0.228, 0.118, 0]}
              scale={[0.09, 0.224, 0.364]}
            />
            <SoftVoxelMesh
              primitive="bevel"
              material={mats.hairShadow}
              position={[0.228, 0.118, 0]}
              scale={[0.09, 0.224, 0.364]}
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
