import { clamp, device } from '../core/gfx.js';
import { RECIPES, ORDER, RATE, echo } from './samples.js';
import Maker from './samples.worker.js?worker&inline';

// Background of each map: gain and pitch of [sea, wind, howl, deep rumble, birds]
const PLACE = { bay: [1, 0.5, 0, 0, 1], jade: [0.8, 0.35, 0, 0, 1.3], highlands: [0.35, 0.8, 0.15, 0, 0.8], ember: [0.9, 0.5, 0, 1, 0], frost: [0.5, 1.1, 1, 0, 0], canyon: [0.3, 1, 0.45, 0, 0.25] };

/** All sound is synthesised with Web Audio; there are no recordings to load. */
export class Audio {
  constructor() { this.vol = { all: 1, fx: 1, bed: 1 }; this.quiet = false; this.live = 0; this.last = {}; this.raw = []; }
  /** Begin calculating the one-shots in the background, before anyone needs them. */
  prepare() {
    const slow = () => { const jobs = ORDER.flatMap((k) => Array(RECIPES[k][1]).fill(k)).slice(this.raw.length), step = () => { const k = jobs.shift(); if (!k) return; this.add(k, RECIPES[k][0]()); setTimeout(step, 40); }; step(); };
    try { const w = new Maker(); w.onmessage = (e) => { if (e.data) this.add(...e.data); else w.terminate(); }; w.onerror = () => { w.terminate(); slow(); }; } catch { slow(); }
  }
  add(k, s) { this.raw.push([k, s]); if (this.ctx) this.load(k, s); }
  load(k, s) { const b = this.ctx.createBuffer(1, s.length, RATE); b.copyToChannel(s, 0); (this.bank[k] ||= []).push(b); }
  start() { if (this.ctx) { this.ctx.resume(); return; } const K = window.AudioContext || window.webkitAudioContext; if (K) this.build(new K()); }
  build(C) {
    this.ctx = C; const G = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }; this.node = G;
    // everything -> master -> sea muffling -> limiter -> out
    const comp = this.comp = C.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 8; comp.ratio.value = 10; comp.attack.value = 0.003; comp.release.value = 0.16; const out = G(0.84), soft = C.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 2, m = Math.abs(x); curve[i] = Math.sign(x) * (m < 0.7 ? m : 0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28)); } soft.curve = curve; comp.connect(out); { const half = G(0.5, soft); out.connect(half); } soft.connect(C.destination); // peaks are rounded off, never cut
    this.sea = C.createBiquadFilter(); this.sea.type = 'lowpass'; this.sea.frequency.value = 20000; if (device.phone) { const cut = C.createBiquadFilter(), lift = C.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 95; lift.type = 'peaking'; lift.frequency.value = 850; lift.Q.value = 0.6; lift.gain.value = 5; this.sea.connect(cut); cut.connect(lift); lift.connect(comp); } else this.sea.connect(comp); /* phone speakers waste power on deep bass: trade it for body */ this.master = G(this.gain(), this.sea); this.fx = G(this.vol.fx ** 1.7, this.master); this.bedVol = G(this.vol.bed ** 1.7, this.master);
    this.verb = C.createConvolver(); this.verb.buffer = echo(C, device.phone ? 1.2 : 2.6); this.verb.connect(G(device.phone ? 0.9 : 0.75, this.fx)); this.bed = G(1, this.bedVol); // bed: engine and background, ducked under big blasts
    const n = C.sampleRate * 2; this.noise = C.createBuffer(1, n, C.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = C.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const v = G(0, this.bed); s.connect(b); b.connect(v); s.start(0, Math.random()); return { b, v }; };
    this.rumble = loop('lowpass', 160, 0.7); this.roar = loop('bandpass', 420, 0.6); this.wind = loop('highpass', 2400, 0.3); this.buffet = loop('lowpass', 70, 2); this.drag = loop('bandpass', 900, 0.8);
    this.surf = loop('bandpass', 520, 0.5); this.gale = loop('bandpass', 380, 0.8); this.howl = loop('bandpass', 620, 14); this.deep = loop('lowpass', 48, 3); this.town = loop('bandpass', 210, 0.7); this.bubbles = loop('bandpass', 260, 5);
    const osc = (type, to) => { const o = C.createOscillator(), g = G(0, to || this.bed); o.type = type; o.connect(g); o.start(); return { o, g }; };
    const wf = C.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2600; wf.Q.value = 4; wf.connect(this.bed); this.whine = osc('sawtooth', wf); this.tone = osc('square', this.fx);
    this.bank = {}; for (const [k, s] of this.raw) this.load(k, s);
    this.ready = () => { for (const k of ORDER) for (let i = 0; i < RECIPES[k][1]; i++) this.load(k, RECIPES[k][0]()); }; // used by the sound checks
  }
  /** Ears hear loudness on a curve, so the sliders follow one. */
  gain() { return this.quiet ? 0 : 0.6 * this.vol.all ** 1.7; }
  /** all: everything, fx: weapons, blasts, warnings and menus, bed: engine and surroundings. Each 0 to 1. */
  volume(v) { Object.assign(this.vol, v); if (!this.ctx) return; this.set(this.master.gain, this.gain(), 0.03); this.set(this.fx.gain, this.vol.fx ** 1.7, 0.03); this.set(this.bedVol.gain, this.vol.bed ** 1.7, 0.03); }
  mute(m) { this.quiet = m; if (this.ctx) this.set(this.master.gain, this.gain()); }
  set(p, v, t = 0.08) { p.setTargetAtTime(v, this.ctx.currentTime, t); }
  /** True at most once per `gap` seconds for each name: stops pile-ups of the same sound. */
  once(name, gap) { const t = this.ctx.currentTime; if (t - (this.last[name] ?? -9) < gap) return false; this.last[name] = t; return true; }

  /** Play a one-shot. d: distance in metres (dulls and quietens it), pan: -1 left to 1 right, wet: share sent to the echo. */
  play(name, vol, { d = 0, pan = 0, rate = 1, wet = 0.15, delay = 0 } = {}) {
    const takes = this.bank?.[name]; if (!takes || vol < 0.012 || (this.live > 20 && vol < 0.3) || this.live > 34) return; const C = this.ctx, s = C.createBufferSource(), g = this.node(vol); s.buffer = takes[Math.random() * takes.length | 0]; s.playbackRate.value = rate * (0.94 + Math.random() * 0.12); let end = s;
    if (d > 120) { const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220 + 15000 * Math.exp(-d / 750); end.connect(f); end = f; } end.connect(g); let o = g; if (pan && C.createStereoPanner) { o = C.createStereoPanner(); o.pan.value = clamp(pan, -0.85, 0.85); g.connect(o); } o.connect(this.fx); if (wet) { const w = this.node(wet, this.verb); o.connect(w); }
    this.live++; s.onended = () => { this.live--; o.disconnect(); }; s.start(C.currentTime + delay);
  }
  /** A short tone, sliding from f to f1. */
  beep(f, dur, vol, type = 'sine', { f1 = f, delay = 0, wet = 0 } = {}) { if (!this.ctx) return; const C = this.ctx, t = C.currentTime + delay, o = C.createOscillator(), g = this.node(0, this.fx); o.type = type; o.frequency.setValueAtTime(f, t); if (f1 !== f) o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g); if (wet) g.connect(this.node(wet, this.verb)); o.start(t); o.stop(t + dur + 0.02); }
  hit(dur, f0, f1, vol, type = 'lowpass', q = 0.7) { if (!this.ctx || vol < 0.004) return; const C = this.ctx, t = C.currentTime, s = C.createBufferSource(); s.buffer = this.noise; const b = C.createBiquadFilter(), g = this.node(0, this.fx); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(b); b.connect(g); s.start(t, Math.random()); s.stop(t + dur); }

  /** Continuous layers, driven by the flight. warn: 0 none, 1 seeking, 2 locked, 3 incoming missile. e: surroundings, see Game.around() */
  update(c, warn, time, on, e) {
    if (!this.ctx) return; const s = clamp(c.speed / 500, 0, 1.2), k = on ? 1 : 0, ab = c.ab > 0.5 && on, S = (p, v, t) => this.set(p, v, t);
    S(this.rumble.v.gain, k * (0.15 + c.throttle * 0.15 + c.ab * 0.36)); S(this.rumble.b.frequency, 110 + c.throttle * 110 + c.ab * 130); S(this.roar.v.gain, k * (0.03 + c.throttle * 0.05 + c.ab * 0.18)); S(this.wind.v.gain, k * s * s * 0.055);
    S(this.buffet.v.gain, k * clamp((c.g - 4) / 5, 0, 1) * 0.5); S(this.whine.g.gain, k * 0.05 * (1 - c.ab * 0.6)); S(this.whine.o.frequency, 520 + c.throttle * 420 + c.ab * 160); S(this.drag.v.gain, k * (c.ctl.brake || 0) * s * 0.3);
    if (ab && !this.burning) { this.hit(0.7, 240, 60, 0.75); this.hit(0.9, 1500, 380, 0.22, 'bandpass', 0.7); } else if (!ab && this.burning && on) this.hit(0.45, 600, 120, 0.2); this.burning = ab;
    const gate = warn === 3 ? (time * 9) % 1 < 0.5 : warn === 1 ? (time * 5) % 1 < 0.4 : warn === 2; S(this.tone.g.gain, k && gate ? 0.022 : 0, 0.005); S(this.tone.o.frequency, warn === 3 ? 1500 : warn === 2 ? 1180 : 820, 0.003);
    if (on && warn === 2 && this.was !== 2) { this.beep(1480, 0.09, 0.05, 'square'); this.beep(1970, 0.12, 0.045, 'square', { delay: 0.08 }); } this.was = warn;
    if (!e) return; const P = PLACE[e.map] || PLACE.bay, near = clamp(1 - e.agl / 420, 0, 1), sway = 0.72 + 0.28 * Math.sin(time * 0.9), gust = 0.6 + 0.4 * Math.sin(time * 0.37) * Math.sin(time * 0.83 + 2), dry = e.wet ? 0 : 1, m = on ? 1 : 1.5;
    S(this.surf.v.gain, dry * m * P[0] * (e.water ? 0.24 * near * near + 0.02 : 0.015) * sway, 0.3); S(this.gale.v.gain, dry * m * P[1] * 0.085 * gust, 0.4); S(this.howl.v.gain, dry * m * P[2] * 0.32 * gust * gust, 0.5); S(this.howl.b.frequency, 480 + 260 * gust + 60 * Math.sin(time * 1.7), 0.4);
    S(this.deep.v.gain, P[3] * (0.25 + 0.9 * e.fire) * (0.75 + 0.25 * Math.sin(time * 2.3)), 0.4); S(this.town.v.gain, dry * e.town * 0.10, 0.4); S(this.bubbles.v.gain, e.wet ? 0.5 * (0.6 + 0.4 * Math.sin(time * 13) * Math.sin(time * 7.3)) : 0, 0.06);
    if (P[4] && dry && e.night < 0.6 && e.agl < 900 && Math.random() < 0.004 * P[4]) this.bird((0.03 + 0.05 * near) * m); if (P[3] && Math.random() < 0.0022) this.play('big', 0.10 + 0.5 * e.fire, { d: 2600 - 1800 * e.fire, rate: 0.62, wet: 0.5 });
    if (on && !e.wet) { if (e.hp < 30 && this.once('hurt', 1.1)) { this.beep(660, 0.16, 0.05, 'square'); this.beep(495, 0.2, 0.05, 'square', { delay: 0.17 }); } if (e.sink && this.once('pull', 0.42)) this.beep(440, 0.26, 0.09, 'sawtooth', { f1: 880 }); }
  }
  bird(v) { const f = 1500 + Math.random() * 1500, n = 2 + Math.random() * 4 | 0; for (let i = 0; i < n; i++) this.beep(f * 1.25, 0.16, v, 'sine', { f1: f * 0.8, delay: i * 0.21, wet: 0.5 }); }
  /** Muffle everything while the jet is under water. */
  under(on) { if (this.ctx) this.set(this.sea.frequency, on ? 420 : 20000, on ? 0.05 : 0.12); }

  // ---------- blasts and crashes ----------
  /** kind: air, ground, metal (ship), building, sea, crash (an aircraft striking something), self (the player's own) */
  boom(d, size = 1, pan = 0, kind = 'air') {
    if (!this.ctx) return; const own = kind === 'self', v = own ? 1.25 : clamp((0.45 + 0.6 * size) * (1 / (1 + d / 520) ** 1.35), 0, 1.15); if (v < 0.02) return; const twin = !own && !this.once('boom', 0.055), k = twin ? 0.4 : 1, o = { d, pan, wet: 0.22 + clamp(d / 2500, 0, 0.5) }, heavy = size > 1.25 || own;
    if (kind === 'sea') { this.play('plume', v * 0.95 * k, o); this.play('boom', v * 0.5 * k, { ...o, rate: 0.8 }); return; }
    this.play(heavy ? 'big' : 'boom', v * k, { ...o, rate: own ? 0.85 : 1.12 - 0.12 * Math.min(size, 2) }); if (d < 900 && !twin) this.duck(own ? 0.25 : 1 - 0.55 * v, own ? 1.6 : 0.5);
    if (kind === 'crash' || own) { this.play('wreck', v * (own ? 1.25 : 1.05) * k, { ...o, delay: 0.02 }); this.play('debris', v * 0.45 * k, { ...o, delay: 0.35 }); if (own) { this.play('glass', 0.4, { wet: 0.3, delay: 0.03 }); this.hit(1.4, 130, 28, 1.1); this.hum(); } }
    else if (kind === 'ground') this.play('debris', v * 0.5 * k, { ...o, delay: 0.3 }); else if (kind === 'metal') this.play('wreck', v * 0.6 * k, { ...o, rate: 0.75 }); else if (kind === 'building') { this.play('glass', v * 0.55 * k, { ...o, delay: 0.05 }); this.play('debris', v * 0.6 * k, { ...o, rate: 0.8, delay: 0.25 }); }
  }
  /** Engine and background drop back for a moment so a blast stands out. */
  duck(to, back) { const g = this.bed.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.012); g.setTargetAtTime(1, t + 0.12, back); }
  hum() { this.beep(3100, 2.4, 0.035, 'sine', { delay: 0.1 }); } // ears ringing
  collapse(d, pan) { if (this.ctx) this.play('collapse', clamp(1.1 / (1 + d / 900), 0, 1), { d: d * 0.6, pan, wet: 0.3 }); }
  /** The player's jet is struck: light rounds clang, warheads slam. */
  struck(dmg) { if (!this.ctx) return; if (dmg > 9) { this.play('boom', 0.85, { rate: 1.25 }); this.play('clang', 0.9, { rate: 0.6 }); this.hit(0.4, 300, 50, 1); this.duck(0.4, 0.6); } else if (this.once('struck', 0.07)) this.play('clang', 0.95, { rate: 0.9 + Math.random() * 0.5, pan: Math.random() - 0.5, wet: 0.05 }); }

  // ---------- flying and fighting ----------
  gun() { this.play('gun', 0.42, { wet: 0.10 }); }
  distantGun(d, pan) { if (this.ctx && d < 1500 && this.once('foe', 0.07)) this.play('gun', 0.32 / (1 + d / 300), { d: d + 130, pan, rate: 0.8 }); }
  tick() { if (this.ctx && this.once('tick', 0.05)) this.play('clang', 0.55, { rate: 2.1, wet: 0 }); }
  kill() { this.beep(523, 0.22, 0.15, 'triangle', { wet: 0.3 }); this.beep(784, 0.45, 0.15, 'triangle', { delay: 0.09, wet: 0.3 }); }
  missile(d = 0, pan = 0) { if (!this.ctx) return; this.play('launch', 0.8 / (1 + d / 400), { d, pan, wet: 0.25 }); if (!d) this.hit(0.25, 420, 70, 0.4); }
  whoosh(vol, pan, rate = 1) { if (this.ctx && this.once('whoosh', 0.35)) this.play('flyby', vol * 0.6, { pan, rate, wet: 0.2 }); }
  flare() { if (this.ctx) for (let i = 0; i < 5; i++) this.play('pop', 0.42, { delay: i * 0.075, pan: i % 2 ? 0.5 : -0.5, rate: 0.9 + i * 0.06 }); }
  sonic() { if (this.ctx && this.once('sonic', 14)) this.play('sonic', 0.7, { wet: 0.5 }); }
  plunge() { this.play('plume', 1, { wet: 0.1 }); this.hit(1.8, 240, 40, 0.9); }
  leap() { this.play('plume', 0.9, { rate: 1.2 }); this.hit(1.3, 700, 5200, 0.45, 'bandpass', 0.5); }
  splash(d, pan) { if (this.ctx && this.once('splash', 0.09)) this.play('splash', 0.35 / (1 + d / 260), { d, pan }); }

  // ---------- messages and menus ----------
  radio() { this.hit(0.12, 2600, 1800, 0.8, 'bandpass', 3); this.beep(1240, 0.08, 0.16); }
  pick() { this.beep(620, 0.08, 0.07, 'triangle'); this.beep(930, 0.16, 0.05, 'triangle', { delay: 0.05 }); }
  ring(i = 0) { const f = 587 * 2 ** ((i % 8) * 2 / 12); this.beep(f, 0.5, 0.09, 'triangle', { wet: 0.5 }); this.beep(f * 1.5, 0.6, 0.07, 'sine', { delay: 0.06, wet: 0.5 }); this.whoosh(0.35, 0, 1.5); }
  contact() { for (let i = 0; i < 2; i++) this.beep(988, 0.35, 0.09, 'sine', { delay: i * 0.28, wet: 0.7 }); }
  click() { this.beep(1150, 0.07, 0.5, 'triangle'); this.hit(0.05, 3800, 1500, 1.1, 'bandpass', 1.5); }
  win() { [[523, 0], [659, 0.13], [784, 0.26], [1047, 0.42]].forEach(([f, t], i) => { this.beep(f, i === 3 ? 1.5 : 0.35, 0.15, 'triangle', { delay: t, wet: 0.5 }); this.beep(f / 2, i === 3 ? 1.6 : 0.35, 0.09, 'sawtooth', { delay: t, wet: 0.3 }); }); }
  lose() { [[330, 0], [294, 0.32], [220, 0.66]].forEach(([f, t], i) => { this.beep(f, i === 2 ? 1.9 : 0.5, 0.15, 'triangle', { delay: 0.9 + t, wet: 0.5 }); this.beep(f / 2, i === 2 ? 1.9 : 0.5, 0.08, 'sawtooth', { delay: 0.9 + t, wet: 0.3 }); }); }
}
