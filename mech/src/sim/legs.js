// A rigid hull carried by four legs that push with real, limited forces: spring and damper to the ground,
// a friction cone, an actuator limit. Nothing here is scripted; machines fall because the forces run out.
// This is section 12 of SPEC.md word for word, except for two bent numbers read from bends.js and what is marked with +. Do not tidy it: small changes move every number.
import { R } from './physics.js';
import { V, add, sub, mul, dot, len, norm, cross, rot, clamp } from './vec.js';
import { DT, G } from './laws.js';

const FOOT = 2;
const limp = M => { let x = 0, z = 0; for (let i = 0; i < 4; i++) if (M.leg[i] < 1) { x += i & 1 ? 1 : -1; z += i & 2 ? 1 : -1; }
  return V(clamp(x, -1, 1) * .2 * M.c.foot[0], 0, clamp(z, -1, 1) * .2 * M.c.foot[1]); };   // three good legs step under the gap
const hipOf = (M, i) => { const s = 1 + .4 * clamp((M.c.stand - M.L0) / (M.c.stand - M.c.crouch), 0, 1), k = M.b.localCom(), lp = limp(M);
  return V((i & 1 ? 1 : -1) * M.c.foot[0] * s + .8 * k.x + lp.x, -M.c.half.y, (i & 2 ? 1 : -1) * M.c.foot[1] * s + .8 * k.z + lp.z); };
export function legs(M) {
  const { b, c, W } = M, m = b.mass(), q = b.rotation(), u = rot(q, V(0, 1, 0)), v = b.linvel(), com = b.worldCom(); M.m = m;
  M.jumping = Math.max(0, M.jumping - DT);
  // + a machine that crouched down onto its belly gun or an edge has no foot on the ground: after 0.3 s the legs stretch until they carry again
  const vy = b.linvel().y; M.rest = M.contacts === 0 && Math.abs(vy) < .4 ? M.rest + DT : 0;
  // + sink: with two legs gone the nose can lie on the floor and carry too much to be pushed along; then he sinks onto the good legs and crawls (rescue in sim.js sets it)
  M.sink = Math.max(0, M.sink - DT); const low = M.crouch || M.sink > 0;
  if (!low) M.lift = 0; else if (M.rest > .3 && M.down === 0 && c.crouch + M.lift < c.stand) M.lift += DT;
  const target = M.jumping > 0 ? c.max : low ? c.crouch + M.lift : c.stand;
  M.L0 += clamp(target - M.L0, M.jumping > 0 ? -9 : -4 * DT, M.jumping > 0 ? 9 : 4 * DT);
  if (M.gyro) { const w = b.angvel(), e = cross(u, V(0, 1, 0)), want = V(e.x * 30e3 - w.x * 14e3, 0, e.z * 30e3 - w.z * 14e3), n = len(want);
    const t = mul(want, Math.min(1, 14e3 / (n || 1)) * DT), H = sub(M.H, t);                 // 14 kN m of torque, 6 kN m s of store
    if (len(H) < 6e3 || len(H) < len(M.H)) { M.H = H; b.applyTorqueImpulse(t, true); }
    if (M.contacts > 2) M.H = mul(M.H, 1 - .5 * DT); }
  if (u.y < .5) M.down += DT; else if (u.y > .8) M.down = 0;                                  // DOWN means tilted past 60 deg
  if (u.y < .88 && u.y >= .5 && len(b.angvel()) < .5) M.lean += DT; else if (u.y > .93 || u.y < .5) M.lean = 0;
  if (M.lean > .6) { const ax = norm(cross(u, V(0, 1, 0))), lim = (1 + Math.min(M.lean, 4) * .5) * m * G * c.foot[0];   // resting on a hull corner
    b.applyTorqueImpulse(mul(ax, clamp((1.2 - dot(b.angvel(), ax)) * m * 8 * (1 + M.lean), -lim, lim) * DT), true); }
  M.contacts = 0; M.load = 0; M.feet = [null, null, null, null];                                // feet: for the picture only
  if (M.down > .4) {
    if (M.down > W.bend.daze) { const ax = cross(u, V(0, 1, 0)), s = len(ax) || 1, a = s < .05 ? V(0, 0, 1) : mul(ax, 1 / s);
      const lim = (W.bend.getUp + Math.max(0, M.down - 4) * W.bend.getUpMore) * m * G * Math.max(c.half.x, c.foot[0]) * 1.1;
      const want = clamp((1.8 - dot(b.angvel(), a)) * m * 8 * (1 + Math.max(0, M.down - 3)), -lim, lim);
      b.applyTorqueImpulse(mul(a, want * DT), true); }
    if (u.y < .75) return; }
  // the pilot computer: the stick may change the wanted speed by 5 m/s2 only, and never ask for more than 2.5 m/s away from the real speed
  const e = sub(V(M.vdes.x, 0, M.vdes.z), M.vref), l = len(e), a = 5 * DT;
  M.vref = l > a ? add(M.vref, e, a / l) : V(M.vdes.x, 0, M.vdes.z);
  const gap = sub(V(v.x, 0, v.z), M.vref), gl = len(gap); if (gl > 2.5) M.vref = add(M.vref, gap, (gl - 2.5) / gl);
  // step to catch yourself: the feet run toward where the body is falling
  let o = mul(sub(V(v.x, 0, v.z), M.vref), .42); const reach = .7 * c.stand * .5, L = len(o); if (L > reach) o = mul(o, reach / L);
  const d = sub(o, M.foot), dl = len(d), stepv = 4 * DT; M.foot = dl > stepv ? add(M.foot, d, stepv / dl) : o;
  const k = m * G / .12 / 4, cd = .7 * 2 * Math.sqrt(k * m / 4), Fm = c.strength * m * G / 4, dn = mul(u, -1), hits = [], rays = [];
  const cast = hip => W.w.castRayAndGetNormal(new R.Ray(add(hip, u, .3), dn), c.max + .3, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, b);
  const pos = b.translation(), edge = Math.abs(pos.x) > W.arena.size.x / 2 - 6 || Math.abs(pos.z) > W.arena.size.z / 2 - 6;
  for (let i = 0; i < 4; i++) { const at = hipOf(M, i); let hip = add(add(b.translation(), rot(q, at)), M.foot), h = cast(hip);
    // + a foot that would stand inside a wall is pulled in under the hull, or stays up
    // (a thin wall can even lie between the hull and the foot: near the outer walls that is looked up)
    if (h && (h.timeOfImpact < .01 || (edge && W.w.castRay(new R.Ray(b.translation(), sub(hip, b.translation())), 1, true, R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS)))) { hip = add(b.translation(), rot(q, V(clamp(at.x, -.9 * c.half.x, .9 * c.half.x), at.y, clamp(at.z, -.9 * c.half.z, .9 * c.half.z)))); h = cast(hip); if (h && h.timeOfImpact < .01) h = null; }
    if (h) rays.push({ i, l: h.timeOfImpact - .3, P: add(hip, dn, h.timeOfImpact - .3), n: h.normal, on: W.on[h.collider.handle] ? null : h.collider.parent() }); }   // + on: the loose thing or machine under the foot
  // knees even out the ground, so the hull stays level on slopes and rubble
  let g = 0; for (const h of rays) g += h.P.y / rays.length;
  M.gy = M.gy == null || M.airborne ? g : M.gy + clamp(g - M.gy, -2.5 * DT, 2.5 * DT); M.airborne = !rays.length;
  for (const { i, l, P, n, on } of rays) { const rest = Math.max(.35, M.L0 + clamp(M.gy - P.y, -c.stand, .5)), vp = on ? sub(b.velocityAtPoint(P), on.velocityAtPoint(P)) : b.velocityAtPoint(P);
    let F = l > rest + .12 ? 0 : k * (rest + .12 - l) - cd * dot(vp, n);
    F = clamp(F, 0, Fm * M.leg[i]); M.load += F; M.feet[i] = { P, F }; if (F > 0) hits.push({ P, F, n, vp, on }); }      // legs push, never pull
  M.contacts = hits.length;
  // never push sideways harder than the stance can carry, nor harder than friction
  const hc = Math.max(.8, com.y - (b.translation().y - c.half.y - M.L0)), amax = .6 * G * (Math.min(...c.foot) + len(M.foot)) / hc * (low ? 1.6 : 1);
  for (const h of hits) { const r = sub(h.P, com), want = add(M.vref, cross(V(0, M.wdes, 0), r));
    let f = mul(sub(want, h.vp), m / hits.length / .15); f = sub(f, mul(h.n, dot(f, h.n)));
    const lim = Math.min(W.mu * h.F, amax * m / hits.length), fl = len(f); if (fl > lim) f = mul(f, lim / fl);
    const J = mul(add(f, mul(h.n, h.F)), DT); b.applyImpulseAtPoint(J, h.P, true);
    // + L1 for feet: what he stands on gets the same push the other way. A light thing takes at most FOOT m/s a step of it, the floor below it holds the rest
    if (h.on) h.on.applyImpulseAtPoint(mul(J, -Math.min(1, FOOT * h.on.mass() / (len(J) || 1))), h.P, true); }
}
