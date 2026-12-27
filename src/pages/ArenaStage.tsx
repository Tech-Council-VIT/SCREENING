import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Volume2, VolumeX, Lock, Shuffle, ShieldCheck } from 'lucide-react';
import {
  ROSTER_MAP,
  SELECT_GRID_SLOTS,
  type Fighter,
} from '../data/roster';
import {
  ANNOUNCE_BASE_MS,
  ANNOUNCE_FINISHER_MS,
  createSenderId,
  createStageChannel,
  loadPersistedState,
  STAGE_NAME,
  type AftermathBeat,
  type PlayerSide,
  type StageChannelHandle,
  type StageState,
} from '../lib/stageChannel';
import { sfxEngine } from '../lib/sfxEngine';
import { FighterEmblem } from '../components/FighterEmblem';
import { ArenaBridgeScene } from '../components/ArenaBridgeScene';
import { DefeatSmokeCanvas } from '../components/DefeatSmokeCanvas';
import { StageHud } from '../components/StageHud';

function BorderlessStatBar({
  label,
  value,
  color,
  align = 'left',
}: {
  label: string;
  value: number;
  color: string;
  align?: 'left' | 'right';
}) {
  const isRight = align === 'right';
  return (
    <div className={`flex items-center gap-2 ${isRight ? 'flex-row-reverse' : ''}`}>
      <span className="w-8 font-mono-tech text-[0.58vw] font-bold tracking-[0.14em] text-slate-300/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
        {label}
      </span>
      <div className="relative h-[3px] w-[7.5vw] overflow-hidden bg-white/15">
        <div
          className={`h-full transition-all duration-500 ease-out ${isRight ? 'ml-auto' : ''}`}
          style={{
            width: `${Math.max(5, Math.min(100, value))}%`,
            backgroundColor: color,
            boxShadow: `0 0 8px ${color}cc`,
          }}
        />
      </div>
      <span
        className={`w-5 font-mono-tech text-[0.58vw] font-bold text-slate-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] ${
          isRight ? 'text-left' : 'text-right'
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export function ArenaStage() {
  const [state, setState] = useState<StageState>(() => loadPersistedState());
  const [audioUnlocked, setAudioUnlocked] = useState(() => sfxEngine.isAudioUnlocked());
  const [isMuted, setIsMuted] = useState(() => sfxEngine.isMuted());

  // Local sequential aftermath choreography state (100% real-time 3D)
  const [aftermathBeat, setAftermathBeat] = useState<AftermathBeat>('IDLE');
  const [callout, setCallout] = useState<{
    fighter: Fighter;
    moveName: string;
    side: PlayerSide;
    kind: 'base' | 'finisher';
  } | null>(null);
  const [finisherImpacted, setFinisherImpacted] = useState(false);
  const [showKoBanner, setShowKoBanner] = useState(false);
  const [showWinnerBanner, setShowWinnerBanner] = useState(false);
  const [showFightCallout, setShowFightCallout] = useState(false);
  const [impactTriggerKey, setImpactTriggerKey] = useState(0);

  // Refs for GSAP targeting
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const fxOverlayRef = useRef<HTMLDivElement | null>(null);
  const p1CornerRef = useRef<HTMLDivElement | null>(null);
  const p2CornerRef = useRef<HTMLDivElement | null>(null);
  const introVsRef = useRef<HTMLDivElement | null>(null);
  const introRingRef = useRef<HTMLDivElement | null>(null);
  const introTeamLeftRef = useRef<HTMLDivElement | null>(null);
  const introTeamRightRef = useRef<HTMLDivElement | null>(null);
  const hudContainerRef = useRef<HTMLDivElement | null>(null);
  const fightCalloutRef = useRef<HTMLDivElement | null>(null);
  const hitFlashRef = useRef<HTMLDivElement | null>(null);
  const koBannerRef = useRef<HTMLDivElement | null>(null);
  const winnerBannerRef = useRef<HTMLDivElement | null>(null);
  const calloutBannerRef = useRef<HTMLDivElement | null>(null);

  const channelRef = useRef<StageChannelHandle | null>(null);
  const senderIdRef = useRef<string>(createSenderId('arena'));
  const phaseRef = useRef<StageState['phase']>(state.phase);
  const p1Ref = useRef<Fighter>(ROSTER_MAP[state.p1FighterId]);
  const p2Ref = useRef<Fighter>(ROSTER_MAP[state.p2FighterId]);
  const announcerRef = useRef<boolean>(state.announcerEnabled);
  const prevP1SeqRef = useRef<number>(state.p1SelectSeq);
  const prevP2SeqRef = useRef<number>(state.p2SelectSeq);
  const prevP1LockRef = useRef<boolean>(state.p1Locked);
  const prevP2LockRef = useRef<boolean>(state.p2Locked);

  phaseRef.current = state.phase;

  const p1Fighter: Fighter = ROSTER_MAP[state.p1FighterId];
  const p2Fighter: Fighter = ROSTER_MAP[state.p2FighterId];
  p1Ref.current = p1Fighter;
  p2Ref.current = p2Fighter;
  announcerRef.current = state.announcerEnabled;

  const isFinisherOrVictory = state.phase === 'FINISHER' || state.phase === 'VICTORY';
  const winnerSide: PlayerSide | null = isFinisherOrVictory ? state.winnerSide : null;
  const loserSide: PlayerSide | null =
    winnerSide === 'P1' ? 'P2' : winnerSide === 'P2' ? 'P1' : null;
  const winnerFighter: Fighter | null =
    winnerSide === 'P1' ? p1Fighter : winnerSide === 'P2' ? p2Fighter : null;
  const winnerTeamName =
    winnerSide === 'P1' ? state.teamAName : winnerSide === 'P2' ? state.teamBName : '';

  const handleUnlockAudio = useCallback(async () => {
    const ok = await sfxEngine.unlockAudio();
    setAudioUnlocked(ok);
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isMuted;
    sfxEngine.setMuted(next);
    setIsMuted(next);
    if (!next) {
      sfxEngine.unlockAudio().then(setAudioUnlocked);
    }
  }, [isMuted]);

  // First click anywhere arms Web Audio seamlessly
  useEffect(() => {
    const arm = () => {
      if (!sfxEngine.isAudioUnlocked()) {
        sfxEngine.unlockAudio().then(setAudioUnlocked);
      }
    };
    window.addEventListener('pointerdown', arm, { once: true });
    return () => window.removeEventListener('pointerdown', arm);
  }, []);

  // BroadcastChannel lifecycle (fresh channel per mount for StrictMode safety)
  useEffect(() => {
    const senderId = senderIdRef.current;
    const handle = createStageChannel((msg) => {
      if (msg.type === 'STATE_SYNC') {
        setState((prev) => (msg.payload.updatedAt >= prev.updatedAt ? msg.payload : prev));
      } else if (msg.type === 'SFX_TRIGGER') {
        sfxEngine.playSfx(msg.key);
      } else if (msg.type === 'HOST_PING') {
        handle.post({
          type: 'ARENA_HEARTBEAT',
          senderId,
          phase: phaseRef.current,
          sentAt: Date.now(),
        });
      }
    }, senderId);

    channelRef.current = handle;

    handle.post({ type: 'ARENA_HELLO', senderId, sentAt: Date.now() });

    const heartbeat = window.setInterval(() => {
      handle.post({
        type: 'ARENA_HEARTBEAT',
        senderId,
        phase: phaseRef.current,
        sentAt: Date.now(),
      });
    }, 1500);

    const onBeforeUnload = () => {
      handle.post({ type: 'ARENA_BYE', senderId, sentAt: Date.now() });
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      window.clearInterval(heartbeat);
      window.removeEventListener('beforeunload', onBeforeUnload);
      handle.post({ type: 'ARENA_BYE', senderId, sentAt: Date.now() });
      handle.close();
      channelRef.current = null;
    };
  }, []);

  // CHARACTER SELECT — crisp borderless corner slide-in + SFX when P1 or P2 changes
  useEffect(() => {
    if (state.phase !== 'SELECT') {
      prevP1SeqRef.current = state.p1SelectSeq;
      prevP2SeqRef.current = state.p2SelectSeq;
      prevP1LockRef.current = state.p1Locked;
      prevP2LockRef.current = state.p2Locked;
      return;
    }

    if (state.p1SelectSeq !== prevP1SeqRef.current) {
      prevP1SeqRef.current = state.p1SelectSeq;
      sfxEngine.playSfx('CURSOR_MOVE');
      if (p1CornerRef.current) {
        gsap.fromTo(
          p1CornerRef.current,
          { x: -42, opacity: 0.25 },
          { x: 0, opacity: 1, duration: 0.36, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }

    if (state.p2SelectSeq !== prevP2SeqRef.current) {
      prevP2SeqRef.current = state.p2SelectSeq;
      sfxEngine.playSfx('CURSOR_MOVE');
      if (p2CornerRef.current) {
        gsap.fromTo(
          p2CornerRef.current,
          { x: 42, opacity: 0.25 },
          { x: 0, opacity: 1, duration: 0.36, ease: 'power3.out', clearProps: 'transform,opacity' },
        );
      }
    }

    if ((state.p1Locked && !prevP1LockRef.current) || (state.p2Locked && !prevP2LockRef.current)) {
      sfxEngine.playSfx('SELECT_LOCK');
    }
    prevP1LockRef.current = state.p1Locked;
    prevP2LockRef.current = state.p2Locked;
  }, [state.phase, state.p1SelectSeq, state.p2SelectSeq, state.p1Locked, state.p2Locked]);

  // Choreograph HUD / Banners & strict 6-beat async aftermath state machine
  useEffect(() => {
    let active = true;
    const timers: number[] = [];

    const waitMs = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        const id = window.setTimeout(resolve, ms);
        timers.push(id);
      });

    const ctx = gsap.context(() => {
      if (fxOverlayRef.current) {
        gsap.killTweensOf(fxOverlayRef.current);
        gsap.set(fxOverlayRef.current, { x: 0, y: 0 });
      }

      if (state.phase === 'SELECT') {
        sfxEngine.stopVoice();
        setAftermathBeat('IDLE');
        setCallout(null);
        setFinisherImpacted(false);
        setShowKoBanner(false);
        setShowWinnerBanner(false);
        setShowFightCallout(false);
      }

      if (state.phase === 'INTRO') {
        sfxEngine.stopVoice();
        setAftermathBeat('IDLE');
        setCallout(null);
        setFinisherImpacted(false);
        setShowKoBanner(false);
        setShowWinnerBanner(false);
        setShowFightCallout(false);

        const tl = gsap.timeline();

        if (introTeamLeftRef.current) {
          tl.fromTo(
            introTeamLeftRef.current,
            { x: -120, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.48, ease: 'back.out(1.4)' },
            0.15,
          );
        }
        if (introTeamRightRef.current) {
          tl.fromTo(
            introTeamRightRef.current,
            { x: 120, opacity: 0 },
            { x: 0, opacity: 1, duration: 0.48, ease: 'back.out(1.4)' },
            0.15,
          );
        }
        if (introVsRef.current) {
          tl.fromTo(
            introVsRef.current,
            { scale: 3.4, opacity: 0, rotation: -16 },
            {
              scale: 1,
              opacity: 1,
              rotation: 0,
              duration: 0.34,
              ease: 'power4.in',
              onComplete: () => {
                sfxEngine.playSfx('VS_SLAM');
                if (fxOverlayRef.current) {
                  gsap.fromTo(
                    fxOverlayRef.current,
                    { x: -10, y: 8 },
                    { x: 0, y: 0, duration: 0.38, ease: 'elastic.out(1.2, 0.25)' },
                  );
                }
              },
            },
            0.42,
          );
        }
        if (introRingRef.current) {
          tl.fromTo(
            introRingRef.current,
            { scale: 0.3, opacity: 0.95 },
            { scale: 3.2, opacity: 0, duration: 0.65, ease: 'power2.out' },
            0.76,
          );
        }
        if (hudContainerRef.current) {
          tl.fromTo(
            hudContainerRef.current,
            { y: -90, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.45, ease: 'power3.out' },
            0.9,
          );
        }

        timers.push(
          window.setTimeout(() => {
            sfxEngine.playSfx('ROUND_1');
          }, 1100),
        );
      }

      if (state.phase === 'FIGHT') {
        sfxEngine.stopVoice();
        setAftermathBeat('IDLE');
        setCallout(null);
        setFinisherImpacted(false);
        setShowKoBanner(false);
        setShowWinnerBanner(false);
        setShowFightCallout(true);
        sfxEngine.playSfx('FIGHT');

        if (hudContainerRef.current) {
          gsap.fromTo(
            hudContainerRef.current,
            { y: -20, opacity: 0.8 },
            { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' },
          );
        }

        timers.push(
          window.setTimeout(() => {
            setShowFightCallout(false);
          }, 1250),
        );
      }

      if (state.phase === 'FINISHER' && state.winnerSide) {
        const wSide = state.winnerSide;
        const lSide: PlayerSide = wSide === 'P1' ? 'P2' : 'P1';
        const wFighter = wSide === 'P1' ? p1Ref.current : p2Ref.current;
        const lFighter = wSide === 'P1' ? p2Ref.current : p1Ref.current;

        const runAftermathSequence = async () => {
          setFinisherImpacted(false);
          setShowKoBanner(false);
          setShowWinnerBanner(false);
          setShowFightCallout(false);

          // 1. BEAT_1_ANNOUNCE_LOSER (~1.1s)
          setAftermathBeat('BEAT_1_ANNOUNCE_LOSER');
          setCallout({
            fighter: lFighter,
            moveName: lFighter.baseAttackName,
            side: lSide,
            kind: 'base',
          });
          if (announcerRef.current) {
            sfxEngine.announceMove(
              lFighter.id,
              'base',
              `${lFighter.name}, ${lFighter.baseAttackName}`,
              lFighter.baseAttackVoice,
            );
          }
          await waitMs(ANNOUNCE_BASE_MS);
          if (!active) return;

          // 2. BEAT_1_LOSER_ATTACK (~1.8s — pure real-time 3D basic clip + root lunge)
          setCallout(null);
          setAftermathBeat('BEAT_1_LOSER_ATTACK');
          sfxEngine.playSfx('CURSOR_MOVE');
          timers.push(
            window.setTimeout(() => {
              if (active) sfxEngine.playDeflectSpark();
            }, 550),
          );
          await waitMs(lFighter.basicDurationMs);
          if (!active) return;

          // 3. BEAT_2_ANNOUNCE_WINNER (~1.1s)
          setAftermathBeat('BEAT_2_ANNOUNCE_WINNER');
          setCallout({
            fighter: wFighter,
            moveName: wFighter.baseAttackName,
            side: wSide,
            kind: 'base',
          });
          if (announcerRef.current) {
            sfxEngine.announceMove(
              wFighter.id,
              'base',
              `${wFighter.name}, ${wFighter.baseAttackName}`,
              wFighter.baseAttackVoice,
            );
          }
          await waitMs(ANNOUNCE_BASE_MS);
          if (!active) return;

          // 4. BEAT_2_WINNER_ATTACK (~1.8s — pure real-time 3D basic clip + heavier lunge)
          setCallout(null);
          setAftermathBeat('BEAT_2_WINNER_ATTACK');
          sfxEngine.playSfx('SELECT_LOCK');
          timers.push(
            window.setTimeout(() => {
              if (active) sfxEngine.playBaseHit();
            }, 550),
          );
          await waitMs(wFighter.basicDurationMs);
          if (!active) return;

          // 5. BEAT_3_ANNOUNCE_FINISHER (~1.3s)
          setAftermathBeat('BEAT_3_ANNOUNCE_FINISHER');
          setCallout({
            fighter: wFighter,
            moveName: wFighter.finisherName,
            side: wSide,
            kind: 'finisher',
          });
          sfxEngine.playPowerChargeSwell(ANNOUNCE_FINISHER_MS / 1000);
          if (announcerRef.current) {
            sfxEngine.announceMove(
              wFighter.id,
              'finisher',
              `${wFighter.name}, ${wFighter.finisherName}`,
              wFighter.finisherVoice,
            );
          }
          await waitMs(ANNOUNCE_FINISHER_MS);
          if (!active) return;

          // 6. BEAT_3_FINISHER_KO — pure live 3D finisher skeletal clip + bone-anchored VFX
          setCallout(null);
          setAftermathBeat('BEAT_3_FINISHER_KO');
          await waitMs(wFighter.impactFrameTime);
          if (!active) return;

          // IMPACT / KO — 100ms hitstop, 2-frame white rim flash, shake, defeat collapse & banners
          setAftermathBeat('IMPACT_KO');
          setFinisherImpacted(true);
          setImpactTriggerKey((k) => k + 1);
          sfxEngine.playSfx('HIT_IMPACT');

          if (hitFlashRef.current) {
            gsap.killTweensOf(hitFlashRef.current);
            gsap
              .timeline()
              .set(hitFlashRef.current, { opacity: 0.96 })
              .to(hitFlashRef.current, { opacity: 0.9, duration: 0.035 })
              .to(hitFlashRef.current, { opacity: 0, duration: 0.24, ease: 'power2.out' });
          }

          if (fxOverlayRef.current) {
            gsap
              .timeline()
              .to(fxOverlayRef.current, { x: 16, y: -12, duration: 0.04 })
              .to(fxOverlayRef.current, { x: -26, y: 18, duration: 0.04 })
              .to(fxOverlayRef.current, { x: 18, y: -12, duration: 0.045 })
              .to(fxOverlayRef.current, { x: 0, y: 0, duration: 0.26, ease: 'power3.out' });
          }

          await waitMs(260);
          if (!active) return;
          setShowKoBanner(true);
          sfxEngine.playSfx('KO');

          await waitMs(840);
          if (!active) return;
          setShowWinnerBanner(true);
          sfxEngine.playSfx('VICTORY_FANFARE');
          channelRef.current?.post({
            type: 'ARENA_FINISHER_COMPLETE',
            winnerSide: wSide,
            phaseSeq: state.phaseSeq,
            senderId: senderIdRef.current,
            sentAt: Date.now(),
          });
        };

        void runAftermathSequence();
      }

      if (state.phase === 'VICTORY') {
        setCallout(null);
        setAftermathBeat('IMPACT_KO');
        setFinisherImpacted(true);
        setShowKoBanner(true);
        setShowWinnerBanner(true);
        setShowFightCallout(false);
      }
    }, stageRootRef);

    return () => {
      active = false;
      timers.forEach((id) => window.clearTimeout(id));
      ctx.revert();
    };
  }, [state.phase, state.phaseSeq, state.winnerSide]);

  // Animate slanted Announcer Callout banner cleanly whenever a new move callout mounts
  useEffect(() => {
    if (!callout || !calloutBannerRef.current) return;
    const fromX = callout.side === 'P1' ? -180 : 180;
    const tween = gsap.fromTo(
      calloutBannerRef.current,
      { x: fromX, opacity: 0, scale: callout.kind === 'finisher' ? 1.12 : 1.0 },
      {
        x: 0,
        opacity: 1,
        scale: 1,
        duration: callout.kind === 'finisher' ? 0.34 : 0.28,
        ease: 'power4.out',
      },
    );
    return () => {
      tween.kill();
    };
  }, [callout]);

  useEffect(() => {
    if (!showFightCallout || !fightCalloutRef.current) return;
    gsap.fromTo(
      fightCalloutRef.current,
      { scale: 2.6, opacity: 0, letterSpacing: '0.4em' },
      { scale: 1, opacity: 1, letterSpacing: '0.08em', duration: 0.28, ease: 'back.out(1.6)' },
    );
    gsap.to(fightCalloutRef.current, {
      scale: 1.25,
      opacity: 0,
      duration: 0.35,
      delay: 0.82,
      ease: 'power2.in',
    });
  }, [showFightCallout]);

  useEffect(() => {
    if (!showKoBanner || !koBannerRef.current) return;
    gsap.fromTo(
      koBannerRef.current,
      { scale: 3.2, y: -120, opacity: 0 },
      { scale: 1, y: 0, opacity: 1, duration: 0.32, ease: 'power4.in' },
    );
  }, [showKoBanner]);

  useEffect(() => {
    if (!showWinnerBanner || !winnerBannerRef.current) return;
    gsap.fromTo(
      winnerBannerRef.current,
      { y: 55, opacity: 0, scale: 0.9 },
      { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.5)' },
    );
  }, [showWinnerBanner]);

  return (
    <div
      ref={stageRootRef}
      className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[#02050a]"
    >
      {/* Borderless 16:9 Open 3D Stage Viewport */}
      <div className="relative aspect-video w-full max-w-[177.78vh] max-h-screen overflow-hidden bg-[#04070d] shadow-[0_0_80px_rgba(0,0,0,0.95)]">
        {/* Unified 3D Bridge + .glb Fighters + Finisher VFX + Selective Bloom (fixed at z-0) */}
        <ArenaBridgeScene
          phase={state.phase}
          phaseSeq={state.phaseSeq}
          aftermathBeat={aftermathBeat}
          p1={p1Fighter}
          p2={p2Fighter}
          winner={winnerFighter}
          winnerSide={winnerSide}
          impactTriggered={finisherImpacted}
          impactTriggerKey={impactTriggerKey}
          lightingMode={state.arenaLighting}
          idleStyle={state.idleStyle}
        />

        {/* Subtle edge vignette keeping the open center bridge crystal clear */}
        <div className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,rgba(2,6,23,0)_0%,rgba(2,6,23,0.18)_72%,rgba(2,6,23,0.6)_100%)]" />

        {/* Screen-space FX layer (defeat smoke + sparks synced on impact) */}
        <div ref={fxOverlayRef} className="pointer-events-none absolute inset-0 z-20">
          <DefeatSmokeCanvas
            active={isFinisherOrVictory && finisherImpacted && loserSide !== null}
            loserSide={loserSide ?? 'P2'}
            winnerAccentHex={winnerFighter?.accentHex ?? '#06B6D4'}
            triggerKey={impactTriggerKey}
          />
        </div>

        {/* ============== STATE 1: OPEN BRIDGE CHARACTER SELECT ============== */}
        {state.phase === 'SELECT' && (
          <div className="pointer-events-none absolute inset-0 z-30">
            {/* Compact Floating Center Header */}
            <div className="absolute top-[2.2%] left-1/2 flex -translate-x-1/2 flex-col items-center">
              <h1 className="text-metallic font-tech text-[1.45vw] font-black tracking-[0.28em] uppercase drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)]">
                ROBO WARS // ROSTER SELECT
              </h1>
              <div className="mt-0.5 font-mono-tech text-[0.58vw] tracking-[0.28em] text-cyan-200/75 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                STAGE: {STAGE_NAME} · ROUND {state.round}
              </div>
            </div>

            {/* P1 BORDERLESS FLOATING CORNER UI (Top-Left — no box behind it) */}
            <div
              ref={p1CornerRef}
              className="absolute top-[3%] left-[3.2%] flex flex-col items-start gap-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-[0.65vw] font-bold tracking-[0.24em] text-slate-200/90 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  P1 // {state.teamAName}
                </span>
                <span
                  className={`flex items-center gap-1 font-tech text-[0.58vw] font-bold tracking-[0.2em] uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${
                    state.p1Locked ? 'text-emerald-300' : 'animate-pulse text-amber-300'
                  }`}
                >
                  {state.p1Locked && <ShieldCheck className="h-[0.75vw] w-[0.75vw]" />}
                  {state.p1Locked ? 'READY' : 'SELECTING'}
                </span>
              </div>

              <div
                className="font-display text-[2.9vw] leading-[0.88] font-black tracking-[0.04em] uppercase drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]"
                style={{
                  color: p1Fighter.accentHex,
                  textShadow: `0 0 22px ${p1Fighter.accentHex}55`,
                }}
              >
                {p1Fighter.name}
              </div>

              <div className="font-mono-tech text-[0.58vw] tracking-[0.22em] text-slate-200/80 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {p1Fighter.code} · {p1Fighter.sub}
              </div>

              <div className="mt-1 space-y-1">
                <BorderlessStatBar label="ATK" value={p1Fighter.stats.atk} color={p1Fighter.accentHex} />
                <BorderlessStatBar label="SPD" value={p1Fighter.stats.spd} color={p1Fighter.accentHex} />
                <BorderlessStatBar label="DEF" value={p1Fighter.stats.def} color={p1Fighter.accentHex} />
                <BorderlessStatBar label="TECH" value={p1Fighter.stats.tech} color={p1Fighter.accentHex} />
              </div>
            </div>

            {/* P2 BORDERLESS FLOATING CORNER UI (Top-Right — unmirrored text) */}
            <div
              ref={p2CornerRef}
              className="absolute top-[3%] right-[3.2%] flex flex-col items-end gap-1.5 text-right"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex items-center gap-1 font-tech text-[0.58vw] font-bold tracking-[0.2em] uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${
                    state.p2Locked ? 'text-emerald-300' : 'animate-pulse text-amber-300'
                  }`}
                >
                  {state.p2Locked && <ShieldCheck className="h-[0.75vw] w-[0.75vw]" />}
                  {state.p2Locked ? 'READY' : 'SELECTING'}
                </span>
                <span className="font-mono-tech text-[0.65vw] font-bold tracking-[0.24em] text-slate-200/90 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  {state.teamBName} // P2
                </span>
              </div>

              <div
                className="font-display text-[2.9vw] leading-[0.88] font-black tracking-[0.04em] uppercase drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]"
                style={{
                  color: p2Fighter.accentHex,
                  textShadow: `0 0 22px ${p2Fighter.accentHex}55`,
                }}
              >
                {p2Fighter.name}
              </div>

              <div className="font-mono-tech text-[0.58vw] tracking-[0.22em] text-slate-200/80 uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {p2Fighter.sub} · {p2Fighter.code}
              </div>

              <div className="mt-1 space-y-1">
                <BorderlessStatBar label="ATK" value={p2Fighter.stats.atk} color={p2Fighter.accentHex} align="right" />
                <BorderlessStatBar label="SPD" value={p2Fighter.stats.spd} color={p2Fighter.accentHex} align="right" />
                <BorderlessStatBar label="DEF" value={p2Fighter.stats.def} color={p2Fighter.accentHex} align="right" />
                <BorderlessStatBar label="TECH" value={p2Fighter.stats.tech} color={p2Fighter.accentHex} align="right" />
              </div>
            </div>

            {/* Compact Low-Profile Floating Bottom Roster Dock (~80%+ bridge stays unobstructed) */}
            <div className="absolute right-0 bottom-[2.4%] left-0 flex justify-center">
              <div className="grid w-[78%] grid-cols-10 gap-[0.45vw] bg-slate-950/40 px-2 py-1.5 backdrop-blur-sm">
                {SELECT_GRID_SLOTS.map((slot) => {
                  if (slot.kind === 'fighter') {
                    const f = ROSTER_MAP[slot.fighterId];
                    const isP1 = state.p1FighterId === f.id;
                    const isP2 = state.p2FighterId === f.id;
                    return (
                      <div
                        key={slot.slotIndex}
                        className="clip-chamfer-sm relative flex h-[3.9vw] flex-col items-center justify-center border px-1 transition-all duration-200"
                        style={{
                          backgroundColor:
                            isP1 || isP2 ? `${f.accentHex}24` : 'rgba(6, 10, 18, 0.58)',
                          borderColor: isP1 || isP2 ? f.accentHex : 'rgba(148,163,184,0.22)',
                          boxShadow: isP1 || isP2 ? `0 0 18px ${f.accentHex}66` : undefined,
                          transform: isP1 || isP2 ? 'translateY(-3px)' : undefined,
                        }}
                      >
                        {(isP1 || isP2) && (
                          <div className="absolute top-0.5 right-0.5 left-0.5 flex justify-between px-0.5">
                            {isP1 ? (
                              <span className="bg-cyan-400 px-1 font-tech text-[0.46vw] leading-tight font-black text-slate-950">
                                P1
                              </span>
                            ) : (
                              <span />
                            )}
                            {isP2 ? (
                              <span className="bg-rose-400 px-1 font-tech text-[0.46vw] leading-tight font-black text-slate-950">
                                P2
                              </span>
                            ) : (
                              <span />
                            )}
                          </div>
                        )}
                        <FighterEmblem
                          fighterId={f.id}
                          accentHex={f.accentHex}
                          className="h-[1.9vw] w-[1.9vw]"
                        />
                        <span className="mt-0.5 max-w-full truncate font-display text-[0.66vw] leading-none font-extrabold tracking-[0.04em] text-white uppercase">
                          {f.name.split(' ')[0]}
                        </span>
                      </div>
                    );
                  }

                  if (slot.kind === 'random') {
                    return (
                      <div
                        key={slot.slotIndex}
                        className="clip-chamfer-sm flex h-[3.9vw] flex-col items-center justify-center border border-dashed border-cyan-400/40 bg-slate-950/45"
                      >
                        <Shuffle className="h-[1.35vw] w-[1.35vw] text-cyan-300/75" />
                        <span className="mt-0.5 font-tech text-[0.48vw] tracking-[0.14em] text-cyan-200/75">
                          RND
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={slot.slotIndex}
                      className="clip-chamfer-sm flex h-[3.9vw] flex-col items-center justify-center border border-slate-700/40 bg-slate-950/35 opacity-50"
                    >
                      <Lock className="h-[1.05vw] w-[1.05vw] text-slate-500" />
                      <span className="mt-0.5 font-mono-tech text-[0.44vw] tracking-[0.12em] text-slate-500">
                        {slot.code}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ============== STATE 2: OPEN 3D VS INTRO (NO OPAQUE PANELS) ============== */}
        {state.phase === 'INTRO' && (
          <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
            {/* Subtle side accent edge washes so the live 3D camera dolly stays visible */}
            <div
              className="absolute inset-y-0 left-0 w-[26%]"
              style={{
                background: `linear-gradient(90deg, ${p1Fighter.accentHex}38 0%, transparent 100%)`,
              }}
            />
            <div
              className="absolute inset-y-0 right-0 w-[26%]"
              style={{
                background: `linear-gradient(270deg, ${p2Fighter.accentHex}38 0%, transparent 100%)`,
              }}
            />

            {/* Floating Borderless Team A & Team B Nameplates */}
            <div
              ref={introTeamLeftRef}
              className="absolute bottom-[10%] left-[4%] z-20 border-l-4 pl-4"
              style={{ borderColor: p1Fighter.accentHex }}
            >
              <div className="font-mono-tech text-[0.72vw] tracking-[0.26em] text-slate-200 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                {state.teamAName}
              </div>
              <div
                className="font-display text-[3.4vw] leading-none font-black tracking-wide uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]"
                style={{ color: p1Fighter.accentHex }}
              >
                {p1Fighter.name}
              </div>
              <div className="font-mono-tech text-[0.68vw] tracking-[0.2em] text-white/85 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                {p1Fighter.sub}
              </div>
            </div>

            <div
              ref={introTeamRightRef}
              className="absolute right-[4%] bottom-[10%] z-20 border-r-4 pr-4 text-right"
              style={{ borderColor: p2Fighter.accentHex }}
            >
              <div className="font-mono-tech text-[0.72vw] tracking-[0.26em] text-slate-200 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                {state.teamBName}
              </div>
              <div
                className="font-display text-[3.4vw] leading-none font-black tracking-wide uppercase drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)]"
                style={{ color: p2Fighter.accentHex }}
              >
                {p2Fighter.name}
              </div>
              <div className="font-mono-tech text-[0.68vw] tracking-[0.2em] text-white/85 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                {p2Fighter.sub}
              </div>
            </div>

            {/* Center VS Slam + Shockwave Ring */}
            <div className="absolute inset-0 z-30 flex items-center justify-center">
              <div
                ref={introRingRef}
                className="absolute h-[13vw] w-[13vw] rounded-full border-4 border-white/80 opacity-0"
                style={{ boxShadow: `0 0 40px ${p1Fighter.accentHex}, 0 0 60px ${p2Fighter.accentHex}` }}
              />
              <div ref={introVsRef} className="relative flex h-[11vw] w-[11vw] items-center justify-center opacity-0">
                <div className="clip-hex absolute inset-0 bg-gradient-to-b from-white via-slate-400 to-slate-800 shadow-[0_0_54px_rgba(255,255,255,0.58)]" />
                <div className="clip-hex absolute inset-[5px] flex flex-col items-center justify-center bg-[#040914]">
                  <span className="text-metallic-gold font-tech text-[4.2vw] leading-none font-black italic drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]">
                    VS
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============== TOP HUD (INTRO / FIGHT / FINISHER / VICTORY) ============== */}
        {state.phase !== 'SELECT' && (
          <StageHud
            p1Fighter={p1Fighter}
            p2Fighter={p2Fighter}
            teamAName={state.teamAName}
            teamBName={state.teamBName}
            round={state.round}
            winnerSide={winnerSide}
            koLanded={finisherImpacted || state.phase === 'VICTORY'}
            hudContainerRef={hudContainerRef}
          />
        )}

        {/* ============== FIGHT! CALLOUT BURST ============== */}
        {showFightCallout && (
          <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center">
            <div
              ref={fightCalloutRef}
              className="text-metallic-gold font-tech text-[8.5vw] font-black italic drop-shadow-[0_8px_36px_rgba(0,0,0,0.95)]"
              style={{
                WebkitTextStroke: '3px rgba(15, 23, 42, 0.9)',
                textShadow: '0 0 42px rgba(250, 204, 21, 0.75)',
              }}
            >
              FIGHT!
            </div>
          </div>
        )}

        {/* ============== FINISHER CINEMATIC LETTERBOX & CALLOUT ============== */}
        {isFinisherOrVictory && (
          <>
            <div className="pointer-events-none absolute top-0 right-0 left-0 z-30 h-[5.5%] bg-gradient-to-b from-black/90 to-transparent" />
            <div className="pointer-events-none absolute right-0 bottom-0 left-0 z-30 h-[6%] bg-gradient-to-t from-black/90 to-transparent" />
          </>
        )}

        {/* ============== SLANTED PRE-ATTACK ANNOUNCER CALLOUT (NO BOXES) ============== */}
        {state.phase === 'FINISHER' && callout && (
          <div
            ref={calloutBannerRef}
            className={`pointer-events-none absolute bottom-[12%] z-40 opacity-0 ${
              callout.side === 'P1' ? 'left-[4.5%]' : 'right-[4.5%] text-right'
            }`}
          >
            <div
              className={`inline-block -skew-x-12 px-[2vw] py-[0.55vw] ${
                callout.side === 'P1' ? 'border-l-[4px]' : 'border-r-[4px]'
              }`}
              style={{
                borderColor: callout.kind === 'finisher' ? '#facc15' : callout.fighter.accentHex,
                background:
                  callout.side === 'P1'
                    ? `linear-gradient(90deg, ${
                        callout.kind === 'finisher' ? 'rgba(250,204,21,0.22)' : `${callout.fighter.accentHex}28`
                      } 0%, transparent 100%)`
                    : `linear-gradient(270deg, ${
                        callout.kind === 'finisher' ? 'rgba(250,204,21,0.22)' : `${callout.fighter.accentHex}28`
                      } 0%, transparent 100%)`,
              }}
            >
              <div className="skew-x-12">
                <div
                  className="font-mono-tech text-[0.7vw] font-bold tracking-[0.28em] uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  style={{ color: callout.kind === 'finisher' ? '#fde047' : '#e2e8f0' }}
                >
                  {callout.kind === 'finisher' ? 'FINAL KO // ' : ''}
                  {callout.fighter.name}
                </div>
                <div
                  className={`font-tech font-black italic uppercase leading-tight drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] ${
                    callout.kind === 'finisher' ? 'text-[2.9vw]' : 'text-[2.2vw]'
                  }`}
                  style={{
                    color: callout.kind === 'finisher' ? '#facc15' : callout.fighter.accentHex,
                    textShadow:
                      callout.kind === 'finisher'
                        ? `0 0 28px ${callout.fighter.accentHex}cc, 0 0 18px rgba(250,204,21,0.65)`
                        : `0 0 22px ${callout.fighter.accentHex}99`,
                  }}
                >
                  {callout.moveName}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3-FRAME HITSTOP WHITE FLASH */}
        <div
          ref={hitFlashRef}
          className="pointer-events-none absolute inset-0 z-50 bg-white opacity-0"
        />

        {/* ============== K.O. & WINNER BANNERS ============== */}
        {showKoBanner && (
          <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center">
            <div ref={koBannerRef} className="relative flex flex-col items-center">
              <div
                className="text-metallic-gold font-tech text-[11vw] leading-[0.88] font-black italic tracking-tight"
                style={{
                  WebkitTextStroke: '4px rgba(15, 23, 42, 0.92)',
                  filter: 'drop-shadow(0 12px 38px rgba(0,0,0,0.95)) drop-shadow(0 0 36px rgba(250,204,21,0.55))',
                }}
              >
                K.O.
              </div>
            </div>

            {showWinnerBanner && winnerFighter && (
              <div
                ref={winnerBannerRef}
                className="clip-banner mt-4 border-2 bg-slate-950/92 px-[4vw] py-[0.85vw] text-center shadow-[0_0_50px_rgba(0,0,0,0.95)]"
                style={{
                  borderColor: winnerFighter.accentHex,
                  boxShadow: `0 0 42px ${winnerFighter.accentHex}77, inset 0 0 28px ${winnerFighter.accentHex}22`,
                }}
              >
                <div className="font-mono-tech text-[0.78vw] tracking-[0.34em] text-amber-300 uppercase">
                  WINNER: {winnerTeamName}
                </div>
                <div
                  className="font-tech text-[2.5vw] leading-tight font-black tracking-[0.12em] uppercase"
                  style={{ color: winnerFighter.accentHex }}
                >
                  {winnerFighter.name}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Broadcast Scanlines Overlay (ultra-subtle) */}
        <div className="bg-scanlines pointer-events-none absolute inset-0 z-40 opacity-15" />

        {/* Subtle Unobtrusive Audio Unlock Prompt */}
        {!audioUnlocked && (
          <button
            type="button"
            onClick={handleUnlockAudio}
            className="clip-chamfer-sm absolute top-3 right-3 z-50 flex items-center gap-1.5 border border-cyan-400/60 bg-slate-950/85 px-2.5 py-1 font-mono-tech text-[10px] tracking-[0.14em] text-cyan-200 uppercase transition hover:bg-cyan-500/20"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Click to Arm SFX
          </button>
        )}

        {/* Corner hover-only Mute button */}
        <button
          type="button"
          onClick={toggleMute}
          title={isMuted ? 'Unmute Stage Audio' : 'Mute Stage Audio'}
          className="absolute right-3 bottom-3 z-50 flex h-8 w-8 items-center justify-center rounded border border-white/15 bg-slate-950/60 text-slate-300 opacity-35 transition hover:opacity-100"
        >
          {isMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
        </button>
      </div>
    </div>
  );
}
