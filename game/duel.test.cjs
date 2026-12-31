const test = require("node:test"), assert = require("node:assert/strict");
const D = require("./duel.js");

// ---- players
const dice = (seed) => { let n = 0; return () => D.hash(seed, n++, 77); };
const pick = (r, list) => list[Math.floor(r() * list.length)];
// presses anything
const random = (r) => (g) => pick(r, D.legal(g.fight, 0));
// a newcomer who reads the numbers on the buttons and nothing else, and now and then presses the wrong one
const reader = (r, slip) => (g) => {
  if (r() < slip) return pick(r, D.legal(g.fight, 0));
  const worth = (o) => (o.win ? 1000 : o.lose ? -1000 : o.dmg - 0.8 * o.took + 0.5 * o.heal);
  let best, high = -1e9;
  for (const o of g.options().filter((q) => !q.why)) { const v = (o.or ? (worth(o) + worth(o.or)) / 2 : worth(o)) + r() * 1.5; if (v > high) { high = v; best = o.id; } }
  return best;
};
// looks a few choices ahead
const choose = (r, s, i, depth, noise) => { let best, high = -1e9; for (const q of D.think(s, i, depth)) { const v = q.v + r() * noise; if (v > high) { high = v; best = q.id; } } return best; };
const thinker = (r, depth, slip = 0) => (g) => (r() < slip ? pick(r, D.legal(g.fight, 0)) : choose(r, g.fight, 0, depth, 0.5));

const veteran = () => { const b = D.freshBook(); b.fought = 5; return b; };
const tricks = (g) => { if (g.canSnatch() && g.fight.f[1].l.pow >= 8) g.snatch(); if (g.canBroom()) g.broom(); };
// a whole run: returns what happened in it
function run(o, book, bot, { r = dice(o.seed), picker, most = 40, cross = true } = {}) {
  const g = new D.Climb(o, book), out = { g, fights: [], picks: 0, liveAt: -1 };
  while (g.d.wins < most) {
    if (g.stage === "meet") { if (cross && g.canRun()) { out.liveAt = g.d.wins; g.letRun(); } g.start(g.d.rivals.length > 1 && r() < 0.5 ? 1 : 0); }
    else if (g.stage === "fight") {
      let n = 0, ticks = 0;
      while (g.stage === "fight") {
        assert.ok(++ticks < 3000, "a fight that does not end");
        if (g.d.moment) { if (r() < 0.3) g.letGo(); else g.wait(); continue; }
        if (!g.free()) { assert.ok(g.d.live, "stuck in turns"); g.advance(6); continue; }
        tricks(g); if (g.stage !== "fight") break;
        assert.ok(g.choose(bot(g))); n++;
      }
      out.fights.push(n);
    } else if (g.stage === "pick") { g.pick(picker ? picker(g) : Math.floor(r() * g.d.offer.length)); out.picks++; }
    else break;
  }
  out.wins = g.d.wins;
  return out;
}
const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
const share = (n, f) => { let w = 0; for (let k = 0; k < n; k++) w += f(k) ? 1 : 0; return w / n; };

// ---- small fights set up by hand: no motes, and nothing that is not asked for
const set = (a = "lime", b = "lime", o = {}) => D.fight(D.fighter(a, o.a), D.fighter(b, o.b), { seed: 5, motes: false });
const hang = (s, i, id) => D.hang(s, i, id);
const land = (s) => { const from = s.log.length; D.land(s); return s.log.slice(from); };
const hurts = (log, side) => log.filter((e) => e.type === "hurt" && e.side === side).reduce((n, e) => n + e.n, 0);
const pow = (id) => D.MOVES[id].pow;

test("a flash hangs as many beads out as it is big, and a bug that has been shining is hit harder", () => {
  for (const [id, size] of [["blink", 1], ["glow", 2], ["blaze", 3]]) {
    const s = set(); hang(s, 1, "blaze"); const L = hang(s, 0, id);
    assert.equal(L.due, size * D.BEAT);
    const log = land(s);
    assert.equal(hurts(log, 1), pow(id) + D.T.glow * size, id);
  }
  const s = set(); hang(s, 1, "blink"); hang(s, 0, "glow"); land(s); // his lands first, so there is no glow left to hit
  assert.equal(hurts(land(s), 1), pow("glow"));
});
test("two flashes on one bead: the brighter one eats the other, equal light hits both", () => {
  let s = set(); hang(s, 0, "blaze"); hang(s, 1, "blink"); land(s); hang(s, 1, "glow"); // his two beads out land with my three
  const log = land(s);
  assert.equal(log.filter((e) => e.type === "swallow").length, 1);
  assert.equal(hurts(log, 0), 0); assert.ok(hurts(log, 1) > 0);
  s = set(); hang(s, 1, "blink"); hang(s, 0, "blink"); const both = land(s);
  assert.ok(hurts(both, 0) > 0 && hurts(both, 1) > 0);
});
test("after a big one a bug is puffed, and nobody does his own trick twice running", () => {
  const s = set(); hang(s, 1, "blink"); hang(s, 0, "blaze"); land(s); land(s);
  assert.equal(D.barred(s, 0, "blaze"), "puffed");
  const t = set(); hang(t, 1, "blaze"); hang(t, 0, "tidy"); land(t);
  assert.equal(D.barred(t, 0, "tidy"), "rest");
});

// One thing each, that nothing else does.
const DOES = {
  blink() { const s = set(); hang(s, 1, "blaze"); assert.equal(hang(s, 0, "blink").wait, 1); },
  glow() { const s = set(); hang(s, 1, "blaze"); const L = hang(s, 0, "glow"); assert.equal(L.wait, 2); assert.equal(L.size, 2); },
  blaze() { const s = set(); hang(s, 1, "blaze"); hang(s, 0, "blaze"); assert.equal(s.f[0].puffed, 1); },
  tidy() { const s = set(); hang(s, 1, "blaze"); hang(s, 0, "tidy"); land(s); assert.equal(hang(s, 0, "glow").wait, 1); },
  ontime() { const s = set(); hang(s, 1, "blaze"); const L = hang(s, 0, "ontime"); assert.equal(L.due, s.f[1].l.due); const log = land(s); assert.ok(log.some((e) => e.type === "swallow" && e.side === 0) === false); assert.equal(L.size, 3); assert.ok(hurts(log, 1) > 0); },
  same() { const s = set("lime", "snow", { a: { moves: ["blink", "blaze", "same"] } }); hang(s, 1, "blaze"); const L = hang(s, 0, "same"); assert.equal(L.size, 3); assert.equal(L.pow, pow("blaze")); },
  nibble() { const s = set("peach"); hang(s, 1, "blaze"); hang(s, 0, "nibble"); land(s); assert.equal(s.f[1].l.size, 2); assert.equal(s.f[1].l.pow, pow("blaze") - 4); },
  gulp() { const s = set("peach", "lime", { a: { hp: 20, max: 40 } }); hang(s, 1, "blaze"); hang(s, 0, "gulp"); land(s); assert.ok(s.f[0].hp > 20); },
  crumbs() { const s = set("peach", "lime", { a: { moves: ["blink", "crumbs"] } }); s.marks = { 1: { x: "spark" }, 3: { x: "spark" } }; hang(s, 1, "blaze"); const L = hang(s, 0, "crumbs"); assert.equal(L.pow, pow("crumbs") + 10); assert.equal(D.moteAt(s, 3).x, ""); },
  frost() { const s = set("ice"); hang(s, 1, "blaze"); hang(s, 0, "frost"); land(s); assert.equal(s.f[1].l.due, 4 * D.BEAT); },
  still() { const s = set("ice"); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); hang(s, 0, "still"); const log = land(s); assert.ok(log.some((e) => e.type === "swallow" && e.side === 0), "eats a brighter flash"); },
  drift() { const s = set("ice", "lime", { a: { moves: ["blink", "drift"] } }); s.marks = { 3: { x: "spark" } }; hang(s, 1, "blaze"); hang(s, 0, "drift"); land(s); assert.equal(D.moteAt(s, 3).x, ""); assert.equal(D.moteAt(s, 4).x, "spark"); },
  dust() { const s = set("rose"); hang(s, 1, "glow"); hang(s, 0, "dust"); land(s); assert.equal(D.moteAt(s, 2).h0, 1); assert.equal(D.moteAt(s, 3).h0, 1); const log = land(s); assert.ok(log.some((e) => e.type === "hurt" && e.side === 1 && e.why === "heart")); },
  kiss() { const s = set("rose", "lime", { a: { hp: 20, max: 40 } }); hang(s, 1, "blaze"); hang(s, 0, "kiss"); land(s); assert.equal(s.f[0].hp, 23); },
  puff() { const s = set("rose", "lime", { a: { moves: ["blink", "puff"] } }); s.marks = { 5: { h0: 1 }, 8: { h0: 1 } }; hang(s, 1, "blaze"); hang(s, 0, "puff"); const log = land(s); assert.equal(log.find((e) => e.why === "puff").n, 3 * (D.T.heart + 1)); assert.equal(D.moteAt(s, 8).h0, 0); /* two laid by hand and her own */ },
  again() { const s = set("snow"); hang(s, 1, "blink"); hang(s, 0, "blaze"); land(s); land(s); const L = hang(s, 0, "again"); assert.equal(L.size, 3); assert.equal(L.wait, 2); assert.ok(L.pow < pow("blaze")); },
  snow() { const s = set("snow"); hang(s, 1, "blink"); hang(s, 0, "snow"); land(s); hang(s, 1, "blaze"); land(s); assert.equal(hang(s, 1, "blink").wait, 2); },
  knit() { const s = set("snow", "lime", { a: { moves: ["blink", "knit"] } }); hang(s, 1, "glow"); hang(s, 0, "knit"); land(s); const log = land(s); assert.equal(hurts(log, 0), Math.ceil(pow("glow") / 2)); },
  twice() { const s = set("gold"); hang(s, 1, "blaze"); hang(s, 0, "twice"); land(s); assert.equal(s.f[0].l.due, 2 * D.BEAT); assert.ok(hurts(land(s), 1) > 0); },
  gild() { const s = set("lime", "gold"); hang(s, 1, "gild"); hang(s, 0, "blink"); land(s); hang(s, 0, "ontime"); const log = land(s); assert.ok(!log.some((e) => e.type === "swallow" && e.side === 0), "gold is not eaten"); },
  polish() { const s = set("gold", "lime", { a: { moves: ["blink", "polish"] } }); s.marks = { 3: { x: "moth" } }; hang(s, 1, "blaze"); hang(s, 0, "polish"); land(s); assert.equal(D.moteAt(s, 3).x, ""); assert.equal(D.moteAt(s, 3).s0, 1); },
  slam() { const s = set("lime", "moth"); hang(s, 1, "slam"); hang(s, 0, "blink"); land(s); land(s); assert.equal(D.moteAt(s, 4).x, "moth"); assert.equal(D.moteAt(s, 5).x, "moth"); },
  fade() { const s = set("lime", "wisp"); s.marks = { 4: { x: "spark" } }; hang(s, 1, "fade"); hang(s, 0, "blaze"); land(s); assert.equal(D.moteAt(s, 4).x, ""); },
  wrap() { const s = set("lime", "spider"); hang(s, 1, "wrap"); hang(s, 0, "blink"); land(s); land(s); assert.equal(D.barred(s, 0, "blaze"), "puffed"); },
  web() { const s = set("lime", "spider"); hang(s, 1, "web"); hang(s, 0, "blaze"); land(s); assert.equal(s.f[0].l.due, 4 * D.BEAT); },
};
test("every move of every firefly does its own thing", () => {
  for (const k of D.FLIES) for (const id of D.KINDS[k].own.concat(D.KINDS[k].extra, D.BASE)) assert.ok(DOES[id], `no proof for ${id}`);
  for (const id in DOES) DOES[id]();
  const own = D.FLIES.flatMap((k) => D.KINDS[k].own.concat(D.KINDS[k].extra));
  assert.equal(new Set(own).size, own.length);
});
test("every passive and every bug has its own way", () => {
  let s = set("lime"); s.marks = { 1: { x: "moth" } }; hang(s, 1, "blaze"); hang(s, 0, "blink"); assert.equal(hurts(land(s), 1), pow("blink") + D.T.glow);
  s = set("peach"); s.marks = { 1: { x: "spark" } }; hang(s, 1, "blaze"); hang(s, 0, "blink"); assert.equal(hurts(land(s), 1), pow("blink") + D.T.glow + 2 * D.T.spark);
  s = set("lime", "ice"); hang(s, 1, "blaze"); hang(s, 0, "blaze"); assert.equal(hurts(land(s), 1), pow("blaze") + 2 * D.T.glow);
  s = set("rose"); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); assert.equal(D.moteAt(s, 2).h0, 1);
  s = set("lime", "snow"); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); assert.equal(s.f[1].l.due, 2 * D.BEAT);
  s = set("gold"); hang(s, 1, "blink"); hang(s, 0, "blaze"); land(s); hang(s, 1, "blaze"); land(s); assert.equal(s.f[1].slow, 1); hang(s, 0, "blink"); land(s); land(s); assert.equal(hang(s, 1, "blink").wait, 2);
  s = set("ice", "wisp"); hang(s, 1, "hop"); hang(s, 0, "frost"); land(s); assert.equal(s.f[1].l.due, 2 * D.BEAT);
  s = set("lime", "spider"); hang(s, 1, "wrap"); hang(s, 0, "blink"); land(s); assert.equal(hurts(land(s), 0) > 0, true);
});

const held = (c, o = {}) => set(o.fly || "lime", "lime", { a: { c }, b: o.b });
const CARD = {
  gold(c) { const s = held(c); s.marks = { 1: { x: "spark" } }; hang(s, 1, "blaze"); hang(s, 0, "blink"); return hurts(land(s), 1); },
  lamp(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); hang(s, 0, "blink"); land(s); hang(s, 0, "blink"); land(s); hang(s, 0, "blink"); return hurts(land(s), 1); },
  embers(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); return Object.values(s.marks).filter((m) => m.s0).length; },
  broom(c) { const s = held(c); D.broom(s, 0); return Object.values(s.marks).filter((m) => m.s0).length; },
  head(c) { const s = held(c); hang(s, 1, "blaze"); return -hang(s, 0, "glow").wait; },
  echo(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); return hurts(land(s), 1); },
  back(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blaze"); return -hurts(land(s), 0); },
  snatch(c) { const s = held(c); hang(s, 1, "blaze"); D.snatch(s, 0); return D.hash(1) && (s.f[1].max - s.f[1].hp); },
  mouth(c) { const s = held(c); hang(s, 1, "blink"); hang(s, 0, "blink"); return -hurts(land(s), 0); },
  hook(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); return s.f[1].l.due; },
  eyes(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); return hurts(land(s), 1); },
  torn(c) { const s = held(c); hang(s, 1, "blink"); hang(s, 0, "blaze"); land(s); land(s); return s.f[1].slow; },
  spit(c) { const s = held(c, { fly: "ice" }); hang(s, 1, "glow"); hang(s, 0, "still"); return hurts(land(s), 1); },
  wind(c) { const s = held(c, { b: {} }); s.f[0].hp = 3; hang(s, 1, "blaze"); hang(s, 0, "blaze"); land(s); return s.f[0].hp; },
};
test("every card does something, and a second copy does more or lasts longer", () => {
  assert.ok(Object.keys(D.CARDS).length >= 10 && Object.keys(D.CARDS).length <= 14);
  for (const id in D.CARDS) {
    assert.ok(CARD[id], `no proof for ${id}`);
    const none = CARD[id]({}), one = CARD[id]({ [id]: 1 });
    assert.ok(one > none, `${id}: ${none} ${one}`);
    const s = held({ [id]: 7 });
    if (s.f[0].use[id] !== undefined) assert.ok(s.f[0].use[id] > held({ [id]: 1 }).f[0].use[id], `${id} stacks`);
    else assert.ok(CARD[id]({ [id]: 7 }) >= one, `${id} stacks`);
  }
});
test("every pair does together what neither does alone", () => {
  const play = {
    reel(c) { const s = held(c); hang(s, 1, "glow"); hang(s, 0, "blink"); land(s); hang(s, 0, "glow"); return land(s).some((e) => e.type === "swallow" && e.side === 0) ? 1 : 0; },
    gulp(c) { const s = held(c); hang(s, 1, "glow"); hang(s, 0, "glow"); const log = land(s); return log.filter((e) => e.why === "spit").reduce((n, e) => n + e.n, 0); },
    double(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); return hurts(land(s), 1) - 2 * pow("blink") - 2 * D.T.glow; },
    trail(c) { const s = held(c); hang(s, 1, "blaze"); hang(s, 0, "blink"); land(s); return Object.values(s.marks).filter((m) => m.s0).length - 1; },
    rush(c) { const s = held(c); s.f[0].c = c; hang(s, 1, "blaze"); for (let k = 0; k < 3; k++) { hang(s, 0, "blink"); land(s); if (!s.f[1].l) hang(s, 1, "blink"); } hang(s, 0, "blink"); return hurts(land(s), 1) - pow("blink") - 3 * D.T.spark; },
  };
  for (const [id, p] of Object.entries(D.PAIRS)) {
    const [a, b] = p.needs, both = play[id]({ [a]: 1, [b]: 1 }), alone = Math.max(play[id]({ [a]: 1 }), play[id]({ [b]: 1 }), 0);
    assert.ok(both > alone, `${id}: ${both} ${alone}`);
  }
});

test("words are short and there are no two the same", () => {
  for (const list of [D.MOVES, D.CARDS, D.PAIRS, D.TECHNIQUES, D.NIGHTS, D.DARES]) for (const q of Object.values(list)) assert.ok(q.line.length <= 40, `${q.line.length}: ${q.line}`);
  for (const q of Object.values(D.UNLOCKS)) assert.ok(q.hint.length <= 48 && q.gives.length <= 48, q.name);
});

test("no kit is stronger than another with equal play", () => {
  const F = D.FLIES, r = dice(9);
  const one = (a, b, seed, depth) => { const s = D.fight(D.fighter(a), D.fighter(b), { seed, log: false }); for (let n = 0; n < 300 && s.over === null; n++) { const w = D.turnOf(s); if (w < 0) D.land(s); else D.hang(s, w, choose(r, s, w, depth, 4)); } assert.notEqual(s.over, null); return s.over; };
  const table = (depth, N, base) => {
    const sum = F.map(() => 0);
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      let w = 0;
      for (let k = 0; k < N; k++) { const seed = base + k * 101 + i * 7 + j; w += (one(F[i], F[j], seed, depth) === 0) + (one(F[j], F[i], seed + 5000, depth) === 1); }
      sum[i] += w / (2 * N); sum[j] += 1 - w / (2 * N);
    }
    return sum.map((v) => (100 * v) / 5);
  };
  const two = table(2, 24, 30000), three = table(3, 6, 30900), field = two.map((v, i) => Math.round((2 * v + three[i]) / 3));
  console.log("win % against the field, equal play:", F.map((k, i) => `${D.KINDS[k].name} ${field[i]}`).join(", "));
  field.forEach((v, i) => assert.ok(v >= 42 && v <= 58, `${F[i]} ${v}`));
});

test("no choice is best everywhere, and no one button beats thinking", () => {
  const r = dice(21), best = {}, seen = {};
  for (const fly of D.FLIES) for (let k = 0; k < 8; k++) {
    const s = D.fight(D.fighter(fly), D.fighter(D.FLIES[(D.FLIES.indexOf(fly) + 1 + (k % 5)) % 6]), { seed: k * 7 + 3, log: false });
    for (let n = 0; n < 60 && s.over === null; n++) {
      const w = D.turnOf(s); if (w < 0) { D.land(s); continue; }
      const l = D.think(s, w, 3).sort((a, b) => b.v - a.v);
      if (w === 0 && l.length > 1 && l[0].v - l[1].v > 0.5) { best[l[0].id] = (best[l[0].id] || 0) + 1; for (const q of l) seen[q.id] = (seen[q.id] || 0) + 1; }
      D.hang(s, w, r() < 0.3 ? pick(r, l).id : l[0].id);
    }
  }
  for (const id in seen) { const p = (best[id] || 0) / seen[id]; assert.ok(p < 0.8, `${id} is nearly always best: ${p}`); if (D.MOVES[id].base) assert.ok(p > 0.03, `${id} is never worth it: ${p}`); }
  for (const fly of D.FLIES) {
    const rate = (want) => share(30, (k) => {
      const s = D.fight(D.fighter(fly), D.fighter(D.FLIES[(D.FLIES.indexOf(fly) + 1 + (k % 5)) % 6]), { seed: k * 11 + 5, log: false }), q = dice(k + 400);
      for (let n = 0; n < 200 && s.over === null; n++) { const w = D.turnOf(s); if (w < 0) { D.land(s); continue; } const l = D.legal(s, w); D.hang(s, w, w === 1 || !want ? choose(q, s, w, 2, 3) : l.includes(want) ? want : l[0]); }
      return s.over === 0;
    });
    const thinking = rate(null);
    for (const id of ["blink", "glow", "blaze", ...D.KINDS[fly].own]) { const one = rate(id); assert.ok(one < thinking + 0.05, `${fly} pressing only ${id} wins ${one}, thinking ${thinking}`); }
  }
});

test("thinking beats pressing at random, clearly", () => {
  const many = (bot, n) => Array.from({ length: n }, (_, s) => run({ seed: s * 77 + 1, fly: D.FLIES[s % 6] }, veteran(), bot(dice(s + 1))).wins);
  const lucky = many(random, 40), good = many((r) => thinker(r, 2), 40);
  console.log("wins in a run (middle): random", median(lucky), "thinking", median(good));
  assert.ok(median(good) >= median(lucky) + 4);
});

test("a player who only hides loses", () => {
  // takes the button that costs the least health and, among those, does the least
  const shy = () => (g) => g.options().filter((o) => !o.why).sort((a, b) => a.took - b.took || a.dmg - b.dmg)[0].id;
  const wins = (bot) => Array.from({ length: 60 }, (_, s) => run({ seed: s * 13 + 2, fly: D.FLIES[s % 6] }, veteran(), bot(s), { most: 12 }).wins);
  const hiding = wins(shy), reading = wins((s) => reader(dice(s + 1), 0.25));
  assert.ok(median(hiding) <= 1, `${hiding}`); assert.ok(median(reading) >= median(hiding) + 4, `${reading}`);
});

test("the first fight anybody has is won about three times in four, and is short", () => {
  const tries = Array.from({ length: 300 }, (_, s) => run({ seed: s * 31 + 1, fly: "lime" }, D.freshBook(), reader(dice(s + 5), 0.4), { most: 1 }));
  const won = tries.filter((t) => t.wins).length / tries.length, long = median(tries.map((t) => t.fights[0]));
  console.log("first fight: newcomer wins", won.toFixed(2), "in", long, "choices");
  assert.ok(won > 0.65 && won < 0.88); assert.ok(long >= 4 && long <= 9);
  const g = new D.Climb({ seed: 3, fly: "lime" }, D.freshBook()); g.start(0);
  assert.deepEqual(g.options().map((o) => o.id), ["blink", "blaze"]);
  for (let s = 0; s < 20; s++) { const one = new D.Climb({ seed: s, fly: "lime" }, D.freshBook()); one.start(0); assert.equal(one.view().him.lanterns[0].size, 3); }
});

test("a middling player reaches real time after 5 to 8 wins, and runs have their length", () => {
  const all = Array.from({ length: 60 }, (_, s) => run({ seed: s * 191 + 3, fly: D.FLIES[s % 6] }, veteran(), thinker(dice(s + 1), 2, 0.1)));
  const reached = all.filter((t) => t.liveAt >= 0), at = median(reached.map((t) => t.liveAt));
  // about four seconds a choice, six for the cards, four for the climb between
  const minutes = median(all.map((t) => (t.fights.reduce((a, b) => a + b, 0) * 4 + t.picks * 10) / 60));
  const early = all.flatMap((t) => t.fights.slice(0, 3));
  console.log("middling: wins", median(all.map((t) => t.wins)), "runs that cross", (reached.length / all.length).toFixed(2), "after wins", at, "minutes", minutes.toFixed(1), "early choices", median(early));
  assert.ok(reached.length > all.length / 2); assert.ok(at >= 5 && at <= 8);
  assert.ok(minutes >= 2.5 && minutes <= 8); assert.ok(median(early) >= 4 && median(early) <= 9);
});

test("a beginner who only reads the buttons gets far enough to see the string run", () => {
  for (const fly of D.FLIES) {
    const all = Array.from({ length: 50 }, (_, s) => run({ seed: s * 191 + 3, fly }, veteran(), reader(dice(s + 1), 0.25)));
    const wins = median(all.map((t) => t.wins)), reach = all.filter((t) => t.liveAt >= 0).length / all.length;
    console.log("button reader as", D.KINDS[fly].name, "wins", wins, "runs that cross", reach.toFixed(2));
    assert.ok(wins >= 4, `${fly} ${wins}`); assert.ok(reach > 0.3, `${fly} ${reach}`);
  }
});

test("real time is winnable by a slow hand, and never tapping loses", () => {
  const one = (seed, delay) => {
    const g = new D.Climb({ seed, fly: D.FLIES[seed % 6] }, veteran()), r = dice(seed), bot = thinker(r, 2);
    g.d.wins = 6; g.d.knots = D.T.knots; g.d.live = 1; const deck = Object.keys(D.CARDS).filter((k) => !D.CARDS[k].open);
    for (let i = 0; i < 6; i++) { const c = deck[Math.floor(D.hash(seed, i, 99) * deck.length)]; g.d.cards[c] = (g.d.cards[c] || 0) + 1; }
    g._meet(); g.start(0);
    let waited = 0;
    for (let n = 0; n < 6000 && g.stage === "fight"; n++) {
      if (g.free() && delay !== null && waited >= (delay * D.BEAT) / g.beadSeconds) { g.choose(bot(g)); waited = 0; }
      else { waited = g.free() ? waited + 6 : 0; g.advance(6); }
    }
    assert.notEqual(g.stage, "fight");
    return g.stage === "pick";
  };
  const quick = share(60, (k) => one(k * 13 + 1, 0.5)), slow = share(60, (k) => one(k * 13 + 1, 2)), never = share(20, (k) => one(k * 13 + 1, null));
  console.log("live fight 7: quick", quick.toFixed(2), "slow", slow.toFixed(2), "never taps", never);
  assert.ok(slow > 0.45); assert.ok(quick >= slow); assert.equal(never, 0);
  // the string runs slowly at first and then quicker, and a held breath stops it
  const g = new D.Climb({ seed: 4, fly: "lime" }, veteran()); g.d.knots = D.T.knots; assert.ok(g.letRun()); g.start(0);
  assert.equal(g.beadSeconds, D.T.slow); g.d.liveWins = 50; assert.equal(g.beadSeconds, D.T.quick); g.d.liveWins = 0;
  const t = g.fight.t; assert.ok(g.breath()); for (let k = 0; k < 200; k++) g.update(1 / 60); assert.equal(g.fight.t, t);
  g.choose("blink"); assert.ok(!g.breath()); for (let k = 0; k < 30; k++) g.update(1 / 60); assert.ok(g.fight.t > t); // no breath with a flash up: nothing would end it
});

test("turns and real time are the same clock: the same choices at the same times end the same", () => {
  const plain = (s) => JSON.stringify({ ...s, log: null, marks: null });
  for (let k = 0; k < 30; k++) {
    const lag = k % 2 ? D.T.lag : 0, make = () => D.fight(D.fighter(D.FLIES[k % 6], { c: { echo: 1, embers: 1 } }), D.fighter(D.FLIES[(k + 2) % 6], { lag, sly: 1, drop: 0.3 }), { seed: k * 3 + 1 });
    // turns: the clock jumps, and stands while the player is free
    const a = make(), r = dice(k), moves = [];
    for (let n = 0; n < 300 && a.over === null; n++) {
      if (!a.f[1].l && a.f[1].dark <= a.t) D.rivalHang(a);
      else if (!a.f[0].l) { const id = pick(r, D.legal(a, 0)); moves.push([a.t, id]); D.hang(a, 0, id); }
      else D.runTo(a, Math.min(D.nextLanding(a), a.f[1].l ? Infinity : a.f[1].dark));
    }
    // real time: one tick after another, the same taps at the same ticks
    const b = make(); D.rivalHang(b);
    for (let n = 0; n < 60000 && b.over === null; n++) { if (moves.length && moves[0][0] === b.t && !b.f[0].l) D.hang(b, 0, moves.shift()[1]); else D.runTo(b, b.t + 1); }
    assert.equal(b.over, a.over); assert.equal(plain({ ...b, t: 0 }), plain({ ...a, t: 0 }), `fight ${k}`);
  }
  // and many ticks at once are the same as one at a time
  const make = () => { const g = new D.Climb({ seed: 8, fly: "peach" }, veteran()); g.d.knots = D.T.knots; g.letRun(); g.start(0); g.choose("glow"); return g; };
  const a = make(), b = make(); a.advance(500); for (let k = 0; k < 500; k++) b.advance(1);
  assert.deepEqual(a.save(), b.save());
});

test("what is shown is true: numbers, and which lantern a liar means", () => {
  let checked = 0, lies = 0; const kinds = new Set();
  for (let k = 0; k < 120; k++) {
    const rival = [...D.FLIES, ...D.BUGS][k % 9];
    const s = D.fight(D.fighter(D.FLIES[k % 6], { c: { hook: 1, eyes: 1, torn: 1, mouth: 1 } }), D.fighter(rival, { sly: 2, drop: 0.4, hp: 70, c: { back: 1 } }), { seed: k + 1 }), r = dice(k);
    for (let n = 0; n < 60 && s.over === null; n++) {
      if (!s.f[1].l) {
        D.rivalHang(s);
        const e = s.log.at(-1), L = s.f[1].l;
        if (e.lanterns.length > 1) {
          lies++; kinds.add(rival);
          const [a, b] = e.lanterns, real = D.realOne(rival, e.clue, a, b);
          assert.equal(real.due, L.due, `${rival} tell`); assert.equal(real.size, L.size); assert.notEqual(a.size, b.size);
        } else assert.equal(e.lanterns[0].due, L.due);
        continue;
      }
      if (s.f[0].l) { D.land(s); continue; }
      const id = pick(r, D.legal(s, 0)), two = D.shown(s, 1), as = two.findIndex((q) => q.due === s.f[1].l.due && q.size === s.f[1].l.size);
      const said = D.foresee(s, id, two.length > 1 ? as : undefined);
      // play it out with nothing new hung against it
      const c = D.copy(s); c.log = []; if (c.f[1].l) c.f[1].l.ghost = undefined;
      D.hang(c, 0, id); const no = c.f[0].l.no; let dealt = 0, took = 0;
      while (c.over === null && c.f[0].l && c.f[0].l.no === no) { const from = c.log.length, up = D.land(c); for (const e of c.log.slice(from)) if (e.type === "hurt") { if (e.side === 0) took += e.n; else if (up[0]) dealt += e.n; } }
      assert.equal(said.dmg, dealt); assert.equal(said.took, took); checked++;
      D.hang(s, 0, id);
    }
  }
  assert.ok(checked > 600 && lies > 100, `${checked} ${lies}`);
  assert.deepEqual([...kinds].sort(), ["gold", "ice", "peach", "rose", "snow", "spider", "wisp"]); // Norm and the Moth never lie
});

test("fights end and strong builds keep climbing; cards are never three of a kind", () => {
  const rank = ["mouth", "hook", "back", "embers", "spit", "echo", "head", "eyes", "torn", "gold", "wind", "lamp", "snatch", "broom"];
  const smart = (g) => g.d.offer.reduce((b, id, i) => (rank.indexOf(id) < rank.indexOf(g.d.offer[b]) ? i : b), 0);
  const tops = Array.from({ length: 24 }, (_, s) => {
    const r = dice(s + 90);
    return run({ seed: s * 91 + 5, fly: D.FLIES[s % 6] }, veteran(), thinker(r, 3), { r, most: 30, picker: (g) => { const o = g.d.offer; assert.equal(new Set(o).size, 3); assert.ok(new Set(o.map((id) => D.CARDS[id].kind)).size > 1); return smart(g); } }).wins;
  }).sort((a, b) => a - b);
  console.log("strong play, wins:", tops[2], median(tops), tops[21]);
  assert.ok(tops[21] >= 18);
  // two bugs that only ever eat each other still finish
  const s = set("ice", "ice", { a: { c: { back: 50, wind: 50 } }, b: { c: { back: 50, wind: 50 } } });
  let n = 0; while (s.over === null && n++ < 2000) { const w = D.turnOf(s); if (w < 0) D.land(s); else D.hang(s, w, "blink"); }
  assert.notEqual(s.over, null);
});

test("the same seed and choices give the same run, and a past run can be flown again", () => {
  const go = (o) => { const book = veteran(), t = run(o, book, thinker(dice(1), 2), { r: dice(2), most: 6 }); return { t, book }; };
  const a = go({ seed: 123, fly: "snow", at: 27, score: 40 }), b = go({ seed: 123, fly: "snow", at: 27, score: 40 });
  assert.deepEqual(a.t.g.save(), b.t.g.save());
  const entry = a.book.runs[0];
  assert.equal(entry.wins, a.t.wins); assert.equal(entry.seed, 123);
  const c = go({ replay: entry });
  assert.deepEqual(c.t.g.save(), a.t.g.save());
  // flown again in the same book it gets a line of its own, and the time it was flown survives a reload
  const h = new D.Climb({ replay: entry }, a.book); assert.notEqual(h.d.key, entry.key);
  assert.equal(D.cleanEntry({ ...entry, when: 1.8e12 }).when, 1.8e12);
  // put away in the middle of a fight and taken out again, it goes on just the same
  for (const live of [0, 1]) {
    const one = new D.Climb({ seed: 77, fly: "rose" }, veteran()); if (live) { one.d.knots = D.T.knots; one.letRun(); }
    one.start(0); one.choose("glow"); if (live) one.advance(30);
    const two = D.Climb.load(JSON.parse(JSON.stringify(one.save())), veteran());
    for (const g of [one, two]) for (let n = 0; n < 200 && g.stage === "fight"; n++) { if (g.d.moment) g.wait(); else if (g.free()) g.choose(D.legal(g.fight, 0)[n % D.legal(g.fight, 0).length]); else g.advance(20); }
    assert.deepEqual(two.save(), one.save());
  }
  const other = go({ seed: 124, fly: "snow", at: 27, score: 40 }); assert.notDeepEqual(other.t.g.save().rivals, a.t.g.save().rivals);
});

test("points, sparks, health and the second chance", () => {
  const g = new D.Climb({ seed: 6, fly: "lime", at: 23, score: 30 }, veteran()), r = dice(3), bot = thinker(r, 3);
  const fightOn = () => { g.start(0); while (g.stage === "fight") { if (g.d.moment) g.wait(); else g.choose(bot(g)); } };
  fightOn(); assert.equal(g.stage, "pick"); assert.ok(g.d.points >= 32); assert.equal(g.d.wins, 1); assert.ok(g.d.hp >= D.T.hp / 2);
  g.pick(0); assert.equal(g.stage, "meet"); assert.equal(g.d.at + g.d.wins, 24);
  g.start(0); g.fight.f[0].hp = 1; g.fight.f[1].hp = 500; g.fight.f[1].max = 500;
  while (g.stage === "fight") { if (g.d.moment) g.wait(); else g.choose("blaze") || g.choose("blink"); }
  assert.equal(g.stage, "over"); const saved = g.save();
  const back = D.Climb.load(saved, veteran()); assert.equal(back.stage, "over"); assert.equal(back.start(0), false); assert.equal(back.choose("blink"), false); // a lost fight stays lost
  assert.ok(g.revive()); assert.equal(g.stage, "fight"); assert.equal(g.fight.f[0].hp, D.T.hp); assert.equal(g.fight.f[1].hp, g.fight.f[1].max);
  g.fight.f[0].hp = 1; g.fight.f[1].hp = 500; while (g.stage === "fight") { if (g.d.moment) g.wait(); else g.choose("blaze") || g.choose("blink"); }
  assert.equal(g.revive(), false);
  // at most one spark for every second win
  const t = run({ seed: 9, fly: "lime" }, veteran(), thinker(dice(4), 3), { most: 12 }); assert.ok(t.g.d.sparks <= t.wins / 2);
});

test("agency: deal again, throw out, keep, start with, choose who", () => {
  const book = veteran(); for (const k of ["reroll", "banish", "hold", "start", "choose"]) book.open[k] = 1; book.start = "eyes";
  const g = new D.Climb({ seed: 31, fly: "lime" }, book);
  assert.deepEqual(g.d.cards, { eyes: 1 });
  const bot = thinker(dice(6), 3);
  g.start(0); while (g.stage === "fight") { if (g.d.moment) g.wait(); else g.choose(bot(g)); }
  assert.equal(g.stage, "pick");
  const first = g.d.offer.slice(); assert.ok(g.reroll()); assert.notDeepEqual(g.d.offer, first); assert.equal(g.reroll(), false);
  const out = g.d.offer[0]; assert.ok(g.banish(0)); assert.ok(!g.d.offer.includes(out)); assert.ok(!g._pool().includes(out)); assert.equal(g.banish(1), false);
  const kept = g.d.offer[1]; assert.ok(g.hold(1)); g.pick(0);
  assert.equal(g.d.rivals.length, 2); assert.notEqual(g.d.rivals[0].k, g.d.rivals[1].k);
  g.start(1); while (g.stage === "fight") { if (g.d.moment) g.wait(); else g.choose(bot(g)); }
  if (g.stage === "pick") assert.equal(g.d.offer[0], kept);
  // without the unlocks there is none of it
  const h = new D.Climb({ seed: 31, fly: "lime" }, veteran()); h.d.stage = "pick"; h.d.offer = ["eyes", "mouth", "gold"];
  assert.equal(h.reroll() || h.banish(0) || h.hold(0), false);
});

test("the string comes loose step by step, and only the player lets it run", () => {
  const g = new D.Climb({ seed: 12, fly: "lime" }, veteran()), seen = [];
  g.d.stage = "pick"; g.d.offer = ["head", "gold", "eyes"]; assert.equal(g.canRun(), false); g.d.knots = 3; g.events.length = 0; g.pick(0);
  assert.equal(g.d.knots, 4); assert.ok(g.events.some((e) => e.type === "loose"));
  g.start(0); assert.equal(g.fight.f[0].use.letgo, 1);
  g.d.stage = "meet"; g.d.knots = D.T.knots; assert.ok(g.canRun()); assert.equal(g.d.live, 0); assert.ok(g.letRun()); assert.ok(g.book.open.start);
  // Let Go: in turns the game stops once his has landed and yours is still out
  let stops = 0;
  for (let s = 1; s <= 30 && !stops; s++) {
    const h = new D.Climb({ seed: s, fly: "lime" }, veteran()); h.d.knots = D.T.loose; h.start(0);
    for (let n = 0; n < 40 && h.stage === "fight" && !stops; n++) { if (h.d.moment) { assert.ok(h.canLetGo()); assert.ok(h.letGo()); assert.equal(h.fight && h.fight.f[0].use.letgo, 0); stops++; } else h.choose("blaze") || h.choose("blink"); }
  }
  assert.ok(stops);
});

test("nothing that is unlocked changes a number", () => {
  const numbers = JSON.stringify([D.MOVES, D.T]);
  const start = (open) => { const b = veteran(); for (const k of open) b.open[k] = 1; const g = new D.Climb({ seed: 44, fly: "ice" }, b); g.start(0); const f = g.fight.f; return { hp: g.d.hp, cards: g.d.cards, me: [f[0].hp, f[0].max, f[0].plus, f[0].moves], him: [f[1].k, f[1].hp, f[1].plus, f[1].c] }; };
  const bare = start([]);
  for (const k in D.UNLOCKS) assert.deepEqual(start([k]), bare, k);
  assert.deepEqual(start(Object.keys(D.UNLOCKS)), bare);
  assert.equal(JSON.stringify([D.MOVES, D.T]), numbers);
  // a swapped move takes the place of another one, and nothing else changes
  const b = veteran(); b.open.swap_ice = 1; b.swap.ice = "frost"; assert.deepEqual(D.movesFor("ice", b), ["blink", "glow", "blaze", "drift", "still"]);
  // harder rules only ever make the rival harder
  b.open.dares = 1; b.dares = { thick: 3, sharp: 2, crowd: 2, early: 1, sly: 1 };
  const hard = new D.Climb({ seed: 44, fly: "ice" }, b), easy = new D.Climb({ seed: 44, fly: "ice" }, veteran());
  assert.ok(hard.d.rivals[0].hp > easy.d.rivals[0].hp && hard.d.rivals[0].plus > easy.d.rivals[0].plus);
  assert.equal(hard.d.hp, easy.d.hp);
});

test("everything hidden can really be found", () => {
  const book = D.freshBook();
  for (let s = 1; s <= 30; s++) {
    const fly = D.FLIES[s % 6]; if (book.open[`swap_${fly}`]) book.swap[fly] = D.KINDS[fly].own[s % 2];
    book.night = s % 5 === 0 ? "mothnight" : s % 7 === 0 ? "downpour" : "";
    run({ seed: s * 191, fly }, book, thinker(dice(s), s % 3 ? 3 : 2, 0.03), { most: 16 });
    if (Object.keys(D.UNLOCKS).every((k) => book.open[k]) && Object.keys(D.TECHNIQUES).every((k) => book.seen[k])) break;
  }
  assert.deepEqual(Object.keys(D.UNLOCKS).filter((k) => !book.open[k]), []);
  assert.deepEqual(Object.keys(D.TECHNIQUES).filter((k) => !book.seen[k]), []);
  assert.ok(book.runs.length <= 50 && book.best && JSON.stringify(book).length < 40000);
  const same = book.runs.find((e) => e.key === book.best.key); if (same) assert.deepEqual(book.best, same); // the best run is kept up to date to its end
  assert.deepEqual(D.cleanBook(JSON.parse(JSON.stringify(book))), book);
});

test("the door opens after a first fight, or after five flights that never got there", () => {
  const b = D.freshBook(); for (let k = 0; k < 4; k++) D.flightEnded(b, 7); assert.equal(D.doorOpen(b), false); D.flightEnded(b, 3); assert.equal(D.doorOpen(b), true);
  const c = D.freshBook(); run({ seed: 2, fly: "lime", door: true }, c, thinker(dice(2), 2), { most: 2 }); assert.equal(D.doorOpen(c), true);
  assert.equal(c.climbMost, 0); assert.ok(c.doorMost >= 1); assert.equal(c.runs[0].door, 1);
});

test("damaged or full saves never crash", () => {
  const junk = [undefined, null, 0, -1, 1e99, NaN, "x", "blink", [], {}, [null], { a: 1 }, true, 3.5, "__proto__", "constructor", 100000];
  for (const raw of junk) { assert.equal(D.Climb.load(raw), null); assert.doesNotThrow(() => D.cleanBook(raw)); assert.equal(D.cleanEntry(raw), null); }
  // saves from many moments, with one thing broken in each
  const saves = [], r = dice(5);
  for (let s = 1; s <= 8; s++) {
    const g = new D.Climb({ seed: s * 536870911, fly: D.FLIES[s % 6] }, veteran()); saves.push(g.save()); if (s % 2) { g.d.knots = 8; g.letRun(); }
    g.start(0); saves.push(g.save());
    for (let n = 0; n < 40 && g.stage === "fight"; n++) { if (g.d.moment) g.wait(); else if (g.free()) g.choose(pick(r, D.legal(g.fight, 0))); else g.advance(40); if (n % 7 === 0) saves.push(g.save()); }
    saves.push(g.save());
  }
  for (const s of saves) assert.ok(D.Climb.load(s), "a good save loads");
  const paths = (o, at = []) => (o && typeof o === "object" ? Object.keys(o).flatMap((k) => [[...at, k], ...paths(o[k], [...at, k])]) : []);
  let loaded = 0, refused = 0;
  for (let n = 0; n < 2500; n++) {
    const s = JSON.parse(JSON.stringify(pick(r, saves))), path = pick(r, paths(s)), last = path.pop();
    let o = s; for (const k of path) o = o[k];
    if (r() < 0.2) delete o[last]; else o[last] = pick(r, junk);
    const g = D.Climb.load(s, veteran());
    if (!g) { refused++; continue; }
    loaded++;
    assert.doesNotThrow(() => {
      for (let k = 0; k < 25; k++) {
        g.options(); g.view();
        if (g.stage === "meet") g.start(0); else if (g.stage === "pick") g.pick(0); else if (g.stage === "over") g.revive();
        else if (g.d.moment) g.wait(); else if (g.free()) { const l = D.legal(g.fight, 0); if (l.length) g.choose(pick(r, l)); } else g.advance(40);
      }
      g.save();
    }, `${[...path, last].join(".")}`);
  }
  assert.ok(refused > 300 && loaded > 100, `${refused} ${loaded}`);
  // a full phone: the history gets shorter until it fits, and nothing is thrown
  const book = D.freshBook(); book.runs = Array.from({ length: 50 }, (_, k) => ({ key: `${k}`, seed: k, fly: "lime" }));
  let wrote = ""; assert.equal(D.store(book, (t) => { if (t.length > 700) throw new Error("full"); wrote = t; }), true); assert.ok(wrote && book.runs.length <= 5);
  assert.equal(D.store(book, () => { throw new Error("full"); }), false);
});

test("a lost fight says what ended it", () => {
  for (let k = 1; k <= 6; k++) {
    const g = new D.Climb({ seed: k * 7919, fly: D.FLIES[k % 6] }, veteran()); g.start(0);
    for (let n = 0; n < 200 && g.stage === "fight"; n++) { g.d.fight.f[1].hp = 99; if (g.d.moment) g.wait(); else if (g.free()) g.choose("blink"); }
    assert.equal(g.stage, "over");
    assert.ok(D.MOVES[g.d.blow] || ["heart", "puff", "night", "spit"].includes(g.d.blow), `ended by "${g.d.blow}"`);
  }
});
