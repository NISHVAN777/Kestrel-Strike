import * as THREE from 'three';
import { shared, device, material, passMaterial, pass, target } from '../core/gfx.js';

const S = device.phone ? 80 : 128, MAX = S * S, Q = 1500;
export const P = { SMOKE: 0, FIRE: 1, SPARK: 2, TRAIL: 3, DEBRIS: 4, SPLASH: 5, FLARE: 6, FLASH: 7, BUBBLE: 8, DUST: 9, SHOCK: 10 };
const OUT = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;`;

/** 16k particles simulated entirely on the GPU: drag, buoyancy, curl turbulence, terrain and sea collision. */
export class Particles {
  constructor(renderer) {
    this.renderer = renderer; this.cursor = 0; this.n = 0; this.group = new THREE.Group();
    const f = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, count: 3 };
    this.a = target(S, S, f); this.b = target(S, S, f); for (const t of [this.a, this.b]) { renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(); }
    this.sim = passMaterial(/* glsl */ `${OUT} uniform sampler2D t0,t1,t2; uniform float uDt;
      vec3 pot(vec3 p){ return vec3(sin(p.y*1.3+p.z*.7),sin(p.z*1.1+p.x*.9),sin(p.x*1.2+p.y*.8)); }
      vec3 curl(vec3 p){ return vec3(cos(p.x*1.2+p.y*.8)*.8-cos(p.z*1.1+p.x*.9)*1.1, cos(p.y*1.3+p.z*.7)*.7-cos(p.x*1.2+p.y*.8)*1.2, cos(p.z*1.1+p.x*.9)*.9-cos(p.y*1.3+p.z*.7)*1.3); }
      void main(){ ivec2 i=ivec2(gl_FragCoord.xy); vec4 p=texelFetch(t0,i,0), v=texelFetch(t1,i,0), c=texelFetch(t2,i,0); o2=c; if(p.w>=v.w){ o0=p; o1=v; return; }
        int ty=int(c.x+.5); float drag=1.6, g=0., tb=0.;
        if(ty==${P.SMOKE}){ drag=1.1; g=5.; tb=9.; } else if(ty==${P.FIRE}){ drag=1.9; g=7.; tb=12.; } else if(ty==${P.SPARK}){ drag=.35; g=-14.; } else if(ty==${P.TRAIL}){ drag=2.2; g=.4; tb=2.2; } else if(ty==${P.DEBRIS}){ drag=.12; g=-11.; } else if(ty==${P.SPLASH}){ drag=.7; g=-13.; tb=2.; } else if(ty==${P.FLARE}){ drag=.7; g=-9.; } else if(ty==${P.BUBBLE}){ drag=2.4; g=16.; tb=9.; } else if(ty==${P.DUST}){ drag=1.5; g=.6; tb=5.; }
        v.y+=g*uDt; v.xyz+=(curl(p.xyz*.05+uTime*.35+c.w*3.)*.65+curl(p.xyz*.16-uTime*.6)*.35)*tb*uDt; v.xyz*=exp(-drag*uDt); p.xyz+=v.xyz*uDt; p.w+=uDt;
        float h=max(heightAt(p.xz),0.); if(ty==${P.BUBBLE}){ if(p.y>-.5) p.w=v.w; } else if(p.y<h+.5){ p.y=h+.5; if(h<=0.&&ty!=${P.FIRE}&&ty!=${P.SMOKE}&&ty!=${P.SHOCK}) p.w=v.w; v.y=abs(v.y)*.32; v.xz*=.6; }
        o0=p; o1=v; }`, { t0: { value: null }, t1: { value: null }, t2: { value: null }, uDt: { value: 0 } });
    // Emission: each new particle is a one-pixel point drawn into the state textures.
    const g = this.eg = new THREE.BufferGeometry(); this.arr = ['aP', 'aV', 'aC'].map((k) => { const t = new THREE.BufferAttribute(new Float32Array(Q * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); return t; });
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Q * 3), 3)); this.slots = new THREE.BufferAttribute(new Float32Array(Q), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aS', this.slots);
    this.em = material({ depthTest: false, depthWrite: false, vert: /* glsl */ `in vec4 aP,aV,aC; in float aS; out vec4 a,b,c; void main(){ a=aP;b=aV;c=aC; gl_PointSize=1.; vec2 s=vec2(mod(aS,${S}.),floor(aS/${S}.))+.5; gl_Position=vec4(s/${S}.*2.-1.,0.,1.); }`, frag: `in vec4 a,b,c; ${OUT} void main(){ o0=a;o1=b;o2=c; }` });
    this.es = new THREE.Scene(); const pts = new THREE.Points(g, this.em); pts.frustumCulled = false; this.es.add(pts); this.ec = new THREE.Camera();
    // Draw: camera-facing quads that read their state in the vertex shader.
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.instanceCount = MAX;
    this.u = { t0: { value: null }, t1: { value: null }, t2: { value: null } };
    const m = new THREE.Mesh(q, material({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vert: /* glsl */ `uniform sampler2D t0,t1,t2; out vec2 vQ; flat out vec4 vI; out vec3 vW, vO; out float vZ; flat out float vHeat;
        void main(){ ivec2 i=ivec2(gl_InstanceID%${S},gl_InstanceID/${S}); vec4 p=texelFetch(t0,i,0), v=texelFetch(t1,i,0), c=texelFetch(t2,i,0); vQ=position.xy; vI=vec4(0); vW=p.xyz; vO=vec3(0); vZ=0.; vHeat=0.; if(p.w>=v.w){ gl_Position=vec4(2.,2.,2.,0.); return; }
          float k=p.w/v.w; int ty=int(c.x+.5); float s=mix(c.y,c.z,1.-pow(1.-k,ty==${P.TRAIL}?2.:3.)); vI=vec4(c.x,k,c.w,s); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec2 q=position.xy;
          if(ty==${P.SPARK}||ty==${P.DEBRIS}){ vec3 d=normalize(v.xyz+1e-3); vec3 sd=normalize(cross(d,normalize(uCam-p.xyz))); float l=ty==${P.SPARK}?s*(1.+length(v.xyz)*.10):s*1.3; vW=p.xyz+sd*q.x*s+d*q.y*l; }
          else { float a=c.w*6.283+(c.w-.5)*p.w*1.2; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q; vO=R*q.x+U*q.y; vW=p.xyz+vO*s; }
          vec4 e=viewMatrix*vec4(vW,1.); vZ=-e.z; gl_Position=projectionMatrix*e; }`,
      frag: /* glsl */ `in vec2 vQ; flat in vec4 vI; in vec3 vW, vO; in float vZ; flat in float vHeat; out vec4 o;
        void main(){ int ty=int(vI.x+.5); float k=vI.y, r=length(vQ); if(r>1.) discard; float zo=linDepth(textureLod(uDepthTex,gl_FragCoord.xy/uRes,0.).r); float soft=clamp((zo-vZ)/max(vI.w*.6,.3),0.,1.)*(ty==${P.SPLASH}?smoothstep(5.,30.,vZ)*.9+.1*smoothstep(1.,5.,vZ):smoothstep(.5,4.,vZ)); if(soft<=0.) discard;
          vec3 V=normalize(uCam-vW); vec4 n0=texture(uNoiseTex,vQ*.15+vI.z*7.+k*.05), n1=texture(uNoiseTex,vQ*.40+vI.z*3.1-k*.08+(n0.ba-.5)*.10); float n=n0.r*.58+n1.r*.42; vec3 c=vec3(0); float a=0.;
          float body=smoothstep(1.,.25,r+(n-.5)*1.25); vec3 sun=uSunColor*(.16+.30*pow(max(dot(-V,uSunDir),0.),5.)); vec3 U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); float lit=.72+.4*vQ.y*n;
          // puffs are shaded as lumpy balls: a sunlit side, a dark side and torn edges that dissolve with age
          vec3 N=normalize(vO+V*sqrt(max(1.-r*r,0.))*.8+(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*(n1.b-.5)+U*(n1.a-.5))*2.6); float lm=clamp(dot(N,uSunDir)*.62+.38,0.,1.); float torn=smoothstep(.0,.42,1.12-r*r-(1.-n)*(.72+.75*k)); vec3 glow=uSunColor*(lm*.30+.26*pow(max(dot(-V,uSunDir),0.),6.)*(1.-torn*.6)), dome=uAmbSky*(.52+.30*N.y);
          if(ty==${P.SMOKE}){ a=torn*.80*pow(1.-k,1.35)*smoothstep(.02,.16,k); c=(dome+glow)*mix(.10,.42,smoothstep(0.,.75,k))*(.5+n)*a+vec3(3.,.75,.12)*torn*exp(-k*13.)*smoothstep(.42,.66,n)*.9; }
          else if(ty==${P.DUST}){ a=torn*.70*(1.-k)*smoothstep(0.,.06,k); c=(dome*1.1+glow*1.25)*vec3(.60,.51,.41)*(.55+.8*n)*a; }
          else if(ty==${P.SHOCK}){ float w=.10+.10*k, e=smoothstep(w,0.,abs(r-.86)); a=e*.22*(1.-k)*(1.-k); c=(uAmbSky*1.2+sun+vec3(2.,1.2,.6)*(1.-k))*a; }
          else if(ty==${P.FIRE}){ float h=clamp(1.15-k*1.5-r*.45+(n-.5)*1.5,0.,1.); a=smoothstep(.0,.38,1.18-r*r-(1.-n)*(.70+1.0*k))*(1.-smoothstep(.45,1.,k))*.88; vec3 f=mix(vec3(1.5,.15,.015),mix(vec3(3.,1.15,.22),vec3(3.6,2.6,1.4),smoothstep(.55,1.,h)),smoothstep(.1,.6,h))*h*h*14.; c=(f/(.25+uSunColor.g*.08+.6)+(dome+glow)*.07)*a; a*=.93; }
          else if(ty==${P.SPARK}){ float e=smoothstep(1.,0.,abs(vQ.x))*smoothstep(1.,.2,abs(vQ.y)); c=mix(vec3(14.,8.,3.5),vec3(6.,1.2,.2),k)*e*(1.-k); }
          else if(ty==${P.TRAIL}){ a=mix(body,torn,.65)*.55*pow(1.-k,1.6)*smoothstep(0.,.03,k); c=(dome*1.55+glow*1.7)*a+vec3(9.,3.2,.8)*body*exp(-k*70.); }
          else if(ty==${P.DEBRIS}){ a=step(max(abs(vQ.x),abs(vQ.y)),.7)*(1.-smoothstep(.8,1.,k)); c=(uAmbSky+sun)*.09*a+vec3(3.,.7,.1)*a*exp(-k*4.); }
          else if(ty==${P.SPLASH}){ a=torn*(.35+.65*smoothstep(.45,.62,n1.r))*.72*(1.-k); c=(dome*1.6+glow*1.7)*a; }
          else if(ty==${P.FLARE}){ float g=exp(-r*r*7.); c=vec3(16.,9.,4.5)*(g+exp(-r*r*70.)*5.)*(1.-k*k); }
          else if(ty==${P.BUBBLE}){ a=smoothstep(.45,.95,r)*smoothstep(1.,.9,r)*.3+smoothstep(.4,.0,length(vQ-vec2(-.3,.35)))*.7; a*=1.-k*k; c=(uAmbSky*.9+sun*.6)*a; a*=.5; }
          else { float g=exp(-r*r*5.)*(1.-r); c=vec3(20.,11.,5.5)*g*pow(1.-k,2.5); }
          vec3 T=fogT(uCam,vW); c=c*T+fogColor(-V)*(1.-T)*a; o=vec4(c*soft,a*soft); }` })); m.frustumCulled = false; m.renderOrder = 3; this.group.add(m);
  }

  emit(type, x, y, z, vx, vy, vz, life, s0, s1) {
    if (this.n >= Q) return; const i = this.n++ * 4, [p, v, c] = this.arr; p.array[i] = x; p.array[i + 1] = y; p.array[i + 2] = z; p.array[i + 3] = 0; v.array[i] = vx; v.array[i + 1] = vy; v.array[i + 2] = vz; v.array[i + 3] = life;
    c.array[i] = type; c.array[i + 1] = s0; c.array[i + 2] = s1; c.array[i + 3] = Math.random(); this.slots.array[i / 4] = this.cursor; this.cursor = (this.cursor + 1) % MAX;
  }
  burst(type, p, n, speed, life, s0, s1, v = null, up = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.random() * 2 - 1, s = Math.sqrt(1 - c * c), k = speed * (0.06 + 0.94 * Math.random() ** 1.3); this.emit(type, p.x + c * s0 * 0.3, p.y, p.z + s * s0 * 0.3, Math.cos(a) * s * k + (v?.x || 0), c * k + up + (v?.y || 0), Math.sin(a) * s * k + (v?.z || 0), life * (0.5 + Math.random() * 0.5), s0 * (0.7 + Math.random() * 0.6), s1 * (0.6 + Math.random() * 0.8)); } }
  explosion(p, v, size = 1) {
    const k = v ? { x: v.x * 0.35, y: v.y * 0.35, z: v.z * 0.35 } : null; this.burst(P.FLASH, p, 1, 0, 0.35, 55 * size, 80 * size); this.emit(P.SHOCK, p.x, p.y, p.z, 0, 0, 0, 0.5 + 0.12 * size, 6 * size, 95 * size); this.burst(P.SMOKE, p, 30 * size | 0, 27 * size, 7, 4 * size, 24 * size, k, 4); this.burst(P.SMOKE, p, 14 * size | 0, 46 * size, 4.5, 2.5 * size, 13 * size, k, 6); // smoke first: later slots draw on top
    this.burst(P.FIRE, p, 50 * size | 0, 44 * size, 1.9, 3 * size, 13 * size, k, 3); this.burst(P.FIRE, p, 12 * size | 0, 12 * size, 1.2, 7 * size, 20 * size, k);
    this.burst(P.SPARK, p, 80 * size | 0, 140 * size, 1.7, 0.24, 0.08, k); this.burst(P.DEBRIS, p, 22 * size | 0, 75 * size, 4, 0.7, 0.5, k, 10);
  }
  /** Dust skirt racing outward along the ground. */
  skirt(p, n, speed, s0, s1, life = 5) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, k = speed * (0.35 + Math.random() * 0.75), r = s0 * Math.random(); this.emit(P.DUST, p.x + Math.cos(a) * r, p.y + Math.random() * s0, p.z + Math.sin(a) * r, Math.cos(a) * k, Math.random() * speed * 0.22, Math.sin(a) * k, life * (0.6 + Math.random() * 0.6), s0 * (0.7 + Math.random() * 0.5), s1 * (0.6 + Math.random() * 0.7)); } }
  /** Tall white column thrown up by something hitting the sea hard. */
  column(p, s = 1) { for (let i = 0; i < 90; i++) { const k = Math.random(), a = Math.random() * 6.283, r = 5 * s * (1 - k) * Math.random(); this.emit(P.SPLASH, p.x + Math.cos(a) * r, 1, p.z + Math.sin(a) * r, Math.cos(a) * (3 + 9 * (1 - k)) * s, (18 + 62 * k) * Math.sqrt(s), Math.sin(a) * (3 + 9 * (1 - k)) * s, 1.8 + Math.random() * 1.8, 1.6 * s, (6 + 7 * (1 - k)) * s); } this.splash(p, 50, 1.3 * s); }
  splash(p, n = 40, s = 1) { for (let i = 0; i < n; i++) this.emit(P.SPLASH, p.x + (Math.random() - 0.5) * 9 * s, 1, p.z + (Math.random() - 0.5) * 9 * s, (Math.random() - 0.5) * 18 * s, (12 + Math.random() * 38) * s, (Math.random() - 0.5) * 18 * s, 1 + Math.random() * 1.6, 1.4 * s, 9 * s); }

  /** Sheet of spray thrown along with a jet that is entering or leaving the sea. */
  spray(p, v, n = 90) { for (let i = 0; i < n; i++) { const k = 0.35 + Math.random() * 0.75, a = Math.random() * 6.283, r = 3 + Math.random() * 6; this.emit(P.SPLASH, p.x + Math.cos(a) * r, 1, p.z + Math.sin(a) * r, v.x * k + Math.cos(a) * 14, 8 + Math.random() * 34, v.z * k + Math.sin(a) * 14, 0.5 + Math.random() * 0.8, 0.25, 1.9); } }

  clear() { this.n = 0; for (const t of [this.a, this.b]) { this.renderer.setRenderTarget(t); this.renderer.setClearColor(0, 0); this.renderer.clear(); } this.renderer.setRenderTarget(null); }
  update(dt) {
    const R = this.renderer; if (this.n) { for (const a of [...this.arr, this.slots]) a.needsUpdate = true; this.eg.setDrawRange(0, this.n); R.setRenderTarget(this.a); R.render(this.es, this.ec); this.n = 0; }
    const u = this.sim.uniforms; ['t0', 't1', 't2'].forEach((k, i) => { u[k].value = this.a.textures[i]; }); u.uDt.value = dt; pass(R, this.sim, this.b); [this.a, this.b] = [this.b, this.a]; ['t0', 't1', 't2'].forEach((k, i) => { this.u[k].value = this.a.textures[i]; });
  }
}

/** Camera-facing ribbons: wingtip vortices. Points are stored in a ring and rebuilt each frame. */
export class Ribbon {
  constructor(n = 90, width = 0.22) {
    this.n = n; this.w = width; this.pts = []; const g = this.g = new THREE.BufferGeometry(), idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 2).setUsage(THREE.DynamicDrawUsage));
    Ribbon.mat ||= material({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vert: `in vec2 aA; out vec2 vA; out vec3 vW; out float vZ; void main(){ vA=aA; vW=position; vec4 e=viewMatrix*vec4(position,1.); vZ=-e.z; gl_Position=projectionMatrix*e; }`,
      frag: `in vec2 vA; in vec3 vW; in float vZ; out vec4 o; void main(){ if(linDepth(textureLod(uDepthTex,gl_FragCoord.xy/uRes,0.).r)<vZ) discard; float a=vA.x*(1.-vA.y*vA.y); vec3 V=normalize(vW-uCam); o=vec4((uAmbSky+uSunColor*(.15+.4*pow(max(dot(V,uSunDir),0.),6.)))*a,a); }` });
    this.mesh = new THREE.Mesh(g, Ribbon.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.t = 0;
  }
  clear() { this.pts.length = 0; this.g.setDrawRange(0, 0); }
  update(dt, p, alpha, cam) {
    this.t += dt; const L = this.pts; for (const q of L) q.age += dt; if (L.length) { L[0].x = p.x; L[0].y = p.y; L[0].z = p.z; L[0].a = alpha; } if (this.t > 0.028) { this.t = 0; L.unshift({ x: p.x, y: p.y, z: p.z, a: alpha, age: 0 }); if (L.length > this.n) L.pop(); }
    const P0 = this.g.attributes.position, A = this.g.attributes.aA; let live = false;
    for (let i = 0; i < L.length; i++) { const q = L[i], r = L[Math.min(L.length - 1, i + 1)], s = L[Math.max(0, i - 1)]; let dx = s.x - r.x, dy = s.y - r.y, dz = s.z - r.z, vx = cam.x - q.x, vy = cam.y - q.y, vz = cam.z - q.z, x = dy * vz - dz * vy, y = dz * vx - dx * vz, z = dx * vy - dy * vx; const l = Math.hypot(x, y, z) || 1, w = this.w * (1 + q.age * 0.9) / l, a = q.a * Math.max(0, 1 - i / this.n) * 0.5; if (a > 0.01) live = true; P0.setXYZ(i * 2, q.x + x * w, q.y + y * w, q.z + z * w); P0.setXYZ(i * 2 + 1, q.x - x * w, q.y - y * w, q.z - z * w); A.setXY(i * 2, a, 1); A.setXY(i * 2 + 1, a, -1); }
    this.mesh.visible = live; P0.needsUpdate = A.needsUpdate = true; this.g.setDrawRange(0, Math.max(0, L.length - 1) * 6);
  }
}

/** Tracers: one instanced draw of stretched, camera-facing quads. */
export class Tracers {
  constructor(max = 400) {
    this.max = max; const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b);
    this.mesh = new THREE.Mesh(g, material({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vert: `in vec3 iA; in vec4 iB; out vec2 vQ; out float vZ; flat out float vC; void main(){ vec3 p=mix(iA,iB.xyz,position.y); vec3 s=normalize(cross(iB.xyz-iA,uCam-p)); float w=max(.10,distance(uCam,p)*.0011); p+=s*position.x*w; vQ=position.xy; vC=iB.w; vec4 e=viewMatrix*vec4(p,1.); vZ=-e.z; gl_Position=projectionMatrix*e; }`,
      frag: `in vec2 vQ; in float vZ; flat in float vC; out vec4 o; void main(){ if(linDepth(textureLod(uDepthTex,gl_FragCoord.xy/uRes,0.).r)<vZ) discard; float k=(1.-abs(vQ.x))*smoothstep(0.,.7,vQ.y)*smoothstep(1.,.93,vQ.y); o=vec4(mix(vec3(16.,8.5,3.),vec3(16.,2.2,1.6),vC)*k,0.); }` })); this.mesh.frustumCulled = false;
  }
  set(list) { const n = Math.min(this.max, list.length); for (let i = 0; i < n; i++) { const b = list[i], k = 0.022; this.a.setXYZ(i, b.p.x - b.v.x * k, b.p.y - b.v.y * k, b.p.z - b.v.z * k); this.b.setXYZW(i, b.p.x, b.p.y, b.p.z, b.team ? 1 : 0); } this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.visible = n > 0; }
}
