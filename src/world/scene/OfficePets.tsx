import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { EquippedPetLoadout, EquippedPetNetworkSnapshot } from '../../kernel/types/inventory';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import { getGraphicsPreset } from '../engine/graphicsSettings';
import {
  clearWorldTargetHover,
  handleWorldTargetClick,
  handleWorldTargetHover,
} from '../engine/interaction/officeInteractionRuntime';
import { dampAngle } from '../engine/movement';
import { PET_PERSONALITIES, resolvePetSpecies } from '../engine/petPersonality';
import { renderBindings } from '../store/renderBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { networkAdapter } from '../store/worldBindings';
import { PetRig } from './PetRig';
import { createPetPresentation, useLocalPetRuntime } from './useLocalPetRuntime';
import { getSharedContactShadowMaterial, INVISIBLE_HITBOX_MAT, UNIT_BOX_GEO, UNIT_CIRCLE_GEO } from './voxelMaterials';

function usePetAppearance(petId: string, accessoryId: string | null | undefined) {
  const revision = useWorldProjection((s) => s.catalogVisualRevision);
  return useMemo(() => {
    const knownItem = renderBindings.getItemAppearance(petId);
    const fallback = knownItem ? undefined : renderBindings.getItemAppearance('pet-corgi-gold');
    const item = knownItem ?? (fallback && { ...fallback, id: petId, nameVi: 'Thú cưng' });
    const addOn = accessoryId ? renderBindings.getItemAppearance(accessoryId) : undefined;
    return {
      item,
      species: resolvePetSpecies(item?.baseModel),
      accessory: addOn?.petAccessoryStyle ? { style: addOn.petAccessoryStyle, palette: addOn.palette } : undefined,
    };
  }, [petId, accessoryId, revision]);
}

function PetShadow({ scale }: { scale: number }) {
  const visible = useWorldProjection((s) => getGraphicsPreset(s.graphicsQuality).contactShadowsEnabled);
  return (
    <mesh
      geometry={UNIT_CIRCLE_GEO}
      material={getSharedContactShadowMaterial()}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.023, 0]}
      scale={[0.24 * scale, 0.32 * scale, 1]}
      visible={visible}
    />
  );
}

function LocalOfficePet({ loadout }: { loadout: EquippedPetLoadout }) {
  const root = useRef<THREE.Group>(null);
  const { item, species, accessory } = usePetAppearance(loadout.petId, loadout.accessoryId);
  const name = loadout.nickname || item?.nameVi || 'Thú cưng';
  const animation = useLocalPetRuntime(root, loadout, name, species);
  if (!item) return null;
  const targetId = `pet:${loadout.petId}`;

  return (
    <group
      ref={root}
      name="local-office-pet"
      visible={false}
      onPointerMove={(event) => {
        if (sharedPointerGesture.isCameraRotating) return;
        event.stopPropagation();
        handleWorldTargetHover(targetId, event.clientX, event.clientY);
      }}
      onPointerOut={() => clearWorldTargetHover()}
      onClick={(event) => {
        if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
        event.stopPropagation();
        handleWorldTargetClick(targetId);
      }}
    >
      <mesh
        geometry={UNIT_BOX_GEO}
        material={INVISIBLE_HITBOX_MAT}
        position={[0, 0.29 * item.scale, 0]}
        scale={[0.62 * item.scale, 0.64 * item.scale, 0.73 * item.scale]}
      />
      <PetShadow scale={item.scale} />
      <PetRig species={species} item={item} accessory={accessory} animation={animation} seed={loadout.petId} />
    </group>
  );
}

function RemoteOfficePet({ ownerId, loadout }: { ownerId: string; loadout: EquippedPetNetworkSnapshot }) {
  const { item, species, accessory } = usePetAppearance(loadout.petId, loadout.accessoryId);
  const root = useRef<THREE.Group>(null);
  const animation = useRef(createPetPresentation());
  const settledFor = useRef(0);
  const personality = PET_PERSONALITIES[species];
  useFrame((_state, rawDt) => {
    const group = root.current;
    if (!group) return;
    const owner = networkAdapter.getRemotePose?.(ownerId);
    const pet = owner?.equippedPet;
    if (!owner || pet?.petId !== loadout.petId || !pet.position) {
      group.visible = false;
      settledFor.current = 0;
      animation.current.speed = 0;
      return;
    }
    const [x, y, z] = pet.position;
    const yaw = pet.yaw ?? owner.rotationY;
    const dt = Math.min(rawDt, 0.12);
    const snap = !group.visible || Math.hypot(x - group.position.x, z - group.position.z) > 1.8;
    const oldX = group.position.x;
    const oldZ = group.position.z;
    if (snap) {
      group.position.set(x, y, z);
      group.rotation.y = yaw;
    } else {
      group.position.x = THREE.MathUtils.damp(oldX, x, 20, dt);
      group.position.y = y;
      group.position.z = THREE.MathUtils.damp(oldZ, z, 20, dt);
      group.rotation.y = dampAngle(group.rotation.y, yaw, 14, dt);
    }
    group.visible = true;
    const distance = snap ? 0 : Math.hypot(group.position.x - oldX, group.position.z - oldZ);
    const pose = animation.current;
    pose.speed = dt > 0 ? Math.min(distance / dt, 4.6) : 0;
    pose.walkPhase = (pose.walkPhase + distance * personality.stride) % (Math.PI * 2);
    pose.rest = pet.behavior === 'rest' && pose.speed < 0.13 ? 1 : 0;
    settledFor.current = pose.rest ? settledFor.current + dt : 0;
    pose.sleep = settledFor.current > personality.sleepAfter ? 1 : 0;
    const isReacting = pet.behavior === 'happy' || pet.behavior === 'play';
    if (isReacting) {
      const pulse = Math.abs(Math.sin(performance.now() * (pet.behavior === 'play' ? 0.0085 : 0.006)));
      pose.reaction = THREE.MathUtils.damp(pose.reaction, 0.45 + pulse * 0.55, 14, dt);
    } else {
      pose.reaction = THREE.MathUtils.damp(pose.reaction, 0, 12, dt);
    }
    pose.expression =
      pet.behavior === 'play'
        ? 'excited'
        : pet.behavior === 'happy'
          ? 'happy'
          : pose.sleep
            ? 'sleepy'
            : pose.rest
              ? 'relaxed'
              : 'neutral';
    const direction = Math.atan2(owner.x - x, owner.z - z) - group.rotation.y;
    pose.lookYaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(direction), Math.cos(direction)), -0.55, 0.55);
  });

  if (!item) return null;
  return (
    <group ref={root} visible={false} name={`remote-office-pet-${ownerId}`}>
      <PetShadow scale={item.scale} />
      <PetRig species={species} item={item} accessory={accessory} animation={animation} seed={ownerId} />
    </group>
  );
}

/** Local companions publish checkpoints. Remote rigs consume replicated, interpolated poses. */
export function OfficePets() {
  const equippedPet = useWorldProjection((s) => s.equippedPet);
  const remotePlayers = useWorldProjection((s) => s.remotePlayers);
  return (
    <group name="office-pets">
      {equippedPet && (
        <LocalOfficePet key={`${networkAdapter.localPlayerId}:${equippedPet.petId}`} loadout={equippedPet} />
      )}
      {remotePlayers.map(
        (owner) =>
          owner.equippedPet && (
            <RemoteOfficePet
              key={`${owner.id}:${owner.equippedPet.petId}`}
              ownerId={owner.id}
              loadout={owner.equippedPet}
            />
          ),
      )}
    </group>
  );
}
