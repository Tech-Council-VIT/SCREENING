import * as THREE from 'three';
import { Effect } from 'postprocessing';
import { wrapEffect } from '@react-three/postprocessing';

/** Deterministic PRNG for consistent procedural maps and skyline layout */
export function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm2D(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return val;
}

/** Converts a scalar heightfield Float32Array into a tangent-space normal CanvasTexture */
function heightfieldToNormalCanvas(
  height: Float32Array,
  size: number,
  strength: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sobel filter for crisp micro-bevels & deep structural cracks
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export interface BridgeDeckTextures {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

/**
 * Clean, dark wet cyberpunk asphalt PBR set (zero TV-static speckle):
 * smooth low-frequency damp puddles, matte charcoal albedo (#0B0D12 - #12151C),
 * subtle low-relief normal map, roughness strictly clamped to [0.18, 0.72],
 * and soft dark baked AO along curbs, guardrails, center divider, and expansion joints.
 */
export function createBridgeDeckTextures(): BridgeDeckTextures {
  const size = 512;
  const rand = seededRandom(4219);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const height = new Float32Array(size * size);
  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const pIdx = idx * 4;
      const nx = x / size;
      const ny = y / size;

      // Smooth low-frequency damp puddle shapes (NO high-frequency white grit noise)
      const coarse = fbm2D(nx * 3.5, ny * 3.5, 3);
      const subtleWear = fbm2D(nx * 9, ny * 9, 2);
      const puddleMask = Math.max(0, Math.min(1, (coarse - 0.45) * 3.2));

      // Clean transverse expansion joints & recessed center divider channel
      const jointDist = Math.abs((ny * 2) % 1 - 0.5);
      const isJoint = jointDist > 0.492;
      const jointDepth = isJoint ? -0.26 : jointDist > 0.48 ? -0.08 : 0;

      const centerDist = Math.abs(nx - 0.5);
      const isCenterSeam = centerDist < 0.012;
      const seamDepth = isCenterSeam ? -0.2 : centerDist < 0.024 ? -0.06 : 0;

      const edgeDist = Math.min(nx, 1 - nx);

      // Gentle low-relief heightfield (prevents glittery specular micro-normals)
      height[idx] = 0.5 + (subtleWear - 0.5) * 0.06 + (coarse - 0.5) * 0.05 + jointDepth + seamDepth;

      // Deep matte charcoal albedo strictly inside #0B0D12 -> #12151C (no white speckling)
      const puddleDark = 1 - puddleMask * 0.24;
      let rCol = (11 + subtleWear * 6) * puddleDark;
      let gCol = (13 + subtleWear * 7) * puddleDark;
      let bCol = (18 + subtleWear * 9) * puddleDark;

      // Soft dark damp shading along side curbs
      if (edgeDist < 0.1) {
        const edgeFade = 0.72 + (edgeDist / 0.1) * 0.28;
        rCol *= edgeFade;
        gCol *= edgeFade;
        bCol *= edgeFade;
      }

      if (isJoint || isCenterSeam) {
        rCol *= 0.6;
        gCol *= 0.62;
        bCol *= 0.66;
      }

      cImg.data[pIdx] = Math.round(Math.max(8, Math.min(24, rCol)));
      cImg.data[pIdx + 1] = Math.round(Math.max(10, Math.min(28, gCol)));
      cImg.data[pIdx + 2] = Math.round(Math.max(14, Math.min(34, bCol)));
      cImg.data[pIdx + 3] = 255;

      // Roughness strictly clamped to [0.18, 0.72] — smooth wet puddles vs damp asphalt
      let rough = 0.64 - puddleMask * 0.42 + (subtleWear - 0.5) * 0.08;
      if (isJoint) rough = 0.26;
      if (edgeDist < 0.08) rough = Math.max(rough, 0.62);
      rough = Math.max(0.18, Math.min(0.72, rough));
      const rByte = Math.round(rough * 255);
      rImg.data[pIdx] = rByte;
      rImg.data[pIdx + 1] = rByte;
      rImg.data[pIdx + 2] = rByte;
      rImg.data[pIdx + 3] = 255;

      // Soft, high-contrast AO along side curbs, guardrails, center divider, and joints
      let ao = 0.96;
      if (edgeDist < 0.11) ao *= 0.36 + (edgeDist / 0.11) * 0.64;
      if (isJoint) ao *= 0.46;
      else if (jointDist > 0.468) ao *= 0.78;
      if (isCenterSeam) ao *= 0.52;
      const aByte = Math.round(Math.max(48, Math.min(255, ao * 255)));
      aImg.data[pIdx] = aByte;
      aImg.data[pIdx + 1] = aByte;
      aImg.data[pIdx + 2] = aByte;
      aImg.data[pIdx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  // Restrained, soft asphalt expansion fissures (subtle depth, zero glossy glitter)
  const drawCrack = (startX: number, startY: number, angle: number, length: number, depth: number) => {
    let cx = startX;
    let cy = startY;
    let dir = angle;
    for (let s = 0; s < length; s++) {
      dir += (rand() - 0.5) * 0.4;
      cx += Math.cos(dir) * 2.4;
      cy += Math.sin(dir) * 2.4;
      const wx = ((Math.round(cx) % size) + size) % size;
      const wy = ((Math.round(cy) % size) + size) % size;
      height[wy * size + wx] -= depth * 0.5;
      cCtx.fillStyle = `rgba(6, 8, 12, ${0.42 * depth})`;
      cCtx.fillRect(wx, wy, 2, 2);
      aCtx.fillStyle = `rgba(56, 56, 56, ${0.55 * depth})`;
      aCtx.fillRect(wx, wy, 2, 2);
    }
  };

  for (let i = 0; i < 8; i++) {
    drawCrack(rand() * size, rand() * size, rand() * Math.PI * 2, 24 + rand() * 34, 0.42);
  }

  // Crisp, continuous subtle weathered shoulder lines & muted center lane markers
  cCtx.fillStyle = 'rgba(130, 152, 174, 0.22)';
  cCtx.fillRect(size * 0.088, 0, 4, size);
  cCtx.fillRect(size * 0.912 - 4, 0, 4, size);
  cCtx.fillStyle = 'rgba(120, 148, 172, 0.14)';
  cCtx.fillRect(size * 0.478, 0, 2, size);
  cCtx.fillRect(size * 0.522 - 2, 0, 2, size);

  // Subtle Sobel normal strength (0.9 vs old 3.6) for smooth mid-range wet asphalt
  const normalCanvas = heightfieldToNormalCanvas(height, size, 0.9);

  const setup = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 4);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    colorMap: setup(colorCanvas, true),
    normalMap: setup(normalCanvas, false),
    roughnessMap: setup(roughCanvas, false),
    aoMap: setup(aoCanvas, false),
  };
}

export interface WeatheredSteelTextures {
  colorMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

/** Weathered riveted industrial gunmetal steel (#181B22) for trusses & guardrails */
export function createWeatheredSteelTextures(): WeatheredSteelTextures {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d')!;
  const height = new Float32Array(size * size);
  const rand = seededRandom(3107);

  cCtx.fillStyle = '#181B22';
  cCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const n = fbm2D((x / size) * 8, (y / size) * 8, 3);
      const grime = valueNoise2D((x / size) * 32, (y / size) * 6); // vertical rain streaks
      height[idx] = 0.5 + (n - 0.5) * 0.25 + (grime - 0.5) * 0.1;

      const v = Math.round(22 + n * 18 - grime * 8);
      cCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 11})`;
      cCtx.fillRect(x, y, 1, 1);
    }
  }

  // Steel plate seams & peeling wear
  cCtx.strokeStyle = 'rgba(8, 10, 14, 0.72)';
  cCtx.lineWidth = 3;
  for (let p = 0; p < size; p += 64) {
    cCtx.beginPath();
    cCtx.moveTo(0, p);
    cCtx.lineTo(size, p);
    cCtx.stroke();
    cCtx.beginPath();
    cCtx.moveTo(p, 0);
    cCtx.lineTo(p, size);
    cCtx.stroke();
    for (let x = 0; x < size; x++) height[p * size + x] -= 0.4;
    for (let y = 0; y < size; y++) height[y * size + p] -= 0.4;
  }

  // Rivets along seams
  for (let py = 0; py < size; py += 64) {
    for (let px = 0; px < size; px += 16) {
      const rx = (px + 8) % size;
      const ry = (py + 8) % size;
      height[ry * size + rx] += 0.65;
      if (rx + 1 < size) height[ry * size + rx + 1] += 0.45;
      cCtx.fillStyle = 'rgba(65, 76, 94, 0.42)';
      cCtx.fillRect(rx, ry, 2, 2);
    }
  }

  // Frost speckles & peeling primer edge highlights
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    cCtx.fillStyle =
      i % 4 === 0
        ? 'rgba(175, 205, 232, 0.16)'
        : 'rgba(110, 72, 48, 0.12)';
    cCtx.fillRect(x, y, 2 + rand() * 3, 1 + rand() * 2);
  }

  const normalCanvas = heightfieldToNormalCanvas(height, size, 2.8);
  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(2, 4);
  colorMap.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(2, 4);

  return { colorMap, normalMap };
}

export interface CyberCityFacadeTextures {
  emissiveMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

/** Multi-tone hard-surface mechanical skyscraper facade + bevel normal map */
export function createCyberCityFacadeTextures(): CyberCityFacadeTextures {
  const w = 256;
  const h = 512;
  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ctx = emCanvas.getContext('2d')!;
  const height = new Float32Array(w * h);
  const rand = seededRandom(8831);

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const cols = 12;
  const rows = 44;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    const isMechBand = r % 9 === 0;
    const floorProb = isMechBand ? 0.03 : 0.1 + rand() * 0.28;
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * cellW);
      const y0 = Math.floor(r * cellH);
      // Recessed window micro-bevel heightfield
      for (let y = y0 + 2; y < Math.min(h, y0 + cellH - 2); y++) {
        for (let x = x0 + 2; x < Math.min(w, x0 + cellW - 2); x++) {
          height[y * w + x] = isMechBand ? 0.85 : 0.25;
        }
      }
      if (!isMechBand && rand() < floorProb) {
        const tone = rand();
        if (tone < 0.42) {
          ctx.fillStyle = `rgba(170, 212, 240, ${0.35 + rand() * 0.48})`;
        } else if (tone < 0.68) {
          ctx.fillStyle = `rgba(0, 240, 255, ${0.38 + rand() * 0.5})`; // #00F0FF cyan
        } else if (tone < 0.86) {
          ctx.fillStyle = `rgba(168, 85, 247, ${0.32 + rand() * 0.48})`; // #A855F7 violet
        } else {
          ctx.fillStyle = `rgba(245, 158, 11, ${0.35 + rand() * 0.5})`; // #F59E0B amber
        }
        ctx.fillRect(x0 + 3, y0 + 3, cellW - 6, cellH - 5);
      }
    }
  }

  const normalCanvas = heightfieldToNormalCanvas(height, 256, 2.1);
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;

  return { emissiveMap, normalMap };
}

export interface FresnelRimUniforms {
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uFrostAmount: { value: number };
}

/**
 * Injects view-dependent icy Fresnel rim-lighting + upward-facing winter frost accumulation
 * into any MeshStandardMaterial via onBeforeCompile while preserving full PBR shadows.
 */
export function applyFresnelRimShader(
  material: THREE.MeshStandardMaterial,
  initialHex: string,
  initialStrength = 1.15,
  frostAmount = 0.24,
): FresnelRimUniforms {
  const uniforms: FresnelRimUniforms = {
    uRimColor: { value: new THREE.Color(initialHex) },
    uRimStrength: { value: initialStrength },
    uFrostAmount: { value: frostAmount },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uFrostAmount = uniforms.uFrostAmount;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBridgeWorldNormal;
        varying vec3 vBridgeWorldPos;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vBridgeWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 _bridgeWp = modelMatrix * vec4(transformed, 1.0);
        vBridgeWorldPos = _bridgeWp.xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uFrostAmount;
        varying vec3 vBridgeWorldNormal;
        varying vec3 vBridgeWorldPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 _wN = normalize(vBridgeWorldNormal);
        vec3 _viewDir = normalize(cameraPosition - vBridgeWorldPos);
        float _fresnel = pow(1.0 - max(dot(_wN, _viewDir), 0.0), 2.8);
        float _topFrost = smoothstep(0.58, 0.92, _wN.y) * uFrostAmount;
        gl_FragColor.rgb += uRimColor * _fresnel * uRimStrength;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.72, 0.85, 0.96) * 0.42, _topFrost);
        #include <dithering_fragment>`,
      );
  };

  material.customProgramCacheKey = () => `bridge-fresnel-${initialHex}`;
  material.needsUpdate = true;
  return uniforms;
}

/** Custom GLSL Volumetric Ground Mist with animated 3D Perlin-style fBM noise */
export function createVolumetricMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDensity: { value: 0.24 },
      uTintA: { value: new THREE.Color('#6ca8d4') },
      uTintB: { value: new THREE.Color('#182438') },
      uSeed: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDensity;
      uniform vec3 uTintA;
      uniform vec3 uTintB;
      uniform float uSeed;
      varying vec2 vUv;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.03 + vec3(1.7, 9.2, 4.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = vUv;
        float n = fbm(vec3(uv.x * 3.4 + uTime * 0.08 + uSeed, uv.y * 2.2, uTime * 0.06 + uSeed));
        float radialX = smoothstep(0.0, 0.25, uv.x) * smoothstep(1.0, 0.75, uv.x);
        float verticalY = smoothstep(0.0, 0.35, uv.y) * smoothstep(1.0, 0.12, uv.y);
        float alpha = pow(n, 1.35) * radialX * verticalY * uDensity;
        vec3 col = mix(uTintB, uTintA, smoothstep(0.28, 0.78, n));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Custom GLSL Crepuscular Volumetric God Rays piercing through steel bridge trusses */
export function createGodRayMaterial(colorHex = '#8fd4ff'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.09 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float edgeSoft = pow(abs(dot(vNormalV, viewDir)), 1.45);
        float streak = 0.72 + 0.28 * sin(vUv.x * 28.0 + uTime * 0.45) * sin(vUv.y * 9.0 - uTime * 0.25);
        float vertFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.2, vUv.y);
        float alpha = edgeSoft * vertFade * streak * uOpacity;
        gl_FragColor = vec4(uColor * 1.4, alpha);
      }
    `,
  });
}

/** High-intensity HDR flickering industrial flare / fire stack shader (Emission 12+) */
export function createFlareFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 12.5 },
      uOffset: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uOffset;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 11.0 + uOffset + uv.y * 5.0) * 0.16 * uv.y;
        pos.x += sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uOffset;
      varying vec2 vUv;

      float h2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float n2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x),
                   mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 uv = vUv;
        float flame = n2(vec2(uv.x * 4.0 + uOffset, uv.y * 5.0 - uTime * 8.5));
        float shape = smoothstep(0.55, 0.05, abs(uv.x - 0.5)) * smoothstep(1.0, 0.06, uv.y);
        float core = smoothstep(0.0, 0.35, shape * (0.55 + flame * 0.95));
        float flicker = 0.8 + 0.25 * sin(uTime * 27.0 + uOffset * 3.1);
        vec3 col = mix(vec3(1.0, 0.27, 0.0), vec3(1.0, 0.58, 0.06), smoothstep(0.25, 0.72, core));
        col = mix(col, vec3(1.0, 0.94, 0.72), smoothstep(0.75, 1.0, core));
        gl_FragColor = vec4(col * uIntensity * flicker * 0.22, core * 0.92);
      }
    `,
  });
}

const MOTION_BLUR_FRAG = /* glsl */ `
  uniform vec2 uVelocity;
  uniform float uRadial;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    float speed = length(uVelocity) + abs(uRadial);
    if (speed < 0.0004) {
      outputColor = inputColor;
      return;
    }

    vec2 toCenter = uv - 0.5;
    vec2 dir = clamp(uVelocity + toCenter * uRadial, vec2(-0.045), vec2(0.045));
    vec4 acc = inputColor;
    float weightSum = 1.0;

    for (int i = 1; i <= 7; i++) {
      float t = (float(i) / 7.0) - 0.5;
      vec2 sampleUv = clamp(uv + dir * t, vec2(0.001), vec2(0.999));
      float w = 1.0 - abs(t) * 0.75;
      acc += texture2D(inputBuffer, sampleUv) * w;
      weightSum += w;
    }

    outputColor = acc / weightSum;
  }
`;

export class CameraMotionBlurEffect extends Effect {
  constructor() {
    super('CameraMotionBlurEffect', MOTION_BLUR_FRAG, {
      uniforms: new Map<string, THREE.Uniform<THREE.Vector2 | number>>([
        ['uVelocity', new THREE.Uniform(new THREE.Vector2(0, 0))],
        ['uRadial', new THREE.Uniform(0)],
      ]),
    });
  }

  public setMotion(vx: number, vy: number, radial: number): void {
    const vel = this.uniforms.get('uVelocity')!.value as THREE.Vector2;
    vel.set(vx, vy);
    this.uniforms.get('uRadial')!.value = radial;
  }
}

export const CameraMotionBlur = wrapEffect(CameraMotionBlurEffect);
