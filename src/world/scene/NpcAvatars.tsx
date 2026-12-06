import { getEmotePose } from '../engine/avatarEmotePose';
import { EMOTE_DURATIONS } from '../../kernel/types/social';
import { useOfficeOverlayStore } from '../../ui/overlay/useOfficeOverlayStore';
import { pilotCaptureAvailable, recordPilotDraw } from '../../multiplayer/diagnostics/HybridPilotDiagnostics';
import { networkAdapter } from '../store/worldBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { useEffect, useMemo, useRef } from 'react';
import { remoteHeadAnchors, remoteScreenAnchors } from '../engine/playerRuntime';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedPointerGesture } from '../engine/camera/pointerGesture';
import {
  clearWorldTargetHover,
  handleWorldTargetClick,
  handleWorldTargetHover,
} from '../engine/interaction/officeInteractionRuntime';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import type { NetworkPlayerSnapshot } from '../../kernel/types/world';
import { VoxelCharacterRig } from './VoxelAvatar';
import {
  getSharedBasicMaterial,
  getSharedContactShadowMaterial,
  INVISIBLE_HITBOX_MAT,
  UNIT_BOX_GEO,
  UNIT_CIRCLE_GEO,
  UNIT_RING_GEO,
} from './voxelMaterials';

const chairs = new Map(OFFICE_MAP_DATA.chairs.map((chair) => [chair.id, chair]));

interface RemoteCharacterProps {
  player: NetworkPlayerSnapshot;
  isSelected: boolean;
}

function RemoteCharacterInstance({ player, isSelected }: RemoteCharacterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRigRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const pilotDrawPose = useRef<NetworkPlayerSnapshot | undefined>(undefined);
  const capturePilotDraw = !player.isNpc && pilotCaptureAvailable();

  const snapshotRef = useRef(player);
  snapshotRef.current = player;

  const headAnchor = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    return () => {
      remoteHeadAnchors.delete(player.id);
      remoteScreenAnchors.delete(player.id);
    };
  }, [player.id]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = clock.elapsedTime;
    const avatarPose = networkAdapter.getRemoteAvatarPose?.(player.id);
    const snap = avatarPose ?? networkAdapter.getRemotePose?.(player.id) ?? snapshotRef.current;
    pilotDrawPose.current = undefined;

    const root = rootRef.current;
    const bodyRig = bodyRigRef.current;
    const head = headGroupRef.current;
    const lArm = leftArmRef.current;
    const rArm = rightArmRef.current;
    const lLeg = leftLegRef.current;
    const rLeg = rightLegRef.current;
    if (!root || !bodyRig || !head || !lArm || !rArm || !lLeg || !rLeg) return;

    root.position.set(snap.x, snap.y, snap.z);
    root.rotation.y = snap.rotationY;
    const damp = 1 - Math.exp(-12 * dt);
    const sittingChair = snap.sittingChairId ? chairs.get(snap.sittingChairId) : undefined;
    const isSitting = Boolean(sittingChair);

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
      if (snap.animation === 'work' || (snap.isNpc && sittingChair.workstationDeskId)) {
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
      const phase = t * (snap.animation === 'run' ? 13 : 9);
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

    if (snap.animation === 'pickup') rArmX -= 0.3;
    if (snap.emote) {
      const phase = snap.emoteUntil
        ? Math.max(0, Date.now() - snap.emoteUntil + EMOTE_DURATIONS[snap.emote]) / 1000
        : t;
      const pose = getEmotePose(snap.emote, phase, isSitting);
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
    head.rotation.x += (headRotX + (snap.headPitch ?? 0) - head.rotation.x) * damp;
    head.rotation.y += ((snap.headYaw ?? 0) - head.rotation.y) * damp;
    lArm.rotation.x += (lArmX - lArm.rotation.x) * damp;
    lArm.rotation.z += (lArmZ - lArm.rotation.z) * damp;
    rArm.rotation.x += (rArmX - rArm.rotation.x) * damp;
    rArm.rotation.z += (rArmZ - rArm.rotation.z) * damp;
    lLeg.rotation.x += (lLegX - lLeg.rotation.x) * damp;
    rLeg.rotation.x += (rLegX - rLeg.rotation.x) * damp;

    head.localToWorld(headAnchor.set(0, 0.48, 0));
    remoteHeadAnchors.set(player.id, headAnchor);

    if (shadowRef.current) {
      shadowRef.current.visible = !isSitting;
      if (avatarPose || capturePilotDraw) pilotDrawPose.current = snap;
    }
  }, -1);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (sharedPointerGesture.shouldIgnoreWorldClick()) return;
    e.stopPropagation();
    handleWorldTargetClick(`npc:${player.id}`);
  };

  return (
    <group
      ref={rootRef}
      name={`remote-player-${player.id}`}
      onClick={handleClick}
      onPointerMove={(e) => {
        if (sharedPointerGesture.isCameraRotating) return;
        e.stopPropagation();
        handleWorldTargetHover(`npc:${player.id}`, e.clientX, e.clientY);
      }}
      onPointerOut={() => {
        clearWorldTargetHover();
      }}
    >
      {/* Grounding Contact Shadow */}
      <mesh
        ref={shadowRef}
        onAfterRender={() => {
          const pose = pilotDrawPose.current;
          if (!pose) return;
          pilotDrawPose.current = undefined;
          networkAdapter.confirmRemoteAvatarDraw?.(pose);
          if (capturePilotDraw) recordPilotDraw(pose);
        }}
        geometry={UNIT_CIRCLE_GEO}
        material={getSharedContactShadowMaterial()}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.024, 0]}
        scale={[0.42, 0.42, 1]}
      />

      {/* Subtle Selection Ring when clicked */}
      {isSelected && (
        <mesh
          geometry={UNIT_RING_GEO}
          material={getSharedBasicMaterial('#DF7138', 0.9, true, false)}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.032, 0]}
          scale={[0.54, 0.54, 1]}
        />
      )}

      <VoxelCharacterRig
        avatarPresetId={player.avatarPresetId}
        clothingColorId={player.clothingColorId}
        hasGlasses={player.hasGlasses}
        hasHeadphones={player.hasHeadphones}
        heldItem={player.heldItem ?? null}
        visible={true}
        hitbox={
          <mesh
            geometry={UNIT_BOX_GEO}
            material={INVISIBLE_HITBOX_MAT}
            position={[0, 0.9, 0]}
            scale={[0.85, 1.85, 0.85]}
          />
        }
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

export function NpcAvatars() {
  const remotePlayers = useWorldProjection((s) => s.remotePlayers);
  const selectedCharacterId = useOfficeOverlayStore((s) => s.selectedCharacterId);

  if (remotePlayers.length === 0) return null;

  return (
    <group name="remote-players-group">
      {remotePlayers.map((player) => (
        <RemoteCharacterInstance key={player.id} player={player} isSelected={selectedCharacterId === player.id} />
      ))}
    </group>
  );
}
