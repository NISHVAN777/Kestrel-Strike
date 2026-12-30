// The campaign: 100 levels in ten chapters. Names and goals are written by hand, the numbers follow one difficulty curve.
import * as THREE from 'three';
import { TYPES } from './craft.js';
import { areaKey } from '../world/maps.js';
import { clamp, lerp } from '../core/gfx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const KINDS = { H: 'Dogfight', R: 'Race', B: 'Defend', G: 'Guns only', T: 'Timed', S: 'Survive', W: 'Protect', A: 'Ace' };
// maps: one letter per level, never the same twice in a row. hours: clock at the first and last level of the chapter.
export const CHAPTERS = [
  { name: 'First Wings', maps: 'bjcfhejbce', ace: 'CINDER', hours: [9, 16], intro: 'Welcome, Kestrel One. We will start gently, and you will see a lot of country.', levels: 'H First Flight|R Ring Run|H Two Up|B Stop the Hauler|G Guns Only|H Cloud Break|R Island Hop|W Meet Juno|B City Shield|A Cinder' },
  { name: 'Harbor Watch', maps: 'fjbchefjhb', ace: 'HALYARD', hours: [15, 18.2], intro: 'Vanta is testing every harbor on the map. Show them there are defenses.', levels: 'H Dock Patrol|B Low Tide|R Bridge Line|H Crosswind|T Quick Hands|G Iron Sights|W Shared Sky|S Hold the Harbor|B Heavy Cargo|A Halyard' },
  { name: 'Ridge Runners', maps: 'jcfhbchfeh', ace: 'TALON', hours: [7, 14], intro: 'They are using rock and ridge as cover. Go and take it away.', levels: 'H Stone Teeth|R Canyon Needle|T Snow Line|H Echo Valley|B Over the Pass|G Close Quarters|R High Road|S Thin Air|W Rope Team|A Talon' },
  { name: 'Night Shift', maps: 'befbchjfec', ace: 'NOCTURNE', hours: [19.4, 23.5], intro: 'Lights on, eyes open. They think we sleep.', levels: 'H Lights Out|B Blackout|H Moonrise|R Neon Circuit|G Muzzle Flash|S Graveyard Watch|T Before Midnight|W Two Lanterns|B Dark Freight|A Nocturne' },
  { name: 'Open Water', maps: 'jbfchjbefj', ace: 'RIPTIDE', hours: [8, 17], intro: 'The fight has moved out to sea. Remember, the water hides you.', levels: 'H Blue Horizon|R Wave Skimmer|H Salt Spray|T Fast Current|B Coast Road|G Broadside|S Undertow|R Long Swell|W Convoy|A Riptide' },
  { name: 'Iron Rain', maps: 'ehjfcbfhce', ace: 'ANVIL', hours: [10, 18.4], intro: 'Bombers, Kestrel. More than we have ever seen, and in every sky.', levels: 'B First Drops|H Clear the Escort|B Steady Rain|T Storm Front|R Thunder Road|B Cloudburst|G Hail|S Downpour|B Flood Line|A Anvil' },
  { name: 'Ghost Squadron', maps: 'hefjcbfhef', ace: 'WRAITH', hours: [17.6, 21.5], intro: 'These pilots do not answer the radio, and they do not miss often.', levels: 'H Faint Signal|S Whispers|G Cold Trail|R Phantom Mile|H Four Shadows|W Not Alone|T Vanishing Point|B Silent Freight|H Haunted Sky|A Wraith' },
  { name: 'Red Dawn', maps: 'bcjhfejbhc', ace: 'CRIMSON', hours: [5.4, 9], intro: 'They attack at first light. So do we.', levels: 'T Wake-Up Call|H Red Sky|B Sunrise Raid|R Morning Dash|S Long Morning|G Burning Barrels|H Six O\'Clock High|W Side by Side|B No Warning|A Crimson' },
  { name: 'The Siege', maps: 'hfecjbfjch', ace: 'WARDEN', hours: [12, 21], intro: 'Every town is surrounded. You are the way out.', levels: 'B The Gates|S Hold Fast|H Break the Ring|T Narrow Window|W Lifeline|B Hammer Blow|G Last Rounds|R Smuggler\'s Run|S Stand Your Ground|A Warden' },
  { name: 'Last Light', maps: 'fcejhfjehb', ace: 'SERAPH', hours: [16.6, 18.6], intro: 'This is everything they have left. It is a lot.', levels: 'H The Final Push|R Needle\'s Eye|B Everything Falls|G Empty Rails|T Against the Sun|S One More Minute|W Old Friends|H No Way Back|B The Last Raid|A Seraph' },
];
export const COUNT = 100, SPAN = 10;
const LETTER = { b: 'bay', j: 'jade', h: 'highlands', e: 'ember', f: 'frost', c: 'canyon' }, WHERE = CHAPTERS.map((c) => c.maps).join('');
// Coming back to a map means another area of it, another direction to fly in from, and other weather.
const FROM = [0.08, -0.95, 0.85, -0.42, 0.50, -1.25, 1.20, -0.15, 0.32, -0.72], SKY = [0, -0.10, 0.05, 0.02, -0.16, 0.07, -0.04];
export function where(n) { const k = WHERE[n - 1]; let v = 0; for (let i = 0; i < n - 1; i++) if (WHERE[i] === k) v++; const t = FROM[(v * 3 + n) % FROM.length]; return { map: areaKey(LETTER[k], v), start: [Math.sin(t) * 5200, -700 + Math.cos(t) * 5200, -t * 57.3, 520 + (n * 137) % 420], cover: SKY[(n * 3 + v) % SKY.length] }; }
export const clock = (s) => { s = Math.max(0, Math.ceil(s)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };

/** A wave of `k` fighters; darts (quick) and hammers (tough) join as levels rise. */
const wing = (k, n) => { const dart = n > 14 ? Math.round(k * 0.34) : 0, ham = n > 34 ? Math.floor(k * 0.3) : 0; return [['bandit', k - dart - ham], ['dart', dart], ['hammer', ham]].filter((e) => e[1] > 0); };
const split = (total, cap, n) => { const w = Math.ceil(total / cap), out = []; for (let i = 0, left = total; i < w; i++) { const k = Math.floor(total / w) + (i >= w - total % w ? 1 : 0); out.push(wing(k, n)); left -= k; } return out; };
const size = (w) => w.reduce((a, l) => a + l.reduce((b, e) => b + e[1], 0), 0);

export function level(n) {
  n = clamp(Math.round(n) || 1, 1, COUNT); const c = (n - 1) / SPAN | 0, i = (n - 1) % SPAN, C = CHAPTERS[c], s = (n - 1) / (COUNT - 1), row = C.levels.split('|')[i], kind = row[0];
  const L = { n, c, i, s, kind, name: row.slice(2), chapter: C.name, ...where(n), hour: lerp(C.hours[0], C.hours[1], i / 9), waves: null, time: 0, keep: 0, ace: C.ace };
  const many = Math.round(lerp(1, 13, Math.pow(s, 0.8)) + (n > 2 ? 0.6 : 0)), cap = Math.round(lerp(2, 6, s));
  if (kind === 'H') { L.waves = split(many, cap, n); L.goal = many > 1 ? `Shoot down all ${many} fighters` : 'Shoot down the fighter'; }
  if (kind === 'G') { const k = Math.max(1, Math.round(many * 0.6)); L.waves = split(k, Math.max(2, cap - 1), n); L.goal = `No missiles: shoot down ${k} with the gun`; }
  if (kind === 'T') { const k = Math.max(2, Math.round(many * 0.7)); L.waves = split(k, cap, n); L.time = Math.round((50 + k * lerp(34, 24, s)) / 5) * 5; L.goal = `Shoot down ${k} in ${clock(L.time)}`; }
  if (kind === 'B') { const w = n < 15 ? 1 : 2, b = Math.min(3, 1 + (s * 3.4 | 0)); L.keep = Math.round(lerp(40, 60, s) / 20) * 20; L.waves = Array.from({ length: w }, (_, j) => [['bomber', Math.max(1, b - (j ? 0 : w > 1 ? 1 : 0))], ...(n > 5 ? wing(Math.round(lerp(1, 2.4, s)), n) : [])]); L.goal = `Stop the bombers, keep the city above ${L.keep}%`; }
  if (kind === 'S') { L.time = Math.round(lerp(60, 150, s) / 10) * 10; L.foes = Math.round(lerp(2, 4, s)); L.goal = `Stay alive for ${clock(L.time)}`; L.kills = Math.round(lerp(2, 7, s)); }
  if (kind === 'W') { L.waves = split(Math.max(2, many), cap, n); L.goal = 'Keep Juno alive and clear the sky'; }
  if (kind === 'A') { L.waves = [...(n > 25 ? [wing(Math.round(lerp(1, 4, s)), n)] : []), [['ace', 1], ...(n > 15 ? wing(Math.round(lerp(1, 4, s)), n) : [])]]; L.goal = `Defeat the ace, ${C.ace[0] + C.ace.slice(1).toLowerCase()}`; }
  if (kind === 'R') { L.rings = Math.round(lerp(6, 15, s)); L.chase = n > 30 ? Math.round(lerp(1, 2, s)) : 0; L.goal = `Fly through ${L.rings} rings before time runs out`; }
  if (L.waves) { L.total = size(L.waves); L.par = L.time ? Math.round(L.time * 0.7 / 5) * 5 : Math.round((35 + L.waves.length * 18 + L.total * 20 + (kind === 'A' ? 35 : 0) + (kind === 'B' ? 20 : 0) + (kind === 'G' ? L.total * 8 : 0)) * 0.68 / 5) * 5; }
  // three stars: clear it, clear it well, clear it fast
  L.stars = ['Clear the level', kind === 'B' ? 'No bombs on the city' : kind === 'W' ? 'Juno above half health' : kind === 'R' ? 'Finish with 12% of the time left' : 'Finish with airframe 60 or more', kind === 'S' ? `Shoot down ${L.kills}` : kind === 'R' ? 'Finish with 22% of the time left' : `Finish in ${clock(L.par)}`];
  // how good the enemy is
  L.tune = { dmg: lerp(0.5, 1.05, s), aim: lerp(1.8, 0.8, s), msl: n < 3 ? 99 : lerp(2, 0.8, s), cap: n < 12 ? 1 : n < 85 ? 2 : 3 };
  const t = (type, hp, o = {}) => ({ ...TYPES[type], hp: TYPES[type].hp * hp, pitch: TYPES[type].pitch * lerp(0.82, 1.2, s), ...o }), hp = lerp(0.75, 1.5, s);
  L.stats = { bandit: t('bandit', hp), dart: t('dart', hp), hammer: t('hammer', hp), bomber: { ...TYPES.bomber, hp: TYPES.bomber.hp * lerp(0.7, 1, s) }, ace: t('ace', lerp(0.7, 1.5, s), { name: C.ace, pitch: TYPES.ace.pitch * lerp(0.78, 1.1, s) }), wing: { ...TYPES.wing, hp: 260 } };
  return L;
}

/** One-off flights for the Maps area, built from the same rules as the levels. */
export function arena(kind, id, map) {
  const race = kind === 'race', L = level(race ? 27 : 33); Object.assign(L, { n: 0, custom: kind, map: id, start: map.start, chapter: '', cover: 0, ace: 'VANTA ACE', name: race ? 'Ring Race' : 'Dogfight', seed: 1000 + map.id + map.area * 10, par: 0 });
  if (race) { L.rings = 10; L.chase = 0; L.goal = 'Fly through 10 rings as fast as you can'; } else { L.waves = [[['bandit', 2]], [['bandit', 2], ['dart', 1]], [['bandit', 1], ['dart', 1], ['ace', 1]]]; L.total = 8; L.goal = 'Three waves, then an ace'; L.stats.ace.name = 'VANTA ACE'; } return L;
}

/** Rings for a race: the same course every time, always clear of the ground and the towers. */
export function course(L, height, town = 1850) {
  let seed = (L.seed || L.n) * 7919 + 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [x, z, deg, y0] = L.start, R = lerp(125, 72, L.s), gap = lerp(1500, 1150, L.s), bend = lerp(0.42, 0.95, L.s), clear = lerp(300, 130, L.s); let a = deg / 57.3, side = rnd() < 0.5 ? 1 : -1; const at = V(x, y0, z), pts = [at.clone()];
  for (let i = 0; i < L.rings; i++) {
    if (rnd() < 0.6) side = -side; const home = Math.atan2(-at.x, at.z), out = Math.hypot(at.x, at.z), r1 = rnd(), r2 = rnd(); let best = null; // home: compass bearing back to the middle
    for (const [s, m] of [[side, 0.45 + 0.55 * r1], [side, 0.3 + 0.3 * r2], [-side, 0.35 + 0.4 * r2], [-side, 0.8], [side, 1]]) { // of a few ways on, take the one with the lowest ground across a wide corridor
      let b = a + s * bend * m; if (out > 5500) b += clamp(Math.atan2(Math.sin(home - b), Math.cos(home - b)), -bend, bend); const q = at.clone().add(V(Math.sin(b) * gap, 0, -Math.cos(b) * gap)), nx = Math.cos(b), nz = Math.sin(b); let h = 0;
      for (let k = 0; k <= 12; k++) for (const w of [-260, -130, 0, 130, 260]) { const X = lerp(at.x, q.x, k / 10) + nx * w, Z = lerp(at.z, q.z, k / 10) + nz * w; h = Math.max(h, height(X, Z) + clear * (w ? 0.75 : 1), Math.hypot(X, Z + 700) < town + 450 ? 520 : 0); }
      const cost = h + (best ? 45 : 0); if (!best || cost < best.cost) best = { q, h, b, s, cost };
    }
    const { q, h } = best; a = best.b; side = best.s;
    q.y = h + R + rnd() * lerp(120, 320, L.s); at.copy(q); pts.push(q);
  }
  for (let i = pts.length - 1; i > 0; i--) pts[i - 1].y = Math.max(pts[i - 1].y, pts[i].y - gap * 0.38); for (let i = 1; i < pts.length; i++) pts[i].y = Math.max(pts[i].y, pts[i - 1].y - gap * 0.38); // no walls to climb
  let len = 0; for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
  const rings = pts.slice(1).map((p, i) => ({ p, n: V().subVectors(pts[Math.min(i + 2, pts.length - 1)], pts[i]).normalize(), r: R, dead: false, t: { name: `RING ${i + 1}` } }));
  return { from: pts[0], rings, time: Math.round((len / lerp(230, 320, L.s) + 12) / 5) * 5 };
}

// ---------- rules while flying a level (G is the Game) ----------
const OW = 'OVERWATCH', JU = 'JUNO';
const BRIEF = { H: 'Fighters ahead. Clear them out.', R: 'Follow the rings, and do not be late.', B: 'Bombers are heading for downtown. Stop them before they release.', G: 'Your rails are empty today. Get close and use the gun.', T: 'No time to waste. Hit them fast.', S: 'You are outnumbered. You only have to last.', W: 'Juno is with you. Bring us both jets home.', A: 'This one is different. Be careful.' };

export function startLevel(G, L, from) {
  const n = L.n || 33; G.level = L; const p = G.player, [x, z, deg, y] = L.start; G.tune = L.tune; L.tune.dmg *= Math.max(0.5, 1 - 0.12 * (G.ease || 0)); /* a player stuck on a level gets softer hits */ G.stats = L.stats; G.face = deg / 57.3; G.clock = from?.clock || 0; G.wave = from?.wave || 0; G.gate = null; G.gateI = from?.gate || 0; G.juno = null; G.noMsl = L.kind === 'G'; if (G.noMsl) { G.msl = 0; p.model.stores.forEach((s) => { s.visible = false; }); }
  p.place(V(x, G.clearance(x, z, deg, y), z), V(Math.sin(G.face), 0.02, -Math.cos(G.face)).normalize());
  if (L.kind === 'R') { const C = G.course = course(L, (a, b) => G.terrain.height(a, b), G.cityObj.R); L.time = C.time; G.gateI = Math.min(G.gateI, C.rings.length - 1); const a = G.gateI ? C.rings[G.gateI - 1].p : C.from, g = G.gate = C.rings[G.gateI]; p.place(a.clone(), V().subVectors(g.p, a).normalize()); } else G.course = null;
  if (L.kind === 'W') { const w = G.wing = G.juno = G.get('wing'); if (from?.juno) w.hp = Math.max(80, from.juno); w.speed = 260; w.place(p.p.clone().addScaledVector(p.right, 60).addScaledVector(p.fwd, -40).add(V(0, 25, 0)), p.fwd.clone()); G.crafts.push(w); }
  for (const [type] of [...(L.waves || []).flat(), ...(L.foes || L.chase ? wing(6, n) : [])]) if (!G.pool[type].length) G.stow(G.get(type)); // paint new enemy types now, not mid-fight
  G.title = L.name; G.sub2 = L.goal; G.titleT = 6; G.delay = 4; G.waveOn = false; G.saveAt = G.clock + 30;
  if (L.i === 0 && !from && !L.custom) G.say(OW, CHAPTERS[L.c].intro); G.say(L.kind === 'W' ? JU : OW, L.kind === 'W' ? 'Juno on your wing. Watch my back and I will watch yours.' : BRIEF[L.kind]);
}

export function tickLevel(G, dt) {
  const L = G.level, p = G.player, foes = G.crafts.filter((c) => c.team === 1); G.clock += dt; const left = L.time - G.clock;
  if (L.kind === 'W' && G.junoLost) return G.finish(false, 'Juno is down', 'Your wingman had to eject. Stay closer and draw the fighters away.');
  if (L.keep && G.city < L.keep) return G.finish(false, 'The city was hit too hard', 'Go for the bombers first. The fighters can wait.');
  if (L.kind === 'R') {
    const g = G.gate; if (g) { const s0 = G.gatePrev, s1 = V().subVectors(p.p, g.p).dot(g.n); if (s0 !== undefined && s0 * s1 <= 0 && Math.abs(s1) < 80 && p.p.distanceTo(g.p) < g.r + Math.abs(s1) + 8) { g.dead = true; G.gateI++; G.score += 100; G.audio.ring(G.gateI); G.gate = G.course.rings[G.gateI] || null; G.gatePrev = undefined; if (!G.gate) return win(G, L); G.checkpoint?.(); } else G.gatePrev = s1; }
    if (left <= 0) return G.finish(false, 'Out of time', 'Hold Boost on the straights and ease off before the turns.');
    if (L.chase && !G.waveOn && G.clock > 6) G.spawn(wing(L.chase, L.n)); return;
  }
  if (L.kind === 'S') {
    if (left <= 0) return win(G, L); if (G.clock > G.saveAt) { G.saveAt += 30; G.checkpoint?.(); }
    if ((G.delay -= dt) <= 0 && foes.length < L.foes) { const k = Math.min(L.foes - foes.length, Math.max(1, Math.ceil(L.foes / 2))); G.spawn(wing(k, L.n)); G.delay = 9; } return;
  }
  if (L.time && left <= 0) return G.finish(false, 'Out of time', 'Lock missiles early and move straight on to the next one.');
  if (!G.waveOn) { if ((G.delay -= dt) <= 0) G.spawn(L.waves[G.wave]); return; }
  if (foes.length) return;
  if (G.wave + 1 >= L.waves.length) return win(G, L);
  G.wave++; G.waveOn = false; G.delay = 4; G.flares = Math.min(24, G.flares + 8); p.hp = Math.min(100, p.hp + 30); if (G.juno) G.juno.hp = Math.min(G.juno.t.hp, G.juno.hp + 60); G.title = `Wave ${G.wave + 1} of ${L.waves.length}`; G.sub2 = ''; G.titleT = 3; G.checkpoint?.();
}

function win(G, L) {
  const p = G.player, left = L.time - G.clock, two = L.kind === 'B' ? G.city >= 100 : L.kind === 'W' ? G.juno.hp >= G.juno.t.hp / 2 : L.kind === 'R' ? left >= L.time * 0.12 : p.hp >= 60, three = L.kind === 'S' ? G.kills >= L.kills : L.kind === 'R' ? left >= L.time * 0.22 : G.clock <= L.par;
  const got = [true, two, three]; G.stars = got; G.score += 500 * got.filter(Boolean).length; if (L.kind === 'A') G.say(OW, 'Ace down. That will be heard all the way up the coast.'); else G.say(OW, 'Level clear, Kestrel One. Good flying.');
  const end = L.custom ? (L.custom === 'race' ? ['Race finished', `All 10 rings in ${clock(G.clock)}.`] : ['Sky cleared', 'Every wave is down, and so is their ace.']) : L.n === COUNT ? ['All 100 levels cleared', 'The bay is quiet. There is nobody left who wants to fight you.'] : L.kind === 'A' ? [`${L.chapter} complete`, `${L.ace[0] + L.ace.slice(1).toLowerCase()} is out of the fight. The next chapter is open.`] : ['Level clear', L.name + ' is done.'];
  G.finish(true, ...end);
}
/** What the corner of the screen should say about the goal. */
export function progress(G) {
  const L = G.level, left = L.time - G.clock; if (L.kind === 'R') return [`RING ${Math.min(G.gateI + 1, L.rings)}/${L.rings}   ${clock(left)}`, left < 15]; if (L.time) return [`TIME ${clock(left)}`, left < 15 && L.kind !== 'S'];
  if (L.keep) return [`CITY ${G.city}%   KEEP ${L.keep}%`, G.city - 20 < L.keep]; if (G.juno) return [`JUNO ${Math.max(0, Math.ceil(G.juno.hp / G.juno.t.hp * 100))}%`, G.juno.hp < G.juno.t.hp * 0.35]; return [`WAVE ${G.wave + 1}/${L.waves.length}`, false];
}
