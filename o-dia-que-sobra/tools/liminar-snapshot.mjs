// The memory card with the liminal expansion's fields, through the real browser path: EXPORTAR CARTAO (the download), a hostile copy refused or cleaned,
// IMPORTAR CARTAO (the file chooser, the confirmation) and CONTINUAR: `run.lim` (sub, s6, abandonos, vistos, dev, ultB, prom) and the night's `snap.lim`
// come back as they went, nothing of them is in plain text beyond what the player already sees, and the file stays under the limit.
import fs from 'node:fs';
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

const LIM = { v: 1, sub: 3, prom: [], abandonos: 1, vistos: { a: 2, b: 1, c: 3, d: 1 }, s6: true, dev: 2, ultB: 5 };

export async function run({ browser, base }) {
  const { ok, failures } = reporter('snapshot');
  const { page, errs, ctx } = await openGame(browser, base, { day: 23, seed: 1 });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await ev(() => window.__odq.game.time.set(90));
  await step(page, 30);

  // 1. a night saved with the expansion's state, then exported
  const saved = await ev((lim) => {
    const G = window.__odq.game;
    Object.assign(G.progression.st.lim, lim, { vistos: { ...lim.vistos } });
    return { why: G.snapshot.whyNotNow({ progression: G.progression, shift: G.shift, cash: G.cash, medication: G.medication, extra: G.extraNow, liminar: G.liminar }), saved: G.saveNow() };
  }, LIM);
  ok(saved.saved !== false, `save now accepted (${saved.why || 'no reason against'})`);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), ev(() => window.__odq.game.exportCard(false))]);
  const file = '/tmp/liminar-card-' + process.pid + '.json';
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  const parsed = JSON.parse(text);
  ok(text.length < 512 * 1024, `the exported file is under the limit (${text.length} bytes)`);
  const lim = parsed.card.run?.lim, sl = parsed.card.run?.snap?.lim;
  ok(lim && lim.sub === 3 && lim.s6 === true && lim.abandonos === 1 && lim.dev === 2 && lim.ultB === 5 && lim.vistos.c === 3, `run.lim in the file: ${JSON.stringify(lim)}`);
  ok(sl && typeof sl === 'object', `snap.lim in the file (${sl ? Object.keys(sl).join(',') : 'missing'})`);
  ok(!/"(resposta|senha|codigo|answer)"/i.test(text), 'no secret answer field in the file');

  // 2. the file read back by the game's own checker: the same lim
  const back = await ev((t) => { const G = window.__odq.game; const r = G.snapshot.parseCardFile(t, t.length, { lastNight: 24 }); return r.ok ? { lim: r.card.run.lim, sl: r.card.run.snap?.lim } : r; }, text);
  ok(back.lim && JSON.stringify(back.lim) === JSON.stringify(lim), 'parseCardFile returns the same run.lim');
  const sameKeys = Object.keys(sl).length === Object.keys(back.sl || {}).length;
  ok(sameKeys && Object.keys(sl).every((k) => JSON.stringify(sl[k]) === JSON.stringify(back.sl?.[k])), `parseCardFile returns the same snap.lim (differs in: ${Object.keys(sl || {}).filter((k) => JSON.stringify(sl[k]) !== JSON.stringify(back.sl?.[k])).map((k) => k + ' ' + JSON.stringify(sl[k]) + ' -> ' + JSON.stringify(back.sl?.[k])).join('; ')})`);

  // 3. a hand-edited copy is cleaned or refused
  const bad = await ev((t) => {
    const G = window.__odq.game, f = JSON.parse(t), r = {};
    f.card.run.lim = { sub: 99, s6: 'yes', abandonos: -4, dev: 1e9, vistos: { a: 'x', z: 5 }, prom: [{ tipo: 'invasor', parada: 99 }], extra: 'free text' };
    const a = G.snapshot.parseCardFile(JSON.stringify(f), 0, { lastNight: 24 });
    r.clean = a.ok ? a.card.run.lim : a;
    const g = JSON.parse(t); g.card.run.snap.lim = 'not an object';
    const b = G.snapshot.parseCardFile(JSON.stringify(g), 0, { lastNight: 24 });
    r.snap = b.ok ? (b.card.run.snap.lim ?? null) : b.reason;
    return r;
  }, text);
  ok(bad.clean.sub === 5 && bad.clean.s6 === false && bad.clean.abandonos === 0 && bad.clean.dev === 99 && bad.clean.vistos.a === 0 && !('extra' in bad.clean) && bad.clean.prom.length === 0, `a hostile run.lim is clamped (${JSON.stringify(bad.clean)})`);
  ok(bad.snap !== 'not an object', `a broken snap.lim does not pass as it was (${JSON.stringify(bad.snap)})`);

  // 4. import through the real chooser: wipe the lim, choose the file, confirm, continue
  await ev(() => { const G = window.__odq.game; G.progression.st.lim.sub = 0; G.progression.st.lim.s6 = false; G.progression.st.lim.vistos.c = 0; G.saveNow(); G.showTitle(); });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), ev(() => { window.__odq.game.importCard(() => {}); })]);
  await chooser.setFiles(file);
  const yes = page.getByText('SIM, SUBSTITUIR');
  await yes.waitFor({ timeout: 10000 });
  await yes.click();
  await ev(async () => { await window.__odq.game.continueRun(); });
  await step(page, 20);
  const after = await ev(() => { const G = window.__odq.game; return { state: G.state, lim: JSON.parse(JSON.stringify(G.progression.st.lim)), min: Math.round(G.time.minutes) }; });
  ok(after.state === 'play', `continue after the import plays (${after.state})`);
  ok(after.lim.sub === 3 && after.lim.s6 === true && after.lim.abandonos === 1 && after.lim.vistos.c === 3 && after.lim.dev === 2 && after.lim.ultB === 5, `the lim came back through the card: ${JSON.stringify(after.lim)}`);
  ok(after.min >= 85, `the night came back at its minute (${after.min})`);
  ok(errs.length === 0, `console clean (${errs.slice(0, 3).join(' | ')})`);
  fs.rmSync(file, { force: true });
  await ctx.close();
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
