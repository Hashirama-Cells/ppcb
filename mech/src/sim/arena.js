// THE LIDO, a drained bath. x to the sides (60 m), z along (40 m), north is -z.
// `boxes` is the full list of fixed blocks, so the picture can draw exactly what the simulation holds.
import { R } from './physics.js';
import { V, rnd } from './vec.js';
import { FRICTION } from './laws.js';

const plain = (on, x, y, z, hx, hy, hz, q = null, show = null) => ({ on, p: V(x, y, z), half: V(hx, hy, hz), q, show });

function lido() {
  const b = [], WALL = 7;
  // floor round the basin, thick enough that its edge is the sheer wall of the basin
  b.push(plain('ground', -20, -1.2, 0, 10, 1.2, 20), plain('ground', 20, -1.2, 0, 10, 1.2, 20), plain('ground', 0, -1.2, 14, 10, 1.2, 6), plain('ground', 0, -1.2, -14, 10, 1.2, 6));
  b.push(plain('ground', 0, -2.1, 0, 10, .5, 8));
  const slope = Math.atan2(1.6, 6);
  for (const s of [-1, 1]) b.push(plain('ground', s * 7 - s * .25 * Math.sin(slope), -.8 - .25 * Math.cos(slope), 0, 3.12, .25, 8, { x: 0, y: 0, z: s * Math.sin(slope / 2), w: Math.cos(slope / 2) }));
  for (const s of [-1, 1]) b.push(plain('concrete', s * 30.5, WALL - 1, 0, .5, WALL + 1, 21, null, 4), plain('concrete', 0, WALL - 1, s * 20.5, 31, WALL + 1, .5, null, 4));
  for (const [x, z, h] of [[-14, 9, 1.5], [14, -9, 1.5], [-14, -9, 1], [14, 9, 1]]) b.push(plain('concrete', x, h, z, 1.5, h, 2.5));
  b.push(plain('concrete', 0, 1.05, -18, 3, 1.05, 2));                                      // the perch, 2.1 m: at 1.5 m a crab gets up by its legs alone
  // two bends of polished steel, 9 m round, with a block in the crook of each to shoot from behind. They run on 9 deg
  // past the quarter at both ends, so a slug comes out turned away from the wall and crosses the floor instead of dying on the concrete.
  const N = 15, da = .6 * Math.PI / N, rad = 9;
  for (const s of [1, -1]) {
    for (let i = 0; i < N; i++) { const a = -.05 * Math.PI + (i + .5) * da, q = { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
      b.push(plain('steel', s * (21 + Math.cos(a) * (rad + .15)), WALL, s * (-11 - Math.sin(a) * (rad + .15)), .15, WALL, rad * Math.tan(da / 2) * 1.05, q, 5)); }
    b.push(plain('concrete', s * 22, 1, s * -13, 1.5, 1, 1));
  }
  return b;
}

export const ARENAS = {
  lido: {
    name: 'lido', boxes: lido(), size: V(60, 14, 40), bound: V(30.2, 40, 20.2), floor: -5,
    water: { y: -.15, x: 10, z: 8, deep: 1.6 }, crates: 24,
    starts: [[-26, -9], [-26, 0], [-26, 9]],            // team 1 is the mirror image
  },
  // an endless empty floor for tests and for the garage's TRY IT
  flat: { name: 'flat', boxes: [plain('ground', 0, -.5, 0, 200, .5, 200)], size: V(400, 400, 400), bound: V(190, 400, 190), floor: -5, water: null, crates: 0, starts: [[-13, 0], [-13, 9], [-13, -9]] },
  // the same floor under a metre and a half of water, tests only
  pool: { name: 'pool', boxes: [plain('ground', 0, -.5, 0, 200, .5, 200)], size: V(400, 400, 400), bound: V(190, 400, 190), floor: -5, water: { y: 1.45, x: 200, z: 200, deep: 1.45 }, crates: 0, starts: [[-13, 0], [-13, 9], [-13, -9]] },
};

/** put the fixed blocks into the world and return which collider is made of what */
export function buildArena(w, arena) {
  const on = {};
  for (const b of arena.boxes) {
    const d = R.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z).setTranslation(b.p.x, b.p.y, b.p.z).setFriction(FRICTION);
    if (b.q) d.setRotation(b.q);
    on[w.createCollider(d).handle] = b.on;
  }
  return on;
}

/** crate places: anywhere on the surround, but not inside a block and not on the lane of the first fight */
export function cratePlace(S) {
  for (let k = 0; k < 50; k++) {
    const x = (rnd(S) < .5 ? -1 : 1) * (11.5 + rnd(S) * 16), z = rnd(S) * 34 - 17;
    if (Math.abs(Math.abs(x) - 14) < 2.4 && Math.abs(Math.abs(z) - 9) < 3.4) continue;
    if (Math.abs(Math.abs(x) - 22) < 2.2 && Math.abs(z + 13 * Math.sign(x)) < 1.7) continue;          // the stone in the bend
    if (Math.abs(Math.abs(x) - 26) < 3) continue;
    if (Math.abs(Math.abs(x) - 20) < 2.6) continue;
    if (Math.hypot(Math.abs(x) - 21, Math.abs(z) - 11) > 8 && Math.abs(x) > 21 && Math.abs(z) > 11) continue;
    return V(x, .7, z);
  }
  return V(-23, .7, 0);
}
