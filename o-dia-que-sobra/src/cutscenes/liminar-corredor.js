// The punch card corridor (liminal space B), filmed (film mode only; design 10.5): a staff corridor of tiles and fluorescent tubes, built far from the station;
// the camera stands where the player stands on entering, at the first door: the punch clock with the card sticking out of the slot (the hour of the card),
// the rack, and, down the corridor, the wall clock at the far end (an hour that is not the card's). It is the game's own scene (scenes/liminar/corredor.js).
//
// Actions: `sirene` is the lap on which the two clocks meet: the card and the wall clock show the same hour, the Sun's poster is gone and the door behind is
// unlocked and open a hand's breadth (what the player sees when the siren sounds); the sound of the siren comes with it (`__film.sounds(from, to, actions)`).
// `luz-apagada` puts the corridor's tubes out (only the far lamp of the next copy glows). No clock, no Math.random.
import { ramp, smooth, lerp } from './common.js';
import { aimTrack, aimAt, EYE } from './finais-kit.js';
import { buildCorridor, X0, ZC, HW, INNER, SEG, PUNCH } from '../scenes/liminar/corredor.js';
import { corridorClocks } from '../systems/liminar/rules.js';
import { within } from './liminar-kit.js';

const D = 12;
const views = {
  'corredor-ponto': [0, 12, 'O corredor do ponto, do primeiro portal: o cartão saindo do relógio de ponto, o rack de cartões e, no fim do corredor, um relógio de parede que marca outra hora'],
};
const H = 2, DELTA = 2;                                       // the card at 02:00 on entering, the wall clock two hours on (the first of the two draws of the design)
const E0 = [X0 + 0.7, EYE, ZC - 0.5], E1 = [X0 + 1.1, EYE, ZC - 0.9];
const FAR = [X0 + INNER, 2.3, ZC];
const cam = aimTrack([
  { t: 0, eye: E0, ...aimAt(E0, [X0 + PUNCH.x, 1.55, ZC + HW]) },
  { t: 5, eye: E1, ...aimAt(E1, [X0 + PUNCH.x + 0.1, 1.6, ZC + HW]) },
  { t: 7, eye: [X0 + 1.4, EYE, ZC], ...aimAt([X0 + 1.4, EYE, ZC], FAR) },
  { t: 12, eye: [X0 + 13.5, EYE, ZC], ...aimAt([X0 + 13.5, EYE, ZC], FAR) },
]);

export default {
  name: 'liminar-corredor', prefix: 'liminar', duration: D, views, world: false, filmOnly: true,
  anchors: { 'corredor-ponto': 'O relógio de ponto do corredor' },
  sfx: [
    { t: 0, name: 'corredor_tubo', opts: { dur: D, gain: 0.8 } },
    { t: 0, name: 'corredor_ar', opts: { dur: D, gain: 0.5 } },
    { t: 3.0, name: 'corredor_clac', opts: { pos: [X0 + PUNCH.x, 1.4, ZC + HW], gain: 0.7 } },
    { t: 7.0, name: 'corredor_sirene', action: 'sirene', opts: { gain: 1 } },
    { t: 8.7, name: 'corredor_sirene', action: 'sirene', opts: { gain: 1 } },
  ],
  build(ctx) {
    const { r } = ctx, T = r.THREE;
    const sc = buildCorridor(r, { seed: ctx.seed || 1 });
    r.scene.add(sc.root);
    const lamps = sc.lights();
    const ready = within(sc.loadModels?.());
    const col = new T.Color();
    return {
      group: sc.root, hands: false, world: false, ready,
      show(v) { sc.root.visible = v; sc.setMode?.(r.mode); },
      anchors: { 'corredor-ponto': () => [X0 + PUNCH.x, 1.5, ZC + HW] },
      pose(t) {
        const c = cam(t), siren = Boolean(ctx.flags?.sirene), dark = Boolean(ctx.flags?.['luz-apagada']);
        // the card is at H; with the siren the wall clock has come round to the same hour (the lap on which they meet)
        const k = corridorClocks(H, DELTA, siren ? DELTA / 2 : 0, 12);
        sc.main.setCard(H + (siren ? DELTA / 2 : 0)); sc.main.setClock(k.relogio); sc.main.setPoster(!k.coincide);
        sc.copy.setCard(H + 1 + (siren ? DELTA / 2 : 0)); sc.copy.setClock(corridorClocks(H, DELTA, (siren ? DELTA / 2 : 0) + 1, 12).relogio); sc.copy.setPoster(true);
        const open = siren ? smooth(ramp(t, 7.0, 7.8)) * 0.25 : 0;
        sc.main.setDoor(open);
        const fade = Math.min(1, Math.max(1 - smooth(ramp(t, 0, 0.7)), smooth(ramp(t, 11.4, 12))));
        return {
          eye: c.eye, look: c.look, roll: 0, fade,
          late() {
            // the corridor's tubes (the nearest eight), as the game's lighting would pick them
            const e = c.eye, sorted = lamps.filter(() => !dark).map((l) => ({ l, d: Math.hypot(l.pos[0] - e[0], l.pos[1] - e[1], l.pos[2] - e[2]) })).sort((a, b) => a.d - b.d);
            for (let i = 0; i < r.POINT_LIGHTS; i++) {
              const s = sorted[i];
              if (!s) { r.point(i, { pos: [0, -50, 0], color: 0x000000, range: 1 }); continue; }
              col.set(s.l.color).multiplyScalar(0.95); r.point(i, { pos: s.l.pos, color: col.getHex(), range: s.l.range });
            }
            r.light({ ambient: dark ? 0x1c1e26 : 0x464954, key: 0x0a0c14, keyDir: [-0.3, -1, -0.2], fog: '#0b0c10', fogNear: 12, fogFar: 46 }); r.spot({ on: false });
          },
        };
      },
    };
  },
};
void lerp; void SEG;
