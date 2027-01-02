/*
 * THE SIMULATION. No drawing, no DOM, no clock, no Math.random. Runs in Node and in the page.
 *
 *   import { createSim, initPhysics } from './sim/sim.js';
 *   await initPhysics();
 *   const sim = createSim({ seed, arena: 'lido', limit: { time: 180, wrecks: 12 }, bends,       // bends: tests only
 *     machines: [{ id, team: 0|1, chassis, roof, belly, gadget,          // guns and gadget may be null
 *       driver: 'player'|'green'|'regular'|'ace', book: {trick: skill}, counters: [trick], eager: the trick he learned last and wants to show the player, script: null|'firstFoe',
 *       at: {x, z, yaw}|undefined, joinAt: seconds|undefined }] });      // own start place, later entry (first fight)
 *   sim.step(inputs)      exactly 1/60 s. inputs: { [id]: Input }, only for driver 'player'. Freeze or slow time by calling it less often
 *   sim.time, sim.over    over = null or { winner: 0|1|-1, wrecks: [n, n] }
 *   sim.state             { machines, loose, slugs, wrecks, sudden }. The same objects are reused every step: copy what you keep
 *   sim.events            array for this step, a new one every step
 *   sim.preview(id, slot, aim)   slot 0 roof, 1 belly. aim = { target, rung, swing, full }. Changes nothing.
 *                         -> { path: [{x,y,z}], verdict: 'in'|'glance'|'stop'|'none', target: id|null, part, kick: {x,y,z}, bounces, p }
 *   sim.save()  createSim.load(bytes)    for the replay. sim.hash() for tests. sim.free() when done (the engine's memory is not garbage collected)
 *   sim.report()          { hurt, used, tricks } for learn() in tricks.js
 *   sim.shove(id, J, at)  push a machine by hand: garage TRY IT and tests only
 *
 *   Input   = { move: {x, z} world directions, length 0..1, crouch: bool, gadget: bool (acts when it turns true),
 *               roof: Trigger, belly: Trigger, face: id|undefined machine the hull turns to, build: {chassis, roof, belly, gadget}|undefined for the next return }
 *   Trigger = { held: bool, cancel: bool, target: id|null, rung: 'top'|'body'|'legs'|'deck'|'feet', swing: rad, positive swings towards the shooter's left }
 *     Breaker: held charges, letting go fires: under 0.6 s a 70 % tap, else full. Needle and spray fire while held. Mortar fires on letting go.
 *     Two moments change what the ROOF BREAKER does, for everyone: while the machine is DOWN pressing it fires full into the ground (FLOOR KICK);
 *     while it tips over past 10 deg, pressing it or letting go fires full the way it falls (CATCH). state.machines[i].moment says which: 'floor', 'catch' or null.
 *     crouch going from true to false springs the legs, and so does a short tap.
 *
 *   state.machines[i] = { id, team, chassis, driver, alive, fresh, p, q, v, up, crouch, down, airborne, T, locked, wet, charge: [0..1, 0..1], reload: [0..1 (1 = ready), ..],
 *     guns: [name|null, name|null], plates: {front, left, right, rear: 1 whole .. 0 gone}, legs: [{foot: {x,y,z}, load N, ok}], radiator, core: 0..1, gadget, gadgetLeft,
 *     target, weakUntil (sim time), moment, back: seconds until return or 0, grab: 0..1 }     p, q belong to the hull box centre. A wreck keeps its place until `burst`.
 *     left is the machine's own left, +x of the hull when it looks along +z.
 *   state.loose[i] = { id, shape, from, team, half: {x,y,z}, p, q, hot, gun }     shape: 'crate', 'gun:needle', 'plate:front:crab', 'leg:crab', 'hull0:crab'.., 'core'
 *   state.slugs[i] = { id, gun, p, v }
 *
 *   Events, all with `type` and `t`:
 *     shot {id, slot, gun, full, slug, p, dir, J}   hit {slug, gun, by, target, part, result, p, n, vel, J, inside, plate}
 *     bounce {slug, gun, p, n, vel (after), on: 'steel'|'ground'}   thud {slug, gun, p, n, vel (before), on: 'concrete'|'ground'|'steel'|'loose', looseId}
 *     break {id, part: 'roof'|'belly'|'front'|'left'|'right'|'rear'|'leg0'..'leg3'|'radiator', looseId, by}   blast {p, wet, reach, by, on: [{id, part: 'belly'|'front'..|'leg0'.., inside, plate}] J into every face and shin that felt it, several per machine}
 *     down {id, by, why}   up {id}   lock {id}   unlock {id}   gadget {id, kind}   mount {id, slot, gun}   crane {id, looseId} a needle is let down
 *     clang {p, speed, mass}   trick {id, name, victim, first: false}   wreck {id, by, gun, part, down}   burst {id, p, looseIds}   return {id}   rescued {id, why}
 *     odd {id, why, ledger} something no trick explains   sudden {}   over {winner, wrecks}
 */
import { R, initPhysics } from './physics.js';
import { V, add, sub, mul, dot, len, rot, clamp, heading, wrap, rnd, norm, flat } from './vec.js';
import { DT, G, FRICTION, WATER, HULL_VOLUME, LOCK_T, UNLOCK_T, AIR_T, cooling } from './laws.js';
import { bendsWith } from './bends.js';
import { CHASSIS, GUNS, GADGETS, FACES, CHARGE, TAP, GUN_HALF, plateEdge } from './parts.js';
import { ARENAS, buildArena, cratePlace } from './arena.js';
import { legs } from './legs.js';
import { newMachine, fit, takeOut, addLoose, dropLoose, losePlate, loseLeg, loseGun, burst, mount, mountPoint, hide, up, upY, col, flying } from './machine.js';
import { fire, flySlugs, preview, aimDir, blast, ringFree } from './slugs.js';
import * as T from './tricks.js';
import { think } from './bots.js';

export { initPhysics };
export { TRICKS, TRICK_NAMES, learn, equip } from './tricks.js';
export { CHASSIS, GUNS, GADGETS, DEFAULT_BUILDS } from './parts.js';
export { ARENAS } from './arena.js';

/** s to load. A nervous hand loads single rounds more slowly, but not a belt */
const loadTime = (M, name) => GUNS[name].reload * (name === 'spray' ? 1 : M.reloadMul ?? 1);
export const BACK = 4;                       // s from wreck to return
const SUDDEN = 20, STUCK = 6, REACH = 3.2, CLAMP = .8, CRANE = 6, EARLY = 3;
const NO_TRIGGER = { held: false, cancel: false, target: null, rung: 'body', swing: 0 };
const NO_INPUT = { move: { x: 0, z: 0 }, crouch: false, gadget: false, roof: NO_TRIGGER, belly: NO_TRIGGER };

export function createSim(o) {
  const arena = ARENAS[o.arena ?? 'lido'], S = {
    seed: o.seed ?? 1, rng: ((o.seed ?? 1) * 7919 + 13) | 0, arenaName: arena.name, limit: { time: 180, wrecks: 12, ...o.limit }, bend: bendsWith(o.bends), mu: FRICTION,
    n: 0, t: 0, nextId: 1, on: {}, wrecks: [0, 0], over: null, sudden: false, trickCount: {}, maxLoose: 46, ms: [], loose: [], slugs: [],
  };
  const w = new R.World(V(0, -G, 0)); w.timestep = DT; w.numSolverIterations = 4;
  dress(S, w, arena);
  S.on = buildArena(w, arena);
  for (let i = 0; i < (o.crates ?? arena.crates); i++) { const s = .25 + rnd(S) * .3, p = cratePlace(S); addLoose(S, { shape: 'crate', half: V(s, s, s), kg: 400 * s, p: V(p.x, s + .02, p.z) }); }
  const count = [0, 0];
  for (const m of o.machines) { const M = newMachine(S, m, count[m.team]++); S.ms.push(M); S.byId.set(M.id, M); }
  for (const M of S.ms) if (!M.joinAt) enter(S, M);
  w.step();                                  // colliders are seen by rays only after a step
  return handleOf(S);
}
/** the parts of S that are looked up again instead of being saved */
function dress(S, w, arena) {
  hide(S, 'w', w); hide(S, 'arena', arena); hide(S, 'byBody', new Map()); hide(S, 'byId', new Map()); hide(S, 'events', []); hide(S, 'probe', null);
  hide(S, 'state', { machines: [], loose: [], slugs: [], wrecks: S.wrecks, sudden: false });
}
function handleOf(S) {
  publish(S);
  return {
    get time() { return S.t; }, get over() { return S.over; }, get state() { return S.state; }, get events() { return S.events; },
    step: inputs => step(S, inputs ?? {}),
    preview: (id, slot, aim) => { const M = S.byId.get(id); return preview(S, M, slot, aim); },
    save: () => save(S), hash: () => hash(S), free: () => S.w.free(), report: () => report(S),
    shove: (id, J, at) => { const M = S.byId.get(id), p = M.b.translation(); M.b.applyImpulseAtPoint(J, at ?? V(p.x, p.y + .3, p.z), true); M.led.push({ t: S.t, by: 'foe', J, size: len(J), slot: 0, who: null, up: up(M).y, airborne: flying(M) }); },
    inner: S,                                // tests and tools only
  };
}

// ---------------------------------------------------------------- one step

function step(S, inputs) {
  S.events = []; S.n++; S.t = S.n * DT;
  for (const M of S.ms) if (M.gone && M.dead == null && M.joinAt && S.t >= M.joinAt) enter(S, M);
  for (const M of S.ms) if (!M.gone && M.dead == null) drive(S, M, M.driver === 'player' ? inputs[M.id] ?? NO_INPUT : think(S, M)); else if (inputs[M.id]?.build) M.next = inputs[M.id].build;
  // own shots come before the legs: the pilot computer knows of them, so the feet brace in the same step. Hits from others come after.
  S.probe?.('shoot');                        // tests only
  for (const M of S.ms) if (!M.gone && M.dead == null) { pull(S, M, 0, M.in.roof); pull(S, M, 1, M.in.belly); gadget(S, M); hands(S, M); }
  for (const M of S.ms) if (!M.gone) { M.wet = water(S, M); if (M.dead == null) { legs(M); if (M.contacts > 0) M.stood = S.t; } M.T -= cooling(M.c.cool * 1e3 * (M.radiator ? 1 : S.bend.noRadiator), M.T, len(M.b.linvel()), M.wet); heatLock(S, M); }
  floatLoose(S);
  S.probe?.('hit');
  flySlugs(S);
  S.w.step();
  for (const M of S.ms) { rescue(S, M); T.watch(S, M); life(S, M); }
  landings(S);
  referee(S);
  publish(S);
}

/** stick, crouch and hull */
function drive(S, M, input) {
  hide(M, 'in', { ...NO_INPUT, ...input });
  if (input.build) M.next = input.build;
  const mv = M.in.move, l = Math.hypot(mv.x, mv.z), k = (l > 1 ? 1 / l : 1) * M.c.speed * (M.in.crouch ? .4 : 1), was = M.crouch;
  M.vdes = V((mv.x || 0) * k, 0, (mv.z || 0) * k); M.crouch = !!M.in.crouch;
  if (was && !M.crouch && M.contacts > 0 && !M.in.easy) M.jumping = .4;          // the spring. `easy`: bots stand up softly
  M.crouchFor = M.crouch ? M.crouchFor + DT : 0;
  const p = M.b.translation(), pick = [M.in.face, M.in.roof.held ? M.in.roof.target : null, M.in.belly.held ? M.in.belly.target : null, M.target].map(id => S.byId.get(id)).find(q => q && !q.gone && q.dead == null && q.team !== M.team);
  let Q = pick; if (!Q || (Q.id === M.target && S.n % 30 === 0 && M.in.face == null)) { let bd = Q ? len(sub(Q.b.translation(), p)) - 3 : 1e9; for (const q of S.ms) if (q.team !== M.team && !q.gone && q.dead == null) { const d = len(sub(q.b.translation(), p)); if (d < bd) { bd = d; Q = q; } } }
  M.target = Q?.id ?? null;
  M.wdes = 0; if (!Q) return;
  const to = flat(sub(Q.b.translation(), p)); let want = heading(to);
  if (M.in.yaw != null) want += M.in.yaw;                                          // bots ask for their own angle
  else if (l > .2) { const off = wrap(heading(V(mv.x, 0, mv.z)) - want), a = Math.abs(off) * 180 / Math.PI; if (a < 170) want += Math.sign(off) * 31 * Math.PI / 180 * Math.min(1, a / 45); }
  M.wdes = clamp(3 * wrap(want - heading(rot(M.b.rotation(), V(0, 0, 1)))), -M.c.turn, M.c.turn);
}

/** L5: Archimedes and drag on the hull box. Returns the drowned share */
function water(S, M) {
  const W = S.arena.water; if (!W) return 0; const p = M.b.translation(); if (Math.abs(p.x) > W.x || Math.abs(p.z) > W.z) return 0;
  const H = M.c.half, wet = clamp((W.y - (p.y - H.y)) / (2 * H.y), 0, 1); if (!wet) return 0;
  const v = M.b.linvel(), A = 4 * H.x * H.y * wet;
  M.b.applyImpulse(V(0, WATER * G * 8 * H.x * H.y * H.z * HULL_VOLUME * wet * DT, 0), true);
  M.b.applyImpulse(mul(v, -clamp(.5 * WATER * 1.05 * A * len(v) * DT, 0, M.b.mass() * .5)), true);
  return wet;
}
function floatLoose(S) {
  const W = S.arena.water; if (!W) return;
  for (const L of S.loose) { if (L.b.isSleeping()) continue; const p = L.b.translation(); if (p.y > W.y + 1 || Math.abs(p.x) > W.x || Math.abs(p.z) > W.z) continue;
    const h = (L.half.x + L.half.y + L.half.z) / 3, wet = clamp((W.y - (p.y - h)) / (2 * h), 0, 1); if (!wet) continue;
    const vol = 8 * L.half.x * L.half.y * L.half.z * (L.shape === 'crate' ? 1 : .13), v = L.b.linvel(), m = L.b.mass();
    L.b.applyImpulse(add(V(0, WATER * G * vol * wet * DT, 0), v, -clamp(.5 * WATER * 4 * h * h * wet * len(v) * DT + m * .5 * DT * wet, 0, m * .5)), true);
    const s = L.b.angvel(); L.b.setAngvel(mul(s, 1 - 1.5 * DT * wet), true); }
}
function heatLock(S, M) {
  if (M.dead != null) return;
  if (!M.locked && M.T > LOCK_T) { M.locked = true; for (const g of M.guns) { g.charge = 0; g.armed = false; } S.events.push({ type: 'lock', t: S.t, id: M.id }); }
  else if (M.locked && M.T < UNLOCK_T) { M.locked = false; S.events.push({ type: 'unlock', t: S.t, id: M.id }); }
}

/** which of the two special moments the roof breaker is in */
function moment(M) {
  const g = M.guns[0]; if (g.name !== 'breaker' || g.cd > 0 || M.locked) return null;
  const u = up(M); if (u.y < .5) return 'floor';
  if (!ringFree(M)) return null;
  const w = M.b.angvel(), s = Math.hypot(u.x, u.z), out = (w.z * -u.x + w.x * u.z) / s;    // speed of tipping further over
  return out > .4 ? 'catch' : null;
}

/** one trigger of one gun */
function pull(S, M, slot, tr) {
  const g = M.guns[slot]; g.cd -= DT; if (!g.name) { g.was = tr.held; return; }
  const gun = GUNS[g.name], ready = g.cd <= 1e-9 && !M.locked, press = tr.held && !g.was, release = !tr.held && g.was; g.was = tr.held;
  const shoot = (dir, charge) => { g.cd = loadTime(M, g.name) + (g.cd > -DT ? g.cd : 0); g.charge = 0; g.armed = false; fire(S, M, slot, dir, charge); };
  if (tr.cancel) { g.charge = 0; g.armed = false; return; }
  if (slot === 0 && (press || release) && tr.dump !== false) {
    const now = moment(M), u = up(M);
    if (now === 'floor') return shoot(V(0, -1, 0), 1);
    if (now === 'catch') return shoot(norm(V(u.x, 0, u.z)), 1);
  }
  if (press) g.armed = true;
  if (!ready) return;
  const aim = () => tr.dir ?? aimDir(S, M, slot, tr);
  if (gun.how === 'auto') { if (tr.held && g.armed) { shoot(aim(), 1); g.armed = true; } return; }
  if (tr.held && g.armed && gun.how === 'charge') g.charge = Math.min(1, g.charge + DT / CHARGE);
  if (release && g.armed) shoot(aim(), gun.how === 'lob' || g.charge >= .999 ? 1 : TAP);
}

function gadget(S, M) {
  const edge = M.in.gadget && !M.wasGadget; M.wasGadget = !!M.in.gadget; const kind = M.build.gadget;
  if (!edge || !(M.gadgetLeft > 0) || kind === 'gyro' || !kind) return;
  if (kind === 'tank') { if (M.T < 45) return; M.gadgetLeft--; M.T = Math.max(AIR_T, M.T - GADGETS.tank.cools); T.onSquirt(M); const h = col(S, M.part.hull); h.setMass(h.mass() - GADGETS.tank.water); }
  if (kind === 'bolts') { M.gadgetLeft--; const n = S.events.length; for (const f of FACES) losePlate(S, M, f, GADGETS.bolts.speed, null, M.id); S.events.length = n; M.boltsAt = S.t; }
  S.events.push({ type: 'gadget', t: S.t, id: M.id, kind });
}

/** an empty gun slot: crouch beside a loose gun and it clamps in */
function hands(S, M) {
  const i = M.guns.findIndex(g => !g.name); if (i < 0) { M.grab = 0; M.noGun = 0; return; }
  const p = M.b.translation(); let L = null, bd = REACH;
  if (M.crouch && upY(M) > .8) for (const q of S.loose) if (q.gun) { const d = len(sub(q.b.translation(), p)); if (d < bd) { bd = d; L = q; } }
  M.grab = L ? M.grab + DT : 0;
  if (M.grab > CLAMP) { mount(S, M, i, L); M.grab = 0; }
  M.noGun = M.guns.every(g => !g.name) ? M.noGun + DT : 0;
  if (M.noGun > CRANE) { M.noGun = -12; const s = p.x > 0 ? -1 : 1, at = V(clamp(p.x + s * 6, -24, 24), 9, clamp(p.z, -15, 15)); const n = addLoose(S, { shape: 'gun:needle', gun: 'needle', half: V(GUN_HALF.x, GUN_HALF.y, .8), kg: GUNS.needle.kg, p: at }); S.events.push({ type: 'crane', t: S.t, id: M.id, looseId: n.id }); }
}

// ---------------------------------------------------------------- life of a machine

function startOf(S, M) {
  if (M.at && M.lives === 0) return { p: V(M.at.x, 0, M.at.z), yaw: M.at.yaw ?? 0 };
  const own = S.arena.starts, s = M.team ? 1 : -1, all = own.map(([x, z]) => V(x * -s, 0, z)), yaw = M.team ? -Math.PI / 2 : Math.PI / 2;
  if ((M.lives === 0 && !M.joinAt) || !S.arena.crates) return { p: all[M.place % 3], yaw };
  let best = all[M.place % 3], bs = -1e9;    // whoever comes later takes a free place, and one between them only when all three are taken
  for (const p of [...all, ...[-4.5, 4.5, -13.5, 13.5].map(z => V(all[0].x, 0, z))]) { let q = p === all[M.place % 3] ? 1 : all.includes(p) ? 0 : -16; for (const o of S.ms) if (o !== M && !o.gone) { const d = len(sub(flat(o.b.translation()), p)); if (d < 5) q -= 20; if (o.team !== M.team) q += Math.min(d, 20) / 4; } if (q > bs) { bs = q; best = p; } }
  return { p: best, yaw };
}
function enter(S, M) {
  if (M.next) { M.build = { ...M.build, ...M.next }; M.next = null; }
  if (M.lives > 0) M.script = null;
  const { p, yaw } = startOf(S, M);
  const first = M.lives === 0 && !M.joinAt;
  fit(S, M, V(p.x, first ? .1 : .6, p.z), yaw); M.bot = null;
  if (!first) S.events.push({ type: 'return', t: S.t, id: M.id });
}
function life(S, M) {
  if (M.gone) return;
  if (M.script === 'firstFoe' && M.fell && !M.soft) { M.soft = true; M.coreMax = M.coreHarm + S.bend.firstFoeCore; }     // the lesson: a machine on its back is finished
  if (M.dead == null) {
    if (M.coreHarm >= M.coreMax) {
      M.dead = S.t; M.guns.forEach(g => { g.charge = 0; g.armed = false; });
      if (!S.over) S.wrecks[1 - M.team]++;
      S.events.push({ type: 'wreck', t: S.t, id: M.id, by: M.lastBy, gun: M.lastGun, part: M.lastPart, down: M.fell });
      if (M.script === 'firstFoe') for (const q of S.ms) if (q.joinAt > S.t + EARLY) q.joinAt = S.t + EARLY;      // nobody is left alone with an empty bath
    }
  } else if (S.t - M.dead >= BACK) { burst(S, M); takeOut(S, M); M.dead = null; enter(S, M); }
}

/** nobody is ever lost and nobody stays stuck */
function rescue(S, M) {
  if (M.gone) return;
  const p = M.b.translation(), v = M.b.linvel(), B = S.arena.bound, fine = M.b.isEnabled() && Number.isFinite(p.x + p.y + p.z + v.x + v.y + v.z);   // the engine switches a body off when it meets a not-a-number
  if (!fine || Math.abs(p.x) > B.x || Math.abs(p.z) > B.z || p.y < S.arena.floor || p.y > B.y) { if (!fine) S.nan = (S.nan ?? 0) + 1; return lift(S, M, fine ? 'outside' : 'not a number'); }
  if (M.dead != null) return;
  M.tilted = upY(M) < .8 ? (M.tilted ?? 0) + DT : 0;
  if (M.tilted > 10) return lift(S, M, 'lying');
  const mv = M.in.move, push = Math.hypot(mv.x, mv.z) > .5 && !M.in.crouch;
  if (!push || M.fell || (M.contacts === 0 && Math.abs(M.b.linvel().y) > .5) || !M.still || len(sub(p, M.still.p)) > .5) { M.still = M.fell ? null : { p: V(p.x, p.y, p.z), t: S.t, sum: V(0, 0, 0), n: 0 }; return; }
  // someone who keeps walking into a wall is not stuck: only a clear way, or having tried several ways, counts
  M.still.sum = add(M.still.sum, V(mv.x, 0, mv.z)); M.still.n++;
  // resting on a crate or on the basin's edge the feet carry too little to push: after a second the legs stretch and lift the hull off it
  if (M.still.n % 50 === 49 && M.leg.filter(l => l < 1).length > 1 && M.load < .75 * M.m * G) { if (M.sink > 0) { M.sink = 0; M.jumping = .4; } else M.sink = 5; }
  else if (M.still.n % 50 === 49 && upY(M) > .92 && (M.load < .75 * M.m * G || (M.contacts < 4 && M.still.n > 100))) M.jumping = .4;
  if (S.t - M.still.t > STUCK) { if (held(S, M, p, norm(V(mv.x, 0, mv.z)))) M.still = null; else lift(S, M, 'stuck'); }
}
/** what keeps him there is honest: another machine he pushes against, or a wall he keeps walking into. The feelers run under the hull, from both shoulders: from the hull's middle they would pass over a 2 m block */
function held(S, M, p, d) {
  const w = M.c.half.x * .95, y = p.y - M.c.half.y - .2, X = R.QueryFilterFlags.EXCLUDE_SENSORS, F = X | R.QueryFilterFlags.EXCLUDE_DYNAMIC, steady = len(M.still.sum) / M.still.n >= .75;
  for (const k of [0, -1, 1]) { const at = V(p.x + d.z * w * k, y, p.z - d.x * w * k);
    if (steady && S.w.castRay(new R.Ray(at, d), M.c.half.z + 2, true, F)) return true;
    const h = S.w.castRay(new R.Ray(V(at.x, p.y, at.z), d), M.c.half.z + 2, true, X, undefined, undefined, M.b); if (h && !S.on[h.collider.handle] && S.byBody.get(h.collider.parent()?.handle)?.build) return true; }
  let touch = false;                         // or he leans on somebody sideways, or stands on him, or his hull presses against a corner
  for (const h of Object.values(M.part)) if (h != null && !touch) { const c = col(S, h); S.w.contactPairsWith(c, o => { if (!S.on[o.handle]) { if (S.byBody.get(o.parent()?.handle)?.build) touch = true; }
    else if (steady) S.w.contactPair(c, o, (m, flip) => { const n = m.normal(); if (Math.abs(n.y) < .5 && (flip ? -1 : 1) * (n.x * d.x + n.z * d.z) > .2) touch = true; }); }); }     // a block's corner can stand between the feelers
  return touch;
}
/** back to the own end, same damage, no wreck counted */
function lift(S, M, why) {
  const { p, yaw } = startOf(S, M), h = M.c.stand + M.c.half.y;
  if (why === 'not a number') { const keep = M.lives, dead = M.dead; takeOut(S, M); fit(S, M, V(p.x, .6, p.z), yaw); M.lives = keep; M.dead = dead; M.bot = null; hide(M, 'in', M.in ?? NO_INPUT); }
  else { M.b.setTranslation(V(p.x, h + .6, p.z), true); M.b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); M.b.setLinvel(V(0, 0, 0), true); M.b.setAngvel(V(0, 0, 0), true); }
  Object.assign(M, { still: null, tilted: 0, sink: 0, down: 0, fell: false, gy: null, vref: V(0, 0, 0), foot: V(0, 0, 0), led: [] });
  S.events.push({ type: 'rescued', t: S.t, id: M.id, why });
}

/** loose bodies that land, and bolted plates that hit someone */
function landings(S) {
  let n = 0; const lost = [];
  for (const L of S.loose) {
    if (L.b.isSleeping()) continue;
    const v = L.b.linvel(), p = L.b.translation(), dv = len(V(v.x - L.pv.x, v.y - L.pv.y + G * DT, v.z - L.pv.z));
    if (!L.b.isEnabled() || !Number.isFinite(p.x + p.y + p.z) || p.y < S.arena.floor || Math.abs(p.x) > S.arena.bound.x + 1 || Math.abs(p.z) > S.arena.bound.z + 1) { lost.push(L); continue; }
    if (dv > 1 && S.t - L.clangAt > .12 && S.t - L.born > .05) {
      if (n < 6) { n++; L.clangAt = S.t; S.events.push({ type: 'clang', t: S.t, p: V(p.x, p.y, p.z), speed: dv, mass: L.kg }); }
      if (L.bolt != null && S.t - L.born < 1.5) for (const M of S.ms) if (M.id !== L.bolt && !M.gone && len(sub(M.b.translation(), p)) < 3.5) T.onBoltHit(S, M, mul(V(L.pv.x - v.x, L.pv.y - v.y, L.pv.z - v.z), L.kg), L.bolt);
    }
    if (L.hot > 0) L.hot = Math.max(0, L.hot - DT / 3);
    L.pv = V(v.x, v.y, v.z);
  }
  for (const L of lost) dropLoose(S, L);
}

function referee(S) {
  if (S.over) return;
  const [a, b] = S.wrecks, end = (a >= S.limit.wrecks || b >= S.limit.wrecks) && a !== b, time = S.t >= S.limit.time;
  if (!end && !(time && (a !== b || S.t >= S.limit.time + SUDDEN))) { if (time && !S.sudden) { S.sudden = true; S.events.push({ type: 'sudden', t: S.t }); } return; }
  S.over = { winner: a > b ? 0 : b > a ? 1 : -1, wrecks: [a, b] };
  S.events.push({ type: 'over', t: S.t, ...S.over });
}

/** what learn() in tricks.js wants to know after the fight */
function report(S) {
  const hurt = {}, used = {};
  for (const M of S.ms) if (M.driver !== 'player') { hurt[M.id] = { ...M.hurtBy }; used[M.id] = structuredClone(M.used ?? {}); }
  return { hurt, used, tricks: { ...S.trickCount } };
}

// ---------------------------------------------------------------- what the game sees

const put = (o, v) => { o.x = v.x; o.y = v.y; o.z = v.z; };
function publish(S) {
  const st = S.state; st.wrecks = S.wrecks; st.sudden = S.sudden;
  while (st.machines.length < S.ms.length) st.machines.push({ id: null, p: V(0, -50, 0), q: { x: 0, y: 0, z: 0, w: 1 }, v: V(0, 0, 0), charge: [0, 0], reload: [0, 0], guns: [null, null], plates: { front: 1, left: 1, right: 1, rear: 1 }, legs: [0, 1, 2, 3].map(() => ({ foot: V(0, 0, 0), load: 0, ok: true })) });
  S.ms.forEach((M, k) => {
    const m = st.machines[k]; m.id = M.id; m.team = M.team; m.driver = M.driver; m.chassis = M.build.chassis; m.gadget = M.build.gadget; m.alive = !M.gone && M.dead == null; m.back = M.dead != null ? Math.max(0, BACK - (S.t - M.dead)) : 0;
    if (M.gone) return;
    const p = M.b.translation(), q = M.b.rotation(), v = M.b.linvel(), u = upY(M); put(m.p, p); put(m.q, q); m.q.w = q.w; put(m.v, v);
    m.up = u; m.fresh = S.t - M.born < S.bend.fresh; m.crouch = M.crouch; m.down = M.fell || u < .5; m.airborne = flying(M) && !m.down; m.T = M.T; m.locked = M.locked; m.wet = M.wet;
    for (let i = 0; i < 2; i++) { const g = M.guns[i]; m.guns[i] = g.name; m.charge[i] = g.charge; m.reload[i] = g.name ? clamp(1 - g.cd / loadTime(M, g.name), 0, 1) : 0; }
    for (const f of FACES) m.plates[f] = M.part[f] == null ? 0 : clamp(1 - M.plateHarm[f] / (plateEdge(M.c, f) * S.bend.toughBolts), .01, 1);
    for (let i = 0; i < 4; i++) { const l = m.legs[i], f = M.feet?.[i]; l.ok = M.leg[i] === 1; if (f) { put(l.foot, f.P); l.load = f.F; } else { const d = add(p, rot(q, V((i & 1 ? 1 : -1) * M.c.foot[0], -M.c.half.y - M.L0 * .9, (i & 2 ? 1 : -1) * M.c.foot[1]))); put(l.foot, d); l.load = 0; } }
    m.radiator = M.radiator; m.core = clamp(1 - M.coreHarm / M.coreMax, 0, 1); m.gadgetLeft = M.gadgetLeft; m.target = M.target; m.weakUntil = M.weakUntil; m.grab = clamp(M.grab / CLAMP, 0, 1); m.moment = m.alive ? moment(M) : null;
  });
  st.loose.length = S.loose.length;
  S.loose.forEach((L, k) => { const o = L.show ?? hide(L, 'show', { id: L.id, shape: L.shape, from: L.from, team: L.team, half: L.half, gun: L.gun, hot: 0, p: V(0, 0, 0), q: { x: 0, y: 0, z: 0, w: 1 } }).show, p = L.b.translation(), q = L.b.rotation(); put(o.p, p); put(o.q, q); o.q.w = q.w; o.hot = L.hot; st.loose[k] = o; });
  st.slugs.length = S.slugs.length;
  S.slugs.forEach((s, k) => { st.slugs[k] = { id: s.id, gun: s.gun, p: s.p, v: s.v }; });
}

// ---------------------------------------------------------------- save, load, hash

function save(S) {
  const text = new TextEncoder().encode(JSON.stringify(S)), snap = S.w.takeSnapshot(), out = new Uint8Array(4 + text.length + snap.length);
  new DataView(out.buffer).setUint32(0, text.length); out.set(text, 4); out.set(snap, 4 + text.length); return out;
}
createSim.load = bytes => {
  const n = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0), S = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n)));
  const w = R.World.restoreSnapshot(bytes.slice(4 + n)); w.timestep = DT; w.numSolverIterations = 4;
  dress(S, w, ARENAS[S.arenaName]);
  for (const M of S.ms) { hide(M, 'W', S); hide(M, 'c', CHASSIS[M.build.chassis]); hide(M, 'b', M.h == null ? null : w.getRigidBody(M.h)); hide(M, 'in', NO_INPUT); S.byId.set(M.id, M); if (M.b) S.byBody.set(M.h, M); }
  for (const L of S.loose) { hide(L, 'b', w.getRigidBody(L.h)); S.byBody.set(L.h, L); }
  return handleOf(S);
};
function hash(S) {
  const f = [S.t, S.rng, ...S.wrecks, S.loose.length, S.slugs.length];
  const body = b => { const p = b.translation(), q = b.rotation(), v = b.linvel(); f.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z); };
  for (const M of S.ms) if (!M.gone) { body(M.b); f.push(M.T, M.coreHarm, M.down); }
  for (const L of S.loose) body(L.b);
  const u = new Uint32Array(new Float64Array(f).buffer); let h = 2166136261; for (const x of u) h = Math.imul(h ^ x, 16777619); return h >>> 0;
}
export const inner = { fire, blast, losePlate, loseLeg, loseGun, aimDir, addLoose };
