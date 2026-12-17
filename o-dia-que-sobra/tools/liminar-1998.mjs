// The 1998 picture of the normal station, with and without each liminal space: the same views of the shop, the forecourt, the depot door and the board are drawn
// before any space, after each space has been armed, entered, left and put away (A, B, D), after the shop that stretches has stretched and shrunk back (C), and
// after the night has been put away (liminar.reset). (The Substitute, the cutouts and the Voice are not played here: they are the threats' own checks.) Every picture has to be the same, pixel for pixel (`look-modes-check.mjs` does not compare
// pixels). The first two pictures are of the same state twice: they prove that the draw itself is steady, so that a difference later is the expansion's.
//   PLAYWRIGHT_CORE=<playwright-core> node tools/liminar-1998.mjs        (always LOOK=1998; the result is written to tools/liminar-1998.last.txt)
import { reporter, openGame, step, standalone, isMain } from './liminar-lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// [name, player x, z, the point looked at (x, y, z)]
const VIEWS = [
  ['loja-balcao', 12.5, 13.5, [12.5, 1.4, 2]],
  ['loja-corredor', 6, 4, [6, 1.2, 16]],
  ['patio-bombas', 14, -1.5, [30, 1.2, -8]],
  ['porta-do-deposito', 20.3, 17.5, [27, 1.2, 17.5]],
  ['porta-do-banheiro', 18, 0.8, [18, 0.9, 3]],
];

export async function run({ browser, base }) {
  const { ok, failures } = reporter('1998');
  const keep = process.env.LOOK; process.env.LOOK = '1998';
  const lines = [];
  try {
    const { page, errs, ctx } = await openGame(browser, base, { day: 23, seed: 5 });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const mode = await ev(() => window.__odq.render.mode);
    ok(mode === '1998' || mode === 'antigo' || /1998/.test(String(mode)), `the picture is the 1998 one (${mode})`);
    await ev(() => { document.getElementById('splash')?.remove(); });

    // a steady state: the same minute, sanity, weather and Sun every time, the HUD out of the way
    const settle = async () => {
      await ev(() => { const G = window.__odq.game; G.ui.hideHud(true); G.ui.closeModal(); G.player.place({ x: 8, z: 6 }, 0);      /* (away from every door frame: a door opens by itself for whoever stands in it) */ G.entity.S.state = 'ausente'; G.time.set(120); G.sanity.reset(60, 3); G.liminar.threats.reset(); G.customers.clear?.(); G.traffic?.clear?.(); G.events.reset?.(); G.goals.reset(); });
      await step(page, 600);      // (the smoothed effects settle: sanity's, the light's)
      await ev(() => { const G = window.__odq.game; G.customers.clear?.(); G.traffic?.clear?.(); G.goals.reset(); G.time.set(120); });
    };
    // the draw is made steady: the grain's clock, the head's sway, bob, height and field of view (the sanity's smoothed effect) are fixed, and so is the level of the lamps that flicker, so that two pictures of the same place differ only by what the expansion left
    await ev(() => { const G = window.__odq.game, R = window.__odq.render; if (!window.__steady) { window.__steady = true; const rt = R.time; R.time = () => rt.call(R, 0); G.cameras.draw = () => {}; G.mirror.draw = () => {}; const ap = G.player.apply; G.player.apply = (cam, t, f) => ap.call(G.player, cam, 0, { ...f, roll: 0, shakeX: 0, shakeY: 0, droop: 0, fov: 0 }); } });
    // the pictures: [{ name, hash, png }] of the canvas, and the differing pixels against a reference
    const grab = async () => {
      const out = {};
      for (const [name, x, z, t] of VIEWS) {
        // (drawn and read back in the same task: the canvas does not keep its buffer after it)
        out[name] = (await ev(([x, z, t]) => { const G = window.__odq.game, p = G.player; p.place({ x, z }, Math.atan2(-(t[0] - x), -(t[2] - z))); Object.assign(p.st, { eye: 1.6, lift: 0, liftTo: 0, moving: false, crouch: false }); p.st.pitch = Math.atan2(t[1] - p.st.eye, Math.hypot(t[0] - x, t[2] - z)); for (const l of G.world.lights) if (l.level !== undefined) l.level = 1; /* (the lights keep their slots while they still reach the player: a far place first makes the choice start from nothing) */ const at = { x: p.st.x, z: p.st.z }; p.st.x = 900; p.st.z = 900; G.lighting.update(0, 1e6 + (window.__lt = (window.__lt || 0) + 1)); p.st.x = at.x; p.st.z = at.z; G.lighting.update(0, 1e6 + (window.__lt = (window.__lt || 0) + 1)); G.draw(); return window.__odq.render.renderer.domElement.toDataURL('image/png'); }, [x, z, t])).split(',')[1];
      }
      return out;
    };
    // the differing pixels of two pictures, as a list of pixel numbers (decoded in the page)
    const diffPx = (a, b) => ev(async ([a, b]) => {
      const px = async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
      const A = await px(a), B = await px(b), out = [];
      for (let i = 0; i < A.length; i += 4) if (A[i] !== B[i] || A[i + 1] !== B[i + 1] || A[i + 2] !== B[i + 2]) out.push(i / 4);
      return out;
    }, [a, b]);
    // the steady draw still has a few things that move by themselves (the counter's top, a pump's readout): the pixels that change between pictures of the SAME state
    // are found first (the mask) and left out of the comparison; their number is printed, so that the mask cannot grow unseen
    const mask = {};
    const compare = async (label, ref, now) => {
      const res = []; let bad = 0;
      for (const [name] of VIEWS) { const d = (await diffPx(ref[name], now[name])).filter((p) => !mask[name].has(p)); res.push(`${name}=${d.length}`); bad += d.length; }
      if (process.env.DUMP && bad) for (const [name] of VIEWS) { fs.writeFileSync(path.join(process.env.DUMP, `${label.replace(/\W+/g, '-')}-${name}-ref.png`), Buffer.from(ref[name], 'base64')); fs.writeFileSync(path.join(process.env.DUMP, `${label.replace(/\W+/g, '-')}-${name}-now.png`), Buffer.from(now[name], 'base64')); }
      lines.push(`${label}: pixels that differ outside the mask ${res.join(' ')}`);
      ok(bad === 0, `${label}: the same picture, pixel for pixel (${res.join(' ')})`);
    };

    await settle();
    await grab();               // (the very first draw after the load is not a steady one: it is thrown away)
    await settle();
    const base0 = await grab();
    await compare0();
    async function compare0() {
      for (const [name] of VIEWS) mask[name] = new Set();
      // four more pictures of the same state: whatever moves by itself shows
      for (let k = 0; k < 4; k++) {
        await settle();
        const g = await grab();
        for (const [name] of VIEWS) for (const p of await diffPx(base0[name], g[name])) mask[name].add(p);
      }
      const sizes = VIEWS.map(([n]) => `${n}=${mask[n].size}`).join(' ');
      lines.push(`mask (pixels that move by themselves, of 384x216 = 82944): ${sizes}`);
      ok(VIEWS.every(([n]) => mask[n].size < 82944 * 0.5), `the mask stays small (${sizes})`);
    }
    await compare('the draw once more (the masked picture against itself)', base0, await grab());

    // each space: armed, entered, a few seconds inside, left, put away (the night begins again, as at the next opening)
    const roundTrip = (id) => ev(async (id) => {
      const G = window.__odq.game, S = G.liminar.spaces, sp = S.get(id), r = {};
      G.time.set(120); G.entity.S.state = 'ausente'; G.sanity.reset(30, 3);
      sp.beginNight?.(G.liminar.plan);
      r.armed = id === 'd' || id === 'b' ? Boolean(sp.armNow?.(true)) : S.arm(id, { until: 330, ignoreRecurring: true });
      r.entered = S.enter(id);
      for (let i = 0; i < 60 * 3; i++) G.step(1 / 60);
      r.inside = S.inside;
      S.exit('prova');
      let k = 0; while (S.inside && k++ < 60 * 10) G.step(1 / 60);
      S.disarm?.(id); G.liminar.beginNight(G.progression.st.day);
      r.out = S.inside;
      return r;
    }, id);
    for (const id of ['a', 'b', 'd']) {
      const r = await roundTrip(id);
      ok(r.entered && r.inside === id && r.out === null, `space ${id.toUpperCase()}: went in and came out (${JSON.stringify(r)})`);
      await settle();
      await compare(`after space ${id.toUpperCase()}`, base0, await grab());
    }
    // C changes the shop's plan in place: stretched to level 2, then back to the normal one
    const c = await ev(() => { const G = window.__odq.game, s = G.liminar.spaces.get('c'); s.force(2); for (let i = 0; i < 30; i++) G.step(1 / 60); const hi = s.level; s.force(0); for (let i = 0; i < 30; i++) G.step(1 / 60); return { hi, lo: s.level }; });
    ok(c.hi === 2 && c.lo === 0, `space C: stretched and shrunk back (${JSON.stringify(c)})`);
    await settle();
    await compare('after space C', base0, await grab());
    await ev(() => { const G = window.__odq.game; G.liminar.beginNight(G.progression.st.day); G.liminar.reset(); });
    await settle();
    await compare('after the night is put away (liminar.reset)', base0, await grab());
    // the control: the check is not blind. A stockroom door left open (what a space that did not clean up would leave) shows in the balcony view
    await ev(() => { const G = window.__odq.game; G.world.setDoor('porta-estoque', 1); });
    await step(page, 90);
    const ctl = await grab();
    const seen = (await diffPx(base0['loja-balcao'], ctl['loja-balcao'])).filter((q) => !mask['loja-balcao'].has(q)).length;
    lines.push(`control (the stockroom door left open): ${seen} pixels differ in loja-balcao`);
    ok(seen > 500, `the control: a door left open is caught (${seen} pixels)`);
    ok(errs.length === 0, `console clean (${errs.slice(0, 3).join(' | ')})`);
    await ctx.close();
  } finally { if (keep === undefined) delete process.env.LOOK; else process.env.LOOK = keep; }
  fs.writeFileSync(path.join(here, 'liminar-1998.last.txt'), `# node tools/liminar-1998.mjs (1998 picture 384x216, seed 5, night 23, 02:00)\n${lines.join('\n')}\n${failures.length ? failures.join('\n') : 'all equal'}\n`);
  return failures;
}
if (isMain(import.meta.url)) await standalone(run);
