// Every sound is synthesised at runtime with the Web Audio API: no files, no network.
// The context is created on the first user gesture so browsers allow it to play.

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.3;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  tone({ freq, end = freq, type = 'sine', duration = 0.14, gain = 0.25, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, end), at + duration);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  noise({ duration = 0.12, gain = 0.16, cutoff = 1200, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const at = ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, at);
    filter.frequency.exponentialRampToValueAtTime(180, at + duration);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(at);
  }

  dig() {
    this.noise({ duration: 0.13, gain: 0.18, cutoff: 900 });
    this.tone({ freq: 150, end: 90, type: 'triangle', duration: 0.1, gain: 0.12 });
  }

  place() {
    this.tone({ freq: 240, end: 300, type: 'triangle', duration: 0.09, gain: 0.16 });
    this.noise({ duration: 0.06, gain: 0.08, cutoff: 1500 });
  }

  seed() {
    this.tone({ freq: 420, end: 620, type: 'sine', duration: 0.12, gain: 0.12 });
  }

  pickup(index = 0) {
    const base = 620 + index * 55;
    this.tone({ freq: base, end: base * 1.02, type: 'sine', duration: 0.2, gain: 0.2 });
    this.tone({ freq: base * 1.5, end: base * 1.52, type: 'sine', duration: 0.28, gain: 0.14, delay: 0.06 });
    this.tone({ freq: base * 2, end: base * 2.04, type: 'triangle', duration: 0.3, gain: 0.07, delay: 0.12 });
  }

  grow() {
    this.tone({ freq: 190, end: 350, type: 'sine', duration: 0.16, gain: 0.08 });
  }

  bloom() {
    this.tone({ freq: 520, end: 780, type: 'sine', duration: 0.3, gain: 0.12 });
    this.tone({ freq: 780, end: 1040, type: 'triangle', duration: 0.34, gain: 0.08, delay: 0.08 });
  }

  win() {
    const notes = [523, 659, 784, 1047, 1319];
    notes.forEach((freq, i) => {
      this.tone({ freq, end: freq, type: 'triangle', duration: 0.4, gain: 0.16, delay: i * 0.13 });
      this.tone({ freq: freq * 2, end: freq * 2, type: 'sine', duration: 0.3, gain: 0.06, delay: i * 0.13 });
    });
  }

  lose() {
    const notes = [392, 330, 262, 196];
    notes.forEach((freq, i) => {
      this.tone({ freq, end: freq * 0.94, type: 'triangle', duration: 0.55, gain: 0.14, delay: i * 0.18 });
    });
    this.noise({ duration: 1.1, gain: 0.05, cutoff: 420, delay: 0.2 });
  }
}
