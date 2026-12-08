// What the drawing of each foe takes, as plain numbers (no three.js here, so the play side may read it anywhere):
// how long the tell before a blow lasts (the game lands the harm `tell` seconds after it sends a strike, and only if
// the target is still within reach then: that is the dodge), the blow and the recovery after it, how long a death
// takes to fall and fade, the drawn size (metres, the length of the body), the height of its middle above its ground
// or below the water (`swim` for the sea: the depth it roams at), and the act names the world takes.
export const ACTS = ['idle', 'roam', 'notice', 'chase', 'strike', 'hurt', 'flee', 'dying', 'dead'];
/** FIGHT's net `m` (0 idle, 1 chase, 2 attack, 3 flee, 4 down) → the act the world draws. */
export const ACT_OF_M = ['roam', 'chase', 'strike', 'flee', 'dying'];

export const TELLS = {
  raia: { tell: 0.8, blow: 0.35, recover: 0.8, die: 3, size: 3.2, swim: 1.6 },
  aguaviva: { tell: 1.0, blow: 0.5, recover: 1.0, die: 4, size: 2.4, swim: 0.6 },
  tubarao: { tell: 0.9, blow: 0.35, recover: 0.9, die: 3.5, size: 4.2, swim: 1.2 },
  serpente: { tell: 1.1, blow: 0.4, recover: 1.0, die: 4.5, size: 16, swim: 2.5 },
  lula: { tell: 1.4, blow: 0.6, recover: 1.4, die: 5, size: 12, swim: 5 },
  leviata: { tell: 2.0, blow: 0.8, recover: 2.0, die: 7, size: 46, swim: 9 },
  javali: { tell: 0.7, blow: 0.3, recover: 0.7, die: 2.5, size: 1.5 },
  onca: { tell: 0.6, blow: 0.3, recover: 0.6, die: 2.5, size: 1.9 },
  urso: { tell: 0.9, blow: 0.4, recover: 0.9, die: 3, size: 2.3 },
  morcegos: { tell: 0.5, blow: 0.3, recover: 0.5, die: 2, size: 4 },
  guardiao: { tell: 1.3, blow: 0.45, recover: 1.2, die: 3.5, size: 2.9 },
  pirata: { tell: 0.65, blow: 0.3, recover: 0.5, die: 2.5, size: 1.75 },
  capitao: { tell: 0.6, blow: 0.3, recover: 0.5, die: 2.5, size: 1.85 },
  veleiro: { tell: 1.5, blow: 0.25, recover: 2.0, die: 9, size: 12 },
  bergantim: { tell: 1.6, blow: 0.25, recover: 2.0, die: 10, size: 20 },
};
/** The tug that comes from a port on a rescue. */
export const TUG = { length: 9, speed: 7 };
/** How long a shot of each kind flies, roughly, per metre (the world's `shot` answers the exact `eta`). */
export const SHOT_SPEED = { cannon: 70, harpoonGun: 45, harpoon: 26, blow: 0 };
/** How long the two's ship takes to go down when it sinks (seconds). */
export const SINK_TIME = 9;
