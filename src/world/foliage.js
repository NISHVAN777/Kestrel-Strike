import * as THREE from 'three';
import { material } from '../core/gfx.js';

// Procedural forest. Trees have no CPU data: each instance wraps around the camera on a world grid and
// the vertex shader decides its position, species, size and whether it exists at all.
function treeGeometry(rings, seg) {
  const pos = [], idx = [];
  // trunk (y<0 marks it)
  for (const t of [0, 1]) for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; pos.push(Math.cos(a), -1 - t, Math.sin(a)); }
  for (let i = 0; i < 4; i++) { const a = i, b = (i + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  const o = 8;
  for (let r = 0; r <= rings; r++) for (let i = 0; i < seg; i++) { const a = (i + (r & 1) * 0.5) / seg * Math.PI * 2; pos.push(Math.cos(a), r / rings, Math.sin(a)); }
  for (let r = 0; r < rings; r++) for (let i = 0; i < seg; i++) { const a = o + r * seg + i, b = o + r * seg + (i + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

function layer({ rings, seg, n, spacing, inner, seed }) {
  const g = treeGeometry(rings, seg); g.instanceCount = n * n;
  const m = material({
    side: THREE.DoubleSide,
    vert: /* glsl */ `out vec3 vW, vN; out vec4 vT; const int GN=${n}; const float SP=${spacing.toFixed(2)};
      void main(){
        vec2 g = vec2(gl_InstanceID%GN, gl_InstanceID/GN); vec2 cc=uCam.xz/SP; vec2 cell = g + float(GN)*floor((cc-g)/float(GN)+.5);
        vec2 r = hash22(cell+${seed}.); vec2 xz=(cell+.15+.7*r)*SP; float R=float(GN)*SP*.5; float d=distance(xz,uCam.xz);
        gl_Position=vec4(2.,2.,2.,0.); vW=vec3(0); vN=vec3(0,1,0); vT=vec4(0);
        float fade = smoothstep(R,R*.86,d)*smoothstep(${(inner * 0.9).toFixed(1)}-1.,${inner.toFixed(1)},d); if(fade<=0.||max(abs(xz.x),abs(xz.y))>16000.) return;
        float h=heightAt(xz); if(h<9.) return; vec4 land=textureLod(uLandTex,xz/WORLD+.5,0.); vec2 nn=land.xy*2.-1.; float ny=sqrt(max(.03,1.-dot(nn,nn)));
        float r3=hash12(cell+71.), r4=hash12(cell-33.);
        float forest=forestMask(xz,h,ny); if(forest < r3*.72+.04) return;
        float con = step(r4, smoothstep(120.,480.,h)*.85+.15);          // conifers take over with altitude
        float H=(con>.5?mix(19.,36.,r.x):mix(12.,21.,r.y))*fade; float W=con>.5?H*.21:H*.42;
        vec3 p=position; vec3 q; vec3 nrm;
        if(p.y<0.){ float t=-1.-p.y; q=vec3(p.x*H*.022,t*H*.35,p.z*H*.022); nrm=vec3(p.x,0,p.z); vT.x=0.; }
        else { float t=p.y; float jag=.62+.68*hash12(vec2(p.x*37.+p.y*91.,p.z*53.)+cell); float rad, y;
          if(con>.5){ rad=(1.-t)*(.72+.42*fract(t*${rings / 2}.+.02))*jag; y=mix(.12,1.,t); nrm=normalize(vec3(p.x,.45,p.z)); }
          else { rad=sqrt(max(0.,1.-pow(2.*t-.86,2.)*.98))*step(t,.995)*step(.005,t)*jag; y=mix(.26,1.,t); nrm=normalize(vec3(p.x*rad,(t-.45)*1.8,p.z*rad)); }
          q=vec3(p.x*rad*W,y*H,p.z*rad*W); vT.x=1.; }
        float gust=textureLod(uNoiseTex,xz/900.-uTime*vec2(.021,.015),0.).r; q.xz += (vec2(.82,.57)*(gust-.35)*.075+vec2(sin(uTime*1.7+cell.x*.7+cell.y),cos(uTime*2.3+cell.y*.9))*(.006+.016*gust))*q.y*q.y/H; // gusts roll across the forest
        float an=r4*6.28; q.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*q.xz; nrm.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*nrm.xz;
        vW=vec3(xz.x,h-.4,xz.y)+q; vN=normalize(nrm+vec3(nn.x,0.,nn.y)*.6); vT.y=con; vT.z=r3; vT.w=q.y/H;
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    frag: /* glsl */ `in vec3 vW,vN; in vec4 vT; out vec4 o;
      void main(){ vec4 land=texture(uLandTex,vW.xz/WORLD+.5); float d=distance(vW,uCam);
        float lf=texture(uNoiseTex,(vW.xz+vW.y*vec2(.7,-.6))/9.).r;
        if(vT.x>.5 && d<900. && lf<.40+.1*vT.z) discard;
        vec3 leaf=mix(mix(vec3(.05,.085,.022),vec3(.105,.105,.028),vT.z), vec3(.02,.045,.02)*(1.+.5*vT.z), vT.y);
        vec3 col=vT.x>.5?leaf*(.55+.9*lf):vec3(.07,.05,.035); float sh=land.z*cloudShadow(vW); vec3 N=normalize(vN);
        vec3 V=normalize(uCam-vW); float nl=max(dot(N,uSunDir)*.75+.25,0.); float tr=pow(max(dot(-V,uSunDir),0.),4.)*.6;
        float ao=mix(.35,1.,vT.w)*land.w;
        o=vec4(col*((nl+tr)*sh*ao*uSunColor/PI*1.15+ao*mix(uAmbGround,uAmbSky,N.y*.5+.5)),1.); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

export class Foliage {
  constructor() { this.scene = new THREE.Group(); }
  /** density: 0 off, 0.5 phones, 1 medium, 2 high */
  set(density) {
    this.scene.children.slice().forEach((m) => { m.geometry.dispose(); m.material.dispose(); this.scene.remove(m); });
    if (!density) return;
    if (density < 1) { this.scene.add(layer({ rings: 6, seg: 5, n: 26, spacing: 15, inner: 0, seed: 5 }), layer({ rings: 4, seg: 3, n: 48, spacing: 42, inner: 26 * 15 * 0.42, seed: 5 })); return; }
    const near = density > 1 ? 72 : 48, far = density > 1 ? 210 : 132;
    this.scene.add(layer({ rings: 8, seg: 7, n: near, spacing: 13, inner: 0, seed: 5 }));
    this.scene.add(layer({ rings: 4, seg: 4, n: far, spacing: density > 1 ? 23 : 28, inner: near * 13 * 0.42, seed: 5 }));
  }
}
