// Skill pays: the same machines and the same steady hand on both sides, but one side waits for the foe's kick, crouches when aimed at, finishes the fallen and aims high.
import test from 'node:test'; import assert from 'node:assert/strict';
import { playAll, team } from '../tools/play.mjs';
const kit = [{ chassis: 'crab', roof: 'breaker', belly: 'needle', gadget: 'tank' }, { chassis: 'stilt', roof: 'spray', belly: 'breaker', gadget: 'gyro' }, { chassis: 'crab', roof: 'needle', belly: 'breaker', gadget: 'tank' }];
const good = { habits: { wait: 1, finish: 1, brace: 1, high: 1 }, aimError: .018, reloadX: 1 }, none = { habits: {}, aimError: .018, reloadX: 1 };
test('40 mirrored fights: the skilled side wins at least 21, more than it loses, and knocks down more than twice as often', async () => {
  const res = await playAll(Array.from({ length: 40 }, (_, k) => { const t = k % 2; return { seed: 100 + (k >> 1), tag: t, limit: { time: 90, wrecks: 12 }, machines: [...team(0, kit, 'regular', t ? none : good), ...team(1, kit, 'regular', t ? good : none)] }; }), 3);
  let won = 0, lost = 0, a = 0, b = 0, w = 0, l = 0; for (const r of res) { if (r.winner === r.tag) won++; else if (r.winner >= 0) lost++; a += r.knocks[r.tag]; b += r.knocks[1 - r.tag]; w += r.wrecks[r.tag]; l += r.wrecks[1 - r.tag]; }
  console.log(`   won ${won}, lost ${lost}, even ${40 - won - lost}, wrecks ${w}:${l}, knockdowns ${a}:${b}`); assert.ok(won >= 21 && won > lost, `${won}:${lost}`); assert.ok(a > 2 * b, `${a}:${b}`); });
