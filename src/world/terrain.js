import * as THREE from 'three';
import { WORLD, CITY } from '../core/glsl.js';
import { height, areaUniforms } from './relief.js';
import { shared, device, material, passMaterial, pass, target, clamp } from '../core/gfx.js';

const RES = 2048, LEAF = 512, GRID = 32, DETAIL = { value: 2.3 }, MAXN = 700;

// Water erosion: noise stripes that run downhill and branch, carved into the slopes of the finished relief.
const ERODE = /* glsl */ `in vec2 vUv; out vec4 o; uniform sampler2D tH; uniform float uCut; float H(ivec2 p){ return texelFetch(tH,clamp(p,ivec2(0),ivec2(${RES - 1})),0).r; }
vec3 gully(vec2 p, vec2 dir){ vec2 ip=floor(p), fp=p-ip; vec3 va=vec3(0); float wt=0.; for(int i=-2;i<=1;i++) for(int j=-2;j<=1;j++){ vec2 q=vec2(i,j), h=hash22(ip-q)*.5, pp=fp+q-h; float d=dot(pp,pp), w=exp(-d*2.), m=dot(pp,dir)*6.2831853; wt+=w; va+=vec3(cos(m),-sin(m)*dir)*w; } return va/wt; }
void main(){ ivec2 i=ivec2(gl_FragCoord.xy); vec2 p=(vUv-.5)*WORLD; float h=H(i), t=WORLD/${RES}.; vec2 g=vec2(0); for(int k=-2;k<=2;k++) g+=vec2(H(i+ivec2(2,k))-H(i+ivec2(-2,k)), H(i+ivec2(k,2))-H(i+ivec2(k,-2)))*.2; g/=4.*t;
  float s=length(g), k=smoothstep(45.,260.,h)*smoothstep(.10,.45,s); vec3 e=vec3(0); float cut=0.;
  if(k>0.){ vec2 dir=vec2(g.y,-g.x)*(1.5/max(s,.35)); float a=.5, f=1.; for(int n=0;n<5;n++){ vec3 q=gully(p/560.*f, dir+e.zy*vec2(1.,-1.)*.9); e+=q*a*vec3(1.,f,f); a*=.5; f*=2.; } cut=(e.x-.35)*k*uCut; }
  o=vec4(h+cut*mix(34.,74.,smoothstep(300.,1200.,h)),0,0,1); }`;

const FRAG = /* glsl */ `
in vec3 vW; out vec4 o; uniform sampler2D uCityMap;
vec4 tex(vec2 p){ return texture(uNoiseTex,p); }
vec3 cityGround(vec2 p, float dist, vec3 base, out float emis){
  vec2 c = p-CITY_C; float B=${CITY.block.toFixed(1)}, R=${(CITY.road / 2).toFixed(1)};
  vec2 id = floor(c/B); vec2 f = (fract(c/B)-.5)*B; vec2 e = B*.5-abs(f);   // distance to the road centre lines
  float road = 1.-smoothstep(R-.4,R+.4,min(e.x,e.y)); float walk = 1.-smoothstep(R+4.,R+4.6,min(e.x,e.y));
  float kind = texelFetch(uCityMap, ivec2(id)+32, 0).r;
  int M = MAPID; vec3 lot = M==4 ? vec3(.62,.66,.70)*(.75+.4*tex(p/45.).r) : M==5 && kind>=.2 ? vec3(.44,.27,.155)*(.7+.5*tex(p/45.).r) : kind<.2 ? vec3(.055,.095,.028)*(.6+.9*tex(p/60.).r) : vec3(.17,.165,.155)*(.7+.5*tex(p/45.).r);
  vec3 col = mix(lot, vec3(.23,.225,.215), walk);
  vec3 asph = vec3(.035,.036,.04)*(.8+.5*tex(p/18.).r);
  float along = e.x<e.y ? f.y : f.x, across = min(e.x,e.y); bool inter = max(e.x,e.y)<R+1.;
  float lane = (1.-smoothstep(.12,.3,abs(across-.25))) + step(.5,fract(along/9.))*(1.-smoothstep(.1,.25,abs(across-R*.5)));
  if(!inter) asph = mix(asph, vec3(.55,.5,.38), clamp(lane,0.,1.)*smoothstep(1400.,300.,dist)*.7);
  float cross_ = step(R+.5, max(e.x,e.y))*step(max(e.x,e.y),R+4.)*step(.5,fract(across/1.3));
  asph = mix(asph, vec3(.5), cross_*smoothstep(900.,200.,dist)*.7);
  col = mix(col, asph, road);
  // street lamps and traffic
  float lamp = exp(-pow(abs(fract(along/32.)-.5)*32.,2.)/60.)*exp(-pow(across-R,2.)/18.);
  float sgn = e.x<e.y ? sign(f.x) : sign(f.y); float ln = floor(along/3.);
  float sp = along + sgn*uTime*14. + hash12(id*7.+(e.x<e.y?3.:9.))*200.; float slot=floor(sp/14.);
  float car = step(.62,hash12(vec2(slot, (e.x<e.y?id.x:id.y+91.)*3.+sgn)))*smoothstep(2.4,.6,abs(fract(sp/14.)*14.-7.))*smoothstep(1.4,.4,abs(across-R*.5))*smoothstep(1150.,1350.,dist); // far traffic is only a string of lights
  emis = road*car*1.6*(.25+uNight) + uNight*lamp*.42;
  return mix(base, col, smoothstep(uTownR,uTownR-50.,length(c)));
}
// Cliffs are sampled stretched downhill, so cracks and buttresses stand upright; flats use the plain projection.
#define FLUTE vec4 X=tex(vec2(vW.z,h*.36)/150.), Y=tex(p/170.), Z=tex(vec2(vW.x,h*.36)/150.), x2=tex(vec2(vW.z,h*.5)/31.), y2=tex(p/34.), z2=tex(vec2(vW.x,h*.5)/31.); rk=X*w.x+Y*w.y+Z*w.z; rk2=x2*w.x+y2*w.y+z2*w.z; X-=.5; Y-=.5; Z-=.5; x2-=.5; y2-=.5; z2-=.5; rn=(vec3(0.,X.a*.5,X.b)*w.x+vec3(Y.b,0.,Y.a)*w.y+vec3(Z.b,Z.a*.5,0.)*w.z)*2.6*mid+(vec3(0.,x2.a*.5,x2.b)*w.x+vec3(y2.b,0.,y2.a)*w.y+vec3(z2.b,z2.a*.5,0.)*w.z)*1.7*near;
void main(){
  float dist = length(vW-uCam); vec2 p = vW.xz; float h = vW.y;
  vec4 land = texture(uLandTex, p/WORLD+.5); vec3 N; N.xz = land.xy*2.-1.; N.y = sqrt(max(.03,1.-dot(N.xz,N.xz)));
  float near = smoothstep(2600.,200.,dist), mid = smoothstep(14000.,2500.,dist);
  vec4 a = tex(p/1900.), b = tex(p/260.), c = tex(p/41.);
#ifdef LITE
  vec4 d = c; if(uRich>.5) d = tex(p/7.3);
#else
  vec4 d = tex(p/7.3);
#endif
  float steep = 1.-N.y; float n = a.r*.5+b.r*.35+c.r*.15;
  // triplanar rock
  vec3 w = pow(abs(N),vec3(4.)); w/=w.x+w.y+w.z;
#ifdef LITE
  vec4 rk = mix(tex(p/150.), tex(vec2(p.x+p.y,h*.4)/150.), smoothstep(.3,.7,w.x+w.z)), rk2 = c; vec3 rn = vec3(rk.b-.5,0.,rk.a-.5)*2.*mid;
  if(uRich>.5) { FLUTE }
#else
  vec4 rk, rk2; vec3 rn; FLUTE
#endif
  float rockN = mix(rk.r, rk.r*.6+rk2.r*.4, mid), crack = smoothstep(.62,.95,rk.g)*mid*.55+smoothstep(.6,.95,rk2.g)*near*.5;
  // micro normals from the noise gradients
  vec2 g = (b.ba-.5)*.55*mid + (c.ba-.5)*.6*near + (d.ba-.5)*.4*smoothstep(500.,60.,dist);
  float rocky = smoothstep(.20,.34,steep+(n-.5)*.16);
  float bed = h+a.r*150.+b.r*34.+(p.x+p.y*.6)*.09, ledge = tex(vec2(bed/210.,a.g*.3)).r; // tilted beds of harder and softer stone
  N = normalize(N + mix(vec3(g.x,0.,g.y), rn, rocky) + vec3(0.,(ledge-.5)*1.1*rocky*mid,0.));
  int M = MAPID; const vec3 RA[6]=vec3[6](vec3(.17,.155,.145),vec3(.20,.205,.18),vec3(.16,.150,.145),vec3(.050,.045,.044),vec3(.13,.145,.165),vec3(.30,.115,.055)), RB[6]=vec3[6](vec3(.41,.365,.315),vec3(.50,.485,.43),vec3(.38,.345,.30),vec3(.175,.148,.135),vec3(.36,.385,.41),vec3(.60,.30,.155)), RC[6]=vec3[6](vec3(.36,.27,.20),vec3(.36,.36,.27),vec3(.34,.25,.18),vec3(.16,.075,.050),vec3(.26,.28,.31),vec3(.70,.47,.29)), RD[6]=vec3[6](vec3(.20,.205,.21),vec3(.24,.25,.23),vec3(.19,.19,.20),vec3(.045,.045,.050),vec3(.17,.19,.22),vec3(.27,.075,.045));
  vec3 rock = mix(RA[M], RB[M], smoothstep(.28,.72,rockN)); rock = mix(rock, RC[M], smoothstep(.5,.72,ledge)*(M==5?.85:.55)); rock = mix(rock, RD[M], smoothstep(.46,.30,ledge)*(M==5?.8:.6));
  if(M==5){ float stain=smoothstep(.52,.74,rk2.r)*smoothstep(.45,.75,1.-N.y); rock=mix(rock,vec3(.085,.040,.030),stain*.62*near); rock*=.80+.42*tex(vec2(bed/31.,a.g)).r; } // dark varnish streaks and thin beds
  if(M==3) { float clink=tex(p/13.).g*near; rock=mix(rock,vec3(.19,.10,.075),smoothstep(.60,.8,b.r)*.5)*(.65+.8*clink*clink+.35*(1.-near)); }
  rock *= (.72+.55*a.r)*(1.-.62*crack); rock = mix(rock, vec3(.13,.145,.07), smoothstep(.55,.75,b.r)*smoothstep(1100.,500.,h)*(M==1?1.7:M==3||M==5?0.:.5)*N.y); // moss and lichen low down
  vec3 grass = mix(vec3(.052,.082,.022), vec3(.15,.145,.05), smoothstep(.35,.7,n)); grass = mix(grass, vec3(.17,.145,.075), smoothstep(500.,1200.,h+n*200.)*.75);
  if(M==1) grass = mix(vec3(.030,.075,.018), vec3(.085,.135,.030), smoothstep(.35,.7,n)); else if(M==2) grass = mix(vec3(.105,.088,.026), vec3(.235,.165,.052), smoothstep(.3,.7,n)); else if(M==3) grass = mix(vec3(.040,.036,.035), vec3(.135,.112,.098), smoothstep(.3,.75,n)); else if(M==5) grass = mix(vec3(.34,.165,.080), vec3(.52,.32,.17), smoothstep(.3,.72,n));
  grass *= .72+.56*c.r; grass = mix(grass, vec3(.075,.062,.040), smoothstep(.60,.78,c.r*.6+b.r*.4)*.55*mid); // worn patches of soil
  if(M==3) { float flow=smoothstep(.40,.62,tex(p/310.+b.ba*.12).g); grass=mix(grass,vec3(.115,.060,.042),smoothstep(.50,.70,b.r)*.55); grass=mix(grass,vec3(.018,.017,.018)*(.6+1.1*tex(p/17.).g),flow*.85); N=normalize(N+vec3(c.b-.5,0.,c.a-.5)*flow*1.5*mid); } // old lava fields, black and rusty
  float scree = smoothstep(.10,.20,steep)*(1.-rocky)*smoothstep(160.,520.,h+n*180.); grass = mix(grass, (M==5?vec3(.42,.22,.12):M==3?vec3(.075,.065,.06):vec3(.27,.25,.225))*(.6+.8*mix(c.r,d.r,near*.6)), scree*.8);
  vec3 col = mix(grass, rock, rocky); float rough = .92;
  if(M==1) { float hang=smoothstep(.44,.60,ledge*.5+b.r*.5+(a.r-.5)*.5)*rocky*smoothstep(4.,30.,h); col=mix(col,mix(vec3(.016,.045,.010),vec3(.055,.105,.022),c.r),hang*.88); } // green hanging from every ledge
  float fo = forestMask(p, h, sqrt(max(.03,1.-dot(land.xy*2.-1.,land.xy*2.-1.))));
  float crown = mix(.5, tex(p/53.).r*.55+tex(p.yx/29.).r*.45, mid); col = mix(col, (M==2 ? mix(vec3(.050,.028,.010),mix(vec3(.30,.115,.018),vec3(.30,.20,.030),b.r),smoothstep(.34,.66,crown)) : M==4 ? mix(vec3(.012,.022,.020),vec3(.45,.50,.55),smoothstep(.42,.70,crown)) : M==3 ? vec3(.018,.017,.015) : mix(vec3(.012,.024,.010),vec3(.050,.080,.022),smoothstep(.36,.66,crown)))*(.6+.9*b.r), fo*.94); N = normalize(N+vec3(c.b-.5,0.,c.a-.5)*fo*1.3*mid); // the canopy seen from above
  float sand = smoothstep(7.5,3.,h+(b.r-.5)*4.)*(1.-rocky*.8);
  col = mix(col, M==1?mix(vec3(.66,.60,.46),vec3(.54,.47,.34),c.r):M==3?vec3(.034,.032,.034)*(.6+.8*c.r):M==4?vec3(.40,.43,.47)*(.7+.5*c.r):M==5?mix(vec3(.50,.29,.16),vec3(.40,.21,.11),c.r):mix(vec3(.46,.38,.26),vec3(.36,.29,.2),c.r), sand);
  float wet = smoothstep(2.2,.2,h); col *= mix(1.,.42,wet); rough = mix(rough,.35,wet*sand);
  float cold = M==4 ? -2600. : M==2 ? -160. : (M==0 ? 0. : 1e5);
  float snow = smoothstep(1290.+cold,1500.+cold, h+(n-.5)*520.+(c.r-.5)*150.*mid+(ledge-.5)*160.-steep*420.)*smoothstep(.54,.33,steep+(rockN-.5)*.35+crack*.12); col = mix(col, col*.55, smoothstep(.0,.35,snow)*(1.-snow)*rocky); // meltwater darkens the rim
  col = mix(col, vec3(.86,.89,.94)*(.9+.14*c.r), snow); rough = mix(rough,.5,snow);
  if(M==4) { float ice=smoothstep(.16,.30,steep)*smoothstep(.58,.36,steep)*smoothstep(1500.,500.,h+n*300.); float cut=smoothstep(.50,.78,tex(vec2(dot(p,normalize(N.xz+1e-4)),dot(p,normalize(vec2(-N.z,N.x)+1e-4))*.22)/90.).g); vec3 gl=mix(vec3(.55,.74,.84),vec3(.10,.34,.50),cut*mid); col=mix(col,gl*(.85+.3*c.r),ice*.75); rough=mix(rough,.22,ice); } // blue glacier ice split by crevasses
  vec3 lava = vec3(0);
  if(M==3){ // lava in the crater and down the gullies, cooling to a crust on the way
    vec2 q=p-uCrater; float r=length(q), g1=atan(q.y,q.x)*.63662, wob=(tex(p/2600.).r-.5)*.22; float run=smoothstep(.74,.90,tex(vec2(g1*2.+wob,r/30000.+.2)).g)*smoothstep(7400.,3000.,r)+smoothstep(.70,.86,tex(vec2(g1*4.+wob*1.5,r/17000.+.6)).g)*smoothstep(2600.,900.,r)*.8+smoothstep(520.,400.,r); float crust=smoothstep(.35,.62,tex(p/61.+uTime*.0011).r*.6+tex(p.yx/19.-uTime*.002).r*.4);
    run=clamp(run,0.,1.)*smoothstep(60.,220.,h); col=mix(col,vec3(.02,.015,.013),run); lava=vec3(5.5,.95,.10)*run*(.10+.90*crust*crust)*(.75+.35*uNight); lava+=col*vec3(3.4,.80,.14)*(exp(-r/900.)*1.6+smoothstep(.60,.80,tex(vec2(g1*2.+wob,r/30000.+.2)).g)*smoothstep(7400.,3000.,r)*.55); // rock lit by the lava beside it
    float vein=smoothstep(.72,.90,tex(p/420.+b.ba*.06).g)*smoothstep(.40,.56,tex(p/2100.+.3).r)*smoothstep(8200.,4200.,r)*smoothstep(30.,160.,h); lava+=vec3(4.6,.80,.09)*vein*(.25+.75*crust); // fresh cracks glowing between the old flows
  }
  if(M==4) { col=mix(col,vec3(.55,.72,.82),smoothstep(9.,2.,h)*(1.-sand)); }
  float em=0.; float cd=length(p-CITY_C);
  if(cd<uTownR+20.) { col = cityGround(p, dist, col, em); N = normalize(mix(N,vec3(0,1,0),smoothstep(uTownR+20.,uTownR-30.,cd))); }
  vec2 sc=scar(vW); col=mix(col,vec3(.022,.018,.015)*(.6+c.r),sc.x*.93); em*=1.-sc.x; snow*=1.-sc.x; N=normalize(N+vec3(d.b-.5,0.,d.a-.5)*sc.y*1.4); // scorched, churned craters
  float sh = land.z*cloudShadow(vW); if(cd<uTownR+750.) sh *= cityShadow(vW+vec3(0,1,0));
  float ao = land.w*mix(1.,(.62+.6*rockN)*(1.-.45*crack),rocky*.9);
  vec3 V = normalize(uCam-vW); float nl = max(dot(N,uSunDir),0.);
  vec3 lit = col*(nl*sh*uSunColor/PI*1.1 + ao*mix(uAmbGround,uAmbSky,N.y*.5+.5)+blastLight(vW,N));
  if(M==3) lit += col*ao*(uAmbSky*1.1+vec3(.10,.035,.012)*(.4+uNight)); // ash scatters light into every hollow
#ifdef LITE
  if(uRich>.5)
#endif
  lit += uSunColor*sh*ggx(N,V,uSunDir,max(rough,.25),.03)*mix(.35,1.,snow+wet);
  lit += snow*pow(max(1.-dot(N,V),0.),3.)*sh*uSunColor*.035; { float gl=step(.985,hash12(floor(p*3.)))*snow*smoothstep(170.,20.,dist); lit+=gl*sh*uSunColor*.8*pow(max(dot(reflect(-V,N),uSunDir),0.),2.); } // snow sheen and sparkle
  lit += snow*.12*ao*uAmbSky*vec3(.5,.75,1.);
  lit += em*vec3(1.,.62,.27)*(.15+.85*uNight);
  o = vec4(lit+lava,1.);
}`;

export class Terrain {
  constructor(renderer, map) {
    this.renderer = renderer; this.scene = new THREE.Group();
    this.buildNoise(); this.buildHeight(map); this.buildMesh();
  }

  buildNoise() {
    const rt = target(512, 512, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    const m = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; float f(vec2 p){ return fbmP(p*6.,6.,6); }
      float rg(vec2 p){ float s=0.,a=.5,per=5.; p*=5.; for(int i=0;i<6;i++){ s+=a*(1.-abs(gnoiseP(p,per))*1.6); p*=2.; per*=2.; a*=.5; } return s; }
      void main(){ float e=1./512.; float r=rg(vUv); vec2 g=vec2(rg(vUv+vec2(e,0))-r, rg(vUv+vec2(0,e))-r)*7.; o=vec4(f(vUv)*.95+.5, clamp(r*1.35-.45,0.,1.), g*-.5+.5); }`);
    pass(this.renderer, m, rt); shared.uNoiseTex.value = rt.texture; m.dispose();
  }

  /** The height shader of a map. Kept once made: compiling one can take seconds on some computers. */
  land(map) { const M = (this.lands ||= {}), v2 = () => ({ value: new THREE.Vector2() }); return (M[map.id] ||= passMaterial(height(map) + /* glsl */ `in vec2 vUv; out vec4 o; void main(){ o=vec4(terrain((vUv-.5)*WORLD),0,0,1); }`, { TOWN: { value: 0 }, MAINX: { value: 0 }, SEEDS: { value: 0 }, FLIP: { value: 1 }, SHIFT: v2(), ISLE: v2(), TURN: v2() })); }
  /** Compile the other maps' shaders in the background, one at a time, so that travel is quick. */
  async warm(maps) { const g = new THREE.BufferGeometry(), cam = new THREE.Camera(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); for (const m of maps) { if (this.lands?.[m.id]) continue; const s = new THREE.Scene(); s.add(new THREE.Mesh(g, this.land(m))); try { await this.renderer.compileAsync(s, cam); } catch { return; } this.ready = (this.ready || 0) + 1; await new Promise((r) => setTimeout(r, 150)); } }
  /** Raise the land of a map. Safe to call again for another one. */
  buildHeight(map) {
    const full = target(RES, RES, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const m = this.land(map); for (const [k, v] of Object.entries(areaUniforms(map))) if (Array.isArray(v)) m.uniforms[k].value.set(...v); else m.uniforms[k].value = v;
    const raw = target(RES, RES, { type: THREE.FloatType, format: THREE.RedFormat, /* one channel: 16 MB instead of 64, phones are short of memory while loading */ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), er = this.carve ||= passMaterial(ERODE, { tH: { value: null }, uCut: { value: 1 } }); er.uniforms.tH.value = raw.texture; er.uniforms.uCut.value = map.cut;
    pass(this.renderer, m, raw); pass(this.renderer, er, full); raw.dispose();
    // CPU copy for collision, AI and foliage-free queries; read in strips to avoid a big stall allocation.
    this.h ||= new Float32Array(RES * RES); const strip = new Float32Array(RES * 256 * 4);
    for (let y = 0; y < RES; y += 256) { this.renderer.readRenderTargetPixels(full, 0, y, RES, 256, strip); for (let i = 0; i < RES * 256; i++) this.h[y * RES + i] = strip[i * 4]; }
    full.dispose(); shared.uHeightMap.value?.dispose();
    let t; if (device.floatLinear) t = new THREE.DataTexture(this.h, RES, RES, THREE.RedFormat, THREE.FloatType);
    else { // many phones cannot filter 32-bit textures: split each height into two 16-bit parts that filter exactly and add up in the shader
      const d = new Uint16Array(RES * RES * 2), half = THREE.DataUtils.toHalfFloat; for (let i = 0; i < this.h.length; i++) { const c = Math.round(this.h[i] / 4) * 4; d[i * 2] = half(c); d[i * 2 + 1] = half(this.h[i] - c); }
      t = new THREE.DataTexture(d, RES, RES, THREE.RGFormat, THREE.HalfFloatType);
    }
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    shared.uHeightMap.value = t;
    // Max-height pyramid for culling.
    const n = WORLD / LEAF, c = RES / n; let lv = new Float32Array(n * n).fill(-1e9);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let mx = -1e9; for (let y = 0; y <= c; y++) for (let x = 0; x <= c; x++) mx = Math.max(mx, this.h[Math.min(RES - 1, j * c + y) * RES + Math.min(RES - 1, i * c + x)]); lv[j * n + i] = mx; }
    this.pyr = [lv];
    for (let s = n / 2; s >= 1; s /= 2) { const p = this.pyr.at(-1), q = new Float32Array(s * s); for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) q[j * s + i] = Math.max(p[2 * j * 2 * s + 2 * i], p[2 * j * 2 * s + 2 * i + 1], p[(2 * j + 1) * 2 * s + 2 * i], p[(2 * j + 1) * 2 * s + 2 * i + 1]); this.pyr.push(q); }
    this.row = 0; if (this.landRT) return; // the light maps and their shader are reused
    this.landRT = target(RES, RES, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    // Normals, long mountain shadows and large-scale AO, re-baked whenever the sun moves.
    this.bake = passMaterial(/* glsl */ `in vec2 vUv; out vec4 o; uniform vec3 uL;
      float HL(vec2 u, float l){ vec2 h=textureLod(uHeightMap,u,l).rg; return h.r+h.g; } float H(vec2 u){ return HL(u,0.); }
      void main(){ float e=1./${RES}.; float t=WORLD*e; float h=H(vUv);
        vec3 n=normalize(vec3(H(vUv-vec2(e,0))-H(vUv+vec2(e,0)), 2.*t, H(vUv-vec2(0,e))-H(vUv+vec2(0,e))));
        vec3 p=vec3(vUv.x,h+3.,vUv.y); float s=1., d=t*1.5; vec3 L=uL; float hl=max(length(L.xz),1e-3);
        for(int i=0;i<72;i++){ vec2 u=vUv+L.xz/hl*d/WORLD; float y=h+3.+L.y/hl*d; if(y>3400.||u!=clamp(u,0.,1.)) break; float dh=H(u)-y; s=min(s,1.-clamp(dh/(6.+d*.018)+.5,0.,1.)); d*=1.075; d+=t*.35; }
        s=smoothstep(0.,.75,s);
        float ao=1.; for(int l=1;l<6;l++) ao*=1.-clamp((HL(vUv,float(l))-h)/(t*float(1<<l)*1.1)*(l==1?1.6:1.),0.,.45);
        o=vec4(n.x*.5+.5,n.z*.5+.5,s,ao); }`, { uL: { value: new THREE.Vector3() } });
  }
  bakeLight() { this.row = 0; this.bake.uniforms.uL.value.copy(shared.uSunDir.value); pass(this.renderer, this.bake, this.landRT); shared.uLandTex.value = this.landRT.texture; }
  /** While the sun moves, re-bake one strip per frame into a spare map and swap when it is complete. */
  bakeStrip(n = 32) {
    this.spare ||= target(RES, RES, { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); const rt = this.spare; if (!this.row) this.bake.uniforms.uL.value.copy(shared.uSunDir.value);
    const last = this.row + n >= RES; rt.scissorTest = true; rt.scissor.set(0, this.row, RES, n); rt.texture.generateMipmaps = last; pass(this.renderer, this.bake, rt); this.row += n; if (last) { this.row = 0; rt.scissorTest = false; [this.landRT, this.spare] = [rt, this.landRT]; shared.uLandTex.value = rt.texture; }
  }

  buildMesh() {
    const g = new THREE.InstancedBufferGeometry(), n = GRID + 1, pos = new Float32Array(n * n * 3), idx = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.set([i / GRID, 0, j / GRID], (j * n + i) * 3);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iNode', this.inst);
    this.cityMap = { value: null };
    this.mat = material({
      uniforms: { uCityMap: this.cityMap, uDetail: DETAIL },
      vert: /* glsl */ `in vec3 iNode; out vec3 vW; uniform float uDetail;
        void main(){ vec2 g=position.xz; vec2 xz=iNode.xy+g*iNode.z; float s=iNode.z;
          float d=length(vec3(xz.x-uCam.x, uCam.y*.7, xz.y-uCam.z)); float m=smoothstep(1.45,1.9,d/(s*uDetail));
          if(s>${WORLD / 2 - 1}.) m=0.;
          g -= fract(g*${GRID / 2}.)*${(2 / GRID).toFixed(6)}*m; xz=iNode.xy+g*s;
          vW=vec3(xz.x,heightAt(xz),xz.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      frag: FRAG,
    });
    const mesh = this.mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; this.scene.add(mesh);
    this.frustum = new THREE.Frustum(); this.box = new THREE.Box3();
  }

  /** CDLOD quadtree selection: finer patches near the camera, frustum and sea-floor culled. */
  update(cam) {
    this.frustum.setFromProjectionMatrix(shared.uViewProj.value);
    let n = 0; const a = this.inst.array, cx = cam.x, cy = cam.y * 0.7, cz = cam.z, L = this.pyr.length - 1, K = DETAIL.value = !device.lite ? 2.3 : shared.uRich.value ? 1.8 : 1.35;
    const visit = (lv, i, j) => {
      const size = LEAF * (1 << lv), side = 1 << (L - lv), top = this.pyr[lv][j * side + i];
      if (top < -45) return;
      const x = -WORLD / 2 + i * size, z = -WORLD / 2 + j * size;
      this.box.min.set(x, -140, z); this.box.max.set(x + size, top + 5, z + size);
      if (!this.frustum.intersectsBox(this.box)) return;
      const dx = Math.max(x - cx, 0, cx - x - size), dz = Math.max(z - cz, 0, cz - z - size);
      if (lv > 0 && Math.hypot(dx, dz, cy) < size * K) { for (let k = 0; k < 4; k++) visit(lv - 1, i * 2 + (k & 1), j * 2 + (k >> 1)); return; }
      if (n < MAXN) { a[n * 3] = x; a[n * 3 + 1] = z; a[n * 3 + 2] = size; n++; }
    };
    visit(L, 0, 0);
    this.mesh.geometry.instanceCount = n; this.inst.needsUpdate = true; this.nodes = n;
  }

  height(x, z) {
    const u = clamp((x / WORLD + 0.5) * RES - 0.5, 0, RES - 1.001), v = clamp((z / WORLD + 0.5) * RES - 0.5, 0, RES - 1.001);
    if (Math.abs(x) > WORLD / 2 || Math.abs(z) > WORLD / 2) return -140;
    const i = u | 0, j = v | 0, f = u - i, g = v - j, h = this.h, k = j * RES + i;
    return (h[k] * (1 - f) + h[k + 1] * f) * (1 - g) + (h[k + RES] * (1 - f) + h[k + RES + 1] * f) * g;
  }
}
