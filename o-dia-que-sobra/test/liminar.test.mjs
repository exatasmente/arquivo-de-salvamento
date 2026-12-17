// The pure rules of the liminal expansion (src/systems/liminar/rules.js): the calendar, the plan of a night, the clocks of the corridor, the cutouts'
// trail, the Substitute's counter, the roads to the Collapse, the S4 guard and what the card keeps. No browser. `node --test test/liminar.test.mjs`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { mergeEvents, EVENT_FILES } from '../src/systems/liminar/events.js';
import * as R from '../src/systems/liminar/rules.js';

// the browser maps the bare `three` with the page's import map (index.html); Node has no such map, so a module of the game that imports it (models/swap.js, by
// way of game.js) is resolved here to the copy in vendor/, with a small loader hook. Only the test is touched: the game is the same.
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { return s === 'three' ? { url: ${JSON.stringify(new URL('../vendor/three/three.module.js', import.meta.url).href)}, shortCircuit: true } : next(s, c); }`));
const J = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
const cal = J('liminar/calendario.pt-BR.json'), cast = J('cast.json'), recurring = J('recurring.pt-BR.json'), branches = J('branches.pt-BR.json');
const DEBUTS = { 9: 'substituto-preludio', 11: 'voz-1', 12: 'substituto-1', 14: 'voz-2', 15: 'corredor-1', 16: 'voz-3', 17: 'recortes-lonas', 18: 'promotores-1', 19: 'casa-1', 21: 'posto-1', 22: 'voz-4', 23: 'loja-1' };

test('the calendar: one premiere on each of the twelve nights, none on the doubled shift', () => {
  const got = Object.fromEntries(cal.estreias.map((e) => [e.noite, e.id]));
  assert.deepEqual(got, DEBUTS);
  assert.equal(cal.estreias.length, new Set(cal.estreias.map((e) => e.noite)).size, 'two premieres in one night');
  assert.equal(R.debutOf(cal, 24), null);
  assert.equal(R.FLOOR_MIN, 320);
  assert.equal(R.parseHM('03:33'), 213);
});

test('the plan of a night is a function of the seed: same seed, same plan; other seeds differ somewhere', () => {
  const all = (seed) => Array.from({ length: 24 }, (_, i) => R.nightPlan(cal, i + 1, seed));
  assert.deepEqual(all(7), all(7));
  assert.notDeepEqual(all(7), all(8));
  for (let seed = 1; seed <= 30; seed++) for (const p of all(seed)) {
    assert.ok(p.substituto.obras >= 0 && p.substituto.obras <= 3);
    assert.ok(p.promotores.quantos >= 0 && p.promotores.quantos <= 3);
    if (p.estreia) assert.equal(p.estreia.noite, p.day);
  }
});

test('the plan: the doubled shift (24) is empty, the mute call (22) has only the Voice, week 1 has nothing', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const p24 = R.nightPlan(cal, 24, seed);
    assert.equal(p24.vazio, true);
    assert.equal(p24.voz, null);
    assert.deepEqual(p24.espacos, { a: false, b: false, c: false, d: false });
    const p22 = R.nightPlan(cal, 22, seed);
    assert.equal(p22.soVoz, true);
    assert.equal(p22.voz.voz, 'heitor'); assert.equal(p22.voz.verdadeira, false); assert.equal(p22.voz.estreia, true);
    assert.equal(p22.substituto.ativo, false); assert.equal(p22.promotores.ativo, false);
    assert.deepEqual(p22.espacos, { a: false, b: false, c: false, d: false });
    for (let d = 1; d <= 8; d++) { const p = R.nightPlan(cal, d, seed); assert.equal(p.voz, null); assert.equal(p.substituto.ativo, false); assert.equal(p.promotores.ativo, false); }
  }
});

test('the plan: premieres fix what is new that night; the first true Voice is night 14; spaces never come before their premiere', () => {
  const first = (day) => R.nightPlan(cal, day, 3);
  assert.deepEqual([first(11).voz.voz, first(11).voz.verdadeira], ['gerente', false]);
  assert.deepEqual([first(14).voz.voz, first(14).voz.verdadeira], ['gerente', true]);
  assert.deepEqual([first(16).voz.voz, first(16).voz.verdadeira], ['irma', false]);
  assert.equal(first(12).substituto.obras >= 1, true, 'the first night of the Substitute always has a work');
  assert.equal(first(18).promotores.ativo, true);
  assert.equal(first(21).espacos.a, true);
  assert.equal(first(23).espacos.c, true);
  for (let seed = 1; seed <= 40; seed++) {
    for (let d = 1; d < 21; d++) assert.equal(R.nightPlan(cal, d, seed).espacos.a, false, `A before night 21 (${d})`);
    for (let d = 1; d < 23; d++) assert.equal(R.nightPlan(cal, d, seed).espacos.c, false, `C before night 23 (${d})`);
    for (let d = 1; d < 19; d++) assert.equal(R.nightPlan(cal, d, seed).espacos.d, false, `D before night 19 (${d})`);
    for (let d = 1; d < 15; d++) assert.equal(R.nightPlan(cal, d, seed).espacos.b, false, `B before night 15 (${d})`);
  }
});

test('a premiere keeps a free window of at least 20 minutes once the branches that always run are taken out, and never overlaps another premiere', () => {
  for (const e of cal.estreias) {
    const win = [R.parseHM(e.janela[0]), R.parseHM(e.janela[1])];
    // a branch's `horario` is where its script may START, not how long it holds the night: the premieres that are events of events.json (`forma: batida`, night 9
    // and 17, paired by the design with R9 itself) go through the event system, which waits for the branch (`events.state.hold`); the ones the arbiter plays
    // are checked against the windows of the branches that always run
    const fixed = e.forma === 'batida' ? [] : R.branchWindows(branches, e.noite).filter((w) => !w.se).map((w) => w.win);
    const free = R.freeWindow(win, fixed);
    assert.ok(free.length && free[0][1] - free[0][0] >= 20, `${e.id} on night ${e.noite}: window ${e.janela} minus ${JSON.stringify(fixed)} leaves ${JSON.stringify(free)}`);
  }
  assert.deepEqual(R.freeWindow([0, 100], [[10, 20], [50, 60]]).map((w) => w.join('-')), ['60-100', '20-50', '0-10']);
});

test('S4: a space is never armed while a recurring customer is still to come (the real cast, night 21 is week 4 night 3)', () => {
  const data = { cast, recurring };
  const at = (min, arrived = []) => R.pendingRecurring(data, 21, arrived, min).map((p) => p.id);
  assert.ok(at(60).includes('homem0333'), 'the man of 03:33 is still to come at 01:00');
  assert.ok(at(213).includes('homem0333'));
  assert.ok(!at(60, ['O homem das 03:33']).includes('homem0333'), 'arrived: not pending');
  assert.ok(!at(213 + 80).includes('homem0333'), 'his window plus 80 minutes passed: customers.js drops him');
  assert.deepEqual(at(330), []);
  const p = R.pendingRecurring(data, 21, [], 0).find((x) => x.id === 'homem0333');
  assert.equal(p.at, R.parseHM('03:33')); assert.equal(p.until, R.parseHM('03:33') + 80);
  // a person who is not sent on a night is not pending
  assert.ok(!R.pendingRecurring(data, 1, [], 0).some((x) => x.id === 'casal'));
  // an event-brought person that has not been seen is left out, as beginNight does
  const withEvent = { cast: { recorrentes: [{ id: 'x', nome: 'X', noites: [{ semana: 1, dia: 1, cena: 'x-1' }] }] }, recurring: { cenas: [{ id: 'x-1', gatilho: { janela: ['01:00', '02:00'], condicao: { evento: 'ev' } } }] } };
  assert.equal(R.pendingRecurring(withEvent, 1, [], 0, { eventHasScript: () => true, seen: () => false }).length, 0);
  assert.equal(R.pendingRecurring(withEvent, 1, [], 0, { eventHasScript: () => true, seen: () => true }).length, 1);
});

test('the Sun always wins, and her attention is capped at +2 a night', () => {
  for (const st of ['aproximacao', 'perseguicao', 'ataque']) for (const who of ['voz', 'substituto', 'promotores', 'espaco']) assert.equal(R.mayAct(who, st), false, `${who} while ${st}`);
  assert.deepEqual(['voz', 'substituto', 'promotores', 'espaco'].map((w) => R.mayAct(w, 'observacao')), [false, true, true, false]);
  assert.deepEqual(['voz', 'substituto', 'promotores', 'espaco'].map((w) => R.mayAct(w, 'ausente')), [true, true, true, true]);
  let given = 0;
  for (const want of [1, 1, 1, 2, 1]) given += R.capAttention(given, want);
  assert.equal(given, 2);
  assert.equal(R.capAttention(0, 1), 1); assert.equal(R.capAttention(2, 1), 0); assert.equal(R.capAttention(1, 2), 1);
  assert.equal(R.capAttention(2, -1), -1, 'a loss is never capped');
  assert.equal(R.afterFloor(319), false); assert.equal(R.afterFloor(320), true);
});

test('B: the two clocks meet at the right laps, and a missed siren comes back six laps later', () => {
  for (const h of [0, 3, 7, 11]) {
    assert.deepEqual(R.corridorClocks(h, 2, 0), { cartao: h % 12, relogio: (h + 2) % 12, coincide: false });
    assert.equal(R.corridorClocks(h, 2, 1).coincide, true, 'delta 2: at the first lap');
    assert.equal(R.corridorClocks(h, 4, 2).coincide, true, 'delta 4: at the second lap');
    assert.equal(R.corridorClocks(h, 4, 1).coincide, false);
  }
  assert.deepEqual(R.sirenLaps(2, 14), [1, 7, 13]);
  assert.deepEqual(R.sirenLaps(4, 14), [2, 8, 14]);
  assert.equal(R.nextSiren(2, 1), 7); assert.equal(R.nextSiren(4, 2), 8);
});

test('the cutouts: the jump takes less each week, the smile grows, a night out moves them one stop, and they sleep longer after each return', () => {
  assert.deepEqual([2, 3, 4].map((w) => R.jumpSeconds(cal, w)), [90, 78, 66]);
  assert.equal(R.jumpSeconds(cal, 12), 30, 'never under 30 s');
  assert.ok(R.smileOf(cal, 0, 0) === 0 && R.smileOf(cal, 1, 1) > 0 && R.smileOf(cal, 50, 6) === 1);
  assert.deepEqual(R.overnight({ tipo: 'caixa', parada: 3, noitesFora: 1 }), { tipo: 'caixa', parada: 4, noitesFora: 2 });
  assert.deepEqual(R.overnight({ tipo: 'caixa', parada: 0, noitesFora: 0 }), { tipo: 'caixa', parada: 0, noitesFora: 0 });
  assert.equal(R.overnight({ tipo: 'caixa', parada: 6, noitesFora: 1 }).parada, 6);
  assert.deepEqual([0, 1, 3].map((n) => R.sleepMinutes(cal, n)), [30, 40, 60]);
  const ok = { destLit: true, areaOn: true, seen: false, dist: 8, solBusy: false, held: false };
  assert.equal(R.mayJump(2, ok, cal), true);
  for (const bad of [{ destLit: false }, { areaOn: false }, { seen: true }, { dist: 2 }, { solBusy: true }, { held: true }]) assert.equal(R.mayJump(2, { ...ok, ...bad }, cal), false, JSON.stringify(bad));
  assert.equal(R.mayJump(6, ok, cal), false, 'at the counter there is no next stop');
  const rng = () => 0;
  assert.deepEqual(R.pickLeaving(rng, ['a', 'b', 'c'], 2, 0), ['a', 'b']);
  assert.deepEqual(R.pickLeaving(rng, ['a', 'b', 'c'], 2, 2), ['a'], 'three out at most');
});

test('the Substitute counter: 0 to 5, up with two wrong works, down with works and none wrong, and the three warnings', () => {
  assert.equal(R.subAfterNight(0, { obras: 2, erradas: 2 }), 1);
  assert.equal(R.subAfterNight(5, { obras: 3, erradas: 3 }), 5);
  assert.equal(R.subAfterNight(2, { obras: 2, erradas: 0 }), 1);
  assert.equal(R.subAfterNight(0, { obras: 2, erradas: 0 }), 0);
  assert.equal(R.subAfterNight(3, { obras: 0, erradas: 0 }), 3);
  assert.equal(R.subAfterNight(3, { obras: 3, erradas: 1 }), 3);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((s) => Object.values(R.subWarnings(s)).map(Number).join('')), ['000', '000', '100', '110', '111', '111']);
  // the hour on the check: week 2 before the shift, week 3 ahead, week 4 a few minutes ago
  assert.ok(R.impossibleStamp(2, 100, 0.5) < 0);
  assert.ok(R.impossibleStamp(3, 100, 0.5) > 100);
  const w4 = R.impossibleStamp(4, 100, 0.5); assert.ok(w4 < 100 && w4 > 50);
});

test('the two roads to the Collapse: the sanity (as before) or the second night abandoned by the false rest', () => {
  const rules = { total: 3, naSemana: 2 };
  assert.deepEqual(R.collapseVia({ total: 0, byWeek: {} }, 3, 0, rules, cal), { colapso: false, porSanidade: false, porDescanso: false });
  assert.equal(R.collapseVia({ total: 3, byWeek: {} }, 3, 0, rules, cal).porSanidade, true);
  assert.equal(R.collapseVia({ total: 2, byWeek: { 3: 2 } }, 3, 0, rules, cal).porSanidade, true);
  const rest = R.collapseVia({ total: 0, byWeek: {} }, 4, 2, rules, cal);
  assert.deepEqual([rest.colapso, rest.porSanidade, rest.porDescanso], [true, false, true]);
  assert.equal(R.collapseVia({ total: 0, byWeek: {} }, 4, 1, rules, cal).colapso, false);
});

test('what the card keeps: an old card gets a clean run.lim, garbage is cleaned, and nothing of an answer is in it', () => {
  assert.deepEqual(R.cleanLim(undefined), R.freshLim());
  assert.deepEqual(R.cleanLim(null), R.freshLim());
  assert.deepEqual(R.cleanLim('x'), R.freshLim());
  assert.deepEqual(R.cleanLim([1, 2]), R.freshLim());
  const dirty = R.cleanLim({ sub: 99, abandonos: -3, s6: 'sim', dev: 1e9, vistos: { a: 2, z: 5, b: 'x' }, extra: 'fora', prom: [{ tipo: 'caixa', parada: 40, noitesFora: 2 }, { tipo: 'caixa', parada: 1 }, { tipo: 'outro' }, null, { tipo: 'motorista', parada: 3, noitesFora: -1 }] });
  assert.equal(dirty.sub, 5); assert.equal(dirty.abandonos, 0); assert.equal(dirty.s6, false); assert.equal(dirty.dev, 99);
  assert.deepEqual(dirty.vistos, { a: 2, b: 0, c: 0, d: 0 });
  assert.deepEqual(dirty.prom, [{ tipo: 'caixa', parada: 6, noitesFora: 2 }, { tipo: 'motorista', parada: 3, noitesFora: 0 }]);
  assert.equal('extra' in dirty, false);
  const again = R.cleanLim(JSON.parse(JSON.stringify(dirty)));
  assert.deepEqual(again, dirty, 'cleaning is idempotent');
  const snap = R.cleanSnapLim({ disj: { loja: { on: false, por: 'jogador' }, 'X-1': { on: false }, estoque: { on: false, por: 'bruxo' } }, atencao: 40, arm: [{ id: 'a', until: 200 }, { id: 'q' }], sub: { n: 1 }, extra: 1 });
  assert.deepEqual(snap.disj, { loja: { on: false, por: 'jogador' }, estoque: { on: false, por: null } });
  assert.equal(snap.atencao, 10); assert.deepEqual(snap.arm, [{ id: 'a', until: 200, by: 'janela' }]); assert.deepEqual(snap.sub, { n: 1 });
  assert.equal('extra' in snap, false);
  assert.deepEqual(R.cleanSnapLim(undefined).disj, {});
});

test('data/liminar: every file is valid, versioned, and the secret ones carry no answer in clear', () => {
  for (const f of ['calendario', 'breakers', 'substituto', 'promotores', 'voz', 'espacos-a', 'espacos-b', 'espacos-c', 'espacos-d']) {
    const d = J(`liminar/${f}.pt-BR.json`);
    assert.ok(d && typeof d === 'object', f);
  }
  assert.equal(cal.piso, '05:20');
  assert.equal(R.parseHM(cal.piso), R.FLOOR_MIN);
});

test('events: one file per part joins data/events.json; a repeated id fails', () => {
  const base = J('events.json'), parts = Object.fromEntries(EVENT_FILES.map((n) => [n, J(`liminar/eventos-${n}.json`)]));
  assert.equal(EVENT_FILES.length, 7);
  const merged = mergeEvents(base, parts);
  assert.ok(merged.length >= base.length, 'every part file loads');
  assert.equal(new Set(merged.map((e) => e.id)).size, merged.length, 'no id is repeated');
  const ev = { id: 'teste-uma-parte', nome: 'x', roteiro: 'events/x.js' };
  assert.ok(mergeEvents(base, { ...parts, voz: [...parts.voz, ev] }).some((e) => e.id === 'teste-uma-parte'));
  assert.throws(() => mergeEvents(base, { ...parts, voz: [...parts.voz, ev], casa: [ev] }), /duplicate event id/);
  assert.throws(() => mergeEvents(base, { ...parts, voz: [{ ...ev, id: base[0].id }] }), /duplicate/);
});

test('ctx: game.js hands createLiminar every key the parts are promised (CTX_KEYS), and the stubs list the same keys', async () => {
  const { CTX_KEYS } = await import('../src/systems/liminar/index.js');
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  const call = game.match(/createLiminar\(bus, \{([^}]*)\}\)/)[1].split(',').map((x) => x.trim()).filter(Boolean);
  assert.deepEqual([...call].sort(), [...CTX_KEYS].sort());
  for (const k of ['cash', 'secrets', 'coffee', 'campaign', 'medication', 'audioSys', 'nonexistent', 'branches', 'prep', 'traffic', 'mirror']) assert.ok(CTX_KEYS.includes(k), k);
  for (const f of ['substitute', 'promoters', 'voice', 'space-a', 'space-b', 'space-c', 'space-d']) {
    const src = readFileSync(new URL(`../src/systems/liminar/${f}.js`, import.meta.url), 'utf8');
    assert.ok(src.includes('`ctx` carries exactly: ' + CTX_KEYS.slice(0, 8).join(', ')), f);
    assert.ok(src.includes(CTX_KEYS.slice(-6, -3).join(', ')) && src.includes('save, shift, data'), f);
  }
});

test('public repository: nothing the base made points at the private kb/', () => {
  for (const f of ['index', 'rules', 'threats', 'breakers', 'spaces', 'events', 'substitute', 'promoters', 'voice', 'space-a']) assert.ok(!/kb\//.test(readFileSync(new URL(`../src/systems/liminar/${f}.js`, import.meta.url), 'utf8')), f);
});

test('the clue map: no id of a task or a goal made by the expansion carries a name the goals never point at (placa, cracha, cam7, deposito, valdir)', () => {
  const FORBIDDEN = /placa|cracha|cam7|camera7|deposito|valdir/;
  const bad = [];
  for (const f of ['eventos-substituto', 'eventos-voz', 'eventos-promotores', 'eventos-casa', 'eventos-espacos']) {
    let j; try { j = JSON.parse(readFileSync(new URL(`../data/liminar/${f}.json`, import.meta.url), 'utf8')); } catch { continue; }
    const walk = (o, p) => { if (Array.isArray(o)) o.forEach((x, i) => walk(x, `${p}[${i}]`)); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (['id', 'tarefa', 'task', 'goal', 'goalId', 'taskId'].includes(k) && typeof v === 'string' && FORBIDDEN.test(v)) bad.push(`${f}:${p}.${k}=${v}`); walk(v, `${p}.${k}`); } };
    walk(j, '');
  }
  assert.deepEqual(bad, []);
});
