import * as THREE from 'three';
import { Craft, TYPES } from './craft.js';
import { P } from '../fx/particles.js';
import { TINT } from '../fx/debris.js';
import { missileMesh } from '../aircraft/model.js';
import { STORY, ending } from './story.js';
import { startLevel, tickLevel, clock, level, arena } from './levels.js';
import { CITY } from '../core/glsl.js';
import { clamp, lerp, smooth, shared } from '../core/gfx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a, b) => a + Math.random() * (b - a);
const t1 = V(), t2 = V(), t3 = V(), Y = V(0, 1, 0), qa = new THREE.Quaternion(), DOWNTOWN = V(60, 0, 80); // follows the town of the current map
export const MAX_MSL = 6, AIR = 5; // seconds of air per sea dive
const EVEN = { dmg: 1, aim: 1, msl: 1, cap: 2 }; // enemy skill outside the levels
const DEEP = -14; // sea floor must be at least this low to dive

export class Game {
  constructor(world, id, map) {
    Object.assign(this, world); this.prefs = { steer: 1, invert: false, shake: 1, buzz: false }; this.setMap(id, map); this.crafts = []; this.bullets = []; this.missiles = []; this.pool = { bandit: [], dart: [], hammer: [], ace: [], bomber: [], wing: [] };
    this.player = new Craft('player', this, true); this.cmd = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, ab: 0, brake: 0 };
    this.aim = V(0, 0, -1); this.camDir = V(0, 0, -1); this.camUp = V(0, 1, 0); this.view = 0; this.shake = 0; this.mode = 'menu'; this.time = 0; this.radio = []; this.reset(); this.toMenu();
  }

  /** Settle into a map: its id, where flights begin, and where its town is. */
  setMap(id, map) { this.map = id; this.place = map; DOWNTOWN.set(this.cityObj.down.x, 0, this.cityObj.down.z); }
  /** A height at (x, z) that also clears the first few kilometres ahead. */
  clearance(x, z, deg, y) { const a = deg / 57.3; for (let d = 0; d <= 3200; d += 160) for (const s of [-1, 0, 1]) y = Math.max(y, this.terrain.height(x + Math.sin(a) * d + Math.cos(a) * s * 120, z - Math.cos(a) * d + Math.sin(a) * s * 120) + 220 - d * 0.03); return y; }

  // ---------- flow ----------
  reset() {
    this.audio.under(false);
    this.crafts.forEach((c) => this.stow(c)); this.crafts = [this.player]; this.bullets.length = 0; this.missiles.forEach((m) => this.scene.remove(m.mesh)); this.missiles.length = 0; this.player.reset();
    Object.assign(this, { heat: 0, over: false, msl: MAX_MSL, reload: 0, flares: 24, lockT: 0, target: null, gunT: 0, score: 0, kills: 0, city: 100, wave: 0, node: null, choice: null, queue: [], waveOn: false, delay: 0, state: 'fly', hurt: 0, hitT: 0, killT: 0, endT: 0, result: null, trackers: 0, bounds: 0, lines: [], wing: null, supersonic: false, shots: 0, hits: 0, sub: null, air: AIR, unseen: 0, grace: 0, wetCam: 0, drip: 0, dives: 0, lastSeen: null, level: null, tune: EVEN, stats: null, face: 0, clock: 0, gate: null, gatePrev: undefined, course: null, juno: null, junoLost: false, noMsl: false, stars: null, sub2: '' });
    this.debris.clear(); this.cityObj.reset(); this.blastI = 0; this.ff = 0; shared.uBlast.value.forEach((b) => { b.w = 0; }); this.later = []; this.fires = []; this.radio.length = 0; this.player.model.stores.forEach((s) => { s.visible = true; });
  }
  toMenu() { this.mode = 'menu'; this.reset(); this.player.speed = 230; this.player.place(V(-1500, this.clearance(-1500, 3100, 23, 330), 3100), V(0.42, 0.03, -1).normalize()); this.wp = 0; }
  /** Start flying. `from` is a saved checkpoint of the same mode, or { level } for a fresh level. */
  begin(mode, from = null) {
    this.reset(); this.mode = mode; this.player.speed = 250; { const [x, z, deg, y] = this.place.start, a = deg / 57.3; this.player.place(V(x, this.clearance(x, z, deg, y), z), V(Math.sin(a), 0.02, -Math.cos(a)).normalize()); } this.aim.copy(this.player.fwd); this.camDir.copy(this.aim); this.camUp.copy(Y); this.view = 0;
    const back = from && from.score !== undefined ? from : null; if (back) { for (const k of ['score', 'kills', 'city', 'shots', 'hits', 'flares']) if (Number.isFinite(back[k])) this[k] = back[k]; if (Number.isFinite(back.hp)) this.player.hp = clamp(back.hp, 50, 100); }
    if (mode === 'level') { startLevel(this, from?.arena ? arena(from.arena, this.map, this.place) : level(from?.level || 1), back); this.aim.copy(this.player.fwd); this.camDir.copy(this.aim); if (!back) this.checkpoint(); return; }
    if (back?.p && mode === 'free') { this.player.place(V(...back.p), V(...back.d).normalize()); this.aim.copy(this.player.fwd); this.camDir.copy(this.aim); }
    if (mode === 'mission') this.enter(STORY[back?.node] ? back.node : 'start'); else if (mode === 'endless') { this.say('OVERWATCH', 'Weapons free, Kestrel One. They will keep coming until you stop them.'); if (back) this.wave = Math.max(0, back.wave - 1); this.nextWave(); } else this.say('OVERWATCH', 'The airspace is clear. Enjoy the view, Kestrel One.');
  }
  /** Everything needed to carry on from this moment's stage. Fighters in the air are not kept: the stage starts again. */
  snapshot() { const p = this.player, r = Math.round, s = { mode: this.mode, map: this.map, score: this.score, kills: this.kills, city: this.city, shots: this.shots, hits: this.hits, flares: this.flares, hp: r(p.hp) }; if (this.mode === 'level') Object.assign(s, { level: this.level.n, wave: this.wave, gate: this.gateI, clock: r(this.clock), juno: this.juno ? r(this.juno.hp) : 0 }); else if (this.mode === 'endless') s.wave = this.wave; else if (this.mode === 'mission') s.node = this.nodeId; else Object.assign(s, { p: [r(p.p.x), r(Math.max(p.p.y, this.terrain.height(p.p.x, p.p.z), 0) + 60), r(p.p.z)], d: [p.fwd.x, 0.05, p.fwd.z] }); return s; }
  checkpoint() { if (!this.result && !this.player.dead && this.mode !== 'menu' && !this.level?.custom) this.onSave?.(this.snapshot()); }
  enter(id) {
    const n = STORY[id]; this.node = n; this.nodeId = id; this.waveOn = false; this.delay = 5; this.title = n.title; this.titleT = 5; n.lines?.forEach((l) => this.say(...l)); if (n.set) Object.assign(this, n.set);
    if (n.heal) { this.player.hp = 100; this.msl = MAX_MSL; }
    if (n.wing && !this.wing) { const w = this.wing = this.get('wing'); w.speed = 260; w.place(t1.copy(this.player.p).addScaledVector(this.player.right, 60).addScaledVector(this.player.fwd, -40).add(t2.set(0, 25, 0)).clone(), this.player.fwd.clone()); this.crafts.push(w); }
    if (n.noWing && this.wing) { this.stow(this.wing); this.crafts = this.crafts.filter((c) => c !== this.wing); this.wing = null; }
    this.checkpoint();
  }
  nextWave() { this.wave++; const w = this.wave; this.node = { spawn: [['bandit', Math.min(7, 1 + w)], ...(w % 2 === 0 ? [['bomber', Math.min(4, w / 2)]] : []), ...(w % 4 === 0 ? [['ace', 1]] : [])] }; this.title = 'Wave ' + w; this.titleT = 4; this.waveOn = false; this.delay = 4; this.checkpoint(); }
  choose(i) { const c = this.choice; if (!c || !c.options[i]) return; this.audio.pick(); this.choice = null; this.say('KESTREL', c.options[i][0] + '.'); this.enter(c.options[i][1]); }
  say(who, text) { this.queue.push({ who, text }); }
  get(type) { const c = this.pool[type].pop() || new Craft(type, this); c.t = this.stats?.[type] || TYPES[type]; c.reset(); return c; }
  stow(c) { if (c === this.player) return; c.hide(); this.pool[c.type]?.push(c); }
  spawn(list) {
    this.audio.contact();
    const a0 = rand(-0.5, 0.5) + this.face; let k = 0;
    for (const [type, n] of list) for (let i = 0; i < n; i++) {
      const c = this.get(type); let p, d;
      if (type === 'bomber') { p = V(-9000 - i * 420, 0, -1500 + (i % 2 ? 1 : -1) * i * 130); p.y = Math.max(980 + i * 90, this.terrain.height(p.x, p.z) + 500); d = t1.copy(DOWNTOWN).setY(900).sub(p).normalize().clone(); c.speed = 178; }
      else { const j = k++, a = a0 + (j - n / 2) * 0.12, R = this.level ? 5200 : 6200; p = V(clamp(this.player.p.x * 0.4 + Math.sin(a) * R, -13000, 13000), 0, clamp(this.player.p.z - Math.cos(a) * R, -13000, 13000)); p.y = Math.max(this.terrain.height(p.x, p.z) + 700, (this.level ? 1100 + this.level.s * 600 : 1700) + j * 120); d = t1.copy(this.player.p).sub(p).normalize().clone(); }
      c.place(p, d); this.crafts.push(c);
    }
    this.waveOn = true;
  }

  // ---------- per-frame ----------
  update(dt, input) {
    this.time += dt; if (this.later.length) { const due = this.later.filter((e) => e[0] <= this.time); this.later = this.later.filter((e) => e[0] > this.time); due.forEach((e) => e[1]()); } const p = this.player; this.titleT -= dt; this.hurt = Math.max(0, this.hurt - dt * 1.4); this.hitT -= dt; this.killT -= dt; this.shake = Math.max(0, this.shake - dt * 1.6);
    this.radioT = (this.radioT || 0) - dt; if (this.radioT <= 0) { this.radio.shift(); if (this.queue.length) { const m = this.queue.shift(); this.radio[0] = m; this.radioT = 1.8 + m.text.length * 0.052; this.audio.radio(); } }
    if (this.mode === 'menu') this.autopilot(dt); else { this.fly(dt, input); this.weapons(dt, input); this.director(dt, input); }
    for (const c of this.crafts) if (c !== p) this.think(c, dt);
    this.projectiles(dt); this.damageFx(dt); this.collide(); this.world(dt);
    for (const c of this.crafts) if (!c.dead || c.dying) c.visuals(dt, this.time, this.camera.position);
    this.crafts = this.crafts.filter((c) => { if (c.gone && c !== p) { this.stow(c); c.gone = false; return false; } return true; });
    this.cam(dt, input); this.tracers.set(this.bullets);
    const w = this.missiles.some((m) => m.target === p) ? 3 : this.lockT >= 1 ? 2 : this.lockT > 0 ? 1 : 0; this.warn = w; this.audio.update(p, w, this.time, this.mode !== 'menu' && !p.dead, this.around());
    if (p.mach > 1 && !this.supersonic) { this.supersonic = true; this.audio.sonic(); this.shake = Math.max(this.shake, 0.5); } else if (p.mach < 0.95) this.supersonic = false;
  }

  autopilot(dt) {
    const p = this.player, W = [[900, 210, 900], [2660, 120, -520], [5200, 500, -3800], [2600, 1500, -6400], [-3200, 1500, -6200], [-5600, 700, -1500], [-3200, 260, 2600]];
    t1.fromArray(W[this.wp % W.length]).sub(p.p); if (t1.length() < 650) this.wp++; const d = this.avoid(p, t1.normalize(), 160); p.steer(d, this.cmd, 2.6); this.cmd.pitch *= 0.55; this.cmd.throttle = 0.55; this.cmd.ab = p.p.y < 500 && Math.sin(this.time * 0.3) > 0.4; this.cmd.brake = 0; p.step(dt, this.cmd);
  }

  fly(dt, input) {
    const p = this.player, c = this.cmd; if (p.dead) return; const pad = input.pad(); this.padState = pad;
    const kp = input.axis(['ArrowUp'], ['ArrowDown']), kr = input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']), ky = input.axis(['KeyQ'], ['KeyE']); p.throttle = clamp(p.throttle + input.axis(['KeyS'], ['KeyW']) * dt * 0.7, 0, 1); c.throttle = p.throttle;
    c.ab = input.k.has('ShiftLeft') || input.k.has('ShiftRight') || pad?.ab ? 1 : 0; c.brake = input.k.has('ControlLeft') || input.k.has('KeyB') || pad?.brake ? 1 : 0; if (c.ab) c.brake = 0;
    // mouse moves an aim point on the sky; the flight computer chases it
    const cr = t1.crossVectors(this.camDir, this.camUp).normalize(), sens = 0.00165 * this.prefs.steer, flip = this.prefs.invert ? -1 : 1; let mx = input.dx * sens, my = input.dy * sens * flip;
    if (!input.locked && input.seen) { const f = (v) => Math.sign(v) * smooth(0.06, 0.8, Math.abs(v)); mx = f(input.mx) * 1.25 * dt * this.prefs.steer; my = f(input.my) * 1.05 * dt * this.prefs.steer * flip; }
    this.aim.applyQuaternion(qa.setFromAxisAngle(this.camUp, -mx)).applyQuaternion(qa.setFromAxisAngle(cr, -my)); this.aim.y = clamp(this.aim.y, -0.985, 0.985); this.aim.normalize();
    if (this.sub) { this.swim(dt, input, kr + (pad?.x || 0)); return; }
    this.air = Math.min(AIR, this.air + dt * 0.5); this.unseen = Math.max(0, this.unseen - dt); this.grace -= dt; this.wetCam -= dt; this.drip = Math.max(0, this.drip - dt / 1.3);
    const ang = this.aim.angleTo(p.fwd); if (ang > 1.25) this.aim.lerp(p.fwd, 1 - 1.25 / ang).normalize();
    p.steer(this.aim, c); const manual = kp || kr || ky || (pad && (pad.x || pad.y || pad.yaw));
    if (manual) { const px = pad ? pad.x : 0, py = pad ? pad.y * flip : 0; c.pitch = clamp(kp + py, -1, 1) || (kr || px ? 0 : c.pitch); c.roll = clamp(kr + px, -1, 1) || (kp || py ? 0 : c.roll); c.yaw = clamp(ky + (pad?.yaw || 0), -1, 1); if (!kr && !px && ky) c.roll = 0; this.aim.lerp(p.fwd, 1 - Math.exp(-7 * dt)).normalize(); this.manual = 0.35; }
    else if ((this.manual = (this.manual || 0) - dt) > 0) this.aim.lerp(p.fwd, 1 - Math.exp(-5 * dt)).normalize();
    // leaving the combat area bends the aim point home
    const far = Math.max(Math.abs(p.p.x), Math.abs(p.p.z)); this.bounds = far > 14000 || p.p.y > 9500 ? 1 : 0; if (this.bounds) { t2.set(0, 2500, 0).sub(p.p).normalize(); this.aim.lerp(t2, dt * 0.9).normalize(); }
    p.step(dt, c); if (p.g > 5) this.shake = Math.max(this.shake, (p.g - 5) * 0.03); if (c.ab) this.shake = Math.max(this.shake, 0.09);
  }

  // ---------- sea dive: the jet slips under the waves, hides, then leaps back out ----------
  get deep() { const p = this.player.p; return this.terrain.height(p.x, p.z) < DEEP; }
  dive() {
    const p = this.player; this.particles.splash(p.p, 110, 1.5); this.particles.spray(p.p, p.v, 120); this.audio.plunge(); this.audio.under(true); this.shake = Math.max(this.shake, 0.9); p.wet = true;
    this.sub = { t: 0, up: this.air < 1 || !this.deep, y: Math.min(p.p.y, 1), vy: Math.max(p.v.y * 0.5, -90) }; this.lastSeen = (this.lastSeen || V()).copy(p.p); this.lockT = 0;
    for (const m of this.missiles) if (m.target === p) { m.target = null; m.lost = true; }
    if (!this.dives++ && this.mode !== 'free' && !this.sub.up && !this.choice) this.say('OVERWATCH', 'Kestrel, you just vanished from their scopes. Come up behind them.');
  }
  swim(dt, input, turn) {
    const p = this.player, s = this.sub, a = this.aim; s.t += dt; if (!s.up) this.air = Math.max(0, this.air - dt);
    a.applyQuaternion(qa.setFromAxisAngle(Y, -turn * 0.9 * dt)); a.y = 0; if (a.lengthSq() < 1e-4) a.set(p.fwd.x, 0, p.fwd.z); a.normalize();
    let bed = -1e9; for (const d of [0, 180, 380]) bed = Math.max(bed, this.terrain.height(p.p.x + a.x * d, p.p.z + a.z * d));
    if (!s.up && (this.air <= 0 || bed > DEEP || (s.t > 0.4 && input.hit('ShiftLeft', 'ShiftRight')))) s.up = true;
    if (s.up) s.vy += (75 - s.vy) * Math.min(1, 3 * dt); else s.vy += ((Math.max(-22, bed + 6) - s.y) * 4 - s.vy * 3.4) * dt;
    const here = this.terrain.height(p.p.x, p.p.z); s.y = Math.max(s.y + s.vy * dt, here + 4); a.y = s.up ? 0.42 : clamp(s.vy / 130, -0.45, 0.3); a.normalize();
    qa.setFromRotationMatrix(new THREE.Matrix4().lookAt(t3.set(0, 0, 0), a, Y)); p.q.slerp(qa, 1 - Math.exp(-(s.up ? 4.5 : 3.2) * dt));
    const c = this.cmd; c.pitch = c.yaw = c.ab = c.brake = 0; c.roll = 0; c.throttle = p.throttle; p.speed += ((s.up ? 290 : 135) - p.speed) * (1 - Math.exp(-2.6 * dt)); p.step(dt, c); p.p.y = s.y;
    for (let i = 0; i < 7; i++) this.particles.emit(P.BUBBLE, p.p.x - p.fwd.x * rand(4, 9) + rand(-4, 4), p.p.y - p.fwd.y * 6 + rand(-1, 1), p.p.z - p.fwd.z * rand(4, 9) + rand(-4, 4), p.v.x * 0.35 + rand(-3, 3), rand(0, 4), p.v.z * 0.35 + rand(-3, 3), rand(0.8, 2), rand(0.04, 0.12), rand(0.12, 0.42));
    if (s.up && s.y > 6) { this.sub = null; p.wet = false; this.unseen = 2; this.grace = 1; // skim over a beach instead of crashing on it
      this.wetCam = 1; this.drip = 1; this.manual = 0; this.particles.splash(p.p, 90, 1.4); this.particles.spray(p.p, p.v, 150); this.audio.leap(); this.audio.under(false); this.shake = Math.max(this.shake, 0.6); }
  }

  weapons(dt, input) {
    const p = this.player; if (p.dead) return; const pad = this.padState;
    if (input.hit('Digit1', 'Numpad1')) this.choose(0); if (input.hit('Digit2', 'Numpad2')) this.choose(1);
    // targeting: best enemy near the nose, or cycle
    const foes = this.crafts.filter((c) => c.team === 1 && !c.dead); const score = (c) => { t1.copy(c.p).sub(p.p); const d = t1.length(); return p.fwd.angleTo(t1) * 2.2 + d / 5000; };
    if (input.hit('Tab', 'KeyT') || pad?.tgt) { foes.sort((a, b) => score(a) - score(b)); const i = foes.indexOf(this.target); this.target = foes[(i + 1) % foes.length] || null; this.lockT = 0; }
    if (!this.target || this.target.dead || !foes.includes(this.target)) { this.target = foes.sort((a, b) => score(a) - score(b))[0] || null; this.lockT = 0; }
    const T = this.target; this.lead = null;
    if (T) { t1.copy(T.p).sub(p.p); const d = t1.length(), a = p.fwd.angleTo(t1); this.lockT = a < 0.38 && d < 4200 ? Math.min(1, this.lockT + dt / 1.1) : Math.max(0, this.lockT - dt * 2.5); if (d < 2400) { const tt = d / (1350 + p.speed * 0.5); this.lead = (this._lead ||= V()).copy(T.p).addScaledVector(T.v, tt).addScaledVector(p.v, -tt * 0.5); } }
    const wet = !!this.sub, fire = !wet && (input.btn[0] || input.k.has('KeyF') || pad?.gun); this.firing = false;
    if (fire && !this.over) { this.firing = true; this.gunT -= dt; this.heat = Math.min(1, this.heat + dt * 0.2); if (this.heat >= 1) this.over = true; while (this.gunT <= 0) { this.gunT += 0.042; const o = t2.set(-0.62, 0.36, -6.4).applyQuaternion(p.q).add(p.p); const d = t3.copy(p.fwd); if (this.lead) { t1.copy(this.lead).sub(p.p).normalize(); if (t1.angleTo(p.fwd) < 0.045) d.copy(t1); } this.shoot(o, d, p, 0.0035, 6); this.audio.gun(); this.shake = Math.max(this.shake, 0.16); } }
    else { this.gunT = Math.max(0, this.gunT - dt); this.heat = Math.max(0, this.heat - dt * 0.34); if (this.heat < 0.25) this.over = false; }
    if ((input.hit('Space', 'Mouse2') || pad?.msl) && !wet && this.msl > 0) { this.launch(p, this.lockT >= 1 ? T : null); this.msl--; p.model.stores[this.msl].visible = false; if (this.reload <= 0) this.reload = 6; }
    if (this.msl < MAX_MSL && !this.noMsl && (this.reload -= dt) <= 0) { p.model.stores[this.msl].visible = true; this.msl++; this.reload = 6; }
    if ((input.hit('KeyX', 'KeyR') || pad?.flare) && !wet && this.flares >= 4) { this.flares -= 4; this.dropFlares(p); }
    if (input.hit('KeyC') || pad?.cam) this.view = (this.view + 1) % 3;
  }
  dropFlares(c) { this.audio.flare(); for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1; t1.copy(c.v).multiplyScalar(0.72).addScaledVector(c.right, s * rand(18, 55)).addScaledVector(c.up, rand(-25, -5)); this.particles.emit(P.FLARE, c.p.x, c.p.y, c.p.z, t1.x, t1.y, t1.z, rand(2, 3.2), 3.2, 2); } for (const m of this.missiles) if (m.target === c && m.p.distanceTo(c.p) < 1900 && Math.random() < 0.85) { m.target = null; m.lost = true; } }
  shoot(o, dir, owner, spread, dmg) { const v = dir.clone().add(t1.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spread)).normalize().multiplyScalar(1350).addScaledVector(owner.v, 0.5); this.bullets.push({ p: o.clone(), v, team: owner.team, owner, life: 1.9, dmg }); if (owner === this.player) this.shots++; else { const s = this.hear(o); this.audio.distantGun(s.d, s.pan); } }
  launch(c, target) {
    const mesh = missileMesh(); mesh.position.copy(c.p).addScaledVector(c.up, -1.6).addScaledVector(c.right, (this.msl % 2 ? 1 : -1) * (c === this.player ? 3.6 : 2)); mesh.quaternion.copy(c.q); this.scene.add(mesh); this.missiles.push({ mesh, p: mesh.position, q: mesh.quaternion, v: c.v.clone(), dir: c.fwd.clone(), speed: c.speed + 25, target, owner: c, team: c.team, life: 9, turn: c === this.player ? 2.3 : c.type === 'ace' ? 1.05 : 0.8, age: 0 });
    if (c === this.player) this.audio.missile(); else { const s = this.hear(c.p); this.audio.missile(Math.max(s.d, 1), s.pan); } if (target === this.player) this.say('OVERWATCH', 'Missile inbound. Flares, flares.');
  }

  // ---------- AI ----------
  avoid(c, dir, clear) {
    const look = c.speed * 3.2; let up = 0; for (const k of [0.35, 0.7, 1.1]) { t2.copy(c.p).addScaledVector(c.fwd, look * k); const h = Math.max(this.terrain.height(t2.x, t2.z), 0) + clear + (Math.hypot(t2.x - CITY.x, t2.z - CITY.z) < this.cityObj.R + 50 && this.mode !== 'menu' ? 320 : 0); up = Math.max(up, (h - t2.y) / (look * k)); }
    if (up > 0) dir.y = Math.max(dir.y, Math.min(0.95, up * 1.6 + 0.12)); return dir.normalize();
  }
  think(c, dt) {
    { const d = c.p.distanceTo(this.player.p); if (d < 170 && !c.close && !this.player.dead && this.mode !== 'menu' && c.v.distanceTo(this.player.v) > 120) { c.close = true; this.audio.whoosh(clamp(1.1 - d / 220, 0.25, 0.95), this.hear(c.p).pan, c.type === 'bomber' ? 0.7 : 1); } else if (d > 420) c.close = false; } // jets roar as they flash past
    if (c.dead) { if (c.dying > 0) { c.dying -= dt; const m = c._cmd; c.step(dt, m); if (c.dying <= 0) this.blow(c); } return; }
    const A = c.ai, cmd = c._cmd ||= { pitch: 0, roll: 0, yaw: 0, throttle: 0.8, ab: 0, brake: 0 }, foe = this.pick(c); A.t -= dt; A.gun -= dt; A.msl -= dt; const dir = (c._dir ||= V());
    if (c.type === 'bomber') {
      dir.copy(DOWNTOWN).setY(820).sub(c.p); const d = Math.hypot(dir.x, dir.z); if (d < 700 && !c.released) { c.released = true; this.bomb(c); } if (c.released) { dir.set(0.3, 0.15, 1); if (d > 5200) c.gone = true; } this.avoid(c, dir.normalize(), 260); c.steer(dir, cmd, 1.5); cmd.throttle = 1;
      if (foe && A.gun <= 0 && foe.p.distanceTo(c.p) < 850) { A.gun = 0.28; t1.copy(foe.p).addScaledVector(foe.v, foe.p.distanceTo(c.p) / 1400).sub(c.p).normalize(); this.shoot(c.p, t1.clone(), c, 0.035 * this.tune.aim, 2 * this.tune.dmg); } c.step(dt, cmd); return;
    }
    cmd.throttle = 0.85; cmd.ab = 0; cmd.brake = 0;
    if (!foe && c.team === 1) { // lost sight of the player: circle over the last place it was seen
      const L = this.lastSeen || this.player.p; A.orbit = (A.orbit ?? rand(0, 6.28)) + dt * 0.22; dir.set(L.x + Math.cos(A.orbit) * 1300, 520, L.z + Math.sin(A.orbit) * 1300).sub(c.p).normalize(); this.avoid(c, dir, 200); c.steer(dir, cmd, 2.6); c.step(dt, cmd); return;
    }
    if (!foe) { t1.copy(this.player.p).addScaledVector(this.player.right, 45).addScaledVector(this.player.fwd, -30); dir.copy(t1).sub(c.p); const d = dir.length(); if (d < 250) { dir.lerp(t2.copy(this.player.fwd).multiplyScalar(400), 0.7); cmd.throttle = this.player.throttle * (d < 60 ? 0.9 : 1.1); } else cmd.ab = d > 900 ? 1 : 0; this.avoid(c, dir.normalize(), 120); c.steer(dir, cmd, 3); c.step(dt, cmd); return; }
    dir.copy(foe.p).sub(c.p); const dist = dir.length(); dir.normalize(); const off = c.fwd.angleTo(dir), chased = foe.fwd.dot(t2.copy(dir).negate()) > 0.93 && dist < 1500 && off > 1.6;
    if (A.state === 'attack') { if (dist < 320 || (off > 2.2 && dist < 900)) { A.state = 'extend'; A.t = rand(2.5, 4.5); A.jink.set(rand(-1, 1), rand(-0.1, 0.45), rand(-1, 1)).addScaledVector(c.fwd, 1.6).normalize(); } else if (chased && A.t < 0) { A.state = 'evade'; A.t = rand(2.5, 5); } }
    else if (A.t <= 0) { A.state = 'attack'; A.t = rand(3, 7); }
    if (A.state === 'evade') { A.jt = (A.jt || 0) - dt; if (A.jt <= 0) { A.jt = rand(0.9, 1.9); A.jink.copy(c.fwd).addScaledVector(c.right, rand(-1, 1) * 1.3).addScaledVector(Y, rand(-0.5, 0.7)).normalize(); } dir.copy(A.jink); cmd.ab = 1; if (c.type === 'ace' && c.locked > 0 && A.flare <= 0) { A.flare = 7; this.dropFlares(c); } }
    else if (A.state === 'extend') { dir.copy(A.jink); cmd.ab = 1; }
    else { const tt = dist / 1500; dir.copy(foe.p).addScaledVector(foe.v, tt).addScaledVector(c.v, -tt * 0.5).sub(c.p).normalize(); cmd.ab = dist > 1700 ? 1 : 0; if (dist < 600 && c.speed > foe.speed + 20) cmd.brake = 1; }
    A.flare -= dt; if (c.p.y > 4600) dir.y = Math.min(dir.y, -0.1); if (Math.max(Math.abs(c.p.x), Math.abs(c.p.z)) > 14500) dir.set(-c.p.x, 1500, -c.p.z).normalize();
    this.avoid(c, dir, 150); c.steer(dir, cmd, 3.6); c.step(dt, cmd);
    if (foe.dead) return; const aim = c.fwd.angleTo(dir);
    if (A.state === 'attack' && aim < 0.055 && dist < 1100 && A.gun <= 0) { A.burst = (A.burst || 0) + 1; A.gun = A.burst % 12 ? 0.075 : rand(1, 2.4); this.shoot(t2.copy(c.p).addScaledVector(c.fwd, 9), dir, c, c.type === 'wing' ? 0.012 : (c.type === 'ace' ? 0.009 : 0.017) * this.tune.aim, c.type === 'wing' ? 3 : 2.6 * this.tune.dmg); }
    const incoming = this.missiles.filter((m) => m.target === this.player).length; if (A.msl <= 0 && off < 0.3 && dist > 900 && dist < 3400 && (c.team === 0 || incoming < this.tune.cap)) { A.msl = (c.type === 'ace' ? rand(8, 13) : rand(15, 28)) * (c.team ? this.tune.msl : 1); this.launch(c, foe); }
  }
  pick(c) { let b = null, s = 1e9; for (const o of this.crafts) { if (o.team === c.team || o.dead || (o === this.player && (this.sub || this.unseen > 0))) continue; const d = o.p.distanceTo(c.p) * (o.type === 'wing' ? 1.25 : 1) * (c.team === 0 && o === this.target ? 1.6 : 1); if (d < s) { s = d; b = o; } } return c.type === 'bomber' && s > 2500 ? null : b; }
  bomb(c) { for (let i = 0; i < 7; i++) this.later.push([this.time + 0.9 + i * 0.26, () => { const q = V(DOWNTOWN.x + rand(-330, 330), 0, DOWNTOWN.z + rand(-420, 260)); q.y = this.cityObj.roof(q.x, q.z) + 2; const b = this.cityObj.near(q); q.y += 4; this.impact(q, b ? { b } : null, 1.9, 4); }]); this.city = Math.max(0, this.city - 20); this.say('OVERWATCH', `Bombs on downtown. City integrity ${this.city} percent.`); if (this.city <= 0) this.finish(false, 'The city has fallen', 'Too many bombers got through to the waterfront.'); }

  // ---------- projectiles and damage ----------
  projectiles(dt) {
    const B = this.bullets; let n = 0;
    for (const b of B) {
      b.life -= dt; t1.copy(b.p); b.p.addScaledVector(b.v, dt); let hit = b.life <= 0; const len = b.v.length() * dt; t2.copy(b.v).normalize();
      if (!hit) for (const c of this.crafts) { if (c.team === b.team || c.dead) continue; t3.copy(c.p).sub(t1); const s = clamp(t3.dot(t2), 0, len); t3.copy(t1).addScaledVector(t2, s); const r = c === this.player ? 6.5 : c.t.r; if (t3.distanceToSquared(c.p) < r * r) { hit = true; this.particles.burst(P.SPARK, t3, 5, 45, 0.4, 0.14, 0.05, c.v); this.particles.emit(P.FLASH, t3.x, t3.y, t3.z, c.v.x, c.v.y, c.v.z, 0.12, 5, 7); if (b.owner === this.player) { this.hitT = 0.12; this.hits++; this.audio.tick(); } this.damage(c, b.dmg, b.owner); break; } }
      if (!hit) { const h = this.terrain.height(b.p.x, b.p.z); if (b.p.y < Math.max(h, 0)) { hit = true; if (h < 0) { this.particles.splash(b.p, 5, 0.42); const s = this.hear(b.p); if (s.d < 900) this.audio.splash(s.d, s.pan); } else { b.p.y = h + 0.4; this.chip(b.p, TINT.earth, t2); } } else if (b.p.y < 420) { const o = this.touchPath(t1, b.p); if (o) { hit = true; this.chip(b.p, o.ship ? TINT.metal : TINT.concrete, t2, true); this.wound(o, b.dmg * 0.006, b.p, b.owner); } } }
      if (!hit) B[n++] = b;
    }
    B.length = n; for (const c of this.crafts) c.locked = Math.max(0, c.locked - dt);
    this.missiles = this.missiles.filter((m) => {
      m.life -= dt; m.age += dt; if (m.target?.dead) m.target = null; let boom = m.life <= 0, struck = null;
      if (m.team && !m.passed && m.p.distanceToSquared(this.player.p) < 3600) { m.passed = true; this.audio.whoosh(0.8, this.hear(m.p).pan, 1.7); }
      if (m.age < 0.2) { m.fall = (m.fall || 5) + 26 * dt; m.p.addScaledVector(m.v, dt); m.p.y -= m.fall * dt; return true; } // drops clear of the rail before the motor lights
      if (!m.lit) { m.lit = true; this.particles.burst(P.FLASH, m.p, 1, 0, 0.16, 5, 9, m.v); this.particles.burst(P.SMOKE, m.p, 5, 9, 1.2, 0.8, 4, m.v); } m.speed = Math.min(m.team ? 560 : 800, m.speed + 420 * dt);
      if (m.target && m.age > 0.25) { const tgt = m.target, d = m.p.distanceTo(m.target.p); m.target.locked = 0.3; t1.copy(m.target.p).addScaledVector(m.target.v, Math.min(d / m.speed, 1.5) * 0.85).sub(m.p).normalize(); const a = m.dir.angleTo(t1); if (a > 1.9) m.target = null; else if (a > 1e-4) m.dir.lerp(t1, Math.min(1, m.turn * dt / a)).normalize(); if (d < (m.team ? 13 : 17) + m.speed * dt * 0.5) { boom = true; struck = tgt; this.damage(tgt, m.team ? 26 * this.tune.dmg : 62, m.owner); if (m.owner === this.player) { this.hitT = 0.25; } } } else if (m.lost) m.dir.y -= dt * 0.25;
      m.p.addScaledVector(m.dir, m.speed * dt); m.q.setFromUnitVectors(t2.set(0, 0, -1), t3.copy(m.dir).add(t1.set(Math.sin(m.age * 19), Math.cos(m.age * 23), Math.sin(m.age * 17)).multiplyScalar(0.02 + 0.05 * Math.exp(-m.age * 2))).normalize()); const steps = Math.ceil(m.speed * dt / 7); for (let i = 0; i < steps; i++) { t2.copy(m.p).addScaledVector(m.dir, -2 - m.speed * dt * i / steps); this.particles.emit(P.TRAIL, t2.x, t2.y, t2.z, -m.dir.x * 22 + rand(-1, 1), -m.dir.y * 22 + rand(-1, 1), -m.dir.z * 22 + rand(-1, 1), 3.4, 0.7, 4.2); }
      const h = this.terrain.height(m.p.x, m.p.z), o = !boom && m.p.y < 420 ? this.touchPath(t1.copy(m.p).addScaledVector(m.dir, -m.speed * dt), m.p) : null, ground = !boom && !o && m.p.y < Math.max(h, 0);
      if (o || ground) { if (ground) m.p.y = Math.max(h, 0) + 1; this.impact(m.p, o, 1, 1, m.dir, m.owner); boom = true; } else if (boom) { this.particles.explosion(m.p, struck ? struck.v : null, 0.6); this.debris.throw(m.p, 8, 70, 0.35, TINT.metal, { v: struck?.v, trail: 0.5 }); this.bang(m.p, 0.6); }
      if (boom) { this.scene.remove(m.mesh); return false; } return true;
    });
  }
  damage(c, d, by) {
    if (c.dead || (c === this.player && this.sub)) return; c.hp -= d; if (c === this.player) { this.hurt = Math.min(1, this.hurt + d * 0.035); this.shake = Math.max(this.shake, 0.25 + d * 0.02); this.audio.struck(d); this.buzz(d > 9 ? 120 : 25); }
    if (c.hp <= 0) { if (c === this.player) this.die(); else { c.dead = true; c.dying = c.type === 'bomber' ? 3.2 : rand(0.2, 2.2); c._cmd = { pitch: -0.35, roll: rand(-1, 1) > 0 ? 0.9 : -0.9, yaw: 0, throttle: 0.2, ab: 0, brake: 0 }; this.particles.explosion(c.p, c.v, 0.7); this.debris.throw(c.p, 14, 60, 0.45, TINT.metal, { v: c.v, trail: 0.5 }); this.bang(c.p, 0.7); if (c.type === 'wing') { this.wing = null; this.junoLost = true; this.say('OVERWATCH', 'Juno has ejected. Good chute, good chute.'); } if (by === this.player) { this.kills++; this.score += c.t.score || 0; this.killT = 1.6; this.audio.kill(); this.killName = c.t.name; this.player.hp = Math.min(100, this.player.hp + 8); } } }
  }
  /** A short vibration on phones that have it. */
  buzz(ms) { if (this.prefs.buzz && this.time > (this.buzzed || 0)) { this.buzzed = this.time + 0.12; navigator.vibrate?.(ms); } }
  /** Distance to a point and which side it is on, as heard from the camera. */
  hear(p) { const C = this.camera, e = C.matrixWorld.elements, x = p.x - C.position.x, y = p.y - C.position.y, z = p.z - C.position.z, d = Math.hypot(x, y, z) || 1; return { d, pan: (x * e[0] + y * e[1] + z * e[2]) / d * 0.85 }; }
  /** What the background sound needs to know. */
  around() { const p = this.player, h = this.terrain.height(p.p.x, p.p.z), o = (this.env ||= {}); o.map = this.place.base; o.water = h < 0; o.agl = p.p.y - Math.max(h, 0); o.wet = !!this.sub; o.hp = p.dead ? 100 : p.hp; o.night = shared.uNight.value; o.town = clamp(1 - Math.hypot(p.p.x - CITY.x, p.p.z - CITY.z) / (this.cityObj.R + 500), 0, 1) * clamp(1 - o.agl / 900, 0, 1); const v = this.place.plume; o.fire = v ? clamp(1 - Math.hypot(p.p.x - v[0], p.p.y - v[1], p.p.z - v[2]) / 7500, 0, 1) : 0; o.sink = !p.dead && h > -14 && o.agl < 260 && p.v.y < -o.agl / 3.2; return o; }
  // ---------- hits: what breaks depends on what was struck ----------
  /** Light, sound and camera kick of a blast. */
  bang(p, size, kind = 'air') { const d = p.distanceTo(this.player.p), s = this.hear(p), play = () => this.audio.boom(kind === 'self' ? 0 : s.d, size, s.pan, kind); shared.uBlast.value[this.blastI++ % 3].set(p.x, p.y + 4, p.z, 13 * size); if (d < 500) play(); else this.later.push([this.time + Math.min(3, d / 1100), play]); this.shake = Math.max(this.shake, clamp(size * (1 - d / (420 * size + 300)), 0, 1)); }
  /** First solid thing between two points; b is moved onto its surface. */
  touchPath(a, b) { const n = Math.max(1, Math.ceil(a.distanceTo(b) / 9)); for (let i = 1; i <= n; i++) { t3.copy(a).lerp(b, i / n); const o = this.cityObj.touch(t3); if (o) { b.copy(a).lerp(t3, (i - 0.4) / i); return o; } } return null; }
  chip(p, tint, dir, hard = false) { if (hard) { this.particles.burst(P.SPARK, p, 6, 42, 0.45, 0.13, 0.05); this.particles.emit(P.FLASH, p.x, p.y, p.z, 0, 0, 0, 0.09, 3, 5); } for (let i = 0; i < 3; i++) this.particles.emit(P.DUST, p.x, p.y, p.z, rand(-5, 5) - dir.x * 7, rand(3, 13), rand(-5, 5) - dir.z * 7, rand(0.7, 1.5), 0.7, rand(3, 6)); if (Math.random() < 0.35) this.debris.throw(p, 1, 16, 0.22, tint); }
  /** Warhead or wreck striking something: fireball, broken material, scorch mark and a lasting fire. */
  impact(p, o, size = 1, power = 1, dir = null, by = null) {
    const F = this.particles, D = this.debris, h = this.terrain.height(p.x, p.z), back = dir ? t2.copy(dir).negate() : null; p = p.clone();
    if (!o && h <= 0) { F.column(p, 0.7 + 0.6 * size); F.burst(P.FLASH, p, 1, 0, 0.25, 26 * size, 40 * size); F.burst(P.FIRE, p, 12, 20, 0.7, 3, 9); this.bang(p, 0.7 * size, 'sea'); return; }
    F.explosion(p, null, 1.25 * size); this.bang(p, 1.2 * size, o?.ship ? 'metal' : o ? 'building' : 'ground');
    if (o?.ship) { D.throw(p, 26 * size | 0, 52, 0.9, [TINT.metal, TINT.burnt, [0.3, 0.07, 0.04]], { dir: back, trail: 0.4 }); this.burn(p, 45, 1, o.ship); this.wound(o, power, p, by); this.echo(p, 2, size); return; }
    if (o) { // building or bridge: concrete, glass and dust
      const steel = !o.b; D.throw(p, 30 * size | 0, 44, 1.5, steel ? [TINT.metal, [0.32, 0.09, 0.05]] : [TINT.concrete, TINT.concrete, TINT.brick, TINT.metal], { dir: back, trail: 0.16 }); if (!steel) D.throw(p, 26 * size | 0, 34, 0.5, TINT.glass, { dir: back }); F.burst(P.DUST, p, 26 * size | 0, 22 * size, 5, 5, 24 * size, null, 2); for (let i = 0; i < 14; i++) F.emit(P.DUST, p.x + rand(-6, 6), p.y, p.z + rand(-6, 6), rand(-4, 4), rand(-26, -8), rand(-4, 4), rand(3, 5), 3, 13); // dust pouring down the face
      this.cityObj.scar(dir ? t1.copy(p).addScaledVector(dir, 5) : p, 15 * size); this.burn(p, 50, 1.2); this.wound(o, power, p, by); this.echo(p, 1, size); return;
    }
    D.throw(p, 34 * size | 0, 40, 0.9, [TINT.earth, TINT.earth, TINT.burnt], { up: 0.8, trail: 0.12 }); F.skirt(p, 26 * size | 0, 34 * size, 4, 19, 4.5); for (let i = 0; i < 26 * size; i++) { const k = Math.random(); F.emit(P.DUST, p.x + rand(-3, 3), p.y, p.z + rand(-3, 3), rand(-9, 9), 14 + 44 * k, rand(-9, 9), rand(2.4, 4.4), 2.5, rand(8, 17)); } this.cityObj.scar(p, 17 * size); this.burn(p, 22, 0.55);
  }
  burn(p, t, s, ship = null) { const f = { p: p.clone(), t, s, ship }; if (ship) { const dx = p.x - ship.x, dz = p.z - ship.z, c = Math.cos(ship.a), q = Math.sin(ship.a); f.l = V(dx * c + dz * q, p.y - ship.p.y, dz * c - dx * q); } this.fires.push(f); if (this.fires.length > 18) this.fires.shift(); }
  /** Smaller secondary explosions after the first. */
  echo(p, n, size) { for (let i = 0; i < n; i++) if (Math.random() < 0.7) this.later.push([this.time + rand(0.35, 1.6), () => { const q = p.clone().add(t1.set(rand(-9, 9), rand(-3, 5), rand(-9, 9))); this.particles.explosion(q, null, 0.45 * size); this.debris.throw(q, 8, 38, 0.6, TINT.burnt, { trail: 0.5 }); this.bang(q, 0.45 * size); }]); }
  wound(o, power, p, by) {
    if (o.ship) { if (this.life.strike(o.ship, power)) { const s = o.ship; for (let i = 0; i < (s.small ? 1 : 5); i++) this.later.push([this.time + 0.3 + i * 0.7, () => { const k = rand(-0.38, 0.38) * s.L, q = V(s.x + Math.cos(s.a) * k, 14, s.z + Math.sin(s.a) * k); if (s.small) q.y = 3; this.particles.explosion(q, null, s.small ? 0.7 : 1.7); this.debris.throw(q, 22, 60, 1, [TINT.metal, TINT.burnt], { trail: 0.4 }); this.burn(q, 40, 1.2, s); this.bang(q, s.small ? 0.7 : 1.6); }]); this.own(by, 0, 'That was a civilian ship, Kestrel. Check your targets.'); } return; }
    if (o.b && this.cityObj.strike(o.b, power)) { const b = o.b; this.particles.skirt(t1.set(b.x, CITY.h + 3, b.z), 30, 20, 6, 24); this.bang(t1, 1.4, 'building'); { const s = this.hear(t1); this.audio.collapse(s.d, s.pan); } this.own(by, 3, 'Kestrel, that building was ours. Watch your fire.'); }
  }
  own(by, cost, text) { if (by !== this.player || this.mode === 'free' || this.mode === 'menu') return; if (cost && !this.result) this.city = Math.max(5, this.city - cost); if (this.time > this.ff) { this.ff = this.time + 25; this.say('OVERWATCH', text); } }
  /** Things that carry on after the hit: collapsing towers, falling wreckage, fires, fading flashes. */
  world(dt) {
    const F = this.particles; for (const b of shared.uBlast.value) if (b.w > 0 && (b.w *= Math.exp(-6 * dt)) < 0.02) b.w = 0;
    this.life.update(dt); this.debris.update(dt, (p, sea) => { if (sea) { F.column(p, 0.6); return; } this.impact(p, this.cityObj.near(p) ? { b: this.cityObj.near(p) } : null, 0.6, 0.5); });
    this.cityObj.update(dt, (b, dt) => { const top = CITY.h + Math.max(4, b.h - b.fall), w = b.hw, n = Math.min(9, 2 + w / 5); b.acc = (b.acc || 0) + dt * 60; while (b.acc > 1) { b.acc--; for (let i = 0; i < n; i++) { const a = rand(0, 6.283), c = Math.cos(a), s = Math.sin(a), g = Math.random() < 0.6; if (g) F.emit(P.DUST, b.x + c * w, CITY.h + rand(1, 9), b.z + s * w, c * rand(8, 34), rand(1, 12), s * rand(8, 34), rand(5, 10), 7, rand(24, 52)); else F.emit(P.DUST, b.x + c * w * 0.8, rand(CITY.h, top), b.z + s * w * 0.8, c * 9, rand(-16, 2), s * 9, rand(3, 6), 5, rand(14, 30)); } if (Math.random() < 0.3 && b.fall < b.h * 0.8) this.debris.throw(t1.set(b.x + rand(-w, w) * 0.8, rand(CITY.h, top), b.z + rand(-w, w) * 0.8), 2, 22, 1.8, [TINT.concrete, TINT.metal, TINT.brick]); if (Math.random() < 0.035) { t1.set(b.x + rand(-w, w) * 0.6, rand(CITY.h + 4, top), b.z + rand(-w, w) * 0.6); F.explosion(t1, null, 0.4); this.bang(t1, 0.7); } } const d = Math.hypot(b.x - this.player.p.x, b.z - this.player.p.z); this.shake = Math.max(this.shake, clamp(0.55 - d / 1400, 0, 0.5)); });
    this.fireT = (this.fireT || 0) + dt * 60; const beats = Math.min(3, this.fireT | 0); this.fireT -= beats; this.fires = this.fires.filter((f) => { f.t -= dt; if (f.t <= 0 || (f.ship && f.ship.sink > 45)) return false; if (f.ship) { const s = f.ship, c = Math.cos(s.a), q = Math.sin(s.a); f.p.set(s.x + f.l.x * c - f.l.z * q, Math.max(1, s.p.y + f.l.y), s.z + f.l.x * q + f.l.z * c); } const k = f.s * Math.min(1, f.t / 12); for (let i = 0; i < beats; i++) { if (Math.random() < 0.42) F.emit(P.FIRE, f.p.x + rand(-6, 6) * k, f.p.y + rand(-1, 2), f.p.z + rand(-6, 6) * k, rand(-1, 3), rand(5, 13), rand(-2, 2), rand(0.7, 1.4), 3 * k, 8 * k); if (Math.random() < 0.17) F.emit(P.SMOKE, f.p.x + rand(-5, 5), f.p.y + 4, f.p.z + rand(-5, 5), rand(3, 9), rand(15, 28), rand(1, 5), 9, 6 * k, 42 * k); if (Math.random() < 0.05) F.emit(P.SPARK, f.p.x, f.p.y + 3, f.p.z, rand(-6, 9), rand(12, 30), rand(-6, 6), 1.6, 0.16, 0.05); } return true; });
  }
  blow(c) { const heavy = c.type === 'bomber'; this.particles.explosion(c.p, c.v, heavy ? 2 : 1.25); this.debris.breakUp(c); this.debris.throw(c.p, heavy ? 44 : 24, 85, 0.6, [TINT.metal, TINT.burnt], { v: t1.copy(c.v).multiplyScalar(0.7).clone(), trail: 0.45 }); if (heavy) this.echo(c.p, 3, 1.6); this.bang(c.p, heavy ? 2 : 1.25, c.p.y < Math.max(this.terrain.height(c.p.x, c.p.z), 0) + 40 || this.cityObj.touch(c.p, 8) ? 'crash' : 'air'); c.dying = 0; c.gone = true; }
  die() { const p = this.player; if (p.dead) return; p.dead = true; p.hp = 0; this.particles.explosion(p.p, p.v, 1.6); this.debris.breakUp(p); this.debris.throw(p.p, 26, 85, 0.6, [TINT.metal, TINT.burnt], { v: t1.copy(p.v).multiplyScalar(0.6).clone(), trail: 0.5 }); this.bang(p.p, 1.6, 'self'); this.buzz([200, 60, 320]); this.shake = 1.2; p.hide(); if (this.mode === 'free') { this.respawnT = 3; return; } this.finish(false, 'Kestrel down', 'Your jet was lost over the bay.'); }
  finish(win, title, text) { if (this.result) return; if (win) this.audio.win(); else this.audio.lose(); const acc = this.shots ? Math.round(this.hits / this.shots * 100) : 0; if (win) this.score += this.city * 10; this.result = { win, title, text, stats: [['Score', this.score], ['Kills', this.kills], ['Gun accuracy', acc + '%'], ['City integrity', this.city + '%'], ...(this.mode === 'endless' ? [['Wave', this.wave]] : [])] }; if (this.level) this.result.stats = [['Score', this.score], ['Kills', this.kills], ['Time', clock(this.clock)], ['Airframe', Math.max(0, Math.ceil(this.player.hp))], ...(this.level.keep ? [['City', this.city + '%']] : [])]; this.endT = win ? 4 : 3; }

  collide() {
    for (const c of this.crafts) {
      if ((c.dead && !c.dying) || (c === this.player && this.sub)) continue; const h = this.terrain.height(c.p.x, c.p.z), sea = h < 0; if (c.p.y < Math.max(h, 0) + 2.5 || (c.p.y < 430 && !(c === this.player && this.grace > 0) && this.cityObj.hit(c.p, 2.5))) { if (this.mode === 'menu') { c.p.y = Math.max(h, 0) + 60; continue; } if (c === this.player && sea && c.p.y < 2.5) { this.dive(); continue; } if (c === this.player && this.grace > 0 && !sea) { c.p.y = h + 3; continue; } const o = c.p.y < 430 ? this.cityObj.touch(c.p, 2.5) : null; if (o || !sea) this.impact(c.p, o, 1.5, 1.6, c.fwd); else if (c.p.y < 4) this.particles.column(c.p, 1.6); if (c === this.player) this.die(); else { if (!c.dead) c.dead = true; this.blow(c); } }
    }
    const p = this.player; if (!p.dead && !this.sub && p.p.y < 26 && this.terrain.height(p.p.x, p.p.z) < 0) for (let i = 0; i < 3; i++) this.particles.emit(P.SPLASH, p.p.x + rand(-4, 4) - p.fwd.x * 12, 0.8, p.p.z + rand(-4, 4) - p.fwd.z * 12, rand(-9, 9), rand(6, 17), rand(-9, 9), 1.3, 1.5, 8); // spray in the wake
  }
  damageFx(dt) {
    this.smokeT = (this.smokeT || 0) + dt; if (this.smokeT < 0.016) return; this.smokeT = 0;
    for (const c of this.crafts) { if (c.gone || (c.dead && !c.dying)) continue; const f = c.hp / c.t.hp, bad = c.dead ? 1 : smooth(0.55, 0.05, f); if (bad <= 0 || Math.random() > bad * 1.2) continue; const v = c.v; for (let i = 0; i < (c.dead ? 3 : 1); i++) { const s = rand(0, 0.016); this.particles.emit(P.SMOKE, c.p.x - v.x * s, c.p.y - v.y * s, c.p.z - v.z * s, v.x * 0.12 + rand(-3, 3), v.y * 0.12 + rand(-3, 3), v.z * 0.12 + rand(-3, 3), 3.2, 1.4, 9); } if (c.dead || bad > 0.7) this.particles.emit(P.FIRE, c.p.x, c.p.y, c.p.z, v.x * 0.55, v.y * 0.55, v.z * 0.55, 0.55, 1.8, 4.5); }
  }

  director(dt) {
    if (this.respawnT > 0 && (this.respawnT -= dt) <= 0) { this.begin('free'); return; }
    if (this.result) { this.endT -= dt; return; } if (this.mode === 'free' || this.player.dead) return; if (this.level) { tickLevel(this, dt); return; }
    if (!this.waveOn) { if (!this.choice && (this.delay -= dt) <= 0) this.spawn(this.node.spawn); return; }
    if (this.crafts.some((c) => c.team === 1)) return;
    this.waveOn = false; this.delay = 1e9; this.flares = Math.min(24, this.flares + 8); this.player.hp = Math.min(100, this.player.hp + 30); const n = this.node;
    if (this.mode === 'endless') { this.nextWave(); return; } if (n.after) { this.city = Math.max(5, this.city + n.after.city); n.after.lines.forEach((l) => this.say(...l)); }
    if (n.then) { this.choice = n.then; this.queue.length = 0; this.say(n.then.who, n.then.ask); } else if (n.next === 'end') { const [a, b] = ending(this); this.say('OVERWATCH', 'Seraph is down. Skies are clear. Come home, Kestrel.'); this.finish(true, a, b); } else this.enter(n.next);
  }

  // ---------- camera ----------
  cam(dt, input) {
    const p = this.player, C = this.camera, menu = this.mode === 'menu';
    if (menu) { const a = this.time * 0.1 + 2.5, r = 19 + 3 * Math.sin(this.time * 0.13); t1.set(Math.sin(a) * r, 3.4 + 3.2 * Math.sin(this.time * 0.17), Math.cos(a) * r); C.position.copy(p.p).add(t1); const g = Math.max(this.terrain.height(C.position.x, C.position.z), 0) + 4; C.position.y = Math.max(C.position.y, g); C.up.copy(Y); C.lookAt(p.p); C.rotateY(0.2 * clamp(C.aspect - 1, 0, 1)); C.fov = 48; C.updateProjectionMatrix(); return; }
    const look = input.k.has('KeyV'); this.camDir.lerp(this.manual > 0 ? p.fwd : t1.copy(this.aim).lerp(p.fwd, 0.35), 1 - Math.exp(-7 * dt)).normalize();
    const steep = smooth(0.72, 0.97, Math.abs(this.camDir.y)); t2.copy(Y).multiplyScalar(1 - steep).addScaledVector(p.up, 0.16 + steep); this.camUp.lerp(t2.normalize(), 1 - Math.exp(-3.2 * dt)).addScaledVector(this.camDir, -this.camUp.dot(this.camDir)).normalize();
    if (p.dead) { this.deadA = (this.deadA || 0) + dt * 0.25; C.position.lerp(t1.copy(p.p).add(t2.set(Math.sin(this.deadA) * 70, 32, Math.cos(this.deadA) * 70)), dt * 1.5); C.position.y = Math.max(C.position.y, Math.max(this.terrain.height(C.position.x, C.position.z), 0) + 8); C.up.copy(Y); C.lookAt(p.p); return; }
    this.dist = lerp(this.dist || 20, 19.5 + p.ab * 4.5 + (p.ctl.brake ? -3 : 0), 1 - Math.exp(-2.5 * dt));
    if (this.view === 1 && !look) { C.position.copy(p.p).addScaledVector(p.fwd, 11.5).addScaledVector(p.up, 0.3); C.up.copy(p.up); C.lookAt(t1.copy(C.position).add(p.fwd)); }
    else { const k = this.view === 2 ? 1.9 : 1, d = look ? t3.copy(this.camDir).negate().addScaledVector(p.right, 0.45).normalize() : this.camDir; C.position.copy(p.p).addScaledVector(d, -this.dist * k).addScaledVector(this.camUp, 4.4 * k); C.up.copy(this.camUp); C.lookAt(look ? p.p : t1.copy(p.p).addScaledVector(this.camUp, 3.1).addScaledVector(this.camDir, 60)); }
    { // the chase camera has weight: it lags the roll, sinks under g and trembles in rough low air
      const k = 1 - Math.exp(-5 * dt), low = smooth(900, 60, p.p.y) * smooth(170, 380, p.speed), T = this.time, L = (this.lag ||= { r: 0, g: 0, y: 0 }); L.r += (p.rate.roll - L.r) * k; L.g += (clamp(p.g - 1, -3, 8) - L.g) * k; L.y += (p.rate.yaw + p.rate.pitch * p.right.y - L.y) * k; if (this.view !== 1) C.position.addScaledVector(this.camUp, -L.g * 0.13).addScaledVector(p.right, -L.y * 1.1); C.rotateZ(L.r * 0.028);
      const b = (low * 0.0016 + Math.max(0, p.g - 4) * 0.0005) * this.prefs.shake; C.rotateX((Math.sin(T * 9.1) + Math.sin(T * 14.7 + 1)) * b); C.rotateZ((Math.sin(T * 7.3 + 2) + Math.sin(T * 12.1)) * b); }
    const g = Math.max(this.terrain.height(C.position.x, C.position.z), this.sub || this.wetCam > 0 ? -1e4 : 0) + 2.5; if (C.position.y < g) C.position.y = g;
    const s = (this.shake * this.shake * 0.02 + this.shake * 0.005) * this.prefs.shake, w = this.time * 38; C.rotateX(Math.sin(w * 1.1) * s); C.rotateY(Math.sin(w * 0.9 + 2) * s); C.rotateZ(Math.sin(w * 0.7 + 4) * s * 0.7);
    const f = (this.view === 1 ? 70 : 60) + smooth(250, 520, p.speed) * 15 + p.ab * 3; C.fov = lerp(C.fov, f, 1 - Math.exp(-3 * dt)); C.updateProjectionMatrix(); this.post.boost.value = lerp(this.post.boost.value, p.ab * smooth(280, 480, p.speed), dt * 3);
  }
}
