// Ending 4 by the other way, "final4b" (Desaparecimento, caminho 4b: the Substitute): the same ending as final4, seen from the inside. The night opens and it is not
// Heitor's: at the counter the little monitor fills the picture in black and white; on the camera over pumps 3 and 4 the new attendant works the whole night at
// pump 4, with his back to the camera, car after car; then the clipboard fills itself, line by line, in a hand that is not his; cut to black. No blood, no loud sound.
// First person (the hands are gone: he cannot do anything), 30 s, no Math.random and no real clock.
import { ramp, smooth, lerp, dialogue, BABBLE_SEEDS } from './common.js';
import { aimTrack, aimAt, buildNewAttendant, camShooter, variantOfEnd, PI } from './finais-kit.js';
import { pumpCar } from './stagecraft.js';

const D = 30;
const views = {
  preto: [0, 3.0, 'O preto da abertura: só o zumbido do posto'],
  monitor: [3.0, 15.0, 'O monitor do balcão enche o quadro, em preto e branco: na câmera sobre as bombas, o frentista novo atende a noite, de costas, carro após carro'],
  prancheta: [15.0, 26.0, 'A prancheta se preenche sozinha: cada tarefa ganha o seu [x] sem ninguém tocar nela'],
  corte: [26.0, 30.0, 'O corte: a imagem some e só fica o preto e o zumbido'],
};
const sayFor = (V) => dialogue([
  { t: 3.6, who: '', text: 'A noite começou. Não foi ele quem a abriu.', seed: BABBLE_SEEDS.heitor, hold: 1.8 },
  { t: 17.4, who: '', text: 'Tudo marcado. Não foi ele quem marcou.', seed: BABBLE_SEEDS.heitor, hold: 1.8 },
  ...(V.conf === 'caloroso' ? [{ t: 22.0, who: '', text: 'O gerente ainda guarda o colete dele.', seed: BABBLE_SEEDS.heitor, hold: 1.4 }] : V.conf === 'frio' ? [{ t: 22.0, who: '', text: 'O gerente já riscou o nome da escala.', seed: BABBLE_SEEDS.heitor, hold: 1.4 }] : []),
  ...(V.laco ? [{ t: 24.2, who: '', text: 'No posto, alguém ainda pergunta por ele.', seed: BABBLE_SEEDS.heitor, hold: 1.4 }] : []),
]);
let SAY = sayFor(variantOfEnd(null));

const EYE0 = [12.8, 1.62, 11.9];
const toMon = aimAt(EYE0, [14.65, 1.2, 8.7]);
const cam = aimTrack([
  { t: 0, eye: EYE0, yaw: toMon.yaw, pitch: -0.1 },
  { t: 15, eye: [12.95, 1.62, 11.75], yaw: toMon.yaw, pitch: -0.1 },
  { t: 26, eye: [13.1, 1.62, 11.6], yaw: toMon.yaw, pitch: -0.1 },
  { t: 30, eye: [13.1, 1.62, 11.6], yaw: toMon.yaw, pitch: -0.1 },
]);
const PUMP_EYE = [19.5, 1.7, -5.0], ATT = [20.6, -5.0];
const PUMP = 4;
// the cars of the night at pump 4: they arrive, stand, and go (the attendant is always there, back turned)
const CARS = [{ park: 5.0, out: 8.6, seed: 61 }, { park: 10.4, out: 13.8, seed: 62 }];
const TASKS = ['Abrir o caixa', 'Conferir as bombas', 'Repor a prateleira 3', 'Limpar o banheiro M', 'Atender a bomba 4', 'Fechar o caixa'];
const clockText = (u) => { const m = Math.round(lerp(23 * 60, 6 * 60 + 24 * 60, u)) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export default {
  name: 'final4b', duration: D, views,
  anchors: { monitor: 'O monitor do balcão', bomba4: 'A bomba 4, vista pela câmera', prancheta: 'A prancheta' },
  fixedSfx: [
    { t: 0, name: 'fluorescente', opts: { dur: D, gain: 0.55 } },
    { t: 0, name: 'rodovia', opts: { dur: D, gain: 0.3 } },
    { t: 3.2, name: 'estatica_camera', opts: { dur: 11.8, gain: 0.5 } },
    { t: 4.6, name: 'motor_carro', opts: { pos: [20.6, 0.8, -3], dur: 4, gain: 0.5 } },
    { t: 9.9, name: 'motor_carro', opts: { pos: [20.6, 0.8, -3], dur: 4, gain: 0.5 } },
    ...TASKS.map((_, i) => ({ t: 17.8 + i * 1.25, name: 'tecla', opts: { gain: 0.5 } })),
    { t: 20.0, name: 'lampada_estalo', opts: { pos: [19.5, 3.6, -8], gain: 0.4 } },
  ],
  get sfx() { return [...this.fixedSfx, ...SAY.sfx]; },
  build(ctx) {
    SAY = sayFor(variantOfEnd(ctx.variant));
    const { r } = ctx, T = r.THREE;
    const W = ctx.world();
    const g = new T.Group();
    const att = buildNewAttendant(r); g.add(att.root);
    att.root.position.set(ATT[0], 0, ATT[1]); att.root.rotation.y = -PI / 2;
    const cars = CARS.map((c) => { const pc = pumpCar(r, W, PUMP, { tPark: c.park, tOut: c.out, seed: c.seed, fuel: 'comum', style: 'sedan', driver: true, lights: true }); g.add(pc.car.root); return pc; });
    const shoot = camShooter(r, W, () => null);
    return {
      group: g, hands: false,
      show(v) { g.visible = v; if (!v) for (const c of cars) c.car.root.visible = false; },
      anchors: { monitor: () => W.p('monitorTela'), bomba4: () => W.p('bomba4', 1.2), prancheta: () => [14.4, 1.0, 9.4] },
      pose(t, ambient) {
        const c = cam(t);
        att.update(t, { pose: 'costas' });
        for (const pc of cars) pc.pose(t);
        const fade = Math.max(1 - smooth(ramp(t, 2.6, 3.8)), smooth(ramp(t, 26.0, 26.2)));  // black, the room, the cut
        const screenOn = t >= 3.4 && t < 15.0;
        const world = { ambient: 0x585d78, state: { hora: 0.6 }, on: ['loja1', 'loja3'] };
        return {
          eye: c.eye, look: c.look, roll: 0, fade, dialog: SAY.at(t), noise: screenOn ? 0.06 : 0,
          world,
          late(f) {
            if (screenOn) {
              // the pumps are far from the counter: light them for the picture of the camera, then put the shop light back
              W.pose(ambient, { ...world, eye: PUMP_EYE });
              const img = shoot('cam3', t, { fov: 60, aim: [20.5, 0.9, -4.9] });
              W.pose(ambient, { ...world, eye: f.eye });
              f.screen = { kind: 'cam', image: img, label: 'CAM 3', zoom: lerp(1.2, 1.7, smooth(ramp(t, 3.4, 14))), at: [0.46, 0.55] };
            }
            if (t >= 15.4 && t < 26.0) {
              const u = ramp(t, 15.4, 26.0), n = Math.max(0, Math.min(TASKS.length, Math.floor((t - 17.8) / 1.25) + 1));
              f.sheet = { time: clockText(u), week: 4, day: 21, wallet: '412,50', tasks: TASKS.map((x, i) => ({ text: x, done: i < n })) };
            }
          },
        };
      },
    };
  },
};
