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
    vert: /* glsl */ `out vec3 vW, vN; out vec4 vT; out vec2 vS; const int GN=${n}; const float SP=${spacing.toFixed(2)};
      void main(){
        vec2 g = vec2(gl_InstanceID%GN, gl_InstanceID/GN); vec2 cc=uCam.xz/SP; vec2 cell = g + float(GN)*floor((cc-g)/float(GN)+.5);
        vec2 r = hash22(cell+${seed}.); vec2 xz=(cell+.15+.7*r)*SP; float R=float(GN)*SP*.5; float d=distance(xz,uCam.xz);
        gl_Position=vec4(2.,2.,2.,0.); vW=vec3(0); vN=vec3(0,1,0); vT=vec4(0); vS=vec2(0);
        float fade = smoothstep(R,R*.86,d)*smoothstep(${(inner * 0.9).toFixed(1)}-1.,${inner.toFixed(1)},d); if(fade<=0.||max(abs(xz.x),abs(xz.y))>16000.) return;
        float h=heightAt(xz); if(h<9.) return; vec4 land=textureLod(uLandTex,xz/WORLD+.5,0.); vec2 nn=land.xy*2.-1.; float ny=sqrt(max(.03,1.-dot(nn,nn)));
        float r3=hash12(cell+71.), r4=hash12(cell-33.);
        float forest=forestMask(xz,h,ny), bush=0.; if(forest < r3*.72+.04){ ${inner ? 'return;' : `float n=textureLod(uNoiseTex,xz/310.,0.).r; if(d>520.||ny<.72||h<10.||h>1150.||r3>smoothstep(.42,.62,n)*.75||length(xz-CITY_C)<uTownR+50.||MAPID==4||MAPID==3) return; bush=1.;`} }
        int M=MAPID; float con = (M==1?0.:M==4?1.:M==2?step(r4,smoothstep(500.,1000.,h)*.8+.12):step(r4, smoothstep(120.,480.,h)*.85+.15))*(1.-bush);          // conifers take over with altitude
        float H=(con>.5?mix(19.,36.,r.x):mix(12.,21.,r.y))*fade; float W=con>.5?H*.21:H*.37; int form=0; /* 0 tree or bush, 1 palm, 2 cactus, 3 burnt snag */ if(M==1&&bush<.5){ H*=.8; if(r4>smoothstep(20.,95.,h)*.85+.12){ form=1; H=mix(11.,19.,r.x)*fade; W=H*.62; } else { H*=mix(.65,1.2,r3); W=H*mix(.46,.68,r.x); } } if(M==5&&r4>.45){ form=2; } if(M==3&&bush<.5){ form=3; con=1.; H=mix(9.,20.,r.x)*fade; W=H*.10; } if(bush>.5){ H=mix(2.2,5.5,r.y*r.y)*fade*(M==5?.7:1.); W=H*.8; } if(form==2){ H=mix(3.5,8.,r.x)*fade; W=H*.13; }
        vec3 p=position; vec3 q; vec3 nrm;
        if(p.y<0.){ float t=-1.-p.y; q=vec3(p.x*H*.022,t*H*(form==1?.86:form==3?.8:.35),p.z*H*.022)*(form==1?vec3(.8,1.,.8):vec3(1.)); if(form==1) q.x+=t*t*H*.12; nrm=vec3(p.x,0,p.z); vT.x=0.; vT.w=t*.3; }
        else { float t=p.y; float jag=.72+.5*hash12(vec2(p.x*37.+p.y*91.,p.z*53.)+cell); float rad, y, lob=0.;
          if(con>.5){ float tier=fract(t*${(rings / 2).toFixed(1)}+.02); rad=(1.-t)*(.62+.62*tier)*jag; y=mix(.10,1.,t)-rad*.10*tier; lob=tier; nrm=normalize(vec3(p.x,.45,p.z)); }
          else { rad=sqrt(max(0.,1.-pow(2.*t-.86,2.)*.98))*step(t,.995)*step(.005,t); nrm=normalize(vec3(p.x*rad,(t-.45)*1.8,p.z*rad)); vec3 L=nrm; float best=-1.; // a crown is a heap of leafy domes, each with its own lit top and dark foot
            for(int i=0;i<${inner ? 3 : 6};i++){ vec2 e=hash22(cell*1.7+float(i)*13.); float u=e.y*1.5-.45, s=sqrt(max(0.,1.-u*u)); vec3 q=vec3(cos(e.x*6.28)*s,u,sin(e.x*6.28)*s); float k=dot(nrm,q); if(k>best){ best=k; L=q; } }
            lob=smoothstep(.45,.98,best); rad*=(.70+.44*lob)*mix(1.,jag,.45); y=mix(bush>.5?.02:.24,1.,t)+.07*lob-.03; nrm=normalize(nrm*1.7-L*.75+vec3(0,.12,0)); }
          if(form==1){ vS=p.xz*t; q=vec3(p.x*t*W+H*.12,H*(.86+.10*sin(t*2.4)-.26*t*t),p.z*t*W); nrm=normalize(vec3(p.x*.4,1.,p.z*.4)); lob=.45+.55*t; y=1.; }
          else if(form==2){ rad=sqrt(max(0.,1.-pow(max(0.,(t-.72)/.28),2.)))*(mod(floor(atan(p.z,p.x)*1.2732+8.5),2.)>.5?1.:.8); y=t; q=vec3(p.x*rad*W,y*H,p.z*rad*W); nrm=normalize(vec3(p.x,.25*t,p.z)); lob=.85; }
          else q=vec3(p.x*rad*W,y*H,p.z*rad*W); vT.x=form==1?3.:form==2?4.:1.+bush; vT.w=mix(.30,1.,lob)*mix(.55,1.,clamp(y,0.,1.)); }
        float gust=textureLod(uNoiseTex,xz/900.-uTime*vec2(.021,.015),0.).r; q.xz += (vec2(.82,.57)*(gust-.35)*.075+vec2(sin(uTime*1.7+cell.x*.7+cell.y),cos(uTime*2.3+cell.y*.9))*(.006+.016*gust))*q.y*q.y/H; // gusts roll across the forest
        float an=r4*6.28; q.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*q.xz; nrm.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*nrm.xz;
        vW=vec3(xz.x,h-.4-(M==1&&form==0?smoothstep(.93,.60,ny)*H*.42:0.),xz.y)+q; vN=normalize(nrm+vec3(nn.x,0.,nn.y)*.6); vT.y=con; vT.z=hash12(cell+7.);
        gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    frag: /* glsl */ `in vec3 vW,vN; in vec4 vT; in vec2 vS; out vec4 o;
      void main(){ vec4 land=texture(uLandTex,vW.xz/WORLD+.5); float d=distance(vW,uCam);
        float lf=texture(uNoiseTex,(vW.xz+vW.y*vec2(.7,-.6))/9.).r;
        float lg=texture(uNoiseTex,(vW.zx-vW.y*vec2(.5,.8))/3.7).r; vec3 V=normalize(uCam-vW); bool palm=abs(vT.x-3.)<.3, cact=vT.x>3.7; if(palm){ float l=length(vS), w=abs(fract(atan(vS.y,vS.x)*1.7507+vT.z*3.)-.5)*2., comb=step(.28,fract(l*17.+w*1.3)); if(w>(1.-l*l)*.62+.10||(d<420.&&w>.16&&comb<.5)) discard; } else if(!cact && vT.x>.5 && d<900. && lf*.6+lg*.4+abs(dot(normalize(vN),V))*.75 < .64) discard; // leaves break up the outline only
        vec3 broad=mix(vec3(.030,.066,.016),vec3(.085,.115,.026),vT.z); broad=mix(broad,vec3(.19,.105,.022),step(.975,vT.z)*.7); int M=MAPID; if(M==1) broad*=vec3(.8,1.18,.9); else if(M==2) broad=vT.z<.18?broad:mix(mix(vec3(.34,.055,.012),vec3(.42,.15,.018),smoothstep(.2,.55,vT.z)),vec3(.42,.27,.035),smoothstep(.55,.95,vT.z)); else if(M==3) broad=vec3(.030,.030,.018); else if(M==5) broad=mix(vec3(.10,.095,.035),vec3(.17,.14,.055),vT.z); if(palm) broad=mix(vec3(.035,.085,.018),vec3(.10,.15,.030),vT.z); if(cact) broad=mix(vec3(.055,.085,.040),vec3(.10,.13,.060),vT.z); vec3 leaf=mix(broad, mix(vec3(.013,.034,.018),vec3(.032,.058,.024),vT.z)*(M==3?vec3(.9,.45,.6):vec3(1.)), vT.y);
        vec3 col=vT.x>.5?leaf*mix(.95,.18+1.75*smoothstep(.25,.75,lf*.45+lg*.55),smoothstep(1600.,300.,d)):vec3(.07,.05,.035); float sh=land.z*cloudShadow(vW); vec4 nx=texture(uNoiseTex,(vW.xz+vW.y*vec2(.4,.9))/5.3)-.5; vec3 N=normalize(normalize(vN)+vec3(nx.b,nx.r*.4,nx.a)*.9*smoothstep(1100.,200.,d));
        if(M==4&&vT.x>.5) col=mix(col,vec3(.62,.67,.74),smoothstep(.25,.95,vT.w+(lf-.5)*.9)*.72); else if(M==4) col*=.7; // snow lies on the branches
        float nl=max(dot(N,uSunDir)*.75+.25,0.); float tr=pow(max(dot(-V,uSunDir),0.),4.)*.6;
        float ao=vT.w*land.w; tr*=.4+.8*lf;
        o=vec4(col*((nl+tr)*sh*mix(.45,1.,vT.w)*uSunColor/PI*1.3+ao*mix(uAmbGround,uAmbSky,N.y*.5+.5)),1.); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

export class Foliage {
  constructor() { this.scene = new THREE.Group(); }
  /** density: 0 off, 0.5 phones, 1 medium, 2 high */
  set(density) {
    this.scene.children.slice().forEach((m) => { m.geometry.dispose(); m.material.dispose(); this.scene.remove(m); });
    if (!density) return;
    if (density < 1) { this.scene.add(layer({ rings: 6, seg: 5, n: 30, spacing: 14, inner: 0, seed: 5 }), layer({ rings: 4, seg: 3, n: 64, spacing: 34, inner: 30 * 14 * 0.42, seed: 5 })); return; }
    const near = density > 1 ? 80 : 58, far = density > 1 ? 220 : 148;
    this.scene.add(layer({ rings: 8, seg: 8, n: near, spacing: 11, inner: 0, seed: 5 }));
    this.scene.add(layer({ rings: 4, seg: 4, n: far, spacing: density > 1 ? 21 : 24, inner: near * 11 * 0.42, seed: 5 }));
  }
}
