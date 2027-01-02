// The true laws, SI units. Nothing in this file is bent; bent numbers live in bends.js.
// There are no dice here: the same slug on the same plate always does the same thing.
import { V, add, sub, mul, dot, len, clamp } from './vec.js';

export const DT = 1 / 60;            // s, one step
export const G = 9.81;               // m/s2
export const FRICTION = .7;          // foot or steel on tile
export const STEEL = 7.85;           // kg per m2 of plate per mm of thickness
export const AIR_T = 25;             // C
export const HEAT_CAP = 200e3;       // J/K, the copper and steel of one machine's guns and coils
export const LOCK_T = 110, UNLOCK_T = 70; // C, coils switch off, come back
export const WATER = 1000;           // kg/m3
export const HULL_VOLUME = .75;      // share of the hull box that is closed volume and gives lift
export const THICK = 400;            // mm: floor and steel walls, nothing here goes through them

/** L2: how thick a plate (mm) a slug of m kg and bore d metres goes through at v m/s, square on. De Marre's form. */
export const bite = (m, d, v) => 100 * Math.pow(v * Math.sqrt(m) / (2400 * Math.pow(d * 10, .75)), 1 / .7);

/**
 * L2: one slug meets one plate. vel = velocity vector, n = outward normal, T = thickness in mm.
 * Returns what happened, the velocity after, the shove J (kg m/s) on the plate's owner,
 * and where the energy went: inside (joules past the plate) and plate (joules into the plate).
 */
export function strike(m, d, vel, n, T) {
  const v = len(vel), c = clamp(-dot(vel, n) / v, 0, 1), square = bite(m, d, v), along = square * Math.pow(c, 1.4);
  const angle = Math.acos(c) * 180 / Math.PI, E = .5 * m * v * v;
  if (along > T) {
    const left = 1 - Math.pow(T / along, 1.4);              // it stays inside, so all of its momentum stays there too
    return { result: 'in', angle, square, inside: E * left, plate: E * (1 - left), J: mul(vel, m), out: V(0, 0, 0) };
  }
  if (angle > 45) {
    const vn = mul(n, dot(vel, n)), vt = sub(vel, vn), slide = Math.max(0, 1 - .25 * len(vn) / (len(vt) || 1));
    const out = add(mul(vt, slide), vn, -.1);
    return { result: 'glance', angle, square, inside: 0, plate: E - .5 * m * dot(out, out), J: mul(sub(vel, out), m), out };
  }
  return { result: 'stop', angle, square, inside: 0, plate: E, J: mul(vel, m), out: V(0, 0, 0) };
}

/** L4: joules left in the coils by a shot of E joules. Hot copper resists more, so it wastes more. */
export const waste = (E, T) => E * (1 + .0039 * (T - AIR_T));
/** L4: kelvin lost in one step. ua in W/K. */
export const cooling = (ua, T, speed, wet) => ua * (1 + .04 * speed) * (1 + 2 * wet) * (T - AIR_T) * DT / HEAT_CAP;

/** L6: push per area (Pa s) of a blast in air, W kg of TNT at r metres. */
export const airBlast = (W, r) => 950 * Math.cbrt(W) * Math.pow(Math.max(r / Math.cbrt(W), .4), -1.4);
/** L6: the same under water. */
export const waterBlast = (W, r) => 5760 * Math.cbrt(W) * Math.pow(Math.min(Math.cbrt(W) / r, 2.5), .89);
/**
 * L6: what a blast does to steel. The push I (Pa s) is over long before the plate moves, so the plate simply gets the speed I / (mass per area),
 * and with it I^2 / (2 x mass per area) joules per m2. Thin steel is thrown, thick steel hardly moves. No bent number in it.
 */
export const blastEnergy = (I, mm) => I * I / (2 * STEEL * mm);
/** the patch of a face that feels it: about as wide as the burst is far, never smaller than the fireball */
export const blastPatch = (W, r, face) => Math.min(face, Math.PI * Math.max(r, .4 * Math.cbrt(W)) ** 2);
