// Thirty whole fights between bots: nothing breaks, nobody is lost, something always happens.
import test from 'node:test'; import assert from 'node:assert/strict';
import { playAll, dice, team, randomBuild } from '../tools/play.mjs';
const setups = Array.from({ length: 30 }, (_, k) => { const r = dice(k + 1), three = () => [randomBuild(r), randomBuild(r), randomBuild(r)], lv = ['regular', 'regular', 'ace', 'green'][k % 4]; return { seed: k + 1, machines: [...team(0, three(), lv), ...team(1, three(), lv)] }; });
const res = await playAll(setups, 3), sum = f => res.reduce((s, r) => s + f(r), 0), max = f => Math.max(...res.map(f));
const all = {}; for (const r of res) for (const k in r.tricks) all[k] = Math.max(all[k] ?? 0, r.tricks[k]);
console.log(`   wrecks a side ${(sum(r => r.wrecks[0] + r.wrecks[1]) / 60).toFixed(1)}, ${(sum(r => r.time) / 30).toFixed(0)} s, falls ${(sum(r => r.falls) / 30).toFixed(1)}, first break ${(sum(r => r.first) / 30).toFixed(1)} s, longest quiet ${max(r => r.quiet).toFixed(1)} s, longest stuck ${max(r => r.stuck).toFixed(1)} s, rescued ${sum(r => r.rescued.length)}, most of one trick in a fight ${JSON.stringify(all)}`);
test('no not-a-number, ever', () => assert.equal(sum(r => r.bad + r.nan), 0));
test('nobody is outside the arena, at most one rescue in 30 fights', () => { assert.equal(sum(r => r.outside), 0); assert.ok(sum(r => r.rescued.length) <= 1, res.map(r => r.rescued.length && r.seed + ' ' + r.rescued).filter(Boolean).join()); });
test('nobody is stuck for more than a few seconds', () => assert.ok(max(r => r.stuck) < 6.1, max(r => r.stuck)));
test('first break before 12 s on average, never quiet for more than 25 s', () => { assert.ok(sum(r => r.first) / 30 < 12); assert.ok(max(r => r.quiet) < 25, max(r => r.quiet)); assert.ok(res.filter(r => r.quiet > 20).length <= 1); });
test('8 to 18 wrecks a side on average, every fight ends in time', () => { const w = sum(r => r.wrecks[0] + r.wrecks[1]) / 60; assert.ok(w >= 8 && w <= 18, w); assert.ok(max(r => r.time) <= 200.1); assert.equal(res.filter(r => r.winner == null).length, 0); });
test('no trick is a habit: none more than 8 times a fight on average', () => { const avg = {}; for (const r of res) for (const k in r.tricks) avg[k] = (avg[k] ?? 0) + r.tricks[k] / 30; for (const k in avg) assert.ok(avg[k] <= 8, k + ' ' + avg[k]); });
