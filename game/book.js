// What stays between runs, without drawing or sound. None of it makes a firefly stronger: it is more cards to find,
// rarer twists, and more say over luck. Everything is found by doing something, and nothing is ever sold.
// Also here: the rules that go by the calendar, the daily gift and today's sky.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(require("./wild.js")); else root.Book = make(root.Wild); })(typeof self !== "undefined" ? self : this, function (Wild) {
  const { POWERS, COMBOS, HARD } = Wild;
  // kind: card = a new power in the deck, luck = a say over what comes, twist = something rare that can now happen,
  // lamp = another lamp to carry (a side-grade, see LAMPS in wild.js).
  // need: [what is counted, how much]. at, streak, saved, broken, cards, pairs, level: in one run. runs, allCards, allPairs, bursts, days: all runs together.
  const UNLOCKS = {
    reroll: { kind: "luck", name: "Reroll", hint: "Take 2 cards in one run.", gives: "Deal the cards again, once a run.", need: ["cards", 2] },
    egg: { kind: "card", name: "Droppings", hint: "Get to lantern 10.", need: ["at", 10] },
    turn: { kind: "card", name: "Second Thoughts", hint: "Hit 3 bullseyes in a row.", need: ["streak", 3] },
    loser: { kind: "card", name: "Sore Loser", hint: "Let a cracked power save you.", need: ["saved", 1] },
    rocket: { kind: "card", name: "Rocket", hint: "Break 40 things in one run.", need: ["broken", 40] },
    home: { kind: "card", name: "Homesick", hint: "Play 5 runs.", need: ["runs", 5] },
    company: { kind: "card", name: "Bad Company", hint: "Get to lantern 25.", need: ["at", 25] },
    start: { kind: "luck", name: "Old Friend", hint: "Make a pair.", gives: "Pick a card your first choice will have.", need: ["pairs", 1] },
    hold: { kind: "luck", name: "Keep One", hint: "Get to lantern 20.", gives: "Save a card for your next pick, once a run.", need: ["at", 20] },
    toss: { kind: "luck", name: "Throw Out", hint: "Take 15 cards, all runs added up.", gives: "Throw a card out of the run, once.", need: ["allCards", 15] },
    hard: { kind: "luck", name: "Hard Rules", hint: "Get to lantern 30.", gives: "Make a run harder. As hard as you like.", need: ["at", 30] },
    reroll2: { kind: "luck", name: "Second Reroll", hint: "Find 4 different pairs.", gives: "One more reroll in every run.", need: ["allPairs", 4] },
    golden: { kind: "twist", name: "Golden Card", hint: "Get one power to level 3.", gives: "Sometimes a card is worth two levels.", need: ["level", 3] },
    hands: { kind: "twist", name: "Both Hands", hint: "Hold 2 pairs at once.", gives: "Sometimes you take two cards.", need: ["pairs", 2] },
    glass: { kind: "twist", name: "Glass Sky", hint: "Break 150 things in one run.", gives: "Sometimes the sky turns to glass.", need: ["broken", 150] },
    greedy: { kind: "lamp", name: "Greedy Lamp", hint: "Fire 3 bursts, all runs added up.", gives: "Sparks fill the glow too.", need: ["bursts", 3] },
    quick: { kind: "lamp", name: "Quick Lamp", hint: "Play 20 runs.", gives: "The glow fills faster.", need: ["runs", 20] },
    hot: { kind: "lamp", name: "Hot Lamp", hint: "Play on 2 different days.", gives: "Stronger bursts.", need: ["days", 2] },
    echo: { kind: "lamp", name: "Echo Lamp", hint: "Play on 4 different days.", gives: "Every burst comes twice.", need: ["days", 4] },
  };
  const KEEP = 12; // runs that are remembered
  const isMap = (o) => !!o && typeof o === "object" && !Array.isArray(o), num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const flags = (o, known) => Object.fromEntries(Object.keys(known).filter((id) => isMap(o) && o[id]).map((id) => [id, 1]));
  const levels = (o) => Object.fromEntries(Object.keys(POWERS).filter((id) => isMap(o) && num(o[id])).map((id) => [id, num(o[id])]));
  const run = (e) => (isMap(e) ? { key: String(e.key), fly: String(e.fly), at: num(e.at), score: num(e.score), cards: levels(e.cards), by: typeof e.by === "string" ? e.by : "", when: num(e.when), hard: num(e.hard), broken: num(e.broken) } : null);
  // Whatever was on the phone, this is a whole book again.
  function clean(b) {
    b = isMap(b) ? b : {};
    return { got: flags(b.got, UNLOCKS), cards: flags(b.cards, POWERS), pairs: flags(b.pairs, COMBOS), allCards: num(b.allCards), start: POWERS[b.start] ? b.start : "",
      hard: Object.fromEntries(Object.keys(HARD).filter((id) => isMap(b.hard) && num(b.hard[id])).map((id) => [id, num(b.hard[id])])), hardBest: num(b.hardBest),
      bursts: num(b.bursts), days: num(b.days), day: num(b.day),
      fresh: Array.isArray(b.fresh) ? b.fresh.filter((id) => UNLOCKS[id]) : [], runs: Array.isArray(b.runs) ? b.runs.map(run).filter(Boolean).slice(0, KEEP) : [], best: run(b.best) };
  }
  // What a run starts with.
  function opts(book, fly) {
    const g = book.got;
    return { fly, locked: Object.keys(UNLOCKS).filter((id) => UNLOCKS[id].kind === "card" && !g[id]), twists: Object.keys(UNLOCKS).filter((id) => UNLOCKS[id].kind === "twist" && g[id]),
      reroll: (g.reroll ? 1 : 0) + (g.reroll2 ? 1 : 0), toss: g.toss ? 1 : 0, hold: g.hold ? 1 : 0, start: g.start && g[book.start] !== 0 ? book.start : "", hard: g.hard ? { ...book.hard } : {} };
  }
  // A card that was taken: into the book, and counted once.
  function took(book, id) { book.cards[id] = 1; book.allCards++; }
  // Looks at how far things have come, and says what has just been found.
  function check(book, s) {
    const all = { allCards: book.allCards, allPairs: Object.keys(book.pairs).length, bursts: book.bursts, days: book.days, ...s }, news = [];
    for (const [id, u] of Object.entries(UNLOCKS)) if (!book.got[id] && (all[u.need[0]] || 0) >= u.need[1]) { book.got[id] = 1; book.fresh.push(id); news.push(id); }
    return news;
  }
  // What a run has shown so far, for check().
  function stats(game, streak, runs) {
    const w = game.wild;
    return { at: game.climbed, streak, runs, saved: w?.saved, broken: w?.broken, cards: w?.cards, pairs: w?.combos.length, level: w ? Math.max(0, ...Object.values(w.powers)) : 0 };
  }
  // Writes a run into the list. The same run again (after a second chance) takes its old place.
  function record(book, entry) {
    const e = run(entry); book.runs = [e, ...book.runs.filter((r) => r.key !== e.key)].slice(0, KEEP);
    if (!book.best || e.key === book.best.key || e.at > book.best.at || (e.at === book.best.at && e.score > book.best.score)) book.best = e;
    if (e.at >= 30) book.hardBest = Math.max(book.hardBest, e.hard);
  }
  // A day is a whole number, by the clock of the phone.
  const dayOf = (date) => Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  // A day on which a run was flown, counted once. A clock set back counts nothing.
  function visit(book, today) { if (today > book.day) { book.day = today; book.days++; } }

  // The daily gift: sparks the first time the title shows on a day. 3, and one more for each day in a row, up to 9.
  const gifted = (streak) => Math.min(9, 2 + Math.max(1, streak));
  // kept: { day, streak, due } as it is on the phone. fresh: nobody has ever played here, so the first day has no gift.
  // Yesterday adds a day, one missed day keeps the count, more than that starts again. An earlier day changes nothing.
  function gift(kept, today, fresh) {
    const day = num(kept?.day), streak = num(kept?.streak), due = Math.min(9, num(kept?.due));
    if (!day) return { day: today, streak: 1, due: fresh ? 0 : gifted(1) };
    if (today <= day) return { day, streak, due };
    const gap = today - day, next = gap === 1 ? streak + 1 : gap === 2 ? Math.max(1, streak) : 1;
    return { day: today, streak: next, due: gifted(next) };
  }

  // Today's sky: the same for everybody on one day.
  const skySeed = (day) => (Math.imul(day, 2654435761) ^ 0x5eed) >>> 0;
  const SKY_BONUS = 3;
  // kept: { paid, days: { day: best } }. A flight of the sky of `day` has ended. Gives what is kept now, and the sparks it earns: once a day, never for an earlier one.
  function sky(kept, day, score) {
    const days = {}; for (const [k, v] of Object.entries(isMap(kept?.days) ? kept.days : {})) if (num(+k)) days[k] = num(v);
    const paid = num(kept?.paid); days[day] = Math.max(days[day] || 0, num(score));
    for (const k of Object.keys(days).map(Number).sort((a, b) => b - a).slice(7)) delete days[k];
    return { kept: { paid: Math.max(paid, day), days }, bonus: day > paid ? SKY_BONUS : 0 };
  }
  return { UNLOCKS, KEEP, SKY_BONUS, clean, opts, took, check, stats, record, dayOf, visit, gift, gifted, skySeed, sky };
});
