import * as THREE from 'three';
import { shared, material } from '../core/gfx.js';

// Two small ray-marched volumes that ride on the airframe, in its local space (nose -Z).
const VERT = /* glsl */ `out vec3 vP; flat out vec3 vC; void main(){ vP=position; vC=(inverse(modelMatrix)*vec4(uCam,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const RAY = /* glsl */ `in vec3 vP; flat in vec3 vC; out vec4 o; uniform sampler3D uDetail3D; uniform vec3 uMin,uMax;
  vec2 span(vec3 rd){ vec3 a=(uMin-vC)/rd, b=(uMax-vC)/rd; vec3 n=min(a,b), f=max(a,b); vec2 t=vec2(max(max(n.x,n.y),max(n.z,0.)), min(f.x,min(f.y,f.z)));
    vec2 uv=gl_FragCoord.xy/uRes; vec3 wr=worldRay(uv); vec3 fw=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); t.y=min(t.y, linDepth(textureLod(uDepthTex,uv,0.).r)/dot(wr,fw)); return t; }`;
const volume = (min, max, frag, uniforms, blend) => {
  const size = new THREE.Vector3().subVectors(max, min), g = new THREE.BoxGeometry(size.x, size.y, size.z); g.translate((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  const m = new THREE.Mesh(g, material({ vert: VERT, frag: RAY + frag, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, uniforms: { uMin: { value: min }, uMax: { value: max }, uDetail3D: shared.uDetail3D, ...uniforms }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: blend }));
  m.frustumCulled = false; return m;
};

/** Condensation: sheet over the wings under G, leading-edge vortices at high alpha, a cone near Mach 1. */
export function vaporVolume() {
  const u = { uG: { value: 0 }, uMach: { value: 0 }, uAoA: { value: 0 } };
  const mesh = volume(new THREE.Vector3(-7.5, -4.2, -6), new THREE.Vector3(7.5, 5, 13), /* glsl */ `uniform float uG,uMach,uAoA;
    float noise(vec3 p){ vec3 q=vec3(p.x*.11,p.y*.16,p.z*.055-uTime*2.6); return textureLod(uDetail3D,q,0.).r*.62+textureLod(uDetail3D,q*2.7+.3,0.).r*.38; }
    // condensation sheet hugging the upper wing surface
    float sheet(vec3 p){ float ax=abs(p.x), s=p.z-(-1.0+(ax-1.8)*.97), h=.14+.17*max(s,0.), y=max(p.y-.18,0.); float k=smoothstep(0.,1.2,s)*smoothstep(10.,3.,s)*smoothstep(6.6,5.4,ax)*smoothstep(.7,1.7,ax)*exp(-y*y/(h*h)); return k<.01?0.:k*smoothstep(.72-.45*uG,1.02-.3*uG,noise(p))*uG*2.4; }
    float rest(vec3 p){ float d=0., ax=abs(p.x), no=noise(p);
      if(uAoA>.01){ float s=p.z+4.6; if(s>0.){ vec2 c=vec2(1.15+.10*s,.38+.075*s); float r=.10+.045*s; vec2 e=vec2(ax,p.y)-c; float a=atan(e.y,e.x); d+=exp(-dot(e,e)/(r*r))*smoothstep(0.,1.5,s)*smoothstep(17.,6.,s)*uAoA*1.7*(.45+.25*sin(a*2.+s*3.-uTime*40.)+no*.4); } }
      if(uMach>.01){ float s=p.z+1.6, r=length(vec2(p.x,p.y*1.12)); vec2 an=vec2(p.x,p.y)/max(r,.01); float ns=textureLod(uDetail3D,vec3(an*.9,p.z*.07-uTime*1.7),0.).r; float R=1.1+s*1.12-.07*s*s+(ns-.5)*.7; float edge=3.5+(ns-.5)*2.6; float cut=smoothstep(edge+.5,edge-.7,s)*smoothstep(-.1,1.5,s);
        d+=(smoothstep(.75+.16*s,0.,abs(r-R))*1.0+smoothstep(R,R*.5,r)*smoothstep(1.5,3.6,s)*.22)*cut*smoothstep(.25,.85,no*.55+ns*.55)*uMach*1.25; }
      return d; }
    void main(){ vec3 rd=normalize(vP-vC); vec2 t=span(rd); if(t.y<=t.x) discard; float j=hash12(gl_FragCoord.xy+floor(fract(uTime*3.7)*511.)); float T=1.;
      if(uG>.01){ vec3 a=(vec3(-6.7,.05,-2.)-vC)/rd, b=(vec3(6.7,2.7,10.)-vC)/rd, n=min(a,b), f=max(a,b); float u=max(t.x,max(n.x,max(n.y,n.z))), w=min(t.y,min(f.x,min(f.y,f.z))); if(w>u){ float dt=(w-u)/22., s=u+dt*j; for(int i=0;i<22;i++){ T*=exp(-sheet(vC+rd*s)*dt*1.15); s+=dt; } } }
      if(uAoA+uMach>.01){ float dt=(t.y-t.x)/34., s=t.x+dt*j; for(int i=0;i<34;i++){ T*=exp(-rest(vC+rd*s)*dt*1.15); s+=dt; } }
      if(T>.995) discard; float mu=dot(worldRay(gl_FragCoord.xy/uRes),uSunDir); vec3 L=uAmbSky*1.05+uSunColor*(.13+.34*pow(max(mu,0.),6.)); o=vec4(L*(1.-T),1.-T); }`, u, THREE.OneMinusSrcAlphaFactor);
  mesh.renderOrder = 5;
  return { mesh, set(g, mach, aoa) { u.uG.value = g; u.uMach.value = mach; u.uAoA.value = aoa; mesh.visible = g > 0.01 || mach > 0.01 || aoa > 0.01; } };
}

/** Afterburner plume with shock diamonds. */
export function plumeVolume(engines, hue = 0) {
  const u = { uAB: { value: 0 }, uThr: { value: 0 }, uE: { value: engines[1].clone() }, uHue: { value: hue } }, e = engines[0], x = Math.abs(e.x) + 0.9;
  const mesh = volume(new THREE.Vector3(-x, e.y - 0.9, e.z - 0.5), new THREE.Vector3(x, e.y + 0.9, e.z + 11), /* glsl */ `uniform float uAB,uThr,uHue; uniform vec3 uE;
    void main(){ vec3 rd=normalize(vP-vC); vec2 t=span(rd); if(t.y<=t.x) discard; const int N=30; float dt=(t.y-t.x)/float(N); float s=t.x+dt*fract(ign(gl_FragCoord.xy)+uTime*5.1); vec3 c=vec3(0); float L=1.6+uAB*8.2+.35*sin(uTime*61.);
      vec3 hot=mix(vec3(.45,.5,1.6),vec3(1.5,.35,.5),uHue);
      for(int i=0;i<N;i++){ if(s>t.y) break; vec3 p=vC+rd*s; float z=p.z-uE.z; float r=length(vec2(abs(p.x)-abs(uE.x),p.y-uE.y)); s+=dt; if(z<-.4||z>L) continue; float k=clamp(z/L,0.,1.);
        float n=textureLod(uDetail3D,vec3(p.xy*.35,p.z*.16-uTime*5.),0.).r; float R=.56*(1.-.55*k)*(.85+.3*n); float core=exp(-r*r/(R*R*.42)); float dia=pow(.5+.5*cos(z*4.3+.5),4.)*exp(-r*r/.035)*exp(-z*.33);
        float f=(1.-k)*(1.-k); c+=dt*(mix(hot,vec3(1.7,.62,.22),smoothstep(.05,.75,k))*core*f*(.35+uAB*2.6)+dia*vec3(2.4,2.,2.6)*uAB*5.); }
      o=vec4(c*(.18+.82*max(uAB,uThr*.12))*2.6,0.); }`, u, THREE.OneFactor);
  mesh.renderOrder = 6; return { mesh, set(ab, thr) { u.uAB.value = ab; u.uThr.value = thr; mesh.visible = ab > 0.02 || thr > 0.3; } };
}
