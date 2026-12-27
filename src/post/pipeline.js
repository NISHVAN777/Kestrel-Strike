import * as THREE from 'three';
import { shared, device, setLite, passMaterial, pass, target, clamp } from '../core/gfx.js';

// Phones climb and descend this ladder by themselves: [sharpness, level]. Level 0 is full detail, 1 plain shading, 2 no trees, 3 no clouds.
const RUNGS = [[1.6, 0], [1.4, 0], [1.2, 0], [1.05, 0], [0.92, 0], [0.92, 1], [0.78, 1], [0.65, 1], [0.55, 1], [0.55, 2], [0.55, 3]], EASY = 6;
export const QUALITY = {
  lite: { name: 'Phone', lite: true, scale: 1, cloudDiv: 4, steps: 20, ssr: 0, foliage: 0.5, dpr: 1 }, // phones
  low: { name: 'Low', scale: 0.6, cloudDiv: 4, steps: 24, ssr: 0, foliage: 1, dpr: 1 },
  medium: { name: 'Medium', scale: 0.85, cloudDiv: 4, steps: 38, ssr: 18, foliage: 1, dpr: 1 },
  high: { name: 'High', scale: 1, cloudDiv: 3, steps: 48, ssr: 26, foliage: 2, dpr: 1, msaa: 2 },
  ultra: { name: 'Ultra', scale: 1, cloudDiv: 2, steps: 72, ssr: 38, foliage: 2, dpr: 1.5, msaa: 4 },
};
const add = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };

/** HDR frame: opaque -> sky/fog + ocean (SSR) -> clouds -> FX -> god rays, bloom, anamorphic lens. */
export class Pipeline {
  constructor(canvas) {
    const R = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
    R.autoClear = false; R.toneMapping = THREE.NoToneMapping; R.outputColorSpace = THREE.LinearSRGBColorSpace; R.info.autoReset = false;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
    this.dyn = 1; this.auto = true; this.frame = 0; this.ms = 16; this.cool = 0;
    this.exposure = { value: 1 }; this.fxParams = { hurt: { value: 0 }, bars: { value: 0 }, boost: { value: 0 }, wet: { value: 0 }, drip: { value: 0 }, fade: { value: 1 } };
    this.materials(); this.setQuality('medium');
  }

  materials() {
    // Sky (sun disc, stars) where nothing was drawn, aerial perspective everywhere else.
    this.resolve = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D uSceneTex;
      void main(){ float d=textureLod(uDepthTex,vUv,0.).r; vec3 r=worldRay(vUv);
        if(uUnder>.5){ vec3 c=vec3(0), p=worldPos(vUv,d); float D=400.; if(d<1.){ D=length(p-uCam); vec3 L=sunInSea(); c=textureLod(uSceneTex,vUv,0.).rgb*(.75+1.5*ripple((p.xz-L.xz/L.y*p.y)/21.)*exp(p.y*.03)); } o=vec4(seaView(c,r,D,gl_FragCoord.xy),1.); return; }
        if(d>=1.){ vec3 c=mix(fogColor(r),skyColor(r,0.),smoothstep(-.005,.09,r.y)); float mu=dot(r,uSunDir); if(uMoon.w>0.){ float R=.0125; vec3 a=normalize(cross(uMoon.xyz,vec3(0,1,0))), b=cross(a,uMoon.xyz); vec2 q=vec2(dot(r,a),dot(r,b))/R; float m=dot(q,q); c+=vec3(.55,.68,.9)*uMoon.w*(.045*pow(max(mu,0.),1400.)+.012*pow(max(mu,0.),60.));
            if(m<1.&&mu>0.){ vec3 n=vec3(q,sqrt(1.-m)); float mare=texture(uNoiseTex,q*.21+.3).r, cr=texture(uNoiseTex,q*.9+.1).g; float l=smoothstep(-.05,.5,dot(n,normalize(vec3(.62,.25,.75)))); c=mix(c,vec3(1.,.96,.88)*(.35+.95*smoothstep(.34,.62,mare))*(.75+.35*cr)*l*1.15+c*.4,smoothstep(1.,.93,m)*uMoon.w*smoothstep(-.01,.03,r.y)); } }
          else { c+=uSunColor*smoothstep(.99994,.99997,mu)*60.; c+=uSunColor*.05*pow(max(mu,0.),900.); }
          if(uNight>.5&&r.y>0.){ vec3 q=r*260.; vec3 h=hash33(floor(q)); float s=smoothstep(.26,.0,length(fract(q)-.5-(h-.5)*.5))*step(.988,h.x)*(.35+3.2*pow(h.z,7.)); float bd=dot(r,normalize(vec3(.5,.35,-.79))), mw=exp(-bd*bd*26.)*smoothstep(.36,.75,texture(uNoiseTex,r.xz/(r.y+.6)*.6).r); c+=vec3(.55,.62,.85)*mw*.028*uMoon.w*smoothstep(.02,.4,r.y); c+=s*mix(vec3(1.,.78,.6),vec3(.7,.85,1.),h.z)*(.35+.3*uMoon.w)*smoothstep(.5,1.,uNight)*smoothstep(0.,.25,r.y)*(.6+.4*sin(uTime*3.+h.y*40.)); }
          o=vec4(c,1.); return; }
        o=vec4(applyFog(textureLod(uSceneTex,vUv,0.).rgb,worldPos(vUv,d)),1.); }`, { uSceneTex: shared.uSceneTex });
    this.mask = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform vec2 uSun; uniform float uAsp; uniform sampler2D uCloudTex;
      void main(){ float d=textureLod(uDepthTex,vUv,0.).r; vec3 r=worldRay(vUv); float sky=step(1.,d)*smoothstep(-.02,.01,r.y); float T=textureLod(uCloudTex,vUv,0.).a; float mu=max(dot(r,uSunDir),0.);
        float g=pow(mu,20.)*.16+pow(mu,300.)*1.1; o=vec4(sky*T*T*g,0,0,1); }`, { uSun: { value: new THREE.Vector2() }, uAsp: { value: 1 }, uCloudTex: shared.uCloudTex });
    this.radial = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uSun; uniform float uLen;
      void main(){ vec2 d=(uSun-vUv)*uLen/9.; float s=0.,w=0.; float j=ign(gl_FragCoord.xy); for(int i=0;i<9;i++){ float k=1.-float(i)*.055; s+=textureLod(t,vUv+d*(float(i)+j),0.).r*k; w+=k; } o=vec4(s/w); }`, { t: { value: null }, uSun: { value: new THREE.Vector2() }, uLen: { value: 1 } });
    this.down = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst;
      vec3 s(vec2 q){ vec3 c=textureLod(t,vUv+q*uPx,0.).rgb; return uFirst>.5?min(c,vec3(90.))/(1.+dot(c,vec3(.3))*.02):c; }
      void main(){ vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625; o=vec4(c,1.); }`, { t: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uK;
      void main(){ vec3 c=vec3(0); for(int i=0;i<9;i++){ vec2 q=vec2(i%3-1,i/3-1); c+=textureLod(t,vUv+q*uPx,0.).rgb*(2.-abs(q.x))*(2.-abs(q.y)); } o=vec4(c/16.*uK,1.); }`, { t: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.8 } }, add);
    // Anamorphic streak: bright-pass squeezed horizontally, then blurred only along x at growing radius.
    this.bright = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float uExp; void main(){ vec3 c=textureLod(t,vUv,0.).rgb*uExp; float l=max(c.r,max(c.g,c.b)); o=vec4(min(c*smoothstep(9.,20.,l),vec3(26.)),1.); }`, { t: { value: null }, uExp: this.exposure });
    this.streak = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float uStep; void main(){ vec3 c=vec3(0); float w=0.; for(int i=-4;i<=4;i++){ float k=exp(-float(i*i)*.11); c+=textureLod(t,vUv+vec2(float(i)*uStep,0.),0.).rgb*k; w+=k; } o=vec4(c/w*1.6,1.); }`, { t: { value: null }, uStep: { value: 0 } });
    this.final = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D tScene,tBloom,tStreak,tRays; uniform float uExp,uHurt,uBars,uBoost,uFade,uAsp,uRay,uIris,uWet,uDrip; uniform vec2 uPx,uSun;
#ifdef LITE
#define SHARP .7
#define GRAIN .009
#else
#define SHARP .45
#define GRAIN .022
#endif
      vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; v=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.); }
      float lum(vec3 c){ c*=uExp; return dot(c/(1.+c),vec3(.3,.59,.11)); }
      vec3 S(vec2 u){ return textureLod(tScene,u,0.).rgb; }
      // FXAA on tone-compressed luma
      vec3 fxaa(vec2 u){ vec3 m=S(u); float M=lum(m), a=lum(S(u+vec2(-1,-1)*uPx)), b=lum(S(u+vec2(1,-1)*uPx)), c=lum(S(u+vec2(-1,1)*uPx)), d=lum(S(u+vec2(1,1)*uPx)); float mn=min(M,min(min(a,b),min(c,d))), mx=max(M,max(max(a,b),max(c,d))); vec3 sharp=max(m+(m-S(u+vec2(1,0)*uPx)*.25-S(u-vec2(1,0)*uPx)*.25-S(u+vec2(0,1)*uPx)*.25-S(u-vec2(0,1)*uPx)*.25)*SHARP,m*.5); if(mx-mn<max(.03,mx*.1)) return sharp;
        vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03,.008); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-6.,6.)*uPx; vec3 p=.5*(S(u-g/6.)+S(u+g/6.)); vec3 q=p*.5+.25*(S(u-g*.5)+S(u+g*.5)); float l=lum(q); return (l<mn||l>mx)?p:q; }
      void main(){
        vec2 c=vUv-.5; float r2=dot(c*vec2(1.,.55),c*vec2(1.,.55)); vec2 u=.5+c*(1.-.035*(.25-r2)+.0*uBoost); // slight horizontal barrel, like a scope lens
        u+=uWet*.0032*vec2(sin(vUv.y*21.+uTime*2.6),cos(vUv.x*16.+uTime*2.1)); // refraction wobble under water
        if(uDrip>.01){ vec2 g=vec2(vUv.x*2.6,vUv.y*.4+uTime*.3); float n=texture(uNoiseTex,g).r, m=texture(uNoiseTex,g*1.7+.31).r; u+=smoothstep(.46,.75,n)*vec2(m-.5,-.25)*.10*uDrip; } // sea water running off the lens
        vec2 ca=c*r2*vec2(.008,.002)*(1.+uBoost*1.2); vec3 col=fxaa(u);
#ifndef LITE
        col.r=mix(col.r,S(u+ca).r,step(.02,r2)); col.b=mix(col.b,S(u-ca).b,step(.02,r2));
#endif
        if(uBoost>.01){ vec3 b=vec3(0); for(int i=1;i<=5;i++) b+=S(u-c*r2*float(i)*.028*uBoost); col=mix(col,b/5.,smoothstep(.08,.32,r2)*.55); }
        vec3 bl=textureLod(tBloom,u,0.).rgb; col=mix(col,bl*.30,.08);
        vec3 ray=textureLod(tRays,u,0.).r*uSunColor*uRay; col+=ray;
        vec3 st=textureLod(tStreak,u,0.).rgb/uExp; float sl=dot(st,vec3(.3,.5,.2)); col+=mix(st,sl*vec3(.35,.62,1.35),.8)*.34;
        // oval ghosts, mirrored through the centre
#ifndef LITE
        vec3 gh=vec3(0); vec2 m=.5-c; for(int i=0;i<4;i++){ float k=float[4](.45,.8,-.35,1.35)[i]; vec2 q=.5-c*k; vec3 g=textureLod(tStreak,q,0.).rgb/uExp; gh+=g*vec3[4](vec3(.2,.5,1.),vec3(.9,.35,.2),vec3(.2,.8,.6),vec3(.5,.3,1.))[i]*smoothstep(.55,.1,length(q-.5)); } col+=gh*.018;
#endif
        col*=uExp*uIris; col*=1.-.32*smoothstep(.16,.7,dot(c*vec2(.95,.85),c*vec2(.95,.85))*2.);
        col=aces(col*1.3); float g=dot(col,vec3(.25,.6,.15)); col=mix(vec3(g),col,1.22); col=mix(col,col*vec3(.94,1.0,1.06),(1.-g)*.55); col=mix(col,col*vec3(1.04,1.0,.95),g*.5);
        col=mix(col,vec3(.55,.02,.01)*(g+.15),uHurt*smoothstep(.05,.4,r2)); col=pow(max(col,0.),vec3(1./2.2));
        col+=(hash12(gl_FragCoord.xy+fract(uTime)*913.)-.5)*GRAIN; col*=step(uBars,vUv.y)*step(vUv.y,1.-uBars); o=vec4(col*uFade,1.); }`,
      { tScene: { value: null }, tBloom: { value: null }, tStreak: { value: null }, tRays: { value: null }, uExp: this.exposure, uHurt: this.fxParams.hurt, uBars: this.fxParams.bars, uBoost: this.fxParams.boost, uWet: this.fxParams.wet, uDrip: this.fxParams.drip, uFade: this.fxParams.fade, uAsp: { value: 1 }, uRay: { value: 0 }, uIris: { value: 1 }, uPx: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector2() } });
  }

  setQuality(name) { this.q = QUALITY[name]; this.qName = name; this.dyn = 1; this.level = 0; this.trial = null; this.cool = 2; this.dirty = true; setLite(!!this.q.lite); this.rung ??= 2; this.wait = 3; this.calm = 0; this.capped = false; if (this.q.lite) this.climb(this.rung); else shared.uRich.value = 0; }
  climb(n) { this.rung = clamp(n, 0, RUNGS.length - 1); [this.dyn, this.level] = RUNGS[this.rung]; shared.uRich.value = this.level ? 0 : 1; this.dirty = true; }

  resize() {
    const R = this.renderer, cw = Math.max(320, window.innerWidth), ch = Math.max(200, window.innerHeight), dpr = Math.min(window.devicePixelRatio, this.touch ? clamp(1500 / Math.max(cw, ch), this.q.dpr, 2) : this.q.dpr); // small dense screens need more than one pixel per point
    const L = !!this.q.lite, f = L ? Math.min(1, 960 / Math.max(cw, ch)) * this.dyn : dpr * this.q.scale * this.dyn, w = Math.round(cw * f), h = Math.round(ch * f);
    const rich = L && !this.level; if (L && !rich) { R.setPixelRatio(1); R.setSize(w, h, false); } else { R.setPixelRatio(dpr); R.setSize(cw, ch, false); } // struggling phones let the screen do the final enlargement
    this.size = [w, h, cw, ch]; ['opaque', 'main', 'r0', 'r1', 's0', 's1'].forEach((k) => this[k]?.dispose()); this.mips?.forEach((m) => m.dispose());
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.opaque = target(w, h, { depthBuffer: true, depthTexture: depth, samples: this.q.msaa || 0 });
    this.main = target(w, h, { depthBuffer: true });
    this.mips = (L ? [4, 8, 16, 32] : [2, 4, 8, 16, 32, 64]).map((d) => target(w / d, h / d));
    this.r0 = target(w / 4, h / 4); this.r1 = target(w / 4, h / 4);
    this.s0 = target(w / 8, h / 4); this.s1 = target(w / 8, h / 4);
    const div = L && !rich ? 6 : this.q.cloudDiv; if (this.clouds) { this.clouds.steps = L && !rich ? 12 : this.q.steps; this.clouds.resize(w / div, h / div); }
    shared.uRes.value.set(w, h); shared.uSceneTex.value = this.opaque.texture; shared.uDepthTex.value = depth; this.dirty = false;
  }

  /** Keep the frame rate playable by scaling the internal resolution. */
  adapt(dt) {
    this.ms += (clamp(dt * 1000, 1, 100) - this.ms) * 0.05; if (!this.auto || (this.cool -= dt) > 0) return;
    if (this.q.lite) {
      const ms = this.ms, go = (n, cool) => { this.climb(n); this.calm = 0; this.cool = cool; this.onRung?.(this.rung); };
      if (ms > (this.capped ? 37 : 22) && (ms > 37 || this.rung < EASY)) { // too slow: step down, faster when it is bad
        if (this.rose) { this.wait = Math.min(90, this.wait * 3); this.rose = false; } if (ms <= 37) this.trial ||= { ms, rung: this.rung }; else this.trial = null;
        if (this.rung < RUNGS.length - 1) go(this.rung + (ms > 37 ? 2 : 1), 1.6); else this.cool = 1;
      } else if (this.trial && ms > 22) { // a steady 30 that ignores all this is a battery-saver cap: give the detail back
        const t = this.trial; this.trial = null; if (Math.abs(ms - 33.3) < 2.5 && ms > t.ms * 0.92) { this.capped = true; go(t.rung, 3); } else this.cool = 5;
      } else { this.cool = 1; if (ms < 17.8) { this.trial = null; this.capped = false; if (++this.calm > 10) this.rose = false; if (this.rung && this.calm > this.wait) { go(this.rung - 1, 2); this.rose = true; } } else this.calm = 0; }
      return;
    }
    if (this.trial && this.ms > this.trial.ms * 0.93) { // fewer pixels did not help: a frame cap or the CPU is the limit, so keep the image sharp
      if (++this.trial.n >= 2) { this.dyn = this.trial.dyn; this.dirty = true; this.trial = null; this.cool = 45; return; }
    } else this.trial = null;
    if (this.ms > 25 && this.dyn > 0.5) { this.trial ||= { ms: this.ms, dyn: this.dyn, n: 0 }; this.dyn = Math.max(0.5, this.dyn * clamp(Math.sqrt(21 / this.ms), 0.75, 0.94)); this.dirty = true; this.cool = 2.5; }
    else if (this.ms < 17.5 && this.dyn < 1) { this.trial = null; this.dyn = Math.min(1, this.dyn * 1.08); this.dirty = true; this.cool = 6; }
  }

  render({ scene, water, fx, camera, clouds, ocean }) {
    this.clouds = clouds; if (this.dirty) { ocean.ssrSteps.value = this.q.ssr; this.resize(); }
    const R = this.renderer; R.info.reset(); this.frame++;
    R.setRenderTarget(this.opaque); R.clear(); R.render(scene, camera);
    pass(R, this.resolve, this.main); R.setRenderTarget(this.main); R.clearDepth(); R.render(water, camera);
    const lite = device.lite, veil = !(lite && (this.level > 2 || shared.uUnder.value)); if (veil) clouds.render(this.frame); else clouds.clear(); if (veil && !shared.uUnder.value) pass(R, clouds.composite, this.main); R.setRenderTarget(this.main); R.render(fx, camera);
    // sun in screen space
    const s = new THREE.Vector4().copy(shared.uSunDir.value).multiplyScalar(1e5).add(shared.uCam.value); s.w = 1; s.applyMatrix4(shared.uViewProj.value);
    const on = s.w > 0, sx = s.x / s.w * 0.5 + 0.5, sy = s.y / s.w * 0.5 + 0.5, off = Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5));
    const ray = on ? clamp(1.5 - off * 1.1, 0, 1) : 0; const u = this.final.uniforms;
    if (ray > 0) {
      this.radial.uniforms.uSun.value.set(sx, sy); pass(R, this.mask, this.r0);
      for (const l of lite ? [0.75] : [0.75, 0.75 / 9]) { this.radial.uniforms.uLen.value = l; this.radial.uniforms.t.value = this.r0.texture; pass(R, this.radial, this.r1); [this.r0, this.r1] = [this.r1, this.r0]; }
    }
    let src = this.main; const d = this.down.uniforms;
    this.mips.forEach((m, i) => { d.t.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i ? 0 : 1; pass(R, this.down, m); src = m; });
    this.bright.uniforms.t.value = this.mips[1].texture; pass(R, this.bright, this.s0);
    for (const k of lite ? [2, 12] : [1, 3, 8, 18]) { this.streak.uniforms.t.value = this.s0.texture; this.streak.uniforms.uStep.value = k / this.s0.width; pass(R, this.streak, this.s1); [this.s0, this.s1] = [this.s1, this.s0]; }
    for (let i = this.mips.length - 1; i > 0; i--) { const v = this.up.uniforms; v.t.value = this.mips[i].texture; v.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); pass(R, this.up, this.mips[i - 1]); }
    u.tScene.value = this.main.texture; u.tBloom.value = this.mips[0].texture; u.tStreak.value = this.s0.texture; u.tRays.value = this.r0.texture; // the lens stops down a little when the sun is in frame
    const stare = on ? clamp(1.25 - off * 1.6, 0, 1) * clamp(shared.uSunDir.value.y * 6, 0, 1) : 0; this.iris = (this.iris ?? 1) + ((1 - 0.42 * stare) - (this.iris ?? 1)) * 0.06; u.uIris.value = this.iris;
    u.uRay.value = ray * (shared.uUnder.value ? 0.12 : 0.5); u.uPx.value.set(1 / this.main.width, 1 / this.main.height);
    pass(R, this.final, null);
    shared.uPrevViewProj.value.copy(shared.uViewProj.value);
  }
}
