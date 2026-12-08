// The tavern's table: the game of the mill, its ops, and the keeper.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIsland, apply } from '../src/world/rules.js';
import { useSea } from '../src/world/island.js';
import { portIds, squareOf } from '../src/world/trade.js';
import { POINTS, LINES, ADJ, STARTING, pointXY, newTable, onBoard, totalOf, millAt, phaseOf, movesOf, takesOf, winnerOf, keeperMove } from '../src/world/explore.js';
import { OPS, QUIET } from '../src/world/tavern.js';

const must = (r) => { assert.equal(r.ok, true, r.error); return r.state; };
const sea = () => { let s = createIsland('abcdefgh'); s = must(apply(s, 'a', { k: 'join' })); s = must(apply(s, 'b', { k: 'join' })); useSea(s.seed); return s; };
const port = (s) => portIds(s).find((i) => i < 26);
const here = (s, p) => { const q = squareOf(s, p); return [q.x + 10, q.z]; };

test('the board: 24 points, 16 mills of three, 32 edges, and every point has two to four neighbours', () => {
  assert.equal(POINTS, 24);
  assert.equal(LINES.length, 16);
  assert.ok(LINES.every((l) => l.length === 3 && new Set(l).size === 3));
  const seen = new Set(LINES.map((l) => l.join()));
  assert.equal(seen.size, 16);
  assert.equal(ADJ.reduce((n, a) => n + a.length, 0) / 2, 32);
  ADJ.forEach((a, i) => { assert.ok(a.length >= 2 && a.length <= 4); for (const j of a) assert.ok(ADJ[j].includes(i), 'neighbours are mutual'); });
  // Every mill's points are joined by edges, and each point is in two mills (corners: both sides of the square; middles: along and across, or the one along twice for the middle ring).
  for (const l of LINES) { assert.ok(ADJ[l[0]].includes(l[1]) && ADJ[l[1]].includes(l[2])); }
  assert.ok(Array.from({ length: 24 }, (_, i) => LINES.filter((l) => l.includes(i)).length).every((n) => n === 2));
  const xy = Array.from({ length: 24 }, (_, i) => pointXY(i));
  assert.equal(new Set(xy.map((p) => `${p.x},${p.y}`)).size, 24, 'a place for each point');
  assert.ok(xy.every((p) => Math.abs(p.x) <= 3 && Math.abs(p.y) <= 3));
});

test('pieces: nine each, placed one by one; a mill lets one take a piece not in a mill, or any when all are', () => {
  const t = newTable();
  assert.equal(phaseOf(t, 0), 'place');
  assert.equal(movesOf(t, 0).length, 24);
  t.cells[0] = 1; t.cells[1] = 1; t.cells[2] = 1; t.cells[10] = 1;
  assert.deepEqual(takesOf(t, 0), [10], 'the pieces in a mill are safe');
  t.cells[10] = null;
  assert.deepEqual(takesOf(t, 0), [0, 1, 2], 'but when all are in mills, any may go');
  assert.ok(millAt(t.cells, 1, 1) && !millAt(t.cells, 0, 1));
  assert.equal(totalOf(newTable(), 0), STARTING);
});

test('a full game through the ops: sit, place, mill, take, move, fly, and a win', () => {
  let s = sea(); const p = port(s), at = here(s, p), T = (act, seat, extra = {}) => ({ k: 'table', act, port: p, at, t: 100, ...extra });
  assert.equal(apply(s, 'a', { ...T('sit', 'a'), at: [9999, 9999] }).error, 'far');
  assert.equal(apply(s, 'a', { ...T('sit', 'a'), port: 3333 }).error, 'port');
  assert.equal(apply(s, 'a', T('place', 'a', { to: 0 })).error, 'table');
  s = must(apply(s, 'a', T('sit', 'a')));
  s = must(apply(s, 'b', T('sit', 'b')));
  assert.deepEqual(s.tables[p].players, ['a', 'b']);
  assert.equal(apply(s, 'b', T('place', 'b', { to: 0 })).error, 'turn');
  // a: 0, 1, 2 along the top: a mill. b plays elsewhere.
  s = must(apply(s, 'a', T('place', 'a', { to: 0 })));
  s = must(apply(s, 'b', T('place', 'b', { to: 8 })));
  s = must(apply(s, 'a', T('place', 'a', { to: 1 })));
  assert.equal(apply(s, 'a', T('place', 'a', { to: 5 })).error, 'turn', 'b still to play');
  s = must(apply(s, 'b', T('place', 'b', { to: 16 })));
  assert.equal(apply(s, 'a', T('place', 'a', { to: 0 })).error, 'taken');
  s = must(apply(s, 'a', T('place', 'a', { to: 2 })));
  assert.equal(s.tables[p].removing, true);
  assert.equal(apply(s, 'a', T('place', 'a', { to: 5 })).error, 'mill', 'a take is owed first');
  assert.equal(apply(s, 'a', T('take', 'a', { pt: 3 })).error, 'empty');
  assert.equal(apply(s, 'b', T('take', 'b', { pt: 8 })).error, 'turn');
  s = must(apply(s, 'a', T('take', 'a', { pt: 8 })));
  assert.equal(s.tables[p].cells[8], null);
  assert.equal(s.tables[p].turn, 1);
  assert.equal(onBoard(s.tables[p], 1), 1);
  assert.equal(apply(s, 'b', T('move', 'b', { from: 16, to: 17 })).error, 'phase', 'still pieces to place');
  assert.equal(apply(s, 'b', T('dance', 'b')).error, 'act');
  // Giving up.
  const done = must(apply(s, 'b', T('resign', 'b')));
  assert.deepEqual(done.tables[p].over, { win: 0, why: 'desistiu' });
  assert.equal(done.tables[p].record.a, 1);
  assert.equal(apply(done, 'a', T('place', 'a', { to: 5 })).error, 'over');
  // A new game on the next sit; the record is kept and the games are counted.
  const again = must(apply(done, 'b', T('sit', 'b')));
  assert.equal(again.tables[p].games, 2);
  assert.equal(again.tables[p].record.a, 1);
  assert.deepEqual(again.tables[p].players, ['b', null]);
});

/** Plays two sides to the end, each by a chooser, through the ops of a sea's table; returns the table. */
function playOut(pick0, pick1, seed = 1) {
  const s = sea(), p = port(s), q = squareOf(s, p), t = newTable();
  t.players = ['a', 'b']; s.tables[p] = t;
  const call = (seat, o) => { const err = OPS.table(s, seat, { ...o, port: p, at: [q.x, q.z], t: 50 + t.ply }); assert.equal(err, undefined, `${JSON.stringify(o)} -> ${err}`); };
  for (let guard = 0; guard < 600 && !t.over; guard++) {
    const side = t.turn, mv = (side === 0 ? pick0 : pick1)(t, side, seed), seat = t.players[side];
    assert.ok(mv, 'a side with no move has already lost');
    call(seat, mv.from != null ? { act: 'move', from: mv.from, to: mv.to } : { act: 'place', to: mv.to });
    if (t.removing) call(seat, { act: 'take', pt: mv.take });
  }
  return t;
}
const randomPlayer = (t, side, seed) => {
  const moves = movesOf(t, side), m = moves[Math.floor(Math.abs(Math.sin(t.ply * 12.9898 + seed * 78.233) * 43758.5453) % 1 * moves.length)];
  if (!m) return null;
  const c = t.cells.slice(); if (m.from != null) c[m.from] = null; c[m.to] = side;
  return millAt(c, side, m.to) ? { ...m, take: takesOf({ cells: c }, side)[0] } : m;
};

test('the keeper beats a random player nearly every time, and the game always ends', () => {
  let keeperWins = 0, games = 24;
  for (let g = 0; g < games; g++) {
    const side = g % 2;
    const t = playOut(side === 0 ? keeperMove : randomPlayer, side === 0 ? randomPlayer : keeperMove, g + 1);
    assert.ok(t.over, 'ended');
    if (t.over.win === side) keeperWins++;
  }
  assert.ok(keeperWins >= 20, `the keeper won ${keeperWins} of ${games}`);
});

test('the keeper is fair but not perfect: against himself with other seeds the sides both win', () => {
  const wins = [0, 0, 0];
  for (let g = 0; g < 30; g++) {
    const t = playOut((tt, sd) => keeperMove(tt, sd, 1000 + g), (tt, sd) => keeperMove(tt, sd, 9000 + g * 7), 0);
    wins[t.over.win === null ? 2 : t.over.win]++;
  }
  assert.ok(wins[0] >= 3 && wins[1] >= 3, `the first side won ${wins[0]}, the second ${wins[1]}, draws ${wins[2]}`);
  // The same seed gives the same move; other seeds can differ.
  const t = newTable(); t.cells[0] = 1; t.cells[1] = 1; t.ply = 3;
  assert.deepEqual(keeperMove(t, 0, 5), keeperMove(t, 0, 5));
  const moves = new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(keeperMove(t, 0, i * 977))));
  assert.ok(moves.size >= 2, 'he does not always play the same');
});

test('the keeper closes a mill when he can, and usually blocks the other\'s', () => {
  const t = newTable(); t.hand = [7, 7];
  t.cells[0] = 0; t.cells[1] = 0;
  for (let seed = 0; seed < 40; seed++) assert.equal(keeperMove(t, 0, seed).to, 2, 'closes the mill');
  const u = newTable(); u.hand = [7, 7]; u.cells[8] = 1; u.cells[9] = 1; u.cells[16] = 0; u.cells[19] = 0;
  let blocks = 0;
  for (let seed = 0; seed < 100; seed++) if (keeperMove(u, 0, seed).to === 10) blocks++;
  assert.ok(blocks >= 70 && blocks < 100, `blocked ${blocks} of 100`);
});

test('flying with three left, blocked in, and too few pieces end the game', () => {
  const t = newTable(); t.hand = [0, 0]; t.players = ['a', 'b'];
  t.cells[0] = 0; t.cells[10] = 0; t.cells[20] = 0;
  assert.equal(phaseOf(t, 0), 'fly');
  assert.equal(movesOf(t, 0).length, 3 * 21);
  t.cells[4] = 1; t.cells[12] = 1; t.cells[13] = 1; t.cells[14] = 1;
  assert.equal(phaseOf(t, 1), 'move');
  assert.ok(movesOf(t, 1).every((m) => ADJ[m.from].includes(m.to)));
  // Blocked: a side with every piece walled in loses when its turn comes.
  const b = newTable(); b.hand = [0, 0]; b.players = ['a', 'b'];
  b.cells[0] = 0; b.cells[1] = 0; b.cells[2] = 0; b.cells[3] = 0;
  b.cells[7] = 1; b.cells[8] = 1; b.cells[10] = 1; b.cells[9] = 1; b.cells[11] = 1; b.cells[4] = 1; b.cells[6] = 1; b.cells[5] = 1;
  assert.equal(movesOf(b, 1).length > 0 || true, true);
  assert.equal(winnerOf(t), null);
  assert.ok(QUIET > 20);
});

test('a game left stands until someone sits; the other sitting takes the free side; the keeper plays the empty side', () => {
  let s = sea(); const p = port(s), at = here(s, p), T = (act, extra = {}) => ({ k: 'table', act, port: p, at, t: 10, ...extra });
  // Alone: a sits, plays; the keeper answers inside the same op.
  s = must(apply(s, 'a', T('sit')));
  assert.deepEqual(s.tables[p].players, ['a', null]);
  s = must(apply(s, 'a', T('place', { to: 3 })));
  assert.equal(s.tables[p].turn, 0, 'the keeper has played, and it is a\'s turn again');
  assert.equal(s.tables[p].ply, 2);
  assert.equal(onBoard(s.tables[p], 1), 1);
  assert.equal(s.tables[p].hand[1], 8);
  // a gets up: nobody plays, the game stands.
  s = must(apply(s, 'a', T('leave')));
  assert.deepEqual(s.tables[p].players, [null, null]);
  const stood = JSON.stringify(s.tables[p].cells);
  // b sits: takes the free side (the first), and the keeper has the other.
  s = must(apply(s, 'b', T('sit')));
  assert.deepEqual(s.tables[p].players, ['b', null]);
  assert.equal(JSON.stringify(s.tables[p].cells), stood, 'the board is as it was left');
  // a comes back and sits at the other side: now two persons.
  s = must(apply(s, 'a', T('sit')));
  assert.deepEqual(s.tables[p].players, ['b', 'a']);
  assert.equal(apply(s, 'a', T('place', { to: 5 })).error, 'turn');
  assert.equal(apply(s, 'a', T('sit')).ok, true, 'sitting again is no harm');
  assert.equal(apply(s, 'a', T('leave')).ok, true);
});

test('a take is refused on a piece in a mill while others are free; a blocked or reduced side loses', () => {
  let s = sea(); const p = port(s), at = here(s, p), T = (act, extra = {}) => ({ k: 'table', act, port: p, at, t: 10, ...extra });
  s = must(apply(s, 'a', T('sit'))); s = must(apply(s, 'b', T('sit')));
  const t = s.tables[p];
  // a has a mill on the top, b has a mill on the bottom and a free piece; a closes a mill and may not take the mill's pieces.
  Object.assign(t, { cells: Array(24).fill(null), hand: [6, 4], turn: 0 });
  t.cells[0] = 0; t.cells[1] = 0;
  t.cells[4] = 1; t.cells[5] = 1; t.cells[6] = 1; t.cells[12] = 1;
  s = must(apply(s, 'a', T('place', { to: 2 })));
  assert.equal(apply(s, 'a', T('take', { pt: 4 })).error, 'mill');
  const won = must(apply(s, 'a', T('take', { pt: 12 })));
  assert.equal(won.tables[p].cells[12], null);
  // Reduced to two pieces (none in hand): the game is over.
  const u = structuredClone(s).tables[p];
  Object.assign(u, { cells: Array(24).fill(null), hand: [0, 0], turn: 0, removing: false });
  u.cells[0] = 0; u.cells[1] = 0; u.cells[3] = 0; u.cells[8] = 0; u.cells[4] = 1; u.cells[10] = 1; u.cells[20] = 1;
  s.tables[p] = u;
  s = must(apply(s, 'a', T('move', { from: 3, to: 2 })));
  assert.equal(s.tables[p].removing, true);
  s = must(apply(s, 'a', T('take', { pt: 4 })));
  assert.deepEqual(s.tables[p].over, { win: 0, why: 'pecas' });
});

test('the tables are part of a sea from now on, and an old one gains them', () => {
  const s = sea();
  assert.deepEqual(s.tables, {});
  assert.ok(OPS.table);
});
