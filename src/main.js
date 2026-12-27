import '@fontsource/b612-mono/400.css';
import '@fontsource/b612-mono/700.css';
import '@fontsource/saira-extra-condensed/500.css';
import '@fontsource/saira-extra-condensed/700.css';
import '@fontsource/saira-extra-condensed/800.css';
import './style.css';
import * as THREE from 'three';
import { shared, device } from './core/gfx.js';
import { Pipeline, QUALITY } from './post/pipeline.js';
import { Sky, TIMES } from './world/sky.js';
import { Terrain } from './world/terrain.js';
import { Foliage } from './world/foliage.js';
import { Ocean } from './world/ocean.js';
import { City } from './world/city.js';
import { Life } from './world/life.js';
import { Debris } from './fx/debris.js';
import { Clouds } from './world/clouds.js';
import { Particles, Tracers } from './fx/particles.js';
import { Game } from './game/game.js';
import { HUD } from './game/hud.js';
import { Input } from './game/input.js';
import { Touch } from './game/touch.js';
import { Audio } from './game/audio.js';

const $ = (s) => document.querySelector(s), canvas = $('#view');
const save = (() => { try { return JSON.parse(localStorage.getItem('kestrel') || '{}'); } catch { return {}; } })();
const store = () => { try { localStorage.setItem('kestrel', JSON.stringify(save)); } catch { /* storage may be blocked */ } };
const tick = (label, f) => { $('#load-bar').style.transform = `scaleX(${f})`; $('#load-text').textContent = label; return new Promise((r) => setTimeout(r, 20)); };

async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe || !probe.getExtension('EXT_color_buffer_float')) throw new Error('This game needs WebGL 2 with floating-point textures. On a computer, turn on hardware acceleration in the browser. On a phone, update the browser or try a newer device.');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  await tick('Starting renderer', 0.05); await Promise.all(['700 20px "Saira Extra Condensed"', '800 20px "Saira Extra Condensed"', '700 13px "B612 Mono"'].map((f) => document.fonts.load(f)));
  const pipe = new Pipeline(canvas), R = pipe.renderer; device.floatLinear = !!R.getContext().getExtension('OES_texture_float_linear'); const camera = new THREE.PerspectiveCamera(55, 1, 1.4, 120000); shared.uNearFar.value.set(camera.near, camera.far);
  await tick('Raising mountains', 0.15); const terrain = new Terrain(R);
  await tick('Zoning the city', 0.35); const city = new City(); terrain.cityMap.value = city.map; const life = city.life = new Life(terrain);
  await tick('Condensing clouds', 0.5); const clouds = new Clouds(R);
  await tick('Filling the ocean', 0.65); const ocean = new Ocean(R); const sky = new Sky(R), foliage = new Foliage(), particles = new Particles(R), tracers = new Tracers();
  await tick('Painting the jet', 0.75);
  const scene = new THREE.Scene(), fx = new THREE.Scene(); scene.add(terrain.scene, city.scene, foliage.scene, life.scene); const debris = new Debris(scene, particles, (x, z) => { const h = terrain.height(x, z); return h > 0 ? Math.max(h, Math.hypot(x, z + 700) < 1850 ? city.roof(x, z) : 0) : 0; }); fx.add(particles.group, tracers.mesh);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.setScalar(device.phone ? 512 : 1024); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);
  const audio = new Audio(), input = new Input(canvas), hud = new HUD($('#hud')); const touch = new Touch($('#touch'), input, (on) => { hud.touch = pipe.touch = on; pipe.dirty = true; hud.resize(); }); hud.resize();
  const game = new Game({ scene, fx, camera, terrain, cityObj: city, life, debris, particles, tracers, audio, post: pipe.fxParams });
  const beacons = city.beacons;

  const daylight = (t) => { pipe.exposure.value = t.exposure; sun.color.setRGB(...shared.uSunColor.value.toArray()); };
  const setTime = (k) => { save.light = k; const t = sky.set(k); terrain.bakeLight(); daylight(t); scene.environment = sky.env.texture; clouds.reset = true; store(); };
  pipe.rung = Math.min(save.rung ?? pipe.rung, 6); pipe.onRung = (n) => { save.rung = n; store(); }; // start where this phone settled last time
  const setQuality = (k) => { save.quality = k; pipe.setQuality(k); foliage.set(pipe.q.foliage); store(); };
  if (input.touch && !save.phone) { save.phone = 1; delete save.quality; } // phones that played before Lite existed
  if (!save.cycle) { save.cycle = 1; delete save.light; } // older saves pinned one light: start them on the running day
  setTime(TIMES[save.light] ? save.light : 'cycle'); setQuality(QUALITY[save.quality] ? save.quality : input.touch ? 'lite' : 'medium');

  // ---------- menus ----------
  let paused = false, ended = false, guideT = 0; const show = (id) => { document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== id; }); document.body.classList.toggle('playing', !id); input.capture = !id; };
  const immerse = () => { if (!input.touch) return; touch.release(); if (document.fullscreenElement) return; document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }; // phones: whole screen, sideways, where the browser allows it
  document.addEventListener('fullscreenchange', () => { if (input.touch && !document.fullscreenElement) pause(); });
  const play = (mode) => { audio.start(); immerse(); audio.mute(!!save.mute); game.begin(mode); paused = ended = false; show(null); input.end(); input.seen = input.touch; input.lock(); guideT = 10; $('#guide').hidden = false; };
  const pause = () => { if (game.mode === 'menu' || ended || paused) return; paused = true; input.unlock(); show('pause'); audio.ctx?.suspend(); $('#resume').focus(); };
  const resume = () => { paused = false; show(null); audio.ctx?.resume(); immerse(); input.end(); input.seen = input.touch; input.lock(); };
  const menu = () => { input.unlock(); paused = ended = false; guideT = 0; $('#guide').hidden = true; game.toMenu(); audio.ctx?.resume(); show('menu'); };
  input.onUnlock = pause; document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const act = { mission: () => play('mission'), endless: () => play('endless'), free: () => play('free'), resume, menu, restart: () => play(game.mode), controls: () => { const c = $('#controls'); c.hidden = !c.hidden; if (!c.hidden) c.scrollIntoView({ block: 'nearest' }); }, continue: () => play('endless') };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { act[b.dataset.act]?.(); return; } const c = e.target.closest('[data-choice]'); if (c) game.choose(+c.dataset.choice); });
  const choices = (el, map, get, set) => { el.innerHTML = Object.entries(map).map(([k, o]) => `<button type="button" data-k="${k}">${o.name}</button>`).join(''); const mark = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === get())); el.onclick = (e) => { const b = e.target.closest('button'); if (b) { set(b.dataset.k); mark(); } }; mark(); };
  document.querySelectorAll('.opt-time').forEach((el) => choices(el, TIMES, () => save.light, setTime)); document.querySelectorAll('.opt-quality').forEach((el) => choices(el, QUALITY, () => save.quality, setQuality));
  addEventListener('resize', () => { pipe.dirty = true; hud.resize(); });

  // Phones may drop the graphics context while the page is in the background: start again when the player returns.
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); const again = () => { if (document.hidden) return; const t = +sessionStorage.getItem('lost') || 0; if (Date.now() - t < 60000) return; sessionStorage.setItem('lost', Date.now()); location.reload(); }; document.addEventListener('visibilitychange', again); again(); });

  let radioKey = '', choiceKey = null, storesKey = '';
  const overlay = () => {
    if (input.touch) { const s = [game.msl, game.flares, game.sub ? 1 : 0, game.lockT >= 1 && game.msl > 0 ? 1 : 0].join(); if (s !== storesKey) { storesKey = s; $('#n-msl').textContent = game.msl; $('#n-flare').textContent = game.flares; const c = $('#touch').classList; c.toggle('under', !!game.sub); c.toggle('locked', game.lockT >= 1 && game.msl > 0); $('#touch .boost').textContent = game.sub ? 'Leap' : 'Boost'; } }
    const m = game.mode === 'menu' ? null : game.radio[0], k = m ? m.who + m.text : ''; if (k !== radioKey) { radioKey = k; $('#radio').hidden = !m; if (m) { $('#radio-who').textContent = m.who; $('#radio-text').textContent = m.text; $('#radio').dataset.who = m.who; } }
    const c = game.mode === 'menu' ? null : game.choice; if (c !== choiceKey) { choiceKey = c; $('#choice').hidden = !c; if (c) $('#choice').innerHTML = c.options.map((o, i) => `<button type="button" data-choice="${i}"><kbd>${i + 1}</kbd>${o[0]}</button>`).join(''); }
    if (game.result && game.endT <= 0 && !ended) { ended = true; input.unlock(); const r = game.result; save.best = Math.max(save.best || 0, game.score); store(); $('#end-title').textContent = r.title; $('#end-text').textContent = r.text; $('#end-stats').innerHTML = [...r.stats, ['Best score', save.best]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('#end-continue').hidden = !r.win; show('end'); }
  };

  // ---------- frame ----------
  let last = performance.now(), fps = 60, beaconT = 0; const step = (dt, draw = true) => {
    if (!paused) {
      if (game.mode !== 'menu') { if (input.hit('Escape', 'KeyP')) pause(); if (input.hit('KeyM')) { save.mute = !save.mute; audio.mute(save.mute); store(); } if (input.hit('KeyH')) hud.on = !hud.on; }
      const sdt = dt * (ended ? 0.35 : 1); shared.uTime.value += sdt; if (draw) { const t = sky.tick(sdt); if (t) { daylight(t); terrain.bakeStrip(device.lite ? 8 : 32); } } game.update(sdt, input); if (guideT > 0) { guideT -= dt; $('#guide-bar').style.transform = `scaleX(${Math.max(0, guideT / 10)})`; $('#guide').classList.toggle('out', guideT < 0.5); if (guideT <= 0) $('#guide').hidden = true; } const p = game.player.p; sun.target.position.copy(p); sun.position.copy(p).addScaledVector(shared.uSunDir.value, 40);
      if ((beaconT -= sdt) < 0) { beaconT = 1.5; for (const b of beacons) if (!b[3]?.open && camera.position.distanceToSquared(p.set ? new THREE.Vector3(b[0], b[1], b[2]) : p) < 3.6e7) particles.emit(7, b[0], b[1], b[2], 0, 0, 0, 0.8, 9, 5); }
      input.end();
    } else if (input.hit('KeyP')) { input.end(); resume(); } else input.end();
    if (!draw) return;
    if (pipe.dirty) { pipe.clouds = clouds; ocean.ssrSteps.value = pipe.q.ssr; pipe.resize(); }
    camera.aspect = innerWidth / innerHeight; camera.zoom = Math.min(1, Math.max(0.6, camera.aspect)); camera.updateProjectionMatrix();  camera.updateMatrixWorld(true); shared.uCam.value.copy(camera.position); const under = game.mode !== 'menu' && camera.position.y < 0; shared.uUnder.value = under ? 1 : 0; pipe.fxParams.wet.value += ((under ? 1 : 0) - pipe.fxParams.wet.value) * Math.min(1, dt * 6); pipe.fxParams.drip.value = under ? 0 : game.drip; shared.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); shared.uInvViewProj.value.copy(shared.uViewProj.value).invert();
    const bare = device.lite && pipe.level > 1; if (bare !== city.bare) { city.bare = bare; foliage.scene.visible = !bare; }
    terrain.update(camera.position); city.cull(camera.position); life.drive(camera.position); if (!paused) { ocean.simulate(device.lite ? 32 : 0); particles.update(dt); }
    pipe.fxParams.hurt.value = game.hurt + (game.player.hp < 30 && !game.player.dead && game.mode !== 'menu' ? 0.25 + 0.15 * Math.sin(game.time * 6) : 0); pipe.fxParams.bars.value += ((game.mode === 'menu' || game.player.dead || ended ? 0.055 : 0) - pipe.fxParams.bars.value) * Math.min(1, dt * 3);
    pipe.render({ scene, water: ocean.scene, fx, camera, clouds, ocean }); if (!device.lite || (pipe.frame & 1)) hud.draw(game, camera); overlay();
  };
  const loop = (now) => { requestAnimationFrame(loop); const raw = (now - last) / 1000; if (device.lite && raw < 0.0105) return; /* 120 Hz phones: 60 is plenty, and they stay cool */ last = now; const dt = Math.min(raw, 0.05); if (raw < 0.5) { fps += (1 / Math.max(raw, 0.001) - fps) * 0.05; pipe.adapt(raw); } if (!window.__hold) step(dt); };
  await tick('Compiling shaders', 0.9); step(0.016); step(0.016); await tick('Ready', 1);
  if (import.meta.env.DEV || location.hash === '#debug') window.__game = { game, pipe, camera, shared, step, input, touch, terrain, clouds, ocean, sky, life, debris, setTime, setQuality, play, show, fps: () => fps, THREE };
  $('#loading').classList.add('done'); setTimeout(() => $('#loading').remove(), 900); show('menu'); last = performance.now(); requestAnimationFrame(loop);
}
boot().catch((e) => { console.error(e); $('#load-text').textContent = e.message; $('#loading').classList.add('failed'); });
