// The globe: a world that goes round, with continents, named seas and ports, made from a seed and the same every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEA, WORLD, BLOCK, ICE, useSea, islands, wrapX, wrapDx, blockOf, islandsNear, nearestIsland, terrainY, depthAt, pierAt, areaAt, areas, continents,
  mooringOf, anchorageOf, windAt, weatherAt, globeOf,
} from '../src/world/island.js';
import { makeGlobe } from '../src/world/globe.js';
import { refused } from '../src/world/names.js';
import { afloat } from '../src/world/sail.js';
import { portsOf, portOf } from '../src/world/trade.js';
import { nodesOf, nodesNear } from '../src/world/nodes.js';

const SEEDS = [5, 99, 123456, 7, 424242];
const rev = (s) => [...s].reverse().join('');
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const globes = new Map();
const globeOfSeed = (seed) => { if (!globes.has(seed)) globes.set(seed, makeGlobe(seed)); return globes.get(seed); };

test('the same seed gives the same globe twice, byte for byte; another seed another', () => {
  const t0 = performance.now();
  const a = JSON.stringify(makeGlobe(5)), b = JSON.stringify(makeGlobe(5)), c = JSON.stringify(makeGlobe(6));
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.ok((performance.now() - t0) / 3 < 3000, 'a globe is made in a few seconds at most');
  assert.ok(/^[0-9a-z]+$/.test(JSON.parse(a).tag));
});

test('the world goes round: wrapX, wrapDx and the blocks', () => {
  assert.equal(wrapX(WORLD.w / 2 + 100), -WORLD.w / 2 + 100);
  assert.equal(wrapX(-WORLD.w / 2 - 100), WORLD.w / 2 - 100);
  assert.equal(wrapX(123), 123);
  assert.equal(wrapDx(WORLD.w - 300), -300);
  assert.equal(wrapDx(-WORLD.w + 300), 300);
  assert.equal(wrapDx(500), 500);
  assert.deepEqual(blockOf(0, 0), [WORLD.w / BLOCK / 2, WORLD.h / BLOCK / 2]);
  assert.deepEqual(blockOf(WORLD.w / 2 + 10, 0), blockOf(-WORLD.w / 2 + 10, 0));
  useSea(5);
  for (const [x, z] of [[-20400, 1000], [20400, -2000], [19990, 5000], [-300, 9000]]) {
    assert.ok(Math.abs(terrainY(x, z) - terrainY(x + WORLD.w, z)) < 1e-9, 'one place, east or west of the seam');
    assert.equal(nearestIsland(x, z).island.id, nearestIsland(x - WORLD.w, z).island.id);
  }
  assert.ok(Math.abs(wrapDx(nearestIsland(-20400, 1000).island.x + 20400)) < WORLD.w / 2);
});

for (const seed of SEEDS) test(`the globe of sea ${seed}: lands clear of home and the seam, ids are places, counts as designed`, () => {
  const g = globeOfSeed(seed), I = useSea(seed, g);
  assert.equal(I.length, 26 + g.islands.length);
  I.forEach((isl, k) => assert.equal(isl.id, k, `island ${k}`));
  for (const isl of I.slice(26)) {
    const hx = Math.max(0, Math.abs(isl.x) - SEA), hz = Math.max(0, Math.abs(isl.z) - SEA);
    assert.ok(Math.hypot(hx, hz) >= isl.reach + 500, `${isl.name} (${isl.id}) is 500 m from the home square`);
    assert.ok(WORLD.w / 2 - Math.abs(isl.x) >= isl.reach + 700, `${isl.name} is 700 m from the seam`);
    assert.ok(Math.abs(isl.z) + isl.reach <= ICE - 1000, `${isl.name} is short of the ice`);
    assert.ok(Array.isArray(isl.region) && isl.region[0] >= 0 && isl.region[0] < 40 && areas()[isl.area], 'a block and an area');
    assert.ok(isl.far > isl.reach && isl.dock && isl.kind);
  }
  // Every home island keeps its place and gets the new fields.
  for (const isl of I.slice(0, 26)) assert.ok(isl.continent === null && isl.area === 0 && isl.region);
  // Continents: four, five to nine great islands each, overlapping, each with a name.
  assert.equal(continents().length, 4);
  for (const c of continents()) {
    assert.ok(c.islands.length >= 5 && c.islands.length <= 9, `continent ${c.name} has ${c.islands.length} great islands`);
    for (const id of c.islands) {
      const m = I[id];
      assert.equal(m.continent, c.id);
      assert.ok(m.r >= 600 && m.r <= 1400);
      if (c.islands.length > 1) assert.ok(c.islands.some((o) => o !== id && Math.hypot(I[o].x - m.x, I[o].z - m.z) < I[o].reach + m.reach), `${m.name} touches another of its continent`);
    }
  }
  const lands = g.islands, great = lands.filter((i) => i.continent === null && i.r >= 350).length, mid = lands.filter((i) => i.continent === null && i.r >= 110 && i.r < 350).length, small = lands.filter((i) => i.r < 110).length;
  assert.ok(great >= 10 && great <= 14, `${great} great islands`);
  assert.ok(mid >= 50 && mid <= 80, `${mid} middling islands`);
  assert.ok(small >= 120 && small <= 230, `${small} small islands`);
  const kinds = {}; for (const a of areas()) kinds[a.kind] = (kinds[a.kind] ?? 0) + 1;
  assert.ok(kinds.oceano >= 5 && kinds.oceano <= 6, `${kinds.oceano} oceans`);
  assert.ok(kinds.mar - 1 >= 12 && kinds.mar - 1 <= 17, `${kinds.mar - 1} seas besides the home waters`);
  assert.equal(kinds.gelo, 2);
  assert.ok(kinds.estreito + kinds.canal + kinds.golfo + kinds['baía'] >= 12, 'gulfs, bays, straits and channels where the lands make them');
  assert.equal(areas()[0].kind, 'mar');
  assert.ok(areas().length < 255);
});

for (const seed of SEEDS) test(`the globe of sea ${seed}: every port can be reached from open water by a ship of three metres`, () => {
  const I = useSea(seed, globeOfSeed(seed));
  let ports = 0;
  for (const isl of I.slice(26)) {
    if (!isl.port) continue;
    ports++;
    const a = anchorageOf(isl, 3);
    assert.ok(a, `${isl.name} has an anchorage`);
    assert.ok(afloat(a.x, a.z, { draft: 3 }), `${isl.name}: a ship of 3 m floats at its anchorage (${depthAt(a.x, a.z).toFixed(1)} m)`);
    assert.ok(Math.hypot(a.x - mooringOf(isl).x, a.z - mooringOf(isl).z) < 260);
    assert.ok(isl.r >= 30);
  }
  assert.ok(ports >= 60, `${ports} ports`);
  const born = portsOf(seed);
  assert.equal(Object.keys(born).filter((k) => Number(k) >= 26).length, ports);
  assert.ok(portOf({ seed, ports: {} }, I.findIndex((i) => i.port)));
});

for (const seed of SEEDS) test(`the globe of sea ${seed}: every point has an area with a name, and no name is used twice`, () => {
  const g = globeOfSeed(seed);
  useSea(seed, g);
  const seen = new Set();
  for (let x = -20480 + 200; x < 20480; x += 400) for (let z = -10240 + 200; z < 10240; z += 400) {
    const a = areaAt(x, z);
    assert.ok(a && typeof a.name === 'string' && a.name.length > 3 && areas()[a.id] === a, `an area at ${x}, ${z}`);
    seen.add(a.id);
  }
  assert.equal(areaAt(0, 0).id, 0);
  assert.equal(areaAt(1400, -1400).id, 0, 'the home waters are one area');
  assert.equal(areaAt(WORLD.w / 2 + 2000, 3000).id, areaAt(-WORLD.w / 2 + 2000, 3000).id);
  assert.ok(seen.size >= areas().length * 0.8, 'nearly every area is somewhere on the chart');
  const all = [...areas().map((a) => a.name), ...continents().map((c) => c.name), ...g.islands.map((i) => i.name)].map(plain);
  assert.equal(new Set(all).size, all.length, 'no two areas, continents or lands with the same name');
  for (const a of areas()) assert.ok(/^(Oceano|Mar|Golfo|Baía|Estreito|Canal|Gelo) /.test(a.name), a.name);
  for (const n of [...continents().map((c) => c.name), ...g.islands.map((i) => i.name)]) assert.ok(/^\p{Lu}\p{L}+$/u.test(n), n);
  // Their own words: no real place's name among them.
  for (const n of all) for (const w of n.split(' ')) assert.ok(!refused(w), `${w} is a real place's`);
});

test('the names refuse what is a real place\'s (the probes are written backwards: the repository holds no such names)', () => {
  for (const w of ['lisarB', 'ocixéM', 'aidnÍ', 'ocifícaP', 'ocitnâltA', 'oenârretideM', 'otigE', 'acirfÁ', 'lagutroP', 'abuC']) assert.ok(refused(rev(w)), rev(w));
  assert.ok(refused('Mar de ' + rev('lisarB')));
  assert.ok(!refused('Aruvel') && !refused('Tessálico'));
});

test('land covers a believable share of the world, kinds follow the latitude, rivers are on the great ones', () => {
  let share = 0;
  for (const seed of SEEDS) {
    const g = globeOfSeed(seed), I = useSea(seed, g);
    let dry = 0, n = 0;
    for (let x = -20480 + 128; x < 20480; x += 256) for (let z = -10240 + 128; z < 10240; z += 256) { n++; if (terrainY(x, z) >= -0.5) dry++; }
    const s = dry / n; share += s / SEEDS.length;
    assert.ok(s > 0.05 && s < 0.3, `land is ${(s * 100).toFixed(1)}% of sea ${seed}`);
    const mean = (k) => { const l = I.slice(26).filter((i) => i.kind === k); return l.reduce((t, i) => t + Math.abs(i.z), 0) / l.length; };
    assert.ok(mean('areia') < mean('rocha') && mean('areia') < mean('serra'), 'sand near the middle, rock and mountains near the ice');
    for (const isl of I.slice(26)) if (isl.r >= 350) assert.ok(isl.river && isl.river.pts.length > 30 && isl.river.box, `${isl.name} has a river`);
    assert.ok(I.slice(26).every((i) => i.r >= 22 && i.r <= 1400));
  }
  console.log(`land share over ${SEEDS.length} seeds: ${(share * 100).toFixed(1)}%`);
});

test('what is looked up by block gives what looking at every island would', () => {
  const I = useSea(99, globeOfSeed(99));
  const brute = (x, z, radius) => I.filter((i) => Math.hypot(wrapDx(x - i.x), z - i.z) <= i.reach + radius).map((i) => i.id).sort((a, b) => a - b);
  let s = 7; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let k = 0; k < 300; k++) {
    const x = (r() - 0.5) * WORLD.w, z = (r() - 0.5) * 18000, rad = [0, 300, 1500][k % 3];
    assert.deepEqual(islandsNear(x, z, rad).map((i) => i.id).sort((a, b) => a - b), brute(x, z, rad));
    // nearestIsland agrees with trying them all
    let best = -Infinity, id = -1;
    for (const i of I) { const dx = wrapDx(x - i.x), dz = z - i.z, v = shoreOfAt(i, dx, dz); if (v > best) { best = v; id = i.id; } }
    assert.equal(nearestIsland(x, z).island.id, id, `nearest at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
  // A pier is found where it stands, by block.
  for (const isl of I.slice(26, 60)) { const p = isl.dock; assert.equal(pierAt(p.x + p.c * (p.d0 + 3), p.z + p.s * (p.d0 + 3))?.island, isl.id); }
});
import { shoreOf } from '../src/world/island.js';
function shoreOfAt(isl, dx, dz) { return shoreOf(isl, Math.atan2(dz, dx)) - Math.hypot(dx, dz); }

test('wind, weather and squalls go over the whole world, and are what they were in the home waters', () => {
  useSea(5, globeOfSeed(5));
  for (const [x, z] of [[0, 0], [800, -600], [-1400, 1400], [9000, 3000], [-19000, -7000], [20470, 100], [-20470, 100], [3000, 9500]]) {
    const w = windAt(x, z, 4321), k = weatherAt(x, z, 4321);
    assert.ok(w.every(Number.isFinite) && Math.hypot(...w) >= 1.4 && Math.hypot(...w) < 40, `wind at ${x}, ${z}`);
    for (const key of ['cover', 'rain', 'storm', 'fog']) assert.ok(k[key] >= 0 && k[key] <= 1, key);
    assert.ok(k.swell >= 1 && k.runup >= 0.4);
  }
  // No jump over the seam, none at the edge of the home waters.
  for (const t of [100, 5000, 90000]) {
    const a = windAt(20479.9, 2000, t), b = windAt(-20479.9, 2000, t);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05, 'the wind is whole over the seam');
    const c = windAt(SEA - 0.01, 0, t), d = windAt(SEA + 0.01, 0, t);
    assert.ok(Math.hypot(c[0] - d[0], c[1] - d[1]) < 0.05, 'and over the edge of the home waters');
  }
  // Trade winds blow west at the equator, westerlies blow east a third of the way to the poles.
  let eq = 0, mid = 0;
  for (let t = 0; t < 36000; t += 600) for (let x = -18000; x < 18000; x += 6000) { eq += windAt(x, 300, t)[0]; mid += windAt(x, 3400, t)[0]; }
  assert.ok(eq < 0 && mid > 0, `trade winds (${eq.toFixed(0)}) and westerlies (${mid.toFixed(0)})`);
});

test('nodes are made island by island, and found by place', () => {
  const g = globeOfSeed(5), I = useSea(5, g), big = I.slice(26).find((i) => i.r >= 600);
  const t0 = performance.now();
  const list = nodesOf(big.id);
  assert.ok(list.length > 200 && list.length <= 1800, `${list.length} nodes on ${big.name}`);
  assert.ok(performance.now() - t0 < 4000);
  assert.equal(nodesOf(big.id), list, 'kept');
  const n = list[10];
  assert.ok(nodesNear(n.x, n.z, 3).some((o) => o.id === n.id));
  assert.ok(globeOf().tag === g.tag);
});
