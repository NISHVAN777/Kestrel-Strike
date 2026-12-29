import * as THREE from 'three';
import { P } from './particles.js';

const MAX = 320, rand = (a, b) => a + Math.random() * (b - a), M = new THREE.Matrix4(), S = new THREE.Vector3(), dq = new THREE.Quaternion(), C = new THREE.Color(), c0 = new THREE.Vector3();
/** Colour of the ground thrown up by blasts on the current map. */
export function setEarth(c) { TINT.earth.splice(0, 3, ...c.map((v) => v * 0.42)); }
export const TINT = { concrete: [0.3, 0.28, 0.25], brick: [0.28, 0.12, 0.08], glass: [0.16, 0.22, 0.24], metal: [0.1, 0.11, 0.12], earth: [0.12, 0.09, 0.06], burnt: [0.025, 0.022, 0.02] };

/** Solid wreckage: instanced chunks plus whole pieces of aircraft, each with its own spin, bounce and smoke trail. */
export class Debris {
  constructor(scene, particles, ground) {
    this.scene = scene; this.fx = particles; this.ground = ground; this.list = []; this.wrecks = []; this.cache = new Map();
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, seen = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join(); if (!seen.has(k)) seen.set(k, rand(0.55, 1.15)); const s = seen.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s); } g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.1 }), MAX); this.mesh.frustumCulled = false; this.mesh.count = 0; for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, C.setRGB(1, 1, 1)); scene.add(this.mesh);
  }
  clear() { this.list.length = 0; this.mesh.count = 0; this.wrecks.forEach((w) => this.scene.remove(w.mesh)); this.wrecks.length = 0; }
  /** Throw n chunks from p. dir biases the spray; trail is the share that burns and smokes on the way down. */
  throw(p, n, speed, size, tint, { v = null, dir = null, trail = 0, up = 0.35 } = {}) {
    for (let i = 0; i < n; i++) {
      if (this.list.length >= MAX) this.list.shift(); const a = rand(0, 6.283), y = rand(-0.4, 1), r = Math.sqrt(Math.max(0, 1 - y * y)), k = speed * (0.25 + 0.75 * Math.random()), s = size * (0.35 + Math.random() ** 3 * 1.5), t = Array.isArray(tint[0]) ? tint[Math.random() * tint.length | 0] : tint, flat = Math.random(), l = rand(0.7, 1.25);
      this.list.push({ p: p.clone(), v: new THREE.Vector3(Math.cos(a) * r * k, (y + up) * k, Math.sin(a) * r * k).add(v || c0).addScaledVector(dir || c0, k * 0.6), q: new THREE.Quaternion().random(), w: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), spin: rand(2, 14), s: [s, s * (flat < 0.4 ? 0.16 : rand(0.4, 0.9)), s * (flat > 0.75 ? 0.2 : rand(0.5, 1))], life: rand(5, 9), c: [t[0] * l, t[1] * l, t[2] * l], trail: Math.random() < trail ? rand(0.6, 2.2) : 0, n: 0 });
    }
  }
  /** Cut an airframe into nose, body, tail and wings (once per type) and let the pieces fly apart. */
  pieces(craft) {
    const key = craft.t.model; if (this.cache.has(key)) return this.cache.get(key); let src = null; craft.model.root.children.forEach((m) => { if (m.isMesh && m.geometry.attributes.objP && (!src || m.geometry.attributes.position.count > src.geometry.attributes.position.count)) src = m; }); if (!src) { this.cache.set(key, []); return []; }
    const A = src.geometry.attributes, wide = key === 'bomber' ? 6.5 : 2, cut = [[], [], [], [], []], N = A.position.count; for (let i = 0; i < N; i += 3) { const x = (A.position.getX(i) + A.position.getX(i + 1) + A.position.getX(i + 2)) / 3, z = (A.position.getZ(i) + A.position.getZ(i + 1) + A.position.getZ(i + 2)) / 3; cut[x < -wide ? 0 : x > wide ? 1 : z < -3 ? 2 : z > 4 ? 3 : 4].push(i); }
    const out = cut.filter((l) => l.length > 6).map((l) => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(A)) { const d = new Float32Array(l.length * 3 * a.itemSize); l.forEach((i, j) => { for (let k = 0; k < 3 * a.itemSize; k++) d[j * 3 * a.itemSize + k] = a.array[i * a.itemSize + k]; }); g.setAttribute(n, new THREE.BufferAttribute(d, a.itemSize)); } g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); return { g, c }; }); this.cache.set(key, out); return out;
  }
  breakUp(craft) {
    const mat = craft.model.root.children.reduce((a, m) => (m.isMesh && m.geometry.attributes.objP && (!a || m.geometry.attributes.position.count > a.geometry.attributes.position.count) ? m : a), null)?.material; for (const { g, c } of this.pieces(craft)) {
      const mesh = new THREE.Mesh(g, mat); mesh.position.copy(c).applyQuaternion(craft.q).add(craft.p); mesh.quaternion.copy(craft.q); this.scene.add(mesh); const out = mesh.position.clone().sub(craft.p).normalize(); this.wrecks.push({ mesh, p: mesh.position, q: mesh.quaternion, v: craft.v.clone().multiplyScalar(rand(0.55, 0.85)).addScaledVector(out, rand(14, 38)).add(new THREE.Vector3(rand(-14, 14), rand(-4, 22), rand(-14, 14))), w: new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize(), spin: rand(1.6, 6), life: 14, burn: rand(2.5, 6) }); if (this.wrecks.length > 24) this.scene.remove(this.wrecks.shift().mesh);
    }
  }
  update(dt, hit) {
    const fx = this.fx; let n = 0; this.list = this.list.filter((d) => {
      d.life -= dt; if (d.life <= 0) return false; if (!d.rest) { d.v.y -= 14 * dt; d.v.multiplyScalar(Math.exp(-0.16 * dt)); d.p.addScaledVector(d.v, dt); d.q.premultiply(dq.setFromAxisAngle(d.w, d.spin * dt)); const h = this.ground(d.p.x, d.p.z); if (d.p.y < h + 0.3) { if (h <= 0) { if (d.s[0] > 0.7) fx.splash(d.p, 4, 0.3); return false; } d.p.y = h + 0.3; if (d.v.y < -9 && d.s[0] > 1) fx.emit(P.DUST, d.p.x, d.p.y, d.p.z, rand(-3, 3), 3, rand(-3, 3), 1.6, 1, 5); d.v.y = Math.abs(d.v.y) * 0.32; d.v.x *= 0.55; d.v.z *= 0.55; d.spin *= 0.55; if (d.v.lengthSq() < 5) d.rest = true; } }
      if (d.trail > 0) { d.trail -= dt; if (++d.n % 2 === 0) fx.emit(P.SMOKE, d.p.x, d.p.y, d.p.z, d.v.x * 0.1, d.v.y * 0.1, d.v.z * 0.1, 1.5, 0.5, 3); if (d.n % 3 === 0) fx.emit(P.FIRE, d.p.x, d.p.y, d.p.z, d.v.x * 0.4, d.v.y * 0.4, d.v.z * 0.4, 0.35, 0.5, 1.3); }
      const k = Math.min(1, d.life); this.mesh.setMatrixAt(n, M.compose(d.p, d.q, S.set(d.s[0] * k, d.s[1] * k, d.s[2] * k))); this.mesh.setColorAt(n, C.setRGB(...d.c)); n++; return true;
    });
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
    this.wrecks = this.wrecks.filter((w) => {
      w.life -= dt; w.burn -= dt; w.v.y -= 11 * dt; w.v.multiplyScalar(Math.exp(-0.22 * dt)); w.p.addScaledVector(w.v, dt); w.q.premultiply(dq.setFromAxisAngle(w.w, w.spin * dt));
      if (w.burn > 0) { const v = w.v; fx.emit(P.SMOKE, w.p.x, w.p.y, w.p.z, v.x * 0.15 + rand(-2, 2), v.y * 0.15, v.z * 0.15 + rand(-2, 2), 3, 1.6, 8); if (Math.random() < 0.7) fx.emit(P.FIRE, w.p.x, w.p.y, w.p.z, v.x * 0.7, v.y * 0.7, v.z * 0.7, 0.5, 1.6, 4); }
      const h = this.ground(w.p.x, w.p.z); if (w.p.y < h + 1 || w.life <= 0) { if (w.life > 0) hit(w.p, h <= 0); this.scene.remove(w.mesh); return false; } return true;
    });
  }
}
