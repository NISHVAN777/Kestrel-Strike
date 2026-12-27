/** On-screen stick and buttons. They feed the same inputs as the mouse and keys, so the game needs no special cases. */
const REACH = 58; // thumb travel for full deflection, in CSS pixels
const hold = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch { /* the finger has already left */ } };
export class Touch {
  constructor(root, input, onChange) {
    this.input = input; this.onChange = onChange; this.id = null; const zone = root.querySelector('#stick'); this.ring = root.querySelector('#ring'); this.knob = root.querySelector('#knob');
    zone.addEventListener('pointerdown', (e) => { if (this.id !== null) return; e.preventDefault(); this.id = e.pointerId; hold(zone, e); this.x = e.clientX; this.y = e.clientY; this.ring.classList.add('on'); this.move(e); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.id) this.move(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, (e) => { if (e.pointerId === this.id) this.center(); });
    this.keys = [...root.querySelectorAll('[data-key]')];
    for (const b of this.keys) {
      const c = b.dataset.key; b.addEventListener('pointerdown', (e) => { e.preventDefault(); hold(b, e); b.classList.add('on'); input.k.add(c); input.pressed.add(c); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); input.k.delete(c); });
    }
    // No long-press menus, double-tap zoom or imitation mouse events from the controls.
    root.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    addEventListener('pointerdown', (e) => this.set(e.pointerType !== 'mouse'), true);
    this.set(matchMedia('(pointer: coarse)').matches);
  }
  /** Follow whatever the player last used: a finger shows the controls, a mouse click hides them. */
  set(on) { if (this.input.touch === on) return; this.input.touch = on; document.body.classList.toggle('touch', on); this.release(); this.onChange?.(on); }
  move(e) {
    let x = e.clientX - this.x, y = e.clientY - this.y; const l = Math.hypot(x, y); if (l > REACH) { const f = 1 - REACH / l; this.x += x * f; this.y += y * f; x *= REACH / l; y *= REACH / l; } // the stick trails a thumb that slides past its edge
    this.ring.style.left = this.x + 'px'; this.ring.style.top = this.y + 'px'; this.knob.style.transform = `translate(${x}px,${y}px)`; this.input.mx = x / REACH * 0.8; this.input.my = y / REACH * 0.8; this.input.seen = true;
  }
  center() { this.id = null; this.ring.classList.remove('on'); this.ring.style.left = this.ring.style.top = this.knob.style.transform = ''; this.input.mx = this.input.my = 0; }
  release() { this.center(); for (const b of this.keys) { b.classList.remove('on'); this.input.k.delete(b.dataset.key); } }
}
