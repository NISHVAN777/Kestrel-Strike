import * as THREE from 'three';
import { shared, passMaterial, pass, target } from '../core/gfx.js';

/** Volumetric cloud layer: ray-marched at low resolution, accumulated over time, upsampled by depth. */
export class Clouds {
  constructor(renderer) { this.renderer = renderer; this.noise(); this.materials(); this.steps = 44; this.reset = true; }

  noise() {
    const R = this.renderer;
    const lib = /* glsl */ `in vec2 vUv; out vec4 o; uniform float uZ;
      float wor(vec3 p, float per){ p*=per; vec3 i=floor(p), f=p-i; float d=9.; for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec3 g=vec3(x,y,z); vec3 r=g+hash33(mod(i+g,per)+per)-f; d=min(d,dot(r,r)); } return 1.-min(1.,sqrt(d)); }
      float per3(vec3 p, float per){ p*=per; vec3 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.); float v[8]; for(int k=0;k<8;k++){ vec3 g=vec3(k&1,(k>>1)&1,k>>2); v[k]=dot(hash33(mod(i+g,per)+91.)*2.-1.,f-g); }
        return mix(mix(mix(v[0],v[1],u.x),mix(v[2],v[3],u.x),u.y),mix(mix(v[4],v[5],u.x),mix(v[6],v[7],u.x),u.y),u.z); }
      float wf(vec3 p, float f){ return wor(p,f)*.625+wor(p,f*2.)*.25+wor(p,f*4.)*.125; }`;
    const bake = (n, body) => {
      const rt = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false }); const t = rt.texture;
      t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
      const m = passMaterial(lib + body, { uZ: { value: 0 } });
      for (let z = 0; z < n; z++) { m.uniforms.uZ.value = (z + 0.5) / n; pass(R, m, rt, z); }
      m.dispose(); return t;
    };
    shared.uShape3D.value = bake(80, /* glsl */ `void main(){ vec3 p=vec3(vUv,uZ); float pn=per3(p,4.)*.55+per3(p,8.)*.28+per3(p,16.)*.14; pn=clamp(pn*.9+.5,0.,1.); float w=wf(p,4.); float pw=clamp((pn-(w-1.))/(2.-w)*1.15-.1,0.,1.); pw=mix(w,1.,pn*.75)*.92; o=vec4(pw, wf(p,5.), wf(p,9.), pn); }`);
    shared.uDetail3D.value = bake(32, /* glsl */ `void main(){ vec3 p=vec3(vUv,uZ); o=vec4(wf(p,3.),wf(p,5.),per3(p,6.)*.6+.5,wor(p,8.)); }`);
    const w = target(512, 512, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const m = passMaterial(lib + /* glsl */ `void main(){ float a=fbmP(vUv*5.,5.,6)*.75+.5; float b=wf(vec3(vUv,.5),7.); float c=fbmP(vUv*3.+1.7,3.,3)*.8+.5; o=vec4(clamp(a*.62+b*.45-.03,0.,1.),clamp(c,0.,1.),b,1.); }`, { uZ: { value: 0 } });
    pass(R, m, w); m.dispose(); shared.uWeather.value = w.texture;
  }

  materials() {
    this.march = passMaterial(/* glsl */ `in vec2 vUv; layout(location=0) out vec4 o; layout(location=1) out vec4 oD;
#ifdef LITE
#define LS_FINE false
#else
#define LS_FINE true
#endif
      uniform sampler3D uShape3D,uDetail3D; uniform int uSteps; uniform float uFrame;
      float density(vec3 p, bool hi, bool fine){
        float h=(p.y-CLOUD_B)/(CLOUD_T-CLOUD_B); if(h<0.||h>1.) return 0.;
        vec2 w=textureLod(uWeather,p.xz/38000.+uTime*vec2(.00018,.00007),0.).rg; float cov=smoothstep(1.-uCoverage-.085,1.-uCoverage+.22,w.r); if(cov<=.001) return 0.;
        float top=mix(.32,1.,w.g*cov+.15*cov); float prof=smoothstep(0.,.10,h)*smoothstep(top,top*.45,h);
        vec3 q=p+vec3(uTime*9.,0,uTime*4.); vec4 s=textureLod(uShape3D,q/vec3(3300.,mix(2900.,2100.,step(uCloudY.y-uCloudY.x,1500.)),3300.),0.);
        float base=s.r*.62+s.g*.24+s.b*.14; float d=base*prof-(1.-cov*.62); d=d/(cov*.62+.001); if(d<=0.) return 0.;
        if(hi){ vec4 e=textureLod(uDetail3D,(q+vec3(0,uTime*5.,0))/540.,0.); float er=mix(e.r*.7+e.g*.3,1.-(e.r*.7+e.g*.3),clamp(h*5.,0.,1.)); if(fine){ vec4 e2=textureLod(uDetail3D,(q+vec3(0,uTime*7.,0))/163.,0.); er=er*.62+(e2.r*.6+e2.b*.4)*.56; } d-=er*.55*(1.-smoothstep(0.,.95,d)); }
        return clamp(d*3.5*uCloudY.z,0.,1.);
      }
      float hg(float c,float g){ return (1.-g*g)/(12.566*pow(1.+g*g-2.*g*c,1.5)); }
      void main(){
        float dz=textureLod(uDepthTex,vUv,0.).r; vec3 rd=worldRay(vUv), ro=uCam; float tm=dz>=1.?1e9:length(worldPos(vUv,dz)-ro);
        if(rd.y<-.0001) tm=min(tm,-ro.y/rd.y); // the sea surface
        float a=(CLOUD_B-ro.y)/rd.y, b=(CLOUD_T-ro.y)/rd.y; float t0=max(min(a,b),0.), t1=min(min(max(a,b),tm),34000.);
        if(ro.y>CLOUD_B&&ro.y<CLOUD_T) t0=0.;
        o=vec4(0,0,0,1); oD=vec4(20000.); if(t1<=t0) return;
        float j=fract(ign(gl_FragCoord.xy)+uFrame*.61803399); float k=1.9/float(uSteps); float dt0=min(38.*44./float(uSteps), (t1-t0)/float(uSteps)*2.); float t=t0; float T=1.; vec3 L=vec3(0); float wd=0., ws=0.; int empty=0;
        float mu=dot(rd,uSunDir); float sig=.030; vec3 amb0=uAmbGround*1.2+uAmbSky*.35, amb1=uAmbSky*1.15;
        t+=(dt0+k*t0*.6)*j;
        for(int i=0;i<uSteps;i++){
          float dt=dt0+k*.62*t; if(t>t1||T<.02) break; vec3 p=ro+rd*t; float d=density(p,true,t<5200.&&LS_FINE);
          if(d>.003){ empty=0;
            
#ifdef LITE
            const int LS=3; float od=0., s=130.;
#else
            const int LS=5; float od=0., s=60.;
#endif
            vec3 q=p; for(int l=0;l<LS;l++){ if(l>2&&T<.4) break; q+=uSunDir*s; od+=density(q,l<2&&LS>3,false)*s; s*=1.75; }
            float tau=od*sig; float lt=0., aa=1., bb=1., cc=1.; for(int n=0;n<3;n++){ lt+=aa*exp(-tau*bb)*mix(hg(mu,.72*cc),hg(mu,-.18*cc),.35); aa*=.62; bb*=.24; cc*=.5; }
            float h=clamp((p.y-CLOUD_B)/(CLOUD_T-CLOUD_B),0.,1.); float powder=1.-.62*exp(-d*5.);
            vec3 S=uSunColor*lt*4.*powder+mix(amb0*.8,amb1,h*h*.6+h*.4)*(.42+.58*(1.-d)); S*=uCloudTint; if(MAPID==3){ vec2 cr=p.xz-vec2(-300.,-7900.); S+=vec3(1.5,.34,.05)*exp(-dot(cr,cr)/2.6e7)*(1.-h)*(1.-h)*(.35+.65*uNight); } // ash lit from below by the crater
            float st=min(dt,t1-t+dt*.5); float e=exp(-d*sig*st); L+=T*(1.-e)*S; ws+=T*(1.-e); wd+=T*(1.-e)*t; T*=e; t+=dt;
          } else { empty++; t+=dt*(empty>2?1.7:1.); }
        }
        if(ws>0.){ wd/=ws; vec3 fT=fogT(ro,ro+rd*wd); float fade=smoothstep(33000.,17000.,wd); L=(L*fT+fogColor(rd)*(1.-fT)*(1.-T)); L*=fade; T=mix(1.,T,fade); oD=vec4(wd); }
        o=vec4(L,T);
      }`, { uSteps: { value: 44 }, uFrame: { value: 0 }, uShape3D: shared.uShape3D, uDetail3D: shared.uDetail3D });
    this.accum = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D uCur,uDist,uHist; uniform float uReset; uniform vec2 uPx;
      void main(){ vec4 c=textureLod(uCur,vUv,0.); vec4 mn=c,mx=c,av=c; float d=textureLod(uDist,vUv,0.).r;
        for(int k=0;k<8;k++){ int i=k<4?k:k+1; vec2 q=vec2(i%3-1,i/3-1)*uPx; vec4 s=textureLod(uCur,vUv+q,0.); mn=min(mn,s); mx=max(mx,s); av+=s; d=min(d,textureLod(uDist,vUv+q,0.).r); } av/=9.;
        vec3 p=uCam+worldRay(vUv)*d; vec4 e=uPrevViewProj*vec4(p,1.); vec2 u=e.xy/e.w*.5+.5; vec4 h=clamp(textureLod(uHist,u,0.),mn-(mx-mn)*.25,mx+(mx-mn)*.25);
        float w=(uReset>.5||e.w<0.||u!=clamp(u,0.,1.))?1.:.12; o=mix(h,mix(c,av,.35),w); }`,
      { uCur: { value: null }, uDist: { value: null }, uHist: { value: null }, uReset: { value: 1 }, uPx: { value: new THREE.Vector2() } });
    // Depth-aware upsample, blended over the scene: colour + scene * transmittance.
    this.composite = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform vec2 uLow; uniform sampler2D uCloudTex;
      void main(){ float z=linDepth(textureLod(uDepthTex,vUv,0.).r);
#ifdef LITE
        o=mix(vec4(0,0,0,1),(textureLod(uCloudTex,vUv+vec2(.5,.17)/uLow,0.)+textureLod(uCloudTex,vUv+vec2(-.17,.5)/uLow,0.)+textureLod(uCloudTex,vUv+vec2(-.5,-.17)/uLow,0.)+textureLod(uCloudTex,vUv+vec2(.17,-.5)/uLow,0.))*.25,smoothstep(500.,1500.,z)); return; // nothing hangs in front of nearby things
#endif
        vec2 q=vUv*uLow-.5, i=floor(q), f=q-i; vec4 s=vec4(0); float w=0.; float jit=ign(gl_FragCoord.xy)-.5; f=clamp(f+jit*.35,0.,1.);
        for(int k=0;k<4;k++){ vec2 g=vec2(k&1,k>>1); vec2 u=(i+g+.5)/uLow; float zz=linDepth(textureLod(uDepthTex,u,0.).r); float b=mix(1.-f.x,f.x,g.x)*mix(1.-f.y,f.y,g.y)+.002; b/=1e-3+abs(log(z/zz)); s+=textureLod(uCloudTex,u,0.)*b; w+=b; }
        o=s/w; }`, { uLow: { value: new THREE.Vector2() }, uCloudTex: shared.uCloudTex },
      { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  }

  resize(w, h) {
    this.raw?.dispose(); this.h0?.dispose(); this.h1?.dispose();
    this.raw = target(w, h, { count: 2 }); this.h0 = target(w, h); this.h1 = target(w, h); this.reset = true;
    this.accum.uniforms.uPx.value.set(1 / this.raw.width, 1 / this.raw.height); this.composite.uniforms.uLow.value.set(this.raw.width, this.raw.height);
    shared.uCloudTex.value = this.h0.texture;
  }
  clear() { if (this.empty) return; this.empty = true; const R = this.renderer; R.setRenderTarget(this.h0); R.setClearColor(0, 1); R.clear(); R.setClearColor(0, 0); this.reset = true; shared.uCloudTex.value = this.h0.texture; }
  render(frame) {
    this.empty = false;    const R = this.renderer; this.march.uniforms.uSteps.value = this.steps; this.march.uniforms.uFrame.value = frame % 64;
    pass(R, this.march, this.raw);
    const u = this.accum.uniforms; u.uCur.value = this.raw.textures[0]; u.uDist.value = this.raw.textures[1]; u.uHist.value = this.h0.texture; u.uReset.value = this.reset ? 1 : 0; this.reset = false;
    pass(R, this.accum, this.h1); [this.h0, this.h1] = [this.h1, this.h0]; shared.uCloudTex.value = this.h0.texture;
  }
}
