// The house inside the station (liminal space D, seen from inside): Heitor's kitchen and bedroom, the same scene as the day off without the street and the
// pharmacy (scenes/casa.js, `only: ['quarto', 'cozinha']`). First person, 24 s: the kitchen from the front door (the table with the note, the fridge, the
// clock), a step to the table (the note), then the bedroom with the lamp lit and the bed made. Nothing happens; it is the invitation. No Math.random.
import { ramp, smooth, lerp } from './common.js';
import { aimTrack, aimAt, EYE } from './finais-kit.js';
import { buildCasa } from '../scenes/casa.js';

const D = 24;
const views = {
  'casa-cozinha': [0, 8, 'Da porta da frente: a cozinha de Heitor, acesa, a mesa com as contas e um bilhete, a geladeira e o relógio da parede'],
  'casa-bilhete': [8, 15, 'Diante da mesa: o bilhete, de perto'],
  'casa-quarto': [15, 24, 'O quarto: a lâmpada de cabeceira, a cama feita, o relógio do despertador'],
};
const E = (x, z) => [x, EYE, z];
const cam = aimTrack([
  { t: 0, eye: E(8.2, 4.3), ...aimAt(E(8.2, 4.3), [6.0, 1.1, 1.2]) },
  { t: 8, eye: E(7.3, 3.6), ...aimAt(E(7.3, 3.6), [5.6, 0.9, 2.2]) },
  { t: 8.001, eye: E(5.4, 3.5), ...aimAt(E(5.4, 3.5), [5.4, 0.78, 2.3]) },
  { t: 15, eye: E(5.4, 3.3), ...aimAt(E(5.4, 3.3), [5.4, 0.78, 2.3]) },
  { t: 15.001, eye: E(2.9, 3.4), ...aimAt(E(2.9, 3.4), [1.0, 0.5, 1.4]) },
  { t: 24, eye: E(2.5, 2.6), ...aimAt(E(2.5, 2.6), [1.0, 0.55, 1.2]) },
]);

export default {
  name: 'casa-d', prefix: 'liminar', duration: D, views, world: false,
  anchors: { 'casa-cozinha': 'A cozinha de casa, de dentro', 'casa-bilhete': 'O bilhete na mesa da cozinha', 'casa-cama': 'A cama feita, no quarto' },
  sfx: [
    { t: 0, name: 'casa_tom', opts: { dur: D, gain: 0.8 } },
    { t: 0, name: 'geladeira', opts: { dur: D, gain: 1.8, pos: [8.7, 1, 1.55] } },
    { t: 3.0, name: 'secretaria_fim', opts: { pos: [3.95, 0.8, 0.88], gain: 0.8 } },
    { t: 9.0, name: 'papel_folha', opts: { pos: [5.4, 0.8, 2.3] } },
    { t: 15.2, name: 'secretaria_fim', opts: { pos: [3.95, 0.8, 0.88], gain: 0.7 } },
  ],
  build(ctx) {
    const { r } = ctx, T = r.THREE;
    const casa = buildCasa(r, { seed: ctx.seed || 1, darkness: 1, only: ['quarto', 'cozinha'] });
    const g = new T.Group(); g.add(casa.group);
    const lights = casa.lights.filter((l) => l.area === 'quarto' || l.area === 'cozinha');
    const col = new T.Color();
    return {
      group: g, hands: false, world: false,
      anchors: { 'casa-cozinha': () => [6.0, 1.2, 1.5], 'casa-bilhete': () => [5.4, 0.78, 2.3], 'casa-cama': () => [1.0, 0.5, 1.4] },
      pose(t) {
        const c = cam(t);
        casa.update(t, { recados: 1, hora: 3.2 + t / 600, doors: {} });
        const fade = Math.max(1 - smooth(ramp(t, 0, 0.8)), smooth(ramp(t, 23.2, 24)));
        const dip = [8, 15].reduce((m, c0) => Math.max(m, t >= c0 && t < c0 + 0.5 ? 1 - smooth(ramp(t, c0 + 0.05, c0 + 0.5)) : 0), 0);
        return {
          eye: c.eye, look: c.look, roll: 0, fade: Math.min(1, Math.max(fade, dip)),
          late() {
            // the house's lights, the nearest to the eye first (this scene is not the posto: the stage's own posing is off)
            const e = c.eye, sc = lights.filter((l) => l.on && l.level > 0.02).map((l) => ({ l, d: Math.hypot(l.pos[0] - e[0], l.pos[1] - e[1], l.pos[2] - e[2]) })).sort((a, b) => a.d - b.d);
            for (let i = 0; i < r.POINT_LIGHTS; i++) {
              const s = sc[i];
              if (!s) { r.point(i, { pos: [0, -50, 0], color: 0x000000, range: 1 }); continue; }
              col.set(s.l.color).multiplyScalar(s.l.level * 0.95); r.point(i, { pos: s.l.pos, color: col.getHex(), range: s.l.range });
            }
            r.light({ ambient: 0x4a4e64, key: 0x0a0c14, keyDir: [-0.3, -1, -0.2], fog: '#080a12', fogNear: 14, fogFar: 52 }); r.spot({ on: false });
          },
        };
      },
    };
  },
};
void lerp;
