import * as THREE from 'three';
import { shared, device, material, passMaterial, pass, target, rng } from '../core/gfx.js';

const N = device.phone ? 128 : 256, SIZES = [680, 83], CUT = 0.42; // two cascades: long swell and chop

/** JONSWAP spectrum with directional spreading, evolved and inverse-FFT'd on the GPU every frame. */
export class Ocean {
  constructor(renderer) {
    this.renderer = renderer; this.scene = new THREE.Scene();
    const f = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.casc = SIZES.map((L, c) => ({ L, h0: this.spectrum(L, c) }));
    this.a = target(N, N, { ...f, count: 2 }); this.b = target(N, N, { ...f, count: 2 });
    const mip = { count: 2, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    this.disp = target(N, N, mip); this.slope = target(N, N, { ...mip, anisotropy: 4 });
    const outs = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;`;
    this.evolve = passMaterial(/* glsl */ `${outs} uniform sampler2D uH0,uH1;
      vec4 ev(sampler2D s, float L){ ivec2 i=ivec2(gl_FragCoord.xy); vec2 n=vec2(i); n-=step(${N / 2}.,n)*${N}.; vec2 k=6.2831853*n/L; float kl=length(k);
        if(kl<1e-5) return vec4(0); vec4 h=texelFetch(s,i,0); float w=sqrt(9.81*kl)*uTime, c=cos(w), q=sin(w);
        vec2 H=vec2(h.x*c-h.y*q,h.x*q+h.y*c)+vec2(h.z*c-h.w*q,-(h.z*q+h.w*c)); vec2 d=k/kl;
        return vec4(H*(1.+d.x), d.y*vec2(H.y,-H.x)); }   // (height + i*Dx), Dz
      void main(){ o0=ev(uH0,${SIZES[0]}.); o1=ev(uH1,${SIZES[1]}.); }`, { uH0: { value: this.casc[0].h0 }, uH1: { value: this.casc[1].h0 } });
    this.fft = passMaterial(/* glsl */ `${outs} uniform sampler2D t0,t2; uniform int uSub; uniform bool uHoriz;
      vec4 bf(sampler2D s, ivec2 e, ivec2 o, vec2 t){ vec4 a=texelFetch(s,e,0), b=texelFetch(s,o,0); return a+vec4(t.x*b.x-t.y*b.y,t.x*b.y+t.y*b.x,t.x*b.z-t.y*b.w,t.x*b.w+t.y*b.z); }
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy); int i=uHoriz?p.x:p.y, hs=uSub>>1; int e=(i/uSub)*hs+(i&(hs-1)); int d=e+${N / 2}; float a=6.2831853*float(i&(uSub-1))/float(uSub); vec2 t=vec2(cos(a),sin(a));
        ivec2 pe=uHoriz?ivec2(e,p.y):ivec2(p.x,e), po=uHoriz?ivec2(d,p.y):ivec2(p.x,d); o0=bf(t0,pe,po,t); o1=bf(t2,pe,po,t); }`,
      { t0: { value: null }, t2: { value: null }, uSub: { value: 2 }, uHoriz: { value: true } });
    const two = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;`;
    // (height + i*Dx) lives in xy, Dz in z
    this.toDisp = passMaterial(/* glsl */ `${two} uniform sampler2D t0,t2;
      // A physically impossible sample (seen once in a while from the driver) is replaced by its neighbours.
      vec4 safe(sampler2D t, ivec2 p, float lim){ vec4 v=texelFetch(t,p,0); if(all(lessThan(abs(v),vec4(lim)))) return v; int M=${N - 1}; vec4 s=texelFetch(t,(p+ivec2(1,0))&M,0)+texelFetch(t,(p+ivec2(M,0))&M,0)+texelFetch(t,(p+ivec2(0,1))&M,0)+texelFetch(t,(p+ivec2(0,M))&M,0); s*=.25; return all(lessThan(abs(s),vec4(lim)))?s:vec4(0); }
      void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 a=safe(t0,p,9.), b=safe(t2,p,.9); o0=vec4(-a.y*1.15,a.x,-a.z*1.15,1); o1=vec4(-b.y*1.05,b.x,-b.z*1.05,1); }`, { t0: { value: null }, t2: { value: null } });
    this.toSlope = passMaterial(/* glsl */ `${two} uniform sampler2D t0,t1;
      vec4 sl(sampler2D t, float L){ ivec2 p=ivec2(gl_FragCoord.xy); int M=${N - 1}; float e=2.*L/${N}.; vec3 l=texelFetch(t,(p+ivec2(M,0))&M,0).xyz, r=texelFetch(t,(p+ivec2(1,0))&M,0).xyz, d=texelFetch(t,(p+ivec2(0,M))&M,0).xyz, u=texelFetch(t,(p+ivec2(0,1))&M,0).xyz;
        vec3 dx=(r-l)/e, dz=(u-d)/e; float J=(1.+dx.x)*(1.+dz.z)-dx.z*dz.x; vec2 s=vec2(dx.y/max(.35,1.+dx.x), dz.y/max(.35,1.+dz.z)); return vec4(s, J, dot(s,s)); }
      void main(){ o0=sl(t0,${SIZES[0]}.); o1=sl(t1,${SIZES[1]}.); }`, { t0: { value: this.disp.textures[0] }, t1: { value: this.disp.textures[1] } });
    this.buildMesh();
  }

  spectrum(L, c) {
    const d = new Float32Array(N * N * 4), r = rng(77 + c), U = 11.5, F = 220e3, g = 9.81, wd = [0.82, 0.57];
    const alpha = 0.076 * (U * U / (F * g)) ** 0.22, wp = 22 * (g * g / (U * F)) ** (1 / 3), dk = 2 * Math.PI / L;
    const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2831853 * r());
    const amp = (kx, ky) => {
      const k = Math.hypot(kx, ky); if (k < 1e-5 || (c === 0 ? k >= CUT : k < CUT)) return 0;
      const w = Math.sqrt(g * k), s = w <= wp ? 0.07 : 0.09, S = alpha * g * g / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** Math.exp(-((w - wp) ** 2) / (2 * s * s * wp * wp));
      const ct = (kx * wd[0] + ky * wd[1]) / k, D = ct > 0 ? 2 / Math.PI * ct * ct * 0.93 + 0.012 : 0.012;
      return Math.sqrt(S * D * (g / (2 * w)) / k * dk * dk / 2) * Math.exp(-((k * 0.09) ** 2) * 0.5);
    };
    const h = new Float32Array(N * N * 2);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const kx = (i < N / 2 ? i : i - N) * dk, ky = (j < N / 2 ? j : j - N) * dk, a = amp(kx, ky) * Math.SQRT1_2; h[(j * N + i) * 2] = a * gauss(); h[(j * N + i) * 2 + 1] = a * gauss(); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, m = ((N - j) % N) * N + (N - i) % N; d.set([h[k * 2], h[k * 2 + 1], h[m * 2], h[m * 2 + 1]], k * 4); }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
  }

  /** `rate`: at most this many wave updates per second (0 = every frame). */
  simulate(rate = 0) {
    const now = shared.uTime.value; if (rate && now >= this.last && now - this.last < 1 / rate) return; this.last = now; const R = this.renderer; pass(R, this.evolve, this.a); // one attachment per cascade
    let src = this.a, dst = this.b; const u = this.fft.uniforms;
    for (const hz of [true, false]) for (let s = 2; s <= N; s *= 2) { u.uHoriz.value = hz; u.uSub.value = s; u.t0.value = src.textures[0]; u.t2.value = src.textures[1]; pass(R, this.fft, dst); [src, dst] = [dst, src]; }
    this.toDisp.uniforms.t0.value = src.textures[0]; this.toDisp.uniforms.t2.value = src.textures[1];
    pass(R, this.toDisp, this.disp); pass(R, this.toSlope, this.slope);
  }

  buildMesh() {
    // Polar grid centred on the camera: ring spacing grows with distance.
    const seg = device.phone ? 96 : 200, rings = device.phone ? 100 : 150, pos = [], idx = []; let r = 0;
    for (let j = 0; j <= rings; j++) { const t = j / rings; r = (device.phone ? 2.4 : 1.5) * j + 100000 * Math.pow(t, 7.5); for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; pos.push(Math.cos(a) * r, r, Math.sin(a) * r); } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.ssrSteps = { value: 26 };
    this.mat = material({
      side: THREE.DoubleSide,
      uniforms: { uD0: { value: this.disp.textures[0] }, uD1: { value: this.disp.textures[1] }, uS0: { value: this.slope.textures[0] }, uS1: { value: this.slope.textures[1] }, uSSR: this.ssrSteps, uSceneTex: shared.uSceneTex, uCloudTex: shared.uCloudTex },
      vert: /* glsl */ `uniform sampler2D uD0,uD1; out vec3 vW; out vec2 vB; out float vH;
        void main(){ vec2 xz=uCam.xz+position.xz*(1.+max(uCam.y-60.,0.)*.004*smoothstep(4000.,0.,position.y)); float d=length(vec3(xz-uCam.xz,uCam.y)); float cell=max(position.y*.0314,1.5);
          vec3 p=textureLod(uD0,xz/${SIZES[0]}.,log2(max(cell/${(SIZES[0] / N).toFixed(3)},1.))).xyz*smoothstep(9000.,2500.,d);
          p+=textureLod(uD1,xz/${SIZES[1]}.,log2(max(cell/${(SIZES[1] / N).toFixed(3)},1.))).xyz*smoothstep(700.,150.,d);
          float bed=heightAt(xz); p*=(smoothstep(.5,-18.,bed)*.9+.1)*uSwell; vB=xz; vH=p.y; vW=vec3(xz.x,0,xz.y)+p; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      frag: /* glsl */ `in vec3 vW; in vec2 vB; in float vH; out vec4 o; uniform sampler2D uS0,uS1,uSceneTex,uCloudTex; uniform int uSSR;
        // March the reflected ray through the opaque depth buffer.
        vec4 ssr(vec3 P, vec3 R, float dist){
          float t=max(.6,dist*.012), grow=uSSR>30?1.17:uSSR>22?1.21:1.25; float j=ign(gl_FragCoord.xy+fract(uTime*7.)*37.); t*=1.+(grow-1.)*j; float pt=0.;
          for(int i=0;i<uSSR;i++){ vec3 q=P+R*t; vec4 c=uViewProj*vec4(q,1.); if(c.w<=0.) break; vec2 uv=c.xy/c.w*.5+.5; if(uv!=clamp(uv,0.,1.)) break;
            float z=linDepth(textureLod(uDepthTex,uv,0.).r);
            if(z<c.w && z>c.w-max(8.,(t-pt)*1.9)-dist*.01){ float a=pt,b=t; vec2 hu=uv;
              for(int k=0;k<6;k++){ float m=(a+b)*.5; vec4 e=uViewProj*vec4(P+R*m,1.); hu=e.xy/e.w*.5+.5; if(linDepth(textureLod(uDepthTex,hu,0.).r)<e.w) b=m; else a=m; }
              vec3 hp=worldPos(hu,textureLod(uDepthTex,hu,0.).r); if(hp.y<-.5){ pt=t; t*=grow; continue; } // that was the sea bed behind the surface: keep going
              vec2 ed=smoothstep(0.,.09,hu)*smoothstep(1.,.93,hu); vec2 sm=vec2(.0006,.0045)*(1.+min(dist*.0015,2.)); vec3 hc=(textureLod(uSceneTex,hu,0.).rgb*2.+textureLod(uSceneTex,hu+sm,0.).rgb+textureLod(uSceneTex,hu-sm,0.).rgb)*.25; /* ripples draw reflections out */ return vec4(applyFog(hc,hp), ed.x*ed.y*float(z<uNearFar.y*.6)); }
            pt=t; t*=grow; }
          return vec4(0); }
        void main(){
          vec2 uv=gl_FragCoord.xy/uRes; float dz=textureLod(uDepthTex,uv,0.).r; float zo=linDepth(dz), zw=1./gl_FragCoord.w; if(zo<zw) discard;
          vec3 V=normalize(uCam-vW); float dist=length(uCam-vW);
          vec4 s0=texture(uS0,vB/${SIZES[0]}.), s1=texture(uS1,vB/${SIZES[1]}.);
#ifdef LITE
          vec4 s2=s1.yxzw, s3=vec4(0);
#else
          vec4 s2=texture(uS1,vB.yx/23.7+.37), s3=texture(uS0,vB.yx/3170.+.21);
#endif
          float f1=smoothstep(5000.,300.,dist), f2=smoothstep(900.,40.,dist);
          vec2 sl=s0.xy+s1.xy*mix(.35,1.,f1)+s2.xy*.45*f2+s3.xy*.35; float bed=heightAt(vB); float calm=mix(.35,1.,smoothstep(0.,-22.,bed))*uSwell; float puff=uSwell<.5?mix(.35,1.5,smoothstep(.34,.66,texture(uNoiseTex,vB/1900.-uTime*.0016).r)):1.; sl*=calm*puff; // on lakes, breezes ruffle parts of a mirror
          if(uUnder>.5){ // seen from below: a bright window straight up, total internal reflection around it
            vec3 I=-V, n=normalize(vec3(-sl.x,1.,-sl.y)), T=refract(I,-n,1.33), body=seaColor(vec3(0,.25,0)), u=body;
            if(dot(T,T)>.1){ float f=pow(1.-clamp(dot(T,n),0.,1.),4.); vec3 s=dz<1.?textureLod(uSceneTex,uv,0.).rgb:skyColor(T,1.)+uSunColor*(pow(max(dot(T,uSunDir),0.),900.)*9.+pow(max(dot(T,uSunDir),0.),60.)*.25); u=mix(s*.85,body,f); }
            u+=uSunColor*ripple(vB/34.)*.035; o=vec4(seaView(u,I,dist,gl_FragCoord.xy),1.); return; }
          // unresolved slope variance becomes roughness, so far water keeps a broad sun glitter
          float var=max(0.,s0.w-dot(s0.xy,s0.xy))+max(0.,s1.w-dot(s1.xy,s1.xy))+(1.-f1)*.012; float rough=clamp(sqrt(.012*min(1.,uSwell*1.4)+var*.55*calm),.055,.42);
          vec3 N=normalize(vec3(-sl.x,1.,-sl.y)); if(dot(N,V)<.02) N=normalize(N+V*(.02-dot(N,V))*1.05);
          float F=.02+.98*pow(1.-max(dot(N,V),0.),5.)*mix(1.,.62,smoothstep(.1,.4,rough));
          vec3 R=reflect(-V,N); R.y=abs(R.y)+.01; R=normalize(R);
          vec3 refl=skyColor(R,1.5+rough*6.);
          vec4 rc=uViewProj*vec4(vW+R*9000.,1.); vec2 ru=rc.xy/rc.w*.5+.5; if(rc.w>0.&&ru==clamp(ru,0.,1.)){ vec4 cl=textureLod(uCloudTex,ru,0.); vec2 ed=smoothstep(0.,.12,ru)*smoothstep(1.,.88,ru); refl=mix(refl,refl*cl.a+cl.rgb,ed.x*ed.y); }
          vec3 Rs=reflect(-V,normalize(vec3(-sl.x*mix(.55,.24,clamp(uSwell,0.,1.)),1.,-sl.y*mix(.55,.24,clamp(uSwell,0.,1.))))); Rs.y=abs(Rs.y)+.004;
          if(uSSR>0){ vec4 h=ssr(vW+vec3(0,.3,0),normalize(Rs),dist); refl=mix(refl,h.rgb,h.a); }
          // refraction through the water column
          vec2 ruv=clamp(uv+N.xz*.05*clamp(4./zw*10.,0.,1.),0.,1.); float rd=textureLod(uDepthTex,ruv,0.).r; if(linDepth(rd)<zw){ ruv=uv; rd=dz; }
          vec3 gp=worldPos(ruv,rd); float th=rd>=1.?400.:length(gp-vW); vec3 abs_=exp(-th*(MAPID==1?vec3(.12,.026,.022):vec3(.17,.055,.038)));
          float sh=cloudShadow(vW)*texture(uLandTex,vB/WORLD+.5).z*cityShadow(vW); if(max(abs(vB.x),abs(vB.y))>WORLD*.5) sh=cloudShadow(vW);
          vec3 body=uSeaCol*(uAmbSky*2.2+uSunColor*sh*max(uSunDir.y,.08)*.55);
          float sss=pow(max(dot(V,-uSunDir)*.5+.5,0.),3.)*clamp(vH*.35+.25,0.,1.5); body+=vec3(.012,.115,.092)*uSunColor*sh*sss*.34*(1.-F); body*=.82+.5*clamp(vH*.22+.4,0.,1.);
          vec3 refr=textureLod(uSceneTex,ruv,0.).rgb*abs_+body*(1.-abs_)+vec3(.10,.13,.14)*blastLight(vW,vec3(0,1,0));
          vec3 c=mix(refr,refl,F); c+=uSunColor*sh*ggx(N,V,uSunDir,rough,.02)*1.25;
          // whitecaps from the wave Jacobian, plus surf where the sea floor rises
          float fn=texture(uNoiseTex,vB/13.+sl*.1).r*.6+texture(uNoiseTex,vB/47.).r*.6; vec2 wv=vec2(dot(vB,vec2(.82,.57)),dot(vB,vec2(-.57,.82))); float lace=mix(.5,texture(uNoiseTex,vB/6.1+sl*.16).g*.6+texture(uNoiseTex,vB.yx/2.7-sl*.1).g*.4,f2); float fo=smoothstep(.70,.22,s0.z+(s1.z-1.)*.42)*calm; float lines=smoothstep(.60,.80,texture(uNoiseTex,wv/vec2(420.,31.)).r)*smoothstep(2600.,400.,dist)*.16*calm; // foam streaks lie along the wind
          float surf=smoothstep(-7.,-.3,bed)*smoothstep(.45,.95,fn+.35*sin(bed*1.7+uTime*1.1+fn*5.)); fo=clamp(max(max(fo*smoothstep(.30,.62,fn*.55+lace*.55),lines*lace),surf*(.45+.75*lace)),0.,1.); fo=max(fo,smoothstep(2.4,.2,th)*.8*smoothstep(.3,.6,fn*.5+lace*.5));
          float wk=0.; for(int i=0;i<8;i++){ vec4 S=uShips[i]; if(S.w<=0.) continue; vec2 q=vB-S.xy; float R=S.w*4.; if(dot(q,q)>R*R) continue; vec2 h=vec2(cos(S.z),sin(S.z)); float a=S.w*.46-dot(q,h), b=abs(q.y*h.x-q.x*h.y); if(a<0.) continue; float hw=S.w*.075, k=a/S.w; wk=max(wk,max(smoothstep(hw*(1.1+k*.35),hw*.2,b)*step(.9,k)*exp(-(k-.9)*.95), smoothstep(hw*(.35+k*.12),0.,abs(b-hw*.9-a*.20))*exp(-k*1.5))); } fo=max(fo,wk*smoothstep(.22,.62,fn+wk*.25)); // bow waves and wakes
          c=mix(c,vec3(.82,.88,.9)*(uSunColor*sh*max(uSunDir.y,.12)/PI+uAmbSky+blastLight(vW,vec3(0,1,0)))*.95,fo*.85*smoothstep(12000.,1500.,dist));
          if(MAPID==4){ // drifting pack ice: flat plates split by dark leads
            float n=texture(uNoiseTex,vB/1500.+uTime*.0002).r*.75+texture(uNoiseTex,vB/310.).r*.25, lead=texture(uNoiseTex,vB/150.).g; float ice=smoothstep(.505,.530,n)*(1.-smoothstep(.60,.70,lead))*smoothstep(-4.,-12.,bed); vec4 tx=texture(uNoiseTex,vB/23.); float sh2=.70+.45*tx.r, rim=smoothstep(.505,.530,n)*(1.-smoothstep(.530,.545,n))+smoothstep(.52,.60,lead)*(1.-smoothstep(.60,.70,lead)); vec3 In=normalize(vec3((tx.b-.5)*.5,1.,(tx.a-.5)*.5)); float gl=ggx(In,V,uSunDir,.28,.04);
            c=mix(c,mix(vec3(.30,.52,.62),vec3(.80,.86,.92),smoothstep(.53,.57,n)*(1.-rim*.7))*sh2*(uSunColor*sh*max(uSunDir.y,.10)/PI+uAmbSky*.9+blastLight(vW,vec3(0,1,0)))+uSunColor*sh*gl*.5+refl*.06,ice*.96); }
          o=vec4(applyFog(c,vW),1.); }`,
    });
    const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
}
