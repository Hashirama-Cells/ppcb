// Small vector helpers. Every function returns a new object, so vectors can be shared safely.
export const V = (x, y, z) => ({ x, y, z });
export const add = (a, b, s = 1) => V(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = a => Math.sqrt(dot(a, a));
export const norm = a => mul(a, 1 / (len(a) || 1));
export const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const flat = a => V(a.x, 0, a.z);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** turn v by the quaternion q */
export const rot = (q, v) => { const u = V(q.x, q.y, q.z), t = mul(cross(u, v), 2); return add(add(v, t, q.w), cross(u, t)); };
export const inv = q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
export const yawQ = a => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
/** turn v about the vertical by a radians (positive turns +z towards +x) */
export const turn = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return V(v.x * c + v.z * s, v.y, v.z * c - v.x * s); };
/** the heading of a vector: 0 looks along +z, a quarter turn looks along +x */
export const heading = v => Math.atan2(v.x, v.z);
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/** seeded random numbers (mulberry32). S.rng is the whole state, so it can be saved. */
export function rnd(S) {
  S.rng = (S.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(S.rng ^ (S.rng >>> 15), 1 | S.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** bell-like noise, -1.5 to 1.5, spread 0.5 */
export const noise = S => rnd(S) + rnd(S) + rnd(S) - 1.5;
