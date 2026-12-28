import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Lock,
  Unlock,
  Shuffle,
  ArrowLeftRight,
  Play,
  Swords,
  Trophy,
  RotateCcw,
  Volume2,
  Radio,
  Zap,
  Shield,
  Sparkles,
} from 'lucide-react';
import {
  getRandomFighterId,
  ROSTER_LIST,
  ROSTER_MAP,
  type FighterId,
} from '../data/roster';
import {
  ANNOUNCE_BASE_MS,
  ANNOUNCE_FINISHER_MS,
  createSenderId,
  createStageChannel,
  INITIAL_STAGE_STATE,
  loadPersistedState,
  savePersistedState,
  type ArenaLightingMode,
  type IdleStyle,
  type MatchPhase,
  type PlayerSide,
  type SfxKey,
  type StageChannelHandle,
  type StageState,
} from '../lib/stageChannel';
import { sfxEngine } from '../lib/sfxEngine';
import {
  uePing,
  uePlayMatchAftermath,
  ueResetStage,
  ueSelectFighter,
  ueStartIntro,
  ueToggleAudio,
} from '../lib/ueRemoteBridge';
import { FighterEmblem } from '../components/FighterEmblem';

const SOUNDBOARD_ITEMS: { key: SfxKey; label: string; color: string }[] = [
  { key: 'ROUND_1', label: 'ROUND 1', color: '#f59e0b' },
  { key: 'FIGHT', label: 'FIGHT!', color: '#ef4444' },
  { key: 'VS_SLAM', label: 'VS SLAM', color: '#06b6d4' },
  { key: 'SELECT_LOCK', label: 'SELECT LOCK', color: '#22c55e' },
  { key: 'HIT_IMPACT', label: 'HIT IMPACT', color: '#f97316' },
  { key: 'KO', label: 'K.O.', color: '#eab308' },
  { key: 'VICTORY_FANFARE', label: 'VICTORY', color: '#a855f7' },
];

const PHASE_BADGE: Record<MatchPhase, string> = {
  SELECT: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50',
  INTRO: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  FIGHT: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  FINISHER: 'bg-rose-500/20 text-rose-300 border-rose-400/50 animate-pulse',
  VICTORY: 'bg-purple-500/20 text-purple-300 border-purple-400/50',
};

export function HostPanel() {
  const [state, setState] = useState<StageState>(() => loadPersistedState());
  const [activeSlot, setActiveSlot] = useState<PlayerSide>('P1');
  const [rosterFilter, setRosterFilter] = useState<'ALL' | 'WAVE1' | 'WAVE2'>('ALL');
  const [arenaLastSeen, setArenaLastSeen] = useState<number>(0);
  const [ueConnected, setUeConnected] = useState<boolean>(false);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [localSfxPreview, setLocalSfxPreview] = useState(true);

  const channelRef = useRef<StageChannelHandle | null>(null);
  const senderIdRef = useRef<string>(createSenderId('host'));
  const stateRef = useRef<StageState>(state);
  stateRef.current = state;

  const isArenaConnected = arenaLastSeen > 0 && nowTs - arenaLastSeen < 4000;
  const isUeMode = state.outputEngine === 'ue5_remote';
  const filteredRoster =
    rosterFilter === 'ALL'
      ? ROSTER_LIST
      : rosterFilter === 'WAVE1'
        ? ROSTER_LIST.filter((f) => f.wave === 1)
        : ROSTER_LIST.filter((f) => f.wave === 2);

  const p1Fighter = ROSTER_MAP[state.p1FighterId];
  const p2Fighter = ROSTER_MAP[state.p2FighterId];
  const activeFighter = activeSlot === 'P1' ? p1Fighter : p2Fighter;
  const winnerFighter =
    state.winnerSide === 'P1' ? p1Fighter : state.winnerSide === 'P2' ? p2Fighter : null;
  const loserFighter =
    state.winnerSide === 'P1' ? p2Fighter : state.winnerSide === 'P2' ? p1Fighter : null;

  // Keep Host local preview SFX bus synced with master toggle & volume slider
  useEffect(() => {
    sfxEngine.setMuted(!state.sfxEnabled);
    sfxEngine.setVolume(state.sfxVolume / 100);
  }, [state.sfxEnabled, state.sfxVolume]);

  const commitState = useCallback((updater: (prev: StageState) => StageState) => {
    setState((prev) => {
      const nextRaw = updater(prev);
      const next: StageState = {
        ...nextRaw,
        updatedAt: Math.max(Date.now(), prev.updatedAt + 1),
      };
      savePersistedState(next);
      channelRef.current?.post({
        type: 'STATE_SYNC',
        payload: next,
        senderId: senderIdRef.current,
        sentAt: Date.now(),
      });
      return next;
    });
  }, []);

  // BroadcastChannel setup
  useEffect(() => {
    const senderId = senderIdRef.current;
    const handle = createStageChannel((msg) => {
      if (msg.type === 'ARENA_HELLO') {
        setArenaLastSeen(Date.now());
        // Push current authoritative state immediately to newly opened arena
        handle.post({
          type: 'STATE_SYNC',
          payload: stateRef.current,
          senderId,
          sentAt: Date.now(),
        });
      } else if (msg.type === 'ARENA_HEARTBEAT') {
        setArenaLastSeen(Date.now());
      } else if (msg.type === 'ARENA_BYE') {
        setArenaLastSeen(0);
      } else if (msg.type === 'ARENA_FINISHER_COMPLETE') {
        commitState((prev) => {
          if (prev.phase === 'FINISHER' && prev.phaseSeq === msg.phaseSeq) {
            return {
              ...prev,
              phase: 'VICTORY',
            };
          }
          return prev;
        });
      }
    }, senderId);

    channelRef.current = handle;

    // Probe if an Arena tab is already open
    handle.post({ type: 'HOST_PING', senderId, sentAt: Date.now() });

    const clock = window.setInterval(() => {
      setNowTs(Date.now());
    }, 100);

    return () => {
      window.clearInterval(clock);
      handle.close();
      channelRef.current = null;
    };
  }, [commitState]);

  // Poll UE 5.9 Remote Control API status when UE mode is active
  useEffect(() => {
    if (!isUeMode) return;
    let cancelled = false;
    const check = async () => {
      const ok = await uePing();
      if (!cancelled) setUeConnected(ok);
    };
    void check();
    const id = window.setInterval(check, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [isUeMode]);

  // Sequential 6-Beat Aftermath countdown progress (for Host telemetry display)
  const finisherElapsed =
    state.phase === 'FINISHER' && state.finisherStartedAt
      ? Math.max(0, nowTs - state.finisherStartedAt)
      : 0;
  const beat1Ms = loserFighter?.basicDurationMs ?? 1800;
  const beat2Ms = winnerFighter?.basicDurationMs ?? 1800;
  const beat3ImpactMs = winnerFighter?.impactFrameTime ?? 2200;
  const t1End = ANNOUNCE_BASE_MS + beat1Ms;
  const t2AnnounceEnd = t1End + ANNOUNCE_BASE_MS;
  const t2End = t2AnnounceEnd + beat2Ms;
  const t3AnnounceEnd = t2End + ANNOUNCE_FINISHER_MS;
  const finisherTotalMs = t3AnnounceEnd + beat3ImpactMs;
  const finisherProgress = Math.min(100, (finisherElapsed / finisherTotalMs) * 100);
  const activeStep: 1 | 2 | 3 =
    finisherElapsed < t1End ? 1 : finisherElapsed < t2End ? 2 : 3;
  const activeBeatLabel =
    finisherElapsed < ANNOUNCE_BASE_MS
      ? 'ANNOUNCE LOSER'
      : finisherElapsed < t1End
        ? 'LOSER STRIKE'
        : finisherElapsed < t2AnnounceEnd
          ? 'ANNOUNCE WINNER'
          : finisherElapsed < t2End
            ? 'WINNER STRIKE'
            : finisherElapsed < t3AnnounceEnd
              ? 'ANNOUNCE FINISHER'
              : finisherElapsed < finisherTotalMs
                ? 'FINISHER KO'
                : 'K.O. IMPACT';

  const assignFighter = (fighterId: FighterId, targetSide: PlayerSide = activeSlot) => {
    const teamName = targetSide === 'P1' ? stateRef.current.teamAName : stateRef.current.teamBName;
    if (stateRef.current.outputEngine === 'ue5_remote') {
      void ueSelectFighter(targetSide, fighterId, teamName);
    }
    commitState((prev) => {
      if (targetSide === 'P1') {
        return {
          ...prev,
          p1FighterId: fighterId,
          p1SelectSeq: prev.p1SelectSeq + 1,
        };
      }
      return {
        ...prev,
        p2FighterId: fighterId,
        p2SelectSeq: prev.p2SelectSeq + 1,
      };
    });
  };

  const triggerSfx = (key: SfxKey) => {
    channelRef.current?.post({
      type: 'SFX_TRIGGER',
      key,
      senderId: senderIdRef.current,
      sentAt: Date.now(),
    });
    if (localSfxPreview) {
      sfxEngine.unlockAudio().then(() => sfxEngine.playSfx(key));
    }
  };

  const triggerCombatTest = (kind: 'base_hit' | 'ko_impact') => {
    channelRef.current?.post({
      type: 'SFX_COMBAT_TEST',
      kind,
      profile: activeFighter.sfxProfile,
      fighterId: activeFighter.id,
      senderId: senderIdRef.current,
      sentAt: Date.now(),
    });
    if (localSfxPreview) {
      sfxEngine.unlockAudio().then(() => {
        if (kind === 'base_hit') {
          sfxEngine.playBaseHit(activeFighter.sfxProfile, { fighterId: activeFighter.id });
        } else {
          sfxEngine.playKoImpact(activeFighter.sfxProfile);
        }
      });
    }
  };

  const openArenaTab = () => {
    window.open('/arena', 'robowars-arena-stage', 'noopener');
  };

  // Master Stage Transitions
  const goToSelect = () => {
    commitState((prev) => ({
      ...prev,
      phase: 'SELECT',
      winnerSide: null,
      finisherStartedAt: null,
      phaseSeq: prev.phaseSeq + 1,
    }));
  };

  const launchIntro = () => {
    if (stateRef.current.outputEngine === 'ue5_remote') {
      const s = stateRef.current;
      void ueStartIntro(s.p1FighterId, s.p2FighterId, s.teamAName, s.teamBName, s.round);
    }
    commitState((prev) => ({
      ...prev,
      phase: 'INTRO',
      p1Locked: true,
      p2Locked: true,
      winnerSide: null,
      finisherStartedAt: null,
      phaseSeq: prev.phaseSeq + 1,
    }));
  };

  const startFight = () => {
    commitState((prev) => ({
      ...prev,
      phase: 'FIGHT',
      p1Locked: true,
      p2Locked: true,
      winnerSide: null,
      finisherStartedAt: null,
      phaseSeq: prev.phaseSeq + 1,
    }));
  };

  const triggerWinnerFinisher = (winnerSide: PlayerSide) => {
    if (stateRef.current.outputEngine === 'ue5_remote') {
      const s = stateRef.current;
      void uePlayMatchAftermath(winnerSide, s.p1FighterId, s.p2FighterId, s.sfxEnabled);
    }
    commitState((prev) => ({
      ...prev,
      phase: 'FINISHER',
      winnerSide,
      finisherStartedAt: Date.now(),
      phaseSeq: prev.phaseSeq + 1,
    }));
  };

  const resetMatch = () => {
    if (stateRef.current.outputEngine === 'ue5_remote') {
      void ueResetStage();
    }
    commitState((prev) => ({
      ...INITIAL_STAGE_STATE,
      p1FighterId: prev.p1FighterId,
      p2FighterId: prev.p2FighterId,
      teamAName: prev.teamAName,
      teamBName: prev.teamBName,
      p1SelectSeq: prev.p1SelectSeq + 1,
      p2SelectSeq: prev.p2SelectSeq + 1,
      phaseSeq: prev.phaseSeq + 1,
      arenaLighting: prev.arenaLighting,
      idleStyle: prev.idleStyle,
      sfxEnabled: prev.sfxEnabled,
      sfxVolume: prev.sfxVolume,
      outputEngine: prev.outputEngine,
      updatedAt: Date.now(),
    }));
  };

  return (
    <div className="min-h-screen bg-[#050911] text-slate-100">
      <div className="bg-hex-mesh fixed inset-0 pointer-events-none opacity-25" />

      <div className="relative mx-auto max-w-[1440px] space-y-5 p-4 md:p-6">
        {/* TOP BAR */}
        <header className="clip-chamfer surface-metal flex flex-wrap items-center justify-between gap-4 border border-slate-700/80 px-5 py-3.5 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="clip-hex flex h-11 w-11 items-center justify-center bg-gradient-to-br from-cyan-400 to-blue-600 p-[2px]">
              <div className="clip-hex flex h-full w-full items-center justify-center bg-slate-950">
                <Swords className="h-5 w-5 text-cyan-300" />
              </div>
            </div>
            <div>
              <h1 className="font-tech text-xl font-black tracking-[0.18em] text-white uppercase">
                ROBO WARS // HOST CONSOLE
              </h1>
              <div className="flex items-center gap-2 font-mono-tech text-[11px] tracking-[0.18em] text-slate-400">
                <span>CHANNEL: robowars-stage</span>
                <span>·</span>
                <span>ROUND {state.round}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Phase Badge */}
            <span
              className={`clip-chamfer-sm border px-3 py-1 font-tech text-xs font-bold tracking-[0.2em] ${PHASE_BADGE[state.phase]}`}
            >
              STATE: {state.phase}
            </span>

            {/* Connection Indicator */}
            <div
              className={`clip-chamfer-sm flex items-center gap-2 border px-3 py-1.5 font-mono-tech text-xs font-bold tracking-wider ${
                isUeMode
                  ? ueConnected
                    ? 'border-purple-400/70 bg-purple-500/20 text-purple-200'
                    : 'border-rose-500/60 bg-rose-500/15 text-rose-300'
                  : isArenaConnected
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  (isUeMode ? ueConnected : isArenaConnected) ? 'animate-pulse' : ''
                }`}
              />
              {isUeMode
                ? ueConnected
                  ? 'UE 5.9 ONLINE'
                  : 'UE 5.9 OFFLINE'
                : isArenaConnected
                  ? 'ARENA CONNECTED'
                  : 'ARENA OFFLINE'}
            </div>

            <button
              type="button"
              onClick={openArenaTab}
              className="clip-chamfer-sm flex cursor-pointer items-center gap-2 border border-cyan-400/70 bg-cyan-500/20 px-4 py-1.5 font-tech text-xs font-bold tracking-[0.14em] text-cyan-200 transition hover:bg-cyan-500/35"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              LAUNCH /ARENA
            </button>
          </div>
        </header>

        {/* MAIN 2-COLUMN GRID */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: TEAM SETUP + ROSTER GRID */}
          <div className="space-y-5 lg:col-span-8">
            {/* P1 / P2 Live Matchup Cards */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* P1 Card */}
              <div
                onClick={() => setActiveSlot('P1')}
                className={`clip-chamfer cursor-pointer border bg-slate-900/80 p-4 transition ${
                  activeSlot === 'P1' ? 'ring-2 ring-cyan-400/80' : 'opacity-90 hover:opacity-100'
                }`}
                style={{ borderColor: `${p1Fighter.accentHex}88` }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-tech text-xs font-bold tracking-[0.2em] text-cyan-300">
                    PLAYER 1 {activeSlot === 'P1' ? '● ASSIGNING' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      commitState((p) => ({ ...p, p1Locked: !p.p1Locked }));
                    }}
                    className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${
                      state.p1Locked
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-600 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {state.p1Locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    {state.p1Locked ? 'READY' : 'LOCK'}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <FighterEmblem fighterId={p1Fighter.id} accentHex={p1Fighter.accentHex} className="h-14 w-14 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-2xl font-black tracking-wide" style={{ color: p1Fighter.accentHex }}>
                      {p1Fighter.name}
                    </div>
                    <div className="truncate font-mono-tech text-[11px] text-slate-400">
                      {p1Fighter.sub} · IMPACT {p1Fighter.impactFrameTime}ms
                    </div>
                  </div>
                </div>

                <label className="mt-3 block">
                  <span className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">Team A Label</span>
                  <input
                    type="text"
                    value={state.teamAName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => commitState((p) => ({ ...p, teamAName: e.target.value.toUpperCase() }))}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-display text-lg font-bold tracking-wider text-white uppercase focus:border-cyan-400 focus:outline-none"
                  />
                </label>
              </div>

              {/* P2 Card */}
              <div
                onClick={() => setActiveSlot('P2')}
                className={`clip-chamfer cursor-pointer border bg-slate-900/80 p-4 transition ${
                  activeSlot === 'P2' ? 'ring-2 ring-rose-400/80' : 'opacity-90 hover:opacity-100'
                }`}
                style={{ borderColor: `${p2Fighter.accentHex}88` }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-tech text-xs font-bold tracking-[0.2em] text-rose-300">
                    PLAYER 2 {activeSlot === 'P2' ? '● ASSIGNING' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      commitState((p) => ({ ...p, p2Locked: !p.p2Locked }));
                    }}
                    className={`flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${
                      state.p2Locked
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                        : 'border-slate-600 bg-slate-800 text-slate-300'
                    }`}
                  >
                    {state.p2Locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    {state.p2Locked ? 'READY' : 'LOCK'}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <FighterEmblem fighterId={p2Fighter.id} accentHex={p2Fighter.accentHex} className="h-14 w-14 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-2xl font-black tracking-wide" style={{ color: p2Fighter.accentHex }}>
                      {p2Fighter.name}
                    </div>
                    <div className="truncate font-mono-tech text-[11px] text-slate-400">
                      {p2Fighter.sub} · IMPACT {p2Fighter.impactFrameTime}ms
                    </div>
                  </div>
                </div>

                <label className="mt-3 block">
                  <span className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">Team B Label</span>
                  <input
                    type="text"
                    value={state.teamBName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => commitState((p) => ({ ...p, teamBName: e.target.value.toUpperCase() }))}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-display text-lg font-bold tracking-wider text-white uppercase focus:border-rose-400 focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Roster Selection Grid */}
            <section className="clip-chamfer border border-slate-800 bg-slate-900/75 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Shield className="h-4 w-4 text-cyan-400" />
                  <h2 className="font-tech text-sm font-bold tracking-[0.18em] text-slate-100 uppercase">
                    ROSTER ({filteredRoster.length})
                  </h2>
                  <div className="ml-2 flex gap-1">
                    {(
                      [
                        { id: 'ALL', label: 'ALL (13)' },
                        { id: 'WAVE1', label: 'WAVE 1 (6)' },
                        { id: 'WAVE2', label: 'WAVE 2 (7)' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRosterFilter(tab.id)}
                        className={`cursor-pointer rounded border px-2 py-0.5 font-tech text-[10px] font-bold tracking-[0.12em] transition ${
                          rosterFilter === tab.id
                            ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                            : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      commitState((p) => ({
                        ...p,
                        p1FighterId: p.p2FighterId,
                        p2FighterId: p.p1FighterId,
                        p1SelectSeq: p.p1SelectSeq + 1,
                        p2SelectSeq: p.p2SelectSeq + 1,
                      }))
                    }
                    className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono-tech text-[11px] text-slate-200 transition hover:bg-slate-700"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    SWAP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const p1 = getRandomFighterId();
                      const p2 = getRandomFighterId(p1);
                      commitState((p) => ({
                        ...p,
                        p1FighterId: p1,
                        p2FighterId: p2,
                        p1SelectSeq: p.p1SelectSeq + 1,
                        p2SelectSeq: p.p2SelectSeq + 1,
                      }));
                    }}
                    className="flex cursor-pointer items-center gap-1.5 rounded border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 font-mono-tech text-[11px] text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    RANDOMIZE
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {filteredRoster.map((f) => {
                  const isP1 = state.p1FighterId === f.id;
                  const isP2 = state.p2FighterId === f.id;
                  return (
                    <div
                      key={f.id}
                      onClick={() => assignFighter(f.id)}
                      className="clip-chamfer-sm group relative flex cursor-pointer flex-col justify-between border bg-slate-950/90 p-3 transition hover:-translate-y-0.5"
                      style={{
                        borderColor: isP1 || isP2 ? f.accentHex : 'rgba(51,65,85,0.85)',
                        boxShadow: isP1 || isP2 ? `0 0 18px ${f.accentHex}33` : undefined,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <FighterEmblem fighterId={f.id} accentHex={f.accentHex} className="h-10 w-10 shrink-0" />
                          <div className="min-w-0">
                            <div className="truncate font-display text-lg leading-tight font-extrabold tracking-wide text-white">
                              {f.name}
                            </div>
                            <div className="truncate font-mono-tech text-[9px] tracking-[0.14em] text-slate-400">
                              {f.code} · {f.archetype}
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-1">
                          {isP1 && <span className="rounded bg-cyan-400 px-1.5 py-0.5 font-tech text-[9px] font-black text-slate-950">P1</span>}
                          {isP2 && <span className="rounded bg-rose-400 px-1.5 py-0.5 font-tech text-[9px] font-black text-slate-950">P2</span>}
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-4 gap-1 font-mono-tech text-[9px] text-slate-300">
                        <div className="rounded bg-slate-900 px-1.5 py-0.5 text-center">ATK {f.stats.atk}</div>
                        <div className="rounded bg-slate-900 px-1.5 py-0.5 text-center">SPD {f.stats.spd}</div>
                        <div className="rounded bg-slate-900 px-1.5 py-0.5 text-center">DEF {f.stats.def}</div>
                        <div className="rounded bg-slate-900 px-1.5 py-0.5 text-center">TEC {f.stats.tech}</div>
                      </div>

                      <div className="mt-2.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            assignFighter(f.id, 'P1');
                          }}
                          className={`flex-1 cursor-pointer rounded border py-1 font-tech text-[10px] font-bold tracking-wider transition ${
                            isP1
                              ? 'border-cyan-400 bg-cyan-500/30 text-cyan-200'
                              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400/60'
                          }`}
                        >
                          SET P1
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            assignFighter(f.id, 'P2');
                          }}
                          className={`flex-1 cursor-pointer rounded border py-1 font-tech text-[10px] font-bold tracking-wider transition ${
                            isP2
                              ? 'border-rose-400 bg-rose-500/30 text-rose-200'
                              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400/60'
                          }`}
                        >
                          SET P2
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* RIGHT: MASTER MATCH STATE CONTROLS + SOUNDBOARD */}
          <div className="space-y-5 lg:col-span-4">
            <section className="clip-chamfer border border-cyan-500/35 bg-slate-900/85 p-4 shadow-xl">
              <div className="mb-3 flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-400" />
                <h2 className="font-tech text-sm font-bold tracking-[0.18em] text-white uppercase">
                  MASTER STATE CONTROLS
                </h2>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={goToSelect}
                  className="clip-chamfer-sm flex w-full cursor-pointer items-center justify-between border border-slate-700 bg-slate-800/90 px-4 py-2.5 font-tech text-xs font-bold tracking-[0.16em] text-slate-200 transition hover:bg-slate-700"
                >
                  <span>1. CHARACTER SELECT</span>
                  <span className="font-mono-tech text-[10px] text-slate-400">SELECT</span>
                </button>

                <button
                  type="button"
                  onClick={launchIntro}
                  className="clip-chamfer-sm flex w-full cursor-pointer items-center justify-between border border-amber-400/70 bg-amber-500/20 px-4 py-3 font-tech text-xs font-bold tracking-[0.14em] text-amber-200 shadow-[0_0_20px_rgba(245,158,11,0.18)] transition hover:bg-amber-500/30"
                >
                  <span className="flex items-center gap-2">
                    <Play className="h-4 w-4" />
                    LOCK TEAMS & LAUNCH INTRO
                  </span>
                  <span className="font-mono-tech text-[10px]">INTRO</span>
                </button>

                <button
                  type="button"
                  onClick={startFight}
                  className="clip-chamfer-sm flex w-full cursor-pointer items-center justify-between border border-emerald-400/70 bg-emerald-500/20 px-4 py-3 font-tech text-xs font-bold tracking-[0.14em] text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.2)] transition hover:bg-emerald-500/30"
                >
                  <span className="flex items-center gap-2">
                    <Swords className="h-4 w-4" />
                    START FIGHT
                  </span>
                  <span className="font-mono-tech text-[10px]">FIGHT</span>
                </button>

                <div className="my-2 border-t border-slate-700/70 pt-2">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                      ROUND
                    </span>
                    <div className="flex gap-1.5">
                      {[1, 2, 3].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => commitState((p) => ({ ...p, round: r }))}
                          className={`h-7 w-9 cursor-pointer rounded border font-tech text-xs font-bold transition ${
                            state.round === r
                              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                          }`}
                        >
                          R{r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mb-2 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    SEQUENTIAL KO (LOSER 1 → WINNER 2)
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => triggerWinnerFinisher('P1')}
                      className="clip-chamfer-sm flex w-full cursor-pointer items-center justify-between border px-4 py-3 font-tech text-xs font-black tracking-[0.12em] text-white transition hover:brightness-125"
                      style={{
                        borderColor: p1Fighter.accentHex,
                        backgroundColor: `${p1Fighter.accentHex}28`,
                        boxShadow: `0 0 20px ${p1Fighter.accentHex}2a`,
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className="h-4 w-4" style={{ color: p1Fighter.accentHex }} />
                        TEAM A WINS (FINISHER)
                      </span>
                      <span className="font-mono-tech text-[10px] opacity-80">P1</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerWinnerFinisher('P2')}
                      className="clip-chamfer-sm flex w-full cursor-pointer items-center justify-between border px-4 py-3 font-tech text-xs font-black tracking-[0.12em] text-white transition hover:brightness-125"
                      style={{
                        borderColor: p2Fighter.accentHex,
                        backgroundColor: `${p2Fighter.accentHex}28`,
                        boxShadow: `0 0 20px ${p2Fighter.accentHex}2a`,
                      }}
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className="h-4 w-4" style={{ color: p2Fighter.accentHex }} />
                        TEAM B WINS (FINISHER)
                      </span>
                      <span className="font-mono-tech text-[10px] opacity-80">P2</span>
                    </button>
                  </div>
                </div>

                {/* Live 3-Step Sequential Aftermath Beat Indicator */}
                {state.phase === 'FINISHER' && winnerFighter && (
                  <div className="rounded border border-rose-500/50 bg-rose-950/35 p-3">
                    <div className="mb-2 grid grid-cols-3 gap-1 text-center font-tech text-[9px] font-bold tracking-[0.12em]">
                      {(
                        [
                          { step: 1, label: 'LOSER ATTACK' },
                          { step: 2, label: 'WINNER ATTACK' },
                          { step: 3, label: 'FINAL KO' },
                        ] as const
                      ).map((item) => {
                        const isCurrent = activeStep === item.step;
                        const isDone = activeStep > item.step;
                        return (
                          <div
                            key={item.step}
                            className={`rounded border px-1 py-1 transition ${
                              isCurrent
                                ? 'border-amber-400 bg-amber-500/25 text-amber-200 shadow-[0_0_10px_rgba(250,204,21,0.3)]'
                                : isDone
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                  : 'border-slate-700/70 bg-slate-950/60 text-slate-500'
                            }`}
                          >
                            {item.label}
                          </div>
                        );
                      })}
                    </div>
                    <div className="mb-1 flex items-center justify-between gap-2 font-mono-tech text-[10px] text-rose-200">
                      <span className="truncate font-bold">{activeBeatLabel}</span>
                      <span className="shrink-0">
                        {Math.min(finisherElapsed, finisherTotalMs)} / {finisherTotalMs}ms
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded bg-slate-950">
                      <div
                        className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 transition-[width] duration-75"
                        style={{ width: `${finisherProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={resetMatch}
                  className="clip-chamfer-sm mt-2 flex w-full cursor-pointer items-center justify-center gap-2 border border-rose-500/60 bg-rose-500/15 px-4 py-2.5 font-tech text-xs font-bold tracking-[0.16em] text-rose-200 transition hover:bg-rose-500/25"
                >
                  <RotateCcw className="h-4 w-4" />
                  RESET MATCH
                </button>

                {/* Output Engine Toggle (Web 3D Stage vs UE 5.9 Remote Control API) */}
                <div className="mt-3 border-t border-slate-700/70 pt-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    <Radio className="h-3 w-3 text-purple-400" />
                    OUTPUT ENGINE
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => commitState((p) => ({ ...p, outputEngine: 'web_3d' }))}
                      className={`clip-chamfer-sm cursor-pointer border py-1.5 font-tech text-[10px] font-bold tracking-[0.1em] uppercase transition ${
                        !isUeMode
                          ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.28)]'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      WEB 3D STAGE
                    </button>
                    <button
                      type="button"
                      onClick={() => commitState((p) => ({ ...p, outputEngine: 'ue5_remote' }))}
                      className={`clip-chamfer-sm cursor-pointer border py-1.5 font-tech text-[10px] font-bold tracking-[0.1em] uppercase transition ${
                        isUeMode
                          ? 'border-purple-400 bg-purple-500/25 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.28)]'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      UNREAL ENGINE 5.9
                    </button>
                  </div>
                </div>

                {/* Combat SFX Engine Master Controls */}
                <div className="mt-3 space-y-2.5 border-t border-slate-700/70 pt-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                      <Volume2 className="h-3 w-3 text-amber-400" />
                      COMBAT SFX
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextEnabled = !stateRef.current.sfxEnabled;
                        if (stateRef.current.outputEngine === 'ue5_remote') {
                          void ueToggleAudio(nextEnabled, stateRef.current.sfxVolume);
                        }
                        commitState((p) => ({ ...p, sfxEnabled: nextEnabled }));
                      }}
                      className={`clip-chamfer-sm cursor-pointer border px-3 py-1 font-tech text-[10px] font-bold tracking-[0.16em] uppercase transition ${
                        state.sfxEnabled
                          ? 'border-amber-400 bg-amber-500/25 text-amber-200 shadow-[0_0_12px_rgba(250,204,21,0.28)]'
                          : 'border-slate-700 bg-slate-950 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {state.sfxEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Master Volume Slider (0-100%) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-mono-tech text-[10px] text-slate-400">
                      <span>MASTER VOLUME</span>
                      <span className="font-bold text-amber-300">{state.sfxVolume}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={state.sfxVolume}
                      onChange={(e) => {
                        const vol = Number(e.target.value);
                        if (stateRef.current.outputEngine === 'ue5_remote') {
                          void ueToggleAudio(stateRef.current.sfxEnabled, vol);
                        }
                        commitState((p) => ({ ...p, sfxVolume: vol }));
                      }}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded bg-slate-800 accent-amber-400"
                    />
                  </div>

                  {/* Active Fighter SFX Audition */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono-tech text-[9px] tracking-[0.12em] text-slate-400 uppercase">
                      <span className="truncate">{activeFighter.name}</span>
                      <span style={{ color: activeFighter.accentHex }}>{activeFighter.sfxProfile}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => triggerCombatTest('base_hit')}
                        className="clip-chamfer-sm cursor-pointer border border-cyan-500/50 bg-cyan-500/15 py-1.5 font-tech text-[10px] font-bold tracking-[0.1em] text-cyan-200 transition hover:bg-cyan-500/25 active:scale-95"
                      >
                        TEST BASE HIT
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerCombatTest('ko_impact')}
                        className="clip-chamfer-sm cursor-pointer border border-rose-500/60 bg-rose-500/15 py-1.5 font-tech text-[10px] font-bold tracking-[0.1em] text-rose-200 transition hover:bg-rose-500/25 active:scale-95"
                      >
                        TEST KO IMPACT
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3D Bridge Lighting Mode Toggle */}
                <div className="mt-3 border-t border-slate-700/70 pt-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    <Sparkles className="h-3 w-3 text-cyan-400" />
                    ARENA LIGHTING (3D)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['reactive', 'stormy', 'minimal'] as ArenaLightingMode[]).map((mode) => {
                      const active = state.arenaLighting === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => commitState((p) => ({ ...p, arenaLighting: mode }))}
                          className={`clip-chamfer-sm cursor-pointer border py-1.5 font-tech text-[10px] font-bold tracking-[0.14em] uppercase transition ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/25 text-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.28)]'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                          }`}
                        >
                          {mode}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Idle Animation Style Toggle */}
                <div className="mt-3 border-t border-slate-700/70 pt-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                    <Shield className="h-3 w-3 text-emerald-400" />
                    IDLE STYLE
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'breathe', label: 'BREATHE' },
                        { id: 'basic_clip', label: 'BASIC CLIP' },
                      ] as { id: IdleStyle; label: string }[]
                    ).map((opt) => {
                      const active = state.idleStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => commitState((p) => ({ ...p, idleStyle: opt.id }))}
                          className={`clip-chamfer-sm cursor-pointer border py-1.5 font-tech text-[10px] font-bold tracking-[0.14em] uppercase transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>

            {/* Audio Soundboard */}
            <section className="clip-chamfer border border-slate-800 bg-slate-900/75 p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-purple-400" />
                  <h2 className="font-tech text-sm font-bold tracking-[0.18em] text-white uppercase">
                    AUDIO SOUNDBOARD
                  </h2>
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 font-mono-tech text-[10px] text-slate-400">
                  <input
                    type="checkbox"
                    checked={localSfxPreview}
                    onChange={(e) => setLocalSfxPreview(e.target.checked)}
                    className="accent-purple-400"
                  />
                  LOCAL PREVIEW
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {SOUNDBOARD_ITEMS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => triggerSfx(item.key)}
                    className="clip-chamfer-sm cursor-pointer border bg-slate-950 px-3 py-2.5 font-tech text-[11px] font-bold tracking-[0.14em] text-white transition hover:brightness-125 active:scale-95"
                    style={{
                      borderColor: `${item.color}88`,
                      boxShadow: `inset 0 0 18px ${item.color}1e`,
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
