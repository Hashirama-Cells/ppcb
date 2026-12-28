// The recogniser of techniques. Every machine carries a ledger of its last 12 shoves, every slug a list of what it touched.
// A trick is a test on those records, never on a button and never a rule that changes the fight.
import { V, dot, len } from './vec.js';
import { up, flying } from './machine.js';
import { G, DT } from './laws.js';
import { GUNS, FACES, plateMm, GADGETS } from './parts.js';

export const BIG = 8e3;             // kg m/s: a big shove
const RECENT = 1.6;                 // s
const FAST = 1.25;                  // times what his legs can do
const POT = 4e3;                    // kg m/s: a shell that lands near enough to matter

/** the trick book: name, the sentence of science, the counter. The game shows these texts as they are */
export const TRICKS = {
  'BACK FOOT': { says: 'His own gun was already pushing him over. You finished the job.', counter: 'Crouch before you fire, or tap.', knocks: true },
  'KICK HOP': { says: 'The gun throws you up as hard as it throws the slug down.', counter: 'Shoot him in the air or as he lands.' },
  'CATCH': { says: 'You fired the way you were falling, and the kick stood you up.', counter: 'Bait the gun out, then hit.' },
  'FLOOR KICK': { says: 'The ground took the slug and pushed you back.', counter: 'Stand at his belly side and wait.' },
  'DIAMOND': { says: 'A slanted plate is thicker along the slug\'s path.', counter: 'Walk round him. Shoot legs and guns.' },
  'CAROM': { says: 'Only the push into the plate is lost. The rest flies on.', counter: 'Do not queue behind a friend.' },
  'SKIPPER': { says: 'At a flat angle the floor takes only the downward speed.', counter: 'Hop, or keep a crate in front.' },
  'THE BEND': { says: 'At a shallow angle the steel only turns the slug, so it keeps over half its speed.', counter: 'Leave the wall. It works both ways.' },
  'TOP-HEAVY': { says: 'Less weight below, same kick above.', counter: 'Crouch, or tap.', knocks: true },
  'ONE-TWO': { says: 'The second push came before his feet caught the first.', counter: 'Crouch. Keep the bad leg away.', knocks: true },
  'COLD BATH': { says: 'Water takes heat away far faster than air.', counter: 'DEPTH CHARGE.' },
  'DEPTH CHARGE': { says: 'Water hardly squeezes, so it passes the blast on.', counter: 'Bathe two seconds, not five.' },
  'CLAY PIGEON': { says: 'In the air nothing holds him.', counter: 'Hop behind cover.', knocks: true },
  'BOLT LEAP': { says: 'Same push, half the weight.', counter: 'Any gun goes through him now.' },
  'GEYSER': { says: 'Water hardly squeezes, so your own shell lifts you.', counter: 'DEPTH CHARGE him while he crouches.' },
  'HAMSTRING': { says: 'Two legs cannot hold up what four carried.', counter: 'Crouch and walk. Low down, two are enough.', knocks: true },
  'POT PRESS': { says: 'The next shove came before his legs carried again.', counter: 'Come up crouched.', knocks: true },
  'LOW GUARD': { says: 'Low weight on wide feet: the push has a short lever.', counter: 'He is slow. Go round behind him.' },
  'RECOIL RUN': { says: 'The kick pushed the way you were already running.', counter: 'His guns are empty now. Chase him.' },
};
export const TRICK_NAMES = Object.keys(TRICKS);

/** what a trick is done with: [slot or 'any', guns], or a gadget. A rival who learned it screws on what he lacks */
const NEEDS = { 'BACK FOOT': ['any', 'breaker'], 'KICK HOP': ['belly', 'breaker'], 'CATCH': ['roof', 'breaker'], 'FLOOR KICK': ['roof', 'breaker'], 'CAROM': ['any', 'needle', 'breaker'], 'SKIPPER': ['any', 'needle', 'breaker'], 'THE BEND': ['any', 'needle', 'breaker'], 'ONE-TWO': ['roof', 'breaker'], 'DEPTH CHARGE': ['any', 'mortar'], 'CLAY PIGEON': ['any', 'breaker'], 'BOLT LEAP': ['belly', 'breaker'], 'GEYSER': ['belly', 'mortar'], 'HAMSTRING': ['any', 'needle', 'mortar', 'breaker'], 'POT PRESS': ['any', 'mortar'], 'RECOIL RUN': ['roof', 'breaker'] };
export function equip(build, trick) {
  const b = { ...build }, [slot, ...guns] = NEEDS[trick] ?? []; if (trick === 'BOLT LEAP') b.gadget = 'bolts'; if (trick === 'ONE-TWO') b.belly = 'breaker';
  if (slot && !(slot === 'any' ? guns.includes(b.roof) || guns.includes(b.belly) : guns.includes(b[slot]))) b[slot === 'any' ? 'roof' : slot] = guns[0];
  return b;
}

function done(S, name, id, victim = null) {
  if (id == null) return;
  S.events.push({ type: 'trick', t: S.t, id, name, victim, first: false });     // `first` is filled in by the game, which owns the book
  S.trickCount[name] = (S.trickCount[name] ?? 0) + 1;
  const me = S.byId.get(id), foe = victim == null ? null : S.byId.get(victim);
  me.lastTrick = { name, t: S.t };
  if (me.driver === 'player' && foe && TRICKS[name].knocks) remember(foe, name, 1e6);
}
/** what the player's tricks did to a rival. learn() reads it after the fight */
const remember = (foe, name, joules) => { foe.hurtBy[name] = (foe.hurtBy[name] ?? 0) + joules; };

function note(S, M, by, J, slot, who, more = {}) {
  M.led.push({ t: S.t, by, J: V(J.x, J.y, J.z), size: len(J), slot, who, up: up(M).y, airborne: flying(M), ...more });
  if (M.led.length > 12) M.led.shift();
}

// ---------------------------------------------------------------- called while things happen

export function onShot(S, M, slot, dir, J, s) {
  const u = up(M);
  if (J > 500) note(S, M, 'own', V(-dir.x * J, -dir.y * J, -dir.z * J), slot, M.id, { down: u.y < .5, rights: -(dir.x * u.x + dir.z * u.z) < 0, dirY: dir.y });
  if (S.ms.length) s.fromDown = u.y < .5;
}

export function onHit(S, M, s, r, z, joules) {
  const by = s.team === M.team ? 'friend' : 'foe', shooter = S.byId.get(s.owner);
  if (len(r.J) > 300) note(S, M, by, r.J, 0, s.owner);
  if (M.dead != null || by === 'friend') return;
  if (len(r.J) > BIG && M.crouch && M.crouchFor > 1.5 && !M.fell) { M.low = M.low.filter(q => S.t - q.t < 8); M.low.push({ t: S.t, who: s.owner }); }
  if (shooter?.driver === 'player' && joules && shooter.lastTrick && S.t - shooter.lastTrick.t < 3 && !TRICKS[shooter.lastTrick.name].knocks) remember(M, shooter.lastTrick.name, joules);
  const heavy = GUNS[s.gun].m > .5, before = s.touched.slice(0, -1);        // the last entry is this hit itself
  if (heavy && before.length) {
    const last = before.at(-1), skips = before.filter(x => x.kind === 'steel').length;
    let name = null;
    if (skips >= 4) name = 'THE BEND';
    else if (r.result === 'in' && last.kind === 'machine' && last.id !== M.id) name = 'CAROM';
    else if (r.result === 'in' && last.kind === 'ground') name = 'SKIPPER';
    if (name) { done(S, name, s.owner, M.id); if (shooter?.driver === 'player') remember(M, name, joules); }
  }
  if (heavy && z.face && r.result !== 'in' && r.square > plateMm(M.c, z.face)) {       // DIAMOND: square on, this one would have gone in
    M.turned = M.turned.filter(t => S.t - t < 4); M.turned.push(S.t);
    if (M.turned.length >= 2 && S.t - (M.diamondAt ?? -99) > 8) { M.turned = []; M.diamondAt = S.t; done(S, 'DIAMOND', M.id, s.owner); }
  }
}

export function onBlast(S, M, s, J, wet) {
  const mine = s && s.owner === M.id, by = mine ? 'blast' : s && s.team !== M.team ? 'foe' : 'friend';
  if (len(J) > 300) note(S, M, by, J, 0, s?.owner ?? null, { blast: true, wet });
  if (by === 'foe' && M.fell && M.dead == null && len(J) > POT) {                    // POT PRESS: shell after shell from the same machine while he lies or gets up
    M.press = M.press.filter(q => q.who === s.owner && S.t - q.t < 5); M.press.push({ t: S.t, who: s.owner });
    if (M.press.length >= 2 && S.t - (M.pressAt ?? -99) > 12) { M.press = []; M.pressAt = S.t; done(S, 'POT PRESS', s.owner, M.id); } }
  if (by === 'foe' && wet && M.dead == null && len(J) >= 20e3 && S.t - (M.depthAt ?? -99) > 5) { M.depthAt = S.t; done(S, 'DEPTH CHARGE', s.owner, M.id); if (S.byId.get(s.owner)?.driver === 'player') remember(M, 'DEPTH CHARGE', .5e6); }
}
export const onBoltHit = (S, M, J, who) => { if (len(J) > 300) note(S, M, S.byId.get(who)?.team === M.team ? 'friend' : 'foe', J, 0, who, { bolt: true }); };
export const onSquirt = M => { if (M.bathing) M.bathing.T0 -= GADGETS.tank.cools; };                     // that heat went into the tank, not the bath

// ---------------------------------------------------------------- called once a step for every machine, after the world has moved

export function watch(S, M) {
  if (M.gone || M.dead != null) return;
  const u = up(M).y, big = M.led.filter(e => e.size > BIG && S.t - e.t < RECENT), standing = u > .85 && M.contacts > 2;
  if (M.contacts > 0 && M.gy != null) M.floor = M.gy;

  // going down
  if (u < .5 && !M.fell) { M.fell = true; fall(S, M, big); }
  if (M.fell && standing && u > .9) { M.fell = false; S.events.push({ type: 'up', t: S.t, id: M.id }); }

  // CATCH: hit, own shot that pushes back upright, upright again without having gone down
  for (const e of big) if (e.by === 'own' && !e.used) {
    if (!e.down && e.up < .985 && e.rights && u > .98 && !M.fell && big.some(f => f.by === 'foe' && f.t <= e.t && e.t - f.t < 1.2)) { e.used = true; done(S, 'CATCH', M.id, big.find(f => f.by === 'foe').who); }
    if (e.down && e.dirY < -.7 && standing) { e.used = true; done(S, 'FLOOR KICK', M.id); }
  }

  // KICK HOP and BOLT LEAP, judged at the top of the flight
  const judge = () => {
    const H = M.hop; if (H.told || H.top < 1.2) return; H.told = true;
    if (M.led.some(e => e.by === 'own' && e.size > BIG && e.dirY < -.86 && S.t - e.t < RECENT + .4)) done(S, S.t - M.boltsAt < 8 && H.top > 2.5 ? 'BOLT LEAP' : 'KICK HOP', M.id);
    else if (M.led.some(e => e.by === 'blast' && e.wet && e.size > BIG && e.J.y > .5 * e.size && S.t - e.t < RECENT + .4)) done(S, 'GEYSER', M.id);
    if (H.top > 8.2) S.events.push({ type: 'odd', t: S.t, id: M.id, why: 'higher than anything tried', ledger: M.led.slice() });
  };
  if (M.contacts > 0) { if (M.hop) judge(); M.hop = null; }
  else {
    const clear = M.b.translation().y - M.c.half.y - M.c.max - M.floor;
    M.hop ??= { top: -9, told: false }; M.hop.top = Math.max(M.hop.top, clear);
    if (clear < M.hop.top - .02) judge();
  }

  // LOW GUARD: two big hits in one crouch, and he still stands
  if (M.low.length && (M.fell || !M.crouch)) M.low = [];
  if (M.low.length >= 2 && S.t - M.low.at(-1).t > .8 && u > .9) { const who = M.low.at(-1).who; M.low = []; if (S.t - (M.lowAt ?? -99) > 20) { M.lowAt = S.t; done(S, 'LOW GUARD', M.id, who); } }

  // RECOIL RUN: on his feet, running, and his own kick made him faster than legs can
  if (M.contacts > 0 && !M.fell && S.t - (M.ranAt ?? -99) > 10) {
    const v = M.b.linvel(), sp = Math.hypot(v.x, v.z), mv = M.in.move, along = (x, z) => (x * v.x + z * v.z) / (sp * Math.hypot(x, z) || 1);
    if (sp > FAST * M.c.speed && Math.hypot(mv.x, mv.z) > .6 && along(mv.x, mv.z) > .7) { const own = big.filter(e => e.by === 'own' && !e.down && e.up > .85 && S.t - e.t < 1 && along(e.J.x, e.J.z) > .7);
      if (own.length && !M.led.some(e => e.by !== 'own' && e.size > 2e3 && S.t - e.t < RECENT)) { M.ranAt = S.t; done(S, 'RECOIL RUN', M.id); } } }

  // COLD BATH
  if (M.crouch && M.wet > .25) {
    M.bathing ??= { t0: S.t, T0: M.T, told: false };
    if (!M.bathing.told && S.t - M.bathing.t0 < 6 && M.bathing.T0 - M.T >= 30) { M.bathing.told = true; done(S, 'COLD BATH', M.id); }
  } else if (M.wet < .1) M.bathing = null;
}

function fall(S, M, big) {
  const foe = big.filter(e => e.by === 'foe'), hit = foe.at(-1), own = big.filter(e => e.by === 'own' && e.slot === 0).at(-1);
  const anyHit = M.led.some(e => e.by !== 'own' && e.size > 500 && S.t - e.t < RECENT), plates = Object.values(M.brokenBy);
  const player = foe.find(e => S.byId.get(e.who)?.driver === 'player');
  let why = 'bump', by = hit?.who ?? null;
  const back = foe.find(f => own && f.t - own.t >= -.05 && f.t - own.t <= .5);
  const pair = foe.some((e, i) => i && e.t - foe[i - 1].t <= .5);
  if (back) { why = 'BACK FOOT'; by = back.who; }
  else if (pair) { why = 'ONE-TWO'; by = (player ?? hit).who; }
  else if (hit?.airborne) why = 'CLAY PIGEON';
  else if (!anyHit && own && plates.length) { why = 'TOP-HEAVY'; by = plates.at(-1); }
  else if (!hit && M.legBy != null && M.leg.filter(x => x < 1).length >= 2) { why = 'HAMSTRING'; by = M.legBy; }
  else if (hit) why = 'hit';
  else if (big.some(e => e.by === 'own')) why = 'own kick';
  else if (anyHit) why = 'shove';
  S.events.push({ type: 'down', t: S.t, id: M.id, by, why });
  if (TRICKS[why]) done(S, why, by, M.id);
  else if (why === 'bump' && !nearSlope(S, M)) S.events.push({ type: 'odd', t: S.t, id: M.id, why: 'fell without a shove', ledger: M.led.slice() });
}
const nearSlope = (S, M) => { const w = S.arena.water, p = M.b.translation(); return !!w && Math.abs(p.x) < w.x + 2 && Math.abs(p.z) < w.z + 2; };

// ---------------------------------------------------------------- after a fight: rivals learn

export const RIVAL_BOOK = 3, FIRST_SKILL = .3, SKILL_STEP = .2;
/**
 * rivals: { [id]: { book: {trick: skill 0..1}, counters: [trick], fails: {trick: n} } }, only those who were in the fight.
 * report: what sim.report() returned. lost: how many fights in a row the player has now lost.
 * Returns { rivals, lesson: null | { rival, trick, kind: 'trick' | 'counter' } }. The input is not changed.
 */
export function learn(rivals, report, lost = 0) {
  const out = structuredClone(rivals); let best = null;
  for (const [id, r] of Object.entries(out)) {
    r.book ??= {}; r.counters ??= []; r.fails ??= {};
    for (const [trick, n] of Object.entries(report.used[id] ?? {})) if (trick in r.book) { if (n.worked) r.book[trick] = Math.min(1, r.book[trick] + SKILL_STEP * n.worked); if (n.failed) r.fails[trick] = (r.fails[trick] ?? 0) + n.failed; }
    for (const [trick, joules] of Object.entries(report.hurt[id] ?? {})) if (!best || joules > best.joules) best = { id, trick, joules };
  }
  let lesson = null;
  if (lost >= 2) { const [, r] = Object.entries(out).sort((a, b) => Object.keys(b[1].book).length - Object.keys(a[1].book).length)[0] ?? []; const t = r && Object.keys(r.book).at(-1); if (t) delete r.book[t]; }
  else if (best) {
    const r = out[best.id];
    if (best.trick in r.book) { if (!r.counters.includes(best.trick)) r.counters.push(best.trick); lesson = { rival: best.id, trick: best.trick, kind: 'counter' }; }
    else {
      if (Object.keys(r.book).length >= RIVAL_BOOK) { const worst = Object.keys(r.book).sort((a, b) => (r.fails[b] ?? 0) - (r.fails[a] ?? 0))[0]; delete r.book[worst]; delete r.fails[worst]; }
      r.book[best.trick] = FIRST_SKILL; lesson = { rival: best.id, trick: best.trick, kind: 'trick' };
    }
  }
  return { rivals: out, lesson };
}
