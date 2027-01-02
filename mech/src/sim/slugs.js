// Shots, slugs in flight, blasts, and what they do to steel. Uses laws.js for every number.
import { R } from './physics.js';
import { V, add, sub, mul, dot, len, norm, cross, rot, inv, clamp, turn, flat, heading, wrap } from './vec.js';
import { DT, G, THICK, strike, bite, waste, airBlast, waterBlast, blastEnergy, blastPatch, HEAT_CAP } from './laws.js';
import { GUNS, FACES, SKIN, ROOF_BELLY, HIP, GUN_ARMOUR, LEG_ARMOUR, ARC, TAP, plateMm, plateEdge, CORE_FACE, LEG_HALF } from './parts.js';
import { mountPoint, upY, loseGun, losePlate, loseLeg, loseRadiator } from './machine.js';
import * as T from './tricks.js';

const RAD = Math.PI / 180, TIP = Math.cos(10 * RAD);

// ---------------------------------------------------------------- aiming

/** lying down or tipping over: the ring under the gun runs free, otherwise it has stops */
export const ringFree = M => upY(M) < TIP;

/** keep a direction inside what the gun's ring allows */
export function withinArc(M, slot, d) {
  if (ringFree(M)) return d;
  const q = M.b.rotation(), l = rot(inv(q), d), [lo, hi] = slot ? ARC.belly : ARC.roof;
  const side = Math.hypot(l.x, l.z), pitch = clamp(Math.atan2(l.y, side), lo * RAD, hi * RAD);
  const yaw = pitch < -80 * RAD ? Math.atan2(l.x, l.z) : clamp(Math.atan2(l.x, l.z), -ARC.yaw, ARC.yaw);
  return rot(q, V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)));
}

/** the point a rung of the aim ladder means. Q = the machine aimed at */
function rungPoint(M, Q, rung) {
  const p = Q.b.translation();
  if (rung === 'top') return V(p.x, p.y + .35, p.z);
  if (rung === 'legs' || rung === 'deck') {                 // the nearest whole leg
    const c = Q.c, q = Q.b.rotation(), at = M.b.translation(); let leg = null, bd = 1e9;
    for (let i = 0; i < 4; i++) { const a = add(p, rot(q, V((i & 1 ? 1 : -1) * c.foot[0], -c.half.y - c.stand * .4, (i & 2 ? 1 : -1) * c.foot[1]))), d = len(sub(a, at)) + (Q.leg[i] < 1 ? 5 : 0); if (d < bd) { bd = d; leg = a; } }
    if (rung === 'legs') return leg;
    // 4 m short of it on the floor. A slug climbs only a hand's breadth on 4 m, so it passes under the hull: the line has to run through a leg
    const d = flat(sub(leg, at)); return add(V(leg.x, Q.floor, leg.z), norm(d), -Math.min(4, len(d) * .5));
  }
  return V(p.x, p.y, p.z);
}

/** world direction for a gun: target, rung of the ladder, swing in radians off the target, small error vector (bots) */
export function aimDir(S, M, slot, a = {}) {
  const gun = GUNS[M.guns[slot].name], at = mountPoint(M, slot);
  if (a.rung === 'feet' && slot === 1) return withinArc(M, slot, norm(add(V(0, -1, 0), a.err ?? V(0, 0, 0))));
  const Q = S.byId.get(a.target ?? M.target);
  let d;
  if (Q?.b && !Q.gone) {
    const p = rungPoint(M, Q, a.rung === 'feet' ? 'deck' : a.rung ?? 'body'), away = sub(p, at), time = len(away) / gun.v;
    const lead = sub(Q.b.linvel(), M.b.linvel());   // the slug takes the shooter's own speed with it
    d = add(away, V(lead.x, lead.y * .5, lead.z), time);
    if (gun.how === 'lob') { const x = Math.hypot(d.x, d.z), D = gun.v ** 4 - G * (G * x * x + 2 * d.y * gun.v ** 2);
      if (D > 0 && x > 1) d.y = x * (gun.v ** 2 - Math.sqrt(D)) / (G * x); }
    else d.y += .5 * G * time * time;
  } else { const f = rot(M.b.rotation(), V(0, 0, 1)); d = V(f.x, 0, f.z); }
  if (a.swing) d = turn(d, a.swing);
  return withinArc(M, slot, norm(add(norm(d), a.err ?? V(0, 0, 0))));
}

// ---------------------------------------------------------------- firing

/** L1: the slug's momentum goes backwards into the shooter, at the gun. charge = share of full speed */
export function fire(S, M, slot, dir, charge = 1) {
  const name = M.guns[slot].name, g = GUNS[name], v = g.v * charge, at = mountPoint(M, slot), d = norm(dir), own = M.b.velocityAtPoint(at);
  M.b.applyImpulseAtPoint(mul(d, -g.m * v), at, true);
  M.T += waste(.5 * g.m * v * v, M.T) / HEAT_CAP;
  const s = { id: S.nextId++, gun: name, owner: M.id, team: M.team, slot, p: at, v: add(own, d, v), life: 3, free: false, touched: [], full: charge === 1 };
  S.slugs.push(s);
  S.events.push({ type: 'shot', t: S.t, id: M.id, slot, gun: name, full: s.full, slug: s.id, p: add(at, d, .9), dir: d, J: g.m * v });
  if (g.m * v > 15e3 && slot === 0 && s.full && !M.crouch) M.weakUntil = S.t + (M.build.chassis === 'stilt' ? .3 : .35);
  T.onShot(S, M, slot, d, g.m * v, s);
  return s;
}

// ---------------------------------------------------------------- what a slug meets

/** which part of M a collider is, and how thick. n = surface normal there */
function partOf(S, M, handle, n) {
  const leg = M.legCol.indexOf(handle); if (leg >= 0) return { part: 'leg' + leg, mm: LEG_ARMOUR, leg };
  for (let i = 0; i < 2; i++) if (M.guns[i].col === handle) return { part: i ? 'belly gun' : 'roof gun', mm: GUN_ARMOUR, gun: i };
  for (const f of FACES) if (M.part[f] === handle) return { part: f, mm: plateMm(M.c, f), face: f };
  const l = rot(inv(M.b.rotation()), n);
  if (l.y < -.7) return { part: 'belly', mm: ROOF_BELLY, open: true };
  if (handle === M.part.pelvis) return { part: 'hip', mm: HIP };
  if (l.y > .7) return { part: 'roof', mm: ROOF_BELLY, open: true };
  return { part: 'hull', mm: SKIN, bare: Math.abs(l.z) > .7 ? (l.z > 0 ? 'front' : 'rear') : l.x > 0 ? 'left' : 'right' };
}

/** the next thing on a slug's way within `reach` metres, and what the law says happens. Changes nothing. */
function meet(S, s, reach) {
  const speed = len(s.v), dir = mul(s.v, 1 / speed), own = s.free ? undefined : S.byId.get(s.owner)?.b ?? undefined;
  const h = S.w.castRayAndGetNormal(new R.Ray(s.p, dir), reach, true, undefined, undefined, undefined, own);
  if (!h) return null;
  const g = GUNS[s.gun], at = add(s.p, dir, h.timeOfImpact), handle = h.collider.handle;
  const body = S.on[handle] ? null : h.collider.parent();             // fixed blocks have no body, but after a load the engine names body 0 as their parent
  let n = h.normal; if (dot(n, n) < .5 || h.timeOfImpact === 0) n = mul(dir, -1);
  n = V(n.x, n.y, n.z);
  const thing = body ? S.byBody.get(body.handle) : null;
  if (thing && thing.shape) return { at, n, far: h.timeOfImpact, loose: thing, kind: 'loose', r: { result: 'stop', out: V(0, 0, 0), J: mul(s.v, g.m), inside: 0, plate: 0 } };
  if (thing) { const z = partOf(S, thing, handle, n); return { at, n, far: h.timeOfImpact, M: thing, z, kind: 'machine', r: strike(g.m, g.bore, s.v, n, z.mm) }; }
  const kind = S.on[handle] ?? 'concrete', r = strike(g.m, g.bore, s.v, n, THICK);
  if (kind === 'concrete' || r.result !== 'glance') return { at, n, far: h.timeOfImpact, kind, r: { ...r, result: 'stop', out: V(0, 0, 0) } };
  return { at, n, far: h.timeOfImpact, kind, r };
}

/** move every slug by one step: rays until the step is used up. In the bend that can be 14 bounces in one step */
export function flySlugs(S) {
  for (const s of S.slugs) {
    s.life -= DT; s.v.y -= G * DT; let left = DT;
    for (let k = 0; k < 24 && left > 1e-6 && s.life > 0; k++) {
      const speed = len(s.v); if (!(speed > 5)) { s.life = 0; break; }
      const x = meet(S, s, speed * left);
      if (!x) { s.p = add(s.p, mul(s.v, left)); break; }
      left -= x.far / speed; s.free = true;
      land(S, s, x);
      if (GUNS[s.gun].tnt) { blast(S, add(x.at, x.n, .05), GUNS[s.gun].tnt, s); s.life = 0; break; }
      if (x.r.result !== 'glance') { s.life = 0; s.p = x.at; break; }
      s.v = x.r.out; s.p = add(x.at, x.n, x.M ? .05 : .02);
    }
    if (Math.abs(s.p.x) > 250 || Math.abs(s.p.z) > 250 || s.p.y < -20) s.life = 0;
  }
  if (S.slugs.some(s => s.life <= 0)) S.slugs = S.slugs.filter(s => s.life > 0);
}

/** the momentum and the harm of one meeting */
function land(S, s, x) {
  const { at, n, r } = x, g = GUNS[s.gun], vel = { ...s.v };
  if (x.loose) {                                                          // L8
    const L = x.loose, want = len(r.J) / L.b.mass(), k = Math.min(1, S.bend.looseSpeed / want);
    L.b.applyImpulseAtPoint(mul(r.J, k), at, true); L.hot = 1;
    s.touched.push({ kind: 'loose', id: L.id, result: 'stop' });
    S.events.push({ type: 'thud', t: S.t, slug: s.id, gun: s.gun, p: at, n, vel, on: 'loose', looseId: L.id }); return;
  }
  if (!x.M) {
    s.touched.push({ kind: x.kind, result: r.result });
    if (r.result === 'glance') S.events.push({ type: 'bounce', t: S.t, slug: s.id, gun: s.gun, p: at, n, vel: { ...r.out }, on: x.kind });
    else S.events.push({ type: 'thud', t: S.t, slug: s.id, gun: s.gun, p: at, n, vel, on: x.kind });
    return;
  }
  const M = x.M, z = x.z;
  M.b.applyImpulseAtPoint(r.J, at, true);
  s.touched.push({ kind: 'machine', id: M.id, result: r.result });
  S.events.push({ type: 'hit', t: S.t, slug: s.id, gun: s.gun, by: s.owner, target: M.id, part: z.part, result: r.result, p: at, n, vel, J: len(r.J), inside: r.inside, plate: r.plate });
  if (!g.tnt) { const done = M.dead == null && s.team !== M.team ? harm(S, M, z, r, s) : 0; T.onHit(S, M, s, r, z, done); }
}

/** L3 and the table "Breaking": where the joules go. Returns the joules that counted, for the rivals' memory */
function harm(S, M, z, r, s) {
  const B = S.bend, by = s.owner; if (S.t - M.born < B.fresh) return 0;
  M.lastBy = by; M.lastGun = s.gun; M.lastPart = z.part;
  if (M.script === 'firstFoe' && !M.soft && (z.leg != null || z.gun != null)) return 0;
  if (M.script === 'firstFoe' && M.fell) { M.coreHarm += r.inside + r.plate; return r.inside + r.plate; }
  if (z.leg != null) { if (M.leg[z.leg] < 1) return 0; const e = r.result === 'in' ? Math.min(r.inside, B.legPerSlug) : r.plate * .3; M.legHarm[z.leg] += e; if (M.legHarm[z.leg] > B.toughLeg) loseLeg(S, M, z.leg, by); return e; }
  if (z.gun != null) { const e = r.inside + r.plate * .5, G2 = M.guns[z.gun]; G2.harm += e; if (G2.harm > B.toughGun) loseGun(S, M, z.gun, by); return e; }
  let done = 0;
  if (r.result === 'in') {
    done = z.open ? r.inside : Math.min(r.inside, B.passThrough[s.gun]);
    M.coreHarm += done;
    if (z.part === 'rear' || z.bare === 'rear') { M.radHarm += r.inside; if (M.radHarm > B.toughRadiator) loseRadiator(S, M, by); }
  }
  if (z.face) { M.plateHarm[z.face] += r.plate; if (M.plateHarm[z.face] > plateEdge(M.c, z.face) * B.toughBolts) { losePlate(S, M, z.face, 2.5, by); M.brokenBy[z.face] = by; } }
  return done;
}

// ---------------------------------------------------------------- L6 blast

/** is there a wall between the burst and the machine? Both the nearest point of the hull and its middle have to be hidden */
const FIXED = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
const hidden = (S, p, ...to) => to.every(q => { const d = sub(q, p), l = len(d); return l > .3 && !!S.w.castRay(new R.Ray(p, mul(d, 1 / l)), l - .1, true, FIXED); });

export function blast(S, p, tnt, s = null) {
  const water = S.arena.water, wetShot = !!water && p.y < water.y && Math.abs(p.x) < water.x && Math.abs(p.z) < water.z;
  const on = []; S.events.push({ type: 'blast', t: S.t, p, wet: wetShot, reach: 6, by: s?.owner ?? null, on });
  for (const M of S.ms) {
    if (M.gone) continue;
    const H = M.c.half, b = M.b, q = b.rotation(), iq = inv(q), o = b.translation(), com = b.worldCom(), l = rot(iq, sub(p, o));
    if (len(l) > 25) continue;
    const near = V(clamp(l.x, -H.x, H.x), clamp(l.y, -H.y, H.y), clamp(l.z, -H.z, H.z)), nearW = add(o, rot(q, near)), r = Math.max(len(sub(p, nearW)), .3);
    const dir = norm(sub(com, p)), ld = rot(iq, dir), area = 4 * (Math.abs(ld.x) * H.y * H.z + Math.abs(ld.y) * H.x * H.z + Math.abs(ld.z) * H.x * H.y);
    const wet = wetShot && M.wet > .3, shade = r < 12 && hidden(S, p, nearW, o) ? S.bend.behindWall : 1, I = shade * (wet ? waterBlast(tnt, r) * S.bend.shallow : airBlast(tnt, r)), J = I * area;
    b.applyImpulseAtPoint(mul(dir, J), mul(add(nearW, com), .5), true);
    if (M.radiator && M.dead == null && shade === 1 && I > S.bend.radiatorBlast && s && s.team !== M.team && S.t - M.born > S.bend.fresh && l.z < -H.z && -l.z - H.z > Math.abs(l.x) - H.x) loseRadiator(S, M, s.owner);
    if (I > 400 && M.dead == null && s && s.team !== M.team && S.t - M.born >= S.bend.fresh) { crush(S, M, l, I, tnt, r, s, on); if (shade === 1) shins(S, M, l, tnt, s, on); }
    T.onBlast(S, M, s, mul(dir, J), wet);
  }
  for (const L of S.loose) { const d = sub(L.b.translation(), p), r = Math.max(len(d), .3); if (r > 8) continue; const area = 4 * Math.max(L.half.x * L.half.y, L.half.y * L.half.z, L.half.x * L.half.z);
    L.b.applyImpulse(mul(norm(add(d, V(0, .2 * r, 0))), Math.min(airBlast(tnt, r) * area, L.b.mass() * S.bend.looseSpeed)), true); }
}

/**
 * The blast throws the steel of every face that can see it (at most three), the less the more it only grazes: a face gets the share of the push square to it.
 * A plate gets it into its bolts, thin skin passes on to the core what lies before the core.
 */
function crush(S, M, l, I, tnt, r, s, on) {
  const H = M.c.half, over = [Math.abs(l.x) - H.x, Math.abs(l.y) - H.y, Math.abs(l.z) - H.z], far = Math.hypot(...over.map(x => Math.max(x, 0)));
  for (const k of [0, 1, 2].filter(k => over[k] > 0).sort((a, b) => over[b] - over[a])) { const square = over[k] / far; if (square < .2) continue;
    const part = k === 1 ? (l.y < 0 ? 'belly' : 'roof') : k === 0 ? (l.x > 0 ? 'left' : 'right') : l.z > 0 ? 'front' : 'rear';
    const face = 4 * (k === 0 ? H.y * H.z : k === 1 ? H.x * H.z : H.x * H.y), whole = k !== 1 && M.part[part] != null, mm = k === 1 ? ROOF_BELLY : whole ? plateMm(M.c, part) : SKIN;
    const e = blastEnergy(I * square, mm) * blastPatch(tnt, r, whole ? face : Math.min(face, CORE_FACE));
    if (whole) { M.plateHarm[part] += e; on.push({ id: M.id, part, inside: 0, plate: e }); if (M.plateHarm[part] > plateEdge(M.c, part) * S.bend.toughBolts) { losePlate(S, M, part, 2.5, s.owner); M.brokenBy[part] = s.owner; } }
    else { const inside = Math.min(e * S.bend.blastInside, S.bend.passThrough[s.gun]); M.coreHarm += inside; M.lastBy = s.owner; M.lastGun = s.gun; M.lastPart = part; on.push({ id: M.id, part, inside, plate: 0 }); } }
}

/** wide legs keep a shell away from the hull, but then the shin gets it */
function shins(S, M, l, tnt, s, on) {
  if (M.script === 'firstFoe' && !M.soft) return;
  for (let i = 0; i < 4; i++) { if (M.leg[i] < 1) continue;
    const d = V(l.x - (i & 1 ? 1 : -1) * M.c.foot[0], l.y - clamp(l.y, -M.c.half.y - M.L0, -M.c.half.y), l.z - (i & 2 ? 1 : -1) * M.c.foot[1]), r = Math.max(len(d), LEG_HALF); if (r > 1.5) continue;
    const e = blastEnergy(airBlast(tnt, r), LEG_ARMOUR) * blastPatch(tnt, r, 2 * LEG_HALF * M.L0); M.legHarm[i] += e; on.push({ id: M.id, part: 'leg' + i, inside: 0, plate: e });
    if (M.legHarm[i] > S.bend.toughLeg) loseLeg(S, M, i, s.owner); }
}

// ---------------------------------------------------------------- looking ahead, changes nothing

/** follow the slug this gun would fire now, through all its bounces (at most 20: the bend needs 15) */
export function preview(S, M, slot, a = {}) {
  const none = { path: [], verdict: 'none', target: null, part: null, kick: V(0, 0, 0) }; if (M.gone || !M.guns[slot].name) return none;
  const gun = M.guns[slot], g = GUNS[gun.name], k = g.how === 'charge' && !(a.full ?? gun.charge >= 1) ? TAP : 1, d = a.dir ?? aimDir(S, M, slot, a), at = mountPoint(M, slot);
  const s = { gun: gun.name, owner: M.id, p: at, v: add(M.b.velocityAtPoint(at), d, g.v * k), free: false };
  const out = { path: [at], verdict: 'none', target: null, part: null, kick: mul(d, -g.m * g.v * k), bounces: 0, on: [], p: null };
  const dt = g.v < 100 ? .05 : .25;
  for (let i = 0, t = 0; i < 80 && t < 2; i++) {
    const speed = len(s.v), x = meet(S, s, speed * dt);
    if (!x) { s.p = add(s.p, s.v, dt); s.v = add(s.v, V(0, -G * dt, 0)); t += dt; if (g.v < 100) out.path.push(s.p); else if (i % 4 === 3) out.path.push(s.p); if (s.p.y < -20) break; continue; }
    const used = x.far / speed; t += used; s.free = true; out.path.push(x.at); out.p = x.at;
    if (x.M && out.target == null && x.M.dead == null) { out.target = x.M.id; out.part = x.z.part; out.verdict = g.tnt ? 'stop' : x.r.result; out.through = x.r.inside; }
    else if (x.M) out.next = x.M.id;
    if (out.target == null) out.on.push(x.kind);
    if (g.tnt || x.r.result !== 'glance' || ++out.bounces > 20) break;
    s.v = add(x.r.out, V(0, -G * used, 0)); s.p = add(x.at, x.n, x.M ? .05 : .02);
  }
  return out;
}
