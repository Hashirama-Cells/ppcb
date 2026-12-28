// node tools/match.mjs [fights=12] [driver=regular] [other driver=same] [first seed=1]
// Plays seeded fights between bots with mixed builds and prints who won with which parts, how long it took and which techniques happened.
import { playAll, dice, team, randomBuild } from './play.mjs';
const [n = 12, a = 'regular', b = a, first = 1] = process.argv.slice(2).map((x, i) => i === 0 || i === 3 ? +x : x);
const setups = []; for (let k = 0; k < n; k++) { const seed = first + k, r = dice(seed), three = () => [randomBuild(r), randomBuild(r), randomBuild(r)]; setups.push({ seed, machines: [...team(0, three(), a), ...team(1, three(), b)] }); }
const res = await playAll(setups), short = x => `${x.chassis[0].toUpperCase()}${x.chassis.slice(1)}(${x.roof}/${x.belly}/${x.gadget})`, sum = {}, tricks = {}, add = (o, p) => { for (const k in p) o[k] = (o[k] ?? 0) + p[k]; };
for (const r of res) { const names = t => r.builds.filter(x => x.team === t).map(short).join(' ');
  console.log(`seed ${r.seed}: ${r.winner < 0 ? 'EVEN' : r.winner ? b.toUpperCase() + ' (1) wins' : a.toUpperCase() + ' (0) wins'} ${r.wrecks.join(':')} after ${r.time.toFixed(0)} s | falls ${r.falls} | first break ${r.first?.toFixed(0)} s | longest quiet ${r.quiet.toFixed(0)} s | hash ${r.hash}`);
  console.log(`   0: ${names(0)}\n   1: ${names(1)}\n   techniques: ${Object.entries(r.tricks).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`); add(tricks, r.tricks); add(sum, r.down); }
const avg = f => (res.reduce((s, r) => s + f(r), 0) / res.length).toFixed(1), max = f => Math.max(...res.map(f));
console.log(`\n${n} fights: ${res.filter(r => r.winner === 0).length} won by 0, ${res.filter(r => r.winner === 1).length} by 1, ${res.filter(r => r.winner < 0).length} even. ${avg(r => r.time)} s each, wrecks ${avg(r => r.wrecks[0])}:${avg(r => r.wrecks[1])}, falls ${avg(r => r.falls)}, first break ${avg(r => r.first)} s, longest quiet ${max(r => r.quiet).toFixed(1)} s`);
console.log(`techniques a fight: ${Object.entries(tricks).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(', ')}`);
console.log(`falls by: ${Object.entries(sum).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(', ')}`);
console.log(`not a number ${res.reduce((s, r) => s + r.bad + r.nan, 0)}, steps outside the arena ${res.reduce((s, r) => s + r.outside, 0)}, rescued ${res.flatMap(r => r.rescued).join(' ') || 0}, longest stuck ${max(r => r.stuck).toFixed(1)} s, step ms median ${avg(r => r.ms[0] * 100) / 100} 99 % ${avg(r => r.ms[1] * 100) / 100}`);
