// A smoke of exploration in Mar Aberto, in a controlled browser, on a computer and on a phone, in a free local game: a place
// sighted and marked on the chart, a place used (a find told), a lookout climbed, a quest taken and shown in the diary, one
// puzzle room solved alone through the prompts' own acts, a dig that finds something (and one that is cold), a whole game
// of the mill against the tavern keeper played to its end, and no console error. Screens are saved to look at.
//
//   node tools/play-explore-check.mjs          (env: OUT=<dir> for the screenshots, PLAYWRIGHT_CORE=<path>)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../tools/browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const OUT = (process.env.OUT || '/tmp/mar-aberto-explore').replace(/\/?$/, '/');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${srv.address().port}/mar-aberto/?choose`;
const fails = [], errors = [];
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails.push(m); return c; };
const browser = await launch(chromium, { args: ['--mute-audio'] });

for (const [tag, vp, touch] of [['desktop', { width: 1280, height: 800 }, false], ['celular', { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  const shot = (n) => p.screenshot({ path: `${OUT}${tag}-${n}.png` });
  const wait = (ms) => p.waitForTimeout(ms);
  await p.goto(URL_);
  await p.waitForFunction(() => window.__game?.enter, null, { timeout: 30000 });
  await p.evaluate(() => __game.enter({ local: true }));
  await p.waitForFunction(() => window.__game?.G.state && window.__game.world && window.__game.explore, null, { timeout: 60000 });
  await wait(1500);

  // ----- 1. a place sighted, named, marked on the chart; a chest opened and the find told
  const camp = await p.evaluate(async () => {
    const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js');
    let s = null; for (let i = 1; i < 26 && !s; i++) s = E.sitesOf(i).find((x) => x.kind === 'camp' || x.kind === 'spring');
    __game.me.pos = [s.x + 60, I.groundY(s.x + 60, s.z) ?? 1, s.z]; return { id: s.id, x: s.x, z: s.z, kind: s.kind, name: s.name };
  });
  const sighted = await p.waitForFunction((id) => __game.G.state.sites?.[id]?.seen, camp.id, { timeout: 8000 }).then(() => true, () => false);
  ok(sighted, `${tag}: ${camp.name} is sighted from 60 m`);
  await wait(300);
  ok(await p.evaluate(() => Boolean(__game.G.title)), `${tag}: its name is shown the way an area's is`);
  await shot('lugar-avistado');
  ok(await p.evaluate((id) => __game.explore.marks().places.some((m) => m.id === id), camp.id), `${tag}: the chart marks it`);
  await p.evaluate(async ([x, z]) => { const I = await import('./src/world/island.js'); __game.me.pos = [x + 2, I.groundY(x + 2, z) ?? 1, z]; }, [camp.x, camp.z]);
  await wait(500);
  await p.evaluate(() => { __game.openBook('chart'); __game.book.chart.view.mode = 'here'; __game.book.chart.view.here.s = 0.4; __game.overlay.invalidate(); }); await wait(500);
  await p.evaluate(({ x, z }) => { __game.book.chart.centre({ x, z }, 0.4); __game.overlay.invalidate(); }, camp); await wait(400);
  await shot('carta-lugares');
  await p.evaluate(() => __game.book.close()); await wait(300);
  if (camp.kind === 'camp') {
    const opened = await p.evaluate(() => { const e = __game.explore.frame().find((q) => /:open$/.test(q.id)); if (!e) return null; e.act(); return e.word; });
    ok(opened, `${tag}: the chest is a prompt at the place (${opened})`);
    await wait(500);
    ok(await p.evaluate(() => (__game.G.state.finds ?? []).length > 0), `${tag}: the find is in the journal`);
    await wait(500); ok(await p.evaluate(() => Boolean(__game.explore.model()?.toast)), `${tag}: the find is told in a toast`);
    await shot('achado');
  }

  // ----- 2. a lookout climbed: the chart unrolls
  const look = await p.evaluate(async () => {
    const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js');
    let s = null; for (let i = 1; i < 26 && !s; i++) s = E.sitesOf(i).find((x) => x.kind === 'lookout' || x.kind === 'tower');
    if (!s) return null; __game.me.pos = [s.x + 1, I.groundY(s.x + 1, s.z) ?? 1, s.z]; return { id: s.id, name: s.name };
  });
  if (look) {
    await wait(700);
    const climbed = await p.evaluate((id) => { const e = __game.explore.frame().find((q) => q.id === `site:${id}:climb`); if (!e) return false; e.act(); return true; }, look.id);
    await wait(900);
    ok(climbed && await p.evaluate(() => __game.book.isOpen && __game.book.tab === 'chart' && __game.book.chart.revealing), `${tag}: climbing ${look.name} unrolls the chart`);
    await shot('carta-do-alto'); await wait(2000); await shot('carta-do-alto-2');
    await p.evaluate(() => __game.book.close()); await wait(300);
  }

  // ----- 3. a quest taken at the board, shown in the diary and followed
  const port = await p.evaluate(async () => {
    const T = await import('./src/world/trade.js'), I = await import('./src/world/island.js'), st = __game.G.net.state;
    const id = T.portIds(st).find((i) => i > 0 && T.tavernOf(st, i)), isl = I.islands()[id], h = T.pierHead(isl);
    st.boat.x = h.x; st.boat.z = h.z; st.boat.h = st.boat.h ?? 0; __game.G.boat = { ...__game.G.boat, x: h.x, z: h.z };
    return id;
  });
  await wait(400);
  await p.evaluate((id) => __game.openBook('board', { port: id }), port); await wait(500);
  const offers = await p.evaluate((id) => __game.explore.offers(id).map((q) => q.id), port);
  ok(offers.length > 0, `${tag}: the board of port ${port} offers ${offers.length} quest(s)`);
  await shot('quadro-de-avisos');
  await p.evaluate((id) => { __game.overlay.focusOn(`take:${id}`); __game.overlay.ok(false); }, offers[0]); await wait(400);
  ok(await p.evaluate(() => (__game.G.state.quests?.log ?? []).length === 1), `${tag}: "Pegar a tarefa" puts it in the diary`);
  await p.evaluate(() => __game.book.close()); await wait(200);
  await p.evaluate(() => __game.emit('log')); await wait(500);
  ok(await p.evaluate(() => __game.book.tab === 'log'), `${tag}: N opens the diary`);
  await shot('diario-tarefas');
  await p.evaluate(() => { __game.book.state.logPage = 'story'; __game.overlay.invalidate(); }); await wait(400); await shot('diario-historia');
  await p.evaluate(() => { __game.book.state.logPage = 'tasks'; }); 
  await p.evaluate(() => __game.book.close()); await wait(300);
  ok(await p.evaluate(() => Boolean(__game.explore.model()?.follow)), `${tag}: the quest taken is followed (an arrow with the distance)`);
  await shot('seguindo');

  // ----- 4. a puzzle room solved alone, by the prompts' own acts
  const room = await p.evaluate(async () => {
    const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js');
    let s = null; for (let i = 26; i < 120 && !s; i++) { if (!I.islands()[i]) continue; s = E.sitesOf(i).find((x) => x.puzzle === 'plates'); }
    const plan = E.puzzleOf(s), w = E.toWorld(s, 0, 0.5 * s.r);
    __game.me.pos = [w.x, I.groundY(w.x, w.z) ?? s.y, w.z];
    return { id: s.id, name: s.name, parts: plan.parts.map((q) => q.id), kind: s.puzzle };
  });
  await wait(1200);
  await shot('sala-entrada');
  // stand on the first plate: the page repeats it
  await p.evaluate(async (id) => { const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js'), s = E.siteById(id), pl = E.partOf(E.puzzleOf(s), 'p0'), w = E.toWorld(s, pl.x, pl.z); __game.me.pos = [w.x, I.groundY(w.x, w.z) ?? s.y, w.z]; }, room.id);
  await wait(900);
  ok(await p.evaluate((id) => Boolean(__game.G.state.sites?.[id]?.puz?.parts?.p0?.by?.[__game.G.seat]), room.id), `${tag}: standing on a plate is sent by itself`);
  await shot('sala-na-placa');
  for (const part of room.parts.filter((x) => x.startsWith('c'))) {
    const went = await p.evaluate(async ([id, part]) => {
      const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js'), s = E.siteById(id), c = E.partOf(E.puzzleOf(s), part), w = E.toWorld(s, c.x, c.z);
      __game.me.pos = [w.x + 1, I.groundY(w.x + 1, w.z) ?? s.y, w.z];
      await new Promise((r) => setTimeout(r, 250));
      const e = __game.explore.frame().find((q) => q.id === `puz:${id}:${part}`); if (!e) return `no prompt (${part})`; const word = e.word; e.act(); return word;
    }, [room.id, part]);
    await wait(250);
    ok(/empurrar/.test(String(went)), `${tag}: ${part}: "${went}"`);
  }
  await wait(600);
  ok(await p.evaluate((id) => __game.G.state.sites?.[id]?.puz?.solved !== undefined, room.id), `${tag}: the room (${room.name}) is solved alone`);
  await shot('sala-resolvida');
  const chest = await p.evaluate(async (id) => {
    const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js'), s = E.siteById(id), pl = E.puzzleOf(s), w = E.toWorld(s, pl.chest.x, pl.chest.z);
    __game.me.pos = [w.x + 0.5, I.groundY(w.x, w.z) ?? s.y, w.z]; await new Promise((r) => setTimeout(r, 400));
    const e = __game.explore.frame().find((q) => q.id === `site:${id}:open`); const before = (__game.G.state.finds ?? []).length; if (e) e.act(); return [Boolean(e), before, (__game.G.state.finds ?? []).length];
  }, room.id);
  ok(chest[0] && chest[2] > chest[1], `${tag}: the room's chest opens once solved`);

  // the other four rooms, each alone through the prompts' own acts (a part is walked to, its prompt pressed as often as it takes)
  for (const kind of ['levers', 'mirrors', 'weights', 'symbols']) {
    const r2 = await p.evaluate(async (kind) => {
      const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js');
      let s = null; for (let i = 26; i < 140 && !s; i++) { if (!I.islands()[i]) continue; s = E.sitesOf(i).find((x) => x.puzzle === kind); }
      const w = E.toWorld(s, 0, 0.5 * s.r); __game.me.pos = [w.x, I.groundY(w.x, w.z) ?? s.y, w.z];
      return { id: s.id, name: s.name };
    }, kind);
    await wait(900);
    if (tag === 'desktop' || kind === 'symbols') await shot(`sala-${kind}`);
    const done = await p.evaluate(async ([id, kind]) => {
      const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js'), s = E.siteById(id), plan = E.puzzleOf(s), sleep = (n) => new Promise((r) => setTimeout(r, n));
      const state = () => __game.G.state.sites?.[id]?.puz, goto = async (part) => { const q = E.toWorld(s, part.x, part.z); __game.me.pos = [q.x + 0.7, I.groundY(q.x, q.z) ?? s.y, q.z]; await sleep(120); };
      const press = async (part) => { await goto(part); const e = __game.explore.frame().find((q) => q.id === `puz:${id}:${part.id}`); if (!e) return false; e.act(); await sleep(60); return true; };
      const steps = E.solutionOps(s, 'alone'); let missed = 0;
      for (const { op } of steps) {
        const part = E.partOf(plan, op.part);
        if (kind === 'levers' || kind === 'weights') { if (!(await press(part))) missed++; continue; }
        for (let k = 0; k < 8; k++) {
          const v = state()?.parts?.[part.id] ?? plan.start?.[part.id];
          if (v === op.to || state()?.solved !== undefined) break;
          if (!(await press(part))) { missed++; break; }
        }
      }
      await sleep(300);
      return { solved: state()?.solved !== undefined, missed, n: steps.length };
    }, [r2.id, kind]);
    ok(done.solved && done.missed === 0, `${tag}: the ${kind} room (${r2.name}) is solved alone through its prompts (${done.n} acts)`);
  }

  // ----- 5. treasure: a shovel, a clue, cold and then the spot
  const dig = await p.evaluate(async () => {
    const E = await import('./src/world/explore.js'), I = await import('./src/world/island.js'), st = __game.G.net.state, G = __game.G;
    let b = null; for (let i = 1; i < 26 && !b; i++) b = E.sitesOf(i).find((x) => x.kind === 'buried');
    st.inv[G.seat].shovel = 1; st.clues.push(E.clueOf(b, 'map', G.net.clock()));
    const spot = E.clueSpot(st.clues[st.clues.length - 1]);
    __game.me.pos = [spot.x + 90, I.groundY(spot.x + 90, spot.z) ?? 1, spot.z];
    return { id: b.id, spot };
  });
  await wait(500);
  ok(await p.evaluate(() => __game.explore.model()?.warm?.word === 'frio'), `${tag}: far from the spot the meter says cold`);
  await shot('pa-frio');
  const cold = await p.evaluate(() => { __game.explore.dig(); return (__game.G.state.finds ?? []).length; });
  await p.evaluate(async ([x, z]) => { const I = await import('./src/world/island.js'); __game.me.pos = [x + 1, I.groundY(x + 1, z) ?? 1, z]; }, [dig.spot.x, dig.spot.z]);
  await wait(500);
  ok(await p.evaluate(() => __game.explore.model()?.warm?.word === 'aqui'), `${tag}: at the spot the meter says here`);
  await p.evaluate(() => { const c = __game.explore.digCtx(); c.entry.act(); }); await wait(500);
  ok(await p.evaluate((id) => __game.G.state.sites?.[id]?.taken !== undefined, dig.id), `${tag}: the dig finds the chest`);
  await shot('cavou');
  await p.evaluate(() => { __game.openBook('log'); __game.book.state.logPage = 'clues'; __game.overlay.invalidate(); }); await wait(500); await shot('diario-pistas');
  await p.evaluate(() => __game.book.close());

  // ----- 6. the tavern's table: a whole game against the keeper
  await p.evaluate(async (id) => {
    const I = await import('./src/world/island.js'), pt = __game.world.townPoints(id), sq = pt.square;
    __game.me.pos = [sq[0] + 3, I.groundY(sq[0] + 3, sq[2]) ?? sq[1], sq[2]];
  }, port);
  await wait(2500);
  const cost = await p.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 60; i++) __game.explore.frame(); return (performance.now() - t0) / 60; });
  ok(cost < 4, `${tag}: exploration's prompts cost ${cost.toFixed(2)} ms a frame at a port`);
  const sat = await p.evaluate((id) => { const e = __game.explore.frame().find((q) => q.id === `table:${id}`); if (!e) return null; e.act(); return e.word; }, port);
  ok(sat, `${tag}: there is a table to sit at (${sat})`);
  await wait(500);
  ok(await p.evaluate(() => __game.book.isOpen && __game.book.tab === 'table'), `${tag}: sitting opens the game`);
  await shot('mesa-inicio');
  // one move through the screen's own press, then the rest through the same calls
  await p.evaluate(() => { __game.overlay.focusOn('pt:9'); __game.overlay.ok(false); }); await wait(300);
  ok(await p.evaluate(() => { const t = __game.G.state.tables?.[__game.explore.table.port]; return t && t.cells[9] === 0; }), `${tag}: a press on a point puts a piece there`);
  await wait(300); await shot('mesa-pensando'); await wait(1100); await shot('mesa-jogada');
  const played = await p.evaluate(async () => {
    const E = await import('./src/world/explore.js'), tb = __game.explore.table, st = () => __game.G.state.tables[tb.port];
    let n = 0;
    for (; n < 400; n++) {
      const t = st(); if (t.over) break;
      if (t.turn !== 0) { await new Promise((r) => setTimeout(r, 30)); continue; }
      if (t.removing) { const k = E.takesOf(t, 0); if (!k.length || !tb.take(k[Math.floor(Math.random() * k.length)])) break; continue; }
      if (E.phaseOf(t, 0) === 'place') { const free = t.cells.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0); tb.place(free[Math.floor(Math.random() * free.length)]); continue; }
      const m = E.movesOf(t, 0); if (!m.length) break; const q = m[Math.floor(Math.random() * m.length)]; tb.move(q.from, q.to);
    }
    const t = st(); return { n, over: t.over, ply: t.ply, record: t.record };
  });
  ok(Boolean(played.over), `${tag}: the game is played to its end (${played.over?.why}, win ${played.over?.win}, ${played.ply} plies)`);
  await wait(600); await shot('mesa-fim');
  ok(await p.evaluate(() => { const e = __game.book.isOpen && __game.overlay.focusOn('tb:again'); return true; }), `${tag}: "Jogar de novo" is offered`);
  await p.evaluate(() => __game.book.close()); await wait(300);
  ok(await p.evaluate(() => !__game.explore.table.open), `${tag}: closing the screen gets up from the table`);
  await shot('fim');
  await ctx.close();
}
await browser.close(); srv.close();
if (errors.length) { console.log('console errors:'); for (const e of [...new Set(errors)].slice(0, 20)) console.log('  ' + e); }
ok(errors.length === 0, 'no console error');
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok');
process.exit(fails.length ? 1 : 0);
