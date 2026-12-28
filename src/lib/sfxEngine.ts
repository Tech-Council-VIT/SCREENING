import type { FighterId, SfxProfile } from '../data/roster';
import type { SfxKey } from './stageChannel';

/**
 * Drop-in studio WAV overrides loaded from `/public/audio/sfx/<filename>`.
 * Whenever a file is present on disk and decodes cleanly, it plays with ±4% pitch/gain
 * micro-variation through the master compressor + bridge reverb bus.
 * Missing files fall back seamlessly to the layered procedural foley engine below.
 */
export const SFX_DROPIN_FILES = {
  whoosh: 'whoosh.wav',
  charge_riser: 'charge_riser.wav',
  hit_heavy: 'hit_heavy.wav',
  hit_blade: 'hit_blade.wav',
  hit_energy: 'hit_energy.wav',
  hit_ice: 'hit_ice.wav',
  hit_whip: 'hit_whip.wav',
  hit_fire: 'hit_fire.wav',
  hit_kinetic: 'hit_kinetic.wav',
  hit_solar: 'hit_solar.wav',
  ko_impact: 'ko_impact.wav',
  victory_sting: 'victory_sting.wav',
} as const;

export type SfxSampleKey = keyof typeof SFX_DROPIN_FILES;

const PROFILE_TO_SAMPLE: Record<SfxProfile, SfxSampleKey> = {
  heavy_metal: 'hit_heavy',
  blade_arc: 'hit_blade',
  energy_beam: 'hit_energy',
  whip_crack: 'hit_whip',
  ice_shatter: 'hit_ice',
  void_crystal: 'hit_energy',
  martial_steam: 'hit_heavy',
  railgun_kinetic: 'hit_kinetic',
  solar_lance: 'hit_solar',
};

const FIRE_FIGHTER_IDS = new Set<FighterId>(['furnace_brute', 'twin_inferno']);

interface MasterBus {
  dryBus: GainNode;
  reverbSend: GainNode;
  convolver: ConvolverNode;
  compressor: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  masterGain: GainNode;
  saturatorCurve: Float32Array<ArrayBuffer>;
}

class StageSfxEngine {
  private ctx: AudioContext | null = null;
  private bus: MasterBus | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sampleCache = new Map<SfxSampleKey, AudioBuffer | null>();
  private preloadPromise: Promise<void> | null = null;
  private muted = false;
  private volume = 0.85;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private createSaturationCurve(drive = 2.6): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  /**
   * Generates a dark steel bridge impulse response (~1.05s tail) with tight early
   * truss reflections and exponential low-pass damping so impacts sound wide and grounded.
   */
  private createBridgeImpulse(ctx: AudioContext): AudioBuffer {
    const duration = 1.05;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      let seed = ch === 0 ? 1337 : 4242;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed / 2147483647) * 2 - 1;
      };

      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, 2.7);
        const raw = rand();
        // Gradually darken high frequencies across the tail
        const alpha = 0.08 + (1 - t) * 0.24;
        lp = lp + alpha * (raw - lp);
        data[i] = lp * env * 0.85;
      }

      // Subtle steel bridge early reflections
      const tapsMs = ch === 0 ? [11, 24, 41, 67, 108] : [14, 29, 49, 79, 121];
      tapsMs.forEach((ms, idx) => {
        const sampleIdx = Math.floor((ms / 1000) * ctx.sampleRate);
        if (sampleIdx < length) {
          data[sampleIdx] += (0.38 - idx * 0.06) * (idx % 2 === 0 ? 1 : -0.8);
        }
      });
    }

    return impulse;
  }

  private ensureBus(ctx: AudioContext): MasterBus {
    if (this.bus) return this.bus;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 0.96;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.18;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.createBridgeImpulse(ctx);

    const reverbTone = ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.value = 4200;

    // Event-speaker glue compression
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;

    // Safety ceiling limiter preventing clipping on stacked impacts
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1.5;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.06;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;

    dryBus.connect(compressor);
    reverbSend.connect(convolver);
    convolver.connect(reverbTone);
    reverbTone.connect(compressor);

    compressor.connect(limiter);
    limiter.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.bus = {
      dryBus,
      reverbSend,
      convolver,
      compressor,
      limiter,
      masterGain,
      saturatorCurve: this.createSaturationCurve(2.8),
    };
    return this.bus;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const duration = 1.8;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private route(node: AudioNode, bus: MasterBus, reverbWeight = 1.0): void {
    node.connect(bus.dryBus);
    if (reverbWeight > 0) {
      if (Math.abs(reverbWeight - 1) < 0.01) {
        node.connect(bus.reverbSend);
      } else {
        const ctx = node.context as AudioContext;
        const send = ctx.createGain();
        send.gain.value = reverbWeight;
        node.connect(send);
        send.connect(bus.reverbSend);
      }
    }
  }

  private prepare(): { ctx: AudioContext; bus: MasterBus } | null {
    if (this.muted) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const bus = this.ensureBus(ctx);
    this.preloadSamples();
    return { ctx, bus };
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    if (this.ctx && this.bus) {
      const now = this.ctx.currentTime;
      this.bus.masterGain.gain.cancelScheduledValues(now);
      this.bus.masterGain.gain.setTargetAtTime(value ? 0 : this.volume, now, 0.015);
    }
  }

  public setVolume(normalized: number): void {
    this.volume = Math.max(0, Math.min(1, normalized));
    if (this.ctx && this.bus && !this.muted) {
      const now = this.ctx.currentTime;
      this.bus.masterGain.gain.cancelScheduledValues(now);
      this.bus.masterGain.gain.setTargetAtTime(this.volume, now, 0.015);
    }
  }

  public async unlockAudio(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const bus = this.ensureBus(ctx);
      bus.masterGain.gain.value = this.muted ? 0 : this.volume;
      // Silent tick to unlock hardware audio thread
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      g.gain.value = 0.0001;
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
      this.preloadSamples();
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  /**
   * Checks and decodes optional real WAV/MP3 files under `/public/audio/sfx/`.
   * Rejects HTML SPA fallback responses so missing samples never spam decode errors.
   */
  public preloadSamples(): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve();

    this.preloadPromise = (async () => {
      const entries = Object.entries(SFX_DROPIN_FILES) as [SfxSampleKey, string][];
      await Promise.all(
        entries.map(async ([key, filename]) => {
          if (this.sampleCache.has(key)) return;
          const url = `/audio/sfx/${filename}`;
          try {
            const res = await fetch(url);
            if (!res.ok) {
              this.sampleCache.set(key, null);
              return;
            }
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html') || ct.includes('application/json')) {
              this.sampleCache.set(key, null);
              return;
            }
            const arr = await res.arrayBuffer();
            if (arr.byteLength < 64) {
              this.sampleCache.set(key, null);
              return;
            }
            // Quick sanity guard against HTML fallback served with unknown MIME
            const head = new Uint8Array(arr, 0, Math.min(16, arr.byteLength));
            const isHtml = head[0] === 0x3c; // '<'
            if (isHtml) {
              this.sampleCache.set(key, null);
              return;
            }
            const decoded = await ctx.decodeAudioData(arr);
            this.sampleCache.set(key, decoded);
          } catch {
            this.sampleCache.set(key, null);
          }
        }),
      );
    })();

    return this.preloadPromise;
  }

  private playSampleIfLoaded(
    key: SfxSampleKey,
    ctx: AudioContext,
    bus: MasterBus,
    gainLevel = 1.0,
    reverbWeight = 0.85,
  ): boolean {
    const buffer = this.sampleCache.get(key);
    if (!buffer) return false;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    // ±4% micro-variation on pitch and gain so back-to-back hits never sound robotic
    src.playbackRate.value = 1 + (Math.random() * 0.08 - 0.04);
    const gain = ctx.createGain();
    gain.gain.value = gainLevel * (1 + (Math.random() * 0.08 - 0.04));
    src.connect(gain);
    this.route(gain, bus, reverbWeight);
    src.start(ctx.currentTime);
    return true;
  }

  private playTone(
    ctx: AudioContext,
    bus: MasterBus,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      duration: number;
      volume: number;
      delay?: number;
      attack?: number;
      filterType?: BiquadFilterType;
      filterStart?: number;
      filterEnd?: number;
      q?: number;
      reverb?: number;
      saturate?: boolean;
    },
  ): void {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const attack = opts.attack ?? 0.006;
    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(18, opts.startFreq), now);
    if (opts.endFreq !== opts.startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, opts.endFreq), now + opts.duration);
    }

    let tail: AudioNode = osc;
    if (opts.filterType) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filterType;
      f.Q.value = opts.q ?? 1.2;
      f.frequency.setValueAtTime(Math.max(20, opts.filterStart ?? 2400), now);
      if (opts.filterEnd !== undefined && opts.filterEnd !== opts.filterStart) {
        f.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterEnd), now + opts.duration);
      }
      tail.connect(f);
      tail = f;
    }

    if (opts.saturate) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = bus.saturatorCurve;
      shaper.oversample = '2x';
      tail.connect(shaper);
      tail = shaper;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    tail.connect(gain);
    this.route(gain, bus, opts.reverb ?? 0.65);

    osc.start(now);
    osc.stop(now + opts.duration + 0.04);
  }

  private playNoise(
    ctx: AudioContext,
    bus: MasterBus,
    opts: {
      duration: number;
      volume: number;
      filterType: BiquadFilterType;
      startCutoff: number;
      endCutoff: number;
      q?: number;
      delay?: number;
      attack?: number;
      reverb?: number;
      saturate?: boolean;
    },
  ): void {
    const now = ctx.currentTime + (opts.delay ?? 0);
    const attack = opts.attack ?? 0.003;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    // Random offset into noise buffer avoids phase correlation between layers
    const offset = Math.random() * Math.max(0.05, this.getNoiseBuffer(ctx).duration - opts.duration - 0.1);

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.Q.value = opts.q ?? 1.0;
    filter.frequency.setValueAtTime(Math.max(30, opts.startCutoff), now);
    if (opts.endCutoff !== opts.startCutoff) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endCutoff), now + opts.duration);
    }

    let tail: AudioNode = filter;
    if (opts.saturate) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = bus.saturatorCurve;
      shaper.oversample = '2x';
      tail.connect(shaper);
      tail = shaper;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(opts.volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    src.connect(filter);
    tail.connect(gain);
    this.route(gain, bus, opts.reverb ?? 0.75);

    src.start(now, offset, opts.duration + 0.05);
  }

  /** Layer 1 + 2: Sub-bass body drop + saturated transient crack */
  private playImpactCore(
    ctx: AudioContext,
    bus: MasterBus,
    mode: 'base' | 'ko',
    intensity = 1.0,
  ): void {
    const g = intensity;
    if (mode === 'base') {
      // Sub-bass body: 140 Hz -> 36 Hz over 200ms
      this.playTone(ctx, bus, {
        type: 'sine',
        startFreq: 140,
        endFreq: 36,
        duration: 0.2,
        volume: 0.56 * g,
        attack: 0.004,
        reverb: 0.28,
        saturate: true,
      });
      // Punch harmonic
      this.playTone(ctx, bus, {
        type: 'triangle',
        startFreq: 195,
        endFreq: 52,
        duration: 0.14,
        volume: 0.24 * g,
        attack: 0.003,
        reverb: 0.35,
      });
      // Transient physical snap (18-26ms saturated noise crack)
      this.playNoise(ctx, bus, {
        duration: 0.024,
        volume: 0.5 * g,
        filterType: 'bandpass',
        startCutoff: 2400,
        endCutoff: 950,
        q: 1.4,
        attack: 0.001,
        reverb: 0.55,
        saturate: true,
      });
    } else {
      // KO sub-drop: 115 Hz -> 24 Hz over 650ms
      this.playTone(ctx, bus, {
        type: 'sine',
        startFreq: 115,
        endFreq: 24,
        duration: 0.65,
        volume: 0.78 * g,
        attack: 0.005,
        reverb: 0.45,
        saturate: true,
      });
      // Deep chest thump
      this.playTone(ctx, bus, {
        type: 'sawtooth',
        startFreq: 96,
        endFreq: 28,
        duration: 0.42,
        volume: 0.28 * g,
        filterType: 'lowpass',
        filterStart: 580,
        filterEnd: 95,
        reverb: 0.9,
        saturate: true,
      });
      // Heavy transient slap crack
      this.playNoise(ctx, bus, {
        duration: 0.032,
        volume: 0.64 * g,
        filterType: 'bandpass',
        startCutoff: 2900,
        endCutoff: 640,
        q: 0.9,
        attack: 0.001,
        reverb: 1.25,
        saturate: true,
      });
      // Secondary crunch body tail
      this.playNoise(ctx, bus, {
        duration: 0.38,
        volume: 0.32 * g,
        filterType: 'lowpass',
        startCutoff: 3400,
        endCutoff: 220,
        delay: 0.012,
        reverb: 1.4,
      });
    }
  }

  /** Layer 3: Fighter archetype timbre layer */
  private playArchetypeLayer(
    ctx: AudioContext,
    bus: MasterBus,
    profile: SfxProfile,
    scale = 1.0,
    isKo = false,
  ): void {
    const rev = isKo ? 1.4 : 0.9;
    const durMult = isKo ? 1.55 : 1.0;

    switch (profile) {
      case 'heavy_metal':
        // Low-mid metallic hull clang + roaring resonant rumble
        this.playTone(ctx, bus, {
          type: 'square',
          startFreq: 285,
          endFreq: 162,
          duration: 0.24 * durMult,
          volume: 0.19 * scale,
          filterType: 'bandpass',
          filterStart: 620,
          filterEnd: 240,
          q: 3.8,
          reverb: rev,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 138,
          endFreq: 48,
          duration: 0.3 * durMult,
          volume: 0.22 * scale,
          filterType: 'lowpass',
          filterStart: 520,
          filterEnd: 110,
          reverb: rev,
          saturate: true,
        });
        this.playNoise(ctx, bus, {
          duration: 0.28 * durMult,
          volume: 0.24 * scale,
          filterType: 'bandpass',
          startCutoff: 1150,
          endCutoff: 320,
          q: 2.2,
          reverb: rev,
        });
        break;

      case 'blade_arc':
        // Sharp bandpass steel slice + fast high-frequency ring
        this.playNoise(ctx, bus, {
          duration: 0.16 * durMult,
          volume: 0.34 * scale,
          filterType: 'bandpass',
          startCutoff: 5800,
          endCutoff: 1450,
          q: 2.8,
          reverb: rev,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 2380,
          endFreq: 1620,
          duration: 0.26 * durMult,
          volume: 0.12 * scale,
          attack: 0.002,
          reverb: rev + 0.2,
        });
        this.playTone(ctx, bus, {
          type: 'triangle',
          startFreq: 3560,
          endFreq: 2140,
          duration: 0.18 * durMult,
          volume: 0.09 * scale,
          attack: 0.002,
          delay: 0.008,
          reverb: rev,
        });
        break;

      case 'energy_beam':
        // Charged plasma sweep + tight electric crackle
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 920,
          endFreq: 118,
          duration: 0.32 * durMult,
          volume: 0.24 * scale,
          filterType: 'bandpass',
          filterStart: 2800,
          filterEnd: 380,
          q: 2.0,
          reverb: rev,
          saturate: true,
        });
        [0.0, 0.032, 0.072].forEach((d, idx) => {
          this.playNoise(ctx, bus, {
            duration: 0.045,
            volume: (0.26 - idx * 0.05) * scale,
            filterType: 'highpass',
            startCutoff: 4200,
            endCutoff: 6800,
            delay: d,
            reverb: rev,
            saturate: true,
          });
        });
        break;

      case 'whip_crack':
        // Supersonic snap transient + high-Q sizzle tail
        this.playNoise(ctx, bus, {
          duration: 0.022,
          volume: 0.52 * scale,
          filterType: 'highpass',
          startCutoff: 3200,
          endCutoff: 7800,
          q: 1.8,
          attack: 0.001,
          reverb: rev,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 2900,
          endFreq: 420,
          duration: 0.09 * durMult,
          volume: 0.2 * scale,
          filterType: 'bandpass',
          filterStart: 3600,
          filterEnd: 900,
          q: 4.5,
          reverb: rev,
        });
        this.playNoise(ctx, bus, {
          duration: 0.24 * durMult,
          volume: 0.19 * scale,
          filterType: 'bandpass',
          startCutoff: 6400,
          endCutoff: 2800,
          q: 6.0,
          delay: 0.016,
          reverb: rev + 0.15,
        });
        break;

      case 'ice_shatter':
        // Crisp staggered crystalline shimmer bursts over deep low stomp
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 165,
          endFreq: 42,
          duration: 0.22 * durMult,
          volume: 0.3 * scale,
          reverb: rev,
        });
        const freqs = [2480, 3320, 4180, 5240, 3890];
        freqs.forEach((fq, idx) => {
          const delay = idx * 0.024 + Math.random() * 0.012;
          this.playTone(ctx, bus, {
            type: 'triangle',
            startFreq: fq,
            endFreq: fq * 0.92,
            duration: 0.19 * durMult,
            volume: (0.11 - idx * 0.012) * scale,
            attack: 0.002,
            delay,
            reverb: rev + 0.25,
          });
          this.playNoise(ctx, bus, {
            duration: 0.04,
            volume: 0.14 * scale,
            filterType: 'highpass',
            startCutoff: 5200,
            endCutoff: 7600,
            delay,
            reverb: rev,
          });
        });
        break;

      case 'void_crystal':
        // Dark low implosion suck + resonant harmonic chime shatter
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 48,
          endFreq: 185,
          duration: 0.09,
          volume: 0.28 * scale,
          attack: 0.055,
          reverb: 0.5,
        });
        [523.25, 783.99, 1318.5, 1975.5].forEach((fq, idx) => {
          this.playTone(ctx, bus, {
            type: idx % 2 === 0 ? 'sine' : 'triangle',
            startFreq: fq,
            endFreq: fq * 0.86,
            duration: 0.38 * durMult,
            volume: (0.11 - idx * 0.015) * scale,
            attack: 0.003,
            delay: 0.025 + idx * 0.018,
            reverb: rev + 0.3,
          });
        });
        this.playNoise(ctx, bus, {
          duration: 0.18 * durMult,
          volume: 0.22 * scale,
          filterType: 'bandpass',
          startCutoff: 3800,
          endCutoff: 900,
          q: 3.4,
          delay: 0.02,
          reverb: rev,
        });
        break;

      case 'martial_steam':
        // Tight sonic palm pop + short pressurized steam hiss
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 310,
          endFreq: 68,
          duration: 0.085,
          volume: 0.34 * scale,
          attack: 0.002,
          reverb: 0.55,
          saturate: true,
        });
        this.playNoise(ctx, bus, {
          duration: 0.26 * durMult,
          volume: 0.28 * scale,
          filterType: 'bandpass',
          startCutoff: 4800,
          endCutoff: 1900,
          q: 1.5,
          delay: 0.018,
          reverb: rev,
        });
        break;

      case 'railgun_kinetic':
        // Hyper-tight supersonic crack + booming bass pressure wave
        this.playNoise(ctx, bus, {
          duration: 0.02,
          volume: 0.58 * scale,
          filterType: 'highpass',
          startCutoff: 1800,
          endCutoff: 6400,
          attack: 0.001,
          reverb: rev,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 1680,
          endFreq: 54,
          duration: 0.18 * durMult,
          volume: 0.26 * scale,
          filterType: 'lowpass',
          filterStart: 4200,
          filterEnd: 140,
          reverb: rev,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 98,
          endFreq: 28,
          duration: 0.36 * durMult,
          volume: 0.44 * scale,
          delay: 0.012,
          reverb: rev,
        });
        break;

      case 'solar_lance':
        // Clean golden harmonic metallic ring + airy bright transient burst
        this.playNoise(ctx, bus, {
          duration: 0.14 * durMult,
          volume: 0.28 * scale,
          filterType: 'highpass',
          startCutoff: 3600,
          endCutoff: 8200,
          attack: 0.002,
          reverb: rev + 0.15,
        });
        [587.33, 1174.66, 1760, 2349.32].forEach((fq, idx) => {
          this.playTone(ctx, bus, {
            type: idx < 2 ? 'triangle' : 'sine',
            startFreq: fq,
            endFreq: fq * 0.992,
            duration: (0.42 - idx * 0.05) * durMult,
            volume: (0.12 - idx * 0.018) * scale,
            attack: 0.003,
            delay: idx * 0.008,
            reverb: rev + 0.3,
          });
        });
        break;
    }
  }

  // ==================== PUBLIC COMBAT CUES ====================

  /** Bandpass-filtered air sweep synced right as a fighter lunges */
  public playWhoosh(intensity = 1.0): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    if (this.playSampleIfLoaded('whoosh', ctx, bus, 0.8 * intensity, 0.95)) return;

    const dur = 0.26;
    this.playNoise(ctx, bus, {
      duration: dur,
      volume: 0.26 * intensity,
      filterType: 'bandpass',
      startCutoff: 340,
      endCutoff: 2400,
      q: 2.2,
      attack: 0.06,
      reverb: 0.9,
    });
    this.playNoise(ctx, bus, {
      duration: 0.19,
      volume: 0.16 * intensity,
      filterType: 'bandpass',
      startCutoff: 1900,
      endCutoff: 420,
      q: 1.6,
      delay: 0.12,
      attack: 0.02,
      reverb: 0.9,
    });
  }

  /** Rising low-end tension swell during Beat 3 finisher wind-up */
  public playChargeRiser(durationMs = 1100, profile?: SfxProfile): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    if (this.playSampleIfLoaded('charge_riser', ctx, bus, 0.9, 1.0)) return;

    const dur = Math.max(0.45, durationMs / 1000);
    // Low tension sub sweep
    this.playTone(ctx, bus, {
      type: 'sine',
      startFreq: 38,
      endFreq: 128,
      duration: dur,
      volume: 0.36,
      attack: dur * 0.72,
      reverb: 0.55,
      saturate: true,
    });
    // Filtered harmonic riser
    this.playTone(ctx, bus, {
      type: 'sawtooth',
      startFreq: profile === 'ice_shatter' || profile === 'solar_lance' ? 110 : 72,
      endFreq: profile === 'ice_shatter' || profile === 'solar_lance' ? 660 : 440,
      duration: dur,
      volume: 0.22,
      attack: dur * 0.8,
      filterType: 'lowpass',
      filterStart: 220,
      filterEnd: 3400,
      reverb: 1.1,
      saturate: true,
    });
    // Air suction crescendo
    this.playNoise(ctx, bus, {
      duration: dur,
      volume: 0.22,
      filterType: 'bandpass',
      startCutoff: 320,
      endCutoff: 4600,
      q: 2.0,
      attack: dur * 0.82,
      reverb: 1.0,
    });
  }

  /** Crisp metallic guard clang + high spark snap (Beat 1 deflection) */
  public playDeflectSpark(): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    this.playTone(ctx, bus, {
      type: 'square',
      startFreq: 1480,
      endFreq: 520,
      duration: 0.14,
      volume: 0.16,
      filterType: 'bandpass',
      filterStart: 2200,
      filterEnd: 900,
      q: 3.6,
      reverb: 1.0,
      saturate: true,
    });
    this.playTone(ctx, bus, {
      type: 'triangle',
      startFreq: 2140,
      endFreq: 1180,
      duration: 0.18,
      volume: 0.14,
      delay: 0.01,
      reverb: 1.1,
    });
    this.playNoise(ctx, bus, {
      duration: 0.11,
      volume: 0.28,
      filterType: 'highpass',
      startCutoff: 3600,
      endCutoff: 7200,
      attack: 0.002,
      reverb: 1.0,
      saturate: true,
    });
  }

  /**
   * 3-layer combat base strike impact:
   * Checks real WAV sample override (`hit_fire.wav` for fire fighters, then profile sample)
   * before seamlessly firing Sub-bass body + saturated transient snap + archetype layer.
   */
  public playBaseHit(
    profile: SfxProfile,
    options?: { intensity?: number; fighterId?: FighterId },
  ): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    const intensity = options?.intensity ?? 1.0;

    if (options?.fighterId && FIRE_FIGHTER_IDS.has(options.fighterId)) {
      if (this.playSampleIfLoaded('hit_fire', ctx, bus, 0.92 * intensity, 0.9)) return;
    }
    const sampleKey = PROFILE_TO_SAMPLE[profile];
    if (this.playSampleIfLoaded(sampleKey, ctx, bus, 0.92 * intensity, 0.9)) return;

    this.playImpactCore(ctx, bus, 'base', intensity);
    this.playArchetypeLayer(ctx, bus, profile, 0.95 * intensity, false);
  }

  /** Punchy swing / energy release burst as Beat 3 finisher launches */
  public playFinisherDischarge(profile: SfxProfile): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    this.playWhoosh(1.25);
    this.playTone(ctx, bus, {
      type: 'sawtooth',
      startFreq: 260,
      endFreq: 72,
      duration: 0.28,
      volume: 0.24,
      filterType: 'bandpass',
      filterStart: 1600,
      filterEnd: 320,
      q: 1.8,
      reverb: 1.0,
      saturate: true,
    });
    this.playArchetypeLayer(ctx, bus, profile, 0.65, false);
  }

  /** Massive KO slam timed to impactFrameTime / hitstop freeze */
  public playKoImpact(profile: SfxProfile): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;

    const playedOverride = this.playSampleIfLoaded('ko_impact', ctx, bus, 1.0, 1.35);
    if (!playedOverride) {
      this.playImpactCore(ctx, bus, 'ko', 1.0);
    } else {
      // Layer subtle archetype ring underneath real KO sample for fighter identity
      this.playArchetypeLayer(ctx, bus, profile, 0.45, true);
      return;
    }

    // Extra heavy metallic hull crunch on KO
    this.playTone(ctx, bus, {
      type: 'square',
      startFreq: 180,
      endFreq: 48,
      duration: 0.34,
      volume: 0.22,
      filterType: 'bandpass',
      filterStart: 780,
      filterEnd: 160,
      q: 2.8,
      reverb: 1.4,
      saturate: true,
    });
    this.playArchetypeLayer(ctx, bus, profile, 1.15, true);
  }

  /** Clean low cinematic brass/sub chord fading in as the K.O. banner locks */
  public playVictorySting(): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;
    if (this.playSampleIfLoaded('victory_sting', ctx, bus, 0.9, 1.25)) return;

    // Dark cinematic D-minor-add9 / fifth brass-sub chord
    const notes = [73.42, 110.0, 146.83, 220.0, 293.66];
    notes.forEach((fq, idx) => {
      this.playTone(ctx, bus, {
        type: idx < 2 ? 'sawtooth' : 'triangle',
        startFreq: fq,
        endFreq: fq * 1.003,
        duration: 1.55,
        volume: idx === 0 ? 0.24 : 0.11,
        attack: 0.08 + idx * 0.025,
        delay: idx * 0.03,
        filterType: 'lowpass',
        filterStart: idx < 2 ? 420 : 1200,
        filterEnd: 320,
        reverb: 1.35,
        saturate: idx === 0,
      });
    });
    this.playTone(ctx, bus, {
      type: 'sine',
      startFreq: 36.71,
      endFreq: 36.71,
      duration: 1.65,
      volume: 0.32,
      attack: 0.09,
      reverb: 0.5,
    });
  }

  /** Soundboard & UI state transitions (100% procedural/sample SFX) */
  public playSfx(key: SfxKey): void {
    const ready = this.prepare();
    if (!ready) return;
    const { ctx, bus } = ready;

    switch (key) {
      case 'CURSOR_MOVE':
        this.playNoise(ctx, bus, {
          duration: 0.028,
          volume: 0.18,
          filterType: 'bandpass',
          startCutoff: 2800,
          endCutoff: 1800,
          q: 3.0,
          reverb: 0.25,
        });
        this.playTone(ctx, bus, {
          type: 'triangle',
          startFreq: 520,
          endFreq: 780,
          duration: 0.055,
          volume: 0.12,
          reverb: 0.3,
        });
        break;

      case 'SELECT_LOCK':
        this.playNoise(ctx, bus, {
          duration: 0.16,
          volume: 0.22,
          filterType: 'bandpass',
          startCutoff: 2200,
          endCutoff: 520,
          q: 1.8,
          reverb: 0.7,
        });
        this.playTone(ctx, bus, {
          type: 'sine',
          startFreq: 160,
          endFreq: 54,
          duration: 0.14,
          volume: 0.34,
          reverb: 0.4,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'triangle',
          startFreq: 440,
          endFreq: 659.25,
          duration: 0.18,
          volume: 0.16,
          delay: 0.04,
          reverb: 0.8,
        });
        break;

      case 'VS_SLAM':
        this.playImpactCore(ctx, bus, 'ko', 0.82);
        this.playArchetypeLayer(ctx, bus, 'heavy_metal', 0.85, false);
        break;

      case 'ROUND_1':
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 110,
          endFreq: 110,
          duration: 0.55,
          volume: 0.18,
          filterType: 'lowpass',
          filterStart: 640,
          filterEnd: 280,
          reverb: 1.2,
          saturate: true,
        });
        this.playTone(ctx, bus, {
          type: 'triangle',
          startFreq: 220,
          endFreq: 329.63,
          duration: 0.48,
          volume: 0.16,
          delay: 0.06,
          reverb: 1.2,
        });
        this.playNoise(ctx, bus, {
          duration: 0.24,
          volume: 0.18,
          filterType: 'bandpass',
          startCutoff: 1400,
          endCutoff: 420,
          reverb: 1.0,
        });
        break;

      case 'FIGHT':
        this.playImpactCore(ctx, bus, 'base', 0.9);
        this.playTone(ctx, bus, {
          type: 'sawtooth',
          startFreq: 146.83,
          endFreq: 73.42,
          duration: 0.42,
          volume: 0.24,
          filterType: 'lowpass',
          filterStart: 1200,
          filterEnd: 260,
          reverb: 1.1,
          saturate: true,
        });
        this.playWhoosh(1.0);
        break;

      case 'HIT_IMPACT':
        this.playBaseHit('heavy_metal', { intensity: 1.15 });
        break;

      case 'KO':
        this.playKoImpact('heavy_metal');
        break;

      case 'VICTORY_FANFARE':
        this.playVictorySting();
        break;
    }
  }
}

export const sfxEngine = new StageSfxEngine();
