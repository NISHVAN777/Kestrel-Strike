import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintMaterial } from './paint.js';
import { shared } from '../core/gfx.js';

// Airframes are lofted from cross-sections in metres. Nose points to -Z, right wing to +X.
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function finish(pos, idx, crease = 0.55) {
  // orient outward by signed volume, so callers never think about winding
  let vol = 0; const a = V(), b = V(), c = V();
  for (let i = 0; i < idx.length; i += 3) { a.fromArray(pos, idx[i] * 3); b.fromArray(pos, idx[i + 1] * 3); c.fromArray(pos, idx[i + 2] * 3); vol += a.dot(b.cross(c)); }
  if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g = toCreasedNormals(g, crease); return stamp(g);
}
/** Remember the airframe-space position so paint stays put when a surface moves on its hinge. */
function stamp(g) { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); if (!g.attributes.normal) g.computeVertexNormals(); g.setAttribute('objP', g.attributes.position.clone()); g.setAttribute('objN', g.attributes.normal.clone()); return g; }

const KEYS = ['z', 'w', 't', 'b', 'x', 'y', 'e'];
function refine(S, n) {
  const out = [], at = (i, k) => S[Math.max(0, Math.min(S.length - 1, i))][k] ?? (k === 'e' ? 1 : 0);
  for (let i = 0; i < S.length - 1; i++) for (let s = 0; s < n; s++) { const t = s / n, o = {}; for (const k of KEYS) { const p0 = at(i - 1, k), p1 = at(i, k), p2 = at(i + 1, k), p3 = at(i + 2, k), m1 = (p2 - p0) * 0.5, m2 = (p3 - p1) * 0.5, t2 = t * t, t3 = t2 * t; o[k] = k === 'z' ? p1 + (p2 - p1) * t : (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2 + (t3 - t2) * m2; } o.w = Math.max(0.004, o.w); out.push(o); }
  const l = S.at(-1), o = {}; for (const k of KEYS) o[k] = l[k] ?? (k === 'e' ? 1 : 0); out.push(o); return out;
}
function loft(sections, { seg = 40, n = 5, open = false, shear, crease, rad } = {}) {
  const S = refine(sections, n), pos = [], idx = [], P = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  S.forEach((s, j) => { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = rad ? rad(a, j / (S.length - 1)) : 1; const x = P(c, s.e) * s.w * k, y = P(q, s.e) * (q > 0 ? s.t : s.b) * k; pos.push(s.x + x, s.y + y, s.z + (shear ? shear(x, y, j / (S.length - 1)) : 0)); } });
  for (let j = 0; j < S.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; idx.push(a, b, a + seg, a + seg, b, b + seg); }
  if (!open) for (const j of [0, S.length - 1]) { const s = S[j], m = pos.length / 3; pos.push(s.x, s.y, s.z); for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; j ? idx.push(m, a, b) : idx.push(m, b, a); } }
  return finish(pos, idx, crease);
}
/** Tapered aerofoil panel between two stations, covering chord fractions c0..c1. */
function foil({ root, tip, th = 0.05, c0 = 0, c1 = 1, n = [0, 1, 0], s0 = 0, s1 = 1, span = 4 }) {
  const U = 9, pos = [], idx = [], N = V(...n).normalize(), t = (u) => 2.6 * Math.sqrt(Math.max(0, u)) * (1 - u) + 0.05 * u, M = U * 2 + 2;
  for (let j = 0; j <= span; j++) { const s = s0 + (s1 - s0) * j / span, L = (k) => root[k] + (tip[k] - root[k]) * s, ch = L('c'); for (let i = 0; i < M; i++) { const up = i <= U, u = c0 + (c1 - c0) * (up ? 1 - i / U : (i - U - 1) / U), h = t(u) * th * ch * 0.5 * (up ? 1 : -1); pos.push(L('x') + N.x * h, L('y') + N.y * h, L('z') + u * ch + N.z * h); } }
  for (let j = 0; j < span; j++) for (let i = 0; i < M; i++) { const a = j * M + i, b = j * M + (i + 1) % M; idx.push(a, b, a + M, a + M, b, b + M); }
  for (const j of [0, span]) for (let i = 0; i < U; i++) { const a = j * M + i, b = a + 1, c = j * M + M - 1 - i, d = c - 1; j ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
  return finish(pos, idx, 0.6);
}
const mirror = (o) => ({ ...o, x: -o.x });
const both = (f) => [1, -1].map(f);
const box = (w, h, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return stamp(g); };
const cyl = (r0, r1, l, x, y, z, seg = 16) => { const g = new THREE.CylinderGeometry(r0, r1, l, seg); g.rotateX(-Math.PI / 2); g.translate(x, y, z); return stamp(g); };

export const CONFIGS = {
  kestrel: { wing: { rx: 1.8, rz: -1.3, rc: 6.5, tx: 6.5, tz: 3.3, tc: 1.7, y: 0.12, ty: 0.02 }, stab: true, fin: { x: 1.72, y: 0.45, z: 3.7, c: 3.5, tx: 3.05, ty: 3.25, tz: 6.2, tc: 1.5 }, chine: 1.28, strake: true },
  bandit: { wing: { rx: 1.8, rz: -2.6, rc: 8.3, tx: 5.7, tz: 4.2, tc: 1.3, y: 0.05, ty: -0.1 }, canard: true, fin: { x: 1.75, y: 0.45, z: 3.4, c: 3.4, tx: 2.25, ty: 3.5, tz: 6.3, tc: 1.3 }, chine: 1.1 },
  bomber: { bomber: true, wing: { rx: 2, rz: -4, rc: 9, tx: 6.8, tz: 3, tc: 3, y: 0, ty: 0 } },
};

const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x3a2a10, transparent: true, opacity: 0.42, roughness: 0.04, metalness: 0.25, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.03, specularColor: 0xffd9a0, iridescence: 0.9, iridescenceIOR: 1.75, iridescenceThicknessRange: [190, 420] }); // gold radar film
const darkMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.8, metalness: 0.2 });
const ductMat = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide });
const gearMat = new THREE.MeshStandardMaterial({ color: 0x1f2422, roughness: 0.85 });
const handleMat = new THREE.MeshStandardMaterial({ color: 0xd8a512, roughness: 0.6 });
const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0x9a9fa2, roughness: 0.35, clearcoat: 0.8 });
const visorMat = new THREE.MeshStandardMaterial({ color: 0x120a04, roughness: 0.05, metalness: 0.9 });
const mslMat = new THREE.MeshStandardMaterial({ color: 0xc9ccca, roughness: 0.45, metalness: 0.15 });
const mslBand = new THREE.MeshStandardMaterial({ color: 0x5a5f62, roughness: 0.5, metalness: 0.3 });
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
const redNav = glow(9, 0.3, 0.2), greenNav = glow(0.3, 9, 1.4), whiteNav = glow(8, 8, 8), strip = glow(0.35, 0.75, 0.25), screen = glow(0.12, 0.7, 0.35);

let missileGeo;
export function missileGeometry() {
  if (missileGeo) return missileGeo;
  const body = [loft([{ z: -1.5, w: 0.012, t: 0.012, b: 0.012 }, { z: -1.36, w: 0.06, t: 0.06, b: 0.06 }, { z: -1.15, w: 0.085, t: 0.085, b: 0.085 }, { z: 1.4, w: 0.085, t: 0.085, b: 0.085 }, { z: 1.5, w: 0.065, t: 0.065, b: 0.065 }], { seg: 16, n: 2 })];
  const fins = [cyl(0.088, 0.088, 0.12, 0, 0, -0.95), cyl(0.088, 0.088, 0.05, 0, 0, 0.1)];
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a), p = (r) => ({ x: c * r, y: s * r }); fins.push(foil({ root: { ...p(0.07), z: 0.95, c: 0.5 }, tip: { ...p(0.33), z: 1.2, c: 0.25 }, th: 0.05, n: [-s, c, 0], span: 1 }), foil({ root: { ...p(0.07), z: -0.85, c: 0.24 }, tip: { ...p(0.25), z: -0.68, c: 0.08 }, th: 0.06, n: [-s, c, 0], span: 1 })); }
  return (missileGeo = { body: mergeGeometries(body), fins: mergeGeometries(fins) });
}
export function missileMesh() { const g = missileGeometry(), o = new THREE.Group(); o.add(new THREE.Mesh(g.body, mslMat), new THREE.Mesh(g.fins, mslBand)); return o; }

/** Builds an airframe. Returns a group with an `animate` hook for surfaces, nozzles and lights. */
export function buildAircraft(kind, scheme, hero = false) {
  const cfg = CONFIGS[kind], root = new THREE.Group(), paint = paintMaterial(scheme, cfg, hero);
  if (cfg.bomber) return buildBomber(root, paint);
  const skin = [], dark = [], duct = [], w = cfg.wing, e = cfg.chine;
  // fuselage and blended spine
  skin.push(loft([
    { z: -10.3, w: 0.02, t: 0.02, b: 0.02, y: -0.22 }, { z: -9.6, w: 0.21, t: 0.14, b: 0.15, y: -0.19, e }, { z: -8.5, w: 0.47, t: 0.31, b: 0.32, y: -0.12, e }, { z: -7.2, w: 0.72, t: 0.47, b: 0.48, y: -0.05, e }, { z: -5.6, w: 0.93, t: 0.6, b: 0.6, y: 0, e },
    { z: -3.8, w: 1.08, t: 0.74, b: 0.7, y: 0, e: 1.12 }, { z: -1.8, w: 1.3, t: 0.86, b: 0.76, y: 0 }, { z: 1, w: 1.55, t: 0.84, b: 0.76, y: 0, e: 0.9 }, { z: 4, w: 1.6, t: 0.66, b: 0.68, y: 0, e: 0.9 }, { z: 6.6, w: 1.15, t: 0.42, b: 0.42, y: 0, e: 0.95 }, { z: 8.6, w: 0.42, t: 0.14, b: 0.16, y: 0.02 }, { z: 9.3, w: 0.16, t: 0.05, b: 0.05, y: 0.03 }], { seg: 56, n: 7 }));
  skin.push(loft([{ z: -4.2, w: 0.42, t: 0.5, b: 0.3, y: 0.62 }, { z: -3.2, w: 0.5, t: 0.62, b: 0.3, y: 0.58 }, { z: -1, w: 0.5, t: 0.5, b: 0.3, y: 0.58 }, { z: 2, w: 0.42, t: 0.33, b: 0.3, y: 0.56 }, { z: 5.5, w: 0.2, t: 0.12, b: 0.2, y: 0.42 }, { z: 7, w: 0.05, t: 0.03, b: 0.1, y: 0.32 }], { seg: 28 }));
  both((s) => {
    const rake = (x, y, t) => (1 - t) * (y * -0.62 + s * x * 0.35);
    // caret intakes: raked outer cowl, then a darkening duct
    skin.push(loft([{ z: -3.7, x: s * 1.52, y: -0.12, w: 0.52, t: 0.58, b: 0.6, e: 0.32 }, { z: -2, x: s * 1.5, y: -0.1, w: 0.6, t: 0.62, b: 0.62, e: 0.4 }, { z: 1, x: s * 1.35, y: -0.05, w: 0.74, t: 0.62, b: 0.66, e: 0.6 }, { z: 4, x: s * 1.12, y: -0.03, w: 0.84, t: 0.7, b: 0.72, e: 0.85 }, { z: 7.3, x: s * 1.05, y: 0, w: 0.72, t: 0.72, b: 0.72, e: 1 }], { seg: 44, n: 5, open: true, shear: rake }));
    duct.push(loft([{ z: -3.7, x: s * 1.52, y: -0.12, w: 0.5, t: 0.56, b: 0.58, e: 0.32 }, { z: -2.9, x: s * 1.5, y: -0.1, w: 0.44, t: 0.5, b: 0.52, e: 0.4 }, { z: -0.6, x: s * 1.3, y: 0, w: 0.42, t: 0.42, b: 0.42, e: 0.9 }], { seg: 44, n: 3, open: true, shear: rake }));
    dark.push(cyl(0.44, 0.44, 0.05, s * 1.3, 0, -0.7, 24)); for (let i = 0; i < 14; i++) { const b = new THREE.BoxGeometry(0.04, 0.4, 0.05); b.rotateY(0.5); b.translate(0, 0.21, 0); b.rotateZ(i / 14 * 6.283); b.translate(s * 1.3, 0, -0.76); duct.push(stamp(b)); }
    skin.push(box(0.07, 0.95, 2.2, s * 0.99, -0.12, -2.5)); // boundary-layer splitter
    // chine running from the radome back into the wing root, shoulder tank, intake fairing vanes
    if (cfg.strake) skin.push(foil({ root: { x: s * 0.42, y: -0.1, z: -9.3, c: 4.9 }, tip: { x: s * 1.2, y: 0.02, z: -6, c: 2.6 }, th: 0.012, span: 4 }));
    skin.push(loft([{ z: -2.4, x: s * 0.86, y: 0.62, w: 0.03, t: 0.03, b: 0.1 }, { z: -1.4, x: s * 0.92, y: 0.62, w: 0.26, t: 0.2, b: 0.25 }, { z: 0.6, x: s * 1.02, y: 0.6, w: 0.38, t: 0.27, b: 0.3 }, { z: 3, x: s * 1.02, y: 0.56, w: 0.36, t: 0.24, b: 0.3 }, { z: 5, x: s * 0.98, y: 0.5, w: 0.16, t: 0.12, b: 0.2 }, { z: 5.7, x: s * 0.96, y: 0.46, w: 0.03, t: 0.03, b: 0.1 }], { seg: 22, n: 4 }));
    if (hero) { for (let i = 0; i < 4; i++) dark.push(box(0.3, 0.02, 0.09, s * 1.42, 0.6 - i * 0.004, -1.9 + i * 0.17)); skin.push(box(0.02, 0.13, 0.2, s * 0.52, 0.5, -7.05), cyl(0.012, 0.018, 0.42, s * 0.5, -0.3, -8.55, 8), box(0.02, 0.16, 0.24, s * 0.7, -0.78, 0.8)); for (let i = 0; i < 6; i++) skin.push(box(0.012, 0.05, 0.11, s * (2.3 + i * 0.34), 0.33 - i * 0.012, w.rz + 1.9 + i * 0.36)); } // vents, aerials, vortex generators
    // leading-edge extension, wing box
    const R = { x: s * w.rx, y: w.y, z: w.rz, c: w.rc }, T = { x: s * w.tx, y: w.ty, z: w.tz, c: w.tc };
    skin.push(foil({ root: { x: s * 0.72, y: 0.1, z: -5.9, c: 8 }, tip: { x: s * w.rx, y: w.y, z: w.rz, c: 4.6 }, th: 0.018, span: 3 }));
    skin.push(foil({ root: R, tip: T, th: 0.046, c0: 0.085, c1: 0.765, span: 6 }), foil({ root: R, tip: T, th: 0.046, c0: 0.765, s1: 0.1, span: 1 }), foil({ root: R, tip: T, th: 0.046, c0: 0.765, s0: 0.95, span: 1 }));
    skin.push(loft([{ z: w.tz - 0.7, x: s * (w.tx + 0.05), y: w.ty, w: 0.03, t: 0.04, b: 0.04 }, { z: w.tz - 0.2, x: s * (w.tx + 0.05), y: w.ty, w: 0.07, t: 0.08, b: 0.08 }, { z: w.tz + w.tc + 0.35, x: s * (w.tx + 0.05), y: w.ty, w: 0.06, t: 0.07, b: 0.07 }], { seg: 12, n: 2 }));
    for (const t of [0.36, 0.66]) { const x = s * (w.rx + (w.tx - w.rx) * t), z = w.rz + (w.tz - w.rz) * t, c = w.rc + (w.tc - w.rc) * t; skin.push(loft([{ z: z + c * 0.12, x, y: -0.16, w: 0.02, t: 0.2, b: 0.12 }, { z: z + c * 0.3, x, y: -0.16, w: 0.06, t: 0.2, b: 0.16 }, { z: z + c * 0.72, x, y: -0.16, w: 0.03, t: 0.2, b: 0.1 }], { seg: 12, n: 2 })); }
    const f = cfg.fin, F = { x: s * f.x, y: f.y, z: f.z, c: f.c }, G = { x: s * f.tx, y: f.ty, z: f.tz, c: f.tc }, fn = [-(f.ty - f.y), s * (f.tx - f.x), 0]; f.n = f.n || {}; f.n[s] = fn;
    skin.push(foil({ root: F, tip: G, th: 0.045, c1: 0.7, n: fn, span: 4 }), foil({ root: F, tip: G, th: 0.045, c0: 0.7, s1: 0.1, n: fn, span: 1 }), foil({ root: F, tip: G, th: 0.045, c0: 0.7, s0: 0.78, n: fn, span: 1 }));
    skin.push(loft([{ z: f.z - 0.5, x: s * f.x, y: f.y, w: 0.05, t: 0.05, b: 0.2 }, { z: f.z + 1, x: s * f.x, y: f.y, w: 0.2, t: 0.16, b: 0.35 }, { z: 7.7, x: s * f.x, y: 0.12, w: 0.22, t: 0.3, b: 0.3 }, { z: 9, x: s * f.x, y: 0.05, w: 0.03, t: 0.05, b: 0.05 }], { seg: 16, n: 4 }));
    if (cfg.canard) skin.push(foil({ root: { x: s * 0.85, y: 0.2, z: -5, c: 1.9 }, tip: { x: s * 2.7, y: 0.34, z: -3.6, c: 0.6 }, th: 0.04 }));
    skin.push(box(0.03, 0.2, 0.32, s * 0.38, -0.72, -5.4)); // blade aerials
    dark.push(box(0.012, 0.012, 0.35, s * w.tx * 0.9, w.ty, w.tz + w.tc * 1.1), box(0.012, 0.012, 0.35, s * w.tx * 0.75, w.ty, w.tz + w.tc * 1.3)); // static wicks
  });
  if (hero) { skin.push(loft([{ z: 7.4, w: 0.16, t: 0.08, b: 0.16, y: -0.1 }, { z: 9.6, w: 0.05, t: 0.05, b: 0.08, y: -0.08 }], { seg: 10, n: 2 })); dark.push(box(0.05, 0.05, 1.7, 0, -0.36, 7.4, -0.05), cyl(0.05, 0.05, 0.1, 0.62, -0.02, -8.02, 10)); } // brake-chute housing, arrestor hook
  skin.push(cyl(0.012, 0.03, 0.9, 0, -0.22, -10.6, 8), loft([{ z: -7.6, w: 0.02, t: 0.02, b: 0.02, y: 0.4 }, { z: -7.4, w: 0.11, t: 0.12, b: 0.1, y: 0.42 }, { z: -7.2, w: 0.1, t: 0.1, b: 0.1, y: 0.44 }], { seg: 12 }), box(0.03, 0.24, 0.3, 0, 1.18, -0.6), box(0.03, 0.18, 0.26, 0, -0.84, -1.5));
  dark.push(cyl(0.045, 0.045, 0.7, -0.62, 0.36, -5.7, 10), box(0.08, 0.02, 0.9, 0.62, 0.33, -5.2));
  for (let i = 0; i < 4; i++) dark.push(box(0.5, 0.015, 0.07, 0.55, 0.76 - i * 0.012, 0.4 + i * 0.16), box(0.5, 0.015, 0.07, -0.55, 0.76 - i * 0.012, 0.4 + i * 0.16));
  const add = (list, m, shadow = true) => { const k = new THREE.Mesh(mergeGeometries(list), m); k.castShadow = shadow; k.receiveShadow = hero; root.add(k); return k; };
  add(skin, paint); add(dark, darkMat, false); add(duct, ductMat, false);

  // cockpit: tub, seat, pilot, displays, then the tinted bubble
  if (hero) {
    add([box(0.6, 0.4, 2.1, 0, 0.28, -5.3), box(0.44, 0.9, 0.14, 0, 0.72, -4.62, 0.28), box(0.42, 0.14, 0.6, 0, 0.45, -4.95), box(0.56, 0.2, 0.4, 0, 0.58, -6.2, -0.5)], gearMat, false);
    add([loft([{ z: -5.12, w: 0.19, t: 0.3, b: 0.32, y: 0.72, e: 0.7 }, { z: -4.95, w: 0.25, t: 0.32, b: 0.34, y: 0.72, e: 0.7 }, { z: -4.78, w: 0.2, t: 0.3, b: 0.3, y: 0.72, e: 0.7 }], { seg: 20 }), box(0.12, 0.12, 0.5, 0.24, 0.62, -5.35, 0.3), box(0.12, 0.12, 0.5, -0.24, 0.62, -5.35, 0.3)], gearMat, false);
    add([box(0.05, 0.02, 0.16, 0.08, 0.5, -5.22), box(0.05, 0.02, 0.16, -0.08, 0.5, -5.22), box(0.2, 0.05, 0.06, 0, 1.24, -4.66)], handleMat, false); add([cyl(0.07, 0.07, 0.1, 0, 0.42, -7.3, 14)], glassMat, false);
    const hm = new THREE.SphereGeometry(0.17, 24, 18); hm.scale(1, 1.08, 1.12); hm.translate(0, 1.15, -4.98); add([stamp(hm)], helmetMat, false);
    const vs = new THREE.SphereGeometry(0.174, 24, 10, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.32, Math.PI * 0.32); vs.scale(1, 1.08, 1.14); vs.translate(0, 1.15, -4.985); add([stamp(vs)], visorMat, false);
    add([box(0.16, 0.12, 0.01, -0.17, 0.68, -5.98, -0.5), box(0.16, 0.12, 0.01, 0.17, 0.68, -5.98, -0.5), box(0.13, 0.09, 0.01, 0, 0.66, -5.98, -0.5)], screen, false);
    add([box(0.26, 0.22, 0.015, 0, 0.88, -6.1, 0.35)], glassMat, false);
  }
  const canopy = loft([{ z: -7.25, w: 0.06, t: 0.03, b: 0.1, y: 0.42 }, { z: -6.75, w: 0.34, t: 0.33, b: 0.1, y: 0.42, e: 0.95 }, { z: -5.9, w: 0.49, t: 0.78, b: 0.1, y: 0.42, e: 0.92 }, { z: -5, w: 0.54, t: 0.96, b: 0.1, y: 0.42, e: 0.92 }, { z: -4.2, w: 0.51, t: 0.86, b: 0.1, y: 0.44, e: 0.92 }, { z: -3.2, w: 0.4, t: 0.6, b: 0.1, y: 0.5 }, { z: -2.4, w: 0.2, t: 0.3, b: 0.1, y: 0.6 }], { seg: 40, n: 6, crease: 1 });
  add([canopy], hero ? glassMat : new THREE.MeshStandardMaterial({ color: 0x140e06, roughness: 0.06, metalness: 0.85 }), false);
  const hoop = (z, wd, h) => loft([{ z: z - 0.035, w: wd, t: h, b: 0.05, y: 0.43, e: 0.92 }, { z: z + 0.035, w: wd, t: h, b: 0.05, y: 0.43, e: 0.92 }], { seg: 40, n: 1, open: true });
  add([hoop(-6.05, 0.482, 0.735), hoop(-4.15, 0.515, 0.862)], new THREE.MeshStandardMaterial({ color: 0x3d464c, roughness: 0.5, side: THREE.DoubleSide }), false);

  // hinged surfaces
  const hinge = (geo, p, axis) => { geo.translate(-p.x, -p.y, -p.z); const m = new THREE.Mesh(geo, paint); m.position.copy(p); m.castShadow = true; m.receiveShadow = hero; m.userData.axis = axis.normalize(); root.add(m); return m; };
  const surf = both((s) => {
    const R = { x: s * w.rx, y: w.y, z: w.rz, c: w.rc }, T = { x: s * w.tx, y: w.ty, z: w.tz, c: w.tc }, at = (A, B, t, u) => V(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, A.z + (B.z - A.z) * t + u * (A.c + (B.c - A.c) * t));
    const flap = hinge(mergeGeometries([foil({ root: R, tip: T, th: 0.046, c0: 0.772, s0: 0.105, s1: 0.52, span: 2 }), foil({ root: R, tip: T, th: 0.046, c0: 0.772, s0: 0.53, s1: 0.945, span: 2 })]), at(R, T, 0.1, 0.77), at(R, T, 1, 0.77).sub(at(R, T, 0, 0.77)).multiplyScalar(s));
    const slat = hinge(foil({ root: R, tip: T, th: 0.046, c0: 0, c1: 0.082, s0: 0.03, s1: 0.96, span: 4 }), at(R, T, 0, 0.082), at(R, T, 1, 0.082).sub(at(R, T, 0, 0.082)).multiplyScalar(s));
    const f = cfg.fin, F = { x: s * f.x, y: f.y, z: f.z, c: f.c }, G = { x: s * f.tx, y: f.ty, z: f.tz, c: f.tc }, rudder = hinge(foil({ root: F, tip: G, th: 0.045, c0: 0.707, s0: 0.105, s1: 0.775, n: f.n[s], span: 2 }), at(F, G, 0.1, 0.7), at(F, G, 1, 0.7).sub(at(F, G, 0, 0.7)));
    let stab; if (cfg.stab) stab = hinge(foil({ root: { x: s * 1.92, y: 0.02, z: 5.9, c: 3.1 }, tip: { x: s * 4.7, y: -0.05, z: 8.1, c: 1.2 }, th: 0.04 }), V(s * 1.92, 0, 7.6), V(1, 0, 0));
    return { flap, rudder, stab, slat, s };
  });
  const plate = hinge(foil({ root: { x: -0.36, y: 0.93, z: 0.7, c: 2 }, tip: { x: 0.36, y: 0.93, z: 0.7, c: 2 }, th: 0.03, span: 2 }), V(0, 0.93, 0.75), V(1, 0, 0)); // dorsal air brake

  // engines
  const heat = { value: 0 }, noz = { value: 0 };
  const nm = new THREE.MeshStandardMaterial({ color: 0x6b625c, roughness: 0.36, metalness: 0.95, side: THREE.DoubleSide });
  nm.onBeforeCompile = (s) => { s.uniforms.uNoz = noz; s.uniforms.uHeat = heat; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNoz; varying float vNz;').replace('#include <begin_vertex>', 'vec3 transformed=position; vNz=position.z; transformed.xy*=1.+uNoz*clamp(position.z/1.4,0.,1.);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHeat; varying float vNz;').replace('#include <color_fragment>', 'diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.75,.55,.95),vec3(.35,.3,.3),smoothstep(.7,1.4,vNz)),smoothstep(.2,.8,vNz)); if(!gl_FrontFacing) diffuseColor.rgb*=.25;').replace('#include <emissivemap_fragment>', 'if(!gl_FrontFacing) totalEmissiveRadiance+=vec3(5.,1.5,.45)*uHeat*uHeat*smoothstep(1.5,.0,vNz);'); };
  const petals = (a) => 1 - 0.05 * Math.abs(Math.sin(a * 10)) ** 14; const ng = loft([{ z: 0, w: 0.74, t: 0.74, b: 0.74 }, { z: 0.35, w: 0.72, t: 0.72, b: 0.72 }, { z: 0.9, w: 0.63, t: 0.63, b: 0.63 }, { z: 1.45, w: 0.52, t: 0.52, b: 0.52 }], { seg: 120, n: 4, open: true, rad: petals, crease: 0.35 });
  const burn = new THREE.MeshBasicMaterial({ color: 0x000000 }), rim = new THREE.MeshBasicMaterial({ color: 0x000000 }), shroud = new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.42, metalness: 0.9, side: THREE.DoubleSide });
  const sg = loft([{ z: -0.35, w: 0.8, t: 0.8, b: 0.8 }, { z: 0.15, w: 0.79, t: 0.79, b: 0.79 }, { z: 0.62, w: 0.735, t: 0.735, b: 0.735 }], { seg: 96, n: 2, open: true, rad: (a) => 1 - 0.035 * Math.abs(Math.sin(a * 8)) ** 10, crease: 0.3 }); // outer shingles over the petals
  const hold = mergeGeometries([0.42, 0.25].map((r) => new THREE.TorusGeometry(r, 0.018, 6, 28)).concat(Array.from({ length: 8 }, (_, i) => { const b = new THREE.BoxGeometry(0.026, 0.44, 0.03); b.translate(0, 0.24, 0); b.rotateZ(i * Math.PI / 4); return b; })).map((g) => g.toNonIndexed())); // flame holder
  const engines = both((s) => { const m = new THREE.Mesh(ng, nm); m.position.set(s * 1.05, 0, 7.25); m.castShadow = true; root.add(m); const o = new THREE.Mesh(sg, shroud); o.position.copy(m.position); root.add(o); if (hero) { const h = new THREE.Mesh(hold, rim); h.position.set(s * 1.05, 0, 7.45); root.add(h); } const d = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), burn); d.position.set(s * 1.05, 0, 7.2); root.add(d); return V(s * 1.05, 0, 8.7); });

  // lights and stores
  const lamp = (m, x, y, z, r = 0.05) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m); o.position.set(x, y, z); root.add(o); return o; };
  lamp(redNav, -w.tx - 0.12, w.ty, w.tz); lamp(greenNav, w.tx + 0.12, w.ty, w.tz); const strobe = lamp(whiteNav, 0, 0.03, 9.35, 0.06);
  if (hero) both((s) => { const f = cfg.fin, t = 0.14, fs = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.8), strip), n = V(...f.n[s]).normalize(); for (const e of [-1, 1]) { const g = fs.clone(); g.position.set(s * (f.x + (f.tx - f.x) * t), f.y + (f.ty - f.y) * t, f.z + (f.tz - f.z) * t + 1.15).addScaledVector(n, e * 0.055); g.rotation.z = -s * Math.atan2(f.tx - f.x, f.ty - f.y); root.add(g); } });
  if (hero) both((s) => { const q = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.75), strip); q.position.set(s * 0.9, 0.18, -6.0); q.rotation.y = s * -0.13; root.add(q); });
  const stores = []; const hang = (x, y, z) => { const m = missileMesh(); m.position.set(x, y, z); root.add(m); stores.push(m); };
  for (const t of [0.36, 0.66]) both((s) => hang(s * (w.rx + (w.tx - w.rx) * t), -0.44, w.rz + (w.tz - w.rz) * t + 1.5)); both((s) => hang(s * (w.tx + 0.22), w.ty, w.tz + 0.6));
  const q = new THREE.Quaternion();
  return {
    root, engines, stores, tips: [V(-w.tx - 0.1, w.ty, w.tz + w.tc), V(w.tx + 0.1, w.ty, w.tz + w.tc)], length: 20,
    animate(t, c) {
      for (const u of surf) {
        u.flap.quaternion.setFromAxisAngle(u.flap.userData.axis, -(c.roll * u.s * -0.38 + c.pitch * 0.16)); u.rudder.quaternion.setFromAxisAngle(u.rudder.userData.axis, -c.yaw * 0.4 + (c.brake || 0) * u.s * 0.45);
        u.slat.quaternion.setFromAxisAngle(u.slat.userData.axis, (0.05 + 0.42 * Math.max(0, c.pitch)) * u.s);
        if (u.stab) u.stab.quaternion.copy(q.setFromAxisAngle(u.stab.userData.axis, -c.pitch * 0.36 + c.roll * u.s * 0.12));
      }
      plate.quaternion.setFromAxisAngle(plate.userData.axis, -0.95 * (c.brake || 0)); const lamp = 0.12 + shared.uNight.value * 1.3; strip.color.setRGB(0.3 * lamp, 0.95 * lamp, 0.34 * lamp);
      heat.value = 0.12 + 0.28 * c.throttle + c.ab * 0.8; noz.value = c.ab * 0.24 - (1 - c.ab) * c.throttle * 0.1; const k = 0.15 + c.throttle * 0.75 + c.ab * 13; burn.color.setRGB(k, k * 0.42, k * 0.2); rim.color.setRGB(k * 0.32, k * 0.1, k * 0.04); strobe.visible = t % 1.3 < 0.07;
    },
  };
}

function buildBomber(root, paint) {
  const g = [loft([{ z: -9, w: 0.1, t: 0.05, b: 0.05 }, { z: -7, w: 1.4, t: 0.7, b: 0.5, e: 1.2 }, { z: -3, w: 2.8, t: 1.5, b: 0.9, e: 1.2 }, { z: 2, w: 3.4, t: 1.3, b: 0.9, e: 1.2 }, { z: 6.5, w: 2.4, t: 0.35, b: 0.3, e: 1.2 }, { z: 8, w: 1, t: 0.05, b: 0.05 }], { seg: 40, n: 5 })];
  both((s) => { g.push(foil({ root: { x: s * 1.5, y: 0.1, z: -6.2, c: 12.5 }, tip: { x: s * 7, y: 0.05, z: -0.6, c: 5.2 }, th: 0.13, span: 5 }), foil({ root: { x: s * 7, y: 0.05, z: -0.6, c: 5.2 }, tip: { x: s * 20, y: 0.6, z: 11.5, c: 2.2 }, th: 0.09, span: 6 }), loft([{ z: -2.6, x: s * 4, y: 0.75, w: 0.9, t: 0.35, b: 0.4, e: 0.6 }, { z: 0, x: s * 4, y: 0.7, w: 1.1, t: 0.6, b: 0.5, e: 0.8 }, { z: 4.8, x: s * 4, y: 0.3, w: 0.9, t: 0.25, b: 0.3 }], { seg: 24 })); });
  const m = new THREE.Mesh(mergeGeometries(g), paint); root.add(m);
  const c = new THREE.Mesh(loft([{ z: -6.7, w: 0.4, t: 0.1, b: 0.1, y: 0.6 }, { z: -5.6, w: 0.95, t: 0.55, b: 0.2, y: 0.7 }, { z: -4, w: 0.8, t: 0.7, b: 0.2, y: 0.85 }], { seg: 24 }), visorMat); root.add(c);
  const burn = glow(7, 2.6, 1); both((s) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.1), burn); b.position.set(s * 4, 0.35, 5); root.add(b); });
  for (const [mat, x] of [[redNav, -20.2], [greenNav, 20.2]]) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat); o.position.set(x, 0.6, 12); root.add(o); }
  return { root, engines: [V(-4, 0.35, 5), V(4, 0.35, 5)], stores: [], tips: [V(-20, 0.6, 13.5), V(20, 0.6, 13.5)], length: 34, animate() {} };
}
