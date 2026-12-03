import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import type { NetworkPlayerSnapshot } from '../types/game';
import { VoxelCharacterRig } from './VoxelAvatar';
import { createContactShadowTexture } from './voxelMaterials';

const _npcQuat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

interface RemoteCharacterProps {
  player: NetworkPlayerSnapshot;
  isSelected: boolean;
  shadowTex: THREE.CanvasTexture;
}

function RemoteCharacterInstance({ player, isSelected, shadowTex }: RemoteCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  const snapshotRef = useRef(player);
  snapshotRef.current = player;

  const initializedRef = useRef(false);

  const chairMeta = useMemo(() => {
    if (!player.sittingChairId) return null;
    return OFFICE_MAP_DATA.chairs.find((c) => c.id === player.sittingChairId) ?? null;
  }, [player.sittingChairId]);

  const chairMetaRef = useRef(chairMeta);
  chairMetaRef.current = chairMeta;

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.getElapsedTime();
    const snap = snapshotRef.current;

    const root = rootRef.current;
    const bodyRig = bodyRigRef.current;
    const head = headGroupRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;
    if (!root || !bodyRig || !head || !lArm || !rArm || !lLeg || !rLeg) return;

    if (!initializedRef.current) {
      root.position.set(snap.x, snap.y, snap.z);
      _npcQuat.setFromAxisAngle(_yAxis, snap.rotationY);
      root.quaternion.copy(_npcQuat);
      initializedRef.current = true;
    } else {
      const posDamp = 1 - Math.exp(-14 * dt);
      root.position.x += (snap.x - root.position.x) * posDamp;
      root.position.y += (snap.y - root.position.y) * posDamp;
      root.position.z += (snap.z - root.position.z) * posDamp;
      _npcQuat.setFromAxisAngle(_yAxis, snap.rotationY);
      root.quaternion.slerp(_npcQuat, 1 - Math.exp(-12 * dt));
    }

    const damp = 1 - Math.exp(-12 * dt);
    const sittingChair = chairMetaRef.current;
    const isSitting = Boolean(snap.sittingChairId && sittingChair);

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

    if (isSitting && sittingChair) {
      rigY = sittingChair.seatY - 0.62;
      rigZ = 0.08;
      lLegX = -Math.PI * 0.46;
      rLegX = -Math.PI * 0.46;
      if (sittingChair.workstationDeskId) {
        lArmX = -1.02 + Math.sin(t * 13.0) * 0.12;
        rArmX = -1.02 + Math.sin(t * 13.0 + Math.PI * 0.85) * 0.12;
        lArmZ = -0.14;
        rArmZ = 0.14;
        headRotX = 0.12 + Math.sin(t * 1.9) * 0.03;
      } else {
        lArmX = -0.35;
        rArmX = -0.35;
        headRotX = Math.sin(t * 1.5) * 0.04;
      }
    } else if (snap.isMoving) {
      const phase = snap.walkPhase ?? t * 9;
      const swing = Math.sin(phase);
      rigY = Math.abs(Math.cos(phase)) * 0.05;
      lLegX = swing * 0.64;
      rLegX = -swing * 0.64;
      lArmX = -swing * 0.54;
      rArmX = swing * 0.54;
      headRotZ = swing * 0.025;
    } else {
      rigY = Math.sin(t * 2.1 + snap.x) * 0.012;
      lArmZ = 0.06;
      rArmZ = -0.06;
    }

    if (snap.heldItem === 'coffee') {
      rArmX = -0.86;
      rArmZ = -0.06;
    } else if (snap.heldItem === 'laptop') {
      rArmX = -0.22;
      rArmZ = -0.14;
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
      shadowRef.current.visible = !isSitting;
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const state = useGameStore.getState();
    if (state.screen !== 'playing' || state.activeModal !== null) return;
    state.selectCharacter(player.id);
  };

  return (
    <group
      ref={rootRef}
      name={`remote-player-${player.id}`}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'auto';
        }
      }}
    >
      {/* Grounding Contact Shadow */}
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.024, 0]}>
        <circleGeometry args={[0.42, 20]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>

      {/* Subtle Selection Ring when clicked */}
      {isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
          <ringGeometry args={[0.42, 0.54, 24]} />
          <meshBasicMaterial color="#2563eb" transparent opacity={0.85} depthWrite={false} />
        </mesh>
      )}

      {/* Generous invisible click hitbox so clicking NPCs is responsive across all camera modes */}
      <mesh position={[0, 0.9, 0]} visible={false}>
        <boxGeometry args={[0.85, 1.85, 0.85]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <VoxelCharacterRig
        avatarPresetId={player.avatarPresetId}
        clothingColorId={player.clothingColorId}
        hasGlasses={player.hasGlasses}
        hasHeadphones={player.hasHeadphones}
        heldItem={player.heldItem ?? null}
        visible={true}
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

/**
 * Renders all remote players / demo NPCs supplied by the active NetworkAdapter.
 * Contains zero NPC-spawning logic of its own; when `supportsDemoNPCs` is false and
 * no remote peers are connected, renders nothing.
 */
export function NpcAvatars() {
  const remotePlayers = useGameStore((s) => s.remotePlayers);
  const selectedCharacterId = useGameStore((s) => s.selectedCharacterId);

  const shadowTex = useMemo(() => createContactShadowTexture(), []);
  useEffect(() => () => shadowTex.dispose(), [shadowTex]);

  if (remotePlayers.length === 0) return null;

  return (
    <group name="remote-players-group">
      {remotePlayers.map((player) => (
        <RemoteCharacterInstance
          key={player.id}
          player={player}
          isSelected={selectedCharacterId === player.id}
          shadowTex={shadowTex}
        />
      ))}
    </group>
  );
}
