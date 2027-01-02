// Two thumbs. The left one owns the legs, the right one the guns. Every finger is followed by its own id, so all of it works at once.
import { GUNS } from '../sim/parts.js';
import { ICON, RUNG } from './signs.js';
const { hypot, max, min, abs, PI, round, sign } = Math, clamp = (x, a, b) => max(a, min(b, x)), RUNGS = ['top', 'body', 'legs', 'deck', 'feet'], STICK = 52;

/** buttons for a second thumb: a browser makes a `click` only for a lone finger, so these answer to the finger itself (and to the keyboard).
 *  now: at the first touch, else when the finger lifts where it came down, so a list can still be pushed up and down */
// after a finger the browser still sends its own click to whatever lies there by then, perhaps the button under a sheet that has just closed: that one is swallowed
const ghost = { t: -1e9, x: 0, y: 0 };
if (typeof addEventListener === 'function') addEventListener('click', e => { if (e.detail > 0 && performance.now() - ghost.t < 700 && hypot(e.clientX - ghost.x, e.clientY - ghost.y) < 30) { ghost.t = -1e9; e.stopPropagation(); e.preventDefault(); } }, true);
export function onButton(root, f, now = false) {
  const downs = new Map();
  root.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b || !root.contains(b)) return; if (now) f(b, e); else downs.set(e.pointerId, { b, x: e.clientX, y: e.clientY }); });
  root.addEventListener('pointerup', e => { const d = downs.get(e.pointerId); downs.delete(e.pointerId); if (d && d.b.isConnected && hypot(e.clientX - d.x, e.clientY - d.y) < 16) { Object.assign(ghost, { t: performance.now(), x: e.clientX, y: e.clientY }); f(d.b, e); } });
  root.addEventListener('pointercancel', e => downs.delete(e.pointerId)); root.addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('button'); if (b) f(b, e); } });
}

const ring = '<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="r0" cx="50" cy="50" r="46"/><circle class="r1" cx="50" cy="50" r="46" pathLength="100"/></svg>';
export function createInput(root, buzz) {
  root.innerHTML = `<div class="stick" hidden><i></i></div><div class="stickhome"><i></i></div>
    <div class="knob legs" role="button" aria-label="Legs: hold to crouch, let go to spring"><b>${ICON.legs}</b></div>
    <div class="knob gun belly" role="button" aria-label="Belly gun">${ring}<b></b></div>
    <div class="knob gun roof" role="button" aria-label="Roof gun">${ring}<b></b></div>
    <div class="knob gadget" role="button" aria-label="Gadget"><b></b><em></em></div>
    <div class="ladder" hidden>${RUNGS.map(r => `<span data-r="${r}">${RUNG[r]}</span>`).join('')}</div>`;
  const $ = s => root.querySelector(s), el = { legs: $('.legs'), roof: $('.roof'), belly: $('.belly'), gadget: $('.gadget') }, stick = $('.stick'), nub = $('.stick i'), home = $('.stickhome'), ladder = $('.ladder');
  const gun = () => ({ id: null, x: 0, y: 0, dx: 0, dy: 0, down: false, seen: false, let: false, cancel: false, rung: 'body', swing: 0, side: 0, t: 0 }), S = { move: { id: null, x: 0, y: 0, dx: 0, dy: 0, t: -9, last: { x: 0, y: 0 } }, legs: { id: null, down: false, let: 0 }, gadget: { id: null, down: false, let: 0 }, guns: [gun(), gun()], lock: null, keys: new Set(), on: false, tap: null, boxes: {}, time: 0 };
  const box = () => { for (const k in el) { const r = el[k].getBoundingClientRect(); S.boxes[k] = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 + 12, show: r.width > 0 }; } };
  const which = (x, y) => { let best = null, bd = 1; for (const k in S.boxes) { const b = S.boxes[k]; if (!b.show || el[k].classList.contains('off') || el[k].classList.contains('none')) continue; const d = hypot(x - b.x, y - b.y) / b.r; if (d < bd) { bd = d; best = k; } } return best; };
  const press = (i, id, x, y) => { const g = S.guns[i]; Object.assign(g, { id, x, y, dx: 0, dy: 0, down: true, seen: false, let: false, cancel: false, out: false, rung: 'body', swing: 0, side: 0, t: S.time }); el[i ? 'belly' : 'roof'].classList.add('press'); };
  const letgo = (i, cancel) => { const g = S.guns[i]; g.down = false; g.id = null; if (cancel) g.cancel = true; else g.let = true; el[i ? 'belly' : 'roof'].classList.remove('press'); };
  function down(e) {
    if (!S.on || e.target.closest?.('button')) return; e.preventDefault(); const x = e.clientX, y = e.clientY, k = which(x, y); S.any?.();
    if (k === 'roof' || k === 'belly') { const i = k === 'belly' ? 1 : 0; if (!S.guns[i].down) press(i, e.pointerId, x, y); return; }
    if (k === 'legs') { S.legs.id = e.pointerId; S.legs.down = true; el.legs.classList.add('press'); buzz(8); return; }
    if (k === 'gadget') { S.gadget.id = e.pointerId; S.gadget.down = true; S.gadget.let = 3; el.gadget.classList.add('press'); return; }
    if (x < innerWidth * .5 && S.move.id == null) { Object.assign(S.move, { id: e.pointerId, x, y, dx: 0, dy: 0 }); stick.hidden = false; home.classList.add('gone'); stick.style.transform = `translate(${x}px,${y}px)`; nub.style.transform = 'none'; return; }
    S.tap = { x, y };
  }
  function move(e) {
    const id = e.pointerId; if (id === S.move.id) { const m = S.move; m.dx = e.clientX - m.x; m.dy = e.clientY - m.y; const l = hypot(m.dx, m.dy); if (l > STICK * 1.6) { const k = (l - STICK * 1.6) / l; m.x += m.dx * k; m.y += m.dy * k; m.dx = e.clientX - m.x; m.dy = e.clientY - m.y; stick.style.transform = `translate(${m.x}px,${m.y}px)`; } const c = min(1, STICK / (hypot(m.dx, m.dy) || 1)); nub.style.transform = `translate(${m.dx * c}px,${m.dy * c}px)`; return; }
    S.guns.forEach((g, i) => { if (g.id !== id) return; g.dx = e.clientX - g.x; g.dy = e.clientY - g.y; slide(g, i); });
  }
  /** the ladder: 30 px a rung. Sideways: first the next target, then off the target */
  function slide(g, i) {
    const up = -g.dy; g.out = up > 72; const n = clamp(1 - round(up / 30), 0, i ? 4 : 3), r = RUNGS[n]; if (r !== g.rung) { g.rung = r; buzz(5); }
    const room = g.dx > 0 ? clamp((innerWidth - g.x - 8) / 120, .35, 1) : 1, d = g.dx / room, a = abs(d); if (a > 34 && !g.side) { g.side = -sign(d); S.flick = sign(d); buzz(8); } if (a < 18) g.side = 0; g.swing = a > 72 ? -sign(d) * min(1, (a - 72) / 80) * PI / 3 : 0;
  }
  function up(e, cancel) {
    const id = e.pointerId; if (id === S.move.id) { const m = S.move, l = hypot(m.dx, m.dy); m.id = null; m.t = S.time; m.last = l > 10 ? { x: m.dx / max(l, STICK), y: m.dy / max(l, STICK) } : { x: 0, y: 0 }; stick.hidden = true; home.classList.remove('gone'); }
    if (id === S.legs.id) { S.legs.id = null; S.legs.down = false; el.legs.classList.remove('press'); } if (id === S.gadget.id) { S.gadget.id = null; S.gadget.down = false; el.gadget.classList.remove('press'); }
    S.guns.forEach((g, i) => { if (g.id === id) letgo(i, cancel || g.out); });
  }
  root.addEventListener('pointerdown', down); addEventListener('pointermove', move, { passive: true }); addEventListener('pointerup', e => up(e, false)); addEventListener('pointercancel', e => up(e, true)); root.addEventListener('contextmenu', e => e.preventDefault()); root.addEventListener('touchstart', e => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
  const KEY = { KeyJ: 0, KeyK: 1 };
  addEventListener('keydown', e => { if (!S.on || e.repeat) return; S.any?.(); S.keys.add(e.code); if (e.code in KEY && !S.guns[KEY[e.code]].down) press(KEY[e.code], 'k', 0, 0); if (e.code === 'KeyL') S.gadget.let = 3; if (e.code === 'KeyQ') S.flick = -1; if (e.code === 'KeyE') S.flick = 1; if (e.code === 'Space') e.preventDefault(); });
  addEventListener('keyup', e => { S.keys.delete(e.code); if (e.code in KEY && S.guns[KEY[e.code]].id === 'k') letgo(KEY[e.code], false); });
  addEventListener('resize', () => setTimeout(box, 60));

  const HOW = n => GUNS[n]?.how;
  return {
    el, state: S, box, ladder,
    on(v) { S.on = v; root.hidden = !v; if (v) box(); else this.clear(); },
    /** let go of everything. keep: the thumbs on stick and legs stay where they are, so whoever comes back with a thumb down walks on.
     *  guns: a thumb on a gun stays too, but its shot is called off */
    clear(keep = false, guns = false) { S.keys.clear(); if (!keep) { S.move.id = null; S.move.dx = S.move.dy = 0; stick.hidden = true; home.classList.remove('gone'); S.legs.down = false; S.legs.id = null; el.legs.classList.remove('press'); } S.move.t = -9; S.gadget.let = 0; S.guns.forEach((g, i) => { if (g.down && !guns) letgo(i, true); g.let = g.seen = false; g.cancel = true; }); for (const k of guns ? [] : ['roof', 'belly', 'gadget']) el[k].classList.remove('press'); },
    /** once a simulation step. f = camera's forward on the ground, me = the player's machine record, target = id */
    read(dt, f, me, target) {
      S.time += dt; const m = S.move, k = S.keys; let x = 0, y = 0; if (m.id != null) { const l = hypot(m.dx, m.dy); if (l > 8) { const s = min(1, (l - 8) / (STICK - 14)) / l; x = m.dx * s; y = m.dy * s; } } else if (S.time - m.t < .5) { const fade = S.legs.down ? 1 : 1 - (S.time - m.t) / .5; x = m.last.x * fade; y = m.last.y * fade; }
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1; if (k.has('KeyD') || k.has('ArrowRight')) x += 1; if (k.has('KeyW') || k.has('ArrowUp')) y -= 1; if (k.has('KeyS') || k.has('ArrowDown')) y += 1; const l = hypot(x, y); if (l > 1) { x /= l; y /= l; }
      const out = { move: { x: f.x * -y - f.z * x, z: f.z * -y + f.x * x }, crouch: S.legs.down || k.has('Space'), gadget: false, face: target ?? undefined };
      if (S.gadget.let > 0) { S.gadget.let--; out.gadget = S.gadget.let > 0; }
      S.guns.forEach((g, i) => {
        const name = me?.guns[i], tr = { held: false, cancel: false, target, rung: g.rung, swing: g.swing };
        if (g.cancel) { tr.cancel = true; g.cancel = false; g.let = g.seen = false; }
        else if (g.down) { tr.held = true; g.seen = true; if (g.out) tr.cancel = true; }
        else if (g.let) {
          // a quick tap must be seen for one step, and a tap just before the gun is loaded waits for it
          const left = name && me.reload[i] < 1 ? (1 - me.reload[i]) * GUNS[name].reload : 0;
          if (!g.seen) { tr.held = true; g.seen = true; g.age = 0; } else if (left > 0 && left < .4 && HOW(name) !== 'auto' && (g.age = (g.age ?? 0) + dt) < .5) tr.held = true; else { g.let = g.seen = false; g.age = 0; }
        }
        out[i ? 'belly' : 'roof'] = tr;
      });
      return out;
    },
    /** which gun is being aimed: the later pressed one */
    held() { const g = S.guns.map((q, i) => ({ q, i })).filter(q => q.q.down).sort((a, b) => b.q.t - a.q.t)[0]; return g ? { slot: g.i, rung: g.q.rung, swing: g.q.swing, out: !!g.q.out, slid: abs(g.q.dy) > 12 || abs(g.q.dx) > 20, t: S.time - g.q.t } : null; },
    takeFlick() { const f = S.flick; S.flick = 0; return f ?? 0; }, takeTap() { const t = S.tap; S.tap = null; return t; },
  };
}
