import * as THREE from 'three';
import { shared, device, material } from '../core/gfx.js';

/** Snow or volcanic ash in the air: flakes that wrap around the camera and stretch into streaks with speed. */
export class Fall {
  constructor() {
    const n = this.n = device.phone ? 900 : 2600, a = new Float32Array(n * 6); for (let i = 0; i < n * 2; i++) a[i * 3] = i & 1; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.u = { uVel: { value: new THREE.Vector3() }, uKind: { value: 0 } };
    this.mesh = new THREE.LineSegments(g, material({ uniforms: this.u, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vert: /* glsl */ `uniform vec3 uVel; uniform float uKind; out float vA; flat out float vS; out float vZ; void main(){ int i=gl_VertexID/2; vec3 r=hash33(vec3(float(i),7.,3.)); const float B=110.; vec3 w=mix(vec3(5.,-4.5,3.),vec3(3.5,-2.2,2.),uKind);
        vec3 p=r*B+w*uTime+vec3(sin(uTime*1.1+r.z*30.),0.,cos(uTime*.9+r.x*30.))*1.6; p=mod(p-uCam,B)-B*.5; float l=length(p); vA=smoothstep(B*.5,B*.2,l)*smoothstep(1.5,5.,l); vS=r.y; p+=(uVel-w)*(position.x-.5)*.008+vec3(0.,.12*position.x,0.); vec4 e=viewMatrix*vec4(uCam+p,1.); vZ=-e.z; gl_Position=projectionMatrix*e; }`,
      frag: /* glsl */ `in float vA,vZ; flat in float vS; uniform float uKind; out vec4 o; void main(){ if(linDepth(textureLod(uDepthTex,gl_FragCoord.xy/uRes,0.).r)<vZ) discard; float a=vA*(.35+.5*vS); vec3 snow=(uAmbSky*1.1+uSunColor*.16)*a, ash=uAmbSky*.10*a; float ember=step(.94,vS); vec3 c=mix(snow,mix(ash,vec3(4.5,1.,.18)*a*(.5+.5*sin(uTime*9.+vS*300.)),ember),uKind); o=vec4(c,a*mix(1.,1.-ember,uKind)); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  set(kind) { this.on = !!kind; this.u.uKind.value = kind === 'ash' ? 1 : 0; }
  update(vel, show) { this.mesh.visible = this.on && show; this.u.uVel.value.copy(vel); }
}
