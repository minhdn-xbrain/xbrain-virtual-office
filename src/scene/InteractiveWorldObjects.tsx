import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { computeChairAnimationOffset } from '../engine/interaction';
import { getLightingPreset, isDeskLampIlluminated, isMonitorActivelyGlowing } from '../engine/lighting';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { useGameStore } from '../store/useGameStore';
import type { ChairData, DeskLampData, DeskUnit, SnapSlotData } from '../types/game';
import { OFFICE_PALETTE, UNIT_BOX_GEO } from './voxelMaterials';

const _matCache = new Map<string, THREE.MeshStandardMaterial>();
function getSharedMat(color: string, roughness = 0.78, metalness = 0.05): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = _matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    _matCache.set(key, m);
  }
  return m;
}

/**
 * Lightweight voxel steam particles (3 reusable cubes, zero per-frame allocations)
 * used on placed and held hot coffee cups.
 */
export function VoxelCoffeeSteam({ baseY = 0.13 }: { baseY?: number }) {
  const p0 = useRef<THREE.Mesh>(null);
  const p1 = useRef<THREE.Mesh>(null);
  const p2 = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const refs = [p0.current, p1.current, p2.current];
    for (let i = 0; i < 3; i++) {
      const m = refs[i];
      if (!m) continue;
      const phase = (t * 0.75 + i * 0.333) % 1;
      m.position.set(
        Math.sin(t * 2.2 + i * 2.1) * 0.022,
        baseY + phase * 0.19,
        Math.cos(t * 1.9 + i * 1.7) * 0.02,
      );
      const s = 0.028 * (1 - phase * 0.55);
      m.scale.set(s, s, s);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.sin(phase * Math.PI) * 0.65;
    }
  });

  return (
    <group>
      {[p0, p1, p2].map((ref, idx) => (
        <mesh key={idx} ref={ref} geometry={UNIT_BOX_GEO} position={[0, baseY + idx * 0.05, 0]}>
          <meshBasicMaterial color="#ffffff" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Anchored interactive voxel chair:
 * - Never freely movable; stays strictly anchored to chair.x / chair.z
 * - Gently slides slightly backward (<= 0.08m) and adjusts yaw (<= 8 deg) when occupied
 * - Returns smoothly to its exact original anchor when unoccupied
 */
function AnimatedChair({
  chair,
  isOccupied,
  index,
}: {
  chair: ChairData;
  isOccupied: boolean;
  index: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const currentSlideRef = useRef(0);
  const currentYawOffRef = useRef(0);

  const metalMat = useMemo(() => getSharedMat(OFFICE_PALETTE.metalDark, 0.36, 0.65), []);
  const cushionMat = useMemo(() => getSharedMat(chair.color, 0.84, 0.04), [chair.color]);
  const woodMat = useMemo(() => getSharedMat(OFFICE_PALETTE.woodOakDark, 0.65, 0.05), []);
  const legMat = useMemo(() => getSharedMat('#3a3f48', 0.42, 0.55), []);
  const headrestMat = useMemo(() => getSharedMat('#1b1f26', 0.78, 0.05), []);

  useFrame(({ clock }, rawDelta) => {
    const g = groupRef.current;
    if (!g) return;
    const dt = Math.min(rawDelta, 0.05);
    const { localBackSlide, localYawOffset } = computeChairAnimationOffset(
      isOccupied,
      clock.getElapsedTime(),
      index * 1.17,
    );

    const damp = 1 - Math.exp(-10 * dt);
    currentSlideRef.current += (localBackSlide - currentSlideRef.current) * damp;
    currentYawOffRef.current += (localYawOffset - currentYawOffRef.current) * damp;

    // Slide backward in local chair -Z direction (opposite to facingYaw forward +Z)
    const sinY = Math.sin(chair.facingYaw);
    const cosY = Math.cos(chair.facingYaw);
    g.position.set(
      chair.x - sinY * currentSlideRef.current,
      0,
      chair.z - cosY * currentSlideRef.current,
    );
    g.rotation.set(0, chair.facingYaw + currentYawOffRef.current, 0);
  });

  if (!chair.renderMesh) return null;

  if (chair.kind === 'office' || chair.kind === 'executive') {
    const isExec = chair.kind === 'executive';
    const backH = isExec ? 0.68 : 0.54;
    return (
      <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.06, 0]} scale={[0.52, 0.06, 0.08]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.06, 0]} scale={[0.08, 0.06, 0.52]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0, 0.24, 0]} scale={[0.09, 0.34, 0.09]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.44, 0.02]} scale={[0.52, 0.09, 0.5]} castShadow receiveShadow />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.48 + backH / 2, -0.22]} scale={[0.48, backH, 0.08]} castShadow />
        {isExec && (
          <mesh geometry={UNIT_BOX_GEO} material={headrestMat} position={[0, 0.48 + backH + 0.08, -0.22]} scale={[0.34, 0.14, 0.09]} />
        )}
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[-0.26, 0.56, 0]} scale={[0.06, 0.22, 0.06]} />
        <mesh geometry={UNIT_BOX_GEO} material={metalMat} position={[0.26, 0.56, 0]} scale={[0.06, 0.22, 0.06]} />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[-0.26, 0.66, 0.02]} scale={[0.07, 0.05, 0.36]} />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0.26, 0.66, 0.02]} scale={[0.07, 0.05, 0.36]} />
      </group>
    );
  }

  if (chair.kind === 'cafe') {
    return (
      <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[-0.18, 0.21, -0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[0.18, 0.21, -0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[-0.18, 0.21, 0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={legMat} position={[0.18, 0.21, 0.18]} scale={[0.05, 0.42, 0.05]} />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.44, 0]} scale={[0.48, 0.08, 0.46]} castShadow />
        <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.68, -0.2]} scale={[0.48, 0.42, 0.08]} castShadow />
      </group>
    );
  }

  // Armchair
  return (
    <group ref={groupRef} position={[chair.x, 0, chair.z]} rotation={[0, chair.facingYaw, 0]}>
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[-0.28, 0.1, -0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[0.28, 0.1, -0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[-0.28, 0.1, 0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={woodMat} position={[0.28, 0.1, 0.28]} scale={[0.07, 0.2, 0.07]} />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.32, 0]} scale={[0.72, 0.24, 0.7]} castShadow />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0, 0.64, -0.28]} scale={[0.72, 0.46, 0.16]} castShadow />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[-0.32, 0.52, 0.04]} scale={[0.12, 0.28, 0.58]} />
      <mesh geometry={UNIT_BOX_GEO} material={cushionMat} position={[0.32, 0.52, 0.04]} scale={[0.12, 0.28, 0.58]} />
    </group>
  );
}

/**
 * Interactive Voxel Desk Lamp with independent toggle + overtime glow.
 */
function InteractiveDeskLamp({ lamp }: { lamp: DeskLampData }) {
  const lampEntry = useGameStore((s) => s.deskLampStates[lamp.id]);
  const lightingMode = useGameStore((s) => s.lightingMode);

  const isOn = isDeskLampIlluminated(
    lampEntry ? lampEntry.isOn : lamp.defaultOn,
    lightingMode,
    lampEntry ? lampEntry.manuallyToggled : false,
  );

  const brassMat = useMemo(() => getSharedMat('#b58d52', 0.35, 0.68), []);

  return (
    <group position={[lamp.x, lamp.y, lamp.z]}>
      {/* Base */}
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0, 0.02, 0]} scale={[0.18, 0.04, 0.18]} />
      {/* Stem */}
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0, 0.22, 0]} scale={[0.042, 0.38, 0.042]} />
      {/* Angled arm */}
      <mesh geometry={UNIT_BOX_GEO} material={brassMat} position={[0.04, 0.41, 0.04]} scale={[0.14, 0.036, 0.04]} />
      {/* Shade */}
      <mesh geometry={UNIT_BOX_GEO} position={[0.06, 0.39, 0.06]} scale={[0.2, 0.11, 0.2]}>
        <meshStandardMaterial
          color={isOn ? '#fff2d0' : '#cfc9bc'}
          roughness={0.35}
          emissive={isOn ? '#ffca6e' : '#000000'}
          emissiveIntensity={isOn ? (lightingMode === 'overtime' ? 1.55 : 0.9) : 0}
        />
      </mesh>
      {/* Subtle local glow pool under lamp only in overtime / when illuminated */}
      {isOn && lightingMode === 'overtime' && (
        <mesh position={[0.06, 0.008, 0.06]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.42, 16]} />
          <meshBasicMaterial color="#ffdca0" transparent opacity={0.22} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Snap-slot rendered world items (open laptop with glowing screen or steaming coffee cup)
 * plus a subtle placement indicator when player is carrying a compatible item nearby.
 */
function SnapSlotItemMesh({ slot }: { slot: SnapSlotData }) {
  const slotState = useGameStore((s) => s.snapSlotStates[slot.slotId]);
  const heldItem = useGameStore((s) => s.heldItem);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const activeInteraction = useGameStore((s) => s.activeInteraction);

  const preset = getLightingPreset(lightingMode);
  const currentItem = slotState?.currentItem ?? null;
  const isTargetedForPlace =
    heldItem !== null &&
    (activeInteraction?.type === 'PlaceLaptop' || activeInteraction?.type === 'PlaceCoffee') &&
    activeInteraction.targetId === slot.slotId;

  const laptopBodyMat = useMemo(() => getSharedMat(OFFICE_PALETTE.laptopBody, 0.34, 0.6), []);
  const cupMat = useMemo(() => getSharedMat('#f7f3eb', 0.45, 0.05), []);
  const coffeeMat = useMemo(() => getSharedMat('#4a2c18', 0.3, 0.05), []);
  const sleeveMat = useMemo(() => getSharedMat('#c87941', 0.78, 0.02), []);

  return (
    <group
      position={[slot.position.x, slot.position.y, slot.position.z]}
      rotation={[0, slot.rotationY, 0]}
    >
      {currentItem === 'laptop' && (
        <group name={`placed-laptop-${slot.slotId}`}>
          {/* Open laptop base */}
          <mesh geometry={UNIT_BOX_GEO} material={laptopBodyMat} position={[0, 0.02, 0]} scale={[0.44, 0.035, 0.31]} castShadow />
          {/* Keyboard accent */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.039, 0.015]} scale={[0.36, 0.008, 0.19]}>
            <meshStandardMaterial color="#1d2229" roughness={0.6} />
          </mesh>
          {/* Open screen lid */}
          <mesh geometry={UNIT_BOX_GEO} material={laptopBodyMat} position={[0, 0.16, -0.14]} scale={[0.44, 0.26, 0.035]} castShadow />
          {/* Glowing open screen */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.16, -0.118]} scale={[0.38, 0.21, 0.015]}>
            <meshStandardMaterial
              color="#66a6e0"
              roughness={0.2}
              emissive={preset.screenEmissiveColor}
              emissiveIntensity={preset.screenActiveIntensity}
            />
          </mesh>
        </group>
      )}

      {currentItem === 'coffee' && (
        <group name={`placed-coffee-${slot.slotId}`}>
          {/* Ceramic/takeaway voxel coffee cup */}
          <mesh geometry={UNIT_BOX_GEO} material={cupMat} position={[0, 0.065, 0]} scale={[0.1, 0.13, 0.1]} castShadow />
          <mesh geometry={UNIT_BOX_GEO} material={sleeveMat} position={[0, 0.06, 0]} scale={[0.106, 0.05, 0.106]} />
          <mesh geometry={UNIT_BOX_GEO} material={coffeeMat} position={[0, 0.128, 0]} scale={[0.082, 0.012, 0.082]} />
          {/* Handle */}
          <mesh geometry={UNIT_BOX_GEO} material={cupMat} position={[0.062, 0.065, 0]} scale={[0.03, 0.065, 0.025]} />
          <VoxelCoffeeSteam baseY={0.145} />
        </group>
      )}

      {/* Subtle snap-slot highlight ring when player can place held item here */}
      {isTargetedForPlace && (
        <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.16, 0.24, 20]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.85} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Active workstation monitor glow overlay for desks where someone is seated (or Overtime mode).
 */
function ActiveWorkstationMonitors() {
  const occupiedChairs = useGameStore((s) => s.occupiedChairs);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const preset = getLightingPreset(lightingMode);

  const activeDeskIds = useMemo(() => {
    const set = new Set<string>();
    for (const chairId of Object.keys(occupiedChairs)) {
      const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === chairId);
      if (chair?.workstationDeskId) {
        set.add(chair.workstationDeskId);
      }
    }
    return set;
  }, [occupiedChairs]);

  const glowingDesks = useMemo(() => {
    return OFFICE_MAP_DATA.desks.filter(
      (d): d is DeskUnit =>
        (d.hasLaptop || Boolean(d.hasMonitor)) &&
        !d.interactiveLaptopSlotId &&
        isMonitorActivelyGlowing(activeDeskIds.has(d.id), lightingMode),
    );
  }, [activeDeskIds, lightingMode]);

  return (
    <group name="active-workstation-glow">
      {glowingDesks.map((desk) => {
        const isActiveWorker = activeDeskIds.has(desk.id);
        const intensity = isActiveWorker
          ? preset.screenActiveIntensity + 0.25
          : preset.screenBaseIntensity;
        const lapX = desk.hasMonitor ? -0.45 : 0;
        const topY = desk.isReception ? 0.74 : 0.75;

        return (
          <group key={desk.id} position={[desk.x, 0, desk.z]} rotation={[0, desk.rotationY, 0]}>
            {desk.isReception ? (
              <mesh geometry={UNIT_BOX_GEO} position={[-0.01, 0.92, -0.25]} scale={[0.04, 0.255, 0.425]}>
                <meshStandardMaterial
                  color="#7cb8f0"
                  emissive="#4da2eb"
                  emissiveIntensity={intensity}
                  roughness={0.2}
                />
              </mesh>
            ) : (
              <>
                {desk.hasLaptop && (
                  <mesh
                    geometry={UNIT_BOX_GEO}
                    position={[lapX, topY + 0.16, 0.08 - 0.114]}
                    scale={[0.385, 0.215, 0.02]}
                  >
                    <meshStandardMaterial
                      color="#7cb8f0"
                      emissive="#4da2eb"
                      emissiveIntensity={intensity}
                      roughness={0.2}
                    />
                  </mesh>
                )}
                {desk.hasMonitor && (
                  <mesh
                    geometry={UNIT_BOX_GEO}
                    position={[0.35, topY + 0.34, -0.145]}
                    scale={[0.665, 0.345, 0.02]}
                  >
                    <meshStandardMaterial
                      color="#7cb8f0"
                      emissive="#4da2eb"
                      emissiveIntensity={intensity}
                      roughness={0.2}
                    />
                  </mesh>
                )}
              </>
            )}
          </group>
        );
      })}
    </group>
  );
}

/**
 * First-Person camera-attached held item viewmodel so held Laptop or Coffee Cup
 * remains clearly visible when the local avatar body is hidden in First-Person mode.
 */
function FirstPersonHeldItemViewmodel() {
  const screen = useGameStore((s) => s.screen);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const heldItem = useGameStore((s) => s.heldItem);
  const { camera } = useThree();

  const viewRef = useRef<THREE.Group>(null);
  const _offset = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const g = viewRef.current;
    if (!g || screen !== 'playing' || cameraMode !== 'firstPerson' || !heldItem) {
      if (g) g.visible = false;
      return;
    }

    g.visible = true;
    const t = clock.getElapsedTime();
    const bobY = Math.sin(t * 2.6) * 0.006;

    // Position in front-right lower quadrant of the active camera
    _offset.set(0.28, -0.24 + bobY, -0.48).applyQuaternion(camera.quaternion);
    g.position.copy(camera.position).add(_offset);
    g.quaternion.copy(camera.quaternion);
  });

  if (screen !== 'playing' || cameraMode !== 'firstPerson' || !heldItem) {
    return null;
  }

  return (
    <group ref={viewRef} name="fp-held-item-viewmodel">
      {heldItem === 'laptop' && (
        <group rotation={[0.22, -0.35, 0.08]}>
          {/* Folded laptop chassis */}
          <mesh geometry={UNIT_BOX_GEO} scale={[0.32, 0.042, 0.22]}>
            <meshStandardMaterial color={OFFICE_PALETTE.laptopBody} roughness={0.35} metalness={0.55} />
          </mesh>
          {/* Metallic accent logo strip */}
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.023, 0]} scale={[0.07, 0.005, 0.05]}>
            <meshStandardMaterial color="#cfd7e0" roughness={0.25} metalness={0.7} />
          </mesh>
        </group>
      )}
      {heldItem === 'coffee' && (
        <group rotation={[0.06, -0.15, 0]}>
          <mesh geometry={UNIT_BOX_GEO} scale={[0.09, 0.125, 0.09]}>
            <meshStandardMaterial color="#f7f3eb" roughness={0.45} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, -0.005, 0]} scale={[0.096, 0.046, 0.096]}>
            <meshStandardMaterial color="#c87941" roughness={0.78} />
          </mesh>
          <mesh geometry={UNIT_BOX_GEO} position={[0, 0.065, 0]} scale={[0.074, 0.01, 0.074]}>
            <meshStandardMaterial color="#4a2c18" roughness={0.3} />
          </mesh>
          <VoxelCoffeeSteam baseY={0.078} />
        </group>
      )}
    </group>
  );
}

/**
 * Subtle pulsing floor highlight beneath the current contextual E-key target.
 */
function ContextualTargetHighlight() {
  const activeInteraction = useGameStore((s) => s.activeInteraction);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (ringRef.current) {
      const s = 1 + Math.sin(clock.getElapsedTime() * 4.2) * 0.06;
      ringRef.current.scale.set(s, s, 1);
    }
  });

  if (
    !activeInteraction ||
    activeInteraction.type === 'StandFromChair' ||
    activeInteraction.worldX === undefined ||
    activeInteraction.worldZ === undefined
  ) {
    return null;
  }

  const ringColor =
    activeInteraction.type === 'SitOnChair'
      ? '#3b82f6'
      : activeInteraction.type === 'PlaceLaptop' || activeInteraction.type === 'PlaceCoffee'
        ? '#10b981'
        : '#f59e0b';

  return (
    <mesh
      ref={ringRef}
      position={[activeInteraction.worldX, 0.045, activeInteraction.worldZ]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <ringGeometry args={[0.36, 0.48, 24]} />
      <meshBasicMaterial color={ringColor} transparent opacity={0.78} depthWrite={false} />
    </mesh>
  );
}

/**
 * Subtle glowing indicator LEDs on the Coffee Machine in A04 (enhanced in Overtime mode).
 */
function CoffeeMachineIndicator() {
  const lightingMode = useGameStore((s) => s.lightingMode);
  const intensity = lightingMode === 'overtime' ? 1.8 : 0.7;

  return (
    <group position={[-10.075, 1.24, -1.32]}>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.08, 0.02, 0.02]} scale={[0.032, 0.032, 0.018]}>
        <meshStandardMaterial color="#34d399" emissive="#10b981" emissiveIntensity={intensity} />
      </mesh>
      <mesh geometry={UNIT_BOX_GEO} position={[-0.02, 0.02, 0.02]} scale={[0.032, 0.032, 0.018]}>
        <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={intensity} />
      </mesh>
    </group>
  );
}

export function InteractiveWorldObjects() {
  const occupiedChairs = useGameStore((s) => s.occupiedChairs);

  return (
    <group name="interactive-world-objects">
      {/* All 25 rendered office chairs with local bounded sit/stand animation */}
      {OFFICE_MAP_DATA.chairs.map((chair, idx) =>
        chair.renderMesh ? (
          <AnimatedChair
            key={chair.id}
            chair={chair}
            isOccupied={Boolean(occupiedChairs[chair.id])}
            index={idx}
          />
        ) : null,
      )}

      {/* Interactive toggleable Desk Lamps */}
      {OFFICE_MAP_DATA.deskLamps.map((lamp) => (
        <InteractiveDeskLamp key={lamp.id} lamp={lamp} />
      ))}

      {/* Generic Snap-to-Slot World Items (Laptop & Coffee Cup) */}
      {OFFICE_MAP_DATA.snapSlots.map((slot) => (
        <SnapSlotItemMesh key={slot.slotId} slot={slot} />
      ))}

      {/* Active workstation screen glow */}
      <ActiveWorkstationMonitors />

      {/* Subtle Coffee Machine LED indicators */}
      <CoffeeMachineIndicator />

      {/* First-Person Held Item Viewmodel */}
      <FirstPersonHeldItemViewmodel />

      {/* Active Contextual Target Ring */}
      <ContextualTargetHighlight />
    </group>
  );
}
