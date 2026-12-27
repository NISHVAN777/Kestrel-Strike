import { clamp } from '../core/gfx.js';

/** All sound is synthesised with Web Audio; there are no samples to load. */
export class Audio {
  constructor() { this.muted = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = C.createGain(); this.master.gain.value = 0.55; const comp = C.createDynamicsCompressor(); this.sea = C.createBiquadFilter(); this.sea.type = 'lowpass'; this.sea.frequency.value = 20000; this.master.connect(this.sea); this.sea.connect(comp); comp.connect(C.destination);
    const n = C.sampleRate * 2; this.noise = C.createBuffer(1, n, C.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q, g) => { const s = C.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = C.createGain(); v.gain.value = g; s.connect(b); b.connect(v); v.connect(this.master); s.start(); return { b, v }; };
    this.rumble = loop('lowpass', 160, 0.7, 0); this.roar = loop('bandpass', 420, 0.6, 0); this.wind = loop('highpass', 2400, 0.3, 0); this.buffet = loop('lowpass', 70, 2, 0);
    this.whine = C.createOscillator(); this.whine.type = 'sawtooth'; this.whineG = C.createGain(); this.whineG.gain.value = 0; const wf = C.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2600; wf.Q.value = 4; this.whine.connect(wf); wf.connect(this.whineG); this.whineG.connect(this.master); this.whine.start();
    this.tone = C.createOscillator(); this.tone.type = 'square'; this.toneG = C.createGain(); this.toneG.gain.value = 0; this.tone.connect(this.toneG); this.toneG.connect(this.master); this.tone.start();
  }
  set(p, v, t = 0.08) { p.setTargetAtTime(v, this.ctx.currentTime, t); }
  mute(m) { this.muted = m; if (this.ctx) this.set(this.master.gain, m ? 0 : 0.55); }
  /** Continuous layers, driven by the flight state. warn: 0 none, 1 seeking, 2 locked, 3 incoming missile */
  update(c, warn, time, on) {
    if (!this.ctx) return; const s = clamp(c.speed / 500, 0, 1.2), k = on ? 1 : 0;
    this.set(this.rumble.v.gain, k * (0.16 + c.throttle * 0.16 + c.ab * 0.4)); this.set(this.rumble.b.frequency, 110 + c.throttle * 110 + c.ab * 130); this.set(this.roar.v.gain, k * (0.03 + c.throttle * 0.05 + c.ab * 0.2)); this.set(this.wind.v.gain, k * s * s * 0.06);
    this.set(this.buffet.v.gain, k * clamp((c.g - 4) / 5, 0, 1) * 0.5); this.set(this.whineG.gain, k * 0.012 * (1 - c.ab * 0.6)); this.set(this.whine.frequency, 520 + c.throttle * 420 + c.ab * 160);
    const gate = warn === 3 ? (time * 9) % 1 < 0.5 : warn === 1 ? (time * 5) % 1 < 0.4 : warn === 2; this.set(this.toneG.gain, k && gate ? 0.022 : 0, 0.005); this.set(this.tone.frequency, warn === 3 ? 1500 : warn === 2 ? 1180 : 820, 0.003);
  }
  /** Muffle everything while the jet is under water. */
  under(on) { if (this.ctx) this.set(this.sea.frequency, on ? 420 : 20000, on ? 0.05 : 0.12); }
  plunge() { this.hit(1.5, 5200, 180, 0.9, 'lowpass', 0.5); this.hit(1.8, 240, 40, 0.9); }
  leap() { this.hit(1.3, 700, 5200, 0.6, 'bandpass', 0.5); this.hit(0.9, 3800, 500, 0.5); }
  hit(dur, f0, f1, vol, type = 'lowpass', q = 0.7) { if (!this.ctx || vol < 0.004) return; const C = this.ctx, t = C.currentTime, s = C.createBufferSource(); s.buffer = this.noise; const b = C.createBiquadFilter(), g = C.createGain(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(b); b.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur); }
  beep(f, dur, vol, type = 'sine') { if (!this.ctx) return; const C = this.ctx, t = C.currentTime, o = C.createOscillator(), g = C.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(this.master); o.start(); o.stop(t + dur); }
  gun() { this.hit(0.09, 1900, 260, 0.42, 'lowpass', 2); }
  missile() { this.hit(1.7, 2600, 240, 0.55, 'bandpass', 0.6); }
  boom(dist) { this.hit(2.4, 700, 40, clamp(1.6 - dist / 3500, 0.06, 1.3)); this.hit(0.3, 3500, 300, clamp(0.7 - dist / 1500, 0, 0.7)); }
  thud() { this.hit(0.22, 900, 90, 0.8); }
  flare() { this.hit(0.4, 4200, 900, 0.2, 'bandpass', 1); }
  sonic() { this.hit(1.3, 260, 32, 1.4); }
  radio() { this.hit(0.12, 2600, 1800, 0.09, 'bandpass', 3); this.beep(1240, 0.07, 0.04); }
  pick() { this.beep(620, 0.08, 0.07, 'triangle'); this.beep(930, 0.16, 0.05, 'triangle'); }
}
