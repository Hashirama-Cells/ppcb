// What a step costs here, with six machines and the full 46 loose bodies. Timings are repeated: the best of three counts, because others use this computer too.
import test from 'node:test'; import assert from 'node:assert/strict';
import { createSim, DEFAULT_BUILDS as D } from './helpers.mjs';
test('median step under 0.6 ms, 99 % under 2.5 ms', () => {
  const runs = [1, 2, 3].map(() => { const sim = createSim({ seed: 4, limit: { time: 1e6, wrecks: 1e6 }, machines: [0, 1].flatMap(t => [D.crab, D.stilt, D.slab].map((b, i) => ({ id: `${t}${i}`, team: t, driver: 'regular', ...b }))) }), c = []; for (let i = 0; i < 5400; i++) { const a = performance.now(); sim.step(); if (i > 300) c.push(performance.now() - a); } const loose = sim.state.loose.length; sim.free(); c.sort((x, y) => x - y); return { mid: c[c.length >> 1], high: c[Math.floor(c.length * .99)], loose }; });
  for (const r of runs) console.log(`   median ${r.mid.toFixed(2)} ms, 99 % ${r.high.toFixed(2)} ms, ${r.loose} loose bodies at the end`);
  assert.ok(Math.min(...runs.map(r => r.mid)) < .6); assert.ok(Math.min(...runs.map(r => r.high)) < 2.5); });
