import { getSharedBasicMaterial, getSharedStandardMaterial, UNIT_CIRCLE_GEO } from './voxelMaterials';
import { formatOfficeClock } from '../engine/officeClockDisplay';
import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, SRGBColorSpace, type Group, type Mesh } from 'three';
import type { ItemBehaviorState } from '../../kernel/types/itemBehavior';
import type { VoxelBaseModelId, VoxelModelPalette } from '../../kernel/types/voxel';
import { worldBindings } from '../store/worldBindings';
import { useWorldProjection } from '../store/useWorldProjection';
import { audioManager } from '../engine/audioManager';
import { getPlacedItemTargets } from '../engine/interaction/placedItemTargets';
import { SoftVoxelMesh } from './SoftVoxelMesh';

const noState: ItemBehaviorState = {};
const frameScenes = {
  'Hoàng hôn': ['#f7ad67', '#ffe191', '#985365'],
  'Núi xanh': ['#aed3e7', '#eef9ff', '#49806d'],
  'Văn phòng': ['#e5d8c4', '#f4c56d', '#4b657e'],
} as const;
function ClockDisplay({ color }: { color: string }) {
  const screen = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 112;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return { texture, context: canvas.getContext('2d') };
  }, []);
  const minute = useRef<number | null>(null);
  useEffect(() => () => screen.texture.dispose(), [screen]);
  useFrame(() => {
    const { now, timeZone } = worldBindings.officeTime();
    const currentMinute = Math.floor(now / 60_000);
    if (minute.current === currentMinute || !screen.context) return;
    minute.current = currentMinute;
    const context = screen.context;
    context.fillStyle = '#14292e';
    context.fillRect(0, 0, 256, 112);
    context.font = 'bold 74px monospace';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(formatOfficeClock(now, timeZone), 128, 59);
    screen.texture.needsUpdate = true;
  });
  return (
    <mesh position={[0, 0.066, 0.057]}>
      <planeGeometry args={[0.184, 0.076]} />
      <meshBasicMaterial map={screen.texture} />
    </mesh>
  );
}

function FanBlades({ active, color }: { active: boolean; color: string }) {
  const blades = useRef<Group>(null);
  const bladeMat = useMemo(() => getSharedStandardMaterial(color, 0.45, 0.18), [color]);
  const hubMat = useMemo(() => getSharedStandardMaterial('#2f3540', 0.4, 0.55), []);
  useFrame((_state, delta) => {
    if (active && blades.current) blades.current.rotation.z += Math.min(delta, 0.06) * 15;
  });
  return (
    <group ref={blades} position={[0, 0.19, 0.023]}>
      <SoftVoxelMesh primitive="chamfer" scale={[0.028, 0.028, 0.016]} material={hubMat} />
      {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((angle) => (
        <group key={angle} rotation-z={angle}>
          <SoftVoxelMesh primitive="chamfer" position={[0, 0.038, 0]} scale={[0.028, 0.06, 0.01]} material={bladeMat} />
          <SoftVoxelMesh
            primitive="box"
            position={[0.008, 0.056, 0.002]}
            scale={[0.018, 0.024, 0.008]}
            material={bladeMat}
          />
        </group>
      ))}
    </group>
  );
}

function AquariumLife({ active, color, fed }: { active: boolean; color: string; fed: number }) {
  const fish = useRef<Group>(null);
  const bubbleA = useRef<Mesh>(null);
  const bubbleB = useRef<Mesh>(null);
  const phase = useRef(0);
  const priorFeed = useRef(fed);
  const fishBodyMat = useMemo(() => getSharedStandardMaterial(active ? '#f5a956' : '#b98d67', 0.45, 0.08), [active]);
  const fishFinMat = useMemo(() => getSharedStandardMaterial('#df7138', 0.5, 0.06), []);
  const fishBellyMat = useMemo(() => getSharedStandardMaterial('#fff1d6', 0.55, 0.05), []);
  const fishEyeMat = useMemo(() => getSharedStandardMaterial('#1d222a', 0.25, 0.1), []);
  useFrame((_state, delta) => {
    if (!active || !fish.current) return;
    if (priorFeed.current !== fed) {
      phase.current += Math.PI / 2;
      priorFeed.current = fed;
    }
    phase.current += delta;
    const time = phase.current;
    fish.current.position.set(
      Math.sin(time * 1.7) * 0.072,
      0.134 + Math.sin(time * 2.7) * 0.024,
      Math.cos(time * 1.1) * 0.028,
    );
    fish.current.rotation.y = Math.cos(time * 1.7) > 0 ? 0 : Math.PI;
    if (bubbleA.current) bubbleA.current.position.y = 0.072 + (time % 1.2) * 0.108;
    if (bubbleB.current) bubbleB.current.position.y = 0.072 + ((time + 0.6) % 1.2) * 0.108;
  });
  return (
    <>
      <group ref={fish} position={[0, 0.135, 0]}>
        {/* Sculpted voxel goldfish body + cream belly + dorsal fin + forked tail + twin eyes */}
        <SoftVoxelMesh primitive="bevel" position={[0, 0, 0]} scale={[0.048, 0.028, 0.024]} material={fishBodyMat} />
        <SoftVoxelMesh
          primitive="box"
          position={[0.004, -0.01, 0]}
          scale={[0.032, 0.012, 0.02]}
          material={fishBellyMat}
        />
        <SoftVoxelMesh
          primitive="chamfer"
          position={[-0.002, 0.018, 0]}
          scale={[0.024, 0.012, 0.008]}
          material={fishFinMat}
        />
        <SoftVoxelMesh
          primitive="chamfer"
          position={[-0.028, 0.006, 0]}
          scale={[0.016, 0.014, 0.008]}
          material={fishFinMat}
        />
        <SoftVoxelMesh
          primitive="chamfer"
          position={[-0.028, -0.006, 0]}
          scale={[0.016, 0.014, 0.008]}
          material={fishFinMat}
        />
        <SoftVoxelMesh
          primitive="box"
          position={[0.014, 0.004, 0.012]}
          scale={[0.006, 0.006, 0.004]}
          material={fishEyeMat}
        />
        <SoftVoxelMesh
          primitive="box"
          position={[0.014, 0.004, -0.012]}
          scale={[0.006, 0.006, 0.004]}
          material={fishEyeMat}
        />
      </group>
      {/* Crisp voxel water bubbles */}
      <mesh ref={bubbleA} position={[-0.074, 0.09, 0.036]} visible={active}>
        <boxGeometry args={[0.011, 0.011, 0.011]} />
        <meshBasicMaterial color="#c8f1ff" />
      </mesh>
      <mesh ref={bubbleB} position={[-0.052, 0.11, 0.024]} visible={active}>
        <boxGeometry args={[0.008, 0.008, 0.008]} />
        <meshBasicMaterial color="#c8f1ff" />
      </mesh>
      <mesh position={[0, 0.13, 0]}>
        <boxGeometry args={[0.252, 0.154, 0.147]} />
        <meshBasicMaterial color={color} transparent opacity={active ? 0.2 : 0.12} depthWrite={false} />
      </mesh>
    </>
  );
}

export const FunctionalDeskItem = memo(
  function FunctionalDeskItem({
    model,
    state = noState,
    palette,
    scale,
    position,
    yaw,
  }: {
    model: VoxelBaseModelId;
    state?: ItemBehaviorState;
    palette: VoxelModelPalette;
    scale: number;
    position: [number, number, number];
    yaw: number;
  }) {
    let parts;
    switch (model) {
      case 'mini_fan':
        parts = <FanBlades active={state.power === true} color={palette.accent} />;
        break;
      case 'digital_clock':
        parts = <ClockDisplay color={palette.accent} />;
        break;
      case 'aquarium':
        parts = <AquariumLife active={state.swim === true} color={palette.accent} fed={Number(state.feed ?? 0)} />;
        break;
      case 'desk_radio':
        parts = (
          <mesh position={[0.043, 0.104, 0.07]}>
            <planeGeometry args={[0.065, 0.018]} />
            <meshBasicMaterial color={state.audio === true ? '#a1f1a8' : '#335553'} />
          </mesh>
        );
        break;
      case 'photo_frame': {
        const colors = frameScenes[state.scene as keyof typeof frameScenes] ?? frameScenes['Hoàng hôn'];
        parts = (
          <>
            <mesh position={[0, 0.098, 0.026]}>
              <planeGeometry args={[0.096, 0.117]} />
              <meshBasicMaterial color={colors[0]} />
            </mesh>
            <mesh position={[0.022, 0.126, 0.027]}>
              <planeGeometry args={[0.023, 0.023]} />
              <meshBasicMaterial color={colors[1]} />
            </mesh>
            <mesh position={[0, 0.066, 0.027]} rotation-z={0.11}>
              <planeGeometry args={[0.09, 0.039]} />
              <meshBasicMaterial color={colors[2]} />
            </mesh>
          </>
        );
        break;
      }
      case 'living_plant': {
        const stage = Number(state.growth ?? 0);
        parts = stage > 0 && (
          <group scale={[1, stage === 2 ? 1.2 : 1, 1]}>
            {/* Multi-branch woody stem + layered cubic foliage clusters */}
            <SoftVoxelMesh
              primitive="chamfer"
              position={[0, 0.178, 0]}
              scale={[0.02, 0.118, 0.02]}
              material={getSharedStandardMaterial(palette.primary, 0.84, 0.02)}
            />
            <SoftVoxelMesh
              primitive="bevel"
              position={[-0.038, 0.194, 0.016]}
              rotation={[0, 0.25, 0.22]}
              scale={[0.068, 0.024, 0.042]}
              material={getSharedStandardMaterial(palette.accent, 0.84, 0.02)}
            />
            <SoftVoxelMesh
              primitive="bevel"
              position={[0.038, 0.214, -0.012]}
              rotation={[0, -0.22, -0.2]}
              scale={[0.066, 0.024, 0.044]}
              material={getSharedStandardMaterial(palette.primary, 0.84, 0.02)}
            />
            <SoftVoxelMesh
              primitive="bevel"
              position={[0.008, 0.232, 0.032]}
              rotation={[0.2, 0.15, 0]}
              scale={[0.048, 0.022, 0.052]}
              material={getSharedStandardMaterial(palette.accent, 0.84, 0.02)}
            />
            <SoftVoxelMesh
              primitive="bevel"
              position={[-0.014, 0.236, -0.028]}
              rotation={[-0.2, -0.1, 0.1]}
              scale={[0.046, 0.022, 0.048]}
              material={getSharedStandardMaterial(palette.primary, 0.84, 0.02)}
            />
            {stage === 2 && (
              <group position={[0, 0.256, 0]}>
                <SoftVoxelMesh
                  primitive="chamfer"
                  scale={[0.046, 0.02, 0.024]}
                  material={getSharedStandardMaterial('#f29aa8', 0.72, 0.02)}
                />
                <SoftVoxelMesh
                  primitive="chamfer"
                  scale={[0.024, 0.02, 0.046]}
                  material={getSharedStandardMaterial('#f7b5c0', 0.72, 0.02)}
                />
                <SoftVoxelMesh
                  primitive="box"
                  position={[0, 0.012, 0]}
                  scale={[0.018, 0.014, 0.018]}
                  material={getSharedStandardMaterial('#ffe182', 0.65, 0.04)}
                />
              </group>
            )}
          </group>
        );
        break;
      }
      case 'lamp_modern':
      case 'lamp_retro': {
        if (state.power !== true) return null;
        const retro = model === 'lamp_retro';
        parts = (
          <>
            <mesh position={[0, retro ? 0.157 : 0.234, retro ? 0 : 0.085]}>
              <boxGeometry args={[retro ? 0.118 : 0.101, 0.011, retro ? 0.12 : 0.052]} />
              <meshStandardMaterial color={palette.accent} emissive={palette.accent} emissiveIntensity={1.2} />
            </mesh>
            <mesh
              geometry={UNIT_CIRCLE_GEO}
              material={getSharedBasicMaterial(palette.accent, 0.16, true, false)}
              position={[0, 0.006, retro ? 0.035 : 0.085]}
              rotation-x={-Math.PI / 2}
              scale={[0.2, 0.17, 1]}
            />
          </>
        );
        break;
      }
      default:
        return null;
    }
    return (
      <group position={position} rotation-y={yaw} scale={scale}>
        {parts}
      </group>
    );
  },
  (a, b) =>
    a.model === b.model &&
    a.state === b.state &&
    a.scale === b.scale &&
    a.yaw === b.yaw &&
    a.palette.primary === b.palette.primary &&
    a.palette.secondary === b.palette.secondary &&
    a.palette.accent === b.palette.accent &&
    a.position[0] === b.position[0] &&
    a.position[1] === b.position[1] &&
    a.position[2] === b.position[2],
);

export function OfficeRadioPlayback() {
  useEffect(
    () =>
      useWorldProjection.subscribe((snapshot) => {
        const id = audioManager.activeRadioId;
        if (
          id &&
          getPlacedItemTargets(snapshot).find((target) => target.id === id)?.metadata?.placedItem?.instance.behaviors
            .audio !== true
        ) {
          audioManager.stopRadio();
        }
      }),
    [],
  );
  useEffect(() => () => audioManager.stopRadio(), []);
  return null;
}
