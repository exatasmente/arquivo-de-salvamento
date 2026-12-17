// The arbiter of the liminal expansion (systems/liminar/threats.js, spaces.js), seen in the real game: the Sun always wins, one pressure at a time,
// 16 s of calm, +2 of attention a night, the floor of 05:20, the outside stopped while inside a space, and nav.rebuild().
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

export async function run({ browser, base }) {
  const { ok, failures } = reporter('arbitro');
  const { page, errs, ctx } = await openGame(browser, base, { day: 20, seed: 1 });
  const ev = (fn, arg) => page.evaluate(fn, arg);

  // 0. what the parts are promised: every key of ctx is a real system, and the scanner can be wrapped from outside (part 2)
  const ck = await ev(async () => {
    const G = window.__odq.game, m = await import('/o-dia-que-sobra/src/systems/liminar/index.js');
    const missing = m.CTX_KEYS.filter((k) => G.liminar.ctx[k] === undefined || G.liminar.ctx[k] === null);
    const t = G.interaction.targets.get('leitor'); const raw = t.enabled; let calls = 0;
    t.enabled = () => { calls++; return false; }; G.interaction.update(0.016, { acts: [], actDown: false, press: [], look: { yaw: 0, pitch: 0 } }); const wrapped = t.enabled() === false; t.enabled = raw;
    return { missing, wrapped, has: typeof raw };
  });
  ok(ck.missing.length === 0, `ctx carries every promised system (missing: ${ck.missing.join(',') || 'none'})`);
  ok(ck.has === 'function' && ck.wrapped, "the scanner's `enabled` can be wrapped from promoters.js (customers.js untouched)");

  // 0b. an event fired by trigger() leaves the night's plan: it does not run a second time from it
  const tr = await ev(() => {
    const G = window.__odq.game, E = G.events, before = E.plan.filter((p) => !p.pool).map((p) => p.id), id = before[0];
    if (!id) return { id: null, before };
    E.trigger(id);
    const after = E.plan.map((p) => p.id); E.reset(); G.bus.emit('event:end', id); return { id, before, after };
  });
  ok(tr.id === null || !tr.after.includes(tr.id), `trigger(${tr.id}) takes the event out of the plan (plan before: ${tr.before.join(',') || 'empty'})`);

  // 1. the Sun's machine decides who may act
  const sun = await ev(() => {
    const G = window.__odq.game, T = G.liminar.threats, S = G.entity.S, out = {};
    for (const st of ['ausente', 'observacao', 'aproximacao', 'perseguicao', 'ataque', 'sumindo']) {
      S.state = st;
      out[st] = ['voz', 'substituto', 'promotores', 'espaco'].map((w) => (T.allowed(w).ok ? 1 : 0)).join('');
    }
    S.state = 'ausente';
    return out;
  });
  ok(sun.ausente === '1111', `Sun absent: all four may act (${sun.ausente})`);
  ok(sun.observacao === '0110', `Sun watching: only the Substitute and the cutouts go on (${sun.observacao})`);
  ok(sun.aproximacao === '0000' && sun.perseguicao === '0000' && sun.ataque === '0000', `Sun approaching, chasing, attacking: nothing new acts (${sun.aproximacao} ${sun.perseguicao} ${sun.ataque})`);
  ok(sun.sumindo === '0110', `Sun fading: the Substitute and the cutouts only (${sun.sumindo})`);

  // 2. one pressure at a time, 16 s of calm. The arbiter is a private instance with its own clock and stubs of the Sun, the events and the time, so that
  //    the real pieces (the Substitute, the cutouts, the Voice) never hold the turn during the check.
  const mk = () => page.evaluate(async () => {
    const m = await import('/o-dia-que-sobra/src/systems/liminar/threats.js'), G = window.__odq.game;
    const ev = { active: null, state: { hold: false } }, sol = { state: 'ausente' }, tm = { minutes: 30, text: () => '00:30' };
    const T = m.createThreats(G.bus, { entity: sol, events: ev, progression: { ties: { add() {} } }, time: tm, ui: { modalOpen: false }, cal: G.liminar.cal });
    window.__T = T; window.__ev = ev; window.__sol = sol;
    return true;
  });
  await mk();
  const calm = await ev(() => {
    const T = window.__T, r = {};
    r.first = T.begin('voz');
    r.second = T.canStart('substituto').why;
    r.same = T.canStart('voz').why;
    T.end('voz');
    r.afterEnd = T.canStart('substituto').why;
    return r;
  });
  ok(calm.first === true, 'the first pressure is taken');
  ok(calm.second === 'ocupado' && calm.same === 'ja', `a second one waits (${calm.second}, ${calm.same})`);
  ok(calm.afterEnd === 'calma', `right after one ends the calm holds (${calm.afterEnd})`);
  await ev(() => { for (let i = 0; i < 15 * 60; i++) window.__T.update(1 / 60); });
  const at15 = await ev(() => window.__T.canStart('substituto'));
  ok(at15.ok === false && at15.why === 'calma', `15 s after: still calm (${at15.why})`);
  await ev(() => { for (let i = 0; i < 2 * 60; i++) window.__T.update(1 / 60); });
  const at17 = await ev(() => window.__T.canStart('substituto'));
  ok(at17.ok === true, `17 s after: free (${at17.why})`);
  // the Voice's reservation (`events.state.hold = 'voz'`): the Voice may start, everyone else waits; a branch (`true`) holds the Voice too
  const hold = await ev(() => {
    const T = window.__T, E = window.__ev, r = {};
    E.state.hold = 'voz';
    r.voz = T.canStart('voz'); r.sub = T.canStart('substituto').why; r.prom = T.canStart('promotores').why; r.esp = T.canStart('espaco').why;
    E.state.hold = true;
    r.ramoVoz = T.canStart('voz').why; r.ramoSub = T.canStart('substituto').why;
    E.state.hold = false; r.livre = T.canStart('voz').ok;
    return r;
  });
  ok(hold.voz.ok === true && hold.sub === 'voz' && hold.prom === 'voz' && hold.esp === 'voz', `the Voice's reservation gives it the priority (voz ${hold.voz.ok}, others ${hold.sub}/${hold.prom}/${hold.esp})`);
  ok(hold.ramoVoz === 'ramo' && hold.ramoSub === 'ramo' && hold.livre === true, `a story branch still holds all of them (${hold.ramoVoz}/${hold.ramoSub}), free without any hold`);
  // the Sun taking the floor drops whoever held the place
  const drop = await ev(() => {
    const G = window.__odq.game, T = window.__T, S = window.__sol; let told = null;
    G.bus.on('liminar:sol-manda', (w) => { told = w; });
    S.state = 'ausente'; T.end(); T.begin('substituto');
    S.state = 'perseguicao'; T.update(0.01);
    const r = { cur: T.current, told };
    S.state = 'ausente';
    return r;
  });
  ok(drop.cur === null && drop.told === 'substituto', `the Sun takes the floor and the Substitute is told (${JSON.stringify(drop)})`);

  // 3. +2 of attention a night, from five sources
  const att = await ev(() => {
    const G = window.__odq.game, T = G.liminar.threats, before = G.progression.ties.sol;
    T.beginNight();
    const given = [1, 1, 1, 2, 1].map((n, i) => T.attention(n, 'fonte' + i));
    return { before, after: G.progression.ties.sol, given, tonight: T.attentionTonight };
  });
  ok(att.after - att.before === 2 && att.tonight === 2, `five sources give 2 in all (${att.given.join('+')}; ties.sol ${att.before} -> ${att.after})`);
  const att2 = await ev(() => { const G = window.__odq.game, T = G.liminar.threats; T.beginNight(); const b = G.progression.ties.sol; T.attention(1, 'outra noite'); return G.progression.ties.sol - b; });
  ok(att2 === 1, 'the ceiling is per night: a new night gives again');

  // 4. inside a (fake) space: the outside is not stepped, the clock is, 05:20 shuts it
  const setup = await ev(() => {
    const G = window.__odq.game, L = G.liminar, calls = { customers: 0, events: 0, tasks: 0, entity: 0, cameras: 0 };
    const wrap = (obj, key, name) => { const f = obj[key]; obj[key] = function (...a) { calls[name]++; return f.apply(this, a); }; };
    wrap(G.customers, 'update', 'customers'); wrap(G.events, 'update', 'events'); wrap(G.tasks, 'update', 'tasks'); wrap(G.cameras, 'update', 'cameras');
    window.__calls = calls;
    const log = [];
    L.spaces.register({ id: 'a', kind: 'lugar', hidesCameras: true, canArm: () => false, enter() { log.push('enter'); }, exit(w) { log.push('exit:' + w); } });
    G.entity.S.state = 'ausente'; G.time.set(60);
    window.__log = log;
    return { armed: L.spaces.arm('a', { ignoreRecurring: true }) };
  });
  ok(setup.armed === true, 'a space can be armed');
  await step(page, 5);
  const base0 = await ev(() => ({ ...window.__calls }));
  ok(base0.customers > 0 && base0.events > 0 && base0.tasks > 0, `outside a space the same updates do run (${JSON.stringify(base0)})`);
  const hudShown = await ev(() => { const U = window.__odq.game.ui.el; U.obj.hidden = false; U.obj.textContent = 'Meia-noite. Abra o caixa'; U.coach.hidden = false; U.goal.hidden = false; return ['obj', 'coach', 'goal'].map((k) => getComputedStyle(U[k]).visibility); });
  ok(hudShown.every((v) => v === 'visible'), `outside a space the objective, the coach and the goal show (${hudShown})`);
  const went = await ev(() => { const G = window.__odq.game; return { enter: G.liminar.spaces.enter('a'), inside: G.liminar.inside }; });
  ok(went.enter && went.inside, 'the player goes in');
  await step(page, 30);
  const mid = await ev(() => { const G = window.__odq.game; return { calls: { ...window.__calls }, t: G.time.minutes, log: window.__log.slice() }; });
  const t0 = mid.t;
  await step(page, 60 * 6);
  const after = await ev(() => { const G = window.__odq.game; return { calls: { ...window.__calls }, t: G.time.minutes, inside: G.liminar.inside }; });
  ok(mid.log.join() === 'enter', `enter ran once under the cut (${mid.log.join()})`);
  ok(after.calls.customers === mid.calls.customers && after.calls.events === mid.calls.events && after.calls.tasks === mid.calls.tasks, `the outside is not stepped inside (customers ${mid.calls.customers}->${after.calls.customers}, events ${mid.calls.events}->${after.calls.events})`);
  ok(after.calls.cameras === mid.calls.cameras, 'a space that hides the cameras does not step them');
  ok(after.t > t0, `the clock goes on inside (${t0.toFixed(1)} -> ${after.t.toFixed(1)})`);
  const hudIn = await ev(() => ['obj', 'coach', 'goal'].map((k) => getComputedStyle(window.__odq.game.ui.el[k]).visibility));
  ok(hudIn.every((v) => v === 'hidden'), `inside a space the base's objective, coach and goal are out of sight (${hudIn})`);
  const nosave = await ev(() => window.__odq.game.liminar.whyNotNow());
  ok(nosave === 'Não dá para salvar daqui.', `saving inside is refused (${nosave})`);
  // the floor
  await ev(() => window.__odq.game.time.set(319));
  await step(page, 60 * 3);
  const floor = await ev(() => { const G = window.__odq.game; return { t: G.time.minutes, inside: G.liminar.inside, log: window.__log.slice(), armed: G.liminar.spaces.armedIds() }; });
  ok(floor.t >= 320 && !floor.inside && floor.log.join() === 'enter,exit:piso' && floor.armed.length === 0, `at 05:20 the space shuts by itself (t=${floor.t.toFixed(1)} ${floor.log.join()})`);
  const hudOut = await ev(() => ['obj', 'coach', 'goal'].map((k) => getComputedStyle(window.__odq.game.ui.el[k]).visibility));
  ok(hudOut.every((v) => v === 'visible'), `leaving the space gives them back (${hudOut})`);
  const late = await ev(() => { const G = window.__odq.game; return { arm: G.liminar.spaces.arm('a', { ignoreRecurring: true }), why: G.liminar.spaces.whyNotArm('a') }; });
  ok(late.arm === false && late.why === 'piso', `no space is armed after the floor (${late.why})`);

  // 5. nav.rebuild(): the graph reads the plan as it stands
  const navr = await ev(async () => {
    const G = window.__odq.game, m = await import('/o-dia-que-sobra/src/systems/nav.js'), nav = m.getNav(G.world, G.player), p = G.player.st;
    const offCols = G.world.colliders.filter((c) => c.enabled === false && !c.door).length;
    const ax = p.x, az = p.z, bx = p.x + 3, bz = p.z;
    const clear0 = nav.line(ax, az, bx, bz) !== null;
    const h = G.liminar.attach.add('teste', { colliders: [{ id: 'parede-teste', min: [p.x + 1.4, 0, p.z - 2], max: [p.x + 1.6, 2.5, p.z + 2] }] });
    nav.rebuild();
    const blocked = nav.line(ax, az, bx, bz) === null;
    h.show(false, { nav: true });
    const clear1 = nav.line(ax, az, bx, bz) !== null;
    G.liminar.attach.remove('teste'); nav.rebuild();
    const n = nav.rebuild ? 1 : 0;
    return { offCols, clear0, blocked, clear1, n, left: G.world.colliders.some((c) => c.id === 'parede-teste') };
  });
  ok(navr.offCols === 0, `no collider is switched off when the graph is first built (${navr.offCols}); the first build is the one that always was`);
  ok(navr.clear0 && navr.blocked && navr.clear1, `nav.rebuild() sees a piece's wall and its removal (clear ${navr.clear0}, wall ${navr.blocked}, hidden ${navr.clear1})`);
  ok(!navr.left, 'attach.remove takes the colliders out of the shared list');

  ok(errs.length === 0, `console clean (${errs.slice(0, 3).join(' | ')})`);
  await ctx.close();
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
