// Ground height of every map, in metres. Each file of shader code holds only the map being built, so switching stays quick.
const CELLS = /* glsl */ `
// Scattered steep-sided features, one per grid cell at most: rock towers, icebergs, buttes. x = height, y = distance in radii.
vec2 stacks(vec2 p, float S, float share, vec2 rad, vec2 tall, float steep, float rough, float seed){ vec2 best=vec2(-1e3,9.); vec2 g=floor(p/S); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 id=g+vec2(i,j), r=hash22(id+seed), k=hash22(id+seed+57.); if(k.x>share) continue; vec2 c=(id+.22+.56*r)*S; float R=S*mix(rad.x,rad.y,k.y), d=length((p-c)*vec2(1.,mix(.75,1.3,r.x)))/R+rough*fbm(p/(R*.7)+k*9.,4); float h=mix(tall.x,tall.y,r.y*r.y*.7+.3*k.y)*smoothstep(1.,steep,d); if(h>.01&&h>best.x) best.x=h; best.y=min(best.y,d); } return best; }`;
const RELIEF = [/* bay */ /* glsl */ `
float landMask(vec2 p){
  vec2 w = p + 900.*vec2(fbm(p/3800.,4), fbm(p/3800.+40.,4));
  float l = blob(w, vec2(MAINX,-8300.), vec2(10500.,6300.));
  l = max(l, blob(w, vec2(9300.,3600.)+ISLE, vec2(3000.,2300.)));
  l = max(l, blob(w, vec2(-8800.,3300.)-ISLE, vec2(2700.,3300.)));
  l = max(l, blob(w, vec2(4900.,10200.)-ISLE*1.6, vec2(2300.,1700.)));
  l = max(l, blob(w, vec2(-3800.,9800.)+ISLE*1.4, vec2(1500.,2100.)));
  l = max(l, blob(P0+w-p, vec2(4500.,-500.), vec2(1150.,900.))*.55);
  return l + .16*fbm(p/1500.,6);
}
float relief(vec2 p){
  float l = landMask(p);
  float h = l<0. ? max(l*520.,-140.) : 0.;
  float up = max(l,0.);
  h += 70.*smoothstep(0.,.16,up) + 5.*smoothstep(0.,.012,up);
  h += (55.*fbm(p/700.,6)+20.)*smoothstep(.03,.18,up);
  vec2 q = p + 420.*vec2(fbm(p/2300.+9.,3), fbm(p/2300.-7.,3));
  float amp = pow(smoothstep(.05,.72,up),1.25)*mix(.26,1.,smoothstep(-1200.,-4200.,p.y)); // outer islands stay low and rugged
  float r = mix(ridged(q/1700.+5.), ridged(q/4300.), smoothstep(-1200.,-4200.,p.y));
  return h + amp*r*3300.;
}`, /* jade */ /* glsl */ `
float relief(vec2 p){
  vec2 w = p + 240.*vec2(fbm(p/900.,3), fbm(p/900.+9.,3)); float h = -44.+16.*fbm(p/1300.,4);
  float big = 1.-length((w-vec2(-1200.,-8600.))/vec2(9000.,4300.)); if(big>-.2) h = max(h, big<0. ? big*260. : 90.*smoothstep(0.,.2,big)+ridged(w/2100.)*1900.*smoothstep(.06,.8,big));
  float crowd = smoothstep(-.32,.30,fbm(p/5200.+2.,3)); vec2 a = stacks(w,1650.,mix(.22,.74,crowd),vec2(.12,.25),vec2(300.,1050.),.52,.34,3.), b = stacks(w,760.,mix(.08,.5,crowd),vec2(.10,.24),vec2(80.,380.),.48,.36,31.);
  h = max(h, mix(-44.,13.,smoothstep(1.75,1.1,min(a.y,b.y)))); a.x*=1.-.50*smoothstep(0.,1.,a.y)*min(a.y,1.); b.x*=1.-.45*min(a.y,1.)*min(b.y,1.); return max(h, max(a.x,b.x)*(.95+.42*fbm(p/210.,5)));
}`, /* highlands */ /* glsl */ `
float relief(vec2 p){
  vec2 w = p + 800.*vec2(fbm(p/3300.,4), fbm(p/3300.+21.,4));
  float l = fbm(w*vec2(1.25,.8)/4300.+11.,4)*1.25+.10+.55*smoothstep(3800.,11000.,length(p-vec2(0.,1200.)))-.42*exp(-dot((w-vec2(0.,3900.))/vec2(2700.,2300.),(w-vec2(0.,3900.))/vec2(2700.,2300.)));
  if(l<0.) return max(l*520.,-120.); float far = smoothstep(900.,-3800.,p.y)+.55*smoothstep(4500.,9000.,abs(p.x));
  return 26.*smoothstep(0.,.03,l)+240.*l+(60.*fbm(p/620.,6)+18.)*smoothstep(.02,.16,l)+ridged(w/3500.+2.)*2700.*pow(smoothstep(.06,.85,l),1.15)*clamp(far,.16,1.);
}`, /* ember */ /* glsl */ `
float cone(vec2 p, vec2 c, float R, float H, float rim){ float r=length(p-c), x=max(0.,1.-r/R); float h=H*pow(x,2.1); float top=H*pow(1.-rim/R,2.1); if(r<rim) h=top-min((rim-r)*1.15,rim*.62); return h-115.*(1.-smoothstep(0.,.15,x)); }
float relief(vec2 p){
  vec2 w = p + 460.*vec2(fbm(p/2100.,4), fbm(p/2100.+30.,4)); float h = cone(w,vec2(-300.,-7900.),8600.,3900.,560.);
  h = max(h, cone(w,vec2(8300.,2600.)+ISLE,3000.,1150.,260.)); h = max(h, cone(w,vec2(-8500.,2300.)-ISLE,3300.,1300.,300.)); h = max(h, cone(w,vec2(-4300.,9500.)+ISLE*1.8,2100.,560.,190.)); h = max(h, cone(w,vec2(5600.,10100.)-ISLE*1.5,2500.,760.,210.));
  float up = smoothstep(4.,420.,h); return h + (ridged(w/1500.+4.)-.32)*330.*up + 26.*fbm(p/420.,5)*up;
}`, /* frost */ /* glsl */ `
float relief(vec2 p){
  vec2 w = p + 760.*vec2(fbm(p/3000.,4), fbm(p/3000.+13.,4));
  float l = blob(w,vec2(-300.,-8400.),vec2(11800.,6600.)); l = max(l,blob(w,vec2(9200.,2600.),vec2(3300.,4200.))); l = max(l,blob(w,vec2(-9000.,2800.),vec2(3400.,4400.))); l = max(l,blob(w,vec2(1200.,10800.),vec2(3300.,1500.))); l += .15*fbm(p/1500.,5);
  float cut = smoothstep(.012,.34,abs(fbm(w/vec2(2500.,5200.)+6.,3))+.12*smoothstep(-5200.,-8800.,p.y)); // fjords: long drowned valleys
  float h = l<0. ? max(l*460.,-120.) : (60.*smoothstep(0.,.05,l)+(50.*fbm(p/600.,5)+30.)*smoothstep(.02,.14,l)+ridged(w/3300.)*3500.*pow(smoothstep(.02,.62,l),1.05)*mix(.42,1.,smoothstep(-800.,-4200.,p.y)));
  if(l>0.) h = mix(-70., h, cut); vec2 b = stacks(p,1250.,.30,vec2(.045,.14),vec2(16.,74.),.84,.22,8.); return max(h, b.x>0. ? b.x*(.9+.2*fbm(p/60.,3)) : -1e3);
}`, /* canyon */ /* glsl */ `
float relief(vec2 p){
  vec2 w = p + 620.*vec2(fbm(p/2400.,4), fbm(p/2400.+17.,4)); float v = abs(fbm(w/4300.+3.7,4))+.018*fbm(p/330.,4); float top = 470.+230.*fbm(p/3400.,4)+260.*smoothstep(-4500.,-9000.,p.y);
  float t = smoothstep(.030,.215,v), s = t*4.6, st = (floor(s)+smoothstep(.62,.98,fract(s)))/4.6; // ledges of hard rock, one above another
  float h = mix(12.,top,min(st*1.02,1.))+16.*fbm(p/300.,5)*t; h = mix(-34.,h,smoothstep(.012,.026,v));
  vec2 m = stacks(p,2300.,.42,vec2(.09,.20),vec2(130.,360.),.78,.16,5.); h += max(m.x,0.)*smoothstep(.16,.26,v);
  float gulf = smoothstep(2900.,4300.,p.y+900.*fbm(p/1900.+5.,4)); vec2 n = stacks(p,1900.,.5,vec2(.07,.17),vec2(120.,420.),.72,.22,15.); return mix(h, max(-62.+10.*fbm(p/900.,3), n.x>0.?n.x:-1e3), gulf);
}`];

/** What separates the areas of one map; passed as uniforms so that they share one compiled shader. */
export const areaUniforms = (m) => ({ TOWN: m.town, SHIFT: [m.area * 37.7, m.area * -21.3], MAINX: [-600, 3600, -4800, 1500][m.area], ISLE: [[0, 0], [-1500, 1300], [900, -1700], [-2300, -900]][m.area], SEEDS: m.area * 113, FLIP: m.area & 1 && ![0, 3].includes(m.id) ? -1 : 1, TURN: [Math.cos(m.turn), Math.sin(m.turn)] });
export const height = (m) => /* glsl */ `
uniform float TOWN, MAINX, SEEDS, FLIP; uniform vec2 SHIFT, ISLE, TURN; vec2 P0; // TURN swings the mountains round the town, P0 is the point before that
float ridged(vec2 p){
  float s=0., a=.5, prev=1.; mat2 m=mat2(1.62,1.18,-1.18,1.62);
  for(int i=0;i<10;i++){ float n=1.-abs(gnoise(p))*1.25; n=max(n,0.); n*=n; s+=n*a*prev; prev=clamp(n*1.25,.22,1.); a*=.5; p=m*p+vec2(31.7,-11.3); }
  return s;
}
float blob(vec2 p, vec2 c, vec2 r){ return 1.-length((p-c)/r); }
${CELLS}
// the area: another corner of the same endless noise, mirrored every other time
#define fbm(q,o) fbm((q)+SHIFT,o)
#define ridged(q) ridged((q)+SHIFT)
#define stacks(a,b,c,d,e,f,g,s) stacks(a,b,c,d,e,f,g,(s)+SEEDS)
${RELIEF[m.id]}
float terrain(vec2 p){
  P0 = p; vec2 rel = CITY_C+mat2(TURN.x,-TURN.y,TURN.y,TURN.x)*(p-CITY_C); float h = relief(vec2(rel.x*FLIP,rel.y)), d = length(p-CITY_C);
  vec2 cd = (p-CITY_C)/max(d,1.); float coast = TOWN+30.+430.*smoothstep(-.06,.42,fbm(cd*1.9+7.,3)+.10*fbm(p/160.,3)); // headlands and coves around the town
  float park = 10.5+16.*max(0.,fbm(p/420.+3.,3)+.12)*smoothstep(TOWN+40.,TOWN+160.,d); park = mix(7.,park,smoothstep(TOWN+20.,TOWN+60.,d));
  h = h>7. ? mix(h, 7., smoothstep(TOWN+${m.id === 5 ? '700' : '1250'}.,TOWN+50.,d)) : mix(h, park, smoothstep(coast,coast-55.,d));
  ${m.bridge ? 'float e = length(p-vec2(3850.,-500.)); h = mix(h, max(h,0.)*.15+9., smoothstep(520.,330.,e));' : ''}
  return h;
}`;
