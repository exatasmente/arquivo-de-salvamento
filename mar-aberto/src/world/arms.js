// Weapons: few, and of this world. What one holds in the hand (made at the bench or the forge) and what stands on deck
// (parts of a ship, counted by `shipOf`). Each has a reach, a harm (health points of a foe) and a time between uses by the clock.

/**
 * `hand`: an item in the bag; `ship`: a part of the ship's design (`part`), fired from the boat, one by one (`gun` is
 * its index). `reach` metres from the one who strikes (from the boat for a gun), `harm` points, `every` seconds
 * between two uses. `scare`: metres within which it frightens what fears it (it harms nothing). `ammo`: an item spent.
 */
export const ARMS = {
  cutlass: { name: 'terçado', kind: 'hand', reach: 2.8, harm: 14, every: 0.7 },
  harpoon: { name: 'arpão de mão', kind: 'hand', reach: 16, harm: 22, every: 2.5, thrown: true },
  lantern: { name: 'lanterna', kind: 'hand', scare: 22, every: 4 },
  horn: { name: 'búzio', kind: 'hand', scare: 55, every: 12 },
  harpoonGun: { name: 'arpoadeira', kind: 'ship', part: 'harpoonGun', reach: 75, harm: 20, every: 6 },
  cannon: { name: 'canhão', kind: 'ship', part: 'cannon', reach: 150, harm: 26, every: 4.5, ammo: 'shot' },
};
/** How long a frightened foe keeps away (seconds of the clock). */
export const FRIGHT = 40;
/** The weapons a seat can use now: [{ weapon, kind, n }]. `n` is how many guns of a ship's part there are. */
export function armsOf(state, seat, design) {
  const out = [];
  for (const [k, a] of Object.entries(ARMS)) {
    if (a.kind === 'hand' && state.inv?.[seat]?.[k]) out.push({ weapon: k, kind: 'hand', n: 1 });
    if (a.kind === 'ship') { const n = (design?.parts ?? []).filter((p) => p.kind === a.part).length; if (n) out.push({ weapon: k, kind: 'ship', n }); }
  }
  return out;
}
/** Seconds still to wait before a weapon may be used again (0 when ready). `gun` is the index of a ship's gun. */
export function readyIn(state, seat, weapon, gun = 0, t = 0) {
  const a = ARMS[weapon];
  if (!a) return Infinity;
  const last = state.arms?.last?.[armKey(seat, weapon, gun)];
  return last == null ? 0 : Math.max(0, last + a.every - t);
}
export const armKey = (seat, weapon, gun) => (ARMS[weapon]?.kind === 'ship' ? `ship:${weapon}:${gun | 0}` : `${seat}:${weapon}`);
