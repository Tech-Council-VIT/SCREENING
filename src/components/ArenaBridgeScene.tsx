import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, MeshReflectorMaterial } from '@react-three/drei';
import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  Noise,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import type { Fighter } from '../data/roster';
import type { AftermathBeat, ArenaLightingMode, IdleStyle, MatchPhase, PlayerSide } from '../lib/stageChannel';
import { FighterStage3D, type FighterWorldAnchor } from './FighterStage3D';
import { FinisherVfx3D } from './FinisherVfx3D';
import { SnowFogCanvas } from './SnowFogCanvas';
import {
  applyFresnelRimShader,
  CameraMotionBlur,
  CameraMotionBlurEffect,
  createBridgeDeckTextures,
  createCyberCityFacadeTextures,
  createFlareFlameMaterial,
  createGodRayMaterial,
  createVolumetricMistMaterial,
  createWeatheredSteelTextures,
  seededRandom,
  type FresnelRimUniforms,
} from './bridgeShaders';

export interface ArenaBridgeSceneProps {
  phase: MatchPhase;
  phaseSeq: number;
  aftermathBeat: AftermathBeat;
  p1: Fighter;
  p2: Fighter;
  winner: Fighter | null;
  winnerSide: PlayerSide | null;
  impactTriggered: boolean;
  impactTriggerKey: number;
  lightingMode: ArenaLightingMode;
  idleStyle: IdleStyle;
}

const LAMP_Z_POSITIONS = [2.5, -10, -24, -38, -54] as const;
const MAX_SNOW_COUNT = 650;
const EMBER_COUNT = 160;
const BRIDGE_HALF_WIDTH = 7.6;
const BRIDGE_LENGTH = 124;
const BRIDGE_CENTER_Z = -44;
const STANCHION_Z_COUNT = 32;

const ICY_RIM_DEFAULT = new THREE.Color('#38BDF8');
const ICY_RIM_SOFT = new THREE.Color('#7DD3FC');
const COOL_HEAD_COLOR = new THREE.Color('#cfe4ff');
const SEAM_NEUTRAL = new THREE.Color('#38BDF8');

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(226, 240, 255, 0.72)');
  grad.addColorStop(0.62, 'rgba(165, 198, 230, 0.18)');
  grad.addColorStop(1, 'rgba(165, 198, 230, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArchRibGeometry(zOffset: number, radiusX: number, archHeight: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const segments = 28;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = Math.PI * (1 - t);
    const x = Math.cos(angle) * radiusX;
    const y = Math.sin(angle) * archHeight;
    pts.push(new THREE.Vector3(x, Math.max(-0.5, y), zOffset));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 36, 0.36, 8, false);
}

interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hasUpperTier: boolean;
  hasDuct: boolean;
  hasSpire: boolean;
  hasBeacon: boolean;
  neonColor: string | null;
  neonVertical: boolean;
  neonSide: -1 | 1;
}

interface FlareStackSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  offset: number;
  hasPipe: boolean;
}

function BridgeTrussArch({
  zCenter,
  archHeight = 9.0,
  depthSpacing = 2.8,
  steelMaterial,
  darkBeamMaterial,
}: {
  zCenter: number;
  archHeight?: number;
  depthSpacing?: number;
  steelMaterial: THREE.MeshStandardMaterial;
  darkBeamMaterial: THREE.MeshStandardMaterial;
}) {
  const radiusX = BRIDGE_HALF_WIDTH + 0.58;

  const { frontGeo, backGeo, struts } = useMemo(() => {
    const fGeo = createArchRibGeometry(-depthSpacing / 2, radiusX, archHeight);
    const bGeo = createArchRibGeometry(depthSpacing / 2, radiusX, archHeight);

    const trussItems: {
      crossPos: [number, number, number];
      diagPos: [number, number, number];
      diagRotX: number;
      diagLen: number;
    }[] = [];

    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = Math.PI * (1 - t);
      const x = Math.cos(angle) * radiusX;
      const y = Math.sin(angle) * archHeight;
      if (y < 0.2) continue;

      trussItems.push({
        crossPos: [x, y, 0],
        diagPos: [x, y, 0],
        diagRotX: 0,
        diagLen: depthSpacing,
      });

      if (i < steps) {
        const tNext = (i + 1) / steps;
        const aNext = Math.PI * (1 - tNext);
        const x2 = Math.cos(aNext) * radiusX;
        const y2 = Math.sin(aNext) * archHeight;
        const mx = (x + x2) / 2;
        const my = (y + y2) / 2;
        const chord = Math.hypot(x2 - x, y2 - y);
        const diagLen = Math.hypot(chord, depthSpacing);
        trussItems.push({
          crossPos: [mx, my, 0],
          diagPos: [mx, my, 0],
          diagRotX: Math.atan2(depthSpacing, chord) * (i % 2 === 0 ? 1 : -1),
          diagLen,
        });
      }
    }

    return { frontGeo: fGeo, backGeo: bGeo, struts: trussItems };
  }, [archHeight, depthSpacing, radiusX]);

  useEffect(() => {
    return () => {
      frontGeo.dispose();
      backGeo.dispose();
    };
  }, [frontGeo, backGeo]);

  const hangers = useMemo(() => {
    const out: { pos: [number, number, number]; len: number }[] = [];
    for (const xFrac of [-0.82, -0.66, -0.52]) {
      const x = xFrac * radiusX;
      const y = Math.sqrt(Math.max(0, 1 - xFrac * xFrac)) * archHeight;
      out.push({ pos: [x, y / 2, 0], len: y });
      out.push({ pos: [-x, y / 2, 0], len: y });
    }
    return out;
  }, [archHeight, radiusX]);

  return (
    <group position={[0, 0, zCenter]}>
      <mesh geometry={frontGeo} material={steelMaterial} />
      <mesh geometry={backGeo} material={steelMaterial} />

      {/* Heavy riveted pier bases anchoring truss into bridge deck */}
      {[-radiusX, radiusX].map((px) => (
        <mesh key={`pier-${px}`} position={[px, 0.72, 0]} material={darkBeamMaterial}>
          <boxGeometry args={[1.45, 1.5, depthSpacing + 1.1]} />
        </mesh>
      ))}

      {/* Overhead cross-girders & X-bracing */}
      {struts.map((s, idx) =>
        s.diagRotX === 0 ? (
          <mesh key={`c-${idx}`} position={s.crossPos} material={steelMaterial}>
            <boxGeometry args={[0.28, 0.28, depthSpacing]} />
          </mesh>
        ) : (
          <mesh
            key={`d-${idx}`}
            position={s.diagPos}
            rotation={[s.diagRotX, 0, 0]}
            material={darkBeamMaterial}
          >
            <boxGeometry args={[0.14, 0.14, s.diagLen]} />
          </mesh>
        ),
      )}

      {/* Cantilever crown box girder */}
      <mesh position={[0, archHeight - 0.12, 0]} material={steelMaterial}>
        <boxGeometry args={[6.2, 0.36, depthSpacing + 0.65]} />
      </mesh>

      {/* Outer tension hangers */}
      {hangers.map((h, i) => (
        <mesh key={`h-${i}`} position={h.pos} material={darkBeamMaterial}>
          <cylinderGeometry args={[0.055, 0.055, h.len, 6]} />
        </mesh>
      ))}
    </group>
  );
}

function BridgeInnerScene({
  phase,
  phaseSeq,
  aftermathBeat,
  p1,
  p2,
  winner,
  winnerSide,
  impactTriggered,
  impactTriggerKey,
  lightingMode,
  idleStyle,
}: ArenaBridgeSceneProps) {
  const { camera } = useThree();

  // Procedural PBR Texture Sets (memoized & disposed on unmount)
  const deckTex = useMemo(() => createBridgeDeckTextures(), []);
  const steelTex = useMemo(() => createWeatheredSteelTextures(), []);
  const cityTex = useMemo(() => createCyberCityFacadeTextures(), []);
  const particleTex = useMemo(() => createSoftParticleTexture(), []);

  // Bridge Deck Geometry with uv1 copied from uv for baked AO support in Three 0.187+
  const deckGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(BRIDGE_HALF_WIDTH * 2, BRIDGE_LENGTH, 1, 1);
    const uv = geo.getAttribute('uv');
    if (uv) geo.setAttribute('uv1', uv.clone());
    return geo;
  }, []);

  // Weathered Steel Materials with custom Fresnel rim-light + frost accumulation shaders
  const { leftSteelMat, rightSteelMat, darkBeamMat, leftRimUniforms, rightRimUniforms, darkRimUniforms } = useMemo(() => {
    const makeSteel = (color: string, hex: string, strength: number, frost: number) => {
      const m = new THREE.MeshStandardMaterial({
        color,
        map: steelTex.colorMap,
        normalMap: steelTex.normalMap,
        normalScale: new THREE.Vector2(1.1, 1.1),
        metalness: 0.85,
        roughness: 0.42,
      });
      const u = applyFresnelRimShader(m, hex, strength, frost);
      return { mat: m, uniforms: u };
    };
    const l = makeSteel('#181B22', '#38BDF8', 1.25, 0.28);
    const r = makeSteel('#181B22', '#38BDF8', 1.25, 0.28);
    const d = makeSteel('#12161e', '#7DD3FC', 0.85, 0.22);
    return {
      leftSteelMat: l.mat,
      rightSteelMat: r.mat,
      darkBeamMat: d.mat,
      leftRimUniforms: l.uniforms as FresnelRimUniforms,
      rightRimUniforms: r.uniforms as FresnelRimUniforms,
      darkRimUniforms: d.uniforms as FresnelRimUniforms,
    };
  }, [steelTex]);

  // Volumetric Mist Materials (10 layered planes with 3D Perlin-fBM GLSL shader)
  const mistConfigs = useMemo(
    () => [
      { x: -3.2, y: 0.65, z: -1.5, w: 20, h: 2.8, seed: 1.1, speed: 0.24, baseOp: 0.22 },
      { x: 3.4, y: 0.72, z: -6.5, w: 22, h: 3.1, seed: 2.7, speed: -0.2, baseOp: 0.24 },
      { x: -1.2, y: 0.9, z: -13, w: 25, h: 3.8, seed: 4.3, speed: 0.18, baseOp: 0.25 },
      { x: 2.6, y: 1.05, z: -21, w: 28, h: 4.2, seed: 5.9, speed: -0.17, baseOp: 0.27 },
      { x: -3.8, y: 1.1, z: -30, w: 32, h: 4.8, seed: 7.4, speed: 0.15, baseOp: 0.28 },
      { x: 1.5, y: 1.35, z: -42, w: 38, h: 5.8, seed: 9.2, speed: -0.14, baseOp: 0.32 },
      { x: -2.0, y: 1.8, z: -55, w: 46, h: 7.2, seed: 11.5, speed: 0.12, baseOp: 0.35 },
      { x: 0.0, y: 0.48, z: 3.2, w: 18, h: 1.9, seed: 13.0, speed: 0.28, baseOp: 0.15 },
      { x: -5.4, y: 1.5, z: -16, w: 16, h: 4.2, seed: 14.7, speed: 0.16, baseOp: 0.2 },
      { x: 5.4, y: 1.5, z: -16, w: 16, h: 4.2, seed: 16.3, speed: -0.16, baseOp: 0.2 },
    ],
    [],
  );
  const mistMats = useMemo(
    () => mistConfigs.map(() => createVolumetricMistMaterial()),
    [mistConfigs],
  );

  // Volumetric God Ray Materials (4 overhead truss floodlight shafts + 2 sweeping searchlights)
  const godRayMats = useMemo(
    () => [
      createGodRayMaterial('#8fd4ff'),
      createGodRayMaterial('#8fd4ff'),
      createGodRayMaterial('#a8d8ff'),
      createGodRayMaterial('#a8d8ff'),
      createGodRayMaterial('#00F0FF'),
      createGodRayMaterial('#c4b5fd'),
    ],
    [],
  );

  // Industrial Flare Stack HDR Fire Materials
  const flareSpecs = useMemo<FlareStackSpec[]>(
    () => [
      { x: -22, y: 24, z: -64, scale: 3.6, offset: 0.4, hasPipe: true },
      { x: 24, y: 28, z: -72, scale: 4.2, offset: 2.1, hasPipe: true },
      { x: -34, y: 19, z: -80, scale: 3.2, offset: 4.8, hasPipe: true },
      { x: -8.3, y: 1.45, z: -16, scale: 1.15, offset: 1.2, hasPipe: false }, // bridge heat vent L
      { x: 8.3, y: 1.45, z: -20, scale: 1.15, offset: 3.7, hasPipe: false }, // bridge heat vent R
    ],
    [],
  );
  const flareMats = useMemo(
    () => flareSpecs.map(() => createFlareFlameMaterial()),
    [flareSpecs],
  );

  useEffect(() => {
    return () => {
      deckTex.colorMap.dispose();
      deckTex.normalMap.dispose();
      deckTex.roughnessMap.dispose();
      deckTex.aoMap.dispose();
      steelTex.colorMap.dispose();
      steelTex.normalMap.dispose();
      cityTex.emissiveMap.dispose();
      cityTex.normalMap.dispose();
      particleTex.dispose();
      deckGeo.dispose();
      leftSteelMat.dispose();
      rightSteelMat.dispose();
      darkBeamMat.dispose();
      mistMats.forEach((m) => m.dispose());
      godRayMats.forEach((m) => m.dispose());
      flareMats.forEach((m) => m.dispose());
    };
  }, [deckTex, steelTex, cityTex, particleTex, deckGeo, leftSteelMat, rightSteelMat, darkBeamMat, mistMats, godRayMats, flareMats]);

  // Passive mouse parallax for SELECT screen
  const mouseRef = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mouseRef.current.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      mouseRef.current.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // State & Animation Refs
  const impactEnergyRef = useRef(0);
  const introProgressRef = useRef(0);
  const prevPhaseRef = useRef<MatchPhase>(phase);
  const prevBeatRef = useRef<AftermathBeat>(aftermathBeat);
  const beatStartTimeRef = useRef<number | null>(null);
  const postKoStartTimeRef = useRef<number | null>(null);
  const cameraRollRef = useRef(0);
  const prevImpactKeyRef = useRef<number>(impactTriggerKey);
  const prevCamPosRef = useRef(new THREE.Vector3(0, 1.75, 7.8));
  const motionBlurRef = useRef<CameraMotionBlurEffect | null>(null);
  const p1AnchorRef = useRef<FighterWorldAnchor>({
    root: new THREE.Vector3(-2.1, 0, 1.6),
    chest: new THREE.Vector3(-2.1, 1.38, 1.6),
    handR: new THREE.Vector3(-1.65, 1.32, 1.75),
    feet: new THREE.Vector3(-2.1, 0.03, 1.6),
  });
  const p2AnchorRef = useRef<FighterWorldAnchor>({
    root: new THREE.Vector3(2.1, 0, 1.6),
    chest: new THREE.Vector3(2.1, 1.38, 1.6),
    handR: new THREE.Vector3(1.65, 1.32, 1.75),
    feet: new THREE.Vector3(2.1, 0.03, 1.6),
  });

  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyDirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const leftRimLightRef = useRef<THREE.PointLight | null>(null);
  const rightRimLightRef = useRef<THREE.PointLight | null>(null);
  const leftMidLightRef = useRef<THREE.PointLight | null>(null);
  const rightMidLightRef = useRef<THREE.PointLight | null>(null);
  const flareLightRef = useRef<THREE.PointLight | null>(null);
  const stackLightRef = useRef<THREE.PointLight | null>(null);
  const leftTrimMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const rightTrimMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const centerSeamMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const lampHeadMatsRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const lampConeMatsRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const beaconMatsRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const searchLightARef = useRef<THREE.Mesh | null>(null);
  const searchLightBRef = useRef<THREE.Mesh | null>(null);
  const mistMeshRefs = useRef<(THREE.Mesh | null)[]>([]);
  const trafficRefs = useRef<(THREE.Mesh | null)[]>([]);

  // Cached colors & vectors (zero allocations inside useFrame)
  const p1TargetColor = useMemo(() => new THREE.Color(), []);
  const p2TargetColor = useMemo(() => new THREE.Color(), []);
  const winnerTargetColor = useMemo(() => new THREE.Color(), []);
  const leftCurrentColor = useMemo(() => new THREE.Color('#38BDF8'), []);
  const rightCurrentColor = useMemo(() => new THREE.Color('#7DD3FC'), []);
  const tempColor = useMemo(() => new THREE.Color(), []);
  const camTargetPos = useMemo(() => new THREE.Vector3(0, 1.75, 7.8), []);
  const lookAtTarget = useMemo(() => new THREE.Vector3(0, 1.24, 0.8), []);
  const desiredLookAt = useMemo(() => new THREE.Vector3(0, 1.24, 0.8), []);
  const dummyObj = useMemo(() => new THREE.Object3D(), []);

  // Instanced Guardrail Stanchions
  const stanchionsRef = useRef<THREE.InstancedMesh | null>(null);
  useEffect(() => {
    const mesh = stanchionsRef.current;
    if (!mesh) return;
    let idx = 0;
    for (let i = 0; i < STANCHION_Z_COUNT; i++) {
      const z = 14 - i * 3.6;
      dummyObj.position.set(-BRIDGE_HALF_WIDTH, 0.72, z);
      dummyObj.rotation.set(0, 0, 0);
      dummyObj.scale.set(1, 1, 1);
      dummyObj.updateMatrix();
      mesh.setMatrixAt(idx++, dummyObj.matrix);
      dummyObj.position.set(BRIDGE_HALF_WIDTH, 0.72, z);
      dummyObj.updateMatrix();
      mesh.setMatrixAt(idx++, dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [dummyObj]);

  // Multi-Tiered Hard-Surface Cyber City Skyline with Neon Signage (#00F0FF, #A855F7, #F59E0B)
  const buildings = useMemo<BuildingSpec[]>(() => {
    const rand = seededRandom(1337);
    const neonPalette = ['#00F0FF', '#A855F7', '#F59E0B'];
    const list: BuildingSpec[] = [];
    for (let i = 0; i < 34; i++) {
      const isLeft = i % 2 === 0;
      const spread = 13 + rand() * 38;
      const x = isLeft ? -spread : spread;
      const z = -60 - rand() * 54;
      const w = 6.2 + rand() * 8.5;
      const h = 18 + rand() * 44;
      const d = 5.5 + rand() * 9.5;
      const hasNeon = i % 3 === 0;
      list.push({
        x,
        z,
        w,
        h,
        d,
        hasUpperTier: rand() > 0.25,
        hasDuct: rand() > 0.35,
        hasSpire: h > 32 && rand() > 0.35,
        hasBeacon: h > 34 && rand() > 0.3,
        neonColor: hasNeon ? neonPalette[i % neonPalette.length] : null,
        neonVertical: i % 2 === 0,
        neonSide: isLeft ? 1 : -1,
      });
    }
    // Deep horizon centerpiece monoliths
    list.push(
      { x: -10, z: -104, w: 10, h: 42, d: 9, hasUpperTier: true, hasDuct: true, hasSpire: true, hasBeacon: true, neonColor: '#00F0FF', neonVertical: true, neonSide: 1 },
      { x: 3, z: -112, w: 13, h: 54, d: 10, hasUpperTier: true, hasDuct: true, hasSpire: true, hasBeacon: true, neonColor: '#A855F7', neonVertical: false, neonSide: -1 },
      { x: 16, z: -100, w: 9, h: 36, d: 9, hasUpperTier: true, hasDuct: false, hasSpire: true, hasBeacon: true, neonColor: '#F59E0B', neonVertical: true, neonSide: -1 },
    );
    return list;
  }, []);

  // Small, soft, round snowflakes strictly behind the fighters (z ∈ [-48, -0.8]) — zero near-camera clipping!
  const snowPointsRef = useRef<THREE.Points | null>(null);
  const { snowGeo, snowSpeeds, snowPhases, snowBurst } = useMemo(() => {
    const rand = seededRandom(9001);
    const pos = new Float32Array(MAX_SNOW_COUNT * 3);
    const speeds = new Float32Array(MAX_SNOW_COUNT);
    const phases = new Float32Array(MAX_SNOW_COUNT);
    const burst = new Float32Array(MAX_SNOW_COUNT * 3);
    for (let i = 0; i < MAX_SNOW_COUNT; i++) {
      const i3 = i * 3;
      const x = (rand() - 0.5) * 28;
      const y = rand() * 13;
      // Strict Z buffer behind fighters (fighters sit at z = 1.6, camera >= 5.1)
      const z = -0.8 - rand() * 47.2;
      pos[i3] = x;
      pos[i3 + 1] = y;
      pos[i3 + 2] = z;
      speeds[i] = 0.55 + rand() * 0.7;
      phases[i] = rand() * Math.PI * 2;
      const len = Math.max(0.5, Math.hypot(x, y - 2, z + 2));
      burst[i3] = x / len;
      burst[i3 + 1] = (y - 2) / len;
      burst[i3 + 2] = -Math.abs(z + 2) / len;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { snowGeo: geo, snowSpeeds: speeds, snowPhases: phases, snowBurst: burst };
  }, []);
  useEffect(() => () => snowGeo.dispose(), [snowGeo]);

  // Rising Micro-Embers around Industrial Flare Stacks & Bridge Heat Vents
  const emberRef = useRef<THREE.Points | null>(null);
  const { emberGeo, emberSpeeds, emberOrigins } = useMemo(() => {
    const rand = seededRandom(4409);
    const pos = new Float32Array(EMBER_COUNT * 3);
    const orig = new Float32Array(EMBER_COUNT * 3);
    const speeds = new Float32Array(EMBER_COUNT);
    for (let i = 0; i < EMBER_COUNT; i++) {
      const st = flareSpecs[i % flareSpecs.length];
      const i3 = i * 3;
      const ox = st.x + (rand() - 0.5) * 1.4 * st.scale;
      const oy = st.y + rand() * 2.5;
      const oz = st.z + (rand() - 0.5) * 1.4 * st.scale;
      orig[i3] = ox; orig[i3 + 1] = oy; orig[i3 + 2] = oz;
      pos[i3] = ox; pos[i3 + 1] = oy + rand() * 8; pos[i3 + 2] = oz;
      speeds[i] = 1.6 + rand() * 3.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { emberGeo: geo, emberSpeeds: speeds, emberOrigins: orig };
  }, [flareSpecs]);
  useEffect(() => () => emberGeo.dispose(), [emberGeo]);

  // Distant Sky Traffic Light Streaks
  const trafficData = useMemo(() => {
    const rand = seededRandom(5512);
    return Array.from({ length: 12 }, (_, i) => ({
      y: 11 + rand() * 26,
      z: -56 - rand() * 42,
      xStart: -52 - rand() * 14,
      speed: (9 + rand() * 14) * (i % 2 === 0 ? 1 : -1),
      len: 2.6 + rand() * 4.2,
      color: i % 3 === 0 ? '#00F0FF' : i % 3 === 1 ? '#F59E0B' : '#A855F7',
      offset: rand() * 100,
    }));
  }, []);

  // Main 60 FPS Loop
  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    if (prevPhaseRef.current !== phase) {
      if (phase === 'INTRO') introProgressRef.current = 0;
      if (phase !== 'FINISHER' && phase !== 'VICTORY') postKoStartTimeRef.current = null;
      prevPhaseRef.current = phase;
    }
    if (prevBeatRef.current !== aftermathBeat) {
      prevBeatRef.current = aftermathBeat;
      beatStartTimeRef.current = t;
      if (aftermathBeat === 'IMPACT_KO') {
        postKoStartTimeRef.current = t;
      }
    }
    if (beatStartTimeRef.current === null) beatStartTimeRef.current = t;
    const beatSec = Math.max(0, t - beatStartTimeRef.current);

    if (prevImpactKeyRef.current !== impactTriggerKey && impactTriggered) {
      prevImpactKeyRef.current = impactTriggerKey;
      impactEnergyRef.current = 1.0;
    }
    impactEnergyRef.current = Math.max(0, impactEnergyRef.current - delta * 1.4);
    const impact = impactEnergyRef.current;

    // Subtle light dimming & winner accent wash during Beat 3 Finisher Announce & Charge
    const isDimmedBeat =
      phase === 'FINISHER' &&
      (aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER' || aftermathBeat === 'BEAT_3_FINISHER_KO');
    const dimTarget = isDimmedBeat ? 0.62 : 1.0;
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = THREE.MathUtils.lerp(
        ambientLightRef.current.intensity,
        2.0 * dimTarget,
        Math.min(1, delta * 4.5),
      );
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        hemiLightRef.current.intensity,
        1.15 * dimTarget,
        Math.min(1, delta * 4.5),
      );
    }
    if (keyDirLightRef.current) {
      keyDirLightRef.current.intensity = THREE.MathUtils.lerp(
        keyDirLightRef.current.intensity,
        2.15 * dimTarget,
        Math.min(1, delta * 4.5),
      );
    }

    const accentScale =
      lightingMode === 'minimal' ? 0.36 : lightingMode === 'stormy' ? 1.2 : 0.94;

    // Smoothly lerp Fresnel rim-light tints between icy cyan-blue and P1/P2 accentHex
    p1TargetColor.set(p1.accentHex).lerp(ICY_RIM_DEFAULT, lightingMode === 'minimal' ? 0.72 : 0.38);
    p2TargetColor.set(p2.accentHex).lerp(ICY_RIM_SOFT, lightingMode === 'minimal' ? 0.72 : 0.38);
    const lerpSpeed = Math.min(1, delta * 3.2);
    leftCurrentColor.lerp(p1TargetColor, lerpSpeed);
    rightCurrentColor.lerp(p2TargetColor, lerpSpeed);

    // Update custom Fresnel shader uniforms with zero recompilation
    leftRimUniforms.uRimColor.value.copy(leftCurrentColor);
    leftRimUniforms.uRimStrength.value = (1.15 + impact * 0.85) * accentScale;
    rightRimUniforms.uRimColor.value.copy(rightCurrentColor);
    rightRimUniforms.uRimStrength.value = (1.15 + impact * 0.85) * accentScale;
    darkRimUniforms.uRimColor.value.copy(ICY_RIM_SOFT);
    darkRimUniforms.uRimStrength.value = (0.72 + impact * 0.45) * accentScale;

    // Streetlamp flicker & dynamic pool lights
    const impactFlicker = impact > 0.45 ? (Math.sin(t * 95) > 0.15 ? 0.35 : 1.5) : 1;
    const lampFlickerA = Math.sin(t * 17.3) > 0.92 && Math.sin(t * 3.1) > 0.2 ? 0.5 : 1;
    const lampFlickerB = Math.sin(t * 23.7 + 2.1) > 0.94 ? 0.6 : 1;

    if (leftRimLightRef.current) {
      leftRimLightRef.current.color.copy(leftCurrentColor);
      leftRimLightRef.current.intensity = 18 * accentScale * lampFlickerA * impactFlicker;
    }
    if (rightRimLightRef.current) {
      rightRimLightRef.current.color.copy(rightCurrentColor);
      rightRimLightRef.current.intensity = 18 * accentScale * lampFlickerB * impactFlicker;
    }
    if (leftMidLightRef.current) {
      leftMidLightRef.current.color.copy(leftCurrentColor);
      leftMidLightRef.current.intensity = 13 * accentScale;
    }
    if (rightMidLightRef.current) {
      rightMidLightRef.current.color.copy(rightCurrentColor);
      rightMidLightRef.current.intensity = 13 * accentScale;
    }

    // Winner bridge light flare on impact
    if (flareLightRef.current) {
      if (winner && (phase === 'FINISHER' || phase === 'VICTORY')) {
        winnerTargetColor.set(winner.accentHex);
        flareLightRef.current.color.copy(winnerTargetColor);
        const flareTarget =
          impact > 0.02
            ? 28 + impact * 110
            : aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER'
              ? 36
              : aftermathBeat === 'BEAT_2_WINNER_ATTACK'
                ? 24
                : phase === 'VICTORY'
                  ? 18 + Math.sin(t * 1.8) * 4
                  : 10;
        flareLightRef.current.intensity = THREE.MathUtils.lerp(
          flareLightRef.current.intensity,
          flareTarget * (lightingMode === 'minimal' ? 0.5 : 1),
          Math.min(1, delta * 9),
        );
        flareLightRef.current.position.x = winnerSide === 'P1' ? -2.8 : winnerSide === 'P2' ? 2.8 : 0;
      } else {
        flareLightRef.current.intensity = THREE.MathUtils.lerp(
          flareLightRef.current.intensity,
          0,
          Math.min(1, delta * 5),
        );
      }
    }

    if (stackLightRef.current) {
      stackLightRef.current.intensity = 16 + Math.sin(t * 21.5) * 4 + Math.cos(t * 9.3) * 3;
    }

    if (leftTrimMatRef.current) {
      leftTrimMatRef.current.emissive.copy(leftCurrentColor);
      leftTrimMatRef.current.emissiveIntensity = (1.35 + impact * 1.8) * accentScale;
    }
    if (rightTrimMatRef.current) {
      rightTrimMatRef.current.emissive.copy(rightCurrentColor);
      rightTrimMatRef.current.emissiveIntensity = (1.35 + impact * 1.8) * accentScale;
    }
    if (centerSeamMatRef.current) {
      if (winner && (impactTriggered || phase === 'VICTORY')) {
        tempColor.set(winner.accentHex);
        centerSeamMatRef.current.emissive.lerp(tempColor, lerpSpeed);
        centerSeamMatRef.current.emissiveIntensity = 0.85 + impact * 1.4;
      } else {
        centerSeamMatRef.current.emissive.lerp(SEAM_NEUTRAL, lerpSpeed);
        centerSeamMatRef.current.emissiveIntensity = 0.42 + Math.sin(t * 1.6) * 0.08;
      }
    }

    lampHeadMatsRef.current.forEach((mat, idx) => {
      if (!mat) return;
      const isLeft = idx % 2 === 0;
      const fl = idx === 2 ? lampFlickerA : idx === 5 ? lampFlickerB : 1;
      const sideCol = isLeft ? leftCurrentColor : rightCurrentColor;
      mat.color.copy(COOL_HEAD_COLOR).lerp(sideCol, 0.32 * accentScale).multiplyScalar(1.85);
      const cone = lampConeMatsRef.current[idx];
      if (cone) {
        cone.color.copy(sideCol).lerp(COOL_HEAD_COLOR, 0.45);
        cone.opacity = 0.055 * fl * impactFlicker * (lightingMode === 'minimal' ? 0.6 : 1);
      }
    });

    beaconMatsRef.current.forEach((mat, i) => {
      if (!mat) return;
      mat.opacity = Math.sin(t * 2.2 + i * 1.7) > 0.66 ? 1.0 : 0.12;
    });

    // ---- Animated Volumetric Mist, God Rays & HDR Fire Stacks ----
    mistMats.forEach((m, i) => {
      const cfg = mistConfigs[i];
      m.uniforms.uTime.value = t;
      m.uniforms.uSeed.value = cfg.seed;
      m.uniforms.uDensity.value =
        cfg.baseOp * (lightingMode === 'stormy' ? 1.38 : lightingMode === 'minimal' ? 0.6 : 1.0);
      m.uniforms.uTintA.value.lerp(i % 2 === 0 ? leftCurrentColor : rightCurrentColor, 0.04);
    });
    mistMeshRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const cfg = mistConfigs[i];
      mesh.position.x = cfg.x + Math.sin(t * cfg.speed + i * 1.3) * 3.6;
    });

    godRayMats.forEach((m, i) => {
      m.uniforms.uTime.value = t;
      m.uniforms.uOpacity.value =
        (i >= 4 ? 0.068 : 0.088) * (lightingMode === 'minimal' ? 0.45 : lightingMode === 'stormy' ? 1.2 : 1.0);
    });
    if (searchLightARef.current) {
      searchLightARef.current.rotation.z = -0.35 + Math.sin(t * 0.24) * 0.28;
    }
    if (searchLightBRef.current) {
      searchLightBRef.current.rotation.z = 0.35 + Math.cos(t * 0.21) * 0.28;
    }

    flareMats.forEach((m, i) => {
      m.uniforms.uTime.value = t;
      m.uniforms.uOffset.value = flareSpecs[i].offset;
    });

    // Rising industrial micro-embers
    if (emberRef.current) {
      const attr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const i3 = i * 3;
        arr[i3] += (Math.sin(t * 2.5 + i) * 0.65 - 0.85) * delta;
        arr[i3 + 1] += emberSpeeds[i] * delta;
        arr[i3 + 2] += Math.cos(t * 1.8 + i) * 0.3 * delta;
        if (arr[i3 + 1] > emberOrigins[i3 + 1] + 10.5) {
          arr[i3] = emberOrigins[i3];
          arr[i3 + 1] = emberOrigins[i3 + 1];
          arr[i3 + 2] = emberOrigins[i3 + 2];
        }
      }
      attr.needsUpdate = true;
    }

    // ---- State-Driven Multi-Stage Camera Choreography ----
    let targetRoll = 0;
    let camLerpSpeed = 3.0;
    if (phase === 'SELECT') {
      const mx = mouseRef.current.x * 0.44;
      const my = mouseRef.current.y * 0.14;
      camTargetPos.set(
        Math.sin(t * 0.22) * 0.38 + mx,
        1.75 + Math.cos(t * 0.18) * 0.08 - my,
        7.8 + Math.sin(t * 0.16) * 0.24,
      );
      desiredLookAt.set(mx * 0.24, 1.24 - my * 0.1, 0.8);
    } else if (phase === 'INTRO') {
      introProgressRef.current = Math.min(1, introProgressRef.current + delta * 0.62);
      const eased = 1 - Math.pow(1 - introProgressRef.current, 3);
      camTargetPos.set(
        0,
        THREE.MathUtils.lerp(2.05, 1.45, eased),
        THREE.MathUtils.lerp(10.6, 6.2, eased),
      );
      desiredLookAt.set(0, THREE.MathUtils.lerp(1.45, 1.28, eased), 1.2);
    } else if (phase === 'FIGHT') {
      camTargetPos.set(0, 1.62, 7.5);
      desiredLookAt.set(0, 1.28, 0.8);
      camLerpSpeed = 4.5;
    } else if (phase === 'FINISHER') {
      const winnerBias = winnerSide === 'P1' ? -1 : winnerSide === 'P2' ? 1 : 0;
      const loserBias = -winnerBias;

      if (aftermathBeat === 'BEAT_1_ANNOUNCE_LOSER') {
        camTargetPos.set(loserBias * 1.35, 1.42, 5.5);
        desiredLookAt.set(loserBias * 1.45, 1.38, 1.55);
        targetRoll = loserBias * 0.025;
        camLerpSpeed = 3.8;
      } else if (aftermathBeat === 'BEAT_1_LOSER_ATTACK') {
        if (beatSec < 0.55) {
          camTargetPos.set(loserBias * 0.65, 1.54, 6.4);
          desiredLookAt.set(loserBias * 0.45, 1.32, 1.5);
        } else {
          camTargetPos.set(winnerBias * 0.55, 1.52, 6.3);
          desiredLookAt.set(winnerBias * 0.35, 1.32, 1.55);
        }
        camLerpSpeed = 5.4;
      } else if (aftermathBeat === 'BEAT_2_ANNOUNCE_WINNER') {
        camTargetPos.set(winnerBias * 1.35, 1.42, 5.5);
        desiredLookAt.set(winnerBias * 1.45, 1.38, 1.55);
        targetRoll = winnerBias * 0.025;
        camLerpSpeed = 3.8;
      } else if (aftermathBeat === 'BEAT_2_WINNER_ATTACK') {
        if (beatSec < 0.52) {
          camTargetPos.set(winnerBias * 0.55, 1.52, 6.3);
          desiredLookAt.set(winnerBias * 0.3, 1.32, 1.55);
        } else {
          camTargetPos.set(loserBias * 0.35, 1.5, 6.2);
          desiredLookAt.set(loserBias * 0.35, 1.32, 1.55);
        }
        camLerpSpeed = 5.6;
      } else if (aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER') {
        const p = Math.min(1, beatSec / 1.3);
        camTargetPos.set(winnerBias * 1.52, 1.18, THREE.MathUtils.lerp(5.6, 4.45, p));
        desiredLookAt.set(winnerBias * 1.18, 1.45, 1.6);
        targetRoll = winnerBias * 0.06; // ~3.4° Dutch tilt
        camLerpSpeed = 3.4;
      } else if (aftermathBeat === 'BEAT_3_FINISHER_KO') {
        const impactMs = Math.max(800, winner?.impactFrameTime ?? 2200);
        const p = (beatSec * 1000) / impactMs;
        if (p < 0.68) {
          // Low Dutch-tilt (~3.5°) hero angle tracking Winner charge
          camTargetPos.set(winnerBias * 1.32, 1.24, 4.65);
          desiredLookAt.set(winnerBias * 0.72, 1.38, 1.6);
          targetRoll = winnerBias * 0.062;
          camLerpSpeed = 4.2;
        } else {
          // Fast pull-back wide framing showing BOTH beam/slash VFX and Loser taking the hit
          const punchZ = impact > 0 ? -impact * 0.55 : 0;
          camTargetPos.set(winnerBias * 0.15, 1.58, 7.35 + punchZ);
          desiredLookAt.set(0, 1.32, 1.55);
          targetRoll = 0;
          camLerpSpeed = 6.2;
        }
      } else {
        // Post-KO slow dramatic orbit drift over collapsed Loser & standing Winner
        if (postKoStartTimeRef.current === null) postKoStartTimeRef.current = t;
        const postKoSec = Math.max(0, t - postKoStartTimeRef.current);
        const angle = Math.sin(postKoSec * 0.28) * 0.36;
        camTargetPos.set(
          Math.sin(angle) * 2.4 + winnerBias * 0.35,
          1.72,
          6.95 + Math.cos(angle) * 0.35 - impact * 0.45,
        );
        desiredLookAt.set(0, 1.08, 1.55);
        targetRoll = 0;
        camLerpSpeed = impact > 0.2 ? 6.0 : 2.6;
      }
    } else {
      const winnerBias = winnerSide === 'P1' ? -1 : winnerSide === 'P2' ? 1 : 0;
      if (postKoStartTimeRef.current === null) postKoStartTimeRef.current = t;
      const postKoSec = Math.max(0, t - postKoStartTimeRef.current);
      const angle = Math.sin(postKoSec * 0.28) * 0.36;
      camTargetPos.set(
        Math.sin(angle) * 2.4 + winnerBias * 0.35,
        1.72,
        6.95 + Math.cos(angle) * 0.35,
      );
      desiredLookAt.set(0, 1.08, 1.55);
      targetRoll = 0;
      camLerpSpeed = 2.4;
    }

    const camLerp = Math.min(1, delta * camLerpSpeed);
    camera.position.lerp(camTargetPos, camLerp);
    lookAtTarget.lerp(desiredLookAt, camLerp);
    cameraRollRef.current = THREE.MathUtils.lerp(cameraRollRef.current, targetRoll, Math.min(1, delta * 4.2));

    if (impact > 0.01) {
      const shakeAmp = impact * 0.4;
      camera.position.x += (Math.sin(t * 96) + Math.cos(t * 142) * 0.5) * shakeAmp;
      camera.position.y += (Math.cos(t * 112) + Math.sin(t * 165) * 0.45) * shakeAmp * 0.72;
    }
    camera.lookAt(lookAtTarget);
    if (Math.abs(cameraRollRef.current) > 0.0005) {
      camera.rotateZ(cameraRollRef.current);
    }

    // Feed real-time camera velocity into custom CameraMotionBlur post-processing effect
    if (motionBlurRef.current) {
      const dx = camera.position.x - prevCamPosRef.current.x;
      const dy = camera.position.y - prevCamPosRef.current.y;
      const dz = camera.position.z - prevCamPosRef.current.z;
      const velScale = phase === 'FIGHT' && impact < 0.02 ? 0 : 0.42;
      motionBlurRef.current.setMotion(
        THREE.MathUtils.clamp(dx * velScale, -0.028, 0.028),
        THREE.MathUtils.clamp(dy * velScale, -0.022, 0.022),
        THREE.MathUtils.clamp(Math.abs(dz) * velScale * 0.3 + impact * 0.028, 0, 0.036),
      );
    }
    prevCamPosRef.current.copy(camera.position);

    // ---- Gentle Soft Round Snowflakes (strict Z <= -0.8 behind fighters, never near camera) ----
    if (snowPointsRef.current) {
      const activeCount =
        lightingMode === 'minimal' ? 400 : lightingMode === 'stormy' ? MAX_SNOW_COUNT : 550;
      snowGeo.setDrawRange(0, activeCount);
      const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const driftMul = lightingMode === 'stormy' ? 1.2 : 1.0;

      for (let i = 0; i < activeCount; i++) {
        const i3 = i * 3;
        const ph = snowPhases[i];
        let x = arr[i3] + (-0.22 + Math.sin(t * 0.65 + ph) * 0.24) * driftMul * delta;
        let y = arr[i3 + 1] - snowSpeeds[i] * driftMul * delta;
        let z = arr[i3 + 2] + Math.cos(t * 0.45 + ph) * 0.1 * delta;

        if (impact > 0.02) {
          const gust = impact * 4.2 * delta;
          x += snowBurst[i3] * gust;
          y += snowBurst[i3 + 1] * gust * 0.35;
          z += snowBurst[i3 + 2] * gust;
        }

        if (y < -0.15) {
          y = 12.8;
          x = ((i * 73.13 + t * 5) % 28) - 14;
          z = -0.8 - ((i * 19.7) % 47.2);
        }
        if (x < -15) x = 15;
        if (x > 15) x = -15;
        // Strict near-camera clamp — prevents any snowflake from flashing across fighters or lens
        if (z > -0.8) z = -0.8 - (i % 10) * 0.4;
        if (z < -48) z = -1.2;

        arr[i3] = x;
        arr[i3 + 1] = y;
        arr[i3 + 2] = z;
      }
      attr.needsUpdate = true;
    }

    // Distant Sky Traffic
    trafficRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      const d = trafficData[i];
      const travel = ((t * Math.abs(d.speed) + d.offset) % 124) - 62;
      mesh.position.x = d.speed > 0 ? travel : -travel;
    });
  });

  return (
    <>
      <color attach="background" args={['#05080f']} />
      <fogExp2 attach="fog" args={['#070b14', lightingMode === 'stormy' ? 0.024 : 0.017]} />

      {/* Studio PBR Environment Lightformers for crisp metallic armor sheen */}
      <Environment resolution={256} frames={1} environmentIntensity={0.78}>
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#dceeff"
          position={[0, 8, 4]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[18, 6, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#7dd3fc"
          position={[-9, 3, 1]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[12, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#c4b5fd"
          position={[9, 3, 1]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[12, 4, 1]}
        />
        <Lightformer
          form="ring"
          intensity={1.0}
          color="#f8fafc"
          position={[0, 4, -8]}
          scale={8}
        />
        <Lightformer
          form="rect"
          intensity={0.45}
          color="#334155"
          position={[0, -4, 2]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[24, 24, 1]}
        />
      </Environment>

      {/* Deep Cool Industrial Lighting Base */}
      <ambientLight ref={ambientLightRef} color="#0b0e14" intensity={2.0} />
      <hemisphereLight ref={hemiLightRef} args={['#4e7094', '#080b12', 1.15]} />
      <directionalLight
        ref={keyDirLightRef}
        castShadow
        position={[2.5, 11.5, 7.5]}
        intensity={2.15}
        color="#e2effc"
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={30}
      />
      <directionalLight position={[-1.5, 3.2, 8.5]} intensity={0.62} color="#b7d2eb" />
      <directionalLight position={[0, 16, -24]} intensity={0.95} color="#7ea6cc" />

      {/* Dedicated Dual-Accent Rim Lights sculpting P1 & P2 silhouettes */}
      <pointLight position={[-4.6, 3.1, 2.5]} color={p1.accentHex} intensity={16} distance={15} decay={1.8} />
      <pointLight position={[4.6, 3.1, 2.5]} color={p2.accentHex} intensity={16} distance={15} decay={1.8} />

      {/* Reactive Streetlamp & Bridge Specular Pool Lights */}
      <pointLight ref={leftRimLightRef} position={[-6.2, 4.6, -2]} color={p1.accentHex} intensity={16} distance={26} decay={1.8} />
      <pointLight ref={rightRimLightRef} position={[6.2, 4.6, -2]} color={p2.accentHex} intensity={16} distance={26} decay={1.8} />
      <pointLight ref={leftMidLightRef} position={[-6.2, 4.8, -22]} color={p1.accentHex} intensity={11} distance={28} decay={1.8} />
      <pointLight ref={rightMidLightRef} position={[6.2, 4.8, -22]} color={p2.accentHex} intensity={11} distance={28} decay={1.8} />
      <pointLight ref={stackLightRef} position={[-14, 10, -40]} color="#FF6A00" intensity={16} distance={48} decay={1.8} />
      <pointLight ref={flareLightRef} position={[0, 4.2, -3]} color="#ffffff" intensity={0} distance={40} decay={1.5} />

      {/* ============== Mat_Bridge_Deck: Clean Dark Wet Cyberpunk Asphalt (Zero Static Sparkle) ============== */}
      <mesh
        geometry={deckGeo}
        receiveShadow
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, BRIDGE_CENTER_Z]}
      >
        <MeshReflectorMaterial
          resolution={512}
          blur={[360, 140]}
          mirror={0.62}
          mixBlur={1.0}
          mixStrength={1.35}
          depthScale={0.85}
          minDepthThreshold={0.45}
          maxDepthThreshold={1.45}
          mixContrast={1.04}
          color="#0e1118"
          map={deckTex.colorMap}
          normalMap={deckTex.normalMap}
          normalScale={new THREE.Vector2(0.22, 0.22)}
          roughnessMap={deckTex.roughnessMap}
          aoMap={deckTex.aoMap}
          aoMapIntensity={1.25}
          metalness={0.55}
          roughness={0.55}
        />
      </mesh>

      {/* Smooth Moderate Wet Clearcoat Sheen (no glittery pinpricks) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.004, BRIDGE_CENTER_Z]}
      >
        <planeGeometry args={[BRIDGE_HALF_WIDTH * 2, BRIDGE_LENGTH]} />
        <meshPhysicalMaterial
          color="#0a0d14"
          transparent
          opacity={0.18}
          depthWrite={false}
          roughness={0.35}
          metalness={0.12}
          clearcoat={0.52}
          clearcoatRoughness={0.28}
          normalMap={deckTex.normalMap}
          normalScale={new THREE.Vector2(0.14, 0.14)}
          roughnessMap={deckTex.roughnessMap}
        />
      </mesh>

      {/* Clean Recessed Center Divider Seam (kept below bloom threshold) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, BRIDGE_CENTER_Z]}>
        <planeGeometry args={[0.3, BRIDGE_LENGTH]} />
        <meshStandardMaterial color="#0a0d14" metalness={0.7} roughness={0.45} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, BRIDGE_CENTER_Z]}>
        <planeGeometry args={[0.055, BRIDGE_LENGTH]} />
        <meshStandardMaterial
          ref={centerSeamMatRef}
          color="#1e293b"
          emissive="#38BDF8"
          emissiveIntensity={0.42}
          toneMapped
        />
      </mesh>

      {/* Weathered Side Curbs, Guardrails & Fresnel-Rimmed Stanchions */}
      <mesh position={[-BRIDGE_HALF_WIDTH - 0.48, 0.22, BRIDGE_CENTER_Z]} material={darkBeamMat}>
        <boxGeometry args={[1.1, 0.46, BRIDGE_LENGTH]} />
      </mesh>
      <mesh position={[BRIDGE_HALF_WIDTH + 0.48, 0.22, BRIDGE_CENTER_Z]} material={darkBeamMat}>
        <boxGeometry args={[1.1, 0.46, BRIDGE_LENGTH]} />
      </mesh>
      <mesh position={[-BRIDGE_HALF_WIDTH + 0.08, 0.36, BRIDGE_CENTER_Z]}>
        <boxGeometry args={[0.06, 0.07, BRIDGE_LENGTH]} />
        <meshStandardMaterial
          ref={leftTrimMatRef}
          color="#0f172a"
          emissive={p1.accentHex}
          emissiveIntensity={1.35}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[BRIDGE_HALF_WIDTH - 0.08, 0.36, BRIDGE_CENTER_Z]}>
        <boxGeometry args={[0.06, 0.07, BRIDGE_LENGTH]} />
        <meshStandardMaterial
          ref={rightTrimMatRef}
          color="#0f172a"
          emissive={p2.accentHex}
          emissiveIntensity={1.35}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[-BRIDGE_HALF_WIDTH, 1.05, BRIDGE_CENTER_Z]} material={leftSteelMat}>
        <boxGeometry args={[0.14, 0.16, BRIDGE_LENGTH]} />
      </mesh>
      <mesh position={[-BRIDGE_HALF_WIDTH, 0.65, BRIDGE_CENTER_Z]} material={darkBeamMat}>
        <boxGeometry args={[0.1, 0.1, BRIDGE_LENGTH]} />
      </mesh>
      <mesh position={[BRIDGE_HALF_WIDTH, 1.05, BRIDGE_CENTER_Z]} material={rightSteelMat}>
        <boxGeometry args={[0.14, 0.16, BRIDGE_LENGTH]} />
      </mesh>
      <mesh position={[BRIDGE_HALF_WIDTH, 0.65, BRIDGE_CENTER_Z]} material={darkBeamMat}>
        <boxGeometry args={[0.1, 0.1, BRIDGE_LENGTH]} />
      </mesh>
      <instancedMesh
        ref={stanchionsRef}
        args={[undefined, undefined, STANCHION_Z_COUNT * 2]}
        material={darkBeamMat}
      >
        <boxGeometry args={[0.14, 0.98, 0.14]} />
      </instancedMesh>

      {/* Heavy Weathered Cantilever Steel Truss Arches (Fresnel Rim-Lit) */}
      <BridgeTrussArch zCenter={-12} archHeight={9.0} depthSpacing={2.8} steelMaterial={leftSteelMat} darkBeamMaterial={darkBeamMat} />
      <BridgeTrussArch zCenter={-46} archHeight={9.8} depthSpacing={2.5} steelMaterial={rightSteelMat} darkBeamMaterial={darkBeamMat} />

      {/* Spaced Cyber Streetlamps & Soft Cones */}
      {LAMP_Z_POSITIONS.map((z, i) => (
        <group key={`lamp-pair-${z}`}>
          {[-1, 1].map((dir) => {
            const matIdx = i * 2 + (dir === -1 ? 0 : 1);
            const poleX = dir * (BRIDGE_HALF_WIDTH + 0.35);
            const headX = dir * (BRIDGE_HALF_WIDTH - 1.25);
            return (
              <group key={`lamp-${dir}-${z}`} position={[0, 0, z]}>
                <mesh position={[poleX, 3.05, 0]} material={dir === -1 ? leftSteelMat : rightSteelMat}>
                  <cylinderGeometry args={[0.08, 0.11, 6.1, 8]} />
                </mesh>
                <mesh position={[dir * (BRIDGE_HALF_WIDTH - 0.45), 6.02, 0]} rotation={[0, 0, dir * 0.18]} material={darkBeamMat}>
                  <boxGeometry args={[1.95, 0.12, 0.12]} />
                </mesh>
                <mesh position={[headX, 5.88, 0]} material={darkBeamMat}>
                  <boxGeometry args={[0.7, 0.15, 0.3]} />
                </mesh>
                <mesh position={[headX, 5.79, 0]}>
                  <planeGeometry args={[0.58, 0.2]} />
                  <meshBasicMaterial
                    ref={(el) => {
                      lampHeadMatsRef.current[matIdx] = el;
                    }}
                    color="#cfe4ff"
                    toneMapped={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
                <mesh position={[headX, 2.9, 0]}>
                  <coneGeometry args={[3.0, 5.75, 18, 1, true]} />
                  <meshBasicMaterial
                    ref={(el) => {
                      lampConeMatsRef.current[matIdx] = el;
                    }}
                    color="#9bc4e6"
                    transparent
                    opacity={0.055}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}

      {/* ============== Volumetric God Rays & Sweeping Searchlights ============== */}
      <group>
        {[
          { x: -3.8, y: 7.4, z: -12, rz: -0.26, rx: 0.18, rTop: 0.8, rBot: 3.4, h: 16 },
          { x: 3.8, y: 7.4, z: -12, rz: 0.26, rx: 0.18, rTop: 0.8, rBot: 3.4, h: 16 },
          { x: -4.2, y: 8.2, z: -34, rz: -0.22, rx: 0.12, rTop: 1.1, rBot: 4.4, h: 19 },
          { x: 4.2, y: 8.2, z: -34, rz: 0.22, rx: 0.12, rTop: 1.1, rBot: 4.4, h: 19 },
        ].map((g, i) => (
          <mesh key={`ray-${i}`} position={[g.x, g.y, g.z]} rotation={[g.rx, 0, g.rz]} material={godRayMats[i]}>
            <cylinderGeometry args={[g.rTop, g.rBot, g.h, 16, 1, true]} />
          </mesh>
        ))}
        <mesh ref={searchLightARef} position={[-18, 18, -62]} rotation={[0.1, 0, -0.35]} material={godRayMats[4]}>
          <cylinderGeometry args={[0.9, 6.2, 46, 16, 1, true]} />
        </mesh>
        <mesh ref={searchLightBRef} position={[20, 20, -68]} rotation={[0.1, 0, 0.35]} material={godRayMats[5]}>
          <cylinderGeometry args={[0.9, 6.2, 48, 16, 1, true]} />
        </mesh>
      </group>

      {/* ============== Multi-Tiered Hard-Surface Cyber City + Neon Signage ============== */}
      <group>
        {buildings.map((b, i) => (
          <group key={`bld-${i}`} position={[b.x, b.h / 2 - 4, b.z]}>
            {/* Main tower block */}
            <mesh>
              <boxGeometry args={[b.w, b.h, b.d]} />
              <meshStandardMaterial
                color="#0a0e16"
                metalness={0.85}
                roughness={0.58}
                normalMap={cityTex.normalMap}
                normalScale={new THREE.Vector2(0.85, 0.85)}
                emissive="#ffffff"
                emissiveMap={cityTex.emissiveMap}
                emissiveIntensity={1.15}
              />
            </mesh>
            {/* Setback upper tier */}
            {b.hasUpperTier && (
              <mesh position={[0, b.h / 2 + b.h * 0.14, 0]}>
                <boxGeometry args={[b.w * 0.66, b.h * 0.28, b.d * 0.68]} />
                <meshStandardMaterial
                  color="#0d121c"
                  metalness={0.86}
                  roughness={0.52}
                  normalMap={cityTex.normalMap}
                  emissive="#ffffff"
                  emissiveMap={cityTex.emissiveMap}
                  emissiveIntensity={0.85}
                />
              </mesh>
            )}
            {/* Industrial cooling duct housing */}
            {b.hasDuct && (
              <mesh position={[b.neonSide * (b.w * 0.36), b.h * 0.1, b.d / 2 + 0.38]}>
                <boxGeometry args={[1.1, b.h * 0.56, 0.72]} />
                <meshStandardMaterial color="#141923" metalness={0.88} roughness={0.44} />
              </mesh>
            )}
            {/* High-intensity HDR Neon Signage (#00F0FF, #A855F7, #F59E0B) */}
            {b.neonColor && (
              b.neonVertical ? (
                <mesh position={[b.neonSide * (b.w / 2 + 0.12), b.h * 0.08, b.d / 2 - 0.2]}>
                  <boxGeometry args={[0.24, b.h * 0.58, 0.24]} />
                  <meshStandardMaterial
                    color={b.neonColor}
                    emissive={b.neonColor}
                    emissiveIntensity={3.2}
                    toneMapped={false}
                  />
                </mesh>
              ) : (
                <mesh position={[0, b.h * 0.22, b.d / 2 + 0.16]}>
                  <boxGeometry args={[b.w * 0.62, 0.85, 0.2]} />
                  <meshStandardMaterial
                    color={b.neonColor}
                    emissive={b.neonColor}
                    emissiveIntensity={2.8}
                    toneMapped={false}
                  />
                </mesh>
              )
            )}
            {/* Comms spire & blinking aviation beacon */}
            {b.hasSpire && (
              <group position={[0, b.h / 2 + (b.hasUpperTier ? b.h * 0.28 : 0), 0]}>
                <mesh position={[0, 3.0, 0]}>
                  <cylinderGeometry args={[0.05, 0.14, 6.0, 6]} />
                  <meshStandardMaterial color="#1a2230" metalness={0.88} roughness={0.4} />
                </mesh>
                {b.hasBeacon && (
                  <mesh position={[0, 6.1, 0]}>
                    <sphereGeometry args={[0.26, 8, 8]} />
                    <meshBasicMaterial
                      ref={(el) => {
                        beaconMatsRef.current[i] = el;
                      }}
                      color="#ff2e55"
                      transparent
                      opacity={0.95}
                      toneMapped={false}
                    />
                  </mesh>
                )}
              </group>
            )}
          </group>
        ))}
      </group>

      {/* ============== Flickering Industrial Flare Stacks & HDR Heat Vents ============== */}
      <group>
        {flareSpecs.map((fs, i) => (
          <group key={`flare-${i}`} position={[fs.x, fs.y, fs.z]}>
            {fs.hasPipe && (
              <mesh position={[0, -6, 0]}>
                <cylinderGeometry args={[0.42, 0.65, 12, 8]} />
                <meshStandardMaterial color="#141923" metalness={0.85} roughness={0.48} />
              </mesh>
            )}
            <mesh position={[0, fs.scale * 0.45, 0]} scale={[fs.scale * 0.85, fs.scale * 1.45, 1]} material={flareMats[i]}>
              <planeGeometry args={[1.4, 2.2]} />
            </mesh>
            <mesh position={[0, fs.scale * 0.45, 0]} rotation={[0, Math.PI / 2, 0]} scale={[fs.scale * 0.85, fs.scale * 1.45, 1]} material={flareMats[i]}>
              <planeGeometry args={[1.4, 2.2]} />
            </mesh>
          </group>
        ))}
        <points ref={emberRef} geometry={emberGeo}>
          <pointsMaterial
            map={particleTex}
            color="#ff8c00"
            size={0.28}
            sizeAttenuation
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      </group>

      {/* Distant Sky Traffic */}
      {trafficData.map((d, i) => (
        <mesh
          key={`traffic-${i}`}
          ref={(el) => {
            trafficRefs.current[i] = el;
          }}
          position={[d.xStart, d.y, d.z]}
        >
          <boxGeometry args={[d.len, 0.1, 0.1]} />
          <meshBasicMaterial
            color={d.color}
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Volumetric 3D-Noise Ground Mist */}
      {mistConfigs.map((m, i) => (
        <mesh
          key={`mist-${i}`}
          ref={(el) => {
            mistMeshRefs.current[i] = el;
          }}
          position={[m.x, m.y, m.z]}
          material={mistMats[i]}
        >
          <planeGeometry args={[m.w, m.h]} />
        </mesh>
      ))}

      {/* Small, Soft, Round Drifting Snowflakes (zero streaks, strictly behind fighters) */}
      <points ref={snowPointsRef} geometry={snowGeo}>
        <pointsMaterial
          map={particleTex}
          color="#dceeff"
          size={0.085}
          sizeAttenuation
          transparent
          opacity={lightingMode === 'minimal' ? 0.24 : 0.36}
          depthWrite={false}
          toneMapped
        />
      </points>

      {/* Real-time 3D Fighters standing directly on the wet reflective bridge deck */}
      <FighterStage3D
        fighter={p1}
        side="P1"
        phase={phase}
        aftermathBeat={aftermathBeat}
        isWinner={winnerSide === 'P1'}
        isLoser={winnerSide === 'P2'}
        impactTriggered={impactTriggered}
        impactTriggerKey={impactTriggerKey}
        phaseSeq={phaseSeq}
        idleStyle={idleStyle}
        anchorRef={p1AnchorRef}
      />
      <FighterStage3D
        fighter={p2}
        side="P2"
        phase={phase}
        aftermathBeat={aftermathBeat}
        isWinner={winnerSide === 'P2'}
        isLoser={winnerSide === 'P1'}
        impactTriggered={impactTriggered}
        impactTriggerKey={impactTriggerKey}
        phaseSeq={phaseSeq}
        idleStyle={idleStyle}
        anchorRef={p2AnchorRef}
      />

      {/* Pure World-Space Bone-Anchored Signature KO VFX for all 6 fighters */}
      <FinisherVfx3D
        phase={phase}
        aftermathBeat={aftermathBeat}
        winner={winner}
        loser={winnerSide === 'P1' ? p2 : winnerSide === 'P2' ? p1 : null}
        winnerSide={winnerSide}
        impactTriggered={impactTriggered}
        impactTriggerKey={impactTriggerKey}
        phaseSeq={phaseSeq}
        p1AnchorRef={p1AnchorRef}
        p2AnchorRef={p2AnchorRef}
      />

      {/* Cinematic Post-Processing: Subtle Bloom, Camera Motion Blur, Film Grain, Grading & ACES */}
      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          luminanceThreshold={1.15}
          luminanceSmoothing={0.22}
          intensity={0.45}
          radius={0.55}
        />
        <CameraMotionBlur ref={motionBlurRef} />
        <Noise premultiply blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.16} />
        <BrightnessContrast brightness={-0.02} contrast={0.12} />
        <Vignette offset={0.28} darkness={0.5} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </>
  );
}

function WebGLFallback({ lightingMode }: { lightingMode: ArenaLightingMode }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      style={{
        background:
          'radial-gradient(ellipse at 50% 25%, #162235 0%, #0b0d12 58%, #05070a 100%)',
      }}
    >
      <SnowFogCanvas intensity={lightingMode === 'stormy' ? 'storm' : 'normal'} />
    </div>
  );
}

export function ArenaBridgeScene(props: ArenaBridgeSceneProps) {
  const [webglReady, setWebglReady] = useState<boolean>(() => detectWebGLSupport());
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    setWebglReady(detectWebGLSupport());
  }, []);

  const fallback = <WebGLFallback lightingMode={props.lightingMode} />;

  if (!webglReady || contextLost) {
    return fallback;
  }

  return (
    <SceneErrorBoundary fallback={fallback}>
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#05080f]">
        <Canvas
          shadows
          dpr={[1, 1.5]}
          camera={{ position: [0, 1.75, 7.8], fov: 44, near: 0.1, far: 185 }}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
          onCreated={({ gl }) => {
            const handleLost = (event: Event) => {
              event.preventDefault();
              setContextLost(true);
            };
            gl.domElement.addEventListener('webglcontextlost', handleLost, false);
          }}
        >
          <BridgeInnerScene {...props} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
