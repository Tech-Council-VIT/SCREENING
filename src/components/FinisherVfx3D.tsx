import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Fighter, FighterId } from '../data/roster';
import type { AftermathBeat, MatchPhase, PlayerSide } from '../lib/stageChannel';
import { seededRandom } from './bridgeShaders';
import type { FighterWorldAnchor } from './FighterStage3D';

export interface FinisherVfx3DProps {
  phase: MatchPhase;
  aftermathBeat: AftermathBeat;
  winner: Fighter | null;
  loser: Fighter | null;
  winnerSide: PlayerSide | null;
  impactTriggered: boolean;
  impactTriggerKey: number;
  phaseSeq: number;
  p1AnchorRef: RefObject<FighterWorldAnchor>;
  p2AnchorRef: RefObject<FighterWorldAnchor>;
}

const SPARK_COUNT = 56;
const EMBER_COUNT = 44;
const MIST_COUNT = 42;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Module-level singleton radial glow texture (safe under React 19 StrictMode) */
let cachedVfxTex: THREE.CanvasTexture | null = null;

function getVfxParticleTexture(): THREE.CanvasTexture {
  if (cachedVfxTex) return cachedVfxTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.24, 'rgba(240, 249, 255, 0.85)');
  grad.addColorStop(0.58, 'rgba(180, 220, 255, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedVfxTex = tex;
  return tex;
}

const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
`;

function createAuraMaterial(
  colorInner: string,
  colorOuter: string,
  hdrBoost: number,
  speed: number,
  noiseScale: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new THREE.Color(colorInner) },
      uColorB: { value: new THREE.Color(colorOuter) },
      uHdr: { value: hdrBoost },
      uSpeed: { value: speed },
      uScale: { value: noiseScale },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uHdr;
      uniform float uSpeed;
      uniform float uScale;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        float fres = pow(1.0 - max(dot(normalize(vNormalW), normalize(vViewDir)), 0.0), 2.1);
        float n = fbm(vec2(vUv.x * uScale, vUv.y * uScale - uTime * uSpeed));
        float streak = smoothstep(0.28, 0.85, n);
        float coreMask = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float alpha = (fres * 0.92 + streak * 0.35) * (0.45 + 0.55 * n) * coreMask * uIntensity;
        vec3 col = mix(uColorB, uColorA, clamp(fres * 0.8 + streak * 0.5, 0.0, 1.0)) * uHdr;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createSlashRibbonMaterial(colorCore: string, colorEdge: string, hdrBoost: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uColorCore: { value: new THREE.Color(colorCore) },
      uColorEdge: { value: new THREE.Color(colorEdge) },
      uHdr: { value: hdrBoost },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      uniform float uHdr;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
        edge = pow(max(edge, 0.0), 1.6);
        float tip = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float wipe = smoothstep(uProgress - 0.58, uProgress - 0.02, vUv.x) * smoothstep(uProgress + 0.08, uProgress - 0.06, vUv.x);
        float n = fbm(vec2(vUv.x * 10.0 - uTime * 7.0, vUv.y * 5.0));
        float alpha = edge * tip * clamp(wipe * 1.45, 0.0, 1.0) * (0.65 + 0.5 * n) * uOpacity;
        vec3 col = mix(uColorEdge, uColorCore, pow(edge, 1.4)) * uHdr;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createBeamMaterial(colorOuter: string, colorCore: string, hdrBoost: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uOuter: { value: new THREE.Color(colorOuter) },
      uCore: { value: new THREE.Color(colorCore) },
      uHdr: { value: hdrBoost },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uOuter;
      uniform vec3 uCore;
      uniform float uHdr;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${GLSL_NOISE}
      void main() {
        float facing = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float n = fbm(vec2(vUv.x * 5.0, vUv.y * 12.0 - uTime * 14.0));
        float pulse = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 36.0);
        float ends = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float core = pow(facing, 2.2);
        float alpha = (0.35 + 0.65 * facing) * (0.62 + 0.52 * n) * pulse * ends * uIntensity;
        vec3 col = mix(uOuter, uCore, clamp(core * 1.15 + n * 0.2, 0.0, 1.0)) * uHdr;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createPortalRingMaterial(colorA: string, colorB: string, hdrBoost: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uHdr: { value: hdrBoost },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uHdr;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float angle = atan(p.y, p.x);
        float swirl = fbm(vec2(angle * 2.6 + uTime * 3.8, r * 6.0 - uTime * 4.5));
        float ring = smoothstep(0.46, 0.66, r) * smoothstep(0.98, 0.78, r);
        float inner = smoothstep(0.55, 0.0, r) * 0.35;
        float alpha = (ring * (0.65 + 0.55 * swirl) + inner * (0.5 + 0.5 * swirl)) * uIntensity;
        vec3 col = mix(uColorB, uColorA, clamp(ring + swirl * 0.35, 0.0, 1.0)) * uHdr;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createGhostMaterial(colorA: string, colorB: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        float fres = pow(1.0 - max(dot(normalize(vNormalW), normalize(vViewDir)), 0.0), 1.8);
        float scan = 0.72 + 0.28 * sin(vUv.y * 42.0 - uTime * 18.0);
        float alpha = (fres * 0.92 + 0.14) * scan * uOpacity;
        vec3 col = mix(uColorB, uColorA, fres) * 2.1;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function createAcidDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color('#bef264') },
      uColorB: { value: new THREE.Color('#65a30d') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      varying vec2 vUv;
      ${GLSL_NOISE}
      void main() {
        float fres = pow(1.0 - max(dot(normalize(vNormalW), normalize(vViewDir)), 0.0), 1.9);
        float caustic = fbm(vec2(vUv.x * 12.0 + uTime * 2.1, vUv.y * 8.0 - uTime * 3.4));
        float rimBase = smoothstep(0.32, 0.0, vUv.y);
        float alpha = (fres * 0.85 + caustic * 0.28 + rimBase * 0.35) * uOpacity;
        vec3 col = mix(uColorB, uColorA, clamp(fres + caustic * 0.4, 0.0, 1.0)) * 2.15;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/** Unit-length (along +Y, 0..1) curved whip ribbon scaled/oriented from handR -> loser.chest */
function createUnitWhipTubeGeometry(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.14, 0.26, 0.14),
    new THREE.Vector3(-0.1, 0.52, -0.1),
    new THREE.Vector3(0.08, 0.78, 0.09),
    new THREE.Vector3(0, 1, 0),
  ]);
  return new THREE.TubeGeometry(curve, 40, 0.028, 8, false);
}

function createArcSlashGeometry(): THREE.BufferGeometry {
  const segs = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const angle = -Math.PI * 0.42 + u * Math.PI * 0.84;
    const taper = Math.sin(u * Math.PI);
    const rInner = 1.02 - taper * 0.16;
    const rOuter = 1.24 + taper * 0.44;
    positions.push(Math.cos(angle) * rInner, Math.sin(angle) * rInner, 0);
    uvs.push(u, 0);
    positions.push(Math.cos(angle) * rOuter, Math.sin(angle) * rOuter, 0);
    uvs.push(u, 1);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const VOID_RING_LOCAL_OFFSETS: readonly [number, number, number][] = [
  [-0.55, 0.82, -0.82],
  [-0.55, 0.22, -0.52],
  [-0.55, 0.22, 0.52],
  [-0.55, 0.82, 0.82],
];

/**
 * Pure world-space, bone-anchored Three.js VFX engine.
 * Reads live P1/P2 FighterWorldAnchor refs every frame so every aura, ring, beam,
 * whip, slash, ghost, dome, spark burst, and PointLight stays locked to the 3D rigs.
 */
export function FinisherVfx3D({
  phase,
  aftermathBeat,
  winner,
  loser,
  winnerSide,
  impactTriggered,
  impactTriggerKey,
  phaseSeq,
  p1AnchorRef,
  p2AnchorRef,
}: FinisherVfx3DProps) {
  const particleTex = useMemo(() => getVfxParticleTexture(), []);

  // Zero-allocation scratch math objects
  const scratch = useMemo(
    () => ({
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      mid: new THREE.Vector3(),
      diff: new THREE.Vector3(),
      colorTmp: new THREE.Color(),
      white: new THREE.Color('#ffffff'),
    }),
    [],
  );

  // Tracking refs (zero React re-renders inside useFrame)
  const chargeElapsedRef = useRef(0);
  const beatElapsedRef = useRef(0);
  const impactElapsedRef = useRef(99);
  const prevBeatRef = useRef<AftermathBeat>('IDLE');
  const prevPhaseSeqRef = useRef<number>(phaseSeq);
  const prevImpactKeyRef = useRef<number>(impactTriggerKey);

  // Shared world-space FX refs
  const lightRef = useRef<THREE.PointLight | null>(null);
  const groundRingRef = useRef<THREE.Mesh | null>(null);
  const groundRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const coreFlashRef = useRef<THREE.Mesh | null>(null);
  const coreFlashMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const sparkPointsRef = useRef<THREE.Points | null>(null);
  const sparkMatRef = useRef<THREE.PointsMaterial | null>(null);

  // Beat 1 & Beat 2 micro strike / deflect FX refs
  const beat1SlashRef = useRef<THREE.Mesh | null>(null);
  const beat1DeflectRingRef = useRef<THREE.Mesh | null>(null);
  const beat1DeflectRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const beat1FlashRef = useRef<THREE.Mesh | null>(null);
  const beat1FlashMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const beat2SlashRef = useRef<THREE.Mesh | null>(null);
  const beat2FlashRef = useRef<THREE.Mesh | null>(null);
  const beat2FlashMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const beat2RingRef = useRef<THREE.Mesh | null>(null);
  const beat2RingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  // Per-fighter refs
  const arcGroupRef = useRef<THREE.Group | null>(null);
  const arcAuraGroupRef = useRef<THREE.Group | null>(null);
  const arcSlashRef = useRef<THREE.Mesh | null>(null);
  const arcFloorRingRef = useRef<THREE.Mesh | null>(null);
  const arcFloorRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);

  const voidGroupRef = useRef<THREE.Group | null>(null);
  const voidRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const voidBeamGroupRef = useRef<THREE.Group | null>(null);
  const voidBeamRefs = useRef<(THREE.Group | null)[]>([]);

  const furnaceGroupRef = useRef<THREE.Group | null>(null);
  const furnaceAuraRef = useRef<THREE.Mesh | null>(null);
  const furnaceHeatRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const furnaceBeamGroupRef = useRef<THREE.Group | null>(null);
  const furnaceEmberRef = useRef<THREE.Points | null>(null);
  const furnaceEmberMatRef = useRef<THREE.PointsMaterial | null>(null);

  const valkyrieGroupRef = useRef<THREE.Group | null>(null);
  const valkyrieWhipRef = useRef<THREE.Mesh | null>(null);
  const valkyrieCoilRef = useRef<THREE.Mesh | null>(null);
  const valkyrieFlashGroupRef = useRef<THREE.Group | null>(null);
  const valkyrieSparkMatRef = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const arachnidGroupRef = useRef<THREE.Group | null>(null);
  const arachnidGhostRefs = useRef<(THREE.Group | null)[]>([]);
  const arachnidSlashARef = useRef<THREE.Mesh | null>(null);
  const arachnidSlashBRef = useRef<THREE.Mesh | null>(null);

  const hazardGroupRef = useRef<THREE.Group | null>(null);
  const hazardAuraRef = useRef<THREE.Mesh | null>(null);
  const hazardDomeRef = useRef<THREE.Mesh | null>(null);
  const hazardRingRef = useRef<THREE.Mesh | null>(null);
  const hazardRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const hazardMistRef = useRef<THREE.Points | null>(null);
  const hazardMistMatRef = useRef<THREE.PointsMaterial | null>(null);

  // Pre-allocated geometries, shader materials & particle buffers
  const resources = useMemo(() => {
    const slashGeo = createArcSlashGeometry();
    const whipGeo = createUnitWhipTubeGeometry();

    // Shared directional spark burst (local X oriented along attack dir inside useFrame)
    const sparkPos = new Float32Array(SPARK_COUNT * 3);
    const sparkVel = new Float32Array(SPARK_COUNT * 3);
    const randS = seededRandom(8821);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const i3 = i * 3;
      const spread = (randS() - 0.5) * 1.4;
      const elev = 0.25 + randS() * 0.95;
      const speed = 3.8 + randS() * 8.2;
      sparkVel[i3] = (0.35 + randS() * 0.95) * speed;
      sparkVel[i3 + 1] = elev * speed;
      sparkVel[i3 + 2] = spread * speed * 0.72;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));

    // Furnace rising embers around strike zone
    const emberPos = new Float32Array(EMBER_COUNT * 3);
    const emberOrigins = new Float32Array(EMBER_COUNT * 3);
    const emberSpeeds = new Float32Array(EMBER_COUNT);
    const randE = seededRandom(4217);
    for (let i = 0; i < EMBER_COUNT; i++) {
      const i3 = i * 3;
      const ox = (randE() - 0.5) * 3.4;
      const oy = 0.1 + randE() * 1.8;
      const oz = (randE() - 0.5) * 1.35;
      emberOrigins[i3] = ox;
      emberOrigins[i3 + 1] = oy;
      emberOrigins[i3 + 2] = oz;
      emberPos[i3] = ox;
      emberPos[i3 + 1] = oy;
      emberPos[i3 + 2] = oz;
      emberSpeeds[i] = 1.4 + randE() * 2.8;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));

    // Hazard green mist cloud
    const mistPos = new Float32Array(MIST_COUNT * 3);
    const mistDirs = new Float32Array(MIST_COUNT * 3);
    const randM = seededRandom(5903);
    for (let i = 0; i < MIST_COUNT; i++) {
      const i3 = i * 3;
      const a = randM() * Math.PI * 2;
      const sp = 1.2 + randM() * 2.8;
      mistDirs[i3] = Math.cos(a) * sp;
      mistDirs[i3 + 1] = 0.35 + randM() * 1.1;
      mistDirs[i3 + 2] = Math.sin(a) * sp;
      mistPos[i3] = Math.cos(a) * 0.2;
      mistPos[i3 + 1] = 0.22 + randM() * 0.4;
      mistPos[i3 + 2] = Math.sin(a) * 0.2;
    }
    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));

    // Shader Materials
    const arcAuraInner = createAuraMaterial('#38bdf8', '#06b6d4', 2.4, 2.8, 5.5);
    const arcAuraOuter = createAuraMaterial('#0284c7', '#1e3a8a', 2.0, 1.9, 4.2);
    const arcSlashMat = createSlashRibbonMaterial('#e0f2fe', '#06b6d4', 2.6);

    const voidRingMat = createPortalRingMaterial('#f5d0fe', '#9333ea', 2.55);
    const voidBeamOuter = createBeamMaterial('#9333ea', '#e879f9', 2.35);
    const voidBeamCore = createBeamMaterial('#e879f9', '#ffffff', 2.9);

    const furnaceAura = createAuraMaterial('#fbbf24', '#ef4444', 2.6, 3.6, 6.0);
    const furnaceBeamOuter = createBeamMaterial('#f97316', '#dc2626', 2.6);
    const furnaceBeamCore = createBeamMaterial('#fef08a', '#ffffff', 3.0);
    const furnaceHeatRingMat = new THREE.MeshBasicMaterial({
      color: '#ff6b1a',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const valkyrieWhipMat = createBeamMaterial('#ec4899', '#fbcfe8', 2.75);
    const valkyrieCoilMat = createPortalRingMaterial('#fce7f3', '#ec4899', 2.4);

    const arachnidGhostMat = createGhostMaterial('#f472b6', '#a855f7');
    const arachnidSlashMat = createSlashRibbonMaterial('#fae8ff', '#d946ef', 2.75);

    const hazardAura = createAuraMaterial('#bef264', '#65a30d', 2.35, 2.6, 5.2);
    const hazardDomeMat = createAcidDomeMaterial();

    const beat1SlashMat = createSlashRibbonMaterial('#ffffff', '#38bdf8', 2.2);
    const beat2SlashMat = createSlashRibbonMaterial('#ffffff', '#f59e0b', 2.35);

    return {
      slashGeo,
      whipGeo,
      sparkGeo,
      sparkVel,
      emberGeo,
      emberOrigins,
      emberSpeeds,
      mistGeo,
      mistDirs,
      arcAuraInner,
      arcAuraOuter,
      arcSlashMat,
      voidRingMat,
      voidBeamOuter,
      voidBeamCore,
      furnaceAura,
      furnaceBeamOuter,
      furnaceBeamCore,
      furnaceHeatRingMat,
      valkyrieWhipMat,
      valkyrieCoilMat,
      arachnidGhostMat,
      arachnidSlashMat,
      hazardAura,
      hazardDomeMat,
      beat1SlashMat,
      beat2SlashMat,
    };
  }, []);

  // Dynamically tint reusable shader/material groups to match all 13 fighters' palettes
  useEffect(() => {
    if (!winner) return;
    const accent = winner.accentHex;
    const secondary = winner.secondaryHex;

    // Arc / Phoenix Crescent group (arc_vanguard, crimson_sovereign)
    if (winner.id === 'arc_vanguard') {
      resources.arcAuraInner.uniforms.uColorA.value.set('#38bdf8');
      resources.arcAuraInner.uniforms.uColorB.value.set('#06b6d4');
      resources.arcAuraOuter.uniforms.uColorA.value.set('#0284c7');
      resources.arcAuraOuter.uniforms.uColorB.value.set('#1e3a8a');
      resources.arcSlashMat.uniforms.uColorCore.value.set('#e0f2fe');
      resources.arcSlashMat.uniforms.uColorEdge.value.set('#06b6d4');
      if (arcFloorRingMatRef.current) arcFloorRingMatRef.current.color.set('#38bdf8');
    } else if (winner.id === 'crimson_sovereign') {
      resources.arcAuraInner.uniforms.uColorA.value.set(secondary);
      resources.arcAuraInner.uniforms.uColorB.value.set(accent);
      resources.arcAuraOuter.uniforms.uColorA.value.set(accent);
      resources.arcAuraOuter.uniforms.uColorB.value.set('#7f1d1d');
      resources.arcSlashMat.uniforms.uColorCore.value.set('#fef3c7');
      resources.arcSlashMat.uniforms.uColorEdge.value.set(accent);
      if (arcFloorRingMatRef.current) arcFloorRingMatRef.current.color.set(accent);
    }

    // Void / Portal Beam group (void_striker, amethyst_wraith, solar_centurion)
    if (winner.id === 'void_striker') {
      resources.voidRingMat.uniforms.uColorA.value.set('#f5d0fe');
      resources.voidRingMat.uniforms.uColorB.value.set('#9333ea');
      resources.voidBeamOuter.uniforms.uOuter.value.set('#9333ea');
      resources.voidBeamOuter.uniforms.uCore.value.set('#e879f9');
      resources.voidBeamCore.uniforms.uOuter.value.set('#e879f9');
      resources.voidBeamCore.uniforms.uCore.value.set('#ffffff');
    } else if (winner.id === 'amethyst_wraith' || winner.id === 'solar_centurion') {
      resources.voidRingMat.uniforms.uColorA.value.set(secondary);
      resources.voidRingMat.uniforms.uColorB.value.set(accent);
      resources.voidBeamOuter.uniforms.uOuter.value.set(accent);
      resources.voidBeamOuter.uniforms.uCore.value.set(secondary);
      resources.voidBeamCore.uniforms.uOuter.value.set(secondary);
      resources.voidBeamCore.uniforms.uCore.value.set('#ffffff');
    }

    // Furnace / Railgun / Lava Beam group (furnace_brute, chrome_kinetic, twin_inferno)
    if (winner.id === 'furnace_brute') {
      resources.furnaceAura.uniforms.uColorA.value.set('#fbbf24');
      resources.furnaceAura.uniforms.uColorB.value.set('#ef4444');
      resources.furnaceBeamOuter.uniforms.uOuter.value.set('#f97316');
      resources.furnaceBeamOuter.uniforms.uCore.value.set('#dc2626');
      resources.furnaceBeamCore.uniforms.uOuter.value.set('#fef08a');
      resources.furnaceBeamCore.uniforms.uCore.value.set('#ffffff');
      resources.furnaceHeatRingMat.color.set('#ff6b1a');
      if (furnaceEmberMatRef.current) furnaceEmberMatRef.current.color.set('#ff9922');
    } else if (winner.id === 'chrome_kinetic') {
      resources.furnaceAura.uniforms.uColorA.value.set('#e0f2fe');
      resources.furnaceAura.uniforms.uColorB.value.set(accent);
      resources.furnaceBeamOuter.uniforms.uOuter.value.set(accent);
      resources.furnaceBeamOuter.uniforms.uCore.value.set(secondary);
      resources.furnaceBeamCore.uniforms.uOuter.value.set('#e0f2fe');
      resources.furnaceBeamCore.uniforms.uCore.value.set('#ffffff');
      resources.furnaceHeatRingMat.color.set(accent);
      if (furnaceEmberMatRef.current) furnaceEmberMatRef.current.color.set('#bae6fd');
    } else if (winner.id === 'twin_inferno') {
      resources.furnaceAura.uniforms.uColorA.value.set('#fde047');
      resources.furnaceAura.uniforms.uColorB.value.set(accent);
      resources.furnaceBeamOuter.uniforms.uOuter.value.set(accent);
      resources.furnaceBeamOuter.uniforms.uCore.value.set('#b91c1c');
      resources.furnaceBeamCore.uniforms.uOuter.value.set(secondary);
      resources.furnaceBeamCore.uniforms.uCore.value.set('#ffffff');
      resources.furnaceHeatRingMat.color.set(accent);
      if (furnaceEmberMatRef.current) furnaceEmberMatRef.current.color.set('#ff6b1a');
    }

    // Arachnid / Cyber Oni Afterimage + Cross-Slash group
    if (winner.id === 'arachnid_assassin') {
      resources.arachnidGhostMat.uniforms.uColorA.value.set('#f472b6');
      resources.arachnidGhostMat.uniforms.uColorB.value.set('#a855f7');
      resources.arachnidSlashMat.uniforms.uColorCore.value.set('#fae8ff');
      resources.arachnidSlashMat.uniforms.uColorEdge.value.set('#d946ef');
    } else if (winner.id === 'cyber_oni') {
      resources.arachnidGhostMat.uniforms.uColorA.value.set(accent);
      resources.arachnidGhostMat.uniforms.uColorB.value.set(secondary);
      resources.arachnidSlashMat.uniforms.uColorCore.value.set('#fee2e2');
      resources.arachnidSlashMat.uniforms.uColorEdge.value.set(accent);
    }

    // Hazard / Frost Dome & Mist group (hazard_juggernaut, frost_colossus)
    if (winner.id === 'hazard_juggernaut') {
      resources.hazardAura.uniforms.uColorA.value.set('#bef264');
      resources.hazardAura.uniforms.uColorB.value.set('#65a30d');
      resources.hazardDomeMat.uniforms.uColorA.value.set('#d9f99d');
      resources.hazardDomeMat.uniforms.uColorB.value.set('#52d914');
      if (hazardRingMatRef.current) hazardRingMatRef.current.color.set('#84cc16');
      if (hazardMistMatRef.current) hazardMistMatRef.current.color.set('#84cc16');
    } else if (winner.id === 'frost_colossus') {
      resources.hazardAura.uniforms.uColorA.value.set(secondary);
      resources.hazardAura.uniforms.uColorB.value.set(accent);
      resources.hazardDomeMat.uniforms.uColorA.value.set('#e0f2fe');
      resources.hazardDomeMat.uniforms.uColorB.value.set('#0284c7');
      if (hazardRingMatRef.current) hazardRingMatRef.current.color.set(accent);
      if (hazardMistMatRef.current) hazardMistMatRef.current.color.set('#bae6fd');
    }
  }, [winner, resources]);

  // Reset timers cleanly on phaseSeq / beat transitions
  useEffect(() => {
    if (prevPhaseSeqRef.current !== phaseSeq) {
      prevPhaseSeqRef.current = phaseSeq;
      chargeElapsedRef.current = 0;
      beatElapsedRef.current = 0;
      impactElapsedRef.current = 99;
    }
    if (prevBeatRef.current !== aftermathBeat) {
      beatElapsedRef.current = 0;
      if (aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER' || aftermathBeat === 'BEAT_3_FINISHER_KO') {
        chargeElapsedRef.current = 0;
        impactElapsedRef.current = 99;
      } else if (aftermathBeat !== 'IMPACT_KO') {
        chargeElapsedRef.current = 0;
        impactElapsedRef.current = 99;
      }
      prevBeatRef.current = aftermathBeat;
    }
  }, [phaseSeq, aftermathBeat]);

  useEffect(() => {
    if (impactTriggered && prevImpactKeyRef.current !== impactTriggerKey) {
      prevImpactKeyRef.current = impactTriggerKey;
      impactElapsedRef.current = 0;
      const attr = resources.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
      (attr.array as Float32Array).fill(0);
      attr.needsUpdate = true;

      const mAttr = resources.mistGeo.getAttribute('position') as THREE.BufferAttribute;
      const mArr = mAttr.array as Float32Array;
      for (let i = 0; i < MIST_COUNT; i++) {
        mArr[i * 3] = 0;
        mArr[i * 3 + 1] = 0.28;
        mArr[i * 3 + 2] = 0;
      }
      mAttr.needsUpdate = true;
    }
  }, [impactTriggered, impactTriggerKey, resources.sparkGeo, resources.mistGeo]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    beatElapsedRef.current += delta;
    const bSec = beatElapsedRef.current;

    const hasMatch = Boolean(winner && winnerSide);
    const dir = winnerSide === 'P1' ? 1 : -1;
    const wAnchor = winnerSide === 'P1' ? p1AnchorRef.current : p2AnchorRef.current;
    const lAnchor = winnerSide === 'P1' ? p2AnchorRef.current : p1AnchorRef.current;

    const isBeat1Strike = hasMatch && phase === 'FINISHER' && aftermathBeat === 'BEAT_1_LOSER_ATTACK';
    const isBeat2Strike = hasMatch && phase === 'FINISHER' && aftermathBeat === 'BEAT_2_WINNER_ATTACK';
    const isBeat3PreCharge = hasMatch && phase === 'FINISHER' && aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER';
    const isActive =
      hasMatch &&
      (phase === 'FINISHER' || phase === 'VICTORY') &&
      (aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER' ||
        aftermathBeat === 'BEAT_3_FINISHER_KO' ||
        aftermathBeat === 'IMPACT_KO');

    const winnerId: FighterId | null = winner?.id ?? null;

    // ---- Beat 1 Micro Strike Glint & Guard Deflection Shield anchored to Winner's Chest ----
    const showB1Slash = isBeat1Strike && bSec >= 0.45 && bSec <= 0.95;
    if (beat1SlashRef.current && wAnchor) {
      beat1SlashRef.current.visible = showB1Slash;
      if (showB1Slash) {
        const bp = (bSec - 0.45) / 0.5;
        beat1SlashRef.current.position.set(wAnchor.chest.x - dir * 0.25, wAnchor.chest.y, wAnchor.chest.z + 0.35);
        beat1SlashRef.current.rotation.set(0, 0, dir > 0 ? Math.PI + 0.32 : -0.32);
        resources.beat1SlashMat.uniforms.uTime.value = t;
        resources.beat1SlashMat.uniforms.uProgress.value = bp * 1.15;
        resources.beat1SlashMat.uniforms.uOpacity.value = Math.sin(bp * Math.PI) * 0.95;
        resources.beat1SlashMat.uniforms.uColorEdge.value.set(loser?.accentHex ?? '#38bdf8');
      }
    }
    const showB1Deflect = isBeat1Strike && bSec >= 0.54 && bSec <= 0.96;
    if (beat1DeflectRingRef.current && beat1DeflectRingMatRef.current && wAnchor) {
      beat1DeflectRingRef.current.visible = showB1Deflect;
      if (showB1Deflect) {
        const dp = (bSec - 0.54) / 0.42;
        beat1DeflectRingRef.current.position.set(wAnchor.chest.x + dir * 0.22, wAnchor.chest.y, wAnchor.chest.z + 0.38);
        beat1DeflectRingRef.current.scale.setScalar(0.35 + dp * 1.55);
        beat1DeflectRingMatRef.current.opacity = Math.max(0, (1 - dp) * 0.85);
      }
    }
    if (beat1FlashRef.current && beat1FlashMatRef.current && wAnchor) {
      const showF = isBeat1Strike && bSec >= 0.55 && bSec <= 0.72;
      beat1FlashRef.current.visible = showF;
      if (showF) {
        const fp = (bSec - 0.55) / 0.17;
        beat1FlashRef.current.position.set(wAnchor.chest.x + dir * 0.22, wAnchor.chest.y, wAnchor.chest.z + 0.38);
        beat1FlashRef.current.scale.setScalar(0.3 + fp * 1.1);
        beat1FlashMatRef.current.opacity = (1 - fp) * 0.92;
      }
    }

    // ---- Beat 2 Micro Counter Slash Glint & Hit Pop anchored to Loser's Chest ----
    const showB2Slash = isBeat2Strike && bSec >= 0.42 && bSec <= 0.95;
    if (beat2SlashRef.current && lAnchor) {
      beat2SlashRef.current.visible = showB2Slash;
      if (showB2Slash) {
        const bp = (bSec - 0.42) / 0.53;
        beat2SlashRef.current.position.set(lAnchor.chest.x - dir * 0.32, lAnchor.chest.y, lAnchor.chest.z + 0.36);
        beat2SlashRef.current.rotation.set(0, dir * 0.2, dir > 0 ? -0.35 : Math.PI + 0.35);
        resources.beat2SlashMat.uniforms.uTime.value = t;
        resources.beat2SlashMat.uniforms.uProgress.value = bp * 1.15;
        resources.beat2SlashMat.uniforms.uOpacity.value = Math.sin(bp * Math.PI) * 1.0;
        resources.beat2SlashMat.uniforms.uColorEdge.value.set(winner?.accentHex ?? '#f59e0b');
      }
    }
    const showB2Hit = isBeat2Strike && bSec >= 0.5 && bSec <= 0.88;
    if (beat2RingRef.current && beat2RingMatRef.current && lAnchor) {
      beat2RingRef.current.visible = showB2Hit;
      if (showB2Hit) {
        const dp = (bSec - 0.5) / 0.38;
        beat2RingRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.35);
        beat2RingRef.current.scale.setScalar(0.35 + dp * 1.85);
        beat2RingMatRef.current.color.set(winner?.accentHex ?? '#f59e0b');
        beat2RingMatRef.current.opacity = Math.max(0, (1 - dp) * 0.9);
      }
    }
    if (beat2FlashRef.current && beat2FlashMatRef.current && lAnchor) {
      const showF = isBeat2Strike && bSec >= 0.5 && bSec <= 0.68;
      beat2FlashRef.current.visible = showF;
      if (showF) {
        const fp = (bSec - 0.5) / 0.18;
        beat2FlashRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.35);
        beat2FlashRef.current.scale.setScalar(0.4 + fp * 1.35);
        beat2FlashMatRef.current.opacity = (1 - fp) * 0.92;
      }
    }

    if (!isActive || !winner || !winnerSide || !wAnchor || !lAnchor) {
      if (lightRef.current) {
        if (isBeat1Strike && bSec >= 0.52 && bSec <= 0.9 && wAnchor) {
          lightRef.current.position.set(wAnchor.chest.x, wAnchor.chest.y + 0.4, wAnchor.chest.z + 0.9);
          lightRef.current.color.set(loser?.accentHex ?? '#38bdf8');
          lightRef.current.intensity = 22 * Math.sin(((bSec - 0.52) / 0.38) * Math.PI);
        } else if (isBeat2Strike && bSec >= 0.48 && bSec <= 0.88 && lAnchor) {
          lightRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y + 0.4, lAnchor.chest.z + 0.9);
          lightRef.current.color.set(winner?.accentHex ?? '#f59e0b');
          lightRef.current.intensity = 30 * Math.sin(((bSec - 0.48) / 0.4) * Math.PI);
        } else {
          lightRef.current.intensity = 0;
        }
      }
      if (groundRingRef.current) groundRingRef.current.visible = false;
      if (coreFlashRef.current) coreFlashRef.current.visible = false;
      if (sparkPointsRef.current) sparkPointsRef.current.visible = false;
      if (arcGroupRef.current) arcGroupRef.current.visible = false;
      if (voidGroupRef.current) voidGroupRef.current.visible = false;
      if (furnaceGroupRef.current) furnaceGroupRef.current.visible = false;
      if (valkyrieGroupRef.current) valkyrieGroupRef.current.visible = false;
      if (arachnidGroupRef.current) arachnidGroupRef.current.visible = false;
      if (hazardGroupRef.current) hazardGroupRef.current.visible = false;
      return;
    }

    const impactMs = Math.max(800, winner.impactFrameTime);
    if (isBeat3PreCharge) {
      chargeElapsedRef.current = Math.min(0.42, chargeElapsedRef.current + delta * 0.3);
    } else {
      chargeElapsedRef.current += delta;
    }
    const chargeSec = chargeElapsedRef.current;
    const chargeP = isBeat3PreCharge
      ? Math.min(0.32, (bSec / 1.1) * 0.32)
      : Math.min(1, (chargeSec * 1000) / impactMs);

    if (impactElapsedRef.current < 90) {
      impactElapsedRef.current += delta;
    }
    const impSec = impactElapsedRef.current;
    const hasImpacted = impSec < 90 && (aftermathBeat === 'IMPACT_KO' || impactTriggered);
    const impDecay = hasImpacted ? Math.max(0, 1 - impSec / 1.15) : 0;
    const impNorm = hasImpacted ? Math.min(1, impSec / 0.8) : 0;

    // ---- Shared Dynamic Impact PointLight between Winner & Loser ----
    if (lightRef.current) {
      scratch.mid.lerpVectors(wAnchor.chest, lAnchor.chest, 0.58);
      lightRef.current.position.set(scratch.mid.x, scratch.mid.y + 0.65, scratch.mid.z + 0.9);
      lightRef.current.color.set(winner.accentHex);
      let targetIntensity = isBeat3PreCharge ? Math.min(20, (bSec / 1.1) * 20) : chargeP * 38;
      if (hasImpacted) {
        targetIntensity = impSec < 0.14 ? 96 : 96 * Math.max(0, 1 - (impSec - 0.14) / 1.05);
      }
      if (phase === 'VICTORY' && impSec > 1.2) {
        targetIntensity = 8 + Math.sin(t * 2.2) * 2.5;
      }
      lightRef.current.intensity = targetIntensity;
    }

    // ---- Shared Expanding Ground Shockwave Ring + Core Flash + Directional Sparks at Loser ----
    if (groundRingRef.current && groundRingMatRef.current) {
      const showRing = hasImpacted && impSec < 0.9;
      groundRingRef.current.visible = showRing;
      if (showRing) {
        groundRingRef.current.position.set(lAnchor.feet.x, 0.035, lAnchor.feet.z);
        const s = 0.28 + (1 - Math.pow(1 - impNorm, 2.7)) * 5.8;
        groundRingRef.current.scale.set(s, s, 1);
        groundRingMatRef.current.color.set(winner.accentHex);
        groundRingMatRef.current.opacity = Math.max(0, (1 - impNorm) * 0.92);
      }
    }

    if (coreFlashRef.current && coreFlashMatRef.current) {
      const showFlash = hasImpacted && impSec < 0.28;
      coreFlashRef.current.visible = showFlash;
      if (showFlash) {
        coreFlashRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.2);
        const fn = impSec / 0.28;
        coreFlashRef.current.scale.setScalar(0.55 + fn * 2.25);
        coreFlashMatRef.current.opacity = Math.max(0, (1 - fn) * 0.95);
      }
    }

    if (sparkPointsRef.current && sparkMatRef.current) {
      const showSparks = hasImpacted && impSec < 0.95;
      sparkPointsRef.current.visible = showSparks;
      if (showSparks) {
        sparkPointsRef.current.position.copy(lAnchor.chest);
        const attr = resources.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < SPARK_COUNT; i++) {
          const i3 = i * 3;
          arr[i3] += resources.sparkVel[i3] * dir * delta;
          arr[i3 + 1] += (resources.sparkVel[i3 + 1] - impSec * 12.5) * delta;
          arr[i3 + 2] += resources.sparkVel[i3 + 2] * delta;
        }
        attr.needsUpdate = true;
        scratch.colorTmp.set(winner.accentHex).lerp(scratch.white, 0.42);
        sparkMatRef.current.color.copy(scratch.colorTmp);
        sparkMatRef.current.opacity = Math.max(0, 1 - impSec / 0.95);
      }
    }

    // ---- 1. ARC VANGUARD / CRIMSON SOVEREIGN: Aura + Crescent Slash + Floor Ring ----
    if (arcGroupRef.current) {
      const showArc = winnerId === 'arc_vanguard' || winnerId === 'crimson_sovereign';
      arcGroupRef.current.visible = showArc;
      if (showArc) {
        if (arcAuraGroupRef.current) {
          arcAuraGroupRef.current.position.copy(wAnchor.chest);
        }
        const auraEnv = hasImpacted ? impDecay * 0.8 : Math.min(1, chargeP * 1.45);
        resources.arcAuraInner.uniforms.uTime.value = t;
        resources.arcAuraInner.uniforms.uIntensity.value = auraEnv * (0.85 + Math.sin(t * 16) * 0.15);
        resources.arcAuraOuter.uniforms.uTime.value = t * 0.8;
        resources.arcAuraOuter.uniforms.uIntensity.value = auraEnv * 0.95;

        const slashActive = chargeP > 0.7 || (hasImpacted && impSec < 0.55);
        if (arcSlashRef.current) {
          arcSlashRef.current.visible = slashActive;
          arcSlashRef.current.position.set(lAnchor.chest.x - dir * 0.35, lAnchor.chest.y + 0.05, lAnchor.chest.z + 0.38);
          arcSlashRef.current.rotation.set(0.1, dir * 0.25, dir > 0 ? -0.68 : Math.PI + 0.68);
          const sp = hasImpacted
            ? Math.min(1.15, 0.55 + impSec * 2.1)
            : Math.min(0.65, (chargeP - 0.7) * 2.2);
          resources.arcSlashMat.uniforms.uTime.value = t;
          resources.arcSlashMat.uniforms.uProgress.value = sp;
          resources.arcSlashMat.uniforms.uOpacity.value = hasImpacted
            ? Math.max(0, 1 - impSec / 0.55)
            : Math.min(1, (chargeP - 0.7) * 4);
        }
        if (arcFloorRingRef.current && arcFloorRingMatRef.current) {
          arcFloorRingRef.current.visible = hasImpacted && impSec < 0.85;
          if (hasImpacted) {
            arcFloorRingRef.current.position.set(lAnchor.feet.x, 0.045, lAnchor.feet.z);
            const gs = 0.4 + impNorm * 6.5;
            arcFloorRingRef.current.scale.set(gs, gs, 1);
            arcFloorRingMatRef.current.opacity = Math.max(0, (1 - impNorm) * 0.95);
          }
        }
      }
    }

    // ---- 2. VOID STRIKER / AMETHYST WRAITH / SOLAR CENTURION: 4 Portal Rings + 4 Live-Aimed Beams ----
    if (voidGroupRef.current) {
      const showVoid =
        winnerId === 'void_striker' || winnerId === 'amethyst_wraith' || winnerId === 'solar_centurion';
      voidGroupRef.current.visible = showVoid;
      if (showVoid) {
        const ringEnv = hasImpacted ? Math.max(0, 1 - impSec / 1.0) : Math.min(1, chargeP * 1.45);
        resources.voidRingMat.uniforms.uTime.value = t;
        resources.voidRingMat.uniforms.uIntensity.value = ringEnv * 1.2;

        const beamEnv = hasImpacted
          ? Math.max(0, 1 - impSec / 0.78)
          : chargeP > 0.72
            ? Math.min(1, (chargeP - 0.72) / 0.2)
            : 0;
        if (voidBeamGroupRef.current) {
          voidBeamGroupRef.current.visible = beamEnv > 0.01;
          resources.voidBeamOuter.uniforms.uTime.value = t;
          resources.voidBeamOuter.uniforms.uIntensity.value = beamEnv * 1.1;
          resources.voidBeamCore.uniforms.uTime.value = t;
          resources.voidBeamCore.uniforms.uIntensity.value = beamEnv * 1.35;
        }

        VOID_RING_LOCAL_OFFSETS.forEach(([ox, oy, oz], idx) => {
          scratch.start.set(
            wAnchor.chest.x + ox * dir,
            wAnchor.chest.y + oy,
            wAnchor.chest.z + oz,
          );
          const rMesh = voidRingRefs.current[idx];
          if (rMesh) {
            rMesh.position.copy(scratch.start);
            const s = (0.35 + ringEnv * 0.85) * (1 + Math.sin(t * 9 + idx) * 0.06);
            rMesh.scale.setScalar(s);
            rMesh.rotation.z = t * (idx % 2 === 0 ? 1.8 : -1.8);
          }
          const bGroup = voidBeamRefs.current[idx];
          if (bGroup && beamEnv > 0.01) {
            scratch.end.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + oz * 0.12);
            scratch.diff.subVectors(scratch.end, scratch.start);
            const len = Math.max(0.1, scratch.diff.length());
            scratch.mid.lerpVectors(scratch.start, scratch.end, 0.5);
            bGroup.position.copy(scratch.mid);
            bGroup.quaternion.setFromUnitVectors(UP_AXIS, scratch.diff.normalize());
            bGroup.scale.set(1, len, 1);
          }
        });
      }
    }

    // ---- 3. FURNACE BRUTE / CHROME KINETIC / TWIN INFERNO: Core Aura + Heatwave Rings + Beam + Embers ----
    if (furnaceGroupRef.current) {
      const showFurnace =
        winnerId === 'furnace_brute' || winnerId === 'chrome_kinetic' || winnerId === 'twin_inferno';
      furnaceGroupRef.current.visible = showFurnace;
      if (showFurnace) {
        const auraEnv = hasImpacted ? impDecay * 0.9 : Math.min(1, chargeP * 1.35);
        if (furnaceAuraRef.current) {
          furnaceAuraRef.current.position.copy(wAnchor.chest);
        }
        resources.furnaceAura.uniforms.uTime.value = t;
        resources.furnaceAura.uniforms.uIntensity.value = auraEnv * (1.05 + Math.sin(t * 19) * 0.14);

        resources.furnaceHeatRingMat.opacity = auraEnv * 0.46;
        furnaceHeatRingRefs.current.forEach((mesh, idx) => {
          if (!mesh) return;
          const cycle = (t * 1.8 + idx * 0.33) % 1;
          mesh.position.set(wAnchor.feet.x, 0.08 + idx * 0.45, wAnchor.feet.z);
          mesh.scale.setScalar(0.7 + cycle * 2.5);
        });

        const beamEnv = hasImpacted
          ? Math.max(0, 1 - impSec / 0.9)
          : chargeP > 0.72
            ? Math.min(1, (chargeP - 0.72) / 0.18)
            : 0;
        if (furnaceBeamGroupRef.current) {
          furnaceBeamGroupRef.current.visible = beamEnv > 0.01;
          if (beamEnv > 0.01) {
            scratch.diff.subVectors(lAnchor.chest, wAnchor.chest);
            const len = Math.max(0.2, scratch.diff.length());
            scratch.mid.lerpVectors(wAnchor.chest, lAnchor.chest, 0.5);
            furnaceBeamGroupRef.current.position.copy(scratch.mid);
            furnaceBeamGroupRef.current.quaternion.setFromUnitVectors(UP_AXIS, scratch.diff.normalize());
            furnaceBeamGroupRef.current.scale.set(1, len + 0.3, 1);
            resources.furnaceBeamOuter.uniforms.uTime.value = t;
            resources.furnaceBeamOuter.uniforms.uIntensity.value = beamEnv * 1.18;
            resources.furnaceBeamCore.uniforms.uTime.value = t;
            resources.furnaceBeamCore.uniforms.uIntensity.value = beamEnv * 1.3;
          }
        }

        if (furnaceEmberRef.current && furnaceEmberMatRef.current) {
          scratch.mid.lerpVectors(wAnchor.feet, lAnchor.feet, 0.5);
          furnaceEmberRef.current.position.set(scratch.mid.x, 0, scratch.mid.z);
          furnaceEmberMatRef.current.opacity = Math.max(auraEnv, beamEnv) * 0.95;
          const attr = resources.emberGeo.getAttribute('position') as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          for (let i = 0; i < EMBER_COUNT; i++) {
            const i3 = i * 3;
            arr[i3] += (0.65 * dir + Math.sin(t * 4 + i) * 0.65) * delta;
            arr[i3 + 1] += resources.emberSpeeds[i] * delta;
            if (arr[i3 + 1] > 3.6) {
              arr[i3] = resources.emberOrigins[i3];
              arr[i3 + 1] = 0.1;
              arr[i3 + 2] = resources.emberOrigins[i3 + 2];
            }
          }
          attr.needsUpdate = true;
        }
      }
    }

    // ---- 4. VALKYRIE WHIP: Hand-Anchored Curved Energy Whip Ribbon -> Loser Chest ----
    if (valkyrieGroupRef.current) {
      const showValk = winnerId === 'valkyrie_whip';
      valkyrieGroupRef.current.visible = showValk;
      if (showValk) {
        const coilEnv = hasImpacted ? Math.max(0, 1 - impSec / 0.5) : Math.min(1, chargeP * 1.4);
        if (valkyrieCoilRef.current) {
          valkyrieCoilRef.current.position.copy(wAnchor.handR);
          valkyrieCoilRef.current.rotation.z = t * 4.5;
          valkyrieCoilRef.current.scale.setScalar(0.55 + coilEnv * 0.65);
        }
        resources.valkyrieCoilMat.uniforms.uTime.value = t * 1.5;
        resources.valkyrieCoilMat.uniforms.uIntensity.value = coilEnv * 1.15;

        const whipEnv = hasImpacted
          ? Math.max(0, 1 - impSec / 0.62)
          : chargeP > 0.68
            ? Math.min(1, (chargeP - 0.68) / 0.16)
            : 0;
        if (valkyrieWhipRef.current) {
          valkyrieWhipRef.current.visible = whipEnv > 0.01;
          if (whipEnv > 0.01) {
            scratch.diff.subVectors(lAnchor.chest, wAnchor.handR);
            const len = Math.max(0.2, scratch.diff.length());
            valkyrieWhipRef.current.position.copy(wAnchor.handR);
            valkyrieWhipRef.current.quaternion.setFromUnitVectors(UP_AXIS, scratch.diff.normalize());
            valkyrieWhipRef.current.scale.set(1.2, len, 1.2);
            resources.valkyrieWhipMat.uniforms.uTime.value = t * 1.8;
            resources.valkyrieWhipMat.uniforms.uIntensity.value = whipEnv * 1.35;
          }
        }
        if (valkyrieFlashGroupRef.current) {
          valkyrieFlashGroupRef.current.visible = hasImpacted && impSec < 0.42;
          valkyrieFlashGroupRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.25);
          valkyrieFlashGroupRef.current.rotation.z = t * 6.0;
          const vOp = hasImpacted ? Math.max(0, 1 - impSec / 0.42) : 0;
          valkyrieSparkMatRef.current.forEach((m) => {
            if (m) m.opacity = vOp;
          });
        }
      }
    }

    // ---- 5. ARACHNID ASSASSIN / CYBER ONI: Afterimage Ghosts + Twin Cross-Slashes ----
    if (arachnidGroupRef.current) {
      const showArach = winnerId === 'arachnid_assassin' || winnerId === 'cyber_oni';
      arachnidGroupRef.current.visible = showArach;
      if (showArach) {
        const ghostEnv = hasImpacted
          ? Math.max(0, 1 - impSec / 0.7) * 0.75
          : chargeP > 0.32
            ? Math.min(1, (chargeP - 0.32) / 0.35)
            : 0;
        resources.arachnidGhostMat.uniforms.uTime.value = t;
        resources.arachnidGhostMat.uniforms.uOpacity.value = ghostEnv * 0.78;
        arachnidGhostRefs.current.forEach((g, idx) => {
          if (!g) return;
          const f = 0.18 + idx * 0.28;
          g.position.lerpVectors(wAnchor.root, lAnchor.root, f);
          g.position.z -= 0.06 * idx;
          g.visible = ghostEnv > 0.02;
        });

        const slashEnv = hasImpacted
          ? Math.max(0, 1 - impSec / 0.5)
          : chargeP > 0.78
            ? Math.min(1, (chargeP - 0.78) / 0.18)
            : 0;
        resources.arachnidSlashMat.uniforms.uTime.value = t;
        resources.arachnidSlashMat.uniforms.uProgress.value = hasImpacted
          ? Math.min(1.15, 0.52 + impSec * 2.4)
          : 0.52;
        resources.arachnidSlashMat.uniforms.uOpacity.value = slashEnv * 1.15;
        if (arachnidSlashARef.current) {
          arachnidSlashARef.current.visible = slashEnv > 0.01;
          arachnidSlashARef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.42);
        }
        if (arachnidSlashBRef.current) {
          arachnidSlashBRef.current.visible = slashEnv > 0.01;
          arachnidSlashBRef.current.position.set(lAnchor.chest.x, lAnchor.chest.y, lAnchor.chest.z + 0.44);
        }
      }
    }

    // ---- 6. HAZARD JUGGERNAUT / FROST COLOSSUS: Reactor/Cryo Aura + Dome & Ground Ring ----
    if (hazardGroupRef.current) {
      const showHaz = winnerId === 'hazard_juggernaut' || winnerId === 'frost_colossus';
      hazardGroupRef.current.visible = showHaz;
      if (showHaz) {
        const auraEnv = hasImpacted ? impDecay * 0.85 : Math.min(1, chargeP * 1.35);
        if (hazardAuraRef.current) {
          hazardAuraRef.current.position.copy(wAnchor.chest);
        }
        resources.hazardAura.uniforms.uTime.value = t;
        resources.hazardAura.uniforms.uIntensity.value = auraEnv * 1.1;

        if (hazardDomeRef.current) {
          const showDome = hasImpacted && impSec < 1.15;
          hazardDomeRef.current.visible = showDome;
          if (showDome) {
            hazardDomeRef.current.position.set(lAnchor.feet.x, 0.02, lAnchor.feet.z);
            const dn = impSec / 1.15;
            const s = 0.45 + (1 - Math.pow(1 - dn, 2.5)) * 4.9;
            hazardDomeRef.current.scale.set(s, s * 0.68, s);
            resources.hazardDomeMat.uniforms.uTime.value = t;
            resources.hazardDomeMat.uniforms.uOpacity.value = Math.max(0, (1 - dn) * 0.92);
          }
        }

        if (hazardRingRef.current && hazardRingMatRef.current) {
          hazardRingRef.current.visible = hasImpacted && impSec < 1.1;
          if (hasImpacted) {
            hazardRingRef.current.position.set(lAnchor.feet.x, 0.04, lAnchor.feet.z);
            const rn = Math.min(1, impSec / 1.1);
            const s = 0.5 + (1 - Math.pow(1 - rn, 2.2)) * 6.8;
            hazardRingRef.current.scale.set(s, s, 1);
            hazardRingMatRef.current.opacity = Math.max(0, (1 - rn) * 0.88);
          }
        }

        if (hazardMistRef.current && hazardMistMatRef.current) {
          const showMist = hasImpacted && impSec < 1.5;
          hazardMistRef.current.visible = showMist;
          if (showMist) {
            hazardMistRef.current.position.set(lAnchor.feet.x, 0.2, lAnchor.feet.z);
            const attr = resources.mistGeo.getAttribute('position') as THREE.BufferAttribute;
            const arr = attr.array as Float32Array;
            for (let i = 0; i < MIST_COUNT; i++) {
              const i3 = i * 3;
              arr[i3] += resources.mistDirs[i3] * delta;
              arr[i3 + 1] += resources.mistDirs[i3 + 1] * delta * 0.55;
              arr[i3 + 2] += resources.mistDirs[i3 + 2] * delta;
            }
            attr.needsUpdate = true;
            hazardMistMatRef.current.opacity = Math.max(0, (1 - impSec / 1.5) * 0.65);
          }
        }
      }
    }
  });

  if (!winner || !winnerSide) return null;

  return (
    <group>
      {/* Shared Dynamic Impact PointLight tinted to winner accentHex */}
      <pointLight
        ref={lightRef}
        color={winner.accentHex}
        intensity={0}
        distance={28}
        decay={1.45}
      />

      {/* Shared Expanding Ground Shockwave Ring at Loser's Feet */}
      <mesh ref={groundRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.72, 0.92, 56]} />
        <meshBasicMaterial
          ref={groundRingMatRef}
          color={winner.accentHex}
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Shared White-Hot Core Impact Flash */}
      <mesh ref={coreFlashRef} visible={false}>
        <sphereGeometry args={[0.48, 16, 16]} />
        <meshBasicMaterial
          ref={coreFlashMatRef}
          color="#ffffff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Shared Sharp Directional Spark Burst at Loser's Chest */}
      <points ref={sparkPointsRef} geometry={resources.sparkGeo} visible={false}>
        <pointsMaterial
          ref={sparkMatRef}
          map={particleTex}
          color="#ffffff"
          size={0.32}
          sizeAttenuation
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>

      {/* ============== BEAT 1 MICRO SLASH + WINNER GUARD DEFLECTION ============== */}
      <mesh
        ref={beat1SlashRef}
        geometry={resources.slashGeo}
        material={resources.beat1SlashMat}
        scale={[0.92, 0.92, 0.92]}
        visible={false}
      />
      <mesh ref={beat1DeflectRingRef} rotation={[0, Math.PI / 2, 0]} visible={false}>
        <ringGeometry args={[0.55, 0.72, 32]} />
        <meshBasicMaterial
          ref={beat1DeflectRingMatRef}
          color="#e0f2fe"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={beat1FlashRef} visible={false}>
        <sphereGeometry args={[0.38, 12, 12]} />
        <meshBasicMaterial
          ref={beat1FlashMatRef}
          color="#bae6fd"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* ============== BEAT 2 MICRO COUNTER SLASH + LOSER HIT POP ============== */}
      <mesh
        ref={beat2SlashRef}
        geometry={resources.slashGeo}
        material={resources.beat2SlashMat}
        scale={[1.08, 1.08, 1.08]}
        visible={false}
      />
      <mesh ref={beat2RingRef} visible={false}>
        <ringGeometry args={[0.45, 0.62, 36]} />
        <meshBasicMaterial
          ref={beat2RingMatRef}
          color={winner.accentHex}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={beat2FlashRef} visible={false}>
        <sphereGeometry args={[0.42, 12, 12]} />
        <meshBasicMaterial
          ref={beat2FlashMatRef}
          color="#ffffff"
          transparent
          opacity={0}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* ============== 1. ARC VANGUARD ============== */}
      <group ref={arcGroupRef} visible={false}>
        <group ref={arcAuraGroupRef}>
          <mesh material={resources.arcAuraInner}>
            <sphereGeometry args={[0.92, 24, 24]} />
          </mesh>
          <mesh scale={[1.18, 1.38, 1.18]} material={resources.arcAuraOuter}>
            <sphereGeometry args={[0.98, 24, 24]} />
          </mesh>
        </group>
        <mesh
          ref={arcSlashRef}
          geometry={resources.slashGeo}
          material={resources.arcSlashMat}
          scale={[1.45, 1.45, 1.45]}
          visible={false}
        />
        <mesh ref={arcFloorRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <ringGeometry args={[0.8, 1.0, 56]} />
          <meshBasicMaterial
            ref={arcFloorRingMatRef}
            color="#38bdf8"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* ============== 2. VOID STRIKER ============== */}
      <group ref={voidGroupRef} visible={false}>
        {VOID_RING_LOCAL_OFFSETS.map((_, idx) => (
          <mesh
            key={`void-ring-${idx}`}
            ref={(el) => {
              voidRingRefs.current[idx] = el;
            }}
            rotation={[0, Math.PI / 2, 0]}
            material={resources.voidRingMat}
          >
            <planeGeometry args={[0.82, 0.82]} />
          </mesh>
        ))}
        <group ref={voidBeamGroupRef} visible={false}>
          {VOID_RING_LOCAL_OFFSETS.map((_, idx) => (
            <group
              key={`void-beam-${idx}`}
              ref={(el) => {
                voidBeamRefs.current[idx] = el;
              }}
            >
              <mesh material={resources.voidBeamOuter}>
                <cylinderGeometry args={[0.14, 0.11, 1, 12, 1, true]} />
              </mesh>
              <mesh material={resources.voidBeamCore}>
                <cylinderGeometry args={[0.055, 0.045, 1, 10, 1, true]} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* ============== 3. FURNACE BRUTE ============== */}
      <group ref={furnaceGroupRef} visible={false}>
        <mesh ref={furnaceAuraRef} scale={[1.15, 1.32, 1.15]} material={resources.furnaceAura}>
          <sphereGeometry args={[1.05, 24, 24]} />
        </mesh>
        {[0, 1, 2].map((idx) => (
          <mesh
            key={`heat-ring-${idx}`}
            ref={(el) => {
              furnaceHeatRingRefs.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            material={resources.furnaceHeatRingMat}
          >
            <ringGeometry args={[0.72, 0.88, 40]} />
          </mesh>
        ))}
        <group ref={furnaceBeamGroupRef} visible={false}>
          <mesh material={resources.furnaceBeamOuter}>
            <cylinderGeometry args={[0.42, 0.58, 1, 16, 1, true]} />
          </mesh>
          <mesh material={resources.furnaceBeamCore}>
            <cylinderGeometry args={[0.16, 0.24, 1, 12, 1, true]} />
          </mesh>
        </group>
        <points ref={furnaceEmberRef} geometry={resources.emberGeo}>
          <pointsMaterial
            ref={furnaceEmberMatRef}
            map={particleTex}
            color="#ff9922"
            size={0.28}
            sizeAttenuation
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      </group>

      {/* ============== 4. VALKYRIE WHIP ============== */}
      <group ref={valkyrieGroupRef} visible={false}>
        <mesh ref={valkyrieCoilRef} rotation={[0, Math.PI / 2, 0]} material={resources.valkyrieCoilMat}>
          <planeGeometry args={[1.05, 1.05]} />
        </mesh>
        <mesh
          ref={valkyrieWhipRef}
          geometry={resources.whipGeo}
          material={resources.valkyrieWhipMat}
          visible={false}
        />
        <group ref={valkyrieFlashGroupRef} visible={false}>
          {[0, Math.PI / 3, (Math.PI * 2) / 3].map((ang, i) => (
            <mesh key={`vflash-${i}`} rotation={[0, 0, ang]}>
              <planeGeometry args={[0.14, 2.35]} />
              <meshBasicMaterial
                ref={(el) => {
                  valkyrieSparkMatRef.current[i] = el;
                }}
                color="#f472b6"
                transparent
                opacity={0.95}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* ============== 5. ARACHNID ASSASSIN ============== */}
      <group ref={arachnidGroupRef} visible={false}>
        {[0, 1, 2].map((idx) => (
          <group
            key={`ghost-${idx}`}
            ref={(el) => {
              arachnidGhostRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh position={[0, 1.32, 0]} material={resources.arachnidGhostMat}>
              <capsuleGeometry args={[0.34, 1.05, 6, 12]} />
            </mesh>
            <mesh position={[0.06, 2.08, 0]} material={resources.arachnidGhostMat}>
              <octahedronGeometry args={[0.24, 0]} />
            </mesh>
          </group>
        ))}
        <mesh
          ref={arachnidSlashARef}
          geometry={resources.slashGeo}
          material={resources.arachnidSlashMat}
          rotation={[0, 0.18, 0.66]}
          scale={[1.28, 1.15, 1.15]}
          visible={false}
        />
        <mesh
          ref={arachnidSlashBRef}
          geometry={resources.slashGeo}
          material={resources.arachnidSlashMat}
          rotation={[0, 0.18, -0.66]}
          scale={[1.28, 1.15, 1.15]}
          visible={false}
        />
      </group>

      {/* ============== 6. HAZARD JUGGERNAUT ============== */}
      <group ref={hazardGroupRef} visible={false}>
        <mesh ref={hazardAuraRef} scale={[1.2, 1.35, 1.2]} material={resources.hazardAura}>
          <sphereGeometry args={[1.05, 24, 24]} />
        </mesh>
        <mesh ref={hazardDomeRef} material={resources.hazardDomeMat} visible={false}>
          <sphereGeometry args={[1.0, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh ref={hazardRingRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <ringGeometry args={[0.76, 1.0, 56]} />
          <meshBasicMaterial
            ref={hazardRingMatRef}
            color="#84cc16"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <points ref={hazardMistRef} geometry={resources.mistGeo} visible={false}>
          <pointsMaterial
            ref={hazardMistMatRef}
            map={particleTex}
            color="#84cc16"
            size={1.45}
            sizeAttenuation
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      </group>
    </group>
  );
}
