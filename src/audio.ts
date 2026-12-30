// Synthesized sounds.  There are no audio files.

import type { Area } from "./rules/areas.ts";
import type { WeaponModel } from "./rules/parts.ts";

const storageKey = "salvage-rights-muted";

export class Sound {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambience: { stop: () => void } | null = null;
  private place: Area["id"] | null = null;
  muted = localStorage.getItem(storageKey) === "1";

  /** Browsers only allow sound after the player has tapped something. */
  unlock(): void {
    if (this.context === null) {
      this.context = new AudioContext();
      const limiter = this.context.createDynamicsCompressor();
      this.output = this.context.createGain();
      this.output.gain.value = this.muted ? 0 : 0.5;
      this.output.connect(limiter).connect(this.context.destination);
      this.noise = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.startAmbience();
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
  }

  suspend(): void {
    void this.context?.suspend();
  }

  toggle(): boolean {
    this.muted = !this.muted;
    localStorage.setItem(storageKey, this.muted ? "1" : "0");
    if (this.output !== null) {
      this.output.gain.value = this.muted ? 0 : 0.5;
    }
    return this.muted;
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    seconds: number,
    volume: number,
    delay = 0,
  ): void {
    if (this.context === null || this.output === null) {
      return;
    }
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    oscillator.connect(gain).connect(this.output);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }

  private hiss(
    filter: BiquadFilterType,
    from: number,
    to: number,
    seconds: number,
    volume: number,
    delay = 0,
  ): void {
    if (this.context === null || this.output === null || this.noise === null) {
      return;
    }
    const start = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    const biquad = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    biquad.type = filter;
    biquad.frequency.setValueAtTime(from, start);
    biquad.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
    source.connect(biquad).connect(gain).connect(this.output);
    source.start(start, Math.random());
    source.stop(start + seconds);
  }

  fire(weapon: WeaponModel): void {
    switch (weapon.id) {
      case "punch":
        this.hiss("bandpass", 300, 900, 0.25, 0.3);
        break;
      case "breaker":
        this.tone("sawtooth", 190, 320, 0.5, 0.14);
        this.hiss("highpass", 2500, 4000, 0.45, 0.14);
        break;
      case "rattler":
        for (let i = 0; i < 3; i++) {
          this.hiss("lowpass", 2600, 300, 0.1, 0.6, i * 0.13);
          this.tone("square", 170, 60, 0.07, 0.16, i * 0.13);
        }
        break;
      case "longhammer":
        this.hiss("lowpass", 1800, 70, 0.55, 1);
        this.tone("sine", 130, 34, 0.5, 0.9);
        break;
      case "needle":
        this.tone("sawtooth", 2400, 90, 0.35, 0.22);
        this.hiss("highpass", 5000, 900, 0.3, 0.5);
        break;
      case "lancet":
        this.tone("sawtooth", 1300, 760, 0.4, 0.13);
        this.tone("sine", 2600, 1500, 0.4, 0.13);
        break;
      case "furnace":
        this.hiss("bandpass", 500, 1300, 0.65, 0.65);
        break;
      case "sunspot":
        this.tone("sine", 220, 760, 0.7, 0.3);
        this.hiss("lowpass", 900, 300, 0.5, 0.4);
        break;
      case "hornet":
        for (let i = 0; i < 3; i++) {
          this.hiss("bandpass", 700, 2400, 0.4, 0.34, i * 0.13);
        }
        break;
      case "thumper":
        this.tone("sine", 160, 46, 0.35, 0.8);
        this.hiss("lowpass", 700, 100, 0.3, 0.5);
        break;
      default:
        for (let i = 0; i < 5; i++) {
          this.tone("square", 900 + Math.random() * 1600, 200, 0.06, 0.1, i * 0.045);
        }
        this.hiss("highpass", 3000, 1500, 0.3, 0.25);
    }
  }

  hit(damage: number, hurtsPlayer: boolean): void {
    const weight = Math.min(1, damage / 22);
    this.hiss("lowpass", 900 + weight * 900, 90, 0.14 + weight * 0.25, 0.25 + weight * 0.6);
    this.tone("triangle", hurtsPlayer ? 120 : 210, 45, 0.16 + weight * 0.16, 0.24 + weight * 0.4);
    if (hurtsPlayer && weight > 0.4) {
      navigator.vibrate?.(25);
    }
  }

  miss(): void {
    this.hiss("bandpass", 1500, 350, 0.22, 0.12);
  }

  explosion(size = 1): void {
    this.hiss("lowpass", 1300, 40, 0.8 * size, 0.9);
    this.tone("sine", 95, 26, 0.7 * size, 0.8);
  }

  aim(): void {
    this.tone("square", 620, 620, 0.06, 0.05);
  }

  /** The moment from which an evade is perfect. */
  cue(): void {
    this.tone("square", 880, 880, 0.09, 0.1);
  }

  perfect(): void {
    this.tone("sine", 1320, 1320, 0.5, 0.2);
    this.tone("sine", 2640, 2640, 0.4, 0.1);
    navigator.vibrate?.(30);
  }

  /** An enemy loses its balance. */
  offBalance(): void {
    this.tone("sawtooth", 300, 90, 0.5, 0.12);
  }

  tear(): void {
    this.hiss("bandpass", 3200, 600, 0.35, 0.7);
    this.tone("sawtooth", 700, 120, 0.3, 0.2);
    navigator.vibrate?.(30);
  }

  /** The pitch says how hot the robot is. */
  rush(heat: number): void {
    this.tone("sawtooth", 200, 500 + heat * 6, 0.22, 0.12);
  }

  steam(): void {
    this.hiss("highpass", 1800, 500, 0.9, 0.7);
    this.hiss("bandpass", 700, 300, 0.6, 0.5);
  }

  /** An enemy starts a trick. */
  warn(): void {
    this.tone("square", 420, 420, 0.12, 0.09);
    this.tone("square", 560, 560, 0.16, 0.09, 0.15);
  }

  /** An overload counts down.  The pitch rises with the progress, from 0 to 1. */
  overload(progress: number): void {
    this.tone("sawtooth", 180 + progress * 500, 260 + progress * 700, 0.22, 0.1);
  }

  heartbeat(): void {
    this.tone("sine", 70, 44, 0.16, 0.7);
    this.tone("sine", 62, 40, 0.18, 0.5, 0.2);
  }

  evade(): void {
    this.hiss("bandpass", 350, 2200, 0.35, 0.42);
  }

  vent(): void {
    this.hiss("highpass", 2600, 900, 1.8, 0.34);
  }

  shutdown(): void {
    this.tone("sawtooth", 420, 36, 1.1, 0.2);
  }

  restart(): void {
    this.tone("sawtooth", 60, 330, 0.5, 0.12);
  }

  interrupt(): void {
    this.tone("square", 1100, 180, 0.2, 0.16);
  }

  thunder(): void {
    this.hiss("highpass", 4000, 700, 0.25, 0.6);
    this.hiss("lowpass", 500, 30, 2.4, 1, 0.1);
  }

  click(): void {
    this.tone("triangle", 520, 380, 0.06, 0.12);
  }

  ratchet(): void {
    for (let i = 0; i < 4; i++) {
      this.hiss("bandpass", 2600, 1700, 0.035, 0.32, i * 0.06);
    }
    this.tone("triangle", 240, 340, 0.12, 0.16, 0.24);
  }

  win(): void {
    [220, 277, 330, 440].forEach((note, i) => this.tone("triangle", note, note, 0.9, 0.16, i * 0.13));
  }

  lose(): void {
    [220, 208, 165, 110].forEach((note, i) => this.tone("triangle", note, note * 0.98, 1.1, 0.16, i * 0.24));
  }

  setPlace(place: Area["id"]): void {
    if (this.place !== place) {
      this.place = place;
      this.startAmbience();
    }
  }

  /** A quiet, endless background for the current area. */
  private startAmbience(): void {
    this.ambience?.stop();
    this.ambience = null;
    if (this.context === null || this.output === null || this.noise === null || this.place === null) {
      return;
    }
    const settings = {
      scrapfields: { filter: 420, wind: 0.05, notes: [55, 82.5], level: 0.022 },
      foundry: { filter: 190, wind: 0.13, notes: [41, 61.5], level: 0.036 },
      stormworks: { filter: 1500, wind: 0.06, notes: [49, 73.4], level: 0.026 },
      port: { filter: 700, wind: 0.02, notes: [65.4, 98, 130.8], level: 0.02 },
    }[this.place];
    const { context } = this;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(1, context.currentTime + 3);
    gain.connect(this.output);

    const wind = context.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = settings.filter;
    const windGain = context.createGain();
    windGain.gain.value = settings.wind;
    const gusts = context.createOscillator();
    const gustGain = context.createGain();
    gusts.frequency.value = 0.09;
    gustGain.gain.value = settings.wind * 0.5;
    gusts.connect(gustGain).connect(windGain.gain);
    wind.connect(filter).connect(windGain).connect(gain);
    const sources: AudioScheduledSourceNode[] = [wind, gusts];
    settings.notes.forEach((note, i) => {
      for (const detune of [-6, 6]) {
        const oscillator = context.createOscillator();
        const noteGain = context.createGain();
        oscillator.type = i === 0 ? "sawtooth" : "triangle";
        oscillator.frequency.value = note;
        oscillator.detune.value = detune;
        noteGain.gain.value = settings.level;
        const soften = context.createBiquadFilter();
        soften.frequency.value = 260;
        oscillator.connect(soften).connect(noteGain).connect(gain);
        sources.push(oscillator);
      }
    });
    sources.forEach((source) => source.start());
    this.ambience = {
      stop() {
        gain.gain.cancelScheduledValues(context.currentTime);
        gain.gain.setTargetAtTime(0, context.currentTime, 0.5);
        sources.forEach((source) => source.stop(context.currentTime + 3));
      },
    };
  }
}
