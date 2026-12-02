import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { EMOTES, getAvatarPresetById, getClothingColorById } from '../config/avatars';
import { playerRuntime } from '../engine/playerRuntime';
import { useGameStore } from '../store/useGameStore';
import { createContactShadowTexture, UNIT_BOX_GEO } from './voxelMaterials';

/**
 * 1.75m composite voxel human avatar (bottom-center pivoted at y = 0).
 * Reads high-frequency transform directly from playerRuntime inside useFrame
 * so walking/idle/sitting/emote animations run at 60fps with zero React re-renders.
 */
export function VoxelAvatar() {
  const screen = useGameStore((s) => s.screen);
  const nickname = useGameStore((s) => s.nickname);
  const avatarPresetId = useGameStore((s) => s.avatarPresetId);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const speechBubble = useGameStore((s) => s.speechBubble);
  const activeEmote = useGameStore((s) => s.activeEmote);

  const preset = useMemo(() => getAvatarPresetById(avatarPresetId), [avatarPresetId]);
  const clothing = useMemo(() => getClothingColorById(clothingColorId), [clothingColorId]);
  const activeEmoteDef = useMemo(
    () => (activeEmote ? EMOTES.find((e) => e.type === activeEmote.type) ?? null : null),
    [activeEmote],
  );

  const shadowTex = useMemo(() => createContactShadowTexture(), []);
  useEffect(() => () => shadowTex.dispose(), [shadowTex]);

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
    root.rotation.y = playerRuntime.rotationY;

    const damp = 1 - Math.exp(-12 * dt);

    // Default target pose (standing idle)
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
      // Lower pelvis onto chair cushion & bend hips 90 degrees forward
      rigY = playerRuntime.seatY - 0.62;
      rigZ = 0.08;
      lLegX = -Math.PI * 0.46;
      rLegX = -Math.PI * 0.46;
      lArmX = -0.35;
      rArmX = -0.35;
      headRotX = Math.sin(t * 1.6) * 0.03;
    } else if (playerRuntime.isMoving) {
      const swing = Math.sin(playerRuntime.walkPhase);
      rigY = Math.abs(Math.cos(playerRuntime.walkPhase)) * 0.055;
      lLegX = swing * 0.68;
      rLegX = -swing * 0.68;
      lArmX = -swing * 0.58;
      rArmX = swing * 0.58;
      headRotZ = swing * 0.03;
    } else {
      // Subtle alive idle breathing
      rigY = Math.sin(t * 2.3) * 0.014;
      lArmZ = 0.06 + Math.sin(t * 2.3) * 0.025;
      rArmZ = -0.06 - Math.sin(t * 2.3) * 0.025;
    }

    // Layer emote animation on top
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
      shadowRef.current.visible = !playerRuntime.sitting;
    }
  });

  const displayName = nickname.trim() || 'Khách';

  return (
    <group ref={rootRef} name="local-player-avatar">
      {/* Grounding Contact Shadow Disc */}
      <mesh
        ref={shadowRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.024, 0]}
      >
        <circleGeometry args={[0.42, 20]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>

      {/* Articulated 1.75m Voxel Character Rig */}
      <group ref={bodyRigRef}>
        {/* LEFT LEG (hip at y = 0.625m) */}
        <group ref={leftLegRef} position={[-0.125, 0.625, 0]}>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.25, 0]} scale={[0.1875, 0.5, 0.1875]} castShadow>
            <meshStandardMaterial color={preset.pantsColor} roughness={0.82} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.5625, 0.03]} scale={[0.195, 0.125, 0.25]} castShadow>
            <meshStandardMaterial color={preset.shoeColor} roughness={0.55} />
          </mesh>
        </group>

        {/* RIGHT LEG (hip at y = 0.625m) */}
        <group ref={rightLegRef} position={[0.125, 0.625, 0]}>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.25, 0]} scale={[0.1875, 0.5, 0.1875]} castShadow>
            <meshStandardMaterial color={preset.pantsColor} roughness={0.82} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.5625, 0.03]} scale={[0.195, 0.125, 0.25]} castShadow>
            <meshStandardMaterial color={preset.shoeColor} roughness={0.55} />
          </mesh>
        </group>

        {/* TORSO (y = 0.625m to 1.1875m, height = 0.5625m) */}
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.90625, 0]} scale={[0.46, 0.5625, 0.26]} castShadow>
          <meshStandardMaterial color={clothing.primary} roughness={0.76} />
        </mesh>
        {/* Belt detail */}
        <mesh geometry={UNIT_BOX_GEO} position={[0, 0.65, 0]} scale={[0.47, 0.0625, 0.27]}>
          <meshStandardMaterial color="#27272a" roughness={0.5} />
        </mesh>
        {/* Collar & optional necktie */}
        <mesh geometry={UNIT_BOX_GEO} position={[0, 1.16, 0.06]} scale={[0.24, 0.0625, 0.18]}>
          <meshStandardMaterial color="#f5f3ee" roughness={0.7} />
        </mesh>
        {preset.hasTie && (
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.96, 0.135]} scale={[0.075, 0.34, 0.03]}>
            <meshStandardMaterial color={clothing.accent} roughness={0.5} />
          </mesh>
        )}

        {/* LEFT ARM (shoulder at y = 1.125m) */}
        <group ref={leftArmRef} position={[-0.31, 1.125, 0]}>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.19, 0]} scale={[0.15, 0.38, 0.16]} castShadow>
            <meshStandardMaterial color={clothing.primary} roughness={0.76} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.44, 0]} scale={[0.135, 0.14, 0.14]} castShadow>
            <meshStandardMaterial color={preset.skinColor} roughness={0.72} />
          </mesh>
        </group>

        {/* RIGHT ARM (shoulder at y = 1.125m) */}
        <group ref={rightArmRef} position={[0.31, 1.125, 0]}>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.19, 0]} scale={[0.15, 0.38, 0.16]} castShadow>
            <meshStandardMaterial color={clothing.primary} roughness={0.76} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.44, 0]} scale={[0.135, 0.14, 0.14]} castShadow>
            <meshStandardMaterial color={preset.skinColor} roughness={0.72} />
          </mesh>
        </group>

        {/* NECK (y = 1.1875..1.25m) */}
        <mesh geometry={UNIT_BOX_GEO} position={[0, 1.21875, 0]} scale={[0.16, 0.0625, 0.16]}>
          <meshStandardMaterial color={preset.skinColor} roughness={0.72} />
        </mesh>

        {/* HEAD GROUP (y = 1.25m..1.75m -> total character height 1.75m!) */}
        <group ref={headGroupRef} position={[0, 1.46875, 0]}>
          {/* Head block */}
          <mesh geometry={UNIT_BOX_GEO} scale={[0.4375, 0.4375, 0.4375]} castShadow>
            <meshStandardMaterial color={preset.skinColor} roughness={0.7} />
          </mesh>

          {/* Eyes (facing +Z local forward) */}
          <mesh geometry={UNIT_BOX_GEO} position={[-0.095, 0.02, 0.222]} scale={[0.055, 0.065, 0.02]}>
            <meshStandardMaterial color="#1e2229" roughness={0.3} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0.095, 0.02, 0.222]} scale={[0.055, 0.065, 0.02]}>
            <meshStandardMaterial color="#1e2229" roughness={0.3} />
          </mesh>
          {/* Subtle friendly smile */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.09, 0.222]} scale={[0.12, 0.028, 0.015]}>
            <meshStandardMaterial color="#a66855" roughness={0.8} />
          </mesh>

          {/* Optional glasses */}
          {preset.hasGlasses && (
            <group position={[0, 0.025, 0.232]}>
              <mesh geometry={UNIT_BOX_GEO} position={[-0.095, 0, 0]} scale={[0.125, 0.09, 0.02]}>
                <meshStandardMaterial color="#272c36" roughness={0.35} metalness={0.4} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0.095, 0, 0]} scale={[0.125, 0.09, 0.02]}>
                <meshStandardMaterial color="#272c36" roughness={0.35} metalness={0.4} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0, 0.01, 0]} scale={[0.07, 0.025, 0.02]}>
                <meshStandardMaterial color="#272c36" roughness={0.35} metalness={0.4} />
              </mesh>
            </group>
          )}

          {/* Hair Variations (top reaches y = +0.28125 => 1.75m total height) */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.23, -0.01]} scale={[0.47, 0.1, 0.47]} castShadow>
            <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.06, -0.225]} scale={[0.46, 0.36, 0.07]} castShadow>
            <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
          </mesh>

          {preset.hairStyle === 'short' && (
            <mesh geometry={UNIT_BOX_GEO} position={[0, 0.16, 0.21]} scale={[0.45, 0.09, 0.06]}>
              <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
            </mesh>
          )}

          {preset.hairStyle === 'parted' && (
            <>
              <mesh geometry={UNIT_BOX_GEO} position={[-0.08, 0.17, 0.215]} scale={[0.28, 0.11, 0.06]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0.16, 0.18, 0.215]} scale={[0.12, 0.08, 0.06]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
            </>
          )}

          {preset.hairStyle === 'bob' && (
            <>
              <mesh geometry={UNIT_BOX_GEO} position={[-0.235, -0.03, -0.02]} scale={[0.065, 0.44, 0.42]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0.235, -0.03, -0.02]} scale={[0.065, 0.44, 0.42]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0, 0.16, 0.215]} scale={[0.44, 0.09, 0.055]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
            </>
          )}

          {preset.hairStyle === 'bun' && (
            <>
              <mesh geometry={UNIT_BOX_GEO} position={[0, 0.25, -0.26]} scale={[0.18, 0.18, 0.16]} castShadow>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0, 0.17, 0.215]} scale={[0.44, 0.08, 0.05]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.82} />
              </mesh>
            </>
          )}

          {preset.hairStyle === 'curly' && (
            <>
              <mesh geometry={UNIT_BOX_GEO} position={[-0.12, 0.27, 0.08]} scale={[0.2, 0.11, 0.2]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.86} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0.11, 0.28, -0.04]} scale={[0.22, 0.12, 0.22]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.86} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[-0.22, 0.12, 0]} scale={[0.08, 0.2, 0.36]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.86} />
              </mesh>
              <mesh geometry={UNIT_BOX_GEO} position={[0.22, 0.12, 0]} scale={[0.08, 0.2, 0.36]}>
                <meshStandardMaterial color={preset.hairColor} roughness={0.86} />
              </mesh>
            </>
          )}
        </group>
      </group>

      {/* Floating Nickname, Emote Tag & 6-Second Speech Bubble */}
      {screen === 'playing' && (
        <Html
          position={[0, 1.98, 0]}
          zIndexRange={[10, 0]}
          style={{
            pointerEvents: 'none',
            transform: 'translate3d(-50%, -100%, 0)',
          }}
        >
          <div className="flex flex-col items-center gap-1.5 select-none">
            {speechBubble && (
              <div
                data-testid="player-speech-bubble"
                className="relative w-max min-w-[120px] max-w-[230px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-medium leading-snug text-slate-900 shadow-md"
              >
                <span className="block break-words">{speechBubble.text}</span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
                />
              </div>
            )}

            {activeEmoteDef && (
              <div
                data-testid="player-emote-badge"
                className="rounded-md px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm whitespace-nowrap"
                style={{ backgroundColor: activeEmoteDef.accentColor }}
              >
                {activeEmoteDef.labelVi}
              </div>
            )}

            <div
              data-testid="player-nickname-tag"
              className="rounded-md border border-slate-700/40 bg-slate-900/90 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow-sm whitespace-nowrap"
            >
              {displayName}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}
