export type FighterId =
  | 'arc_vanguard'
  | 'furnace_brute'
  | 'arachnid_assassin'
  | 'valkyrie_whip'
  | 'void_striker'
  | 'hazard_juggernaut';

export interface FighterStats {
  atk: number;
  spd: number;
  def: number;
  tech: number;
}

export interface FighterAnimationClips {
  /** Looping stance/idle clip played during SELECT, INTRO, FIGHT */
  idle: string;
  /** One-shot finisher clip played by the winner during FINISHER */
  finisher: string;
  /** Optional one-shot knockback/defeat clip played by the loser on impact */
  defeat: string;
}

export interface Fighter {
  id: FighterId;
  code: string;
  name: string;
  sub: string;
  archetype: string;
  baseAttackName: string;
  finisherName: string;
  /** Optional custom pre-recorded voice announcer MP3s under /public/audio/announcer/ */
  baseAttackVoice?: string;
  finisherVoice?: string;
  accentHex: string;
  stats: FighterStats;
  /** Path to rigged 3D fighter model inside /public/fighters/[id]/model.glb */
  modelUrl: string;
  /** Normalized standing height in Three.js world units on the bridge deck */
  heightScale: number;
  /** Optional Y-axis forward offset in radians if a model faces off-axis */
  facingOffsetRad?: number;
  /** Canonical Blender/glTF animation clip names (case-insensitive + fuzzy fallback) */
  clips: FighterAnimationClips;
  /** Duration in ms for one sequential base attack / counter beat during KO choreography */
  basicDurationMs: number;
  /** Milliseconds into finisher clip when the lethal strike lands */
  impactFrameTime: number;
}

export const ROSTER_MAP: Record<FighterId, Fighter> = {
  arc_vanguard: {
    id: 'arc_vanguard',
    code: 'RW-01',
    name: 'ARC VANGUARD',
    sub: 'QUANTUM CYBER-KNIGHT',
    archetype: 'BALANCE / BLADE',
    baseAttackName: 'ARC SLASH',
    finisherName: 'RAGE BREAKER SLASH',
    baseAttackVoice: '/audio/announcer/arc_vanguard_base.mp3',
    finisherVoice: '/audio/announcer/arc_vanguard_finisher.mp3',
    accentHex: '#06B6D4',
    stats: { atk: 88, spd: 92, def: 75, tech: 84 },
    modelUrl: '/fighters/arc_vanguard/model.glb?v=3',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2200,
  },
  furnace_brute: {
    id: 'furnace_brute',
    code: 'RW-02',
    name: 'FURNACE BRUTE',
    sub: 'FORGE-CORE JUGGERNAUT',
    archetype: 'POWER / GRAPPLER',
    baseAttackName: 'FURNACE CLEAVE',
    finisherName: 'MOLTEN OVERDRIVE',
    baseAttackVoice: '/audio/announcer/furnace_brute_base.mp3',
    finisherVoice: '/audio/announcer/furnace_brute_finisher.mp3',
    accentHex: '#F97316',
    stats: { atk: 96, spd: 62, def: 94, tech: 71 },
    modelUrl: '/fighters/furnace_brute/model.glb?v=3',
    heightScale: 2.65,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2400,
  },
  arachnid_assassin: {
    id: 'arachnid_assassin',
    code: 'RW-03',
    name: 'ARACHNID ASSASSIN',
    sub: 'WIDOW-FRAME PHANTOM',
    archetype: 'RUSHDOWN / STEALTH',
    baseAttackName: 'VENOM LUNGE',
    finisherName: 'WIDOW EXECUTION',
    baseAttackVoice: '/audio/announcer/arachnid_assassin_base.mp3',
    finisherVoice: '/audio/announcer/arachnid_assassin_finisher.mp3',
    accentHex: '#A855F7',
    stats: { atk: 85, spd: 98, def: 64, tech: 93 },
    modelUrl: '/fighters/arachnid_assassin/model.glb?v=3',
    heightScale: 2.45,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 1950,
  },
  valkyrie_whip: {
    id: 'valkyrie_whip',
    code: 'RW-04',
    name: 'VALKYRIE WHIP',
    sub: 'PLASMA-LASH SERAPH',
    archetype: 'MID-RANGE / AGILE',
    baseAttackName: 'PLASMA JAB',
    finisherName: 'CRIMSON WHIP STORM',
    baseAttackVoice: '/audio/announcer/valkyrie_whip_base.mp3',
    finisherVoice: '/audio/announcer/valkyrie_whip_finisher.mp3',
    accentHex: '#EC4899',
    stats: { atk: 84, spd: 94, def: 72, tech: 90 },
    modelUrl: '/fighters/valkyrie_whip/model.glb?v=3',
    heightScale: 2.45,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2100,
  },
  void_striker: {
    id: 'void_striker',
    code: 'RW-05',
    name: 'VOID STRIKER',
    sub: 'SINGULARITY RONIN',
    archetype: 'TECH / PRECISION',
    baseAttackName: 'VOID PULSE',
    finisherName: 'VOID PLASMA BARRAGE',
    baseAttackVoice: '/audio/announcer/void_striker_base.mp3',
    finisherVoice: '/audio/announcer/void_striker_finisher.mp3',
    accentHex: '#9333EA',
    stats: { atk: 91, spd: 90, def: 70, tech: 95 },
    modelUrl: '/fighters/void_striker/model.glb?v=3',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2250,
  },
  hazard_juggernaut: {
    id: 'hazard_juggernaut',
    code: 'RW-06',
    name: 'HAZARD JUGGERNAUT',
    sub: 'BIO-REACTOR TITAN',
    archetype: 'TANK / HEAVY',
    baseAttackName: 'ACID BASH',
    finisherName: 'REACTOR MELTDOWN SLAM',
    baseAttackVoice: '/audio/announcer/hazard_juggernaut_base.mp3',
    finisherVoice: '/audio/announcer/hazard_juggernaut_finisher.mp3',
    accentHex: '#84CC16',
    stats: { atk: 92, spd: 58, def: 98, tech: 78 },
    modelUrl: '/fighters/hazard_juggernaut/model.glb?v=3',
    heightScale: 2.65,
    facingOffsetRad: 0,
    clips: { idle: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2500,
  },
};

export const ROSTER_LIST: Fighter[] = Object.values(ROSTER_MAP);

export const ROSTER_IDS: FighterId[] = ROSTER_LIST.map((f) => f.id);

export type SelectGridSlot =
  | { kind: 'fighter'; fighterId: FighterId; slotIndex: number }
  | { kind: 'random'; label: string; slotIndex: number }
  | { kind: 'locked'; label: string; code: string; slotIndex: number };

/** 10-slot Tournament Character Select Dock (6 active fighters + 1 random + 3 locked slots) */
export const SELECT_GRID_SLOTS: SelectGridSlot[] = [
  { kind: 'fighter', fighterId: 'arc_vanguard', slotIndex: 0 },
  { kind: 'fighter', fighterId: 'furnace_brute', slotIndex: 1 },
  { kind: 'fighter', fighterId: 'arachnid_assassin', slotIndex: 2 },
  { kind: 'fighter', fighterId: 'valkyrie_whip', slotIndex: 3 },
  { kind: 'fighter', fighterId: 'void_striker', slotIndex: 4 },
  { kind: 'fighter', fighterId: 'hazard_juggernaut', slotIndex: 5 },
  { kind: 'random', label: 'RANDOM', slotIndex: 6 },
  { kind: 'locked', label: 'CLASSIFIED', code: 'RW-07', slotIndex: 7 },
  { kind: 'locked', label: 'CLASSIFIED', code: 'RW-08', slotIndex: 8 },
  { kind: 'locked', label: 'CLASSIFIED', code: 'RW-09', slotIndex: 9 },
];

export function getRandomFighterId(exclude?: FighterId): FighterId {
  const pool = exclude ? ROSTER_IDS.filter((id) => id !== exclude) : ROSTER_IDS;
  return pool[Math.floor(Math.random() * pool.length)];
}
