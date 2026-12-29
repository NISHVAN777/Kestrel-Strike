import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY } from '../core/glsl.js';
import { shared, device, material, rng } from '../core/gfx.js';
import { buildForms } from './forms.js';
import { Kit, K, rect, ring, scale, move, grow } from './kit.js';

const VERT = /* glsl */ `in vec2 aK; in vec3 iPos; in vec4 iScl, iDat; out vec3 vW, vN; out vec3 vK; flat out vec4 vD;
void main(){ vec3 s=vec3(iScl.x,iScl.y,iScl.x), p=position*s; mat2 R=mat2(iScl.z,iScl.w,-iScl.w,iScl.z); p.xz=R*p.xz; vN=normalize(vec3(R*(normal.xz/s.xz),normal.y/s.y)); vK=vec3(aK.x*iScl.x,aK.y,position.y*iScl.y); vD=iDat;
  float f=iDat.z; if(f>0.){ float k=min(f/60.,1.); vec2 a=vec2(cos(iDat.w),sin(iDat.w)); p.xz+=a*p.y*k*.24+(hash22(floor(position.xz*.3+position.y*.12)+iDat.x*99.)-.5)*k*9.; p.y-=f+k*4.*sin(p.x*.4+p.y*.13); } // collapse: lean, crumble, drop
  vW=iPos+p; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;

const FRAG = /* glsl */ `
#ifdef LITE
#define ROOMS (uRich*500.-1.)
#define PANES (uRich*1300.-1.)
#else
#define ROOMS 900.
#define PANES 1800.
#endif
in vec3 vW, vN, vK; flat in vec4 vD; out vec4 o;
vec3 pal(float h, float s){ // facade colours: limestone, brick, concrete, stucco, dark brick, sand
  int i=int(h*6.); vec3 c=vec3[6](vec3(.46,.41,.33),vec3(.36,.17,.115),vec3(.36,.355,.34),vec3(.62,.585,.52),vec3(.21,.125,.10),vec3(.52,.43,.31))[i]; return c*(.82+.36*s); }
void main(){
  if(vD.z>0.&&vW.y<6.6) discard;
  vec3 N=normalize(vN), V=normalize(uCam-vW); float dist=distance(uCam,vW), seed=vD.x, hue=vD.y; int k=int(vK.y+.5); float u=vK.x, y=vK.z;
  float hr=hash12(vec2(seed*977.,3.)), hg=hash12(vec2(seed*977.,7.)); vec3 wall=pal(hue,hr), col, emis=vec3(0); int M=MAPID; const vec3 WF[6]=vec3[6](vec3(.40,.07,.045),vec3(.52,.32,.06),vec3(.08,.19,.31),vec3(.62,.60,.56),vec3(.10,.23,.15),vec3(.34,.16,.08)), WH[6]=vec3[6](vec3(.60,.55,.44),vec3(.24,.14,.08),vec3(.52,.47,.38),vec3(.40,.24,.13),vec3(.58,.56,.50),vec3(.33,.30,.26)), WJ[6]=vec3[6](vec3(.66,.63,.55),vec3(.62,.42,.26),vec3(.42,.55,.50),vec3(.68,.60,.44),vec3(.36,.20,.12),vec3(.60,.50,.46));
  if(M==4) wall=WF[int(hue*6.)]*(.8+.4*hr); else if(M==2) wall=WH[int(hue*6.)]*(.8+.4*hr); else if(M==3) wall=mix(wall*.45,vec3(.13,.12,.12),.55); else if(M==5) wall=mix(wall,vec3(.58,.37,.23)*(.75+.4*hr),.72); else if(M==1) wall=WJ[int(hue*6.)]*(.8+.35*hr); float glass=0., rough=.85, spec=.03, ao=1.;
  vec2 q2=abs(N.y)>.6?vW.xz:vec2(dot(vW.xz,vec2(N.z,-N.x)),vW.y); float grime=texture(uNoiseTex,q2/vec2(9.,47.)).r, grain=texture(uNoiseTex,q2/5.3).r;
  if(k==${K.GLASS}||k==${K.WALL}||k==${K.SHOP}){
    vec2 cell = k==${K.GLASS}?vec2(1.55+hg*.5,3.9):(k==${K.WALL}?vec2(2.7+hg*.9,3.35):vec2(4.2,5.2)); vec2 q=vec2(u,y)/cell, id=floor(q), f=fract(q), fw=fwidth(q)+1e-4; float aa=clamp(1.5-max(fw.x,fw.y)*1.7,0.,1.);
    vec2 b = k==${K.GLASS}?vec2(.035,.10):(k==${K.WALL}?vec2(.23,.21):vec2(.05,.12)); vec2 e=smoothstep(b-fw*.5,b+fw*.5,f)*smoothstep(b-fw*.5,b+fw*.5,1.-f); float win=mix((1.-2.*b.x)*(1.-2.*b.y),e.x*e.y,aa);
    vec3 frame = k==${K.WALL}?wall:(k==${K.GLASS}?mix(vec3(.13,.14,.15),vec3(.40,.41,.42),step(.55,hr)):vec3(.10,.10,.105));
    if(k==${K.WALL}){ float near=smoothstep(320.,60.,dist); vec2 br=vec2(u/.24+floor(y/.085)*.5,y/.085); vec2 bf=fract(br); float mortar=1.-step(.1,bf.x)*step(.14,bf.y); if(hue>.166&&hue<.333||hue>.666&&hue<.833) frame*=mix(1.,mix(.86+.28*hash12(floor(br)),1.5,mortar*.5),near*near); frame*=.74+.5*grime; frame*=.93+.14*step(.93,fract(y/3.35)); 
      float sill=smoothstep(.02,.0,abs(f.y-b.y+.025)-.02)*step(b.x-.04,f.x)*step(f.x,1.-b.x+.04)*aa; frame=mix(frame,vec3(.55,.53,.49),sill*.8); }
    // rooms behind the glass
    float rn=hash12(id+floor(seed*4096.)), rm=hash12(id*1.7+floor(seed*911.)+5.); vec3 room=vec3(.42); if(dist<ROOMS){ vec3 T=normalize(cross(N,vec3(0,1,0))+1e-5), I=-V; vec3 r=vec3(dot(I,T),I.y,max(-dot(I,N),.04)); vec2 P=f*cell; float D=5.2; vec3 tv=vec3(((r.x>0.?cell.x:0.)-P.x)/(abs(r.x)<1e-4?1e-4:r.x),((r.y>0.?cell.y:0.)-P.y)/(abs(r.y)<1e-4?1e-4:r.y),D/r.z); float t=min(tv.x,min(tv.y,tv.z)); vec3 h=vec3(P,0.)+r*t;
    room = tv.y<=t+1e-4?(r.y>0.?vec3(.75):vec3(.22,.17,.13)):(tv.z<=t+1e-4?mix(vec3(.62,.56,.48),vec3(.42,.48,.52),rm):vec3(.5,.48,.45)); if(tv.z<=t+1e-4&&h.y<1.2) room*=.45; room*=mix(1.,.35,h.z/D); 
    float blind=step(.62,rm)*step(1.-rn*.75,f.y); room=mix(room,vec3(.62,.6,.55)*(.8+.2*step(.5,fract(f.y*22.))),blind*(k==${K.SHOP}?0.:1.)); room=mix(vec3(.42),room,aa*smoothstep(ROOMS,ROOMS*.389,dist)); }
    float busy=k==${K.GLASS}?.22+.20*hr:.27+.13*hr; float on=step(1.-busy*uNight*1.25-.03,rn*.75+.25*hash12(vec2(id.y*3.1,floor(id.x/5.)+seed*77.))); on=mix(busy*uNight*.42+.02,on,aa); if(k==${K.SHOP}) on=max(on,uNight*.9);
    vec3 lamp=k==${K.GLASS}?mix(vec3(1.,.83,.60),vec3(.80,.92,1.),step(.45,hg)):mix(vec3(1.,.62,.30),vec3(1.,.80,.52),rm);
    if(k==${K.SHOP}){ float c=hash12(vec2(id.x,seed*51.)); lamp=mix(lamp,mix(vec3(1.,.35,.25),vec3(.3,.75,1.),step(.5,c)),step(.6,rm)*smoothstep(.72,.8,f.y)); }
    emis=lamp*room*on*win*(.18+.78*uNight)*(k==${K.SHOP}?1.5:1.); vec3 tint=mix(vec3(.075,.135,.185),mix(vec3(.05,.135,.125),vec3(.20,.135,.07),step(.7,hr)),step(.5,hg)); if(k==${K.GLASS}){ float line=smoothstep(.10,.03,abs(fract(u/(cell.x*9.))-.5)*9.)*step(.80,fract(seed*37.)); emis+=mix(vec3(.25,.75,1.),vec3(1.,.42,.22),step(.5,fract(seed*91.)))*line*uNight*1.1; } /* light strips up some towers */ col=mix(frame,room*tint*.75,win); glass=win; rough=mix(.8,.07+.05*rm,win);
    if(k==${K.WALL}) ao*=mix(1.,.62+.38*smoothstep(1.-b.y,.55,f.y),win*aa); // lintel shadow on recessed panes
    N=normalize(N+(vec3(rn,hash12(id+77.),hash12(id+31.))-.5)*(k==${K.GLASS}?.028:.012)*win*aa);
  }
  else if(k==${K.ROOF}){ col=mix(vec3(.115,.115,.118),vec3(.30,.285,.265),hg*.8)*(.65+.7*grime)*(.8+.4*grain); vec2 s=abs(fract(vW.xz/6.1)-.5); col*=1.-.2*smoothstep(.485,.5,max(s.x,s.y))*smoothstep(500.,100.,dist); }
  else if(k==${K.METAL}){ col=mix(vec3(.34,.36,.38),vec3(.17,.18,.20),hr)*(.8+.4*grime); rough=.45; spec=.35; }
  else if(k==${K.STONE}){ col=mix(vec3(.50,.47,.42),vec3(.36,.36,.355),hg)*(.72+.5*grime); }
  else if(k==${K.TILE}){ vec3 c=vec3[4](vec3(.36,.13,.075),vec3(.13,.135,.15),vec3(.25,.15,.10),vec3(.17,.24,.21))[int(hg*3.99)]; if(M==1) c=hg<.55?vec3(.06,.24,.19):vec3(.40,.15,.07); else if(M==5) c=vec3(.44,.20,.11)*(.8+.4*hg); else if(M==2) c=hg<.5?vec3(.22,.11,.07):vec3(.13,.13,.14); else if(M==3) c=vec3(.09,.085,.09); float row=fract(vW.y/.32), nr=smoothstep(350.,60.,dist); col=c*(.7+.6*grime)*mix(1.,.6+.5*row,nr)*mix(1.,.8+.4*hash12(vec2(floor(q2.x/.35),floor(vW.y/.32))),nr); }
  else if(k==${K.GREEN}){ col=mix(vec3(.045,.085,.02),vec3(.10,.13,.035),grain)*(.6+.9*grime); }
  else if(k==${K.WHITE}){ col=vec3(.66,.655,.64)*(.8+.3*grime); rough=.5; }
  else if(k==${K.BLANK}){ col=wall*(.72+.55*grime); }
  else { col=vec3[4](vec3(.40,.07,.05),vec3(.06,.16,.23),vec3(.10,.22,.13),vec3(.06,.065,.07))[int(hr*3.99)]*(.8+.4*grain); }
  if(M==4&&N.y>.35) col=mix(col,vec3(.74,.79,.86)*(.85+.2*grain),smoothstep(.35,.75,N.y)*.92); // snow on the roofs
  vec2 sc=scar(vW); if(sc.x>0.){ float fl=step(.80,fract((vW.y-7.)/3.7)); vec3 inside=mix(vec3(.018,.015,.013),vec3(.16,.15,.14),fl)*(.5+grain); col=mix(col*mix(1.,.10,sc.x),inside,sc.y); glass*=1.-sc.x; emis*=1.-sc.x; rough=mix(rough,.95,sc.x); emis+=vec3(3.2,.75,.12)*sc.y*smoothstep(.52,.8,texture(uNoiseTex,q2/7.+uTime*.05).r)*(1.-fl); }
  float low=clamp((vW.y-7.)/60.,0.,1.); ao*=mix(.42,1.,sqrt(low)); float nl=max(dot(N,uSunDir),0.), sh=0.; if(nl>0.||glass>0.){ sh=texture(uLandTex,vW.xz/WORLD+.5).z; sh=mix(sh,1.,smoothstep(60.,260.,vW.y)); if(sh>.02) sh*=cloudShadow(vW)*(nl>0.?cityShadow(vW+N*6.):1.); } vec3 c=col*(nl*sh*uSunColor/PI+ao*mix(uAmbGround,uAmbSky,N.y*.5+.5)+blastLight(vW,N));
  c+=col*vec3(1.,.60,.28)*uNight*.30*exp(-(vW.y-7.)/11.); // street light spilling onto the lower floors
  if(k==${K.METAL}||k==${K.WHITE}) c+=uSunColor*sh*ggx(N,V,uSunDir,rough,spec)*.5+skyColor(reflect(-V,N),4.)*spec*.5*ao;
  if(glass>0.){ vec3 R=reflect(-V,N); float F=.07+.9*pow(1.-max(dot(N,V),0.),5.); F=max(F,k==${K.GLASS}?.16+.14*hr:.06); vec3 env=skyColor(R,1.2);
    float occ=smoothstep(-.12,.30,R.y+low*.45); if(dist<PANES){ float sky2=texture(uNoiseTex,vec2(atan(R.z,R.x)*1.9,.3)).r*.5+.12; occ*=smoothstep(sky2*(1.-low)-.12,sky2*(1.-low)+.02,R.y+.08); } // neighbours' skyline mirrored in the panes
    env=mix(vec3(.10,.10,.11)*(uAmbSky*1.2+uSunColor*.10),env,occ); c+=env*F*glass*mix(.5,1.,low)+uSunColor*sh*ggx(N,V,uSunDir,rough+.03,.08)*glass; }
  o=vec4(c+emis,1.);
}`;

const TREE = {
  vert: /* glsl */ `in float aT; in vec4 iPos; out vec3 vW, vN; out vec4 vT;
    void main(){ float H=iPos.w, r=hash12(iPos.xz*3.); float d=distance(iPos.xyz,uCam); vT=vec4(aT,r,position.y,1.); vW=vec3(0); vN=normal; gl_Position=vec4(2.,2.,2.,0.); if(d>2300.) return;
      vec3 p=position*H; float a=r*6.28; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); p.xz=R*p.xz; vN.xz=R*vN.xz; if(aT>.5) p+=vN*(hash13(position*31.+r*9.)-.5)*H*.13; p.xz+=(sin(uTime*1.3+iPos.x*.3+position.y*2.)*.5+sin(uTime*2.9+iPos.z))*.010*p.y; vW=iPos.xyz+p; vT.w=cloudShadow(vW)*cityShadow(vW+vec3(0,2,0)); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
  frag: /* glsl */ `in vec3 vW, vN; in vec4 vT; out vec4 o; void main(){ float d=distance(vW,uCam), n=texture(uNoiseTex,(vW.xz+vW.y*vec2(.7,-.6))/6.).r; if(vT.x>.5&&d<700.&&n<.41) discard; vec3 N=normalize(vN), V=normalize(uCam-vW);
    vec3 col=vT.x>.5?(MAPID==2?mix(vec3(.30,.06,.015),vec3(.40,.24,.03),vT.y):MAPID==4?mix(vec3(.03,.05,.03),vec3(.62,.67,.74),smoothstep(0.,.6,N.y)):mix(vec3(.05,.085,.022),vec3(.115,.105,.028),vT.y))*(.5+n):vec3(.07,.05,.035); float sh=vT.w, nl=max(dot(N,uSunDir)*.75+.25,0.), ao=mix(.4,1.,vT.z);
    o=vec4(col*((nl+pow(max(dot(-V,uSunDir),0.),4.)*.6)*sh*ao*uSunColor/PI*1.1+ao*mix(uAmbGround,uAmbSky,N.y*.5+.5)+vec3(1.,.6,.28)*uNight*.22+blastLight(vW,N)),1.); }`,
};

export class City {
  constructor(map) { this.scene = new THREE.Group(); this.rubble = null; this.build(map); }
  /** Lay out the town of a map, clearing away any earlier one. */
  build(map) {
    this.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== this.mat) o.material.dispose(); } }); this.scene.clear(); this.ht?.dispose(); this.map?.dispose();
    Object.assign(this, { cfg: map, R: map.town, size: map.town / CITY.r, grid: new Map(), beacons: [], buildings: [], falling: [], tiles: [], hitI: 0, bridge: null }); this.down = { x: 60 * this.size, z: CITY.z + 780 * this.size };
    this.generate(); this.plantTrees(); if (map.bridge) this.buildBridge(); this.buildRubble();
  }

  raster(b, on) { // rooftop heights used for street shadows, bombs and navigation
    const H = this.heights;
    for (const [w, d, , y1, ox = 0, oz = 0] of b.f.vol) {
      const q = this.place(b, ox, oz), W = (b.r & 1 ? d : w) * b.sx, D = (b.r & 1 ? w : d) * b.sx, g = (v, c) => ((v - c) / 4096 + 0.5) * 512, x0 = Math.floor(g(q[0] - W / 2, CITY.x)), x1 = Math.ceil(g(q[0] + W / 2, CITY.x)), z0 = Math.floor(g(q[1] - D / 2, CITY.z)), z1 = Math.ceil(g(q[1] + D / 2, CITY.z));
      for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) if (i >= 0 && j >= 0 && i < 512 && j < 512) H[j * 512 + i] = on ? Math.max(H[j * 512 + i], CITY.h + y1 * b.sy) : 0;
    }
  }
  place(b, x, z) { const c = [1, 0, -1, 0][b.r], s = [0, 1, 0, -1][b.r]; return [b.x + (x * c - z * s) * b.sx, b.z + (x * s + z * c) * b.sx]; }

  generate() {
    const Z = this.size, dense = this.cfg.core, R = rng(this.cfg.seed), B = CITY.block, map = new Uint8Array(64 * 64); this.heights = new Float32Array(512 * 512); const forms = this.forms ||= buildForms(); forms.forEach((f) => { f.list = []; });
    const by = (s) => forms.filter((f) => f.set === s), tw = by('tower'), bl = by('block'), ho = by('house'), pick = (a) => a[R() * a.length | 0]; this.gardens = []; let churches = 0;
    const add = (f, x, z, sx, sy, r) => {
      const b = { f, x, z, sx, sy, r, seed: R(), hue: R(), hp: f.set === 'tower' ? 3 : f.set === 'block' ? 1.6 : 0.8, fall: 0, h: f.h * sy, i: f.list.length }; f.list.push(b); this.buildings.push(b); this.raster(b, true);
      for (const [w, d, y0, y1, ox = 0, oz = 0] of f.vol) { const q = this.place(b, ox, oz), W = (r & 1 ? d : w) * sx / 2, D = (r & 1 ? w : d) * sx / 2; this.collider(q[0], q[1], W, D, CITY.h + y0 * sy, CITY.h + y1 * sy).b = b; }
      b.hw = Math.max(f.w, f.d) * sx / 2; if (f.beacon) this.beacons.push([x, CITY.h + f.beacon * sy + 1, z, b]); else if (b.h > 175) this.beacons.push([x, CITY.h + b.h + 3, z, b]); return b;
    };
    let bag = []; const tower = () => { if (!bag.length) bag = tw.filter((f) => f.name !== 'deco' || R() < 0.6); return bag.splice(R() * bag.length | 0, 1)[0]; }; // every type once before any repeats
    for (let bj = -20; bj < 20; bj++) for (let bi = -20; bi < 20; bi++) {
      const cx = (bi + 0.5) * B, cz = (bj + 0.5) * B, d = Math.hypot(cx, cz); if (d > this.R - 105) continue;
      const wx = CITY.x + cx, wz = CITY.z + cz, dt = Math.hypot(cx - 60 * Z, cz - 780 * Z), core = dense * (Math.exp(-((dt / (540 * Z)) ** 2)) + 0.5 * Math.exp(-((Math.hypot(cx + 720 * Z, cz + 250 * Z) / (320 * Z)) ** 2)));
      const k = R(), landmark = dense > 0.4 && bi === 0 && bj === Math.round(8 * Z), park = !landmark && (k < 0.075 || (bi >= 3 && bi <= 5 && bj >= 3 && bj <= 5)); map[(bj + 32) * 64 + bi + 32] = park ? 0 : 128 + k * 120;
      if (park) { this.gardens.push([wx, wz, 38, 42]); continue; }
      const face = R() * 4 | 0;
      if (landmark) { add(tw[1], wx, wz, 1.12, 1.42, 0); continue; }
      if (R() < core * 1.2) {
        const f = tower(), s = Math.min(1.15, 66 / Math.max(f.w, f.d)), sx = s * (0.88 + R() * 0.12), tall = 0.62 + 0.55 * Math.min(1, core * 1.1) * (0.65 + R() * 0.6); add(f, wx, wz, sx, tall, face); if (Math.max(f.w, f.d) * sx < 50 && R() < 0.7) { const g = pick(bl.slice(0, 4)); add(g, wx + (R() < 0.5 ? -23 : 23), wz + 25, 0.5, 0.45, 0); } this.gardens.push([wx, wz, 36, 5, 30]);
      } else if (core > 0.10 + R() * 0.12 || R() < 0.10) {
        const n = core > 0.28 ? 2 : (R() < 0.6 ? 2 : 3), s = 68 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (R() < 0.06) continue; let f = pick(bl); if (f.name === 'church' && churches++ > 4) f = bl[1]; const sx = s * (0.9 + R() * 0.08) / Math.max(f.w, f.d); add(f, wx + (i + 0.5) * s - 34, wz + (j + 0.5) * s - 34, sx, f.name === 'church' ? sx : sx * (0.8 + R() * 0.55) * (1 + core * 0.7), n === 2 && j ? 2 : R() * 4 | 0); }
      } else {
        const n = 3, s = 70 / n, row = R() < 0.3; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (i === 1 && j === 1) { this.gardens.push([wx, wz, 11, 3]); continue; } if (R() < 0.05) continue; const f = row ? ho[2] : pick(ho); add(f, wx + (i + 0.5) * s - 35 + (R() - 0.5) * 2, wz + (j + 0.5) * s - 35 + (R() - 0.5) * 2, 0.98 + R() * 0.14, 0.95 + R() * 0.25, row ? (j === 1 ? (i ? 1 : 3) : j ? 2 : 0) : R() * 4 | 0); this.gardens.push([wx + (i + 0.5) * s - 35, wz + (j + 0.5) * s - 35, 11, 1, 9]); }
      }
    }
    const cm = new THREE.DataTexture(map, 64, 64, THREE.RedFormat); cm.needsUpdate = true; this.map = cm; this.blocks = map;
    const fl = device.floatLinear, ht = this.ht = new THREE.DataTexture(fl ? this.heights : Uint16Array.from(this.heights, (v) => THREE.DataUtils.toHalfFloat(v)), 512, 512, THREE.RedFormat, fl ? THREE.FloatType : THREE.HalfFloatType); ht.minFilter = ht.magFilter = THREE.LinearFilter; ht.needsUpdate = true; shared.uCityH.value = ht;
    this.mat ||= material({ vert: VERT, frag: FRAG });
    for (const f of forms) { // full detail nearby, plain massing with the same facade far away
      f.near = this.batch(f.geo, f.list.length); f.near.renderOrder = f.set === 'tower' ? 1 : 0; if (f.plain || f.set !== 'tower') { f.far = this.batch(f.plain || this.massing(f), f.list.length); f.far.renderOrder = 2; f.reach = f.set === 'house' ? 750 : f.plain ? 2000 : 1300; }
      for (const b of f.list) { b.row = new Float32Array([b.x, CITY.h, b.z, b.sx, b.sy, [1, 0, -1, 0][b.r], [0, 1, 0, -1][b.r], b.seed, b.hue, 0, b.seed * 6.28]); b.mid = CITY.h + b.h / 2; b.rad = Math.hypot(b.hw * 1.45, b.h * 0.62) + 4; }
      const cells = new Map(); for (const b of f.list) { const k = Math.floor(b.x / 300) + ',' + Math.floor(b.z / 300); if (!cells.has(k)) cells.set(k, { l: [], x: (Math.floor(b.x / 300) + 0.5) * 300, z: (Math.floor(b.z / 300) + 0.5) * 300, top: 0, rad: 0 }); const c = cells.get(k); c.l.push(b); c.top = Math.max(c.top, b.h); }
      f.cells = [...cells.values()]; for (const c of f.cells) { c.y = CITY.h + c.top / 2; for (const b of c.l) c.rad = Math.max(c.rad, Math.hypot(b.x - c.x, b.mid - c.y, b.z - c.z) + b.rad); } // neighbourhoods, so whole blocks are skipped with one test
    }
    this.count = this.buildings.length;
  }
  massing(f) {
    const k = new Kit(), [w, d] = f.vol[0], house = f.set === 'house', wall = f.h * (house ? 0.68 : 0.86), r = rect(w, d); k.wall(r, 0, r, wall, K.WALL); if (house) k.gable(0, wall, 0, w, d, f.h - wall, 0.3); else k.wall(r, wall, scale(r, 0.8), f.h, ['corner', 'mansion', 'church'].includes(f.name) ? K.TILE : K.STONE).cap(scale(r, 0.8), f.h, K.ROOF); return k.geometry();
  }
  batch(geo, rows) {
    const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'aK']) g.setAttribute(k, geo.attributes[k]);
    const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(rows * 11), 11).setUsage(THREE.DynamicDrawUsage); [['iPos', 3, 0], ['iScl', 4, 3], ['iDat', 4, 7]].forEach(([n, c, o]) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, c, o))); g.userData.ib = ib; g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CITY.x, 120, CITY.z), 2000); const m = new THREE.Mesh(g, this.mat); this.scene.add(m); return m;
  }

  plantTrees() {
    const R = rng(77), out = [], free = (x, z) => this.heights[(((z - CITY.z) / 4096 + 0.5) * 512 | 0) * 512 + (((x - CITY.x) / 4096 + 0.5) * 512 | 0)] < 1, B = CITY.block;
    for (const [x, z, r, n, inner = 0] of this.gardens) for (let i = 0; i < n; i++) for (let t = 0; t < 6; t++) { const px = x + (R() * 2 - 1) * r, pz = z + (R() * 2 - 1) * r; if (Math.max(Math.abs(px - x), Math.abs(pz - z)) < inner || !free(px, pz)) continue; out.push(px, CITY.h - 0.2, pz, 7 + R() * 8); break; }
    for (let i = -18; i <= 18; i++) for (let s = -1; s <= 1; s += 2) for (const ax of [0, 1]) { const L = Math.sqrt(Math.max(0, (this.R - 130) ** 2 - (i * B) ** 2)); for (let a = -L; a < L; a += 24) { if (R() < 0.6 || Math.abs(((a / B) % 1 + 1) % 1 - 0.5) > 0.34) continue; const c = i * B + s * 11.6; out.push(CITY.x + (ax ? a : c), CITY.h, CITY.z + (ax ? c : a), 5.5 + R() * 4); } } // street trees
    const crown = (x, y, z, r, n = 0) => { const g = new THREE.IcosahedronGeometry(r, n); g.scale(1, 0.86, 1); g.translate(x, y, z); g.setAttribute('aT', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1)); return g; }, tr = new THREE.CylinderGeometry(0.02, 0.035, 0.5, 3, 1, true).toNonIndexed(); tr.translate(0, 0.25, 0); tr.setAttribute('aT', new THREE.Float32BufferAttribute(new Float32Array(tr.attributes.position.count), 1));
    const t = mergeVertices(mergeGeometries([tr, crown(0, 0.7, 0, 0.3), crown(0.15, 0.52, 0.08, 0.23), crown(-0.14, 0.56, -0.1, 0.22)] .map((g) => { g.deleteAttribute('uv'); if (g.attributes.aT.array[0]) { const p = g.attributes.position, c = new THREE.Vector3(); for (let i = 0; i < p.count; i++) c.add(new THREE.Vector3().fromBufferAttribute(p, i)); c.divideScalar(p.count); for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).sub(c).normalize(); g.attributes.normal.setXYZ(i, v.x, v.y, v.z); } } return g; })), 1e-3), mat = material({ ...TREE, side: THREE.DoubleSide }), cells = new Map(); this.trees = out.length / 4;
    for (let i = 0; i < out.length; i += 4) { const k = Math.floor((out[i] - CITY.x) / 640) + ',' + Math.floor((out[i + 2] - CITY.z) / 640); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(...out.slice(i, i + 4)); } // tiles, so trees behind the camera cost nothing
    for (const [k, l] of cells) { const [a, b] = k.split(',').map(Number), g = new THREE.InstancedBufferGeometry(); g.setIndex(t.index); for (const n of ['position', 'normal', 'aT']) g.setAttribute(n, t.attributes[n]); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(l), 4)); g.instanceCount = l.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(CITY.x + (a + 0.5) * 640, 14, CITY.z + (b + 0.5) * 640), 465); const m = new THREE.Mesh(g, mat); m.userData.c = g.boundingSphere.center; this.tiles.push(m); this.scene.add(m); }
  }
  /** Hand the GPU only the buildings in view, and tree tiles close enough to see. */
  cull(cam) {
    for (const m of this.tiles) m.visible = m.userData.c.distanceToSquared(cam) < (this.bare ? 0 : !device.lite ? 7e6 : shared.uRich.value ? 3.2e6 : 1.4e6); if (this.turn = !this.turn) return; // every second frame, with a margin for fast turns
    const e = shared.uViewProj.value.elements, P = this.planes ||= new Float32Array(20); for (let i = 0; i < 5; i++) { const a = i >> 1, s = i & 1 ? -1 : 1, x = e[3] + s * e[a], y = e[7] + s * e[4 + a], z = e[11] + s * e[8 + a], w = e[15] + s * e[12 + a], l = Math.hypot(x, y, z) || 1; P[i * 4] = x / l; P[i * 4 + 1] = y / l; P[i * 4 + 2] = z / l; P[i * 4 + 3] = w / l; } // left, right, bottom, top, near
    for (const f of this.forms) {
      const n = [0, 0], A = f.near.geometry.userData.ib, B = f.far?.geometry.userData.ib, R2 = f.far ? (f.reach * (!device.lite ? 1 : shared.uRich.value ? 0.55 : 0.35)) ** 2 : 1e12;
      near: for (const c of f.cells) {
        let inside = true; const cp = 0.07 * (Math.abs(c.x - cam.x) + Math.abs(c.z - cam.z) + 2 * c.rad); for (let i = 0; i < 20; i += 4) { const d = P[i] * c.x + P[i + 1] * c.y + P[i + 2] * c.z + P[i + 3]; if (d < -c.rad - cp) continue near; if (d < c.rad) inside = false; }
      next: for (const b of c.l) {
        const dx = b.x - cam.x, dy = b.mid - cam.y, dz = b.z - cam.z, pad = -b.rad - 0.07 * (Math.abs(dx) + Math.abs(dz)); if (!inside) for (let i = 0; i < 20; i += 4) if (P[i] * b.x + P[i + 1] * b.mid + P[i + 2] * b.z + P[i + 3] < pad) continue next;
        if (b.fall > b.h + 6) continue; const far = !b.open && dx * dx + dy * dy + dz * dz > R2 ? 1 : 0, r = b.row; r[9] = b.fall; const out = (far ? B : A).array; for (let i = 0, o = n[far]++ * 11; i < 11; i++) out[o + i] = r[i];
      }
      }
      for (const [m, c] of [[f.near, n[0]], [f.far, n[1]]]) { if (!m) continue; m.visible = c > 0; m.geometry.instanceCount = c; if (c) { const a = m.geometry.userData.ib; a.clearUpdateRanges(); a.addUpdateRange(0, c * 11); a.needsUpdate = true; } }
    }
  }

  collider(x, z, hw, hd, y0, y1) {
    const c = [x - hw, x + hw, z - hd, z + hd, y0, y1];
    for (let j = Math.floor((z - hd - 4) / 128); j <= Math.floor((z + hd + 4) / 128); j++) for (let i = Math.floor((x - hw - 4) / 128); i <= Math.floor((x + hw + 4) / 128); i++) { const k = i * 4096 + j; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(c); } return c;
  }
  /** Rooftop (or street) height at a world position. */
  syncRoofs() { const d = this.ht.image.data; if (d !== this.heights) for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(this.heights[i]); this.ht.needsUpdate = true; }
  roof(x, z) { const i = ((x - CITY.x) / 4096 + 0.5) * 512 | 0, j = ((z - CITY.z) / 4096 + 0.5) * 512 | 0; return Math.max(CITY.h, this.heights[j * 512 + i] || 0); }
  /** What a point touches: a collider (with .b for a building), a ship, or null. */
  touch(p, r = 0) {
    const s = this.life?.shipAt(p, r); if (s) return { ship: s };
    const l = this.grid.get(Math.floor(p.x / 128) * 4096 + Math.floor(p.z / 128)); return l?.find((c) => !c.off && p.x > c[0] - r && p.x < c[1] + r && p.z > c[2] - r && p.z < c[3] + r && p.y > c[4] - r && p.y < c[5] + r) || null;
  }
  hit(p, r = 0) { return !!this.touch(p, r); }
  /** Building under a point on a roof, if any. */
  near(p) { const l = this.grid.get(Math.floor(p.x / 128) * 4096 + Math.floor(p.z / 128)); return l?.find((c) => c.b && !c.off && p.x > c[0] - 1 && p.x < c[1] + 1 && p.z > c[2] - 1 && p.z < c[3] + 1)?.b || null; }

  scar(p, r) { shared.uHits.value[this.hitI % 16].set(p.x, p.y, p.z, r); this.hitI++; shared.uHitN.value = Math.min(16, this.hitI); }
  /** Damage a building; returns true if this blow brings it down. */
  strike(b, power) { if (b.hp <= 0) return false; b.hp -= power; if (b.hp > 0) return false; b.v = 0; b.t = 0; this.falling.push(b); return true; }
  update(dt, fx) {
    this.falling = this.falling.filter((b) => {
      b.t += dt; if (b.t > 0.7) b.v = Math.min(75, b.v + (7 + b.h * 0.03) * dt); b.fall += b.v * dt + 1e-4; fx(b, dt);
      if (!b.open) { b.open = true; this.raster(b, false); this.syncRoofs(); for (const l of this.grid.values()) for (const c of l) if (c.b === b) c.off = true; }
      if (b.fall < b.h + 6) return true; const i = this.rubbleN++ % 60, m = this.rubble, k = b.hw / 20; m.ib.array.set([b.x, CITY.h, b.z, k, 0.55 + Math.min(1, b.h / 160), Math.cos(b.seed * 6), Math.sin(b.seed * 6), b.seed, b.hue, 0, 0], i * 11); m.ib.needsUpdate = true; m.g.instanceCount = Math.min(60, this.rubbleN); return false;
    });
  }
  reset() {
    const orig = { tower: 3, block: 1.6, house: 0.8 }; let any = false; for (const b of this.buildings) { b.hp = orig[b.f.set]; if (b.open) { any = true; b.open = false; b.fall = 0; } }
    this.falling = []; if (any) { this.heights.fill(0); this.buildings.forEach((b) => this.raster(b, true)); this.syncRoofs(); for (const l of this.grid.values()) for (const c of l) c.off = false; } this.hitI = 0; shared.uHitN.value = 0; this.rubbleN = 0; this.rubble.g.instanceCount = 0; this.life?.reset();
  }
  buildRubble() {
    const k = new Kit(), R = rng(5); for (let i = 0; i < 70; i++) { const r = 19 * Math.sqrt(R()), a = R() * 6.28, y = Math.max(0, (1 - r / 19) * 9 * R()), s = 1.2 + R() * 4, x = Math.cos(a) * r, z = Math.sin(a) * r, m = [K.STONE, K.BLANK, K.METAL, K.ROOF][R() * 4 | 0]; k.bar([x - s, y, z - s * R()], [x + s * R(), y + s * R() * 1.4, z + s * R()], 0.5 + R() * 1.8, m); } k.wall(ring(38, 36, 14), -0.5, scale(ring(38, 36, 14), 0.35), 5, K.ROOF).cap(scale(ring(38, 36, 14), 0.35), 5, K.ROOF);
    const m = this.batch(k.geometry(), 60), g = m.geometry; g.instanceCount = 0; this.rubble = { g, ib: g.userData.ib }; this.rubbleN = 0;
  }

  deck(x) { return 9 + 49 * Math.min(1, Math.min(x - 1680, 3640 - x) / 420); }
  buildBridge() {
    const red = new Kit(), grey = new Kit(), Z = -500, X0 = 1680, X1 = 3640, T = [2200, 3120], D = 58, TOP = 196, deck = this.deck, road = []; this.bridge = { x: 2660, z: Z };
    for (let x = X0; x < X1; x += 20) {
      const y0 = deck(x), y1 = deck(x + 20); for (const s of [-13, 13]) { red.bar([x, y0, Z + s], [x + 20, y1, Z + s], 1, 0); red.bar([x, y0 - 6, Z + s], [x + 20, y1 - 6, Z + s], 0.9, 0); red.bar([x, y0 - 6, Z + s], [x + 10, (y0 + y1) / 2, Z + s], 0.9, 0); red.bar([x + 10, (y0 + y1) / 2, Z + s], [x + 20, y1 - 6, Z + s], 0.9, 0); red.bar([x, y0 + 1.6, Z + s], [x + 20, y1 + 1.6, Z + s], 0.25, 0); } red.bar([x, y0 - 6, Z - 13], [x, y0 - 6, Z + 13], 0.7, 0); road.push([x, y0]);
      if (y0 < D - 2 && x > X0 + 40 && !((x - X0) % 60)) for (const s of [-9, 9]) { grey.cyl(x, -30, Z + s, 2.4, 1.9, y0 + 24, 0, 10); } this.collider(x + 10, Z, 11, 14, (y0 + y1) / 2 - 7, (y0 + y1) / 2 + 3);
      if (!((x - X0) % 60)) for (const s of [-12, 12]) { red.bar([x, y0, Z + s], [x, y0 + 9, Z + s], 0.25, 0); red.bar([x, y0 + 9, Z + s], [x, y0 + 9.4, Z + s * 0.75], 0.2, 0); }
    }
    for (const x of T) {
      for (const s of [-16, 16]) { let w = 11; for (const [a, b] of [[4, D - 7], [D - 7, 104], [104, 150], [150, TOP]]) { const r = (v) => move(rect(v, v * 0.72), x, Z + s * (1 - 0.0011 * a)); red.wall(r(w), a, r(w - 1.2), b, 0); red.cap(r(w), b, 0); w -= 1.6; } this.collider(x, Z + s, 5, 4, -20, TOP); }
      for (const y of [D + 34, D + 76, TOP - 8]) { red.box(x, y, Z, 5, 7, 27, 0); this.collider(x, Z, 3, 16, y, y + 7); } for (const [a, b] of [[8, D - 8], [D + 8, D + 34]]) { red.bar([x, a, Z - 15], [x, b, Z + 15], 1.6, 0); red.bar([x, a, Z + 15], [x, b, Z - 15], 1.6, 0); }
      grey.wall(move(ring(30, 62, 20), x, Z), -30, move(ring(26, 58, 20), x, Z), 6, 0).cap(move(ring(26, 58, 20), x, Z), 6, 0); this.beacons.push([x, TOP + 4, Z - 16], [x, TOP + 4, Z + 16]);
    }
    const cable = [], span = (a, ya, b, yb, sag) => { for (const s of [-14, 14]) { const at = (t) => [a + (b - a) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t)], pts = Array.from({ length: 29 }, (_, i) => { const [x, y] = at(i / 28); return new THREE.Vector3(x, y, Z + s); }); cable.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.95, 6).toNonIndexed()); const hn = Math.round((b - a) / 28); for (let i = 1; i < hn; i++) { const [x, y] = at(i / hn), d = deck(x); if (y - d > 2) red.bar([x, d, Z + s], [x, y, Z + s], 0.9, 0); } } };
    span(T[0], TOP, T[1], TOP, TOP - D - 8); span(X0 + 60, 20, T[0], TOP, 26); span(T[1], TOP, X1 - 60, 20, 26);
    const rk = new Kit(); road.push([X1, deck(X1)]); for (let i = 0; i < road.length - 1; i++) { const [x, y] = road[i], [X, Y] = road[i + 1], N = [0, 1, 0]; rk.tri([x, y + 0.5, Z - 12.6], [X, Y + 0.5, Z + 12.6], [X, Y + 0.5, Z - 12.6], N, N, N, 0, 0, 0, 0); rk.tri([x, y + 0.5, Z - 12.6], [x, y + 0.5, Z + 12.6], [X, Y + 0.5, Z + 12.6], N, N, N, 0, 0, 0, 0); rk.tri([x, y - 0.6, Z - 12.6], [X, Y - 0.6, Z - 12.6], [X, Y - 0.6, Z + 12.6], N.map((v) => -v), N.map((v) => -v), N.map((v) => -v), 0, 0, 0, 0); rk.tri([x, y - 0.6, Z - 12.6], [X, Y - 0.6, Z + 12.6], [x, y - 0.6, Z + 12.6], N.map((v) => -v), N.map((v) => -v), N.map((v) => -v), 0, 0, 0, 0); }
    const strip = (g) => { g.deleteAttribute('uv'); g.deleteAttribute('aK'); return g; }, mesh = (g, color, roughness, metalness = 0) => this.scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide })));
    mesh(mergeGeometries([strip(red.geometry()), ...cable.map(strip)]), 0x98341f, 0.5, 0.2); mesh(strip(grey.geometry()), 0x8a867d, 0.9); mesh(strip(rk.geometry()), 0x2b2c2e, 0.9);
  }
}
