// The men's room door when the house is armed (liminal space D, seen from outside): the warm crack of light on the floor and under the door, the hum of a fridge
// that is not the station's, the answering machine's beep; then the door opens and the kitchen is there, lit, at the other side. First person, 10 s, the posto
// as it is at night (the dressing is the one the game puts there: scenes/liminar/casa-anexo.js). No Math.random and no real clock.
import { ramp, smooth, lerp } from './common.js';
import { aimTrack, aimAt, EYE } from './finais-kit.js';
import { buildDoorway } from '../scenes/liminar/casa-anexo.js';

const D = 10;
const views = {
  'casa-fresta': [0, 5, 'A porta do banheiro masculino, fechada: a fresta de luz quente no chão e sob a porta, e o zumbido de uma geladeira de casa'],
  'casa-vista': [5, 10, 'A porta se abre: a cozinha, acesa, do outro lado; a mesa com um papel e a geladeira ao fundo'],
};
const DOOR = 'porta-banheiro-m';
const E0 = [18, EYE, -1.6], E1 = [18, EYE, 0.7], E2 = [18, EYE, 1.0];
const cam = aimTrack([
  { t: 0, eye: E0, ...aimAt(E0, [18, 0.5, 3]) },
  { t: 5, eye: E1, ...aimAt(E1, [18, 0.3, 3]) },
  { t: 5.001, eye: E1, ...aimAt(E1, [18, 1.2, 3]) },
  { t: 10, eye: E2, ...aimAt(E2, [18, 1.3, 5.2]) },
]);

export default {
  name: 'casa-porta', prefix: 'liminar', duration: D, views,
  anchors: { 'casa-porta': 'A porta do banheiro masculino, com a fresta de luz quente no chão', 'casa-vista': 'A cozinha de casa, vista pela porta aberta' },
  sfx: [
    { t: 0, name: 'rodovia', opts: { dur: D, gain: 0.3 } },
    { t: 0, name: 'insetos', opts: { dur: D, gain: 0.25 } },
    { t: 0, name: 'geladeira', opts: { dur: D, gain: 1.4, pos: [18, 1.2, 3] } },
    { t: 1.6, name: 'secretaria_fim', opts: { pos: [18, 1.2, 3], gain: 0.6 } },
    { t: 5.0, name: 'porta_abre', opts: { pos: [18, 1.2, 3] } },
    { t: 7.5, name: 'secretaria_fim', opts: { pos: [18, 1.2, 4.5], gain: 0.6 } },
  ],
  build(ctx) {
    const { r } = ctx, T = r.THREE;
    const g = new T.Group();
    const d = buildDoorway(r, { seed: ctx.seed || 1 });
    g.add(d.stub); g.add(d.crack);
    return {
      group: g, hands: false,
      show(v) { g.visible = v; if (!v) { d.stub.visible = false; d.crack.visible = false; } },
      anchors: { 'casa-porta': () => [18, 1.0, 3], 'casa-vista': () => [18, 1.2, 5.2] },
      pose(t) {
        const c = cam(t), open = t >= 5 ? smooth(ramp(t, 5.0, 6.2)) : 0;
        d.crack.visible = open < 0.04; d.stub.visible = open > 0.04;
        const fade = Math.max(1 - smooth(ramp(t, 0, 0.8)), smooth(ramp(t, 9.2, 10)));
        const cutDip = t >= 5 && t < 5.5 ? 1 - smooth(ramp(t, 5.05, 5.5)) : 0;
        return {
          eye: c.eye, look: c.look, roll: 0, fade: Math.min(1, Math.max(fade, cutDip)),
          world: { ambient: 0x3c3f4c, state: { hora: 3.2, doors: { [DOOR]: open } } },
          late() {
            // the warm light of the crack or of the kitchen, added to the nearest lights the stage chose
            const l = open > 0.04 ? d.stubLights[0] : d.crackLights[0];
            r.point(0, { pos: l.pos, color: new T.Color(l.color).multiplyScalar(0.95).getHex(), range: l.range });
          },
        };
      },
    };
  },
};
void lerp;
