// One-shot sounds, calculated once into buffers. Nothing is recorded: each is built from noise, falling sine waves and ringing metal.
const SR = 32000, N = () => Math.random() * 2 - 1, R = (a, b) => a + Math.random() * (b - a), pole = (f) => 1 - Math.exp(-6.2832 * f / SR);
const wave = (dur, f) => { const d = new Float32Array(dur * SR | 0); for (let i = 0; i < d.length; i++) d[i] = f(i / SR, i); return d; };
/** Scale to a peak, and fade the last bit so nothing ends with a click. */
const finish = (d, peak = 0.95) => { let m = 1e-6; for (const v of d) m = Math.max(m, Math.abs(v)); const k = peak / m, n = Math.min(d.length, 2400); for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, (d.length - i) / n); return d; };
/** Add something struck: a few inharmonic tones that ring and die. */
const ring = (d, at, amp, lo, hi, modes, tau) => { for (let m = 0; m < modes; m++) { const f = lo * (hi / lo) ** Math.random(), k = tau * R(0.35, 1.2) * (lo / f) ** 0.35, a = amp * R(0.4, 1) / Math.sqrt(modes), w = 6.2832 * f / SR, p = R(0, 6), s = at * SR | 0, n = Math.min(d.length - s, k * 6 * SR | 0), q = Math.exp(-1 / (k * SR)); let e = a; for (let i = 0; i < n; i++) { d[s + i] += Math.sin(w * i + p) * e; e *= q; } } };

function explosion(size) { // crack, chest thump, tearing roar, long rumble, crackling fire
  let a = 0, b = 0, ph = 0, br = 0, c = 0, h = 0, g1 = 0, g2 = 0; const len = 1.9 + 1.5 * size, low = R(30, 38);
  return finish(wave(len, (t) => {
    const n = N(), k = pole(130 + 5600 * Math.exp(-t * 6)); a += k * (n - a); b += k * (a - b); ph += 6.2832 * (low + 105 * Math.exp(-t * 11)) / SR; br = (br + 0.03 * N()) / 1.03; if (Math.random() < 55 * Math.exp(-t * 1.3) / SR) c = R(-1, 1); c *= 0.965; h += 0.25 * (c - h); g1 += pole(1500) * (n - g1); g2 += pole(330) * (g1 - g2); // g: the tearing middle that small speakers can play
    return Math.tanh(1.5 * (n * Math.exp(-t * 120) * 1.25 + b * (1 + 1.6 * t) * Math.exp(-t * 4.6 / size) * 1.6 + (g1 - g2) * Math.exp(-t * 4.2 / size) * 1.9 + Math.sin(ph) * Math.exp(-t * 4.6 / size) * 1.0 + br * 2.3 * Math.exp(-t * 1.7 / size) * (1 - Math.exp(-t * 9)) + (c - h) * 0.65 * Math.exp(-t * 0.9)));
  }));
}
function wreck() { // an airframe folding up: blows of heavy metal, a grinding slide, loose parts
  const d = new Float32Array(2.7 * SR | 0); let t = 0, amp = 1; while (t < 1.5) { ring(d, t, amp, 95, 900, 7, 0.34); ring(d, t, amp * 0.55, 900, 4300, 8, 0.13); t += R(0.035, 0.09) + t * 0.16; amp *= 0.84; }
  let a = 0, b = 0, g = 1; for (let i = 0; i < d.length; i++) { const s = i / SR; if (!(i % 260)) g = R(0.15, 1); const n = N() * g; a += pole(2600) * (n - a); b += pole(420) * (a - b); d[i] += (a - b) * 1.5 * Math.exp(-s * 2.6) + N() * Math.exp(-s * 90) * 0.9; } for (let i = 0; i < 16; i++) ring(d, R(0.5, 2.3), R(0.04, 0.16), 500, 3600, 3, 0.07); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 1.5); return finish(d);
}
const glass = () => { const d = new Float32Array(1.9 * SR | 0); for (let i = 0; i < 80; i++) { const t = 1.6 * Math.random() ** 2; ring(d, t, R(0.1, 0.7) * Math.exp(-t * 1.2), 2400, 9500, 2, 0.06); } for (let i = 0; i < d.length; i++) d[i] += N() * Math.exp(-i / SR * 34) * 0.5; return finish(d); };
const debris = () => { const d = new Float32Array(3 * SR | 0); for (let i = 0; i < 34; i++) { const t = R(0.1, 2.7), a = R(0.1, 0.8) * Math.exp(-t * 0.6); ring(d, t, a, 180, 1900, 3, 0.05); const s = t * SR | 0; for (let j = 0; j < 500 && s + j < d.length; j++) d[s + j] += N() * a * 0.35 * Math.exp(-j / 90); } return finish(d); };
function collapse() { let br = 0, a = 0, c = 0; const d = wave(6, (t) => { br = (br + 0.03 * N()) / 1.03; if (Math.random() < 240 * Math.sin(Math.min(1, t / 4.6) * 3.1416) / SR) c = R(-1, 1); c *= 0.93; a += pole(500) * (N() - a); const e = Math.min(1, t / 0.7) * Math.exp(-Math.max(0, t - 2.4) * 0.95); return Math.tanh((br * 5 + a * 0.9 + c * 0.55) * e * 1.4); }); for (let i = 0; i < 9; i++) ring(d, R(0.2, 3), 0.35, 45, 160, 3, 0.4); return finish(d); }
function splash(big) { let a = 0, b = 0, c = 0; return finish(wave(big ? 2.8 : 1.1, (t) => { const n = N(); a += pole(900 + 5200 * Math.exp(-t * 2.4)) * (n - a); b += pole(260) * (a - b); if (Math.random() < 70 / SR) c = R(-0.6, 0.6); c *= 0.985; return ((a - b * 0.75) * 1.6 * Math.exp(-t * (big ? 1.7 : 4.5)) + b * 3 * Math.exp(-t * 5) + c * 0.25 * Math.exp(-t * 1.5)) * Math.min(1, t * 60); })); }
function gun() { let a = 0; const f = R(150, 185); return finish(wave(0.2, (t) => { a += pole(500 + 5200 * Math.exp(-t * 60)) * (N() - a); return Math.tanh(2.2 * (a * Math.exp(-t * 34) * 1.5 + Math.sin(6.2832 * f * t * (1 - t * 1.6)) * Math.exp(-t * 26) * 0.9)); })); }
const clang = () => { const d = new Float32Array(0.6 * SR | 0); ring(d, 0, 1, 260, 1500, 6, 0.10); ring(d, 0, 0.6, 1600, 5200, 5, 0.05); for (let i = 0; i < 900; i++) d[i] += N() * Math.exp(-i / 130) * 0.9; return finish(d); };
const launch = () => { let a = 0, b = 0; const d = wave(1.9, (t) => { const n = N(), on = Math.min(1, Math.max(0, t - 0.12) * 30); a += pole(700 + 4200 * Math.exp(-Math.max(0, t - 0.12) * 2.2)) * (n - a); b += pole(180) * (a - b); return Math.tanh(1.8 * on * (a - b * 0.4) * Math.exp(-Math.max(0, t - 0.12) * 2.1) * (0.85 + 0.15 * Math.sin(t * 190))); }); ring(d, 0, 0.7, 140, 700, 5, 0.05); return finish(d); };
const flyby = () => { let a = 0, b = 0, ph = 0; return finish(wave(1.7, (t) => { const x = (t - 0.62) * 4.6, e = 1 / (1 + x * x * (x < 0 ? 1.5 : 0.55)), dop = 1 - 0.32 * Math.atan(x * 1.6); a += pole(1900 * dop * dop) * (N() - a); b += pole(230) * (a - b); ph += 6.2832 * 640 * dop / SR; return Math.tanh(1.8 * e * ((a - b * 0.5) * 1.6 + b * 1.7 + Math.sin(ph) * 0.05)); })); };
const boomboom = () => { let ph = 0, a = 0; return finish(wave(1.9, (t) => { const one = (s) => (s < 0 ? 0 : Math.exp(-s * 6.5) * Math.min(1, s * 900)); const e = one(t) + 0.85 * one(t - 0.13); ph += 6.2832 * (32 + 60 * e) / SR; a += pole(240) * (N() - a); return Math.tanh(2.2 * e * (Math.sin(ph) + a * 2.2)); })); };
const pop = () => { let a = 0; return finish(wave(0.5, (t) => { a += pole(1200 + 5000 * Math.exp(-t * 18)) * (N() - a); return a * (Math.exp(-t * 45) + 0.28 * Math.exp(-t * 7)); })); };

/** name: [builder, how many different takes] */
export const RECIPES = { boom: [() => explosion(1), 3], big: [() => explosion(1.7), 2], wreck: [wreck, 2], debris: [debris, 2], glass: [glass, 1], collapse: [collapse, 1], splash: [() => splash(false), 1], plume: [() => splash(true), 1], gun: [gun, 4], clang: [clang, 4], launch: [launch, 1], flyby: [flyby, 2], sonic: [boomboom, 1], pop: [pop, 2] };
/** The ones needed first come first. */
export const ORDER = ['gun', 'boom', 'launch', 'clang', 'big', 'wreck', ...Object.keys(RECIPES).filter((k) => !['gun', 'boom', 'launch', 'clang', 'big', 'wreck'].includes(k))];
export const RATE = SR;
/** Outdoor echo: a sparse, darkening tail in two different ears. */
export function echo(C, len) { const b = C.createBuffer(2, len * C.sampleRate | 0, C.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let a = 0; for (let i = 0; i < d.length; i++) { const t = i / C.sampleRate, k = 1 - Math.exp(-6.2832 * (400 + 3800 * Math.exp(-t * 3)) / C.sampleRate); a += k * ((Math.random() < 0.35 ? N() : 0) - a); d[i] = a * Math.exp(-t * 4.2 / len) * Math.min(1, t * 40); } } return b; }
