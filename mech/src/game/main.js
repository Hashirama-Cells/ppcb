// Puts it together: start, garage, fight, end, and the clock that drives simulation and picture.
import { createSim, initPhysics, learn, equip, CHASSIS, GUNS, TRICKS, TRICK_NAMES, DEFAULT_BUILDS } from '../sim/sim.js';
import { firstFight, normalFight, nextLevels } from '../sim/fights.js';
import { createView } from './view.js';
import { createCamera } from './camera.js';
import { createInput, onButton } from './input.js';
import { createHud } from './hud.js';
import { createSound } from './sound.js';
import { createYard, createSheet, rivalName } from './ui.js';
import { load, store, open } from './save.js';
import { Tape } from './tape.js';
import { PAINTS, GUN_COLOUR, HEX } from './look.js';
import { MARK } from './fx.js';
import { BADGES } from './signs.js';

const { min, max, abs, hypot, atan2, sin, cos, PI, random } = Math, DT = 1 / 60, YOU = 'you', $ = s => document.querySelector(s), clamp = (x, a, b) => max(a, min(b, x));
const say = t => { $('#boot').classList.remove('gone'); $('#boot').classList.add('bad'); $('#say').textContent = t; $('#boot').onclick = () => location.reload(); };
const testing = location.hash === '#test', S = load(), calm = matchMedia('(prefers-reduced-motion: reduce)');
let view, cam, input, hud, sound, yard, sheet, G = null, mode = 'boot', replay = null, garage = null, raf = 0, last = 0;
const buzz = ms => { if (S.set.buzz && !testing) try { navigator.vibrate?.(ms); } catch { /* not allowed */ } };
const keep = () => store(S);

// ---------------------------------------------------------------- the fight

const looksOf = ms => Object.fromEntries(ms.map(m => { const k = BADGES.findIndex(b => b.id === m.id); return [m.id, k >= 0 ? { badge: MARK.badge + k, chalk: S.lesson?.rival === m.id && S.lesson.kind === 'trick' ? MARK.chalk + TRICK_NAMES.indexOf(S.lesson.trick) : null } : { badge: MARK.mate + (m.id === YOU ? 0 : +m.id.slice(-1)), paint: m.id === YOU ? PAINTS[S.paint] : null }]; }));
function setup(seed) {
  if (S.fights === 0) { const to = { foe1: 'gull', foe2: 'urchin', foe3: 'squid' }, c = firstFight(seed); return { ...c, machines: c.machines.map(m => ({ ...m, id: to[m.id] ?? m.id })) }; }
  // whoever learned something last time comes back with it; the others take turns
  const all = Object.keys(S.rivals), first = S.lesson ? [S.lesson.rival] : [], rest = all.filter(k => !first.includes(k)).map((k, i) => [k, (S.last.includes(k) ? 1 : 0) + ((seed * (i + 3) * 7919) % 97) / 100]).sort((a, b) => a[1] - b[1]).map(q => q[0]), ids = [...first, ...rest].slice(0, 3); S.last = ids;
  const pupil = S.lesson?.kind === 'trick' ? S.lesson : null;
  // he brings the parts his tricks need, and the one he learned last he wants to show at once
  const foes = ids.map((id, i) => { const r = S.rivals[id], eager = pupil?.rival === id ? pupil.trick : null, tricks = [...Object.keys(r.book).filter(t => t !== eager), ...(eager ? [eager] : [])]; return { id, driver: S.levels[i], ...tricks.reduce(equip, r.build), book: { ...r.book }, counters: r.counters, eager }; });
  // the hop is worth seeing once: after three fights without one, somebody shows it
  if (S.hops === 0 && S.fights >= 3) { const f = foes.find(q => q.chassis !== 'slab' && !q.eager) ?? foes.at(-1); f.belly = 'breaker'; f.book['KICK HOP'] = .8; }
  return normalFight({ seed, build: S.builds[S.slot], foes, lost: S.lost });
}
function fight(seed) {
  drop(); sheet.hide(); if (!open(S, S.builds[S.slot].chassis)) S.slot = 0;
  const cfg = setup(seed ?? 1 + (random() * 1e9 | 0)), sim = createSim(cfg), tape = new Tape(); tape.push(sim); const f = tape.push(sim);
  G = { sim, cfg, tape, looks: looksOf(cfg.machines), first: S.fights === 0, falling: calm.matches ? .01 : .55, acc: 0, freeze: 0, froze: -9, slow: 1, slowTo: -9, lock: null, clip: null, mark: null, tricks: {}, signAt: -9, told: {}, shown: -9, killer: null, begun: 0, ending: 0, t: 0, moved: 0, legs: 0, hands: {}, build: null, aim: null, stopped: false };
  view.reset('lido', G.looks); const me = f.machines[0]; hud.reset(); cam.start(me.p, me.team ? -PI / 2 : G.first ? PI : PI / 2); $('#yard').hidden = true; $('#hud').hidden = false; input.on(true); for (const k of ['legs', 'gadget']) input.el[k].classList.toggle('none', G.first); mode = 'fight'; sound.horn(); hud.clock(cfg.limit.time, [0, 0]);
}
function drop() { if (G) { G.sim.free(); G = null; } if (garage) { garage.sim.free(); garage = null; } replay = null; sound.quiet(); input.on(false); $('#hud').hidden = true; }

const mine = f => f.machines.find(m => m.id === YOU), foesOf = f => f.machines.filter(m => m.team === 1 && m.alive && m.p.y > -40);
function step() {
  const f0 = G.tape.back(0), me = mine(f0); if (G.lock && !f0.machines.some(m => m.id === G.lock && m.alive)) G.lock = null;
  const I = input.read(DT, cam.forward, me, G.lock); if (G.first && !G.legs) I.crouch = false; if (G.build) { I.build = G.build; if (me.alive && G.wasDead) G.build = null; } G.wasDead = !me.alive;
  G.sim.step({ [YOU]: I }); const f = G.tape.push(G.sim); view.step(f); for (const e of f.events) { happen(e, f); view.event(e, f); sound.event(e, f, YOU); }
  G.moved += hypot(I.move.x, I.move.z) * DT; if (G.mark && G.tape.n >= G.mark.at) { G.clip = G.tape.cut(280); G.mark = null; }
}
const halt = s => { if (!calm.matches && G.t - G.froze > .4) { G.freeze = s; G.froze = G.t; } }, slowly = (rate, s) => { if (!calm.matches) { G.slow = rate; G.slowTo = G.t + s; } };
const best = (score, wait = 70) => { if (score > (G.score ?? 0) && G.tape.n > 200) { G.score = score; G.mark = { at: G.tape.n + wait }; } };
const shake = k => { if (S.set.shake && !calm.matches) cam.hit(k); };

/** what the game does about an event: stops, slow time, signs, the notebook */
function happen(e, f) {
  const me = mine(f), big = e.gun === 'breaker';
  switch (e.type) {
    case 'shot': if (e.id === YOU) { if (e.J > 5e3) { shake(.32 * e.J / 23100); buzz(12); } } break;
    case 'hit': if (e.target === YOU) { shake(clamp(e.J / 23100, .08, 1) * .85); if (e.J > 500) { const by = f.machines.find(m => m.id === e.by); if (by) hud.sting(atan2(by.p.x - me.p.x, by.p.z - me.p.z) * -1 + cam.yaw); } if (big) halt(e.result === 'stop' ? .045 : .03); } else if (e.by === YOU && big) halt(e.result === 'stop' ? .045 : e.result === 'in' ? .03 : 0); break;
    case 'blast': { const d = hypot(e.p.x - me.p.x, e.p.y - me.p.y, e.p.z - me.p.z); if (d < 14) shake(.7 * (1 - d / 14)); break; }
    case 'break': if (e.id === YOU || e.by === YOU) { halt(.07); buzz(25); } break;
    case 'down': if (e.id === YOU || e.by === YOU) { slowly(.5, .25); buzz(e.id === YOU ? 40 : 15); if (e.by === YOU) best(30); if (e.id === YOU) shake(.5); } break;
    case 'wreck': if (e.id === YOU) { slowly(.6, .4); buzz(60); shake(1); input.clear(true, true); G.killer = { by: e.by === YOU ? null : e.by, gun: e.gun, part: e.part }; hud.why(e.gun ? G.killer : null); } else if (e.by === YOU) { halt(.09); slowly(.6, .4); shake(.5); buzz(30); best(50); } break;
    case 'trick': trick(e, f); break;
    case 'try': tries(e, f); break;
    case 'odd': odd(e); break;
    case 'over': G.ending = .001; best(10, 20); break;
  }
  if (e.type === 'trick' && e.name === 'KICK HOP') S.hops++;
}
function trick(e, f) {
  if (e.id === YOU) { const first = e.first = !S.book[e.name]; S.book[e.name] = (S.book[e.name] ?? 0) + 1; G.tricks[e.name] = (G.tricks[e.name] ?? 0) + 1; best(first ? 100 : 60);
    if (first) { hud.sign(e.name, TRICKS[e.name].says, '', { time: 2.4 }); slowly(.35, .6); S.fresh = true; keep(); sound.trick(true); G.signAt = G.t; } else if (!hud.signBusy && G.t - (G.told[e.name] ?? -99) > 10) { G.told[e.name] = G.t; hud.sign(e.name, '', '', { little: true, time: .9 }); sound.trick(false); } return; }
  const r = S.rivals[e.id]; if (!r || e.victim !== YOU || hud.signBusy || G.t - G.signAt < 4) return; const from = e.name in r.book; if (!from && !TRICKS[e.name].knocks) return;
  hud.sign(e.name, '', from ? `${rivalName(e.id)} has it from you` : rivalName(e.id), { little: true, theirs: true, time: 1.3 }); G.signAt = G.t;
}
/** the rival who learned from you last time goes for that very trick, in sight and not far away: say so, worked or not */
function tries(e, f) {
  if (!S.lesson || S.lesson.kind !== 'trick' || e.id !== S.lesson.rival || e.name !== S.lesson.trick || hud.signBusy || G.t - G.shown < 20 || G.t - G.signAt < 2) return;
  const r = f.machines.find(m => m.id === e.id), me = mine(f), s = r && view.screen(r.p); if (!r?.alive || !me.alive || !s.front || s.x < 0 || s.x > innerWidth || s.y < 0 || s.y > innerHeight || hypot(r.p.x - me.p.x, r.p.z - me.p.z) > 32) return;
  hud.sign(e.name, '', `${rivalName(e.id)} has it from you`, { little: true, theirs: true, time: 1.6 }); G.signAt = G.shown = G.t;
}
/** things no trick explains go into a small local log, for later naming */
function odd(e) { if (e.id !== YOU) return; try { const k = 'equal-and-opposite-odd', l = JSON.parse(localStorage.getItem(k) ?? '[]'); l.push({ why: e.why, t: e.t, ledger: e.ledger }); localStorage.setItem(k, JSON.stringify(l.slice(-10))); } catch { /* no storage */ } }

/** one picture of the fight. dt in real seconds */
function fightFrame(dt) {
  G.t += dt; const drops = {}; hud.tick(dt);
  if (G.falling > 0) { G.falling = max(0, G.falling - dt); if (!G.falling) { const f = G.tape.back(0); for (const m of f.machines) if (m.p.y > -40) view.event({ type: 'return', id: m.id }, f); sound.event({ type: 'return', id: YOU }, f, YOU); shake(.5); } }
  else { let rate = G.t < G.slowTo ? G.slow : 1; if (G.ending) rate = calm.matches ? 1 : .3; if (G.freeze > 0) { G.freeze -= dt; rate = 0; } G.acc += dt * rate; let n = 0; while (G.acc >= DT && n < 5) { G.acc -= DT; n++; step(); } if (n === 5) G.acc = 0; }
  if (G.falling > 0) for (const m of G.cfg.machines) drops[m.id] = 15 * (G.falling / .55) ** 1.4;
  const a = G.tape.back(1), b = G.tape.back(0), k = clamp(G.acc / DT, 0, 1), me = mine(b), hull = view.place(YOU) ?? me.p, foe = me.alive && b.machines.find(m => m.id === (G.lock ?? me.target) && m.alive);
  const by = !me.alive && G.killer?.by && b.machines.find(m => m.id === G.killer.by && m.alive), eye = foe || by, fh = eye && (view.place(eye.id) ?? eye.p);     // wrecked: look at who did it
  cam.follow(dt, { x: hull.x, y: hull.y - (drops[YOU] ?? 0) - CHASSIS[me.chassis].half.y - CHASSIS[me.chassis].stand, z: hull.z }, fh || null, { down: me.down, airborne: me.airborne });
  const o = { drops, rings: [], arrows: [], aims: {} }; if (G.falling <= 0) overlay(o, b, me, foe); view.draw(a, b, k, dt, o); view.camera.updateMatrixWorld();
  tell(dt, b, me, foe); sound.listen(cam.at, cam.forward);
  if (G.ending && (G.ending += dt) > 1.15) finish();
}
const floorOf = m => { let y = 0; for (const f of m.feet) y += f.y / 4; return m.airborne ? max(-1.6, abs(m.p.x) < 9 && abs(m.p.z) < 8 ? -.12 : 0) : max(y, m.wet > 0 ? -.12 : -9); };
function overlay(o, b, me, foe) {
  const held = input.held(), flick = input.takeFlick(), tap = input.takeTap(), foes = foesOf(b); G.aim = null; o.aims[YOU] = [null, null];
  if (flick && foes.length > 1) { const at = foe ? view.screen(foe.p).x : innerWidth / 2, l = foes.map(m => ({ id: m.id, d: (view.screen(m.p).x - at) * flick })).filter(q => q.id !== foe?.id).sort((p, q) => (p.d > 0 ? p.d : 1e5 - p.d) - (q.d > 0 ? q.d : 1e5 - q.d)); if (l[0]) { G.lock = l[0].id; sound.click(); } }
  if (tap) { let bd = 70; for (const m of foes) { const s = view.screen(m.p); const d = hypot(s.x - tap.x, s.y - tap.y); if (s.front && d < bd) { bd = d; G.lock = m.id; } } if (bd < 70) sound.click(); }
  if (held && me.alive && me.guns[held.slot] && !held.out && !(held.slot === 0 && me.moment)) { const p = G.sim.preview(YOU, held.slot, { target: G.lock, rung: held.rung, swing: held.swing, full: me.guns[held.slot] === 'breaker' ? me.charge[held.slot] >= .999 : true }); if (p.path.length > 1) { const q = p.path[0], r = p.path[1], l = hypot(r.x - q.x, r.y - q.y, r.z - q.z) || 1, J = hypot(p.kick.x, p.kick.y, p.kick.z); G.aim = p; const d = { x: (r.x - q.x) / l, y: (r.y - q.y) / l, z: (r.z - q.z) / l }; o.aims[YOU][held.slot] = d; o.path = { pts: [{ x: q.x + d.x * 1.3, y: q.y + d.y * 1.3, z: q.z + d.z * 1.3 }, ...p.path.slice(1)], hex: p.verdict === 'in' ? HEX.sun : p.verdict === 'none' ? '#FFF4DC' : '#FFB9A0' }; if (J > 3e3) o.arrows.push({ p: q, d: { x: p.kick.x / J, y: p.kick.y / J, z: p.kick.z / J }, len: 1.2 + J / 23100 * 2.4, hex: '#FF4B1F' }); } }
  if (foe) { const y = floorOf(foe) + .06; o.rings.push({ x: foe.p.x, y, z: foe.p.z, r: 2.5, hex: HEX.sun, a: .8, width: .07, square: 1, dashes: G.lock ? 0 : 8 }); }
  G.danger = 0; for (const m of foes) { const y = floorOf(m) + .07; if (m.weak) o.rings.push({ x: m.p.x, y, z: m.p.z, r: 3, hex: '#FFFFFF', a: 1, width: .22 }); for (let i = 0; i < 2; i++) if (m.guns[i] === 'breaker' && m.charge[i] > .05) { o.rings.push({ x: m.p.x, y, z: m.p.z, r: 2.1, hex: '#FF4B1F', a: .9, width: .14, part: m.charge[i] }); if (m.target === YOU && hypot(m.p.x - me.p.x, m.p.z - me.p.z) < 30) G.danger = max(G.danger, m.charge[i]); } }
  if (me.alive && G.danger) o.rings.push({ x: me.p.x, y: floorOf(me) + .07, z: me.p.z, r: 4.4 - 2 * G.danger, hex: '#FF4B1F', a: .95, width: .09 + .1 * G.danger });
  G.near = null; if (me.alive && me.guns.some(g => !g)) for (const l of b.loose) if (l.gun) { const d = hypot(l.p.x - me.p.x, l.p.z - me.p.z); if (d < 18) { o.rings.push({ x: l.p.x, y: max(l.p.y - .5, -1.5) + .1, z: l.p.z, r: 1.6 + .15 * sin(G.t * 7), hex: GUN_COLOUR[l.gun], a: .95, width: .14, dashes: 6 }); if (d < 3.2) G.near = l; } }
  if (me.grab > 0) o.rings.push({ x: me.p.x, y: floorOf(me) + .08, z: me.p.z, r: 3, hex: HEX.sun, a: 1, width: .13, part: me.grab });
}
/** buttons, bars, signs and hands */
function tell(dt, b, me, foe) {
  const lim = G.cfg.limit.time, held = input.held(); hud.clock(lim - b.t, b.wrecks, b.sudden); if (lim - b.t < 5.02 && lim - b.t > 0 && Math.ceil(lim - b.t) !== G.tick) { G.tick = Math.ceil(lim - b.t); sound.warn(); }
  if (G.dead !== !me.alive) { G.dead = !me.alive; $('#touch').classList.toggle('dead', G.dead); } hud.buttons(me, held, me.moment); hud.self(me); hud.heat(me);
  if (foe) { const c = CHASSIS[foe.chassis], s = view.screen({ x: foe.p.x, y: foe.p.y + c.half.y + 1.5, z: foe.p.z }); const inside = s.front && s.x > 10 && s.x < innerWidth - 10 && s.y > 60 && s.y < innerHeight - 60; if (inside) s.y = max(s.y, 108); hud.mark(inside ? s : null, held && G.aim ? (G.aim.target ? G.aim.verdict : 'none') : 'none', foe.core); } else hud.mark(null);
  // foes outside the picture
  const out = [], W = innerWidth, H = innerHeight; if (me.alive) for (const m of foesOf(b)) { const s = view.screen(m.p); let x = s.x, y = s.y; if (!s.front) { x = W - x; y = H; } if (s.front && x > 0 && x < W && y > 0 && y < H) continue; const cx = W / 2, cy = H * .45, dx = x - cx, dy = y - cy, k = min((W / 2 - 24) / (abs(dx) || 1), (dy < 0 ? cy - 74 : H * .5 - cy + 40) / (abs(dy) || 1)); out.push({ x: cx + dx * k, y: cy + dy * k, aim: m.id === foe?.id }); } hud.edges(out);
  sound.feed('me', me.p, max(me.charge[0], me.charge[1]), 70 + 190 * max(me.charge[0], me.charge[1])); let loud = null; for (const m of foesOf(b)) if (m.target === YOU) for (let i = 0; i < 2; i++) if (m.guns[i] === 'breaker' && m.charge[i] > (loud?.c ?? .04)) loud = { c: m.charge[i], p: m.p }; sound.feed('foe', loud?.p, loud?.c ?? 0, 50 + 140 * (loud?.c ?? 0));
  hud.now(input.el.roof, me.alive && (me.moment || G.kill)); hud.now(input.el.legs, me.alive && !me.crouch && (G.danger > .25 || (G.near && me.guns.some(g => !g))) && (!G.first || G.legs));
  hud.ride(me.alive ? 0 : max(.01, me.back), S.builds, S.slot, q => open(S, q.chassis), i => { S.slot = i; G.build = S.builds[i]; keep(); sound.clack(); });
  hints(dt, b, me);
}
/** the first minute teaches by showing a hand, never by words */
function hints(dt, b, me) {
  if (!G.first) return hud.hand(null); const f1 = b.machines[1], box = input.state.boxes; G.kill = f1.alive && f1.down && b.t < 40 && hypot(f1.p.x - me.p.x, f1.p.z - me.p.z) < 32; if (!G.legs && b.machines.filter(m => m.p.y > -40).length > 3) { G.legs = b.t; for (const k of ['legs', 'gadget']) input.el[k].classList.remove('none'); }
  if (!me.alive) return hud.hand(null);
  if (G.kill && me.reload[0] >= 1 && !me.down) return hud.hand('tap', box.roof.x, box.roof.y);
  if (G.moved < .8 && b.t > .7 && b.t < 14 && !G.kill) { const h = $('.stickhome').getBoundingClientRect(); return hud.hand('drag', h.left, h.top); }
  if (G.legs && b.t - G.legs < 30 && (G.danger > .1 || G.handT > 0) && (G.crouched ?? 0) < 2) { G.handT = G.danger > .1 ? .8 : G.handT - dt; if (me.crouch && !G.wasCrouch) G.crouched = (G.crouched ?? 0) + 1; G.wasCrouch = me.crouch; if (!me.crouch) return hud.hand('hold', box.legs.x, box.legs.y); }
  hud.hand(null);
}

function finish() {
  const { sim, clip, tape, looks, cfg, tricks } = G, over = sim.over, rep = sim.report(), ids = cfg.machines.filter(m => m.id in S.rivals).map(m => m.id);
  S.lost = over.winner === 1 ? S.lost + 1 : 0; const r = learn(Object.fromEntries(ids.map(k => [k, S.rivals[k]])), rep, S.lost); Object.assign(S.rivals, r.rivals); S.lesson = r.lesson; S.fights++; if (over.winner === 0) S.won++;
  if (S.fights > 1) { S.results = [...S.results, over.winner === 0 ? 1 : over.winner === 1 ? 0 : .5].slice(-8); const l = nextLevels(S.levels, S.results); if (l.join() !== S.levels.join()) { S.levels = l; S.results = []; } }
  keep(); const frames = clip ?? tape.cut(240); const news = S.fights === 1 ? 'stilt' : S.fights === 2 ? 'slab' : null; drop(); mode = 'end'; replay = frames.length > 30 ? { frames, looks, i: 1, acc: 0, t: 0, a: side(frames) } : null; if (replay) view.reset('lido', looks);
  sheet.end({ ...over, lesson: r.lesson, tricks, news });
}
const side = fr => { const f = fr[fr.length * .7 | 0], m = mine(f), q = f.machines.find(o => o.id === m.target) ?? m, a = atan2(q.p.x - m.p.x, q.p.z - m.p.z), l = a + 1.9, r = a - 1.9, far = b => abs(m.p.x + sin(b) * 15) / 30 + abs(m.p.z + cos(b) * 15) / 20; return far(l) < far(r) ? l : r; };
/** the end: the best moment again, seen from the side */
function endFrame(dt) {
  const R = replay; if (!R) { view.draw(...stillFrame(), 1, dt, {}); return; } R.t += dt; R.acc += dt * (calm.matches ? 1 : .55); while (R.acc >= DT) { R.acc -= DT; R.i++; if (R.i >= R.frames.length) { R.i = 1; view.reset('lido', R.looks); } const f = R.frames[R.i]; view.step(f); for (const e of f.events) view.event(e, f); }
  const f = R.frames[R.i], me = mine(f), foe = f.machines.find(m => m.id === me.target) ?? me, wide = innerWidth > innerHeight, l = max(1, hypot(foe.p.x - me.p.x, foe.p.z - me.p.z)), q = min(innerWidth > innerHeight ? 3.5 : .8, l / 2) / l, c = { x: me.p.x + (foe.p.x - me.p.x) * q, z: me.p.z + (foe.p.z - me.p.z) * q }; cam.orbit(dt, c, R.a + R.t * .1, wide ? 13 : 15, wide ? 8 : 11, wide ? -1.4 : -3.2, wide ? 44 : 52, R.t === dt); view.draw(R.frames[R.i - 1], f, clamp(R.acc / DT, 0, 1), dt, {});
}
const empty = { machines: [], loose: [], slugs: [], events: [] }, stillFrame = () => [empty, empty];

// ---------------------------------------------------------------- the garage

function toYard(snap = true) { drop(); sheet.hide(); mode = 'yard'; $('#yard').hidden = false; if (!open(S, S.builds[S.slot].chassis)) S.slot = 0; yard.draw(); yard.news(S.fresh); garage = { a: .72, da: 0, hold: null, dist: 0, snap, test: 0 }; bay(); }
/** put the machine down again with its new parts */
function bay() {
  garage.sim?.free(); const b = S.builds[S.slot], sim = garage.sim = createSim({ seed: 5, arena: 'flat', limit: { time: 1e6, wrecks: 1e6 }, machines: [{ id: YOU, team: 0, driver: 'player', ...b, at: { x: 0, z: 0, yaw: 0 } }] });
  garage.tape = new Tape(8); garage.tape.push(sim); garage.tape.push(sim); garage.acc = 0; garage.fall = calm.matches ? 0 : .26; garage.test = 0; garage.hit = false; view.reset('flat', { [YOU]: { paint: PAINTS[S.paint], badge: MARK.mate } });
}
function yardFrame(dt) {
  const g = garage, I = { move: { x: 0, z: 0 }, crouch: false, gadget: false, roof: { held: false, cancel: false, target: null, rung: 'body', swing: 0 }, belly: { held: false, cancel: false, target: null, rung: 'body', swing: 0 } };
  if (g.fall > 0) { g.fall = max(0, g.fall - dt); if (!g.fall) { const f = g.tape.back(0); view.event({ type: 'return', id: YOU }, f); sound.clack(); } } else g.acc += dt;
  let n = 0; while (g.acc >= DT && n++ < 5) { g.acc -= DT; if (g.test > 0) { g.test += DT; I.roof.held = g.test > .3 && g.test < 1.05; if (g.test > 2.1 && !g.hit) { g.hit = true; const p = g.sim.state.machines[0].p, J = 23100; g.sim.shove(YOU, { x: 0, y: 0, z: -J }, { x: p.x, y: p.y + .4, z: p.z }); const e = { type: 'hit', gun: 'breaker', by: null, target: YOU, part: 'front', result: 'stop', p: { x: p.x, y: p.y + .1, z: p.z + CHASSIS[g.sim.state.machines[0].chassis].half.z + .1 }, n: { x: 0, y: 0, z: 1 }, vel: { x: 0, y: 0, z: -210 }, J, slug: -1 }; const f = g.tape.back(0); view.event(e, f); sound.event(e, f, YOU); shake(.6); buzz(20); } if (g.test > 7) g.test = 0; }
    g.sim.step({ [YOU]: I }); const f = g.tape.push(g.sim); view.step(f); for (const e of f.events) { if (e.type === 'trick') continue; view.event(e, f); sound.event(e, f, YOU); if (e.type === 'shot' && e.J > 5e3) shake(.3); } }
  if (g.hold == null) { g.a += g.da * dt; g.da *= Math.exp(-dt * 3); if (abs(g.da) < .05) g.a += dt * .05 * (calm.matches ? 0 : 1); }
  const f = g.tape.back(0), m = f.machines[0], wide = innerWidth > innerHeight, tab = yard.tab, y = { chassis: 1.7, roof: 2.5, belly: 1.3, gadget: 2.3, paint: 1.8 }[tab], z = g.test ? 1.25 : { chassis: 1, roof: .8, belly: .82, gadget: .85, paint: .92 }[tab], c = CHASSIS[m.chassis];
  // in landscape the bench covers the right half, in portrait the lower third: look past the machine so it stands in the free part
  const dist = (wide ? 11 : 12.5) * z, sx = wide ? 1.9 * z : 0; cam.orbit(dt, { x: m.p.x * .8 + cos(g.a) * sx, z: m.p.z * .8 - sin(g.a) * sx }, g.a, dist, tab === 'belly' && !g.test ? 2.1 : 4.4, y - (wide ? .2 : 1.65 * z), wide ? 40 : 50, g.snap); g.snap = false;
  // the feet and the point where the weight rests
  const rings = []; if (!g.test && !g.fall && tab !== 'paint') { let kg = c.hull + c.legs, zc = 0; for (const [s, half] of [['roof', .1], ['belly', .1]]) { const w = GUNS[S.builds[S.slot][s]].kg; kg += w; zc += w * half; } for (const q of m.feet) rings.push({ x: q.x, y: .04, z: q.z, r: .62, hex: PAINTS[S.paint], a: .9, width: .16 }); rings.push({ x: m.p.x, y: .04, z: m.p.z + zc / kg, r: .24, hex: HEX.sun, a: 1, width: 1 }); }
  view.draw(g.tape.back(1), f, clamp(g.acc / DT, 0, 1), dt, { rings, drops: g.fall > 0 ? { [YOU]: 3.2 * (g.fall / .26) ** 2 } : null }); sound.listen(cam.at, cam.forward);
}

// ---------------------------------------------------------------- the clock

let paused = false;
function frame(dt, paint = true) { if (paused) return; if (mode === 'fight') fightFrame(dt); else if (mode === 'yard') yardFrame(dt); else if (mode === 'end') endFrame(dt); if (paint) view.render(mode === 'yard' ? { x: 0, z: 0 } : mode === 'fight' ? { x: view.place(YOU)?.x * .75 || 0, z: view.place(YOU)?.z * .75 || 0 } : { x: 0, z: 0 }); }
function loop(t) { raf = requestAnimationFrame(loop); const ms = t - last; last = t; if (ms > 0 && ms < 400) { frame(min(.1, ms / 1000)); if (!paused && mode === 'fight') view.pace(ms); } }
function size() { const w = innerWidth, h = innerHeight; view.resize(w, h); cam.shape(w, h); input.box(); if (paused || mode === 'boot') view.render(); }
function pause(v) { if (mode !== 'fight' && v) return; paused = v; if (v) { input.clear(true); sound.quiet(); sheet.pause(true); } else sheet.hide(); }

async function boot() {
  if (typeof WebAssembly !== 'object') return say('This browser has WebAssembly switched off. The game needs it for the physics.');
  let glOk = false; try { const c = document.createElement('canvas').getContext('webgl2'); glOk = !!c; c?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* refused */ }
  if (!glOk) return say('This browser refuses WebGL, the part that draws 3D pictures. Without it the game cannot be shown.');
  view = createView($('#view'));
  try { await initPhysics(); } catch { return say('This browser refuses WebAssembly here. The game needs it for the physics.'); }
  cam = createCamera(view.camera); sound = createSound(); sound.set(S.set.sound); input = createInput($('#touch'), buzz); hud = createHud($('#hud'), input); input.state.any = () => sound.start();
  view.onStep = (r, p) => sound.foot(p, r.chassis === 'slab' ? 1.3 : r.id === YOU ? .8 : .5);
  yard = createYard($('#yard'), S, { click: () => { sound.start(); sound.click(); }, tab() {}, change(what) { keep(); if (what === 'paint') view.look(YOU, { paint: PAINTS[S.paint] }); else bay(); }, fight: () => fight(), test() { if (!garage.test) { garage.test = .001; garage.hit = false; } }, book() { S.fresh = false; yard.news(false); keep(); sheet.book(); }, gear: () => sheet.pause(false) });
  let from = null; sheet = createSheet($('#sheet'), S, { click: () => { sound.start(); sound.click(); }, set(k) { keep(); if (k === 'sound') sound.set(S.set.sound); if (k === 'buzz') buzz(20); }, resume() { if (mode === 'fight') pause(false); else sheet.hide(); }, leave() { paused = false; toYard(); }, garage: () => toYard(), again: () => fight(), book() { from = mode; sheet.last = $('#sheet').innerHTML; sheet.lastClass = $('#sheet').className; sheet.book(); }, shut() { if (from && from !== 'yard' && sheet.last) { $('#sheet').className = sheet.lastClass; $('#sheet').innerHTML = sheet.last; } else sheet.hide(); from = null; } });
  onButton($('#hud .halt').parentElement, b => { if (!b.classList.contains('halt')) return; sound.start(); sound.click(); pause(true); }, true);
  // turning the machine in the garage
  const c = $('#view'); c.addEventListener('pointerdown', e => { sound.start(); if (garage) garage.hold = { id: e.pointerId, x: e.clientX, t: performance.now() }; }); addEventListener('pointermove', e => { const h = garage?.hold; if (h && h.id === e.pointerId) { const d = e.clientX - h.x; garage.a -= d * .009; garage.da = -d * .009 * 60; h.x = e.clientX; } }, { passive: true }); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (garage?.hold?.id === e.pointerId) { garage.hold = null; garage.da = clamp(garage.da, -5, 5); } });
  addEventListener('resize', size); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'fight' && !paused && !G.ending) pause(true); sound.sleep(true); } else { sound.sleep(false); last = performance.now(); } });
  c.addEventListener('webglcontextlost', e => { e.preventDefault(); if (mode === 'fight') pause(true); }); c.addEventListener('webglcontextrestored', () => setTimeout(() => { view.restore(); view.render(); })); for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
  size(); view.warm(); await Promise.race([document.fonts?.ready, new Promise(r => setTimeout(r, 1200))]).catch(() => {});
  if (S.fights === 0) fight(testing ? 1 : undefined); else toYard();
  frame(DT); $('#boot').classList.add('gone'); $('#boot').setAttribute('aria-hidden', 'true');
  if (testing) window.game = { frame, S, view, input, get cam() { return cam; }, get mode() { return mode; }, get G() { return G; }, get garage() { return garage; }, get replay() { return replay; }, fight, toYard, pause, finish, say, run(s, paint = false, dt = DT) { for (let i = 0, n = Math.round(s / dt); i < n; i++) frame(dt, paint && i === n - 1); return this.info(); }, info: () => ({ mode, t: G?.sim.time, ...view.info() }), DEFAULT_BUILDS };
  else { last = performance.now(); raf = requestAnimationFrame(loop); }
}
boot().catch(e => { console.error(e); say('Something broke while starting. Please load the page again.'); });
