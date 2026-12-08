// A shipyard as a works, at the size of the ships it builds (the longest ready plan is about 42 m with its bowsprit,
// 7.5 m in the beam): the one the two build (a `yard` station), the home island's, and a port's own (trade.js
// portYard). Drawn in the station's frame, its -z down the slip into the water, x across it (rules.js berthOf: a
// hauled ship stands SLIP metres out; launchOf: it floats LAUNCH metres out, further for a long one).
//
//   the slip      two rails on sleepers from 8 m behind the yard's mark out to 44 m, where the water is deep, the
//                 launching ways beside them, the sled parked at the head
//   the staging   a scaffold either side of the keel over the dry part of the slip, two decks of planks, a ladder
//   the shed      beside the slip, open to it, 7 m to the eaves, a mould loft over its landward half (a drawing table
//                 with a hull's lines spread on it, the moulds on the wall), a sawpit, a smith's corner at its back
//   the rest      sheer legs 12 m high over the slip's head, logs and sawn timber stacked, a tar pot on its fire
//
// The plans table and the winch of the yard (ui/yardobj.js) stand 3.4 m either side of the mark: kept clear.
// Trees that stand where the shed or the logs would go (the guard fixes the home island's) move them, not the tree.
//
//   const w = yardWorks(kit, st, y0, { avoid: [[wx, wz, r]…], winch });
//   // → { mesh, circles: [[lx, lz, r]…] in the frame, glowAt, power }
//   yardSteps(…) the same a piece at a time (a generator), for a town that builds over several frames
import { terrainY } from '../world/island.js';
import { stream } from './places.js';

const C = {
  wood: ['#a8765a', '#c89a72'], woodL: ['#d8b48a', '#e8c49a'], woodD: ['#6e4a3a', '#8a6252'], woodW: ['#8e7a66', '#a8927c'],
  iron: ['#3a3846', '#4a4c66'], rope: ['#e8cc84', '#f4d898'], stone: ['#b9a7c9', '#a8b8ff'], stoneD: ['#9a8aaa', '#8a9ae0'],
  roof: ['#9a5a44', '#b06a50'], roofD: ['#7a4434', '#8e5240'], soot: ['#3a3038', '#4a4250'], tar: ['#2a2420', '#3a322c'],
  paper: ['#f4ecd8', '#ffffff'], bark: ['#7a5a44', '#946a50'],
};
/** The slip runs from HEAD metres behind the mark out to RUN in front; the staging stands STAGE across. */
export const YARD = { HEAD: 8, RUN: 44, GAUGE: 1.1, STAGE: 5.2, EAVES: 7 };
/** Where the shed may stand, in order: [x0, x1, a0, a1] across and along (along = down the slip). */
const SHEDS = [[-13, -5.6, -5, 5], [-11.6, -5.6, -9.6, -3.4], [-12.4, -6.2, -15, -9.4], [-19, -12.6, -11.6, -4.6], [5.8, 11.6, -15, -9.6]];
/** Where the logs may lie: [across, along] of the pile's middle. */
const LOGS = [[7, -10], [-3.6, -13.4], [3.6, -13.4], [-9, -12.5], [7, -15]];

export function yardWorks(kit, st, y0, opts = {}) {
  const job = yardSteps(kit, st, y0, opts);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}
/** yardWorks a piece at a time (the slip, the staging, the shed, the rest), yielding between them. */
export function* yardSteps(kit, st, y0, { avoid = [], winch = false } = {}) {
  const B = stream(kit);
  const T = kit.T, yaw = st.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
  // the frame: lx across, `along` down the slip (the frame's -z)
  const wx = (lx, along) => st.x + lx * c - along * s, wz = (lx, along) => st.z - lx * s - along * c;
  const ground = (lx, along) => terrainY(wx(lx, along), wz(lx, along)) - y0;
  const near = avoid.map(([x, z, r]) => { const dx = x - st.x, dz = z - st.z; return [dx * c - dz * s, -(dx * s + dz * c), r]; });
  const clearOf = (x0, x1, a0, a1, pad) => near.every(([lx, a, r]) => Math.max(x0 - lx, lx - x1, 0) ** 2 + Math.max(a0 - a, a - a1, 0) ** 2 > (r + pad) ** 2);
  const P = (lx, y, along) => new T.Vector3(lx, y, -along);
  const up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1);
  const rod = (a, b, r, col, n = 6) => { const l = a.distanceTo(b); if (l < 1e-3) return; q.setFromUnitVectors(up, b.clone().sub(a).normalize()); B.add(new T.CylinderGeometry(r * 0.9, r, l, n), new T.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, one), col); };
  const beam = (a, b, w, h, col) => { const l = a.distanceTo(b); const m = new T.Matrix4().lookAt(a, b, up).setPosition(a.clone().add(b).multiplyScalar(0.5)); B.add(new T.BoxGeometry(w, h, l + 0.02), m, col); };
  // a round lying down with its middle at (lx, y, along), its length across (ry = 0) or turned by ry
  const lay = (r, len, seg, lx, y, along, col, ry = 0) => B.add(new T.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), B.m4(lx, y, -along, ry), col);
  // the many small timbers are plain boxes (a chamfer on each would cost a frame); the big ones keep theirs
  const box = (w, h, d, x, y, z, col, ry = 0) => (Math.min(w, h, d) >= 0.3 ? B.box(w, h, d, x, y, z, col, ry) : B.add(new T.BoxGeometry(w, h, d), B.m4(x, y + h / 2, z, ry), col));
  const circles = [];
  const { HEAD, RUN, GAUGE, STAGE, EAVES } = YARD;

  // ---- the slip: sleepers, rails, the launching ways, the sled ----------------------------------------------------
  for (let a = -HEAD + 0.4; a < RUN; a += 1.25) {
    const y = Math.min(ground(-GAUGE - 0.6, a), ground(0, a), ground(GAUGE + 0.6, a));
    box(GAUGE * 2 + 1.0, 0.16, 0.26, 0, y - 0.05, -a, C.woodD);
  }
  for (const sd of [-1, 1]) {
    for (let a = -HEAD + 0.4; a < RUN - 2.5; a += 2.5) {
      const ya = Math.min(ground(sd * GAUGE, a), ground(0, a)), yb = Math.min(ground(sd * GAUGE, a + 2.5), ground(0, a + 2.5));
      beam(P(sd * GAUGE, ya + 0.15, a), P(sd * GAUGE, yb + 0.15, a + 2.5), 0.12, 0.1, C.iron);
    }
    for (let a = -HEAD + 1; a < 30; a += 3) beam(P(sd * 2.6, ground(sd * 2.6, a) + 0.12, a), P(sd * 2.6, ground(sd * 2.6, a + 3) + 0.12, a + 3), 0.34, 0.24, C.tar);
  }
  {
    const a = -HEAD + 1.6, y = ground(0, a) + 0.22;
    for (const sd of [-1, 1]) box(0.3, 0.3, 2.6, sd * 1.4, y, -a, C.wood);
    for (const da of [-1, 0, 1]) box(3.2, 0.22, 0.32, 0, y + 0.3, -(a + da * 0.95), C.woodL);
    box(0.5, 0.5, 0.6, 0, y + 0.52, -a, C.woodD);
    circles.push([0, -a, 1.5]);
  }
  // a winch of its own at the slip's head where no yard book stands beside it (a port's yard)
  if (winch) {
    const a = -HEAD - 1.2, g = ground(0, a);
    for (const sd of [-1, 1]) box(0.16, 1.1, 1.0, sd * 0.85, g, -a, C.wood);
    box(1.86, 0.14, 1.0, 0, g, -a, C.woodD);
    lay(0.3, 1.5, 12, 0, g + 0.82, a, C.woodL);
    lay(0.31, 1.2, 12, 0, g + 0.82, a, C.rope);
    for (const sd of [-1, 1]) box(0.05, 0.55, 0.06, sd * 1.02, g + 0.55, -a, C.iron);
    rod(P(0, g + 0.82, a + 0.3), P(0, ground(0, 3) + 0.4, 3), 0.025, C.rope, 4);
    circles.push([0, -a, 1.1]);
  }

  yield;
  // ---- the staging either side of the keel, over the dry part of the slip -----------------------------------------
  const deck = [2.1, 4.3], legs = [];
  for (let a = -4.5; a <= 9.6; a += 2.35) legs.push(a);
  for (const sd of [-1, 1]) {
    const x = sd * STAGE, x2 = sd * (STAGE + 0.9), xm = (x + x2) / 2;
    for (const a of legs) {
      for (const lx of [x, x2]) { const g = ground(lx, a); box(0.12, deck[1] + 1.1 - g, 0.12, lx, g, -a, C.woodW); }
      circles.push([xm, -a, 0.55]);
      for (const h of deck) box(1.05, 0.1, 0.1, xm, h - 0.1, -a, C.woodW);
    }
    for (let i = 0; i + 1 < legs.length; i++) {
      const a0 = legs[i], a1 = legs[i + 1];
      for (const h of deck) { box(0.95, 0.06, a1 - a0 + 0.1, xm, h, -(a0 + a1) / 2, i % 2 ? C.woodL : C.wood); box(0.05, 0.05, a1 - a0, x2, h + 1.0, -(a0 + a1) / 2, C.woodW); }
      rod(P(x2, ground(x2, a0) + 0.2, a0), P(x2, deck[0] - 0.1, a1), 0.04, C.woodW, 4);
    }
    const a = legs[0] - 0.35, g = ground(x, a);
    for (const o of [-0.22, 0.22]) box(0.06, deck[1] + 0.9 - g, 0.06, x, g, -(a + o), C.wood);
    for (let h = g + 0.3; h < deck[1] + 0.5; h += 0.3) box(0.06, 0.04, 0.5, x, h, -a, C.wood);
  }

  yield;
  // ---- the shed beside the slip: open to it, a mould loft, the sawpit, the smith's corner --------------------------
  const [x0, x1, a0, a1] = SHEDS.find((r) => clearOf(...r, 1.2)) ?? SHEDS[SHEDS.length - 1];
  const W = x1 - x0, D = a1 - a0, mx = (x0 + x1) / 2, ma = (a0 + a1) / 2, open = Math.abs(x1) < Math.abs(x0) ? x1 : x0, back = open === x1 ? x0 : x1;
  const floor = Math.max(ground(mx, ma), ground(x0, a0), ground(x1, a0), ground(x0, a1), ground(x1, a1)) - 0.2;
  const RIDGE = floor + EAVES + 2.4, TOP = floor + EAVES;
  {
    const steps = Math.max(2, Math.round(D / 2.6));
    for (let k = 0; k <= steps; k++) for (const lx of [x0, x1]) { const a = a0 + (D * k) / steps, g = ground(lx, a); box(0.24, TOP - g, 0.24, lx, g, -a, C.wood); circles.push([lx, -a, 0.22]); }
    for (const lx of [x0, x1]) box(0.26, 0.26, D + 0.3, lx, TOP, -ma, C.woodD);
    for (let k = 0; k <= steps; k++) { const a = a0 + (D * k) / steps; box(W + 0.3, 0.2, 0.2, mx, TOP - 0.1, -a, C.woodD); rod(P(mx, TOP + 0.1, a), P(mx, RIDGE - 0.2, a), 0.08, C.woodD, 4); }
    const pitch = Math.atan2(RIDGE - TOP, W / 2), slope = Math.hypot(RIDGE - TOP, W / 2) + 0.7;
    for (const sd of [-1, 1]) {
      B.add(B.bevelBox(slope, 0.12, D + 1.2, 0.04), B.m4(mx + sd * (W / 4 + 0.15), (TOP + RIDGE) / 2 + 0.12, -ma, 0, 0, sd * -pitch), C.roof);
      for (let k = 1; k < 5; k++) { const f = k / 5; B.add(new T.BoxGeometry(0.08, 0.06, D + 1.2), B.m4(mx + sd * (W / 2 + 0.3) * (1 - f), TOP + 0.26 + (RIDGE - TOP) * f, -ma, 0, 0, sd * -pitch), C.roofD); }
    }
    box(0.3, 0.3, D + 1.3, mx, RIDGE - 0.05, -ma, C.roofD);
    // boarded on the back and the landward end; the slip's side and the seaward end open
    for (let a = a0; a < a1 - 0.01; a += 0.5) { const g = Math.min(ground(back, a), ground(back, a + 0.5)); box(0.06, TOP - g - 0.2, 0.48, back + Math.sign(back - open) * 0.12, g, -(a + 0.25), Math.round(a * 2) % 2 ? C.woodW : C.wood); }
    for (let lx = x0; lx < x1 - 0.01; lx += 0.5) { const g = ground(lx + 0.25, a0); box(0.48, TOP - g - 0.2, 0.06, lx + 0.25, g, -(a0 - 0.12), Math.round(lx * 2) % 2 ? C.woodW : C.wood); }
    // the gable over the landward end
    { const sh = new T.Shape(); sh.moveTo(-W / 2 - 0.1, 0); sh.lineTo(W / 2 + 0.1, 0); sh.lineTo(0, RIDGE - TOP); sh.lineTo(-W / 2 - 0.1, 0); B.add(new T.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), B.m4(mx, TOP, -(a0 - 0.1)), C.woodW); }
  }
  yield;
  // the mould loft over the landward half: a floor, a rail, a ladder up; the drawing table with a hull's lines on it
  const LOFT = floor + 3.6;
  {
    const la1 = ma - 0.5;
    box(W - 0.2, 0.14, la1 - a0, mx, LOFT - 0.14, -(a0 + la1) / 2, C.woodL);
    for (const lx of [x0 + 0.1, x1 - 0.1]) box(0.18, 0.22, la1 - a0, lx, LOFT - 0.36, -(a0 + la1) / 2, C.woodD);
    box(W - 0.4, 0.05, 0.05, mx, LOFT + 0.95, -la1, C.woodD);
    for (let lx = x0 + 0.5; lx < x1; lx += 1.2) box(0.05, 0.95, 0.05, lx, LOFT, -la1, C.woodD);
    const lx = back + Math.sign(open - back) * 1.1, g = ground(lx, la1 + 1.6);
    for (const o of [-0.3, 0.3]) beam(P(lx + o, g, la1 + 1.7), P(lx + o, LOFT + 0.9, la1 - 0.1), 0.07, 0.12, C.wood);
    for (let k = 1; k < 12; k++) { const f = k / 12; box(0.6, 0.04, 0.18, lx, g + (LOFT - g) * f, -(la1 + 1.7 - 1.8 * f), C.woodL); }
    circles.push([lx, -(la1 + 1.4), 0.5]);
    const tx = mx, ta = (a0 + la1) / 2;
    for (const o of [-0.8, 0.8]) box(0.08, 0.86, 0.9, tx + o, LOFT, -ta, C.woodD);
    box(2.2, 0.06, 1.2, tx, LOFT + 0.86, -ta, C.woodL);
    box(1.6, 0.01, 0.9, tx, LOFT + 0.92, -ta, C.paper);
    for (let k = 0; k < 5; k++) box(1.3 - Math.abs(k - 2) * 0.25, 0.012, 0.02, tx, LOFT + 0.93, -(ta - 0.32 + k * 0.16), C.woodD);
    for (let k = 0; k < 4; k++) B.add(new T.TorusGeometry(0.6 + k * 0.15, 0.03, 3, 14, Math.PI * 0.6), B.m4(back + Math.sign(open - back) * 0.1, LOFT + 1.4, -(a0 + 0.7 + k * 0.8), Math.PI / 2, 0, 0.6), C.woodL);
  }
  // the sawpit on the seaward half: a pit edged with timber, a log on trestles over it, the long saw standing in it
  {
    const lx = mx, a = ma + D / 4, g = ground(lx, a);
    box(1.1, 0.12, 3.4, lx, g - 0.02, -a, C.soot);
    for (const o of [-0.62, 0.62]) box(0.18, 0.2, 3.6, lx + o, g, -a, C.woodD);
    for (const o of [-1.2, 1.2]) { box(1.6, 0.12, 0.16, lx, g + 0.7, -(a + o), C.wood); for (const k of [-0.6, 0.6]) box(0.1, 0.7, 0.1, lx + k, g, -(a + o), C.wood); }
    lay(0.32, 4.2, 9, lx, g + 1.12, a, C.bark, Math.PI / 2);
    box(0.02, 1.8, 0.14, lx + 0.1, g + 0.2, -(a + 0.4), C.iron);
    circles.push([lx, -a, 1.1], [lx, -(a - 1.8), 0.4], [lx, -(a + 1.8), 0.4]);
  }
  // the smith's corner at the back: a hearth, its hood and flue through the roof, an anvil on a stump
  let glowAt;
  {
    const lx = back + Math.sign(open - back) * 1.0, a = Math.min(a1 - 1.2, ma + 0.6), g = ground(lx, a);
    box(1.1, 0.8, 0.9, lx, g, -a, C.stone);
    B.cyl(0.26, 0.22, 0.08, 9, lx, g + 0.8, -a, C.soot);
    B.add(new T.CylinderGeometry(0.2, 0.55, 0.5, 4, 1, true).rotateY(Math.PI / 4), B.m4(lx, g + 1.65, -a), C.soot);
    B.cyl(0.14, 0.16, RIDGE + 0.6 - g - 1.9, 8, lx, g + 1.9, -a, C.stoneD);
    const ax = lx + Math.sign(open - back) * 1.3;
    B.cyl(0.22, 0.25, 0.5, 9, ax, g, -(a + 0.7), C.woodD); box(0.4, 0.14, 0.18, ax, g + 0.5, -(a + 0.7), C.iron);
    circles.push([lx, -a, 0.7], [ax, -(a + 0.7), 0.3]);
    glowAt = [lx, g + 1.0, -a];
  }
  yield;
  // logs piled where nothing grows; sawn planks stacked in the shed's mouth
  {
    const [lx0, a0l] = LOGS.find(([lx, a]) => clearOf(lx - 1.4, lx + 1.4, a - 2.4, a + 2.4, 0.6) && !(lx > x0 - 1.5 && lx < x1 + 1.5 && a > a0 - 2.5 && a < a1 + 2.5)) ?? LOGS[0];
    const g = Math.min(ground(lx0, a0l - 2), ground(lx0, a0l + 2), ground(lx0 - 1, a0l), ground(lx0 + 1, a0l));
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) lay(0.28, 4.6, 8, lx0 - 0.93 + j * 0.62 + i * 0.31, g + 0.28 + i * 0.5, a0l, j % 2 ? C.bark : C.wood, Math.PI / 2);
    circles.push([lx0, -(a0l - 1.4), 1.4], [lx0, -(a0l + 1.4), 1.4]);
    const lx = open + Math.sign(back - open) * 1.0, a = a1 - 1.6, gp = ground(lx, a);
    for (const o of [-1.1, 0, 1.1]) box(1.0, 0.12, 0.12, lx, gp, -(a + o), C.woodD);
    for (let k = 0; k < 7; k++) box(0.9, 0.06, 2.8, lx + (k % 2) * 0.03, gp + 0.12 + k * 0.07, -a, k % 2 ? C.woodL : C.wood);
    circles.push([lx, -a, 0.9], [lx, -(a - 1.0), 0.6], [lx, -(a + 1.0), 0.6]);
  }
  // the tar pot on its little fire by the slip, for caulking
  {
    const lx = -3.6, a = 5.6, g = ground(lx, a);
    for (let k = 0; k < 3; k++) { const t = k * 2.094; rod(P(lx + Math.cos(t) * 0.35, g, a + Math.sin(t) * 0.35), P(lx, g + 1.0, a), 0.03, C.iron, 4); }
    B.cyl(0.24, 0.2, 0.36, 9, lx, g + 0.32, -a, C.tar);
    B.cyl(0.25, 0.25, 0.03, 9, lx, g + 0.66, -a, C.iron);
    for (let k = 0; k < 4; k++) lay(0.04, 0.5, 5, lx, g + 0.05, a, C.woodD, k * 0.8);
    circles.push([lx, -a, 0.45]);
  }
  // ---- sheer legs over the slip's head, twelve metres high, with the tackle hanging ---------------------------------
  {
    const head = P(0, 12, 3.5);
    for (const lx of [-4.3, 4.3]) { const a = -3.2, g = ground(lx, a); rod(P(lx, g, a), head, 0.17, C.wood, 7); box(0.7, 0.3, 0.7, lx, g - 0.1, -a, C.stoneD); circles.push([lx, -a, 0.4]); }
    const sa = -HEAD - 3.4, stake = P(0, ground(0, sa) + 0.4, sa);
    rod(stake, head, 0.025, C.rope, 3); box(0.16, 0.6, 0.16, 0, stake.y - 0.4, -sa, C.woodD);
    B.cyl(0.025, 0.025, 4.2, 4, 0, 12 - 4.2, -3.5, C.rope);
    box(0.22, 0.36, 0.16, 0, 12 - 4.56, -3.5, C.iron);
    B.add(new T.TorusGeometry(0.16, 0.04, 4, 8), B.m4(0, 12 - 4.75, -3.5), C.iron);
  }
  const mesh = B.mesh('yard', { flat: true });
  return { mesh, circles, glowAt, power: 8, shed: { x0, x1, a0, a1 } };
}
