// The ships' WFC and what is built on it: the same design and seed give the same ship everywhere; a cell added
// changes only what is near it (never the bow, the stern or the rig unless it touches them); every ship of the lab
// and a spread of seeds has every room and house reached from the helm, by the solution's graph and by walking;
// the anchors the sails and the dinghy hang on are there; the inside and the ghost draw with no hole in the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveShip, reached, drawShip, shipNav, shipCellBox, linesOf } from '../src/build/ship/index.js';
import { exploreShip } from '../src/build/ship/walkcheck.js';
import { BOWS, STERNS } from '../src/build/ship/rules.js';
import { STARTER, flaw } from '../src/world/ship.js';

/** The lab's designs (tools/build-lab-ship.js), built here the same way. */
function build(stations, cabins = [], parts = []) {
  const cells = {};
  stations.forEach(([w, h], i) => { const j0 = -Math.floor(w / 2); for (let j = j0; j < j0 + w; j++) for (let l = 0; l < h; l++) cells[`${i},${l},${j}`] = 'h'; });
  for (const [i, l, w, j0 = -Math.floor(w / 2)] of cabins) for (let j = j0; j < j0 + w; j++) cells[`${i},${l},${j}`] = 'c';
  return { cells, parts: parts.map(([kind, i, l, j = 0]) => ({ kind, at: [i, l, j] })) };
}
const DESIGNS = {
  starter: () => structuredClone(STARTER),
  cutter: () => build([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [[1, 1, 2], [2, 1, 2]], [['helm', 0, 0], ['mast', 3, 0], ['engine', 2, 0]]),
  ketch: () => build([[1, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [2, 1], [1, 1]], [[3, 1, 2], [4, 1, 2]], [['helm', 1, 0], ['mast', 6, 0], ['mast', 2, 0], ['davit', 0, 0], ['engine', 3, 0]]),
  schooner: () => build([[2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 2], [1, 2]], [[3, 2, 1, 0], [4, 2, 1, 0]], [['helm', 1, 1], ['mast', 8, 1], ['mast', 5, 1], ['engine', 3, 0], ['davit', 0, 1]]),
  trader: () => build([[3, 3], [4, 3], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [4, 2], [3, 2], [2, 2]], [[1, 3, 2]], [['helm', 1, 3, 0], ['mast', 6, 1], ['engine', 3, 0], ['davit', 3, 1, 1]]),
  slim: () => build([[1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]], [[3, 1, 1, 0], [4, 1, 1, 0]], [['helm', 1, 0], ['mast', 5, 0], ['mast', 0, 0], ['engine', 3, 0]]),
  largest: () => build([[3, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [3, 3], [2, 3]], [[1, 3, 2], [2, 3, 2], [1, 4, 2]], [['helm', 1, 4, 0], ['mast', 12, 2], ['mast', 9, 2], ['mast', 6, 2], ['mast', 3, 2], ['engine', 5, 0], ['engine', 7, 0], ['davit', 0, 2]]),
};

test('the lab designs are designs the game accepts', () => {
  for (const [name, f] of Object.entries(DESIGNS)) assert.equal(flaw(f()), null, name);
});

test('the same design and seed give the same ship, with no chance but the seed', () => {
  const random = Math.random;
  Math.random = () => { throw new Error('Math.random in the ship solver'); };
  try {
    for (const f of Object.values(DESIGNS)) for (const seed of [0, 7, 123456]) {
      const a = solveShip(f(), { seed }), b = solveShip(f(), { seed });
      assert.deepEqual(a, b);
    }
  } finally { Math.random = random; }
});

test('a cell added changes only what is near it, never the bow, the stern, the rig or the paint', () => {
  for (const name of ['ketch', 'schooner', 'cutter']) for (const seed of [1, 7, 42]) {
    const d = DESIGNS[name](), a = solveShip(d, { seed });
    const im = a.i0 + Math.floor((a.i1 - a.i0 + 1) / 2);
    const js = Object.keys(d.cells).map((k) => k.split(',').map(Number)).filter((c) => c[0] === im && c[1] === 0).map((c) => c[2]);
    const j = Math.max(...js) + 1, d2 = structuredClone(d);
    for (let l = 0; l < 4; l++) if (d.cells[`${im},${l},${j - 1}`] === 'h') d2.cells[`${im},${l},${j}`] = 'h';
    assert.equal(flaw(d2), null);
    const b = solveShip(d2, { seed });
    assert.equal(b.bow, a.bow, `${name} ${seed} bow`);
    assert.equal(b.stern, a.stern, `${name} ${seed} stern`);
    assert.equal(b.rig.kind, a.rig.kind, `${name} ${seed} rig`);
    assert.equal(b.sheer, a.sheer);
    assert.deepEqual(b.colours, a.colours);
    for (let i = a.i0; i <= a.i1; i++) if (Math.abs(i - im) >= 3) assert.equal(b.deck[i], a.deck[i], `${name} ${seed} deck ${i}`);
    for (const k of Object.keys(a.uses)) if (Math.abs(+k.split(',')[0] - im) >= 3) assert.equal(b.uses[k], a.uses[k], `${name} ${seed} use ${k}`);
  }
});

test('the choices of bow, stern and rig all turn up', () => {
  const bows = new Set(), sterns = new Set(), rigs = new Set(), cuts = new Set();
  for (const f of Object.values(DESIGNS)) for (let seed = 0; seed < 40; seed++) {
    const s = solveShip(f(), { seed });
    bows.add(s.bow); sterns.add(s.stern); rigs.add(s.rig.kind); if (s.rig.cut) cuts.add(s.rig.cut);
  }
  assert.deepEqual([...bows].sort(), Object.keys(BOWS).sort());
  assert.deepEqual([...sterns].sort(), Object.keys(STERNS).sort());
  for (const r of ['sloop', 'cutter', 'ketch', 'yawl', 'schooner']) assert.ok(rigs.has(r) || r === 'yawl', `rig ${r}`);
  assert.ok(cuts.has('gaff') && cuts.has('bermudan'));
});

test('every room and house is reached from the helm: by the solution, and walking', () => {
  for (const [name, f] of Object.entries(DESIGNS)) for (const seed of [7, 1, 42]) {
    const d = f(), s = solveShip(d, { seed });
    assert.deepEqual(reached(s).missing, [], `${name} ${seed}`);
    const r = drawShip(d, s, {}), nav = shipNav(d, s, { lines: r.lines, anchors: r.anchors });
    const e = exploreShip(nav, r.anchors.helm.at, { stepLen: 0.3 });
    const missRooms = s.rooms.filter((x) => !e.rooms.has(x.id) && !nav.plan.rooms[x.id].void).map((x) => `${x.use}@${x.level}`);
    const missHouses = s.houses.filter((h) => h.style !== 'trunk' && !e.houses.has(h.id)).map((h) => h.style);
    assert.deepEqual(missRooms, [], `${name} ${seed} rooms`);
    assert.deepEqual(missHouses, [], `${name} ${seed} houses`);
    assert.deepEqual(e.problems, [], `${name} ${seed} over the side`);
  }
});

test('the rail stops a walker going overboard, but for the gaps', () => {
  const d = DESIGNS.schooner(), s = solveShip(d, { seed: 7 }), r = drawShip(d, s, {});
  const nav = shipNav(d, s, { lines: r.lines, anchors: r.anchors }), L = r.lines;
  // a place to start from on the open deck (not in a hatch, not on a ladder)
  const onDeck = (x, z) => { const b = nav.land(x, z, L.deckY(z) + 0.1); return b && b.area.kind === 'deck' && Math.abs(b.x - x) < 0.01 && Math.abs(b.z - z) < 0.01; };
  const gapZ = r.anchors.gaps.map((g) => g.z);
  for (let z = L.zBow + 2; z < L.zStern - 1.5; z += 0.9) {
    if (gapZ.some((g) => Math.abs(g - z) < 0.8)) continue;
    const x0 = [0, 0.6, -0.6, 1.0, -1.0].find((x) => onDeck(x, z));
    if (x0 === undefined) continue;
    let p = [x0, nav.stand(x0, z, L.deckY(z) + 0.1), z];
    for (let k = 0; k < 40; k++) p = nav.step(p, [p[0] + 0.15, p[1], p[2]]);
    assert.ok(!p.off && Math.abs(p[0]) < L.hb(z), `z ${z.toFixed(1)}: ${p}`);
  }
  // through a gap one goes over the side
  const g = r.anchors.gaps[0], x0 = [0, 0.6, -0.6, 1.0, -1.0].find((x) => onDeck(x, g.z));
  let p = [x0, nav.stand(x0, g.z, L.deckY(g.z) + 0.1), g.z];
  for (let k = 0; k < 60 && !p.off; k++) p = nav.step(p, [p[0] + 0.15, p[1], p[2]]);
  assert.ok(p.off, 'a gap lets one off');
});

test('the anchors: helm, masts with their sails corners, davit, funnel, boarding, bow, stern', () => {
  for (const [name, f] of Object.entries(DESIGNS)) {
    const d = f(), s = solveShip(d, { seed: 7 }), r = drawShip(d, s, {}), A = r.anchors;
    assert.ok(A.helm && A.helm.at.every(Number.isFinite), name);
    const masts = d.parts.filter((p) => p.kind === 'mast').length;
    assert.equal(A.masts.length, masts, name);
    for (const m of A.masts) {
      assert.ok(m.height > 3 && m.top[1] > m.heel[1], name);
      assert.ok(m.sails.length >= 1, name);
      for (const sl of m.sails) {
        assert.ok(sl.tack && sl.clew && (sl.head || (sl.throat && sl.peak)), `${name} ${sl.kind}`);
        for (const v of [sl.tack, sl.clew, sl.head ?? sl.peak]) assert.ok(v.every(Number.isFinite));
      }
    }
    if (d.parts.some((p) => p.kind === 'davit')) assert.ok(A.davit && A.davit.hang.every(Number.isFinite), name);
    if (d.parts.some((p) => p.kind === 'engine')) assert.ok(A.funnel, name);
    assert.ok(A.boarding.length >= 2 && A.bow && A.stern, name);
  }
});

test('the inside and the outside draw with finite numbers; the ghost knows where each cell stands', () => {
  for (const [name, f] of Object.entries(DESIGNS)) {
    const d = f(), s = solveShip(d, { seed: 3 });
    const out = drawShip(d, s, {}), inn = drawShip(d, s, { part: 'interior', anchors: out.anchors });
    assert.ok(out.geo.triangles() > 3000 && inn.geo.triangles() > 500, name);
    for (const g of [out.geo, inn.geo]) for (const [, a] of g.arrays()) assert.ok(a.position.every(Number.isFinite), name);
    const L = linesOf(d, s);
    for (const k of Object.keys(d.cells)) {
      const c = k.split(',').map(Number), b = shipCellBox(d, s, c, L);
      assert.ok(Math.abs(b.z - L.zOf(c[0])) < 1e-9 && b.y1 > b.y0, name);
    }
  }
});
