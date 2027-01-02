const test = require("node:test"), assert = require("node:assert/strict");
const { Fight, RIVALS, rival, facing, SIDE, STEP, W, H, R, TRICKS } = require("./core.js"), { play } = require("./bots.cjs");
const run = (f, s) => { const all = []; for (let t = 0; t < s; t += STEP) { f.step(); all.push(...f.take()); } return all; };

test("the picture before the launch tells the truth: the slab shown is the slab that is hit", () => {
  let checked = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const f = new Fight({ level: 1, seed }), r = f.random, angle = -Math.PI / 2 + (r() - 0.5) * 2.2, power = r();
    f.hold(angle, power); const p = f.predict(f.a, angle, power), before = f.b.slabs.map((s) => s.n); f.release();
    let first = null; for (let k = 0; k < 400 && !first; k++) { f.step(); first = f.take().find((e) => e.type === "clash"); }
    if (p.slab === null) { assert.equal(first ?? null, null, `seed ${seed}: hit although none was shown`); continue; }
    if (!first) continue; checked++; assert.equal(first.B, before[p.slab], `seed ${seed}`);
  }
  assert.ok(checked > 60, `${checked} hits`);
});
test("the slab in front when you let go is the fist, also after a wall", () => {
  for (const angle of [-Math.PI / 2, -0.75]) { const f = new Fight({ seed: 3 }); f.hold(angle, 1); run(f, 0.7); const n = f.a.slabs[facing(f.a, angle)].n, p = f.predict(f.a, angle, 1); f.release(); const e = run(f, 2).find((x) => x.type === "clash"); if (p.slab !== null) assert.equal(e.A, n + 2 + (p.banks ? 2 : 0)); }
});
test("both moons always stay in the arena and every launch ends", () => {
  for (let i = 0; i < 40; i++) {
    const f = new Fight({ level: i % 6, seed: i + 1 }), r = f.random; let quiet = 0;
    for (let k = 0; k < 120 * 60 && !f.over; k++) {
      if (f.phase === "aim") { f.hold(r() * 6.28, r()); if (r() < 0.05) f.release(); } else if (r() < 0.02) f.tap();
      const was = f.launches; f.step(); quiet = f.launches === was ? quiet + STEP : 0; assert.ok(quiet < 12, "stuck");
      for (const m of [f.a, f.b]) assert.ok(m.x >= R - 1e-6 && m.x <= W - R + 1e-6 && m.y >= R - 1e-6 && m.y <= H - R + 1e-6 && Number.isFinite(m.rot), `${m.who} at ${m.x},${m.y}`);
      for (const m of [f.a, f.b]) for (const s of m.slabs) assert.ok(Number.isInteger(s.n) && s.n >= 0 && s.n <= 7);
      f.take();
    }
  }
});
test("a tap turns your moon by one slab and costs a charge; without one nothing turns", () => {
  const f = new Fight({ level: 1, seed: 5 }); f.next(f.b); const rot = f.a.rot; assert.equal(f.tap(), true); assert.equal(f.charge, 0); assert.equal(f.tap(), false); run(f, 0.6); assert.ok(Math.abs(f.a.rot - rot - SIDE) < 0.03);
  const g = new Fight({ level: 1, seed: 5 }); g.next(g.b); const r = g.a.rot; g.tap(-1); run(g, 0.6); assert.ok(Math.abs(g.a.rot - r + SIDE) < 0.03);
});
test("a tap just before the blow is a parry, an early one is not", () => {
  let good = 0;
  for (let seed = 1; seed < 30; seed++) { const f = new Fight({ level: 1, seed }); f.next(f.b); let done = false; const all = []; for (let k = 0; k < 500; k++) { f.step(); all.push(...f.take()); if (f.phase === "fly" && !done && f.near()) { done = true; assert.equal(f.tap(), true); } } const e = all.find((x) => x.type === "clash"); if (done && e) { assert.equal(e.parried, true); good++; } }
  assert.ok(good > 15, `${good} parries`);
});
test("drumming on the screen does not parry", () => {
  let hits = 0, parried = 0; for (let seed = 1; seed < 60; seed++) { const f = new Fight({ level: 3, seed }); f.next(f.b); f.charge = 0; for (let k = 0; k < 420 && f.turn === f.b; k++) { if (f.phase === "fly" && k % 16 === 0) f.tap(k % 32 ? 1 : -1); f.step(); for (const e of f.take()) if (e.type === "clash" && e.hit === 1) { hits++; if (e.parried) parried++; } } }
  assert.ok(hits > 40); assert.equal(parried, 0);
});
test("a rival does not die on its own launch", () => {
  let own = 0, all = 0; for (let level = 0; level < 5; level++) for (let i = 1; i < 60; i++) { const f = play(level, "careful", i); if (f.over === "you") { all++; if (f.turn === f.b) own++; } } assert.ok(own / all < 0.05, `${own} of ${all}`);
});
test("every trick can happen", () => {
  const seen = new Set(); for (let level = 0; level < 5; level++) for (let i = 1; i < 60; i++) for (const k in play(level, "ordinary", i).tricks) seen.add(k); seen.add("parry"); // the computer never parries; see the test above
  for (const [k] of TRICKS) assert.ok(seen.has(k), `${k} never happened`);
});
test("choices matter: rivals get harder, and good play beats careless play", () => {
  const rate = (level, style) => { let w = 0; for (let i = 1; i <= 120; i++) if (play(level, style, i).over === "you") w++; return w / 120; };
  assert.ok(rate(0, "careless") > 0.8); assert.ok(rate(1, "ordinary") > 0.8); assert.ok(rate(3, "careful") > rate(3, "careless") + 0.2); assert.ok(rate(2, "ordinary") > rate(4, "ordinary") + 0.2);
});
test("rivals after the fifth keep growing, but no slab passes 7", () => { for (let n = 5; n < 60; n++) assert.ok(rival(n).ring.every((x) => x <= 7)); assert.ok(rival(9).ring.reduce((a, b) => a + b) > RIVALS[4].ring.reduce((a, b) => a + b)); });
