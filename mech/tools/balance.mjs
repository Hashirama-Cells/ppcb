// node tools/balance.mjs [chassis|roof|belly|gadget|mix|all] [seeds] [driver=regular] [more settings as JSON, e.g. {"bends":{...}}] [first seed of mix]
// Does one part win too much? Two ways to ask:
//   duel: three machines with part X against three with part Y, everything else the same on both sides, both ends of the arena.
//   mix:  six random machines a fight. How often does the side with more of a part win?
import { playAll, dice, team, randomBuild, CHASSIS_NAMES, GUN_NAMES, GADGET_NAMES } from './play.mjs';
const [what = 'all', n = 8, driver = 'regular', more = '{}', first = 1] = process.argv.slice(2); const N = +n;
const LISTS = { chassis: CHASSIS_NAMES, roof: GUN_NAMES, belly: GUN_NAMES, gadget: GADGET_NAMES };
// the machines a part is tried in: two kits of three, printed apart, because a part may be strong with one partner and weak with another
const KITS = {
  chassis: [[{ roof: 'breaker', belly: 'needle', gadget: 'tank' }, { roof: 'needle', belly: 'breaker', gadget: 'gyro' }, { roof: 'spray', belly: 'breaker', gadget: 'tank' }], [{ roof: 'needle', belly: 'mortar', gadget: 'tank' }, { roof: 'mortar', belly: 'spray', gadget: 'gyro' }, { roof: 'breaker', belly: 'spray', gadget: 'bolts' }]],
  roof: [[{ chassis: 'crab', belly: 'needle', gadget: 'tank' }, { chassis: 'stilt', belly: 'breaker', gadget: 'gyro' }, { chassis: 'slab', belly: 'breaker', gadget: 'tank' }], [{ chassis: 'crab', belly: 'spray', gadget: 'bolts' }, { chassis: 'stilt', belly: 'mortar', gadget: 'tank' }, { chassis: 'slab', belly: 'needle', gadget: 'gyro' }]],
  belly: [[{ chassis: 'crab', roof: 'breaker', gadget: 'tank' }, { chassis: 'stilt', roof: 'needle', gadget: 'gyro' }, { chassis: 'slab', roof: 'needle', gadget: 'tank' }], [{ chassis: 'crab', roof: 'mortar', gadget: 'bolts' }, { chassis: 'stilt', roof: 'spray', gadget: 'tank' }, { chassis: 'slab', roof: 'breaker', gadget: 'gyro' }]],
  gadget: [[{ chassis: 'crab', roof: 'breaker', belly: 'needle' }, { chassis: 'stilt', roof: 'spray', belly: 'breaker' }, { chassis: 'slab', roof: 'breaker', belly: 'needle' }], [{ chassis: 'crab', roof: 'mortar', belly: 'spray' }, { chassis: 'stilt', roof: 'needle', belly: 'mortar' }, { chassis: 'slab', roof: 'mortar', belly: 'breaker' }]],
};
const pct = x => (100 * x).toFixed(0).padStart(3) + ' %', opt = JSON.parse(more);
async function duel(kind) {
  const list = LISTS[kind], setups = [];
  KITS[kind].forEach((kit, q) => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (let s = 1; s <= N; s++) for (const swap of [0, 1]) {
    const A = kit.map(k => ({ ...k, [kind]: list[i] })), B = kit.map(k => ({ ...k, [kind]: list[j] }));
    setups.push({ seed: s * 31 + i * 7 + j + q * 1000, ...opt, tag: [i, j, swap, q], machines: [...team(0, swap ? B : A, driver), ...team(1, swap ? A : B, driver)] }); } });
  const res = await playAll(setups), empty = () => list.map(() => list.map(() => [0, 0, 0, 0])), W = [empty(), empty(), empty()];   // kit 1, kit 2, both. Each cell: won, fights, wrecks made, lost
  for (const r of res) { const [i, j, swap, q] = r.tag, mine = r.wrecks[swap], his = r.wrecks[1 - swap], p = r.winner < 0 ? .5 : r.winner === swap ? 1 : 0; for (const w of [W[q], W[2]]) { [p, 1, mine, his].forEach((v, k) => w[i][j][k] += v); [1 - p, 1, his, mine].forEach((v, k) => w[j][i][k] += v); } }
  console.log(`\n${kind.toUpperCase()} duels, ${driver}, ${4 * N} fights a pair: won, and share of all wrecks`);
  list.forEach((x, i) => { const all = w => w[i].reduce((a, c) => a.map((v, k) => v + c[k]), [0, 0, 0, 0]), say = c => `${pct(c[0] / c[1])} (${pct(c[2] / (c[2] + c[3])).trim()})`;
    console.log(`  ${x.padEnd(8)} all ${say(all(W[2]))} | kit 1 ${say(all(W[0]))}  kit 2 ${say(all(W[1]))} | ${list.map((y, j) => i === j ? '' : `${y} ${say(W[2][i][j])}`).filter(Boolean).join('  ')}`); });
  return res;
}
async function mix() {
  const setups = []; for (let s = +first; s < +first + N; s++) { const r = dice(s + 5000), three = () => [randomBuild(r), randomBuild(r), randomBuild(r)]; setups.push({ seed: s, ...opt, machines: [...team(0, three(), driver), ...team(1, three(), driver)] }); }
  const res = await playAll(setups); console.log(`\nMIX, ${driver}, ${N} fights of six random machines: when one side has more of a part, how often does it win`);
  for (const kind of ['chassis', 'gun', 'gadget']) for (const x of LISTS[kind] ?? GUN_NAMES) { let won = 0, k = 0, d = 0, e = 0; for (const r of res) { const c = t => r.builds.filter(b => b.team === t).reduce((s, b) => s + (kind === 'gun' ? (b.roof === x) + (b.belly === x) : b[kind] === x), 0), diff = c(0) - c(1); if (!diff) continue; const s = diff > 0 ? 0 : 1; k++; won += r.winner < 0 ? .5 : r.winner === s ? 1 : 0; d += r.wrecks[s]; e += r.wrecks[1 - s]; } console.log(`  ${kind.padEnd(8)}${x.padEnd(8)} ${pct(won / k)} of ${String(k).padStart(3)} fights, wrecks ${pct(d / (d + e))}`); }
  return res;
}
for (const k of what === 'all' ? ['chassis', 'roof', 'belly', 'gadget', 'mix'] : what.split(',')) { const res = await (k === 'mix' ? mix() : duel(k)); const m = f => res.reduce((s, r) => s + f(r), 0) / res.length; console.log(`  (${res.length} fights, ${m(r => r.time).toFixed(0)} s, wrecks ${m(r => r.wrecks[0] + r.wrecks[1]).toFixed(1)}, falls ${m(r => r.falls).toFixed(1)}, rescued ${res.flatMap(r => r.rescued).join(' ') || 0}, bad ${m(r => r.bad + r.nan)})`); }
