// The pirate ships and the tug, drawn as the traders are (ship.js over FIGHT's designs), from where the game says they
// are: the pirates under dark sails with a black flag at the masthead and their crew on deck, the guns turning to bear
// as they close, running out in the tell (the slow match glowing at each gun), the broadside's flash and smoke and the
// balls one can see coming; hurt they smoke and list, beaten they go down by the stern. The tug: a small steamer with a
// tall funnel that comes out from the port along `towAt`, turns, makes fast and tows the two's ship in on a hawser.
//
//   const ships = createFoeShips(kit, sea, scene, { quality, seed, fx, guns, hurt });
//   ships.update(foeStates, t, eye, lamps, look, wx);   // the ship-type foes this frame
//   ships.tug(tow, boat, t);                            // towAt(state, t) or null
import { PIRATE_SHIPS } from '../world/foes.js';
import { windAt } from '../world/island.js';
import { meet } from '../world/sail.js';
import { createWorldShip } from './ship.js';
import { createFlag } from './places.js';
import { clamp, ease, hrand } from './foes-rig.js';

/** The tug's design: a short beamy hull with a deckhouse and an engine (no mast: it steams). */
export const TUG_DESIGN = (() => {
  const cells = {};
  for (let i = -2; i <= 2; i++) { cells[`${i},0,0`] = 'h'; if (i > -2 && i < 2) cells[`${i},0,-1`] = 'h'; }
  cells['0,1,0'] = 'c'; cells['0,1,-1'] = 'c';
  return { cells, parts: [{ kind: 'helm', at: [-1, 0, 0] }, { kind: 'engine', at: [0, 0, 0] }] };
})();

export function createFoeShips(kit, sea, scene, { quality = 'alta', seed = 0, fx, guns, hurt } = {}) {
  const T = kit.T;
  const pool = [];
  function shipFor(kind, id) {
    let p = pool.find((q) => q.id === id);
    if (p) return p;
    p = pool.find((q) => !q.id && q.kind === kind);
    if (!p && pool.filter((q) => (q.kind === 'tug') === (kind === 'tug')).length < (kind === 'tug' ? 1 : 3)) {
      const design = kind === 'tug' ? TUG_DESIGN : PIRATE_SHIPS[kind === 'bergantim' ? 'brig' : 'sloop'];
      const ws = createWorldShip(kit, sea, { quality, seed: seed ^ (kind === 'tug' ? 0x7e9 : 0x9a7e), design, interior: 0, sync: false, name: kind === 'tug' ? 'tug' : 'pirate-ship' });
      scene.add(ws.group, ws.wake, ws.sprayMesh, ws.smokeMesh);
      p = { ws, kind, id: null, flag: null, anchors: null, darkened: new WeakSet() };
      pool.push(p);
    }
    if (!p) return null;
    p.id = id;
    return p;
  }
  function free(p) { p.id = null; for (const o of [p.ws.group, p.ws.wake, p.ws.smokeMesh]) o.visible = false; }
  /** The sails dark (tarred canvas), a black flag at the masthead: done again whenever the rig is made again. */
  function dress(p) {
    const A = p.ws.anchors;
    if (A && A !== p.anchors) {
      p.anchors = A;
      if (p.flag) { p.flag.group.parent?.remove(p.flag.group); p.flag = null; }
      const m = A.masts?.[A.masts.length - 1];
      if (m && p.kind !== 'tug') {
        p.flag = createFlag(kit, { w: 1.5, h: 0.95, color: ['#18161c', '#22202a'], nu: 8, nv: 3 });
        p.flag.group.position.set(m.top[0], m.top[1] - 0.15, m.top[2]);
        // a pale mark on the flag: two crossed bars and a ring, painted on its middle
        const mark = new T.Mesh(kit.merge([[new T.BoxGeometry(0.62, 0.07, 0.01), new T.Matrix4().makeRotationZ(0.6)], [new T.BoxGeometry(0.62, 0.07, 0.01), new T.Matrix4().makeRotationZ(-0.6)], [new T.TorusGeometry(0.13, 0.035, 4, 10), new T.Matrix4().makeTranslation(0, 0.2, 0)]]), kit.mat('#ece4d4', { side: T.DoubleSide }));
        mark.position.set(0.75, -0.45, 0.02); mark.name = 'flag-mark';
        p.flag.group.add(mark); p.flag.mark = mark;
        p.ws.ship.group.add(p.flag.group);
      }
    }
    if (p.kind === 'tug') return;
    p.ws.ship.group.traverse((o) => {
      if (!o.isMesh || !/^sail-/.test(o.name) || p.darkened.has(o.geometry)) return;
      p.darkened.add(o.geometry);
      for (const k of ['colA', 'colB']) { const a = o.geometry.attributes[k]; if (!a) continue; for (let i = 0; i < a.array.length; i += 3) { a.array[i] *= 0.32; a.array[i + 1] *= 0.28; a.array[i + 2] *= 0.3; } a.needsUpdate = true; }
    });
  }
  const poses = new Map();
  /** S: the foes of type ship this frame (foes.js keeps them: x, z, h, u, act, strikeT, target, hp, dieU, fade). */
  function update(list, t, eye, lamps, L, wx, onFire) {
    poses.clear();
    const ids = new Set(list.map((S) => S.id));
    for (const p of pool) if (p.id && p.kind !== 'tug' && !ids.has(p.id)) free(p);
    const crew = [];
    for (const S of list) {
      const p = shipFor(S.kind, S.id);
      if (!p) continue;
      const ws = p.ws, drawn = !ws.busy() && ws.ship.solution();
      for (const o of [ws.group, ws.wake, ws.smokeMesh]) o.visible = !!drawn;
      const u = S.u ?? 0, w = windAt(S.x, S.z, t), Mt = meet({ h: S.h, u, w: 0 }, w);
      const sail = S.act === 'dying' || S.act === 'dead' ? 0.2 : clamp(0.4 + u / 4, 0, 1);
      const boom = clamp(Mt.beta - 0.34, 0.14, 1.5) * -Mt.side;
      const heel = -Mt.side * 0.12 * sail * clamp(Mt.speed / 9, 0, 1.3);
      ws.set({ x: S.x, z: S.z, h: S.h, u, heel, boom, sail, beta: Mt.beta, rudder: clamp((S.turn ?? 0) * 2, -1, 1), throttle: u > 0.5 ? 0.4 : 0, steaming: u > 0.5 }, t);
      ws.frame(t, lamps, L, wx, eye ? [eye[0], eye[1], eye[2]] : null);
      if (!drawn) continue;
      dress(p);
      p.flag?.update(t, w);
      guns.attach(ws);
      // the guns: they follow the target from the moment it is seen; in the tell they run out and the match glows
      const nGuns = guns.count(ws);
      for (let k = 0; k < nGuns; k++) guns.aim(ws, 'cannon', k, S.act === 'notice' || S.act === 'chase' || S.strikeT != null ? S.target : null);
      if (S.strikePh === 'tell' && Math.random() < 0.3) for (let k = 0; k < nGuns; k++) { const g = guns.info(ws, 'cannon', k); if (g) fx.puff('glow', g.muzzle[0] - g.dir[0] * 1.1, g.muzzle[1] + 0.15, g.muzzle[2] - g.dir[2] * 1.1, { size: 0.2 }); }
      if (S.strikePh === 'blow' && !S.fired) {
        S.fired = true;
        for (let k = 0; k < nGuns; k++) { const g = guns.fire(ws, 'cannon', k, t + k * 0.12); if (g && S.target) onFire?.(S, g, k); }
      }
      if (!S.strikePh) S.fired = false;
      // hurt and sinking: by its health; beaten, down by the stern
      const dying = S.act === 'dying' || S.act === 'dead';
      hurt.look(ws, { hull: dying ? 0.05 : S.hp ?? 1, low: dying ? 1 : 0, list: dying ? 0.25 : (1 - (S.hp ?? 1)) * 0.12, sinkU: dying ? clamp((S.dieU ?? 0) * 1.1, 0, 1) : 0, seed: hrand(S.id) * 1000, t, dt: 1 / 60 });
      if (dying && (S.dieU ?? 0) > 0.98) for (const o of [ws.group, ws.wake, ws.smokeMesh]) o.visible = false;
      // the crew on deck: one at the helm, one or two at the guns or the rail
      const A = ws.anchors;
      if (A && !dying) {
        const helm = ws.helmAt, spots = [[helm[0], helm[1] + 0.4, 'stand']];
        for (const f of (ws.ship.fittings ?? []).filter((x) => x.kind === 'cannon').slice(0, 2)) spots.push([f.stand[0], f.stand[2], S.strikePh ? 'fight' : 'watch']);
        spots.forEach(([lx, lz, act], k) => {
          const y = ws.deck([lx, lz]); if (y == null) return;
          const wp = ws.toWorld([lx, y, lz]);
          crew.push({ key: `ship:${S.id}:${k}`, x: wp[0], y: wp[1], z: wp[2], yaw: S.h + (k ? Math.PI / 2 : 0), speed: 0, act: act === 'fight' ? 'idle' : act, captain: k === 0 && S.kind === 'bergantim', target: S.target });
        });
      }
      poses.set(S.id, { x: S.x, z: S.z, h: S.h, ws, guns: Array.from({ length: nGuns }, (_, k) => guns.info(ws, 'cannon', k)) });
    }
    return crew;
  }

  // ---- the tug ----------------------------------------------------------------------------------------------------------
  let tugAt = null;
  function tug(tow, boat, t, lamps, L, wx) {
    let p = pool.find((q) => q.kind === 'tug');
    if (!tow || tow.phase === 'done') { if (p) free(p); tugAt = null; return null; }
    p = shipFor('tug', 'tug');
    if (!p) return null;
    const ws = p.ws, drawn = !ws.busy() && ws.ship.solution();
    for (const o of [ws.group, ws.wake, ws.smokeMesh]) o.visible = !!drawn;
    const P = tow.tug;
    let u = 0;
    if (tugAt) { const d = Math.hypot(P.x - tugAt.x, P.z - tugAt.z), dt = Math.max(1e-3, t - tugAt.t); u = clamp(d / dt, 0, 12); }
    tugAt = { x: P.x, z: P.z, t };
    ws.set({ x: P.x, z: P.z, h: P.h, u, heel: 0, sail: 0, throttle: tow.phase === 'hooking' ? 0.15 : 1, steaming: true }, t);
    ws.frame(t, lamps, L, wx, null);
    // the hawser: from the tug's stern to the bow of the two's ship, taut while towing, slack while making fast
    if (drawn && boat && tow.phase !== 'coming') {
      const lines = ws.ship.nav?.lines;
      const a = ws.toWorld([0, (lines?.sheerY(lines.zStern) ?? 1) + 0.1, (lines?.zStern ?? 4) - 0.3]);
      const bl = boat.ship.nav?.lines, bw = boat.toWorld([0, (bl?.sheerY(bl.zBow) ?? 1) + 0.05, (bl?.zBow ?? -4) + 0.4]);
      fx.rope('hawser', a, bw, { sag: tow.phase === 'hooking' ? 2.2 : 0.4, r: 0.05 });
    }
    return ws;
  }
  return {
    update, tug,
    /** The pirate ships drawn: Map id → { x, z, h, ws, guns: [{ muzzle, dir } …] }. */
    get poses() { return poses; },
    hulls() { const out = []; for (const p of pool) if (p.id && p.ws.group.visible) { const P = p.ws.placed, d = p.ws.dims, bx = -Math.sin(P.h), bz = -Math.cos(P.h), half = d.beam / 2, l = Math.max(0, d.length / 2 - half); out.push([P.x - bx * l, P.z - bz * l, P.x + bx * l, P.z + bz * l, half]); } return out; },
    objectOf(id) { const p = pool.find((q) => q.id === id && q.ws.group.visible); return p ? p.ws.group : null; },
    lights() { const out = []; for (const p of pool) if (p.id && p.ws.group.visible) out.push({ pos: p.ws.lanternWorld(), power: 6, range: 10, color: '#ff9a50' }); return out; },
    dispose() { for (const p of pool) p.ws.dispose(); },
  };
}
