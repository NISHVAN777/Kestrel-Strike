import * as THREE from 'three';
import { CITY } from '../core/glsl.js';
import { shared, device, material, rng, smooth } from '../core/gfx.js';
import { Kit, orient, rect, ring, round, chamfer, move } from './kit.js';

// Ship surfaces
const H = { HULL: 0, DECK: 1, WHITE: 2, BOX: 3, DARK: 4, BRIGHT: 5, SAIL: 6, PLAIN: 7 };

/** Waterplane outline of a ship: square stern, parallel sides, curved bow. t = 0 keel, 1 deck. */
function outline(L, W, t) {
  const w = W / 2 * (0.62 + 0.38 * smooth(0, 0.45, t)), a = L * 0.2, b = L / 2 * (0.9 + 0.1 * t), p = 1.5 + 1.1 * t, top = [], n = 9;
  for (let i = 0; i <= n; i++) { const u = i / n; top.push([a + (b - a) * u, w * Math.max(0.012, 1 - u ** p)]); }
  const stern = -L / 2 * (0.93 + 0.07 * t), side = [[stern, w * 0.86], [stern + L * 0.05, w], ...top]; return orient([...side, ...side.slice().reverse().map(([x, z]) => [x, -z])]);
}
function hull(k, L, W, keel, deck, sheer = 0) {
  const lv = [0, 0.3, 0.62, 1], y = (t) => (p) => keel + (deck - keel) * t + sheer * t * smooth(0.1, 0.5, p[0] / L) ** 2;
  for (let i = 0; i < 3; i++) k.wall(outline(L, W, lv[i]), y(lv[i]), outline(L, W, lv[i + 1]), y(lv[i + 1]), H.HULL);
  const o = outline(L, W, 1), top = y(1), rail = (p) => top(p) + 1.1 + (p[0] > L * 0.3 ? 1.6 : 0); k.cap(o, top, H.DECK); k.wall(o, top, o, rail, H.HULL); const q = o.map(([x, z]) => [x * 0.992, z * 0.985]); k.wall(q.slice().reverse(), top, q.slice().reverse(), rail, H.HULL); return (x) => top([x, 0]);
}
const stack = (k, x, y, z, w, h, d, id) => { const s = k.k.length; k.box(x, y, z, w, h, d, H.BOX); for (let i = s; i < k.k.length; i += 2) k.k[i] = id; };
const mastPole = (k, x, y, z, h) => { k.cyl(x, y, z, 0.35, 0.14, h, H.PLAIN, 6); k.bar([x, y + h * 0.7, z - 2.4], [x, y + h * 0.7, z + 2.4], 0.18, H.PLAIN); k.box(x, y + h * 0.82, z, 0.4, 0.5, 2.6, H.PLAIN); };
function house(k, x, y, L, W, floors) { // accommodation block with bridge wings, funnel and lifeboats
  k.prism(move(chamfer(L, W * 0.8, 1), x, 0), y, y + floors * 3, H.WHITE, H.DECK); for (let i = 1; i <= floors; i++) k.slab(move(rect(L + 1.8, W * 0.86), x, 0), y + i * 3 - 0.12, y + i * 3 + 0.12, H.PLAIN);
  const t = y + floors * 3; k.prism(move(chamfer(L * 0.62, W * 1.02, 0.8), x + L * 0.14, 0), t, t + 3.2, H.WHITE, H.DECK); mastPole(k, x + L * 0.1, t + 3.2, 0, 9); k.cyl(x - L * 0.1, t + 3.2, 3, 0.9, 0.9, 1.6, H.PLAIN, 10);
  k.wall(move(round(6, 5, 2, 3), x - L * 0.85, 0), y, move(round(4.6, 4, 1.6, 3), x - L * 0.92, 0), t + 1, H.BRIGHT).cap(move(round(4.6, 4, 1.6, 3), x - L * 0.92, 0), t + 1, H.DARK); for (const s of [-1, 1]) { k.wall(move(round(7, 2.4, 1.1, 3), x, s * W * 0.45), y + 5, move(round(7.4, 2.7, 1.2, 3), x, s * W * 0.45), y + 7.4, H.BRIGHT); k.cap(move(round(7.4, 2.7, 1.2, 3), x, s * W * 0.45), y + 7.4, H.BRIGHT); }
}

const FLEET = {
  container(k, R) { const L = 236, W = 34, d = hull(k, L, W, -9, 13, 5); house(k, -L * 0.33, 13, 13, W, 8); for (const [a, b] of [[-0.23, 0.36], [-0.47, -0.42]]) for (let x = L * a; x < L * b; x += 13.6) { const wide = x > L * 0.24 ? 0.72 : 1, base = 2 + (R() * 4 | 0), y = d(x) + 1; k.box(x, y - 1, 0, 12.4, 1, W * 0.92 * wide, H.DARK); for (let j = -5; j <= 5; j++) { if (Math.abs(j) / 5 > wide) continue; const n = Math.max(1, base + (R() * 3 | 0) - 1); stack(k, x, y, j * 2.75, 12.2, n * 2.6, 2.45, R() * 900 | 0); } } mastPole(k, L * 0.45, d(L * 0.45), 0, 12); return { L, W, hp: 4, tops: [[-0.5, 0.42, 30], [-0.4, -0.27, 46], [0.42, 0.5, 20]], speed: 8, color: [0.035, 0.075, 0.14] }; },
  tanker(k) { const L = 210, W = 36, d = hull(k, L, W, -9, 10, 4); house(k, -L * 0.38, 10, 14, W, 6); for (const z of [-2.2, -0.8, 0.8, 2.2]) k.bar([-L * 0.28, 12, z], [L * 0.38, 12, z], 0.55, H.PLAIN); for (let x = -L * 0.26; x < L * 0.38; x += 12) { k.box(x, 10, 0, 0.5, 2, 7, H.PLAIN); for (const s of [-1, 1]) k.cyl(x, 10, s * 11, 1.3, 1.3, 1, H.DARK, 10); } for (const s of [-1, 1]) { k.cyl(8, 10, s * 6, 0.7, 0.5, 12, H.BRIGHT, 8); k.bar([8, 22, s * 6], [22, 17, s * 6], 0.7, H.BRIGHT); } k.bar([-8, 14, -W * 0.45], [-8, 14, W * 0.45], 0.9, H.PLAIN); mastPole(k, L * 0.44, d(L * 0.44), 0, 13); return { L, W, hp: 3, tops: [[-0.5, 0.5, 15], [-0.45, -0.32, 34]], speed: 7, color: [0.20, 0.045, 0.03] }; },
  cruise(k) { const L = 250, W = 32, d = hull(k, L, W, -8, 13, 4); for (let i = 0; i < 9; i++) { const l = L * (0.8 - i * 0.035), x = -L * 0.04 - i * 2.6; k.wall(move(round(l, W * (i > 6 ? 0.7 : 0.94), 5, 4), x, 0), 13 + i * 3.1, move(round(l, W * (i > 6 ? 0.7 : 0.94), 5, 4), x, 0), 16.1 + i * 3.1, H.WHITE); k.slab(move(round(l + 1.8, W * (i > 6 ? 0.76 : 1), 5.6, 4), x, 0), 15.9 + i * 3.1, 16.2 + i * 3.1, H.PLAIN); } k.wall(move(round(13, 8, 3, 4), -L * 0.24, 0), 41, move(round(9, 6, 2.4, 4), -L * 0.265, 0), 54, H.BRIGHT).cap(move(round(9, 6, 2.4, 4), -L * 0.265, 0), 54, H.DARK); k.box(0, 41, 0, 26, 0.7, 9, H.BRIGHT); mastPole(k, L * 0.12, 41, 0, 14); for (let x = -L * 0.3; x < L * 0.24; x += 15) for (const s of [-1, 1]) { const q = move(round(10, 3, 1.4, 3), x, s * W * 0.5); k.wall(q, 17, q, 19.6, H.BRIGHT).cap(q, 19.6, H.PLAIN); } return { L, W, hp: 5, tops: [[-0.5, 0.5, 18], [-0.42, 0.32, 42]], speed: 9, color: [0.72, 0.74, 0.76] }; },
  freighter(k, R) { const L = 150, W = 24, d = hull(k, L, W, -7, 9, 4); house(k, -L * 0.37, 9, 11, W, 5); for (let i = 0; i < 4; i++) { const x = -L * 0.2 + i * 25; k.box(x, 9, 0, 18, 1.8, W * 0.66, H.DARK); if (i < 3) { k.cyl(x + 12.5, 9, 0, 1.3, 1, 15, H.BRIGHT, 10); k.box(x + 12.5, 21, 0, 3.4, 3, 3.4, H.BRIGHT); k.bar([x + 12.5, 23, 0], [x - 7, 31, 2], 0.9, H.BRIGHT); k.bar([x - 7, 31, 2], [x - 7, 12, 2], 0.15, H.DARK); } } mastPole(k, L * 0.44, d(L * 0.44), 0, 10); return { L, W, hp: 2.6, tops: [[-0.5, 0.5, 13], [-0.46, -0.3, 28]], speed: 7, color: [0.05, 0.14, 0.10] }; },
  yacht(k) { const L = 17, W = 4.8; hull(k, L, W, -1.4, 1.7, 0.5); k.wall(move(round(6, 2.8, 1, 3), 0.4, 0), 1.7, move(round(5, 2.2, 0.8, 3), 0, 0), 2.9, H.WHITE).cap(move(round(5, 2.2, 0.8, 3), 0, 0), 2.9, H.PLAIN); k.cyl(1.4, 1.7, 0, 0.12, 0.07, 20, H.PLAIN, 6); k.bar([1.4, 3.4, 0], [-6.4, 3.4, 0.9], 0.16, H.PLAIN);
    const sail = (a, b, c) => { const N = [0.08, 0.05, 1], M = N.map((v) => -v), m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, 1.1]; for (const n of [N, M]) for (const [p, q] of [[a, b], [b, c], [c, a]]) k.tri(p, q, m, n, n, n, 0, 0, 0, H.SAIL); }; sail([1.3, 3.6, 0], [-6.2, 3.7, 0.9], [1.3, 21, 0]); sail([1.6, 19.5, 0], [8, 2.6, 0], [1.8, 3, 1]); return { L, W, hp: 0.4, tops: [[-0.5, 0.5, 5], [-0.1, 0.2, 21]], speed: 4.5, color: [0.7, 0.71, 0.72], small: true }; },
};

const SHIP_VERT = /* glsl */ `in vec2 aK; out vec3 vW,vN,vL,vM; flat out vec2 vK; void main(){ vL=position; vM=normal; vK=aK; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const SHIP_FRAG = /* glsl */ `in vec3 vW,vN,vL,vM; flat in vec2 vK; out vec4 o; uniform vec3 uHull; uniform float uSoot;
void main(){ int k=int(vK.y+.5); vec3 N=normalize(vN),V=normalize(uCam-vW); vec3 col,em=vec3(0); float rough=.6,gl=0.; vec2 q=abs(vM.z)>.5?vL.xy:vL.zy; float n=texture(uNoiseTex,q/vec2(7.,31.)).r, g=texture(uNoiseTex,vL.xz/9.).r, dist=distance(uCam,vW);
  if(k==${H.HULL}){ col=mix(uHull,vec3(.24,.10,.055),smoothstep(.60,.82,n)*.75)*(.75+.5*n); col=mix(col,vec3(.55),smoothstep(.12,.05,abs(vL.y-1.9))); if(vL.y<1.8) col=vec3(.23,.045,.03)*(.6+.8*n); float s=min(fract(vL.x/9.),fract(vL.y/2.8)*.31); col*=1.-.16*smoothstep(.012,.0,s)*smoothstep(700.,120.,dist); }
  else if(k==${H.DECK}) col=mix(vec3(.17,.075,.05),vec3(.12,.14,.13),step(.5,uHull.r))*(.6+.8*g);
  else if(k==${H.WHITE}){ vec2 c=vec2(abs(vM.z)>.5?vL.x:vL.z,vL.y-13.)/vec2(2.3,3.05), f=fract(c); float w=step(.2,f.x)*step(f.x,.8)*step(.36,f.y)*step(f.y,.76)*step(abs(vM.y),.4); w=mix(.24*step(abs(vM.y),.4),w,smoothstep(900.,250.,dist)); float r=hash12(floor(c)+7.); col=mix(vec3(.70,.70,.68)*(.75+.4*n),vec3(.03,.045,.055),w); em=vec3(1.,.78,.48)*w*step(1.-uNight*.8,r)*1.1*(1.-uSoot); gl=w; }
  else if(k==${H.BOX}){ float tier=floor((vL.y-14.)/2.6), r=hash12(vec2(vK.x,tier*7.+1.)); col=vec3[7](vec3(.30,.05,.03),vec3(.035,.10,.21),vec3(.42,.17,.04),vec3(.06,.18,.11),vec3(.42,.41,.39),vec3(.13,.15,.17),vec3(.45,.33,.05))[int(r*6.99)]*(.65+.6*n); float u=abs(vM.z)>.5?vL.x:vL.z; col*=1.-.22*step(.5,fract(u/.55))*smoothstep(350.,60.,dist); col*=1.-.5*smoothstep(.93,1.,abs(fract((vL.y-14.)/2.6)*2.-1.)); }
  else if(k==${H.DARK}) col=vec3(.055,.06,.065)*(.7+.6*g); else if(k==${H.BRIGHT}) col=vec3(.60,.22,.035)*(.75+.4*n); else if(k==${H.SAIL}) col=vec3(.78,.76,.70); else col=vec3(.55,.55,.53)*(.75+.4*n);
  col*=mix(1.,.10,uSoot*smoothstep(.25,.6,n+uSoot*.4)); if(k!=${H.HULL}) em+=vec3(3.,.7,.1)*uSoot*smoothstep(.60,.8,texture(uNoiseTex,vL.xz/17.+uTime*.06).r);
  float nl=k==${H.SAIL}?abs(dot(N,uSunDir))*.6+.3:max(dot(N,uSunDir),0.), sh=cloudShadow(vW)*(nl>0.?texture(uLandTex,vW.xz/WORLD+.5).z:1.);
  vec3 c=col*(nl*sh*uSunColor/PI+mix(uAmbGround+uAmbSky*.15,uAmbSky,N.y*.5+.5)+blastLight(vW,N)); c+=uSunColor*sh*ggx(N,V,uSunDir,mix(rough,.12,gl),.04)*.6; vec3 R=reflect(-V,N); c+=skyColor(R,2.)*(gl*.35+.03)*(.1+.9*pow(1.-max(dot(N,V),0.),4.)); o=vec4(c+em,1.); }`;

const CARS = {
  vert: /* glsl */ `in vec2 aK; in vec4 iCar; out vec3 vW,vN; flat out vec2 vK; flat out float vS;
    void main(){ int q=int(iCar.z+.5); vec2 d=vec2[4](vec2(1,0),vec2(0,1),vec2(-1,0),vec2(0,-1))[q], r=vec2(-d.y,d.x), b=iCar.xy; vS=iCar.w; vK=aK;
      float big=step(.90,vS); vec3 p=position*mix(vec3(1.),vec3(2.1,1.9,1.18),big)*1.12; p.y+=.02*sin(uTime*11.+vS*50.); vW=vec3(b.x+d.x*p.x+r.x*p.z,7.05+p.y,b.y+d.y*p.x+r.y*p.z); vN=vec3(d.x*normal.x+r.x*normal.z,normal.y,d.y*normal.x+r.y*normal.z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
  frag: /* glsl */ `in vec3 vW,vN; flat in vec2 vK; flat in float vS; out vec4 o; void main(){ int k=int(vK.y+.5); vec3 N=normalize(vN),V=normalize(uCam-vW),em=vec3(0); vec3 col=vec3[7](vec3(.55),vec3(.04),vec3(.22,.23,.25),vec3(.36,.03,.025),vec3(.03,.08,.22),vec3(.50,.36,.04),vec3(.60,.58,.54))[int(vS*6.99)]; if(k==1) col=vec3(.02,.025,.03); if(k==2) col=vec3(.012);
      if(k==3){ col=vec3(.5); em=vec3(1.,.86,.62)*(.15+7.*uNight); } if(k==4){ col=vec3(.2,.01,.01); em=vec3(1.,.05,.02)*(.1+3.5*uNight); }
      float nl=max(dot(N,uSunDir),0.), sh=cityShadow(vW+vec3(0,1,0))*cloudShadow(vW); vec3 c=col*(nl*sh*uSunColor/PI+mix(uAmbGround,uAmbSky,N.y*.5+.5)*.8+vec3(1.,.6,.28)*uNight*.3+blastLight(vW,N)); if(k<2) c+=skyColor(reflect(-V,N),2.)*(.04+.5*pow(1.-max(dot(N,V),0.),4.))+uSunColor*sh*ggx(N,V,uSunDir,.25,.05); o=vec4(c+em,1.); }`,
};

const BIRDS = {
  vert: /* glsl */ `in float aW; out float vD; out vec3 vN; const vec3 F[4]=vec3[4](vec3(300.,46.,1500.),vec3(1950.,60.,300.),vec3(-1500.,70.,1500.),vec3(200.,120.,-300.));
    void main(){ float i=float(gl_InstanceID); int f=gl_InstanceID%4; vec2 r=hash22(vec2(i,3.)), q=hash22(vec2(i,9.)); float w=(.10+.05*r.x)*(f%2==0?1.:-1.), a=uTime*w+float(f)*2.+q.x*1.5, R=90.+70.*q.y+40.*sin(uTime*.07+float(f)); vec3 c=F[f]+vec3(cos(uTime*.021+float(f)),0.,sin(uTime*.017))*160.;
      vec3 b=c+vec3(cos(a)*R,14.*sin(uTime*.4+r.y*6.)+r.x*26.,sin(a)*R); vec3 d=normalize(vec3(-sin(a)*sign(w),.05*cos(uTime*.4+r.y*6.),cos(a)*sign(w))), s=normalize(cross(d,vec3(0,1,0))); float gl=smoothstep(-.2,.5,sin(uTime*.5+r.y*20.)), fl=sin(uTime*(8.+3.*r.x)+i)*gl*.8+.14; vec3 p=position; p.y+=abs(p.x)*fl*aW; vec3 u=cross(s,d); s=normalize(s+u*.35*sign(w)); vN=u; vec3 W=b+s*p.x+u*p.y+d*p.z; vD=distance(W,uCam); gl_Position=vD>1500.?vec4(2.,2.,2.,0.):projectionMatrix*viewMatrix*vec4(W,1.); }`,
  frag: `in float vD; in vec3 vN; out vec4 o; void main(){ o=vec4(vec3(.62,.63,.65)*(uAmbSky*.9+uSunColor*.13),1.); }`,
};

const CARMAX = 3500, FAR = 1300;
/** Everything that moves by itself: shipping, road traffic and sea birds. */
export class Life {
  constructor(terrain, map) { this.terrain = terrain; this.map = map; this.scene = new THREE.Group(); this.ships = []; this.build(); this.traffic(); this.gulls(); this.settle(); this.reset(); }
  /** Move in after a change of map: new roads for the cars, open water for every ship that fits. */
  change(map) { this.map = map; this.roads(); this.settle(); this.reset(); }
  settle() {
    const R = rng(5 + this.map.id + this.map.area * 31); this.birds.visible = this.map.id !== 3; for (const s of this.ships) { s.off = true; s.sink = 0; }
    for (const s of this.ships) for (let i = 0; i < 90; i++) { const at = i ? [(R() - 0.5) * 13000, -1500 + R() * 9500, R() * 6.28] : s.first; [s.x, s.z] = at; if (this.blocked(s, 0, 0) || (!s.small && [0, 1.6, 3.1, 4.7].filter((k) => this.blocked(s, at[2] + k, 380)).length > 1)) continue; s.home = at; s.off = false; break; }
  }

  build() {
    const R = rng(9), geo = {}; for (const [k, f] of Object.entries(FLEET)) { const kit = new Kit(), m = f(kit, R); geo[k] = { m, g: kit.geometry() }; }
    for (const [kind, x, z, a] of [['container', -900, 2500, 0.5], ['cruise', 2100, 1900, 2.2], ['freighter', -3300, 1700, 1.1], ['tanker', 3300, 4300, 0.1], ['container', 900, 5200, 2.8], ['yacht', 500, 2150, 0.3], ['yacht', -1500, 3300, 4], ['yacht', 2450, 1000, 1.6]]) {
      const { m, g } = geo[kind], u = { uHull: { value: new THREE.Vector3(...m.color) }, uSoot: { value: 0 } }, mesh = new THREE.Mesh(g, material({ vert: SHIP_VERT, frag: SHIP_FRAG, uniforms: u })); mesh.rotation.order = 'YXZ'; this.scene.add(mesh); this.ships.push({ ...m, kind, mesh, u, max: m.hp, home: [x, z, a], first: [x, z, a], p: mesh.position, phase: R() * 6 });
    }
  }
  reset() { for (const s of this.ships) { [s.x, s.z, s.a] = s.home; s.hp = s.max; s.sink = 0; s.turn = 0; s.v = s.speed; s.u.uSoot.value = 0; s.mesh.visible = !s.off; } this.update(0); }
  blocked(s, a, d) { const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; return this.terrain.height(x, z) > (s.small ? -9 : -16) || Math.hypot(x - CITY.x, z - CITY.z) < this.map.town + 80 + s.L * 0.6 || Math.max(Math.abs(x), Math.abs(z)) > 9000 || (this.map.bridge && Math.abs(z + 500) < 160 && x > 1500 && x < 3800) || this.ships.some((o) => o !== s && !o.off && o.sink < 40 && Math.hypot(o.x - x, o.z - z) < (o.L + s.L) * 0.75); }
  update(dt) {
    const t = shared.uTime.value; this.ships.forEach((s, i) => {
      if (s.off || s.sink > 60) { s.mesh.visible = false; shared.uShips.value[i].w = 0; return; }
      const look = s.small ? 90 : 420; if (dt && !s.sink && (s.scan = (s.scan || 0) - dt) < 0) { s.scan = 0.4; s.want = 0; if (this.blocked(s, s.a, look) || this.blocked(s, s.a, look * 0.55)) { for (const k of [0.3, 0.6, 1, 1.5, 2.2, 3.1]) { if (!this.blocked(s, s.a + k, look)) { s.want = 1; break; } if (!this.blocked(s, s.a - k, look)) { s.want = -1; break; } } s.want ||= 1; } }
      s.turn += ((s.want || 0) * (s.small ? 0.16 : 0.045) - s.turn) * Math.min(1, dt * 0.6); if (s.sink) { s.v *= Math.exp(-dt * 0.12); s.sink += dt; } s.a += s.turn * dt * (s.v / s.speed); s.x += Math.cos(s.a) * s.v * dt; s.z += Math.sin(s.a) * s.v * dt;
      const k = s.small ? 3 : 1, dn = smooth(3, 60, s.sink), m = s.mesh; m.position.set(s.x, Math.sin(t * 0.55 * k + s.phase) * (s.small ? 0.35 : 0.5) - dn * (s.L * 0.3 + 40), s.z); m.rotation.set(Math.sin(t * 0.42 * k + s.phase * 2) * (s.small ? 0.07 : 0.013) + s.turn * 0.5 + dn * 0.45 + (s.small ? 0.16 : 0), -s.a, Math.sin(t * 0.5 * k + s.phase) * (s.small ? 0.045 : 0.007) + dn * 0.32);
      s.u.uSoot.value += (1 - s.hp / s.max - s.u.uSoot.value) * Math.min(1, dt * 1.5); shared.uShips.value[i].set(s.x, s.z, s.a, dn > 0.5 ? 0 : s.L * (s.v / s.speed));
    });
  }
  shipAt(p, r = 0) { if (p.y > 62) return null; for (const s of this.ships) { if (s.off || s.sink > 14) continue; const dx = p.x - s.x, dz = p.z - s.z; if (Math.abs(dx) > s.L || Math.abs(dz) > s.L) continue; const c = Math.cos(s.a), q = Math.sin(s.a), l = dx * c + dz * q, w = dz * c - dx * q; if (Math.abs(w) < s.W / 2 + r && s.tops.some(([a, b, y]) => l > a * s.L - r && l < b * s.L + r && p.y < y + r)) return s; } return null; }
  /** Damage a ship; true when this blow sinks it. */
  strike(s, power) { if (s.sink) return false; s.hp = Math.max(0, s.hp - power); if (s.hp > 0) return false; s.sink = 0.01; return true; }

  traffic() {
    const k = new Kit(), body = move(chamfer(4.4, 1.8, 0.35), 0, 0); k.wall(body, 0.28, body, 0.85, 0); k.cap(body, 0.85, 0); const a = move(rect(2.5, 1.66), -0.2, 0), b = move(rect(1.7, 1.4), -0.25, 0); k.wall(a, 0.85, b, 1.42, 1).cap(b, 1.42, 0); for (const x of [-1.35, 1.35]) k.box(x, 0, 0, 0.66, 0.6, 1.84, 2); for (const z of [-0.62, 0.62]) { k.box(2.18, 0.52, z, 0.14, 0.2, 0.4, 3); k.box(-2.18, 0.56, z, 0.14, 0.18, 0.4, 4); }
    const g = new THREE.InstancedBufferGeometry(), q = k.geometry(); for (const n of ['position', 'normal', 'aK']) g.setAttribute(n, q.attributes[n]); this.carA = new THREE.InstancedBufferAttribute(new Float32Array(CARMAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iCar', this.carA); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CITY.x, 8, CITY.z), 1800); this.carMesh = new THREE.Mesh(g, material(CARS)); this.scene.add(this.carMesh); this.roads();
  }
  roads() {
    const R = rng(31), out = [], T = this.map.town - 130; for (let i = -17; i <= 17; i++) for (let ax = 0; ax < 2; ax++) { const c = i * CITY.block; if (Math.abs(c) > T - 90) continue; const L = Math.sqrt(T ** 2 - c * c), busy = 0.07 + 0.17 * Math.exp(-((i / 7) ** 2)); for (const dir of [0, 2]) for (const lane of [2.4, 6.7]) for (let s = -L; s < L - 10; s += 11) if (R() < busy) out.push({ c, s: s + R() * 3, L, q: ax + dir, lane, seed: R(), v: 10.5 + 4.5 * ((c * 0.37 + dir * 1.7 + lane * 3.1 + ax * 0.6) % 1 + 1) % 1 }); }
    this.cars = out;
  }
  /** Drive every car, but hand the GPU only those near the camera. */
  drive(cam) {
    const t = shared.uTime.value, A = this.carA.array, REACH = !device.lite ? FAR : shared.uRich.value ? 850 : 550, R2 = REACH * REACH; let n = 0; const near = cam.y < 1500 && Math.hypot(cam.x - CITY.x, cam.z - CITY.z) < 3300; if (near) for (const k of this.cars) {
      const back = k.q > 1 ? -1 : 1, z = k.q & 1, side = CITY[z ? 'x' : 'z'] + k.c - cam[z ? 'x' : 'z']; if (side > REACH || side < -REACH) continue; const s = ((k.s + back * k.v * t + k.L) % (2 * k.L) + 2 * k.L) % (2 * k.L) - k.L, x = CITY.x + (z ? k.c - back * k.lane : s), y = CITY.z + (z ? s : k.c + back * k.lane), dx = x - cam.x, dz = y - cam.z; if (dx * dx + dz * dz + cam.y * cam.y > R2) continue; if (n < CARMAX) { A[n * 4] = x; A[n * 4 + 1] = y; A[n * 4 + 2] = k.q; A[n * 4 + 3] = k.seed; n++; } }
    this.carMesh.geometry.instanceCount = n; this.carMesh.visible = n > 0; if (n) { this.carA.clearUpdateRanges(); this.carA.addUpdateRange(0, n * 4); this.carA.needsUpdate = true; }
  }
  gulls() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.45, 0, 0, -0.55, 0.75, 0, 0.12, 0.75, 0, 0.12, 0, 0, -0.55, 1.5, 0, -0.35, 0, 0, 0.45, 0, 0, -0.55, -0.75, 0, 0.12, -0.75, 0, 0.12, 0, 0, -0.55, -1.5, 0, -0.35, 0, 0.1, 0.75, 0.12, 0, -0.7, -0.12, 0, -0.7], 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1.25, 1, 1, 1, 1, 1, 1.25, 0, 0, 0], 1)); g.instanceCount = 180; const m = new THREE.Mesh(g, material({ ...BIRDS, side: THREE.DoubleSide })); m.frustumCulled = false; this.birds = m; this.scene.add(m);
  }
}
