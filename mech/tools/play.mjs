// Plays one whole fight between bots without a screen and sums it up. Used by match.mjs, balance.mjs and the tests.
import { createSim, initPhysics } from '../src/sim/sim.js';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

export const CHASSIS_NAMES = ['stilt', 'crab', 'slab'], GUN_NAMES = ['breaker', 'needle', 'spray', 'mortar'], GADGET_NAMES = ['gyro', 'tank', 'bolts'];

/** setup = what createSim takes. quick: skip the timing. */
export function play(setup) {
  const sim = createSim(setup), S = sim.inner, out = { seed: setup.seed, tricks: {}, down: {}, breaks: {}, hits: {}, wrecksBy: {}, rescued: [], locks: 0, falls: 0, first: null, quiet: 0, odd: 0, tag: setup.tag ?? null };
  const cost = [], still = new Map(); let last = 0, stuck = 0, outside = 0, bad = 0; const by = [0, 0], dealt = {};
  const more = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
  while (!sim.over) {
    const t0 = performance.now(); sim.step(); cost.push(performance.now() - t0);
    for (const e of sim.events) {
      if (e.type === 'trick') more(out.tricks, e.name);
      if (e.type === 'down') { more(out.down, e.why); out.falls++; if (e.by) by[S.byId.get(e.by).team]++; }
      if (e.type === 'break') { more(out.breaks, e.part.replace(/\d/, '')); out.first ??= e.t; }
      if (e.type === 'hit') { more(out.hits, e.result); const s = S.byId.get(e.by); if (s && s.team !== S.byId.get(e.target).team) more(dealt, e.gun, e.inside); }
      if (e.type === 'wreck') more(out.wrecksBy, e.down ? 'lying' : 'standing');
      if (e.type === 'rescued') out.rescued.push(e.why); if (e.type === 'lock') out.locks++; if (e.type === 'odd') out.odd++;
      if (['break', 'down', 'wreck'].includes(e.type)) { out.quiet = Math.max(out.quiet, e.t - last); last = e.t; }
    }
    for (const m of sim.state.machines) {
      const n = m.p.x + m.p.y + m.p.z + m.v.x + m.v.y + m.v.z + m.T + m.core + m.q.w; if (!Number.isFinite(n)) bad++;
      if (m.alive && (Math.abs(m.p.x) > 30.2 || Math.abs(m.p.z) > 20.2 || m.p.y < -2 || m.p.y > 40)) outside++;
      // stuck = wants to go somewhere, stands on its feet, and has not got half a metre on
      const M = S.byId.get(m.id), want = m.alive && !m.down && !m.crouch && M.in && Math.hypot(M.in.move.x, M.in.move.z) > .4; let p = still.get(m.id);
      if (!want || !p || Math.hypot(p.x - m.p.x, p.z - m.p.z) > .5) still.set(m.id, { x: m.p.x, z: m.p.z, t: sim.time }); else stuck = Math.max(stuck, sim.time - p.t);
    }
  }
  cost.sort((a, b) => a - b); const at = q => cost[Math.floor((cost.length - 1) * q)];
  Object.assign(out, { winner: sim.over.winner, wrecks: sim.over.wrecks, time: sim.time, stuck, outside, bad, nan: S.nan ?? 0, knocks: by, dealt, ms: [at(.5), at(.99), cost.at(-1)], hash: sim.hash(), builds: setup.machines.map(m => ({ team: m.team, chassis: m.chassis, roof: m.roof, belly: m.belly, gadget: m.gadget })) });
  sim.free(); return out;
}

/** many fights on several threads, answers in the order asked */
export async function playAll(setups, threads = Math.min(4, availableParallelism())) {
  const out = new Array(setups.length); let next = 0, left = Math.min(threads, setups.length);
  if (!left) return out;
  return new Promise((ok, no) => { for (let k = left; k > 0; k--) {
    const w = new Worker(new URL(import.meta.url), { workerData: 'fights' }), give = () => { if (next < setups.length) { const i = next++; w.once('message', r => { out[i] = r; give(); }); w.postMessage(setups[i]); } else { w.terminate(); if (--left === 0) ok(out); } };
    w.on('error', no); give(); } });
}
if (!isMainThread && workerData === 'fights') { await initPhysics(); parentPort.on('message', s => parentPort.postMessage(play(s))); }

/** seeded dice for the tools (not for the simulation) */
export function dice(seed) { let a = seed * 2654435761 | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const team = (t, builds, driver, more = {}) => builds.map((b, i) => ({ id: `t${t}${i}`, team: t, driver, ...b, ...more }));
export const randomBuild = r => { const pick = a => a[Math.floor(r() * a.length)]; return { chassis: pick(CHASSIS_NAMES), roof: pick(GUN_NAMES), belly: pick(GUN_NAMES), gadget: pick(GADGET_NAMES) }; };
