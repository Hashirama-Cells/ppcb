// Same seed, same fight. Save and load go on exactly where they were.
import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSim, DEFAULT_BUILDS as D, input, T } from './helpers.mjs';
// a thumb's worth of inputs, one line per change: step, then what is pressed
const lines = readFileSync(new URL('./inputs.json', import.meta.url), 'utf8'), changes = JSON.parse(lines);
const setup = seed => ({ seed, limit: { time: 180, wrecks: 99 }, machines: [{ id: 'you', team: 0, driver: 'player', ...D.crab }, { id: 'a1', team: 0, driver: 'regular', ...D.stilt }, { id: 'a2', team: 0, driver: 'ace', ...D.crab, book: { SKIPPER: .5, 'KICK HOP': 1 } }, { id: 'b0', team: 1, driver: 'ace', ...D.slab }, { id: 'b1', team: 1, driver: 'regular', ...D.stilt }, { id: 'b2', team: 1, driver: 'green', ...D.crab }] });
const player = () => { let k = 0, now = input(); return i => { while (k < changes.length && changes[k][0] <= i) { const [, c] = changes[k++]; now = { ...now, ...c, roof: T(!!(c.roof ?? now.roof.held)), belly: T(!!(c.belly ?? now.belly.held)) }; } return { you: now }; }; };
const N = 180 * 60;

test('same seed, same inputs, same hash all the way through 180 s; another seed is another fight', () => {
  const go = (seed, n = N) => { const sim = createSim(setup(seed)), p = player(), h = []; for (let i = 0; i < n; i++) { sim.step(p(i)); if (i % 600 === 599) h.push(sim.hash()); } sim.free(); return h; };
  const a = go(5); assert.deepEqual(go(5), a); assert.notEqual(go(6, 600)[0], a[0]); console.log('   hash after 180 s', a.at(-1)); });

test('save, load, five seconds on: the same hash', () => {
  for (const at of [700, 4000]) { const sim = createSim(setup(9)), p = player(); let bytes; for (let i = 0; i < at; i++) sim.step(p(i)); bytes = sim.save(); const two = createSim.load(bytes); assert.equal(two.hash(), sim.hash());
    for (let i = at; i < at + 300; i++) { const x = p(i); sim.step(x); two.step(x); assert.equal(two.hash(), sim.hash(), `step ${i - at + 1} after the load`); } assert.deepEqual(two.state.machines, sim.state.machines); sim.free(); two.free(); } });

test('looking ahead changes nothing', () => { const run = look => { const sim = createSim(setup(3)); for (let i = 0; i < 900; i++) { if (look) for (const slot of [0, 1]) sim.preview('you', slot, { target: 'b0', rung: 'deck', swing: .1 }); sim.step({ you: input({ move: { x: 1, z: 0 } }) }); } const h = sim.hash(); sim.free(); return h; }; assert.equal(run(true), run(false)); });
