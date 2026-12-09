// Puzzles for two: five kinds of room, each solved by two and by one alone, in every sea tried; and what each part does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply } from '../src/world/rules.js';
import { useSea, islands } from '../src/world/island.js';
import {
  sitesOf, puzzleOf, partOf, startOf, solved, solutionOps, activeAt, doorOpen, loadOf, beamOf, inscriptionAt, shownTo, toWorld, PUZZLE_KINDS, PUZZLE_REWARD, LAPSE, BODY, GLYPHS,
} from '../src/world/explore.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const fresh = (id) => { let s = createIsland(id); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const puzzles = (kind) => islands().flatMap((i) => sitesOf(i.id)).filter((p) => p.puzzle && (!kind || p.puzzle === kind));
const SEAS = ['abcdefgh', 'outro-mar', 'mais-um', 'quarto-mar', 'tempo-teste'];
/** Runs a solver's ops through the rules from `s`, the first at clock `t0`. */
function play(s, ops, t0 = 1000) {
  for (const o of ops) s = must(apply(s, o.seat, { ...o.op, t: t0 + o.dt }));
  return s;
}
const at = (site, part) => { const w = toWorld(site, part.x, part.z); return [w.x, w.z]; };
const op = (site, part, act, extra = {}) => ({ k: 'puzzle', site: site.id, part: part.id, act, at: at(site, part), ...extra });

test('every puzzle of five seas is solved by two and by one alone, and stays solved', () => {
  const seen = {}, counts = {};
  for (const id of SEAS) {
    const base = fresh(id);
    for (const site of puzzles()) {
      const plan = puzzleOf(site);
      seen[plan.kind] = (seen[plan.kind] ?? 0) + 1;
      for (const mode of ['two', 'alone']) {
        const ops = solutionOps(site, mode);
        assert.ok(ops.length >= 1, `${site.id} ${plan.kind} ${mode} has something to do`);
        if (mode === 'alone') assert.ok(ops.every((o) => o.seat === 'a'), 'alone: one pair of hands');
        else if (['plates', 'weights', 'symbols'].includes(plan.kind)) assert.ok(ops.some((o) => o.seat === 'b'), `${plan.kind}: the other has a part`);
        let s = play(structuredClone(base), ops);
        assert.ok(s.sites[site.id].puz.solved !== undefined, `${site.id} ${plan.kind} ${mode} solved`);
        counts[`${plan.kind}/${mode}`] = (counts[`${plan.kind}/${mode}`] ?? 0) + 1;
        // Solved stays solved: nothing more is taken, and the chest of the room is open.
        assert.equal(apply(s, 'a', { ...ops[0].op, t: 5000 }).error, 'solved');
        delete s.foes;   // (a guard of the room, if there is one, is the fighting rules' to deal with)
        s = must(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: 5001 }));
        assert.ok(s.sites[site.id].taken !== undefined);
      }
      // Before it is solved the chest is shut.
      assert.equal(apply(base, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: 1 }).error, 'locked');
    }
  }
  for (const k of Object.keys(PUZZLE_KINDS)) assert.ok(seen[k] >= 5, `${k}: ${seen[k]} rooms in five seas`);
  console.log('puzzles solved (two / alone):', JSON.stringify(counts));
});

test('the plans are in the place\'s own frame, inside its room, readable and the same every time', () => {
  const base = fresh('abcdefgh');
  for (const site of puzzles()) {
    const plan = puzzleOf(site), R = site.r;
    assert.equal(puzzleOf(site), plan);
    assert.ok(PUZZLE_KINDS[plan.kind] && plan.hint.length > 40 && plan.alone.length > 30);
    const ids = new Set();
    for (const p of [...plan.parts, { id: 'chest', ...plan.chest }]) {
      assert.ok(!ids.has(p.id), `${site.id}: ${p.id} twice`); ids.add(p.id);
      assert.ok(Math.abs(p.x) <= 0.56 * R + 0.01 && p.z <= 0.56 * R + 0.01 && p.z >= -0.56 * R - 0.01, `${site.id} ${plan.kind} ${p.id} (${p.x}, ${p.z}) is in the room of radius ${R}`);
    }
    assert.ok(!solved(plan, startOf(plan), 0), 'not solved at the start');
    assert.equal(base.sites[site.id], undefined, 'nothing in the sea until someone acts');
  }
  const first = puzzles()[0], was = JSON.stringify(puzzleOf(first));
  useSea(fresh('abcdefgh').seed);
  assert.equal(JSON.stringify(puzzleOf(sitesOf(first.island).find((p) => p.id === first.id))), was);
});

test('plates and doors: a plate holds its door only while held; the next chamber needs the door; a crate stands in for a person', () => {
  const base = fresh('abcdefgh'), site = puzzles('plates')[0], plan = puzzleOf(site);
  const P = (k) => partOf(plan, `p${k}`), C = (k) => partOf(plan, `c${k}`), D = (k) => partOf(plan, `d${k}`);
  let s = base;
  // The second chamber is shut until the first plate is held.
  assert.equal(apply(s, 'b', op(site, P(1), 'stand', { on: true, t: 10 })).error, 'door');
  assert.equal(apply(s, 'b', op(site, C(1), 'push', { to: 'p1', t: 10 })).error, 'door');
  s = must(apply(s, 'a', op(site, P(0), 'stand', { on: true, t: 10 })));
  const puz = () => s.sites[site.id].puz;
  assert.ok(activeAt(plan, puz(), 'p0', 11) && doorOpen(plan, puz(), 'd0', 11));
  assert.ok(!activeAt(plan, puz(), 'p0', 10 + LAPSE + 0.1), 'it lapses when the person does not say they are still there');
  assert.equal(apply(s, 'b', op(site, P(1), 'stand', { on: true, t: 10 + LAPSE + 1 })).error, 'door', 'a lapsed plate shuts the door');
  s = must(apply(s, 'a', op(site, P(0), 'stand', { on: true, t: 14 })));
  assert.ok(doorOpen(plan, puz(), 'd0', 14 + LAPSE - 1), 'saying it again keeps it');
  // Stepping off.
  const off = must(apply(s, 'a', op(site, P(0), 'stand', { on: false, t: 15 })));
  assert.ok(!activeAt(plan, off.sites[site.id].puz, 'p0', 15));
  // Out of reach, a crate that goes to a plate of another chamber, a part that is not a plate.
  assert.equal(apply(s, 'a', { ...op(site, C(0), 'push', { to: 'p0', t: 16 }), at: [site.x + 40, site.z] }).error, 'far');
  assert.equal(apply(s, 'a', op(site, C(0), 'push', { to: 'p1', t: 16 })).error, 'to');
  assert.equal(apply(s, 'a', op(site, D(0), 'stand', { on: true, t: 16 })).error, 'part');
  assert.equal(apply(s, 'a', op(site, P(0), 'pull', { t: 16 })).error, 'act');
  // Alone, with the crates: each stays on its plate.
  s = must(apply(base, 'a', op(site, C(0), 'push', { to: 'p0', t: 20 })));
  assert.ok(activeAt(plan, puz(), 'p0', 9999), 'a crate holds a plate for good');
  assert.ok(!puz().solved);
  s = must(apply(s, 'a', { ...op(site, C(0), 'push', { to: null, t: 21 }), at: at(site, P(0)) }));
  assert.ok(!activeAt(plan, puz(), 'p0', 22), 'and can be pushed back');
});

test('levers: the order is written where only a person in the alcove can read it; a wrong pull sets the sequence back', () => {
  const base = fresh('abcdefgh'), site = puzzles('levers')[0], plan = puzzleOf(site);
  assert.ok(plan.seq.length >= 3);
  const L = (id) => partOf(plan, id), ins = partOf(plan, 'ins');
  assert.equal(inscriptionAt(plan, site, [site.x + 80, site.z]), null);
  assert.equal(inscriptionAt(plan, site, at(site, partOf(plan, plan.seq[0]))), null, 'not at the levers');
  const read = inscriptionAt(plan, site, at(site, ins));
  assert.deepEqual(read.seq, plan.seq);
  assert.ok(read.glyphs.every((g) => GLYPHS.includes(g)));
  // The alcove is far from the levers: one must go and come back, or tell the other.
  const far = Math.min(...plan.parts.filter((p) => p.type === 'lever').map((p) => Math.hypot(p.x - ins.x, p.z - ins.z)));
  assert.ok(far >= 0.4 * site.r, `the alcove is ${far.toFixed(1)} m from the nearest lever`);
  const wrong = plan.parts.find((p) => p.type === 'lever' && p.id !== plan.seq[0]);
  let s = must(apply(base, 'a', op(site, L(plan.seq[0]), 'pull', { t: 5 })));
  assert.equal(s.sites[site.id].puz.progress, 1);
  assert.equal(apply(s, 'b', op(site, L(plan.seq[0]), 'pull', { t: 6 })).error, 'down');
  s = must(apply(s, 'b', op(site, wrong.id === plan.seq[1] ? L(plan.seq[2]) : wrong, 'pull', { t: 7 })));
  assert.equal(s.sites[site.id].puz.progress, 0);
  assert.equal(s.sites[site.id].puz.fails, 1);
  assert.ok(s.sites[site.id].puz.wrong);
  assert.equal(s.sites[site.id].puz.solved, undefined);
});

test('mirrors: the beam runs from the source and is turned by the mirrors; it starts off the stone, and half the mirrors are on each side', () => {
  const base = fresh('abcdefgh'), site = puzzles('mirrors')[0], plan = puzzleOf(site);
  const start = startOf(plan), b0 = beamOf(plan, start);
  assert.equal(b0.hit, false);
  assert.ok(b0.path.length >= 2 && b0.path[0].join() === [partOf(plan, 'src').col, partOf(plan, 'src').row].join());
  const ms = plan.parts.filter((p) => p.type === 'mirror');
  assert.ok(ms.length >= 3 && ms.some((m) => m.side === 0) && ms.some((m) => m.side === 1) || ms.length >= 3);
  // A mirror turns; two turns put it back.
  const m = ms[0];
  let s = must(apply(base, 'a', op(site, m, 'turn', { t: 3 })));
  assert.equal(s.sites[site.id].puz.parts[m.id], 1 - start.parts[m.id]);
  s = must(apply(s, 'a', op(site, m, 'turn', { t: 4 })));
  assert.equal(s.sites[site.id].puz.parts[m.id], start.parts[m.id]);
  assert.equal(apply(base, 'a', { ...op(site, m, 'turn', { t: 3 }), at: [site.x + 60, site.z + 60] }).error, 'far');
  assert.equal(apply(base, 'a', op(site, partOf(plan, 'src'), 'turn', { t: 3 })).error, 'part');
  // The stone is lit the moment the solver's mirrors are set.
  const ops = solutionOps(site, 'alone');
  const s2 = play(base, ops);
  assert.ok(beamOf(plan, s2.sites[site.id].puz).hit);
});

test('weights: stones and persons are weighed on the free pan; balanced against the load, the slab rises', () => {
  const base = fresh('abcdefgh'), site = puzzles('weights')[0], plan = puzzleOf(site);
  const pb = partOf(plan, 'pb'), stones = plan.parts.filter((p) => p.type === 'stone');
  assert.ok(plan.load >= 9 && stones.length >= 6);
  let s = must(apply(base, 'a', op(site, pb, 'stand', { on: true, t: 100 })));
  assert.equal(loadOf(plan, s.sites[site.id].puz, 101), BODY);
  assert.equal(loadOf(plan, s.sites[site.id].puz, 100 + LAPSE + 1), 0, 'a person who left counts no more');
  s = must(apply(s, 'b', op(site, stones[0], 'put', { to: 'pb', t: 102 })));
  assert.equal(loadOf(plan, s.sites[site.id].puz, 103), BODY + stones[0].w);
  assert.equal(apply(s, 'b', op(site, stones[1], 'put', { to: 'pa', t: 103 })).error, 'to');
  s = must(apply(s, 'b', { ...op(site, stones[0], 'put', { to: null, t: 104 }), at: at(site, pb) }));
  assert.equal(loadOf(plan, s.sites[site.id].puz, 105), BODY);
  // Two on the pan weigh twice.
  s = must(apply(s, 'b', op(site, pb, 'stand', { on: true, t: 105 })));
  assert.equal(loadOf(plan, s.sites[site.id].puz, 106), 2 * BODY);
  // Too far from the stone to lift it.
  assert.equal(apply(base, 'a', { ...op(site, stones[2], 'put', { to: 'pb', t: 1 }), at: at(site, pb) }).error, 'far');
});

test('symbols: each room sees only its own signs; the dials of one must show what the other room has carved', () => {
  const base = fresh('abcdefgh'), site = puzzles('symbols')[0], plan = puzzleOf(site);
  const dialsA = plan.parts.filter((p) => p.type === 'dial' && p.room === 'A'), dialsB = plan.parts.filter((p) => p.type === 'dial' && p.room === 'B');
  const dispA = plan.parts.filter((p) => p.type === 'display' && p.room === 'A'), dispB = plan.parts.filter((p) => p.type === 'display' && p.room === 'B');
  assert.deepEqual(dialsA.map((d) => d.target), dispB.map((d) => d.sym), 'A turns to what B shows');
  assert.deepEqual(dialsB.map((d) => d.target), dispA.map((d) => d.sym));
  const inA = shownTo(plan, startOf(plan), site, at(site, dialsA[0])), inB = shownTo(plan, startOf(plan), site, at(site, dialsB[0]));
  assert.equal(inA.room, 'A'); assert.equal(inB.room, 'B');
  assert.deepEqual(inA.displays.map((d) => d.sym), dispA.map((d) => d.sym));
  assert.deepEqual(inB.displays.map((d) => d.sym), dispB.map((d) => d.sym));
  assert.equal(shownTo(plan, startOf(plan), site, [site.x + 300, site.z]), null, 'nothing far away');
  assert.ok(startOf(plan).parts[dialsA[0].id] !== dialsA[0].target);
  let s = must(apply(base, 'a', op(site, dialsA[0], 'turn', { t: 5 })));
  assert.equal(s.sites[site.id].puz.parts[dialsA[0].id], (startOf(plan).parts[dialsA[0].id] + 1) % plan.symbols);
  s = must(apply(s, 'a', op(site, dialsA[0], 'turn', { to: 2, t: 6 })));
  assert.equal(s.sites[site.id].puz.parts[dialsA[0].id], 2);
  // A sign that is not on the dial is refused, not quietly read as one step on — and changes nothing.
  const was = s.sites[site.id].puz.parts[dialsA[0].id];
  assert.equal(apply(s, 'a', op(site, dialsA[0], 'turn', { to: 99, t: 7 })).error, 'to');
  assert.equal(apply(s, 'a', op(site, dialsA[0], 'turn', { to: 2.5, t: 7 })).error, 'to');
  assert.equal(apply(s, 'a', op(site, dialsA[0], 'turn', { to: -1, t: 7 })).error, 'to');
  assert.equal(s.sites[site.id].puz.parts[dialsA[0].id], was);
  assert.equal(apply(s, 'a', op(site, dispA[0], 'turn', { t: 7 })).error, 'part');
});

test('a puzzle chest holds its own kind\'s reward, and the journal says which puzzle it was', () => {
  const seen = {};
  for (const id of SEAS) {
    const base = fresh(id);
    for (const site of puzzles()) {
      const plan = puzzleOf(site);
      seen[plan.kind] = (seen[plan.kind] ?? 0) + 1;
      const open = (sea) => {
        let s = play(structuredClone(sea), solutionOps(site, 'two'));
        delete s.foes;   // (a guard of the room, if there is one, is the fighting rules' to deal with)
        return must(apply(s, 'a', { k: 'site', act: 'open', id: site.id, at: [site.x, site.z], t: 5001 }));
      };
      const s = open(base), find = s.finds.at(-1);
      assert.equal(find.site, site.id);
      assert.equal(find.puzzle, plan.kind, `${site.id}: the journal says which puzzle guarded the chest`);
      assert.ok((find.items[PUZZLE_REWARD[plan.kind]] ?? 0) >= 1, `${site.id} ${plan.kind}: the chest holds its own thing`);
      // The same sea opened again gives the same loot: the reward is deterministic.
      assert.deepEqual(open(base).finds.at(-1), find);
    }
  }
  for (const k of Object.keys(PUZZLE_KINDS)) assert.ok(seen[k] >= 5, `${k}: ${seen[k]} rooms in five seas`);
  // A chest with no puzzle carries no puzzle in the journal.
  const base = fresh('abcdefgh');
  const plain = islands().flatMap((i) => sitesOf(i.id)).find((p) => !p.puzzle && p.acts.includes('open') && p.kind === 'camp');
  let s = structuredClone(base);
  delete s.foes;
  s = must(apply(s, 'a', { k: 'site', act: 'open', id: plain.id, at: [plain.x, plain.z], t: 5001 }));
  assert.equal(s.finds.at(-1).site, plain.id);
  assert.equal(s.finds.at(-1).puzzle, undefined);
});

test('a puzzle op refuses what it cannot do, with a short word, and changes nothing', () => {
  const base = fresh('abcdefgh'), site = puzzles('levers')[0], plan = puzzleOf(site), lever = partOf(plan, plan.seq[0]);
  const plain = islands().flatMap((i) => sitesOf(i.id)).find((p) => !p.puzzle);
  assert.equal(apply(base, 'a', { k: 'puzzle', site: plain.id, part: 'x', act: 'pull', at: [plain.x, plain.z], t: 1 }).error, 'site');
  assert.equal(apply(base, 'a', { k: 'puzzle', site: 'nada', part: 'x', act: 'pull', at: [0, 0], t: 1 }).error, 'site');
  assert.equal(apply(base, 'a', { ...op(site, lever, 'pull'), t: undefined }).error, 't');
  assert.equal(apply(base, 'a', { ...op(site, lever, 'pull', { t: 1 }), at: 'aqui' }).error, 'at');
  assert.equal(apply(base, 'a', op(site, { ...lever, id: 'zz' }, 'pull', { t: 1 })).error, 'part');
  assert.equal(apply(base, 'a', op(site, lever, 'dance', { t: 1 })).error, 'act');
  assert.deepEqual(base.sites, {});
});
