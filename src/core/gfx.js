import * as THREE from 'three';
import { NOISE, COMMON, FS_VERT } from './glsl.js';

// Uniform objects shared by reference across all custom materials: set once per frame.
const u = (value) => ({ value }), v4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
export const shared = {
  uTime: u(0), uNight: u(0), uCoverage: u(0.5), uUnder: u(0), uRich: u(0), uMap: u(0), uTownR: u(1850), uMist: u(new THREE.Vector2(0.00007, 90)), uSwell: u(1), uCrater: u(new THREE.Vector2(-300, -7900)), uCloudY: u(new THREE.Vector3(1500, 3300, 1)), uCloudTint: u(new THREE.Vector3(1, 1, 1)), uDust: u(new THREE.Vector3(0.6, 0.51, 0.41)), uGround: u(new THREE.Vector3(0.1, 0.16, 0.2)), uSeaCol: u(new THREE.Vector3(0.006, 0.045, 0.058)), uAir: u(new THREE.Vector4(1, 1, 1, 1)), uHits: u(v4(16)), uHitN: u(0), uBlast: u(v4(3)), uMoon: u(new THREE.Vector4(0, 1, 0, 0)), uShips: u(v4(8)),
  uSunDir: u(new THREE.Vector3(0, 1, 0)), uSunColor: u(new THREE.Vector3(1, 1, 1)),
  uAmbSky: u(new THREE.Vector3()), uAmbGround: u(new THREE.Vector3()), uCam: u(new THREE.Vector3()),
  uSkyTex: u(null), uWeather: u(null), uHeightMap: u(null), uLandTex: u(null), uNoiseTex: u(null), uCityH: u(null),
  uShape3D: u(null), uDetail3D: u(null),
  uSceneTex: u(null), uDepthTex: u(null), uCloudTex: u(null),
  uRes: u(new THREE.Vector2()), uNearFar: u(new THREE.Vector2(1, 1)),
  uViewProj: u(new THREE.Matrix4()), uInvViewProj: u(new THREE.Matrix4()), uPrevViewProj: u(new THREE.Matrix4()),
};

/** What this machine is. `phone` sizes the simulations at load time; `lite` switches every shader to its cheap branch (#ifdef LITE). */
export const device = { phone: matchMedia('(pointer: coarse)').matches, floatLinear: true, lite: false };
const live = new Set();
export function setLite(on) { if (device.lite === on) return; device.lite = on; for (const m of live) { if (on) m.defines.LITE = 1; else delete m.defines.LITE; m.needsUpdate = true; } }

export const DEPTH = /* glsl */ `
uniform sampler2D uDepthTex; uniform vec2 uRes, uNearFar; uniform mat4 uViewProj, uInvViewProj, uPrevViewProj;
float linDepth(float d){ float n=uNearFar.x, f=uNearFar.y; return n*f/(f-d*(f-n)); } // distance along the view axis
vec3 worldRay(vec2 uv){ vec4 p = uInvViewProj*vec4(uv*2.-1., 1., 1.); return normalize(p.xyz/p.w-uCam); }
vec3 worldPos(vec2 uv, float d){ vec4 p = uInvViewProj*vec4(uv*2.-1., d*2.-1., 1.); return p.xyz/p.w; }
`;

/** ShaderMaterial (GLSL ES 3.00) with the shared uniforms and the common library in front. */
export function material({ vert = FS_VERT, frag, uniforms = {}, ...rest }) {
  const lib = NOISE + COMMON + DEPTH;
  const m = new THREE.ShaderMaterial({
    defines: device.lite ? { LITE: 1 } : {},
    glslVersion: THREE.GLSL3, uniforms: { ...shared, ...uniforms },
    vertexShader: lib + vert, fragmentShader: 'precision highp sampler3D;\n' + lib + frag, ...rest,
  });
  live.add(m); m.addEventListener('dispose', () => live.delete(m)); return m;
}
export const passMaterial = (frag, uniforms = {}, rest = {}) =>
  material({ frag, uniforms, depthTest: false, depthWrite: false, ...rest });

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const quad = new THREE.Mesh(tri); quad.frustumCulled = false;
const passScene = new THREE.Scene(); passScene.add(quad);
const passCam = new THREE.Camera();

/** Draw one full-screen pass into a target (or a slice of a 3D target). */
export function pass(renderer, mat, target, layer = 0) {
  quad.material = mat; renderer.setRenderTarget(target, layer); renderer.render(passScene, passCam);
}

export function target(w, h, o = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, generateMipmaps: false, ...o,
  });
}

/** Small deterministic PRNG so that every world is identical between runs. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
