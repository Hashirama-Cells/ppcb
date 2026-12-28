// What stays between visits. Works without storage too: then it only lasts until the page closes.
import { DEFAULT_BUILDS, CHASSIS, GUNS, GADGETS, TRICKS } from '../sim/sim.js';
import { BADGES } from './signs.js';
import { PAINTS } from './look.js';

const KEY = 'equal-and-opposite', copy = x => JSON.parse(JSON.stringify(x));
const B = (chassis, roof, belly, gadget) => ({ chassis, roof, belly, gadget });
/** each rival keeps to his own machine, so the player learns to know him */
const OWN = { eel: B('stilt', 'spray', 'breaker', 'gyro'), urchin: B('crab', 'breaker', 'needle', 'tank'), gull: B('stilt', 'needle', 'breaker', 'gyro'), squid: B('crab', 'mortar', 'spray', 'bolts'), ray: B('slab', 'needle', 'breaker', 'tank'), whelk: B('slab', 'breaker', 'mortar', 'tank') };
export const blank = () => ({ v: 1, fights: 0, won: 0, results: [], levels: ['green', 'green', 'green'], lost: 0, lesson: null, last: [], rivals: Object.fromEntries(BADGES.map(b => [b.id, { build: OWN[b.id], book: {}, counters: [], fails: {} }])),
  book: {}, builds: [copy(DEFAULT_BUILDS.crab), copy(DEFAULT_BUILDS.stilt), copy(DEFAULT_BUILDS.slab)], slot: 0, paint: 'cobalt', hops: 0, set: { sound: true, shake: true, buzz: true } });

export const goodBuild = b => !!b && b.chassis in CHASSIS && b.roof in GUNS && b.belly in GUNS && b.gadget in GADGETS;
/** stilt opens after the first fight, slab after the second */
export const open = (s, chassis) => chassis === 'crab' || s.fights >= (chassis === 'stilt' ? 1 : 2);

/** a save that cannot be read must never keep anybody out: then it starts from the beginning */
export function load() { try { return read(); } catch { return blank(); } }
function read() {
  const s = blank(); let t = null; try { t = JSON.parse(localStorage.getItem(KEY)); } catch { /* no storage, or not readable */ }
  if (!t || t.v !== 1) return s;
  const num = (x, d) => Number.isFinite(x) ? x : d;
  s.fights = num(t.fights, 0); s.won = num(t.won, 0); s.lost = num(t.lost, 0); s.hops = num(t.hops, 0);
  if (Array.isArray(t.results)) s.results = t.results.filter(x => [0, .5, 1].includes(x)).slice(-8);
  if (Array.isArray(t.levels) && t.levels.length === 3 && t.levels.every(x => ['green', 'regular', 'ace'].includes(x))) s.levels = t.levels;
  if (Array.isArray(t.last)) s.last = t.last.filter(x => x in s.rivals); if (t.lesson && t.lesson.rival in s.rivals && t.lesson.trick in TRICKS) s.lesson = t.lesson;
  for (const k in s.rivals) { const r = t.rivals?.[k]; if (!r) continue; for (const [n, v] of Object.entries(r.book ?? {})) if (n in TRICKS) s.rivals[k].book[n] = Math.max(0, Math.min(1, num(v, .3))); s.rivals[k].counters = (Array.isArray(r.counters) ? r.counters : []).filter(n => n in TRICKS); for (const [n, v] of Object.entries(r.fails ?? {})) if (n in TRICKS) s.rivals[k].fails[n] = num(v, 0); }
  for (const [n, v] of Object.entries(t.book ?? {})) if (n in TRICKS) s.book[n] = num(v, 1);
  if (Array.isArray(t.builds)) s.builds = s.builds.map((b, i) => goodBuild(t.builds[i]) ? { chassis: t.builds[i].chassis, roof: t.builds[i].roof, belly: t.builds[i].belly, gadget: t.builds[i].gadget } : b);
  s.slot = [0, 1, 2].includes(t.slot) ? t.slot : 0; if (t.paint in PAINTS) s.paint = t.paint; for (const k in s.set) if (typeof t.set?.[k] === 'boolean') s.set[k] = t.set[k];
  return s;
}
export function store(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } }
