// The home waters do not change: the archipelago every sea was born with (the square of side 2 × SEA round the
// origin) is, point for point, what it was on 2026-12-05, whatever is added to the world round it. The numbers were
// taken from the game before the globe (test/fixtures/home-waters.json); a saved sea's buildings stand on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { useSea, islands, nearestIsland, terrainY, mooringOf, windAt } from '../src/world/island.js';
import { nodesOf } from '../src/world/nodes.js';
import { portsOf } from '../src/world/trade.js';

const WAS = JSON.parse(fs.readFileSync(new URL('./fixtures/home-waters.json', import.meta.url)));

for (const seed of Object.keys(WAS)) test(`the home waters of sea ${seed} are what they were`, () => {
  const was = WAS[seed];
  useSea(Number(seed));
  const I = islands();
  // The first islands are the home archipelago, with the ids they always had.
  was.islands.forEach(([id, kind, name, x, z, r, harbour], k) => { const i = I[k]; assert.deepEqual([i.id, i.kind, i.name, i.x, i.z, i.r, i.harbour ? 1 : 0], [id, kind, name, x, z, r, harbour], `island ${k}`); });
  was.moorings.forEach(([x, z], k) => { const q = mooringOf(I[k]); assert.ok(Math.abs(q.x - x) < 0.06 && Math.abs(q.z - z) < 0.06, `mooring ${k}`); });
  was.nodes.forEach((n, k) => assert.equal(nodesOf(k).length, n, `nodes of island ${k}`));
  const ports = portsOf(Number(seed));
  assert.equal(Object.keys(ports).filter((id) => Number(id) < was.islands.length).length, was.ports, 'the home ports');
  let bad = 0, worst = 0;
  for (const [x, z, y, id, inland] of was.pts) {
    const now = terrainY(x, z), n = nearestIsland(x, z);
    if (Math.abs(now - y) > 0.002) { bad++; worst = Math.max(worst, Math.abs(now - y)); }
    // Far out, another land may now be nearer than a home island; where a home island was near, it still is the one.
    if (inland > -200) assert.equal(n.island.id, id, `nearest island at ${x}, ${z}`);
  }
  assert.equal(bad, 0, `${bad} of ${was.pts.length} points changed height (worst ${worst.toFixed(3)} m)`);
  [[0, 0, 100], [800, -600, 5000], [-1200, 300, 90000]].forEach(([x, z, t], k) => assert.deepEqual(windAt(x, z, t).map((v) => Math.round(v * 1000) / 1000), was.wind[k], `wind ${k}`));
});
