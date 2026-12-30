// Shared GLSL: noise, atmosphere lookups, fog and cloud shadowing used by every custom shader.
export const WORLD = 32768;
export const CITY = { x: 0, z: -700, r: 1850, h: 7, block: 96, road: 18 };

export const NOISE = /* glsl */ `
#define PI 3.14159265359
uint uhash(uvec2 q){ q *= uvec2(1597334677u, 3812015801u); uint n = (q.x ^ q.y) * 1597334677u; n ^= n >> 15; return n * 2246822519u; }
float hash12(vec2 p){ return float(uhash(uvec2(ivec2(floor(p))))) * (1.0/4294967295.0); }
vec2 hash22(vec2 p){ uvec2 q = uvec2(ivec2(floor(p))); uint n = uhash(q); uint m = (n ^ (n >> 13)) * 3266489917u; return vec2(n, m) * (1.0/4294967295.0); }
float hash13(vec3 p){ uvec3 q = uvec3(ivec3(floor(p))); return float(uhash(uvec2(q.x ^ (q.z * 2654435769u), q.y + q.z * 40503u))) * (1.0/4294967295.0); }
vec3 hash33(vec3 p){ uvec3 q = uvec3(ivec3(floor(p))); uint n = uhash(uvec2(q.x ^ (q.z * 2654435769u), q.y + q.z * 40503u)); uint m=(n^(n>>13))*3266489917u; uint k=(m^(m>>11))*668265263u; return vec3(n,m,k)*(1.0/4294967295.0); }
float gnoise(vec2 p){
  vec2 i = floor(p), f = p - i; vec2 u = f*f*f*(f*(f*6.-15.)+10.);
  vec2 a = hash22(i)*2.-1., b = hash22(i+vec2(1,0))*2.-1., c = hash22(i+vec2(0,1))*2.-1., d = hash22(i+vec2(1,1))*2.-1.;
  return 1.35*mix(mix(dot(a,f), dot(b,f-vec2(1,0)), u.x), mix(dot(c,f-vec2(0,1)), dot(d,f-vec2(1,1)), u.x), u.y);
}
float gnoiseP(vec2 p, float per){
  vec2 i = floor(p), f = p - i; vec2 u = f*f*f*(f*(f*6.-15.)+10.);
  #define HP(o) (hash22(mod(i+o, per))*2.-1.)
  return 1.35*mix(mix(dot(HP(vec2(0)),f), dot(HP(vec2(1,0)),f-vec2(1,0)), u.x), mix(dot(HP(vec2(0,1)),f-vec2(0,1)), dot(HP(vec2(1,1)),f-vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p, int oct){ float s=0., a=.5; for(int i=0;i<oct;i++){ s+=a*gnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return s; }
float fbmP(vec2 p, float per, int oct){ float s=0., a=.5; for(int i=0;i<oct;i++){ s+=a*gnoiseP(p,per); p*=2.; per*=2.; a*=.5; } return s; }
`;

export const COMMON = /* glsl */ `
#define WORLD ${WORLD.toFixed(1)}
#define CITY_C vec2(${CITY.x.toFixed(1)}, ${CITY.z.toFixed(1)})
#define CLOUD_B uCloudY.x
#define CLOUD_T uCloudY.y
#define MAPID int(uMap+.5) // 0 bay, 1 jade, 2 highlands, 3 ember, 4 frost, 5 canyon
uniform float uMap, uTownR, uSwell; uniform vec2 uMist, uCrater; uniform vec3 uCloudY, uCloudTint, uDust, uGround; uniform vec3 uSeaCol; uniform vec4 uAir; // haze: tint and thickness of the air
uniform float uTime, uNight, uCoverage, uUnder, uRich; // uRich: 1 while a phone has power to spare (LITE only)
uniform vec4 uHits[16], uBlast[3], uMoon, uShips[8]; uniform int uHitN;
uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uCam;
uniform sampler2D uSkyTex, uWeather, uHeightMap, uLandTex, uNoiseTex, uCityH;
// Impact damage: x = soot, y = blown open. uHits holds position and radius.
vec2 scar(vec3 p){ vec2 s=vec2(0); for(int i=0;i<uHitN;i++){ float d=distance(p,uHits[i].xyz)/uHits[i].w; if(d<1.7){ float n=textureLod(uNoiseTex,(p.xz+p.y*vec2(.7,.9))/23.,0.).r-.5; d+=n*.8; s=max(s,vec2(smoothstep(1.35,.5,d),smoothstep(.6,.5,d))); } } return s; }
// Light thrown by the most recent explosions.
vec3 blastLight(vec3 p, vec3 N){ vec3 c=vec3(0); for(int i=0;i<3;i++){ if(uBlast[i].w<=0.) continue; vec3 L=uBlast[i].xyz-p; float d2=dot(L,L); c+=vec3(1.,.55,.22)*uBlast[i].w*max(dot(N,L*inversesqrt(d2+1.))*.7+.3,0.)/(1.+d2/1600.); } return c; }
vec2 skyUV(vec3 d){ return vec2(atan(d.z, d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5); }
vec3 skyColor(vec3 d, float lod){ d.y = max(d.y, 0.004); return textureLod(uSkyTex, skyUV(normalize(d)), lod).rgb; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
// Exponential height fog, integrated analytically along the view ray.
vec3 fogT(vec3 a, vec3 b){
  float H = 1500.; float dy = b.y-a.y; float d = length(b-a);
  float ea = exp(-max(a.y,0.)/H), eb = exp(-max(b.y,0.)/H);
  float m = abs(dy) < 5. ? .5*(ea+eb) : H*(ea-eb)/dy;
  float L = uMist.y, la = exp(-max(a.y,0.)/L), lb = exp(-max(b.y,0.)/L); float low = abs(dy) < 3. ? .5*(la+lb) : L*(la-lb)/dy; // a thin layer of mist lying on the water and in the valleys
  return exp(-d*m*uAir.w*vec3(.62,.86,1.25)*(1./25000.)-min(d,9000.)*low*uMist.x);
}
vec3 fogColor(vec3 dir){ vec3 f = normalize(vec3(dir.x, .035+.35*max(dir.y,0.), dir.z)); return skyColor(f, 4.2)*uAir.rgb; }
vec3 applyFog(vec3 c, vec3 p){ vec3 T = fogT(uCam, p); return c*T + fogColor(normalize(p-uCam))*(1.-T); }
float cloudShadow(vec3 p){
  vec3 q = p + uSunDir*((mix(CLOUD_B,CLOUD_T,.35)-p.y)/max(uSunDir.y,.09));
  float c = textureLod(uWeather, q.xz/38000.+uTime*vec2(.00018,.00007), 1.).r;
  return p.y > CLOUD_T ? 1. : 1.-.62*smoothstep(1.-uCoverage, 1.-uCoverage+.22, c);
}
float heightAt(vec2 xz){ vec2 h=textureLod(uHeightMap, xz/WORLD+.5, 0.).rg; return h.r+h.g; }
// Forest density: shared by terrain shading and the tree placer so that they always agree.
float forestMask(vec2 xz, float h, float ny){
  float n = textureLod(uNoiseTex, xz/2600., 0.).r + .35*textureLod(uNoiseTex, xz/420., 0.).r;
  int M = MAPID; float lo = M==1?mix(.02,.24,smoothstep(60.,340.,h)):M==2?.27:M==3?.52:M==4?.44:.36, line = M==1?1500.:M==3?620.:M==4?560.:1250.; float m = M==5 ? 0. : smoothstep(lo,lo+.26,n) * smoothstep(9.,24.,h) * smoothstep(line,line-350.,h+n*150.) * (M==1 ? smoothstep(.34,.62,ny) : smoothstep(.66,.80,ny));
  m = max(m, smoothstep(.40,.56,n)*smoothstep(11.5,14.,h)*smoothstep(uTownR+650.,uTownR+400.,length(xz-CITY_C))*(M==5||M==3?.35:1.)); // waterfront parks
  return m * smoothstep(uTownR+45.,uTownR+85., length(xz-CITY_C)) * (M==0 ? smoothstep(420.,520.,length(xz-vec2(3850.,-500.))) : 1.);
}
// March the city height map toward the sun: towers shade streets and each other.
float cityShadow(vec3 p){
  if(length(p.xz-CITY_C) > uTownR+750.) return 1.;
#ifdef LITE
  float s = 1.; float t = 16.;
  for(int i=0;i<4;i++){ vec3 q = p+uSunDir*t; if(q.y>355.) break; s = min(s, 1.-clamp((textureLod(uCityH, (q.xz-CITY_C)/4096.+.5, 0.).r-q.y)/14.,0.,1.)); t *= 2.4; }
  return s;
#else
  float s = 1.; float t = 10.;
  for(int i=0;i<12;i++){ vec3 q = p+uSunDir*t; if(q.y>355.||s<.02) break;
    float h = textureLod(uCityH, (q.xz-CITY_C)/4096.+.5, 0.).r;
    s = min(s, 1.-clamp((h-q.y)/14.,0.,1.)); t *= 1.42; }
  return s;
#endif
}
// Under water: colour of the open sea, absorption along the ray, and sun shafts broken up by the waves above.
vec3 sunInSea(){ return -refract(-uSunDir, vec3(0,1,0), .75); }
float ripple(vec2 q){ float a=textureLod(uNoiseTex,q+uTime*vec2(.011,.007),0.).r, b=textureLod(uNoiseTex,q*1.27+.4-uTime*vec2(.009,.012),0.).r; return pow(max(1.-abs(a-b)*5.,0.),4.); }
vec3 seaColor(vec3 r){ return uSeaCol*vec3(2.,1.9,1.8)*(uAmbSky*2.2+uSunColor*max(uSunDir.y,.15)*.55)*mix(.3,1.5,smoothstep(-.8,.9,r.y)); }
vec3 seaView(vec3 c, vec3 r, float D, vec2 px){
  vec3 T=exp(-D*vec3(.055,.017,.013)); c=c*T+seaColor(r)*(1.-T); vec3 L=sunInSea(); float s=0., j=ign(px+fract(uTime*5.)*31.);
  
#ifdef LITE
  const int SH=5;
#else
  const int SH=12;
#endif
  for(int i=0;i<SH;i++){ float t=(float(i)+j)*72./float(SH); if(t>D) break; vec3 p=uCam+r*t; if(p.y>0.) break; vec2 q=p.xz-L.xz/L.y*p.y; s+=smoothstep(.5,.78,textureLod(uNoiseTex,q/95.+uTime*.006,0.).r)*exp(-t*.022+p.y*.035); }
  return c+uSunColor*vec3(.35,.85,.9)*s*.288/float(SH)*(.6+2.*pow(max(dot(r,L),0.),4.)); }
float ggx(vec3 N, vec3 V, vec3 L, float r, float f0){
  vec3 H = normalize(V+L); float a=r*r, a2=a*a; float nh=max(dot(N,H),0.), nl=max(dot(N,L),0.), nv=max(dot(N,V),1e-3), vh=max(dot(V,H),0.);
  float d = nh*nh*(a2-1.)+1.; float D=a2/(PI*d*d); float k=a*.5; float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);
  return D*G*(f0+(1.-f0)*pow(1.-vh,5.))*nl;
}
`;

export const FS_VERT = /* glsl */ `out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 1., 1.); }`;
