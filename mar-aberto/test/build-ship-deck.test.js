// The deck, walked (the person, 2026-12-07: "os canhões atrapalharam o controle do navio não sendo possível assumir o
// timão, o design dos navios ainda tem muitos problemas, podemos ter escadas laterais"): every ship the yard can
// launch has its guns clear of the wheel's own reach (the game offers a gun within 2.4 m of the feet, so a gun nearer
// than that to the wheel would take the wheel's prompt), and its side ladder down the hull at the boarding gap, where
// one comes aboard from the water. A design's guns are checked on the deck and its side ladders at the gap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solveShip, drawShip } from '../src/build/ship/index.js';
import { PLANS } from '../src/world/plans.js';
import { DESIGNS } from '../tools/build-ship-designs.js';

const SEEDS = [0, 7, 1234];
/** The lab's designs plus the yard's ready plans, as { name, design }. */
const SHIPS = [
  ...Object.entries(DESIGNS).map(([name, D]) => [name, D.d()]),
  ...PLANS.filter((p) => p.design !== DESIGNS.starter.d()).map((p) => [`plano ${p.id}`, p.design]),
];

for (const [name, design] of SHIPS) {
  test(`${name}: the guns stand clear of the wheel, and the side ladders hang at the gap`, () => {
    for (const seed of SEEDS) {
      const sol = solveShip(design, { seed });
      const r = drawShip(design, sol, { low: true });
      const H = r.anchors.helm;
      const guns = r.fittings.filter((f) => f.kind === 'cannon' || f.kind === 'harpoonGun');
      for (const g of guns) {
        // the game's own rule (src/play/fight.js): a gun offers itself within 2.4 m of the feet, at the same level
        const level = Math.abs(g.stand[1] - H.at[1]) >= 1.3;
        const plane = Math.hypot(g.stand[0] - H.at[0], g.stand[2] - H.at[2]);
        assert.ok(level || plane >= 2.4, `${name} seed ${seed}: ${g.id} stands ${plane.toFixed(2)} m from the wheel`);
      }
      // the side ladders: one each side, at the boarding gap, reaching from over the deck down past the waterline
      const ladders = r.anchors.sideLadders ?? [];
      assert.equal(ladders.length, 2, `${name} seed ${seed}: two side ladders (one each side)`);
      const gapZ = r.anchors.gaps[0].z;
      for (const L of ladders) {
        assert.ok(Math.abs(L.z - gapZ) < 1.2, `${name} seed ${seed}: the ladder stands at the gap`);
        assert.ok(L.top > 0.2 && L.bottom < 0.1, `${name} seed ${seed}: the ladder runs from the deck down to the water`);
        assert.ok(L.out > 0.3, `${name} seed ${seed}: the ladder hangs at the hull's side`);
      }
      assert.deepEqual(ladders.map((L) => Math.sign(L.side)).sort(), [-1, 1], `${name} seed ${seed}: both sides`);
    }
  });
}
