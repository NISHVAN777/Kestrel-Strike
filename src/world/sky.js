import * as THREE from 'three';
import { shared, passMaterial, pass, target } from '../core/gfx.js';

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
  golden: { name: 'Golden hour', elev: 13, azim: 248, exposure: 0.74, coverage: 0.6, night: 0.35 },
  noon: { name: 'High noon', elev: 48, azim: 235, exposure: 0.42, coverage: 0.56, night: 0 },
  dusk: { name: 'Blue dusk', elev: 1.2, azim: 222, exposure: 2.4, coverage: 0.5, night: 1 },
};

export class Sky {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = target(512, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
    this.rt.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.mat = passMaterial(ATMO + /* glsl */ `in vec2 vUv; out vec4 o; uniform vec3 uS;
      void main(){ float a=(vUv.x-.5)*6.2831853, e=(vUv.y-.5)*3.14159265; vec3 d=vec3(cos(a)*cos(e), sin(e), sin(a)*cos(e));
        vec3 c = sky(normalize(vec3(d.x,max(d.y,.003),d.z)), uS);
        if(d.y<0.) c = mix(c, c*vec3(.10,.15,.19), smoothstep(0.,-.12,d.y));  // dark ocean underneath
        c += vec3(.0016,.0026,.0055)*smoothstep(.08,-.05,uS.y);
        o=vec4(min(c,60.),1.); }`, { uS: { value: new THREE.Vector3() } });
    this.small = target(32, 16, { type: THREE.FloatType });
    this.copy = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; void main(){ o=textureLod(uSkyTex,vUv,4.); }`);
    this.pmrem = new THREE.PMREMGenerator(renderer);
  }
  set(preset) {
    const t = TIMES[preset]; const e = t.elev * Math.PI / 180, a = t.azim * Math.PI / 180;
    const s = shared.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize();
    shared.uNight.value = t.night; shared.uCoverage.value = t.coverage;
    this.mat.uniforms.uS.value.copy(s);
    pass(this.renderer, this.mat, this.rt);
    shared.uSkyTex.value = this.rt.texture;
    // Direct sunlight after atmospheric extinction (same constants as the shader).
    const RE = 6371e3, RA = 6471e3, od = [0, 0, 0], y0 = RE + 300, b = y0 * s.y, L = -b + Math.sqrt(b * b - y0 * y0 + RA * RA);
    for (let i = 0; i < 64; i++) {
      const d = L * (i + 0.5) / 64, h = Math.hypot(Math.sqrt(1 - s.y * s.y) * d, y0 + s.y * d) - RE;
      od[0] += Math.exp(-h / 8000) * L / 64; od[1] += Math.exp(-h / 1200) * L / 64; od[2] += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * L / 64;
    }
    const BR = [5.8e-6, 13.5e-6, 33.1e-6], BO = [0.65e-6, 1.88e-6, 0.085e-6];
    shared.uSunColor.value.fromArray(BR.map((r, i) => 9 * Math.exp(-(r * od[0] + 9.9e-6 * od[1] + BO[i] * od[2]))));
    // Hemisphere ambient, read back from the baked sky.
    pass(this.renderer, this.copy, this.small);
    const px = new Float32Array(32 * 16 * 4); this.renderer.readRenderTargetPixels(this.small, 0, 0, 32, 16, px);
    const sky = [0, 0, 0]; let w = 0;
    for (let j = 8; j < 16; j++) { const el = ((j + 0.5) / 16 - 0.5) * Math.PI, k = Math.cos(el) * Math.sin(el); for (let i = 0; i < 32; i++) { w += k; for (let c = 0; c < 3; c++) sky[c] += px[(j * 32 + i) * 4 + c] * k; } }
    const amb = shared.uAmbSky.value.fromArray(sky.map((v) => v / w));
    shared.uAmbGround.value.copy(shared.uSunColor.value).multiplyScalar(0.05 * s.y + 0.004).addScaledVector(amb, 0.22);
    this.env?.dispose(); this.env = this.pmrem.fromEquirectangular(this.rt.texture);
    this.renderer.setRenderTarget(null);
    return t;
  }
}
