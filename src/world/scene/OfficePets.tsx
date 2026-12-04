import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { networkAdapter } from '../store/worldBindings';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import {
  clearWorldTargetHover,
  handleWorldTargetClick,
  handleWorldTargetHover,
  updateLocalPetTargetAnchor,
} from '../engine/interaction/officeInteractionRuntime';
import {
  computeNextPetState,
  createInitialPetSimState,
  type PetSimState,
} from '../engine/petBehavior';
import { playerRuntime } from '../engine/playerRuntime';
import { getAmbientAnimationScale } from '../engine/visualLod';
import { buildPetAccessoryBoxes, getVoxelAssetBoxes } from '../engine/voxelAssetFactory';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useWorldStore } from '../store/useWorldStore';
import type { EquippedPetLoadout } from '../../kernel/types/inventory';
import type { VoxelBoxSpecData } from '../../kernel/types/voxel';
import { VoxelInstancedGroup } from './VoxelInstancedGroup';
import {
  getSharedContactShadowMaterial,
  INVISIBLE_HITBOX_MAT,
  UNIT_BOX_GEO,
  UNIT_CIRCLE_GEO,
} from './voxelMaterials';

function buildPetCompositeBoxes(
  petId: string,
  accessoryId: string | null | undefined,
): VoxelBoxSpecData[] {
  const petItem = renderBindings.getItemAppearance(petId);
  if (!petItem) return [];
  const baseBoxes = getVoxelAssetBoxes(petItem);
  if (!accessoryId) return [...baseBoxes];
  const accItem = renderBindings.getItemAppearance(accessoryId);
  if (!accItem || !accItem.petAccessoryStyle) return [...baseBoxes];

  const rawAcc = buildPetAccessoryBoxes(
    accItem.petAccessoryStyle,
    accItem.palette,
    petItem.baseModel,
  );
  const s = petItem.scale;
  const scaledAcc: VoxelBoxSpecData[] = rawAcc.map((b) => ({
    pos: [b.pos[0] * s, b.pos[1] * s, b.pos[2] * s],
    scale: [b.scale[0] * s, b.scale[1] * s, b.scale[2] * s],
    ...(b.rotY !== undefined ? { rotY: b.rotY } : {}),
    color: b.color,
  }));
  return [...baseBoxes, ...scaledAcc];
}

function LocalOfficePet({ loadout }: { loadout: EquippedPetLoadout }) {
  const claimedDeskId = useWorldProjection((s) => s.claimedDeskId);
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const screen = useWorldStore((s) => s.screen);

  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const simRef = useRef<PetSimState>(
    createInitialPetSimState(playerRuntime.x, playerRuntime.z, playerRuntime.rotationY),
  );
  const netAccumRef = useRef(0);

  const boxes = useMemo(
    () => buildPetCompositeBoxes(loadout.petId, loadout.accessoryId),
    [loadout.petId, loadout.accessoryId],
  );

  const claimedDeskPos = useMemo(() => {
    if (!claimedDeskId) return null;
    const desk = OFFICE_MAP_DATA.desks.find((d) => d.id === claimedDeskId);
    return desk ? { x: desk.x, z: desk.z } : null;
  }, [claimedDeskId]);

  const presetCfg = getGraphicsPreset(graphicsQuality);
  const animLod = presetCfg.petAnimLod;
  const petAnimScale = getAmbientAnimationScale(graphicsQuality, 'pet');
  const shadowMat = useMemo(() => getSharedContactShadowMaterial(), []);

  const petDisplayName =
    loadout.nickname || renderBindings.getItemAppearance(loadout.petId)?.nameVi || 'Thú cưng';

  useEffect(() => {
    updateLocalPetTargetAnchor({
      id: loadout.petId,
      nameVi: petDisplayName,
      x: simRef.current.x,
      y: 0,
      z: simRef.current.z,
    });
    return () => {
      updateLocalPetTargetAnchor(null);
    };
  }, [loadout.petId, petDisplayName]);

  useFrame(({ clock }, rawDelta) => {
    const root = rootRef.current;
    const body = bodyRef.current;
    if (!root || !body || screen !== 'playing') return;

    const dt = Math.min(rawDelta, 0.05);
    const next = computeNextPetState(
      simRef.current,
      {
        x: playerRuntime.x,
        z: playerRuntime.z,
        yaw: playerRuntime.rotationY,
        isMoving: playerRuntime.isMoving,
        sitting: playerRuntime.sitting,
        claimedDeskPos,
      },
      OFFICE_MAP_DATA,
      dt,
    );
    simRef.current = next;

    root.position.set(next.x, 0, next.z);
    root.rotation.set(0, next.yaw, 0);

    const t = clock.getElapsedTime();
    if (next.behavior === 'rest' && !next.isMoving) {
      // Gentle lowered resting posture + calm breathing
      const breathe = Math.sin(t * 2.2) * 0.022 * petAnimScale;
      body.position.set(0, -0.045, 0);
      body.scale.set(1.03, 0.88 + breathe, 1.03);
      body.rotation.set(0, 0, 0);
    } else if (next.isMoving && animLod !== 'minimal') {
      // Lively voxel trot hop + playful side-to-side wag
      const hop = Math.abs(Math.sin(next.walkPhase)) * 0.065;
      const tilt = animLod === 'full' ? Math.sin(next.walkPhase) * 0.075 : 0;
      const wagY = Math.sin(next.walkPhase * 2) * 0.055 * petAnimScale;
      body.position.set(0, hop, 0);
      body.scale.set(1, 1, 1);
      body.rotation.set(0, wagY, tilt);
    } else {
      // Cheerful idle breathing + subtle happy wag wiggle
      const idleBreath = Math.sin(t * 3.0) * 0.016 * petAnimScale;
      const happyWag = Math.sin(t * 6.4) * 0.045 * petAnimScale;
      body.position.set(0, 0, 0);
      body.scale.set(1, 1 + idleBreath, 1);
      body.rotation.set(0, happyWag, 0);
    }

    // Throttled multiplayer pet state sync & interaction anchor update (~4Hz)
    netAccumRef.current += dt;
    if (netAccumRef.current >= 0.25) {
      netAccumRef.current = 0;
      updateLocalPetTargetAnchor({
        id: loadout.petId,
        nameVi: petDisplayName,
        x: next.x,
        y: 0,
        z: next.z,
      });
      networkAdapter.updateLocalOfficeMetadata?.({
        equippedPet: {
          petId: loadout.petId,
          accessoryId: loadout.accessoryId,
          nickname: loadout.nickname,
          behavior: next.behavior,
          position: [next.x, 0, next.z],
          yaw: next.yaw,
        },
      });
    }
  });

  if (boxes.length === 0) return null;

  return (
    <group
      ref={rootRef}
      name="local-office-pet"
      position={[simRef.current.x, 0, simRef.current.z]}
      onPointerMove={(e) => {
        if (sharedPointerGesture.isCameraRotating) return;
        e.stopPropagation();
        handleWorldTargetHover(`pet:${loadout.petId}`, e.clientX, e.clientY);
      }}
      onPointerOut={() => clearWorldTargetHover()}
      onClick={(e) => {
        if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
        e.stopPropagation();
        handleWorldTargetClick(`pet:${loadout.petId}`);
      }}
    >
      {/* Generous transparent hitbox for clicking pet */}
      <mesh
        geometry={UNIT_BOX_GEO}
        material={INVISIBLE_HITBOX_MAT}
        position={[0, 0.34, 0]}
        scale={[0.68, 0.68, 0.68]}
      />
      {/* Grounding soft contact shadow beneath pet */}
      <mesh
        geometry={UNIT_CIRCLE_GEO}
        material={shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.023, 0]}
        scale={[0.3, 0.3, 1]}
        visible={presetCfg.contactShadowsEnabled}
      />
      <group ref={bodyRef}>
        <VoxelInstancedGroup boxes={boxes} roughness={0.78} metalness={0.05} />
      </group>
    </group>
  );
}

interface RemoteOfficePetProps {
  ownerId: string;
  petId: string;
  accessoryId: string | null | undefined;
  px: number;
  pz: number;
  yaw: number;
}

function RemoteOfficePet({ ownerId, petId, accessoryId, px, pz, yaw }: RemoteOfficePetProps) {
  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  const showShadow = getGraphicsPreset(graphicsQuality).contactShadowsEnabled;
  const shadowMat = useMemo(() => getSharedContactShadowMaterial(), []);
  const boxes = useMemo(() => buildPetCompositeBoxes(petId, accessoryId), [petId, accessoryId]);
  const rootRef = useRef<THREE.Group>(null);
  useFrame(() => {
    const owner = networkAdapter.getRemotePose?.(ownerId);
    const pet = owner?.equippedPet;
    if (!rootRef.current || !owner || !pet) return;
    const [x, y, z] = pet.position ?? [owner.x - 1, 0, owner.z - 1];
    rootRef.current.position.set(x, y, z);
    rootRef.current.rotation.y = pet.yaw ?? owner.rotationY;
    rootRef.current.scale.y = pet.behavior === 'rest' ? 0.88 : 1;
  });
  if (boxes.length === 0) return null;
  return (
    <group ref={rootRef} position={[px, 0, pz]} rotation={[0, yaw, 0]}>
      <mesh
        geometry={UNIT_CIRCLE_GEO}
        material={shadowMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.023, 0]}
        scale={[0.3, 0.3, 1]}
        visible={showShadow}
      />
      <VoxelInstancedGroup boxes={boxes} roughness={0.78} metalness={0.05} />
    </group>
  );
}

/**
 * Renders the local player's active Office Pet plus any remote players' equipped pets
 * synced through NetworkPort snapshots.
 */
export function OfficePets() {
  const equippedPet = useWorldProjection((s) => s.equippedPet);
  const remotePlayers = useWorldProjection((s) => s.remotePlayers);

  const remotePets = useMemo(
    () =>
      remotePlayers.flatMap((rp) => {
        if (!rp.equippedPet) return [];
        return [{ rp, pet: rp.equippedPet }];
      }),
    [remotePlayers],
  );

  return (
    <group name="office-pets">
      {equippedPet && <LocalOfficePet key={equippedPet.petId} loadout={equippedPet} />}

      {remotePets.map(({ rp, pet }) => {
        const px = pet.position ? pet.position[0] : rp.x - 1.0;
        const pz = pet.position ? pet.position[2] : rp.z - 1.0;
        const yaw = pet.yaw ?? rp.rotationY;
        return (
          <RemoteOfficePet
            key={`remote-pet-${rp.id}`}
            ownerId={rp.id}
            petId={pet.petId}
            accessoryId={pet.accessoryId}
            px={px}
            pz={pz}
            yaw={yaw}
          />
        );
      })}
    </group>
  );
}
