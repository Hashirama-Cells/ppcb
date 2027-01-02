// The bots. They hold the same stick, buttons and aim ladder as the player and live under the same laws.
// They think every 0.4 to 0.7 s and steer every step. What makes one better is a steadier hand, a quicker reload and better habits, nothing hidden.
import { R } from './physics.js';
import { V, add, sub, mul, dot, len, norm, flat, rot, clamp, heading, wrap, turn, rnd, noise } from './vec.js';
import { DT } from './laws.js';
import { GUNS, plateEdge } from './parts.js';
import { up, upY, mountPoint, flying } from './machine.js';
import { preview, aimDir, ringFree } from './slugs.js';

export const LEVELS = {
  green: { aim: .045, reload: 1.5, habits: {} },
  regular: { aim: .025, reload: 1.15, habits: { vent: 1, soft: 1, brace: 1, finish: 1 } },
  ace: { aim: .015, reload: 1, habits: { vent: 1, soft: 1, brace: 1, finish: 1, belly: 1, high: 1, wait: 1, catch: 1, bath: 1 } },
};
/** a learned trick or counter switches on a habit. skill 0..1 only sets how late and how crooked he does it */
const TRICK_HABIT = { 'BACK FOOT': 'wait', 'KICK HOP': 'hop', 'CATCH': 'catch', 'FLOOR KICK': 'floor', 'DIAMOND': 'slant', 'CAROM': 'carom', 'SKIPPER': 'skip', 'THE BEND': 'bend', 'TOP-HEAVY': 'strip', 'ONE-TWO': 'pair', 'COLD BATH': 'bath', 'DEPTH CHARGE': 'depth', 'CLAY PIGEON': 'pigeon', 'BOLT LEAP': 'leap', 'GEYSER': 'geyser', 'HAMSTRING': 'ham', 'POT PRESS': 'press', 'LOW GUARD': 'guard', 'RECOIL RUN': 'run' };
const COUNTER_HABIT = { 'BACK FOOT': 'brace', 'KICK HOP': 'pigeon', 'CATCH': 'pair', 'FLOOR KICK': 'finish', 'DIAMOND': 'legs', 'CAROM': 'spread', 'SKIPPER': 'spread', 'THE BEND': 'offwall', 'TOP-HEAVY': 'brace', 'ONE-TWO': 'brace', 'COLD BATH': 'depth', 'DEPTH CHARGE': 'dip', 'CLAY PIGEON': 'pigeon', 'BOLT LEAP': 'finish', 'GEYSER': 'depth', 'HAMSTRING': 'low', 'POT PRESS': 'lowup', 'LOW GUARD': 'round', 'RECOIL RUN': 'chase' };
const WANT = 13, REST = { held: false, cancel: false, target: null, rung: 'body', swing: 0, dump: false };
const FIXED = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS;

/** habits, aim and reload of a bot, set once per life */
function wake(S, M) {
  const L = LEVELS[M.driver] ?? LEVELS.regular, h = { ...(M.habits ?? L.habits) }, skill = {};
  for (const [t, s] of Object.entries(M.book)) { const k = TRICK_HABIT[t]; if (k) { h[k] = 1; skill[k] = s; } }
  for (const t of M.counters) if (COUNTER_HABIT[t]) h[COUNTER_HABIT[t]] = 1;
  M.reloadMul = M.reloadX ?? L.reload;
  // `late` is the 0.3 s longer tell of a freshly learned trick
  M.bot = { h, skill, aim: M.aimError ?? L.aim, think: 0, dir: rnd(S) < .5 ? 1 : -1, foe: null, move: V(0, 0, 0), side: 0, wall: null, crouch: false, bath: false, seek: null, play: null, playAt: 4 + rnd(S) * 6, held: 0, crooked: V(0, 0, 0), block: 0, was: null, free: 0, free_: V(0, 0, 0), special: null, noticed: 0, flee: 0, fleeAt: 3, lowUntil: 0 };
}
const timing = (B, k) => .25 * (1 - (B.skill[k] ?? 1));
const crook = (S, B, k) => { const e = B.aim + .03 * (1 - (B.skill[k] ?? 1)); return V(noise(S) * e, noise(S) * e, noise(S) * e); };

/** one step of a bot: returns an Input */
export function think(S, M) {
  if (!M.bot) wake(S, M);
  if (M.script === 'firstFoe') return firstFoe(S, M);
  const B = M.bot, h = B.h, p = M.b.translation(), u = up(M), down = u.y < .5;
  const input = { move: { x: 0, z: 0 }, crouch: false, easy: true, gadget: false, roof: { ...REST }, belly: { ...REST }, face: null, yaw: 0 };
  if ((B.think -= DT) <= 0) { B.think = .4 + rnd(S) * .3; decide(S, M, B, p); }
  const Q = B.foe == null ? null : S.byId.get(B.foe), foe = Q && !Q.gone && Q.dead == null ? Q : null;

  // ---- legs
  let mv = B.move; let crouch = B.crouch;
  if (Math.abs(p.x) > 26 && mv.x * p.x > 0) mv = V(-mv.x, 0, mv.z);
  if (Math.abs(p.z) > 16 && mv.z * p.z > 0) { mv = V(mv.x, 0, -mv.z); B.dir *= -1; B.move = mv; }
  const W = S.arena.water;
  if (W && Math.abs(p.x) < 11 && Math.abs(Math.abs(p.z) - W.z) < 3.5) {                       // the sheer edges of the basin
    const s = Math.sign(p.z) * (Math.abs(p.z) < W.z ? -1 : 1); if (mv.z * s < .15) mv = V(mv.x, 0, s * .4); }
  if (B.bath && Math.abs(p.x) < 4 && Math.abs(p.z) < 4.5) { crouch = true; mv = V(0, 0, 0); if (M.wet > .25) trying(S, M, 'COLD BATH'); if (M.T < 58 || (h.dip && M.crouchFor > 2)) B.bath = false; }
  if (B.seek != null) { const L = S.loose.find(q => q.id === B.seek); if (!L) B.seek = null; else if (len(sub(L.b.translation(), p)) < 2.9) { crouch = true; mv = V(0, 0, 0); } }
  if (h.brace && !down && foe) {                                                             // low guard: he is charging at me, or I am about to fire from the roof
    const his = foe.guns.some(g => g.name === 'breaker' && g.charge > .25) && foe.target === M.id && len(sub(foe.b.translation(), p)) < 22;
    if (his || (M.guns[0].name === 'breaker' && M.guns[0].charge > .15)) crouch = true; }
  if (h.guard && !down && foe && foe.guns.some(g => g.name === 'breaker' || g.name === 'mortar') && len(sub(foe.b.translation(), p)) < 20) { crouch = true; if (M.crouchFor > 1.5 && M.led.some(e => e.by === 'foe' && e.size > 8e3 && S.t - e.t < .1)) trying(S, M, 'LOW GUARD'); }      // LOW GUARD
  if (h.low && M.leg.filter(x => x < 1).length >= 2) crouch = true;                          // against HAMSTRING: low down two legs are enough
  if (h.lowup) { if (down) B.lowUntil = S.t + 2.5; else if (S.t < B.lowUntil) crouch = true; }                 // against POT PRESS: come up crouched
  if (S.t < B.flee && foe) { const d = flat(sub(p, foe.b.translation())); mv = norm(d); crouch = false; }      // RECOIL RUN: away from him, and the kick helps
  // unstick: a look ahead ten times a second, and a new way after 1.5 s without getting anywhere
  if (B.free > 0) { B.free -= DT; mv = B.free_; }
  else if (Math.hypot(mv.x, mv.z) > .3 && !crouch && !down) {
    if ((S.n + M.place * 2 + M.team) % 5 === 0) {                                            // two feelers, one at each shoulder
      const d = norm(mv), w = M.c.half.x * .95; B.wall = null;
      for (const k of [-1, 1]) { const from = V(p.x + d.z * w * k, p.y - M.c.half.y - .2, p.z - d.x * w * k), r = S.w.castRayAndGetNormal(new R.Ray(from, d), M.c.half.z + 2.2, true, FIXED); if (r && Math.abs(r.normal.y) < .5 && (!B.wall || r.timeOfImpact < B.wall.far)) B.wall = { n: norm(V(r.normal.x, 0, r.normal.z)), far: r.timeOfImpact }; }
      if (!B.wall) B.side = 0; else if (!B.side) B.side = Math.sign(d.x * B.wall.n.z - d.z * B.wall.n.x) || B.dir; }
    if (B.wall) { const n = B.wall.n, l = Math.hypot(mv.x, mv.z); if (mv.x * n.x + mv.z * n.z < 0) mv = mul(norm(V(n.z * B.side + n.x * .35, 0, -n.x * B.side + n.z * .35)), l); }   // slide along it
    if (!B.was || len(sub(p, B.was.p)) > .5) B.was = { p: V(p.x, p.y, p.z), t: S.t };
    else if (S.t - B.was.t > 1.5) { B.free = .9; B.free_ = wayOut(S, p, M); B.side = -(B.side || 0); B.dir *= -1; B.was = null; if (rnd(S) < .5) M.jumping = M.contacts > 2 ? .4 : 0; }
  } else B.was = null;
  if (S.n % 60 === 0) B.nearWall = Math.abs(p.z) > 15 || Math.abs(p.x) > 25;

  if (foe) { input.face = foe.id; input.yaw = h.slant ? B.dir * .52 : 0; if (h.slant && foe.target === M.id && foe.guns.some(g => g.name && GUNS[g.name].m > .5 && !g.tnt && g.cd < .2) && S.t > (B.slantAt ?? 0)) { B.slantAt = S.t + 6; trying(S, M, 'DIAMOND'); } }
  if (foe) guns(S, M, B, h, foe, p, u, down, input);
  if (h.catch && !down && u.y < .9 && u.y > .6 && len(M.b.angvel()) > .7 && ringFree(M) && M.guns[0].name === 'breaker' && M.guns[0].cd <= 0) {
    if (B.caught == null) { B.caught = S.t + timing(B, 'catch'); trying(S, M, 'CATCH'); }
    if (S.t >= B.caught) { const held = M.guns[0].was; input.roof = { ...REST, held: !held, dump: true, dir: norm(V(u.x, 0, u.z)) }; } }
  else if (u.y > .97) B.caught = null;
  if (h.floor && down && M.guns[0].name === 'breaker') {                                     // FLOOR KICK, a moment after landing
    if (M.down > .45 + timing(B, 'floor') && M.guns[0].cd <= 0 && !M.locked) { trying(S, M, 'FLOOR KICK'); input.roof = { ...REST, held: !M.guns[0].was, dump: true }; } }
  if (M.build.gadget === 'tank' && !(M.eager === 'COLD BATH' && M.T < 108) && M.T > (h.vent ? 90 : 105)) input.gadget = S.n % 20 < 10;
  else if (M.build.gadget === 'bolts' && M.gadgetLeft > 0 && !h.leap && foe && !down && len(sub(foe.b.translation(), p)) < 6 && M.part.front != null && M.plateHarm.front > .6 * plateEdge(M.c, 'front') * S.bend.toughBolts) input.gadget = true;

  if (h.hop || h.leap || h.geyser) hop(S, M, B, h, foe, p, input, down);
  if (B.play) { mv = B.play.move ?? mv; crouch = B.play.crouch; input.easy = false; }
  input.move = { x: mv.x, z: mv.z }; input.crouch = crouch;
  judge(S, M);
  return input;
}

const low = q => upY(q) < .5;
/** what to do with the next half second */
function decide(S, M, B, p) {
  const h = B.h; let best = null, bd = 1e9;
  for (const q of S.ms) if (q.team !== M.team && !q.gone && q.dead == null) {
    let d = len(sub(q.b.translation(), p)); const lies = low(q);
    if (h.finish && lies && d < 14) d -= 10;
    if (h.press && lies && d < 20 && M.guns.some(g => g.name === 'mortar')) d -= 10;
    if (M.eager && q.driver === 'player' && !['depth', 'press', 'carom'].includes(TRICK_HABIT[M.eager])) d -= 10;                                           // he wants the player to see what he has learned
    if (h.depth && q.wet > .3) d -= 8;
    if (h.pair && q.led.some(e => e.by === 'foe' && e.size > 8e3 && S.t - e.t < .6)) d -= 8;
    if (h.strip && q.guns[0].name === 'breaker' && (q.part.front == null || q.part.left == null || q.part.right == null)) d -= 5;
    if (q.id === B.foe) d -= 2;
    if (d < bd) { bd = d; best = q; } }
  B.foe = best?.id ?? null; if (rnd(S) < .25) B.dir *= -1;
  B.crooked = V(noise(S), noise(S), noise(S));
  let g = V(0, 0, 0);
  if (best) {
    const d = flat(sub(best.b.translation(), p)), n = norm(d), far = len(d), side = V(n.z * B.dir, 0, -n.x * B.dir);
    // someone clearly faster than his foe goes round him: closer, and more across than towards
    const quick = M.c.speed / best.c.speed > 1.2; if (quick && B.turned && S.t - B.turned < 4) B.dir = B.lastDir;
    const spent = h.chase && (best.locked || best.guns.every(q => !q.name || q.cd > .7)), behind = h.round && best.crouch && !low(best);   // guns empty: after him. Crouched: round him, he is slow
    g = norm(add(mul(n, clamp((far - (spent || behind ? 7 : quick ? 10 : WANT)) / 5, -1, 1)), side, behind ? 1.8 : quick ? 1.3 : .7)); if (B.dir !== B.lastDir) { B.lastDir = B.dir; B.turned = S.t; }
    for (const q of S.ms) if (q !== M && !q.gone) { const e = flat(sub(p, q.b.translation())), l = len(e) || 1; if (l < (h.spread && q.team === M.team ? 9 : 5.5)) g = add(g, e, 1.5 / l); }
  }
  if (h.bath && S.arena.water && M.T > 88) B.bath = true;
  if (B.bath) g = V(-p.x, 0, -p.z);
  else if (h.geyser && M.guns[1].name === 'mortar' && S.arena.water && S.t > B.playAt && best && !M.locked && M.T < 85) g = V(-p.x, 0, -p.z);   // his spring board is the water
  B.seek = null;
  if (M.guns.every(q => !q.name)) { let L = null, d0 = 40; for (const q of S.loose) if (q.gun) { const q0 = q.b.translation(), d = len(sub(q0, p)); if (d < d0 && q0.y > -1) { d0 = d; L = q; } } if (L) { B.seek = L.id; g = flat(sub(L.b.translation(), p)); } }
  if (h.offwall && B.nearWall) g = add(norm(g), norm(V(-p.x, 0, -p.z)), .8);
  B.move = mul(norm(flat(g)), .75); B.crouch = false;
  // a green bot that has cooked its guns stands still and steams
  if (M.locked && !h.vent) B.move = V(0, 0, 0);
  if (h.carom || h.skip || h.bend) B.special = lookForAngles(S, M, B, h, best);
}

/** a shot that is not straight at him: off his friend, off the floor, round the bend. Uses the same preview the player sees */
function lookForAngles(S, M, B, h, foe) {
  if (!foe || ringFree(M)) return null;
  for (let i = 0; i < 2; i++) { const g = GUNS[M.guns[i].name]; if (!g || !['needle', 'breaker'].includes(M.guns[i].name) || M.guns[i].cd > .5) continue;
    const tries = [];
    if (h.skip) for (const back of [2, 4, 6]) tries.push(['SKIPPER', skipDir(S, M, i, foe, back)]);
    if (h.bend && Math.abs(M.b.translation().x) > 15) for (let k = 0; k < 8; k++) tries.push(['THE BEND', aimDir(S, M, i, { target: foe.id, swing: (rnd(S) - .5) * 1.9 })]);
    if (h.carom) for (const q of S.ms) if (!q.gone && q.team !== M.team && q !== foe) for (const s of [-.03, .03]) tries.push(['CAROM', aimDir(S, M, i, { target: q.id, swing: s })]);
    for (const [name, dir] of tries) { if (!dir) continue; const v = preview(S, M, i, { dir, full: true }); if (!v.bounces) continue; const q = S.byId.get(v.next ?? v.target); if (!q || q.team === M.team) continue;
      if (name === 'SKIPPER' ? v.on[0] === 'ground' && v.verdict === 'in' : name === 'THE BEND' ? v.on.filter(x => x === 'steel').length >= 4 : v.next != null) return { slot: i, dir, name, until: S.t + .5 }; } }
  return null;
}
function skipDir(S, M, i, foe, back) { const at = mountPoint(M, i), q = foe.b.translation(), d = flat(sub(q, at)), l = len(d); if (l < back + 3) return null; return norm(sub(add(V(q.x, foe.floor, q.z), norm(d), -back), at)); }

/** both guns */
function guns(S, M, B, h, Q, p, u, down, input) {
  if (down || M.locked) return;
  const q = Q.b.translation(), away = sub(q, p), far = len(away), qUp = upY(Q), qDown = qUp < .5, facing = Math.abs(wrap(heading(away) - heading(rot(M.b.rotation(), V(0, 0, 1)))));
  const v2 = Q.b.linvel(), airborne = flying(Q) && !qDown, dt = S.t;
  const kicked = Q.led.some(e => e.by === 'own' && e.slot === 0 && e.size > 8e3 && dt - e.t < .3 + timing(B, 'wait')), justHit = Q.led.some(e => e.by === 'foe' && e.size > 8e3 && dt - e.t < .2);
  const weak = kicked || qUp < .9 || airborne || justHit;
  for (let i = 0; i < 2; i++) {
    const g = M.guns[i], tr = i ? input.belly : input.roof; if (!g.name) continue;
    if (g.cd > 0) { tr.held = false; continue; }
    if (h.vent && M.T > 93 && !g.armed) continue;
    const gun = GUNS[g.name], big = g.name === 'breaker', at = mountPoint(M, i);
    if (facing > .95) { tr.held = g.armed; continue; }                                        // he waits until the hull has turned
    tr.target = Q.id; tr.rung = 'body';
    if (h.high && big && !qDown) tr.rung = 'top';
    if ((h.legs || S.arena.legs) && g.name === 'needle' && Q.leg.some(x => x === 1)) tr.rung = 'legs';
    if (h.ham && g.name !== 'spray' && Q.leg.filter(x => x < 1).length < 2) { tr.rung = 'legs'; if (S.t > (B.hamAt ?? 0)) { B.hamAt = S.t + 12; trying(S, M, 'HAMSTRING'); } }
    if (g.name === 'mortar') { if (far < 5) continue; tr.rung = 'legs'; }                      // under the hull the steel is thin
    let key = big ? 'wait' : 'none';
    let dir = null, special = B.special && B.special.slot === i && S.t < B.special.until ? B.special : null;
    if (special) { dir = special.dir; key = { SKIPPER: 'skip', 'THE BEND': 'bend', CAROM: 'carom' }[special.name]; }
    // do not fire through walls. A shot with a bounce was already followed to its end
    if (!special) { const line = norm(away); if (S.w.castRay(new R.Ray(at, line), Math.max(1, far - 3), true, FIXED)) { tr.held = g.armed; if (big && g.charge >= 1) { g.stale = (g.stale ?? 0) + DT; if (g.stale > 2) { tr.cancel = true; g.stale = 0; } } continue; } }
    const err = crook(S, B, key), shot = () => { if (dir) tr.dir = norm(add(dir, err)); else tr.err = err; if (special) { trying(S, M, special.name); B.special = null; } };
    if (gun.how === 'auto') { tr.held = true; shot(); continue; }
    if (gun.how === 'lob') { if (h.depth && Q.wet > .3) trying(S, M, 'DEPTH CHARGE'); if (h.press && qDown) trying(S, M, 'POT PRESS'); tr.held = !g.was; if (!tr.held) shot(); continue; }
    // the breaker
    const frail = (i === 0 || M.build.chassis === 'stilt') && !M.crouch && (M.part.front == null || M.build.chassis === 'stilt' || u.y < .95 || M.contacts < 3);
    if (h.soft && frail && !special) { if (!g.was) tr.held = true; else { tr.held = false; shot(); } continue; }
    if (!g.was || !g.armed) { if (!g.was) { tr.held = true; g.full = 0; } continue; }                                              // press
    if (g.charge < 1) { tr.held = true; continue; }
    g.full = (g.full ?? 0) + DT;
    const his = Q.guns[0], worth = Q.build.chassis !== 'slab' && !Q.crouch && his.name === 'breaker' && his.cd < .9 && !Q.locked;
    if (h.wait && !weak && worth && g.full < 1) { tr.held = true; if (his.charge > 0 && Q.target === M.id) trying(S, M, 'BACK FOOT'); continue; }                  // BACK FOOT: hold it until his own gun has fired
    if (h.run && i === 0 && far < 16) {                                                        // RECOIL RUN: turn tail first, fire when the legs are at speed
      const a = norm(flat(away)), ex = p.x - a.x * 12, ez = p.z - a.z * 12;
      if (S.t > B.fleeAt && M.contacts > 2 && Math.abs(ex) < 28 && Math.abs(ez) < 18 && !(Math.abs(ex) < 11 && Math.abs(ez) < 9)) { B.flee = S.t + 2.4; B.fleeAt = S.t + 8 + rnd(S) * 5; }
      if (S.t < B.flee) { const v = M.b.linvel(); if (-(v.x * a.x + v.z * a.z) < .92 * M.c.speed && B.flee - S.t > .1) { tr.held = true; continue; } trying(S, M, 'RECOIL RUN'); tr.held = false; shot(); continue; } }
    if (h.pigeon && airborne === false && (Q.jumping > 0 || Q.crouch) && g.full < 1.2) { tr.held = true; if (Q.jumping > 0) trying(S, M, 'CLAY PIGEON'); continue; }     // he is down on his springs: wait for the hop
    if (h.pair && M.guns.every(q => q.name === 'breaker')) { const o = M.guns[1 - i]; if (o.cd < .5 && o.charge < 1 && g.full < 1.2) { tr.held = true; continue; } trying(S, M, 'ONE-TWO'); }      // two of his own: both at once
    if (h.strip && his.name === 'breaker' && ['front', 'left', 'right'].some(k => Q.part[k] == null)) trying(S, M, 'TOP-HEAVY');
    if (h.wait && kicked) trying(S, M, 'BACK FOOT');
    if (h.pigeon && airborne) trying(S, M, 'CLAY PIGEON');
    if (h.pair && justHit) trying(S, M, 'ONE-TWO');
    tr.held = false; shot();
  }
}

/** KICK HOP and BOLT LEAP: crouch and charge the belly breaker, spring, fire at the feet a fifth of a second later. GEYSER: the same in the water with the belly mortar */
function hop(S, M, B, h, foe, p, input, down) {
  const g = M.guns[1], pot = !!h.geyser && g.name === 'mortar', gun = pot ? 'mortar' : 'breaker';
  if (B.play) {
    const P = B.play, t = S.t - P.t0;
    if (down || g.name !== gun || M.locked || t > 3) { B.play = null; B.playAt = S.t + 6; input.belly = { ...REST, cancel: true }; return; }
    if (h.leap && M.build.gadget === 'bolts' && M.gadgetLeft > 0 && t > .1) input.gadget = true;
    if (P.spring == null) { P.crouch = true; input.belly = { ...REST, held: true, rung: 'feet' }; if ((pot || g.charge >= 1) && M.crouchFor > .5) { P.spring = S.t; P.crouch = false; } return; }
    const late = (pot ? .1 : .2) + P.off; input.belly = { ...REST, rung: 'feet', held: S.t - P.spring < late, err: P.err };
    if (S.t - P.spring >= late) { trying(S, M, pot ? 'GEYSER' : h.leap ? 'BOLT LEAP' : 'KICK HOP'); B.play = null; B.playAt = S.t + 9 + rnd(S) * 6; }
    return;
  }
  if (S.t < B.playAt || down || g.name !== gun || (!pot && !h.hop && !h.leap) || g.cd > 0 || M.locked || M.T > 85 || !foe || (pot ? !(Math.abs(p.x) < 5 && Math.abs(p.z) < 5 && p.y - M.c.half.y < 1) : M.wet > 0) || M.contacts < 4) return;
  const d = len(sub(foe.b.translation(), p)); if (!pot && (d < 7 || d > 20)) return;
  const k = pot ? 'geyser' : h.leap ? 'leap' : 'hop'; B.play = { t0: S.t, spring: null, crouch: true, move: V(0, 0, 0), off: timing(B, k) * (rnd(S) * 2 - .6), err: mul(crook(S, B, k), .5) };
}

/** remember that a learned trick was tried, and look later whether it came off. learn() reads this */
function trying(S, M, name) { if (!(name in M.book)) return; if (M.tried && M.tried.name === name && S.t - M.tried.t < 2) return; M.tried = { name, t: S.t, n: S.trickCount[name] ?? 0 }; S.events.push({ type: 'try', t: S.t, id: M.id, name, at: M.target }); }
function judge(S, M) {
  const T = M.tried; if (!T) return; const u = ((M.used ??= {})[T.name] ??= { worked: 0, failed: 0 });
  if (M.lastTrick?.name === T.name && M.lastTrick.t >= T.t - .1) { u.worked++; M.tried = null; } else if (S.t - T.t > 2.5) { u.failed++; M.tried = null; }
}

/** out of a corner: of eight ways the one with the most room, a little by chance */
function wayOut(S, p, M) {
  let best = null, most = -1; const a0 = rnd(S) * .7;
  for (let k = 0; k < 8; k++) { const d = turn(V(0, 0, 1), a0 + k * Math.PI / 4), h = S.w.castRay(new R.Ray(V(p.x, p.y - .8, p.z), d), 12, true, undefined, undefined, undefined, M.b), room = (h ? h.timeOfImpact : 12) * (.7 + .3 * rnd(S)); if (room > most) { most = room; best = d; } }
  return best;
}

/** the very first foe: a stilt that charges its roof breaker, fires it standing, and falls over by it. Nothing about the fall is scripted */
function firstFoe(S, M) {
  const g = M.guns[0], since = S.t - M.born, input = { move: { x: 0, z: 0 }, crouch: false, easy: true, gadget: false, roof: { ...REST }, belly: { ...REST }, face: null, yaw: null };
  const Q = S.byId.get(M.target), f = rot(M.b.rotation(), V(0, 0, 1)); let aim = true;
  if (Q?.b) { const to = flat(sub(Q.b.translation(), M.b.translation())), off = Math.atan2(4.5, len(to)); aim = Math.abs(wrap(heading(to) + off - heading(f))) < .06; input.yaw = off; }   // 4.5 m past him, along his own hull
  input.face = M.target;
  input.roof.dir = norm(V(f.x, 0, f.z));
  const ready = aim && upY(M) > .97 && since > 1.2;                                        // once begun, a charge is held until he stands steady: letting go would fire it
  if (g.name === 'breaker' && !M.fell && (ready || g.charge > 0)) input.roof.held = g.cd > 0 ? false : g.charge < 1 || !ready;
  return input;
}
