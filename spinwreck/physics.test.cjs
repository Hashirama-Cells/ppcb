// node --test physics.test.cjs
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const P = require("./physics.js");
const S = require("./tools/solve.cjs");
const TRIALS = require("./tools/trial-levels.js");

const { C, DT } = P;
const UP = 0, RIGHT = 60, DOWN = 120, LEFT = 180;
const table = (def) => P.createState(P.compile({ pots: [[5, 5]], ...def }));
const speed = (s) => Math.sqrt(s.vx * s.vx + s.vy * s.vy);
const events = (s, type) => s.events.filter((e) => e.type === type);
// Steps until the condition holds or the shot ends; returns whether it held.
function until(s, cond, most = C.MAX_TICKS) {
  for (let i = 0; i < most && !s.done; i++) { P.step(s); if (cond(s)) return true; }
  return false;
}
// Everything that can change, as one string that keeps every bit of every number.
function snapshot(s) {
  const exact = (v) => (Object.is(v, -0) ? "-0" : String(v));
  return [s.x, s.y, s.vx, s.vy, s.mode, s.air, s.tick, s.banks, s.combo, s.left, s.cleared, s.done, s.shot, ...s.alive, ...s.gate, ...s.plate, ...s.stone, ...s.stoneAlive].map(exact).join(",");
}

// ------------------------------------------------------------------ determinism

const BUSY = {
  world: 3,
  blocks: [[12, 70, 20, 5], { p: [100, 0, 100, 24, 76, 0] }, { p: [60, 88, 74, 96, 64, 104] }],
  rails: [[40, 104, 62, 110]], gates: [[0, 40, 30, 40, "a"]], plates: [[86, 120, "a"]],
  bumpers: [[84, 60]], posts: [[46, 74]],
  pots: [[20, 20], [50, 30], [80, 44]], bottles: [[10, 100], [66, 18], [34, 50]],
  kegs: [[30, 24], [62, 56]], stones: [[50, 90], [76, 76]], holes: [[92, 96], [16, 128]],
};
const SHOTS = [];
for (let dir = 3; dir < 240; dir += 17) for (const str of [4, 9, 12]) SHOTS.push({ dir, str, spin: ((dir + str) % 3) - 1, hop: ((dir % 7) + 1) * 12 });

test("the same input gives the same result, bit for bit", () => {
  const a = P.compile(BUSY), b = P.compile(BUSY), first = P.createState(a), second = P.createState(b);
  for (const input of SHOTS) {
    const x = P.cloneState(first), y = P.cloneState(second);
    P.shoot(x, input); P.shoot(y, input);
    assert.equal(snapshot(x), snapshot(y));
  }
});

test("uneven frames give the same result as one run", () => {
  const level = P.compile(BUSY), frames = [1 / 60, 1 / 30, 0.0071, 1 / 144, 0.05, 0.0009, 1 / 90, 0.25, 3];
  SHOTS.slice(0, 12).forEach((input, n) => {
    const whole = P.createState(level), chunks = P.createState(level);
    P.shoot(whole, input);
    P.launch(chunks, input.dir, input.str, input.spin, input.hop);
    let i = n;
    while (!chunks.done) { const alpha = P.advance(chunks, frames[i++ % frames.length]); assert.ok(alpha >= 0 && alpha < 1); }
    assert.equal(snapshot(chunks), snapshot(whole));
    assert.deepEqual(chunks.events, whole.events);
  });
});

test("a copied state carries on exactly as the first", () => {
  const level = P.compile(BUSY), a = P.createState(level);
  P.launch(a, 17, 12, 1, 48);
  for (let i = 0; i < 100; i++) P.step(a);
  const b = P.cloneState(a);
  P.run(a); P.run(b);
  assert.equal(snapshot(a), snapshot(b));
});

test("only + - * / and square roots: no trigonometry, no chance, no clock", () => {
  const src = fs.readFileSync(path.join(__dirname, "physics.js"), "utf8").replace(/\/\/.*$/gm, "");
  assert.deepEqual([...new Set(src.match(/Math\.\w+/g))], ["Math.sqrt"]);
  assert.ok(!/Date|performance\.|\*\*/.test(src));
});

test("240 directions from one table, even and symmetrical", () => {
  for (let i = 0; i < 240; i++) {
    const x = P.DIR_X[i], y = P.DIR_Y[i];
    assert.ok(Math.abs(x * x + y * y - 1) < 3e-9);
    assert.ok(Math.abs(x - Math.sin((i * Math.PI) / 120)) < 1e-9 && Math.abs(y + Math.cos((i * Math.PI) / 120)) < 1e-9);
    const mirror = (240 - i) % 240;
    assert.ok(x === -P.DIR_X[mirror] || x === 0);
    assert.equal(y, P.DIR_Y[mirror]);
    assert.equal(P.nearestDir(x * 7, y * 7), i);
  }
});

// ------------------------------------------------------------------ nothing goes through anything

const THIN = {
  world: 3, hop: false,
  blocks: [[20, 30, 1, 40], [60, 20, 25, 1], { p: [50, 60, 70, 90, 66, 93] }, [0, 100, 30, 6]],
  rails: [[40, 40, 52, 100], [62, 112, 100, 104]], gates: [[34, 20, 46, 8, "a"]], plates: [[5, 5, "a", 1]],
  bumpers: [[80, 60]], posts: [[30, 110], [75, 135]], stones: [[50, 120], [30, 50]], kegs: [[66, 40], [90, 90]],
};
function inside(pts, x, y) {
  let odd = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[j], by = pts[j + 1];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}
const side = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
const crosses = (w, px, py, x, y) => side(w.x1, w.y1, w.x2, w.y2, px, py) * side(w.x1, w.y1, w.x2, w.y2, x, y) < 0 && side(px, py, x, y, w.x1, w.y1) * side(px, py, x, y, w.x2, w.y2) < 0;

test("nothing passes through walls, blocks, rails or the rim at top speed", () => {
  const level = P.compile(THIN), walls = [...level.rails, ...level.gates];
  let fastest = 0, worst = 0;
  const check = (px, py, x, y, r, what) => {
    for (const w of walls) assert.ok(!crosses(w, px, py, x, y), `${what} crossed a rail`);
    for (const b of level.blocks) assert.ok(!inside(b, x, y), `${what} got into a block`);
    assert.ok(x >= r - 1e-9 && x <= 100 - r + 1e-9 && y >= r - 1e-9 && y <= 150 - r + 1e-9, `${what} left the table`);
  };
  for (let dir = 0; dir < 240; dir++) {
    for (const spin of [-1, 0, 1]) {
      const s = P.createState(level, { events: false });
      P.launch(s, dir, 12, spin);
      while (!s.done) {
        P.step(s);
        const v = speed(s);
        if (v > fastest) fastest = v;
        assert.ok(v <= C.V_CAP + 1e-9);
        check(s.px, s.py, s.x, s.y, C.TOP_R, `top ${dir}/${spin}`);
        for (let i = 0; i < 2; i++) check(s.stone[i * 6 + 4], s.stone[i * 6 + 5], s.stone[i * 6], s.stone[i * 6 + 1], level.stoneR[i], `stone ${dir}/${spin}`);
        // overlap with a rail, beyond what one step can put there
        for (const w of level.rails) {
          const dx = w.x2 - w.x1, dy = w.y2 - w.y1, t = Math.max(0, Math.min(1, ((s.x - w.x1) * dx + (s.y - w.y1) * dy) / (dx * dx + dy * dy)));
          worst = Math.max(worst, C.TOP_R + w.hw - Math.hypot(s.x - w.x1 - dx * t, s.y - w.y1 - dy * t));
        }
      }
    }
  }
  assert.ok(fastest > 339, "shots really were at full speed");
  assert.ok(worst < 0.5, `top sank ${worst} into a rail`);
});

test("a stone at the speed cap does not cross a rail", () => {
  for (const angle of [[0, -1], [0.6, -0.8], [-0.28, -0.96]]) {
    const s = table({ rails: [[0, 40, 100, 40]], stones: [[50, 60]], start: [10, 140] });
    P.launch(s, LEFT, 1);
    s.stone[2] = angle[0] * C.V_CAP; s.stone[3] = angle[1] * C.V_CAP;
    until(s, () => { assert.ok(s.stone[1] > 40 + 6 + 1.2 - 1e-6); return false; });
  }
});

// ------------------------------------------------------------------ each element

test("launch speed by notch, and what a weak and a full shot do on an empty table", () => {
  assert.equal(P.speedFor(1), C.V_MIN);
  assert.equal(P.speedFor(12), C.V_MAX);
  assert.deepEqual(P.launchVelocity(RIGHT, 12), [340, 0]);
  const travel = (str) => {
    const s = table({});
    P.launch(s, UP, str);
    let d = 0;
    until(s, () => { d += Math.hypot(s.x - s.px, s.y - s.py); return false; });
    return { d, t: s.tick * DT };
  };
  const weak = travel(1), full = travel(12);
  assert.ok(weak.d > 30 && weak.d < 75, `weak ${weak.d}`);
  assert.ok(full.d > 450, `full ${full.d}`);
  assert.ok(full.t > 3 && full.t < 7, `full lasts ${full.t}`);
});

test("rim, block and angled block turn the top back", () => {
  let s = table({ start: [50, 40] });
  P.launch(s, UP, 6);
  assert.ok(until(s, () => s.vy > 0));
  assert.ok(Math.abs(s.y - C.TOP_R) < 1e-9 && s.vx === 0 && s.banks === 1);
  s = table({ blocks: [[40, 80, 20, 10]] });
  P.launch(s, UP, 6);
  assert.ok(until(s, () => s.vy > 0));
  assert.ok(Math.abs(s.y - 94) < 1e-9);
  assert.equal(events(s, "hit")[0].what, "block");
  s = table({ blocks: [{ p: [40, 60, 60, 60, 40, 80] }] }); // a 45 degree face, looking down and right
  P.launch(s, UP, 6);
  assert.ok(until(s, () => s.banks > 0));
  assert.ok(s.vx > 50 && Math.abs(s.vy) < 30, "turned off to the side");
});

test("a rubber bumper kicks four times in a shot, then tires; a post just turns", () => {
  const ratios = (def) => {
    const s = table(def);
    P.launch(s, UP, 8);
    const got = [];
    for (let i = 0; i < 6; i++) {
      // put it back in front of the bumper, going up at a fixed speed
      s.x = 50; s.y = 70; s.vx = 0; s.vy = -200;
      let before = 200;
      assert.ok(until(s, () => { if (s.vy > 0) return true; before = speed(s); return false; }, 200));
      got.push(s.vy / before);
    }
    return got;
  };
  ratios({ bumpers: [[50, 40]] }).forEach((r, i) => assert.ok(Math.abs(r - (i < 4 ? C.E_BUMPER : C.E_BUMPER_TIRED)) < 0.01, `hit ${i}: ${r}`));
  ratios({ posts: [[50, 40]] }).forEach((r) => assert.ok(Math.abs(r - C.E_POST) < 0.01));
});

test("a pot breaks at a medium hit and shrugs off a light one", () => {
  const soft = table({ pots: [[50, 110]] });
  P.shoot(soft, { dir: UP, str: 1 });
  assert.equal(soft.alive[0], 1);
  assert.ok(soft.y > 110 + 8.4 && soft.cleared === 0 && soft.banks === 1, "bounced off");
  const hard = table({ pots: [[50, 100]] });
  P.launch(hard, UP, 6);
  let before = 0;
  assert.ok(until(hard, () => { if (!hard.alive[0]) return true; before = hard.vy; return false; }));
  assert.ok(Math.abs(hard.vy / before - C.POT_KEEP) < 0.01, "smashed straight through, a little slower");
  assert.equal(hard.cleared, 1);
  assert.deepEqual(events(hard, "break").map((e) => [e.kind, e.by, e.n, e.left]), [["pot", "top", 1, 0]]);
  assert.equal(events(hard, "clear")[0].stars, 3);
});

test("a bottle breaks at a light hit", () => {
  const s = table({ pots: [], bottles: [[50, 110]] });
  P.shoot(s, { dir: UP, str: 1 });
  assert.ok(s.cleared === 1 && s.y < 110);
});

test("breaks are counted into a combo, with the bounces before them", () => {
  const s = table({ pots: [[50, 100]], bottles: [[50, 70], [50, 120]] });
  P.shoot(s, { dir: UP, str: 10 });
  assert.deepEqual(events(s, "break").map((e) => [e.n, e.banks]), [[1, 0], [2, 0], [3, 0]]);
  assert.equal(s.combo, 3);
  const back = table({ pots: [[50, 100]] });
  P.shoot(back, { dir: DOWN, str: 8 });
  assert.equal(events(back, "break")[0].banks, 1, "off the rim first");
});

test("a keg hit hard bursts, breaks what is near, sets off the next and throws the top", () => {
  const s = table({ pots: [[66, 60]], bottles: [[34, 60], [90, 60]], kegs: [[50, 60], [50, 38]] });
  s.level.start[1] = 90;
  P.launch(s, UP, 6);
  assert.ok(until(s, () => events(s, "boom").length === 1));
  assert.ok(s.vy > 0, "thrown back");
  assert.equal(s.alive[1], 0, "the bottle beside it");
  assert.equal(s.alive[0], 0, "the pot beside it");
  assert.equal(s.alive[2], 1, "the far bottle stands");
  until(s, () => false);
  const booms = events(s, "boom");
  assert.equal(booms.length, 2, "the second keg goes too");
  assert.equal(booms[1].t - booms[0].t, C.FUSE_CHAIN - 1);
  assert.deepEqual(booms.map((b) => b.n), [1, 4]);
});

test("a keg touched softly stays whole", () => {
  const s = table({ kegs: [[50, 110]] });
  P.launch(s, UP, 1);
  s.vy = -40;
  until(s, () => false);
  assert.equal(events(s, "boom").length, 0);
});

test("a blast pushes stones", () => {
  const s = table({ kegs: [[50, 60]], stones: [[66, 60]], start: [50, 90] });
  P.shoot(s, { dir: UP, str: 6 });
  assert.ok(s.stone[0] > 75 && Math.abs(s.stone[1] - 60) < 1);
});

test("a heavy stone is pushed, slides, breaks things and comes to rest", () => {
  const s = table({ pots: [[50, 70]], stones: [[50, 95]] });
  P.shoot(s, { dir: UP, str: 10 });
  assert.equal(events(s, "break")[0].by, "stone");
  assert.ok(s.stone[1] < 70, `stone went to ${s.stone[1]}`);
  assert.ok(s.stone[2] === 0 && s.stone[3] === 0 && s.done === 1);
});

test("a pushed stone falls into a hole", () => {
  const s = table({ stones: [[50, 95]], holes: [[50, 65]] });
  P.shoot(s, { dir: UP, str: 12 });
  assert.equal(s.stoneAlive[0], 0);
  assert.equal(events(s, "stonefall").length, 1);
});

test("stones knock into each other", () => {
  const s = table({ stones: [[50, 95], [50, 70]] });
  P.shoot(s, { dir: UP, str: 12 });
  assert.ok(s.stone[7] < 70, "the second one moved on");
});

test("a top in a hole ends the shot", () => {
  const s = table({ holes: [[50, 90]] });
  P.shoot(s, { dir: UP, str: 12 });
  assert.equal(s.mode, P.FELL);
  assert.ok(s.done === 1 && s.tick < 60 && events(s, "fall").length === 1);
});

test("a low rail stops a grounded top and a hop clears it", () => {
  const grounded = table({ world: 3, rails: [[0, 95, 100, 95]], pots: [[50, 55]] });
  P.shoot(grounded, { dir: UP, str: 6 });
  assert.equal(grounded.alive[0], 1);
  const hopped = table({ world: 3, rails: [[0, 95, 100, 95]], pots: [[50, 55]] });
  P.shoot(hopped, { dir: UP, str: 6, hop: 36 });
  assert.equal(hopped.alive[0], 0);
});

test("a plate opens its gate, and the gate stays open for the next shot", () => {
  const def = { pots: [[50, 25]], gates: [[30, 50, 70, 50, "a"]], plates: [[85, 132, "a"]] };
  const s = table(def);
  P.shoot(s, { dir: UP, str: 5 });
  assert.equal(s.alive[0], 1, "shut gate in the way");
  P.shoot(s, { dir: RIGHT, str: 2 });
  assert.equal(s.gate[0], 0);
  assert.deepEqual(events(s, "gate").map((e) => e.i), [0]);
  P.shoot(s, { dir: UP, str: 6 });
  assert.equal(s.alive[0], 0);
  assert.equal(P.stars(s), 1);
  assert.throws(() => P.compile({ gates: [[0, 1, 2, 3, "x"]] }), /no plate/);
});

test("a stone resting on a plate opens the gate too", () => {
  const s = table({ stones: [[50, 95]], gates: [[0, 20, 40, 20, "a"]], plates: [[50, 62, "a"]] });
  P.shoot(s, { dir: UP, str: 12 });
  assert.equal(s.gate[0], 0);
  assert.equal(events(s, "plate")[0].by, "stone");
});

test("the top slows, topples and stops", () => {
  const s = table({});
  P.launch(s, UP, 1);
  assert.ok(until(s, () => s.mode === P.TOPPLED));
  assert.ok(speed(s) < C.TOPPLE_V);
  until(s, () => false);
  assert.ok(s.done === 1 && s.vx === 0 && s.vy === 0);
  assert.equal(events(s, "topple").length, 1);
});

// ------------------------------------------------------------------ spin

test("a spinning top curves the way of the switch, by a margin that shows", () => {
  const at = (spin) => { const s = table({ world: 2 }); P.launch(s, UP, 6, spin); for (let i = 0; i < 120; i++) P.step(s); return s; };
  const l = at(-1), m = at(0), r = at(1);
  assert.ok(r.x - 50 > 10 && 50 - l.x > 10 && m.x === 50, `${l.x} ${r.x}`);
  assert.ok(Math.abs(r.x + l.x - 100) < 1e-9, "left is the mirror of right");
  assert.ok(Math.abs(speed(r) - speed(m)) < 1e-9, "curving costs no speed");
});

test("a spinning top grips a wall and the bounce bends", () => {
  const off = (spin) => {
    const s = table({ world: 2, start: [50, 14] });
    P.launch(s, UP, 8, spin);
    assert.ok(until(s, () => s.banks > 0));
    return (Math.atan2(s.vx, s.vy) * 180) / Math.PI;
  };
  // Heading down the table after the bounce, a right-hand spin bends it further to its right,
  // which is the left of the screen.
  assert.ok(off(1) < -10 && off(-1) > 10 && Math.abs(off(0)) < 1e-9, `${off(-1)} ${off(1)}`);
});

test("no spin in the first world and no hop before the third", () => {
  const one = table({ world: 1 });
  P.launch(one, UP, 5, 1, 12);
  assert.ok(one.spin === 0 && one.hopAt === 0 && P.hop(one) === 0);
  const two = table({ world: 2 });
  P.launch(two, UP, 5, 1);
  assert.ok(two.spin === 1 && P.hop(two) === 0);
});

// ------------------------------------------------------------------ hop

test("a tap takes hold on the next twentieth of a second, once, for a third of a second", () => {
  const s = table({ world: 3 });
  P.launch(s, UP, 6);
  assert.equal(P.hop(s), C.HOP_GRID, "too early waits for the first slot");
  s.hopAt = 0;
  for (let i = 0; i < 29; i++) P.step(s);
  assert.equal(P.hop(s), 36);
  assert.equal(P.hop(s), 0, "one tap only");
  assert.ok(until(s, () => s.air > 0));
  assert.equal(s.tick, 37);
  const v = speed(s);
  let steps = 1;
  while (s.air > 0) { assert.equal(speed(s), v, "no friction in the air"); P.step(s); steps++; }
  assert.equal(steps, C.HOP_TICKS);
  assert.equal(events(s, "land").length, 1);
  assert.equal(P.hop(s), 0);
  // A tap given live is the same shot as the stored one.
  const live = table({ world: 3, pots: [[50, 55]] }), stored = table({ world: 3, pots: [[50, 55]] });
  P.launch(live, UP, 6);
  for (let i = 0; i < 100; i++) P.step(live);
  const at = P.hop(live);
  P.run(live);
  P.shoot(stored, { dir: UP, str: 6, hop: at });
  assert.equal(snapshot(live), snapshot(stored));
});

test("a toppled top cannot hop", () => {
  const s = table({ world: 3 });
  P.launch(s, UP, 1);
  until(s, () => s.mode === P.TOPPLED);
  assert.equal(P.hop(s), 0);
});

test("a hop clears a hole and passes over pots", () => {
  const def = { world: 3, holes: [[50, 95]], pots: [[50, 78]] };
  const over = table(def);
  P.launch(over, UP, 6, 0, 24);
  until(over, () => over.y < 60);
  assert.ok(over.mode === P.SPINNING && over.alive[0] === 1);
  const into = table(def);
  P.shoot(into, { dir: UP, str: 6 });
  assert.equal(into.mode, P.FELL);
});

test("the landing stomps: breaks a pot however slowly, bursts a keg, shoves a stone, presses a plate", () => {
  // Where an unhindered hop from the start comes down.
  const probe = table({ world: 3 });
  P.launch(probe, UP, 1, 0, 12);
  until(probe, () => events(probe, "land").length === 1);
  const y = probe.y;
  const pot = table({ world: 3, pots: [[50, y]] });
  P.shoot(pot, { dir: UP, str: 1, hop: 12 });
  assert.deepEqual(events(pot, "break").map((e) => [e.by, e.hopped]), [["stomp", true]]);
  const keg = table({ world: 3, kegs: [[50, y]] });
  P.shoot(keg, { dir: UP, str: 1, hop: 12 });
  assert.equal(keg.alive[1], 0);
  assert.equal(events(keg, "boom")[0].t, events(keg, "land")[0].t);
  const stone = table({ world: 3, stones: [[50, y - 4]] });
  P.shoot(stone, { dir: UP, str: 1, hop: 12 });
  assert.ok(stone.stone[1] < y - 8, `stone shoved to ${stone.stone[1]}`);
  const plate = table({ world: 3, gates: [[0, 20, 40, 20, "a"]], plates: [[50, y, "a", 2]] });
  P.launch(plate, UP, 1, 0, 12);
  until(plate, () => plate.plate[0] === 1);
  assert.equal(events(plate, "land").length, 1, "pressed by landing, not in passing");
});

// ------------------------------------------------------------------ the level, shot after shot

test("broken things stay broken, moved stones stay put, three shots and no more", () => {
  const s = table({ pots: [[50, 70], [10, 10]], stones: [[62, 115]] });
  P.shoot(s, { dir: UP, str: 5 });
  assert.equal(s.alive[0], 0);
  P.shoot(s, { dir: 20, str: 7 });
  const moved = [s.stone[0], s.stone[1]];
  assert.ok(moved[0] !== 62 || moved[1] !== 115);
  P.launch(s, LEFT, 1);
  assert.deepEqual([s.x, s.y, s.shot, s.combo], [50, 132, 3, 0], "the top is back on the chalk circle");
  assert.deepEqual([s.stone[0], s.stone[1], s.alive[0], s.left], [moved[0], moved[1], 0, 1]);
  P.run(s);
  assert.equal(P.launch(s, UP, 5), false);
  assert.equal(P.stars(s), 0);
});

test("stars by the shot that clears, and no shot after clearing or while one runs", () => {
  const s = table({ pots: [[50, 70]] });
  P.launch(s, LEFT, 1);
  assert.equal(P.launch(s, UP, 5), false);
  P.run(s);
  P.shoot(s, { dir: UP, str: 6 });
  assert.equal(P.stars(s), 2);
  assert.equal(P.shoot(s, { dir: UP, str: 6 }), false);
  assert.throws(() => P.launch(table({}), 240, 1), /bad aim/);
  assert.throws(() => P.compile({ potz: [] }), /unknown key/);
});

test("a stone left on the chalk circle is nudged aside for the next shot", () => {
  const s = table({ stones: [[52, 130]] });
  P.launch(s, UP, 5);
  assert.ok(Math.hypot(s.stone[0] - 50, s.stone[1] - 132) > 10);
});

test("the dotted line is the real first half second and changes nothing", () => {
  const level = P.compile(BUSY), s = P.createState(level), out = new Float64Array(64);
  const before = snapshot(s), n = P.preview(s, 11, 9, 1, out);
  assert.equal(n, 15);
  assert.equal(snapshot(s), before);
  P.launch(s, 11, 9, 1);
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 8; t++) P.step(s);
    assert.deepEqual([out[i * 2], out[i * 2 + 1]], [s.x, s.y]);
  }
});

// ------------------------------------------------------------------ the solver

test("the solver finds exactly what replaying finds", () => {
  for (const def of [TRIALS[0], TRIALS[6]]) {
    const level = P.compile(def), from = P.createState(level, { events: false });
    const a = P.cloneState(from), b = P.cloneState(from);
    let tried = 0;
    for (let dir = 0; dir < 240; dir += 8) {
      for (const spin of level.spin ? [-1, 1] : [0]) {
        S.trySet(level, from, a, b, dir, 9, spin, 4, (end, slot) => {
          const again = P.cloneState(from);
          P.shoot(again, { dir, str: 9, spin, hop: slot * C.HOP_GRID }, true);
          assert.equal(snapshot(again), snapshot(end), `${def.id} ${dir}/${spin}/${slot}`);
          tried++;
        });
      }
    }
    assert.ok(tried >= 30);
  }
});

test("the solver's answers clear their levels, on all cores, in coarse and full", async () => {
  const pool = S.createPool();
  try {
    for (const def of [TRIALS[0], TRIALS[5]]) {
      const coarse = await S.solveLevel(def, { mode: "coarse", pool, three: false });
      const full = await S.solveLevel(def, { mode: "full", pool, three: false });
      for (const r of [coarse, full]) {
        assert.ok(r.solves > 0, `${def.id} ${r.mode}`);
        const s = P.createState(P.compile(def), { events: false });
        P.shoot(s, r.best);
        assert.equal(s.cleared, 1);
      }
      assert.ok(full.best.neighbours >= coarse.best.neighbours);
    }
    // A level small enough to count by hand: every aim without a tap, both ways.
    const full = await S.solveLevel(TRIALS[0], { mode: "full", pool, three: false });
    const level = P.compile(TRIALS[0]);
    let n = 0;
    for (let dir = 0; dir < 240; dir++) for (let str = 1; str <= 12; str++) { const s = P.createState(level, { events: false }); P.shoot(s, { dir, str }); n += s.cleared; }
    assert.equal(full.solves, n);
    assert.equal(full.inputs, 2880);
  } finally {
    await pool.close();
  }
});

// ------------------------------------------------------------------ the game's levels, once there are any

test("every level's stored solution clears it", { skip: !fs.existsSync(path.join(__dirname, "levels.js")) }, () => {
  for (const def of S.loadLevels(path.join(__dirname, "levels.js"))) {
    assert.ok(def.solution, `${def.name} has no stored solution`);
    const s = P.createState(P.compile(def), { events: false });
    P.shoot(s, def.solution);
    assert.equal(s.cleared, 1, def.name);
  }
});
