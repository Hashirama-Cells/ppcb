// The table "Shape of the balance": a full breaker is 23.1 kN s on the upper hull.
import test from 'node:test'; import assert from 'node:assert/strict';
import { topple, falls, window } from './helpers.mjs';
const side = Math.PI / 2, within = (a, b, t, what) => assert.ok(Math.abs(a - b) <= t + 1e-9, `${what}: window ${a}, wanted ${b}`);

test('one full hit: every whole machine stays up, standing or crouching', () => { for (const c of ['stilt', 'crab', 'slab']) for (const crouch of [0, 1]) for (const ax of [0, side, Math.PI]) assert.ok(!falls(c, { hits: [0], crouch, ax }), c); });
test('own full roof breaker: crab and slab stay up, the stilt falls unless it crouches or carries the gyro', () => {
  assert.ok(!falls('crab', { own: 1 })); assert.ok(!falls('slab', { own: 1 })); assert.ok(falls('stilt', { own: 1 })); assert.ok(!falls('stilt', { own: 1, crouch: 1 })); assert.ok(!falls('stilt', { own: 1, gadget: 'gyro' })); });
test('hit within 0.35 s after his own full roof breaker: falls', () => { within(window('crab', { own: 1 }, k => ({ hits: [k] })), .35, .1, 'crab roof'); assert.ok(falls('stilt', { own: 1, slot: 1, hits: [.2] })); within(window('stilt', { own: 1, slot: 1 }, k => ({ hits: [k] })), .3, .1, 'stilt belly'); });
test('the same but crouched, or fired from the belly: the crab stays up', () => { for (const k of [.05, .15, .3]) { assert.ok(!falls('crab', { own: 1, crouch: 1, hits: [k] })); assert.ok(!falls('crab', { own: 1, slot: 1, hits: [k] })); } });
test('front plate gone, two full hits together: falls. Whole: stays up', () => { assert.ok(falls('crab', { lose: ['front'], hits: [0, 0] })); assert.ok(!falls('crab', { hits: [0, 0] })); });
test('front and a side plate gone: falls by his own full roof breaker, not when crouched or tapped', () => { const lose = ['front', 'left']; assert.ok(falls('crab', { lose, own: 1 })); assert.ok(!falls('crab', { lose, own: 1, crouch: 1 })); assert.ok(!falls('crab', { lose, own: 1, charge: .7 })); });
test('cracked leg, two full hits within 0.75 s from that side: falls', () => within(window('crab', { leg: 1, ax: side }, k => ({ hits: [0, k] })), .75, .1, 'cracked leg'));
test('slab: any of these, stays up', () => { for (const o of [{ own: 1, hits: [.1] }, { own: 1, hits: [.3] }, { lose: ['front'], hits: [0, 0] }, { lose: ['front', 'left'], own: 1 }, { leg: 1, ax: side, hits: [0, .3] }]) assert.ok(!falls('slab', o), JSON.stringify(o)); });
