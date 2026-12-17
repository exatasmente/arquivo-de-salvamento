// The three pieces the expansion adds to the shop's night, filmed (film mode only; design 10.5): the cutout of the promotion's cardboard people that
// is not where it was (and is nearer when the eye comes back), the same cutout standing at the counter with the card on the register, the intercom on the
// island of the pumps ringing, and the little monitor of the counter showing the Substitute at work in an aisle that is empty when you look. The
// pieces are the game's own (scenes/liminar/recortes.js, models/liminar/*.js), set up by hand here: nothing is drawn by chance and no real clock is read.
//
// Actions: `luz-apagada` puts the shop's breaker off (the cutouts stand still in the dark; the intercom's lamp is the only light in the pumps' view).
import { ramp, smooth, lerp } from './common.js';
import { aimTrack, aimAt, EYE, camShooter } from './finais-kit.js';
import { createRecortes, loadRecortes } from '../models/liminar/recortes.js';
import { createRecortesScene } from '../scenes/liminar/recortes.js';
import { buildIntercom, INTERFONE_POS } from '../models/liminar/interfone.js';
import { buildHuman } from '../models/human.js';
import { pieceWorld, DATA, within } from './liminar-kit.js';

const D = 36;
const views = {
  'recorte-fora-do-lugar': [0, 8, 'O recorte de papelão da promoção, parado no corredor da loja onde não estava: o sorriso impresso e, quando o olhar volta, ele está mais perto'],
  'recorte-balcao': [8, 16, 'Do lado do frentista: o recorte em pé diante do balcão, no lugar do cliente, e o cartão "PROMOÇÃO ENCERRADA" na registradora'],
  interfone: [16, 24, 'O interfone na ilha das bombas, de noite: a lâmpada do aparelho pisca enquanto ele toca, a loja acesa ao fundo'],
  'substituto-camera': [24, 36, 'O monitor do balcão, em preto e branco: na câmera da loja alguém repõe a prateleira, e a loja de verdade está vazia'],
};
const HEITOR = { seed: 41, skin: '#c8a07a', hair: '#1f1a16', outfit: 'civil', glove: 'none', shirt: '#86652a', pants: '#2e3c4e', height: 1.75, build: 'mid' };

// where each cutout stands in each view, and the poses of the three cameras
const OUT = { x: 9.2, z: 5.6, ry: Math.PI * 0.94 };            // in the aisle between the door and the counter
const OUT_NEAR = { x: 9.5, z: 4.6, ry: Math.PI * 0.94 };       // where it is when the eye comes back
const CNT = { x: 13.0, z: 7.1, ry: 0 };                        // in front of the counter, facing the attendant
const E_OUT = [9.4, EYE, 1.2], E_CNT = [12.6, EYE, 10.7], E_INT = [12.5, EYE, -5.6], E_MON = [12.8, 1.62, 11.9];
const cam = aimTrack([
  { t: 0, eye: E_OUT, ...aimAt(E_OUT, [OUT.x, 1.3, OUT.z]) },
  { t: 4.0, eye: [E_OUT[0], E_OUT[1], E_OUT[2] + 0.1], ...aimAt(E_OUT, [OUT.x, 1.3, OUT.z]) },
  { t: 4.001, eye: [9.0, EYE, 1.3], ...aimAt([9.0, EYE, 1.3], [OUT_NEAR.x, 1.3, OUT_NEAR.z]) },
  { t: 8, eye: [9.0, EYE, 1.45], ...aimAt([9.0, EYE, 1.45], [OUT_NEAR.x, 1.3, OUT_NEAR.z]) },
  { t: 8.001, eye: E_CNT, ...aimAt(E_CNT, [CNT.x, 1.25, CNT.z]) },
  { t: 16, eye: [E_CNT[0] + 0.15, E_CNT[1], E_CNT[2] - 0.2], ...aimAt(E_CNT, [CNT.x, 1.2, CNT.z]) },
  { t: 16.001, eye: E_INT, ...aimAt(E_INT, [INTERFONE_POS[0], 1.3, INTERFONE_POS[2]]) },
  { t: 24, eye: [E_INT[0] + 0.1, E_INT[1] - 0.1, E_INT[2] - 0.55], ...aimAt(E_INT, [INTERFONE_POS[0], 1.35, INTERFONE_POS[2]]) },
  { t: 24.001, eye: E_MON, ...aimAt(E_MON, [14.65, 1.2, 8.7]) },
  { t: 36, eye: [E_MON[0] + 0.15, E_MON[1], E_MON[2] - 0.15], ...aimAt(E_MON, [14.65, 1.2, 8.7]) },
]);

export default {
  name: 'liminar-pecas', prefix: 'liminar', duration: D, views, filmOnly: true,
  anchors: { 'recorte-fora-do-lugar': 'O recorte de papelão no corredor da loja', 'recorte-balcao': 'O recorte diante do balcão', interfone: 'O interfone da ilha das bombas', 'substituto-camera': 'O monitor do balcão' },
  sfx: [
    { t: 0, name: 'fluorescente', opts: { dur: 16, gain: 0.5 } },
    { t: 4.1, name: 'papelao_poe', opts: { pos: [9.5, 0, 4.6], gain: 0.7 } },
    { t: 8.2, name: 'fluorescente', opts: { dur: 7.8, gain: 0.5 } },
    { t: 8.6, name: 'caixa_bip', opts: { pos: [14.4, 1.1, 8.4], gain: 0.5 } },
    { t: 16, name: 'rodovia', opts: { dur: 8, gain: 0.3 } },
    { t: 16, name: 'insetos', opts: { dur: 8, gain: 0.25 } },
    { t: 17.0, name: 'interfone_toca', opts: { pos: [12.35, 1.5, -7.9], gain: 0.9 } },
    { t: 19.0, name: 'interfone_toca', opts: { pos: [12.35, 1.5, -7.9], gain: 0.9 } },
    { t: 24.6, name: 'estatica_camera', opts: { dur: 11.4, gain: 0.5 } },
    { t: 28.0, name: 'substituto_passos', opts: { pos: [11.0, 0, 6.0], gain: 0.4 } },
    { t: 33.0, name: 'papel_range', opts: { pos: [11.0, 1, 6.0], gain: 0.4 } },
  ],
  build(ctx) {
    const { r } = ctx, T = r.THREE, W = ctx.world();
    const { world, attach, hub } = pieceWorld(W, r);
    const g = new T.Group();
    const models = createRecortes(r);
    const scene = createRecortesScene({ world, render: r }, hub, models, DATA.promotores || {});
    const ic = buildIntercom(r); attach.add('interfone', { object3D: ic.root }, { visible: false });
    const man = buildHuman(r, HEITOR); man.root.position.set(11.0, 0, 6.0); man.root.rotation.y = Math.PI; g.add(man.root); man.root.visible = false;
    const shoot = camShooter(r, W, () => null);
    const ready = within(Promise.all([loadRecortes(T).then(() => models.want?.()), ic.loadModel?.()]));
    let showing = false;
    return {
      group: g, hands: false, ready,
      show(v) {
        g.visible = v; showing = v;
        if (!v) { for (const k of scene.types) scene.show(k, false); scene.sign(false); attach.get('interfone')?.show(false); man.root.visible = false; }
        else { attach.get('interfone')?.show(true); }
      },
      anchors: { 'recorte-fora-do-lugar': () => [OUT.x, 1.2, OUT.z], 'recorte-balcao': () => [CNT.x, 1.2, CNT.z], interfone: () => [INTERFONE_POS[0], 1.4, INTERFONE_POS[2]], 'substituto-camera': () => W.p('monitorTela') },
      pose(t, ambient) {
        const c = cam(t), dark = Boolean(ctx.flags?.['luz-apagada']);
        // 1. the cutout in the aisle: here, then (after the eye is off it, the dip) nearer, the smile one step wider
        const jump = t >= 4.0;
        const o = t < 8 ? (jump ? OUT_NEAR : OUT) : OUT;
        scene.show('frentista', t < 8); if (t < 8) { scene.place('frentista', o.x, o.z, o.ry, { solid: false }); scene.setSmile('frentista', jump ? 1 : 0); }
        // 2. the cutout at the counter and the card on the register
        const at = t >= 8 && t < 16;
        scene.show('caixa', at); if (at) { scene.place('caixa', CNT.x, CNT.z, CNT.ry, { solid: false }); scene.setSmile('caixa', 0); }
        scene.sign(at);
        // 3. the intercom: its lamp blinks while it rings
        ic.setRinging(t >= 17 && t < 22.5); ic.update(t);
        // 4. the Substitute, seen only by the camera
        const cam1 = t >= 24; man.root.visible = cam1;
        if (cam1) { const k = (t - 24) / 12; man.root.position.set(11.0 + Math.sin(k * 6.2) * 0.15, 0, 6.0 + Math.sin(k * 3.1) * 0.12); man.root.rotation.y = -Math.PI / 2 + Math.sin(k * 3.1) * 0.12; }
        const dip = [4.0, 8.0, 16.0, 24.0].reduce((m, c0) => Math.max(m, t >= c0 && t < c0 + 0.5 ? 1 - smooth(ramp(t, c0 + 0.05, c0 + 0.5)) : 0), 0);
        const fade = Math.min(1, Math.max(1 - smooth(ramp(t, 0, 0.7)), dip, smooth(ramp(t, 35.4, 36))));
        const world3 = { ambient: dark ? 0x1c1e26 : 0x464954, state: { hora: 3.4 }, off: dark ? ['loja'] : undefined };
        return {
          eye: c.eye, look: c.look, roll: 0, fade, noise: t >= 24.5 ? 0.06 : 0,
          world: t >= 16 && t < 24 ? { ...world3, ambient: 0x3c3f4c, on: ['loja1', 'loja3'] } : world3,
          late(f) {
            if (t >= 24.6) {
              const img = shoot('cam1', t, { fov: 62, aim: [10.6, 1.0, 6.4] });
              f.screen = { kind: 'cam', image: img, label: 'CAM 1', zoom: lerp(1.25, 1.5, smooth(ramp(t, 24.6, 36))), at: [0.5, 0.55] };
            }
          },
        };
      },
    };
  },
};
