// Fast checks on the shipped levels: no search. The full proof is node tools/solve.cjs --full.
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("./physics.js");
const LEVELS = require("./levels.js");

const clears = (level, input) => {
  const s = P.createState(level, { events: false });
  return P.shoot(s, input, true) && s.cleared === 1 && s.shot === 1;
};

test("three worlds of twelve, in order, each level with its own id and name", () => {
  assert.equal(LEVELS.length, 36);
  LEVELS.forEach((def, i) => {
    const world = Math.floor(i / 12) + 1;
    assert.equal(def.world, world, def.name);
    assert.equal(def.id, `w${world}-${String((i % 12) + 1).padStart(2, "0")}`, def.name);
  });
  assert.equal(new Set(LEVELS.map((def) => def.name)).size, LEVELS.length);
});

test("every stored solution clears its level with one shot, with the event list on or off", () => {
  for (const def of LEVELS) {
    const level = P.compile(def);
    assert.ok(clears(level, def.solution), def.name);
    const s = P.createState(level);
    P.shoot(s, def.solution);
    assert.equal(s.cleared, 1, def.name);
    assert.equal(P.stars(s), 3, def.name);
  }
});

test("a stored solution is an input a player can make", () => {
  for (const def of LEVELS) {
    const { dir, str, spin, hop } = def.solution, level = P.compile(def);
    assert.ok(Number.isInteger(dir) && dir >= 0 && dir < P.C.DIRS, def.name);
    assert.ok(Number.isInteger(str) && str >= 1 && str <= P.C.NOTCHES, def.name);
    assert.ok(level.spin ? [-1, 0, 1].includes(spin) : spin === 0, def.name);
    assert.ok(level.hop ? hop % P.C.HOP_GRID === 0 && hop >= 0 : hop === 0, def.name);
    // The move a world teaches is part of its stored shot.
    if (def.world === 2) assert.notEqual(spin, 0, def.name);
    if (def.world === 3) assert.ok(hop > 0, def.name);
  }
});

test("the stored solution is not a pixel hunt: enough of the inputs one step away clear too", () => {
  for (const def of LEVELS) {
    const level = P.compile(def), q = def.solution, near = [];
    near.push({ ...q, dir: (q.dir + 1) % P.C.DIRS }, { ...q, dir: (q.dir + P.C.DIRS - 1) % P.C.DIRS });
    if (q.str < P.C.NOTCHES) near.push({ ...q, str: q.str + 1 });
    if (q.str > 1) near.push({ ...q, str: q.str - 1 });
    if (q.hop > 0) near.push({ ...q, hop: q.hop + P.C.HOP_GRID });
    if (q.hop > P.C.HOP_GRID) near.push({ ...q, hop: q.hop - P.C.HOP_GRID });
    const n = near.filter((x) => clears(level, x)).length;
    assert.ok(n >= (def.world === 1 ? 3 : 2), `${def.name}: ${n} of ${near.length}`);
  }
});

test("nothing on a table overlaps or hangs over the rim", () => {
  for (const def of LEVELS) {
    const level = P.compile(def);
    const things = [
      ...level.circles, ...level.stones, ...level.plates,
      { x: level.start[0], y: level.start[1], r: P.C.TOP_R + 2 },
    ];
    things.forEach((a, i) => {
      assert.ok(a.x - a.r >= 0 && a.x + a.r <= P.C.W && a.y - a.r >= 0 && a.y + a.r <= P.C.H, `${def.name}: off the table at ${a.x},${a.y}`);
      for (const b of [...things.slice(i + 1), ...level.holes]) {
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r, `${def.name}: overlap at ${a.x},${a.y} and ${b.x},${b.y}`);
      }
      for (let k = 0; k < level.seg.length; k += 8) {
        const [ax, ay, dx, dy, inv, hw] = level.seg.subarray(k, k + 6);
        const t = Math.max(0, Math.min(1, ((a.x - ax) * dx + (a.y - ay) * dy) * inv));
        assert.ok(Math.hypot(a.x - ax - dx * t, a.y - ay - dy * t) >= a.r + hw, `${def.name}: ${a.x},${a.y} is in a wall`);
      }
    });
  }
});
