// The rules of the liminal expansion that need no three.js and no clock: the calendar, the plan of a night, the Sun's precedence, the
// ceiling on the Sun's attention, the floor of 05:20, the S4 guard (`pendingRecurring`), the two clocks of the corridor, the trail of the
// cutouts, the Substitute's hidden counter, the two roads to the Collapse, and the cleaning of what the card keeps (`run.lim`, `snap.lim`).
// Everything here is a function of its arguments (the seed, the night, the minute): it runs in Node (test/liminar.test.mjs), in the page
// and in the film mode alike. No `Math.random`, no `Date`, no `performance`. Design: the channel's design document.
//
// The data is passed in (`cal` is data/liminar/calendario.pt-BR.json) so that this file stays pure and the numbers stay in the data.
import { mulberry32 } from '../../rng.js';

export const LIM_VERSION = 1;
/** "HH:MM" -> minutes of the shift's clock (00:00 is 0, 05:20 is 320, 06:00 is 360; before 00:00 it is negative, as in time.js). */
export const parseHM = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
export const FLOOR_MIN = parseHM('05:20');
export const weekOfNight = (day) => Math.floor((day - 1) / 6) + 1;
export const nightOfWeek = (day) => ((day - 1) % 6) + 1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const int = (v, a, b, d = 0) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? clamp(n, a, b) : d; };

// ------------------------------------------------------------------------------------------------------------------------------------
// What the card keeps. `run.lim` lives in the run (the whole campaign); `snap.lim` lives in "save now" (this night only).
export const CUTOUTS = ['frentista', 'caixa', 'motorista'];
export const SPACES = ['a', 'b', 'c', 'd'];
export const AUTHORS = ['jogador', 'substituto'];
export const SUB_MAX = 5;

export const freshLim = () => ({ v: LIM_VERSION, sub: 0, prom: [], abandonos: 0, vistos: { a: 0, b: 0, c: 0, d: 0 }, s6: false, dev: 0, ultB: 0 });

/**
 * A saved `lim` (or nothing, from an older card or a hand-edited file) as a clean object. Only the fields this game knows, each clamped, no
 * free text. `prom`: the cutouts by type (at most one of each, so at most 3), where they stand (stop 0 to 6) and how many nights they have been out.
 */
export function cleanLim(x) {
  const out = freshLim();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  out.sub = int(x.sub, 0, SUB_MAX);
  out.abandonos = int(x.abandonos, 0, 9);
  out.s6 = x.s6 === true;
  out.dev = int(x.dev, 0, 99);
  out.ultB = int(x.ultB, 0, 99);
  for (const k of SPACES) out.vistos[k] = int(x.vistos && x.vistos[k], 0, 99);
  if (Array.isArray(x.prom)) {
    const seen = new Set();
    for (const p of x.prom) {
      if (!p || typeof p !== 'object' || !CUTOUTS.includes(p.tipo) || seen.has(p.tipo)) continue;
      seen.add(p.tipo);
      out.prom.push({ tipo: p.tipo, parada: int(p.parada, 0, 6), noitesFora: int(p.noitesFora, 0, 99) });
    }
  }
  return out;
}

/**
 * The part of "save now" that this base owns, cleaned: the breakers (`disj`, by area: on or off and who switched it off), the Sun's attention
 * given tonight and the windows armed. The parts' own keys (`sub`, `prom`, `voz`, and `esp` for the spaces, C's level inside it) stay as they were: they are objects of numbers
 * and short words that the file reader already limited (depth, size, text length) before this runs.
 */
export function cleanSnapLim(x) {
  const out = { v: LIM_VERSION, disj: {}, atencao: 0, arm: [] };
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  out.atencao = int(x.atencao, 0, 10);
  if (x.disj && typeof x.disj === 'object') {
    for (const area of Object.keys(x.disj).slice(0, 12)) {
      const d = x.disj[area];
      if (!/^[a-z]{3,16}$/.test(area) || !d || typeof d !== 'object') continue;
      out.disj[area] = { on: d.on !== false, por: AUTHORS.includes(d.por) ? d.por : null };
    }
  }
  if (Array.isArray(x.arm)) for (const a of x.arm.slice(0, 4)) if (a && SPACES.includes(a.id)) out.arm.push({ id: a.id, until: Number.isFinite(Number(a.until)) ? Number(a.until) : null, by: a.by === 'voz' ? 'voz' : 'janela' });
  for (const k of ['sub', 'prom', 'voz', 'esp']) if (x[k] !== undefined && x[k] !== null && typeof x[k] === 'object') out[k] = JSON.parse(JSON.stringify(x[k]));
  return out;
}

// ------------------------------------------------------------------------------------------------------------------------------------
// The calendar and the plan of a night.
/** The premiere of a night (at most one), or null. */
export const debutOf = (cal, day) => (cal.estreias || []).find((e) => e.noite === day) || null;

/**
 * The plan of a night: what the expansion may do tonight, drawn from the seed of the night and the calendar. The same (day, seed) gives
 * the same plan. It says what is *allowed and how much*; whether a thing happens now is decided live (the player's place, the lights, the Sun).
 *   estreia   the night's premiere, or null
 *   vazio     true on the doubled shift (night 24): nothing of this
 *   soVoz     true on the night of the mute call (22): the only new thing tonight is the Voice
 *   substituto  { ativo, obras }  how many works at most tonight
 *   promotores  { ativo, quantos } how many cutouts may leave the rack tonight
 *   voz       null | { voz: 'gerente' | 'irma' | 'heitor', verdadeira, estreia, janela: [min, min] }
 *   espacos   { a, b, c, d } whether the space may be armed tonight (the live conditions of 7.1 to 7.4 still apply)
 */
export function nightPlan(cal, day, seed) {
  const week = weekOfNight(day), est = debutOf(cal, day);
  const rng = mulberry32((Math.floor(Number(seed)) || 1) * 977 + day * 31 + 211);
  const roll = () => rng();
  const plan = { day, week, estreia: est, vazio: false, soVoz: false, substituto: { ativo: false, obras: 0 }, promotores: { ativo: false, quantos: 0 }, voz: null, espacos: { a: false, b: false, c: false, d: false } };
  if ((cal.semNovidade || []).includes(day)) { plan.vazio = true; return plan; }
  plan.soVoz = (cal.soVoz || []).includes(day);

  // the Voice: the premieres are fixed (the first three are false, the first true one is night 14); after the first one the seed draws, at most one a night
  const vz = cal.voz || {};
  const firstVoice = (cal.estreias || []).filter((e) => e.peca === 'voz').map((e) => e.noite).reduce((a, b) => Math.min(a, b), Infinity);
  const dr = roll(), dv = roll(), dw = roll();       // (always drawn, in this order, so that the plan of a night never depends on another's branch)
  if (est && est.peca === 'voz') plan.voz = { voz: est.voz, verdadeira: Boolean(est.verdadeira), estreia: true, janela: [parseHM(est.janela[0]), parseHM(est.janela[1])] };
  else if (day > firstVoice && week >= (vz.semanaMin || 2) && dr < (vz.chanceNoite ?? 0.35)) {
    const debuted = (cal.estreias || []).filter((e) => e.peca === 'voz' && e.noite < day);
    const byWeek = { 2: 'gerente', 3: 'irma', 4: 'heitor' };
    const ok = new Set(debuted.map((e) => e.voz));
    const who = ok.has(byWeek[week]) ? byWeek[week] : [...debuted].reverse()[0].voz;
    const w = vz.janela || ['01:30', '04:30'];
    plan.voz = { voz: who, verdadeira: Math.floor(dv * (vz.verdadeiraUmEm || 3)) === 0, estreia: false, janela: [parseHM(w[0]), parseHM(w[1])] };
    void dw;
  }
  if (plan.soVoz) return plan;

  // the Substitute: from night 12 (the prelude of night 9 is an event that already exists); the first night always has a work
  const sb = cal.substituto || {};
  if (week >= (sb.semanaMin || 2) && day >= (sb.noiteInicio || 12)) {
    const [lo, hi] = (sb.obras || {})[String(Math.min(4, week))] || [0, 1];
    let n = lo + Math.floor(roll() * (hi - lo + 1));
    if (est && est.id === 'substituto-1') n = Math.max(1, n);
    plan.substituto = { ativo: true, obras: n };
  } else roll();

  // the cutouts: one a night in week 3, two in week 4, from night 18
  const pm = cal.promotores || {};
  if (day >= (pm.noiteInicio || 18)) plan.promotores = { ativo: true, quantos: Math.min(pm.maximo || 3, (pm.porNoite || {})[String(Math.min(4, week))] || 1) };

  // the spaces
  const dA = roll(), dC = roll(), dD = roll();
  const A = cal.posto || {}, B = cal.corredor || {}, C = cal.loja || {}, D = cal.casa || {};
  // a space never comes before its own premiere (section 3 fixes the nights): the premiere night always, and after it the draw of the listed nights
  const after = (deb, nights, chance, d) => day === deb || (day > deb && nights.includes(day) && d < chance);
  plan.espacos.a = week >= (A.semanaMin || 3) && after(A.noiteEstreia || 21, A.noites || [], A.chanceNoite ?? 0.4, dA);
  plan.espacos.b = week >= (B.semanaMin || 3) && day >= (B.noiteMin || 15);
  plan.espacos.c = week >= (C.semanaMin || 4) && after(C.noiteEstreia || 23, C.noites || [], C.chanceNoite ?? 0.3, dC);
  plan.espacos.d = week >= (D.semanaMin || 4) && day >= (D.noiteEstreia || 19);
  void dD;
  return plan;
}

/** Windows [a, b] (minutes) minus the ones in `cut`: what is left free, longest piece first. */
export function freeWindow(win, cut) {
  let free = [[win[0], win[1]]];
  for (const [a, b] of cut) {
    const next = [];
    for (const [x, y] of free) {
      if (b <= x || a >= y) { next.push([x, y]); continue; }
      if (a > x) next.push([x, a]);
      if (b < y) next.push([b, y]);
    }
    free = next;
  }
  return free.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
}

/**
 * The windows of the story branches on a night (data/branches.pt-BR.json): `[{ id, win: [a, b], se: string|null }]`. A branch with a condition
 * (`se` or `sem`) may or may not run; one without always runs. A premiere never starts while a branch is on (`events.state.hold`).
 */
export function branchWindows(branches, day) {
  const out = [];
  const nights = (n) => [].concat(n ?? []);
  for (const b of branches.ramos || []) {
    const steps = [...(b.roteiro ? [{ id: b.id, noite: b.noite, roteiro: b.roteiro, horario: b.horario }] : []), ...(b.passos || [])];
    for (const s of steps) {
      if (!s.roteiro || !nights(s.noite).includes(day)) continue;
      const [a, z] = (s.horario || ['01:00', '04:00']).map(parseHM);
      out.push({ id: s.id, win: [a, z], se: s.se || s.sem || null });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------------------------
// The S4 guard. `customers.js` drops a recurring person whose window (plus 80 minutes) has passed, and the clock goes on while the player
// is in a liminal space, so no space may open while a recurring person of the night is still to come.
/**
 * Who is still to come tonight: the people of `cast.recorrentes` that the calendar sends tonight (`noites`, minus `ausencias`), whose scene
 * exists in `recurring.cenas`, who have not arrived yet (`arrived` is `customers.nightRecurring`, their names) and whose window (+80) has not passed.
 * It repeats the filter of customers.js `beginNight` except the conditions of `condOk` (flags, sanity): it errs on the side of "someone is still
 * to come", so a space waits rather than costs the café.
 * `opts.eventHasScript(id)` / `opts.seen(id)`: a person brought by an event that has not been seen is left out, as `beginNight` does.
 */
export function pendingRecurring(data, day, arrived, minutes, opts = {}) {
  const semana = weekOfNight(day), dia = nightOfWeek(day), out = [];
  const cenas = data.recurring?.cenas || [];
  for (const rec of data.cast?.recorrentes || []) {
    if ((rec.ausencias || []).some((a) => a.semana === semana && a.dias.includes(dia))) continue;
    const entry = (rec.noites || []).find((n) => n.semana === semana && n.dia === dia); if (!entry) continue;
    const scene = cenas.find((q) => q.id === entry.cena); if (!scene) continue;
    const ev = scene.gatilho?.condicao?.evento;
    if (ev && opts.eventHasScript && opts.eventHasScript(ev) && opts.seen && !opts.seen(ev)) continue;
    if ((arrived || []).includes(rec.nome)) continue;
    const at = parseHM(scene.gatilho.janela[0]), until = parseHM(scene.gatilho.janela[1]) + 80;
    if (minutes >= until) continue;
    out.push({ id: rec.id, nome: rec.nome, at, until });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ------------------------------------------------------------------------------------------------------------------------------------
// The Sun's precedence and the ceiling on her attention (the arbiter, threats.js, uses these).
/** What the Sun's machine allows the new things to do: 'livre' (nothing in the way), 'observa' (she watches), 'caca' (she comes or runs). */
export function solMode(state) {
  if (state === 'aproximacao' || state === 'perseguicao' || state === 'ataque') return 'caca';
  if (state === 'observacao') return 'observa';
  return 'livre';
}
/**
 * May `who` act while the Sun is in `state`? ('voz' | 'substituto' | 'promotores' | 'espaco').
 * Hunt: nothing. Watching: only the Voice waits (and no space opens); the Substitute and the cutouts go on. Fading ('sumindo'): all but the Voice and the spaces.
 */
export function mayAct(who, state) {
  const m = solMode(state);
  if (m === 'caca') return false;
  if (who === 'voz' || who === 'espaco') return state === 'ausente' || state === undefined;
  return true;
}
/** How much of an attention gain of `want` fits under the night's ceiling, given what was already given tonight. */
export function capAttention(given, want, teto = 2) {
  if (!(want > 0)) return want || 0;
  return Math.max(0, Math.min(want, teto - given));
}
/** From 05:20 on no space may be open or accumulate time. */
export const afterFloor = (minutes) => minutes >= FLOOR_MIN;

// ------------------------------------------------------------------------------------------------------------------------------------
// The corridor of the punch card (7.2): two clocks that meet. The card goes forward an hour a lap, the wall clock goes back an hour a lap.
/** On entering the player sees the card at `h` and the wall clock at `h + delta` (delta 2 or 4); after `volta` laps: */
export function corridorClocks(h, delta, volta, half = 12) {
  const wrap = (v) => ((v % half) + half) % half;
  const cartao = wrap(h + volta), relogio = wrap(h + delta - volta);
  return { cartao, relogio, coincide: cartao === relogio };
}
/** The laps at which the siren sounds: delta/2, then every half-day of clock (6 laps) later: 1, 7, 13... (delta 2) or 2, 8, 14... (delta 4). */
export function sirenLaps(delta, upTo = 20, half = 12) {
  const out = [];
  for (let v = 0; v <= upTo; v++) if (corridorClocks(0, delta, v, half).coincide) out.push(v);
  return out;
}
/** The lap of the next siren after `volta` (the one the player was in is gone): for whoever missed the window. */
export const nextSiren = (delta, volta, half = 12) => sirenLaps(delta, volta + 2 * half, half).find((v) => v > volta) ?? null;

// ------------------------------------------------------------------------------------------------------------------------------------
// The cutouts' trail (5.2). Seven stops, from the rack (0) to the counter (6).
export const TRAIL_STOPS = 7;
/** Real seconds of "light, unseen" that a cutout needs for a jump: 90 in week 2, 78 in week 3, 66 in week 4. */
export const jumpSeconds = (cal, week) => { const p = cal.promotores || {}; return Math.max(p.saltoMinimoSeg || 30, (p.saltoBaseSeg || 90) - (p.saltoMenosPorSemanaSeg || 12) * (week - 2)); };
/** The smile printed on a cutout (0 to 1): it widens with the nights out and with the stops. */
export const smileOf = (cal, noitesFora, parada) => { const p = cal.promotores || {}; return Math.min(1, (p.sorrisoPorNoite || 0.12) * noitesFora + (p.sorrisoPorParada || 0.08) * parada); };
/** What the night does to a cutout that is out: one stop closer (in the dark), one night more. A cutout on the rack (stop 0) stays. */
export const overnight = (c) => (c.parada > 0 ? { ...c, parada: Math.min(TRAIL_STOPS - 1, c.parada + 1), noitesFora: c.noitesFora + 1 } : { ...c });
/** Game minutes a cutout sleeps after being taken back: 30, plus 10 for each return in the campaign. */
export const sleepMinutes = (cal, devolucoes) => { const p = cal.promotores || {}; return (p.dormindoMin || 30) + (p.dormindoPorDevolucaoMin || 10) * devolucoes; };
/**
 * May the cutout at `parada` jump to the next stop now? `s` is what the world says: { destLit, areaOn, seen, dist, solBusy, held (carried) }.
 * `seen`: the destination is inside the player's view cone with a clear line (the same count as the Sun's `looking()`); `dist`: metres from the player to it.
 * The clock of the jump runs only while this is true: the caller adds time while it is, and jumps when `jumpSeconds` have gone.
 */
export function mayJump(parada, s, cal = {}) {
  const near = (cal.promotores || {}).distanciaMinDoDestino ?? 4;
  if (parada >= TRAIL_STOPS - 1 || s.held || s.solBusy) return false;
  return Boolean(s.destLit && s.areaOn && !s.seen && !(s.dist < near));
}
/** Which cutouts leave the rack tonight: `quantos` of those still on it (stop 0, awake), drawn by `rng`. The ones out already do not count against the night. */
export function pickLeaving(rng, onRack, quantos, outNow = 0, maximo = 3) {
  const room = Math.max(0, Math.min(quantos, maximo - outNow));
  const pool = [...onRack], out = [];
  while (out.length < room && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

// ------------------------------------------------------------------------------------------------------------------------------------
// The Substitute's hidden counter `sub` (4.3), 0 to 5.
/** The counter after a night: +1 with two or more wrong works at 06:00, -1 with works and none wrong, unchanged without works. */
export function subAfterNight(sub, { obras, erradas }) {
  if (erradas >= 2) return Math.min(SUB_MAX, sub + 1);
  if (obras > 0 && erradas === 0) return Math.max(0, sub - 1);
  return sub;
}
/**
 * What the counter, as the night opens, makes the world say (nothing is told as a number):
 *   pontoBatido  the card was already punched (sub 2 or more): "Você já bateu o ponto." and an earlier hour on the card; the first warning
 *   linha0550    the 05:50 call of this night carries the manager's line about the video (sub 3 or more); the second warning
 *   fim4b        the night does not begin: ending 4, way 4b (sub 4 or more)
 */
export const subWarnings = (sub) => ({ pontoBatido: sub >= 2, linha0550: sub >= 3, fim4b: sub >= 4 });
/**
 * The hour on the clipboard's stamp for a task the Substitute did (4.1): week 2, before the shift began (yesterday, 23:xx); week 3, in the future
 * (an hour or two ahead of now); week 4, a plausible hour (a few minutes ago). `now` is the clock's minute; `r` a number from 0 to 1 (a seeded draw).
 */
export function impossibleStamp(week, now, r) {
  if (week <= 2) return -Math.round(10 + r * 50);          // 23:10 to 23:59 of the night before
  if (week === 3) return Math.round(now + 60 + r * 90);       // an hour and a half ahead, at most
  return Math.round(now - (5 + r * 35));
}

// ------------------------------------------------------------------------------------------------------------------------------------
// The two roads to the Collapse (ending 3): the sanity at 0 (the rules of rules.campanha.colapso) and the second night abandoned by the false rest.
export function collapseVia(collapse, week, abandonos, rulesColapso, cal = {}) {
  const sanity = collapse.total >= rulesColapso.total || (collapse.byWeek?.[String(week)] || 0) >= rulesColapso.naSemana;
  const rest = abandonos >= ((cal.casa || {}).colapsoNoitesAbandonadas || 2);
  return { colapso: sanity || rest, porSanidade: sanity, porDescanso: rest };
}
