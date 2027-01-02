// One machine: its body in the world, and everything that can come off it.
import { R } from './physics.js';
import { V, add, sub, mul, dot, len, rot, yawQ, norm, clamp, rnd } from './vec.js';
import { AIR_T, G } from './laws.js';
import { CHASSIS, GUNS, GADGETS, FACES, GUN_HALF, LEG_HALF, SHIN, mountAt, plateHalf, plateAt, plateOut, plateKg } from './parts.js';

const LEGS_GROUP = 0x00020000;               // leg boxes are seen by slugs and touch nothing

/** things that must not be written into a save: they are looked up again by handle */
export const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: false, configurable: true });

export const up = M => rot(M.b.rotation(), V(0, 1, 0));
export const upY = M => { const q = M.b.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); };
/** in the air: no foot carries him and he does not lie on something either */
export const flying = M => M.contacts === 0 && M.rest < .12;
export const mountPoint = (M, slot) => add(M.b.translation(), rot(M.b.rotation(), mountAt(M.c, slot)));
export const col = (S, h) => S.w.getCollider(h);

export const newMachine = (S, cfg, place) => {
  const M = { id: cfg.id, team: cfg.team, place, driver: cfg.driver ?? 'player', script: cfg.script ?? null, at: cfg.at ?? null, joinAt: cfg.joinAt ?? 0,
    book: { ...cfg.book }, counters: [...(cfg.counters ?? [])], habits: cfg.habits ?? null, eager: cfg.eager ?? null, aimError: cfg.aimError ?? null, reloadX: cfg.reloadX ?? null,
    build: { chassis: cfg.chassis, roof: cfg.roof ?? null, belly: cfg.belly ?? null, gadget: cfg.gadget ?? null }, lives: 0, gone: true, dead: null, hurtBy: {}, h: null };
  hide(M, 'W', S); hide(M, 'b', null); hide(M, 'c', CHASSIS[cfg.chassis]);
  return M;
};

/** put a whole new machine into the world */
export function fit(S, M, pos, yaw) {
  const { chassis, roof, belly, gadget } = M.build, c = M.c = CHASSIS[chassis], h = c.half, w = S.w;
  const b = M.b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y + c.stand + h.y, pos.z).setRotation(yawQ(yaw)).setCanSleep(false));
  M.h = b.handle; S.byBody.set(M.h, M);
  const box = (half, at, kg) => w.createCollider(R.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(at.x, at.y, at.z).setMass(kg).setFriction(.45), b).handle;
  const plate = f => box(plateHalf(c, f), plateAt(c, f), plateKg(c, f));
  const left = plate('left'), right = plate('right'), hull = box(h, V(0, 0, 0), c.hull + (GADGETS[gadget]?.kg ?? 0)), front = plate('front'), rear = plate('rear');
  const pelvis = box(V(h.x * .8, .15, h.z * .8), V(0, -h.y - .1, 0), c.legs);
  M.part = { front, left, right, rear, hull, pelvis };
  M.guns = [roof, belly].map((name, i) => ({ name, col: name ? box(GUN_HALF, mountAt(c, i), GUNS[name].kg) : null, harm: 0, cd: 1, charge: 0, armed: false, was: false }));
  M.legCol = [0, 1, 2, 3].map(i => w.createCollider(R.ColliderDesc.cuboid(LEG_HALF, c.stand / 2 - .1, LEG_HALF)
    .setTranslation((i & 1 ? 1 : -1) * c.foot[0], -h.y - c.stand / 2, (i & 2 ? 1 : -1) * c.foot[1]).setDensity(0).setSensor(true).setCollisionGroups(LEGS_GROUP), b).handle);
  Object.assign(M, {
    // leg code (section 12)
    L0: c.stand, vdes: V(0, 0, 0), wdes: 0, vref: V(0, 0, 0), foot: V(0, 0, 0), H: V(0, 0, 0), down: 0, lean: 0, contacts: 0, jumping: 0, crouch: false, leg: [1, 1, 1, 1], gyro: gadget === 'gyro', gy: null, airborne: false, load: 0, rest: 0, lift: 0, sink: 0,
    // damage
    legHarm: [0, 0, 0, 0], plateHarm: { front: 0, left: 0, right: 0, rear: 0 }, coreHarm: 0, radHarm: 0, radiator: true,
    coreMax: S.bend.core[chassis], lastGun: null, lastPart: null,
    // heat, water, gadget
    T: AIR_T, locked: false, wet: 0, gadgetLeft: GADGETS[gadget]?.uses ?? 0,
    // where it is in its life
    gone: false, dead: null, born: S.t, target: null, weakUntil: -9, grab: 0, noGun: 0, crouchFor: 0, boltsAt: -99, still: null, lastBy: null, floor: 0, wasGadget: false,
    // what the tricks look at
    led: [], turned: [], brokenBy: {}, legBy: null, low: [], press: [], fell: false, stood: null, hop: null, bathing: null, lastTrick: null,
  });
  M.m = b.mass(); M.lives++;
  return M;
}

export function takeOut(S, M) { if (M.b) { S.byBody.delete(M.h); S.w.removeRigidBody(M.b); M.b = null; M.h = null; M.gone = true; } }

// ---------------------------------------------------------------- loose things

/** o = { shape, from, half, kg, p, q, v, w, gun, bolt } */
export function addLoose(S, o) {
  const d = R.RigidBodyDesc.dynamic().setTranslation(o.p.x, o.p.y, o.p.z).setRotation(o.q ?? yawQ(0));
  if (o.v) d.setLinvel(o.v.x, o.v.y, o.v.z);
  if (o.w) d.setAngvel(o.w);
  if (o.bolt) d.setCcdEnabled(true);
  const b = S.w.createRigidBody(d);
  S.w.createCollider(R.ColliderDesc.cuboid(o.half.x, o.half.y, o.half.z).setMass(o.kg).setFriction(o.shape === 'crate' ? .6 : .45), b);
  const L = { id: S.nextId++, shape: o.shape, from: o.from ?? null, team: o.team ?? null, half: o.half, kg: o.kg, gun: o.gun ?? null, bolt: o.bolt ?? null, born: S.t, hot: o.hot ?? 0, pv: V(0, 0, 0), clangAt: -9, h: b.handle };
  hide(L, 'b', b); S.byBody.set(L.h, L); S.loose.push(L);
  while (S.loose.length > S.maxLoose) { const i = S.loose.findIndex(q => !q.gun); dropLoose(S, S.loose[i < 0 ? 0 : i]); }
  return L;
}
export function dropLoose(S, L) { S.byBody.delete(L.h); S.w.removeRigidBody(L.b); S.loose.splice(S.loose.indexOf(L), 1); }

/** the common part of losing something: its box leaves the machine and becomes a body of its own with the same motion */
function letGo(S, M, handle, at, half, kg, shape, extra = {}) {
  const q = M.b.rotation(), p = add(M.b.translation(), rot(q, at)), v = M.b.velocityAtPoint(p), w = M.b.angvel();
  if (handle != null) S.w.removeCollider(col(S, handle), true);
  return addLoose(S, { shape, from: M.id, team: M.team, half, kg, p, q: { ...q }, v: add(v, rot(q, extra.push ?? V(0, 0, 0))), w: { ...w }, hot: 1, ...extra });
}
const broke = (S, M, part, L, by) => S.events.push({ type: 'break', t: S.t, id: M.id, part, looseId: L?.id ?? null, by: by ?? null });

export function loseGun(S, M, i, by) {
  const g = M.guns[i]; if (!g.name) return;
  const L = letGo(S, M, g.col, mountAt(M.c, i), V(GUN_HALF.x, GUN_HALF.y, .8), GUNS[g.name].kg, 'gun:' + g.name, { gun: g.name });
  Object.assign(g, { name: null, col: null, harm: 0, charge: 0, armed: false }); broke(S, M, i ? 'belly' : 'roof', L, by); return L;
}
/** speed = how fast it is thrown off. The machine gets the same push the other way. */
export function losePlate(S, M, f, speed, by, bolt = null) {
  const h = M.part[f]; if (h == null) return;
  const c = M.c, half = plateHalf(c, f), kg = plateKg(c, f), out = plateOut(f);
  const L = letGo(S, M, h, mul(plateAt(c, f), 1.15), half, kg, `plate:${f}:${M.build.chassis}`, { push: mul(out, speed), bolt });
  M.part[f] = null;
  M.b.applyImpulse(mul(rot(M.b.rotation(), out), -kg * speed), true);
  broke(S, M, f, L, by); return L;
}
export function loseLeg(S, M, i, by) {
  M.legBy = S.byId.get(by) && S.byId.get(by).team !== M.team ? by : M.legBy;
  if (M.leg[i] < 1) return;
  const c = M.c, kg = c.legs * SHIN, len = c.stand * .55;
  const x = i & 1 ? 1 : -1, z = i & 2 ? 1 : -1;
  const L = letGo(S, M, null, V(x * (c.foot[0] + .3), -c.half.y - c.stand * .6, z * (c.foot[1] + .3)), V(LEG_HALF, len / 2, LEG_HALF), kg, 'leg:' + M.build.chassis, { push: V(x * 1.5, 1, z * 1.5) });
  const p = col(S, M.part.pelvis); p.setMass(p.mass() - kg);
  M.leg[i] = S.bend.stump / (c.strength * M.b.mass() * G / 4);
  broke(S, M, 'leg' + i, L, by); return L;
}
export function loseRadiator(S, M, by) { if (M.radiator) { M.radiator = false; broke(S, M, 'radiator', null, by); } }

/** what stays of a wreck after its 4 s: guns and plates that were still on it, and five pieces of hull */
export function burst(S, M) {
  const n0 = S.events.length;
  for (let i = 0; i < 2; i++) loseGun(S, M, i, null);
  for (const f of FACES) losePlate(S, M, f, 2, null);
  S.events.length = n0;                                   // that is one burst, not six breaks
  const h = M.c.half, kg = M.c.hull / 5, q = M.b.rotation(), p = M.b.translation(), v = M.b.linvel(), ids = [];
  for (let i = 0; i < 5; i++) {
    const at = i < 4 ? V((i & 1 ? .5 : -.5) * h.x, 0, (i & 2 ? .5 : -.5) * h.z) : V(0, .3, 0), half = i < 4 ? V(h.x * .42, h.y * .7, h.z * .42) : V(.3, .3, .3);
    ids.push(addLoose(S, { shape: i < 4 ? `hull${i}:${M.build.chassis}` : 'core', from: M.id, team: M.team, half, kg: i < 4 ? kg : kg * .5, hot: 1,
      p: add(p, rot(q, at)), q: { ...q }, v: add(v, rot(q, V(at.x * 3, 2 + rnd(S) * 2, at.z * 3))), w: V(rnd(S) * 4 - 2, rnd(S) * 4 - 2, rnd(S) * 4 - 2) }).id);
  }
  S.events.push({ type: 'burst', t: S.t, id: M.id, p: V(p.x, p.y, p.z), looseIds: ids });
}

/** clamp a loose gun into an empty slot */
export function mount(S, M, i, L) {
  const at = mountAt(M.c, i), H = GUN_HALF, gun = L.gun;
  dropLoose(S, L);
  const c = S.w.createCollider(R.ColliderDesc.cuboid(H.x, H.y, H.z).setTranslation(at.x, at.y, at.z).setMass(GUNS[gun].kg).setFriction(.45), M.b);
  M.guns[i] = { name: gun, col: c.handle, harm: 0, cd: .5, charge: 0, armed: false, was: true };
  S.events.push({ type: 'mount', t: S.t, id: M.id, slot: i, gun });
}
