// The towns' houses: a settlement's lots (townOf) solved by the houses' own solver with what each is for. What the
// two built stays exactly as it was beside a town and as the town grows; every town house has its door on its
// front where the ground allows one, the anchors the world needs, and can be walked into to every storey.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/rules.js';
import { townOf, portIds } from '../src/world/trade.js';
import { solveBuilding, components, makeWorld } from '../src/build/solve.js';
import { drawBuilding } from '../src/build/draw.js';
import { checkBuilding } from '../src/build/walkcheck.js';
import { navOf, createNav } from '../src/build/walk.js';
import { frontDir, TOWN_USES } from '../src/build/town.js';
import { groundY, baseLevel, buildable, CELL, floorY } from '../src/world/island.js';
import { faceFrame, doorSteps, frontDropOf, stepsRoom } from '../src/build/plan.js';

const SEED = 7;
const styleOf = (s) => (s === 's' ? 'future' : 'past');
const ground = (x, z) => groundY(x, z);

/** A test sea with one port at `level`, and some rooms the two built beside its square. */
function sea(level, { pid = null, built = true } = {}) {
  const st = createIsland('town-test');
  const id = pid ?? portIds(st)[0];
  st.ports = { [id]: { wealth: 0, level, stock: {}, at: null } };
  if (built) {
    // A few rooms of each architecture a little way off the square, where townOf will keep clear of them.
    const t0 = townOf(st, id), sq = t0.square, cx = Math.floor(sq.x / CELL), cz = Math.floor(sq.z / CELL);
    let n = 0;
    for (const [ox, oz, style] of [[-9, 0, 'v'], [9, 1, 's'], [0, -9, 'v'], [1, 9, 's']]) {
      for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) {
        const gx = cx + ox + x, gz = cz + oz + z;
        if (!buildable(gx, gz)) continue;
        const b = baseLevel(gx, gz);
        for (let l = b; l < b + 1 + ((x + z) % 2); l++) { st.built[`${gx},${l},${gz}`] = style; n++; }
      }
    }
    assert.ok(n > 0);
  }
  return { st, id };
}

/** The two's rooms of the island (keys → style) and the town's lots. */
function cellsOf(st, town) {
  const mine = Object.fromEntries(Object.entries(st.built));
  const lotCells = new Map();
  for (const lot of town?.lots ?? []) for (const c of lot.cells) lotCells.set(c.join(','), lot.style);
  return { mine, lotCells };
}

/** Solves every building of one architecture of the two's rooms, in a world that has (or not) the town too. */
function solveMine(st, town) {
  const { mine, lotCells } = cellsOf(st, town);
  const out = {};
  for (const sc of ['v', 's']) {
    const own = new Set(Object.keys(mine).filter((k) => mine[k] === sc));
    if (!own.size) continue;
    const all = new Set([...Object.keys(mine), ...lotCells.keys()]);
    const world = makeWorld(all);
    for (const comp of components(own)) out[comp[0]] = solveBuilding(comp, world, { style: styleOf(sc), seed: SEED });
  }
  return out;
}

/** Solves every lot of a town (in a world with the two's rooms). */
function solveTown(st, town) {
  const { mine, lotCells } = cellsOf(st, town);
  const world = makeWorld(new Set([...Object.keys(mine), ...lotCells.keys()]));
  const out = [];
  for (const lot of town.lots) for (const comp of components(new Set(lot.cells.map((c) => c.join(','))))) {
    out.push({ lot, b: solveBuilding(comp, world, { style: styleOf(lot.style), seed: SEED, lot }), world });
  }
  return out;
}

test('what the two built is solved the same beside a town, and as the town grows', () => {
  const { st, id } = sea(1);
  const alone = solveMine(st, null);
  assert.ok(Object.keys(alone).length >= 2);
  for (let level = 1; level <= 5; level++) {
    st.ports[id].level = level;
    const town = townOf(st, id);
    assert.ok(town.lots.length > 0);
    // No lot takes or touches a column of theirs (a column's width between).
    const theirs = new Set(Object.keys(st.built).map((k) => { const [x, , z] = k.split(','); return `${x},${z}`; }));
    for (const lot of town.lots) for (const [x, , z] of lot.cells) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) assert.ok(!theirs.has(`${x + i},${z + j}`), `lot ${lot.id} beside the two's column ${x + i},${z + j}`);
    const beside = solveMine(st, town);
    assert.deepEqual(beside, alone, `level ${level}`);
  }
});

test('every town house of every use, in both architectures, opens on its front and can be walked into', () => {
  const st = createIsland('town-test'), ids = portIds(st);
  const seen = { past: new Set(), future: new Set() };
  let n = 0, onFront = 0, high = 0;
  for (const id of ids.slice(0, 4)) {
    st.ports = { [id]: { wealth: 0, level: 5, stock: {}, at: null } };
    const town = townOf(st, id);
    for (const { lot, b, world } of solveTown(st, town)) {
      n++;
      const style = styleOf(lot.style);
      seen[style].add(lot.use);
      assert.equal(b.town.use, lot.use);
      assert.equal(b.town.lot, lot.id);
      assert.ok(b.door, `${lot.id} has a door`);
      // The door on the front, unless the ground there takes none (water, a pier).
      if (b.door.endsWith(`,${frontDir(lot.front)}`)) onFront++;
      // Every room and walkable roof reached from the door, nothing standing in a wall.
      assert.equal(b.stats.unreached, 0, `${lot.id} ${lot.use}: a room no stair reaches`);
      // (walked from the ground at the foot of the door's steps, however far falling ground takes them)
      const problems = checkBuilding(b, style, world, ground);
      assert.deepEqual(problems, [], `${lot.id} ${lot.use} (${style}): ${problems.slice(0, 3).join('; ')}`);
      // A door over falling ground: its last step comes down within a step of the ground at its foot, and the foot
      // lands before the next column across the street (where there is little room the steps grow steeper: never).
      const [dx, dl, dz, dd] = b.door.split(',');
      if (b.support[`${dx},${dl},${dz}`] === 'ground') {
        const F = faceFrame(+dx, +dl, +dz, dd), floor = floorY(+dl), m = b.gates?.[b.door] ? (b.gates[b.door][0] + b.gates[b.door][1]) / 2 : 1;
        const at = (c) => { const p = F.at(m, c); return groundY(p[0], p[1]); };
        const room = stepsRoom(world, +dx, +dz, F.n[0], F.n[2]);
        const drop = frontDropOf(style, floor, world.ground(+dx + F.n[0], +dz + F.n[2]), at, room), { n: steps, reach } = doorSteps(style, drop, room);
        const last = floor - steps * (style === 'past' ? 0.22 : 0.2) - at(reach);
        assert.ok(last <= 0.3, `${lot.id} ${lot.use} (${style}): the door's last step ${last.toFixed(2)} m over the ground`);
        const foot = F.at(m, reach);
        if (world.column(Math.floor(foot[0] / CELL), Math.floor(foot[1] / CELL))) high++;
      }
      // It draws.
      const { geo } = drawBuilding(b, style, world, SEED, { low: true });
      assert.ok(geo.triangles() > 100);
    }
  }
  assert.ok(onFront / n > 0.9, `doors on the front: ${onFront}/${n}`);
  assert.equal(high, 0, `door steps running into the column across the street: ${high}/${n}`);
  const all = new Set([...seen.past, ...seen.future]);
  for (const u of TOWN_USES) assert.ok(all.has(u), `a ${u} somewhere`);
});

// The pieces inside that say what a place is (a house's own pieces aside).
const SIGN = { warehouse: ['crates', 'barrels', 'sacks', 'board'], tavern: ['counter', 'casks', 'table', 'board'], market: ['stall', 'crates', 'sacks', 'board'], smithy: ['forge', 'anvil', 'tools'], chapel: ['altar', 'pews', 'banner'], shed: ['hull', 'timber', 'workbench', 'tools'], tower: ['chest', 'tools', 'barrels', 'board'], hall: ['longtable', 'banner'], office: ['longtable', 'board', 'chest', 'banner'], lighthouse: ['oil', 'chest', 'tools'] };

test('each use carries what makes it read as itself, and the anchors the world needs', () => {
  const st = createIsland('town-test'), ids = portIds(st);
  let used = 0, signed = 0;
  for (const id of ids.slice(0, 4)) {
    st.ports = { [id]: { wealth: 0, level: 5, stock: {}, at: null } };
    for (const { lot, b, world } of solveTown(st, townOf(st, id))) {
      const p = b.town.places, kinds = new Set(b.town.items.map((i) => i.kind)), furn = new Set(b.furniture.map((f) => f.kind));
      const faces = Object.values(b.faces);
      assert.equal(p.lot, lot.id);
      assert.equal(p.door.length, 3);
      for (const v of p.door) assert.ok(Number.isFinite(v));
      const tag = `${lot.id} ${lot.use} ${lot.style}`;
      if (SIGN[lot.use]) { used++; if ([...furn].some((k) => SIGN[lot.use].includes(k))) signed++; }
      // Where the people deal: a counter, a stall, a forge, a cargo door; the customer stands where one can stand.
      if (['tavern', 'market', 'smithy', 'warehouse'].includes(lot.use)) {
        assert.ok(p.deals.length > 0, `${tag}: no deal`);
        const nav = createNav([navOf(b, styleOf(lot.style), world)]);
        for (const d of p.deals) {
          for (const v of [...d.keeper.at, ...d.keeper.face, ...d.customer.at, ...d.customer.face]) assert.ok(Number.isFinite(v), tag);
          const q = nav.step(d.customer.at, d.customer.at, { ground });
          assert.ok(Math.hypot(q[0] - d.customer.at[0], q[2] - d.customer.at[2]) < 0.3, `${tag}: the ${d.kind}'s customer at ${d.customer.at} is in a wall (→ ${q})`);
        }
      }
      switch (lot.use) {
        case 'warehouse': assert.ok(faces.includes('gate'), tag); assert.ok(kinds.has('hoist'), tag); assert.ok(p.sign, tag); assert.ok(p.board && p.board.pos.length === 3 && Number.isFinite(p.board.yaw) && p.board.box.length === 3, `${tag}: board`); break;
        case 'tavern': {
          assert.ok(kinds.has('sign') && kinds.has('chimney') && kinds.has('lamps'), tag); assert.ok(p.chimney, tag);
          // a clear table for the two to play at, and a seat at either side of it
          assert.ok(p.table && p.table.pos.length === 3 && p.table.seats.length === 2, `${tag}: a table for two`);
          for (const s of p.table.seats) assert.ok(Math.hypot(s.at[0] - p.table.pos[0], s.at[2] - p.table.pos[2]) < 1.4, `${tag}: a seat by the table`);
          break;
        }
        case 'office': assert.ok(p.board && p.board.pos.length === 3 && Number.isFinite(p.board.yaw), `${tag}: the office's board`); break;
        case 'market': assert.ok(kinds.has('awning'), tag); if (p.stalls.length || furn.has('stall')) assert.ok(p.counter && Number.isFinite(p.counter.yaw), `${tag}: counter`); assert.ok(faces.includes('gate'), tag); if (lot.beside !== 'street' && b.town.items.some((i) => i.kind === 'stall')) assert.ok(p.stalls.length > 0, tag); break;
        case 'smithy': assert.ok(kinds.has('leanto') && kinds.has('chimney'), tag); assert.ok(!Object.values(b.roofs).includes('chimney'), tag); break;
        case 'chapel': assert.ok(kinds.has('rose') && kinds.has('arch'), tag); break;
        case 'shed': assert.ok(faces.includes('gate') && kinds.has('rails'), tag); break;
        case 'tower': assert.ok(kinds.has('bell') && kinds.has('flag'), tag); assert.ok(b.roofWalk.length > 0, `${tag}: a gallery one climbs to`); break;
        case 'hall': assert.ok(kinds.has('clock') && kinds.has('flag') && kinds.has('arms'), tag); assert.ok(faces.includes('gate'), tag); break;
        case 'lighthouse': {
          assert.ok(p.lantern && Number.isFinite(p.lantern.height), tag);
          assert.ok(b.roofWalk.length > 0, `${tag}: a gallery one climbs to`);
          assert.ok(p.lantern.height > Math.max(...b.cells.map((k) => +k.split(',')[1])) * 2.4, tag);
          break;
        }
        default:
      }
      // Nothing of a house's dressing reaches over another lot: its blocks keep to its own columns and the
      // public ground in front (no farther out than a stall or a slipway).
      for (const bl of b.town.blocks) {
        const [x0, z0, x1, z1] = bl.rect;
        const lx0 = Math.min(...lot.cells.map((c) => c[0])) * CELL - 3.2, lx1 = (Math.max(...lot.cells.map((c) => c[0])) + 1) * CELL + 3.2;
        const lz0 = Math.min(...lot.cells.map((c) => c[2])) * CELL - 3.2, lz1 = (Math.max(...lot.cells.map((c) => c[2])) + 1) * CELL + 3.2;
        assert.ok(x0 >= lx0 && x1 <= lx1 && z0 >= lz0 && z1 <= lz1, `${tag}: a block far out ${bl.rect}`);
      }
    }
  }
  // Inside, most of them show what they are for (a one-cell house with its stair in it has room for little).
  assert.ok(signed / used >= 0.7, `furnished by use: ${signed}/${used}`);
});

test('a town house is the same for the same lot, and a house of no use is solved as the two\'s would be but for its front', () => {
  const { st, id } = sea(3, { built: false });
  const town = townOf(st, id);
  const a = solveTown(st, town).map((r) => r.b), b = solveTown(st, town).map((r) => r.b);
  assert.deepEqual(a, b);
  // The same cells without a lot: no town fields at all (the two's solutions keep their exact shape).
  const lot = town.lots[0], comp = components(new Set(lot.cells.map((c) => c.join(','))))[0];
  const world = makeWorld(new Set(town.lots.flatMap((l) => l.cells.map((c) => c.join(',')))));
  const plain = solveBuilding(comp, world, { style: styleOf(lot.style), seed: SEED });
  assert.equal(plain.town, undefined);
  assert.equal(plain.gates, undefined);
  assert.equal(plain.lot, undefined);
});
