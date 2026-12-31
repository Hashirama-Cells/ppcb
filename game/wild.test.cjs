const test = require("node:test"), assert = require("node:assert/strict");
const { Game, STEP, rng } = require("./core.js"), { Wild, POWERS, COMBOS, THREATS, TUNE, FLIP, DOOR } = require("./wild.js");
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const some = (n, what) => Array.from({ length: n }, (_, k) => what(k + 1));
// A player with a human's error in his timing, who picks a card by choose. hear gets every event.
function play(g, seed, miss, { secs = 400, choose = (r) => Math.floor(r() * 3), hear = () => {} } = {}) {
  const r = rng(seed * 7 + 999); let wait = null, was = false, aimed = -1;
  const error = () => miss * (r() + r() + r() - 1.5);
  const open = (now, move) => { let t = 0; while (t < 0.6 && now(t)) t += STEP * 2; move(); return t; };
  for (let n = 0; n < secs * 120 && !g.over; n++) {
    const f = g.fly, l = g.here;
    if (g.choice) { if (g.choice.wait <= 0) g.pick(choose(r, g.choice.cards)); wait = null; was = false; }
    else if (f.mode === "orbit" && !f.home) {
      aimed = -1;
      if (wait === null && n % 2 === 0) {
        const can = g.wouldCatch(), { angle, x, y } = f;
        if (can && !was) wait = Math.max(0, error() + 0.5 * open((t) => { f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; return g.wouldCatch(); }, () => Object.assign(f, { angle, x, y })));
        was = can;
      }
    } else if (f.mode === "air" && g.wild && g.canTurn() && aimed !== f.since && f.air > f.since + 0.2 && (!g.has("turn") || (g.turnPlan().lands && (g.has("egg") || !g._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip).lands)))) { // turns if the flight would miss, or for a bomb
      aimed = f.since; const { x, y } = f; wait = g.has("turn") ? Math.max(0, error() + 0.5 * open((t) => { f.x = x + f.vx * t; f.y = y + f.vy * t; return g.turnPlan().lands; }, () => Object.assign(f, { x, y }))) : 0; }
    if (wait !== null && (wait -= STEP) <= 0) { g.tap(); wait = null; was = false; }
    g.step(); for (const e of g.events.splice(0)) hear(e);
  }
  return g;
}
// A flight through the door in which only these powers exist: no cards, no moon, and every accident is forgiven.
function only(powers, seed, secs, miss = 0.1) {
  const g = new Wild(seed, false, true), seen = []; g._offer = () => { g.wild.meter = 0; }; g._saved = () => { g.wild.safe = 1; if (g.has("loser")) g._all("loser"); return true; }; g._lose = () => {}; g.wild.moonAt = Infinity;
  g.choice = null; g.wild.powers = { ...powers }; g.wild.need = Infinity; play(g, seed, miss, { secs, hear: (e) => seen.push(e) }); return { g, seen };
}
const cut = (g) => JSON.stringify([g.time, g.score, g.sparks, g.streak, g.climbed, g.over, g.at, g.early, g.quick, g.fly, g.lanterns, g.bits, g.events]);

test("up to 67 points a flight is exactly the one in core.js, for the same seed and taps", () => {
  let flips = 0;
  for (let s = 1; s <= 40; s++) {
    const a = new Game(s, s % 2 === 0), b = new Wild(s, s % 2 === 0), r = rng(s); let was = 0;
    for (let n = 0; n < 120 * 120 && !b.wild && !a.over; n++) {
      const can = a.fly.mode === "orbit" && a.wouldCatch(); was = can ? was + 1 : 0; if (was > 5 + r() * 5 || r() < 0.0005) { assert.equal(a.tap(), b.tap()); was = 0; }
      a.step(); b.step(); if (b.wild) { assert.ok(a.score >= FLIP); assert.equal(a.score, b.score); assert.equal(a.time, b.time); flips++; break; }
      assert.ok(a.score < FLIP); if (n % 5 === 0 || a.events.length) assert.equal(cut(a), cut(b), `seed ${s}`); a.events.length = b.events.length = 0;
    }
  }
  assert.ok(flips > 12, `${flips}`);
});
test("at 67 the game stops for three cards, and a tap left over from flying picks nothing", () => {
  const g = new Wild(3); let was = 0; while (!g.wild && !g.over) { was = g.fly.mode === "orbit" && g.wouldCatch() ? was + 1 : 0; if (was > 6) { g.tap(); was = 0; } g.step(); }
  assert.ok(g.wild && g.score >= FLIP && g.choice); assert.deepEqual(g.events.slice(-2).map((e) => e.type), ["wild", "offer"]);
  const t = g.time; assert.equal(g.tap(), false); assert.equal(g.pick(0), false); for (let k = 0; k < 40; k++) g.step(); assert.equal(g.pick(0), false); assert.equal(g.time, t);
  for (let k = 0; k < 60; k++) g.step(); assert.equal(g.pick(7), false); const { id } = g.choice.cards[1]; assert.equal(g.pick(1), true); assert.ok(g.has(id)); assert.equal(g.wild.crack, id); g.step(); assert.ok(g.time > t);
});
test("whoever goes on tapping while the cards turn over takes none, at any pace of tapping", () => {
  for (const gap of [0.06, 0.09, 0.18, 0.24]) {
    const g = new Wild(3, false, true); let next = 0, still = 0; for (let k = 0; k < 360; k++) { g.step(); still += STEP; if (k * STEP >= next) { next += gap; still = 0; assert.equal(g.pick(1), false); g.tap(); g.hush(); } } assert.ok(g.choice, `a tap every ${gap} s`);
    while (g.choice) { g.step(); still += STEP; g.choice.wait <= 0 && g.pick(1); } assert.ok(still > TUNE.lock - 0.02 && still < TUNE.lock + 0.03, `${still}`); // a moment of rest, and they can be taken
  }
});
test("after one choice there are five seconds of play before the next, except after the first accident", () => {
  let near = 0, n = 0;
  for (let s = 1; s <= 25; s++) { let last = null, saved = false; const g = new Wild(s, false, true); play(g, s, 0.1, { hear: (e) => { if (e.type === "saved") saved = true; if (e.type === "pick") { last = g.wild.t; saved = false; } if (e.type === "offer" && last !== null) { n++; if (g.wild.t - last < TUNE.apart - 0.02) { assert.ok(saved, `seed ${s}: ${g.wild.t - last}`); near++; } } } }); }
  assert.ok(n > 120 && near <= 25, `${near} of ${n}`);
});
test("a choice is three different cards, never of one kind, and none is a dead one", () => {
  let offers = 0, kinds = new Set();
  for (let s = 1; s <= 20; s++) {
    const g = new Wild(s, false, true); play(g, s, 0.08, { choose: (r, cards) => {
      offers++; assert.equal(cards.length, 3); assert.equal(new Set(cards.map((c) => c.id)).size, 3); assert.ok(new Set(cards.map((c) => c.kind)).size > 1);
      if (!g.wild.cards) assert.ok(cards.some((c) => c.kind === "move"));
      for (const c of cards) { const have = g.wild.powers[c.id] || 0; kinds.add(c.id); assert.ok(have < 2 && (c.shiny ? 2 : 1) > have); assert.notEqual(c.id, g.wild.stolen); assert.equal(c.again, have === 1); if (c.combo) assert.ok(COMBOS[c.combo].needs.every((q) => q === c.id || g.wild.powers[q])); }
      return Math.floor(r() * 3);
    } });
  }
  assert.ok(offers > 120, `${offers}`); assert.equal(kinds.size, Object.keys(POWERS).length);
  const g = new Wild(1, false, true); for (const id in POWERS) g.wild.powers[id] = 2; g.choice = null; g._offer(); assert.equal(g.choice, null); assert.equal(g.events.at(-1).type, "soldout"); // everything is shiny: no cards, a bang instead
});
test("every warning is short enough for one row on a small phone", () => { for (const t of Object.values(THREATS)) assert.ok(t.line.length <= 21, t.line); });
test("every text fits on a card, and every power has exactly one partner", () => {
  for (const list of [POWERS, COMBOS, THREATS]) for (const o of Object.values(list)) for (const k of ["line", "shiny"]) if (o[k]) assert.ok(o[k].length <= 40, o[k]);
  assert.ok(Object.keys(POWERS).length >= 12 && Object.keys(POWERS).length <= 16); assert.deepEqual(Object.values(COMBOS).flatMap((c) => c.needs).sort(), Object.keys(POWERS).sort());
});
const SIGN = { // what shows that a power is at work
  rubber: (e) => e.type === "bounce", turn: (e) => e.type === "turn", twin: (e) => e.type === "twin" || e.type === "swap", head: (e) => e.type === "crash", rocket: (e) => e.type === "rocket", domino: (e) => e.type === "blast" && e.why === "domino", flop: (e) => e.type === "blast" && e.why === "flop",
  glass: (e) => e.type === "splinters" && !e.round, egg: (e) => e.type === "bomb", cut: (e) => e.type === "blast" && e.why === "cut", home: (e) => e.type === "homesick", dice: (e) => e.type === "dice", loser: (e) => e.type === "blast" && e.why === "loser", company: (e) => e.type === "blast" && e.why === "company",
};
test("every power does something nobody has without it, and its shiny form does more", () => {
  const size = (id, runs) => { // how much it does
    const seen = runs.flatMap((q) => q.seen), hits = seen.filter(SIGN[id]), mean = (what) => hits.reduce((a, e) => a + what(e), 0) / hits.length;
    if (["domino", "flop", "cut", "company"].includes(id)) return mean((e) => e.r); if (id === "glass") return mean((e) => e.n); if (id === "dice") return mean((e) => e.sum); if (id === "rocket") return mean((e) => e.to - e.from);
    if (id === "egg") return Math.max(...seen.filter((e) => e.why === "egg").map((e) => e.r)); if (id === "home") return hits.length;
    return seen.filter((e) => e.type === "blast" && ["rubber", "twin", "head"].includes(e.why)).length;
  };
  const none = [1, 2, 3, 4].flatMap((s) => only({}, s, 40).seen);
  for (const id in POWERS) {
    const [plain, shiny] = [1, 2].map((n) => [1, 2, 3, 4].map((s) => only({ [id]: n }, s, 40))); assert.equal(none.filter(SIGN[id]).length, 0, id);
    for (const q of [plain, shiny]) assert.ok(q.flatMap((k) => k.seen).filter(SIGN[id]).length >= 3, id);
    if (!["turn", "loser"].includes(id)) assert.ok(size(id, shiny) > size(id, plain), `${id}: ${size(id, plain)} and shiny ${size(id, shiny)}`);
  }
  // Two shiny forms change something else: turning finds a lantern straight up would miss, and Sore Loser fills the meter.
  const g = new Wild(4, false, true); g.choice = null; g.wild.need = Infinity; let found = 0, tries = 0;
  for (let n = 0; n < 900; n++) { g.wild.powers = {}; g.fly.left = 9; g.step(); if (g.fly.mode !== "orbit" || n % 9) continue; const { x, y } = g.fly; Object.assign(g.fly, { mode: "air", vx: 1, vy: 0, skip: new Set(), bounces: 0, y: y + 60, x: 20 }); g.wild.powers = { turn: 1 }; const up = g.turnPlan().lands; g.wild.powers = { turn: 2 }; const near = g.turnPlan().lands; tries++; found += near && !up; assert.ok(near || !up); Object.assign(g.fly, { mode: "orbit", x, y }); }
  assert.ok(found > tries / 4, `${found} of ${tries}`);
  const h = new Wild(5, false, true); h.choice = null; h.wild.powers = { loser: 2 }; h._lose("loser", "crack"); assert.equal(h.wild.powers.loser, 1); assert.ok(h.wild.meter >= 15); h.wild.meter = 0; h._lose("loser", "crack"); assert.equal(h.has("loser"), 0); assert.equal(h.wild.meter, 0);
});
test("every combo does something that neither half does alone", () => {
  const flights = (seen, type) => { let n = 0, most = 0; for (const e of seen) { if (e.type === "go") n = 0; if (e.type === type) most = Math.max(most, ++n); } return most; };
  const does = {
    pinball: ({ seen }) => seen.some((e) => e.type === "blast" && e.why === "rubber") && seen.filter((e) => e.type === "bounce" && e.who === "twin").length > 0,
    bowling: ({ seen }) => seen.some((e) => e.type === "crash" && e.strike) && seen.some((e) => e.type === "blast" && e.why === "cut") && flights(seen, "crash") >= 2,
    stage: ({ seen }) => seen.some((e) => e.type === "rocket" && e.stage), mail: ({ seen }) => flights(seen, "bomb") >= 2,
    firework: ({ seen }) => seen.some((e) => e.type === "splinters" && e.round), table: ({ seen }) => seen.some((e) => e.type === "table"), house: ({ seen }) => seen.some((e) => e.type === "house"),
  };
  for (const id in COMBOS) {
    const [a, b] = COMBOS[id].needs, any = (p) => [1, 2, 3, 4, 5, 6].some((s) => does[id](only(p, s, 40)));
    assert.equal(any({ [a]: 1 }), false, `${a} alone`); assert.equal(any({ [b]: 1 }), false, `${b} alone`); assert.equal(any({ [a]: 1, [b]: 1 }), true, id);
  }
  // What the last two mean: the next rocket is half full at once, and a broken guest lets you miss again at once.
  const g = new Wild(2, false, true); g.choice = null; g.wild.powers = { rocket: 1, domino: 1 }; g.wild.charge.rocket = 99; g.fly.left = 9; g.tap(); assert.ok(g.wild.charge.rocket >= TUNE.rocket[0] / 2);
  g.wild.powers = { company: 1, home: 1 }; g.wild.homes = 3; g.wild.charge.home = 0; assert.equal(g.ready("home"), false); g.wild.foes.push({ kind: "moth", x: 0, y: 0 }); g._kill(g.wild.foes[0]); assert.equal(g.ready("home"), true);
});
test("breaking pays: a pair breaks clearly more than nothing at all", () => {
  const rate = (p) => some(5, (s) => only(p, s, 40).g.wild.broken).reduce((a, b) => a + b), bare = rate({});
  for (const id of ["pinball", "bowling", "firework", "table", "mail", "stage"]) { const n = rate(Object.fromEntries(COMBOS[id].needs.map((q) => [q, 1]))); assert.ok(n > 1.5 * bare, `${id}: ${n} and ${bare}`); }
});
// Taps only when a tap lands, a few moments into the opening. Nothing ever saves it.
function careful(seed, secs, bare) {
  const g = new Wild(seed, false, true), r = rng(seed); let open = 0, wrong = 0, flights = 0, plan = null; g._saved = () => false;
  if (bare) { g._offer = () => { g.wild.meter = 0; }; g.choice = null; g.wild.need = Infinity; }
  while (!g.over && g.wild.t < secs) {
    if (g.choice) g.pick(Math.floor(r() * 3)); else if (g.fly.mode === "orbit" && !g.fly.home && g.wouldCatch()) { if (++open > 3) { plan = { ...g.plan(), head: g.has("head") }; g.tap(); open = 0; flights++; } } else open = 0;
    const on = g.wild.way; g.step();
    for (const e of g.events.splice(0)) { if (e.type === "homesick") wrong++; if (e.type === "rock" && e.hit) assert.ok(on >= TUNE.way, "a rock before there was a way off"); if (e.type === "catch") { if (plan && !plan.head && e.i !== plan.which) wrong++; plan = null; } }
    assert.ok(Number.isFinite(g.fly.x + g.fly.y + g.score));
  }
  return { g, wrong, flights };
}
test("no death is unavoidable: who taps only when it lands lives on, with powers or without, and nothing ever saves him", () => {
  let flights = 0;
  for (let s = 1; s <= 6; s++) for (const bare of [true, false]) { const c = careful(s, 200, bare); assert.equal(c.g.over, null, `seed ${s} ${bare}: ${c.g.over} after ${c.g.wild.t}`); assert.equal(c.wrong, 0, `seed ${s}: ${c.wrong} flights went elsewhere than foretold`); flights += c.flights; }
  assert.ok(flights > 2000);
});
test("the light never goes out before there was a way off", () => {
  for (let s = 1; s <= 12; s++) { const g = new Wild(s, false, true); g._offer = () => {}; g.choice = null; g._saved = () => false; g.fly.left = 0.01; let seen = 0; while (!g.over) { if (g.wouldCatch()) seen += STEP; g.step(); } assert.equal(g.over, "out"); assert.ok(seen >= TUNE.way * 0.8, `${s}: ${seen}`); }
});
// A lantern to stand on whose ways off are exactly these: [from, to] in seconds after landing.
function stand(ways) { const g = new Wild(7, false, true); g._offer = () => {}; g.choice = null; g._saved = () => false; Object.assign(g.wild, { next: 1e9, moonAt: 1e9, safe: 0 }); g._fresh(TUNE.late); let t = 0; g.wouldCatch = () => ways.some(([a, b]) => t >= a && t < b); return { g, step() { g.step(); t += STEP; return t; } }; }
test("neither a rock nor the last light counts slivers of a way off that no hand can hit", () => {
  const end = (ways, how) => { const { g, step } = stand(ways); let t = 0; if (how === "rock") g.wild.foes.push({ kind: "rock", i: g.at, x: 0, y: 0, wait: 0.01, long: 1 }); while (!g.over && t < 9) { if (how === "out") g.fly.left = Math.min(g.fly.left, 0.01); else g.fly.left = 9; t = step(); } return g.over === how ? t : Infinity; };
  for (const how of ["rock", "out"]) {
    const slivers = [[0.1, 0.167], [0.2, 0.25], [0.28, 0.33], [1.5, 1.57], [1.6, 1.65]]; // these three in a row once let a rock fall 0.3 s after a landing
    assert.equal(end(slivers, how), Infinity, how); const real = end([...slivers, [3, 3.25]], how); assert.ok(real >= 3.24 && real < 3.35, `${how} ${real}`); // not before a real one has ended
    const long = end([[1, 9]], how); assert.ok(long >= 1.34 && long < 1.45, `${how} ${long}`); const landing = end([[0, 0.2], [2, 2.2]], how); assert.ok(landing >= 2.19, `${how} ${landing}`); // one that was open while landing does not count in full
    assert.ok(end(Array.from({ length: 40 }, (_, k) => [k * 0.2, k * 0.2 + 0.06]), how) < 9, "but nobody can wait for ever");
  }
});
test("the training line is green only where a tap a little too soon or too late lands as well, and with Rubber it leads on", () => {
  const g = new Wild(3, false, true); g._offer = () => {}; g.choice = null; g.wild.powers = { rubber: 1 }; Object.assign(g.wild, { next: 1e9, moonAt: 1e9 }); let green = 0, narrow = 0;
  for (let n = 0; n < 1500 && !g.over; n++) { g.fly.left = 9; const { angle } = g.fly, sure = g.sure(); assert.equal(g.fly.angle, angle); if (g.wouldCatch()) sure ? green++ : narrow++; if (sure) { for (const t of [-0.05, 0.05]) { g.fly.angle = angle + g.fly.dir * g.here.turn * t; const l = g.here; g.fly.x = l.x + Math.cos(g.fly.angle) * g.fly.radius; g.fly.y = l.y + Math.sin(g.fly.angle) * g.fly.radius; g.time += t; assert.ok(g.wouldCatch()); g.time -= t; } g.fly.angle = angle; g._place(); } g.step(); if (n % 300 === 299 && g.sure()) g.tap(); }
  assert.ok(green > 50 && narrow > 20, `${green} ${narrow}`);
  // Somebody with a common error in his timing who follows it climbs farther than the same player without any power, who has no line.
  const climb = (powers, see) => some(60, (s) => { const { g: h } = follow(powers, s, 0.08, see); return h.at - DOOR; }).reduce((a, b) => a + b);
  const none = climb({}, (h) => h.wouldCatch()), line = climb({ rubber: 1 }, (h) => h.sure()); assert.ok(line > none, `${line} and ${none}`);
});
function follow(powers, s, miss, see) {
  const g = new Wild(s * 11, false, true), r = rng(s * 7 + 999); g._offer = () => { g.wild.meter = 0; }; g.choice = null; g._saved = () => false; Object.assign(g.wild, { powers, need: 1e9, moonAt: 1e9 }); let wait = null, was = false;
  while (!g.over && g.wild.t < 60) {
    const f = g.fly, l = g.here; if (f.mode === "orbit" && !f.home) { const can = see(g); if (can && !was && wait === null) { const { angle, x, y } = f; let t = 0; do { t += STEP * 2; f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; } while (t < 0.6 && see(g)); Object.assign(f, { angle, x, y }); wait = Math.max(0, 0.5 * t + miss * (r() + r() + r() - 1.5)); } was = can; }
    if (wait !== null && (wait -= STEP) <= 0) { g.tap(); wait = null; was = false; } g.step(); g.events.length = 0;
  }
  return { g };
}
test("no build is endless, and people get one to three minutes", () => {
  const runs = (miss, n, setup = () => {}) => some(n, (s) => { const g = new Wild(s, false, true); setup(g); play(g, s, miss, { secs: 600 }); assert.ok(g.over, `seed ${s} never ends`); return g.wild.t; });
  const table = Object.fromEntries([0.04, 0.08, 0.12, 0.18].map((m) => [m, runs(m, 20)])); console.log("seconds after 67 (weak, middle, strong run) by timing error:", JSON.stringify(Object.fromEntries(Object.entries(table).map(([m, a]) => { a.sort((x, y) => x - y); return [m, [a[2], a[10], a[17]].map(Math.round)]; }))));
  assert.ok(middle(table[0.12]) >= 50 && middle(table[0.12]) <= 200); assert.ok(middle(table[0.08]) >= 80); assert.ok(middle(table[0.04]) < 300); for (const a of Object.values(table)) assert.ok(Math.max(...a) < 400);
  const all = runs(0.04, 6, (g) => { for (const id in POWERS) g.wild.powers[id] = 2; }); assert.ok(Math.max(...all) < 480, `everything shiny: ${all.map(Math.round)}`);
});
test("missing on purpose with Open House is a fine trick, but no way to live for ever", () => {
  for (let s = 1; s <= 6; s++) {
    const g = new Wild(s, false, true); let homes = 0, open = 0, last = 0; g.choice = null; Object.assign(g.wild, { powers: { company: 2, home: 2, dice: 1, glass: 1 }, crack: "glass", need: 60 });
    while (!g.over && g.wild.t < 360) { if (g.choice) g.pick(0); const f = g.fly; if (f.mode === "orbit" && !f.home) { const lands = g.wouldCatch(); open = lands ? open + 1 : 0; if (g.both("house") && g.ready("home") ? !lands : open > 3) { g.tap(); open = 0; } } g.step(); for (const e of g.events.splice(0)) if (e.type === "house") { homes++; last = g.wild.t; } }
    assert.ok(homes >= 10, `${homes}`); assert.ok(last < 300, `seed ${s}: still going after ${last}`); // the moon comes for it
  }
});
test("a second chance keeps the powers, gives a new crack and clears the trouble", () => {
  let done = 0;
  for (let s = 1; s <= 20 && done < 8; s++) {
    const g = play(new Wild(s, false, true), s, 0.12); if (!Object.keys(g.wild.powers).length) continue; done++;
    const { score, at } = g, had = { ...g.wild.powers }, { broken } = g.wild; assert.equal(g.revive(), true); assert.equal(g.over, null); assert.deepEqual(g.wild.powers, had); assert.deepEqual([g.score, g.at, g.wild.broken], [score, at, broken]); assert.ok(had[g.wild.crack]); assert.equal(g.wild.foes.length, 0); assert.ok(g.fly.left > 2.5);
    for (let k = 0; k < 60; k++) g.step(); assert.equal(g.over, null); g.wild.crack = null; g.wild.charge.home = -1e9; g._end("side"); assert.ok(g.over); assert.equal(g.revive(), false);
  }
  assert.ok(done >= 5);
});
test("the crack breaks a power instead of the firefly, once; a shiny one becomes plain", () => {
  const g = new Wild(6, false, true); g.choice = null; Object.assign(g.wild, { powers: { domino: 2, glass: 1 }, crack: "domino", need: Infinity, cards: 9 });
  g._end("rock"); assert.equal(g.over, null); assert.deepEqual(g.wild.powers, { domino: 1, glass: 1 }); assert.equal(g.wild.crack, null); g._end("rock"); assert.equal(g.over, "rock");
  const h = new Wild(6, false, true); h.choice = null; h.wild.foes.push({ kind: "moth", x: 0, y: 0, sits: true }); h._end("out"); assert.equal(h.over, "out"); assert.equal(h.events.at(-1).by, "moth"); // the page can say who it was
});
test("the first accident is followed by new cards", () => { const g = new Wild(6, false, true); for (let k = 0; k < 80; k++) g.step(); g.pick(0); g.step(); g._end("out"); g.step(); assert.equal(g.over, null); assert.ok(g.choice); assert.equal(g.wild.crack, null); });
test("the magpie gives back what she took when one lands on her lantern, and keeps it otherwise", () => {
  const start = () => { const g = new Wild(8, false, true); g.choice = null; Object.assign(g.wild, { powers: { glass: 1, flop: 2, dice: 1 }, crack: "dice", need: Infinity, t: 200 }); const m = { kind: "magpie", x: 100, y: g.here.y + 100, wait: 0, id: null, i: 0 }; g.wild.foes = [m]; g._magpieStep(m); return { g, m }; };
  let { g, m } = start(); assert.equal(g.wild.stolen, "flop"); assert.equal(g.has("flop"), 0); assert.equal(m.i, g.at + 2);
  const l = g.lantern(m.i); Object.assign(g.fly, { mode: "air", x: l.x - 40, y: l.y - 30, vx: 500, vy: 100 }); g._catch(l); assert.equal(g.wild.stolen, null); assert.equal(g.has("flop"), 2);
  ({ g, m } = start()); m.wait = 0; g._magpieStep(m); assert.equal(g.wild.stolen, null); assert.equal(g.has("flop"), 1); assert.equal(g.wild.foes.length, 0);
});
test("the moon: breaking enough stops it and gives cards, otherwise it takes powers but never the flight", () => {
  const start = () => { const g = new Wild(9, false, true); g.choice = null; Object.assign(g.wild, { powers: { glass: 1, flop: 1, dice: 1 }, crack: "dice", need: Infinity, moonAt: 0, moons: 1, next: 99, met: { moon: true } }); g.fly.left = 99; g.step(); return g; };
  let g = start(); assert.equal(g.wild.moon.n, 2); const { score } = g; for (let k = 0; k < g.wild.moon?.all + 60 && g.wild.moon; k++) g._smash("star", 0, 0); assert.equal(g.wild.moon, null); assert.equal(g.score, score + 10); g.step(); assert.ok(g.choice.gift && g.choice.cards.some((c) => c.shiny));
  g = start(); while (g.wild.moon && !g.over) { g.fly.left = 9; g.step(); } assert.equal(g.over, null); assert.equal(Object.keys(g.wild.powers).length, 1); assert.equal(g.has("dice"), 0);
});
test("every kind of trouble comes, and each is alone when it is new", () => {
  const seen = {}; let long = 0; for (let s = 1; s <= 28; s++) { let last = -9; const g = new Wild(s, false, true); play(g, s, 0.08, { hear: (e) => { if (e.type !== "threat" || !e.first) return; assert.ok(g.wild.t - last >= 3.9, `${e.kind} ${g.wild.t} ${last}`); last = g.wild.t; seen[e.kind] = (seen[e.kind] || 0) + 1; } }); if (g.wild.t > 60) long++; }
  for (const k in THREATS) assert.ok(long > 10 && seen[k] >= 0.6 * long, `${k} ${seen[k]} times in ${long} flights of more than a minute`);
});
test("a flight through the door is fair: it starts at 67 with nothing, and a golden lantern gives one spark", () => {
  for (let s = 1; s <= 200; s++) {
    const g = new Wild(s, false, true); assert.deepEqual([g.score, g.at, g.climbed, g.sparks, g.fly.mode, g.here.lit], [FLIP, DOOR, DOOR, 0, "orbit", true]); assert.deepEqual(g.wild.powers, {}); assert.ok(g.choice && g.fly.left > 2); for (const l of g.lanterns) assert.ok(l.home - l.sway >= 60 && l.home + l.sway <= 300 && l.i >= DOOR);
  }
  const quick = some(60, (s) => play(new Wild(s, false, true), s, 0.12, { secs: 15 })).filter((g) => g.over).length; assert.ok(quick <= 3, `${quick} of 60 end within 15 seconds`);
  // It must not be a spark mine: the same player earns more by playing from the start.
  let door = 0, t = 0, calm = 0, u = 0; for (let s = 1; s <= 20; s++) { const g = play(new Wild(s, false, true), s, 0.06); door += g.sparks; t += g.wild.t; const h = new Game(s); h.has = () => 0; h.canTurn = () => false; play(h, s, 0.06, { secs: 100 }); calm += h.sparks; u += h.time; }
  assert.ok(door / t < calm / u, `${door / t * 60} and ${calm / u * 60} sparks a minute`);
});
test("the same seed and the same taps give the same run, and another seed another one", () => {
  const run = (s) => { const log = []; play(new Wild(s, false, true), 4, 0.08, { hear: (e) => log.push(e) }); return JSON.stringify(log); };
  assert.equal(run(4), run(4)); assert.notEqual(run(4).slice(0, 400), run(5).slice(0, 400));
});
