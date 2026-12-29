// What a player has achieved, in a form that can be merged from several devices without losing anything.
const MODES = ['level', 'mission', 'endless', 'free'], num = (v, lo = 0, hi = 1e9) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const checkpoint = (l) => { if (!l || typeof l !== 'object' || !MODES.includes(l.mode)) return null; const o = {}; for (const [k, v] of Object.entries(l).slice(0, 24)) if (Number.isFinite(v) || (typeof v === 'string' && v.length < 20) || (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) o[k] = v; return o; };
const records = (m) => { const o = {}; if (m && typeof m === 'object') for (const k of Object.keys(m).slice(0, 20)) if (/^[a-z]{2,12}$/.test(k) && m[k] && typeof m[k] === 'object') { const r = {}; if (m[k].wave > 0) r.wave = Math.round(num(m[k].wave)); if (m[k].race > 0) r.race = Math.round(num(m[k].race) * 10) / 10; if (m[k].fight > 0) r.fight = Math.round(num(m[k].fight)); if (Object.keys(r).length) o[k] = r; } return o; };
/** Keep only well-formed progress: online data is never trusted blindly. */
export function clean(p) {
  const lv = {}, o = p && typeof p === 'object' ? p : {}; if (o.lv && typeof o.lv === 'object') for (let n = 1; n <= 100; n++) { const e = o.lv[n]; if (e && typeof e === 'object') lv[n] = { s: (e.s & 7) | 1, b: Math.round(num(e.b)) }; }
  return { lv, best: Math.round(num(o.best)), maps: records(o.maps), last: checkpoint(o.last), at: num(o.at, 0, 1e14) };
}
/** Every star and best score from both sides; the place to continue from whichever was played last. */
export function merge(a, b) {
  a = clean(a); b = clean(b); const lv = {}; for (const n of new Set([...Object.keys(a.lv), ...Object.keys(b.lv)])) { const x = a.lv[n] || { s: 0, b: 0 }, y = b.lv[n] || { s: 0, b: 0 }; lv[n] = { s: x.s | y.s, b: Math.max(x.b, y.b) }; }
  const maps = {}; for (const k of new Set([...Object.keys(a.maps), ...Object.keys(b.maps)])) { const x = a.maps[k] || {}, y = b.maps[k] || {}, r = {}; for (const f of ['wave', 'fight']) if (x[f] || y[f]) r[f] = Math.max(x[f] || 0, y[f] || 0); if (x.race || y.race) r.race = Math.min(x.race || 1e9, y.race || 1e9); maps[k] = r; }
  const late = b.at > a.at ? b : a; return { lv, best: Math.max(a.best, b.best), maps, last: late.last, at: late.at };
}
export const same = (a, b) => { const f = (p) => { const c = clean(p); return JSON.stringify([Object.keys(c.lv).map((n) => [n, c.lv[n].s, c.lv[n].b]), c.best, Object.keys(c.maps).sort().map((k) => [k, c.maps[k].wave, c.maps[k].race, c.maps[k].fight]), c.at]); }; return f(a) === f(b); };
