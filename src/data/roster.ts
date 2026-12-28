export type FighterId =
  | 'arc_vanguard'
  | 'furnace_brute'
  | 'arachnid_assassin'
  | 'valkyrie_whip'
  | 'void_striker'
  | 'hazard_juggernaut'
  | 'crimson_sovereign'
  | 'frost_colossus'
  | 'amethyst_wraith'
  | 'cyber_oni'
  | 'chrome_kinetic'
  | 'solar_centurion'
  | 'twin_inferno';

export interface FighterStats {
  atk: number;
  spd: number;
  def: number;
  tech: number;
}

export interface FighterAnimationClips {
  /** Looping stance/idle clip played during SELECT, INTRO, FIGHT */
  idle: string;
  /** One-shot base attack clip played during Beats 1 & 2 sequential exchange */
  base: string;
  /** One-shot finisher clip played by the winner during BEAT_3_FINISHER_KO */
  finisher: string;
  /** One-shot knockback/defeat clip played by the loser on IMPACT_KO */
  defeat: string;
}

export type SfxProfile =
  | 'heavy_metal'
  | 'blade_arc'
  | 'energy_beam'
  | 'whip_crack'
  | 'ice_shatter'
  | 'void_crystal'
  | 'martial_steam'
  | 'railgun_kinetic'
  | 'solar_lance';

export interface Fighter {
  id: FighterId;
  code: string;
  wave: 1 | 2;
  name: string;
  sub: string;
  archetype: string;
  stanceName: string;
  baseAttackName: string;
  finisherName: string;
  /** Layered combat SFX archetype used by sfxEngine and UE 5.9 MetaSounds */
  sfxProfile: SfxProfile;
  accentHex: string;
  secondaryHex: string;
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
  // ==================== WAVE 1 — LEGACY 6 ====================
  arc_vanguard: {
    id: 'arc_vanguard',
    code: 'RW-01',
    wave: 1,
    name: 'ARC VANGUARD',
    sub: 'QUANTUM CYBER-KNIGHT',
    archetype: 'BALANCE / BLADE',
    stanceName: 'BLADE DRAW GUARD',
    baseAttackName: 'ARC SLASH',
    finisherName: 'RAGE BREAKER SLASH',
    sfxProfile: 'blade_arc',
    accentHex: '#06B6D4',
    secondaryHex: '#1E3A8A',
    stats: { atk: 88, spd: 92, def: 75, tech: 84 },
    modelUrl: '/fighters/arc_vanguard/model.glb?v=4',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2200,
  },
  furnace_brute: {
    id: 'furnace_brute',
    code: 'RW-02',
    wave: 1,
    name: 'FURNACE BRUTE',
    sub: 'FORGE-CORE JUGGERNAUT',
    archetype: 'POWER / GRAPPLER',
    stanceName: 'BOILER STANCE',
    baseAttackName: 'FURNACE CLEAVE',
    finisherName: 'MOLTEN OVERDRIVE',
    sfxProfile: 'heavy_metal',
    accentHex: '#F97316',
    secondaryHex: '#DC2626',
    stats: { atk: 96, spd: 62, def: 94, tech: 71 },
    modelUrl: '/fighters/furnace_brute/model.glb?v=4',
    heightScale: 2.65,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2400,
  },
  arachnid_assassin: {
    id: 'arachnid_assassin',
    code: 'RW-03',
    wave: 1,
    name: 'ARACHNID ASSASSIN',
    sub: 'WIDOW-FRAME PHANTOM',
    archetype: 'RUSHDOWN / STEALTH',
    stanceName: 'PREDATOR PROWL',
    baseAttackName: 'VENOM LUNGE',
    finisherName: 'WIDOW EXECUTION',
    sfxProfile: 'blade_arc',
    accentHex: '#A855F7',
    secondaryHex: '#EC4899',
    stats: { atk: 85, spd: 98, def: 64, tech: 93 },
    modelUrl: '/fighters/arachnid_assassin/model.glb?v=4',
    heightScale: 2.45,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 1950,
  },
  valkyrie_whip: {
    id: 'valkyrie_whip',
    code: 'RW-04',
    wave: 1,
    name: 'VALKYRIE WHIP',
    sub: 'PLASMA-LASH SERAPH',
    archetype: 'MID-RANGE / AGILE',
    stanceName: 'WHIP PROWL',
    baseAttackName: 'PLASMA JAB',
    finisherName: 'CRIMSON WHIP STORM',
    sfxProfile: 'whip_crack',
    accentHex: '#EC4899',
    secondaryHex: '#FBCFE8',
    stats: { atk: 84, spd: 94, def: 72, tech: 90 },
    modelUrl: '/fighters/valkyrie_whip/model.glb?v=4',
    heightScale: 2.45,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2100,
  },
  void_striker: {
    id: 'void_striker',
    code: 'RW-05',
    wave: 1,
    name: 'VOID STRIKER',
    sub: 'SINGULARITY RONIN',
    archetype: 'TECH / PRECISION',
    stanceName: 'SINGULARITY STANCE',
    baseAttackName: 'VOID PULSE',
    finisherName: 'VOID PLASMA BARRAGE',
    sfxProfile: 'energy_beam',
    accentHex: '#9333EA',
    secondaryHex: '#E879F9',
    stats: { atk: 91, spd: 90, def: 70, tech: 95 },
    modelUrl: '/fighters/void_striker/model.glb?v=4',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2250,
  },
  hazard_juggernaut: {
    id: 'hazard_juggernaut',
    code: 'RW-06',
    wave: 1,
    name: 'HAZARD JUGGERNAUT',
    sub: 'BIO-REACTOR TITAN',
    archetype: 'TANK / HEAVY',
    stanceName: 'HEAVY ADVANCE',
    baseAttackName: 'ACID BASH',
    finisherName: 'REACTOR MELTDOWN SLAM',
    sfxProfile: 'heavy_metal',
    accentHex: '#84CC16',
    secondaryHex: '#BEF264',
    stats: { atk: 92, spd: 58, def: 98, tech: 78 },
    modelUrl: '/fighters/hazard_juggernaut/model.glb?v=4',
    heightScale: 2.65,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'basic', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1800,
    impactFrameTime: 2500,
  },

  // ==================== WAVE 2 — PRODUCTION 7 ====================
  crimson_sovereign: {
    id: 'crimson_sovereign',
    code: 'RW-07',
    wave: 2,
    name: 'CRIMSON SOVEREIGN',
    sub: 'PHOENIX WARLORD',
    archetype: 'AERIAL / COMBO',
    stanceName: 'SOVEREIGN GUARD',
    baseAttackName: 'PHOENIX BACKFIST',
    finisherName: 'SOLAR PHOENIX CYCLONE',
    sfxProfile: 'blade_arc',
    accentHex: '#E63946',
    secondaryHex: '#F59E0B',
    stats: { atk: 93, spd: 89, def: 80, tech: 86 },
    modelUrl: '/fighters/crimson_sovereign/model.glb?v=4',
    heightScale: 2.58,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1750,
    impactFrameTime: 2420,
  },
  frost_colossus: {
    id: 'frost_colossus',
    code: 'RW-08',
    wave: 2,
    name: 'FROST COLOSSUS',
    sub: 'CRYO-TITAN BREAKER',
    archetype: 'HEAVY / CONTROL',
    stanceName: 'GLACIAL BRACE',
    baseAttackName: 'CRYO SHARD CLEAVE',
    finisherName: 'PERMAFROST MONOLITH',
    sfxProfile: 'ice_shatter',
    accentHex: '#38BDF8',
    secondaryHex: '#E0F2FE',
    stats: { atk: 94, spd: 60, def: 96, tech: 82 },
    modelUrl: '/fighters/frost_colossus/model.glb?v=4',
    heightScale: 2.7,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1875,
    impactFrameTime: 2580,
  },
  amethyst_wraith: {
    id: 'amethyst_wraith',
    code: 'RW-09',
    wave: 2,
    name: 'AMETHYST WRAITH',
    sub: 'ECLIPSE SOVEREIGN',
    archetype: 'ZONER / GRAVITY',
    stanceName: 'RUNIC HOVER',
    baseAttackName: 'VOID DART VOLLEY',
    finisherName: 'ECLIPSE OBELISK COLLAPSE',
    sfxProfile: 'void_crystal',
    accentHex: '#A855F7',
    secondaryHex: '#C084FC',
    stats: { atk: 87, spd: 91, def: 68, tech: 98 },
    modelUrl: '/fighters/amethyst_wraith/model.glb?v=4',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1580,
    impactFrameTime: 2660,
  },
  cyber_oni: {
    id: 'cyber_oni',
    code: 'RW-10',
    wave: 2,
    name: 'CYBER ONI',
    sub: 'DEMON-FRAME BRAWLER',
    archetype: 'RUSHDOWN / STRIKER',
    stanceName: 'STEAM ONI GUARD',
    baseAttackName: 'SONIC DEMON FIST',
    finisherName: 'CRIMSON DRAGON UPPERCUT',
    sfxProfile: 'martial_steam',
    accentHex: '#EF4444',
    secondaryHex: '#38BDF8',
    stats: { atk: 95, spd: 93, def: 74, tech: 79 },
    modelUrl: '/fighters/cyber_oni/model.glb?v=4',
    heightScale: 2.55,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1500,
    impactFrameTime: 2330,
  },
  chrome_kinetic: {
    id: 'chrome_kinetic',
    code: 'RW-11',
    wave: 2,
    name: 'CHROME KINETIC',
    sub: 'HYPER-RAIL VANGUARD',
    archetype: 'SPEED / RAILGUN',
    stanceName: 'ZERO-DRAG STANCE',
    baseAttackName: 'SONIC HOOK BURST',
    finisherName: 'TRIPLE MACH RAILGUN',
    sfxProfile: 'railgun_kinetic',
    accentHex: '#7DD3FC',
    secondaryHex: '#CBD5E1',
    stats: { atk: 89, spd: 99, def: 72, tech: 94 },
    modelUrl: '/fighters/chrome_kinetic/model.glb?v=4',
    heightScale: 2.56,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1580,
    impactFrameTime: 2500,
  },
  solar_centurion: {
    id: 'solar_centurion',
    code: 'RW-12',
    wave: 2,
    name: 'SOLAR CENTURION',
    sub: 'HELIOS AEGIS KNIGHT',
    archetype: 'MID-RANGE / ARTILLERY',
    stanceName: 'AEGIS GLYPH GUARD',
    baseAttackName: 'HELIOS LANCE THRUST',
    finisherName: 'ZENITH SOLAR BARRAGE',
    sfxProfile: 'solar_lance',
    accentHex: '#FACC15',
    secondaryHex: '#FEF08A',
    stats: { atk: 90, spd: 81, def: 88, tech: 92 },
    modelUrl: '/fighters/solar_centurion/model.glb?v=4',
    heightScale: 2.6,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1750,
    impactFrameTime: 2750,
  },
  twin_inferno: {
    id: 'twin_inferno',
    code: 'RW-13',
    wave: 2,
    name: 'TWIN INFERNO',
    sub: 'DUAL-CORE CATACLYSM',
    archetype: 'BOSS / SIEGE',
    stanceName: 'DUAL-MAW IDLE',
    baseAttackName: 'SLAG FISSURE SLAM',
    finisherName: 'TWIN CONVERGING ERUPTION',
    sfxProfile: 'heavy_metal',
    accentHex: '#FF4500',
    secondaryHex: '#F59E0B',
    stats: { atk: 99, spd: 68, def: 95, tech: 91 },
    modelUrl: '/fighters/twin_inferno/model.glb?v=4',
    heightScale: 2.72,
    facingOffsetRad: 0,
    clips: { idle: 'basic', base: 'base', finisher: 'finisher', defeat: 'defeat' },
    basicDurationMs: 1875,
    impactFrameTime: 2830,
  },
};

export const ROSTER_LIST: Fighter[] = Object.values(ROSTER_MAP);

export const ROSTER_IDS: FighterId[] = ROSTER_LIST.map((f) => f.id);

export type SelectGridSlot =
  | { kind: 'fighter'; fighterId: FighterId; slotIndex: number }
  | { kind: 'random'; label: string; slotIndex: number };

/** 14-slot Production Character Select Dock (all 13 fighters + RANDOM) */
export const SELECT_GRID_SLOTS: SelectGridSlot[] = [
  ...ROSTER_IDS.map((fighterId, idx) => ({
    kind: 'fighter' as const,
    fighterId,
    slotIndex: idx,
  })),
  { kind: 'random', label: 'RANDOM', slotIndex: ROSTER_IDS.length },
];

export function getRandomFighterId(exclude?: FighterId): FighterId {
  const pool = exclude ? ROSTER_IDS.filter((id) => id !== exclude) : ROSTER_IDS;
  return pool[Math.floor(Math.random() * pool.length)];
}
