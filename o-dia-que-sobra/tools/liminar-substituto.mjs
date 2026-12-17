// Part 1, the Substitute (design 4): the machine (sombra, obra, feito), the camera, the check with an hour that cannot be, the four ways it is wrong and undone,
// the player who comes in time, the Sun that rules, the pump 4 never chosen, the 06:00 charge and the counter `sub`, the warnings, "save now".
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';

// The figure's SHAPE on a camera's picture (not a pixel count): render the camera with and without it, and measure the box of what changes, on the 160 x 120 scale.
// A person standing is tall and thin: at least `minH` px tall (25 on cam1, 12 elsewhere) and taller than 1.8 times its width.
export const SHAPE_SRC = `(g, cam) => {
  const C = window.__odq.game.cameras; C.setSync(true); const t = C.now + 1;
  const grab = () => { const cv = C.film(t, { kind: 'cam', cam }); const c = cv.getContext('2d', { willReadFrequently: true }); return [c.getImageData(0, 0, cv.width, cv.height).data.slice(), cv.width, cv.height]; };
  const [a, w, h] = grab(); g.visible = false; const [b] = grab(); g.visible = true;
  const rows = new Array(h).fill(0), cols = new Array(w).fill(0); let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (Math.abs(a[i] - b[i]) > 30) { rows[y]++; cols[x]++; n++; } }
  const span = (v) => { let lo = -1, hi = -1; v.forEach((c, i) => { if (c >= 2) { if (lo < 0) lo = i; hi = i; } }); return lo < 0 ? 0 : hi - lo + 1; };
  return { n, cam, h: Math.round(span(rows) / (h / 120)), w: Math.round(span(cols) / (w / 160)) };
}`;
const shapeOk = (r, minH) => r.h >= minH && r.h > 1.8 * r.w;

export async function run({ browser, base }) {
  const { ok, failures } = reporter('substituto');
  for (const day of [12, 20]) {
    const { page, errs, ctx } = await openGame(browser, base, { day, seed: 1 });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const tag = `night ${day}`;
    const exists = await ev(() => Boolean(window.__odq.game.liminar.substitute));
    ok(exists, `${tag}: the Substitute is mounted`);
    // a quiet night: no event, the Sun away, the player far in the stock room looking at a wall
    const t0 = day >= 20 ? 120 : 262;
    const prep = async (kind) => {
      await ev(([k, b]) => {
        const G = window.__odq.game;
        G.chores.clear(); for (let i = G.tasks.list.length - 1; i >= 0; i--) if (!['ponto', 'abrir-caixa', 'fechar-caixa'].includes(G.tasks.list[i].id)) G.tasks.list.splice(i, 1);
        G.liminar.plan.substituto.obras = 9; G.time.set(b); G.entity.S.state = 'ausente'; G.events.reset(); Object.defineProperty(G.events.state, 'hold', { get: () => false, set() {}, configurable: true }); G.customers.enable(false); G.customers.list.length = 0;
        G.liminar.substitute?.restoreState?.({ v: 1, ult: -999, r: [] });
        G.player.place({ x: 4, z: 18 }, Math.PI); G.player.st.pitch = 0;
        G.chores.begin(1, G.progression.st.day);
        if (k === 'lixo') G.chores.spawn('lixo');
        if (k === 'bomba') { G.customers.freePump = () => 2; G.chores.spawn('bomba-travada'); G.customers.list.length = 0; }
        if (k === 'quadro') G.chores.spawn('disjuntor');
        if (k === 'repor') G.tasks.startRestock(1, 7);
        G.tasks.update(0.01);
      }, [kind, t0]);
      await step(page, 30);
      await ev((b) => window.__odq.game.time.set(b + 21), t0);      // 30 game minutes later: pending long enough
    };
    const until = async (cond, cap = 60 * 40) => {
      for (let i = 0; i < cap / 30; i++) { await step(page, 30); if (await ev(cond)) return true; }
      return false;
    };
    for (const kind of ['lixo', 'repor', 'bomba', 'quadro']) {
      await prep(kind);
      const state = () => ev(() => window.__odq.game.liminar.substitute.describe());
      await ev(() => { window.__odq.game.liminar.threats.reset(); });
      const sombra = await until(() => window.__odq.game.liminar.substitute.describe().estado === 'sombra', 60 * 10);
      ok(sombra, `${tag} ${kind}: a sombra begins when the player is away and the task is old`);
      if (!sombra) console.log(JSON.stringify(await state()), JSON.stringify(await ev(() => ({ m: window.__odq.game.time.minutes, c: window.__odq.game.liminar.threats.canStart('substituto'), modal: window.__odq.game.ui.modalOpen, cl: window.__odq.game.closing.on, sol: window.__odq.game.entity.state, str: window.__odq.game.customers.list.length, t: window.__odq.game.tasks.list.map((q) => q.id + ':' + q.kind + ':' + q.done) }))));
      if (sombra) {
        // the figure is on the camera's picture: the frame with it differs from the frame without it (deterministic: the same instant of the camera's clock)
        const px = await ev(([src]) => { const S = window.__odq.game.liminar.substitute, g = S.ghost, cam = S.describe().trabalho?.cam; return g && cam ? (0, eval)(src)(g, cam) : { n: -1, cam, h: 0, w: 0 }; }, [SHAPE_SRC]);
        ok(shapeOk(px, px.cam === 'cam1' ? 25 : 12), `${tag} ${kind}: the figure on ${px.cam} is a person standing (box ${px.w} x ${px.h} px on 160 x 120, ${px.n} pixels change)`);
        const fim = await until(() => window.__odq.game.liminar.substitute.describe().obras.length > 0, 60 * 40);
        ok(fim, `${tag} ${kind}: the work is done`);
        if (!fim) console.log(JSON.stringify(await state()), await ev(() => { const G = window.__odq.game, s = G.liminar.substitute; return JSON.stringify({ m: G.time.minutes, a: G.kit?.area?.(), look: 0 }); }));
        const d = await state();
        const rec = d.obras[0];
        if (rec) {
          const info = await ev(() => { const G = window.__odq.game; const t = G.tasks.list.find((q) => q.crooked); return { crooked: Boolean(t), done: t?.done, stamp: t && G.tasks.doneStamp(t), min: G.time.minutes, week: G.progression.st.week, inc: G.office.incidents.some((i) => i.tipo === 'tarefa-feita-por-outro') }; });
          ok(info.crooked && info.done, `${tag} ${kind}: the task is checked by itself`);
          ok(info.inc, `${tag} ${kind}: the incident was registered`);
          const hm = (s) => { const [h, m] = s.split(':').map(Number); return h < 12 ? h * 60 + m : h * 60 + m - 1440; };
          const sm = hm(info.stamp);
          if (info.week === 2) ok(sm < 0, `${tag}: week 2 stamp is before the shift (${info.stamp})`);
          if (info.week === 3) ok(sm > info.min, `${tag}: week 3 stamp is in the future (${info.stamp} at ${info.min})`);
          if (info.week === 4) ok(sm <= info.min && sm > info.min - 60, `${tag}: week 4 stamp is plausible (${info.stamp})`);
          // wrong state, then undo
          const wr = await ev((k) => {
            const G = window.__odq.game, W = G.world, r = {};
            if (k === 'repor') { const row = W.shelves.find((s) => s && s.vintage); r.ok = Boolean(row) && row.stock === row.slots; }
            if (k === 'bomba') { const P = W.posto.pumps[2]; r.ok = !P.jammed && !P.nozzles.comum.visible; }
            if (k === 'quadro') r.ok = !W.posto.breakers.isOn('cobertura') && G.liminar.breakers.by('cobertura') === 'substituto' && W.board.want;
            if (k === 'lixo') r.ok = G.liminar.attach.ids().some((i) => i.startsWith('sub-saco-'));
            return r;
          }, kind);
          ok(wr.ok, `${tag} ${kind}: the world is wrong`);
          // save now and continue keeps it wrong
          const snap = await ev(() => JSON.parse(JSON.stringify(window.__odq.game.liminar.substitute.snapshotState())));
          ok(snap.r.length === 1 && snap.r[0].f === 0, `${tag} ${kind}: "save now" keeps the work`);
          // undo by the direct action each interaction has
          const undone = await ev((k) => {
            const G = window.__odq.game, T = G.interaction.targets, hold = (id) => { const t = T.get(id); if (!t) return false; t.hold.start(); for (let i = 0; i < 400; i++) t.hold.update(0.05, 0.2 + i * 0.05); return true; };
            let r = {};
            G.inventory.clearCarry(); G.world.board.want = true; G.world.board.k = 1;
            if (k === 'repor') { const id = [...T.keys()].find((x) => x.startsWith('sub-recolher')); r.h = hold(id); r.carry = G.inventory.carry?.kind; T.get('sub-conteiner').tap(); r.after = G.inventory.carry; }
            if (k === 'bomba') { r.h = hold('sub-registro-2'); }
            if (k === 'quadro') { r.h = hold('sub-disj-cobertura'); }
            if (k === 'lixo') { const id = [...T.keys()].find((x) => x.startsWith('sub-saco-')); T.get(id).tap(); r.carry = G.inventory.carry?.kind; T.get('sub-conteiner').tap(); }
            const t = G.tasks.list.find((q) => q.id === (k === 'repor' ? undefined : undefined) || q.crooked);
            r.crookedLeft = G.tasks.list.some((q) => q.crooked);
            r.sub = G.liminar.substitute.describe().obras.map((o) => o.errada);
            void t; return r;
          }, kind);
          ok(undone.h !== false && !undone.crookedLeft, `${tag} ${kind}: undone by the player (${JSON.stringify(undone)})`);
        }
      }
    }
    const mine = errs.filter((e) => !/404|voz-|promotor|space-|Failed to fetch dynamically|willReadFrequently/.test(e));
    ok(!mine.length, `${tag}: console clean ${mine.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  // ---- the rest of the rules, on night 20 (week 4)
  {
    const { page, errs, ctx } = await openGame(browser, base, { day: 20, seed: 1 });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const quiet = () => ev(() => {
      const G = window.__odq.game;
      G.chores.clear(); for (let i = G.tasks.list.length - 1; i >= 0; i--) if (!['ponto', 'abrir-caixa', 'fechar-caixa'].includes(G.tasks.list[i].id)) G.tasks.list.splice(i, 1);
      G.liminar.plan.substituto.obras = 9; Object.defineProperty(G.events.state, 'hold', { get: () => false, set() {}, configurable: true });
      G.time.set(120); G.entity.S.state = 'ausente'; G.events.reset(); G.customers.enable(false); G.customers.list.length = 0;
      G.liminar.substitute.restoreState({ v: 1, ult: -999, r: [] }); G.liminar.threats.reset();
      G.player.place({ x: 4, z: 18 }, Math.PI); G.chores.begin(1, 20); G.chores.spawn('lixo'); G.tasks.update(0.01);
    });
    const until = async (cond, cap = 60 * 30) => { for (let i = 0; i < cap / 30; i++) { await step(page, 30); if (await ev(cond)) return true; } return false; };
    const est = () => ev(() => window.__odq.game.liminar.substitute.describe().estado);
    // (a) the player comes into the area during the sombra: nothing happens, he is gone in 12 s
    await quiet(); await step(page, 30); await ev(() => window.__odq.game.time.set(145));
    ok(await until(async () => 0 || (window.__odq.game.liminar.substitute.describe().estado === 'sombra'), 60 * 8), 'a sombra begins (lixo)');
    await ev(() => { const G = window.__odq.game; G.player.place({ x: 4, z: -5.5 }, 0); });       // into the area (the pumps' canopy)
    await step(page, 30);
    ok(await est() === 'some', 'player in the area during the sombra: he goes away');
    await step(page, 60 * 14);
    const after = await ev(() => { const d = window.__odq.game.liminar.substitute.describe(); return { e: d.estado, n: d.obras.length, crooked: window.__odq.game.tasks.list.some((t) => t.crooked) }; });
    ok(after.e === 'dormindo' && after.n === 0 && !after.crooked, 'after 12 s: nothing changed and no cost');
    // (b) the Sun rules: with her in aproximacao the work in hand is undone
    await quiet(); await step(page, 30); await ev(() => window.__odq.game.time.set(145));
    await until(async () => 0 || (window.__odq.game.liminar.substitute.describe().estado === 'sombra'), 60 * 8);
    await ev(() => { window.__odq.game.entity.S.state = 'aproximacao'; });
    await step(page, 10);
    const sol = await ev(() => { const d = window.__odq.game.liminar.substitute.describe(); return { e: d.estado, n: d.obras.length }; });
    ok(sol.e === 'dormindo' && sol.n === 0, 'the Sun in aproximacao: the work is undone, the world does not change');
    // (c) the pump 4 is never chosen
    const p4 = await ev(() => {
      const G = window.__odq.game; G.chores.clear(); G.liminar.substitute.restoreState({ v: 1, ult: -999, r: [] });
      G.customers.freePump = () => 4; G.entity.S.state = 'ausente'; G.chores.begin(1, 20); G.chores.spawn('bomba-travada'); G.customers.list.length = 0; G.tasks.update(0.01);
      return G.tasks.list.some((t) => t.id === 'bomba-4');
    });
    await step(page, 30); await ev(() => window.__odq.game.time.set(160));
    await step(page, 60 * 20);
    ok(p4 && (await ev(() => window.__odq.game.liminar.substitute.describe().elegiveis.length)) === 0, 'pump 4 is never a candidate');
    // (d) in person: the body appears for the one who comes in during the obra, and is gone within 3 m (sanity -4)
    await quiet(); await step(page, 30); await ev(() => window.__odq.game.time.set(145));
    await until(async () => 0 || (window.__odq.game.liminar.substitute.describe().estado === 'sombra'), 60 * 8);
    // jump to the obra phase: wait until it is
    await until(() => window.__odq.game.liminar.substitute.describe().estado === 'obra', 60 * 20);
    const s0 = await ev(() => { const G = window.__odq.game; const j = G.liminar.substitute.describe().trabalho; G.sanity.reset(80, 1); G.player.place({ x: j.x + 1.4, z: j.z + 1.4 }, 0); return G.sanity.value; });
    await step(page, 20);
    const met = await ev(() => { const G = window.__odq.game; return { v: G.sanity.value, flag: G.progression.hasFlag('sub:visto'), e: G.liminar.substitute.describe().estado }; });
    ok(met.v <= s0 - 3.5 && met.flag, `meeting him in person costs sanity (${s0} -> ${met.v}) and teaches the line`);
    // (g) the closing begins while a work is in hand: he gives it up, and a work waiting at 04:59 never does the board (it would fulfil `fecha-patio`)
    await quiet(); await ev(() => { const G = window.__odq.game; G.chores.clear(); G.chores.begin(1, 20); G.chores.spawn('disjuntor'); G.tasks.update(0.01); Object.defineProperty(G.closing, 'on', { get: () => Boolean(window.__cl), configurable: true }); window.__cl = false; });
    await step(page, 30); await ev(() => window.__odq.game.time.set(145));
    await until(() => window.__odq.game.liminar.substitute.describe().estado === 'sombra', 60 * 8);
    await until(() => window.__odq.game.liminar.substitute.describe().estado === 'obra', 60 * 20);
    await ev(() => { window.__cl = true; });
    await step(page, 60 * 70);
    const cl = await ev(() => { const G = window.__odq.game; return { e: G.liminar.substitute.describe().estado, n: G.liminar.substitute.describe().obras.length, cob: G.world.posto.breakers.isOn('cobertura'), by: G.liminar.breakers.by('cobertura') }; });
    ok(cl.e === 'dormindo' && cl.n === 0 && cl.cob && cl.by === null, `closing began during the obra: nothing was done and the canopy is lit (${JSON.stringify(cl)})`);
    await ev(() => { window.__cl = false; });
    // (i) every verified spot of every camera a work can use (cam1 to cam6) shows a person standing: the same shape rule, for each spot of the table
    const spots = await ev(async (src) => {
      const lib = await import(new URL('src/systems/events/substituto-lib.js', location.href.replace(/[^/]*(\?.*)?$/, '')).href);
      const G = window.__odq.game, C = G.cameras, out = [];
      for (const cam of ['cam1', 'cam2', 'cam3', 'cam4', 'cam5', 'cam6']) {
        const list = lib.CAMS[cam]?.spots || [];
        for (const [x, z] of list) {
          const sp = lib.camSpot(cam, { x, z }), g = C.ghost(cam, { kind: 'voce', x: sp.x, z: sp.z, yaw: sp.yaw });
          out.push({ ...(0, eval)(src)(g, cam), x, z }); g.remove();
        }
        if (!list.length) out.push({ cam, none: true });
      }
      return out;
    }, SHAPE_SRC);
    ok(spots.length >= 18 && spots.every((r) => !r.none && shapeOk(r, r.cam === 'cam1' ? 25 : 12)), `every camera has verified spots where a person reads (${spots.map((r) => `${r.cam}(${r.x},${r.z}) ${r.w}x${r.h}`).join(', ')})`);
    // (h) the prelude of night 9: the figure is on the shop camera (pixel check), and only a watched figure costs sanity and speaks
    await quiet(); await step(page, 30);
    const pre = await ev((src) => {
      const G = window.__odq.game; G.sanity.reset(80, 1); G.events.trigger('substituto-preludio');
      const run = G.events.run, g = run?.ghost; if (!g) return { n: -1, h: 0, w: 0 };
      return { ...(0, eval)(src)(g, 'cam1'), s0: G.sanity.value };
    }, SHAPE_SRC);
    ok(shapeOk(pre, 25), `prelude: the figure on cam 1 is a person standing (box ${pre.w} x ${pre.h} px on 160 x 120, ${pre.n} pixels change)`);
    await step(page, 60 * 3);
    const unwatched = await ev(() => ({ v: window.__odq.game.sanity.value, seen: window.__odq.game.progression.hasSeen('substituto-preludio') }));
    ok(unwatched.seen === false && unwatched.v >= pre.s0 - 1, 'prelude: not watched, no cost and no line');
    await ev(() => { const G = window.__odq.game; G.cameras.open(); G.cameras.digit(1); });
    await step(page, 60 * 4);
    const watched = await ev(() => ({ v: window.__odq.game.sanity.value, seen: window.__odq.game.progression.hasSeen('substituto-preludio') }));
    ok(watched.seen === true && watched.v < unwatched.v - 1.5, 'prelude: watched on the monitor, it costs sanity and he speaks');
    await ev(() => { window.__odq.game.cameras.close(); window.__odq.game.events.reset(); });
    // (e) 06:00: a work left wrong is an error, and the counter moves; two wrong ones raise `sub` and the night after has the warning
    await quiet(); await step(page, 30);
    const st = await ev(() => {
      const G = window.__odq.game, S = G.liminar.substitute, r = {};
      // two wrong works made by hand through the public contract of a saved night
      G.chores.spawn('lixo'); G.tasks.update(0.01);
      const ids = G.tasks.list.filter((t) => t.kind === 'lixo').map((t) => t.id);
      S.restoreState({ v: 1, ult: -999, r: ids.slice(0, 1).map((id) => ({ id, t: 'lixo', f: 0, s: -30, j: { area: 'servico', stand: { x: 18, z: 17, yaw: 0 }, binId: id.slice(5) } })).concat([{ id: 'repor-x', t: 'quadro', f: 0, s: -20, j: {} }]) });
      r.n = S.describe().obras.length; r.errBefore = G.progression.night.erros; r.subBefore = G.liminar.lim.sub;
      G.liminar.settle();
      r.err = G.progression.night.erros - r.errBefore; r.sub = G.liminar.lim.sub; r.conf = G.progression.ties.conf;
      return r;
    });
    ok(st.n === 2 && st.err === 2 && st.sub === st.subBefore + 1, `at 06:00 each wrong work is one error (${st.err}) and two raise sub (${st.subBefore} -> ${st.sub})`);
    // (f) the warnings of the counter
    const w = await ev(() => {
      const G = window.__odq.game, S = G.liminar.substitute, L = G.liminar.lim, out = {};
      for (const v of [1, 2, 3]) { L.sub = v; G.liminar.beginNight(20); out[v] = { sheet: S.sheetLines(), call: S.callLines(), ponto: G.tasks.isCrooked('ponto') }; }
      L.sub = 0; G.liminar.beginNight(20);
      return out;
    });
    ok(w[1].sheet.length === 0 && w[1].call.length === 0, 'sub 1: no warning');
    ok(w[2].sheet.length === 1 && w[2].call.length === 0, 'sub 2: the punch is already punched (clipboard line)');
    ok(w[3].sheet.length === 1 && w[3].call.length === 1, 'sub 3: the 05:50 call carries the manager\'s line too');
    const fim = await ev(() => { const G = window.__odq.game; let got = null; G.bus.on('liminar:fim-4b', (o) => { got = o; }); G.liminar.lim.sub = 4; G.liminar.beginNight(20); G.liminar.lim.sub = 0; return got; });
    ok(fim && fim.sub === 4, 'sub 4 at the opening: the ending 4b is asked (liminar:fim-4b)');
    ok(!errs.filter((e) => !/404|voz-|promotor|space-|Failed to fetch dynamically|willReadFrequently/.test(e)).length, 'console clean (second run)');
    await ctx.close();
  }
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
