// What machines are made of. kg, m, m/s, mm of steel, kW/K, turn in rad/s: the heavier the hull the slower its legs dare to turn it.
import { V } from './vec.js';
import { STEEL } from './laws.js';

export const CHASSIS = {
  stilt: { hull: 2200, legs: 900, half: V(.8, .6, .8), foot: [1.6, 1.6], stand: 1.6, crouch: .85, max: 2.15, strength: 3.6, speed: 10, turn: 2.4, plate: { front: 30, side: 14, rear: 8 }, cool: 9 },
  crab: { hull: 2700, legs: 1600, half: V(1.15, .6, 1.25), foot: [1.3, 1.3], stand: 1.7, crouch: .85, max: 2.2, strength: 3.3, speed: 8, turn: 2, plate: { front: 55, side: 30, rear: 14 }, cool: 10 },
  slab: { hull: 4200, legs: 2600, half: V(1.4, .75, 1.6), foot: [1.25, 1.3], stand: 1.6, crouch: .85, max: 2.1, strength: 2.7, speed: 5.5, turn: 1.1, plate: { front: 75, side: 36, rear: 18 }, cool: 13 },
};
export const GUNS = {
  // m slug kg, bore m, v m/s, kg gun, reload s. how: charge = tap or hold, auto = while held, lob = on letting go
  breaker: { m: 110, bore: .24, v: 210, kg: 700, reload: 2.2, how: 'charge' },
  needle: { m: 1, bore: .035, v: 800, kg: 350, reload: 1.0, how: 'auto' },
  spray: { m: .1, bore: .02, v: 800, kg: 400, reload: .07, how: 'auto' },
  mortar: { m: 14, bore: .12, v: 60, kg: 500, reload: 2.0, how: 'lob', tnt: 5 },
};
export const CHARGE = .6;   // s to a full breaker
export const TAP = .7;      // share of the full speed when tapped
export const GADGETS = {
  gyro: { kg: 160, uses: 1 },                           // works by itself: 14 kN m until 6 kN m s are stored
  tank: { kg: 60, uses: 2, water: 4, cools: 51 },       // 4 kg of water warmed and boiled: 10.3 MJ, 51 C
  bolts: { kg: 30, uses: 1, speed: 12 },                // all plates off at 12 m/s
};
export const GUN_HALF = V(.28, .28, .9);
export const LEG_HALF = .16;
export const ARC = { yaw: Math.PI / 3, roof: [-50, 40], belly: [-90, 20] };   // degrees up and down. Both let go when the hull tips over 10 deg
export const SKIN = 5, ROOF_BELLY = 10, HIP = 25, GUN_ARMOUR = 8, LEG_ARMOUR = 10; // mm
export const CORE_FACE = 2.5; // m2, the core seen from any side: the same core sits in every hull, however wide
export const SHIN = .12;    // share of the leg mass in one shin

export const FACES = ['front', 'left', 'right', 'rear'];
/** where a gun sits, hull frame. slot 0 = roof, 1 = belly */
export const mountAt = (c, slot) => V(0, slot ? -c.half.y - .5 : c.half.y + .35, .1);
export const plateHalf = (c, f) => f === 'front' ? V(c.half.x, c.half.y, .06) : f === 'rear' ? V(c.half.x, c.half.y, .04) : V(.05, c.half.y, c.half.z);
export const plateAt = (c, f) => f === 'front' ? V(0, 0, c.half.z + .06) : f === 'rear' ? V(0, 0, -c.half.z - .04) : V((f === 'left' ? 1 : -1) * (c.half.x + .05), 0, 0);
export const plateOut = f => f === 'front' ? V(0, 0, 1) : f === 'rear' ? V(0, 0, -1) : V(f === 'left' ? 1 : -1, 0, 0);
export const plateMm = (c, f) => c.plate[f] ?? c.plate.side;
/** L7: kg = area x thickness x density */
export const plateKg = (c, f) => 4 * (f === 'front' || f === 'rear' ? c.half.x : c.half.z) * c.half.y * plateMm(c, f) * STEEL;

/** m of edge, all round */
export const plateEdge = (c, f) => 4 * ((f === 'front' || f === 'rear' ? c.half.x : c.half.z) + c.half.y);

export const DEFAULT_BUILDS = {
  crab: { chassis: 'crab', roof: 'breaker', belly: 'needle', gadget: 'tank' },
  stilt: { chassis: 'stilt', roof: 'spray', belly: 'breaker', gadget: 'gyro' },
  slab: { chassis: 'slab', roof: 'mortar', belly: 'breaker', gadget: 'tank' },
};
