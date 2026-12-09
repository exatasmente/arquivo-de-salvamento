// The game side of exploration: places sighted and used, finds told, quests taken and followed, treasure dug for,
// puzzle rooms (explore-puzzle.js) and the tavern's table (explore-table.js). The rules are src/world/explore.js; this
// file only reads the state and sends ops, and hands the screens what to draw. game.js owns one of these and calls
// `tick` once a frame, `frame` for the things the look can rest on, `model` for the HUD and the book's pages.
//
//   const ex = createExplore({ G, me, state, seat, clock, send, say, sound, inv, icons, pushTitle, openBook, groundY, tableAt, townNear, ... })

import { sitesNear, siteById, sightedSites, KIND_NAMES, REACH, toWorld, puzzleOf, questLog, questsOf, placeQuestsOf, progressOf, QUEST_KINDS, PUZZLE_KINDS, warmth, clueSpot, bearingWord, storyLog, STORY, MAX_LOG } from '../world/explore.js';
import { portOf, portIds, pierHead, atPort } from '../world/trade.js';
import { islands, wrapDx, forward } from '../world/island.js';
import { dungeonOf, dungeonCaches, dungeonCacheAt } from '../world/dungeons.js';
import { ITEMS } from '../world/craft.js';
import { createPuzzles } from './explore-puzzle.js';
import { createTable } from './explore-table.js';

const nameOf = (k) => ITEMS[k]?.name ?? k;
const plural = (k, n) => (n > 1 ? `${n} ${nameOf(k)}` : nameOf(k));
const listItems = (items) => Object.entries(items ?? {}).filter(([, n]) => n > 0).map(([k, n]) => plural(k, n));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** What each refusal of a place's op says, in a few words. */
export const WHY = {
  site: 'Este lugar não é daqui.', at: 'Não deu.', t: 'Sem relógio.', far: 'Chegue mais perto.', act: 'Aqui isso não dá.', known: 'Já foi visto.', done: 'Já foi feito.',
  locked: 'Está trancado: a sala ou quem guarda o lugar ainda estão no caminho.', full: 'A mochila está cheia.', many: 'Não cabe mais.', empty: 'Não há mais nada aqui.',
  wait: 'Ainda não: espere um pouco.', water: 'Mergulhe na água rasa ao lado do casco.', ship: 'O navio precisa estar perto.', port: 'Esse porto não está aqui.',
  dig: 'Este tesouro está enterrado: é cavando que se acha.', tool: 'Falta a pá.', clue: 'Falta uma pista para saber onde cavar.', quente: 'Nada aqui, mas está quente.',
  morno: 'Nada aqui, mas está morno.', frio: 'Nada aqui: o chão está frio.', offer: 'Essa tarefa já passou.', have: 'Já está com vocês.', quest: 'Essa tarefa não está no diário.',
  early: 'Ainda falta fazer.', need: 'Falta trazer o que foi pedido.', foes: 'Ainda há perigo por perto.', dup: 'Vocês já têm esse mapa.', cargo: 'Falta a carga.',
};

export function createExplore(c) {
  const { G, me } = c;
  const A = {
    tried: new Map(), lastSight: 0, lastNear: 0, near: [], nearAt: null, findKeys: null, toasts: [], follow: null, handClue: null, board: null,
    solvedSeen: new Set(), lastFails: new Map(), digAt: 0, said: new Map(), questWas: new Map(),
  };
  const st = () => c.state();
  const pos2 = () => [me.pos[0], me.pos[2]];
  const say = (t) => c.say(t);
  const fail = (r, extra) => { const w = (extra && extra[r.error]) ?? WHY[r.error] ?? 'Não deu.'; say(w); c.sound('alerta', 0.25); return false; };
  /** Sends an op as the person standing here, now. */
  const put = (op) => c.send({ ...op, at: op.at ?? pos2(), t: c.clock() });
  const groundAt = (x, z, y) => (c.groundY(x, z) ?? y ?? 0);

  const puz = createPuzzles({ A, c, st, pos2, put, say, fail });
  const table = createTable({ A, c, st, pos2, put, say, fail });

  // ----- places sighted
  function sightFrom(spot, now) {
    for (const s of sitesNear(spot[0], spot[1], 330)) {
      if (st().sites?.[s.id]?.seen) continue;
      const k = A.tried.get(s.id);
      if (k !== undefined && now - k < 20000) continue;
      A.tried.set(s.id, now);
      const r = c.send({ k: 'site', act: 'sight', id: s.id, at: spot, t: c.clock() });
      if (r.ok) { c.pushTitle({ key: `site${s.id}`, cap: (KIND_NAMES[s.kind] ?? 'lugar').toUpperCase(), name: s.name, big: false }); c.sound('bip', 0.25); }
    }
  }
  function sight(now) {
    const s = st(); if (!s) return;
    sightFrom(pos2(), now);
    if (!s.slip && !(G.aboard && !G.inDin)) sightFrom([G.boat.x, G.boat.z], now);
  }

  /** On the platform of a tower or a lookout the world draws, the climb is sent by itself: the stair was the climbing. */
  function top(now) {
    const at = c.world?.siteAt?.(me.pos[0], me.pos[2], me.pos[1]);
    if (!at?.top || !at.site) return;
    const s = siteById(at.site.id ?? at.site); if (!s || !s.acts.includes('climb') || mineOf(s).done) return;
    const k = `top${s.id}`, last = A.tried.get(k); if (last !== undefined && now - last < 15000) return;
    A.tried.set(k, now); useSite(s, 'climb');
  }

  // ----- finds, told
  function finds() {
    const list = st().finds ?? [], key = (f) => `${f.t}:${f.site}:${f.seat}`;
    if (!A.findKeys) { A.findKeys = new Set(list.map(key)); return; }
    for (const f of list) {
      const k = key(f); if (A.findKeys.has(k)) continue;
      A.findKeys.add(k);
      const mine = f.seat === c.seat(), items = listItems(f.items), parts = [];
      if (f.puzzle) parts.push(PUZZLE_KINDS[f.puzzle]);
      if (f.coins) parts.push(`${f.coins} moedas`);
      parts.push(...items);
      if (f.piece) parts.push(`uma página da história (${STORY[f.piece - 1]?.title ?? f.piece})`);
      if (f.map) parts.push('um mapa');
      A.toasts.push({ at: performance.now(), head: mine ? 'Achado' : 'A outra pessoa achou', text: parts.join(' · ') || 'nada dessa vez', icons: [...(f.coins ? ['coin'] : []), ...Object.keys(f.items ?? {}), ...(f.piece ? ['paper'] : []), ...(f.map ? ['paper'] : [])] });
      c.sound('luz', 0.5);
    }
  }
  const gain = (head, coins, items) => {
    A.toasts.push({ at: performance.now(), head, text: [coins ? `${coins} moedas` : null, ...listItems(items)].filter(Boolean).join(' · '), icons: [...(coins ? ['coin'] : []), ...Object.keys(items ?? {})] });
    c.sound('luz', 0.5);
  };

  // ----- the places near me, as prompts
  /** The places within reach of where I stand, refreshed as I walk. */
  function near() {
    const p = pos2(), now = performance.now();
    if (A.nearAt && Math.hypot(wrapDx(p[0] - A.nearAt[0]), p[1] - A.nearAt[1]) < 2.5 && now - A.lastNear < 700) return A.near;
    A.nearAt = p; A.lastNear = now;
    A.near = sitesNear(p[0], p[1], 48);
    return A.near;
  }
  const siteDist = (s) => Math.hypot(wrapDx(s.x - me.pos[0]), s.z - me.pos[2]);
  const mineOf = (s) => st().sites?.[s.id] ?? {};

  function act(s, kind, extra = {}) {
    const r = put({ k: 'site', act: kind, id: s.id, ...extra });
    return r;
  }
  function useSite(s, kind, extra = {}) {
    const mine = mineOf(s);
    if (kind === 'climb') {
      const was = Object.keys(st().found ?? {}).length;
      const r = act(s, 'climb', { t: c.clock() });
      if (!r.ok) return fail(r, { done: 'Do alto já se viu tudo o que se podia ver.' });
      c.sound('luz', 0.6);
      c.pushTitle({ key: `climb${s.id}`, cap: 'DO ALTO', name: 'a carta se desenha', big: true });
      c.openBook('chart', { reveal: { x: s.x, z: s.z, found: Object.keys(st().found ?? {}).length - was } });
      return true;
    }
    if (kind === 'open') {
      const r = act(s, 'open');
      if (!r.ok) {
        if (r.error === 'locked' && s.puzzle) { say(`${puzzleOf(s)?.hint ?? WHY.locked}`); c.sound('alerta', 0.25); return false; }
        return fail(r, { done: 'Já foi aberto.', many: 'Vocês já seguram mapas demais.' });
      }
      c.sound('abrir', 0.7); return true;
    }
    if (kind === 'cache') {
      const r = act(s, 'cache', { room: extra.room });
      if (!r.ok) return fail(r, { done: 'Já foi aberto.', room: 'Aqui isso não dá.', act: 'Aqui isso não dá.' });
      c.sound('abrir', 0.7); return true;
    }
    if (kind === 'read') { const r = act(s, 'read'); if (!r.ok) return fail(r, { done: 'Já foi lido.', empty: 'As pedras já não dizem mais nada.' }); c.sound('luz', 0.4); say('Uma página da história: está no diário.'); return true; }
    if (kind === 'drink') { const r = act(s, 'drink'); if (!r.ok) return fail(r, { wait: 'Você já bebeu: espere um pouco.' }); c.sound('agua', 0.5); say('Água fresca.'); return true; }
    if (kind === 'embark') { const r = act(s, 'embark'); if (!r.ok) return fail(r, { ship: 'O navio está longe daqui: traga-o até a praia.', many: 'O navio já leva gente demais.', done: 'Já foi levado a bordo.' }); c.sound('chegou', 0.5); say('A bordo: leve-o a um porto.'); return true; }
    return false;
  }

  function siteEntries(out) {
    const s0 = st();
    for (const s of near()) {
      const d = siteDist(s), mine = mineOf(s);
      // A dungeon's chambers reach past the place's own radius: its far chamber is as far as its mouth.
      const reach = dungeonOf(s)?.entrance.z ?? s.r;
      if (d > reach + REACH - 1 || s.kind === 'buried') continue;
      const base = { kind: 'site', radius: clamp(0.9 + s.r * 0.12, 1.2, 3), reach: s.r + 8 };
      const top = [s.x, groundAt(s.x, s.z, s.y) + 1.1, s.z];
      const E = (id, at, word, fn, o = {}) => out.push({ ...base, ...o, id: `site:${s.id}:${id}`, at, word: `${s.name} · ${word}`, act: fn, target: o.target ?? { site: s.id, what: id === 'open' ? 'chest' : 'sign' }, thing: o.thing ?? (id === 'open' ? 'chest' : 'place') });
      if (s.acts.includes('climb')) E('climb', top, mine.done ? 'do alto já se viu tudo' : 'subir ao alto', () => useSite(s, 'climb'));
      if (s.acts.includes('read')) E('read', top, mine.done ? 'já lido' : 'ler a pedra', () => useSite(s, 'read'));
      if (s.acts.includes('drink')) E('drink', top, 'beber', () => useSite(s, 'drink'));
      if (s.acts.includes('embark')) {
        const q = placeQuestsOf(s0, s.id)[0], took = (s0.quests?.log ?? []).some((x) => q && x.id === q.id), aboard = (s0.passengers ?? []).includes(s.id);
        if (mine.landed !== undefined) { /* safe in port: nothing more */ }
        else if (aboard) E('embark', top, 'a bordo do navio', () => say('Leve-o a um porto.'));
        else if (q && !took) E('quest', top, 'ouvir o pedido', () => { const r = put({ k: 'quest', act: 'take', id: q.id }); if (r.ok) { say(`${q.title}: está no diário.`); c.sound('chegou', 0.5); } else fail(r, { many: 'O diário está cheio de tarefas.' }); });
        else E('embark', top, 'levar a bordo', () => useSite(s, 'embark'));
      } else if (s.acts.includes('open') && s.kind !== 'buried') {
        const plan = s.puzzle ? puzzleOf(s) : null, at = plan ? (() => { const w = toWorld(s, plan.chest.x, plan.chest.z); return [w.x, groundAt(w.x, w.z, s.y) + 0.6, w.z]; })() : top;
        const taken = mine.taken !== undefined;
        const locked = plan && !mine.puz?.solved;
        const name = s.kind === 'bottle' ? 'abrir a garrafa' : s.kind === 'wreck' ? 'mergulhar no casco' : s.kind === 'ruin' || s.kind === 'cave' || s.kind === 'shrine' ? 'abrir o baú' : 'abrir';
        if (taken) E('open', at, mine.dungeon?.cleared !== undefined ? 'masmorra limpa' : 'já esvaziado', () => say('Já foi aberto.'));
        else E('open', at, locked ? 'baú trancado' : name, () => useSite(s, 'open'), { act2: plan ? () => { say(plan.alone); } : null, verb2: plan ? 'dica' : null });
      }
      // A dungeon's chambers each hold one cache, opened once for a few coins and a thing.
      const dplan = dungeonOf(s);
      if (dplan) for (const c of dungeonCaches(dplan)) {
        if (mine.cache?.[c.room] !== undefined) continue;
        const at = dungeonCacheAt(dplan, c.room), w = toWorld(s, at.x, at.z);
        E(`cache${c.room}`, [w.x, groundAt(w.x, w.z, s.y) + 0.6, w.z], `abrir ${c.name}`, () => useSite(s, 'cache', { room: c.room }), { target: { site: s.id, part: `dungeon-cache-${c.room}` }, thing: 'cache' });
      }
      if (s.puzzle) puz.entries(s, out, groundAt);
    }
  }

  // ----- the port: the board's quests, the rewards, the castaways set ashore
  function portEntries(out) {
    const id = c.townNear?.(); if (id == null) return;
    const now = performance.now();
    if (A.portCache && A.portCache.id === id && now - A.portCache.at < 400) { out.push(...A.portCache.list); return; }
    const list = []; portBuild(id, list); A.portCache = { id, at: now, list }; out.push(...list);
  }
  function portBuild(id, out) {
    const s0 = st(), t = c.clock(), pt = c.townPoints?.(id); if (!pt) return;
    const offers = questsOf(s0, id, t);
    out.push({
      id: `board:${id}`, kind: 'site', at: [pt.board[0], pt.board[1] + 0.95, pt.board[2]], radius: 0.7, reach: 7, target: { town: id, what: 'board', i: 0 },
      word: offers.length ? `quadro de avisos · ver as tarefas (${offers.length})` : 'quadro de avisos · sem tarefas agora',
      act: () => { A.board = id; c.openBook('board', { port: id }); },
    });
    const ready = questLog(s0, t).filter((q) => q.progress.ready && ((q.where === 'any') || (q.where === 'dest' ? q.dest === id : q.from === id)));
    const sq = [pt.square[0], pt.square[1] + 1.3, pt.square[2]];
    if (ready.length) {
      out.push({
        id: `claim:${id}`, kind: 'site', at: sq, radius: 1.4, reach: 12, target: { town: id, what: 'sign' },
        word: ready.length === 1 ? `praça · receber: ${ready[0].title}` : `praça · receber as recompensas (${ready.length})`,
        act: () => { for (const q of ready) claim(q); },
      });
    }
    const pass = (s0.passengers ?? []).map(siteById).filter(Boolean);
    if (pass.length) {
      out.push({
        id: `land:${id}`, kind: 'site', at: [sq[0] + 1.2, sq[1], sq[2]], radius: 1.1, reach: 12, target: { town: id, what: 'sign' },
        word: `praça · desembarcar ${pass[0].name.replace(', o náufrago', '')}`,
        act: () => { const r = put({ k: 'site', act: 'land', id: pass[0].id, port: id }); if (r.ok) { say('A salvo, em terra firme.'); c.sound('chegou', 0.6); } else fail(r, { far: 'O navio precisa estar no cais.' }); },
      });
    }
  }
  function claim(q) {
    const id = c.townNear?.(), had = q.reward;
    const r = put({ k: 'quest', act: 'claim', id: q.id });
    if (r.ok) { gain(`Feito: ${q.title}`, had?.coins, had?.items); if (A.follow === q.id) A.follow = null; return true; }
    return fail(r, { far: 'O navio precisa estar no cais desse porto.', need: 'Falta trazer a relíquia.', full: 'A mochila não comporta a recompensa.' });
  }
  function takeQuest(offer, port) {
    const r = put({ k: 'quest', act: 'take', id: offer.id, port });
    if (!r.ok) return fail(r, { far: 'O navio precisa estar no cais deste porto.', many: `O diário só comporta ${MAX_LOG} tarefas.`, have: 'Essa tarefa já está com vocês.' });
    c.sound('chegou', 0.5); if (!A.follow) A.follow = offer.id; say(`Tarefa tomada: ${offer.title}`); return true;
  }
  function quit(q) { const r = put({ k: 'quest', act: 'quit', id: q.id }); if (r.ok) { if (A.follow === q.id) A.follow = null; c.sound('bip', 0.3); return true; } return fail(r); }

  // ----- digging for treasure
  const hasShovel = () => (c.inv().shovel ?? 0) > 0;
  const openClues = () => (st().clues ?? []).filter((x) => !x.done);
  function dig() {
    const w0 = warmth(st(), me.pos[0], me.pos[2]), found = w0 && w0.word === 'aqui' ? st().clues.find((x) => x.id === w0.clue)?.site : null;
    const r = put({ k: 'dig' });
    try { c.world?.siteDig?.([me.pos[0], me.pos[2]], r.ok && found ? { found } : {}); } catch { /* the world draws no hole */ }
    if (r.ok) { c.sound('colher', 0.7); return true; }
    c.sound(r.error === 'quente' || r.error === 'morno' || r.error === 'frio' ? 'colher' : 'alerta', 0.4);
    return fail(r);
  }
  /** What the use key does with a shovel in the pack and a clue held, where nothing else is in front of me. */
  function digCtx() {
    if (!st() || !hasShovel() || !openClues().length || G.aboard || G.swim || G.fly) return null;
    const e = [me.pos[0], me.pos[1] + 0.4, me.pos[2]];
    return { kind: 'thing', label: 'cavar aqui', entry: { word: 'chão · cavar aqui', at: e, radius: 0.8, act: () => dig() } };
  }

  // ----- following a quest
  function targetOf(q) {
    const s0 = st(), p = q.progress ?? progressOf(s0, q, c.clock());
    if (p.ready) {
      const port = q.where === 'dest' ? q.dest : q.from;
      const isl = port != null ? islands()[port] : null;
      if (isl) { const h = pierHead(isl); return { x: h.x, z: h.z, r: 40, name: portOf(s0, port)?.name ?? 'o porto', port: true }; }
      const here = (q.where === 'any') ? portIds(s0).map((i) => ({ i, d: Math.hypot(wrapDx(islands()[i].x - me.pos[0]), islands()[i].z - me.pos[2]) })).sort((a, b) => a.d - b.d)[0] : null;
      if (here) { const h = pierHead(islands()[here.i]); return { x: h.x, z: h.z, r: 40, name: portOf(s0, here.i)?.name ?? 'o porto', port: true }; }
    }
    if (q.kind === 'rescue' && s0.passengers?.includes(q.to?.site)) {
      const port = q.where === 'any' ? null : q.port;
      const isl = port != null ? islands()[port] : null; if (isl) { const h = pierHead(isl); return { x: h.x, z: h.z, r: 40, name: portOf(s0, port)?.name ?? 'o porto', port: true }; }
    }
    const to = q.to; if (!to || typeof to.x !== 'number') return null;
    return { x: to.x, z: to.z, r: to.r ?? 40, approx: Boolean(to.approx), name: q.title };
  }
  function followed() { const q = questLog(st(), c.clock()).find((x) => x.id === A.follow); return q ?? null; }
  function toggleFollow(q) { A.follow = A.follow === q.id ? null : q.id; c.sound('bip', 0.3); }

  // ----- the model the HUD and the book read
  function model() {
    const s0 = st(); if (!s0 || !G.started) return null;
    const now = performance.now(), out = {};
    A.toasts = A.toasts.filter((t) => now - t.at < 6500);
    const tt = A.toasts[0];
    if (tt) { const e = now - tt.at, a = clamp(Math.min(e / 300, (6500 - e) / 900), 0, 1); out.toast = { head: tt.head, text: tt.text, icons: tt.icons.slice(0, 5), a: Math.round(a * 20) / 20 }; }
    const fq = A.follow ? followed() : null;
    if (A.follow && !fq) A.follow = null;
    if (fq) {
      const tg = targetOf(fq);
      if (tg) {
        const dx = wrapDx(tg.x - me.pos[0]), dz = tg.z - me.pos[2], d = Math.hypot(dx, dz), f = forward(me.yaw, 0);
        const rel = Math.atan2(f[0] * dz - f[2] * dx, f[0] * dx + f[2] * dz);
        out.follow = { title: tg.port ? `${tg.name}` : fq.title, d: d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 50) * 50, rel: Math.round(rel * 20) / 20, here: d < tg.r, approx: tg.approx };
      }
    }
    if (hasShovel() && openClues().length && !G.aboard && !G.swim) { const w = warmth(s0, me.pos[0], me.pos[2]); if (w) out.warm = { word: w.word }; }
    const hc = A.handClue && (s0.clues ?? []).find((x) => x.id === A.handClue && !x.done);
    if (hc) out.hand = { id: hc.id, kind: hc.kind };
    else A.handClue = null;
    const room = puz.model(); if (room) out.room = room;
    if (table.open) out.table = true;
    return Object.keys(out).length ? out : null;
  }

  // ----- the chart's marks
  function marks() {
    const s0 = st(); if (!s0) return { places: [], quests: [] };
    const places = sightedSites(s0).filter((s) => !s.hidden).map((s) => {
      const m = s0.sites[s.id] ?? {};
      return { id: s.id, x: s.x, z: s.z, kind: s.kind, name: s.name, done: m.taken !== undefined || m.done !== undefined || m.landed !== undefined || m.cleared !== undefined || m.puz?.solved !== undefined };
    });
    const quests = questLog(s0, c.clock()).map((q) => { const tg = targetOf(q); return tg ? { id: q.id, x: tg.x, z: tg.z, r: tg.approx ? tg.r : 0, title: q.title, followed: q.id === A.follow, ready: q.progress.ready } : null; }).filter(Boolean);
    return { places, quests };
  }

  // ----- the frame
  let standAt = 0;
  function tick(now) {
    if (!G.started || !st() || G.passage) return;
    try { c.world?.sites?.(st()); } catch { /* the world draws places as untouched */ }
    if (now - A.lastSight > 450) { A.lastSight = now; sight(now); finds(); puz.watch(); top(now); }
    if (now - standAt > 180) { standAt = now; puz.stand(now); }
    table.tick(now);
  }
  function frame() {
    const out = [];
    if (!G.started || !st()) return out;
    siteEntries(out); portEntries(out); table.entries(out);
    // where the world says a thing's handle is (where its prompt and its pick sphere go), when it draws the thing
    let things = null; try { things = c.world?.siteThings?.(me.pos[0], me.pos[2], 14) ?? null; } catch { things = null; }
    if (things?.length) for (const e of out) {
      const tg = e.target; if (!tg?.site) continue;
      const t = things.find((q) => q.site === tg.site && (tg.part ? q.part === tg.part : e.thing === 'chest' ? q.kind === 'chest' : q.kind === 'place'));
      if (t?.at) { e.at = t.at; if (t.radius) e.radius = t.radius; if (t.reach) e.reach = Math.max(e.reach ?? 0, t.reach); }
    }
    return out;
  }

  return {
    tick, frame, model, marks, digCtx, dig, claim, takeQuest, quit, followed, toggleFollow, targetOf, hasShovel, openClues, puz, table,
    get follow() { return A.follow; }, set follow(v) { A.follow = v; },
    get handClue() { return A.handClue; }, set handClue(v) { A.handClue = v; },
    questLog: () => questLog(st(), c.clock()),
    /** Whether the ship lies where this quest is claimed. */
    atPort: (q) => { const s0 = st(); return q.where === 'any' ? portIds(s0).some((i) => atPort(s0, i)) : atPort(s0, q.where === 'dest' ? q.dest : q.from); },
    offers: (port) => questsOf(st(), port, c.clock()),
    story: () => ({ found: storyLog(st()), all: STORY }),
    sig: () => `${A.toasts.length}|${A.follow}`,
    kinds: QUEST_KINDS, bearingWord, clueSpot, A,
  };
}
