const test = require("node:test"), assert = require("node:assert/strict");
const { Game, STEP, W, rng } = require("./core.js");
// A player who sees the opening and taps with a human's error. miss: spread of the timing, in seconds.
function play(seed, miss, most = 400) {
  const g = new Game(seed), r = rng(seed + 999); let wait = null, was = false;
  for (let n = 0; n < 120 * 1500 && !g.over && g.climbed < most; n++) {
    if (g.fly.mode === "orbit") {
      const can = g.wouldCatch();
      if (wait === null && can && !was) { // aims for the middle of the opening
        const width = 0.5 * openFor(g); const noise = miss * (r() + r() + r() - 1.5);
        wait = Math.max(0, width + noise);
      }
      was = can;
      if (wait !== null) { wait -= STEP; if (wait <= 0 && (miss || g.wouldCatch())) { g.tap(); wait = null; was = false; } }
    }
    g.step();
  }
  return g;
}
const openFor = (g) => { // how long the opening stays, if nothing else moved
  const f = g.fly, angle = f.angle; let t = 0; const l = g.here;
  while (t < 2) { f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; if (!g.wouldCatch()) break; t += STEP; }
  f.angle = angle; f.x = l.x + Math.cos(angle) * f.radius; f.y = l.y + Math.sin(angle) * f.radius; return t;
};
test("every lantern can be reached: a perfect player never gets stuck", () => {
  for (let s = 1; s <= 25; s++) { const g = play(s, 0, 150); assert.ok(g.climbed >= 150, `seed ${s}: ${g.climbed} ${g.over}`); }
});
test("beginners get somewhere, and nobody plays for ever", () => {
  const mid = (miss) => { const a = Array.from({ length: 60 }, (_, s) => play(s + 1, miss).climbed).sort((x, y) => x - y); return [a[6], a[30], a[54]]; };
  const table = Object.fromEntries([0.04, 0.08, 0.12, 0.18].map((m) => [m, mid(m)]));
  console.log("lanterns reached (weak, middle, strong run) by timing error:", JSON.stringify(table));
  assert.ok(table[0.18][1] >= 3); assert.ok(table[0.08][1] >= 10); assert.ok(table[0.08][1] < 200);
});
test("the same seed gives the same game, and lanterns hang on the screen", () => {
  assert.deepEqual(new Game(7).lanterns, new Game(7).lanterns);
  for (let s = 1; s < 50; s++) for (const l of play(s, 0.05, 80).lanterns) assert.ok(l.home - l.sway >= 60 && l.home + l.sway <= W - 60);
});
test("tapping in the air does nothing, and a miss ends the run", () => {
  const g = new Game(3); while (g.wouldCatch()) g.step();
  assert.equal(g.tap(), true); assert.equal(g.tap(), false);
  for (let n = 0; n < 400 && !g.over; n++) g.step();
  assert.ok(["side", "lost"].includes(g.over)); const t = g.time; g.step(); assert.equal(g.time, t); assert.equal(g.tap(), false);
});
test("a second chance works once and keeps the score", () => {
  const g = play(5, 0.2); const { score, at } = g; assert.ok(g.over);
  assert.equal(g.revive(), true); assert.equal(g.over, null); assert.equal(g.score, score); assert.equal(g.at, at);
  while (g.wouldCatch()) g.step(); g.tap(); while (!g.over) g.step();
  assert.equal(g.revive(), false);
});
test("a lantern that burns out ends the run", () => {
  const g = play(11, 0, 12); assert.equal(g.over, null); for (let n = 0; n < 120 * 12 && !g.over; n++) g.step(); assert.equal(g.over, "out");
});
