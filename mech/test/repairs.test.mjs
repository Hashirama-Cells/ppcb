// What testers broke, one test each, so that it stays repaired.
import test from 'node:test'; import assert from 'node:assert/strict';
import { alone, act, upOf, V, T, input, createSim, DEFAULT_BUILDS } from './helpers.mjs';
import { firstFight, normalFight, mateLevel } from '../src/sim/fights.js';
import { equip, TRICK_NAMES } from '../src/sim/sim.js';
import { GLYPHS } from '../src/game/signs.js';

const lone = (at, chassis = 'crab', more = []) => createSim({ seed: 1, crates: 0, limit: { time: 1e6, wrecks: 1e6 }, machines: [{ id: 'a', team: 0, driver: 'player', ...DEFAULT_BUILDS.crab, chassis, at }, ...more] });
test('walking against a wall for 30 s never carries anybody home', () => {
  const walls = { 'low block': [-20, -9, 1, 0], 'high block': [-20, 9, 1, 0], 'stone in the bend': [22, -8, 0, -1], 'perch': [0, -11, 0, -1], 'basin wall': [0, 0, 0, 1], 'basin wall from near': [0, 5, 0, 1], 'basin wall from outside': [0, 12, 0, -1], 'basin wall slantwise': [0, 0, .5, .87], 'outer wall': [-26, 0, -1, 0], 'corner': [-26, -16, -.7, -.7] };
  for (const [name, [x, z, mx, mz]] of Object.entries(walls)) for (const c of ['stilt', 'crab', 'slab']) { const sim = lone({ x, z, yaw: Math.atan2(mx, mz) }, c), seen = []; for (let i = 0; i < 30 * 60; i++) { sim.step({ a: input({ move: { x: mx, z: mz } }) }); for (const e of sim.events) if (e.type === 'rescued') seen.push(sim.time.toFixed(1) + ' ' + e.why); } sim.free(); assert.deepEqual(seen, [], `${c} against the ${name}`); } });

test('two machines that push each other are not carried home either', () => { for (const [m, f] of [['crab', 'crab'], ['slab', 'slab'], ['stilt', 'stilt'], ['slab', 'crab'], ['crab', 'stilt']]) { const sim = lone({ x: -20, z: 0, yaw: Math.PI / 2 }, m, [{ id: 'b', team: 1, driver: 'player', ...DEFAULT_BUILDS.crab, chassis: f, at: { x: -13, z: 0, yaw: -Math.PI / 2 } }]), seen = [];
  for (let i = 0; i < 25 * 60; i++) { sim.step({ a: input({ move: { x: 1, z: 0 } }), b: input({ move: { x: -1, z: 0 } }) }); for (const e of sim.events) if (e.type === 'rescued') seen.push(e.id + ' ' + e.why); } sim.free(); assert.deepEqual(seen, [], `${m} against ${f}`); } });

test('who joins late never lands inside somebody', () => { for (const z of [9, 0, -9]) for (const seed of [1, 2, 3]) { const sim = createSim(firstFight(seed)), you = sim.inner.byId.get('you'); let fast = 0, n = 0;
  while (sim.time < 24 && !sim.over) { const p = you.b.translation(), I = input({ move: sim.time < 1 ? { x: 0, z: 0 } : { x: Math.max(-1, Math.min(1, (-26 - p.x) / 2)), z: Math.max(-1, Math.min(1, (z - p.z) / 2)) } }); sim.step({ you: I }); if (sim.time > 19.5 && sim.time < 22) for (const m of sim.state.machines) if (m.alive) { fast = Math.max(fast, m.id === 'you' || m.id.startsWith('mate') ? Math.hypot(m.v.x, m.v.z) + Math.max(0, m.v.y) : 0); } n = sim.state.machines.filter(m => m.alive).length; }
  sim.free(); assert.ok(n >= 5, `${n} machines`); assert.ok(fast < 8.5, `somebody was thrown at ${fast.toFixed(1)} m/s, z ${z}, seed ${seed}`); } });

test('L1 for feet: what a machine stands on gets the push back', () => { const A = alone('crab', { roof: null, belly: null, others: [] }), { S, M } = A; A.run(1);
  const L = act.addLoose(S, { half: V(2.6, .1, 2.6), kg: 300, p: V(0, 5, 0), shape: 'hull0:crab' }) ?? S.loose.at(-1); M.b.setTranslation(V(0, 9, 0), true); M.b.setLinvel(V(0, -9, 0), true); let push = 0, last = 0;
  A.run(1, () => { const v = L.b.linvel().y; if (M.load > 0 && L.b.translation().y > 1) push = Math.max(push, last - v); last = v; }); A.sim.free(); assert.ok(push > .5, `the falling sheet only gained ${push.toFixed(2)} m/s in a step under the feet`); });

test('a wall between him and the burst takes most of it, and saves the radiator', () => { const go = wall => { const sim = lone({ x: wall ? 22 : 10, z: wall ? -10.4 : 14, yaw: 0 }), S = sim.inner, M = S.byId.get('a'); for (let i = 0; i < 90; i++) sim.step({ a: input() }); const p = M.b.translation(), v0 = M.b.linvel(); act.blast(S, V(p.x, 1, p.z - 3.65), 5, { owner: null, team: 1, gun: 'mortar', touched: [] }); const v = M.b.linvel(), r = { dv: Math.hypot(v.x - v0.x, v.y - v0.y, v.z - v0.z), radiator: M.radiator }; sim.free(); return r; };
  const hid = go(true), open = go(false); assert.equal(hid.radiator, true); assert.ok(hid.dv < open.dv * .45, `${hid.dv.toFixed(2)} behind stone, ${open.dv.toFixed(2)} m/s in the open`); });

test('nobody hangs on his belly gun', () => { for (const c of ['stilt', 'crab', 'slab']) { const sim = lone({ x: -10.4, z: 0, yaw: Math.PI / 2 }, c), S = sim.inner, M = S.byId.get('a'); let worst = 0, run = 0;
  for (let i = 0; i < 12 * 60; i++) { sim.step({ a: input({ crouch: i > 30, move: { x: i < 400 ? .25 : .6, z: .1 } }) }); const v = M.b.linvel(); run = M.contacts === 0 && Math.hypot(v.x, v.y, v.z) < .3 && i > 60 ? run + 1 : 0; worst = Math.max(worst, run); } sim.free(); assert.ok(worst < 75, `${c} hung for ${(worst / 60).toFixed(1)} s`); } });

test('no crate starts inside a stone', () => { for (let seed = 1; seed <= 120; seed++) { const sim = createSim({ seed, machines: [{ id: 'a', team: 0, driver: 'player', ...DEFAULT_BUILDS.crab }] }); for (const l of sim.state.loose) if (l.shape === 'crate') { const s = Math.sign(l.p.x); assert.ok(!(Math.abs(l.p.x - 22 * s) < 1.9 && Math.abs(l.p.z + 13 * s) < 1.4), `seed ${seed}: ${l.p.x.toFixed(1)} ${l.p.z.toFixed(1)}`); } sim.free(); } });

test('an early shot does not spoil the first lesson, and an early end does not leave the player alone', () => { for (const slot of ['belly', 'roof']) { const sim = createSim(firstFight(1)), log = []; while (sim.time < 12) { const i = Math.round(sim.time * 60); sim.step({ you: input({ [slot]: T(i % 18 < 5) }) }); for (const e of sim.events) log.push(e); }
  const down = log.find(e => e.type === 'down' && e.id === 'foe1'), shot = log.find(e => e.type === 'shot' && e.id === 'foe1'), wreck = log.find(e => e.type === 'wreck' && e.id === 'foe1'), join = log.filter(e => e.type === 'return' && e.id !== 'foe1' && e.t > 1); sim.free();
  assert.ok(shot && down && wreck, slot); assert.ok(shot.t < down.t && down.t < wreck.t && wreck.t < 6, `${shot.t} ${down.t} ${wreck.t}`); assert.equal(wreck.by, 'you'); assert.ok(wreck.gun && wreck.part, 'the wreck names gun and part'); assert.ok(join.length >= 4 && join[0].t < wreck.t + 3.2); } });

test('friends are as good as the weakest foe, and one step better after a lost fight', () => { assert.equal(mateLevel(['green', 'regular', 'ace']), 'green'); assert.equal(mateLevel(['regular', 'ace', 'ace']), 'regular'); assert.equal(mateLevel(['green', 'green', 'green'], 1), 'regular'); assert.equal(mateLevel(['ace', 'ace', 'ace'], 3), 'ace');
  const f = normalFight({ seed: 1, build: DEFAULT_BUILDS.crab, foes: ['regular', 'regular', 'green'].map((driver, i) => ({ id: 'f' + i, driver, ...DEFAULT_BUILDS.crab })) }); assert.deepEqual(f.machines.filter(m => m.id.startsWith('mate')).map(m => m.driver), ['green', 'green']); });

test('every trick has its drawing', () => { assert.deepEqual(Object.keys(GLYPHS), TRICK_NAMES); assert.ok(equip); });

test('with two legs gone he crawls: he is never held by his own nose on the floor', () => {
  for (const c of ['crab', 'slab']) for (const pair of [[2, 3], [0, 1], [1, 3]]) for (const way of [0, 1, 2]) { const sim = lone({ x: -16, z: 0, yaw: 0 }, c), M = sim.inner.byId.get('a'); for (let i = 0; i < 90; i++) sim.step({ a: input({}) });
    for (const l of pair) M.leg[l] = sim.inner.bend.stump / (M.c.strength * M.b.mass() * 9.81 / 4);
    let from = { ...M.b.translation() }, t0 = sim.time, longest = 0; for (let i = 0; i < 20 * 60; i++) { const a = way * Math.PI / 2 + Math.floor(i / 300) * 2; sim.step({ a: input({ move: { x: Math.cos(a), z: Math.sin(a) } }) }); assert.ok(!sim.events.some(e => e.type === 'rescued'), `${c} without ${pair}`);
      const p = M.b.translation(); if (sim.state.machines[0].down || Math.hypot(p.x - from.x, p.z - from.z) > .5) { from = { ...p }; t0 = sim.time; } longest = Math.max(longest, sim.time - t0); }
    sim.free(); assert.ok(longest < 5.5, `${c} without ${pair}: ${longest.toFixed(1)} s on one spot`); } });

test('the camera keeps the target in the picture, at the walls as well as in the middle', async () => {
  const { readFile } = await import('node:fs/promises'), at = p => new URL('../' + p, import.meta.url), THREE = await import(at('vendor/three/three.module.min.js'));
  const src = (await readFile(at('src/game/camera.js'), 'utf8')).replace("from 'three'", `from '${at('vendor/three/three.module.min.js')}'`), { createCamera } = await import('data:text/javascript,' + encodeURIComponent(src));
  for (const [w, h] of [[390, 844], [360, 640], [844, 390]]) { let n = 0, seen = 0; for (const [x, z] of [[-26, -9], [-26, 0], [-26, 9], [-27, 15], [0, -15], [-10, 0], [26, 9]]) for (let a = 0; a < 6.28; a += .4) for (const d of [8, 17, 30, 45]) {
    const f = { x: x + Math.sin(a) * d, y: 0, z: z + Math.cos(a) * d }; if (Math.abs(f.x) > 28 || Math.abs(f.z) > 18) continue;
    const c = new THREE.PerspectiveCamera(55, w / h, .3, 420), cam = createCamera(c); cam.shape(w, h); cam.start({ x, y: 0, z }, a); for (let i = 0; i < 180; i++) cam.follow(1 / 60, { x, y: 0, z }, f, {});
    c.updateMatrixWorld(); const p = new THREE.Vector3(f.x, 2.4, f.z).project(c), top = (1 - p.y) / 2 * h; n++; if (p.z < 1 && Math.abs(p.x) < 1 && top > 56 && top < h * .8) seen++; }
    assert.ok(n > 60 && seen / n >= .97, `${w}x${h}: ${seen} of ${n}`); } });
