import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY } from '../core/glsl.js';
import { shared, material, rng } from '../core/gfx.js';

const FACADE = /* glsl */ `
in vec3 vW, vL, vN; in vec4 vD; flat in vec3 vS; out vec4 o;
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); float dist=distance(uCam,vW); float seed=vD.y, st=vD.z;
  float hr=hash12(vec2(seed*977.,3.)), hg=hash12(vec2(seed*977.,7.)); vec3 col, emis=vec3(0); float glass=0., rough=.8;
  vec3 wall = mix(mix(vec3(.42,.38,.33),vec3(.30,.31,.33),hr), mix(vec3(.36,.22,.16),vec3(.55,.53,.49),hr), step(.6,hg));
  if(N.y>.5){ col=vec3(.16,.16,.165)*(.7+.6*texture(uNoiseTex,vL.xz/17.).r); vec2 e=vS.xz*.5-abs(vL.xz); col=mix(wall*.9,col,step(.8,min(e.x,e.y)));
    if(vS.x>30.&&hr>.72){ float r=length(vL.xz); float H=step(abs(abs(vL.x)-2.2),.5)*step(abs(vL.z),4.)+step(abs(vL.z),.5)*step(abs(vL.x),2.4); col=mix(col,vec3(.75),clamp(step(abs(r-8.),.4)+H*step(r,6.),0.,1.)); } }
  else {
    float u = st>1.5 ? atan(vL.z,vL.x)*vS.x*.5 : (abs(N.x)>abs(N.z)?vL.z:vL.x); vec2 cell = st<.5 ? vec2(3.4,3.5) : (st<1.5 ? vec2(1.7,3.9) : vec2(2.4,3.9));
    vec2 q=vec2(u,vL.y+vS.y*.5)/cell, id=floor(q), f=fract(q); vec2 fw=fwidth(q); float aa=clamp(1.4-max(fw.x,fw.y)*1.5,0.,1.);
    vec2 b = st<.5 ? vec2(.24,.26) : vec2(.05,.11); vec2 e=smoothstep(b-fw*.5,b+fw*.5+.001,f)*smoothstep(b-fw*.5,b+fw*.5+.001,1.-f);
    float win=mix((1.-2.*b.x)*(1.-2.*b.y), e.x*e.y, aa); float band = st>.5 && mod(id.y,12.)>10.5 ? 0. : 1.; win*=band;
    vec3 tint = mix(vec3(.05,.09,.12),vec3(.10,.085,.06),step(.65,hr)); tint=mix(tint,vec3(.04,.10,.09),step(.8,hg));
    // a coarser rhythm of bays and spandrels keeps facades readable from far away
    vec2 Q=q/vec2(st<.5?5.:6.,st<.5?6.:8.), Fw=fwidth(Q), F2=fract(Q); float ab=clamp(1.5-max(Fw.x,Fw.y)*2.,0.,1.); vec2 pier=smoothstep(vec2(.10,.07)+Fw,vec2(.10,.07)-Fw*.2,F2); float rib=max(pier.x,pier.y*(st<.5?.4:1.))*ab; win*=1.-rib*.9;
    float pan=hash12(floor(Q)+floor(seed*911.)); vec3 frame = st<.5 ? wall*(.85+.25*texture(uNoiseTex,vec2(u,vL.y)/31.).r) : mix(vec3(.16,.17,.185),vec3(.45,.45,.46),hg);
    float r=hash12(id+floor(seed*4096.)); float litP=mix(.02,.46,uNight)*(.5+hr); float lit=mix(step(1.-litP*1.2,pan)*.38*ab+litP*.12, step(1.-litP,r)*(.35+.65*hash12(id*3.1+9.)), aa);
    col=mix(frame,tint*mix(.2,.55,pan),win)*mix(1.,.75+.5*pan,ab*.6); glass=win; rough=mix(.75,.12+.05*r,win);
    emis=mix(vec3(1.,.66,.34),vec3(.72,.85,1.),step(.72,fract(r*7.3)))*lit*win*(.10+.62*uNight);
    if(vL.y+vS.y*.5<5. && st>.4 && vW.y<14.) emis+=vec3(1.,.72,.42)*.5*uNight*win;
    N=normalize(N+vec3(r-.5,hash12(id+77.)-.5,hash12(id+31.)-.5)*.022*win*aa);
  }
  float low=clamp((vW.y-7.)/70.,0.,1.); float ao=mix(.42,1.,low); float sh=texture(uLandTex,vW.xz/WORLD+.5).z; sh=mix(sh,1.,smoothstep(60.,260.,vW.y))*cloudShadow(vW)*cityShadow(vW+N*7.);
  float nl=max(dot(N,uSunDir),0.); vec3 c=col*(nl*sh*uSunColor/PI+ao*mix(uAmbGround,uAmbSky,N.y*.5+.5));
  if(glass>0.){ vec3 R=reflect(-V,N); float F=(.05+.10*hr)+.8*pow(1.-max(dot(N,V),0.),5.); vec3 env=skyColor(R,1.8);
    // parallax-free city occlusion: reflections near street level see other buildings
    float occ=smoothstep(-.05,.35,R.y+low*.5); env=mix(vec3(.10,.10,.11)*(uAmbSky+uSunColor*.12),env,occ); c+=env*F*glass*mix(.45,1.,low)*(.7+.6*hash12(vec2(floor(seed*777.),floor(vL.y/31.))))+uSunColor*sh*ggx(N,V,uSunDir,rough+.05,.08)*glass; }
  o=vec4(c+emis*1.3,1.);
}`;

const VERT = /* glsl */ `in vec3 iPos,iScl; in vec4 iDat; out vec3 vW,vL,vN; out vec4 vD; flat out vec3 vS;
void main(){ vL=position*iScl; vS=iScl; vD=iDat; vN=normal; vW=iPos+vL+vec3(0,iScl.y*.5,0); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;

export class City {
  constructor() {
    this.scene = new THREE.Group(); this.grid = new Map(); this.extra = [];
    this.beacons = []; this.generate(); this.buildBridge(); this.buildShips();
  }

  generate() {
    const R = rng(20261), boxes = [], cyl = [], B = CITY.block, map = new Uint8Array(64 * 64), H = new Float32Array(512 * 512);
    const add = (list, x, z, y, w, h, d, seed, style) => {
      list.push([x, y, z, w, h, d, 0, seed, style, 0]);
      const x0 = Math.floor(((x - w / 2 - CITY.x) / 4096 + 0.5) * 512), x1 = Math.ceil(((x + w / 2 - CITY.x) / 4096 + 0.5) * 512), z0 = Math.floor(((z - d / 2 - CITY.z) / 4096 + 0.5) * 512), z1 = Math.ceil(((z + d / 2 - CITY.z) / 4096 + 0.5) * 512);
      for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) if (i >= 0 && j >= 0 && i < 512 && j < 512) H[j * 512 + i] = Math.max(H[j * 512 + i], y + h);
      if (h > 4) this.collider(x, z, w / 2, d / 2, y, y + h);
    };
    for (let bj = -20; bj < 20; bj++) for (let bi = -20; bi < 20; bi++) {
      const cx = (bi + 0.5) * B, cz = (bj + 0.5) * B, d = Math.hypot(cx, cz); if (d > CITY.r - 105) continue;
      const wx = CITY.x + cx, wz = CITY.z + cz, dt = Math.hypot(cx - 60, cz - 780), core = Math.exp(-((dt / 560) ** 2)) + 0.45 * Math.exp(-((Math.hypot(cx + 720, cz + 250) / 330) ** 2));
      const k = R(), landmark = bi === 0 && bj === 8, park = !landmark && (k < 0.09 || (bi >= 3 && bi <= 5 && bj >= 3 && bj <= 5));
      map[(bj + 32) * 64 + bi + 32] = park ? 0 : 128 + k * 120; if (park) continue;
      const base = CITY.h, L = 66;
      if (landmark) {
        let y = base; for (const [w, h] of [[60, 70], [50, 95], [40, 90], [28, 70], [14, 38]]) { add(boxes, wx, wz, y, w, h, w, 0.31, 1); y += h; }
        add(cyl, wx, wz, y, 3, 62, 3, 0.2, 2); this.beacons.push([wx, y + 63, wz]); continue;
      }
      if (R() < core * 1.15) {
        const seed = R(), h = 70 + (90 + 190 * R()) * Math.min(1, core * 1.15), type = R();
        if (type < 0.2) { const w = 34 + R() * 20; add(cyl, wx, wz, base, w, h, w, seed, 2); add(cyl, wx, wz, base + h, w * 0.55, 9, w * 0.55, seed, 2); }
        else if (type < 0.6) { let y = base, w = 46 + R() * 18, dd = 40 + R() * 22; const n = 2 + (R() * 3 | 0); for (let i = 0; i < n; i++) { const hh = h * [0.5, 0.28, 0.16, 0.1][i]; add(boxes, wx + (R() - 0.5) * 4, wz, y, w, hh, dd, seed, 1); y += hh; w *= 0.78; dd *= 0.8; } add(boxes, wx, wz, y, 1.4, 34, 1.4, seed, 0); this.beacons.push([wx, y + 35, wz]); }
        else if (type < 0.78) { add(boxes, wx, wz, base, L, 16, L, seed, 0); add(boxes, wx - 17, wz - 6, base + 16, 24, h, 34, seed, 1); add(boxes, wx + 17, wz + 6, base + 16, 24, h * 0.86, 34, seed, 1); }
        else { const w = 36 + R() * 20, dd = 34 + R() * 20; add(boxes, wx, wz, base, w, h, dd, seed, 1); add(boxes, wx + 4, wz, base + h, w * 0.5, 7, dd * 0.5, seed, 0); if (h > 190) this.beacons.push([wx, base + h + 9, wz]); }
        for (let i = 0; i < 2; i++) add(boxes, wx + (i ? 28 : -28), wz + 30, base, 9, 6 + R() * 8, 9, R(), 0);
      } else {
        const n = R() < 0.55 ? 2 : 3, s = L / n, tall = 10 + 26 * Math.min(1, core * 2 + 0.25);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          if (R() < 0.1) continue; const w = s * (0.66 + R() * 0.26), dd = s * (0.66 + R() * 0.26), h = tall * (0.45 + R()), x = wx + (i + 0.5) * s - L / 2, z = wz + (j + 0.5) * s - L / 2, seed = R();
          add(boxes, x, z, base, w, h, dd, seed, R() < 0.2 ? 1 : 0); if (R() < 0.5) add(boxes, x + w * 0.15, z, base + h, w * 0.3, 3.2, dd * 0.3, seed, 0);
        }
      }
    }
    const cm = new THREE.DataTexture(map, 64, 64, THREE.RedFormat); cm.needsUpdate = true; this.map = cm;
    const ht = new THREE.DataTexture(H, 512, 512, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true; this.heights = H; shared.uCityH.value = ht;
    const mat = material({ vert: VERT, frag: FACADE });
    const inst = (geo, list) => {
      const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal);
      const put = (name, o, n) => { const a = new Float32Array(list.length * n); list.forEach((b, i) => { for (let k = 0; k < n; k++) a[i * n + k] = b[o + k]; }); g.setAttribute(name, new THREE.InstancedBufferAttribute(a, n)); };
      put('iPos', 0, 3); put('iScl', 3, 3); put('iDat', 6, 4); g.instanceCount = list.length;
      const m = new THREE.Mesh(g, mat); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CITY.x, 150, CITY.z), 2000); this.scene.add(m);
    };
    inst(new THREE.BoxGeometry(1, 1, 1), boxes); inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 28), cyl);
    this.count = boxes.length + cyl.length;
  }

  collider(x, z, hw, hd, y0, y1) {
    const c = [x - hw, x + hw, z - hd, z + hd, y0, y1];
    for (let j = Math.floor((z - hd) / 128); j <= Math.floor((z + hd) / 128); j++) for (let i = Math.floor((x - hw) / 128); i <= Math.floor((x + hw) / 128); i++) { const k = i * 4096 + j; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(c); }
  }
  /** Rooftop (or street) height at a world position. */
  roof(x, z) { const i = ((x - CITY.x) / 4096 + 0.5) * 512 | 0, j = ((z - CITY.z) / 4096 + 0.5) * 512 | 0; return Math.max(CITY.h, this.heights[j * 512 + i] || 0); }
  hit(p, r = 0) {
    const l = this.grid.get(Math.floor(p.x / 128) * 4096 + Math.floor(p.z / 128)); if (!l) return false;
    return l.some((c) => p.x > c[0] - r && p.x < c[1] + r && p.z > c[2] - r && p.z < c[3] + r && p.y > c[4] - r && p.y < c[5] + r);
  }

  buildBridge() {
    const g = [], box = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); g.push(b); };
    const Z = -500, X0 = 1680, X1 = 3640, T = [2200, 3120], D = 58, TOP = 196; this.bridge = { x: 2660, z: Z };
    const deck = (x) => 9 + (D - 9) * Math.min(1, Math.min(x - X0, X1 - x) / 420);
    for (let x = X0; x < X1; x += 40) {
      const y0 = deck(x), y1 = deck(x + 40), b = new THREE.BoxGeometry(40.6, 3.2, 26); b.rotateZ(Math.atan2(y1 - y0, 40)); b.translate(x + 20, (y0 + y1) / 2, Z); g.push(b);
      for (const s of [-13, 13]) { const r = new THREE.BoxGeometry(40.6, 0.5, 0.5); r.rotateZ(Math.atan2(y1 - y0, 40)); r.translate(x + 20, (y0 + y1) / 2 + 3, Z + s); g.push(r); }
      if (y0 < D - 2 && x > X0 + 40) for (const s of [-9, 9]) box(4, y0 + 24, 4, x, y0 / 2 - 12, Z + s);
      this.collider(x + 20, Z, 21, 14, (y0 + y1) / 2 - 5, (y0 + y1) / 2 + 3);
    }
    for (const x of T) {
      for (const s of [-16, 16]) { box(9, TOP + 40, 7, x, TOP / 2 - 20, Z + s); this.collider(x, Z + s, 5, 4, -20, TOP); }
      for (const y of [D + 34, D + 78, TOP - 4]) { box(6, 7, 32, x, y, Z); this.collider(x, Z, 3, 16, y - 4, y + 4); }
      box(20, 14, 52, x, 1, Z); this.beacons.push([x, TOP + 4, Z - 16], [x, TOP + 4, Z + 16]);
    }
    const span = (a, ya, b, yb, sag, hang) => {
      for (const s of [-14, 14]) {
        const pts = []; for (let i = 0; i <= 28; i++) { const t = i / 28; pts.push(new THREE.Vector3(a + (b - a) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), Z + s)); }
        g.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 1.25, 6).toNonIndexed());
        if (hang) for (let i = 1; i < 56; i++) { const t = i / 56, x = a + (b - a) * t, y = ya + (yb - ya) * t - sag * 4 * t * (1 - t), d = deck(x); if (y - d > 2) box(0.7, y - d, 0.7, x, (y + d) / 2, Z + s); }
      }
    };
    span(T[0], TOP, T[1], TOP, TOP - D - 8, true); span(X0 + 60, 20, T[0], TOP, 26, true); span(T[1], TOP, X1 - 60, 20, 26, true);
    const m = new THREE.Mesh(mergeGeometries(g.map((x) => { const n = x.index ? x.toNonIndexed() : x; n.deleteAttribute('uv'); return n; })), new THREE.MeshStandardMaterial({ color: 0xa33a22, roughness: 0.55, metalness: 0.15 }));
    this.scene.add(m);
  }

  buildShips() {
    const R = rng(8), geos = [], C = new THREE.Color();
    const paint = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); C.set(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    this.ships = [[-900, 2300, 0.5], [2100, 1700, 2.2], [-3300, 1500, 1.1], [3300, 4300, 0.1], [900, 5200, 2.8], [-5200, 6200, 0.7]];
    this.ships.forEach(([x, z, rot], si) => {
      const parts = [], bx = (w, h, d, px, py, pz, c) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(px, py, pz); parts.push(paint(b, c)); };
      const s = new THREE.Shape(); s.moveTo(-14, -95); s.lineTo(14, -95); s.lineTo(15, 60); s.quadraticCurveTo(12, 90, 0, 108); s.quadraticCurveTo(-12, 90, -15, 60); s.closePath();
      const hull = new THREE.ExtrudeGeometry(s, { depth: 17, bevelEnabled: false }); hull.rotateX(Math.PI / 2); hull.translate(0, 11, 0); parts.push(paint(hull, si % 2 ? 0x1d3a52 : 0x5a1f1a));
      const cols = [0xb5482f, 0x2f6f8f, 0xc9a13b, 0x56724a, 0xb9b9b4, 0x8a4a2a];
      for (let k = 0; k < 10; k++) for (let i = 0; i < 4; i++) { const h = 1 + (R() * 5 | 0); for (let y = 0; y < h; y++) bx(6, 2.7, 13, -9.6 + i * 6.4, 12.4 + y * 2.8, 62 - k * 13.6, cols[R() * 6 | 0]); }
      bx(26, 26, 12, 0, 24, -80, 0xd8d8d2); bx(32, 3, 9, 0, 36, -78, 0xd8d8d2); bx(5, 10, 5, 0, 42, -84, 0x333333);
      const g = mergeGeometries(parts); g.rotateY(rot); g.translate(x, 0, z); geos.push(g); this.collider(x, z, 40, 40, -5, 34);
    });
    this.scene.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
  }
}
