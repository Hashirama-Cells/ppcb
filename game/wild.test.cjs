const test = require("node:test"), assert = require("node:assert/strict");
const { Game, STEP, GRACE, rng, level } = require("./core.js"), { Wild, POWERS, COMBOS, THREATS, KITS, HARD, TUNE } = require("./wild.js"), Book = require("./book.js");
// A run that is already well on its way, with its first choice on the table: the lantern where most of the powers are tried.
const HIGH = 44;
function high(seed, kind = false, opts = {}) {
  const g = new Wild(seed, kind, opts), l = g.lanterns[0]; Object.assign(l, level(HIGH), { i: HIGH, sway: 0 }); g.lanterns = [l]; g.bits = []; g.wild = null; for (let k = 0; k < 6; k++) g._hang();
  g.at = g.climbed = HIGH; Object.assign(g.fly, { radius: l.orbit, spin: l.turn, left: l.burn }); g._place(true); g._open(); g._offer(); g.wild.due = HIGH + TUNE.every; return g;
}
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const some = (n, what) => Array.from({ length: n }, (_, k) => what(k + 1));
// A player with a human's error in his timing, who picks a card by choose. hear gets every event.
function play(g, seed, miss, { secs = 400, choose = (r) => Math.floor(r() * 3), hear = () => {}, blunder = 0 } = {}) {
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
        if (can && !was && r() < blunder) wait = r() * 1.5; else if (can && !was) wait = Math.max(0, error() + 0.5 * open((t) => { f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; return g.wouldCatch(); }, () => Object.assign(f, { angle, x, y })));
        was = can;
      }
    } else if (f.mode === "air" && g.wild && g.canTurn() && aimed !== f.since && f.air > f.since + 0.2 && (!g.has("turn") || (g.turnPlan().lands && (g.has("egg") || !g._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip).lands)))) { // turns if the flight would miss, or for a bomb
      aimed = f.since; const { x, y } = f; wait = g.has("turn") ? Math.max(0, error() + 0.5 * open((t) => { f.x = x + f.vx * t; f.y = y + f.vy * t; return g.turnPlan().lands; }, () => Object.assign(f, { x, y }))) : 0; }
    if (wait !== null && (wait -= STEP) <= 0) { g.tap(); wait = null; was = false; }
    g.step(); for (const e of g.events.splice(0)) hear(e);
  }
  return g;
}
// A run high up in which only these powers exist: no cards, no moon, and every accident is forgiven.
function only(powers, seed, secs, miss = 0.1) {
  const g = high(seed), seen = []; g._offer = () => { g.wild.meter = 0; }; g._saved = () => { g.wild.safe = 1; if (g.has("loser")) g._all("loser"); return true; }; g._lose = () => {}; g.wild.moonAt = Infinity;
  g.choice = null; g.wild.powers = { ...powers }; g.wild.need = Infinity; play(g, seed, miss, { secs, hear: (e) => seen.push(e) }); return { g, seen };
}
const cut = (g) => JSON.stringify([g.time, g.score, g.sparks, g.streak, g.climbed, g.over, g.at, g.early, g.quick, g.fly, g.lanterns, g.bits, g.events]);

test("up to the first cards a flight is exactly the one in core.js, for the same seed and taps", () => {
  let cards = 0;
  for (let s = 1; s <= 40; s++) {
    const a = new Game(s, s % 2 === 0), b = new Wild(s, s % 2 === 0), r = rng(s); let was = 0;
    for (let n = 0; n < 120 * 120 && !b.wild && !a.over; n++) {
      const can = a.fly.mode === "orbit" && a.wouldCatch(); was = can ? was + 1 : 0; if (was > 5 + r() * 5 || r() < 0.0005) { assert.equal(a.tap(), b.tap()); was = 0; }
      a.step(); b.step(); if (b.wild) { assert.ok(a.climbed >= TUNE.first); assert.equal(a.score, b.score); assert.equal(a.time, b.time); cards++; break; }
      assert.ok(a.climbed < TUNE.first); if (n % 5 === 0 || a.events.length) assert.equal(cut(a), cut(b), `seed ${s}`); a.events.length = b.events.length = 0;
    }
  }
  assert.ok(cards > 25, `${cards}`);
});
test("at lantern 5 the game stops for three cards, and a tap left over from flying picks nothing", () => {
  const g = new Wild(3); let was = 0; while (!g.choice && !g.over) { was = g.fly.mode === "orbit" && g.wouldCatch() ? was + 1 : 0; if (was > 6) { g.tap(); was = 0; } g.step(); }
  assert.ok(g.wild && g.at >= 5 && g.at <= 6 && g.choice.cards.length === 3); assert.deepEqual(g.events.slice(-2).map((e) => e.type), ["wild", "offer"]);
  const t = g.time; assert.equal(g.tap(), false); assert.equal(g.pick(0), false); for (let k = 0; k < 40; k++) g.step(); assert.equal(g.pick(0), false); assert.equal(g.time, t);
  for (let k = 0; k < 60; k++) g.step(); assert.equal(g.pick(7), false); const { id } = g.choice.cards[1]; assert.equal(g.pick(1), true); assert.ok(g.has(id)); assert.equal(g.wild.crack, id); g.step(); assert.ok(g.time > t);
});
test("whoever goes on tapping while the cards turn over takes none, at any pace of tapping", () => {
  for (const gap of [0.06, 0.09, 0.18, 0.24]) {
    const g = high(3); let next = 0, still = 0; for (let k = 0; k < 360; k++) { g.step(); still += STEP; if (k * STEP >= next) { next += gap; still = 0; assert.equal(g.pick(1), false); g.tap(); g.hush(); } } assert.ok(g.choice, `a tap every ${gap} s`);
    while (g.choice) { g.step(); still += STEP; g.choice.wait <= 0 && g.pick(1); } assert.ok(still > TUNE.lock - 0.02 && still < TUNE.lock + 0.03, `${still}`); // a moment of rest, and they can be taken
  }
});
test("a pick comes every few lanterns; a bonus for breaking never within five seconds of the last", () => {
  let n = 0;
  for (let s = 1; s <= 25; s++) { let last = null, saved = false; const g = high(s); play(g, s, 0.1, { hear: (e) => { if (e.type === "saved") saved = true; if (e.type === "pick") { last = [g.wild.t, g.at]; saved = false; } if (e.type === "offer" && !e.again && last) { n++; assert.ok(saved || g.at - last[1] >= 3 || g.wild.t - last[0] >= TUNE.apart - 0.02, `seed ${s}: ${g.at - last[1]} lanterns, ${g.wild.t - last[0]} s`); } } }); }
  assert.ok(n > 120, `${n}`);
  const g = new Wild(2); const at = []; g.saves = 99; for (let s = 2; at.length < 4; s++) play(g, s, 0.03, { secs: 1, hear: (e) => { if (e.type === "offer") at.push(g.at); } }); // the first few, from the start
  assert.ok(at[0] === 5 || at[0] === 6, `${at}`); for (let k = 1; k < 4; k++) assert.ok(at[k] - at[k - 1] <= 8, `${at}`);
});
test("a choice is three different cards, never of one kind, none is a dead one, and stacks never end", () => {
  let offers = 0, kinds = new Set();
  for (let s = 1; s <= 20; s++) {
    const g = high(s); play(g, s, 0.08, { choose: (r, cards) => {
      offers++; assert.equal(cards.length, 3); assert.equal(new Set(cards.map((c) => c.id)).size, 3); assert.ok(new Set(cards.map((c) => c.kind)).size > 1);
      if (!g.wild.cards) assert.ok(cards.some((c) => c.kind === "move"));
      for (const c of cards) { const have = g.wild.powers[c.id] || 0; kinds.add(c.id); assert.ok(c.level > have); assert.notEqual(c.id, g.wild.stolen); assert.equal(c.again, have > 0); if (c.combo) assert.ok(COMBOS[c.combo].needs.every((q) => q === c.id || g.wild.powers[q])); }
      return Math.floor(r() * 3);
    } });
  }
  assert.ok(offers > 120, `${offers}`); assert.equal(kinds.size, Object.keys(POWERS).length);
  const g = high(1); for (const id in POWERS) g.wild.powers[id] = 30; g.choice = null; g._offer(); assert.equal(g.choice.cards.length, 3); assert.ok(g.choice.cards.every((c) => c.level === 31));
});
test("every warning is short enough for one row on a small phone", () => { for (const t of Object.values(THREATS)) assert.ok(t.line.length <= 21, t.line); });
test("every text fits on a card, and every power has exactly one partner", () => {
  for (const list of [POWERS, COMBOS, THREATS]) for (const o of Object.values(list)) for (const k of ["line", "shiny"]) if (o[k]) assert.ok(o[k].length <= 40, o[k]);
  for (const k of Object.values(KITS)) { assert.equal(k.lines.length, 2); for (const t of k.lines) assert.ok(t.length <= 38, t); } for (const h of Object.values(HARD)) assert.ok(h.line.length <= 40, h.line);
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
  // Past shiny the bangs go on growing, and what keeps a firefly in the air does not.
  for (const id of ["domino", "flop", "cut", "company", "egg"]) { const big = [1, 2, 3, 4].map((s) => only({ [id]: 6 }, s, 40)), two = [1, 2, 3, 4].map((s) => only({ [id]: 2 }, s, 40)); assert.ok(size(id, big) > size(id, two) * 1.3, `${id}: ${size(id, two)} and six ${size(id, big)}`); }
  const m = high(1); m.wild.powers = { rubber: 9 }; assert.equal(m.bounces, 3);
  const g = high(4); g.choice = null; g.wild.need = Infinity; let found = 0, tries = 0;
  for (let n = 0; n < 900; n++) { g.wild.powers = {}; g.fly.left = 9; g.step(); if (g.fly.mode !== "orbit" || n % 9) continue; const { x, y } = g.fly; Object.assign(g.fly, { mode: "air", vx: 1, vy: 0, skip: new Set(), bounces: 0, y: y + 60, x: 20 }); g.wild.powers = { turn: 1 }; const up = g.turnPlan().lands; g.wild.powers = { turn: 2 }; const near = g.turnPlan().lands; tries++; found += near && !up; assert.ok(near || !up); Object.assign(g.fly, { mode: "orbit", x, y }); }
  assert.ok(found > tries / 4, `${found} of ${tries}`);
  const h = high(5); h.choice = null; h.wild.powers = { loser: 2 }; h._lose("loser", "crack"); assert.equal(h.wild.powers.loser, 1); assert.ok(h.wild.meter >= 15); h.wild.meter = 0; h._lose("loser", "crack"); assert.equal(h.has("loser"), 0); assert.equal(h.wild.meter, 0);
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
  const g = high(2); g.choice = null; g.wild.powers = { rocket: 1, domino: 1 }; g.wild.charge.rocket = 99; g.fly.left = 9; g.tap(); assert.ok(g.wild.charge.rocket >= TUNE.rocket[0] / 2);
  g.wild.powers = { company: 1, home: 1 }; g.wild.homes = 3; g.wild.charge.home = 0; assert.equal(g.ready("home"), false); g.wild.foes.push({ kind: "moth", x: 0, y: 0 }); g._kill(g.wild.foes[0]); assert.equal(g.ready("home"), true);
});
test("breaking pays: a pair breaks clearly more than nothing at all", () => {
  const rate = (p) => some(5, (s) => only(p, s, 40).g.wild.broken).reduce((a, b) => a + b), bare = rate({});
  for (const id of ["pinball", "bowling", "firework", "table", "mail", "stage"]) { const n = rate(Object.fromEntries(COMBOS[id].needs.map((q) => [q, 1]))); assert.ok(n > 1.5 * bare, `${id}: ${n} and ${bare}`); }
});
// Taps only when a tap lands, a few moments into the opening. Nothing ever saves it.
function careful(seed, secs, bare) {
  const g = high(seed), r = rng(seed); let open = 0, wrong = 0, flights = 0, plan = null; g._saved = () => false;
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
  for (let s = 1; s <= 12; s++) { const g = high(s); g._offer = () => {}; g.choice = null; g._saved = () => false; g.fly.left = 0.01; let seen = 0; while (!g.over) { if (g.wouldCatch()) seen += STEP; g.step(); } assert.equal(g.over, "out"); assert.ok(seen >= TUNE.way * 0.8, `${s}: ${seen}`); }
});
// A lantern to stand on whose ways off are exactly these: [from, to] in seconds after landing.
function stand(ways) { const g = high(7); g._offer = () => {}; g.choice = null; g._saved = () => false; Object.assign(g.wild, { next: 1e9, moonAt: 1e9, safe: 0 }); g._fresh(TUNE.late); let t = 0; g.wouldCatch = () => ways.some(([a, b]) => t >= a && t < b); return { g, step() { g.step(); t += STEP; return t; } }; }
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
  const g = high(3); g._offer = () => {}; g.choice = null; g.wild.powers = { rubber: 1 }; Object.assign(g.wild, { next: 1e9, moonAt: 1e9 }); let green = 0, narrow = 0;
  for (let n = 0; n < 1500 && !g.over; n++) { g.fly.left = 9; const { angle } = g.fly, sure = g.sure(); assert.equal(g.fly.angle, angle); if (g.wouldCatch()) sure ? green++ : narrow++; if (sure) { for (const t of [-0.05, 0.05]) { g.fly.angle = angle + g.fly.dir * g.here.turn * t; const l = g.here; g.fly.x = l.x + Math.cos(g.fly.angle) * g.fly.radius; g.fly.y = l.y + Math.sin(g.fly.angle) * g.fly.radius; g.time += t; assert.ok(g.wouldCatch()); g.time -= t; } g.fly.angle = angle; g._place(); } g.step(); if (n % 300 === 299 && g.sure()) g.tap(); }
  assert.ok(green > 50 && narrow > 20, `${green} ${narrow}`);
  // Somebody with a common error in his timing who follows it climbs farther than the same player without any power, who has no line.
  const climb = (powers, see) => some(60, (s) => { const { g: h } = follow(powers, s, 0.08, see); return h.at - HIGH; }).reduce((a, b) => a + b);
  const none = climb({}, (h) => h.wouldCatch()), line = climb({ rubber: 1 }, (h) => h.sure()); assert.ok(line > none, `${line} and ${none}`);
});
function follow(powers, s, miss, see) {
  const g = high(s * 11), r = rng(s * 7 + 999); g._offer = () => { g.wild.meter = 0; }; g.choice = null; g._saved = () => false; Object.assign(g.wild, { powers, need: 1e9, moonAt: 1e9 }); let wait = null, was = false;
  while (!g.over && g.wild.t < 60) {
    const f = g.fly, l = g.here; if (f.mode === "orbit" && !f.home) { const can = see(g); if (can && !was && wait === null) { const { angle, x, y } = f; let t = 0; do { t += STEP * 2; f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; } while (t < 0.6 && see(g)); Object.assign(f, { angle, x, y }); wait = Math.max(0, 0.5 * t + miss * (r() + r() + r() - 1.5)); } was = can; }
    if (wait !== null && (wait -= STEP) <= 0) { g.tap(); wait = null; was = false; } g.step(); g.events.length = 0;
  }
  return { g };
}
test("no build is endless, and people get one to three minutes", () => {
  const runs = (miss, n, setup = () => {}) => some(n, (s) => { const g = high(s); setup(g); play(g, s, miss, { secs: 600 }); assert.ok(g.over, `seed ${s} never ends`); return g.wild.t; });
  const table = Object.fromEntries([0.04, 0.08, 0.12, 0.18].map((m) => [m, runs(m, 20)])); console.log("seconds after lantern 44 (weak, middle, strong run) by timing error:", JSON.stringify(Object.fromEntries(Object.entries(table).map(([m, a]) => { a.sort((x, y) => x - y); return [m, [a[2], a[10], a[17]].map(Math.round)]; }))));
  assert.ok(middle(table[0.12]) >= 50 && middle(table[0.12]) <= 200); assert.ok(middle(table[0.08]) >= 80); assert.ok(middle(table[0.04]) < 300); for (const a of Object.values(table)) assert.ok(Math.max(...a) < 400);
  const all = runs(0.04, 6, (g) => { for (const id in POWERS) g.wild.powers[id] = 2; }); assert.ok(Math.max(...all) < 480, `everything shiny: ${all.map(Math.round)}`);
});
test("missing on purpose with Open House is a fine trick, but no way to live for ever", () => {
  for (let s = 1; s <= 6; s++) {
    const g = high(s); let homes = 0, open = 0, last = 0; g.choice = null; Object.assign(g.wild, { powers: { company: 2, home: 2, dice: 1, glass: 1 }, crack: "glass", need: 60 });
    while (!g.over && g.wild.t < 360) { if (g.choice) g.pick(0); const f = g.fly; if (f.mode === "orbit" && !f.home) { const lands = g.wouldCatch(); open = lands ? open + 1 : 0; if (g.both("house") && g.ready("home") ? !lands : open > 3) { g.tap(); open = 0; } } g.step(); for (const e of g.events.splice(0)) if (e.type === "house") { homes++; last = g.wild.t; } }
    assert.ok(homes >= 10, `${homes}`); assert.ok(last < 300, `seed ${s}: still going after ${last}`); // the moon comes for it
  }
});
test("a second chance keeps the powers, gives a new crack and clears the trouble", () => {
  let done = 0;
  for (let s = 1; s <= 20 && done < 8; s++) {
    const g = play(high(s), s, 0.12); if (!Object.keys(g.wild.powers).length) continue; done++;
    const { score, at } = g, had = { ...g.wild.powers }, { broken } = g.wild; assert.equal(g.revive(), true); assert.equal(g.over, null); assert.deepEqual(g.wild.powers, had); assert.deepEqual([g.score, g.at, g.wild.broken], [score, at, broken]); assert.ok(had[g.wild.crack]); assert.equal(g.wild.foes.length, 0); assert.ok(g.fly.left > 2.5);
    for (let k = 0; k < 60; k++) g.step(); assert.equal(g.over, null); g.wild.crack = null; g.wild.charge.home = -1e9; g._end("side"); assert.ok(g.over); assert.equal(g.revive(), false);
  }
  assert.ok(done >= 5);
});
test("the crack breaks a power instead of the firefly, once; a shiny one becomes plain", () => {
  const g = high(6); g.choice = null; Object.assign(g.wild, { powers: { domino: 2, glass: 1 }, crack: "domino", need: Infinity, cards: 9 });
  g._end("rock"); assert.equal(g.over, null); assert.deepEqual(g.wild.powers, { domino: 1, glass: 1 }); assert.equal(g.wild.crack, null); g._end("rock"); assert.equal(g.over, "rock");
  const h = high(6); h.choice = null; h.wild.foes.push({ kind: "moth", x: 0, y: 0, sits: true }); h._end("out"); assert.equal(h.over, "out"); assert.equal(h.events.at(-1).by, "moth"); // the page can say who it was
});
test("the first accident is followed by new cards", () => { const g = high(6); for (let k = 0; k < 80; k++) g.step(); g.pick(0); g.step(); g._end("out"); g.step(); assert.equal(g.over, null); assert.ok(g.choice); assert.equal(g.wild.crack, null); });
test("the magpie gives back what she took when one lands on her lantern, and keeps it otherwise", () => {
  const start = () => { const g = high(8); g.choice = null; Object.assign(g.wild, { powers: { glass: 1, flop: 2, dice: 1 }, crack: "dice", need: Infinity, t: 200 }); const m = { kind: "magpie", x: 100, y: g.here.y + 100, wait: 0, id: null, i: 0 }; g.wild.foes = [m]; g._magpieStep(m); return { g, m }; };
  let { g, m } = start(); assert.equal(g.wild.stolen, "flop"); assert.equal(g.has("flop"), 0); assert.equal(m.i, g.at + 2);
  const l = g.lantern(m.i); Object.assign(g.fly, { mode: "air", x: l.x - 40, y: l.y - 30, vx: 500, vy: 100 }); g._catch(l); assert.equal(g.wild.stolen, null); assert.equal(g.has("flop"), 2);
  ({ g, m } = start()); m.wait = 0; g._magpieStep(m); assert.equal(g.wild.stolen, null); assert.equal(g.has("flop"), 1); assert.equal(g.wild.foes.length, 0);
});
test("the moon: breaking enough or one bullseye stops it and gives cards, otherwise it takes levels (one more each moon) and never the flight", () => {
  const start = () => { const g = high(9); g.choice = null; Object.assign(g.wild, { powers: { glass: 2, flop: 1, dice: 1 }, crack: "dice", need: Infinity, moonAt: 0, moons: 1, next: 99, met: { moon: true } }); g.fly.left = 99; g.step(); return g; };
  let g = start(); assert.equal(g.wild.moon.n, 2); const { score } = g; for (let k = 0; k < g.wild.moon?.all + 60 && g.wild.moon; k++) g._smash("star", 0, 0); assert.equal(g.wild.moon, null); assert.equal(g.score, score + 10); g.step(); assert.ok(g.choice.gift && g.choice.cards.some((c) => c.shiny));
  const eye = (h) => { const l = h.lantern(h.at + 1); Object.assign(h.fly, { mode: "air", x: l.x, y: l.y - 30, vx: 0, vy: 500 }); h._catch(l); };
  g = start(); eye(g); assert.equal(g.wild.moon.left, g.wild.moon.all - TUNE.eye, "a bullseye cracks a piece off"); eye(g); assert.equal(g.wild.moon, null);
  g = high(9); g.choice = null; Object.assign(g.wild, { moonAt: 0, next: 99, met: { moon: true } }); g.step(); eye(g); assert.equal(g.wild.moon, null, "one bullseye is enough for the first moon");
  g = start(); while (g.wild.moon && !g.over) { g.fly.left = 9; g.step(); } assert.equal(g.over, null); assert.equal(Object.values(g.wild.powers).reduce((a, b) => a + b), 2); assert.equal(g.has("dice"), 0); // the second moon: two levels, the cracked one first
  g = high(9); g.choice = null; Object.assign(g.wild, { powers: { glass: 2, flop: 1 }, need: Infinity, moonAt: 0, next: 99, met: { moon: true } }); g.fly.left = 99; g.step(); while (g.wild.moon) { g.fly.left = 9; g.step(); } assert.equal(Object.values(g.wild.powers).reduce((a, b) => a + b), 2, "the first takes one");
});
test("every kind of trouble comes, and each is alone when it is new", () => {
  const seen = {}; let long = 0; for (let s = 1; s <= 28; s++) { let last = -9; const g = high(s); play(g, s, 0.08, { hear: (e) => { if (e.type !== "threat" || !e.first) return; assert.ok(g.wild.t - last >= 3.9, `${e.kind} ${g.wild.t} ${last}`); last = g.wild.t; seen[e.kind] = (seen[e.kind] || 0) + 1; } }); if (g.wild.t > 60) long++; }
  for (const k in THREATS) assert.ok(long > 10 && seen[k] >= 0.6 * long, `${k} ${seen[k]} times in ${long} flights of more than a minute`);
});
test("trouble comes late and gently, and low down a miss costs a save before it costs a power", () => {
  for (let s = 1; s <= 30; s++) { const g = new Wild(s); g.saves = 3; play(g, s, 0.12, { secs: 90, hear: (e) => { if (e.type === "threat") assert.ok(g.at >= TUNE.from[e.kind] || (e.kind === "moth" && g.has("company")), `${e.kind} at ${g.at}`); if (e.type === "saved") assert.ok(g.saves === 0 || g.climbed >= 20); } }); }
  const g = new Wild(4); g._open(); g.wild.powers = { glass: 1 }; g.wild.crack = "glass"; g.saves = 1; g._offer = () => {};
  const miss = () => { while (g.fly.mode !== "orbit" || g.fly.home || g.wouldCatch()) g.step(); g.tap(); for (let n = 0; n < 600 && g.fly.mode === "air" && !g.over; n++) g.step(); };
  miss(); assert.equal(g.saves, 0); assert.equal(g.wild.crack, "glass"); assert.equal(g.over, null); miss(); assert.equal(g.wild.crack, null); assert.equal(g.has("glass"), 0); assert.equal(g.over, null);
});
test("a beginner sees a card in nearly every run, and a good run gets a pair", () => {
  const locked = Book.opts(Book.clean({}), "lime");
  const runs = (miss, blunder) => some(60, (s) => { const g = new Wild(s * 3 + 1, s <= 2, locked); g.saves = 3; play(g, s, miss, { secs: 300, blunder }); return g; });
  const weak = runs(0.4, 0.4), mid = runs(0.16, 0.06), seen = weak.filter((g) => g.wild?.cards).length, pairs = mid.filter((g) => g.wild?.combos.length).length;
  console.log("from the start, weak:", middle(weak.map((g) => g.climbed)), "lanterns,", seen, "of 60 see a card; middle:", middle(mid.map((g) => g.climbed)), "lanterns,", pairs, "of 60 get a pair");
  assert.ok(seen >= 54, `${seen}`); assert.ok(pairs >= 40, `${pairs}`);
});
test("each firefly flies in its own way, and none is far stronger", () => {
  const made = Object.keys(KITS).map((fly) => { const g = new Wild(5, false, { fly }); while (g.lanterns[g.lanterns.length - 1].i < 6) g._hang(); const l = g.lantern(3); return [g.left.reroll, l.burn, l.reach, l.turn, !!g.wild, g.bounces || 0, (g.kit.cards || 3), g.kit.every || 5].join(); });
  assert.equal(new Set(made).size, made.length);
  const high_ = Object.keys(KITS).map((fly) => middle(some(40, (s) => { const g = new Wild(s, false, { fly, locked: Book.opts(Book.clean({}), fly).locked }); g.saves = 3; return play(g, s, 0.25, { secs: 200, blunder: 0.15 }).climbed; })));
  console.log("middle lantern by firefly:", JSON.stringify(high_)); assert.ok(Math.max(...high_) < 2.2 * Math.min(...high_), `${high_}`);
  const two = new Wild(1, false, { fly: "snow" }); two._offer(); assert.equal(two.choice.cards.length, 2);
});
test("harder rules stack without end, and a perfect player can still reach every lantern", () => {
  const hard = { wick: 1, rings: 1, dizzy: 1, busy: 1 }, much = Object.fromEntries(Object.keys(HARD).map((k) => [k, 25]));
  const a = new Wild(1), b = new Wild(1, false, { hard }), c = new Wild(1, false, { hard: much });
  assert.equal(c.hardness, 100); assert.ok(c.lanterns[5].reach < b.lanterns[5].reach && b.lanterns[5].reach < a.lanterns[5].reach); assert.ok(c.lanterns[5].burn < b.lanterns[5].burn && b.lanterns[5].burn < a.lanterns[5].burn); assert.ok(c.lanterns[5].turn > b.lanterns[5].turn);
  for (let s = 1; s <= 6; s++) { const g = new Wild(s, false, { hard: much }); g._offer = () => {}; g._saved = () => false; let open = 0; while (!g.over && g.climbed < 40) { if (g.fly.mode === "orbit" && !g.fly.home && g.wouldCatch()) { if (++open > 2) { g.tap(); open = 0; } } else open = 0; g.step(); g.events.length = 0; } assert.ok(g.climbed >= 40, `seed ${s}: ${g.over} at ${g.climbed}`); }
});
test("luck can be pushed only as often as the run allows: again, throw out, keep", () => {
  const none = high(3); for (let k = 0; k < 90; k++) none.step(); assert.equal(none.toss(0) || none.hold(0), false);
  const g = high(3, false, { reroll: 1, toss: 1, hold: 1 }), wait = () => { for (let k = 0; k < 90; k++) g.step(); };
  assert.equal(g.left.reroll, 2); assert.equal(g.reroll(), false, "not while the cards lie face down"); wait();
  assert.equal(g.reroll(), true); wait(); assert.equal(g.reroll(), true); wait(); assert.equal(g.reroll(), false);
  const gone = g.choice.cards[0].id; assert.equal(g.toss(0), true); assert.notEqual(g.choice.cards[0].id, gone); assert.equal(g.choice.cards.length, 3); assert.ok(g.wild.banned.includes(gone)); wait(); assert.equal(g.toss(0), false);
  const kept = g.choice.cards[1].id; assert.equal(g.hold(1), true); wait(); assert.equal(g.pick(0), true); wait(); for (let k = 0; k < 20; k++) { g._offer(); assert.ok(!g.choice.cards.some((c) => c.id === gone)); assert.ok(g.choice.cards.some((c) => c.id === kept)); g.choice = null; }
  const s = new Wild(1, false, { start: "flop" }); s._open(); s._offer(); assert.ok(s.choice.cards.some((c) => c.id === "flop"));
});
test("cards that have not been found never turn up, and found twists do", () => {
  const b = Book.clean({}), locked = Book.opts(b, "lime").locked; assert.equal(locked.length, 6);
  let gold = 0, both = 0, glass = 0;
  for (let s = 1; s <= 40; s++) { const g = high(s, false, { locked, twists: ["golden", "hands", "glass"] }); play(g, s, 0.08, { secs: 40, hear: (e) => { if (e.type === "offer") { for (const c of e.cards) assert.ok(!locked.includes(c.id), c.id); if (e.cards.some((c) => c.gold)) gold++; if (e.take > 1) both++; } if (e.type === "glass") glass++; } }); }
  assert.ok(gold > 5 && both > 3 && glass > 3, `${gold} ${both} ${glass}`);
  const h = high(2); for (let k = 0; k < 90; k++) h.step(); h.choice.take = 2; assert.equal(h.pick(0), true); assert.ok(h.choice && h.choice.cards.length === 2); for (let k = 0; k < 40; k++) h.step(); assert.equal(h.pick(0), true); assert.equal(h.choice, null); assert.equal(h.wild.cards, 2);
});
test("a run put away and taken up again goes on exactly as it would have: nothing is rolled anew and no loss is undone", () => {
  let air = 0, table = 0, over = 0;
  for (let s = 1; s <= 24; s++) {
    let g = new Wild(s, false, { fly: Object.keys(KITS)[s % 6], reroll: 1, twists: ["golden", "hands", "glass"] }); const twin = new Wild(s, false, g.opts), r = rng(s); g.saves = twin.saves = 1; let was = 0;
    for (let n = 0; n < 120 * 80 && !twin.over; n++) {
      if (twin.choice) { if (twin.choice.wait <= 0) { const k = Math.floor(r() * twin.choice.cards.length); assert.equal(g.pick(k), twin.pick(k)); } }
      else { const can = twin.fly.mode === "orbit" && twin.wouldCatch(); was = can ? was + 1 : 0; if (was > 4 + (n % 9) || n % 500 === 499) { assert.equal(g.tap(), twin.tap()); was = 0; } }
      if (n % 97 === 0) { if (g.fly.mode === "air") air++; const dealt = g.choice; if (dealt) table++; g = Wild.load(g.dump()); if (dealt) { assert.deepEqual(g.choice.cards, twin.choice.cards); twin.choice.wait = g.choice.wait; } }
      g.step(); twin.step();
      assert.deepEqual([g.score, g.at, g.over, g.fly.mode, g.fly.x, g.fly.y, g.saves, g.wild?.powers, g.wild?.crack], [twin.score, twin.at, twin.over, twin.fly.mode, twin.fly.x, twin.fly.y, twin.saves, twin.wild?.powers, twin.wild?.crack], `seed ${s} step ${n}`); g.events.length = twin.events.length = 0;
    }
    if (twin.over) over++;
  }
  assert.ok(air > 100 && table > 10 && over > 2, `${air} ${table} ${over}`);
});
test("the book: found by doing, whole again after any damage, and no number that makes a firefly stronger", () => {
  const b = Book.clean({ got: { reroll: 1, junk: 1 }, runs: [null, 5, { key: 1, cards: { rubber: 2, nothing: 1 } }], hard: { wick: -3 }, start: "nope", fresh: "x" });
  assert.deepEqual(b.got, { reroll: 1 }); assert.deepEqual(b.runs.map((r) => r.cards), [{ rubber: 2 }]); assert.deepEqual(b.hard, {}); assert.equal(b.start, ""); for (const junk of [null, 7, "x", []]) assert.deepEqual(Book.clean(junk).got, {});
  const n = Book.clean({}); assert.deepEqual(Book.check(n, {}), []); assert.deepEqual(Book.check(n, { at: 10, cards: 2 }), ["reroll", "egg"]); assert.deepEqual(Book.check(n, { at: 10, cards: 2 }), []);
  for (const u of Object.values(Book.UNLOCKS)) assert.ok(u.hint.length <= 40 && ["at", "streak", "saved", "broken", "cards", "pairs", "level", "runs", "allCards", "allPairs", "bursts", "days"].includes(u.need[0]), u.name);
  for (const id in Book.UNLOCKS) n.got[id] = 1; n.start = "flop"; n.hard = { wick: 2 }; const o = Book.opts(n, "ice"), allowed = ["fly", "locked", "twists", "reroll", "toss", "hold", "start", "hard"]; assert.deepEqual(Object.keys(o), allowed); assert.deepEqual([o.locked.length, o.reroll, o.toss, o.hold, o.start], [0, 2, 1, 1, "flop"]);
  for (let k = 0; k < 20; k++) Book.record(n, { key: k, fly: "lime", at: k === 3 ? 90 : k, score: k, cards: {}, hard: 1 }); assert.equal(n.runs.length, Book.KEEP); assert.equal(n.best.at, 90); Book.record(n, { key: 19, fly: "lime", at: 21, score: 30, cards: {} }); assert.equal(n.runs.length, Book.KEEP); assert.equal(n.runs[0].at, 21);
});
test("the same seed and the same taps give the same run, and another seed another one", () => {
  const run = (s) => { const log = []; play(high(s), 4, 0.08, { hear: (e) => log.push(e) }); return JSON.stringify(log); };
  assert.equal(run(4), run(4)); assert.notEqual(run(4).slice(0, 400), run(5).slice(0, 400));
});
test("a rocket always arrives, also where the rings are smaller than the circle it flies to", () => {
  for (const opts of [{}, { fly: "ice", hard: { rings: 1 } }, { hard: { rings: 25 } }]) for (const H of [70, 200, 400]) for (let s = 1; s <= 4; s++) {
    const g = new Wild(s, false, opts), l = g.lanterns[0]; Object.assign(l, level(H), { i: H, sway: 0 }); g.lanterns = [l]; g.bits = []; g.wild = null; g._fit(l); for (let k = 0; k < 6; k++) g._hang();
    g.at = g.climbed = H; Object.assign(g.fly, { radius: l.orbit, spin: l.turn, left: l.burn }); g._place(true); g._open(); g._offer = () => {}; Object.assign(g.wild, { powers: { rocket: 1 }, charge: { rocket: 999 }, need: Infinity, moonAt: Infinity, next: 1e9 });
    g.tap(); for (let n = 0; n < 1200 && g.wild.rocket; n++) g.step(); assert.equal(g.wild.rocket, null, `${H} ${s} ${JSON.stringify(opts)}`); assert.ok(g.at > H);
  }
});
test("a moth never takes the light before there was a way off since it sat down", () => {
  let sat = 0;
  for (const H of [15, 25, 44, 70]) for (let s = 1; s <= 40; s++) {
    const g = high(s); Object.assign(g.lanterns[0], level(H), { i: HIGH, sway: 0 }); g.choice = null; g._offer = () => {}; g._saved = () => false; Object.assign(g.wild, { next: 1e9, moonAt: Infinity, stars: [] });
    const wait = Math.round((0.3 + rng(s * 13 + H)() * 4) / STEP); g._fresh(); for (let k = 0; k < wait && !g.over; k++) g.step(); if (g.over) continue;
    g.wild.foes.push({ kind: "moth", x: g.here.x, y: g.here.y + 10, v: 120, sits: false }); g.step(); if (!g.wild.foes[0]?.sits) continue; sat++;
    let open = 0, chance = false; while (!g.over) { if (g.wouldCatch()) { open += STEP; if (open >= 0.1) chance = true; } else open = 0; g.step(); }
    assert.ok(chance, `H ${H} seed ${s}`);
  }
  assert.ok(sat > 120, `${sat}`);
});
test("a forgiven miss gives the light back: a late one never costs two", () => {
  let done = 0;
  for (let s = 1; s <= 12; s++) for (const g of [new Game(s), new Wild(s)]) {
    g.saves = 3; if (g.wild !== undefined) g._offer = () => {}; let was = 0; while (g.climbed < 8 && !g.over) { was = g.fly.mode === "orbit" && g.wouldCatch() ? was + 1 : 0; if (was > 5) { g.tap(); was = 0; } g.step(); }
    while (!g.over && (g.fly.left > 0.4 || g.wouldCatch() || g.fly.mode !== "orbit") && g.fly.left > 0.05) g.step(); if (g.over || g.fly.left <= 0.05) continue;
    const before = g.saves; g.tap(); for (let k = 0; k < 600; k++) g.step(); assert.equal(g.over, null); assert.equal(g.saves, before - 1, `seed ${s}`); done++;
  }
  assert.ok(done >= 16, `${done}`);
});
test("a tap that turned is used up, and does not jump again on landing", () => {
  const g = high(5); g.choice = null; g._offer = () => {}; Object.assign(g.wild, { powers: { turn: 2 }, next: 1e9, moonAt: Infinity, need: Infinity });
  const l = g.lantern(g.at + 1); Object.assign(g.fly, { mode: "air", x: l.x - l.reach - GRACE - 20, y: l.y - 4, vx: -500, vy: 0, air: 0.3, since: 0, doom: null, skip: new Set(), bounces: 0, pierce: 0, arm: 0 });
  assert.equal(g.tap(), true); for (let k = 0; k < 60 && g.fly.mode === "air"; k++) g.step(); assert.equal(g.fly.mode, "orbit"); assert.equal(g.quick, -1);
});
test("with two picks in one, the card left over says what it now pairs with", () => {
  const g = high(3); for (let k = 0; k < 90; k++) g.step(); g.choice.cards = [g._card("flop"), g._card("glass"), g._card("dice")]; g.choice.take = 2; assert.ok(!g.choice.cards[1].combo);
  assert.equal(g.pick(0), true); assert.equal(g.choice.cards.find((c) => c.id === "glass").combo, "firework"); assert.ok(!g.choice.cards.find((c) => c.id === "dice").combo);
});
test("Bad Company does not wait: moths come as soon as it is taken", () => {
  const g = new Wild(2); g._open(); g.wild.powers = { company: 1 }; g._offer = () => {}; let moths = 0; for (let n = 0; n < 120 * 6; n++) { g.fly.left = 9; g.step(); for (const e of g.events.splice(0)) if (e.type === "threat") { assert.equal(e.kind, "moth"); moths++; } }
  assert.ok(g.at < TUNE.from.moth && moths > 0);
  const h = new Wild(2); h._open(); h._offer = () => {}; for (let n = 0; n < 120 * 6; n++) { h.fly.left = 9; h.step(); } assert.equal(h.wild.foes.length, 0, "and without it they keep away");
});
test("a damaged kept run, or one with cards nobody knows, is refused and not flown on", () => {
  const g = high(4); g.wild.powers = { glass: 1 }; const good = g.dump(); assert.ok(Wild.load(good));
  const bad = [(o) => { o.wild.powers = { gone: 1 }; }, (o) => { o.wild.powers = { glass: 0 }; }, (o) => { o.wild.combos = ["nothing"]; }, (o) => { o.wild.crack = "toString"; }, (o) => { o.lanterns = []; }, (o) => { o.fly.x = null; }, (o) => { o.fly.mode = "?"; }, (o) => { o.choice.cards[0].id = "gone"; }, (o) => { o.score = "lots"; }, (o) => { o.wild.foes = [{ kind: "shark" }]; }];
  for (const [n, hurt] of bad.entries()) { const o = JSON.parse(good); hurt(o); assert.throws(() => Wild.load(JSON.stringify(o)), `damage ${n}`); }
  for (const junk of ["", "{}", "null", "[1]", good.slice(0, 50)]) assert.throws(() => Wild.load(junk));
});

test("every power still grows past its second step, as its card says", () => {
  const turn = (level) => { const g = high(5); g.choice = null; g._offer = () => {}; Object.assign(g.wild, { powers: { turn: level }, next: 1e9, moonAt: Infinity, need: Infinity }); Object.assign(g.fly, { mode: "air", x: 180, y: g.here.y + 40, vx: 500, vy: 0, air: 0.3, since: 0, doom: null, skip: new Set(), bounces: 0, pierce: 0, arm: 0 }); assert.ok(g.tap()); return g.wild.blasts.filter((b) => b.why === "turn").map((b) => b.r); };
  assert.deepEqual(turn(2), []); assert.ok(turn(4)[0] > turn(3)[0]);
  const rocket = (level) => { const g = high(5); g.choice = null; g._offer = () => {}; Object.assign(g.wild, { powers: { rocket: level }, next: 1e9, moonAt: Infinity, need: Infinity, charge: { rocket: 999 } }); assert.ok(g.tap()); const s = { x: g.fly.x + 80, y: g.fly.y, gone: false }; g.wild.stars = [s]; g.step(); return s.gone; };
  assert.equal(rocket(2), false); assert.equal(rocket(4), true);
});
test("having turned into a miss, the twin can still be the one that lands", () => {
  const g = high(5); g.choice = null; g._offer = () => {}; Object.assign(g.wild, { powers: { turn: 1, twin: 1 }, next: 1e9, moonAt: Infinity, need: Infinity });
  const l = g.lantern(g.at + 1); Object.assign(g.fly, { mode: "air", x: 180, y: g.here.y + 20, vx: 500, vy: 0, air: 0.3, since: 0, doom: null, skip: new Set(), bounces: 0, pierce: 0, arm: 0 });
  g.wild.twin = { x: l.x - l.reach - GRACE - 40, y: l.y, px: 0, py: 0, vx: 500, vy: 0, bounces: 0, arm: 14, counts: false };
  g.lanterns = g.lanterns.filter((q) => q.i <= l.i); l.x = l.base = 40 + l.reach + GRACE; l.sway = 0; g.wild.twin.x = 20; g.fly.x = 340; g.fly.y = l.y - 100; assert.ok(g.tap());
  for (let k = 0; k < 60 && g.fly.mode === "air" && !g.over; k++) g.step(); assert.equal(g.fly.mode, "orbit"); assert.equal(g.at, l.i);
});
