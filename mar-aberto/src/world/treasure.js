// Treasure: maps and bottles with a clue each, the shovel and the dig, what a chest holds by how wild the place is, and the
// twelve pieces of a long story of the sea that the finds keep. Pure and deterministic.
import { rng, islands, shoreOf, wrapDx, wrapX } from './island.js';
import { CARRY, countIn, give } from './craft.js';
import { siteById, sitesNear, hash, distTo } from './sites.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const pos = (a) => Array.isArray(a) && a.length === 2 && a.every(num) && Math.abs(a[0]) < 62000 && Math.abs(a[1]) < 12000;
/** The length of a pace, metres. */
export const PACE = 0.75;
/** How near the spot a shovel finds it; and how near is warm, and lukewarm. */
export const DIG = 3.5, WARM = 12, MILD = 40;
/** How many clues the two may hold at once, and how long the journal of finds is. */
export const MAX_CLUES = 8, MAX_FINDS = 20;

// ---- the story ------------------------------------------------------------------------------------------------------

/** "O que o mar guarda": twelve pieces of a long story, found one by one in chests, ruins and wrecks. Original. */
export const STORY = [
  { n: 1, title: 'Fuligem', text: 'Anselma desenhou o primeiro mapa aos nove anos, no fundo de uma panela, com o dedo sujo de fuligem. Disse ao irmão Telmo que o mar era grande demais para caber numa folha, e que por isso ia aprender a dobrá-lo.' },
  { n: 2, title: 'A promessa', text: 'Telmo ficou com o farol da ponta, e ela com o barco. Combinaram que de cada terra que ela desenhasse viria um sinal: uma carta numa garrafa, uma pedra marcada, um nó de corda na boia da barra.' },
  { n: 3, title: 'O primeiro cabo', text: 'Na primeira costa que mediu sozinha, Anselma aprendeu que a maré mente: o que a baixa mostra, a cheia esconde. Passou a desenhar sempre duas linhas, uma para cada humor do mar, e a escrever em cima: "confira com os pés".' },
  { n: 4, title: 'A tempestade', text: 'Três dias de temporal levaram o mastro e metade das cartas. Ela escreveu o que lembrava no remo, com a ponta de uma faca, e amarrou o remo ao peito para que o mapa não fosse embora sem ela.' },
  { n: 5, title: 'O náufrago', text: 'Numa praia sem nome encontrou um homem que tinha esquecido o próprio nome. Anselma lhe deu um, emprestado de um peixe, e ele deu a ela a única coisa que guardava: um jeito de dormir de olhos abertos, para ouvir o vento mudar.' },
  { n: 6, title: 'As pedras', text: 'Havia pedras de pé numa colina, e a sombra delas media o ano inteiro. Anselma copiou o desenho sem entender, e só muito depois percebeu que não eram um relógio: eram uma pergunta, e cada sombra pedia uma resposta de duas pessoas.' },
  { n: 7, title: 'A calmaria', text: 'Onze dias sem vento. Nesse silêncio ela começou a ouvir o mapa, como se as linhas tivessem peso e murmurassem umas para as outras. Foi aí que decidiu que o mapa não seria de lugares, e sim de encontros.' },
  { n: 8, title: 'A carta de Telmo', text: 'A resposta do irmão veio na garrafa mais amassada de todas. "Acendo a lamparina na hora em que você chegaria, todos os dias. Não é para guiar você. É para o escuro saber que alguém está esperando."' },
  { n: 9, title: 'O erro de propósito', text: 'Num canto da carta Anselma errou de propósito: pôs uma ilha onde não havia nada, para que ninguém a procurasse no lugar onde ela guardava o que importava. Quem sabe ler um mapa sabe que todo mapa mente um pouco, por gentileza.' },
  { n: 10, title: 'A ilha que não existe', text: 'Acabou chegando lá. Era uma praia pequena com um banco de madeira virado para o mar, duas canecas e uma lâmpada apagada. Não havia ninguém, e mesmo assim parecia que alguém tinha acabado de sair.' },
  { n: 11, title: 'O último desenho', text: 'O último desenho não tem costa nem rumo. Tem o homem que esqueceu o nome, o irmão com a lamparina, o peixe que emprestou o nome, a colina das sombras, e uma linha fina ligando todos, como a que se faz entre dois pontos quando se carrega uma coisa a quatro mãos.' },
  { n: 12, title: 'O que o mar guarda', text: 'O mar guarda o que lhe dão com cuidado. Anselma deixou o mapa aberto sobre o banco, pesado com duas canecas, e foi embora a remo. Se você leu até aqui, ele agora é seu: acenda a lamparina na hora em que alguém chegaria, e não pergunte para quem.' },
];
/** The pieces the two have found, in the story's order: [{ n, title, text }]. */
export const storyLog = (state) => (state.story ?? []).slice().sort((a, b) => a - b).map((n) => STORY[n - 1]).filter(Boolean);
/** The next piece a find brings: from where the find's own number points, the first the two do not have yet; 0 when they have all. */
export function pieceFor(state, key) {
  const have = new Set(state.story ?? []);
  for (let i = 0; i < STORY.length; i++) { const n = (hash(key) + i) % STORY.length + 1; if (!have.has(n)) return n; }
  return 0;
}

// ---- clues ---------------------------------------------------------------------------------------------------------

export const COMPASS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
/** The word for a bearing (whole degrees clockwise from north). */
export const bearingWord = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const spotOf = (site) => ({ x: site.x, z: site.z });

/**
 * What a map or a bottle says about a buried treasure, from the treasure's place alone (so it is always the same one):
 * a named place with a bearing and paces, or a drawn stretch of coast with a mark.
 */
export function clueOf(buried, kind = 'map', t = 0) {
  const c = { id: `c.${buried.id}`, kind, site: buried.id, how: 'coast', got: t, text: '' };
  const from = buried.from ? siteById(buried.from) : null;
  if (from) {
    const dx = wrapDx(buried.x - from.x), dz = buried.z - from.z;
    c.how = 'named'; c.from = from.id;
    c.bearing = Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360) % 360;
    c.paces = Math.round(Math.hypot(dx, dz) / PACE);
    c.text = `Parta de "${from.name}", rumo ${c.bearing}° (${bearingWord(c.bearing)}), e conte ${c.paces} passos. Cave onde acabarem.`;
  } else {
    const isl = islands()[buried.island];
    // The shore nearest the mark: the direction from the island's middle to it, and a stretch of coast round that.
    const a0 = Math.atan2(buried.z - isl.z, wrapDx(buried.x - isl.x));
    c.how = 'coast'; c.island = isl.id;
    c.coast = [];
    for (let i = 0; i < 9; i++) { const a = a0 + (i - 4) * 0.045, sh = shoreOf(isl, a); c.coast.push([Math.round(wrapX(isl.x + Math.cos(a) * sh) * 10) / 10, Math.round((isl.z + Math.sin(a) * sh) * 10) / 10]); }
    c.mark = [buried.x, buried.z];
    c.text = `Um trecho da costa da ilha ${cap1(isl.name)}, e uma cruz um pouco para dentro da terra. Cave na cruz.`;
  }
  return c;
}
/** Where a clue points: the treasure's spot. */
export const clueSpot = (clue) => { const s = siteById(clue.site); return s ? spotOf(s) : null; };

/** The treasures a find at `site` could point to: not dug, not already held, nearest first. */
function targets(state, site, within = 6000) {
  const held = new Set((state.clues ?? []).map((c) => c.site));
  return sitesNear(site.x, site.z, within, true)
    .filter((b) => b.kind === 'buried' && !state.sites?.[b.id]?.taken && !held.has(b.id))
    .sort((p, q) => distTo(p, site.x, site.z) - distTo(q, site.x, site.z) || (p.id < q.id ? -1 : 1));
}

// ---- what a chest holds ----------------------------------------------------------------------------------------------

const COINS = [[8, 20], [24, 60], [60, 150], [140, 320]];
const RARE = [['pearl', 'amber', 'silver'], ['pearl', 'amber', 'silver', 'lens'], ['silver', 'lens', 'hardwood', 'idol', 'amber', 'pearl'], ['idol', 'lens', 'hardwood', 'silver', 'pearl']];
const RARE_CHANCE = [0.15, 0.35, 0.6, 0.85], PIECE_CHANCE = [0.25, 0.4, 0.55, 0.65], MAP_CHANCE = [0, 0.3, 0.35, 0.3];
/**
 * The thing a puzzle room's chest surely holds, by the kind of puzzle that guards it: the stone idol of the plates,
 * the hard wood of the levers, the old lens of the mirrors, the silver of the weights, the pearl of the sea's signs.
 */
export const PUZZLE_REWARD = { plates: 'idol', levers: 'hardwood', mirrors: 'lens', weights: 'silver', symbols: 'pearl' };
/** How much richer each kind of place's chest is than the plain one, and whether it surely holds a rare thing. */
const RICH = { buried: { k: 2, rare: 1, piece: 0.25 }, pirate: { k: 1.5, rare: 0.15 }, lair: { k: 1.2 }, wreck: { k: 1.2 }, camp: { k: 0.8 }, ruin: { k: 1.1 }, cave: { k: 1 }, shrine: { k: 1 }, stones: { k: 1 } };

/**
 * What opening a place gives, from the sea's seed, the place and the pieces the two already have: { coins, items,
 * piece (0 when none), map (a buried treasure's id, or null) }. The same for the same sea in the same state. A puzzle's chest is
 * worth one tier more, and surely holds the puzzle kind's own thing; a bottle holds a map (or, with none left to find, a piece of the story).
 */
export function lootFor(state, site) {
  const r = rng(hash(`${state.seed}:loot:${site.id}`));
  const out = { coins: 0, items: {}, piece: 0, map: null };
  if (site.kind === 'bottle') {
    const to = targets(state, site);
    if (to.length) out.map = to[hash(site.id) % Math.min(3, to.length)].id; else out.piece = pieceFor(state, site.id);
    return out;
  }
  const tier = clamp(site.tier + (site.puzzle ? 1 : 0), 0, 3), rich = RICH[site.kind] ?? { k: 1 };
  const [lo, hi] = COINS[tier];
  out.coins = Math.round((lo + r() * (hi - lo)) * rich.k / 5) * 5;
  if (rich.rare || r() < RARE_CHANCE[tier] + (rich.rare ?? 0)) {
    const kinds = RARE[tier], item = kinds[Math.floor(r() * kinds.length)];
    out.items[item] = 1;
    if (tier >= 2 && r() < 0.3) { const more = kinds[Math.floor(r() * kinds.length)]; out.items[more] = (out.items[more] ?? 0) + 1; }
  }
  if (r() < PIECE_CHANCE[tier] + (rich.piece ?? 0)) out.piece = pieceFor(state, site.id);
  if (site.kind !== 'buried' && r() < MAP_CHANCE[tier]) { const to = targets(state, site); if (to.length) out.map = to[Math.floor(r() * Math.min(3, to.length))].id; }
  if (site.puzzle && PUZZLE_REWARD[site.puzzle]) { const sig = PUZZLE_REWARD[site.puzzle]; out.items[sig] = (out.items[sig] ?? 0) + 1; }
  return out;
}

/** What a dungeon chamber's cache holds, from the sea's seed, the place and the chamber: a few coins and, half the time,
 * one common thing — never a piece of the story or a map. The same for the same sea in the same state. */
const CACHE_COINS = [[6, 14], [12, 26], [20, 44], [36, 72]];
const CACHE_ITEMS = ['plank', 'cloth', 'rope', 'stone'];
export function cacheLootFor(state, site, roomI) {
  const r = rng(hash(`${state.seed}:cache:${site.id}:${roomI}`));
  const tier = clamp(site.tier, 0, 3), [lo, hi] = CACHE_COINS[tier];
  const out = { coins: Math.round((lo + r() * (hi - lo)) / 5) * 5, items: {}, piece: 0, map: null };
  if (r() < 0.5) { const item = CACHE_ITEMS[Math.floor(r() * CACHE_ITEMS.length)]; out.items[item] = 1; }
  return out;
}

/**
 * Writes a find into the journal: where and what it was, and which puzzle guarded it, when one did. `puzzle` is the kind
 * guarding this find, passed by the opener — a dungeon's cache shares its place's puzzle without being guarded by it,
 * so the site's own puzzle is not read here.
 */
function note(s, seat, site, loot, t, puzzle) {
  (s.finds ??= []).push({ t: Math.round((t ?? 0) * 10) / 10, seat, site: site.id, kind: site.kind, ...(puzzle ? { puzzle } : {}), coins: loot.coins, items: { ...loot.items }, ...(loot.piece ? { piece: loot.piece } : {}), ...(loot.map ? { map: loot.map } : {}) });
  while (s.finds.length > MAX_FINDS) s.finds.shift();
}
/** A clue into the two's hands; `dup` if they have it, `many` if they hold too many. */
export function holdClue(s, buriedId, kind, t) {
  const b = siteById(buriedId);
  if (!b || b.kind !== 'buried') return 'site';
  if (s.clues.some((c) => c.site === buriedId)) return 'dup';
  if (s.clues.length >= MAX_CLUES) return 'many';
  s.clues.push(clueOf(b, kind, t));
}
/**
 * Hands a loot to `seat`: coins to the purse, things to their bag, the piece to the story, the map to the clues. 'full' (nothing
 * changed) when the things do not fit the bag, 'many' when the map has no room. `site` and `kind` go in the journal, and
 * `puzzle` when the kind given guards this find.
 */
export function grant(s, seat, loot, site, t, puzzle) {
  if (countIn(s.inv[seat]) + countIn(loot.items) > CARRY) return 'full';
  if (loot.map && s.clues.length >= MAX_CLUES && !s.clues.some((c) => c.site === loot.map)) return 'many';
  s.coins += loot.coins;
  give(s.inv[seat], loot.items);
  if (loot.piece && !s.story.includes(loot.piece)) { s.story.push(loot.piece); s.story.sort((a, b) => a - b); }
  if (loot.map) holdClue(s, loot.map, site.kind === 'bottle' ? 'bottle' : 'map', t);
  note(s, seat, site, loot, t, puzzle);
}

// ---- digging -------------------------------------------------------------------------------------------------------

/** How warm a spot is to the nearest clue the two hold: { clue, d, word } or null with none. */
export function warmth(state, x, z) {
  let best = null;
  for (const c of state.clues ?? []) {
    if (c.done) continue;
    const spot = clueSpot(c);
    if (!spot) continue;
    const d = Math.hypot(wrapDx(spot.x - x), spot.z - z);
    if (!best || d < best.d) best = { clue: c.id, d: Math.round(d * 10) / 10 };
  }
  if (best) best.word = best.d <= DIG ? 'aqui' : best.d <= WARM ? 'quente' : best.d <= MILD ? 'morno' : 'frio';
  return best;
}

export const OPS = {
  /** dig { at: [x, z], t }: with a shovel, where a clue points. The error says how warm: `quente`, `morno`, `frio`. */
  dig(s, seat, op) {
    if (!pos(op.at) || !num(op.t)) return 'at';
    if (!s.inv[seat].shovel) return 'tool';
    if (!s.clues.some((c) => !c.done)) return 'clue';
    const w = warmth(s, op.at[0], op.at[1]);
    if (w.word !== 'aqui') return w.word;
    const clue = s.clues.find((c) => c.id === w.clue), site = siteById(clue.site);
    const why = grant(s, seat, lootFor(s, site), site, op.t);
    if (why) return why;
    (s.sites[site.id] ??= {}).seen = 1;
    s.sites[site.id].taken = Math.round(op.t * 10) / 10;
    clue.done = Math.round(op.t * 10) / 10;
  },
};
