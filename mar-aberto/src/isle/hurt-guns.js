// The guns on a ship's deck, the part that moves: on each `cannon:n` and `harpoonGun:n` fitting (src/build/ship/
// fittings.js draws the carriage and the post) a barrel that turns and tilts toward what it is aimed at, at a gunner's
// pace, kicks back when it fires and runs out again; the harpoon gun shows its harpoon loaded, and none after a shot
// until the line has wound it back. Works on any ship drawn by ship.js (the two's, the pirates').
//
//   const guns = createGuns(kit, fx);
//   guns.attach(worldShip);                       // each frame before use (rebuilds when the ship's fittings change)
//   guns.aim(worldShip, kind, i, [x, y, z] | null); guns.fire(worldShip, kind, i) → { muzzle, dir };
//   guns.update(t, dt); guns.info(worldShip, kind, i) → { muzzle, dir, stand, yaw, ready } (world)
import { M, painted, clamp, ang } from './foes-rig.js';

const LIMIT = { cannon: { yaw: 0.75, lo: -0.18, hi: 0.4, rate: 1.4 }, harpoonGun: { yaw: 1.7, lo: -0.5, hi: 0.7, rate: 2.2 } };

export function createGuns(kit, fx) {
  const T = kit.T;
  const barrelG = painted(kit, [
    [new T.CylinderGeometry(0.11, 0.15, 1.25, 10).rotateX(Math.PI / 2).translate(0, 0, -0.3), '#2a2a32', '#3a3a44'],
    [new T.CylinderGeometry(0.15, 0.15, 0.1, 10).rotateX(Math.PI / 2).translate(0, 0, -0.9), '#3a3a44', '#4a4a56'],
    [new T.SphereGeometry(0.15, 8, 6).translate(0, 0, 0.32), '#2a2a32', '#3a3a44'],
    [new T.CylinderGeometry(0.05, 0.05, 0.42, 6).rotateZ(Math.PI / 2), '#3a3a44', '#4a4a56'],
  ]);
  const harpG = painted(kit, [
    [new T.BoxGeometry(0.16, 0.12, 0.9).translate(0, 0, -0.15), '#6a4a30', '#7e5a3a'],
    [new T.CylinderGeometry(0.06, 0.06, 0.3, 8).rotateZ(Math.PI / 2).translate(0, -0.02, 0.18), '#3a3a44', '#4a4a56'],
    [new T.BoxGeometry(0.5, 0.04, 0.04).translate(0, 0.04, -0.5), '#3a3a44', '#4a4a56'],
    [new T.BoxGeometry(0.06, 0.2, 0.06).translate(0, -0.12, 0.2), '#6a4a30', '#7e5a3a'],
  ]);
  const harpoonG = painted(kit, [
    [new T.CylinderGeometry(0.022, 0.022, 1.3, 6).rotateX(Math.PI / 2).translate(0, 0, -0.35), '#b08458', '#c89a68'],
    [new T.ConeGeometry(0.06, 0.24, 4).rotateX(-Math.PI / 2).translate(0, 0, -1.08), '#a8b0c4', '#c4ccdc'],
    [new T.BoxGeometry(0.16, 0.015, 0.06).translate(0, 0, -0.96), '#a8b0c4', '#c4ccdc'],
  ]);
  const mat = kit.dual({ flat: true });
  const ships = new WeakMap(), live = new Set();

  function attach(ws) {
    const fit = ws.ship.fittings ?? [];
    let S = ships.get(ws);
    if (S && S.fit === fit) return S;
    if (S) for (const g of S.guns) g.pivot.parent?.remove(g.pivot);
    S = { fit, guns: [], ws };
    for (const f of fit) {
      if (f.kind !== 'cannon' && f.kind !== 'harpoonGun') continue;
      const big = f.kind === 'cannon';
      const pivot = new T.Group(); pivot.name = `gun-${f.id}`; pivot.rotation.order = 'YXZ';
      const rest = f.side > 0 ? -Math.PI / 2 : Math.PI / 2;   // pointing outboard
      pivot.position.set(...f.pos); pivot.rotation.y = rest;
      const tilt = new T.Group(); pivot.add(tilt);
      const barrel = new T.Mesh(big ? barrelG : harpG, mat); barrel.castShadow = true; kit.outline(barrel); tilt.add(barrel);
      let harpoon = null;
      if (!big) { harpoon = new T.Mesh(harpoonG, mat); kit.outline(harpoon); harpoon.position.set(0, 0.09, 0); tilt.add(harpoon); }
      ws.ship.group.add(pivot);
      S.guns.push({ f, kind: f.kind, n: f.n ?? 0, pivot, tilt, barrel, harpoon, rest, yaw: 0, pitch: 0, want: null, recoil: 0, out: 1, loaded: true, firedAt: -99 });
    }
    ships.set(ws, S); live.add(S);
    return S;
  }
  const gunOf = (ws, kind, i) => attach(ws).guns.filter((g) => g.kind === kind)[i] ?? null;
  const v = new T.Vector3(), inv = new T.Matrix4();
  /** Aims gun i of `kind` at a world point (null: back to rest). */
  function aim(ws, kind, i, target) { const g = gunOf(ws, kind, i); if (g) g.want = target ? [...target] : null; }
  /** Fires: the barrel kicks back, smoke and a flash leave the muzzle. → { muzzle, dir } world, or null. */
  function fire(ws, kind, i, t) {
    const g = gunOf(ws, kind, i); if (!g) return null;
    const I = info(ws, kind, i);
    g.recoil = 1; g.firedAt = t;
    if (g.kind === 'cannon') fx.muzzle(I.muzzle[0], I.muzzle[1], I.muzzle[2], I.dir, 1);
    else { fx.puff('smoke', I.muzzle[0], I.muzzle[1], I.muzzle[2], { size: 0.5 }); g.loaded = false; }
    return I;
  }
  /** Where gun i is and points, world: { muzzle, dir, stand, yaw, ready }. */
  function info(ws, kind, i) {
    const g = gunOf(ws, kind, i); if (!g) return null;
    g.pivot.updateWorldMatrix(true, true);
    const m = g.tilt.matrixWorld;
    v.set(0, kind === 'cannon' ? 0 : 0.09, kind === 'cannon' ? -1.0 : -1.1).applyMatrix4(m); const muzzle = [v.x, v.y, v.z];
    v.set(0, kind === 'cannon' ? 0 : 0.09, 0).applyMatrix4(m); const back = [v.x, v.y, v.z];
    const d = [muzzle[0] - back[0], muzzle[1] - back[1], muzzle[2] - back[2]], l = Math.hypot(...d) || 1;
    v.set(...g.f.stand).applyMatrix4(ws.ship.group.matrixWorld);
    return { muzzle, dir: d.map((x) => x / l), stand: [v.x, v.y, v.z], yaw: Math.atan2(-d[0], -d[2]), ready: g.loaded && g.recoil < 0.05, harpoon: g.harpoon };
  }
  function update(t, dt) {
    for (const S of live) {
      if (!S.ws.ship.group.parent) { live.delete(S); continue; }
      for (const g of S.guns) {
        const L = LIMIT[g.kind];
        let wy = 0, wp = 0;
        if (g.want) {
          inv.copy(g.pivot.parent.matrixWorld).invert();
          v.set(...g.want).applyMatrix4(inv).sub(g.pivot.position);
          const yaw = Math.atan2(-v.x, -v.z), dist = Math.hypot(v.x, v.z);
          wy = clamp(ang(yaw - g.rest), -L.yaw, L.yaw);
          // a little over the line for a long shot (the ball drops)
          wp = clamp(Math.atan2(v.y, dist) + (g.kind === 'cannon' ? dist * 0.0012 : dist * 0.002), L.lo, L.hi);
        }
        const step = L.rate * dt;
        g.yaw += clamp(wy - g.yaw, -step, step); g.pitch += clamp(wp - g.pitch, -step * 0.6, step * 0.6);
        g.pivot.rotation.y = g.rest + g.yaw; g.tilt.rotation.x = g.pitch;
        // the kick and the run out
        g.recoil = Math.max(0, g.recoil - dt / 1.4);
        const back = g.recoil > 0.85 ? (1 - g.recoil) / 0.15 : g.recoil / 0.85;
        g.barrel.position.z = (g.kind === 'cannon' ? 0.45 : 0.12) * back;
        if (g.harpoon) { g.harpoon.visible = g.loaded; if (!g.loaded && t - g.firedAt > 4) g.loaded = true; }
      }
    }
  }
  /** The harpoon gun's line is wound back: it is loaded again. */
  function reload(ws, kind, i) { const g = gunOf(ws, kind, i); if (g) g.loaded = true; }
  return { attach, aim, fire, info, update, reload, count: (ws) => attach(ws).guns.length };
}
