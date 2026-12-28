// Copies of the simulation state, one per step, in a ring that is used again and again. The picture is drawn from the last two; the replay is cut from the last few seconds.
import { FACES } from '../sim/parts.js';
const v3 = () => ({ x: 0, y: 0, z: 0 }), q4 = () => ({ x: 0, y: 0, z: 0, w: 1 }), put = (o, v) => { o.x = v.x; o.y = v.y; o.z = v.z; };
const machine = () => ({ p: v3(), q: q4(), v: v3(), charge: [0, 0], reload: [0, 0], guns: [null, null], plates: { front: 1, left: 1, right: 1, rear: 1 }, feet: [v3(), v3(), v3(), v3()], ok: [true, true, true, true] });
const SAME = ['id', 'team', 'driver', 'chassis', 'alive', 'fresh', 'up', 'crouch', 'down', 'airborne', 'T', 'locked', 'wet', 'radiator', 'core', 'gadget', 'gadgetLeft', 'target', 'moment', 'back', 'grab'];

export function copy(sim, f = { machines: [], loose: [], slugs: [], events: [], pool: [] }) {
  const s = sim.state; f.t = sim.time; f.events = sim.events; f.wrecks = [s.wrecks[0], s.wrecks[1]]; f.sudden = s.sudden;
  while (f.machines.length < s.machines.length) f.machines.push(machine());
  s.machines.forEach((m, i) => { const o = f.machines[i]; for (const k of SAME) o[k] = m[k]; put(o.p, m.p); put(o.q, m.q); o.q.w = m.q.w; put(o.v, m.v); o.weak = m.weakUntil > sim.time; for (let j = 0; j < 2; j++) { o.charge[j] = m.charge[j]; o.reload[j] = m.reload[j]; o.guns[j] = m.guns[j]; } for (const x of FACES) o.plates[x] = m.plates[x]; for (let j = 0; j < 4; j++) { put(o.feet[j], m.legs[j].foot); o.ok[j] = m.legs[j].ok; } });
  while (f.pool.length < s.loose.length) f.pool.push({ p: v3(), q: q4() });
  f.loose.length = s.loose.length; s.loose.forEach((l, i) => { const o = f.loose[i] = f.pool[i]; o.id = l.id; o.shape = l.shape; o.team = l.team; o.from = l.from; o.half = l.half; o.gun = l.gun; o.hot = l.hot; put(o.p, l.p); put(o.q, l.q); o.q.w = l.q.w; });
  f.slugs.length = s.slugs.length; s.slugs.forEach((l, i) => { const o = f.slugs[i] ??= v3(); put(o, l.p); o.id = l.id; o.gun = l.gun; });
  return f;
}
export class Tape {
  constructor(size = 330) { this.size = size; this.f = []; this.n = 0; }
  push(sim) { const i = this.n % this.size; this.f[i] = copy(sim, this.f[i]); this.n++; return this.f[i]; }
  /** 0 = newest, 1 = the one before .. */
  back(k = 0) { const i = this.n - 1 - k; return this.f[((max0(i) % this.size) + this.size) % this.size]; }
  /** take the last n frames out for good; the ring grows new ones when it needs them */
  cut(n) { n = Math.min(n, this.n, this.size - 2); const out = []; for (let k = n + 1; k >= 2; k--) { const i = this.n - 1 - k; if (i < 0) continue; const j = i % this.size; if (this.f[j]) { out.push(this.f[j]); this.f[j] = undefined; } } return out; }
}
const max0 = x => Math.max(0, x);
