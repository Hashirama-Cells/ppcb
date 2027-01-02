// Rules of the glow and its bursts, the lamps, the daily gift and today's sky. `node --test burst.test.cjs`, about half a minute.
const test = require("node:test"), assert = require("node:assert/strict");
const { STEP, rng, level } = require("./core.js"), { Wild, KITS, BURSTS, LAMPS, TUNE } = require("./wild.js"), Book = require("./book.js");
const G = TUNE.glow, FLIES = Object.keys(KITS);

// A run at lantern `at` with the sky open and nothing on the table.
function fly(opts = {}, at = 12, seed = 4) {
  const g = new Wild(seed, false, opts), l = g.lanterns[0]; Object.assign(l, level(at), { i: at, sway: 0 }); g.lanterns = [l]; g.bits = []; g.wild = null; for (let k = 0; k < 6; k++) g._hang();
  g.at = g.climbed = at; Object.assign(g.fly, { radius: l.orbit, spin: l.turn, left: l.burn }); g._place(true); g._open(); g.wild.due = at + TUNE.every; g.events.length = 0; return g;
}
const run = (g, secs, each = () => {}) => { const seen = []; for (let n = 0; n < secs / STEP && !g.over && !g.choice; n++) { g.step(); seen.push(...g.events.splice(0)); each(); } return seen; };
const fill = (g) => { g.burst.fill = g.glowNeed(); };
const fire = (g) => { fill(g); assert.equal(g.fireBurst(), true); };
// Taps when a catch is certain, until something is caught.
function catchOne(g, want = () => true) {
  const from = g.at, seen = [];
  for (let n = 0; n < 20 / STEP && g.at === from && !g.over; n++) { if (g.choice) { if (g.choice.wait <= 0) g.pick(0); } else if (g.fly.mode === "orbit" && !g.fly.home && g.wouldCatch() && want()) g.tap(); g.step(); seen.push(...g.events.splice(0)); g.fly.left = Math.max(g.fly.left, 2); }
  assert.ok(g.at > from, "nothing caught"); return seen;
}
const miss = (g) => { let n = 0; while (g.wouldCatch() && n++ < 2000) g.step(); g.events.length = 0; assert.equal(g.tap(), true); };

test("the glow: a catch is 1, a bullseye 2, the first burst takes 8 and each one after that more, up to a cap", () => {
  const g = new Wild(1, false, {}); let want = 0;
  for (let k = 0; k < 4; k++) { const e = catchOne(g).find((q) => q.isBullseye !== undefined); want += e.isBullseye ? 2 : 1; assert.equal(g.burst.fill, Math.min(8, want)); }
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((used) => { g.burst.used = used; return g.glowNeed(); }), [8, 10, 12, 14, 16, 16]);
  g.burst.used = 0; g.burst.fill = 7; g.choice = null; assert.equal(g.canBurst(), false); assert.equal(g.fireBurst(), false); g._feed(5); assert.equal(g.burst.fill, 8); assert.equal(g.canBurst(), true);
});
test("nothing bursts while cards lie there or after the end, and nothing fills while a burst runs", () => {
  const g = fly({ fly: "ice" }); fill(g); g._offer(); assert.equal(g.canBurst(), false); g.choice = null; g.over = "side"; assert.equal(g.canBurst(), false); g.over = null;
  assert.equal(g.fireBurst(), true); assert.equal(g.burst.fill, 0); catchOne(g); assert.ok(g.bursting()); assert.equal(g.burst.fill, 0); assert.equal(g.fireBurst(), false);
});
test("a burst before the first card opens the sky, and the first card still comes on time", () => {
  const g = new Wild(6, true, { fly: "lime" }); g.burst.fill = 8; assert.equal(g.fireBurst(), true); assert.ok(g.wild); assert.equal(g.choice, null); assert.equal(g.wild.due, TUNE.first);
});
test("Big Bang breaks everything on the screen, and the lanterns burn as long as before", () => {
  const g = fly({ fly: "lime" }); g.wild.stars.push({ x: 100, y: g.here.y + 120, gone: false }); g.wild.due = 999; g.wild.need = 1e9;
  const next = g.lantern(g.at + 1), burn = next.burn; fire(g); run(g, 1.5); assert.ok(next.bare); assert.equal(next.burn, burn); assert.ok(g.wild.stars.every((s) => s.gone || s.y > g.here.y + 440)); assert.equal(g.bursting(), false);
});
test("Lunch Rush flies straight through the next three lanterns, each with a bang, onto the one after", () => {
  const g = fly({ fly: "peach" }); g.wild.due = 999; g.wild.need = 1e9; fire(g); assert.equal(g.fly.mode, "air"); const seen = run(g, 6, () => {}).filter((e) => e.type === "blast" && e.why === "rush");
  assert.equal(seen.length, G.rush); assert.equal(g.at, 12 + G.rush + 1); assert.equal(g.fly.mode, "orbit"); assert.equal(g.bursting(), false); assert.ok(!g.over);
});
test("Cold Snap: for six seconds nothing burns down and she circles at half speed", () => {
  const g = fly({ fly: "ice" }); fire(g); const left = g.fly.left, turn = g.here.turn; run(g, 1); assert.ok(Math.abs(g.fly.left - left) < 0.02, `${left} ${g.fly.left}`);
  const angle = g.fly.angle; run(g, 1); assert.ok(Math.abs(Math.abs(g.fly.angle - angle) - turn * 0.5) < turn * 0.05, `${Math.abs(g.fly.angle - angle)} ${turn}`); assert.equal(g.here.turn, turn); assert.ok(run(g, 4.1).some((e) => e.type === "burstend")); assert.equal(g.slowed, 1); const now = g.fly.left; run(g, 1); assert.ok(g.fly.left < now - 0.9);
});
test("Love Bomb: for eight seconds the walls throw her back and every bounce goes bang", () => {
  const g = fly({ fly: "rose" }); const before = g.bounces; fire(g); assert.ok(g.bounces > before); let bounced = false, bang = false;
  for (let s = 0; s < 40 && !bang; s++) { const h = fly({ fly: "rose" }, 12, s + 1); fire(h); for (let n = 0; n < s * 9; n++) h.step(); h.events.length = 0; h.tap(); for (const e of run(h, 1.5)) { if (e.type === "bounce") bounced = true; if (e.type === "blast" && e.why === "love") bang = true; } }
  assert.ok(bounced && bang); run(g, G.time.love + 0.1); assert.equal(g.bounces, before);
});
test("Old Days: slow, dotted, and the next miss is forgiven, once", () => {
  const g = fly({ fly: "snow" }); fire(g); assert.equal(g.slowed, G.slow.old); assert.equal(g.burst.forgive, 1); run(g, G.time.old + 0.1); assert.equal(g.slowed, 1); assert.equal(g.bursting(), true, "the miss is still owed");
  miss(g); const seen = run(g, 4); assert.ok(seen.some((e) => e.type === "forgiven")); assert.ok(!g.over); assert.equal(g.at, 12); assert.equal(g.burst.forgive, 0); run(g, 1);
  g.fly.left = 3; miss(g); run(g, 4); assert.ok(g.over, "only once");
  const high = fly({ fly: "snow" }, TUNE.far + TUNE.wear); fire(high); assert.equal(high.burst.forgive, 0, "very high up they do not help");
});
test("Gold Rush: sparks rain down to collect, and the next card pick comes right away, shiny, ahead of its time", () => {
  const g = fly({ fly: "gold" }); g.wild.need = 1e9; fire(g); assert.equal(g.burst.rain.length, G.sparks); const had = g.sparks, seen = run(g, 4); assert.ok(g.sparks > had + 2, `${g.sparks - had}`);
  assert.ok(g.choice && g.choice.cards.every((c) => c.shiny)); assert.ok(seen.some((e) => e.type === "spark")); assert.equal(g.wild.due, g.at + g.every, "the pick after it is a full stretch away");
});
test("every firefly has a burst and one line about it, and every lamp is a trade", () => {
  for (const id of FLIES) assert.ok(BURSTS[id].name && BURSTS[id].line.length <= 40, id);
  assert.equal(new Set(FLIES.map((id) => BURSTS[id].id)).size, 6);
  for (const [id, l] of Object.entries(LAMPS)) { assert.ok(l.name && l.line.length <= 40, id); if (l.power > 1) assert.ok(l.cost > 1, id); if (l.cost < 1) assert.ok(l.power < 1, id); }
});
test("lamps: greedy fills from sparks and bullseyes, hot is bigger and dearer, quick is cheaper and weaker", () => {
  assert.deepEqual(["plain", "greedy", "hot", "quick", "echo"].map((lamp) => new Wild(1, false, { lamp }).glowNeed()), [8, 8, 12, 5, 14]);
  const greedy = new Wild(1, false, { lamp: "greedy" }); for (let k = 0; k < 5; k++) { const had = greedy.burst.fill, sparks = greedy.sparks, e = catchOne(greedy).find((q) => q.isBullseye !== undefined); assert.equal(greedy.burst.fill - had, Math.min(8 - had, greedy.sparks - sparks + (e.isBullseye ? 2 : 0))); }
  const long = (lamp) => { const g = fly({ fly: "ice", lamp }); fire(g); return g.burst.long; };
  assert.equal(long("plain"), G.time.snap); assert.equal(long("hot"), G.time.snap * 1.5); assert.ok(Math.abs(long("quick") - G.time.snap * 0.65) < 1e-9);
  const through = (lamp) => { const g = fly({ fly: "peach", lamp }); fire(g); return g.wild.rocket.to - 13; };
  assert.ok(through("quick") < through("plain") && through("plain") < through("hot"));
});
test("the echo lamp: a burst comes again three seconds later, at half strength, once", () => {
  for (const id of FLIES) {
    const g = fly({ fly: id, lamp: "echo" }); g.wild.due = 999; g.wild.need = 1e9; g.saves = 99; fire(g); const seen = [];
    for (let n = 0; n < 40 / STEP && g.bursting() && !g.over; n++) { if (g.choice) g.pick(0); g.step(); seen.push(...g.events.splice(0)); g.fly.left = Math.max(g.fly.left, 1); if (g.burst.forgive && !g.burst.t && !g.burst.echo) g.burst.forgive = 0; }
    const echoes = seen.filter((e) => e.type === "burst" && e.echo); assert.equal(echoes.length, 1, id); assert.equal(echoes[0].power, G.half, id); assert.equal(g.burst.echo, 0, id);
  }
});
test("a second chance starts without a burst under way", () => {
  const g = fly({ fly: "ice" }); fire(g); g.over = "out"; g.saves = 0; assert.equal(g.revive(), true); assert.equal(g.bursting(), false); assert.equal(g.slowed, 1);
});
test("the glow and a burst under way are kept with the run, and a run kept without them still opens", () => {
  for (const id of FLIES) {
    const g = fly({ fly: id, lamp: "echo" }); fire(g); run(g, 0.5); const h = Wild.load(g.dump()); assert.deepEqual(h.burst, g.burst, id);
    for (let n = 0; n < 8 / STEP && !g.over && !g.choice; n++) { g.step(); h.step(); assert.deepEqual([h.fly.x, h.fly.y, h.sparks, h.at, h.burst.t, h.burst.echo], [g.fly.x, g.fly.y, g.sparks, g.at, g.burst.t, g.burst.echo], `${id} ${n}`); g.events.length = h.events.length = 0; }
  }
  const old = JSON.parse(fly().dump()); delete old.burst; delete old.redealt; const h = Wild.load(JSON.stringify(old)); assert.equal(h.burst.fill, 0); assert.equal(h.canBurst(), false); assert.equal(h.redealt, false);
});
test("new cards for an ad: once a run, only when no reroll is left, and other cards", () => {
  const g = fly({ fly: "ice", reroll: 1 }); g._offer(); assert.equal(g.canRedeal(), false); for (let k = 0; k < 240; k++) g.step(); assert.equal(g.reroll(), true); assert.equal(g.canRedeal(), true);
  assert.equal(g.redeal(), false, "not while they turn over"); for (let k = 0; k < 240; k++) g.step(); const had = g.choice.cards.map((c) => c.id); assert.equal(g.redeal(), true);
  assert.equal(g.choice.cards.length, 3); assert.ok(g.choice.cards.every((c) => !had.includes(c.id))); assert.equal(g.canRedeal(), false); for (let k = 0; k < 240; k++) g.step(); g.pick(0); g._offer(); assert.equal(g.canRedeal(), false);
});

// ---- dates
test("the daily gift: 3 sparks, one more for each day in a row, up to 9; one missed day keeps the count", () => {
  let kept = Book.gift(null, 100, false); assert.deepEqual(kept, { day: 100, streak: 1, due: 3 });
  const took = (k) => ({ ...k, due: 0 });
  for (let d = 101; d <= 110; d++) { kept = Book.gift(took(kept), d, false); assert.equal(kept.streak, d - 99); assert.equal(kept.due, Math.min(9, 3 + d - 100)); }
  assert.deepEqual(Book.gift(took(kept), 112, false), { day: 112, streak: 11, due: 9 }); assert.deepEqual(Book.gift(took(kept), 113, false), { day: 113, streak: 1, due: 3 });
  assert.equal(Book.gift(took(kept), 110, false).due, 0, "the same day"); for (const back of [109, 50]) assert.deepEqual(Book.gift(took(kept), back, false), took(kept), "a clock set back");
  assert.equal(Book.gift({ day: 100, streak: 4, due: 6 }, 100, false).due, 6, "not taken yet: it waits");
  assert.deepEqual(Book.gift(null, 100, true), { day: 100, streak: 1, due: 0 }, "the very first visit"); assert.equal(Book.gift(Book.gift(null, 100, true), 101, false).due, 4);
  for (const junk of [7, "x", [], { day: "no" }]) assert.equal(Book.gift(junk, 100, false).due, 3);
  assert.equal(Book.dayOf(new Date(2027, 0, 1, 0, 1)) - Book.dayOf(new Date(2026, 11, 31, 23, 59)), 1);
});
test("days played are counted once each, and a clock set back counts none", () => {
  const b = Book.clean({}); for (const d of [10, 10, 11, 9, 11, 14]) Book.visit(b, d); assert.equal(b.days, 3); assert.equal(Book.clean(b).days, 3);
});
test("the lamps are found by playing, and not all on the first day", () => {
  const lamps = Object.keys(LAMPS).filter((id) => id !== "plain"); for (const id of lamps) assert.equal(Book.UNLOCKS[id].kind, "lamp", id);
  const b = Book.clean({}); Book.visit(b, 1); b.bursts = 500; Book.check(b, { runs: 500, at: 500 }); assert.deepEqual(lamps.filter((id) => b.got[id]).sort(), ["greedy", "quick"]);
  Book.visit(b, 2); Book.check(b, {}); assert.ok(b.got.hot && !b.got.echo); Book.visit(b, 5); Book.visit(b, 6); Book.check(b, {}); assert.ok(b.got.echo);
});
test("today's sky is the same for everybody on one day, and another on the next", () => {
  const sky = (day) => { const g = new Wild(Book.skySeed(day), false, { ...Book.opts(Book.clean({}), "lime"), locked: [], lamp: "plain", day }); const cards = []; for (let n = 0; n < 60 / STEP && cards.length < 2 && !g.over; n++) { if (g.choice) { if (g.choice.wait <= 0) g.pick(0); } else if (g.fly.mode === "orbit" && !g.fly.home && g.wouldCatch()) g.tap(); g.step(); for (const e of g.events.splice(0)) if (e.type === "offer") cards.push(e.cards.map((c) => c.id)); } return [g.lanterns.map((l) => [l.x, l.y]), cards]; };
  const chance = Math.random; let k = 0; Math.random = () => (k++ % 7) / 7; const a = sky(20000); Math.random = () => (k++ % 11) / 11; const b = sky(20000); Math.random = chance;
  assert.deepEqual(a, b); assert.ok(a[1].length >= 2); assert.notDeepEqual(sky(20001), a);
});
test("today's sky is the same whenever the cards open, by an early burst or a skipped lantern", () => {
  const opts = { fly: "lime", lamp: "plain", locked: [], day: 20000 };
  const hung = (opened) => { const g = new Wild(Book.skySeed(20000), false, opts);
    while (g.at < opened) { const l = g.lantern(g.at + 1); g.at = l.i; g._hang(); } g._open(); while (g.lanterns[g.lanterns.length - 1].i < 16) g._hang();
    return { lanterns: g.lanterns.filter((l) => l.i > 8).map((l) => [l.i, l.x, l.y, l.reach, l.turn, l.burn]), stars: g.wild.stars.filter((s) => s.y > level(8).y && s.y <= g.lantern(16).y).map((s) => [s.x, s.y]) }; };
  const usual = hung(TUNE.first);
  for (const at of [0, 1, 4, 7]) { const other = hung(at); assert.deepEqual(other.lanterns, usual.lanterns, `opened at ${at}`); }
});
test("new cards for an ad never take away the card every first choice is promised", () => {
  for (let s = 1; s <= 8; s++) { const g = new Wild(s, false, { fly: "ice", start: "rubber" }); g._open(); g._offer(); assert.ok(g.choice.cards.some((c) => c.id === "rubber")); g.left.reroll = 0; g.choice.wait = 0; const old = g.choice.cards.map((c) => c.id); assert.equal(g.redeal(), true);
    assert.ok(g.choice.cards.some((c) => c.id === "rubber"), "seed " + s); assert.ok(g.choice.cards.every((c) => c.id === "rubber" || !old.includes(c.id))); }
});
test("a Gold Rush pick that is still to come stays shiny after a second chance", () => {
  for (let s = 1; s <= 8; s++) { const g = fly({ fly: "gold" }, 12, s); g.wild.powers = { domino: 1, cut: 1 }; g.wild.cards = 2; fire(g); g.over = "side"; g.saves = 0; assert.equal(g.revive(), true);
    for (let n = 0; n < 8 / STEP && !g.choice; n++) { g.step(); g.fly.left = 5; } assert.ok(g.choice, "no pick"); assert.ok(g.choice.cards.every((c) => c.shiny), g.choice.cards.map((c) => c.id + c.level).join()); }
});
test("today's sky pays a few sparks the first time each day, and never for an earlier day", () => {
  let r = Book.sky(null, 50, 12); assert.equal(r.bonus, 3); assert.equal(r.kept.days[50], 12); r = Book.sky(r.kept, 50, 9); assert.equal(r.bonus, 0); assert.equal(r.kept.days[50], 12); r = Book.sky(r.kept, 50, 20); assert.equal(r.kept.days[50], 20);
  r = Book.sky(r.kept, 51, 4); assert.equal(r.bonus, 3); r = Book.sky(r.kept, 49, 30); assert.equal(r.bonus, 0, "a run kept from before, or a clock set back"); assert.equal(r.kept.days[49], 30); assert.equal(r.kept.paid, 51);
});

// A player who hardly ever misses and lets every burst go as soon as he can.
function sharp(g, seed, secs, each) {
  const r = rng(seed * 7 + 999); let was = 0, wait = 3;
  for (let n = 0; n < secs / STEP && !g.over; n++) {
    if (g.canBurst()) g.fireBurst();
    if (g.choice) { if (g.choice.wait <= 0) g.pick(Math.floor(r() * g.choice.cards.length)); was = 0; }
    else if (g.fly.mode === "orbit" && !g.fly.home) { was = g.wouldCatch() ? was + 1 : 0; if (was > wait) { g.tap(); was = 0; wait = 2 + Math.floor(r() * 9); } }
    g.step(); for (const e of g.events.splice(0)) each?.(e);
  }
  return g;
}
test("no burst makes a run endless: nothing fills the glow while one runs, and every run ends", () => {
  let bursts = 0; const longest = {};
  for (const id of FLIES) for (const lamp of Object.keys(LAMPS)) {
    let last = null; const g = fly({ fly: id, lamp }, 44, 7); g._offer();
    sharp(g, 7, 900, (e) => { if (e.type === "burst" && !e.echo) { bursts++; if (last !== null) assert.ok(g.time - last > 2, `${id} ${lamp}: one right after another`); last = g.time; } });
    assert.ok(g.over, `${id} ${lamp} never ends`); longest[id] = Math.max(longest[id] || 0, Math.round(g.wild.t));
  }
  assert.ok(bursts > 30, `${bursts}`); console.log("longest run from lantern 44 with every burst used (seconds):", JSON.stringify(longest));
});
