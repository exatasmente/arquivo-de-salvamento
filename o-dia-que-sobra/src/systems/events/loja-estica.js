// "A loja que estica": the premiere of the shop that stretches (night 23). The event itself shows nothing: it arms the shop (space C, systems/liminar/space-c.js),
// which then grows on its own when nobody is looking. No sanity is taken here (the cost comes when the player notices, see space-c.js).
export function run({ bus, progression, event }) {
  let t = 0, done = false;
  return {
    update(dt) {
      t += dt;
      if (!done) { done = true; progression.seen(event.id); bus.emit('liminar:loja-arma'); }
      return t > 1;
    },
  };
}
/** Only with nobody in the shop: the premiere waits for the room to be empty, as the stretch itself does. */
export const can = ({ customers }) => !customers.list.some((c) => !c.done && c.human && !c.inCar && c.human.root.position.x > 2 && c.human.root.position.x < 16 && c.human.root.position.z > 3 && c.human.root.position.z < 12);
