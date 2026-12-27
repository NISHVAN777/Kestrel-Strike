import * as THREE from 'three';

// Surface kinds understood by the city shader.
export const K = { GLASS: 0, WALL: 1, ROOF: 2, METAL: 3, STONE: 4, TILE: 5, SHOP: 6, GREEN: 7, WHITE: 8, BLANK: 9, FLAT: 10 };

/** Small architectural modeller: footprints are lists of [x, z] in metres, extruded into walls, slabs and roofs. */
export class Kit {
  constructor() { this.p = []; this.n = []; this.k = []; }
  tri(a, b, c, na, nb, nc, ua, ub, uc, k) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; // wind every face to match its normal so back faces can be culled
    if ((uy * wz - uz * wy) * (na[0] + nb[0] + nc[0]) + (uz * wx - ux * wz) * (na[1] + nb[1] + nc[1]) + (ux * wy - uy * wx) * (na[2] + nb[2] + nc[2]) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; [ub, uc] = [uc, ub]; }
    this.p.push(...a, ...b, ...c); this.n.push(...na, ...nb, ...nc); this.k.push(ua, k, ub, k, uc, k); }
  /** Walls between two rings. y may be a function of the point, for sloping tops. */
  wall(a, y0, b, y1, k) {
    const n = a.length, Y = (y, p) => (typeof y === 'function' ? y(p) : y), e = [], u = [0];
    for (let i = 0; i < n; i++) { const p = a[i], q = a[(i + 1) % n], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; e.push([dz / l, -dx / l]); u.push(u[i] + l); }
    const vn = (i, j) => { const A = e[i], B = e[j]; if (A[0] * B[0] + A[1] * B[1] < 0.8) return A; const x = A[0] + B[0], z = A[1] + B[1], l = Math.hypot(x, z); return [x / l, z / l]; };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, A = [a[i][0], Y(y0, a[i]), a[i][1]], B = [a[j][0], Y(y0, a[j]), a[j][1]], C = [b[j][0], Y(y1, b[j]), b[j][1]], D = [b[i][0], Y(y1, b[i]), b[i][1]];
      const h = Math.max(0.01, D[1] - A[1]), s = ((a[i][0] - b[i][0]) * e[i][0] + (a[i][1] - b[i][1]) * e[i][1]) / h, up = (v) => { const l = Math.hypot(1, s); return [v[0] / l, s / l, v[1] / l]; };
      const n0 = up(vn(i, (i + n - 1) % n)), n1 = up(vn(i, j)); this.tri(A, C, B, n0, n1, n1, u[i], u[i + 1], u[i + 1], k); this.tri(A, D, C, n0, n0, n1, u[i], u[i], u[i + 1], k);
    }
    return this;
  }
  cap(r, y, k, up = 1) {
    const Y = (p) => (typeof y === 'function' ? y(p) : y), v = r.map((p) => [p[0], Y(p), p[1]]);
    for (const f of THREE.ShapeUtils.triangulateShape(r.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      let [a, b, c] = f.map((i) => v[i]); const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; let N = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx]; if (N[1] * up < 0) { [b, c] = [c, b]; N = N.map((q) => -q); }
      const l = Math.hypot(...N) || 1; N = N.map((q) => q / l); this.tri(a, b, c, N, N, N, a[0], b[0], c[0], k);
    }
    return this;
  }
  prism(r, y0, y1, k, top = K.ROOF) { this.wall(r, y0, r, y1, k); if (top !== null) this.cap(r, y1, top); return this; }
  /** `plain` kits skip thin trim: the distant version of a tower on phones. */
  slab(r, y0, y1, k) { return this.plain ? this : this.wall(r, y0, r, y1, k).cap(r, y1, k).cap(r, y0, k, -1); }
  box(x, y, z, w, h, d, k, top = k) { return this.prism(move(rect(w, d), x, z), y, y + h, k, top); }
  cyl(x, y, z, r0, r1, h, k, seg = 14, top = k) { const a = move(ring(r0 * 2, r0 * 2, seg), x, z), b = move(ring(r1 * 2, r1 * 2, seg), x, z); this.wall(a, y, b, y + h, k); if (r1 > 0.05) this.cap(b, y + h, top); return this; }
  /** Thin straight member between two points, for masts, braces and rails. */
  bar(a, b, t, k) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize(), s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), q = new THREE.Vector3().crossVectors(s, d).normalize(), c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => s.clone().multiplyScalar(i * t / 2).addScaledVector(q, j * t / 2));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, N = c[i].clone().add(c[j]).normalize().toArray(), P = [A.clone().add(c[i]), A.clone().add(c[j]), B.clone().add(c[j]), B.clone().add(c[i])].map((v) => v.toArray()); const w = new THREE.Vector3().subVectors(P1(P[1]), P1(P[0])).cross(new THREE.Vector3().subVectors(P1(P[2]), P1(P[0]))).dot(P1(N)); if (w > 0) { this.tri(P[0], P[1], P[2], N, N, N, 0, 0, 0, k); this.tri(P[0], P[2], P[3], N, N, N, 0, 0, 0, k); } else { this.tri(P[0], P[2], P[1], N, N, N, 0, 0, 0, k); this.tri(P[0], P[3], P[2], N, N, N, 0, 0, 0, k); } }
    return this;
  }
  /** Gabled roof over a w x d rectangle, ridge along z. */
  gable(x, y, z, w, d, h, over = 0.6, k = K.TILE) {
    const a = w / 2 + over, c = d / 2 + over, e = y - over * h / (w / 2), q = [[x - a, e, z - c], [x + a, e, z - c], [x + a, e, z + c], [x - a, e, z + c], [x, y + h, z - c], [x, y + h, z + c]], l = Math.hypot(h, w / 2), nx = h / l, ny = w / 2 / l, L = [-nx, ny, 0], R = [nx, ny, 0];
    this.tri(q[0], q[5], q[4], L, L, L, 0, d, 0, k); this.tri(q[0], q[3], q[5], L, L, L, 0, d, d, k); this.tri(q[1], q[4], q[5], R, R, R, 0, 0, d, k); this.tri(q[1], q[5], q[2], R, R, R, 0, d, d, k);
    const f = [0, 0, -1], b = [0, 0, 1]; this.tri([x - w / 2, y, z - d / 2], [x, y + h - 0.1, z - d / 2], [x + w / 2, y, z - d / 2], f, f, f, 0, w / 2, w, K.BLANK); this.tri([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x, y + h - 0.1, z + d / 2], b, b, b, 0, w, w / 2, K.BLANK); return this;
  }
  hip(r, y, h, inset, k = K.TILE, over = 0.7) { const o = grow(r, over), t = grow(r, -inset); this.wall(o, y - 0.3, t, y + h, k).cap(t, y + h, k).cap(o, y - 0.3, K.STONE, -1); return this; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 2)); return g; }
}
const P1 = (a) => new THREE.Vector3(...a);

export const orient = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? r.reverse() : r; };
export const rect = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
export const ring = (w, d, n = 28) => orient(Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * w / 2, Math.sin(a) * d / 2]; }));
export const round = (w, d, r, n = 4) => { const o = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; o.push([sx * (w / 2 - r) + Math.cos(a) * r, sz * (d / 2 - r) + Math.sin(a) * r]); } return orient(o); };
export const chamfer = (w, d, c) => round(w, d, c, 1);
export const notch = (w, d, c) => { const a = w / 2, b = d / 2; return orient([[-a + c, -b], [a - c, -b], [a - c, -b + c], [a, -b + c], [a, b - c], [a - c, b - c], [a - c, b], [-a + c, b], [-a + c, b - c], [-a, b - c], [-a, -b + c], [-a + c, -b + c]]); };
export const ell = (w, d, t) => orient([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, -d / 2 + t], [-w / 2 + t, -d / 2 + t], [-w / 2 + t, d / 2], [-w / 2, d / 2]]);
export const cee = (w, d, t) => orient([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [w / 2 - t, d / 2], [w / 2 - t, -d / 2 + t], [-w / 2 + t, -d / 2 + t], [-w / 2 + t, d / 2], [-w / 2, d / 2]]);
export const move = (r, x, z) => r.map((p) => [p[0] + x, p[1] + z]);
export const spin = (r, a, s = 1) => { const c = Math.cos(a) * s, q = Math.sin(a) * s; return r.map((p) => [p[0] * c - p[1] * q, p[0] * q + p[1] * c]); };
export const scale = (r, x, z = x) => r.map((p) => [p[0] * x, p[1] * z]);
/** Move every edge outward by d. */
export const grow = (r, d) => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], n = (s, t) => { const x = t[0] - s[0], z = t[1] - s[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; }, m = n(a, p), q = n(p, b), k = 1 + m[0] * q[0] + m[1] * q[1]; return [p[0] + (m[0] + q[0]) / Math.max(k, 0.3) * d, p[1] + (m[1] + q[1]) / Math.max(k, 0.3) * d]; });
