// What lies over the picture during a fight. Words only where a picture will not do.
import { ICON, RUNG } from './signs.js';
import { badge } from './ui.js';
import { onButton } from './input.js';
import { GUN_COLOUR } from './look.js';
const { max, min, abs, floor, hypot, atan2 } = Math, clamp = (x, a, b) => max(a, min(b, x));
const V = {
  in: '<svg viewBox="0 0 48 48"><path d="M8 6 L24 20 L40 6 V22 L24 38 L8 22 Z" fill="#FFD23F" stroke="#1B1430" stroke-width="4" stroke-linejoin="round"/></svg>',
  glance: '<svg viewBox="0 0 48 48"><path d="M5 8 L19 25 L43 14 M33 11 L44 13 L38 23" fill="none" stroke="#1B1430" stroke-width="11" stroke-linejoin="round" stroke-linecap="round"/><path d="M5 8 L19 25 L43 14 M33 11 L44 13 L38 23" fill="none" stroke="#FFF4DC" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
  stop: '<svg viewBox="0 0 48 48"><path d="M8 30 H40 M24 6 V22" fill="none" stroke="#1B1430" stroke-width="13" stroke-linecap="round"/><path d="M8 30 H40 M24 6 V22" fill="none" stroke="#FF8A66" stroke-width="6" stroke-linecap="round"/></svg>', none: '',
};
const SELF = (cls, label) => `<svg class="${cls}" viewBox="0 0 58 66" role="img" aria-label="${label}"><rect x="15" y="16" width="28" height="34" rx="8" fill="#1B1430"/><rect class="core" x="18" y="19" width="22" height="28" rx="5" fill="#FFD23F"/><path class="p front" d="M17 9 H41"/><path class="p rear" d="M19 57 H39"/><path class="p left" d="M8 20 V46"/><path class="p right" d="M50 20 V46"/><circle class="p leg3" cx="5" cy="8" r="2"/><circle class="p leg2" cx="53" cy="8" r="2"/><circle class="p leg1" cx="5" cy="58" r="2"/><circle class="p leg0" cx="53" cy="58" r="2"/></svg>`;
/** where on the little machine picture a part lies */
const SPOT = { front: [29, 9], rear: [29, 57], left: [8, 33], right: [50, 33], leg3: [5, 8], leg2: [53, 8], leg1: [5, 58], leg0: [53, 58], belly: [29, 45], roof: [29, 27] };
export function createHud(root, input) {
  root.innerHTML = `${SELF('self', 'Your machine')}
    <div class="top"><span class="you">0</span><time>3:00</time><span class="foe">0</span></div><button class="round halt" aria-label="Pause">${ICON.pause}</button>
    <div class="edges">${'<div class="edge" hidden></div>'.repeat(3)}</div><div class="mark" hidden><div class="v"></div><div class="life"><i></i></div></div><div class="sting"><i></i></div>
    <div class="heat"><i></i></div><div class="hand" hidden><i>${ICON.hand}</i></div><div class="plate sign" hidden><h2></h2><p></p><small></small></div><div class="ride" hidden><div class="why" hidden></div><strong></strong><div class="slots"></div></div>`;
  const $ = s => root.querySelector(s), e = { self: $('.self'), core: $('.core'), you: $('.top .you'), foe: $('.top .foe'), time: $('time'), halt: $('.halt'), mark: $('.mark'), v: $('.mark .v'), life: $('.mark .life i'), lifebox: $('.mark .life'), sting: $('.sting'), heat: $('.heat'), bar: $('.heat i'), hand: $('.hand'), sign: $('.sign'), ride: $('.ride'), why: $('.why'), count: $('.ride strong'), slots: $('.ride .slots') }, edges = [...root.querySelectorAll('.edge')], ps = ['front', 'rear', 'left', 'right', 'leg0', 'leg1', 'leg2', 'leg3'].map(k => [k, $('.p.' + k)]);
  const memo = {}, set = (k, v, f) => { if (memo[k] !== v) { memo[k] = v; f(v); } }, ringOf = { roof: input.el.roof.querySelector('.r1'), belly: input.el.belly.querySelector('.r1') }; let signT = 0, choose = null;
  onButton(e.slots, b => { if (b.disabled) return; for (const c of e.slots.children) c.classList.toggle('sel', c === b); choose?.(+b.dataset.i); }, true);
  const cls = (el, k, on, key) => set(key ?? el.className.split(' ')[1] + k, !!on, v => el.classList.toggle(k, v));

  function buttons(me, held, special) {
    ['roof', 'belly'].forEach((n, i) => { const el = input.el[n], g = me.guns[i], c = me.charge[i], r = me.reload[i], floorKick = i === 0 && special;
      set(n + 'icon', (floorKick ? special : g ?? 'none') + (g ?? ''), () => { el.querySelector('b').innerHTML = ICON[floorKick ? special : g ?? 'none']; el.style.setProperty('--c', GUN_COLOUR[g] ?? '#8d8496'); });
      cls(el, 'off', !g || !me.alive, n + 'off'); cls(el, 'wait', g && r < 1 && r > 0 && g !== 'spray', n + 'wait'); cls(el, 'hot', me.locked && me.alive, n + 'hot'); cls(el, 'full', c >= .999, n + 'full');
      const v = c > 0 ? c : g === 'spray' ? 1 : r; set(n + 'ring', floor(v * 60), x => { ringOf[n].style.strokeDashoffset = 100 - x / .6; }); set(n + 'ringc', c > 0 ? '#1B1430' : '#FFF4DC', x => { ringOf[n].style.stroke = x; }); });
    const gd = input.el.gadget; set('gad', me.gadget + me.gadgetLeft, () => { gd.querySelector('b').innerHTML = ICON[me.gadget] ?? ''; gd.querySelector('em').textContent = me.gadget === 'tank' ? me.gadgetLeft : ''; gd.hidden = me.gadget === 'gyro' || !me.gadget; input.box(); }); cls(gd, 'off', !(me.gadgetLeft > 0) || (me.gadget === 'tank' && me.T < 45), 'gadoff'); cls(gd, 'now', me.gadget === 'tank' && me.gadgetLeft > 0 && me.T > 88, 'gadnow');
    const l = input.ladder, show = held && held.t > .16; if (l.hidden === !!show) l.hidden = !show; if (show) { const b = input.state.boxes[held.slot ? 'belly' : 'roof']; set('lad', `${b.x},${b.y}`, () => { l.style.transform = `translate(${b.x}px,${b.y}px)`; }); set('rung', held.rung + held.slot, () => { l.classList.toggle('far', !held.slot); for (const s of l.children) { s.classList.toggle('sel', s.dataset.r === held.rung); s.hidden = s.dataset.r === 'feet' && !held.slot; } }); set('lidle', !held.slid, v => l.classList.toggle('idle', v)); set('lout', held.out, v => l.classList.toggle('out', v)); }
  }
  return {
    e, buttons, now(el, on) { cls(el, 'now', on, 'now' + el.className.split(' ').find(c => ['legs', 'roof', 'belly'].includes(c))); },
    clock(left, wrecks, sudden) { const s = max(0, Math.ceil(left)); set('time', sudden ? 'NEXT' : `${floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, v => { e.time.textContent = v; }); set('last', sudden || s <= 20, v => e.time.classList.toggle('last', v)); ['you', 'foe'].forEach((k, i) => set('w' + k, wrecks[i], v => { e[k].textContent = v; e[k].classList.remove('bump'); void e[k].offsetWidth; e[k].classList.add('bump'); })); },
    self(me) { set('core', floor(me.core * 28), v => { e.core.setAttribute('height', me.alive ? v : 0); e.core.setAttribute('y', 47 - v); }); set('corec', me.core < .34, v => e.core.setAttribute('fill', v ? '#FF4B1F' : '#FFD23F')); for (const [k, el] of ps) { const v = k[3] === undefined || !/^leg/.test(k) ? me.plates[k] : me.ok[+k[3]] ? 1 : 0; set('p' + k, v <= 0 ? 'no' : v < .34 ? 'hurt2' : v < .67 ? 'hurt1' : '', c => el.setAttribute('class', `p ${k} ${c}`)); } },
    heat(me) { const h = clamp((me.T - 25) / 85, 0, 1); set('heat', floor(h * 200), v => { e.bar.style.transform = `scaleX(${v / 200})`; e.bar.style.background = h < .5 ? `color-mix(in oklab, #58A6FF ${100 - h * 200}%, #FF8A2C)` : `color-mix(in oklab, #FF8A2C ${200 - h * 200}%, #FFF6E6)`; }); set('hlock', me.locked, v => e.heat.classList.toggle('on', v)); },
    mark(at, verdict, core) { set('mk', !!at, v => { e.mark.hidden = !v; }); if (!at) return; e.mark.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`; set('vd', verdict ?? 'none', v => { e.v.innerHTML = V[v]; }); set('lf', floor(core * 40), v => { e.life.style.transform = `scaleX(${v / 40})`; }); },
    edges(list) { edges.forEach((el, i) => { const q = list[i]; set('ed' + i, !!q, v => { el.hidden = !v; }); if (q) { el.style.transform = `translate(${q.x.toFixed(0)}px,${q.y.toFixed(0)}px)`; set('ea' + i, q.aim, v => el.classList.toggle('aim', v)); } }); },
    sting(angle) { e.sting.style.transform = `rotate(${angle}rad)`; e.sting.classList.remove('go'); void e.sting.offsetWidth; e.sting.classList.add('go'); },
    hand(kind, x, y) { set('hand', kind ?? '', v => { e.hand.hidden = !v; e.hand.className = 'hand ' + v; }); if (kind) set('handp', `${x},${y}`, () => { e.hand.style.transform = `translate(${x}px,${y}px)`; }); },
    sign(name, says, small, o = {}) { const s = e.sign; s.hidden = false; s.className = 'plate sign' + (o.little ? ' little' : '') + (o.theirs ? ' theirs' : ''); void s.offsetWidth; s.classList.add('in'); s.children[0].textContent = name; s.children[1].textContent = says ?? ''; s.children[1].hidden = !says; s.children[2].textContent = small ?? ''; s.children[2].hidden = !small; signT = o.time ?? 2.2; },
    get signBusy() { return signT > 0 && !e.sign.classList.contains('little'); },
    tick(dt) { if (signT > 0 && (signT -= dt) <= 0) { e.sign.classList.add('bye'); setTimeout(() => { if (signT <= 0) e.sign.hidden = true; }, 260); } },
    ride(sec, builds, slot, can, pick) { set('ride', sec > 0, v => { e.ride.hidden = !v; if (v) { choose = pick; e.slots.innerHTML = builds.map((b, i) => `<button class="slot${i === slot ? ' sel' : ''}" data-i="${i}" ${can(b) ? '' : 'disabled'} aria-label="Build ${i + 1}">${ICON[b.chassis]}</button>`).join(''); } }); if (sec > 0) set('rs', Math.ceil(sec), v => { e.count.textContent = v; }); },
    /** what wrecked you: who, with which gun, and through what */
    why(k) { e.why.hidden = !k; if (!k) return; const at = SPOT[k.part] ?? [29, 33]; e.why.innerHTML = `${badge(k.by) || ''}<span class="gun" style="--c:${GUN_COLOUR[k.gun] ?? '#8d8496'}">${ICON[k.gun] ?? ICON.none}</span>${SELF('hurt', 'Where it went through').replace('</svg>', `<circle class="spot" cx="${at[0]}" cy="${at[1]}" r="8"/></svg>`)}`; },
    reset() { for (const k in memo) delete memo[k]; signT = 0; e.sign.hidden = e.mark.hidden = e.hand.hidden = e.ride.hidden = e.why.hidden = true; e.sting.classList.remove('go'); edges.forEach(x => { x.hidden = true; }); input.ladder.hidden = true; for (const k in input.el) input.el[k].classList.remove('off', 'wait', 'hot', 'full', 'now'); },
  };
}
