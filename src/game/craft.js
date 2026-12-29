import * as THREE from 'three';
import { buildAircraft } from '../aircraft/model.js';
import { vaporVolume, plumeVolume } from '../fx/vapor.js';
import { Ribbon } from '../fx/particles.js';
import { clamp, lerp, smooth } from '../core/gfx.js';

export const TYPES = {
  player: { model: 'kestrel', scheme: 'kestrel', name: 'KESTREL', hp: 100, pitch: 1.18, roll: 3.6, yaw: 0.42, vmax: 330, vab: 520, r: 9 },
  wing: { model: 'kestrel', scheme: 'kestrel', name: 'JUNO', hp: 160, pitch: 0.95, roll: 2.8, yaw: 0.35, vmax: 320, vab: 460, r: 9 },
  bandit: { model: 'bandit', scheme: 'bandit', name: 'VANTA', hp: 42, pitch: 0.74, roll: 2.6, yaw: 0.3, vmax: 285, vab: 390, r: 12, score: 100 },
  dart: { model: 'bandit', scheme: 'dart', name: 'DART', hp: 30, pitch: 0.9, roll: 3.1, yaw: 0.34, vmax: 310, vab: 440, r: 12, score: 150 },
  hammer: { model: 'bandit', scheme: 'hammer', name: 'HAMMER', hp: 84, pitch: 0.66, roll: 2.2, yaw: 0.28, vmax: 270, vab: 360, r: 12, score: 200 },
  ace: { model: 'bandit', scheme: 'ace', name: 'SERAPH', hp: 260, pitch: 1.0, roll: 3.4, yaw: 0.4, vmax: 325, vab: 490, r: 11, score: 1000 },
  bomber: { model: 'bomber', scheme: 'bomber', name: 'HAULER', hp: 190, pitch: 0.2, roll: 0.6, yaw: 0.12, vmax: 178, vab: 178, r: 20, score: 300 },
};
const dq = new THREE.Quaternion(), e = new THREE.Vector3(), inv = new THREE.Quaternion(), want = new THREE.Vector3();

export class Craft {
  constructor(type, game, hero = false) {
    this.t = TYPES[type]; this.type = type; this.game = game; this.hero = hero; this.team = type === 'player' || type === 'wing' ? 0 : 1;
    this.model = buildAircraft(this.t.model, this.t.scheme, hero); this.root = this.model.root; game.scene.add(this.root);
    this.fx = new THREE.Group(); game.fx.add(this.fx);
    this.p = this.root.position; this.q = this.root.quaternion; this.v = new THREE.Vector3(0, 0, -240); this.fwd = new THREE.Vector3(0, 0, -1); this.up = new THREE.Vector3(0, 1, 0); this.right = new THREE.Vector3(1, 0, 0);
    this.plume = plumeVolume(this.model.engines, this.team); this.fx.add(this.plume.mesh);
    if (type !== 'bomber') { this.vapor = vaporVolume(); this.fx.add(this.vapor.mesh); }
    this.ribbons = this.model.tips.map(() => { const r = new Ribbon(hero ? 90 : 60, hero ? 0.14 : 0.3); game.fx.add(r.mesh); return r; });
    this.reset();
  }
  reset() { this.hp = this.t.hp; this.speed = 240; this.throttle = 0.6; this.ab = 0; this.rate = { pitch: 0, roll: 0, yaw: 0 }; this.ctl = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, ab: 0, brake: 0 }; this.g = 1; this.aoa = 0; this.mach = 0.7; this.dead = false; this.wet = false; this.dying = 0; this.locked = 0; this.ai = { state: 'attack', t: 0, gun: 0, msl: 6 + Math.random() * 10, jink: new THREE.Vector3(), flare: 0 }; this.root.visible = this.fx.visible = true; this.ribbons.forEach((r) => r.clear()); }
  place(p, dir) { this.p.copy(p); this.q.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0))); this.v.copy(dir).setLength(this.speed); this.axes(); }
  axes() { this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.up.set(0, 1, 0).applyQuaternion(this.q); this.right.set(1, 0, 0).applyQuaternion(this.q); }

  /** Turn a desired world direction into stick input: roll the lift vector onto it, then pull. */
  steer(dir, cmd, gain = 5) {
    want.copy(dir).applyQuaternion(inv.copy(this.q).invert()).normalize(); const off = Math.acos(clamp(-want.z, -1, 1));
    cmd.pitch = clamp(want.y * gain, -1, 1); cmd.yaw = clamp(want.x * gain, -1, 1); if (want.z > 0 && Math.abs(want.y) < 0.3) cmd.pitch = 1;
    const agg = clamp(want.x * gain, -1, 1), level = clamp(this.right.y * 2.2, -1, 1); cmd.roll = lerp(level, agg, smooth(0.0, 0.22, off)); return off;
  }

  step(dt, cmd) {
    const T = this.t, k = clamp(this.speed / 190, 0.45, 1) * (1 - 0.28 * smooth(340, 520, this.speed)), r = this.rate, f = (a, b, s) => a + (b - a) * (1 - Math.exp(-s * dt));
    r.pitch = f(r.pitch, cmd.pitch * T.pitch * k * (cmd.pitch < 0 ? 0.62 : 1), 4.5); r.roll = f(r.roll, cmd.roll * T.roll * k, 6); r.yaw = f(r.yaw, cmd.yaw * T.yaw * k, 4);
    dq.setFromAxisAngle(e.set(1, 0, 0), r.pitch * dt); this.q.multiply(dq); dq.setFromAxisAngle(e.set(0, 0, 1), -r.roll * dt); this.q.multiply(dq); dq.setFromAxisAngle(e.set(0, 1, 0), -r.yaw * dt); this.q.multiply(dq).normalize(); this.axes();
    this.throttle = cmd.throttle ?? this.throttle; const ab = cmd.ab ? 1 : 0; this.ab = f(this.ab, ab, 5); const tgt = cmd.brake ? 105 : ab ? T.vab : lerp(130, T.vmax, this.throttle);
    this.speed += (tgt - this.speed) * (cmd.brake ? 0.75 : ab ? 0.55 : 0.32) * dt - 9.8 * this.fwd.y * 1.3 * dt - Math.abs(r.pitch) * this.speed * 0.055 * dt; this.speed = clamp(this.speed, 85, 620);
    this.v.lerp(e.copy(this.fwd).multiplyScalar(this.speed), 1 - Math.exp(-3.4 * dt)).setLength(this.speed); this.p.addScaledVector(this.v, dt);
    this.g = f(this.g, r.pitch * this.speed / 9.81 * 0.27 + this.up.y, 6); this.aoa = f(this.aoa, Math.acos(clamp(this.v.dot(this.fwd) / this.speed, -1, 1)) * Math.sign(r.pitch || 1), 8); this.mach = this.speed / (340 - clamp(this.p.y, 0, 9000) * 0.0041);
    const c = this.ctl; c.pitch = f(c.pitch, cmd.pitch, 9); c.roll = f(c.roll, cmd.roll, 9); c.yaw = f(c.yaw, cmd.yaw, 9); c.throttle = f(c.throttle, this.throttle, 3); c.ab = this.ab; c.brake = f(c.brake, cmd.brake ? 1 : 0, 6);
  }

  visuals(dt, time, cam) {
    this.model.animate(time, this.ctl); this.fx.position.copy(this.p); this.fx.quaternion.copy(this.q); this.fx.updateMatrixWorld(true); this.root.updateMatrixWorld(true);
    const near = this.p.distanceToSquared(cam) < 2.5e6; this.plume.set(this.type === 'bomber' ? 0 : this.ab, this.throttle); if (!near || this.wet) this.plume.mesh.visible = false;
    const air = this.game.place, humid = (1 - smooth(2600, 6000, this.p.y)) * (air?.humid ?? 1); // moist low air condenses first
    if (this.vapor) { const G = this.wet ? 0 : smooth(3.4 - Math.max(0, humid - 1) * 1.6, 8.2, this.g) * Math.min(1.25, 0.45 + 0.55 * humid); this.vapor.set(near ? G : 0, near && !this.wet ? smooth(0.94, 1.0, this.mach) * smooth(1.13, 1.03, this.mach) * humid : 0, near && !this.wet ? smooth(0.075, 0.2, this.aoa) * humid : 0); this.gv = G; }
    const alpha = this.wet ? 0 : clamp(smooth(2.2, 5.5, this.g) + smooth(air?.trail ?? 4600, (air?.trail ?? 4600) * 1.35, this.p.y) * 0.8, 0, 1) * (this.type === 'bomber' ? 0.6 : 1);
    this.model.tips.forEach((t, i) => this.ribbons[i].update(dt, e.copy(t).applyQuaternion(this.q).add(this.p), alpha, cam));
  }
  hide() { this.root.visible = this.fx.visible = false; this.ribbons.forEach((r) => { r.mesh.visible = false; }); }
  dispose() { this.game.scene.remove(this.root); this.game.fx.remove(this.fx); this.ribbons.forEach((r) => { this.game.fx.remove(r.mesh); r.g.dispose(); }); this.fx.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.root.traverse((o) => { if (o.isMesh && !o.userData.shared && o.parent === this.root) o.geometry.dispose(); }); }
}
