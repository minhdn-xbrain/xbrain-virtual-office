import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CatalogItem } from '../../kernel/types/inventory';
import { getItemPreviewParts } from '../../world/engine/enhancedVoxelAssets';
import { VoxelCharacterRig } from '../../world/scene/VoxelAvatar';
import { VoxelInstancedGroup } from '../../world/scene/VoxelInstancedGroup';
import { FOCUS_RING } from '../hud/hudTheme';
import { AvatarPreviewSvg } from './AvatarPreviewSvg';
import { computeModelFraming } from './catalogPreviewNavigation';

const DEFAULT_CAMERA_POS = new THREE.Vector3(2.3, 1.52, 2.75);
const _resetGoalPos = new THREE.Vector3();
const _resetGoalTarget = new THREE.Vector3();

let cachedSoftwareGl: boolean | null = null;
function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

class StageErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function StudioEnvironment() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    const previousEnv = scene.environment;
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();
    invalidate();
    const rafId = requestAnimationFrame(() => invalidate());

    return () => {
      cancelAnimationFrame(rafId);
      scene.environment = previousEnv;
      envTarget.dispose();
    };
  }, [gl, invalidate, scene]);

  return null;
}

function AvatarStageSubject({ avatarPresetId, item }: { avatarPresetId: string; item: CatalogItem }) {
  const bodyRigRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const style = item.avatarStylePayload;

  return (
    <group scale={0.86} position={[0, 0, 0]}>
      <VoxelCharacterRig
        avatarPresetId={avatarPresetId}
        clothingColorId={style?.clothingColorId ?? 'sky'}
        hasGlasses={style?.unlockGlasses ?? false}
        hasHeadphones={style?.unlockHeadphones ?? false}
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

function TurntablePedestal({ radius }: { radius: number }) {
  const shadowTexture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(62, 50, 38, 0.34)');
      grad.addColorStop(0.58, 'rgba(62, 50, 38, 0.14)');
      grad.addColorStop(1, 'rgba(62, 50, 38, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);

  useEffect(() => {
    return () => {
      shadowTexture?.dispose();
    };
  }, [shadowTexture]);

  return (
    <group position={[0, 0, 0]}>
      {/* Main warm ceramic-stone turntable top */}
      <mesh position={[0, -0.04, 0]}>
        <cylinderGeometry args={[radius, radius * 1.05, 0.08, 28]} />
        <meshStandardMaterial color="#eae2d4" roughness={0.86} metalness={0.03} />
      </mesh>
      {/* Subtle lower bevel step */}
      <mesh position={[0, -0.095, 0]}>
        <cylinderGeometry args={[radius * 1.06, radius * 1.08, 0.035, 28]} />
        <meshStandardMaterial color="#dcd1bf" roughness={0.88} metalness={0.04} />
      </mesh>
      {/* Soft radial contact shadow directly beneath subject */}
      <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius * 0.86, 28]} />
        <meshBasicMaterial
          map={shadowTexture ?? undefined}
          color={shadowTexture ? '#ffffff' : '#cbbca6'}
          transparent
          opacity={shadowTexture ? 0.92 : 0.35}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Native Three.js OrbitControls wired cleanly into R3F without extra runtime bundle boundaries.
 */
function StageOrbitControls({
  targetY,
  autoRotate,
  resetSignal,
  softwareGl,
  itemKey,
  onDraggingChange,
}: {
  targetY: number;
  autoRotate: boolean;
  resetSignal: number;
  softwareGl: boolean;
  itemKey: string;
  onDraggingChange: (dragging: boolean) => void;
}) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const controlsRef = useRef<OrbitControls | null>(null);
  const resettingRef = useRef(false);
  const draggingCbRef = useRef(onDraggingChange);
  draggingCbRef.current = onDraggingChange;

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableDamping = !softwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.65;
    controls.maxDistance = 5.2;
    controls.minPolarAngle = 0.24;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.autoRotateSpeed = 1.6;
    controls.target.set(0, targetY, 0);
    controls.update();
    controlsRef.current = controls;

    const handleStart = () => {
      resettingRef.current = false;
      draggingCbRef.current(true);
    };
    const handleEnd = () => {
      draggingCbRef.current(false);
    };
    const handleChange = () => {
      invalidate();
    };

    controls.addEventListener('start', handleStart);
    controls.addEventListener('end', handleEnd);
    controls.addEventListener('change', handleChange);
    invalidate();

    return () => {
      controls.removeEventListener('start', handleStart);
      controls.removeEventListener('end', handleEnd);
      controls.removeEventListener('change', handleChange);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, invalidate, softwareGl]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.autoRotate = !softwareGl && autoRotate;
    invalidate();
  }, [autoRotate, invalidate, softwareGl]);

  // Reframe target cleanly on item, enhancement, or viewport size change
  useEffect(() => {
    const controls = controlsRef.current;
    if (controls) {
      controls.target.set(0, targetY, 0);
      controls.update();
    }
    invalidate();
    const rafId = requestAnimationFrame(() => invalidate());
    return () => cancelAnimationFrame(rafId);
  }, [itemKey, targetY, size.width, size.height, invalidate]);

  // Reset View back to default Corporate Cozy 3/4 hero angle
  useEffect(() => {
    if (resetSignal === 0) return;
    const controls = controlsRef.current;
    if (softwareGl) {
      camera.position.set(DEFAULT_CAMERA_POS.x, Math.max(1.25, targetY + 0.72), DEFAULT_CAMERA_POS.z);
      if (controls) {
        controls.target.set(0, targetY, 0);
        controls.update();
      }
      invalidate();
      return;
    }
    resettingRef.current = true;
    invalidate();
  }, [resetSignal, softwareGl, camera, targetY, invalidate]);

  useFrame((_state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    if (resettingRef.current) {
      _resetGoalPos.set(DEFAULT_CAMERA_POS.x, Math.max(1.25, targetY + 0.72), DEFAULT_CAMERA_POS.z);
      _resetGoalTarget.set(0, targetY, 0);
      const alpha = 1 - Math.exp(-8 * Math.min(delta, 0.05));
      camera.position.lerp(_resetGoalPos, alpha);
      controls.target.lerp(_resetGoalTarget, alpha);
      controls.update();
      invalidate();
      if (camera.position.distanceTo(_resetGoalPos) < 0.015 && controls.target.distanceTo(_resetGoalTarget) < 0.01) {
        camera.position.copy(_resetGoalPos);
        controls.target.copy(_resetGoalTarget);
        controls.update();
        resettingRef.current = false;
      }
    } else if (!softwareGl) {
      controls.update();
    }
  });

  return null;
}

function StageSceneContent({
  item,
  enhancementLevel,
  avatarPresetId,
  autoRotate,
  resetSignal,
  softwareGl,
  onDraggingChange,
}: {
  item: CatalogItem;
  enhancementLevel: number;
  avatarPresetId: string;
  autoRotate: boolean;
  resetSignal: number;
  softwareGl: boolean;
  onDraggingChange: (dragging: boolean) => void;
}) {
  const isAvatarItem = Boolean(item.avatarStylePayload);

  const voxelModel = useMemo(() => {
    if (isAvatarItem) {
      return {
        body: [] as ReturnType<typeof getItemPreviewParts>['body'],
        effects: [] as ReturnType<typeof getItemPreviewParts>['effects'],
        framing: {
          centerX: 0,
          centerY: 0.76,
          centerZ: 0,
          minY: 0,
          width: 0.65,
          height: 1.5,
          depth: 0.5,
          maxExtent: 1.55,
          fitScale: 1,
          pedestalRadius: 0.78,
          targetY: 0.76,
        },
      };
    }
    const parts = getItemPreviewParts(item, enhancementLevel);
    const allBoxes = parts.effects.length > 0 ? [...parts.body, ...parts.effects] : parts.body;
    return { ...parts, framing: computeModelFraming(allBoxes) };
  }, [enhancementLevel, isAvatarItem, item]);

  const { framing } = voxelModel;

  return (
    <>
      <color attach="background" args={['#f4efe6']} />
      <StudioEnvironment />
      <hemisphereLight args={['#fff8ee', '#d6c7b2', 1.15]} />
      <directionalLight position={[4.2, 6.8, 4.4]} intensity={1.65} color="#fff6e8" />
      <directionalLight position={[-3.8, 3.2, -3.4]} intensity={0.6} color="#dcebff" />

      <TurntablePedestal radius={framing.pedestalRadius} />

      {isAvatarItem ? (
        <AvatarStageSubject avatarPresetId={avatarPresetId} item={item} />
      ) : (
        <group scale={framing.fitScale}>
          <group position={[-framing.centerX, -framing.minY, -framing.centerZ]}>
            <VoxelInstancedGroup
              boxes={voxelModel.body}
              primitive="bevel"
              castShadow={false}
              receiveShadow={false}
              cull={false}
            />
            {voxelModel.effects.length > 0 && (
              <VoxelInstancedGroup
                boxes={voxelModel.effects}
                primitive="chamfer"
                emissive="#b9a6ff"
                emissiveIntensity={0.28}
                castShadow={false}
                cull={false}
              />
            )}
          </group>
        </group>
      )}

      <StageOrbitControls
        targetY={framing.targetY}
        autoRotate={autoRotate}
        resetSignal={resetSignal}
        softwareGl={softwareGl}
        itemKey={`${item.id}:${enhancementLevel}`}
        onDraggingChange={onDraggingChange}
      />
    </>
  );
}

export interface VoxelPreviewStageProps {
  item: CatalogItem | null;
  enhancementLevel?: number;
  avatarPresetId: string;
  currentIndex?: number;
  totalCount?: number;
  onPrev?: () => void;
  onNext?: () => void;
  stageHeightClass?: string;
}

/**
 * Single persistent shared WebGL <Canvas> 3D turntable stage for Shop & Inventory.
 * Never destroys/recreates the WebGL context when switching items.
 */
export function VoxelPreviewStage({
  item,
  enhancementLevel = 0,
  avatarPresetId,
  currentIndex,
  totalCount,
  onPrev,
  onNext,
  stageHeightClass = 'h-44 sm:h-56 lg:h-[300px]',
}: VoxelPreviewStageProps) {
  const [mounted, setMounted] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const softwareGl = useMemo(() => (mounted ? detectSoftwareWebGL() : true), [mounted]);
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!canvasEl) return;
    const handleLost = (event: Event) => {
      event.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };
    canvasEl.addEventListener('webglcontextlost', handleLost);
    canvasEl.addEventListener('webglcontextrestored', handleRestored);
    return () => {
      canvasEl.removeEventListener('webglcontextlost', handleLost);
      canvasEl.removeEventListener('webglcontextrestored', handleRestored);
    };
  }, [canvasEl]);

  const handleResetView = useCallback(() => {
    setAutoRotate(true);
    setResetSignal((count) => count + 1);
  }, []);

  const canCycle = Boolean(onPrev && onNext && totalCount && totalCount > 1);
  const activeAutoRotate = autoRotate && !dragging;

  const fallbackVisual = (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-office-preview p-4 text-center">
      {item?.avatarStylePayload ? (
        <AvatarPreviewSvg
          presetId={avatarPresetId}
          clothingColorId={item.avatarStylePayload.clothingColorId ?? 'sky'}
          hasGlasses={item.avatarStylePayload.unlockGlasses}
          hasHeadphones={item.avatarStylePayload.unlockHeadphones}
          size={128}
        />
      ) : (
        <p role="status" className="text-xs font-medium text-slate-600">
          {item ? `Đang chuẩn bị xem trước 3D cho ${item.nameVi}…` : 'Chọn một vật phẩm để xem trước 3D.'}
        </p>
      )}
    </div>
  );

  return (
    <div
      data-testid="voxel-preview-stage"
      data-preview-item-id={item?.id ?? ''}
      data-preview-enhancement={enhancementLevel}
      data-stage-ready={canvasEl ? 'true' : 'false'}
      className={`relative w-full shrink-0 overflow-hidden rounded-xl border border-office-border bg-office-preview ${stageHeightClass}`}
    >
      {item && mounted && !contextLost ? (
        <StageErrorBoundary fallback={fallbackVisual}>
          <div className="h-full w-full" role="img" aria-label={`Mô hình 3D ${item.nameVi}`}>
            <Canvas
              fallback={fallbackVisual}
              frameloop={!softwareGl && activeAutoRotate ? 'always' : 'demand'}
              dpr={softwareGl ? 1 : [1, 1.5]}
              gl={{
                antialias: !softwareGl,
                powerPreference: 'high-performance',
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.06,
              }}
              camera={{ position: [2.3, 1.52, 2.75], fov: 34, near: 0.1, far: 40 }}
              onCreated={({ gl, invalidate }) => {
                gl.outputColorSpace = THREE.SRGBColorSpace;
                setCanvasEl(gl.domElement);
                invalidate();
                requestAnimationFrame(() => invalidate());
              }}
            >
              <StageSceneContent
                item={item}
                enhancementLevel={enhancementLevel}
                avatarPresetId={avatarPresetId}
                autoRotate={activeAutoRotate}
                resetSignal={resetSignal}
                softwareGl={softwareGl}
                onDraggingChange={setDragging}
              />
            </Canvas>
          </div>
        </StageErrorBoundary>
      ) : (
        fallbackVisual
      )}

      {/* Top-Left: Quick-Switch Prev/Next & Counter */}
      {canCycle && (
        <div className="pointer-events-auto absolute top-2.5 left-2.5 z-10 flex items-center gap-1 rounded-lg border border-[#dfd5c5] bg-[#fbfaf7]/95 p-0.5 shadow-xs">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Vật phẩm trước"
            data-testid="preview-prev-btn"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-[#efe8dc] hover:text-slate-950 ${FOCUS_RING}`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="px-1.5 font-mono-num text-[11px] font-semibold text-slate-700" data-testid="preview-counter">
            {(currentIndex ?? 0) + 1} / {totalCount}
          </span>
          <button
            type="button"
            onClick={onNext}
            aria-label="Vật phẩm tiếp theo"
            data-testid="preview-next-btn"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-[#efe8dc] hover:text-slate-950 ${FOCUS_RING}`}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Top-Right: Auto-Rotate Toggle + Reset View */}
      {item && (
        <div className="pointer-events-auto absolute top-2.5 right-2.5 z-10 flex items-center gap-1">
          <button
            type="button"
            aria-pressed={autoRotate}
            aria-label={autoRotate ? 'Tạm dừng tự xoay' : 'Bật tự xoay'}
            title={autoRotate ? 'Tạm dừng tự xoay' : 'Bật tự xoay'}
            data-testid="preview-autorotate-btn"
            onClick={() => setAutoRotate((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border border-[#dfd5c5] bg-[#fbfaf7]/95 px-2 text-[11px] font-semibold text-slate-700 shadow-xs transition-colors hover:bg-[#efe8dc] hover:text-slate-950 ${FOCUS_RING}`}
          >
            {autoRotate ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{autoRotate ? 'Xoay' : 'Dừng'}</span>
          </button>
          <button
            type="button"
            aria-label="Đặt lại góc nhìn"
            title="Đặt lại góc nhìn"
            data-testid="preview-reset-view-btn"
            onClick={handleResetView}
            className={`inline-flex h-8 items-center gap-1 rounded-lg border border-[#dfd5c5] bg-[#fbfaf7]/95 px-2 text-[11px] font-semibold text-slate-700 shadow-xs transition-colors hover:bg-[#efe8dc] hover:text-slate-950 ${FOCUS_RING}`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Đặt lại</span>
          </button>
        </div>
      )}

      {/* Bottom-Left: Subtle Inspection Hint */}
      {item && (
        <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 rounded-md bg-[#fbfaf7]/85 px-2 py-0.5 text-[10px] font-medium text-slate-600">
          Kéo để xoay · Cuộn để thu phóng
        </div>
      )}
    </div>
  );
}

export default VoxelPreviewStage;
