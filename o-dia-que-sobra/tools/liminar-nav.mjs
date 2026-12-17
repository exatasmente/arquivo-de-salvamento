// Check "nav" (design 11, part 5): the shop that stretches (space C). The plan at levels 1 and 2, the nav rebuilt with a measured time, a way always from the door to
// every place of the shop, the counter and its parts moved and put back EXACTLY, the conditions of the stretch (empty shop, not seen for 20 s, the premiere), the
// -3 once, the breaker that undoes it, and the card.
// Run alone: PLAYWRIGHT_CORE=... LOOK=1998 node tools/liminar-nav.mjs   (KIND=mobile for the phone)
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

const KEYS = ['balcao', 'caixa', 'leitor', 'esconderijo4', 'cafeteira', 'geladeira1', 'geladeira2', 'porta-estoque', 'porta-escritorio', 'porta-dml', 'sino', 'prateleira1', 'prateleira4', 'prateleira7', 'prateleira10', 'prateleira13', 'prateleira16', 'prateleira19', 'atras-pilha', 'mancha-loja', 'mancha-loja2', 'mancha-loja3', 'spawn'];

export async function run({ browser, base }) {
  const { ok, failures } = reporter('nav');
  const { page, errs, ctx } = await openGame(browser, base, { day: 23, seed: 1 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => window.__odq.game.time.set(100));
  await step(page, 10);

  // a hash of every static buffer of the posto, to prove that level 0 comes back byte for byte
  const hash = () => ev(() => {
    const G = window.__odq.game; let h = 2166136261 >>> 0, n = 0;
    for (const m of G.world.posto.group.children) { const p = m.isMesh && !m.userData.storeModel && m.geometry?.attributes?.position; if (!p) continue; const a = p.array; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ Math.round(a[i] * 10000), 16777619) >>> 0; n += a.length; }
    return `${h}:${n}`;
  });
  const lens = () => ev(async (keys) => {
    const G = window.__odq.game, W = G.world, { getNav } = await import('/o-dia-que-sobra/src/systems/nav.js'), nav = getNav(W, G.player), out = { len: {}, bad: [] };
    for (const k of keys) {
      const p = W.anchors[k].pos;
      if (nav.solidAt(p.x, p.z, 0.3)) { out.bad.push(k + ' em sólido'); continue; }
      const r = nav.path({ x: 9, z: 3.6 }, k); if (!r) { out.bad.push(k + ' sem caminho'); continue; }
      out.len[k] = nav.length({ x: 9, z: 3.6 }, r);
    }
    if (!nav.path({ x: 9, z: 3.6 }, { x: 9.4, z: 6.6 })) out.bad.push('espera sem caminho');
    return out;
  }, KEYS);

  // 1. level 0 -> 1 -> 2 -> 0: the plan, the way, the time of the rebuild
  const h0 = await hash(), L0 = await lens();
  ok(L0.bad.length === 0, `level 0: every place reachable (${L0.bad.join(', ')})`);
  const info = {};
  for (const n of [1, 2]) {
    const d = await ev((n) => {
      const G = window.__odq.game, c = G.liminar.spaces.get('c'); c.force(n); const W = G.world, A = W.anchors;
      return { desc: c.describe(), caixaZ: A.caixa.pos.z, balcaoZ: A.balcao.pos.z, col: W.colliders.filter((q) => !q.door && !q.liminar && Math.abs(q.min[0] - 10.2) < 0.02 && Math.abs(q.max[0] - 15.9) < 0.02 && q.max[1] <= 1.01).map((q) => [q.min[2], q.max[2]]) };
    }, n);
    const L = await lens(); info[n] = { d, L };
    ok(L.bad.length === 0, `level ${n}: every place reachable, none inside a solid (${L.bad.join(', ')})`);
    ok(d.desc.nivel === n && d.desc.navMs > 0, `level ${n}: set; nav rebuild took ${d.desc.navMs} ms`);
    ok(Math.abs(d.caixaZ - (9.4 + d.desc.recuo)) < 1e-6 && Math.abs(d.balcaoZ - (7.2 + d.desc.recuo)) < 1e-6, `level ${n}: the register's and the counter's anchors went ${d.desc.recuo} m south`);
    ok(d.col.length === 1 && Math.abs(d.col[0][0] - (8.05 + d.desc.recuo)) < 1e-6, `level ${n}: the counter's collider went with them`);
    ok(d.desc.triangulosMovidos > 100, `level ${n}: ${d.desc.triangulosMovidos} triangles of the counter and its parts moved`);
  }
  ok(info[1].L.len.balcao - L0.len.balcao > 2.5 && info[2].L.len.balcao > info[1].L.len.balcao, `the way to the counter grows: ${L0.len.balcao.toFixed(1)} -> ${info[1].L.len.balcao.toFixed(1)} -> ${info[2].L.len.balcao.toFixed(1)} m`);
  ok(info[1].L.len.caixa - L0.len.caixa > 2.5 && info[2].L.len.caixa - L0.len.caixa > 2.5, `the way to the register grows: ${L0.len.caixa.toFixed(1)} -> ${info[1].L.len.caixa.toFixed(1)} -> ${info[2].L.len.caixa.toFixed(1)} m`);
  ok(Math.max(info[1].d.desc.navMs, info[2].d.desc.navMs) < 1500, `the nav switch is cheap enough (${info[1].d.desc.navMs} and ${info[2].d.desc.navMs} ms, 56 x 52 grid)`);
  await ev(() => window.__odq.game.liminar.spaces.get('c').force(0));
  const h1 = await hash(), L1 = await lens();
  ok(h0 === h1, `level 0 again: the static buffers are exactly as they were (${h0})`);
  ok(JSON.stringify(L0.len) === JSON.stringify(L1.len), 'level 0 again: every way has exactly its old length');
  const back = await ev(() => { const A = window.__odq.game.world.anchors; return [A.caixa.pos.z, A.balcao.pos.z, A.monitorTela.pos.z]; });
  ok(Math.abs(back[0] - 9.4) < 1e-9 && Math.abs(back[1] - 7.2) < 1e-9 && Math.abs(back[2] - 8.6945) < 0.01, `level 0 again: the anchors are home (${back.map((v) => v.toFixed(2))})`);

  // 2. the conditions: seeing the counter resets the count; outside for 20 s makes level 1 (the shop is kept empty and the Sun far, the clock runs meanwhile)
  const calm = `window.__calm = (sec) => { const G = window.__odq.game; for (let k = 0; k < sec; k++) { G.customers.clear(); G.customers.enable(false); G.entity.S.state = 'ausente'; for (let i = 0; i < 60; i++) G.step(1 / 60); } }`;
  await ev(calm);
  const cond = await ev(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), r = {};
    r.plan = G.liminar.plan.espacos.c; r.premiere = G.liminar.plan.estreia?.peca;
    G.player.place({ x: 5, z: -2 }, 0); window.__calm(10); r.out10 = [c.level, c.describe().semVer];
    G.player.place({ x: 12, z: 6.5 }, Math.PI); window.__calm(3); r.seen = [c.level, c.describe().semVer];        // inside, looking south at the counter: the count starts over
    G.player.place({ x: 5, z: -2 }, 0); window.__calm(15); r.at15 = [c.level, c.describe().semVer];
    window.__calm(8); r.at23 = c.level;
    return r;
  });
  ok(cond.plan === true && cond.premiere === 'loja', 'night 23: the plan lets the shop stretch (the premiere)');
  ok(cond.out10[0] === 0 && cond.out10[1] > 8, `outside for 10 s: the count runs (${cond.out10[1]})`);
  ok(cond.seen[0] === 0 && cond.seen[1] < 1, `seeing the counter: the count starts over (level ${cond.seen[0]}, count ${cond.seen[1]})`);
  ok(cond.at15[0] === 0 && cond.at15[1] > 13, `outside for 15 s: not yet (count ${cond.at15[1]})`);
  ok(cond.at23 === 1, 'outside for more than 20 s: the shop is at level 1');

  // 3. the second level waits for its gap; the -3 once when the player sees it
  const second = await ev(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), r = {};
    window.__calm(30); r.lvAfter30 = c.level;
    G.time.set(G.time.minutes + 30); window.__calm(30); r.lvAfterGap = c.level;
    return r;
  });
  ok(second.lvAfter30 === 1, 'level 2 waits for the gap between levels');
  ok(second.lvAfterGap === 2, `after the gap and 20 s unseen the shop reaches level 2 (${second.lvAfterGap})`);
  const sane = await ev(() => {
    const G = window.__odq.game, r = {}, s0 = G.sanity.value;
    G.player.place({ x: 9, z: 3.8 }, Math.atan2(-(13 - 9), -(8.4 - 3.8)));
    G.step(1 / 60); G.step(1 / 60);
    r.d1 = G.sanity.value - s0;
    window.__calm(5);
    r.d2 = G.sanity.value - s0; r.noticed = G.liminar.spaces.get('c').describe().percebida;
    return r;
  });
  ok(sane.noticed && sane.d1 <= -2.5 && sane.d2 > -4.5, `seeing the shop bigger takes 3 of sanity, once (${sane.d1.toFixed(1)}, then ${sane.d2.toFixed(1)})`);

  // 4. the card: save the level, put it at 0, load it back
  const card = await ev(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), r = {};
    const snap = G.liminar.snapshotState(); r.saved = snap.esp?.c || null;
    c.force(0); r.zero = c.level;
    G.liminar.restoreState(JSON.parse(JSON.stringify(snap))); r.after = c.level;
    return r;
  });
  ok(card.saved && card.saved.n === 2 && card.zero === 0 && card.after === 2, `save now keeps the level and gives it back (${JSON.stringify(card.saved)})`);

  // 5. the undo: the shop's breaker off, by the player's choice, for 10 s, takes it back to normal in the dark
  const undo = await ev(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), B = G.liminar.breakers, r = {};
    G.player.place({ x: 5, z: -2 }, 0);
    G.chores.clear(); G.world.posto.breakers.setOn('loja', true);
    B.toggle('loja');
    window.__calm(6);
    r.at6 = c.level;
    window.__calm(5);
    r.at11 = c.level; r.dark = !G.world.posto.breakers.isOn('loja');
    B.toggle('loja');
    return r;
  });
  ok(undo.dark && undo.at6 === 2 && undo.at11 === 0, `shop dark by choice: still stretched at 6 s (${undo.at6}), normal after 10 s (${undo.at11})`);
  ok((await hash()) === h0, 'after the undo the buffers are the original ones again');

  // 6. 06:00 puts it away, a new night starts at 0, the event arms it
  const fin = await ev(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), r = {};
    c.force(1); G.bus.emit('night:settle'); r.settle = c.level;
    c.force(1); G.liminar.beginNight(23); r.begin = c.level; r.armedAtOpen = c.describe().armada;
    G.bus.emit('liminar:loja-arma'); r.armedByEvent = c.describe().armada;
    return r;
  });
  ok(fin.settle === 0 && fin.begin === 0 && !fin.armedAtOpen && fin.armedByEvent, 'at 06:00 and at the next opening the plan is normal; the event arms it');
  ok((await hash()) === h0, 'the posto buffers are the original ones at the end');

  // 7. the new picture: the level already at 2 when the models of stage 4 arrive (a saved night, the first switch of look, a slow network)
  ok(errs.length === 0, `console clean (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close();
  const keepLook = process.env.LOOK; delete process.env.LOOK;
  const nv = await openGame(browser, base, { day: 23, seed: 1 }); if (keepLook) process.env.LOOK = keepLook;
  const evn = (fn, arg) => nv.page.evaluate(fn, arg);
  const first = await evn(() => { const G = window.__odq.game; G.time.set(100); const c = G.liminar.spaces.get('c'); c.restoreState({ n: 2, ar: 1 }); return { active: Boolean(G.world.posto.store.active), mode: window.__odq.render.mode }; });
  await nv.page.waitForFunction(() => window.__odq.game.world.posto.store.active, null, { timeout: 120000 }).catch(() => {});
  await step(nv.page, 30);
  const nov = await evn(() => {
    const G = window.__odq.game, c = G.liminar.spaces.get('c'), out = { level: c.level, active: Boolean(G.world.posto.store.active), m: {} };
    G.world.group.traverse((o) => { if (o.isMesh && o.userData.storeModel && o.matrixAutoUpdate === false && ['balcao', 'caixa', 'leitor', 'monitor'].includes(o.userData.entityId)) out.m[o.userData.entityId] = +(o.matrix.elements[14] - (o.userData.__z0 ?? NaN)).toFixed(3); });
    return out;
  });
  ok(first.mode === 'novo', `the look is the new one (${first.mode}; models already in at the restore: ${first.active})`);
  ok(nov.active && nov.level === 2, `a level restored before the gondolas are built is applied afterwards (level ${nov.level})`);
  ok(['balcao', 'caixa', 'leitor', 'monitor'].every((k) => nov.m[k] === 1.2), `the glb of the counter, register, scanner and monitor are 1.2 m south (${JSON.stringify(nov.m)})`);
  await evn(() => window.__odq.game.liminar.spaces.get('c').force(0));
  const nov0 = await evn(() => { const G = window.__odq.game, o = {}; G.world.group.traverse((m) => { if (m.isMesh && m.userData.storeModel && m.matrixAutoUpdate === false && ['balcao', 'caixa', 'leitor', 'monitor'].includes(m.userData.entityId)) o[m.userData.entityId] = +(m.matrix.elements[14] - m.userData.__z0).toFixed(3); }); return o; });
  ok(Object.values(nov0).length === 4 && Object.values(nov0).every((v) => v === 0), `level 0: the glb are home (${JSON.stringify(nov0)})`);
  ok(nv.errs.length === 0, `console clean in the new look (${nv.errs.slice(0, 2).join(' | ')})`);
  await nv.ctx.close();
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
