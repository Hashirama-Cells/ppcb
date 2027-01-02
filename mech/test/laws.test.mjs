// Laws: bite, momentum, heat.
import test from 'node:test'; import assert from 'node:assert/strict';
import { alone, act, V, G, DT, GUNS, FULL, input, add, rot } from './helpers.mjs';
import { strike, bite } from '../src/sim/laws.js';
import { CHASSIS } from '../src/sim/parts.js';
import { sub, len } from '../src/sim/vec.js';

const near = (a, b, share, what) => assert.ok(Math.abs(a - b) <= Math.abs(b) * share, `${what}: ${a} is not within ${share * 100} % of ${b}`);

test('bite table: what each gun does to each face', () => {
  const widest = (g, T) => { let a = 0; for (; a < 90; a += .25) { const r = a * Math.PI / 180, w = GUNS[g]; if (strike(w.m, w.bore, V(Math.sin(r) * w.v, 0, -Math.cos(r) * w.v), V(0, 0, 1), T).result !== 'in') break; } return a; };
  const square = (g, T) => strike(GUNS[g].m, GUNS[g].bore, V(0, 0, -GUNS[g].v), V(0, 0, 1), T).inside / 1e3, P = CHASSIS;
  for (const [g, T, kJ, deg] of [['needle', P.crab.plate.front, 61, 27], ['needle', P.crab.plate.side, 209, 55], ['needle', P.crab.plate.rear, 281, 71], ['needle', P.slab.plate.side, 177, 49],
    ['breaker', P.crab.plate.side, 440, 26], ['breaker', P.crab.plate.rear, 1742, 59], ['breaker', P.slab.plate.rear, 1454, 52], ['breaker', P.stilt.plate.front, 440, 26]]) { near(square(g, T), kJ, .02, `${g} on ${T} mm, kJ`); assert.ok(Math.abs(widest(g, T) - deg) <= 1, `${g} on ${T} mm goes in to ${widest(g, T)}, not ${deg}`); }
  for (const [g, T] of [['needle', P.slab.plate.front], ['breaker', P.crab.plate.front], ['breaker', P.slab.plate.front], ['spray', P.crab.plate.rear + 10], ['spray', P.stilt.plate.front]]) assert.equal(widest(g, T), 0);
  assert.ok(widest('spray', P.stilt.plate.side) > 0 && widest('spray', P.stilt.plate.rear) > 0);
  const b = GUNS.breaker, n = GUNS.needle; assert.equal(Math.round(bite(b.m, b.bore, b.v)), 35); assert.equal(Math.round(bite(b.m, b.bore, b.v * .7)), 21); assert.equal(Math.round(bite(n.m, n.bore, n.v)), 64);
});

test('a slug never ends with more energy or momentum than it brought', () => {
  for (const g of ['breaker', 'needle', 'spray']) for (const T of [5, 14, 30, 75, 400]) for (let a = 0; a < 90; a += 3) {
    const w = GUNS[g], r = a * Math.PI / 180, v = V(Math.sin(r) * w.v, 0, -Math.cos(r) * w.v), x = strike(w.m, w.bore, v, V(0, 0, 1), T), E = .5 * w.m * w.v ** 2;
    near(x.inside + x.plate + .5 * w.m * len(x.out) ** 2, E, 1e-9, 'energy'); const gone = sub(sub(v, x.out), V(x.J.x / w.m, x.J.y / w.m, x.J.z / w.m)); assert.ok(len(gone) < 1e-9, 'momentum');
  }
});

test('momentum is conserved when a gun fires, in free air', () => {
  for (const chassis of ['stilt', 'crab', 'slab']) for (const gun of ['breaker', 'needle', 'spray', 'mortar']) for (const slot of [0, 1]) {
    const A = alone(chassis, { roof: gun, belly: gun }), { S, M, run } = A; M.b.setTranslation(V(0, 60, 0), true); M.b.setLinvel(V(3, 1, -2), true); run(.1);
    const m = M.b.mass(), v0 = M.b.linvel(), g = GUNS[gun]; let slug;
    run(DT, null, (i, what) => { if (what === 'shoot') slug = act.fire(S, M, slot, V(.6, -.3, .74), 1); });
    // the machine, plus the slug as it left the gun, minus what gravity did in this one step
    const v1 = M.b.linvel(), after = V(m * v1.x + g.m * slug.v.x, m * (v1.y + G * DT) + g.m * (slug.v.y + G * DT), m * v1.z + g.m * slug.v.z);
    // the slug was at rest in the machine, moving with the gun: bring its share too
    const before = V((m + g.m) * v0.x, (m + g.m) * v0.y, (m + g.m) * v0.z);
    assert.ok(len(sub(after, before)) < .01 * g.m * g.v, `${chassis} ${gun}: ${len(sub(after, before)).toFixed(1)} of ${(g.m * g.v).toFixed(0)} kg m/s missing`);
    A.sim.free();
  }
});

test('momentum is conserved when a slug lands on a machine in free air', () => {
  for (const [gun, sz] of [['breaker', 1], ['needle', 1], ['breaker', -1]]) {
    const A = alone('crab'), { S, M, run } = A; M.b.setTranslation(V(0, 60, 0), true); M.b.setLinvel(V(0, 0, 0), true); run(DT);
    const g = GUNS[gun], v = V(0, 0, -g.v * sz), p = M.b.translation(), u0 = M.b.linvel(); S.slugs.push({ id: 999, gun, owner: 'x', team: 1, slot: 0, p: V(p.x, p.y, p.z + 2 * sz), v: { ...v }, life: 3, free: true, touched: [] });
    run(DT); const hit = A.log.find(e => e.type === 'hit'), u = M.b.linvel(); assert.ok(hit);
    near(M.b.mass() * (u.z - u0.z), g.m * v.z, .01, gun + ' ' + hit.result); A.sim.free();
  }
});

test('heat: lock and return times', () => {
  const lock = (roof, belly, wet = 0) => { const A = alone('crab', { roof, belly }), { S, M, sim } = A; let t = null; A.run(1);
    // the same cadence as the table: both guns the moment they are loaded, no charging, firing up so that nothing is hit
    const g = [GUNS[roof], GUNS[belly]], next = [0, 0]; M.b.setBodyType(1, true);
    if (wet) S.arena = { ...S.arena, water: { y: 1e3, x: 200, z: 200 } };
    for (let i = 0; i < 180 * 60 && t == null; i++) { S.probe = what => { if (what === 'shoot') g.forEach((w, k) => { if (w && i / 60 >= next[k]) { act.fire(S, M, k, V(0, 1, 0), 1); next[k] += w.reload; } }); }; sim.step(A.inputs); S.slugs.length = 0; if (M.locked) t = i / 60; }
    const at = t; S.probe = null; if (at != null) M.T = 110; let back = null; if (at != null) for (let i = 0; i < 3600 && back == null; i++) { sim.step(A.inputs); if (!M.locked) back = i / 60; }
    const T = M.T; sim.free(); return { at, back, T }; };
  const a = lock('breaker', 'needle'); assert.ok(Math.abs(a.at - 13) <= .9, 'breaker and needle lock after ' + a.at); near(a.back, 12.7, .05, 'dry return');
  const n = lock('needle', null); assert.equal(n.at, null); assert.ok(Math.abs(n.T - 62) < 3, 'needle alone settles at ' + n.T);
  // the law on paper: shots as a steady stream, C dT/dt = P (1 + .0039 (T - 25)) - 10 kW/K (T - 25). Solved here on its own, not with the game's code
  const paper = (...guns) => { const P = guns.reduce((x, k) => x + GUNS[k].m * GUNS[k].v ** 2 / 2 / GUNS[k].reload, 0), k = 1e4 - .0039 * P, end = P / k; return end > 85 ? -2e5 / k * Math.log(1 - 85 / end) : null; };
  const s = lock('needle', 'spray'); console.log(`   needle and spray lock at ${s.at.toFixed(1)} s, on paper ${paper('needle', 'spray').toFixed(1)} s`); near(s.at, paper('needle', 'spray'), .05, 'needle and spray against the law');
  assert.equal(paper('needle'), null); assert.equal(lock('spray', null).at, null); assert.equal(paper('spray'), null);
});

test('water: lift, wet share, and a crouching machine is lighter', () => {
  for (const c of ['stilt', 'crab', 'slab']) { const A = alone(c, { arena: 'pool' }); A.run(1); const stand = A.M.wet; A.inputs.a.crouch = true; A.run(1.5); const load = A.M.load / (A.M.m * G);
    assert.ok(stand < .05, `${c} stands dry, ${stand}`); assert.ok(A.M.wet >= .36 && A.M.wet <= .49, `${c} crouched wet ${A.M.wet}`); assert.ok(load > .69 && load < .81, `${c} load ${load}`); A.sim.free(); }
});

test('blast on steel: every hull gets the same into its core, each face that sees the burst gets its share, a shin near it breaks', () => {
  const at = (chassis, p, n = 1) => { const A = alone('crab', { others: [{ id: 'b', team: 1, driver: 'player', chassis, roof: null, belly: null, gadget: null, at: { x: 0, z: 12, yaw: 0 } }] }); A.inputs.b = input(); A.run(1.5);
    const { S } = A, B = S.ms[1], by = { owner: 'a', team: 0, gun: 'mortar' }; for (let i = 0; i < n; i++) { const d = p(V(0, 0, 0), B.c); act.blast(S, add(B.b.translation(), rot(B.b.rotation(), d)), 5, by); } const on = S.events.filter(e => e.type === 'blast').at(-1).on; const r = { on, legs: [...B.leg], v: B.b.linvel() }; A.sim.free(); return r; };
  const under = ['stilt', 'crab', 'slab'].map(c => at(c, (o, k) => V(o.x, o.y - k.half.y - 1.2, o.z)).on.find(h => h.part === 'belly').inside);
  assert.ok(under[0] > 1e4); for (const e of under) near(e, under[0], .02, 'belly joules');
  const side = at('slab', (o, k) => V(o.x + k.half.x + 1, o.y - k.half.y - 1, o.z)).on.map(h => h.part); assert.ok(side.includes('left') && side.includes('belly') && !side.includes('right') && !side.includes('roof'), side.join());
  const flat = at('slab', (o, k) => V(o.x + k.half.x + 1, o.y, o.z)).on.filter(h => !h.part.startsWith('leg')); assert.deepEqual(flat.map(h => h.part), ['left']); assert.equal(flat[0].inside, 0);
  const foot = n => at('stilt', (o, k) => V(o.x + k.foot[0] + .3, o.y - k.half.y - .8, o.z + k.foot[1]), n).legs.filter(l => l < 1).length; assert.equal(foot(1), 0); assert.ok(foot(8) >= 1);
});
