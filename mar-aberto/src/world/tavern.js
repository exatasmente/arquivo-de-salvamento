// The tavern's table: "moinho", the old game of the mill. A carved board of 24 points, nine pieces each, three in a row
// takes one of the other's; with three left a player may fly. Pure rules on a table (an object), the ops that sit down
// and play, and the keeper: a fair but beatable player for whoever sits alone. No hidden information.
import { rng, wrapDx } from './island.js';
import { portOf, squareOf } from './trade.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pt = (v) => Number.isInteger(v) && v >= 0 && v < 24;

export const POINTS = 24, STARTING = 9;
/** How far from the port's square the person may be to sit at its table (metres): the tavern stands on the square. */
export const TABLE_REACH = 220;
/** Plies without a take after which the game is a draw (when all the pieces are down). */
export const QUIET = 60;

/** The point of ring r (0 outer … 2 inner), place j (0 … 7 round the square from its top left, clockwise: even are corners). */
export const point = (r, j) => r * 8 + (j % 8);
/** The 16 mills: along each square (3 points) and across at the middles. */
export const LINES = [];
for (let r = 0; r < 3; r++) for (let j = 0; j < 8; j += 2) LINES.push([point(r, j), point(r, j + 1), point(r, j + 2)]);
for (let j = 1; j < 8; j += 2) LINES.push([point(0, j), point(1, j), point(2, j)]);
/** Each point's neighbours (the board's 32 edges). */
export const ADJ = Array.from({ length: 24 }, (_, i) => {
  const r = Math.floor(i / 8), j = i % 8, out = [point(r, j + 1), point(r, j + 7)];
  if (j % 2) { if (r > 0) out.push(point(r - 1, j)); if (r < 2) out.push(point(r + 1, j)); }
  return out.sort((a, b) => a - b);
});
/** Where a point is on a −3 … 3 grid (x east, y south), for drawing: the outer square is 3 out, the inner 1. */
export function pointXY(i) {
  const h = 3 - Math.floor(i / 8), j = i % 8, X = [-h, 0, h, h, h, 0, -h, -h], Y = [-h, -h, -h, 0, h, h, h, 0];
  return { x: X[j], y: Y[j] };
}

// ---- a table --------------------------------------------------------------------------------------------------------

/** An empty board, nine to place each; side 0 moves first. `players` are the seats ('a' | 'b') or null for the keeper. */
export const newTable = (record = { a: 0, b: 0, keeper: 0, draw: 0 }, games = 1) => ({
  cells: Array(24).fill(null), hand: [STARTING, STARTING], turn: 0, players: [null, null], removing: false, ply: 0, quiet: 0,
  over: null, last: null, games, record: { ...record }, t: 0,
});
export const onBoard = (t, side) => t.cells.reduce((n, c) => n + (c === side ? 1 : 0), 0);
/** All the pieces a side still has: on the board and in its hand. */
export const totalOf = (t, side) => t.hand[side] + onBoard(t, side);
/** Whether the point `p` is in a mill of `side`'s on these cells. */
export const millAt = (cells, side, p) => LINES.some((l) => l.includes(p) && l.every((q) => cells[q] === side));
/** What a side does next: 'place' (pieces in hand), 'fly' (three left), 'move' (one step along a line). */
export const phaseOf = (t, side) => (t.hand[side] > 0 ? 'place' : onBoard(t, side) === 3 ? 'fly' : 'move');

/** Every move a side has: [{ to }] to place, [{ from, to }] to move or fly. */
export function movesOf(t, side) {
  const out = [], phase = phaseOf(t, side);
  if (phase === 'place') { for (let i = 0; i < 24; i++) if (t.cells[i] === null) out.push({ to: i }); return out; }
  for (let i = 0; i < 24; i++) {
    if (t.cells[i] !== side) continue;
    if (phase === 'fly') { for (let j = 0; j < 24; j++) if (t.cells[j] === null) out.push({ from: i, to: j }); } else for (const j of ADJ[i]) if (t.cells[j] === null) out.push({ from: i, to: j });
  }
  return out;
}
/** The points `side` may take from the other after a mill: the pieces not in a mill, or all of them when every one is. */
export function takesOf(t, side) {
  const opp = 1 - side, all = [];
  for (let i = 0; i < 24; i++) if (t.cells[i] === opp) all.push(i);
  const free = all.filter((p) => !millAt(t.cells, opp, p));
  return free.length ? free : all;
}
/** The winner of a finished table: 0, 1, or null (a draw, or not over). */
export const winnerOf = (t) => (t.over ? t.over.win : null);

/** Makes a move on the table (no turn passes yet); true when it forms a mill. */
function put(t, side, mv) {
  if (mv.from === undefined || mv.from === null) t.hand[side]--; else t.cells[mv.from] = null;
  t.cells[mv.to] = side;
  return millAt(t.cells, side, mv.to);
}
/** Ends a turn: the turn passes, and the game is over if the next side has lost (too few pieces, none to move) or it is long drawn. */
function finish(t, side, mv, taken) {
  t.last = { side, ...(mv.from != null ? { from: mv.from } : {}), to: mv.to, ...(taken != null ? { take: taken } : {}) };
  t.removing = false; t.ply++;
  t.quiet = taken != null || t.hand[0] > 0 || t.hand[1] > 0 ? 0 : t.quiet + 1;
  const next = 1 - side;
  t.turn = next;
  if (totalOf(t, next) < 3) over(t, side, 'pecas');
  else if (t.hand[next] === 0 && movesOf(t, next).length === 0) over(t, side, 'bloqueio');
  else if (t.quiet >= QUIET) over(t, null, 'empate');
}
function over(t, win, why) {
  t.over = { win, why };
  const who = win === null ? 'draw' : t.players[win] ?? 'keeper';
  t.record[who] = (t.record[who] ?? 0) + 1;
}

// ---- the keeper --------------------------------------------------------------------------------------------------------

/**
 * What the tavern keeper does with his turn at `table` as `side`, with `seed` for his small mistakes: { from?, to, take? } or
 * null with no move. He always closes a mill he can, mostly stops one of the other's and steps back from leaving the way open,
 * likes to have two in a line, and takes a piece that breaks the other's. Now and then (about one turn in six) he does not look
 * at what the other threatens: a fair player, and one who can be beaten.
 */
export function keeperMove(table, side, seed) {
  const r = rng(((seed >>> 0) ^ Math.imul(table.ply + 1, 0x9e3779b1)) >>> 0), opp = 1 - side, lazy = r() < 0.17, t = table;
  const moves = movesOf(t, side);
  if (!moves.length) return null;
  let best = null;
  const twoOf = (cells, who, p) => LINES.filter((l) => l.includes(p) && l.filter((q) => q !== p && cells[q] === who).length === 2);
  for (const mv of moves) {
    const c = t.cells.slice();
    if (mv.from != null) c[mv.from] = null;
    c[mv.to] = side;
    let sc = r() * 14;
    const forms = millAt(c, side, mv.to);
    if (forms) sc += 100;
    // Stopping the other's mill: the point is the third of a line that has two of theirs.
    if (!lazy && LINES.some((l) => l.includes(mv.to) && l.every((q) => q === mv.to || t.cells[q] === opp))) sc += 55;
    // Leaving a point that stood in the way of one of their lines.
    if (!lazy && mv.from != null && LINES.some((l) => l.includes(mv.from) && l.filter((q) => q !== mv.from && t.cells[q] === opp).length === 2)) sc -= 40;
    // Two of mine in a line with the third free, and room to move.
    sc += LINES.filter((l) => l.includes(mv.to) && l.filter((q) => c[q] === side).length === 2 && l.some((q) => c[q] === null)).length * 7;
    sc += ADJ[mv.to].filter((q) => c[q] === null).length * 1.5;
    let take = null;
    if (forms) {
      let bt = -Infinity;
      for (const p of takesOf({ cells: c }, side)) {
        let v = r() * 6 + ADJ[p].filter((q) => c[q] === null).length;
        if (LINES.some((l) => l.includes(p) && l.filter((q) => q !== p && c[q] === opp).length === 2 && l.every((q) => q === p || c[q] !== side))) v += 14;
        if (v > bt) { bt = v; take = p; }
      }
    }
    if (!best || sc > best.sc) best = { sc, mv, take };
  }
  return { ...best.mv, ...(best.take != null ? { take: best.take } : {}) };
}
/** The keeper plays for a side with no person at it, as long as the other has one: here, his whole turn. */
function keeperTurns(t, seed) {
  for (let guard = 0; guard < 2 && !t.over && !t.removing && t.players[t.turn] === null && t.players[1 - t.turn] !== null; guard++) {
    const side = t.turn, mv = keeperMove(t, side, seed);
    if (!mv) break;
    const formed = put(t, side, mv);
    let taken = null;
    if (formed && mv.take != null) { t.cells[mv.take] = null; taken = mv.take; }
    finish(t, side, mv, taken);
  }
}

// ---- the ops --------------------------------------------------------------------------------------------------------

export const OPS = {
  /**
   * table { act, port, at: [x, z], t, … }: `sit` (take the table: the first begins a game, the other takes the free side; a game left
   * stands), `place { to }`, `move { from, to }`, `take { pt }` (after a mill), `resign` (give the game up), `leave` (get up; the game stands).
   */
  table(s, seat, op) {
    if (!portOf(s, op.port)) return 'port';
    if (!num(op.t)) return 't';
    if (!Array.isArray(op.at) || !op.at.every(num)) return 'at';
    const sq = squareOf(s, op.port);
    if (Math.hypot(wrapDx(op.at[0] - sq.x), op.at[1] - sq.z) > TABLE_REACH) return 'far';
    let t = s.tables[op.port];
    const seed = (s.seed ^ Math.imul(op.port + 1, 0x85ebca6b)) >>> 0;
    if (op.act === 'sit') {
      if (!t || t.over) { t = s.tables[op.port] = newTable(t?.record, (t?.games ?? 0) + 1); t.players[0] = seat; }
      else if (!t.players.includes(seat)) { const free = t.players.indexOf(null); if (free < 0) return 'seat'; t.players[free] = seat; }
      t.t = Math.round(op.t * 10) / 10;
      keeperTurns(t, seed);
      return;
    }
    if (!t) return 'table';
    const side = t.players.indexOf(seat);
    if (op.act === 'leave') { if (side < 0) return 'seat'; t.players[side] = null; t.t = Math.round(op.t * 10) / 10; return; }
    if (t.over) return 'over';
    if (side < 0) return 'seat';
    if (op.act === 'resign') { over(t, 1 - side, 'desistiu'); t.t = Math.round(op.t * 10) / 10; return; }
    if (t.turn !== side) return 'turn';
    if (op.act === 'take') {
      if (!t.removing) return 'notake';
      if (!pt(op.pt)) return 'point';
      if (t.cells[op.pt] !== 1 - side) return 'empty';
      if (!takesOf(t, side).includes(op.pt)) return 'mill';
      t.cells[op.pt] = null;
      finish(t, side, t.last, op.pt);
    } else if (op.act === 'place' || op.act === 'move') {
      if (t.removing) return 'mill';
      const phase = phaseOf(t, side);
      if (op.act === 'place') { if (phase !== 'place') return 'phase'; } else if (phase === 'place') return 'phase';
      if (!pt(op.to)) return 'point';
      if (t.cells[op.to] !== null) return 'taken';
      const mv = { to: op.to };
      if (op.act === 'move') {
        if (!pt(op.from)) return 'point';
        if (t.cells[op.from] !== side) return 'empty';
        if (phase === 'move' && !ADJ[op.from].includes(op.to)) return 'step';
        mv.from = op.from;
      }
      const formed = put(t, side, mv);
      if (formed && takesOf(t, side).length) { t.removing = true; t.last = { side, ...(mv.from != null ? { from: mv.from } : {}), to: mv.to }; } else finish(t, side, mv, null);
    } else return 'act';
    t.t = Math.round(op.t * 10) / 10;
    keeperTurns(t, seed);
  },
};
