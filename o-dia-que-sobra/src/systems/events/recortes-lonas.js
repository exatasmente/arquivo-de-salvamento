// "O material da promoção" (night 17, after "O depósito aberto"): the beat the cutouts add to the open storeroom (design 5.1). From tonight the iron
// rack stands by the south wall, three boards under three tarps (systems/liminar/promoters.js puts it there); when the player looks at it from close by,
// Heitor says one line, and that is all. Nothing moves tonight.
import { promotoresNow } from './promotores-lib.js';
export function run({ bus, kit, progression, event, ui, data, time, sanity }) {
  const T = data.liminar?.promotores?.textos || {};
  const q = {}; bus.emit('liminar:promotores-prontos', q);
  const at = q.rackAt;
  let t = 0, gaze = 0, done = -1;
  return {
    update(dt) {
      t += dt;
      if (!at) return true;
      if (done >= 0) return t - done > 6;
      if (kit.dist(at) < 4.2 && kit.look(at) > 0.72) gaze += dt; else gaze = Math.max(0, gaze - dt * 0.5);
      if (gaze > 0.9) {
        done = t;
        if (event.sanidade) sanity.add(event.sanidade, event.id);
        progression.seen(event.id); bus.emit('event:seen', event.id);
        ui.say('Heitor', T.lonas || '(O material da promoção.)', { seed: 171, ms: 3600 });
      }
      return t > 240 || time.minutes > 330;
    },
  };
}
/** The rack is in the storeroom (night 17 or later) and the door was found open. */
export const can = () => Boolean(promotoresNow().rack);
