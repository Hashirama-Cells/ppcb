// Every one of the 19 techniques can be done, with the player's own buttons wherever that is possible,
// and a near miss does not count. Then: the counters of four of them.
import test from 'node:test'; import assert from 'node:assert/strict';
import { equip, TRICK_NAMES } from '../src/sim/sim.js';
import { alone, act, upOf, V, mul, norm, T, input, DT, FULL, GUNS, createSim, DEFAULT_BUILDS } from './helpers.mjs';

const foeAt = (z, o = {}) => ({ id: 'b', team: 1, driver: 'player', chassis: 'crab', roof: 'breaker', belly: 'needle', gadget: null, at: { x: 0, z, yaw: Math.PI }, ...o });
const tap = (I, slot, on, o) => { I[slot] = T(on, o); };
const has = (A, name, id) => A.log.some(e => e.type === 'trick' && e.name === name && (!id || e.id === id));
/** press at step a, let go at step b */
const press = (I, slot, i, a, b, o) => { if (i === a) tap(I, slot, true, o); if (i === b) tap(I, slot, false, o); };
/** drop the fresh mercy and the shared noise of a second machine */
const duel = (mine, his, dist = 13, more = {}) => { const A = alone(mine.chassis ?? 'crab', { roof: null, belly: null, ...mine, others: [foeAt(dist, his)], ...more }); A.inputs.b = input(); A.B = A.S.ms[1]; A.run(1.3); return A; };

test('BACK FOOT', () => { const go = (gap, crouch = false) => { const A = duel({ roof: 'breaker' }, {}), { a, b } = A.inputs; b.crouch = crouch;
    // he fires his full roof breaker at me; mine arrives `gap` steps later
    A.run(4, i => { press(b, 'roof', i, 10, 50); press(a, 'roof', i, 9 + gap, 49 + gap, { rung: 'top' }); }); const r = { trick: has(A, 'BACK FOOT', 'a'), down: A.log.some(e => e.type === 'down' && e.id === 'b') }; A.sim.free(); return r; };
  assert.deepEqual(go(14), { trick: true, down: true }); assert.equal(go(75).trick, false); assert.deepEqual(go(14, true), { trick: false, down: false }, 'counter: he crouches'); });

test('KICK HOP', () => { const go = belly => { const A = alone('crab', { roof: null, belly }), I = A.inputs.a; A.run(1); I.crouch = true; if (belly) tap(I, 'belly', true, { rung: 'feet' }); A.run(.8); I.crouch = false; A.run(3, i => { if (i === 12) tap(I, 'belly', false, { rung: 'feet' }); }); const r = has(A, 'KICK HOP'); A.sim.free(); return r; };
  assert.ok(go('breaker')); assert.ok(!go(null), 'legs alone are no KICK HOP'); });

test('CATCH', () => { const go = fire => { const A = alone('crab', { roof: 'breaker', belly: null }), { M } = A, I = A.inputs.a; A.run(1.3); let pressed = false, worst = 1;
    // two breakers and a bit hit him together: more than he can stand. He presses ROOF once when the button pulses
    A.S.probe = null; A.sim.shove('a', V(0, 0, -80e3)); A.run(3, () => { const m = A.sim.state.machines[0]; worst = Math.min(worst, upOf(M)); if (fire && !pressed && m.moment === 'catch') { pressed = true; tap(I, 'roof', true); } else if (pressed) tap(I, 'roof', false); }); const r = { trick: has(A, 'CATCH'), up: worst > .5 }; A.sim.free(); return r; };
  assert.deepEqual(go(true), { trick: true, up: true }); assert.deepEqual(go(false), { trick: false, up: false }); });

test('FLOOR KICK', () => { const go = fire => { const A = alone('crab', { roof: 'breaker', belly: null }), { M, S } = A, I = A.inputs.a; A.run(1.3); M.b.setTranslation(V(0, M.c.half.x + .3, 0), true); M.b.setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }, true); let up = null;
    A.run(5, i => { if (fire) press(I, 'roof', i, 24, 26); if (up == null && i > 10 && upOf(M) > .85 && M.contacts > 2) up = i / 60; }); const r = { trick: has(A, 'FLOOR KICK'), up }; A.sim.free(); return r; };
  const yes = go(true), no = go(false); assert.ok(yes.trick && !no.trick); assert.ok(yes.up < no.up - 1, `up after ${yes.up} s with, ${no.up} s without`); });

const held = yaw => input({ face: 'a', yaw });          // a hull held at an angle to the shooter
test('DIAMOND', () => { // his needles come at my front plate: slanted by the 31 deg the hull takes when you walk across his line, and square
  const shoot = yaw => { const A = duel({ roof: 'needle' }, { roof: null, belly: null }); A.inputs.b = held(yaw); A.run(1.5); A.log.length = 0; tap(A.inputs.a, 'roof', true); A.run(4); const r = has(A, 'DIAMOND', 'b'), inn = A.log.filter(e => e.type === 'hit' && e.result === 'in').length; A.sim.free(); return { r, inn }; };
  assert.deepEqual(shoot(31 * Math.PI / 180), { r: true, inn: 0 }); const square = shoot(0); assert.ok(!square.r && square.inn > 0); });
test('DIAMOND comes by itself when the player walks slantwise', () => { const A = duel({ roof: null, belly: null }, { driver: 'player', roof: 'needle', belly: null }, 13); A.inputs.a.move = { x: .7, z: .7 }; A.inputs.b.roof = T(true); let best = 0; A.run(.9, () => { const q = A.M.b.rotation(), f = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)), d = A.B.b.translation(), p = A.M.b.translation(); best = Math.max(best, Math.abs(f - Math.atan2(d.x - p.x, d.z - p.z)) * 57.3); }); assert.ok(best > 22 && best < 40, 'hull turned ' + best); A.sim.free(); });

test('CAROM', () => { // a needle meets a slab's front at a flat angle and flies on into the flank of the crab beside it
  const A = alone('crab', { roof: 'needle', belly: null, at: { x: -9, z: -1.5, yaw: Math.PI / 2 }, others: [foeAt(0, { chassis: 'slab', roof: null, belly: null, at: { x: 0, z: 0, yaw: Math.PI * 7 / 6 } }), foeAt(0, { id: 'c', roof: null, belly: null, at: { x: 5, z: -5, yaw: Math.PI * 7 / 6 } })] });
  const turnTo = (M, want) => { const p = M.b.translation(), q = A.M.b.translation(); return want - Math.atan2(q.x - p.x, q.z - p.z); };
  A.run(1.5, () => { A.inputs.b = held(turnTo(A.S.ms[1], Math.PI * 7 / 6)); A.inputs.c = held(turnTo(A.S.ms[2], Math.PI * 7 / 6)); }); let found = null;
  for (let s = -.4; s <= .4 && found == null; s += .01) { const v = A.sim.preview('a', 0, { target: 'b', swing: s }); if (v.verdict === 'glance' && v.next === 'c') found = s; }
  assert.ok(found != null, 'the preview found no way'); tap(A.inputs.a, 'roof', true, { target: 'b', swing: found }); A.run(.2); assert.ok(has(A, 'CAROM', 'a')); A.sim.free();
  const miss = duel({ roof: 'needle' }, {}); tap(miss.inputs.a, 'roof', true); miss.run(2); assert.ok(!has(miss, 'CAROM')); miss.sim.free(); });

test('SKIPPER', () => { const go = rung => { const A = duel({ roof: 'needle' }, { roof: null, belly: null }, 14); A.inputs.b = held(Math.PI / 2); A.run(1.5); tap(A.inputs.a, 'roof', true, { rung }); A.run(2); const r = has(A, 'SKIPPER', 'a'); A.sim.free(); return r; };
  assert.ok(go('deck'), 'off the deck into his flank'); assert.ok(!go('body')); });

test('THE BEND', () => { // along the steel in the corner, a quarter turn, into a foe who cannot be seen from the gun
  const go = swing => { const sim = createSim({ seed: 1, crates: 0, machines: [{ id: 'a', team: 0, driver: 'player', chassis: 'crab', roof: 'needle', belly: null, gadget: null, at: { x: 28.4, z: 2, yaw: Math.PI } }, { id: 'b', team: 1, driver: 'player', chassis: 'crab', roof: null, belly: null, gadget: null, at: { x: 8, z: -17.9, yaw: Math.PI / 2 } }] }); const I = { a: input(), b: input() }, tr = []; for (let i = 0; i < 90; i++) sim.step(I);
    let found = null; for (let s = -1.1; s <= .9 && !found; s += .01) { const v = sim.preview('a', 0, { target: 'b', swing: s, rung: 'body' }); if (v.target === 'b' && v.on.filter(x => x === 'steel').length >= 4) found = s; } if (swing === 'found') { assert.ok(found != null, 'the preview shows no way round'); I.a.roof = T(true, { target: 'b', swing: found }); } else I.a.roof = T(true, { target: 'b' });
    for (let i = 0; i < 60; i++) { sim.step(I); tr.push(...sim.events); } sim.free(); return tr; };
  const yes = go('found'); assert.ok(yes.some(e => e.type === 'trick' && e.name === 'THE BEND')); assert.ok(!go(0).some(e => e.type === 'trick' && e.name === 'THE BEND')); });

test('TOP-HEAVY', () => { const go = (strip, crouch = false) => { const A = duel({ roof: null }, {}), { S, B } = A; if (strip) { for (const f of ['front', 'left', 'right']) { act.losePlate(S, B, f, 2.5, 'a'); B.brokenBy[f] = 'a'; } A.run(1); } A.inputs.b.crouch = crouch; A.run(4, i => press(A.inputs.b, 'roof', i, 5, 45)); const r = { trick: has(A, 'TOP-HEAVY', 'a'), down: A.log.some(e => e.type === 'down') }; A.sim.free(); return r; };
  assert.deepEqual(go(true), { trick: true, down: true }); assert.deepEqual(go(false), { trick: false, down: false }); assert.deepEqual(go(true, true), { trick: false, down: false }, 'counter: he crouches'); });

test('ONE-TWO', () => { const go = (gap, crouch = false) => { const A = alone('crab', { roof: 'breaker', belly: null, at: { x: -1.5, z: 0, yaw: 0 }, others: [{ id: 'c', team: 0, driver: 'player', chassis: 'crab', roof: 'breaker', belly: null, gadget: null, at: { x: 1.8, z: 0, yaw: 0 } }, foeAt(12, { roof: null, belly: null })] }); A.inputs.c = input(); A.inputs.b = input(); A.run(1.3); const B = A.S.ms[2]; act.losePlate(A.S, B, 'front', 2.5); A.run(1); A.inputs.b.crouch = crouch; A.run(.6);
    A.run(4, i => { press(A.inputs.c, 'roof', i, 5, 45, { rung: 'top' }); press(A.inputs.a, 'roof', i, 5 + gap, 45 + gap, { rung: 'top' }); }); const r = { trick: has(A, 'ONE-TWO', 'a') || has(A, 'ONE-TWO', 'c'), down: A.log.some(e => e.type === 'down') }; A.sim.free(); return r; };
  assert.deepEqual(go(0), { trick: true, down: true }); assert.equal(go(60).trick, false); assert.deepEqual(go(0, true), { trick: false, down: false }, 'counter: he crouches'); });

test('COLD BATH', () => { const go = arena => { const A = alone('crab', { arena }); A.run(1); A.M.T = 104; A.inputs.a.crouch = true; A.run(6); const r = has(A, 'COLD BATH'); A.sim.free(); return r; }; assert.ok(go('pool')); assert.ok(!go('flat')); });

test('DEPTH CHARGE', () => { const go = (arena, crouch) => { const A = duel({ roof: 'mortar' }, { roof: null, belly: null }, 12, { arena }); A.inputs.b.crouch = crouch; A.run(1); A.run(2, i => press(A.inputs.a, 'roof', i, 1, 4, { rung: 'deck', target: 'b' })); let r = has(A, 'DEPTH CHARGE', 'a'); if (arena === 'pool' && crouch && !r) A.run(4, i => press(A.inputs.a, 'roof', i, 30, 33, { rung: 'legs', target: 'b' })), r = has(A, 'DEPTH CHARGE', 'a'); A.sim.free(); return r; };
  assert.ok(go('pool', true)); assert.ok(!go('flat', true)); assert.ok(!go('pool', false), 'counter: he stands, out of the water'); });

test('CLAY PIGEON', () => { const go = jump => { const A = duel({ roof: 'breaker' }, { chassis: 'stilt', roof: null, belly: null }, 11); let r = false; tap(A.inputs.a, 'roof', true, { rung: 'top' }); A.run(.8); if (jump) A.inputs.b.crouch = true; A.run(.6); A.inputs.b.crouch = false; A.run(3, i => { if (i === (jump ? 20 : 20)) tap(A.inputs.a, 'roof', false, { rung: 'top' }); }); r = { trick: has(A, 'CLAY PIGEON', 'a') }; A.sim.free(); return r.trick; };
  assert.ok(go(true)); assert.ok(!go(false)); });

test('BOLT LEAP', () => { const go = bolts => { const A = alone('crab', { roof: null, belly: 'breaker', gadget: 'bolts' }), I = A.inputs.a; A.run(1); if (bolts) I.gadget = true; A.run(.5); I.crouch = true; tap(I, 'belly', true, { rung: 'feet' }); A.run(.8); I.crouch = false; A.run(3, i => { if (i === 12) tap(I, 'belly', false, { rung: 'feet' }); }); const r = { leap: has(A, 'BOLT LEAP'), hop: has(A, 'KICK HOP') }; A.sim.free(); return r; };
  assert.deepEqual(go(true), { leap: true, hop: false }); assert.deepEqual(go(false), { leap: false, hop: true }); });

test('counter of KICK HOP: he can be hit in the air', () => { const A = duel({ roof: 'needle' }, { roof: null, belly: 'breaker' }, 12), { a, b } = A.inputs; b.crouch = true; tap(b, 'belly', true, { rung: 'feet' }); A.run(.8); b.crouch = false; let hit = 0; tap(a, 'roof', false);
  A.run(3, i => { if (i === 12) tap(b, 'belly', false, { rung: 'feet' }); if (i === 25) tap(a, 'roof', true, { target: 'b' }); }); for (const e of A.log) if (e.type === 'hit' && e.target === 'b') hit++; assert.ok(has(A, 'KICK HOP', 'b')); assert.ok(hit > 0); A.sim.free(); });

test('GEYSER', () => { const go = (arena, shell = true) => { const A = alone('crab', { roof: null, belly: 'mortar', arena }), I = A.inputs.a; A.run(1.2); let top = 0; const y0 = A.M.b.translation().y;
    A.run(3.5, i => { I.crouch = i < 36; I.belly = T(shell && i > 36 && i < 42, { rung: 'feet' }); top = Math.max(top, A.M.b.translation().y - y0); }); const r = { trick: has(A, 'GEYSER', 'a'), top }; A.sim.free(); return r; };
  const wet = go('pool'), dry = go('flat'), legs = go('pool', false); assert.ok(wet.trick && !dry.trick && !legs.trick); assert.ok(wet.top > dry.top + 1 && wet.top > legs.top + 2, `${wet.top} m in water, ${dry.top} m on the floor, ${legs.top} m by legs alone`); });

/** ten seconds of walking to and fro on what legs he has left */
const stroll = (lost, crouch) => { const A = duel({ roof: null }, {}, 13); for (const l of lost) act.loseLeg(A.S, A.B, l, 'a'); A.inputs.b.crouch = crouch; A.run(20, i => { const a = Math.floor(i / 180) * 1.9; A.inputs.b.move = { x: Math.sin(a), z: Math.cos(a) }; }); const r = { trick: has(A, 'HAMSTRING', 'a'), down: A.log.some(e => e.type === 'down' && e.id === 'b') }; A.sim.free(); return r; };
test('HAMSTRING', () => { assert.deepEqual(stroll([2, 3], false), { trick: true, down: true }); assert.deepEqual(stroll([2], false), { trick: false, down: false }); assert.deepEqual(stroll([2, 3], true), { trick: false, down: false }, 'counter: he crouches and walks'); });

test('POT PRESS', () => { // he walks on two legs and falls; my shells come while he lies and gets up
  const go = (shells, crouch = false) => { const A = duel({ roof: 'mortar', belly: 'mortar' }, {}, 10), { a, b } = A.inputs; for (const l of [2, 3]) act.loseLeg(A.S, A.B, l, 'a'); b.crouch = crouch; let n = 0, held = [0, 0];
    A.run(24, i => { const w = Math.floor(i / 180) * 1.9; b.move = { x: Math.sin(w), z: Math.cos(w) }; ['roof', 'belly'].forEach((k, s) => { if (held[s]) { held[s] = 0; n++; a[k] = T(false, { target: 'b', rung: 'legs' }); } else if (A.B.fell && n + held[1 - s] < shells && A.M.guns[s].cd <= 0) { held[s] = 1; a[k] = T(true, { target: 'b', rung: 'legs' }); } }); }); const r = has(A, 'POT PRESS', 'a'); A.sim.free(); return r; };
  assert.ok(go(12)); assert.ok(!go(1), 'one shell is no press'); assert.ok(!go(12, true), 'counter: who stays low does not go down'); });

test('LOW GUARD', () => { const go = (crouch, hits) => { const A = duel({ roof: 'breaker' }, { roof: null, belly: null }); A.inputs.b.crouch = crouch; A.run(2); let n = 0; A.run(8, i => { const g = A.M.guns[0]; A.inputs.a.roof = T(n < hits && g.charge < 1, { target: 'b', rung: 'top' }); if (g.charge >= 1) n++; }); const r = has(A, 'LOW GUARD', 'b'); A.sim.free(); return r; };
  assert.ok(go(true, 2)); assert.ok(!go(true, 1)); assert.ok(!go(false, 2)); });
test('counter of LOW GUARD: from behind the same crouch does not help', () => { const inside = side => { const A = duel({ roof: 'breaker' }, { roof: null, belly: null }); A.inputs.b.crouch = true; A.inputs.b.yaw = side; A.inputs.b.face = 'a'; A.run(4); A.run(1.5, i => { A.inputs.a.roof = T(i < 45, { target: 'b' }); }); const h = A.log.find(e => e.type === 'hit' && e.target === 'b'); A.sim.free(); return h.inside; }; assert.ok(inside(Math.PI) > 0); });

test('RECOIL RUN', () => { const go = (way, fire) => { const A = duel({ chassis: 'crab', roof: 'breaker', belly: 'breaker' }, { roof: null, belly: null }, 10, {}), I = A.inputs.a; let best = 0; I.face = 'b';
    A.run(3, i => { I.move = { x: 0, z: way }; I.roof = T(fire && i < 75, { target: 'b' }); I.belly = T(fire && i < 75, { target: 'b' }); const v = A.M.b.linvel(); best = Math.max(best, Math.hypot(v.x, v.z)); }); const r = { trick: has(A, 'RECOIL RUN', 'a'), best }; A.sim.free(); return r; };
  const run = go(-1, true), legs = go(-1, false), into = go(1, true); assert.ok(run.trick && !legs.trick && !into.trick); assert.ok(run.best > legs.best * 1.2, `${run.best} m/s with the kick, ${legs.best} by legs`); });

test('a rival who learned a trick has the parts for it, and shows it', () => {
  for (const t of TRICK_NAMES) { const b = equip({ chassis: 'slab', roof: 'spray', belly: 'spray', gadget: 'gyro' }, t); assert.ok(b.roof in GUNS && b.belly in GUNS && b.chassis === 'slab', t); }
  assert.equal(equip({ roof: 'spray', belly: 'spray' }, 'GEYSER').belly, 'mortar'); assert.equal(equip({ roof: 'needle', belly: 'breaker' }, 'CLAY PIGEON').roof, 'needle', 'he keeps what will do');
  const sim = createSim({ seed: 3, machines: [{ id: 'you', team: 0, driver: 'player', ...DEFAULT_BUILDS.crab }, { id: 'p', team: 1, driver: 'green', ...equip(DEFAULT_BUILDS.stilt, 'KICK HOP'), book: { 'KICK HOP': .3 }, eager: 'KICK HOP' }] }); let at = null; while (sim.time < 40 && at == null) { sim.step({ you: input() }); for (const e of sim.events) if (e.type === 'try' && e.id === 'p') at = e; } sim.free(); assert.equal(at?.name, 'KICK HOP'); });
