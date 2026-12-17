// "Heitor na prateleira" (night 9, after "A prateleira arrumada"): the shop camera shows Heitor, from behind, restocking the shelf that was found full.
// The prelude of the Substitute (design 4, 3): nothing is asked of the player but to look at the monitor. Drawn only in the camera's render
// (cameras.ghost, kind 'voce'); in the shop the shelf is empty of him. When it has been watched, it stops, and the picture drops for a moment.
import { workPath, CAM1_SPOT } from './substituto-lib.js';

const ABANDON = 150, STAY = 5;        // real seconds: how long it waits to be watched, and how long it stays after it was

export function run({ cameras, world, bus, sanity, progression, event, ui, forced }) {
  if (!cameras) return { update: () => true };
  // the shelf that was found full (the previous event left it with the packaging of 1998), or the one nearest the camera
  // (the shop camera frames little of the shop: Heitor is drawn at the spot that picture shows, see CAM1_SPOT)
  const spot = CAM1_SPOT;
  const path = workPath(spot.x, spot.z, spot.yaw);
  let ghost = cameras.ghost('cam1', { kind: 'voce', path, loop: true });
  if (!ghost) return { update: () => true };
  cameras.fail('cam1', { kind: 'chiado', secs: 0.8, level: 0.5 });
  let t = 0, watch = 0, seenAt = -1, end = false;
  return {
    get info() { return { seen: seenAt >= 0, spot }; },
    get ghost() { return ghost; },
    update(dt) {
      t += dt;
      if (end) return true;
      if (seenAt < 0) {
        if (cameras.watchingCam('cam1')) watch += dt; else watch = Math.max(0, watch - dt * 0.5);
        if (watch > 2 || (forced && watch > 0.5)) {
          seenAt = t;
          sanity.add(event.sanidade, event.id); progression.seen(event.id); bus.emit('event:seen', event.id);
          ui.say('Heitor', '(Sou eu. De costas. Repondo o que ninguém repôs.)', { seed: 14, ms: 3800 });
        } else if (t > ABANDON) { ghost?.remove(); ghost = null; end = true; return true; }
        return false;
      }
      if (t - seenAt > STAY) { ghost?.remove(); ghost = null; cameras.fail('cam1', { kind: 'queda', secs: 1.8 }); end = true; }
      return end;
    },
    dispose() { ghost?.remove(); },
  };
}
/** the shop has power, so its camera shows something; the event system checks it before the event begins and waits for another moment if it fails. */
export const can = ({ world, cameras }) => Boolean(cameras) && world.posto.breakers.isOn('loja');
