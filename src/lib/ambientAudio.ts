import type { AmbientSoundKind } from "./types";

/**
 * Pure Web Audio API procedural ambient soundscape engine (zero external audio files).
 * Generates smooth pink/brown noise filtered into rain, cozy cafe, forest wind, or gentle focus noise.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private activeKind: AmbientSoundKind = "off";
  private volume = 0.25;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, kind: Exclude<AmbientSoundKind, "off">): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4; // 4-second seamless loop
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let lastOut = 0;

      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        if (kind === "cafe" || kind === "wind") {
          // Warm brown noise
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.2;
        } else {
          // Smooth pink noise (Paul Kellet's filter)
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
          b6 = white * 0.115926;
        }
      }
      // Crossfade edges for click-free looping
      const fadeSamples = Math.min(2048, Math.floor(length / 8));
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const tailIdx = length - fadeSamples + i;
        data[i] = data[i] * t + data[tailIdx] * (1 - t);
      }
    }
    return buffer;
  }

  start(kind: AmbientSoundKind, volume?: number) {
    if (typeof volume === "number" && Number.isFinite(volume)) {
      this.volume = Math.max(0, Math.min(1, volume));
    }
    if (kind === "off") {
      this.stop();
      return;
    }
    if (this.activeKind === kind && this.source && this.gain) {
      this.setVolume(this.volume);
      return;
    }

    this.stop();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, kind);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.005, this.volume * 0.42),
      ctx.currentTime + 0.35,
    );

    if (kind === "rain") {
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1150, ctx.currentTime);
      filter.Q.setValueAtTime(0.55, ctx.currentTime);
    } else if (kind === "cafe") {
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(420, ctx.currentTime);
      filter.Q.setValueAtTime(0.7, ctx.currentTime);
    } else if (kind === "wind") {
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(520, ctx.currentTime);
      filter.Q.setValueAtTime(1.6, ctx.currentTime);
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(0.12, ctx.currentTime);
      lfoGain.gain.setValueAtTime(240, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfo = lfo;
    } else {
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2400, ctx.currentTime);
      filter.Q.setValueAtTime(0.5, ctx.currentTime);
    }

    src.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);
    src.start();

    this.source = src;
    this.gain = masterGain;
    this.activeKind = kind;
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.gain) {
      this.gain.gain.setTargetAtTime(
        Math.max(0.001, this.volume * 0.42),
        this.ctx.currentTime,
        0.08,
      );
    }
  }

  stop() {
    try {
      this.lfo?.stop();
      this.lfo?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.source?.stop();
      this.source?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.gain?.disconnect();
    } catch {
      // ignore
    }
    this.lfo = null;
    this.source = null;
    this.gain = null;
    this.activeKind = "off";
  }

  getKind(): AmbientSoundKind {
    return this.activeKind;
  }
}

export const ambientAudio = new AmbientAudioEngine();
