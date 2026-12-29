import * as THREE from 'three';
import { rng, shared } from '../core/gfx.js';

// Every PBR map is drawn at load: albedo plus a data map (R roughness, G surface height, B metalness).
// Two projections cover the airframe: planform (x,z) and profile (z,y; left half on top, right half below).
const W = 14, L = 21, SY = 6;

export const SCHEMES = {
  kestrel: { base: '#8d979e', dark: '#4c5860', mid: '#6f7b83', accent: '#e8501f', ink: '#1d2327', num: '207', unit: 'KESTREL', rough: 120, seed: 11 },
  bandit: { base: '#34363a', dark: '#17181b', mid: '#25262a', accent: '#b3121d', ink: '#b9b2a6', num: '66', unit: 'VANTA', rough: 95, seed: 23 },
  ace: { base: '#d9d4c7', dark: '#7c1016', mid: '#b8b1a2', accent: '#e0a526', ink: '#221a18', num: '01', unit: 'SERAPH', rough: 80, seed: 31 },
  dart: { base: '#b49a6a', dark: '#5d4628', mid: '#927a4e', accent: '#2f8fa8', ink: '#2a2218', num: '31', unit: 'VANTA', rough: 90, seed: 61 },
  hammer: { base: '#4d5a45', dark: '#28301f', mid: '#3c4735', accent: '#d8b23a', ink: '#c3c7b4', num: '88', unit: 'VANTA', rough: 125, seed: 73 },
  bomber: { base: '#3d434a', dark: '#2a2f35', mid: '#343a41', accent: '#b3121d', ink: '#8f979c', num: '12', unit: 'VANTA', rough: 130, seed: 47 },
};

function canvases(w, h) { return [0, 1].map(() => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); }); }

function kit(a, d, R, S, m) {
  const line = (pts, w = 0.022, depth = 40) => {
    for (const [c, st] of [[a, 'rgba(12,16,20,.5)'], [d, `rgb(190,${depth},20)`]]) { c.strokeStyle = st; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); }
  };
  const rivets = (p, q, step = 0.1) => {
    const n = Math.hypot(q[0] - p[0], q[1] - p[1]) / step | 0;
    for (let i = 0; i <= n; i++) { const x = p[0] + (q[0] - p[0]) * i / n, y = p[1] + (q[1] - p[1]) * i / n; d.fillStyle = 'rgb(150,92,60)'; d.fillRect(x - 0.012, y - 0.012, 0.024, 0.024); a.fillStyle = 'rgba(10,14,18,.28)'; a.fillRect(x - 0.01, y - 0.01, 0.02, 0.02); }
  };
  const tone = (x, y, w, h) => { const v = R(); a.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.13})` : `rgba(0,0,0,${(0.5 - v) * 0.2})`; a.fillRect(x, y, w, h); d.fillStyle = `rgb(${S.rough - 22 + R() * 50 | 0},${126 + R() * 6 | 0},${18 + R() * 16 | 0})`; d.fillRect(x, y, w, h); };
  // stealth-style access door with saw-tooth edges
  const door = (x, y, w, h, t = 0.14) => {
    const p = [], n = Math.max(2, w / (t * 2) | 0); for (let i = 0; i <= n * 2; i++) p.push([x + w * i / (n * 2), y + (i & 1 ? t : 0)]); for (let i = n * 2; i >= 0; i--) p.push([x + w * i / (n * 2), y + h + (i & 1 ? t : 0)]); p.push(p[0]);
    a.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '0,0,0'},.05)`; a.beginPath(); p.forEach((q, i) => (i ? a.lineTo(...q) : a.moveTo(...q))); a.fill(); line(p, 0.024); rivets([x + 0.06, y + t + 0.06], [x + 0.06, y + h - 0.05]); rivets([x + w - 0.06, y + t + 0.06], [x + w - 0.06, y + h - 0.05]);
  };
  const text = (s, x, y, size, color = S.ink, o = {}) => {
    a.save(); a.translate(x, y); if (o.rot) a.rotate(o.rot); if (o.flip) a.scale(-1, 1); a.fillStyle = color; a.globalAlpha = o.alpha ?? 0.85; a.textAlign = 'center'; a.textBaseline = 'middle';
    a.font = `${o.w || 700} 100px "Saira Extra Condensed","Arial Narrow",sans-serif`; a.scale(size / 100, size / 100); a.fillText(s, 0, 0); a.restore();
  };
  const emblem = (x, y, r, flip) => { // a stooping kestrel reduced to three blades
    a.save(); a.translate(x, y); a.scale(flip ? -r : r, r); a.fillStyle = S.accent;
    for (const p of [[[-1, -0.35], [0.1, 0.05], [1, -0.55], [0.15, 0.4]], [[-0.55, 0.2], [0.02, 0.38], [0.02, 0.75]], [[0.12, 0.5], [0.62, 0.1], [0.2, 0.95]]]) { a.beginPath(); p.forEach((q, i) => (i ? a.lineTo(...q) : a.moveTo(...q))); a.closePath(); a.fill(); }
    a.restore();
  };
  const grime = (n, x0, x1, y0, y1, vertical) => { for (let i = 0; i < n; i++) { const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0), l = 0.3 + R() * 1.6, g = vertical ? a.createLinearGradient(0, y, 0, y + l) : a.createLinearGradient(x, 0, x + l, 0); g.addColorStop(0, `rgba(20,18,15,${0.1 + R() * 0.13})`); g.addColorStop(1, 'rgba(20,18,15,0)'); a.fillStyle = g; if (vertical) a.fillRect(x, y, 0.02 + R() * 0.07, l); else a.fillRect(x, y, l, 0.02 + R() * 0.06); } };
  const poly = (pts, color) => { a.fillStyle = color; a.beginPath(); pts.forEach((p, i) => (i ? a.lineTo(...p) : a.moveTo(...p))); a.closePath(); a.fill(); };
  return { line, rivets, tone, door, text, emblem, grime, poly, m };
}

function planform(cfg, S) {
  const n = 2048, [a, d] = canvases(n, n), R = rng(S.seed);
  for (const c of [a, d]) c.setTransform(n / W, 0, 0, n / L, n / 2, n / 2); // metres, nose up
  a.fillStyle = S.base; a.fillRect(-7, -10.5, 14, 21); d.fillStyle = `rgb(${S.rough},128,22)`; d.fillRect(-7, -10.5, 14, 21);
  const k = kit(a, d, R, S);
  // splinter camouflage
  for (let i = 0; i < 15; i++) { const x = -7 + R() * 14, z = -9 + R() * 18, p = []; const s = 1 + R() * 2.2, q = R() * 6.28; for (let j = 0; j < 4; j++) { const r = s * (0.5 + R() * 0.8), t = q + j * 1.571 + R() * 0.7; p.push([x + Math.cos(t) * r * 0.9, z + Math.sin(t) * r * 1.5]); } k.poly(p, i % 3 ? S.dark : S.mid); }
  k.poly([[-0.65, -10.5], [0.65, -10.5], [0.42, -8.7], [0, -8.4], [-0.42, -8.7]], S.dark); // radome
  for (let z = -8; z < 9; z += 0.9) for (let x = -7; x < 7; x += 1.4) k.tone(x + R() * 0.3, z, 0.7 + R(), 0.5 + R() * 0.7);
  const w = cfg.wing;
  for (const s of [-1, 1]) {
    const P = (t, c) => [s * (w.rx + (w.tx - w.rx) * t), w.rz + (w.tz - w.rz) * t + c * (w.rc + (w.tc - w.rc) * t)];
    for (const c of [0.11, 0.3, 0.52, 0.76]) { k.line([P(0, c), P(1, c)], c === 0.76 ? 0.05 : 0.022, c === 0.76 ? 10 : 40); k.rivets(P(0, c + 0.015), P(1, c + 0.015)); }
    for (const t of [0.12, 0.3, 0.5, 0.68, 0.86]) { k.line([P(t, 0), P(t, 0.76)]); k.rivets(P(t + 0.015, 0.03), P(t + 0.015, 0.74)); }
    k.poly([P(0.9, 0), P(1.02, 0), P(1.02, 1), P(0.93, 1)], S.accent); k.poly([P(0.86, 0), P(0.885, 0), P(0.915, 1), P(0.89, 1)], S.ink);
    const m = P(0.5, 0.4); k.emblem(m[0], m[1], 0.62, s < 0); const q = P(0.36, 0.86); k.text('NO STEP', q[0], q[1], 0.17, S.ink, { rot: s * 0.02 }); const u = P(0.2, 0.36); k.text(S.num, u[0], u[1], 0.7);
    k.line([[s * 1.15, -7.2], [s * 1.05, -3], [s * 1.5, 1], [s * 1.45, 6.5]]); k.line([[s * 0.62, -8.6], [s * 0.72, -6.9]]); k.rivets([s * 0.98, -2.6], [s * 1.38, 1.2]); k.rivets([s * 1.4, 1.6], [s * 1.36, 6.2]);
    k.door(s * 1 - 0.38, 2.4, 0.76, 1.5); k.door(s * 1 - 0.38, 4.4, 0.76, 1.6); k.door(s * 1.55 - 0.3, -2.4, 0.6, 1.1);
    a.fillStyle = 'rgba(38,28,22,.5)'; a.fillRect(s * 1.05 - 0.7, 6.5, 1.4, 1.6); d.fillStyle = 'rgb(105,128,190)'; d.fillRect(s * 1.05 - 0.72, 6.9, 1.44, 3); // bare titanium round the engines
    k.line([[s * 1.05 - 0.72, 6.9], [s * 1.05 + 0.72, 6.9]], 0.03); for (let i = 0; i < 7; i++) { a.fillStyle = `rgba(${90 + i * 9},${70 + i * 4},${70 - i * 4},.35)`; a.fillRect(s * 1.05 - 0.72, 6.9 + i * 0.2, 1.44, 0.2); }
  }
  for (const z of [-8.6, -7.35, -2.7, -0.5, 1.9, 4.2, 6.4]) { k.line([[-1.6, z], [-0.8, z + 0.12], [0, z], [0.8, z + 0.12], [1.6, z]]); k.rivets([-1.5, z + 0.18], [1.5, z + 0.18]); }
  if (cfg.stab) for (const s of [-1, 1]) { for (const c of [0.14, 0.45, 0.8]) k.line([[s * 1.95, 5.9 + c * 3.1], [s * 4.7, 8.1 + c * 1.2]]); for (const t of [0.3, 0.6]) k.line([[s * (1.95 + 2.75 * t), 5.9 + 2.2 * t], [s * (1.95 + 2.75 * t), 9 + 0.3 * t]]); k.rivets([s * 2.1, 7.4], [s * 4.5, 8.7]); }
  k.door(-0.45, -2.3, 0.9, 1.4); // refuelling receptacle
  k.poly([[-0.3, -1.95], [0.3, -1.95], [0.12, -1.3], [-0.12, -1.3]], 'rgba(230,230,225,.65)');
  k.grime(260, -6.5, 6.5, -6, 7, true);
  return [a.canvas, d.canvas];
}

function profile(cfg, S) {
  const w = 2048, h = 1024, [a, d] = canvases(w, h), R = rng(S.seed + 5);
  for (let side = 0; side < 2; side++) {
    for (const c of [a, d]) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(0, side * 512, w, 512); c.clip(); c.setTransform(w / L, 0, 0, -512 / SY, w / 2, side * 512 + 512 * 4.5 / SY); }
    a.fillStyle = S.base; a.fillRect(-10.5, -1.5, 21, 6); d.fillStyle = `rgb(${S.rough},128,22)`; d.fillRect(-10.5, -1.5, 21, 6);
    const k = kit(a, d, R, S), up = (f) => { a.save(); a.scale(1, -1); f(); a.restore(); };
    for (let i = 0; i < 8; i++) { const z = -8 + R() * 16, y = -1 + R() * 2; k.poly([[z, y - 1], [z + 1.7, y - 0.4], [z + 1.1, y + 1.1], [z - 0.8, y + 0.5]], i % 3 ? S.dark : S.mid); }
    k.poly([[-10.5, -1.5], [-9.2, -1.5], [-8.6, 0], [-9.2, 1.5], [-10.5, 1.5]], S.dark);
    k.poly([[3, 2.75], [9.5, 2.75], [9.5, 4.5], [3, 4.5]], S.accent); k.poly([[3, 2.58], [9.5, 2.58], [9.5, 2.68], [3, 2.68]], S.ink); // fin tips
    for (let z = -9; z < 9; z += 1.1) for (let y = -1.2; y < 4; y += 0.8) k.tone(z + R() * 0.3, y, 0.6 + R() * 0.6, 0.4 + R() * 0.4);
    for (const z of [-8.6, -7.35, -5.6, -4.2, -2.6, -0.5, 1.5, 3.2, 5.1, 6.9]) { k.line([[z, -1.4], [z + 0.1, 0], [z, 1.2]]); k.rivets([z + 0.12, -1], [z + 0.12, 1]); }
    k.line([[-8.8, 0.02], [-3, 0.1], [7, 0.16]]); k.line([[-7.4, -0.38], [6, -0.36]]); k.rivets([-7.2, -0.31], [6, -0.29]);
    k.door(-2.2, -0.35, 1.2, 0.42, 0.07); k.door(0.3, -0.5, 1.5, 0.5, 0.07); k.door(-6.6, -0.33, 0.7, 0.3, 0.05);
    k.line([[4, 0.9], [7.4, 0.9]]); k.line([[4.6, 1.8], [7.6, 1.8]]); k.line([[6.3, 0.5], [7.5, 3.6]], 0.045, 10); k.rivets([4.2, 0.98], [7.2, 0.98]); k.rivets([4.8, 1.88], [7.5, 1.88]);
    const f = side === 1;
    up(() => {
      k.text(S.num, -6.95, -0.13, 0.5, S.ink, { flip: f }); k.text(S.unit, 5.9, -2.05, 0.52, S.ink, { flip: f }); k.text('RESCUE', -4.7, -0.32, 0.13, S.accent, { flip: f }); k.text('DANGER  JET INTAKE', -2.6, 0.2, 0.12, S.accent, { flip: f }); k.text('AF 26 ' + S.num, 5.4, -1.35, 0.26, S.ink, { flip: f });
      k.emblem(5.9, -3.3, 0.48, f); k.text('CUT HERE FOR EMERGENCY', -5.6, 0.28, 0.08, S.ink, { flip: f });
    });
    a.fillStyle = 'rgba(38,28,22,.45)'; a.fillRect(6.6, -1.2, 2, 1.9); d.fillStyle = 'rgb(105,128,190)'; d.fillRect(6.9, -1.2, 3, 1.9);
    k.grime(130, -7, 6, -0.9, 0.8, false); for (const c of [a, d]) c.restore();
  }
  return [a.canvas, d.canvas];
}

// Live texture slots per paint scheme, so a jet can be repainted without rebuilding it.
const skins = {}; let coat = null;
const bake = (cfg, S) => [...planform(cfg, S), ...profile(cfg, S)].map((c, i) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = i % 2 ? THREE.NoColorSpace : THREE.SRGBColorSpace; return t; });
const looks = (name) => (name === 'kestrel' && coat ? { ...SCHEMES.kestrel, ...coat } : SCHEMES[name]);
/** Paint the player's squadron for the country it flies over. */
export function livery(colors) { if (JSON.stringify(colors || null) === JSON.stringify(coat)) return; coat = colors || null; const s = skins.kestrel; if (!s) return; const T = bake(s.cfg, looks('kestrel')); s.slots.forEach((u, i) => { u.value.dispose(); u.value = T[i]; }); }
export function paintMaterial(schemeName, cfg, physical) {
  const T = (skins[schemeName] ||= { cfg, slots: bake(cfg, looks(schemeName)).map((value) => ({ value })) }).slots;
  const m = physical ? new THREE.MeshPhysicalMaterial({ clearcoat: 0.5, clearcoatRoughness: 0.2 }) : new THREE.MeshStandardMaterial();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tTA: T[0], tTD: T[1], tSA: T[2], tSD: T[3], uNoiseTex: shared.uNoiseTex, uDust: shared.uDust, uMap: shared.uMap });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 objP, objN; varying vec3 vOP, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP=objP; vON=objN;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
      varying vec3 vOP, vON; uniform sampler2D tTA,tTD,tSA,tSD,uNoiseTex; uniform vec3 uDust; uniform float uMap;
      vec2 uvT(vec3 p){ return vec2(p.x/${W}.+.5, p.z/${L}.+.5); }
      vec2 uvS(vec3 p, float r){ return vec2(p.z/${L}.+.5, (r+(4.5-clamp(p.y,-1.45,4.45))/${SY}.)*.5); }
      float paintH(vec3 p, float w, float r){ return mix(texture2D(tSD,uvS(p,r)).g, texture2D(tTD,uvT(p)).g, w); }`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 on_=normalize(vON); float pw=smoothstep(.42,.62,abs(on_.y)); float pr=on_.x>0.?1.:0.;
        diffuseColor.rgb=mix(texture2D(tSA,uvS(vOP,pr)).rgb, texture2D(tTA,uvT(vOP)).rgb, pw); vec4 pd=mix(texture2D(tSD,uvS(vOP,pr)), texture2D(tTD,uvT(vOP)), pw);
        diffuseColor.rgb*= on_.y<-.4 ? .82 : 1.;
        // wear: soot and oil drawn back along the airflow, blotchy sun-bleaching, and grime where surfaces meet
        vec2 fl=vec2(vOP.z*.035,(pw>.5?vOP.x:vOP.y*1.3)*.42); float wear=texture2D(uNoiseTex,fl+.13).r*.6+texture2D(uNoiseTex,fl*vec2(2.7,3.1)).r*.4, blot=texture2D(uNoiseTex,vOP.xz*.09+vOP.y*.11).r; diffuseColor.rgb*=.74+.42*wear; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),clamp(blot-.4,0.,1.)*.5);
        float ax=abs(vOP.x), root=exp(-pow((ax-1.72)/.24,2.))*pw*step(-3.5,vOP.z), foot=exp(-max(vOP.y-.42,0.)*5.)*(1.-pw)*step(1.45,ax)*step(3.2,vOP.z); diffuseColor.rgb*=1.-.42*max(root,foot); diffuseColor.rgb*=1.-.45*smoothstep(5.6,7.6,vOP.z)*smoothstep(.75,.35,wear)*step(ax,2.);
        // the country rubs off on the airframe: rime along the edges, red dust or soot underneath
        int mp=int(uMap+.5); if(mp>2){ float low=smoothstep(.2,-.7,on_.y), lead=smoothstep(.42,.70,wear)*.55; float k=mp==4?smoothstep(.50,.72,wear*.7+blot*.45)*.75:(low*.55+lead*.5); diffuseColor.rgb=mix(diffuseColor.rgb,uDust*(mp==4?.95:.62),clamp(k,0.,.8)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(pd.r*.95+(wear-.5)*.42,.14,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=pd.b;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        { vec3 px=dFdx(vOP), py=dFdy(vOP); float h0=paintH(vOP,pw,pr); vec2 dh=vec2(paintH(vOP+px,pw,pr)-h0, paintH(vOP+py,pw,pr)-h0)*.05;
          vec3 sx=dFdx(-vViewPosition), sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1)*(gl_FrontFacing?1.:-1.); normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2)); }`);
  };
  m.customProgramCacheKey = () => 'paint3' + !!physical;
  return m;
}
