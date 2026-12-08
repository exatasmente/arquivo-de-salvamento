// Quests: what a port's board offers beside freight, built from the real places and ports of this sea within a sensible
// range, and the log the two keep. Pure and deterministic: the same for both people, turning with the board's clock.
import { rng, islands, islandsNear, areas, wrapDx } from './island.js';
import { BOARD_EVERY, FREIGHT_RANGE, portOf, portIds, atPort, levelOf, pierHead, between } from './trade.js';
import { CARRY, countIn, give, take } from './craft.js';
import { siteById, sitesOf, hash, distTo } from './sites.js';
import { bearingWord, holdClue } from './treasure.js';
import { foesCleared, siteFoesOf } from './foes.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (a) => Array.isArray(a) && a.length === 2 && a.every(num);
const HOME_ISLANDS = 26;
/** How many quests the two may carry at once. */
export const MAX_LOG = 6;

/** The kinds of quest: the word for each. */
export const QUEST_KINDS = {
  find: 'achar um lugar', fetch: 'trazer uma coisa', letter: 'levar uma carta', passage: 'levar um passageiro', rescue: 'resgatar um náufrago',
  chart: 'desenhar um mar', hunt: 'caçar uma fera', clear: 'limpar um acampamento', treasure: 'seguir um mapa',
};
/** The weights of each kind on a board, before what a sea cannot offer is left out. */
const WEIGHT = { find: 3, fetch: 2, letter: 3, passage: 1.2, rescue: 2, chart: 2, hunt: 1.5, clear: 1, treasure: 1.5 };
const FIND_KINDS = new Set(['ruin', 'cave', 'tower', 'lookout', 'shrine', 'stones', 'spring', 'wreck', 'camp']);
const FETCH_KINDS = new Set(['ruin', 'cave', 'wreck', 'shrine', 'camp']);
const SEAS = new Set(['mar', 'golfo', 'baía', 'oceano', 'canal', 'estreito']);
/** How far from the board's port a place or sea may be for a quest (metres): near enough to sail there, far enough to be a trip. */
const RANGE = { near: 500, far: 6500 };

const km = (m) => (m / 1000).toFixed(1).replace('.', ',');
const five = (n) => Math.max(5, Math.round(n / 5) * 5);
const dirOf = (from, x, z) => bearingWord(Math.round(Math.atan2(wrapDx(x - from.x), -(z - from.z)) * 180 / Math.PI));
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nameOfPort = (state, id) => portOf(state, id)?.name ?? `ilha ${islands()[id]?.name}`;
const epochOf = (t) => Math.floor(t / BOARD_EVERY);

/** The two's own quests, as a sea has them from its first day. */
export const initQuests = () => ({ log: [], taken: {}, done: 0 });

/** Whether it is across the seam from the other: the lanes are not drawn that way. */
const acrossSeam = (a, b) => Math.abs(islands()[a].x - islands()[b].x) > 20480;

// ---- offers ------------------------------------------------------------------------------------------------------

/** The places within the range of a port's pier head: every island near, its places, nearest first. */
function placesNear(head, kinds, within = RANGE.far) {
  const out = [];
  for (const isl of islandsNear(head.x, head.z, within)) for (const p of sitesOf(isl.id)) {
    const d = distTo(p, head.x, head.z);
    if (d >= RANGE.near && d <= within && (!kinds || kinds.has(p.kind))) out.push({ p, d });
  }
  return out.sort((a, b) => a.d - b.d || (a.p.id < b.p.id ? -1 : 1));
}
/** A spot said to within a few hundred metres: what a quest says of a place the two have not seen. */
const vague = (x, z) => ({ x: Math.round(x / 250) * 250, z: Math.round(z / 250) * 250, r: 350, approx: true });
const placeAt = (state, p) => (state.sites?.[p.id]?.seen ? { x: p.x, z: p.z, r: p.r + 20 } : vague(p.x, p.z));

/** The quest a kind makes at this port at this turn of the board, or null when the sea has none to give of it. */
function build(state, port, kind, r, id, epoch) {
  const head = pierHead(islands()[port]), pn = portOf(state, port).name, level = levelOf(state, port);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const base = { id, kind, port, from: port, where: 'from' };
  const rare = (tier) => (tier >= 2 && r() < 0.35 ? { [pick(['pearl', 'amber', 'silver', 'lens'])]: 1 } : {});
  const to = (p) => ({ island: p.island, site: p.id, ...placeAt(state, p) });
  switch (kind) {
    case 'find': {
      const c = placesNear(head, FIND_KINDS).filter(({ p }) => !state.sites?.[p.id]?.seen);
      if (!c.length) return null;
      const { p, d } = pick(c.slice(0, 12));
      return { ...base, title: `Achar ${p.name}`, text: `Contam de um lugar, ${p.name}, a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}. Ninguém voltou para dizer onde fica ao certo: vá ver com seus próprios olhos.`, to: to(p), dist: Math.round(d), tier: p.tier, reward: { coins: five(40 + d / 15 + p.tier * 30), items: rare(p.tier) } };
    }
    case 'fetch': {
      const c = placesNear(head, FETCH_KINDS).filter(({ p }) => state.sites?.[p.id]?.taken === undefined);
      if (!c.length) return null;
      const { p, d } = pick(c.slice(0, 12));
      return { ...base, title: `Uma relíquia de ${p.name}`, text: `Dizem que ${p.name}, a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}, guarda uma relíquia antiga. Quem a trouxer de lá é bem pago. A arca só cede ${p.puzzle ? 'a quem resolver a sala' : 'a quem a abrir'}.`, to: to(p), dist: Math.round(d), tier: p.tier, reward: { coins: five(70 + d / 12 + p.tier * 40), items: rare(p.tier) } };
    }
    case 'letter':
    case 'passage': {
      if (kind === 'passage' && level < 2) return null;
      const dests = portIds(state).filter((o) => o !== port && (o < HOME_ISLANDS || state.found?.[o]) && between(port, o) <= FREIGHT_RANGE && between(port, o) >= RANGE.near && !acrossSeam(port, o));
      if (!dests.length) return null;
      const dest = pick(dests), far = between(port, dest), h = pierHead(islands()[dest]);
      const word = kind === 'letter' ? `Esta carta é para ${nameOfPort(state, dest)}, a uns ${km(far)} km ${dirOf(head, h.x, h.z)}. Quem a entrega leva também a gratidão de quem escreveu.` : `Uma pessoa precisa ir a ${nameOfPort(state, dest)}, a uns ${km(far)} km ${dirOf(head, h.x, h.z)}, e não tem barco. Leve-a até lá, com um pouco de conversa pelo caminho.`;
      return { ...base, where: 'dest', dest, title: kind === 'letter' ? `Uma carta para ${nameOfPort(state, dest)}` : `Uma passagem para ${nameOfPort(state, dest)}`, text: word, to: { island: dest, port: dest, x: Math.round(h.x), z: Math.round(h.z), r: 120 }, dist: Math.round(far), tier: 0, reward: { coins: five((kind === 'letter' ? 25 : 55) + far / 30), items: {} } };
    }
    case 'rescue': {
      const c = placesNear(head, new Set(['castaway'])).filter(({ p }) => { const st = state.sites?.[p.id]; return st?.taken === undefined && st?.landed === undefined; });
      if (!c.length) return null;
      const { p, d } = pick(c.slice(0, 8));
      return { ...base, title: `Resgatar ${p.name.replace(', o náufrago', '')}`, text: `Um náufrago, ${p.name.replace(', o náufrago', '')}, foi visto a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}. Traga-o até aqui, são e salvo.`, to: to(p), dist: Math.round(d), tier: p.tier, reward: { coins: five(80 + d / 10), items: rare(p.tier) } };
    }
    case 'chart': {
      const c = areas().filter((a) => a.id > 0 && SEAS.has(a.kind) && !state.areas?.[a.id]).map((a) => ({ a, d: Math.hypot(wrapDx(a.x - head.x), a.z - head.z) })).filter(({ d }) => d >= 800 && d <= RANGE.far + 500).sort((p, q) => p.d - q.d || p.a.id - q.a.id);
      if (!c.length) return null;
      const { a, d } = pick(c.slice(0, 10));
      return { ...base, title: `Desenhar ${a.kind === 'baía' ? 'a' : 'o'} ${a.name}`, text: `Ninguém entregou ainda o desenho d${a.kind === 'baía' ? 'a' : 'o'} ${a.name}, a uns ${km(d)} km ${dirOf(head, a.x, a.z)} de ${pn}. Navegue até lá, e o nome entra no mapa.`, to: { island: null, area: a.id, x: Math.round(a.x), z: Math.round(a.z), r: 400, approx: true }, dist: Math.round(d), tier: 0, reward: { coins: five(60 + d / 14), items: {} } };
    }
    case 'hunt':
    case 'clear': {
      if (state.foes === undefined) return null;
      const c = placesNear(head, new Set([kind === 'hunt' ? 'lair' : 'pirate'])).filter(({ p }) => !state.sites?.[p.id]?.cleared && siteFoesOf(state, p.id, epoch * BOARD_EVERY).length > 0);
      if (!c.length) return null;
      const { p, d } = pick(c.slice(0, 8));
      return { ...base, title: kind === 'hunt' ? `Caçar a fera de ${p.name}` : `Limpar ${p.name}`, text: kind === 'hunt' ? `Uma fera mora em ${p.name}, a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}, e ninguém dorme direito. Acabe com ela.` : `Piratas armaram ${p.name}, a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}. Mande-os embora de lá.`, to: to(p), dist: Math.round(d), tier: p.tier, reward: { coins: five((kind === 'hunt' ? 120 : 160) + p.tier * 70 + d / 20), items: rare(Math.max(2, p.tier)) } };
    }
    case 'treasure': {
      const held = new Set((state.clues ?? []).map((c) => c.site));
      const c = placesNear(head, new Set(['buried'])).filter(({ p }) => !state.sites?.[p.id]?.taken && !held.has(p.id));
      if (!c.length) return null;
      const { p, d } = pick(c.slice(0, 8));
      return { ...base, title: 'Um mapa velho', text: `Tenho um mapa desbotado de um tesouro enterrado a uns ${km(d)} km ${dirOf(head, p.x, p.z)} de ${pn}. Leve-o, ache o lugar e cave. O que achar é seu; pelo trabalho, eu pago também.`, to: { island: p.island, site: p.id, ...vague(p.x, p.z) }, dist: Math.round(d), tier: p.tier, reward: { coins: five(50 + p.tier * 30), items: {} } };
    }
    default: return null;
  }
}

/** The offers of a port at one turn of the board, whatever has been taken. */
function offersOf(state, port, epoch) {
  if (!portOf(state, port)) return [];
  const level = levelOf(state, port), r = rng(hash(`${state.seed}:quests:${port}:${epoch}`)), out = [], n = 2 + (level >= 3 ? 1 : 0);
  const kinds = Object.keys(WEIGHT);
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 8; tries++) {
      let pick = r() * kinds.reduce((a, k) => a + WEIGHT[k], 0), kind = kinds[0];
      for (const k of kinds) { pick -= WEIGHT[k]; if (pick < 0) { kind = k; break; } }
      if (out.some((o) => o.kind === kind) && tries < 4) continue;
      const q = build(state, port, kind, r, `q${port}.${epoch}.${i}`, epoch);
      if (q) { out.push(q); break; }
    }
  }
  return out;
}
/** What a port's board offers in quests at the clock `t`: the same for both people, the ones taken or carried left out. */
export function questsOf(state, port, t) {
  const q = state.quests ?? initQuests();
  return offersOf(state, port, epochOf(t)).filter((o) => q.taken[o.id] === undefined && !q.log.some((l) => l.id === o.id));
}
/** A quest of that id on a port's board now or in the stretch just past (so a click is not lost as the board turns), or null. */
export function questOf(state, port, id, t) {
  const e = epochOf(t);
  return offersOf(state, port, e).find((o) => o.id === id) ?? offersOf(state, port, e - 1).find((o) => o.id === id) ?? null;
}
/** The quest a place gives by itself: a castaway asks to be put ashore at any port. Null when there is none. */
export function placeQuestsOf(state, siteId) {
  const p = siteById(siteId), st = state.sites?.[siteId];
  if (!p || p.kind !== 'castaway' || st?.landed !== undefined) return [];
  const name = p.name.replace(', o náufrago', '');
  return [{ id: `site.${p.id}`, kind: 'rescue', port: null, from: null, where: 'any', title: `Levar ${name} a um porto`, text: `${name} está preso nesta praia e só quer pôr os pés num porto, qualquer um. Leve-o a bordo.`, to: { island: p.island, site: p.id, x: p.x, z: p.z, r: p.r + 20 }, dist: 0, tier: p.tier, reward: { coins: 25 + 10 * p.tier, items: {} } }];
}

// ---- the log -----------------------------------------------------------------------------------------------------

/** How far along a quest is: { ready, have, need, text, at: where it is claimed ('from' | 'dest' | 'any') }. */
export function progressOf(state, q, t) {
  const st = state.sites?.[q.to?.site] ?? {};
  const out = (ready, have, need, text) => ({ ready, have, need, text, at: q.where });
  switch (q.kind) {
    case 'find': return out(Boolean(st.seen), st.seen ? 1 : 0, 1, st.seen ? 'Achado: volte ao porto.' : 'Ainda não viram o lugar.');
    case 'fetch': return out(Boolean(q.have), q.have ? 1 : 0, 1, q.have ? 'A relíquia está com vocês: volte ao porto.' : 'Falta abrir a arca do lugar.');
    case 'letter':
    case 'passage': return out(true, 1, 1, `Levar até ${q.title.replace(/^Uma (carta|passagem) para /, '')}.`);
    case 'rescue': { const done = q.where === 'any' ? st.landed !== undefined : st.landed === q.port; return out(done, done ? 1 : 0, 1, done ? 'Está a salvo.' : st.taken !== undefined ? 'Está a bordo: leve-o ao porto.' : 'Ainda na praia.'); }
    case 'chart': { const done = Boolean(state.areas?.[q.to.area]); return out(done, done ? 1 : 0, 1, done ? 'O mar entrou no mapa: volte ao porto.' : 'Falta chegar a esse mar.'); }
    case 'hunt':
    case 'clear': { const done = Boolean(st.cleared) || (num(t) && foesCleared(state, q.to.site, t)); return out(done, done ? 1 : 0, 1, done ? 'Está feito: volte ao porto.' : 'Ainda não está feito.'); }
    case 'treasure': { const done = state.sites?.[q.to.site]?.taken !== undefined; return out(done, done ? 1 : 0, 1, done ? 'O tesouro foi achado: volte ao porto.' : 'Falta cavar onde o mapa diz.'); }
    default: return out(false, 0, 1, '');
  }
}
/** The log with each quest's progress: [{ ...quest, progress }]. */
export const questLog = (state, t) => (state.quests?.log ?? []).map((q) => ({ ...q, progress: progressOf(state, q, t) }));

/** A place's chest was opened: a quest that asked for a relic from it now has one. Called by explore.js. */
export function onOpen(s, seat, site) {
  for (const q of s.quests.log) if (q.kind === 'fetch' && q.to.site === site.id && !q.have) { q.have = true; give(s.hold, { relic: 1 }); }
}

const where = (s, q) => (q.where === 'any' ? portIds(s).some((id) => atPort(s, id)) : q.where === 'dest' ? atPort(s, q.dest) : atPort(s, q.from));

export const OPS = {
  /**
   * quest { act: 'take' | 'quit' | 'claim', id, port?, t, at? }. `take` at a port's board (`port`, `t`) or at the place that gives it
   * (`id` 'site.<id>', `at`); `quit` lets one go; `claim` pays a quest that is done when the person is where it is claimed.
   */
  quest(s, seat, op) {
    const log = s.quests.log;
    if (op.act === 'take') {
      let offer;
      if (typeof op.id === 'string' && op.id.startsWith('site.')) {
        const site = siteById(op.id.slice(5));
        if (!site || !pos(op.at) || distTo(site, op.at[0], op.at[1]) > site.r + 8) return 'far';
        offer = placeQuestsOf(s, site.id)[0];
      } else {
        if (!num(op.t)) return 't';
        if (!portOf(s, op.port)) return 'port';
        offer = questOf(s, op.port, op.id, op.t);
        if (offer && !atPort(s, op.port)) return 'far';
      }
      if (!offer) return 'offer';
      if (log.some((q) => q.id === offer.id) || s.quests.taken[offer.id] !== undefined) return 'have';
      if (log.length >= MAX_LOG) return 'many';
      if (offer.kind === 'treasure') { const why = holdClue(s, offer.to.site, 'map', op.t); if (why) return why; }
      log.push({ ...offer, got: Math.round((op.t ?? 0) * 10) / 10 });
      s.quests.taken[offer.id] = op.t != null ? epochOf(op.t) : 0;
      // The turns of the board long gone are forgotten.
      if (num(op.t)) for (const k of Object.keys(s.quests.taken)) if (k[0] === 'q' && s.quests.taken[k] < epochOf(op.t) - 2) delete s.quests.taken[k];
      return;
    }
    const i = log.findIndex((q) => q.id === op.id);
    if (i < 0) return 'quest';
    const q = log[i];
    if (op.act === 'quit') { log.splice(i, 1); return; }
    if (op.act !== 'claim') return 'act';
    if (!progressOf(s, q, op.t).ready) return 'early';
    if (!where(s, q)) return 'far';
    // A relic is carried back in a hand, the boat's hold or the other's: it is given up here.
    const bag = q.kind === 'fetch' ? [s.inv[seat], s.inv[seat === 'a' ? 'b' : 'a'], s.hold].find((b) => b.relic > 0) : null;
    if (q.kind === 'fetch' && !bag) return 'need';
    if (countIn(s.inv[seat]) + countIn(q.reward.items) - (bag === s.inv[seat] ? 1 : 0) > CARRY) return 'full';
    if (bag) take(bag, { relic: 1 });
    s.coins += q.reward.coins;
    give(s.inv[seat], q.reward.items);
    s.quests.done++;
    log.splice(i, 1);
  },
};
