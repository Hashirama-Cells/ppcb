import { createSim, initPhysics, DEFAULT_BUILDS } from '../src/sim/sim.js';
import * as S0 from '../src/sim/sim.js';
import { V, mul, add, norm, rot } from '../src/sim/vec.js';
import { DT, G } from '../src/sim/laws.js';
import { GUNS } from '../src/sim/parts.js';
await initPhysics();
export { createSim, DEFAULT_BUILDS, V, mul, add, norm, rot, DT, G, GUNS };
export const act = S0.inner;
export const FULL = GUNS.breaker.m * GUNS.breaker.v;              // 23.1 kN s
export const upOf = M => { const q = M.b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); };
export const T = (held = false, o = {}) => ({ held, cancel: false, target: null, rung: 'body', swing: 0, ...o });
export const input = (o = {}) => ({ move: { x: 0, z: 0 }, crouch: false, gadget: false, roof: T(), belly: T(), ...o });

/** one machine alone on an endless floor, or more when `others` are given */
export function alone(chassis, { roof = 'breaker', belly = 'needle', gadget = null, arena = 'flat', others = [], seed = 1, at = { x: 0, z: 0, yaw: 0 }, bends } = {}) {
  const sim = createSim({ seed, arena, bends, limit: { time: 1e6, wrecks: 1e6 }, machines: [{ id: 'a', team: 0, driver: 'player', chassis, roof, belly, gadget, at }, ...others] });
  const S = sim.inner, M = S.ms[0], inputs = { a: input() };
  const log = [];
  const run = (s, hook, probe) => { for (let i = 0, n = Math.round(s / DT); i < n; i++) { hook?.(i); S.probe = probe ? what => probe(i, what) : null; sim.step(inputs); for (const e of sim.events) log.push(e); } };
  return { sim, S, M, inputs, run, log, tricks: () => log.filter(e => e.type === 'trick').map(e => e.name) };
}
/** shove M's upper hull */
export const shove = (M, J, high = .3) => { const p = M.b.translation(); M.b.applyImpulseAtPoint(J, V(p.x, p.y + high, p.z), true); };

/** the lead's way of asking "does he fall": own shot and hits along one line, worst upright within 2.6 s */
export function topple(t, { lose = [], own = 0, hits = [], crouch = 0, leg = null, ax = 0, slot = 0, charge = 1, gadget = null } = {}) {
  const A = alone(t, { roof: slot ? 'needle' : 'breaker', belly: slot ? 'breaker' : 'needle', gadget }), { S, M, run, inputs } = A;
  run(1); for (const f of lose) act.losePlate(S, M, f, 2.5); if (leg != null) act.loseLeg(S, M, leg);
  inputs.a.crouch = !!crouch; run(1.2);
  const d = V(Math.sin(ax), 0, Math.cos(ax));
  let worst = 1; run(2.6, () => { worst = Math.min(worst, upOf(M)); }, (i, what) => { if (what === 'shoot') { if (own && i === 0) act.fire(S, M, slot, d, charge); } else for (const h of hits) if (i === Math.round(h / DT)) shove(M, mul(d, -FULL)); });
  A.sim.free(); return worst;
}
export const falls = (t, o) => topple(t, o) < .5;
/** the last moment (s) after which a hit still knocks him over */
export function window(t, o, mk) { let last = -1; for (let k = 0; k <= 54; k += 3) if (falls(t, { ...o, ...mk(k / 60) })) last = k / 60; return last; }
