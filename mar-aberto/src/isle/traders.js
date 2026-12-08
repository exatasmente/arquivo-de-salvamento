// The trading ships of the open routes (trade.js tradersOf / traderAt): each a ship the BUILD builder's createShip
// draws from one of three trading designs, chosen by the trader's id, sailing its lane by the sea's clock so both
// players see it in the same place. Under way its sails are set and trimmed to the wind there, it heels, throws a bow
// wave and leaves a wake; coming in it lowers sail and motors the last stretch if it has an engine, lies alongside the
// pier with its sails down while `at` is set, and before it leaves it springs off the pier and turns to go out. Its
// lantern burns at night, and two of its crew stand on deck (drawn by folk.js with the townspeople).
//
// Near ones are drawn in full (ship.js: cloth sails, wake, spray, smoke), never more than three at once; the rest are
// a cheap hull and sail, a speck on the horizon. All of them are solid to a swimmer (`hulls()`).
//
//   const tr = createTraders(kit, sea, scene, { quality, seed });
//   tr.set(tradersOf(state));                    // when the routes change
//   tr.update(t, clock, eye, lamps, look, wx);   // each frame
import { TRADER } from '../world/trade.js';
import { islands, windAt, mooringOf } from '../world/island.js';
import { meet } from '../world/sail.js';
import { createWorldShip } from './ship.js';
import { parts } from './places.js';
import { hrand } from './townplan.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const strHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** A design from stations stern → bow: [width, levels], cabins [[i, l, width]], parts [[kind, i, l, j]] (the ships' lab's way). */
function build(stations, cabins = [], partsList = []) {
  const cells = {};
  stations.forEach(([w, h], i) => { const j0 = -Math.floor(w / 2); for (let j = j0; j < j0 + w; j++) for (let l = 0; l < h; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [i, l, w, j0 = -Math.floor(w / 2)] of cabins) for (let j = j0; j < j0 + w; j++) cells[`${i},${l},${j}`] = 'c';
  return { cells, parts: partsList.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}
/** The trading ships' designs (from tools/build-lab-ship.js: the broad trader, the schooner with an engine, the ketch). */
export const TRADER_DESIGNS = [
  { name: 'cargueiro', d: () => build([[3, 3], [4, 3], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [[1, 3, 2]], [['helm', 1, 3, 0], ['mast', 6, 1], ['engine', 3, 0], ['davit', 3, 1, 1]]) },
  { name: 'escuna', d: () => build([[2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [[3, 2, 1, 0], [4, 2, 1, 0]], [['helm', 1, 1], ['mast', 8, 1], ['mast', 5, 1], ['engine', 3, 0], ['davit', 0, 1]]) },
  { name: 'queche', d: () => build([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [[3, 1, 2], [4, 1, 2]], [['helm', 1, 0], ['mast', 6, 0], ['mast', 2, 0], ['engine', 3, 0], ['davit', 0, 0]]) },
];
/** Which design a trader sails: by its id, the same for both. */
export const designOf = (trader) => strHash(String(trader.id)) % TRADER_DESIGNS.length;
const DIMS = [{ length: 21, beam: 7.4, engine: true }, { length: 23, beam: 5.6, engine: true }, { length: 18, beam: 3.6, engine: true }];

/**
 * Where a trader is and what it does at the clock, smoothed for drawing: { x, z, h, at, u, sail, steaming, throttle,
 * phase ('sail' | 'in' | 'at' | 'off' | 'out'), along }. A pure function of the trader and the clock (as traderAt).
 */
export function traderPose(tr, t) {
  const { lane, length } = tr, leg = length / TRADER.speed, round = 2 * (leg + TRADER.stay);
  let u = ((t / round + tr.offset) % 1 + 1) % 1 * round, back = false;
  if (u >= leg + TRADER.stay) { u -= leg + TRADER.stay; back = true; }
  const pts = back ? lane.slice().reverse() : lane, end = back ? tr.a : tr.b, from = back ? tr.b : tr.a;
  const at = (s) => {
    s = clamp(s, 0, length);
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      if (s <= l || i + 2 === pts.length) { const k = l ? clamp(s / l, 0, 1) : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k]; }
      s -= l;
    }
    return pts[pts.length - 1];
  };
  const dims = DIMS[designOf(tr)];
  // lying alongside: at the mooring, bow in; springing off and turning before it sails
  const berth = (id, bowIn) => { const m = mooringOf(islands()[id]); return { x: m.x, z: m.z, h: bowIn ? wrap(m.h + Math.PI) : m.h }; };
  const offOf = (b, id, k) => { const isl = islands()[id], p = isl.dock, out = 10 + dims.beam; return { x: b.x - p.s * out * k, z: b.z + p.c * out * k }; };
  if (u >= leg) {
    const tau = u - leg, b = berth(end, true);
    const go = sm(TRADER.stay * 0.62, TRADER.stay * 0.8, tau), turn = sm(TRADER.stay * 0.75, TRADER.stay, tau);
    const o = offOf(b, end, go);
    return { x: o.x, z: o.z, h: wrap(b.h + Math.PI * turn), at: end, u: go > 0 && go < 1 ? 0.8 : 0, sail: 0, steaming: dims.engine && go > 0, throttle: dims.engine && go > 0 ? 0.35 : 0, phase: go > 0 ? 'off' : 'at', along: length };
  }
  const s = u * TRADER.speed, left = length - s;
  // the middle of the lane: a smoothed path through the corners, the heading along it
  const smooth = (q) => { let x = 0, z = 0; for (const d of [-14, -7, 0, 7, 14]) { const p = at(q + d); x += p[0]; z += p[1]; } return [x / 5, z / 5]; };
  let [x, z] = smooth(s);
  const ahead = smooth(s + 6), behind = smooth(s - 6);
  let h = Math.atan2(-(ahead[0] - behind[0]), -(ahead[1] - behind[1]));
  let phase = 'sail';
  // the last stretch: into the berth alongside; the first: from where it turned, off the pier, out along the lane
  const IN = 60, OUT = 50;
  if (left < IN) {
    const b = berth(end, true), k = sm(IN, 0, left);
    x += (b.x - x) * k; z += (b.z - z) * k; h += wrap(b.h - h) * sm(IN * 0.6, 0, left);
    phase = 'in';
  } else if (s < OUT) {
    const b = berth(from, true), o = offOf(b, from, 1), k = sm(OUT, 0, s);
    x += (o.x - x) * k; z += (o.z - z) * k; h += wrap(wrap(b.h + Math.PI) - h) * k;
    phase = 'out';
  }
  const near = Math.min(s, left);
  const sail = sm(15, 70, near);
  const steaming = dims.engine && near < 90;
  return { x, z, h: wrap(h), at: null, u: TRADER.speed * (phase === 'in' ? sm(0, 30, left) * 0.8 + 0.2 : 1), sail, steaming, throttle: steaming ? 0.55 * (1 - sail) + 0.1 : 0, phase, along: s };
}

export function createTraders(kit, sea, scene, { quality = 'alta', seed = 0, folkLook = null } = {}) {
  const T = kit.T;
  const phone = quality === 'celular';
  const FULL = phone ? 2 : 3, NEAR = phone ? 280 : 420, FAR = 1900;
  let list = [];
  const pool = [];      // the ships drawn in full: { ship, design, id }
  const cheap = new Map();   // trader id → the speck
  const group = new T.Group(); group.name = 'traders';
  scene.add(group);
  // the speck: a hull and a sail, one mesh for each design, shared
  // Its freeboard and masts follow the ship as drawn: an estimate until a ship of that design has been drawn in full
  // near the eye, then that ship's own deck, draft and mast height (so a taller hull from the yard's rules shows far
  // off too).
  function speckOf(di, seen = null) {
    const D = DIMS[di], B = parts(kit), L = seen?.length ?? D.length, W = seen?.beam ?? D.beam;
    const deck = seen?.deck ?? 1.2, low = -Math.min(1.2, (seen?.draft ?? 1.6) * 0.5), hh = deck - low;
    B.add(new T.CylinderGeometry(W / 2, W / 2.6, L, 8, 1).rotateX(Math.PI / 2).scale(1, hh / W, 1), B.m4(0, low + hh / 2, 0), ['#2f5a4a', '#3a6a58']);
    B.box(W * 0.9, 0.2, L * 0.9, 0, deck, 0, ['#a8765a', '#c89a72']);
    const k = seen?.mastTop > deck + 2 ? (seen.mastTop - deck) / 13 : 1;
    const masts = di === 2 ? [[-L * 0.15, 11 * k], [L * 0.25, 8 * k]] : di === 1 ? [[-L * 0.2, 15 * k], [L * 0.1, 14 * k]] : [[-L * 0.05, 13 * k]];
    for (const [mz, mh] of masts) {
      B.cyl(0.12, 0.16, mh, 5, 0, deck, mz, ['#8a6252', '#a87a5e']);
      B.add(new T.BufferGeometry().setFromPoints([new T.Vector3(0, deck + 0.8, mz - 0.2), new T.Vector3(0, deck + mh, mz - 0.1), new T.Vector3(0, deck + 1, mz + L * 0.28)]), B.m4(0.05, 0, 0), ['#f6e6d0', '#fffaf2']);
    }
    return B.geometry();
  }
  const specks = TRADER_DESIGNS.map((_, di) => speckOf(di));
  const speckSeen = TRADER_DESIGNS.map(() => null);
  /** A ship of design di was drawn: its speck takes that ship's own heights (once per change of them). */
  function seenDrawn(di, ship) {
    const d = ship.dims, key = `${d.length.toFixed(1)},${d.deck.toFixed(2)},${d.draft.toFixed(2)},${d.mastTop.toFixed(1)}`;
    if (speckSeen[di] === key) return;
    speckSeen[di] = key;
    const old = specks[di]; specks[di] = speckOf(di, d);
    for (const [id, m] of cheap) if (m.geometry === old) m.geometry = specks[di];
    old.dispose();
  }
  const speckMat = kit.make({ dual: true, side: T.DoubleSide });
  const tmpV = new T.Vector3();

  function set(next = []) {
    list = next.map((tr) => ({ ...tr }));
    const ids = new Set(list.map((tr) => tr.id));
    for (const [id, m] of cheap) if (!ids.has(id)) { group.remove(m); cheap.delete(id); }
    for (const p of pool) if (p.id && !ids.has(p.id)) { p.id = null; p.ship.group.visible = false; p.ship.wake.visible = false; }
    for (const tr of list) if (!cheap.has(tr.id)) {
      const m = new T.Mesh(specks[designOf(tr)], speckMat); m.name = `trader-${tr.id}`; m.rotation.order = 'YXZ';
      group.add(m); cheap.set(tr.id, m);
    }
  }

  /** A ship of the pool for design `di`: a free one of that design, else a new one while there is room, else null. */
  function shipFor(di) {
    let p = pool.find((q) => !q.id && q.design === di);
    if (!p && pool.length < FULL) {
      const ship = createWorldShip(kit, sea, { quality, seed: seed ^ (0x7ade + di), design: TRADER_DESIGNS[di].d(), interior: 0, sync: false, name: 'trader' });
      scene.add(ship.group, ship.wake, ship.sprayMesh, ship.smokeMesh);
      p = { ship, design: di, id: null };
      pool.push(p);
    }
    if (!p) p = pool.find((q) => !q.id);
    if (p && p.design !== di) { p.ship.setDesign(TRADER_DESIGNS[di].d(), { now: false }); p.design = di; }
    return p ?? null;
  }

  const poses = new Map();
  /** Each frame: every trader placed by the clock; the nearest few in full. */
  function update(t, clock, eye, lamps, L, wx) {
    poses.clear();
    const order = [];
    for (const tr of list) {
      const P = traderPose(tr, clock);
      P.d = Math.hypot(P.x - eye[0], P.z - eye[2]);
      poses.set(tr.id, P);
      order.push(tr);
    }
    order.sort((a, b) => poses.get(a.id).d - poses.get(b.id).d);
    const full = new Set(order.filter((tr) => poses.get(tr.id).d < NEAR).slice(0, FULL).map((tr) => tr.id));
    // free the ships whose trader went far
    for (const p of pool) if (p.id && !full.has(p.id)) { p.id = null; p.ship.group.visible = false; p.ship.wake.visible = false; p.ship.smokeMesh.visible = false; }
    for (const tr of order) {
      const P = poses.get(tr.id), m = cheap.get(tr.id);
      let p = pool.find((q) => q.id === tr.id);
      if (full.has(tr.id) && !p) { p = shipFor(designOf(tr)); if (p) p.id = tr.id; }
      const drawn = p && !p.ship.busy() && p.ship.ship.solution();
      if (drawn && p.design === designOf(tr)) seenDrawn(p.design, p.ship);
      if (p) {
        // the wind there: the sail trimmed to it, the heel by the felt wind's push across the hull
        const w = windAt(P.x, P.z, clock), Mt = meet({ h: P.h, u: P.u, w: 0 }, w);
        const boom = clamp(Mt.beta - 0.34, 0.14, 1.5) * -Mt.side;
        const push = P.sail * clamp(Mt.speed / 9, 0, 1.3) * Math.sin(Math.min(Mt.beta, Math.PI - 0.2));
        const heel = -Mt.side * 0.16 * push;
        p.ship.group.visible = !!drawn; p.ship.wake.visible = !!drawn; p.ship.smokeMesh.visible = !!drawn;
        p.ship.set({ x: P.x, z: P.z, h: P.h, u: P.u, heel, boom, sail: P.sail, beta: Mt.beta, rudder: 0, throttle: P.throttle, steaming: P.steaming }, t);
        p.ship.frame(t, lamps, L, wx, null);
        P.ship = p.ship;
      }
      m.visible = !drawn && P.d < FAR;
      if (m.visible) {
        m.position.set(P.x, sea.height(P.x, P.z, t) - 0.1, P.z);
        m.rotation.set(0, P.h, P.at ? 0 : -0.06 * P.sail);
      }
    }
  }

  /** The crews on deck: two each on the ships drawn in full, as folk.js people ({ key, x, y, z, yaw, act, … }). */
  function crew(t) {
    const out = [];
    for (const p of pool) {
      if (!p.id || !p.ship.group.visible) continue;
      const P = poses.get(p.id), S = p.ship, A = S.anchors;
      if (!A) continue;
      const helm = S.helmAt, mast = A.masts?.[0]?.at ?? [0, 0, 0];
      const spots = [[helm[0], helm[1] + 0.6, P.at ? 'stand' : 'stand'], [mast[0] + 0.9, mast[2] + 1.6, P.at || P.phase === 'in' ? 'haul' : 'watch']];
      spots.forEach(([lx, lz, act], k) => {
        const y = S.deck([lx, lz]);
        if (y == null) return;
        const w = S.toWorld([lx, y, lz]);
        const r = (n) => hrand(strHash(p.id), k, n);
        out.push({ key: `crew:${p.id}:${k}`, x: w[0], y: w[1], z: w[2], yaw: P.h + (k ? Math.PI / 2 : 0), moving: false, act, height: 1.62 + r(1) * 0.2, girth: 0.95 + r(2) * 0.2, body: r(3) < 0.6 ? 0 : 1, coat: r(4), legs: r(5), skin: r(6), hair: r(7), hat: r(8) * 0.5 });
      });
    }
    return out;
  }

  return {
    group, set, update, crew,
    /** What trader `id` is drawn as now: its ship in full when near, else its far speck; null when unknown. */
    objectOf(id) { const p = pool.find((q) => q.id === id && q.ship.group.visible); return p ? p.ship.group : cheap.get(id) ?? null; },
    /** Where each trader is now: { id → { x, z, h, at, phase, d } } (after update). */
    get poses() { return poses; },
    /** True when a trader lies at island `id`'s pier at the clock (pure). */
    atPier: (id, clock) => list.some((tr) => traderPose(tr, clock).at === id),
    /** The traders' hulls as the walker's capsules [x0, z0, x1, z1, half] (all of them, drawn or not). */
    hulls() {
      const out = [];
      for (const tr of list) {
        const P = poses.get(tr.id); if (!P) continue;
        const D = DIMS[designOf(tr)], bx = -Math.sin(P.h), bz = -Math.cos(P.h), half = D.beam / 2, l = Math.max(0, D.length / 2 - half);
        out.push([P.x - bx * l, P.z - bz * l, P.x + bx * l, P.z + bz * l, half]);
      }
      return out;
    },
    /** The lanterns of the ships in full, for the world's lamps. */
    lights() { const out = []; for (const p of pool) if (p.id && p.ship.group.visible) out.push({ pos: p.ship.lanternWorld(), power: 8, range: 12, color: '#ffc070' }); return out; },
    get full() { return pool.filter((p) => p.id && p.ship.group.visible).length; },
    dispose() { for (const p of pool) p.ship.dispose(); for (const g of specks) g.dispose(); },
  };
}
