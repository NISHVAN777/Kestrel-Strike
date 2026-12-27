/** Keyboard, mouse (pointer lock with a cursor-offset fallback) and gamepad. */
export class Input {
  constructor(canvas) {
    this.canvas = canvas; this.k = new Set(); this.pressed = new Set(); this.dx = this.dy = 0; this.mx = this.my = 0; this.btn = [false, false, false]; this.locked = false; this.seen = false; this.touch = false; this.onUnlock = null;
    const block = ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft'];
    addEventListener('keydown', (e) => { if (block.includes(e.code) && !(e.target instanceof HTMLButtonElement && e.code === 'Tab')) { if (this.capture) e.preventDefault(); } if (!e.repeat) { this.k.add(e.code); this.pressed.add(e.code); } });
    addEventListener('keyup', (e) => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.btn.fill(false); });
    addEventListener('mousemove', (e) => { if (this.touch) return; if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; } else { this.mx = e.clientX / innerWidth * 2 - 1; this.my = e.clientY / innerHeight * 2 - 1; this.seen = true; } });
    canvas.addEventListener('mousedown', (e) => { if (this.touch) return; this.btn[e.button] = true; if (e.button === 2) this.pressed.add('Mouse2'); if (this.capture && !this.locked) this.lock(); }); addEventListener('mouseup', (e) => { this.btn[e.button] = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked) this.onUnlock?.(); });
  }
  lock() { if (this.touch) return; try { const p = this.canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch { /* embedded viewers may refuse; the cursor fallback still works */ } }
  unlock() { if (document.pointerLockElement) { const f = this.onUnlock; this.onUnlock = null; document.exitPointerLock(); setTimeout(() => { this.onUnlock = f; }, 100); } }
  hit(...c) { return c.some((x) => this.pressed.has(x)); }
  axis(neg, pos) { return (pos.some((c) => this.k.has(c)) ? 1 : 0) - (neg.some((c) => this.k.has(c)) ? 1 : 0); }
  pad() {
    const p = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.axes.length >= 2); if (!p) return null; const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88), b = (i) => !!p.buttons[i]?.pressed; const prev = this.pb || {}, now = { msl: b(1) || b(4), flare: b(3), cam: b(9), tgt: b(2) }, edge = {}; for (const k in now) edge[k] = now[k] && !prev[k]; this.pb = now;
    return { x: dz(p.axes[0]), y: dz(p.axes[1]), yaw: dz(p.axes[2] || 0), ab: (p.buttons[7]?.value || 0) > 0.5, brake: (p.buttons[6]?.value || 0) > 0.5, gun: b(5) || b(0), ...edge };
  }
  end() { this.pressed.clear(); this.dx = this.dy = 0; }
}
