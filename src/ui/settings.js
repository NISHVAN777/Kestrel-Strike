// The Settings screen: what can be adjusted, how it looks, and what each change does.
export const DEFAULTS = { all: 100, fx: 100, bed: 100, mute: false, steer: 100, invert: false, lefty: false, size: 100, buzz: true, bright: 100, shake: 100, fps: false };
const LIMITS = { all: [0, 100, 5], fx: [0, 100, 5], bed: [0, 100, 5], steer: [40, 200, 10], size: [80, 125, 5], bright: [60, 160, 5], shake: [0, 100, 10] };

/** Saved values, checked; older saves had three loudness steps instead of sliders. */
export function load(save) {
  const o = { ...DEFAULTS }, s = save.set && typeof save.set === 'object' ? save.set : { all: save.sound === 'quiet' ? 50 : save.sound === 'off' ? 0 : 100, mute: !!save.mute };
  for (const k in o) if (typeof s[k] === typeof o[k] && (typeof o[k] === 'boolean' || Number.isFinite(s[k]))) o[k] = LIMITS[k] ? Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], s[k])) : s[k]; return o;
}
/** Connect every slider and switch marked with data-set. apply(key) runs after each change, done(key) when a slider is let go. */
export function wire(root, set, apply, done) {
  const draw = () => root.querySelectorAll('[data-set]').forEach((el) => {
    const k = el.dataset.set; if (el.matches('input')) { [el.min, el.max, el.step] = LIMITS[k]; el.value = set[k]; const [a, b] = LIMITS[k]; el.style.setProperty('--at', (set[k] - a) / (b - a) * 100 + '%'); el.setAttribute('aria-valuetext', set[k] + ' percent'); root.querySelector(`[data-of="${k}"]`).textContent = set[k] + '%'; }
    else { el.setAttribute('aria-checked', set[k]); el.textContent = set[k] ? 'On' : 'Off'; }
  });
  root.addEventListener('input', (e) => { const k = e.target.dataset.set; if (!k) return; set[k] = +e.target.value; draw(); apply(k); });
  root.addEventListener('change', (e) => { if (e.target.dataset.set) done(e.target.dataset.set); });
  root.addEventListener('click', (e) => { const b = e.target.closest('button[data-set]'); if (!b) return; const k = b.dataset.set; set[k] = !set[k]; draw(); apply(k); done(k); });
  draw(); return draw;
}
