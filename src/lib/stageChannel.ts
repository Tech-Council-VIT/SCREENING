import type { FighterId, SfxProfile } from '../data/roster';

export const STAGE_CHANNEL_NAME = 'robowars-stage';
export const STAGE_STORAGE_KEY = 'robowars-stage-state-v6';
export const STAGE_NAME = 'SNOWY CYBERPUNK BRIDGE';

export const ANNOUNCE_BASE_MS = 600;
export const ANNOUNCE_FINISHER_MS = 1100;

export type OutputEngine = 'web_3d' | 'ue5_remote';

export type MatchPhase = 'SELECT' | 'INTRO' | 'FIGHT' | 'FINISHER' | 'VICTORY';

export type AftermathBeat =
  | 'IDLE'
  | 'BEAT_1_ANNOUNCE_LOSER'
  | 'BEAT_1_LOSER_ATTACK'
  | 'BEAT_2_ANNOUNCE_WINNER'
  | 'BEAT_2_WINNER_ATTACK'
  | 'BEAT_3_ANNOUNCE_FINISHER'
  | 'BEAT_3_FINISHER_KO'
  | 'IMPACT_KO';

export type PlayerSide = 'P1' | 'P2';

export type ArenaLightingMode = 'reactive' | 'stormy' | 'minimal';

export type IdleStyle = 'breathe' | 'basic_clip';

export type SfxKey =
  | 'CURSOR_MOVE'
  | 'SELECT_LOCK'
  | 'VS_SLAM'
  | 'ROUND_1'
  | 'FIGHT'
  | 'HIT_IMPACT'
  | 'KO'
  | 'VICTORY_FANFARE';

export interface StageState {
  phase: MatchPhase;
  p1FighterId: FighterId;
  p2FighterId: FighterId;
  p1Locked: boolean;
  p2Locked: boolean;
  teamAName: string;
  teamBName: string;
  round: number;
  winnerSide: PlayerSide | null;
  /** Monotonic counters so Arena knows when to re-trigger GSAP entrance animations */
  p1SelectSeq: number;
  p2SelectSeq: number;
  phaseSeq: number;
  finisherStartedAt: number | null;
  arenaLighting: ArenaLightingMode;
  idleStyle: IdleStyle;
  sfxEnabled: boolean;
  sfxVolume: number;
  outputEngine: OutputEngine;
  updatedAt: number;
}

export type StageMessage =
  | { type: 'STATE_SYNC'; payload: StageState; senderId: string; sentAt: number }
  | { type: 'SFX_TRIGGER'; key: SfxKey; senderId: string; sentAt: number }
  | {
      type: 'SFX_COMBAT_TEST';
      kind: 'base_hit' | 'ko_impact';
      profile: SfxProfile;
      fighterId?: FighterId;
      senderId: string;
      sentAt: number;
    }
  | { type: 'ARENA_HELLO'; senderId: string; sentAt: number }
  | { type: 'ARENA_HEARTBEAT'; senderId: string; phase: MatchPhase; sentAt: number }
  | { type: 'ARENA_BYE'; senderId: string; sentAt: number }
  | { type: 'HOST_PING'; senderId: string; sentAt: number }
  | {
      type: 'ARENA_FINISHER_COMPLETE';
      winnerSide: PlayerSide;
      phaseSeq: number;
      senderId: string;
      sentAt: number;
    };

export const INITIAL_STAGE_STATE: StageState = {
  phase: 'SELECT',
  p1FighterId: 'arc_vanguard',
  p2FighterId: 'furnace_brute',
  p1Locked: false,
  p2Locked: false,
  teamAName: 'TEAM ALPHA',
  teamBName: 'TEAM OMEGA',
  round: 1,
  winnerSide: null,
  p1SelectSeq: 1,
  p2SelectSeq: 1,
  phaseSeq: 1,
  finisherStartedAt: null,
  arenaLighting: 'reactive',
  idleStyle: 'basic_clip',
  sfxEnabled: true,
  sfxVolume: 85,
  outputEngine: 'web_3d',
  updatedAt: Date.now(),
};

export interface StageChannelHandle {
  channel: BroadcastChannel | null;
  post: (message: StageMessage) => void;
  close: () => void;
}

export function createSenderId(prefix: 'host' | 'arena'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36)}`;
}

/**
 * Opens a fresh BroadcastChannel('robowars-stage') instance per mount
 * so React StrictMode cleanup/remount never posts to a closed channel.
 */
export function createStageChannel(
  onMessage: (message: StageMessage) => void,
  selfId?: string,
): StageChannelHandle {
  const isSupported = typeof window !== 'undefined' && 'BroadcastChannel' in window;
  if (!isSupported) {
    return {
      channel: null,
      post: () => {},
      close: () => {},
    };
  }

  const channel = new BroadcastChannel(STAGE_CHANNEL_NAME);
  let closed = false;

  const handleMessage = (event: MessageEvent<StageMessage>) => {
    const data = event.data;
    if (!data || typeof data !== 'object' || !('type' in data)) return;
    if (selfId && 'senderId' in data && data.senderId === selfId) return;
    onMessage(data);
  };

  channel.addEventListener('message', handleMessage);

  return {
    channel,
    post: (message: StageMessage) => {
      if (closed) return;
      try {
        channel.postMessage(message);
      } catch {
        // Ignore post errors if tab is tearing down
      }
    },
    close: () => {
      if (closed) return;
      closed = true;
      channel.removeEventListener('message', handleMessage);
      channel.close();
    },
  };
}

export function loadPersistedState(): StageState {
  if (typeof window === 'undefined') return { ...INITIAL_STAGE_STATE };
  try {
    const raw = window.localStorage.getItem(STAGE_STORAGE_KEY);
    if (!raw) return { ...INITIAL_STAGE_STATE };
    const parsed = JSON.parse(raw) as Partial<StageState>;
    return {
      phase: parsed.phase ?? INITIAL_STAGE_STATE.phase,
      p1FighterId: parsed.p1FighterId ?? INITIAL_STAGE_STATE.p1FighterId,
      p2FighterId: parsed.p2FighterId ?? INITIAL_STAGE_STATE.p2FighterId,
      p1Locked: typeof parsed.p1Locked === 'boolean' ? parsed.p1Locked : INITIAL_STAGE_STATE.p1Locked,
      p2Locked: typeof parsed.p2Locked === 'boolean' ? parsed.p2Locked : INITIAL_STAGE_STATE.p2Locked,
      teamAName: typeof parsed.teamAName === 'string' ? parsed.teamAName : INITIAL_STAGE_STATE.teamAName,
      teamBName: typeof parsed.teamBName === 'string' ? parsed.teamBName : INITIAL_STAGE_STATE.teamBName,
      round: typeof parsed.round === 'number' ? parsed.round : INITIAL_STAGE_STATE.round,
      winnerSide: parsed.winnerSide ?? null,
      p1SelectSeq: typeof parsed.p1SelectSeq === 'number' ? parsed.p1SelectSeq : INITIAL_STAGE_STATE.p1SelectSeq,
      p2SelectSeq: typeof parsed.p2SelectSeq === 'number' ? parsed.p2SelectSeq : INITIAL_STAGE_STATE.p2SelectSeq,
      phaseSeq: typeof parsed.phaseSeq === 'number' ? parsed.phaseSeq : INITIAL_STAGE_STATE.phaseSeq,
      finisherStartedAt:
        typeof parsed.finisherStartedAt === 'number' ? parsed.finisherStartedAt : null,
      arenaLighting: parsed.arenaLighting ?? INITIAL_STAGE_STATE.arenaLighting,
      idleStyle: parsed.idleStyle ?? INITIAL_STAGE_STATE.idleStyle,
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean'
          ? parsed.sfxEnabled
          : INITIAL_STAGE_STATE.sfxEnabled,
      sfxVolume:
        typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
          ? Math.max(0, Math.min(100, Math.round(parsed.sfxVolume)))
          : INITIAL_STAGE_STATE.sfxVolume,
      outputEngine:
        parsed.outputEngine === 'ue5_remote' ? 'ue5_remote' : INITIAL_STAGE_STATE.outputEngine,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return { ...INITIAL_STAGE_STATE };
  }
}

export function savePersistedState(state: StageState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
