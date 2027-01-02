// node --test rules.test.cjs: what the rules promise. PART=1/3 in the environment runs a third of the long checks.
const test = require("node:test"), assert = require("node:assert/strict");
const Zoo = require("./animals.js"), Rules = require("./rules.js"), Seeds = require("./seeds.js"), Save = require("./save.js");
const [part, parts] = (process.env.PART || "1/1").split("/").map(Number), mine = (n) => n % parts === part - 1;
const A = (id) => Zoo.BY_ID[id], team = (...ids) => ids.map(A);
const one = (ids, k, g, w = 0, giant = false) => Rules.strength(team(...ids), k, g, w, giant);

test("the animals: one place each, a picture each, sensible numbers, known powers", () => {
  const fs = require("fs"), ids = new Set();
  assert.equal(Zoo.PLACES.length, 18);
  for (const p of Zoo.PLACES) assert.ok(p.animals.length >= 5, p.name);
  for (const a of Zoo.ALL) {
    assert.ok(!ids.has(a.id), a.id); ids.add(a.id);
    assert.ok(fs.existsSync(`${__dirname}/assets/animals/${a.id}.webp`), `${a.id} has no picture`);
    assert.ok(a.n.length === 3 && a.n.every((v) => Number.isInteger(v) && v >= 0 && v <= 10) && a.n.some((v) => v > 0), a.id);
    assert.ok(a.trait === "" || Zoo.TRAITS[a.trait], a.id);
  }
  assert.equal(fs.readdirSync(`${__dirname}/assets/animals`).length, Zoo.ALL.length, "no left-over pictures");
});

test("each power does what its words say, and never where the animal cannot fight", () => {
  assert.equal(one(["lion", "zebra"], 0, 0), 6, "two Pack animals: nothing");
  assert.equal(one(["lion", "zebra", "wolf"], 0, 0), 8, "three: +2");
  assert.equal(one(["lion", "zebra", "wolf", "direwolf"], 0, 0), 6, "four: nothing");
  assert.equal(one(["lion", "zebra", "wolf"], 0, 2), 0, "no wings, no bonus");
  assert.equal(one(["tiger"], 0, 0), 9); assert.equal(one(["tiger", "bull"], 0, 0), 7); assert.equal(one(["tiger", "bull"], 1, 0), 8);
  assert.equal(one(["cobra"], 0, 0, 0, true), 10); assert.equal(one(["cobra"], 0, 0), 4); assert.equal(one(["cobra"], 0, 2, 0, true), 0);
  assert.equal(one(["jaguar"], 0, 0, 1), 13); assert.equal(one(["jaguar"], 0, 0, 2), 7); assert.equal(one(["jaguar"], 0, 0, 0), 7);
  assert.equal(one(["polarbear"], 0, 0, 2), 14); assert.equal(one(["polarbear"], 0, 0, 1), 8);
  assert.equal(one(["orangutan", "elephant"], 0, 0), 8, "a Copycat copies the best, minus 1");
  assert.equal(one(["orangutan", "zebra"], 0, 0), 4, "and never gets weaker for it");
  assert.equal(one(["orangutan", "bluewhale"], 0, 1), 0, "a Copycat that cannot swim stays on land");
  assert.equal(one(["elephant"], 0, 0, 0, true), 9);
});

test("the fast count agrees with the fights one by one, for every kind of team", () => {
  const rng = Rules.source(5);
  for (let n = 3; n < 40; n++) {
    if (!mine(n)) continue;
    const b = Rules.numbered(n, Seeds.of("boards", n - 1));
    for (let k = 0; k < 60; k++) {
      const t = []; while (t.length < 5) { const a = Zoo.ALL[rng.below(Zoo.ALL.length)]; if (!t.includes(a)) t.push(a); }
      const r = Rules.play(b, t);
      assert.equal(r.wins, Rules.quickWins(b.kinds, t));
      r.rounds.forEach((x) => x.fights.forEach((f, i) => { assert.equal(f.win, x.mine >= f.theirs); if (i) assert.ok(f.theirs >= x.fights[i - 1].theirs, "weakest first"); }));
    }
  }
});

function sound(b, name) {
  const places = [...b.spins, ...b.others];
  assert.equal(new Set(places.map((s) => s.place.id)).size, 10, `${name}: ten different places`);
  for (const s of places) assert.equal(new Set(s.animals.map((a) => a.id)).size, 4, `${name}: four different animals`);
  assert.equal(b.rounds.length, 10);
  const left = b.champion.team.filter((a, i) => !b.spins[i].animals.includes(a));
  assert.ok(left.length <= 1, `${name}: at most one change of place`);
  b.champion.team.forEach((a, i) => assert.ok(b.spins[i].animals.includes(a) || b.others[i].animals.includes(a), `${name}: the winning team can be drafted`));
  assert.equal(Rules.play(b, b.champion.team).wins, 50, `${name}: 50-0 is possible with the free change alone`);
  b.rounds.forEach((r) => { assert.equal(r.rivals.length, 5); r.rivals.forEach((v) => { assert.equal(new Set(v.team).size, 5); assert.equal(Rules.hasGiant(v.team), r.giant, `${name}: Giants only where they are announced`); assert.ok(v.need[0] > 0); }); });
  assert.ok(b.census.all === 16384 && b.census.fair >= 10, name);
}
test("every numbered board can be won 50-0 without an ad, and the list of tries is up to date", () => {
  for (let n = 1; n <= 300; n++) if (mine(n)) { const go = Seeds.of("boards", n - 1), b = Rules.numbered(n, go); assert.equal(b.go, go || b.go, `board ${n}: run tools/make-seeds.cjs`); sound(b, `board ${n}`); }
});
test("so can every daily board for three years, with seven themes a week", () => {
  for (let d = 0; d < 1100; d++) if (mine(d) && (d < 400 || d % 3 === 0)) { const go = Seeds.of("days", d), b = Rules.daily(d, go); assert.equal(b.go, go || b.go, `day ${d}: run tools/make-seeds.cjs`); sound(b, `day ${d}`); }
  for (let w = 0; w < 6; w++) assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map((d) => Rules.daily(w * 7 + d, Seeds.of("days", w * 7 + d)).theme.id)).size, 7);
});
test("a board is the same every time and on every phone", () => {
  const print = (b) => b.rounds.map((r) => `${r.ground}${r.weather}${r.giant ? 1 : 0}${r.rivals.map((v) => v.need[0]).join(".")}`).join("|");
  assert.equal(print(Rules.numbered(7)), print(Rules.numbered(7, Seeds.of("boards", 6))));
  assert.equal(Rules.seedOf(print(Rules.numbered(1, Seeds.of("boards", 0)))), 914153703);
  assert.equal(Rules.seedOf(print(Rules.daily(1, Seeds.of("days", 1)))), 1543980579);
});
test("a day before the list starts, or after it ends, still has a board", () => { for (const d of [-400, -1, 1100, 9999]) sound(Rules.daily(d, Seeds.of("days", d)), `day ${d}`); });

test("thinking pays: the same four animals, chosen well, win far more than at random", () => {
  const rng = Rules.source(11); let random = 0, think = 0, n = 0;
  for (let k = 3; k < 73; k++) {
    const b = Rules.numbered(k, Seeds.of("boards", k - 1)), t = []; n++;
    random += Rules.quickWins(b.kinds, b.spins.map((s) => s.animals[rng.below(4)]));
    for (let i = 0; i < 5; i++) { let best = null, top = -1; for (const a of b.spins[i].animals) { const all = [...t, a]; let v = 0; for (const r of b.rounds) v += Math.min(1, Rules.total(all, r.ground, r.weather, r.giant) / ((Math.max(...r.rivals.map((x) => x.need[0])) * (i + 1)) / 5)); if (v > top) { top = v; best = a; } } t.push(best); }
    think += Rules.quickWins(b.kinds, t);
  }
  assert.ok(think / n > random / n + 9, `${(think / n).toFixed(1)} against ${(random / n).toFixed(1)}`);
});

test("better than how many", () => { assert.equal(Rules.beats([1, 2, 1], 0), 0); assert.equal(Rules.beats([1, 2, 1], 2), 0.75); });

test("days and streaks", () => {
  assert.equal(Save.today(new Date(2027, 0, 1, 0, 1)), 0); assert.equal(Save.today(new Date(2027, 0, 1, 23, 59)), 0);
  assert.equal(Save.today(new Date(2027, 2, 15, 12)), 73); assert.equal(Save.today(new Date(2026, 11, 31)), -1);
  assert.equal(Save.dayText(1), "2 January");
  const played = (...d) => Object.fromEntries(d.map((x) => [x, [1, 1]]));
  assert.equal(Save.streak({}, 9), 0);
  assert.equal(Save.streak(played(7, 8, 9), 9), 3);
  assert.equal(Save.streak(played(6, 7, 8), 9), 3, "today is still open");
  assert.equal(Save.streak(played(5, 6, 7, 9), 9), 4, "one missed day is forgiven");
  assert.equal(Save.streak(played(4, 5, 7, 9), 9), 2, "but not two in the same week");
  assert.equal(Save.streak(played(1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15), 15), 13, "again after seven good days");
  assert.equal(Save.streak(played(4, 5, 6), 9), 0, "two days in a row end it");
});
test("what is saved survives nonsense", () => {
  const empty = JSON.stringify(Save.fresh());
  for (const bad of [null, 5, "x", [], {}, { v: 2 }, { v: 1, boards: 7, days: [], hints: null }]) assert.equal(JSON.stringify(Save.clean(bad)), empty);
  const s = Save.clean({ v: 1, runs: -3, sound: false, boards: { 1: 50, 2: 51, x: 3, 3: "9", 0: 4, 4: 0 }, days: { 3: [40, 30], 4: [60, 1], q: [1, 1], 5: 7 } });
  assert.deepEqual(s.boards, { 1: 50, 4: 0 }); assert.deepEqual(s.days, { 3: [40, 40] }); assert.equal(s.runs, 0); assert.equal(s.sound, false);
});
test("finishing a run: first try, best, next board", () => {
  const s = Save.fresh();
  assert.equal(Save.next(s), 1);
  assert.deepEqual(Save.finish(s, { number: 1, wins: 20 }), { first: true, best: true, before: null });
  assert.deepEqual(Save.finish(s, { number: 1, wins: 18 }), { first: false, best: false, before: 20 });
  assert.equal(s.boards[1], 20); assert.equal(Save.next(s), 2);
  Save.finish(s, { day: 4, wins: 30 }); Save.finish(s, { day: 4, wins: 45 });
  assert.deepEqual(s.days[4], [30, 45], "the first try stays the first try"); assert.equal(s.runs, 4);
});
