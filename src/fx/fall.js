import * as THREE from 'three';
import { shared, device, material } from '../core/gfx.js';

/** Snow, ash, leaves, petals or blown sand in the air: flakes that wrap around the camera and stretch into streaks with speed. */
export class Fall {
  constructor() {
    const n = this.n = device.phone ? 900 : 2600, a = new Float32Array(n * 6); for (let i = 0; i < n * 2; i++) a[i * 3] = i & 1; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.u = { uVel: { value: new THREE.Vector3() }, uKind: { value: 0 }, uTone: { value: new THREE.Vector4(1, 1, 1, 1) } };
    this.mesh = new THREE.LineSegments(g, material({ uniforms: this.u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vert: /* glsl */ `uniform vec3 uVel; uniform vec4 uTone; uniform float uKind; out float vA; flat out float vS; out float vZ; void main(){ int i=gl_VertexID/2; vec3 r=hash33(vec3(float(i),7.,3.)); const float B=110.; int K=int(uKind+.5); vec3 w=K==0?vec3(5.,-4.5,3.):K==1?vec3(3.5,-2.2,2.):K==2?vec3(6.,-1.8,3.):vec3(26.,-.4,9.);
        vec3 p=r*B+w*uTime+vec3(sin(uTime*1.1+r.z*30.),0.,cos(uTime*.9+r.x*30.))*(K==2?5.:1.6); p=mod(p-uCam,B)-B*.5; float l=length(p); vA=smoothstep(B*.5,B*.2,l)*smoothstep(1.5,5.,l); vS=r.y; if(K>1) vA*=step(r.z,uTone.w); p+=(uVel-w)*(position.x-.5)*(K==3?.013:.008)+(K==2?vec3(sin(uTime*7.+r.x*40.),cos(uTime*5.+r.y*40.),sin(uTime*6.+r.z*40.))*.22*(position.x-.5):vec3(0.))+vec3(0.,.12*position.x,0.); vec4 e=viewMatrix*vec4(uCam+p,1.); vZ=-e.z; gl_Position=projectionMatrix*e; }`,
      frag: /* glsl */ `in float vA,vZ; flat in float vS; uniform float uKind; uniform vec4 uTone; out vec4 o; void main(){ if(linDepth(textureLod(uDepthTex,gl_FragCoord.xy/uRes,0.).r)<vZ) discard; float a=vA*(.35+.5*vS); if(uKind>1.5){ vec3 t=uTone.rgb*(.7+.6*vS); o=vec4(t*(uAmbSky*.9+uSunColor*.20)*a,a*.9); return; } vec3 snow=(uAmbSky*1.1+uSunColor*.16)*a, ash=uAmbSky*.10*a; float ember=step(.94,vS); vec3 c=mix(snow,mix(ash,vec3(4.5,1.,.18)*a*(.5+.5*sin(uTime*9.+vS*300.)),ember),uKind); o=vec4(c,a*mix(1.,1.-ember,uKind)); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  set(kind) { this.on = !!kind; this.u.uKind.value = { snow: 0, ash: 1, leaves: 2, petals: 2, sand: 3 }[kind] || 0; const t = { leaves: [0.75, 0.27, 0.04, 0.16], petals: [0.95, 0.55, 0.62, 0.10], sand: [0.72, 0.42, 0.24, 0.55] }[kind]; if (t) this.u.uTone.value.set(...t); }
  update(vel, show) { this.mesh.visible = this.on && show; this.u.uVel.value.copy(vel); }
}
