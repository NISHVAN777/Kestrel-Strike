import * as THREE from 'three';
import { shared, device, passMaterial, pass, target, lerp, smooth, clamp } from '../core/gfx.js';

// Rayleigh + Mie + ozone single scattering, baked to an equirect map that lights the whole world.
const ATMO = /* glsl */ `
const float RE=6371e3, RA=6471e3; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float BM=9e-6; const vec3 BO=vec3(.65e-6,1.88e-6,.085e-6);
vec2 rs(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; if(h<0.) return vec2(1e9,-1e9); h=sqrt(h); return vec2(-b-h,-b+h); }
vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1200.), max(0.,1.-abs(h-25000.)/15000.)); }
vec3 ext(vec3 od){ return exp(-(BR*od.x + BM*1.1*od.y + BO*od.z)); }
vec3 sunOD(vec3 p, vec3 s){ float L=rs(p,s,RA).y/8.; vec3 o=vec3(0); for(int i=0;i<8;i++) o+=dens(max(0.,length(p+s*L*(float(i)+.5))-RE)); return o*L; }
vec3 sky(vec3 d, vec3 s){
  vec3 o=vec3(0,RE+400.,0); float L=rs(o,d,RA).y; vec3 od=vec3(0), R=vec3(0), M=vec3(0); float prev=0.;
  for(int i=0;i<28;i++){ float t=L*pow((float(i)+1.)/28.,1.8), dt=t-prev; vec3 p=o+d*(prev+dt*.5); prev=t;
    vec3 de=dens(max(0.,length(p)-RE))*dt; od+=de*.5; float vis=smoothstep(-.12,.02,dot(normalize(p),s)); vec3 T=ext(od+sunOD(p,s))*vis; od+=de*.5; R+=T*de.x; M+=T*de.y; }
  float mu=dot(d,s), g=.78; float pr=.0597*(1.+mu*mu), pm=.1194*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 ms = (R*BR+M*BM)*.055; // cheap multiple-scattering lift
  return 22.*(R*BR*pr+M*BM*pm+ms);
}`;

export const TIMES = {
  cycle: { name: 'Day & night', live: true },
  golden: { name: 'Golden hour', elev: 13, azim: 248, exposure: 0.74, coverage: 0.6, night: 0.35 },
  noon: { name: 'High noon', elev: 48, azim: 235, exposure: 0.5, coverage: 0.58, night: 0 },
  dusk: { name: 'Dusk', elev: 0.4, azim: 236, exposure: 1.75, coverage: 0.5, night: 1 },
  night: { name: 'Night', elev: -36, azim: 300, exposure: 2.3, coverage: 0.42, night: 1 },
};
// Look of the sky by sun height in degrees: exposure, cloud cover, artificial light.
const CURVE = [[-60, 2.3, 0.42, 1], [-9, 2.3, 0.44, 1], [-4, 2.15, 0.47, 1], [0.4, 1.75, 0.5, 1], [5, 1.1, 0.55, 0.75], [13, 0.74, 0.6, 0.35], [26, 0.6, 0.59, 0], [48, 0.5, 0.58, 0], [90, 0.5, 0.58, 0]];
const look = (e) => { let i = 0; while (i < CURVE.length - 2 && e > CURVE[i + 1][0]) i++; const a = CURVE[i], b = CURVE[i + 1], t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1); return { exposure: lerp(a[1], b[1], t), coverage: lerp(a[2], b[2], t), night: lerp(a[3], b[3], t) }; };
/** Sun position for a clock hour: rises in the east at 6, sets in the west at 18. */
const sunAt = (h) => { const elev = 52 * Math.sin((h - 6) / 12 * Math.PI); return { elev, azim: 90 + (h - 6) * 15, ...look(elev) }; };

export class Sky {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = target(512, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
    this.rt.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.mat = passMaterial(ATMO + /* glsl */ `in vec2 vUv; out vec4 o; uniform vec3 uS; uniform vec4 uM;
      void main(){ float a=(vUv.x-.5)*6.2831853, e=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(a)*cos(e), sin(e), sin(a)*cos(e));
        vec3 q=normalize(vec3(d.x,max(d.y,.003),d.z)); vec3 c = uS.y>-.2?sky(q, uS):vec3(0); if(uM.w>0.) c+=sky(q,uM.xyz)*vec3(.030,.036,.047)*uM.w; // moonlit air
        if(d.y<0.) c = mix(c, c*uGround, smoothstep(0.,-.12,d.y));  // dark ocean underneath
        c += vec3(.0016,.0026,.0055)*smoothstep(.08,-.05,uS.y);
        c += vec3(.012,.021,.044)*(.55+.45*(1.-abs(q.y)))*smoothstep(.05,-.05,uS.y)*smoothstep(-.34,-.09,uS.y); // blue hour
        o=vec4(min(c,60.),1.); }`, { uS: { value: new THREE.Vector3() }, uM: { value: new THREE.Vector4() } });
    this.small = target(32, 16, { type: THREE.FloatType });
    this.copy = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; void main(){ o=textureLod(uSkyTex,vUv,4.); }`);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.hour = 15.8; this.sun = new THREE.Vector3(); this.moon = new THREE.Vector4(); this.amb = [0, 0, 0]; this.frame = 0;
  }
  /** Jump to a preset, or start the running day. Everything is rebuilt at once. */
  set(preset) {
    this.live = !!TIMES[preset].live; const t = this.live ? sunAt(this.hour) : TIMES[preset]; this.light(t); this.bake(); this.ambient(false); this.environment(); this.renderer.setRenderTarget(null); return t;
  }
  /** Advance the running day. The costly parts take turns, so no single frame carries them all. */
  tick(dt) {
    if (!this.live) return null; const n = this.sun.y < -0.1; this.hour = (this.hour + dt * (n ? 0.1 : 0.05)) % 24; const t = sunAt(this.hour); this.light(t);
    const k = this.frame++ % (device.lite ? 120 : 36); if (k === 0) this.bake(); else if (k === 3) this.ambient(true); else if (k === 6) this.environment(); if (k === 0 || k === 3 || k === 6) this.renderer.setRenderTarget(null);
    const a = shared.uAmbSky.value, f = Math.min(1, dt * 2.5); a.x += (this.amb[0] - a.x) * f; a.y += (this.amb[1] - a.y) * f; a.z += (this.amb[2] - a.z) * f; this.bounce(); return t;
  }
  bake() { // moonlight reaches the air before the moon takes over as the key light
    const u = this.mat.uniforms; u.uS.value.copy(this.sun); u.uM.value.copy(this.moon); pass(this.renderer, this.mat, this.rt); shared.uSkyTex.value = this.rt.texture; }
  environment() { this.env = this.pmrem.fromEquirectangular(this.rt.texture, this.env || null); }
  bounce() { const g = shared.uGround.value; this.back ||= new THREE.Vector3(); this.back.copy(g).multiplyScalar(0.55).addScalar(0.45 * 0.153); /* light thrown back up takes the colour of the land */ shared.uAmbGround.value.copy(shared.uSunColor.value).multiplyScalar(0.05 * Math.max(0, shared.uSunDir.value.y) + 0.004).addScaledVector(shared.uAmbSky.value, 0.22).multiply(this.back).multiplyScalar(1 / 0.153); }
  /** Direction and colour of the light: the sun, or the moon once the sun has set. */
  light(t) {
    const e = t.elev * Math.PI / 180, a = t.azim * Math.PI / 180, s = this.sun.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize(); shared.uNight.value = t.night; shared.uCoverage.value = t.coverage + (this.cover || 0);
    const me = (8 - Math.min(0, t.elev) * 0.75) * Math.PI / 180, ma = a + 2.5; this.moon.set(Math.sin(ma) * Math.cos(me), Math.sin(me), Math.cos(ma) * Math.cos(me), this.live || t.elev < -4 ? smooth(1, -7, t.elev) : 0);
    if (t.elev < -4) { const k = smooth(-4, -9, t.elev); shared.uSunDir.value.copy(this.moon); shared.uMoon.value.set(this.moon.x, this.moon.y, this.moon.z, Math.max(k, 0.001)); shared.uSunColor.value.set(0.27, 0.33, 0.43).multiplyScalar(k); return; }
    shared.uSunDir.value.copy(s); shared.uMoon.value.w = 0;
    // Direct sunlight after atmospheric extinction (same constants as the shader).
    const RE = 6371e3, RA = 6471e3, od = [0, 0, 0], y0 = RE + 300, b = y0 * s.y, L = -b + Math.sqrt(b * b - y0 * y0 + RA * RA);
    for (let i = 0; i < 64; i++) {
      const d = L * (i + 0.5) / 64, h = Math.hypot(Math.sqrt(1 - s.y * s.y) * d, y0 + s.y * d) - RE;
      od[0] += Math.exp(-h / 8000) * L / 64; od[1] += Math.exp(-h / 1200) * L / 64; od[2] += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * L / 64;
    }
    const BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [0.65e-6, 1.88e-6, 0.085e-6];
    const fade = smooth(-4, 0, t.elev); shared.uSunColor.value.fromArray(BR.map((r, i) => 9 * fade * Math.exp(-(r * od[0] + 9.9e-6 * od[1] + BO[i] * od[2]))));
  }
  /** Hemisphere ambient, read back from the baked sky (without waiting for the GPU while the day runs). */
  ambient(later) {
    pass(this.renderer, this.copy, this.small); const px = new Float32Array(32 * 16 * 4); if (later) { this.renderer.readRenderTargetPixelsAsync(this.small, 0, 0, 32, 16, px).then(() => { if (this.live) this.sum(px); }).catch(() => {}); return; }
    this.renderer.readRenderTargetPixels(this.small, 0, 0, 32, 16, px); this.sum(px); shared.uAmbSky.value.fromArray(this.amb); this.bounce();
  }
  sum(px) {
    const sky = [0, 0, 0]; let w = 0;
    for (let j = 8; j < 16; j++) { const el = ((j + 0.5) / 16 - 0.5) * Math.PI, k = Math.cos(el) * Math.sin(el); for (let i = 0; i < 32; i++) { w += k; for (let c = 0; c < 3; c++) sky[c] += px[(j * 32 + i) * 4 + c] * k; } }
    this.amb = sky.map((v) => v / w);
  }
}
