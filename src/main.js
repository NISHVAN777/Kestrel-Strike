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
import { Debris, setEarth } from './fx/debris.js';
import { livery } from './aircraft/paint.js';
import { Clouds } from './world/clouds.js';
import { MAPS, mapOf, place, baseOf, areaOf, areaKey, areaNames } from './world/maps.js';
import { Fall } from './fx/fall.js';
import { PREVIEWS } from './ui/previews.js';
import { Particles, Tracers } from './fx/particles.js';
import { Game } from './game/game.js';
import { STORY } from './game/story.js';
import { level, CHAPTERS, KINDS, COUNT, SPAN } from './game/levels.js';
import { HUD } from './game/hud.js';
import { Input } from './game/input.js';
import { Touch } from './game/touch.js';
import { Audio } from './game/audio.js';
import { DEFAULTS, load, wire } from './ui/settings.js';
import { Account, explain, clean, merge as mergeProgress } from './core/account.js';

const $ = (s) => document.querySelector(s), canvas = $('#view');
const save = (() => { try { const s = JSON.parse(localStorage.getItem('kestrel') || '{}'); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch { return {}; } })();
/** Levels won in another tab since this one loaded are kept, never overwritten. */
const merge = () => { const d = JSON.parse(localStorage.getItem('kestrel') || '{}'), o = d?.owner === save.owner ? d?.lv : null; if (o && typeof o === 'object' && save.lv) for (const n in o) { const e = save.lv[n] ||= { s: 0, b: 0 }; e.s |= o[n].s; e.b = Math.max(e.b, o[n].b || 0); } };
const store = () => { try { merge(); } catch { /* unreadable: replaced below */ } try { localStorage.setItem('kestrel', JSON.stringify(save)); } catch { /* storage may be blocked */ } };
const tick = (label, f) => { $('#load-bar').style.transform = `scaleX(${f})`; $('#load-text').textContent = label; return new Promise((r) => setTimeout(r, 20)); };

async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe || !probe.getExtension('EXT_color_buffer_float')) throw new Error('This game needs WebGL 2 with floating-point textures. On a computer, turn on hardware acceleration in the browser. On a phone, update the browser or try a newer device.');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  await tick('Starting renderer', 0.05); await Promise.all(['700 20px "Saira Extra Condensed"', '800 20px "Saira Extra Condensed"', '700 13px "B612 Mono"'].map((f) => document.fonts.load(f)));
  const pipe = new Pipeline(canvas), R = pipe.renderer; device.floatLinear = !!R.getContext().getExtension('OES_texture_float_linear'); const camera = new THREE.PerspectiveCamera(55, 1, 1.4, 120000); shared.uNearFar.value.set(camera.near, camera.far);
  let here = save.last?.mode === 'level' && save.last.level >= 1 && save.last.level <= COUNT ? level(save.last.level).map : save.last ? mapOf(save.last.map) : level(1).map; const settle = (m) => { shared.uMap.value = m.id; shared.uTownR.value = m.town; shared.uSeaCol.value.set(...m.sea); shared.uAir.value.set(...m.haze); shared.uMist.value.set(...m.mist); shared.uSwell.value = m.swell; if (m.plume) shared.uCrater.value.set(m.plume[0], m.plume[2]); shared.uCloudY.value.set(...m.cloud); shared.uCloudTint.value.set(...m.tint); shared.uDust.value.set(...m.dust); shared.uGround.value.set(...m.ground); const P = pipe.fxParams; P.lo.value.set(...m.grade[0]); P.hi.value.set(...m.grade[1]); P.sat.value = m.grade[2]; P.lens.value = m.lens; P.beam.value = m.beam; setEarth(m.dust); livery(m.paint); }; settle(place(here)); // start where the player left off
  await tick('Raising mountains', 0.15); const terrain = new Terrain(R, place(here));
  await tick('Zoning the city', 0.35); const city = new City(place(here)); terrain.cityMap.value = city.map; const life = city.life = new Life(terrain, place(here));
  await tick('Condensing clouds', 0.5); const clouds = new Clouds(R);
  await tick('Filling the ocean', 0.65); const ocean = new Ocean(R); const sky = new Sky(R), foliage = new Foliage(), particles = new Particles(R), tracers = new Tracers();
  await tick('Painting the jet', 0.75);
  const scene = new THREE.Scene(), fx = new THREE.Scene(); scene.add(terrain.scene, city.scene, foliage.scene, life.scene); const debris = new Debris(scene, particles, (x, z) => { const h = terrain.height(x, z); return h > 0 ? Math.max(h, Math.hypot(x, z + 700) < city.R ? city.roof(x, z) : 0) : 0; }); const fall = new Fall(); fall.set(place(here).fall); sky.cover = place(here).cover; fx.add(particles.group, tracers.mesh, fall.mesh);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.setScalar(device.phone ? 512 : 1024); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);
  const audio = new Audio(), input = new Input(canvas), hud = new HUD($('#hud')); const touch = new Touch($('#touch'), input, (on) => { hud.touch = pipe.touch = on; pipe.dirty = true; hud.resize(); }); hud.resize();
  const game = new Game({ scene, fx, camera, terrain, cityObj: city, life, debris, particles, tracers, audio, post: pipe.fxParams }, here, place(here));

  const daylight = (t) => { pipe.exposure.value = t.exposure; sun.color.setRGB(...shared.uSunColor.value.toArray()); };
  const setHour = (h) => { if (save.light === 'cycle' && Number.isFinite(h)) { sky.hour = ((h % 24) + 24) % 24; setTime('cycle'); } }; // a light the player pinned stays
  const setTime = (k) => { save.light = k; const t = sky.set(k); terrain.bakeLight(); daylight(t); scene.environment = sky.env.texture; clouds.reset = true; store(); };
  pipe.rung = Math.min(save.rung ?? pipe.rung, 6); pipe.onRung = (n) => { save.rung = n; store(); }; // start where this phone settled last time
  const setQuality = (k) => { save.quality = k; pipe.setQuality(k); foliage.set(pipe.q.foliage); store(); };
  if (input.touch && !save.phone) { save.phone = 1; delete save.quality; } // phones that played before Lite existed
  if (!save.cycle) { save.cycle = 1; delete save.light; } // older saves pinned one light: start them on the running day
  setTime(TIMES[save.light] ? save.light : 'cycle'); setQuality(QUALITY[save.quality] ? save.quality : input.touch ? 'lite' : 'medium');

  // ---------- menus ----------
  let paused = false, ended = false, guideT = 0, guideWait = 0; const show = (id) => { document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== id; }); document.body.classList.toggle('playing', !id); input.capture = !id; };
  const immerse = () => { if (!input.touch) return; touch.release(); if (document.fullscreenElement) return; document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }; // phones: whole screen, sideways, where the browser allows it
  document.addEventListener('fullscreenchange', () => { if (input.touch && !document.fullscreenElement) pause(); });
  /** Fly to another map: rebuild the land, town and ships behind a short travel screen. */
  let going = false; const travel = async (id) => {
    if (id === here) return; const m = place(id); $('#travel-name').textContent = m.areaName; $('#travel-map').textContent = m.name; $('#travel-note').textContent = m.note; $('#travel').hidden = false; await new Promise((r) => setTimeout(r, 60)); await new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); setTimeout(r, 250); }); /* a hidden tab draws no frames */
    game.toMenu(); settle(m); terrain.buildHeight(m); city.build(m); terrain.cityMap.value = city.map; life.change(m); fall.set(m.fall); particles.clear(); sky.cover = m.cover; here = id; game.setMap(id, m); game.toMenu(); setTime(save.light); $('#travel').hidden = true; last = performance.now(); pipe.ms = 16; pipe.cool = 3;
  };
  const mapFor = (mode, from) => (mode === 'level' && !from.arena ? level(from.level).map : mode === 'mission' ? 'bay' : mapOf(from?.map));
  // ---------- settings ----------
  const set = save.set = load(save); audio.prepare(); const root = document.documentElement;
  const use = { mute: () => audio.mute(set.mute), invert: () => { game.prefs.invert = set.invert; }, steer: () => { game.prefs.steer = set.steer / 100; }, shake: () => { game.prefs.shake = set.shake / 100; }, buzz: () => { game.prefs.buzz = set.buzz && input.touch; }, bright: () => { pipe.fxParams.bright.value = set.bright / 100; }, lefty: () => { document.body.classList.toggle('lefty', set.lefty); hud.lefty = set.lefty; }, size: () => root.style.setProperty('--bs', set.size / 100), fps: () => { $('#fps').hidden = !set.fps; } }; for (const k of ['all', 'fx', 'bed']) use[k] = () => { audio.volume({ [k]: set[k] / 100 }); if (set.mute && set[k]) { set.mute = false; audio.mute(false); drawSet?.(); } };
  let drawSet = null; const mute = set.mute; for (const k in use) if (k !== 'mute') { set.mute = false; use[k](); } set.mute = mute; use.mute();
  drawSet = wire($('#settings'), set, (k) => use[k](), (k) => { store(); if (k === 'all' || k === 'fx') audio.play('boom', 0.6, { wet: 0.3 }); else if (k === 'buzz' && set.buzz) navigator.vibrate?.(60); }); if (!navigator.vibrate) document.querySelectorAll('.buzz').forEach((e) => e.remove());
  let from = 'menu'; const settings = () => { from = paused ? 'pause' : 'menu'; if (paused) audio.ctx?.resume(); drawSet(); show('settings'); }, settled = () => { store(); if (from === 'pause') { audio.ctx?.suspend(); show('pause'); } else show('menu'); };
  const defaults = () => { Object.assign(set, DEFAULTS); for (const k in use) use[k](); setQuality(input.touch ? 'lite' : 'medium'); setTime('cycle'); store(); drawSet(); marks(); };
  addEventListener('pointerdown', () => { if (!audio.ctx) audio.start(); }, true); // browsers allow sound only after a first touch
  const play = async (mode, from = null) => { if (going) return; audio.start(); immerse(); const id = mapFor(mode, from); if (id !== here) { going = true; try { await travel(id); } finally { going = false; } } fly(mode, from); };
  const fly = (mode, from) => { use.buzz(); sky.cover = place(here).cover + (mode === 'level' && !from.arena ? level(from.level).cover : 0); clouds.reset = true; setHour(from?.hour ?? (mode === 'level' && !from.arena ? level(from.level).hour : from?.fresh ? place(here).hour : NaN)); game.ease = mode === 'level' && !from.arena && save.fail?.n === from.level ? save.fail.c : 0; game.begin(mode, from); booked = false; if (mode === 'free') game.checkpoint(); paused = ended = false; show(null); input.end(); input.seen = input.touch; input.lock(); const known = mode === 'level' && !from.arena && from.level > 3; /* the controls list: every mode, and the first three levels */ guideT = known ? 0 : 10; guideWait = !known && mode === 'level' && input.touch ? 3.5 : 0; if (guideWait) game.titleT = guideWait; /* small screens: the goal first, then the controls */ $('#guide').classList.remove('out'); $('#guide').hidden = known || guideWait > 0; };
  const marks = () => { const f = (q, v) => document.querySelectorAll(q + ' button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === v)); f('.opt-time', save.light); f('.opt-quality', save.quality); };
  const pause = () => { if (game.mode === 'menu' || ended || paused) return; if (game.mode === 'free') game.checkpoint(); paused = true; input.unlock(); show('pause'); audio.ctx?.suspend(); $('#resume').focus(); };
  const resume = () => { paused = false; show(null); audio.ctx?.resume(); immerse(); input.end(); input.seen = input.touch; input.lock(); };
  const menu = () => { input.unlock(); paused = ended = false; guideT = 0; $('#guide').hidden = true; game.toMenu(); audio.ctx?.resume(); front(); show('menu'); };

  // ---------- progress: kept in this browser ----------
  const accountActs = {};
  const lv = save.lv = save.lv && typeof save.lv === 'object' ? save.lv : {}; let booked = false; // lv[n] = { s: stars won, one bit each; b: best score }
  const cleared = () => { let n = 0; while (n < COUNT && lv[n + 1]) n++; return n; }, open = () => Math.min(COUNT, cleared() + 1), count = (s) => (s & 1) + (s >> 1 & 1) + (s >> 2 & 1), total = () => Object.values(lv).reduce((a, e) => a + count(e.s), 0);
  const lastGame = () => { const l = save.last; if (!l) return null; if (l.mode === 'level') return l.level >= 1 && l.level <= open() ? l : null; return ['mission', 'endless', 'free'].includes(l.mode) ? l : null; };
  game.onSave = (s) => { s.hour = sky.hour; save.last = s; save.at = Date.now(); store(); account?.touch(); };
  /** Write the result down at once, so closing the page on the results screen loses nothing. */
  const book = (r) => {
    booked = true; const g = game.level, rec = (f, v, less) => { const m = (save.maps ||= {})[here] ||= {}; if (v > 0 && (!m[f] || (less ? v < m[f] : v > m[f]))) { m[f] = v; r.fresh = true; } };
    if (g?.custom) { if (r.win) rec(g.custom === 'race' ? 'race' : 'fight', g.custom === 'race' ? Math.round(game.clock * 10) / 10 : game.score, g.custom === 'race'); save.at = Date.now(); store(); account?.touch(true); return; } if (game.mode === 'endless') rec('wave', game.wave);
    if (g) { if (r.win) delete save.fail; else save.fail = { n: g.n, c: save.fail?.n === g.n ? save.fail.c + 1 : 1 }; if (r.win) { const e = lv[g.n] || { s: 0, b: 0 }; r.fresh = game.score > e.b; e.s |= game.stars.reduce((a, on, i) => a | (on ? 1 << i : 0), 0); e.b = Math.max(e.b, game.score); lv[g.n] = e; } save.last = { mode: 'level', level: r.win ? Math.min(COUNT, g.n + 1) : g.n }; }
    else { save.best = Math.max(save.best || 0, game.score); if (r.win || game.mode === 'endless') delete save.last; } // a lost mission can be picked up from its last stage
    save.at = Date.now(); store(); account?.touch(true);
  };
  const front = () => {
    const l = lastGame(), n = l?.level || 1; let where = !l ? 'Level 1: ' + level(1).name : l.mode === 'level' ? `Level ${n}: ${level(n).name}` + (l.wave ? `, wave ${l.wave + 1}` : l.gate ? `, ring ${l.gate + 1}` : '') : l.mode === 'mission' ? `Story: ${STORY[l.node]?.title || 'First contact'}` : l.mode === 'endless' ? `Endless, wave ${l.wave || 1}` : 'Free flight'; if (l && l.mode !== 'level' && l.mode !== 'mission') where += ` in ${place(l.map).areaName}, ${place(l.map).name}`;
    $('#go-label').textContent = l ? 'Continue' : 'Start playing'; $('#go-where').textContent = where; $('#lv-count').textContent = cleared() ? `${cleared()} of ${COUNT}` : '';
  };
  const starRow = (s, big) => `<span class="stars${big ? ' big' : ''}">${[0, 1, 2].map((i) => `<i${s >> i & 1 ? ' class="on"' : ''}></i>`).join('')}</span>`;
  let page = 0, picked = 1;
  const drawLevels = () => {
    const C = CHAPTERS[page], top = open(); $('#lv-total').textContent = `${cleared()} of ${COUNT} levels, ${total()} of ${COUNT * 3} stars`; $('#lv-chapter').textContent = `${page + 1}. ${C.name}`; $('#lv-range').textContent = `Levels ${page * SPAN + 1} to ${page * SPAN + SPAN}`; $('#lv-prev').disabled = page === 0; $('#lv-next').disabled = page === CHAPTERS.length - 1;
    $('#lv-grid').innerHTML = Array.from({ length: SPAN }, (_, i) => { const n = page * SPAN + i + 1, L = level(n), shut = n > top, s = lv[n]?.s || 0; return `<button type="button" data-level="${n}" ${shut ? 'disabled' : ''} class="${n === picked ? 'sel' : ''}${L.kind === 'A' ? ' ace' : ''}" style="--pic:url(${PREVIEWS[baseOf(L.map)]})" aria-pressed="${n === picked}" aria-label="Level ${n}, ${L.name}, ${place(L.map).name}, ${shut ? 'locked' : count(s) + ' of 3 stars'}"><b>${n}</b><small>${shut ? 'Locked' : KINDS[L.kind]}</small>${starRow(s)}</button>`; }).join('');
    const L = level(picked), e = lv[picked], l = lastGame(), half = l?.mode === 'level' && l.level === picked && (l.wave || l.gate || l.clock > 0);
    $('#lv-name').textContent = `${picked}. ${L.name}`; $('#lv-goal').textContent = L.goal + '.'; $('#lv-place').textContent = `${place(L.map).areaName}, ${place(L.map).name}`; $('#lv-stars').innerHTML = L.stars.map((t, i) => `<li class="${(e?.s || 0) >> i & 1 ? 'on' : ''}"><i></i>${t}</li>`).join(''); $('#lv-best').textContent = e ? `Best score ${e.b}` : 'Not cleared yet'; $('#lv-play').textContent = `Fly level ${picked}`; $('#lv-resume').hidden = !half; if (half) $('#lv-resume').textContent = l.wave ? `Resume at wave ${l.wave + 1}` : l.gate ? `Resume at ring ${l.gate + 1}` : 'Resume';
  };
  let spot = baseOf(here), area = areaOf(here); const target = () => areaKey(spot, area); const time = (s) => `${s / 60 | 0}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  const drawMaps = () => {
    $('#mp-grid').innerHTML = Object.entries(MAPS).map(([k, m]) => `<button type="button" data-map="${k}" class="${k === spot ? 'sel' : ''}" aria-pressed="${k === spot}"><img src="${PREVIEWS[k] || ''}" alt="" draggable="false"><b>${m.name}</b></button>`).join('');
    const m = MAPS[spot], r = save.maps?.[target()] || {}; $('#mp-areas').innerHTML = areaNames(spot).map((a, i) => `<button type="button" data-area="${i}" aria-pressed="${i === area}">${a}</button>`).join(''); $('#mp-name').textContent = m.name; $('#mp-note').textContent = m.note; $('#mp-best').innerHTML = [['Best race', r.race ? time(r.race) : 'none yet'], ['Best dogfight', r.fight || 'none yet'], ['Endless waves', r.wave ? 'wave ' + r.wave : 'none yet']].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  };
  const maps = () => { if (game.mode !== 'menu') menu(); spot = baseOf(here); area = areaOf(here); drawMaps(); show('maps'); };
  $('#mp-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-map]'); if (!b) return; if (spot !== b.dataset.map) area = 0; spot = b.dataset.map; drawMaps(); $(`[data-map="${spot}"]`).focus({ preventScroll: true }); });
  $('#mp-areas').addEventListener('click', (e) => { const b = e.target.closest('[data-area]'); if (b) { area = +b.dataset.area; audio.click(); drawMaps(); $(`[data-area="${area}"]`).focus({ preventScroll: true }); } });
  const levels = () => { if (game.mode !== 'menu') menu(); const l = lastGame(); picked = l?.mode === 'level' ? l.level : open(); page = (picked - 1) / SPAN | 0; drawLevels(); show('levels'); };
  const turn = (d) => { page = Math.min(CHAPTERS.length - 1, Math.max(0, page + d)); const a = page * SPAN + 1; if (a <= open()) picked = Math.min(open(), a + SPAN - 1); drawLevels(); };
  $('#lv-grid').addEventListener('click', (e) => { const b = e.target.closest('[data-level]'); if (!b) return; picked = +b.dataset.level; drawLevels(); $(`[data-level="${picked}"]`).focus({ preventScroll: true }); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && !$('#settings').hidden) { settled(); return; } if (e.code === 'Escape' && (!$('#levels').hidden || !$('#account').hidden || !$('#maps').hidden)) { front(); show('menu'); } }); addEventListener('pagehide', () => { if (game.mode === 'free') game.checkpoint(); });

  // ---------- optional account: the same progress on every device ----------
  let account = null; const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be blocked */ } }, read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const shelf = {
    get owner() { return save.owner; }, get: () => ({ lv, best: save.best, maps: save.maps, last: save.last, at: save.at }),
    set(p) { for (const n in lv) delete lv[n]; Object.assign(lv, p.lv); save.best = p.best; save.maps = p.maps; if (game.mode === 'menu') { if (p.last) save.last = p.last; else delete save.last; save.at = p.at; } store(); this.refresh(); },
    keep(uid) { if (uid) save.owner = uid; else delete save.owner; put('kestrel', save); },
    wipe() { for (const n in lv) delete lv[n]; for (const k of ['best', 'maps', 'last', 'at', 'fail', 'owner']) delete save[k]; put('kestrel', save); this.refresh(); },
    stash(uid) { put('kestrel:' + uid, this.get()); }, unstash(uid) { const p = read('kestrel:' + uid); if (!p) return; this.set(mergeProgress(this.get(), p)); try { localStorage.removeItem('kestrel:' + uid); } catch { /* storage may be blocked */ } },
    reload() { const d = read('kestrel'); if (d && save.owner && d.owner !== save.owner) { for (const n in lv) delete lv[n]; Object.assign(lv, clean(d).lv); for (const k of ['best', 'maps', 'last', 'at', 'fail', 'owner']) if (d[k] === undefined) delete save[k]; else save[k] = d[k]; this.refresh(); } }, // signed out in another tab
    refresh() { front(); if (!$('#levels').hidden) { picked = Math.min(picked, open()); page = (picked - 1) / SPAN | 0; drawLevels(); } },
  };
  let asking = false; const note = (t, good) => { $('#ac-note').textContent = t || ''; $('#ac-note').classList.toggle('good', !!good); };
  const drawAccount = () => {
    const u = account?.user, who = u ? u.displayName || u.email || 'Signed in' : ''; $('#who-label').textContent = u ? 'Account' : 'Sign in'; $('#who').textContent = u ? who : 'to save online'; $('#ac-title').textContent = u ? 'Account' : 'Sign in'; $('#ac-out').hidden = !!u; $('#ac-in').hidden = !u;
    if (u) { $('#ac-who').textContent = who; $('#ac-mail').textContent = u.email && u.email !== who ? u.email : ''; $('#ac-state').textContent = { saved: 'Your progress is saved online.', saving: 'Saving online...', offline: 'Not saved online yet. The game will try again by itself.' }[account.state] || ''; } $('#ac-pass2').hidden = !u || account.google; $('#ac-sure').hidden = !asking; $('#ac-del').hidden = asking;
  };
  /** Run one account action: buttons rest while it works, and any problem is explained in plain words. */
  const attempt = async (f, done) => { note('One moment...'); const b = document.querySelectorAll('#account button:not([data-act="back"])'); b.forEach((e) => { e.disabled = true; }); try { const r = await f(); note(done || '', true); return r; } catch (e) { note(explain(e)); if (!e?.code) console.error(e); return null; } finally { b.forEach((e) => { e.disabled = false; }); drawAccount(); } };
  const mail = () => $('#ac-email').value, word = () => $('#ac-pass').value, signedIn = (r) => { if (r) { $('#ac-pass').value = ''; note('You are signed in. Your progress now follows you.', true); } }; let sure = false;
  $('#ac-form').addEventListener('submit', (e) => { e.preventDefault(); attempt(() => account.signIn(mail(), word())).then(signedIn); });
  Object.assign(accountActs, {
    account: () => { asking = sure = false; note(''); drawAccount(); show('account'); }, google: () => attempt(() => account.withGoogle()).then(signedIn), signup: () => attempt(() => account.create(mail(), word())).then(signedIn),
    forgot: () => attempt(() => account.reset(mail()), 'If that email has an account, a reset link is on its way. Check the spam folder too.'),
    signout: async () => { const left = await attempt(() => account.leave(sure)); if (left) { sure = false; note('You are signed out. This device now plays as a guest.', true); } else if (left === false) { sure = true; note('Your latest progress is not online yet. Tap Sign out again to leave anyway: it stays on this device for you.'); } },
    askdelete: () => { asking = true; note(''); drawAccount(); }, keepit: () => { asking = false; $('#ac-pass2').value = ''; drawAccount(); },
    erase: async () => { if (await attempt(async () => { await account.remove($('#ac-pass2').value); return true; })) { asking = false; $('#ac-pass2').value = ''; drawAccount(); note('Your account and online progress are deleted. This device keeps its copy.', true); } },
  });
  try { account = new Account(shelf, drawAccount); } catch (e) { console.warn('Accounts unavailable:', e); $('#go-account').hidden = true; } drawAccount();
  input.onUnlock = pause; document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const act = { ...accountActs, mission: () => play('mission'), maps, free: () => play('free', { map: target(), fresh: 1 }), endless: () => play('endless', { map: target(), fresh: 1 }), race: () => play('level', { arena: 'race', map: target(), fresh: 1 }), fight: () => play('level', { arena: 'fight', map: target(), fresh: 1 }), resume, menu, settings, settled, defaults, restart: () => play(game.mode, game.level?.custom ? { arena: game.level.custom, map: here } : game.level ? { level: game.level.n } : game.mode === 'mission' ? null : { map: here }), levels, back: () => { front(); show('menu'); }, go: () => { const l = lastGame() || { mode: 'level', level: 1 }; play(l.mode, l); }, fly: () => play('level', { level: picked }), pick: () => play('level', lastGame()), next: () => play('level', { level: game.level.n + 1 }), prev: () => turn(-1), forward: () => turn(1), controls: () => { const c = $('#controls'); c.hidden = !c.hidden; if (!c.hidden) c.scrollIntoView({ block: 'nearest' }); }, continue: () => play('endless', { map: here }) };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { audio.click(); act[b.dataset.act]?.(); return; } const c = e.target.closest('[data-choice]'); if (c) game.choose(+c.dataset.choice); });
  const choices = (el, map, get, set) => { el.innerHTML = Object.entries(map).map(([k, o]) => `<button type="button" data-k="${k}">${o.name}</button>`).join(''); const mark = () => el.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === get())); el.onclick = (e) => { const b = e.target.closest('button'); if (b) { set(b.dataset.k); audio.click(); mark(); } }; mark(); };
  document.querySelectorAll('.opt-time').forEach((el) => choices(el, TIMES, () => save.light, setTime)); document.querySelectorAll('.opt-quality').forEach((el) => choices(el, QUALITY, () => save.quality, setQuality));
  addEventListener('resize', () => { pipe.dirty = true; hud.resize(); });

  // Phones may drop the graphics context while the page is in the background: start again when the player returns.
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); const again = () => { if (document.hidden) return; const t = +sessionStorage.getItem('lost') || 0; if (Date.now() - t < 60000) return; sessionStorage.setItem('lost', Date.now()); location.reload(); }; document.addEventListener('visibilitychange', again); again(); });

  let radioKey = '', choiceKey = null, storesKey = '';
  const overlay = () => {
    if (input.touch) { const s = [game.msl, game.flares, game.sub ? 1 : 0, game.lockT >= 1 && game.msl > 0 ? 1 : 0].join(); if (s !== storesKey) { storesKey = s; $('#n-msl').textContent = game.msl; $('#n-flare').textContent = game.flares; const c = $('#touch').classList; c.toggle('under', !!game.sub); c.toggle('locked', game.lockT >= 1 && game.msl > 0); $('#touch .boost').textContent = game.sub ? 'Leap' : 'Boost'; } }
    const m = game.mode === 'menu' ? null : game.radio[0], k = m ? m.who + m.text : ''; if (k !== radioKey) { radioKey = k; $('#radio').hidden = !m; if (m) { $('#radio-who').textContent = m.who; $('#radio-text').textContent = m.text; $('#radio').dataset.who = m.who; } }
    const c = game.mode === 'menu' ? null : game.choice; if (c !== choiceKey) { choiceKey = c; $('#choice').hidden = !c; if (c) $('#choice').innerHTML = c.options.map((o, i) => `<button type="button" data-choice="${i}"><kbd>${i + 1}</kbd>${o[0]}</button>`).join(''); }
    if (game.result && !booked && game.mode !== 'menu') book(game.result);
    if (game.result && game.endT <= 0 && !ended) { ended = true; input.unlock(); const r = game.result, L = game.level; $('#end-title').textContent = r.title; $('#end-text').textContent = r.text; const rc = save.maps?.[here] || {}, own = L?.custom; $('#end-stats').innerHTML = [...r.stats, own === 'race' ? ['Best time', rc.race ? time(rc.race) : 'none yet'] : ['Best score', own ? rc.fight || 0 : L ? lv[L.n]?.b || 0 : save.best]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('#end-continue').hidden = !r.win || !!L; $('#end-stars').hidden = !L || !r.win || !!own; if (L && r.win && !own) $('#end-stars').innerHTML = L.stars.map((t, i) => `<li class="${game.stars[i] ? 'on' : ''}"><i></i>${t}</li>`).join(''); const nx = L && !own && r.win && L.n < COUNT; $('#end-next').hidden = !nx; if (nx) $('#end-next').textContent = `Next: level ${L.n + 1}, ${level(L.n + 1).name}`; $('#end-again').textContent = r.win ? 'Fly again' : 'Try again'; $('#end-again').classList.toggle('go', !nx); $('#end-levels').hidden = !L || !!own; $('#end-maps').hidden = !own && game.mode !== 'endless'; show('end'); $(nx ? '#end-next' : '#end-again').focus({ preventScroll: true }); }
  };

  // ---------- frame ----------
  let fpsT = 0, last = performance.now(), fps = 60, beaconT = 0; const step = (dt, draw = true) => {
    if (!paused) {
      if (game.mode !== 'menu') { if (input.hit('Escape', 'KeyP')) pause(); if (input.hit('KeyM')) { set.mute = !set.mute; use.mute(); store(); } if (input.hit('KeyH')) hud.on = !hud.on; }
      const sdt = dt * (ended ? 0.35 : 1); shared.uTime.value += sdt; if (draw) { const t = sky.tick(sdt); if (t) { daylight(t); terrain.bakeStrip(device.lite ? 8 : 32); } } game.update(sdt, input); if (guideWait > 0) { if ((guideWait -= dt) <= 0) $('#guide').hidden = false; } else if (guideT > 0) { guideT -= dt; $('#guide-bar').style.transform = `scaleX(${Math.max(0, guideT / 10)})`; $('#guide').classList.toggle('out', guideT < 0.5); if (guideT <= 0) $('#guide').hidden = true; } const p = game.player.p; sun.target.position.copy(p); sun.position.copy(p).addScaledVector(shared.uSunDir.value, 40);
      if ((beaconT -= sdt) < 0) { beaconT = 1.5; for (const b of city.beacons) if (!b[3]?.open && camera.position.distanceToSquared(p.set ? new THREE.Vector3(b[0], b[1], b[2]) : p) < 3.6e7) particles.emit(7, b[0], b[1], b[2], 0, 0, 0, 0.8, 9, 5); const pl = place(here).plume; if (pl) for (let i = 0; i < 3; i++) { const k = Math.random(); particles.emit(0, pl[0] + (Math.random() - 0.5) * 420 + k * 500, pl[1] + k * 1100, pl[2] + (Math.random() - 0.5) * 420, 40 + 60 * k, 60, 22, 26 + Math.random() * 8, 190 + 160 * k, 620 + 520 * k); if (Math.random() < 0.55) for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 110; particles.emit(6, pl[0], pl[1], pl[2], Math.cos(a) * v, 150 + Math.random() * 130, Math.sin(a) * v, 16 + Math.random() * 8, 34, 14); } /* lava bombs */ } } /* the volcano smokes */
      input.end();
    } else if (input.hit('KeyP') && $('#settings').hidden) { input.end(); resume(); } else input.end();
    if (!draw) return;
    if (pipe.dirty) { pipe.clouds = clouds; ocean.ssrSteps.value = pipe.q.ssr; pipe.resize(); }
    camera.aspect = innerWidth / innerHeight; camera.zoom = Math.min(1, Math.max(0.6, camera.aspect)); camera.updateProjectionMatrix();  camera.updateMatrixWorld(true); shared.uCam.value.copy(camera.position); const under = game.mode !== 'menu' && camera.position.y < 0; shared.uUnder.value = under ? 1 : 0; pipe.fxParams.wet.value += ((under ? 1 : 0) - pipe.fxParams.wet.value) * Math.min(1, dt * 6); pipe.fxParams.drip.value = under ? 0 : game.drip; heatHaze(under); fall.update(game.mode === 'menu' ? h0.set(0, 0, 0) : game.player.v, !under && !(device.lite && pipe.level > 1)); shared.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); shared.uInvViewProj.value.copy(shared.uViewProj.value).invert();
    const bare = device.lite && pipe.level > 1; if (bare !== city.bare) { city.bare = bare; foliage.scene.visible = !bare; }
    terrain.update(camera.position); city.cull(camera.position); life.drive(camera.position); if (!paused) { ocean.simulate(device.lite ? 32 : 0); particles.update(dt); }
    pipe.fxParams.hurt.value = game.hurt + (game.player.hp < 30 && !game.player.dead && game.mode !== 'menu' ? 0.25 + 0.15 * Math.sin(game.time * 6) : 0); pipe.fxParams.bars.value += ((game.mode === 'menu' || game.player.dead || ended ? 0.055 : 0) - pipe.fxParams.bars.value) * Math.min(1, dt * 3);
    pipe.render({ scene, water: ocean.scene, fx, camera, clouds, ocean }); if (!device.lite || (pipe.frame & 1)) hud.draw(game, camera); overlay();
  };
  const h0 = new THREE.Vector3(), h1 = new THREE.Vector3(), heatHaze = (under) => { const p = game.player, hz = pipe.fxParams.haze.value, K = pipe.fxParams.hazeK.value, d = camera.position.distanceTo(p.p); if (under || p.dead || d > 260 || game.view === 1) { K.y = 0; return; } h0.copy(p.p).addScaledVector(p.fwd, -9.5); h1.copy(p.p).addScaledVector(p.fwd, -26); h0.applyMatrix4(camera.matrixWorldInverse); h1.applyMatrix4(camera.matrixWorldInverse); if (h0.z > -3) { K.y = 0; return; } if (h1.z > -2.5) h1.lerp(h0, (h1.z + 2.5) / (h1.z - h0.z)); const r = 1.7 / (-h0.z * 2 * Math.tan(camera.getEffectiveFOV() * Math.PI / 360)); h0.applyMatrix4(camera.projectionMatrix); h1.applyMatrix4(camera.projectionMatrix); hz.set(h0.x / 2 + 0.5, h0.y / 2 + 0.5, h1.x / 2 + 0.5, h1.y / 2 + 0.5); K.set(r, 0.25 + 0.35 * p.throttle + 0.7 * p.ab); };
  const loop = (now) => { requestAnimationFrame(loop); const raw = (now - last) / 1000; if (going) { last = now; return; } if (raw <= 0) return; /* frame times can lag behind the clock after a long pause: never run backwards */ if (device.lite && raw < 0.0105) return; /* 120 Hz phones: 60 is plenty, and they stay cool */ last = now; const dt = Math.min(raw, 0.05); if (raw < 0.5) { fps += (1 / Math.max(raw, 0.001) - fps) * 0.05; pipe.adapt(raw); } if (!window.__hold) step(dt); if (set.fps && (fpsT -= raw) < 0) { fpsT = 0.4; $('#fps').textContent = Math.round(fps) + ' FPS'; } };
  front(); await tick('Compiling shaders', 0.9); step(0.016); step(0.016); await tick('Ready', 1);
  if (import.meta.env.DEV || location.hash.startsWith('#debug')) window.__game = { game, pipe, camera, shared, step, input, touch, terrain, clouds, ocean, sky, life, debris, audio, set, setTime, setQuality, travel, MAPS, place, level, get here() { return here; }, play, show, fps: () => fps, THREE };
  $('#loading').classList.add('done'); setTimeout(() => $('#loading')?.remove(), 900); show('menu'); last = performance.now(); requestAnimationFrame(loop); { const next = level(Math.min(COUNT, open())).map, order = [place(next), ...Object.keys(MAPS).map(place)]; setTimeout(() => terrain.warm(order), 1200); } // the map most likely to be next goes first
}
boot().catch((e) => { console.error(e); $('#load-text').textContent = e.message; $('#loading').classList.add('failed'); });
