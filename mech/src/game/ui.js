// The garage bench, the notebook, the pause and the end of a fight. Plain page elements over the picture.
import { ICON, GLYPHS, BADGES } from './signs.js';
import { GUN_COLOUR, PAINTS } from './look.js';
import { CHASSIS, GUNS, GADGETS, TRICKS, TRICK_NAMES } from '../sim/sim.js';
import { bite } from '../sim/laws.js';
import { open } from './save.js';
import { onButton } from './input.js';

const NAME = { crab: 'CRAB', stilt: 'STILT', slab: 'SLAB', breaker: 'BREAKER', needle: 'NEEDLE', spray: 'SPRAY', mortar: 'MORTAR', gyro: 'GYRO', tank: 'TANK', bolts: 'BOLTS' };
const SAYS = { gyro: 'A spinning wheel that holds you upright.', tank: 'Boils water to cool the guns. Two uses.', bolts: 'Blows all your plates off at once. Everything near gets shoved.' };
export const badge = id => { const b = BADGES.find(q => q.id === id); return b ? `<span class="badge"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="${b.path}" fill="currentColor" fill-rule="evenodd"/></svg><u>${b.no}</u></span>` : ''; };
export const rivalName = id => { const b = BADGES.find(q => q.id === id); return b ? `${b.no} ${b.name}` : ''; };
const root4 = x => Math.sqrt(x), bar = (label, share, colour) => `<div class="bar"><span>${label}</span><i style="--w:${Math.max(3, Math.min(100, share * 100)).toFixed(0)}%;--k:${colour}"></i></div>`;
const TABS = [['chassis', 'Body', b => ICON[b.chassis]], ['roof', 'Roof gun', b => ICON[b.roof]], ['belly', 'Belly gun', b => ICON[b.belly]], ['gadget', 'Gadget', b => ICON[b.gadget]], ['paint', 'Paint', () => ICON.paint]];

export function createYard(root, S, on) {
  let tab = 'chassis';
  root.innerHTML = `<div class="title">Equal<br><i>&amp;</i> Opposite</div><div class="tools"><button class="round book" aria-label="Notebook of tricks">${ICON.book}</button><button class="round gear" aria-label="Settings">${ICON.gear}</button></div><div class="saved"></div>
    <div class="bench"><div class="tabs"></div><div class="choices"></div><div class="facts"></div><div class="go"><button class="small test" aria-label="Try it: fire once, then take a hit"><span>${ICON.test}</span>TRY IT</button><button class="big">FIGHT</button></div></div>`;
  const $ = s => root.querySelector(s), build = () => S.builds[S.slot];
  function draw() {
    const b = build(); $('.saved').innerHTML = S.builds.map((q, i) => `<button class="slot${i === S.slot ? ' sel' : ''}" data-i="${i}" aria-label="Build ${i + 1}">${ICON[q.chassis]}</button>`).join('');
    $('.tabs').innerHTML = TABS.map(([k, l, ic]) => `<button data-t="${k}" aria-label="${l}" class="${k === tab ? 'sel' : ''}">${ic(b)}</button>`).join('');
    const list = tab === 'chassis' ? Object.keys(CHASSIS).sort((x, y) => ['crab', 'stilt', 'slab'].indexOf(x) - ['crab', 'stilt', 'slab'].indexOf(y)) : tab === 'gadget' ? Object.keys(GADGETS) : tab === 'paint' ? Object.keys(PAINTS) : Object.keys(GUNS);
    $('.choices').innerHTML = list.map(k => { if (tab === 'paint') return `<button class="chip${S.paint === k ? ' sel' : ''}" data-c="${k}" style="--c:${PAINTS[k]}" aria-label="${k}"><span></span></button>`; const shut = tab === 'chassis' && !open(S, k); return `<button data-c="${k}" class="${b[tab] === k ? 'sel' : ''}${shut ? ' shut' : ''}" ${shut ? 'aria-disabled="true"' : ''} style="--c:${GUN_COLOUR[k] ?? '#FFD23F'}"><span>${ICON[k]}</span>${shut ? `<em>in ${(k === 'stilt' ? 1 : 2) - S.fights} fight${(k === 'stilt' ? 1 : 2) - S.fights > 1 ? 's' : ''}</em>` : NAME[k]}</button>`; }).join('');
    $('.facts').innerHTML = facts(b);
  }
  function facts(b) {
    if (tab === 'roof' || tab === 'belly') { const g = GUNS[b[tab]], c = GUN_COLOUR[b[tab]], shove = g.tnt ? 9e3 : g.m * g.v; return bar('SHOVE', root4(shove / 23100), c) + bar('BITE', (g.tnt ? 3 : bite(g.m, g.bore, g.v)) / 64, c); }
    if (tab === 'chassis') { const c = CHASSIS[b.chassis]; return bar('SPEED', c.speed / 10, '#2FD3B5') + bar('PLATE', c.plate.front / 75, '#E7A6C8'); }
    return tab === 'gadget' ? SAYS[b.gadget] : 'Your side is always cool, theirs always hot.';
  }
  onButton(root, t => { on.click();
    if (t.dataset.t) { tab = t.dataset.t; draw(); on.tab(tab); } else if (t.dataset.i) { S.slot = +t.dataset.i; if (!open(S, build().chassis)) S.slot = 0; draw(); on.change('slot'); }
    else if (t.dataset.c) { const k = t.dataset.c; if (t.classList.contains('shut')) return; if (tab === 'paint') S.paint = k; else build()[tab] = k; draw(); on.change(tab); }
    else if (t.matches('.big')) on.fight(); else if (t.matches('.test')) on.test(); else if (t.matches('.book')) on.book(); else if (t.matches('.gear')) on.gear();
  });
  return { draw, get tab() { return tab; }, news(v) { $('.book').innerHTML = ICON.book + (v ? '<i class="dot"></i>' : ''); } };
}

export function createSheet(root, S, on) {
  let back = null; const show = (cls, html) => { root.className = cls; root.innerHTML = html; root.hidden = false; root.querySelector('.card').scrollTop = 0; };
  const sets = () => `<div class="set">${[['sound', 'Sound'], ['shake', 'Shake'], ['buzz', 'Buzz']].map(([k, l]) => `<button data-set="${k}" aria-label="${l}" aria-pressed="${S.set[k]}"><b>${ICON[k]}</b><span>${l}</span></button>`).join('')}</div>`;
  onButton(root, t => { on.click(); if (t.dataset.set) { const k = t.dataset.set; S.set[k] = !S.set[k]; t.setAttribute('aria-pressed', S.set[k]); on.set(k); } else on[t.dataset.do]?.(); });
  return {
    get open() { return !root.hidden; }, hide() { root.hidden = true; root.innerHTML = ''; back = null; },
    pause(fight) { show('dim', `<div class="card"><h1>${fight ? 'Paused' : 'Settings'}</h1>${sets()}<div class="wide">${fight ? `<button class="round" data-do="leave" aria-label="Leave the fight, go to the garage">${ICON.home}</button><button class="round" data-do="book" aria-label="Notebook of tricks">${ICON.book}</button>` : '<i></i><i></i>'}<button class="big" data-do="resume">${fight ? 'GO ON' : 'DONE'}</button></div></div>`); },
    book() { const n = TRICK_NAMES.filter(k => S.book[k]).length;
      show('notes', `<div class="card"><h1>${n} of ${TRICK_NAMES.length} tricks</h1><div class="book">${[...TRICK_NAMES].sort((a, b) => !!S.book[b] - !!S.book[a]).map(k => { if (!S.book[k]) return `<div class="entry none"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="${GLYPHS[k]}"/></svg><p>Not found yet</p></div>`; const who = Object.keys(S.rivals).filter(r => k in S.rivals[r].book), wise = Object.keys(S.rivals).filter(r => S.rivals[r].counters.includes(k)); return `<div class="entry"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="${GLYPHS[k]}"/></svg><h2>${k}</h2><p>${TRICKS[k].says}</p><p class="c">Against it: ${TRICKS[k].counter}</p>${who.length ? `<div class="who">${who.map(badge).join('')} can do it too</div>` : ''}${wise.length ? `<div class="who">${wise.map(badge).join('')} saw through it</div>` : ''}</div>`; }).join('')}</div><div class="bar2"><button class="big" data-do="shut">BACK</button></div></div>`); },
    end({ winner, wrecks, lesson, tricks, news }) {
      const word = winner === 0 ? 'Won' : winner === 1 ? 'Lost' : 'Even', got = Object.keys(tricks);
      show('end', `<div class="card"><div class="result ${winner === 0 ? 'won' : ''}">${word}</div><div class="tally"><span>${wrecks[0]}</span><span>${wrecks[1]}</span></div>
        ${got.length ? `<div class="found">${got.slice(0, 5).map(k => `<span>${k}</span>`).join('')}</div>` : ''}
        ${news ? `<div class="news"><span class="badge" style="color:var(--youRim);border-color:var(--youRim);padding:6px">${ICON[news]}</span><span>The <b>${NAME[news]}</b> is yours</span></div>` : ''}
        ${lesson ? `<div class="news">${badge(lesson.rival)}<span>${lesson.kind === 'trick' ? `learned <b>${lesson.trick}</b> from you` : `now knows what to do against <b>${lesson.trick}</b>`}</span></div>` : ''}
        <div class="wide"><button class="round" data-do="garage" aria-label="Garage">${ICON.home}${news ? '<i class="dot"></i>' : ''}</button><button class="round" data-do="book" aria-label="Notebook of tricks">${ICON.book}</button><button class="big" data-do="again">FIGHT</button></div></div>`); },
  };
}
