// Puzzles for two: the rooms of the ruins, caves, shrines, standing stones and towers. Each is a small plan in the
// place's own frame (parts with positions and what they do), a state per part kept in `state.sites[id].puz`, ops to act on
// a part, and a pure `solved`. Every one can be done by one person alone, slower, and is made so that it always can be:
// the tests solve every one of several seas with `solutionOps`. Solved stays solved; the reward is the room's chest,
// and the chest surely holds the kind's own thing (treasure.js's PUZZLE_REWARD), written in the journal with the kind.
import { rng, seaCache, wrapDx } from './island.js';
import { siteById, hash, toWorld, toLocal } from './sites.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (a) => Array.isArray(a) && a.length === 2 && a.every(num) && Math.abs(a[0]) < 62000 && Math.abs(a[1]) < 12000;
const round = (v) => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = (v) => Math.round(v * 10) / 10;

export const PUZZLE_KINDS = { plates: 'placas e portas', levers: 'alavancas', mirrors: 'espelhos e luz', weights: 'pesos e contrapesos', symbols: 'símbolos' };
/** Seconds a person standing on a plate or a pan is counted for after the op that said so: the page says it again every few. */
export const LAPSE = 8;
/** What a person weighs on the weighing pan. */
export const BODY = 4;
/** The eight signs of the old people of the sea, as the levers and the dials show them. */
export const GLYPHS = ['sol', 'lua', 'onda', 'peixe', 'estrela', 'âncora', 'concha', 'vento'];

// ---- the room's frame --------------------------------------------------------------------------------------------

/** A room: half its width, its depth, and where its entrance is (z), from the place's radius. A point is (u, v): u to the right, v into the room. */
function frame(site) {
  const R = site.r, hw = 0.55 * R, depth = 1.1 * R, z0 = 0.55 * R;
  return { R, hw, depth, pt: (u, v) => ({ x: round(u), z: round(z0 - v) }) };
}

// ---- the plans ------------------------------------------------------------------------------------------------------

function platesPlan(site, r, tier) {
  const { hw, depth, pt } = frame(site), n = tier >= 3 ? 3 : 2, cd = depth / (n + 1), parts = [];
  for (let k = 0; k < n; k++) {
    const side = r() < 0.5 ? -1 : 1;
    parts.push({ id: `p${k}`, type: 'plate', ...pt(-side * (0.15 + r() * 0.3) * hw, (k + 0.5) * cd), r: 1.1, ch: k });
    parts.push({ id: `c${k}`, type: 'crate', ...pt(side * (0.45 + r() * 0.25) * hw, (k + 0.3) * cd), ch: k });
    parts.push({ id: `d${k}`, type: 'door', ...pt(0, (k + 1) * cd), w: round(hw * 2), opens: `p${k}`, ch: k });
  }
  return {
    kind: 'plates', parts, chest: pt(0, (n + 0.5) * cd),
    hint: n === 2 ? 'Uma placa de pedra no chão segura a porta aberta enquanto alguém está em cima dela. Do outro lado há outra.' : 'Cada sala tem uma placa que segura a porta seguinte; uma caixa pesada pode fazer o papel de uma pessoa.',
    alone: 'Empurre a caixa de cada sala para cima da placa dela: ela segura a porta sozinha.',
  };
}

function leversPlan(site, r, tier) {
  const { hw, depth, pt } = frame(site), n = tier + 2, glyphs = shuffle(r, GLYPHS.map((_, i) => i)).slice(0, n), parts = [];
  for (let i = 0; i < n; i++) parts.push({ id: `L${i}`, type: 'lever', ...pt(-hw * 0.8 + (hw * 1.6 * i) / (n - 1), depth * 0.3), glyph: glyphs[i] });
  const ins = pt(hw * 0.8, depth * 0.95);
  parts.push({ id: 'ins', type: 'inscription', ...ins, r: 3 });
  return {
    kind: 'levers', parts, seq: shuffle(r, parts.filter((p) => p.type === 'lever').map((p) => p.id)), chest: pt(-hw * 0.7, depth * 0.95),
    hint: 'Alavancas marcadas com sinais. A ordem em que se puxam está escrita numa alcova, longe delas: quem lê diz os sinais a quem puxa. Errar a ordem desfaz tudo.',
    alone: 'Leia a ordem na alcova, guarde os sinais, volte às alavancas e puxe-as na ordem.',
  };
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** What a mirror does to a beam going (dx, dz): state 0 is '/', state 1 is '\\'. East is +x, south is +z. */
export const reflect = (state, dx, dz) => (state === 0 ? [-dz, -dx] : [dz, dx]);
function mirrorsPlan(site, r, tier) {
  const { hw, pt } = frame(site), W = 7, H = 5, cell = round(Math.min(2.5, (2 * hw) / W)), K = tier + 1;
  const at = (c, row) => pt((c - (W - 1) / 2) * cell, (row + 0.5) * cell + 0.5);
  for (let attempt = 0; attempt < 200; attempt++) {
    let cur = [0, Math.floor(r() * H)], dir = [1, 0];
    const seen = new Set([cur.join()]), turns = [], src = cur.slice();
    const walk = (len) => { for (let i = 0; i < len; i++) { const n = [cur[0] + dir[0], cur[1] + dir[1]]; if (n[0] < 0 || n[0] >= W || n[1] < 0 || n[1] >= H || seen.has(n.join())) return false; cur = n; seen.add(n.join()); } return true; };
    let ok = true;
    for (let i = 0; i < K && ok; i++) {
      ok = walk(1 + Math.floor(r() * 3));
      if (!ok) break;
      const left = r() < 0.5, nd = left ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
      turns.push({ at: cur.slice(), state: reflect(0, dir[0], dir[1]).join() === nd.join() ? 0 : 1 });
      dir = nd;
    }
    if (!ok) continue;
    ok = walk(1 + Math.floor(r() * 3));
    if (!ok) continue;
    const target = cur.slice();
    if (K >= 3 && !(turns.some((t) => t.at[0] < W / 2) && turns.some((t) => t.at[0] >= W / 2))) continue;
    // A few mirrors that lead nowhere, off the beam's way.
    const decoys = [];
    for (let k = 0, want = tier; k < 40 && decoys.length < want; k++) { const c = [Math.floor(r() * W), Math.floor(r() * H)]; if (!seen.has(c.join()) && !decoys.some((d) => d.join() === c.join())) decoys.push(c); }
    const mirrors = [...turns.map((t) => ({ at: t.at, state: t.state })), ...decoys.map((c) => ({ at: c, state: Math.floor(r() * 2) }))];
    const parts = [
      { id: 'src', type: 'source', col: src[0], row: src[1], dir: [1, 0], ...at(src[0], src[1]) },
      { id: 'tgt', type: 'target', col: target[0], row: target[1], ...at(target[0], target[1]) },
      ...mirrors.map((m, i) => ({ id: `m${i}`, type: 'mirror', col: m.at[0], row: m.at[1], side: m.at[0] < W / 2 ? 0 : 1, ...at(m.at[0], m.at[1]) })),
    ];
    const plan = { kind: 'mirrors', grid: { cols: W, rows: H, cell }, parts, start: {}, chest: pt(0, H * cell + 2.2),
      hint: 'Uma fresta deixa entrar um fio de luz, e do outro lado há uma pedra que espera por ele. Os espelhos viram para um lado ou para o outro; metade deles fica do lado de cá da parede, metade do lado de lá.',
      alone: 'Vá virando os espelhos de um lado e do outro da parede, pela passagem, até a luz chegar à pedra.' };
    // The first state: every mirror as it was left, none solved. The solution is kept out of the plan.
    // Every mirror on the beam's way starts turned the wrong way, so both halves of the room have work; the others as they come.
    mirrors.forEach((m, i) => { plan.start[`m${i}`] = i < turns.length ? 1 - m.state : Math.floor(r() * 2); });
    const solution = Object.fromEntries(mirrors.map((m, i) => [`m${i}`, m.state]));
    for (let k = 0; k < mirrors.length && beamOf(plan, { parts: plan.start }).hit; k++) plan.start[`m${k}`] = 1 - plan.start[`m${k}`];
    if (beamOf(plan, { parts: plan.start }).hit || !beamOf(plan, { parts: solution }).hit) continue;
    return plan;
  }
  throw new Error('no mirror puzzle');
}
/** The beam of a mirror room as it stands: { path: [[col, row]…] (the cells it crosses), hit (it reaches the stone) }. */
export function beamOf(plan, puz) {
  const src = plan.parts.find((p) => p.type === 'source'), tgt = plan.parts.find((p) => p.type === 'target'), { cols, rows } = plan.grid;
  const mirrors = new Map(plan.parts.filter((p) => p.type === 'mirror').map((p) => [`${p.col},${p.row}`, p.id]));
  let [c, row] = [src.col, src.row], [dx, dz] = src.dir;
  const path = [[c, row]];
  for (let i = 0; i < 80; i++) {
    c += dx; row += dz;
    if (c < 0 || c >= cols || row < 0 || row >= rows) return { path, hit: false };
    path.push([c, row]);
    if (c === tgt.col && row === tgt.row) return { path, hit: true };
    const m = mirrors.get(`${c},${row}`);
    if (m) [dx, dz] = reflect(puz.parts[m] ?? 0, dx, dz);
  }
  return { path, hit: false };
}

function weightsPlan(site, r, tier) {
  const { hw, depth, pt } = frame(site), count = 5 + tier;
  for (let attempt = 0; attempt < 200; attempt++) {
    const w = Array.from({ length: count }, () => 1 + Math.floor(r() * 5)), sums = new Set([0]);
    for (const x of w) for (const s of [...sums]) sums.add(s + x);
    // A load that the stones make alone, and that the stones make less a person.
    const loads = [...sums].filter((s) => s >= 9 && sums.has(s - BODY));
    if (!loads.length) continue;
    const load = loads[Math.floor(r() * loads.length)];
    const parts = [
      { id: 'pa', type: 'pan', ...pt(-hw * 0.55, depth * 0.45), r: 1.3, load },
      { id: 'pb', type: 'pan', ...pt(hw * 0.55, depth * 0.45), r: 1.3 },
      ...w.map((x, i) => ({ id: `s${i}`, type: 'stone', ...pt(-hw * 0.85 + (hw * 1.7 * i) / (count - 1), depth * 0.82), w: x })),
    ];
    return {
      kind: 'weights', parts, load, chest: pt(0, depth * 0.1),
      hint: `Um prato carregado com ${load} de peso segura a laje. O outro prato pesa o que se puser nele, e uma pessoa em cima pesa ${BODY}. Quando os dois pratos se igualam, a laje sobe.`,
      alone: 'Sem ninguém no prato, carregue só as pedras, até pesarem tanto quanto o outro lado.',
    };
  }
  throw new Error('no weights puzzle');
}
/** The weight on the free pan: the stones on it and the persons standing on it (counted for LAPSE seconds). */
export function loadOf(plan, puz, t) {
  let n = 0;
  for (const p of plan.parts) if (p.type === 'stone' && puz.parts[p.id]?.on === 'pb') n += p.w;
  for (const [, at] of Object.entries(puz.parts.pb?.by ?? {})) if (t - at < LAPSE) n += BODY;
  return n;
}

function symbolsPlan(site, r, tier) {
  const { hw, pt } = frame(site), n = tier + 2, S = 6, parts = [], sa = [], sb = [];
  for (let i = 0; i < n; i++) { sa.push(Math.floor(r() * S)); sb.push(Math.floor(r() * S)); }
  const u = (side, i) => side * (0.2 * hw + (0.7 * hw * (i + 0.5)) / n);
  for (let i = 0; i < n; i++) {
    parts.push({ id: `PA${i}`, type: 'display', room: 'A', ...pt(u(-1, i), 1.1), sym: sa[i] });
    parts.push({ id: `PB${i}`, type: 'display', room: 'B', ...pt(u(1, i), 1.1), sym: sb[i] });
    parts.push({ id: `DA${i}`, type: 'dial', room: 'A', ...pt(u(-1, i), 3.6), target: sb[i] });
    parts.push({ id: `DB${i}`, type: 'dial', room: 'B', ...pt(u(1, i), 3.6), target: sa[i] });
  }
  const start = {};
  for (const p of parts) if (p.type === 'dial') start[p.id] = (p.target + 1 + Math.floor(r() * (S - 1))) % S;
  return {
    kind: 'symbols', parts, start, symbols: S, chest: pt(0, frame(site).depth * 0.9),
    hint: 'Duas salas separadas por uma parede, cada uma com sinais gravados e com discos que giram. Os discos de uma sala devem mostrar o que a outra sala tem gravado, e só se vê o que está na própria sala.',
    alone: 'Anote os sinais de uma sala, passe pela abertura ao fundo, gire os discos, e vá e volte até todos baterem.',
  };
}

function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const MAKE = { plates: platesPlan, levers: leversPlan, mirrors: mirrorsPlan, weights: weightsPlan, symbols: symbolsPlan };
/** The plan of a place's puzzle (null when it holds none), made once and kept with the sea. */
export function puzzleOf(site) {
  if (!site?.puzzle) return null;
  const cache = (seaCache().puzzles ??= new Map());
  let plan = cache.get(site.id);
  if (!plan) {
    plan = MAKE[site.puzzle](site, rng(hash(`${site.id}:puzzle`)), clamp(site.tier, 1, 3));
    plan.site = site.id; plan.w = round(2 * 0.55 * site.r); plan.d = round(1.1 * site.r);
    cache.set(site.id, plan);
  }
  return plan;
}
export const partOf = (plan, id) => plan.parts.find((p) => p.id === id) ?? null;

// ---- the state ------------------------------------------------------------------------------------------------------

/** What a puzzle's state is before anyone has touched it. */
export function startOf(plan) {
  const parts = {};
  switch (plan.kind) {
    case 'plates': for (const p of plan.parts) { if (p.type === 'plate') parts[p.id] = { by: {} }; else if (p.type === 'crate') parts[p.id] = { on: null }; } break;
    case 'weights': parts.pb = { by: {} }; for (const p of plan.parts) if (p.type === 'stone') parts[p.id] = { on: null }; break;
    case 'mirrors': case 'symbols': Object.assign(parts, plan.start); break;
    default: break;
  }
  const out = { parts };
  if (plan.kind === 'levers') Object.assign(out, { progress: 0, down: {}, fails: 0 });
  return out;
}
/** The state of a place's puzzle in a sea: what the two did, or how it was left. */
export const puzOf = (state, plan) => state.sites?.[plan.site]?.puz ?? startOf(plan);

/** Whether a plate is held at `t`: a person standing on it (counted for LAPSE) or a crate on it. */
export function activeAt(plan, puz, plateId, t) {
  for (const p of plan.parts) if (p.type === 'crate' && puz.parts[p.id]?.on === plateId) return true;
  return Object.values(puz.parts[plateId]?.by ?? {}).some((at) => t - at < LAPSE);
}
/** Whether a door is open at `t`: the plate that holds it is held. */
export const doorOpen = (plan, puz, doorId, t) => activeAt(plan, puz, partOf(plan, doorId).opens, t);

/** Whether the arrangement is solved at `t` (a pure look at the parts; the op latches it into `puz.solved`). */
export function solved(plan, puz, t) {
  switch (plan.kind) {
    case 'plates': return activeAt(plan, puz, `p${plan.parts.filter((p) => p.type === 'plate').length - 1}`, t);
    case 'levers': return puz.progress === plan.seq.length;
    case 'mirrors': return beamOf(plan, puz).hit;
    case 'weights': return loadOf(plan, puz, t) === plan.load;
    case 'symbols': return plan.parts.every((p) => p.type !== 'dial' || puz.parts[p.id] === p.target);
    default: return false;
  }
}

// ---- what is in sight ---------------------------------------------------------------------------------------------

/** The order the levers are pulled in, written in the alcove: only for someone standing in it. { seq: [leverId], glyphs: [name] } or null. */
export function inscriptionAt(plan, site, at) {
  if (plan.kind !== 'levers') return null;
  const ins = partOf(plan, 'ins'), w = toWorld(site, ins.x, ins.z);
  if (Math.hypot(wrapDx(at[0] - w.x), at[1] - w.z) > ins.r) return null;
  return { seq: plan.seq.slice(), glyphs: plan.seq.map((id) => GLYPHS[partOf(plan, id).glyph]) };
}
/** What one sees of a symbols room from where one stands: only one's own room. { room, displays: [{ id, sym, name }], dials: [{ id, value, name }] } or null. */
export function shownTo(plan, puz, site, at) {
  if (plan.kind !== 'symbols') return null;
  const l = toLocal(site, at[0], at[1]);
  if (Math.abs(l.x) > site.r * 0.7 || Math.abs(l.z) > site.r) return null;
  const room = l.x < 0 ? 'A' : 'B', mine = plan.parts.filter((p) => p.room === room);
  return {
    room,
    displays: mine.filter((p) => p.type === 'display').map((p) => ({ id: p.id, sym: p.sym, name: GLYPHS[p.sym] })),
    dials: mine.filter((p) => p.type === 'dial').map((p) => ({ id: p.id, value: puz.parts[p.id], name: GLYPHS[puz.parts[p.id]] })),
  };
}

// ---- the ops --------------------------------------------------------------------------------------------------------

/** Where a part is now: a crate or a stone lies where it was put. */
function placeOf(plan, puz, part) {
  if (part.type === 'crate' || part.type === 'stone') { const on = puz.parts[part.id]?.on; if (on) return partOf(plan, on); }
  return part;
}
const reachOf = (part) => (part.type === 'plate' || part.type === 'pan' ? part.r + 0.9 : part.type === 'mirror' ? 2.6 : 2.4);
/** The chamber of plates is gated by the door before it: a person in chamber k got there through door k − 1. */
const gate = (plan, puz, ch, t) => (ch > 0 && !doorOpen(plan, puz, `d${ch - 1}`, t) ? 'door' : null);
/** Takes a person off every plate and pan (one stands in one place). */
function stepOff(puz, seat) { for (const v of Object.values(puz.parts)) if (v?.by) delete v.by[seat]; }

const ACT = {
  plates: {
    stand(plan, puz, seat, op, part) {
      if (part.type !== 'plate') return 'part';
      if (op.on === false) { delete puz.parts[part.id].by[seat]; return; }
      const why = gate(plan, puz, part.ch, op.t);
      if (why) return why;
      stepOff(puz, seat);
      puz.parts[part.id].by[seat] = r1(op.t);
    },
    push(plan, puz, seat, op, part) {
      if (part.type !== 'crate') return 'part';
      const why = gate(plan, puz, part.ch, op.t);
      if (why) return why;
      if (op.to === null || op.to === undefined) { puz.parts[part.id].on = null; return; }
      const to = partOf(plan, op.to);
      if (!to || to.type !== 'plate' || to.ch !== part.ch) return 'to';
      puz.parts[part.id].on = to.id;
    },
  },
  levers: {
    pull(plan, puz, seat, op, part) {
      if (part.type !== 'lever') return 'part';
      if (puz.down[part.id]) return 'down';
      if (plan.seq[puz.progress] === part.id) { puz.down[part.id] = 1; puz.progress++; delete puz.wrong; } else { puz.progress = 0; puz.down = {}; puz.fails++; puz.wrong = part.id; }
    },
  },
  mirrors: {
    turn(plan, puz, seat, op, part) {
      if (part.type !== 'mirror') return 'part';
      puz.parts[part.id] = op.to === 0 || op.to === 1 ? op.to : 1 - puz.parts[part.id];
    },
  },
  weights: {
    stand(plan, puz, seat, op, part) {
      if (part.id !== 'pb') return 'part';
      if (op.on === false) { delete puz.parts.pb.by[seat]; return; }
      stepOff(puz, seat);
      puz.parts.pb.by[seat] = r1(op.t);
    },
    put(plan, puz, seat, op, part) {
      if (part.type !== 'stone') return 'part';
      if (op.to !== null && op.to !== undefined && op.to !== 'pb') return 'to';
      puz.parts[part.id].on = op.to === 'pb' ? 'pb' : null;
    },
  },
  symbols: {
    turn(plan, puz, seat, op, part) {
      if (part.type !== 'dial') return 'part';
      // A dial is turned one step on, or set straight to a sign — but a sign that is not on the dial is refused, not
      // quietly read as one step on.
      if (op.to !== null && op.to !== undefined) {
        if (!Number.isInteger(op.to) || op.to < 0 || op.to >= plan.symbols) return 'to';
        puz.parts[part.id] = op.to;
      } else puz.parts[part.id] = (puz.parts[part.id] + 1) % plan.symbols;
    },
  },
};

export const OPS = {
  /** puzzle { site, part, act, at: [x, z], t, … }: act on a part of a place's room (see the contract note for each act). */
  puzzle(s, seat, op) {
    const site = siteById(op.site), plan = site && puzzleOf(site);
    if (!plan) return 'site';
    if (!num(op.t)) return 't';
    if (!pos(op.at)) return 'at';
    const mine = (s.sites[site.id] ??= {}), puz = (mine.puz ??= startOf(plan));
    if (puz.solved !== undefined) return 'solved';
    const part = partOf(plan, op.part);
    if (!part) return 'part';
    const act = ACT[plan.kind][op.act];
    if (!act) return 'act';
    const where = placeOf(plan, puz, part), w = toWorld(site, where.x, where.z);
    if (Math.hypot(wrapDx(op.at[0] - w.x), op.at[1] - w.z) > reachOf(part)) return 'far';
    const why = act(plan, puz, seat, op, part);
    if (why) return why;
    if (solved(plan, puz, op.t)) puz.solved = r1(op.t);
  },
};

// ---- the solver (the tests', and a hint's) -------------------------------------------------------------------------

/** A subset of `ws` (indices) that sums to `target`, or null. */
function subsetOf(ws, target) {
  const best = new Map([[0, []]]);
  ws.forEach((w, i) => { for (const [s, ix] of [...best]) if (!best.has(s + w)) best.set(s + w, [...ix, i]); });
  return best.get(target) ?? null;
}
/**
 * How a room is solved, as ops: [{ seat, dt, op }] with `dt` seconds after the first. `mode` 'two' (both: `a` and `b`, each
 * doing what only one can at once) or 'alone' (`a` does it all). The ops carry no `t`: the caller adds its clock to `dt`.
 */
export function solutionOps(site, mode = 'two') {
  const plan = puzzleOf(site), out = [];
  const w = (part) => { const p = toWorld(site, part.x, part.z); return [p.x, p.z]; };
  const add = (seat, part, act, extra = {}, dt = out.length) => out.push({ seat, dt, op: { k: 'puzzle', site: site.id, part: part.id, act, at: w(part), ...extra } });
  const two = mode === 'two';
  switch (plan.kind) {
    case 'plates': {
      const n = plan.parts.filter((p) => p.type === 'plate').length, P = (k) => partOf(plan, `p${k}`), C = (k) => partOf(plan, `c${k}`);
      if (!two) { for (let k = 0; k < n; k++) add('a', C(k), 'push', { to: `p${k}` }); break; }
      add('a', P(0), 'stand', { on: true });
      for (let k = 1; k < n - 1; k++) add('b', C(k), 'push', { to: `p${k}` });
      add('b', P(n - 1), 'stand', { on: true });
      break;
    }
    case 'levers': for (const id of plan.seq) add('a', partOf(plan, id), 'pull'); break;
    case 'mirrors': {
      // The fewest turns that bring the light to the stone; the last one that does ends the room, so the rest are not sent.
      const ms = plan.parts.filter((p) => p.type === 'mirror');
      let best = null;
      for (let bits = 0; bits < 1 << ms.length; bits++) {
        const want = Object.fromEntries(ms.map((m, i) => [m.id, (bits >> i) & 1]));
        if (!beamOf(plan, { parts: want }).hit) continue;
        const flips = ms.filter((m) => plan.start[m.id] !== want[m.id]);
        if (!best || flips.length < best.flips.length) best = { want, flips };
      }
      const now = { ...plan.start };
      for (const m of best.flips) {
        if (beamOf(plan, { parts: now }).hit) break;
        now[m.id] = best.want[m.id];
        add(two ? (m.side === 0 ? 'a' : 'b') : 'a', m, 'turn', { to: now[m.id] });
      }
      break;
    }
    case 'weights': {
      const stones = plan.parts.filter((p) => p.type === 'stone'), pick = subsetOf(stones.map((s) => s.w), plan.load - (two ? BODY : 0));
      if (two) add('a', partOf(plan, 'pb'), 'stand', { on: true });
      for (const i of pick) add(two ? 'b' : 'a', stones[i], 'put', { to: 'pb' });
      break;
    }
    case 'symbols': for (const p of plan.parts) if (p.type === 'dial' && plan.start[p.id] !== p.target) add(two ? (p.room === 'A' ? 'a' : 'b') : 'a', p, 'turn', { to: p.target }); break;
    default: break;
  }
  return out;
}
