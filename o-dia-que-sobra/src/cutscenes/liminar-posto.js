// The promotion's station (liminal space A), filmed (film mode only; design 10.5): the station as it was in 1998, in the night of the promotion: the
// yellow strip under the depot's door and the new poster on its far wall (the sign), and inside, from the counter's side, the promotion's poster over the
// shop's own, the calendar of 1998, the A-frame board and the attendant of the old uniform, back turned, looking at the wall clock. The pieces are the
// game's own (scenes/liminar/era1998.js); the clock and the light of the era are set here the way space-a.js sets them. No clock, no Math.random.
//
// Actions: `luz-apagada` puts the shop's breaker off (the promotion's pieces only show by their own lamps).
import { ramp, smooth, lerp } from './common.js';
import { aimTrack, aimAt, EYE } from './finais-kit.js';
import { buildEra1998, DEPOT } from '../scenes/liminar/era1998.js';
import { pieceWorld, DATA, within } from './liminar-kit.js';

const D = 22;
const views = {
  'promocao-sinal': [0, 6, 'Os fundos do posto: a faixa amarela sob a porta do depósito e o cartaz novo na parede do fundo'],
  'promocao-posto': [6, 14, 'Dentro do posto de 1998: o cartaz da promoção sobre o antigo, o calendário no lugar do relógio e o frentista do uniforme antigo, de costas, olhando o relógio da parede'],
  'promocao-fora': [14, 22, 'A fachada do posto de 1998, de fora: o cavalete de preços junto à parede entre a vitrine e a porta'],
};
const E0 = [18.6, EYE, 17.5], E1 = [11.8, EYE, 5.2], E2 = [11.4, EYE, 3.6], E3 = [9.6, EYE, -1.8];
const cam = aimTrack([
  { t: 0, eye: E0, ...aimAt(E0, [DEPOT.x, 0.6, DEPOT.z]) },
  { t: 6, eye: [19.6, EYE, 17.5], ...aimAt([19.6, EYE, 17.5], [DEPOT.x + 2.8, 1.5, DEPOT.z]) },
  { t: 6.001, eye: E1, ...aimAt(E1, [10.75, 1.2, 9.45]) },
  { t: 14, eye: E2, ...aimAt(E2, [10.75, 1.5, 9.9]) },
  { t: 14.001, eye: E3, ...aimAt(E3, [7.55, 0.7, 2.62]) },
  { t: 22, eye: [6.6, EYE, -1.4], ...aimAt([6.6, EYE, -1.4], [7.55, 0.8, 2.62]) },
]);

export default {
  name: 'liminar-posto', prefix: 'liminar', duration: D, views, filmOnly: true,
  anchors: { 'promocao-sinal': 'A porta do depósito com a faixa amarela', 'promocao-posto': 'O frentista de 1998 diante do relógio' },
  sfx: [
    { t: 0, name: 'fluorescente', opts: { dur: D, gain: 0.45 } },
    { t: 0, name: 'insetos', opts: { dur: 6, gain: 0.2 } },
    { t: 6.4, name: 'promocao_radio', opts: { dur: 7.4, gain: 0.7, pos: [11, 1.5, 10] } },
    { t: 14.4, name: 'promocao_jingle', opts: { gain: 0.8, pos: [9, 2.5, 5] } },
  ],
  build(ctx) {
    const { r } = ctx, T = r.THREE, W = ctx.world();
    const { world, attach } = pieceWorld(W, r);
    const g = new T.Group();
    const era = buildEra1998({ render: r, world, attach, T: DATA['espacos-a']?.pecas || {} });
    const ready = within(era.wantModels());
    return {
      group: g, hands: false, ready,
      show(v) { g.visible = v; if (!v) { era.setInside(false); era.setArmed(false); } },
      anchors: { 'promocao-sinal': () => [DEPOT.x, 0.6, DEPOT.z], 'promocao-posto': () => [10.75, 1.2, 9.45] },
      pose(t) {
        const c = cam(t), dark = Boolean(ctx.flags?.['luz-apagada']);
        const sign = t < 6, inside = t >= 6;
        era.setArmed(sign || inside); era.setInside(inside);
        era.setClock(23 + 50 / 60 + (t - 6) / 600);
        const dip = [6.0, 14.0].reduce((m, c0) => Math.max(m, t >= c0 && t < c0 + 0.5 ? 1 - smooth(ramp(t, c0 + 0.05, c0 + 0.5)) : 0), 0);
        const fade = Math.min(1, Math.max(1 - smooth(ramp(t, 0, 0.7)), dip, smooth(ramp(t, 21.4, 22))));
        // the era's light: the warm lamps the sign brings, a fuller ambient inside
        return {
          eye: c.eye, look: c.look, roll: 0, fade,
          world: { ambient: dark ? 0x1c1e26 : inside ? 0x5a5648 : 0x3c3f4c, state: { hora: 3.4 }, on: ['a98-fresta', 'a98-deposito'], off: dark ? ['loja'] : undefined },
        };
      },
    };
  },
};
void lerp;
