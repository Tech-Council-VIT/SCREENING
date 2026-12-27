import type { FighterId } from '../data/roster';
import type { SfxKey } from './stageChannel';

class StageSfxEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private voiceAvailability = new Map<string, boolean>();
  private currentVoiceAudio: HTMLAudioElement | null = null;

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

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const duration = 1.6;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    if (value) {
      this.stopVoice();
    }
  }

  public stopVoice(): void {
    if (this.currentVoiceAudio) {
      try {
        this.currentVoiceAudio.pause();
        this.currentVoiceAudio.currentTime = 0;
      } catch {
        // Ignore teardown error
      }
      this.currentVoiceAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public async unlockAudio(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      // Prime graph with silent oscillator tick
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
      return ctx.state === 'running';
    } catch {
      return false;
    }
  }

  private pickAnnouncerVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const preferred = english.find((v) =>
      /daniel|fred|alex|aaron|arthur|david|mark|google uk english male/i.test(v.name),
    );
    return preferred ?? english[0] ?? voices[0] ?? null;
  }

  private speakAnnouncer(text: string, pitch = 0.8, rate = 0.95): void {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = this.pickAnnouncerVoice();
      if (voice) utterance.voice = voice;
      utterance.pitch = pitch;
      utterance.rate = rate;
      utterance.volume = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech API optional
    }
  }

  private async hasVoiceAsset(url: string): Promise<boolean> {
    if (this.voiceAvailability.has(url)) {
      return this.voiceAvailability.get(url)!;
    }
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      // Require an audio content-type so Vite SPA HTML fallback never triggers broken playback
      const ok = res.ok && (contentType.includes('audio') || contentType.includes('mpeg'));
      this.voiceAvailability.set(url, ok);
      return ok;
    } catch {
      this.voiceAvailability.set(url, false);
      return false;
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    delay = 0,
  ): void {
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private noiseBurst(
    ctx: AudioContext,
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    startCutoff: number,
    endCutoff: number,
    delay = 0,
  ): void {
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startCutoff, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.04);
  }

  /**
   * Pre-attack announcer voice pack:
   * 1) Fires a crisp Web Audio cinematic sting + sub-drop immediately.
   * 2) Plays /public/audio/announcer/<fighterId>_<moveType>.mp3 if present.
   * 3) Otherwise falls back to low-pitch SpeechSynthesis + subtle robotic echo chime.
   */
  public announceMove(
    fighterId: FighterId,
    moveType: 'base' | 'finisher',
    spokenText: string,
    customUrl?: string,
  ): void {
    if (this.muted) return;
    this.stopVoice();

    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (moveType === 'finisher') {
        // Heavier dramatic dual-octave metallic chime + deep sub drop
        this.tone(ctx, 'sine', 120, 32, 0.72, 0.34);
        this.tone(ctx, 'sawtooth', 220, 110, 0.45, 0.12);
        this.tone(ctx, 'triangle', 587.33, 880, 0.28, 0.14, 0.02);
        this.tone(ctx, 'sine', 1174.66, 1760, 0.38, 0.1, 0.08);
        this.noiseBurst(ctx, 0.28, 0.12, 'bandpass', 2800, 600);
      } else {
        // Crisp broadcast chime + short bass punch
        this.tone(ctx, 'sine', 145, 48, 0.32, 0.24);
        this.tone(ctx, 'triangle', 523.25, 783.99, 0.18, 0.13);
        this.tone(ctx, 'sine', 1046.5, 1046.5, 0.2, 0.08, 0.05);
      }
    }

    const url = customUrl ?? `/audio/announcer/${fighterId}_${moveType}.mp3`;
    this.hasVoiceAsset(url).then((exists) => {
      if (this.muted) return;
      if (exists) {
        try {
          const audio = new Audio(url);
          audio.volume = 0.95;
          this.currentVoiceAudio = audio;
          audio.play().catch(() => {
            this.speakAnnouncer(spokenText, moveType === 'finisher' ? 0.78 : 0.84, 0.95);
          });
          return;
        } catch {
          // Fallback to Web Speech below
        }
      }
      // Robotic echo accent tick right before fallback voice
      const echoCtx = this.ensureContext();
      if (echoCtx) {
        this.tone(
          echoCtx,
          'sine',
          moveType === 'finisher' ? 660 : 540,
          moveType === 'finisher' ? 330 : 420,
          0.16,
          0.05,
          0.14,
        );
      }
      this.speakAnnouncer(spokenText, moveType === 'finisher' ? 0.78 : 0.84, 0.95);
    });
  }

  /** Crisp metallic guard clang + high spark hiss (Beat 1 Winner deflection) */
  public playDeflectSpark(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.tone(ctx, 'square', 1420, 420, 0.14, 0.14);
    this.tone(ctx, 'triangle', 980, 620, 0.22, 0.18, 0.01);
    this.noiseBurst(ctx, 0.18, 0.24, 'highpass', 3200, 6800);
    this.tone(ctx, 'sine', 210, 82, 0.18, 0.22);
  }

  /** Punchy mid-low kinetic strike impact (Beat 2 Winner counter hit) */
  public playBaseHit(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.tone(ctx, 'sine', 155, 38, 0.34, 0.38);
    this.tone(ctx, 'sawtooth', 320, 74, 0.2, 0.2);
    this.noiseBurst(ctx, 0.22, 0.28, 'lowpass', 3600, 320);
  }

  /** Rising filtered energy swell + sub rumble (Beat 3 Finisher announcement) */
  public playPowerChargeSwell(durationSec = 1.4): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + durationSec);
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.16, now + durationSec * 0.85);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec + 0.06);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(240, now);
    lpf.frequency.exponentialRampToValueAtTime(2800, now + durationSec);
    osc.connect(lpf);
    lpf.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.08);

    // Rising sub harmonic
    this.tone(ctx, 'sine', 42, 118, durationSec, 0.26);
    // Filtered noise whoosh crescendo
    this.noiseBurst(ctx, durationSec, 0.14, 'bandpass', 400, 3800);
  }

  public playSfx(key: SfxKey): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    switch (key) {
      case 'CURSOR_MOVE':
        this.tone(ctx, 'triangle', 760, 1180, 0.075, 0.14);
        this.tone(ctx, 'square', 220, 140, 0.05, 0.05, 0.01);
        break;

      case 'SELECT_LOCK':
        // Metallic hydraulic slide whoosh + crisp confirmation chime
        this.noiseBurst(ctx, 0.22, 0.16, 'bandpass', 2400, 480);
        this.tone(ctx, 'sawtooth', 180, 520, 0.14, 0.11);
        this.tone(ctx, 'triangle', 587.33, 880, 0.18, 0.16, 0.06);
        this.tone(ctx, 'sine', 1174.66, 1174.66, 0.28, 0.12, 0.12);
        break;

      case 'VS_SLAM':
        // Massive anvil sub-bass slam + metallic clang
        this.tone(ctx, 'sine', 135, 34, 0.62, 0.45);
        this.tone(ctx, 'sawtooth', 92, 42, 0.45, 0.22);
        this.noiseBurst(ctx, 0.38, 0.28, 'lowpass', 3200, 220);
        this.tone(ctx, 'square', 680, 190, 0.18, 0.12, 0.01);
        break;

      case 'ROUND_1':
        this.tone(ctx, 'sawtooth', 146.83, 146.83, 0.35, 0.14);
        this.tone(ctx, 'sawtooth', 220, 220, 0.35, 0.14, 0.08);
        this.tone(ctx, 'triangle', 293.66, 440, 0.45, 0.18, 0.16);
        this.noiseBurst(ctx, 0.26, 0.12, 'highpass', 1800, 4200, 0.12);
        this.speakAnnouncer('Round one', 0.68, 0.9);
        break;

      case 'FIGHT':
        this.tone(ctx, 'sawtooth', 110, 55, 0.5, 0.25);
        this.tone(ctx, 'sawtooth', 329.63, 440, 0.32, 0.18);
        this.tone(ctx, 'square', 440, 659.25, 0.38, 0.14, 0.04);
        this.noiseBurst(ctx, 0.34, 0.22, 'bandpass', 1600, 400);
        this.speakAnnouncer('Fight!', 0.78, 1.05);
        break;

      case 'HIT_IMPACT':
        // Violent cyber hitstop crunch + shockwave drop
        this.tone(ctx, 'sine', 160, 28, 0.55, 0.48);
        this.noiseBurst(ctx, 0.42, 0.4, 'lowpass', 5200, 180);
        this.tone(ctx, 'sawtooth', 420, 60, 0.28, 0.26);
        this.tone(ctx, 'square', 1100, 110, 0.16, 0.18, 0.015);
        break;

      case 'KO':
        this.tone(ctx, 'sine', 120, 26, 0.95, 0.48);
        this.tone(ctx, 'sawtooth', 98, 36, 0.75, 0.24);
        this.noiseBurst(ctx, 0.65, 0.3, 'lowpass', 2800, 150);
        this.tone(ctx, 'triangle', 523.25, 261.63, 0.55, 0.16, 0.06);
        this.speakAnnouncer('K. O.!', 0.58, 0.8);
        break;

      case 'VICTORY_FANFARE': {
        const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
        chord.forEach((freq, idx) => {
          this.tone(ctx, 'sawtooth', freq, freq * 1.005, 0.85, 0.09, idx * 0.055);
          this.tone(ctx, 'triangle', freq * 2, freq * 2, 0.65, 0.05, idx * 0.055 + 0.04);
        });
        this.tone(ctx, 'sine', 130.81, 130.81, 1.1, 0.28, 0.05);
        break;
      }
    }
  }
}

export const sfxEngine = new StageSfxEngine();
