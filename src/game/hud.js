import * as THREE from 'three';
import { clamp, smooth } from '../core/gfx.js';
import { MAX_MSL, AIR } from './game.js';
import { progress } from './levels.js';

const INK = '#f3eee2', HOT = '#ff5a26', FOE = '#ff5449', PAL = '#8fe3d0', DIM = 'rgba(243,238,226,.72)';
const v = new THREE.Vector3(), w = new THREE.Vector3();

/** Flight symbology on a 2D canvas over the 3D view. */
export class HUD {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.on = true; this.touch = false; this.inset = [0, 0, 0, 0]; }
  resize() { const d = Math.min(devicePixelRatio, this.touch ? 1.25 : 1.5); this.d = d; this.w = innerWidth; this.h = innerHeight; this.c.width = this.w * d; this.c.height = this.h * d; const c = getComputedStyle(document.querySelector('#touch')); this.inset = this.touch ? [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map((v) => parseFloat(v) || 0) : [0, 0, 0, 0]; } // keep clear of notches
  proj(p) { v.copy(p).project(this.cam); w.copy(p).applyMatrix4(this.cam.matrixWorldInverse); return { x: (v.x * 0.5 + 0.5) * this.w, y: (0.5 - v.y * 0.5) * this.h, ok: w.z < 0, on: w.z < 0 && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.9 }; }
  text(s, x, y, size = 13, color = INK, align = 'left', weight = 400) { const g = this.g; g.font = `${weight} ${size}px "B612 Mono",monospace`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); }
  line(color, width, ...pts) { const g = this.g; g.strokeStyle = color; g.lineWidth = width; g.beginPath(); for (let i = 0; i < pts.length; i += 2) (i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[i], pts[i + 1])); g.stroke(); }

  draw(G, cam) {
    const g = this.g; if (this.c.width !== Math.floor(innerWidth * this.d)) this.resize(); g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, this.w, this.h); if (!this.on || G.mode === 'menu') return;
    this.cam = cam; const p = G.player, W = this.w, H = this.h, tall = this.touch && H > W, k = this.touch ? clamp(Math.min(W, H) / 480, 0.8, 1.15) : clamp(H / 900, 0.72, 1.25); this.low = tall ? 0.56 : this.touch ? 0.64 : 0.735; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 0; g.shadowOffsetX = g.shadowOffsetY = 1.2; g.lineCap = 'butt'; g.textBaseline = 'middle';
    if (!p.dead) { this.boresight(G, p, k); this.tapes(G, p, W, H, k); if (G.gate) this.rings(G, p, k); this.targets(G, p, W, H, k); this.stores(G, p, W, H, k); if (!G.result) this.guide(G, p, W, H, k); this.warnings(G, W, H, k); }
    this.radar(G, p, W, H, k); this.mission(G, W, H, k);
  }

  boresight(G, p, k) {
    const g = this.g, a = this.proj(w.copy(p.p).addScaledVector(p.fwd, 900).clone()), m = this.proj(v.copy(p.p).addScaledVector(G.aim, 900).clone());
    if (a.ok) { const c = G.hitT > 0 ? HOT : INK; this.line(c, 1.6, a.x - 17 * k, a.y, a.x - 6 * k, a.y); this.line(c, 1.6, a.x + 6 * k, a.y, a.x + 17 * k, a.y); this.line(c, 1.6, a.x, a.y - 13 * k, a.x, a.y - 5 * k); g.fillStyle = c; g.fillRect(a.x - 1, a.y - 1, 2, 2); if (G.hitT > 0) for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.line(HOT, 2, a.x + x * 8, a.y + y * 8, a.x + x * 15, a.y + y * 15);
      if (G.heat > 0.02) { g.strokeStyle = G.over ? FOE : HOT; g.lineWidth = 3; g.beginPath(); g.arc(a.x, a.y, 27 * k, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * G.heat)); g.stroke(); if (G.over) this.text('GUN HOT', a.x, a.y + 42 * k, 12 * k, FOE, 'center', 700); } }
    if (m.ok && !(G.manual > 0)) { g.strokeStyle = DIM; g.lineWidth = 1.5; g.beginPath(); g.arc(m.x, m.y, 9 * k, 0, 7); g.stroke(); }
    // pitch ladder and horizon around the flight path
    const pitch = Math.asin(clamp(p.fwd.y, -1, 1)) * 57.3, fl = w.set(p.fwd.x, 0, p.fwd.z).normalize().clone(); g.save(); g.globalAlpha = 0.5;
    for (let d = -80; d <= 80; d += 10) { if (Math.abs(d - pitch) > 17) continue; const r = d / 57.3, q = this.proj(v.copy(fl).multiplyScalar(Math.cos(r)).setY(Math.sin(r)).multiplyScalar(3000).add(p.p).clone()), s = this.proj(v.copy(fl).multiplyScalar(Math.cos(r)).setY(Math.sin(r)).add(w.set(-fl.z, 0, fl.x).multiplyScalar(0.12 * Math.cos(r))).multiplyScalar(3000).add(p.p).clone()); if (!q.ok || !s.ok) continue; const an = Math.atan2(s.y - q.y, s.x - q.x); g.save(); g.translate(q.x, q.y); g.rotate(an); const L = d ? 92 * k : 210 * k; for (const e of [-1, 1]) { if (d < 0) g.setLineDash([7, 5]); this.line(INK, 1.2, e * 66 * k, 0, e * L, 0); g.setLineDash([]); if (d) { this.line(INK, 1.2, e * L, 0, e * L, (d > 0 ? 7 : -7) * k); this.text(String(Math.abs(d)), e * (L + 14 * k), 0, 11 * k, INK, 'center'); } } g.restore(); }
    g.restore();
  }

  tapes(G, p, W, H, k) {
    const cy = H * 0.5, off = Math.min(W * (W < H ? 0.24 : 0.27), 390 * k), g = this.g, big = (s, x, al, label, sub) => { this.text(s, x, cy, 27 * k, INK, al, 700); this.text(label, x, cy - 25 * k, 11 * k, DIM, al); sub.forEach((t, i) => this.text(t[0], x, cy + (25 + i * 17) * k, 12 * k, t[1] || DIM, al)); };
    big(String(Math.round(p.speed * 3.6)), W / 2 - off, 'right', 'KM/H', [['M ' + p.mach.toFixed(2), p.mach > 1 ? HOT : INK], ['G ' + p.g.toFixed(1), p.g > 7 ? HOT : DIM]]); const agl = p.p.y - Math.max(0, G.terrain.height(p.p.x, p.p.z)); big(String(Math.round(p.p.y)), W / 2 + off, 'left', 'ALT M', [['R ' + Math.round(agl), agl < 90 ? HOT : INK], [(p.v.y >= 0 ? '+' : '') + Math.round(p.v.y) + ' M/S']]);
    // throttle
    const x = W / 2 - off - (W < H ? 82 : 104) * k, h = 118 * k, y = cy - h / 2; g.fillStyle = 'rgba(243,238,226,.16)'; g.fillRect(x, y, 5 * k, h); g.fillStyle = p.ab > 0.4 ? HOT : INK; const t = p.ab > 0.4 ? 1 : p.throttle; g.fillRect(x, y + h * (1 - t), 5 * k, h * t); if (p.ab > 0.4) this.text('AB', x + 2, y - 11 * k, 12 * k, HOT, 'center', 700);
    // heading
    const hd = (Math.atan2(p.fwd.x, -p.fwd.z) * 57.2958 + 360) % 360, y0 = 34 * k + (this.touch ? this.inset[0] + (W < H ? 62 : 0) : 0), span = W < H ? 18 : 30; for (let d = -span; d <= span; d++) { const q = Math.round(hd) + d; if (q % 5) continue; const X = W / 2 + (q - hd) * 7.5 * k, al = 1 - Math.abs(q - hd) / 32; g.globalAlpha = clamp(al, 0, 1); this.line(INK, 1.2, X, y0, X, y0 + (q % 15 ? 5 : 9) * k); if (q % 15 === 0) { const n = (q + 360) % 360; this.text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n] || String(n).padStart(3, '0'), X, y0 + 20 * k, 12 * k, n % 90 ? INK : HOT, 'center', 700); } } g.globalAlpha = 1; this.line(HOT, 2, W / 2 - 5, y0 - 9, W / 2, y0 - 3, W / 2 + 5, y0 - 9);
  }

  targets(G, p, W, H, k) {
    const g = this.g; for (const c of G.crafts) {
      if (c === p || c.dead) continue; const s = this.proj(c.p), d = c.p.distanceTo(p.p), foe = c.team === 1, main = c === G.target, col = foe ? FOE : PAL;
      if (s.on) { const r = clamp((c.type === 'bomber' ? 26000 : 13000) / d, 9, 60) * k; g.strokeStyle = col; g.lineWidth = main ? 2 : 1.2; const q = r * 0.4; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(s.x + x * r, s.y + y * (r - q)); g.lineTo(s.x + x * r, s.y + y * r); g.lineTo(s.x + x * (r - q), s.y + y * r); g.stroke(); } if (main || !foe || d < 2500) this.text(c.t.name, s.x, s.y - r - 11 * k, 11 * k, col, 'center', main ? 700 : 400); this.text((d / 1000).toFixed(1), s.x, s.y + r + 11 * k, 11 * k, col, 'center');
        if (main) { g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(s.x - 22, s.y + r + 20 * k, 44, 3); g.fillStyle = col; g.fillRect(s.x - 22, s.y + r + 20 * k, 44 * clamp(c.hp / c.t.hp, 0, 1), 3); if (G.lockT > 0) { const e = r + (1 - G.lockT) * 60 + 7, a = (1 - G.lockT) * 2.4 + Math.PI / 4, hot = G.lockT >= 1; g.save(); g.translate(s.x, s.y); g.rotate(a); g.strokeStyle = hot ? HOT : INK; g.lineWidth = hot ? 2.6 : 1.4; g.strokeRect(-e * 0.78, -e * 0.78, e * 1.56, e * 1.56); g.restore(); if (hot) this.text('LOCK', s.x + e * 1.2, s.y, 13 * k, HOT, 'left', 700); } } }
      else if (foe && !main) { let x = s.x - W / 2, y = s.y - H / 2; if (!s.ok) { x = -x; y = -y; } const a = Math.atan2(y, x), R = Math.min(W, H) * 0.39, X = W / 2 + Math.cos(a) * R * 1.25, Y0 = H / 2 + Math.sin(a) * R; g.save(); g.translate(X, Y0); g.rotate(a); g.fillStyle = col; g.globalAlpha = main ? 1 : 0.55; g.beginPath(); g.moveTo(11, 0); g.lineTo(-5, -7); g.lineTo(-2, 0); g.lineTo(-5, 7); g.fill(); g.restore(); this.text((d / 1000).toFixed(1), X - Math.cos(a) * 22, Y0 - Math.sin(a) * 18, 11 * k, col, 'center'); }
    }
    if (G.lead) { const l = this.proj(G.lead); if (l.on) { g.strokeStyle = HOT; g.lineWidth = 2; g.beginPath(); g.arc(l.x, l.y, 8 * k, 0, 7); g.stroke(); g.fillStyle = HOT; g.fillRect(l.x - 1.5, l.y - 1.5, 3, 3); } }
    for (const m of G.missiles) if (m.target === p) { const s = this.proj(m.p); if (s.on) { this.line(FOE, 2, s.x, s.y - 10, s.x + 9, s.y + 6, s.x - 9, s.y + 6, s.x, s.y - 10); this.text(String(Math.round(m.p.distanceTo(p.p))), s.x, s.y + 18, 11, FOE, 'center', 700); } }
  }

  /** Race rings: the next one bright, the one after it faint. */
  rings(G, p, k) {
    const g = this.g, all = G.course.rings; for (let i = Math.min(G.gateI + 2, all.length - 1); i >= G.gateI; i--) {
      const q = all[i], now = i === G.gateI, d = q.p.distanceTo(p.p), a = v.set(-q.n.z, 0, q.n.x).normalize().clone(), b = a.clone().cross(q.n).normalize(), pts = []; for (let j = 0; j <= 36; j++) { const t = j / 18 * Math.PI, s = this.proj(q.p.clone().addScaledVector(a, Math.cos(t) * q.r).addScaledVector(b, Math.sin(t) * q.r)); if (s.ok) pts.push(s.x, s.y); }
      if (pts.length < 8) continue; g.globalAlpha = now ? 1 : 0.4; const wide = clamp(q.r * 26 / d, 2, 12) * k; if (now) this.line('rgba(12,16,20,.45)', wide + 4, ...pts); this.line(now ? HOT : INK, now ? wide : 2, ...pts); g.globalAlpha = 1;
      if (now) { const s = this.proj(q.p); let top = 1e9; for (let j = 1; j < pts.length; j += 2) top = Math.min(top, pts[j]); if (s.on && top > this.h * 0.1) this.text((d / 1000).toFixed(1) + ' KM', s.x, top - 14 * k, 13 * k, INK, 'center', 700); }
    }
  }

  /** What to do next to win the fight: a big arrow toward the target and one short instruction. */
  advice(G, p) {
    const T = G.gate || G.target; if (!T || T.dead) return null; const d = w.copy(T.p).sub(p.p).length(), off = p.fwd.angleTo(w);
    const turn = ((Math.atan2(w.x, -w.z) - Math.atan2(p.fwd.x, -p.fwd.z)) * 57.3 + 540) % 360 - 180, rise = (Math.asin(clamp(w.y / d, -1, 1)) - Math.asin(clamp(p.fwd.y, -1, 1))) * 57.3;
    const tail = !G.sub && !(G.unseen > 0) && off > 1.2 && G.crafts.some((c) => c.team === 1 && !c.dead && c.type !== 'bomber' && c.p.distanceToSquared(p.p) < 1.7e6 && p.fwd.angleTo(v.copy(c.p).sub(p.p)) > 2 && c.fwd.angleTo(v.negate()) < 0.3);
    if (tail) return ['ENEMY BEHIND YOU', 'Turn hard, or dive into the sea to hide', FOE];
    if (off > 0.36) { if (Math.abs(turn) > 150) return ['TURN AROUND', 'Target is behind you', INK]; if (Math.abs(turn) > 14) return [turn < 0 ? 'TURN LEFT' : 'TURN RIGHT', Math.round(Math.abs(turn) / 5) * 5 + '\u00b0 to target', INK]; return [rise > 0 ? 'CLIMB' : 'NOSE DOWN', rise > 0 ? 'Target is above you' : 'Target is below you', INK]; }
    if (G.gate) return ['FLY THROUGH THE RING', this.touch ? 'Hold Boost to go faster' : 'Hold Shift to go faster', HOT];
    if (G.sub) return ['TARGET AHEAD', this.touch ? 'Tap Leap to jump out and strike' : 'Press Shift to leap out and strike', PAL];
    if (d < 1300 && G.lead) return ['IN GUN RANGE', this.touch ? 'Aim at the orange circle and hold Gun' : 'Aim at the orange circle and hold click', HOT];
    if (d > 4200) return ['CLOSE IN', (this.touch ? 'Hold Boost, ' : 'Hold Shift, ') + (d / 1000).toFixed(1) + ' km to target', INK];
    if (G.msl <= 0) return ['CLOSE IN', G.noMsl ? 'Get near and use the gun' : 'Missiles reloading, use the cannon', INK];
    return G.lockT >= 1 ? ['LOCKED', this.touch ? 'Tap Missile to fire' : 'Press Space to fire a missile', HOT] : ['HOLD STEADY', 'Keep the target near the center to lock', INK];
  }
  guide(G, p, W, H, k) {
    const T = G.gate || G.target, g = this.g, now = G.time; let a = this.advice(G, p);
    if (a && this.tip && a[0] !== this.tip[0] && now > this.tipT && now - this.tipT < 0.5) a = this.tip; else if (!this.tip || !a || a[0] !== this.tip[0]) this.tipT = now; // no flicker between two tips
    this.tip = a; if (!a || G.choice) return;
    if (T) { w.copy(T.p).applyMatrix4(this.cam.matrixWorldInverse); const s = this.proj(T.p); w.copy(T.p).applyMatrix4(this.cam.matrixWorldInverse); if (!s.on) { const ang = Math.atan2(-w.y, w.x), R = Math.min(W, H) * 0.25, d = T.p.distanceTo(p.p), pulse = 1 + 0.1 * Math.sin(now * 7); g.save(); g.translate(W / 2 + Math.cos(ang) * R, H / 2 + Math.sin(ang) * R); const col = G.gate ? HOT : FOE; g.save(); g.rotate(ang); g.scale(k * pulse, k * pulse); g.fillStyle = col; g.beginPath(); g.moveTo(34, 0); g.lineTo(-10, -25); g.lineTo(2, 0); g.lineTo(-10, 25); g.fill(); g.restore(); this.text(T.t.name + ' ' + (d / 1000).toFixed(1) + ' KM', -Math.cos(ang) * 14 * k, (Math.sin(ang) > 0.3 ? -40 : 42) * k, 13 * k, col, 'center', 700); g.restore(); } }
    if (G.warn === 3) return; g.font = `700 ${30 * k}px "Saira Extra Condensed",sans-serif`; g.textAlign = 'center'; g.fillStyle = a[2]; g.fillText(a[0], W / 2, H * this.low); this.text(a[1], W / 2, H * this.low + 25 * k, 13 * k, INK, 'center');
  }

  stores(G, p, W, H, k) {
    if (this.touch) { const g = this.g, x = W - this.inset[1] - 14, y = this.inset[0] + 66, f = p.hp / 100, L = 130 * k, c = f < 0.35 ? FOE : INK; this.text('AIRFRAME ' + Math.ceil(p.hp), x, y, 12 * k, c, 'right'); g.fillStyle = 'rgba(243,238,226,.18)'; g.fillRect(x - L, y + 10 * k, L, 5 * k); g.fillStyle = c; g.fillRect(x - L * f, y + 10 * k, L * f, 5 * k); return; } // the buttons show the rest
    const g = this.g, x = W - 34 * k, y = H - 42 * k; for (let i = 0; i < MAX_MSL; i++) { const X = x - i * 15 * k, on = i < G.msl; g.fillStyle = on ? INK : 'rgba(243,238,226,.18)'; g.beginPath(); g.moveTo(X, y - 25 * k); g.lineTo(X + 3 * k, y - 18 * k); g.lineTo(X + 3 * k, y - 4 * k); g.lineTo(X + 6 * k, y); g.lineTo(X - 6 * k, y); g.lineTo(X - 3 * k, y - 4 * k); g.lineTo(X - 3 * k, y - 18 * k); g.fill(); }
    this.text('MISSILES', x - 98 * k, y - 11 * k, 12 * k, DIM, 'right'); this.text(`FLARES  ${G.flares}`, x + 6 * k, y - 44 * k, 13 * k, G.flares < 4 ? FOE : INK, 'right');
    const bw = 190 * k, f = p.hp / 100, by = y - 66 * k; g.fillStyle = 'rgba(243,238,226,.18)'; g.fillRect(x + 6 * k - bw, by, bw, 5 * k); g.fillStyle = f < 0.35 ? FOE : INK; g.fillRect(x + 6 * k - bw * f, by, bw * f, 5 * k); this.text('AIRFRAME ' + Math.ceil(p.hp), x + 6 * k, by - 12 * k, 12 * k, f < 0.35 ? FOE : INK, 'right');
  }

  radarR(W, H, k) { return this.touch ? Math.min(72 * k, Math.min(W, H) * 0.115) : 72 * k; }
  radar(G, p, W, H, k) {
    const g = this.g, T = this.touch, R = this.radarR(W, H, k), cx = T && this.lefty && W > H ? W - this.inset[1] - 14 - R : R + (T ? this.inset[3] + 14 : 28 * k), /* left-handed: the buttons need that corner */ cy = T ? this.inset[0] + 94 * k + R : H - R - 28 * k, range = 7000, hd = Math.atan2(p.fwd.x, -p.fwd.z); g.fillStyle = 'rgba(12,16,20,.38)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.strokeStyle = DIM; g.lineWidth = 1; g.stroke(); g.beginPath(); g.arc(cx, cy, R / 2, 0, 7); g.stroke();
    const dot = (q, c, s) => { const dx = q.x - p.p.x, dz = q.z - p.p.z, X = (dx * Math.cos(hd) + dz * Math.sin(hd)) / range, Y0 = (-dx * Math.sin(hd) + dz * Math.cos(hd)) / range, l = Math.hypot(X, Y0), m = l > 0.94 ? 0.94 / l : 1; g.fillStyle = c; g.beginPath(); g.arc(cx + X * m * R, cy + Y0 * m * R, s, 0, 7); g.fill(); };
    dot({ x: 60, z: 80 }, 'rgba(243,238,226,.35)', 6 * k); for (const c of G.crafts) if (c !== p && !c.dead) dot(c.p, c.team ? FOE : PAL, c.type === 'bomber' ? 5 * k : 3.2 * k); for (const m of G.missiles) dot(m.p, INK, 1.6 * k); if (G.gate) dot(G.gate.p, HOT, 4 * k); this.line(INK, 1.8, cx - 5 * k, cy + 5 * k, cx, cy - 7 * k, cx + 5 * k, cy + 5 * k);
  }

  mission(G, W, H, k) {
    const g = this.g, x = this.touch ? this.inset[3] + 14 : 30 * k, y = this.touch ? this.inset[0] + 20 * k : 36 * k; if (G.mode !== 'free') { this.text((G.level?.custom ? G.level.name.toUpperCase() + '   ' : G.level ? `LEVEL ${G.level.n}   ` : 'SCORE ') + G.score, x, y, 15 * k, INK, 'left', 700); const n = G.crafts.filter((c) => c.team && !c.dead).length; this.text(n ? `${n} HOSTILE${n > 1 ? 'S' : ''}` : 'SKIES CLEAR', x, y + 22 * k, 13 * k, n ? FOE : PAL); if (G.level) { const [s, bad] = progress(G); this.text(s, x, y + 43 * k, 13 * k, bad ? FOE : INK, 'left', 700); } else this.text(`CITY ${G.city}%`, x, y + 43 * k, 13 * k, G.city < 50 ? FOE : DIM); }
    if (G.titleT > 0 && G.title && !(this.touch && G.sub)) { const a = smooth(0, 0.6, G.titleT), ty = this.touch && W < H ? Math.max(H * 0.235, this.inset[0] + 150 * k + 2 * this.radarR(W, H, k)) : H * 0.235; /* upright: below the radar */ g.globalAlpha = a; g.font = `800 ${56 * k}px "Saira Extra Condensed",sans-serif`; g.textAlign = 'center'; g.fillStyle = INK; g.fillText(G.title, W / 2, ty); if (G.level && G.sub2) this.text(G.sub2, W / 2, ty + 40 * k, Math.min(15 * k, W * 0.92 / (G.sub2.length * 0.62)), INK, 'center', 700); g.globalAlpha = 1; }
    if (G.killT > 0) { g.globalAlpha = smooth(0, 0.4, G.killT); this.text(`${G.killName} DESTROYED`, W / 2, H * 0.33, 16 * k, HOT, 'center', 700); g.globalAlpha = 1; }
    if (G.mode === 'free' && G.player.dead) this.text('RESETTING', W / 2, H / 2, 18 * k, INK, 'center', 700);
  }

  warnings(G, W, H, k) {
    if (G.sub) { const g = this.g, L = 230 * k, y0 = !this.touch ? H * 0.125 : W < H ? Math.max(H * 0.27, this.inset[0] + 112 * k + 2 * this.radarR(W, H, k)) : this.inset[0] + 76 * k, /* upright: below the radar and the title */ f = G.air / AIR; this.text(G.sub.up ? 'SURFACING' : 'HIDDEN UNDER THE SEA', W / 2, y0, 19 * k, PAL, 'center', 700); g.fillStyle = 'rgba(243,238,226,.2)'; g.fillRect(W / 2 - L / 2, y0 + 16 * k, L, 6 * k); g.fillStyle = f < 0.3 ? HOT : PAL; g.fillRect(W / 2 - L / 2, y0 + 16 * k, L * f, 6 * k); if (!G.sub.up) this.text(`AIR ${G.air.toFixed(1)} S`, W / 2, y0 + 38 * k, 13 * k, INK, 'center'); return; }
    if (G.unseen > 0) this.text('ENEMIES HAVE LOST YOU', W / 2, H * (this.low - 0.08), 16 * k, PAL, 'center', 700);
    const b = (G.time * 5) % 1 < 0.6, y = H * (this.low - 0.075); const agl = G.player.p.y - Math.max(0, G.terrain.height(G.player.p.x, G.player.p.z));
    if (G.warn === 3 && b) this.text(this.touch ? 'MISSILE   TAP FLARES' : 'MISSILE   PRESS X FOR FLARES', W / 2, y, 19 * k, FOE, 'center', 700); else if (agl < 260 && G.player.v.y < -agl / 3.2 && b && G.deep && G.air > 1) this.text('SEA BELOW: DIVE IN TO HIDE', W / 2, y, 19 * k, PAL, 'center', 700); else if (agl < 260 && G.player.v.y < -agl / 3.2 && b && !G.deep) this.text('PULL UP', W / 2, y, 24 * k, FOE, 'center', 700); else if (G.bounds) this.text('LEAVING COMBAT AREA', W / 2, y, 17 * k, HOT, 'center', 700);
  }
}
