// Walking every reachable place aboard, for the tests and the lab: a flood over the ship's nav from where one
// stands at the wheel, by short steps in eight directions, noting every room and house reached and any step that
// leaves the hull where it should not.
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

export function exploreShip(nav, start, { stepLen = 0.24, max = 40000 } = {}) {
  const L = nav.lines;
  const key = (p) => `${Math.round(p[0] / 0.2)},${Math.round(p[1] / 0.25)},${Math.round(p[2] / 0.2)}`;
  const seen = new Set([key(start)]), todo = [start];
  const rooms = new Set(), houses = new Set(), problems = [];
  let offs = 0, nodes = 0;
  while (todo.length && nodes < max) {
    const p = todo.pop();
    nodes++;
    const at = nav.inside(p);
    if (at?.room !== undefined) rooms.add(at.room);
    if (at?.house !== undefined) houses.add(at.house);
    for (const [dx, dz] of DIRS) {
      const q = nav.step(p, [p[0] + dx * stepLen, p[1], p[2] + dz * stepLen]);
      if (q.off) { offs++; continue; }
      // never outside the hull's side at the height of the feet (a rail or the planking stops one)
      const half = Math.max(L.halfAt(q[2], Math.min(q[1] + 0.05, L.sheerY(q[2]) - 0.01)), L.hb(q[2]));
      if (Math.abs(q[0]) > half + 0.07 && problems.length < 20) problems.push(['outside', q.map((v) => +v.toFixed(2))]);
      const k = key(q);
      if (seen.has(k)) continue;
      seen.add(k);
      todo.push(q);
    }
  }
  return { rooms, houses, offs, nodes, problems };
}
