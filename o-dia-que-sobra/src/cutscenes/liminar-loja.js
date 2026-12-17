// The shop that stretches (liminal space C), filmed (film mode only; design 10.5): the same shop seen from the door at three moments, the plan at level 0
// (as it always was), then at 1 and at 2: rows of gondolas between the door and the counter and the counter, the register and the monitor farther back,
// the gap each time the eye is off it (the dip). The pieces are the game's own (scenes/liminar/loja-estica.js); level 0 is put back when the reel is left.
//
// Actions: `luz-apagada` puts the shop's breaker off (the plan still changes, in the dark). No clock, no Math.random.
import { ramp, smooth } from './common.js';
import { aimTrack, aimAt, EYE } from './finais-kit.js';
import { createStretchedShop } from '../scenes/liminar/loja-estica.js';
import { pieceWorld, DATA, within } from './liminar-kit.js';

const D = 12;
const views = {
  'loja-esticada': [0, 12, 'A loja vista da porta em três momentos: como sempre foi, depois com uma fileira de prateleiras a mais, depois com mais uma, e o balcão cada vez mais ao fundo'],
};
const E = [11.6, EYE, 3.7];
const cam = aimTrack([
  { t: 0, eye: E, ...aimAt(E, [13.0, 1.1, 8.6]) },
  { t: 12, eye: [11.9, EYE, 3.9], ...aimAt([11.9, EYE, 3.9], [13.0, 1.1, 8.9]) },
]);
const LEVEL = (t) => (t < 4 ? 0 : t < 8 ? 1 : 2);

export default {
  name: 'liminar-loja', prefix: 'liminar', duration: D, views, filmOnly: true,
  anchors: { 'loja-esticada': 'O balcão ao fundo da loja' },
  sfx: [
    { t: 0, name: 'fluorescente', opts: { dur: D, gain: 0.5 } },
    { t: 4.1, name: 'papel_range', opts: { pos: [13, 1, 6], gain: 0.5 } },
    { t: 8.1, name: 'papel_range', opts: { pos: [13, 1, 6], gain: 0.5 } },
  ],
  build(ctx) {
    const { r } = ctx, W = ctx.world();
    const { world, attach } = pieceWorld(W, r);
    const cfg = DATA['espacos-c']?.planta;
    const shop = cfg ? createStretchedShop(world, r, attach, cfg) : null;
    const ready = within(shop?.ready);
    let lv = 0;
    return {
      group: attach.group, hands: false, ready,
      show(v) { if (!v && shop && shop.isReady && lv) { shop.setLevel(0); lv = 0; } },
      anchors: { 'loja-esticada': () => [13.0, 1.1, 8.6] },
      pose(t) {
        const c = cam(t), dark = Boolean(ctx.flags?.['luz-apagada']);
        const want = LEVEL(t);
        if (shop && shop.isReady && want !== lv) { shop.setLevel(want); lv = want; }
        const dip = [4.0, 8.0].reduce((m, c0) => Math.max(m, t >= c0 && t < c0 + 0.5 ? 1 - smooth(ramp(t, c0 + 0.05, c0 + 0.5)) : 0), 0);
        const fade = Math.min(1, Math.max(1 - smooth(ramp(t, 0, 0.7)), dip, smooth(ramp(t, 11.4, 12))));
        return { eye: c.eye, look: c.look, roll: 0, fade, world: { ambient: dark ? 0x1c1e26 : 0x464954, state: { hora: 3.4 }, off: dark ? ['loja'] : undefined } };
      },
    };
  },
};
