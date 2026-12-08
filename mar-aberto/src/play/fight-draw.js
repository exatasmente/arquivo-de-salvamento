// What a fight looks like on the page until the world draws its own foes: a plain marker for each foe (a shape and a
// colour by kind, a pulse while it tells, red while it winds up, a thin bar when it is hurt), the balls and harpoons in
// flight, and the small flashes of a hit. When the world offers `world.foes` (CREATURES' calls) the markers give way to
// it: `foes.set(list)` takes `{ id, kind, x, y, z, h, mode, u, hp, ph, tell }` per live foe, once a frame.
import * as THREE from 'three';
import { SIZE } from './fight-foes.js';

const COLOR = { sea: '#3f7f9a', beast: '#8a6a3a', guard: '#8a8f99', pirate: '#a33a2a', ship: '#4a3a2a' };
const mat = (c) => new THREE.MeshBasicMaterial({ color: c });

export function createFightDraw(world, { groundY, seaY }) {
  const scene = world.scene, own = new Map(), shots = [], flashes = [];
  const native = world.foes && typeof world.foes.set === 'function' ? world.foes : null;
  const ball = new THREE.SphereGeometry(0.35, 8, 6), spark = new THREE.SphereGeometry(1, 8, 6);
  const shape = (kind, type) => {
    const s = (SIZE[kind] ?? 1) * (type === 'ship' ? 2 : 1), g = new THREE.Group(), c = COLOR[type] ?? '#777';
    let m;
    if (type === 'ship') { m = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, s * 0.5, s * 2.4), mat(c)); m.position.y = s * 0.25; const mast = new THREE.Mesh(new THREE.BoxGeometry(0.2, s * 2, 0.2), mat('#cfc3a0')); mast.position.y = s * 1.2; g.add(mast); }
    else if (type === 'sea') { m = new THREE.Mesh(new THREE.ConeGeometry(s * 0.5, s * 1.6, 8), mat(c)); m.rotation.x = Math.PI / 2; m.position.y = 0.2; }
    else if (type === 'pirate') { m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 1.6, 8), mat(c)); m.position.y = 0.8; }
    else { m = new THREE.Mesh(new THREE.SphereGeometry(s * 0.6, 10, 8), mat(c)); m.scale.set(1, 0.8, 1.4); m.position.y = s * 0.5; }
    g.add(m);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.12), mat('#b3261e')); bar.position.y = (type === 'ship' ? s * 2.4 : s * 1.3 + 1); bar.visible = false; g.add(bar);
    g.userData = { m, bar, base: c };
    return g;
  };
  /** One frame: `list` of live foes `{ id, kind, type, x, z, h, mode, u, hp, tell, dead }`. */
  function setFoes(list, t) {
    if (native) { native.set(list.map((f) => ({ ...f, y: f.type === 'sea' || f.type === 'ship' ? seaY(f.x, f.z) : groundY(f.x, f.z) ?? 0 }))); return; }
    const seen = new Set();
    for (const f of list) {
      seen.add(f.id);
      let g = own.get(f.id);
      if (!g) { g = shape(f.kind, f.type); scene.add(g); own.set(f.id, g); }
      const sea = f.type === 'sea' || f.type === 'ship', y = sea ? seaY(f.x, f.z) : groundY(f.x, f.z) ?? 0;
      g.position.set(f.x, y - (f.type === 'sea' ? 0.3 : 0), f.z); g.rotation.set(0, f.h, 0);
      const { m, bar, base } = g.userData, pulse = 1 + (f.tell ? 0.12 * Math.sin(t * 14) : 0);
      m.material.color.set(f.dead ? '#444' : f.mode === 2 ? '#d8322a' : f.tell ? '#e6c040' : f.mode === 3 ? '#5a8fd0' : base);
      g.scale.setScalar(f.dead ? 0.6 : pulse);
      bar.visible = f.hp < 0.999 && !f.dead; bar.scale.x = Math.max(0.02, f.hp); bar.lookAt(world.camera.position);
    }
    for (const [id, g] of own) if (!seen.has(id)) { scene.remove(g); g.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); own.delete(id); }
  }
  /** A ball or a harpoon from `a` to `b` ([x, y, z]) over `dur` seconds on an arc of height `arc`; `done()` at the end. `back`: the harpoon returns. */
  function shoot({ a, b, dur, arc = 0, kind = 'ball', done, origin }) {
    const m = new THREE.Mesh(kind === 'harpoon' ? new THREE.CylinderGeometry(0.04, 0.04, 1.2, 5) : ball, mat(kind === 'harpoon' ? '#d8d0b8' : '#222'));
    scene.add(m);
    let line = null;
    if (kind === 'harpoon') { line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#e8e0c8' })); scene.add(line); }
    shots.push({ m, line, a, b, dur, arc, t: 0, kind, done, origin, phase: 0 });
  }
  /** A flash at a point: `r` metres, `ms` long, `color`. */
  function flash(p, r = 1, ms = 300, color = '#fff2c0') {
    const m = new THREE.Mesh(spark, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })); m.position.set(p[0], p[1], p[2]); scene.add(m);
    flashes.push({ m, r, life: ms / 1000, t: 0 });
  }
  function update(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.t += dt;
      const k = Math.min(1, s.t / s.dur), p = s.phase === 0 ? k : 1 - k, a = s.phase === 0 ? s.a : s.a, b = s.b;
      const x = a[0] + (b[0] - a[0]) * p, z = a[2] + (b[2] - a[2]) * p, y = a[1] + (b[1] - a[1]) * p + Math.sin(Math.PI * p) * s.arc;
      s.m.position.set(x, y, z);
      if (s.kind === 'harpoon') {
        const o = s.origin?.() ?? a; s.m.lookAt(b[0], b[1], b[2]); s.m.rotateX(Math.PI / 2);
        s.line.geometry.setFromPoints([new THREE.Vector3(o[0], o[1], o[2]), new THREE.Vector3(x, y, z)]);
      }
      if (k >= 1) {
        if (s.phase === 0) { try { s.done?.(); } catch (e) { console.warn('shot:', e); } }
        if (s.kind === 'harpoon' && s.phase === 0) { s.phase = 1; s.t = 0; s.dur *= 0.8; continue; }
        scene.remove(s.m); s.m.geometry !== ball && s.m.geometry.dispose(); if (s.line) { scene.remove(s.line); s.line.geometry.dispose(); }
        shots.splice(i, 1);
      }
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.t += dt; const k = f.t / f.life;
      f.m.scale.setScalar(f.r * (0.4 + k)); f.m.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { scene.remove(f.m); f.m.material.dispose(); flashes.splice(i, 1); }
    }
  }
  function clear() { setFoes([], 0); for (const s of shots) { scene.remove(s.m); if (s.line) scene.remove(s.line); } shots.length = 0; }
  return { setFoes, shoot, flash, update, clear, get native() { return Boolean(native); } };
}
