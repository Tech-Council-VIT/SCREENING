import { Component, Suspense, useEffect, useMemo, useRef, type ErrorInfo, type ReactNode, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Fighter } from '../data/roster';
import type { AftermathBeat, IdleStyle, MatchPhase, PlayerSide } from '../lib/stageChannel';

export interface FighterWorldAnchor {
  root: THREE.Vector3;
  chest: THREE.Vector3;
  handR: THREE.Vector3;
  feet: THREE.Vector3;
}

export interface FighterStage3DProps {
  fighter: Fighter;
  side: PlayerSide;
  phase: MatchPhase;
  aftermathBeat: AftermathBeat;
  isWinner: boolean;
  isLoser: boolean;
  impactTriggered: boolean;
  impactTriggerKey: number;
  phaseSeq: number;
  idleStyle: IdleStyle;
  anchorRef?: RefObject<FighterWorldAnchor>;
}

const DESAT_GRAY = new THREE.Color('#272d38');

/** Module-level singleton radial contact shadow texture (safe under React 19 StrictMode) */
let cachedContactShadowTex: THREE.CanvasTexture | null = null;

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedContactShadowTex = tex;
  return tex;
}

function findClip(
  names: string[],
  preferred: string,
  regex: RegExp,
  fallbackIndex?: number,
): string | null {
  if (names.length === 0) return null;
  const prefLower = preferred.toLowerCase();
  const exact = names.find((n) => n.toLowerCase() === prefLower);
  if (exact) return exact;
  const matched = names.find((n) => regex.test(n));
  if (matched) return matched;
  if (typeof fallbackIndex === 'number' && names[fallbackIndex]) {
    return names[fallbackIndex];
  }
  return null;
}

interface FighterErrorBoundaryProps {
  fighterId: string;
  modelUrl: string;
  fallback: ReactNode;
  children: ReactNode;
}

class FighterErrorBoundary extends Component<
  FighterErrorBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      '[FighterStage3D] Failed to load/render GLB:',
      this.props.fighterId,
      this.props.modelUrl,
      error,
      info,
    );
  }

  componentDidUpdate(prevProps: FighterErrorBoundaryProps) {
    if (this.state.hasError && prevProps.modelUrl !== this.props.modelUrl) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface ClonedMaterialMeta {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseMetalness: number;
  baseRoughness: number;
}

function GlbFighterRig({
  fighter,
  side,
  phase,
  aftermathBeat,
  isWinner,
  isLoser,
  impactTriggered,
  impactTriggerKey,
  phaseSeq,
  idleStyle,
  anchorRef,
}: FighterStage3DProps) {
  const { gl } = useThree();
  // All 6 fighter .glb files are uncompressed binary glTF — disable unused Draco/Meshopt CDN loaders
  const gltf = useGLTF(fighter.modelUrl, false, false);
  const rootPosRef = useRef<THREE.Group | null>(null);
  const motionRef = useRef<THREE.Group | null>(null);
  const breathRef = useRef<THREE.Group | null>(null);
  const defeatedAtRef = useRef<number | null>(null);
  const beatStartTimeRef = useRef<number | null>(null);
  const prevBeatRef = useRef<AftermathBeat>('IDLE');
  const hitstopTimerRef = useRef<number>(0);
  const prevImpactKeyRef = useRef<number>(impactTriggerKey);
  const lastTriggerKeyRef = useRef<string>('');
  const currentClipRef = useRef<string | null>(null);

  // Clone skeleton, locate key bones & enforce PBR texture realism independently per instance
  const { clonedScene, normScale, normOffset, materialMetas, boneCount, chestBone, handRBone } =
    useMemo(() => {
      const cloned = cloneSkeleton(gltf.scene);
      const metas: ClonedMaterialMeta[] = [];
      const maxAniso = Math.min(16, gl.capabilities.getMaxAnisotropy());
      let bones = 0;
      let foundChest: THREE.Object3D | null = null;
      let foundHandR: THREE.Object3D | null = null;

      const normalizeColorTex = (tex: THREE.Texture | null) => {
        if (!tex) return;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      };
      const normalizeDataTex = (tex: THREE.Texture | null) => {
        if (!tex) return;
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      };

      cloned.traverse((obj: THREE.Object3D) => {
        if ((obj as THREE.Bone).isBone) {
          bones += 1;
          const bName = obj.name || '';
          if (!foundChest && /^(chest|spine_?0?2|spine|upperchest|torso)$/i.test(bName)) {
            foundChest = obj;
          }
          if (!foundHandR && /^(hand[._]?r|righthand|weapon|whip_bone_01)$/i.test(bName)) {
            foundHandR = obj;
          }
        }
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const cloneMat = (mat: THREE.Material): THREE.Material => {
            const clonedMat = mat.clone();
            if (
              clonedMat instanceof THREE.MeshStandardMaterial ||
              clonedMat instanceof THREE.MeshPhysicalMaterial
            ) {
              // PBR realism: SRGB for color/emissive, Linear for data maps, max anisotropy
              normalizeColorTex(clonedMat.map);
              normalizeColorTex(clonedMat.emissiveMap);
              normalizeDataTex(clonedMat.normalMap);
              normalizeDataTex(clonedMat.roughnessMap);
              normalizeDataTex(clonedMat.metalnessMap);
              normalizeDataTex(clonedMat.aoMap);
              clonedMat.envMapIntensity = 1.05;

              metas.push({
                material: clonedMat,
                baseColor: clonedMat.color.clone(),
                baseEmissive: clonedMat.emissive.clone(),
                baseEmissiveIntensity: clonedMat.emissiveIntensity,
                baseMetalness: clonedMat.metalness,
                baseRoughness: clonedMat.roughness,
              });
            }
            return clonedMat;
          };

          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(cloneMat);
          } else if (mesh.material) {
            mesh.material = cloneMat(mesh.material);
          }
        }
      });

      // Auto-normalize standing height & plant feet flush at y = 0 on the bridge deck
      cloned.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cloned);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const safeHeight = size.y > 0.01 ? size.y : 1;
      const scale = fighter.heightScale / safeHeight;
      const offset: [number, number, number] = [
        -center.x * scale,
        -box.min.y * scale,
        -center.z * scale,
      ];

      return {
        clonedScene: cloned,
        normScale: scale,
        normOffset: offset,
        materialMetas: metas,
        boneCount: bones,
        chestBone: foundChest as THREE.Object3D | null,
        handRBone: foundHandR as THREE.Object3D | null,
      };
    }, [gltf.scene, fighter.heightScale, gl]);

  // Bind THREE.AnimationMixer DIRECTLY to clonedScene (fixes SkeletonUtils.clone T-pose bug!)
  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);
  const { actions, names } = useMemo(() => {
    const map: Record<string, THREE.AnimationAction> = {};
    const list: string[] = [];
    for (const clip of gltf.animations) {
      map[clip.name] = mixer.clipAction(clip, clonedScene);
      list.push(clip.name);
    }
    return { actions: map, names: list };
  }, [gltf.animations, mixer, clonedScene]);

  // StrictMode-safe cleanup: stop actions and reset refs without disposing useMemo resources
  useEffect(() => {
    return () => {
      mixer.stopAllAction();
      lastTriggerKeyRef.current = '';
      currentClipRef.current = null;
    };
  }, [mixer]);

  const idleClip = useMemo(
    () =>
      findClip(
        names,
        fighter.clips.idle,
        /^(basic|idle|stance)$|idle|basic|stance|loop|stand|breath|combat/i,
        0,
      ),
    [names, fighter.clips.idle],
  );
  const baseClip = useMemo(
    () =>
      findClip(
        names,
        fighter.clips.base,
        /^base$|_base$|attack|strike|combo/i,
      ) ?? idleClip,
    [names, fighter.clips.base, idleClip],
  );
  const finisherClip = useMemo(
    () =>
      findClip(
        names,
        fighter.clips.finisher,
        /^finisher$|_finisher$|finisher|special|ult|super/i,
        names.length > 1 ? 1 : 0,
      ),
    [names, fighter.clips.finisher],
  );
  const defeatClip = useMemo(
    () =>
      findClip(
        names,
        fighter.clips.defeat,
        /^defeat$|_defeat$|defeat|ko|knock|hit|death|fall|down/i,
      ),
    [names, fighter.clips.defeat],
  );

  // Log available glTF animation clips, bone count & resolved mappings once per model load
  useEffect(() => {
    console.info(
      `[FighterStage3D] ${side} (${fighter.id}) bones=${boneCount} clips:`,
      names,
      '→ mapped:',
      { basic: idleClip, base: baseClip, finisher: finisherClip, defeat: defeatClip },
    );
  }, [fighter.id, side, boneCount, names, idleClip, baseClip, finisherClip, defeatClip]);

  // Unified sequential 6-beat animation intent — preserves LoopOnce playback across transitions
  const isDefeatedNow =
    isLoser &&
    (phase === 'VICTORY' ||
      (phase === 'FINISHER' && (aftermathBeat === 'IMPACT_KO' || impactTriggered)));
  const isWinnerFinisher =
    isWinner &&
    (phase === 'VICTORY' ||
      (phase === 'FINISHER' &&
        (aftermathBeat === 'BEAT_3_FINISHER_KO' || aftermathBeat === 'IMPACT_KO')));
  const isBeat1LoserAttack =
    isLoser && phase === 'FINISHER' && aftermathBeat === 'BEAT_1_LOSER_ATTACK';
  const isBeat2WinnerAttack =
    isWinner && phase === 'FINISHER' && aftermathBeat === 'BEAT_2_WINNER_ATTACK';
  const isExecutingFinisher =
    isWinner &&
    phase === 'FINISHER' &&
    aftermathBeat === 'BEAT_3_FINISHER_KO';

  const animIntent: 'breathe' | 'basic_loop' | 'basic_once' | 'finisher' | 'defeat' =
    isDefeatedNow
      ? 'defeat'
      : isWinnerFinisher
        ? 'finisher'
        : isBeat1LoserAttack || isBeat2WinnerAttack
          ? 'basic_once'
          : phase === 'FINISHER'
            ? 'breathe'
            : idleStyle === 'breathe'
              ? 'breathe'
              : 'basic_loop';

  // Stable transition key: BEAT_3_FINISHER_KO -> IMPACT_KO -> VICTORY preserves LoopOnce playback
  const triggerKey =
    animIntent === 'basic_once'
      ? `${fighter.id}-${animIntent}-${phaseSeq}-${aftermathBeat}`
      : `${fighter.id}-${animIntent}-${phaseSeq}`;

  useEffect(() => {
    if (!names.length) return;
    if (lastTriggerKeyRef.current === triggerKey) return;
    lastTriggerKeyRef.current = triggerKey;

    const stopLoopOnceClips = (except?: string | null) => {
      for (const clipName of [finisherClip, defeatClip]) {
        if (!clipName || clipName === except) continue;
        const act = actions[clipName];
        if (act) {
          act.stop();
          act.enabled = false;
        }
      }
    };

    const fadeOutOthers = (targetName: string | null, fadeSec: number) => {
      for (const name of names) {
        if (name === targetName) continue;
        const act = actions[name];
        if (act && act.isRunning()) {
          act.fadeOut(fadeSec);
        }
      }
    };

    if (animIntent === 'finisher') {
      const targetName = finisherClip ?? idleClip;
      if (!targetName || !actions[targetName]) return;
      fadeOutOthers(targetName, 0.15);
      const next = actions[targetName];
      next.reset();
      next.enabled = true;
      next.paused = false;
      next.setEffectiveTimeScale(1);
      next.setEffectiveWeight(1);
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.fadeIn(0.12).play();
      mixer.update(0);
      currentClipRef.current = targetName;
      console.info(`[FighterStage3D] ${side} (${fighter.id}) ▶ FINISHER clip: "${targetName}"`);
      return;
    }

    if (animIntent === 'defeat') {
      if (defeatClip && actions[defeatClip]) {
        fadeOutOthers(defeatClip, 0.1);
        const next = actions[defeatClip];
        next.reset();
        next.enabled = true;
        next.paused = false;
        next.setEffectiveTimeScale(1);
        next.setEffectiveWeight(1);
        next.setLoop(THREE.LoopOnce, 1);
        next.clampWhenFinished = true;
        next.fadeIn(0.1).play();
        mixer.update(0);
        currentClipRef.current = defeatClip;
        console.info(`[FighterStage3D] ${side} (${fighter.id}) ▶ DEFEAT clip: "${defeatClip}"`);
      } else {
        const prev = currentClipRef.current ? actions[currentClipRef.current] : null;
        if (prev) prev.paused = true;
        console.warn(`[FighterStage3D] ${side} (${fighter.id}) missing defeat clip — using procedural knockback`);
      }
      return;
    }

    if (animIntent === 'basic_once') {
      stopLoopOnceClips(null);
      const targetName = baseClip ?? idleClip;
      if (!targetName || !actions[targetName]) return;
      fadeOutOthers(targetName, 0.1);
      const next = actions[targetName];
      next.reset();
      next.enabled = true;
      next.paused = false;
      next.setEffectiveTimeScale(1);
      next.setEffectiveWeight(1);
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
      next.fadeIn(0.1).play();
      mixer.update(0);
      currentClipRef.current = targetName;
      console.info(
        `[FighterStage3D] ${side} (${fighter.id}) ▶ ${aftermathBeat} base clip: "${targetName}"`,
      );
      return;
    }

    if (animIntent === 'basic_loop') {
      stopLoopOnceClips(null);
      if (!idleClip || !actions[idleClip]) return;
      fadeOutOthers(idleClip, 0.2);
      const next = actions[idleClip];
      next.reset();
      next.enabled = true;
      next.paused = false;
      next.setEffectiveTimeScale(1);
      next.setEffectiveWeight(1);
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
      next.fadeIn(0.2).play();
      mixer.update(0);
      currentClipRef.current = idleClip;
      console.info(`[FighterStage3D] ${side} (${fighter.id}) ▶ BASIC clip: "${idleClip}"`);
      return;
    }

    // animIntent === 'breathe': stop LoopOnce clips & immediately evaluate frame 1 combat stance onto cloned bones (NO T-pose!)
    stopLoopOnceClips(null);
    fadeOutOthers(idleClip, 0.18);
    if (idleClip && actions[idleClip]) {
      const stance = actions[idleClip];
      stance.reset();
      stance.enabled = true;
      stance.paused = false;
      stance.setEffectiveWeight(1);
      stance.setEffectiveTimeScale(1);
      stance.time = 0.04;
      stance.play();
      mixer.update(0);
      stance.paused = true;
      currentClipRef.current = idleClip;
      console.info(`[FighterStage3D] ${side} (${fighter.id}) ▶ BREATHE stance posed from "${idleClip}"`);
    }
  }, [actions, names, idleClip, baseClip, finisherClip, defeatClip, animIntent, triggerKey, fighter.id, side, mixer, aftermathBeat]);

  // Trigger ~100ms hitstop slow-mo freeze-bite on impact frame
  useEffect(() => {
    if (impactTriggered && prevImpactKeyRef.current !== impactTriggerKey) {
      prevImpactKeyRef.current = impactTriggerKey;
      hitstopTimerRef.current = 0.1; // 100ms heavy impact hitstop
    }
  }, [impactTriggered, impactTriggerKey]);

  // Reset defeat timer when not defeated
  useEffect(() => {
    if (!isDefeatedNow) {
      defeatedAtRef.current = null;
    }
  }, [isDefeatedNow, phaseSeq]);

  // Expressive physical root motion + ~110ms hitstop slow-mo + living breathing bob
  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const motion = motionRef.current;
    const breath = breathRef.current;
    const pushDir = side === 'P1' ? -1 : 1; // backward away from center
    const attackDir = -pushDir; // inward toward center opponent
    const sidePhaseOffset = side === 'P1' ? 0 : Math.PI * 0.85;

    if (prevBeatRef.current !== aftermathBeat) {
      prevBeatRef.current = aftermathBeat;
      beatStartTimeRef.current = t;
    }
    if (beatStartTimeRef.current === null) beatStartTimeRef.current = t;
    const beatSec = Math.max(0, t - beatStartTimeRef.current);

    // Advance the directly-bound THREE.AnimationMixer(clonedScene) with ~110ms hitstop slow-mo (timeScale = 0.05)
    let effectiveDelta = delta;
    if (hitstopTimerRef.current > 0) {
      hitstopTimerRef.current = Math.max(0, hitstopTimerRef.current - delta);
      effectiveDelta = delta * 0.05;
    }
    mixer.update(effectiveDelta);

    if (motion) {
      let targetX = 0;
      let targetRotZ = 0;
      let targetY = 0;
      let targetYawOffset = 0;

      if (phase === 'FINISHER' && aftermathBeat === 'BEAT_1_ANNOUNCE_LOSER') {
        if (isLoser) {
          targetX = pushDir * 0.14;
          targetY = -0.025;
          targetRotZ = pushDir * 0.04;
        }
      } else if (phase === 'FINISHER' && aftermathBeat === 'BEAT_1_LOSER_ATTACK') {
        const dur = Math.max(1.2, fighter.basicDurationMs / 1000);
        const p = Math.min(1, beatSec / dur);
        if (isLoser) {
          if (p < 0.22) {
            // Anticipation pullback + crouch
            const wp = p / 0.22;
            const e = Math.sin(wp * Math.PI * 0.5);
            targetX = pushDir * 0.28 * e;
            targetY = -0.06 * e;
            targetRotZ = pushDir * 0.12 * e;
            targetYawOffset = pushDir * 0.25 * e;
          } else if (p < 0.52) {
            // Fast forward lunge + strike follow-through
            const lp = (p - 0.22) / 0.3;
            const e = 1 - Math.pow(1 - lp, 3);
            targetX = attackDir * (1.18 * e);
            targetY = Math.sin(lp * Math.PI) * 0.14;
            targetRotZ = attackDir * (0.14 * e);
            targetYawOffset = attackDir * (0.16 * e);
          } else {
            // Smooth return back to mark
            const rp = (p - 0.52) / 0.48;
            const e = 1 - Math.pow(1 - rp, 2);
            targetX = THREE.MathUtils.lerp(attackDir * 1.18, 0, e);
            targetRotZ = THREE.MathUtils.lerp(attackDir * 0.14, 0, e);
            targetYawOffset = THREE.MathUtils.lerp(attackDir * 0.16, 0, e);
          }
        } else if (isWinner) {
          // Winner braces/flinches cleanly with guard deflection tremor (~0.54s-0.96s)
          if (beatSec >= 0.54 && beatSec <= 0.96) {
            const tremor = Math.sin(t * 72) * 0.025;
            targetX = pushDir * 0.26 + tremor;
            targetRotZ = pushDir * 0.09;
            targetY = -0.03;
          } else {
            targetX = pushDir * 0.08;
          }
        }
      } else if (phase === 'FINISHER' && aftermathBeat === 'BEAT_2_ANNOUNCE_WINNER') {
        if (isWinner) {
          targetX = pushDir * 0.16;
          targetY = -0.03;
          targetRotZ = pushDir * 0.04;
        }
      } else if (phase === 'FINISHER' && aftermathBeat === 'BEAT_2_WINNER_ATTACK') {
        const dur = Math.max(1.2, fighter.basicDurationMs / 1000);
        const p = Math.min(1, beatSec / dur);
        if (isWinner) {
          if (p < 0.22) {
            // Coiled pullback
            const wp = p / 0.22;
            const e = Math.sin(wp * Math.PI * 0.5);
            targetX = pushDir * 0.32 * e;
            targetY = -0.07 * e;
            targetRotZ = pushDir * 0.12 * e;
            targetYawOffset = pushDir * 0.24 * e;
          } else if (p < 0.52) {
            // Assertive counter lunge
            const lp = (p - 0.22) / 0.3;
            const e = 1 - Math.pow(1 - lp, 3);
            targetX = attackDir * (1.32 * e);
            targetY = Math.sin(lp * Math.PI) * 0.16;
            targetRotZ = attackDir * (0.15 * e);
            targetYawOffset = attackDir * (0.18 * e);
          } else {
            // Clean return to stance
            const rp = (p - 0.52) / 0.48;
            const e = 1 - Math.pow(1 - rp, 2);
            targetX = THREE.MathUtils.lerp(attackDir * 1.32, 0, e);
            targetRotZ = THREE.MathUtils.lerp(attackDir * 0.15, 0, e);
            targetYawOffset = THREE.MathUtils.lerp(attackDir * 0.18, 0, e);
          }
        } else if (isLoser) {
          // Visible recoil knockback (~0.35 units) easing toward guarded stance
          if (beatSec >= 0.52 && beatSec <= 1.05) {
            const rp = (beatSec - 0.52) / 0.53;
            const shake = rp < 0.35 ? Math.sin(t * 82) * 0.035 : 0;
            targetX = pushDir * THREE.MathUtils.lerp(0.38, 0.16, rp) + shake;
            targetRotZ = pushDir * THREE.MathUtils.lerp(0.16, 0.05, rp);
            targetY = -0.03 * (1 - rp);
          } else if (beatSec > 1.05) {
            targetX = pushDir * 0.14;
          }
        }
      } else if (phase === 'FINISHER' && aftermathBeat === 'BEAT_3_ANNOUNCE_FINISHER') {
        if (isWinner) {
          // Coiled power-charge stance with micro tremor
          const chargeTremor = Math.sin(t * 50) * 0.012;
          targetX = pushDir * 0.22 + chargeTremor;
          targetY = -0.05;
          targetRotZ = pushDir * 0.06;
        } else if (isLoser) {
          targetX = pushDir * 0.14;
        }
      } else if (isExecutingFinisher) {
        // Dynamic physical root motion for ALL fighters (even when .glb clip is in-place)
        const impactMs = Math.max(800, fighter.impactFrameTime);
        const p = (beatSec * 1000) / impactMs;
        if (p < 0.36) {
          // Anticipation crouch / pullback
          const wp = p / 0.36;
          const e = Math.sin(wp * Math.PI * 0.5);
          targetX = pushDir * 0.42 * e;
          targetY = -0.08 * e;
          targetRotZ = pushDir * 0.1 * e;
          targetYawOffset = pushDir * 0.16 * e;
        } else if (p < 1.02) {
          // Fast aggressive forward dash/leap toward center bridge
          const dashP = Math.min(1, (p - 0.36) / 0.66);
          const e = 1 - Math.pow(1 - dashP, 3);
          targetX = THREE.MathUtils.lerp(pushDir * 0.42, attackDir * 1.28, e);
          targetY = Math.sin(dashP * Math.PI) * 0.26;
          targetRotZ = attackDir * (0.12 * e);
          targetYawOffset = attackDir * (0.14 * e);
        } else {
          // Crisp follow-through recoil settle
          const settleP = Math.min(1, (p - 1.02) / 0.35);
          targetX = THREE.MathUtils.lerp(attackDir * 1.28, attackDir * 0.92, settleP);
          targetY = 0;
          targetRotZ = 0;
          targetYawOffset = 0;
        }
      } else if (phase === 'FINISHER' && aftermathBeat === 'BEAT_3_FINISHER_KO' && isLoser) {
        targetX = pushDir * 0.16;
      } else if (isWinner && isWinnerFinisher) {
        // Hold forward victorious stance after KO
        targetX = attackDir * 0.92;
      } else if (isDefeatedNow) {
        if (defeatedAtRef.current === null) defeatedAtRef.current = t;
        const dt = t - defeatedAtRef.current;
        const tremor = dt < 0.36 ? Math.sin(t * 95) * 0.065 : 0;
        // Heavy backward knockback slide (~0.75 units) + slump layered into 'defeat' clip
        targetX = pushDir * (defeatClip ? 0.75 : 1.2) + tremor;
        targetRotZ = defeatClip ? pushDir * 0.06 : pushDir * 0.32;
        targetY = -0.06;
      }

      const speed = Math.min(
        1,
        delta *
          (isDefeatedNow
            ? 8.5
            : isExecutingFinisher ||
                aftermathBeat === 'BEAT_1_LOSER_ATTACK' ||
                aftermathBeat === 'BEAT_2_WINNER_ATTACK'
              ? 10.5
              : 3.8),
      );
      motion.position.x = THREE.MathUtils.lerp(motion.position.x, targetX, speed);
      motion.position.y = THREE.MathUtils.lerp(motion.position.y, targetY, speed);
      motion.rotation.z = THREE.MathUtils.lerp(motion.rotation.z, targetRotZ, speed);
      motion.rotation.y = THREE.MathUtils.lerp(motion.rotation.y, targetYawOffset, speed);
    }

    // Calm breathing (~0.55 Hz) & subtle combat weight bounce during SELECT / INTRO / idle breathe mode
    if (breath) {
      if (animIntent === 'breathe') {
        const omega = Math.PI * 2 * 0.55; // ~0.55 Hz calm heavy breathing cycle
        const wave = Math.sin(t * omega + sidePhaseOffset);
        const bounce = 0.5 + 0.5 * Math.sin(t * omega + sidePhaseOffset - 0.35);
        const sway = Math.sin(t * omega * 0.5 + sidePhaseOffset);
        breath.scale.y = 1 + wave * 0.013; // ~1.3% chest-lift breath pulse
        breath.position.y = bounce * 0.022; // light slow vertical knee/weight bounce
        breath.rotation.y = sway * 0.022; // subtle poised sway
        breath.rotation.x = wave * 0.012;
      } else {
        const settle = Math.min(1, delta * 6.5);
        breath.position.y = THREE.MathUtils.lerp(breath.position.y, 0, settle);
        breath.scale.y = THREE.MathUtils.lerp(breath.scale.y, 1, settle);
        breath.rotation.y = THREE.MathUtils.lerp(breath.rotation.y, 0, settle);
        breath.rotation.x = THREE.MathUtils.lerp(breath.rotation.x, 0, settle);
      }
    }

    // Smooth material desaturation & flickering electrical emissive shutdown on defeated loser
    const matLerp = Math.min(1, delta * 5.2);
    const defeatDt = isDefeatedNow && defeatedAtRef.current !== null ? t - defeatedAtRef.current : 0;
    const isFlickering = isDefeatedNow && defeatDt < 0.55;
    const flickerFactor = isFlickering
      ? Math.max(0, (Math.sin(t * 74) * 0.5 + 0.5) * (1 - defeatDt / 0.55))
      : 0;
    for (let i = 0; i < materialMetas.length; i++) {
      const m = materialMetas[i];
      if (isDefeatedNow) {
        m.material.color.lerp(DESAT_GRAY, matLerp);
        m.material.emissiveIntensity = isFlickering
          ? m.baseEmissiveIntensity * flickerFactor * 0.9
          : THREE.MathUtils.lerp(m.material.emissiveIntensity, 0, matLerp);
        m.material.roughness = THREE.MathUtils.lerp(m.material.roughness, 0.92, matLerp);
      } else {
        m.material.color.lerp(m.baseColor, matLerp);
        m.material.emissive.lerp(m.baseEmissive, matLerp);
        m.material.emissiveIntensity = THREE.MathUtils.lerp(
          m.material.emissiveIntensity,
          m.baseEmissiveIntensity,
          matLerp,
        );
        m.material.roughness = THREE.MathUtils.lerp(m.material.roughness, m.baseRoughness, matLerp);
      }
    }
    // Update live world-space bone anchors for zero-offset VFX tracking (zero allocations)
    if (anchorRef?.current && motion) {
      motion.updateWorldMatrix(true, true);
      const a = anchorRef.current;
      motion.getWorldPosition(a.root);
      a.feet.set(a.root.x, 0.03, a.root.z);
      if (chestBone) {
        chestBone.getWorldPosition(a.chest);
      } else {
        a.chest.set(a.root.x, a.root.y + 1.38, a.root.z);
      }
      if (handRBone) {
        handRBone.getWorldPosition(a.handR);
      } else {
        a.handR.set(a.root.x + attackDir * 0.45, a.root.y + 1.32, a.root.z + 0.15);
      }
    }
  });

  // Rotate ONLY the 3D rig around Y-axis so P1 faces right and P2 faces left
  const facingYaw =
    (side === 'P1' ? Math.PI * 0.44 : -Math.PI * 0.44) + (fighter.facingOffsetRad ?? 0);

  return (
    <group ref={motionRef}>
      <group ref={breathRef}>
        <group ref={rootPosRef} rotation={[0, facingYaw, 0]}>
          <group scale={normScale} position={normOffset}>
            <primitive object={clonedScene} />
          </group>
        </group>
      </group>
    </group>
  );
}

/**
 * Silent floor-only loading/error indicator (subtle pulsing ring, opacity <= 0.35).
 * Zero floating HTML text overlays over the bridge stage.
 */
function LoadingFloorRing({
  accentHex,
  isDefeated,
}: {
  accentHex: string;
  isDefeated: boolean;
}) {
  const ringRef = useRef<THREE.Mesh | null>(null);
  const matRef = useRef<THREE.MeshBasicMaterial | null>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
    if (ringRef.current) {
      const s = isDefeated ? 0.9 : 0.94 + pulse * 0.08;
      ringRef.current.scale.set(s, s, 1);
    }
    if (matRef.current) {
      matRef.current.opacity = isDefeated ? 0.06 : 0.14 + pulse * 0.18;
    }
  });

  return (
    <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
      <ringGeometry args={[0.72, 0.78, 48]} />
      <meshBasicMaterial
        ref={matRef}
        color={isDefeated ? '#475569' : accentHex}
        transparent
        opacity={isDefeated ? 0.06 : 0.24}
        depthWrite={false}
        toneMapped
      />
    </mesh>
  );
}

export function FighterStage3D(props: FighterStage3DProps) {
  const { fighter, side, phase, isLoser, impactTriggered } = props;
  const isDefeated = isLoser && (impactTriggered || phase === 'VICTORY');
  const contactShadowTex = useMemo(() => getContactShadowTexture(), []);

  useEffect(() => {
    useGLTF.preload(fighter.modelUrl, false, false);
  }, [fighter.modelUrl]);

  // Direct bridge floor placement — Street Fighter / Tekken spacing (x = ±2.1)
  const posX = side === 'P1' ? -2.1 : 2.1;
  const floorFallback = <LoadingFloorRing accentHex={fighter.accentHex} isDefeated={isDefeated} />;

  return (
    <group position={[posX, 0, 1.6]}>
      {/* Soft dark radial contact shadow grounding boots onto wet asphalt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.009, 0]}>
        <planeGeometry args={[2.35, 1.65]} />
        <meshBasicMaterial
          map={contactShadowTex}
          transparent
          opacity={isDefeated ? 0.62 : 0.85}
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </mesh>

      {/* Thin, subtle glowing accent ring (<= 0.35 opacity — no solid opaque floor disc) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[1.06, 1.11, 64]} />
        <meshBasicMaterial
          color={fighter.accentHex}
          transparent
          opacity={isDefeated ? 0.06 : 0.28}
          depthWrite={false}
          toneMapped
        />
      </mesh>

      <FighterErrorBoundary
        key={`${side}-${fighter.id}-${fighter.modelUrl}`}
        fighterId={fighter.id}
        modelUrl={fighter.modelUrl}
        fallback={floorFallback}
      >
        <Suspense fallback={floorFallback}>
          <GlbFighterRig key={`${side}-${fighter.id}-${fighter.modelUrl}`} {...props} />
        </Suspense>
      </FighterErrorBoundary>
    </group>
  );
}
