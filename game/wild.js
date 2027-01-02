// The cards: what a run is made of, without drawing or sound. A first pick comes after a few lanterns, then another every few.
// Also here: the burst of each firefly, and the lamps that change it.
// Until the first card a flight is exactly the one in core.js. Everything random in the cards comes from a second generator, seeded by the flight's own.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(require("./core.js")); else root.Wild = make(root.Core); })(typeof self !== "undefined" ? self : this, function (Core) {
  const { Game, W, EDGE, FAR, GRACE, STEP, SAFE, rng } = Core;
  const SEE = 440; // nothing breaks farther above the lantern than this: it would be off the screen
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Every power is plain or shiny, and every power has one partner. kind: move = how you fly, boom = how things break, luck = what you get away with. weight: how often it is offered.
  const POWERS = {
    rubber: { name: "Rubber", kind: "move", weight: 3, line: "Walls throw you back. The walls hate it.", shiny: "Three bounces. Each one goes bang." },
    turn: { name: "Second Thoughts", kind: "move", weight: 2, line: "Tap in the air to turn straight up.", shiny: "Turns you to the nearest lantern." },
    twin: { name: "Evil Twin", kind: "move", weight: 1.5, line: "A twin flies mirrored. One must land.", shiny: "The twin explodes. He had it coming." },
    head: { name: "Hard Head", kind: "move", weight: 3, line: "Fly through a lantern if one is behind.", shiny: "Straight through three. With bangs." },
    rocket: { name: "Rocket", kind: "move", weight: 1.5, line: "Break 60 things. Next tap is a rocket.", shiny: "Break 40 things. Bigger rocket." },
    domino: { name: "Domino", kind: "boom", weight: 3, line: "What breaks also breaks its neighbors.", shiny: "Bigger bangs. Sometimes the whole sky." },
    flop: { name: "Belly Flop", kind: "boom", weight: 3, line: "Hit a lantern dead center and it booms.", shiny: "Same belly. More of it." },
    glass: { name: "Splinters", kind: "boom", weight: 3, line: "Lanterns you leave spit glass upwards.", shiny: "Five splinters. Mind your eyes." },
    egg: { name: "Droppings", kind: "boom", weight: 3, line: "Tap in the air to drop a bomb. Oops.", shiny: "Bigger bombs. What did you eat?" },
    cut: { name: "Queue Jumper", kind: "boom", weight: 3, line: "Lanterns you skip explode. They sulk.", shiny: "They explode louder. Still sulking." },
    home: { name: "Homesick", kind: "luck", weight: 3, line: "Miss, fly home. Smash to do it again.", shiny: "Home again sooner. Soup is on." },
    dice: { name: "Dice", kind: "luck", weight: 3, line: "Each landing rolls. That many break.", shiny: "Two dice. Both are bad company." },
    loser: { name: "Sore Loser", kind: "luck", weight: 2, line: "Lose a power and everything breaks.", shiny: "Your next cards come sooner, too." },
    company: { name: "Bad Company", kind: "luck", weight: 2, line: "More trouble comes. It explodes nicely.", shiny: "Much more trouble. Much nicer bangs." },
  };
  // Two partners held together are a new trick. It works at once.
  const COMBOS = {
    pinball: { needs: ["rubber", "twin"], name: "Pinball", line: "You both bounce. Every bounce goes bang." },
    bowling: { needs: ["head", "cut"], name: "Bowling", line: "Nothing stops you now. Strike!" },
    stage: { needs: ["rocket", "domino"], name: "Second Stage", line: "A rocket leaves the next one half full." },
    mail: { needs: ["turn", "egg"], name: "Air Mail", line: "Bomb three stars and tap again." },
    firework: { needs: ["flop", "glass"], name: "Firework", line: "A bullseye throws glass all around." },
    table: { needs: ["loser", "dice"], name: "Table Flip", line: "Roll a one and everything breaks." },
    house: { needs: ["company", "home"], name: "Open House", line: "Fly home and everything breaks." },
  };
  const THREATS = {
    moth: { name: "Moths", line: "A moth! Fly off." },
    rock: { name: "Rocks", line: "A rock! Fly off it." },
    magpie: { name: "The magpie", line: "Magpie! Land on her." },
    moon: { name: "The moon", line: "Moon! Hit the middle." },
  };
  // Every firefly flies in its own way: one good habit and what it costs. None is better than another.
  const KITS = {
    lime: { lines: ["One free reroll in every run.", "That is it. Very normal."], reroll: 1 },
    peach: { lines: ["Lunch goes bang as she leaves it.", "Hungry: lanterns burn out sooner."], burn: 0.75, lunch: 95, open: true },
    ice: { lines: ["Chills: lanterns burn much longer.", "Cold feet: her rings are smaller."], burn: 1.6, reach: -3 },
    rose: { lines: ["Walls bounce her back, once a flight.", "Nervous: she circles faster."], bounce: 1, turn: 0.25, open: true },
    snow: { lines: ["A dotted line shows where she goes.", "Reads slowly: two cards, not three."], line: true, cards: 2, open: true },
    gold: { lines: ["Shiny cards turn up much more often.", "But they only come every 6 lanterns."], shiny: 0.55, every: 6 },
  };
  // Burst: a glow that fills with every catch and is let go by hand, when the player likes. Each firefly has its own.
  const BURSTS = {
    lime: { id: "bang", name: "Big Bang", line: "Big Bang: everything breaks." },
    peach: { id: "rush", name: "Lunch Rush", line: "Lunch Rush: through 3, with bangs." },
    ice: { id: "snap", name: "Cold Snap", line: "Cold Snap: nothing burns down." },
    rose: { id: "love", name: "Love Bomb", line: "Love Bomb: bouncy walls. Bang!" },
    snow: { id: "old", name: "Old Days", line: "Old Days: slow, dots, one free miss." },
    gold: { id: "rain", name: "Gold Rush", line: "Gold Rush: sparks and shiny cards." },
  };
  // One lamp is carried at a time. None is better than another. cost: how much more the glow must hold; power: how strong a burst is.
  const LAMPS = {
    plain: { name: "Plain Lamp", line: "Nothing special.", cost: 1, power: 1 },
    greedy: { name: "Greedy Lamp", line: "Sparks fill it. Catches: bullseyes.", cost: 1, power: 1 },
    hot: { name: "Hot Lamp", line: "Stronger burst. Fills slower.", cost: 1.5, power: 1.5 },
    quick: { name: "Quick Lamp", line: "Fills faster. Weaker burst.", cost: 0.67, power: 0.65 },
    echo: { name: "Echo Lamp", line: "Bursts twice. Fills much slower.", cost: 1.8, power: 1 },
  };
  // Rules a player can make harder before a run, each as often as liked.
  const HARD = {
    wick: { name: "Short Wick", line: "Lanterns burn out faster." },
    rings: { name: "Tiny Rings", line: "The rings catch less." },
    dizzy: { name: "Dizzy", line: "You circle faster." },
    busy: { name: "Busy Sky", line: "Trouble comes sooner and more often." },
  };
  const TUNE = {
    first: 5, every: 5, // the lantern of the first pick, and how many lanterns lie between two
    stars: 6, // glass stars between two lanterns
    crack: 4, // the first card comes with a crack, then every this many picks
    bare: 0.7, // a lantern without glass burns this much of its time
    need: [50, 60, 20], // things to break for a bonus pick: a + b k + c k², k = bonus picks had
    shiny: 0.15, again: 1.6, partner: 3, // chance of a shiny card; how much likelier a power you own and the partner of one are
    safe: 0.8, // seconds after a card in which nothing can hurt
    way: 0.15, long: 0.35, late: 0.12, slivers: 0.6, // see _look: a way off counts if it is open this long without a break; one this long need not end first; so much at the start is missed while landing; or this much in many short pieces
    arm: 14, sprung: 20, // the twin is caught from this much farther away, and whoever comes off a wall from this much
    shut: 0.4, lock: 0.25, apart: 5, // seconds a card shows its back, then its face without being taken; seconds of play before a bonus pick
    ease: { over: 40, reach: 7, turn: 0.35, burn: 1 }, spin: 0.3, faster: 4, far: 150, wear: 40, // the lanterns after the first card are a bit kinder; from the 40th on they turn faster (but never faster than a hand can follow) and from the 60th catch less; past far, walls wear out
    from: { moth: 14, rock: 22, magpie: 30, moon: 36 }, // the lantern from which each trouble can come
    gap: [11, 5], // seconds between two troubles, at first and far up
    moonGap: 19, moonTime: 12, moon: 30, moonGrow: 2, eye: 30, // each moon is harder than the last
    twist: { golden: 0.14, hands: 0.1, glass: 0.12 }, // chance of each at a pick, once it has been found
    rocket: [60, 40], reaches: [4, 6], rest: 6, // things a rocket costs, lanterns it climbs, seconds between two
    home: [20, 12], homeMore: 8, // things until Homesick works again, more after each time
    // Burst. The glow holds first, then step more after every burst, up to cap: a catch gives 1, a bullseye 2.
    glow: { first: 8, step: 2, cap: 16, echo: 3, half: 0.5, // an echo comes this long after, at this strength
      time: { snap: 6, love: 8, old: 8 }, slow: { snap: 0.5, old: 0.6 }, // seconds, and how fast one still circles
      reach: 520, rush: 3, lunch: 110, love: 150, walls: 9, sparks: 10, rain: 7, deal: 1.6 }, // Big Bang, Lunch Rush, Love Bomb, Gold Rush
    star: [46, 74], big: 34, egg: [140, 200], flop: [190, 250], cut: [165, 230], twin: 160, head: 150, wall: [0, 130], pinball: 170, company: [220, 290], // how far bangs reach
  };
  // Powers stack without end: past the two listed steps each one adds as much as the second did. Only bangs grow like that:
  // what keeps a firefly in the air (bounces, lanterns flown through, turns, a rocket's reach) stops at the second step.
  const grow = (a, n) => (n <= a.length ? a[n - 1] || 0 : a[a.length - 1] + (n - a.length) * (a[a.length - 1] - a[a.length - 2]));
  const fresh = () => ({ fill: 0, used: 0, kind: "", last: "", t: 0, long: 0, echo: 0, rush: false, forgive: 0, shine: 0, rain: [] });
  const pack = (o) => JSON.stringify(o, (k, v) => (v === Infinity ? "inf" : v)), unpack = (t) => JSON.parse(t, (k, v) => (v === "inf" ? Infinity : v));

  class Wild extends Game {
    // opts: what the player brings. fly: which firefly; locked: powers not found yet; reroll, toss, hold: how often each works in this run;
    // start: a power the first pick always has; twists: rare things that have been found; hard: rules made harder.
    constructor(seed = 1, kind = false, opts = {}) {
      super(seed, kind); this.opts = opts; this.kit = KITS[opts.fly] || KITS.lime; this.hard = opts.hard || {}; this.wild = null; this.choice = null;
      this.left = { reroll: (opts.reroll || 0) + (this.kit.reroll || 0), toss: opts.toss || 0, hold: opts.hold || 0 };
      this.burst = fresh(); this.redealt = false;
      for (const l of this.lanterns) this._fit(l);
      this.fly.radius = this.here.orbit; this.fly.spin = this.here.turn; this._place(true);
      if (this.kit.open || this.hardness) { this._open(); this.wild.due = this.kit.every || TUNE.first; }
    }
    get hardness() { return Object.values(this.hard || {}).reduce((a, b) => a + b, 0); }
    // What you hold of a power: 0, or its level. What the magpie has does not work.
    has(id) { const w = this.wild; return w && w.stolen !== id ? w.powers[id] || 0 : 0; }
    both(id) { const [a, b] = COMBOS[id].needs; return !!(this.has(a) && this.has(b)); }
    // The firefly's own habits and the harder rules change each lantern as it is hung.
    _fit(l) {
      const k = this.kit, n = (id) => this.hard[id] || 0;
      l.burn *= (k.burn || 1) * (0.35 + 0.65 / (1 + 0.15 * n("wick")));
      l.reach = (l.reach + (k.reach || 0)) * (0.6 + 0.4 / (1 + 0.12 * n("rings")));
      l.turn = (l.turn + (k.turn || 0)) * (1.6 - 0.6 / (1 + 0.12 * n("dizzy")));
    }

    _open() {
      // The sky of one day is the same for everybody, whenever the cards open: then no lantern may depend on that moment.
      const from = this.opts.day && !this.kit.open ? this.kit.every || TUNE.first : this.at;
      this.wild = { luck: rng(this.opts.day ? Math.imul(this.opts.day, 2246822519) >>> 0 : Math.floor(this.random() * 4294967296)), from, due: this.at, t: 0, powers: {}, combos: [], crack: null, stolen: null,
        broken: 0, chain: 0, best: 0, meter: 0, need: TUNE.need[0], bonus: 0, cards: 0, offers: 0, saved: 0, moonsBroken: 0, charge: {}, homes: 0, gift: false, pity: false, cardsAt: 0, safe: 0, way: 0, open: 0, slivers: 0, turned: 0, rocketAt: 0, banned: [], held: null, glassed: false,
        stars: [], blasts: [], splinters: [], hits: [], foes: [], twin: null, rocket: null, next: 3, met: {}, quiet: 0, moon: null, moons: 0, moonAt: 0 };
      for (const l of this.lanterns) if (l.i > from) this._glaze(l);
      this.events.push({ type: "wild" });
    }
    _hang() { super._hang(); if (!this.kit) return; const l = this.lanterns[this.lanterns.length - 1]; this._fit(l); if (this.wild && l.i > this.wild.from) this._glaze(l); }
    // Lanterns after the first card: a little kinder at first, then faster and faster, with glass stars below them.
    _glaze(l) {
      const w = this.wild, kind = this.hardness ? 0 : Math.max(0, 1 - (l.i - w.from) / TUNE.ease.over); // nobody who asked for it harder is helped
      l.reach += TUNE.ease.reach * kind; l.burn += TUNE.ease.burn * kind; l.turn += Math.min(TUNE.faster, TUNE.spin * Math.sqrt(Math.max(0, l.i - 40))) - TUNE.ease.turn * kind; l.reach -= Math.min(16, Math.max(0, l.i - 60) * 0.12);
      this._stars(l, TUNE.stars * (w.glassed ? 2 : 1));
    }
    _stars(l, n) { const w = this.wild, luck = this.opts.day ? rng((Math.imul(this.opts.day, 977) + Math.imul(l.i, 7919)) >>> 0) : w.luck; for (let k = 0; k < n; k++) w.stars.push({ x: 14 + luck() * (W - 28), y: l.y - luck() * 185, gone: false }); }
    // The rare one: the sky is glass from here on, and twice as full of things to break.
    _glass() { const w = this.wild; w.glassed = true; for (const l of this.lanterns) if (l.i > this.at) this._stars(l, TUNE.stars); this.events.push({ type: "glass" }); }

    // ---- cards
    _pool() { const w = this.wild, locked = this.opts.locked || []; return Object.keys(POWERS).filter((id) => !locked.includes(id) && !w.banned.includes(id) && w.stolen !== id); }
    _mate(id) { return Object.keys(COMBOS).find((c) => COMBOS[c].needs.includes(id)); }
    _other(id) { return COMBOS[this._mate(id)].needs.find((q) => q !== id); }
    _card(id, shiny = false, gold = false) {
      const w = this.wild, had = w.powers[id] || 0, level = had ? had + (gold ? 2 : 1) : gold || shiny ? 2 : 1;
      return { id, kind: POWERS[id].kind, level, gold, shiny: level > 1, again: had > 0, combo: !had && w.powers[this._other(id)] ? this._mate(id) : null };
    }
    // One card out of the pool that is not already on the table.
    _draw(cards) {
      const w = this.wild, weight = (id) => POWERS[id].weight * (w.powers[id] ? TUNE.again : w.powers[this._other(id)] ? TUNE.partner : 1);
      let left = this._pool().filter((id) => !cards.some((c) => c.id === id)); const any = left;
      if (cards.length === 2 && cards[0].kind === cards[1].kind) left = left.filter((id) => POWERS[id].kind !== cards[0].kind); // never three of a kind
      if (!w.cards && !cards.length) left = left.filter((id) => POWERS[id].kind === "move"); // the first choice always has a new way to fly
      if (!left.length) left = any;
      let sum = left.reduce((a, id) => a + weight(id), 0) * w.luck(), id = left[0]; for (const q of left) { id = q; if ((sum -= weight(q)) <= 0) break; }
      return this._card(id, w.luck() < (this.kit.shiny || TUNE.shiny));
    }
    _offer(gift = false, again = null) {
      const w = this.wild, r = w.luck, count = this.kit.cards || 3, pool = this._pool(), cards = [], twists = this.opts.twists || [];
      const sure = (id) => { if (id && pool.includes(id) && cards.length < count && !cards.some((c) => c.id === id)) cards.push(this._card(id)); };
      sure(w.held); if (!w.cards) sure(this.opts.start);
      if (w.cards && !w.combos.length) sure(pool.find((id) => !w.powers[id] && w.powers[this._other(id)])); // whoever has no pair yet is shown one
      while (cards.length < count && cards.length < pool.length) cards.push(this._draw(cards));
      if (gift) cards[0] = this._card(cards[0].id, true);
      const shine = again ? again.shine || 0 : this.burst.shine; if (!again) this.burst.shine = 0; // Gold Rush
      if (shine) cards.forEach((c, k) => { if (!c.shiny) cards[k] = this._card(c.id, true); });
      let take = again ? again.take : shine > 1 ? 2 : 1;
      if (!again) {
        w.offers++; w.meter = 0;
        if (w.offers > 1 && twists.includes("hands") && r() < TUNE.twist.hands) take = 2;
        if (twists.includes("glass") && !w.glassed && this.at >= 10 && r() < TUNE.twist.glass) this._glass();
      }
      if (twists.includes("golden") && r() < TUNE.twist.golden) { const k = Math.floor(r() * cards.length); cards[k] = this._card(cards[k].id, true, true); }
      for (let k = cards.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [cards[k], cards[j]] = [cards[j], cards[k]]; }
      for (const c of cards) c.held = w.held === c.id;
      take = Math.min(take, cards.length);
      this.choice = { cards, wait: again ? TUNE.lock : TUNE.shut + TUNE.lock, gift, take, shine }; const f = this.fly; f.px = f.x; f.py = f.y; for (const l of this.lanterns) l.px = l.x; // the picture stands still
      this.events.push({ type: "offer", cards, gift, take, again: !!again });
    }
    // Takes card n, but not in the first moments: such a tap was meant for flying. step() counts them.
    pick(n) {
      const w = this.wild, q = this.choice, card = q && q.cards[n]; if (!card || q.wait > 0 || this.over) return false;
      w.powers[card.id] = card.level; w.cards++; if (w.held === card.id) w.held = null;
      this.events.push({ type: "pick", id: card.id, shiny: card.shiny });
      for (const id in COMBOS) if (!w.combos.includes(id) && COMBOS[id].needs.every((k) => w.powers[k])) { w.combos.push(id); this.events.push({ type: "combo", id }); }
      if (card.id === "company") w.next = Math.min(w.next, 1); // it does not keep you waiting
      if (--q.take > 0) { q.cards.splice(n, 1); for (const c of q.cards) c.combo = this._card(c.id).combo; q.wait = TUNE.lock; this.events.push({ type: "offer", cards: q.cards, gift: q.gift, take: q.take, again: true }); return true; }
      this.choice = null; if (!w.crack && (w.cards === 1 || w.offers % TUNE.crack === 0)) this._crackOne(); w.safe = TUNE.safe; w.cardsAt = w.t + TUNE.apart; this._fresh(); this.early = this.quick = -1; this.fly.left = Math.max(this.fly.left, this.here.burn);
      return true;
    }
    // Three ways to push luck about, each only as often as the run allows.
    _may(how, n) { const q = this.choice; return !!q && q.wait <= 0 && !this.over && this.left[how] > 0 && (n === undefined || !!q.cards[n]); }
    reroll() { if (!this._may("reroll")) return false; this.left.reroll--; const q = this.choice; this._offer(q.gift, { take: q.take, shine: q.shine }); return true; }
    // Once in a run, when no reroll is left: other cards, for an ad the player chose.
    canRedeal() { return !!this.choice && !this.over && !this.redealt && this.left.reroll <= 0; }
    redeal() {
      const q = this.choice; if (!this.canRedeal() || q.wait > 0) return false; const w = this.wild, old = q.cards.map((c) => c.id), banned = w.banned.slice(), stay = [w.held, w.cards ? null : this.opts.start]; // a kept card stays, and so does the one every first choice is promised
      if (this._pool().filter((id) => !old.includes(id)).length >= (this.kit.cards || 3)) { w.banned.push(...old.filter((id) => !stay.includes(id))); } // none of the same again, if the deck has enough
      this.redealt = true; this._offer(q.gift, { take: q.take, shine: q.shine }); w.banned = banned; return true;
    }
    toss(n) {
      if (!this._may("toss", n)) return false; const w = this.wild, q = this.choice, gone = q.cards[n].id; if (this._pool().length <= q.cards.length) return false;
      this.left.toss--; w.banned.push(gone); if (w.held === gone) w.held = null; const rest = q.cards.filter((c, k) => k !== n); q.cards[n] = this._draw(rest); if (q.shine && !q.cards[n].shiny) q.cards[n] = this._card(q.cards[n].id, true); q.wait = TUNE.lock;
      this.events.push({ type: "offer", cards: q.cards, gift: q.gift, take: q.take, again: true }); return true;
    }
    hold(n) {
      if (!this._may("hold", n)) return false; const w = this.wild, q = this.choice; if (q.cards[n].held) return false;
      this.left.hold--; w.held = q.cards[n].id; for (const c of q.cards) c.held = c.id === w.held; q.wait = TUNE.lock;
      this.events.push({ type: "offer", cards: q.cards, gift: q.gift, take: q.take, again: true }); return true;
    }
    // A finger comes down while the cards already show their faces but cannot be taken yet: whoever is still tapping has not read them, so that wait starts again.
    hush() { const q = this.choice; if (q && q.wait > 0 && q.wait < TUNE.lock) q.wait = TUNE.lock; }
    // One power gets a crack. It breaks instead of the firefly, once.
    _crackOne() {
      const w = this.wild, mine = Object.keys(w.powers).filter((id) => id !== w.stolen); if (!mine.length) return;
      w.crack = mine[Math.floor(w.luck() * mine.length)]; this.events.push({ type: "crack", id: w.crack });
    }

    // ---- the run as words, to be kept on the phone and taken up again exactly where it was
    dump() {
      const { random, opts, kit, hard, events, wild, fly, ...rest } = this;
      // Things still to be broken, by their place in the run; one that has left its list is kept whole.
      const name = (o) => { const k = o.kind ? wild.foes.indexOf(o) : o.reach ? (this.lantern(o.i) === o ? o.i : -1) : wild.stars.indexOf(o); return k < 0 ? ["o", o] : [o.kind ? "f" : o.reach ? "l" : "s", k]; };
      return pack({ ...rest, opts, seed: random.state(), fly: { ...fly, skip: fly.skip && [...fly.skip] }, wild: wild && { ...wild, luck: wild.luck.state(), hits: wild.hits.map((h) => ({ at: h.at, o: name(h.o), soft: h.soft })) } });
    }
    static load(text) {
      const { opts, seed, fly, wild, ...rest } = unpack(text), g = new Wild(1, rest.kind, opts);
      Object.assign(g, rest); g.random.state(seed); g.events.length = 0;
      // A run kept before there were bursts has none: it starts with an empty glow. A damaged one does too.
      const b = { ...fresh(), ...rest.burst }; g.burst = [b.fill, b.used, b.t, b.long, b.echo, b.forgive, b.shine].every(Number.isFinite) && Array.isArray(b.rain) ? { ...b, rain: b.rain.filter((q) => q && [q.x, q.y, q.ty, q.age].every(Number.isFinite)) } : fresh();
      g.fly = { ...fly, skip: fly.skip ? new Set(fly.skip) : undefined };
      g.wild = null; if (wild) { const luck = rng(0); luck.state(wild.luck); g.wild = { ...wild, luck, hits: [] };
        for (const { at, o: [kind, n], soft } of wild.hits) { g.wild.hits.push({ o: kind === "f" ? g.wild.foes[n] : kind === "l" ? g.lantern(n) : kind === "s" ? g.wild.stars[n] : n, at, soft }); } }
      if (g.choice) g.choice.wait = TUNE.lock;
      if (!g._whole()) throw new Error("not a run");
      return g;
    }
    // Is everything there, and only cards and guests that exist? A damaged run, or one from a version with other cards, is not flown on.
    _whole() {
      const w = this.wild, f = this.fly, q = this.choice, power = (id) => Object.prototype.hasOwnProperty.call(POWERS, id), none = (id) => !id || power(id);
      return !!this.here && [this.score, this.sparks, f.x, f.y, f.angle, f.radius].every(Number.isFinite) && (f.mode === "orbit" || f.mode === "air")
        && (!w || (Object.entries(w.powers).every(([id, n]) => power(id) && n >= 1) && w.combos.every((c) => COMBOS[c]) && [w.stolen, w.crack, w.held].every(none) && w.foes.every((m) => THREATS[m.kind])))
        && (!q || (!!w && q.cards.length > 0 && q.cards.every((c) => power(c.id))));
    }

    // ---- breaking things
    _smash(what, x, y, i) {
      const w = this.wild; w.broken++; w.chain++; w.meter++; w.best = Math.max(w.best, w.chain);
      for (const id of ["rocket", "home"]) if (this.has(id)) this._charge(id, 1);
      this.events.push({ type: "smash", what, x, y, i, n: w.chain });
      const d = this.has("domino"); if (d && what !== "wall") this._blast(x, y, grow(TUNE.star, d) + (what === "star" ? 0 : TUNE.big), "domino");
      if (w.moon && --w.moon.left <= 0) this._moonBreaks();
    }
    _charge(id, n) {
      const w = this.wild, was = this.ready(id); w.charge[id] = (w.charge[id] || 0) + n;
      if (!was && this.ready(id)) this.events.push({ type: "ready", id });
    }
    price(id) { const w = this.wild, n = Math.min(2, Math.max(1, this.has(id))); return id === "rocket" ? TUNE.rocket[n - 1] : w.homes ? (TUNE.home[n - 1] + TUNE.homeMore * (w.homes - 1)) * (1 + this.wear) : 0; }
    // Is the rocket full, does Homesick work again?
    ready(id) { const w = this.wild; return !!(w && this.has(id)) && (w.charge[id] || 0) >= this.price(id) && !(id === "rocket" && w.t < w.rocketAt); }
    // A bang goes off a moment later, so that one can watch a chain.
    _blast(x, y, r, why, wait = 0.08) { this.wild.blasts.push({ x, y, r, why, at: this.time + wait }); }
    _all(why) { this._blast(this.here.x, this.here.y + 150, 460, why); }
    _bang(b) {
      const w = this.wild, top = this.here.y + SEE; this.events.push({ type: "blast", x: b.x, y: b.y, r: b.r, why: b.why });
      for (const l of this.lanterns) if (l.i > this.at && l.y < top && Math.hypot(l.x - b.x, l.y - b.y) < b.r + 20) this._crackLantern(l);
      for (const s of w.stars) if (!s.gone && s.y < top && Math.hypot(s.x - b.x, s.y - b.y) < b.r) this._breakStar(s);
      for (const m of w.foes.slice()) if (Math.hypot(m.x - b.x, m.y - b.y) < b.r + 14) this._kill(m);
    }
    // First the glass, then the bare frame. A bare lantern still catches, but burns out sooner. through: nothing is left of it.
    _crackLantern(l, through = false) {
      if (l.dead) return; const w = this.wild, rock = w.foes.find((m) => m.kind === "rock" && m.i === l.i); if (rock) this._kill(rock);
      if (!l.bare) { l.bare = true; l.burn *= TUNE.bare; if (through) l.dead = true; this._smash("glass", l.x, l.y, l.i); }
      else if (through) { l.dead = true; this._smash("frame", l.x, l.y, l.i); }
    }
    _breakStar(s) { if (!s.gone) { s.gone = true; this._smash("star", s.x, s.y); } }
    _brush(x, y, r) { for (const s of this.wild.stars) if (!s.gone && Math.hypot(s.x - x, s.y - y) < r) this._breakStar(s); for (const m of this.wild.foes.slice()) if (m.kind !== "rock" && Math.hypot(m.x - x, m.y - y) < r + 14) this._kill(m); }
    _kill(m) {
      const w = this.wild, k = w.foes.indexOf(m); if (k < 0) return; w.foes.splice(k, 1);
      if (m.kind === "magpie" && m.id) { w.stolen = null; this.events.push({ type: "stolenback", id: m.id, x: m.x, y: m.y }); }
      if (this.both("house")) this._charge("home", this.price("home")); // every broken guest lets you miss again
      this._smash(m.kind, m.x, m.y); const c = this.has("company"); if (c) this._blast(m.x, m.y, grow(TUNE.company, c), "company");
    }
    _splinters(l, n, from, gap, life) { for (let k = 0; k < n; k++) { const a = from + k * gap; this.wild.splinters.push({ x: l.x, y: l.y, vx: Math.cos(a) * 750, vy: Math.sin(a) * 750, life }); } }

    // ---- the burst. The glow fills by flying and is let go by hand. It does not fill while a burst runs, so none can feed the next.
    get lamp() { return LAMPS[this.opts.lamp] || LAMPS.plain; }
    glowNeed() { const g = TUNE.glow; return Math.round(Math.min(g.cap, g.first + g.step * this.burst.used) * this.lamp.cost); }
    glowShare() { return Math.min(1, this.burst.fill / this.glowNeed()); }
    bursting() { const b = this.burst; return b.t > 0 || b.echo > 0 || b.rush || b.rain.length > 0 || b.forgive > 0; } // a miss that is still to be forgiven counts too
    canBurst() { return !this.over && !this.choice && !this.bursting() && !this.wild?.rocket && this.glowShare() >= 1; }
    // How fast one circles, as a share: Cold Snap and Old Days slow it down.
    get slowed() { const b = this.burst; return (b && b.t > 0 && TUNE.glow.slow[b.kind]) || 1; }
    _feed(n) { if (n > 0 && !this.bursting()) this.burst.fill = Math.min(this.glowNeed(), this.burst.fill + n); }
    fireBurst() {
      if (!this.canBurst()) return false; const b = this.burst, f = this.fly, kind = (BURSTS[this.opts.fly] || BURSTS.lime).id;
      if (!this.wild) { // before the first card: the sky is hung now, and the first pick stays where it was
        this._open(); this.wild.due = Math.max(this.at + 1, this.kit.every || TUNE.first);
        if (f.mode === "air") Object.assign(f, { skip: new Set(), arm: 0, since: 0, bounces: this.bounces, pierce: 0 });
      }
      b.used++; b.fill = 0; b.last = kind; this._fire(kind, this.lamp.power, false);
      if (this.opts.lamp === "echo") b.echo = TUNE.glow.echo;
      return true;
    }
    _fire(kind, k, echo) {
      const w = this.wild, b = this.burst, f = this.fly, g = TUNE.glow;
      this.events.push({ type: "burst", id: kind, power: k, echo, x: f.x, y: f.y });
      if (kind === "bang") this._bigBang(k);
      if (kind === "rush") this._rush(Math.max(1, Math.round(g.rush * k) - this.wear));
      if (g.time[kind]) { b.kind = kind; b.t = b.long = g.time[kind] * k; }
      if (kind === "love" && f.mode === "air" && !w.rocket) { f.bounces = this.bounces; this._redoom(); }
      if (kind === "old" && !this.wear) b.forgive = 1; // very high up the old days are no help
      if (kind === "rain") this._rain(Math.round(g.sparks * k));
      if (kind === "rain" && !echo) { w.gift = true; w.cardsAt = w.t + g.deal; w.due = this.at + this.every; b.shine = k > 1 ? 2 : k < 1 ? 0 : 1; } // the next cards come at once, ahead of their time, not on top
    }
    // Everything on the screen that can break, breaks, the nearest first. Lanterns lose their glass but burn as long as before.
    _bigBang(k) {
      const w = this.wild, l = this.here, x = l.x, y = l.y + 150, r = TUNE.glow.reach * k, top = l.y + SEE * Math.max(1, k);
      const far = (o) => Math.hypot(o.x - x, o.y - y), near = (o) => o.y < top && far(o) < r;
      if (k > 1) for (let n = 0; n < 16; n++) w.stars.push({ x: 14 + w.luck() * (W - 28), y: l.y + 30 + w.luck() * (SEE - 40), gone: false }); // hot: more to break
      for (const o of [...w.stars.filter((s) => !s.gone && near(s)), ...this.lanterns.filter((q) => q.i > this.at && !q.bare && near(q)), ...w.foes.filter(near)]) w.hits.push({ o, at: this.time + 0.05 + far(o) / 1400, soft: true });
      this.events.push({ type: "blast", x, y, r: Math.min(r, 430), why: "burst" });
    }
    // Straight through the next n lanterns, each with a bang, onto the one after.
    _rush(n) {
      const w = this.wild, f = this.fly, to = this.at + n + 1, leaving = f.mode === "orbit" && !f.home, v = this.here.speed, a = this.aim();
      while (this.lanterns[this.lanterns.length - 1].i < to + 1) this._hang();
      w.rocket = { from: this.at, i: this.at + 1, to, rush: true }; this.burst.rush = true; w.twin = null; w.chain = 0; w.turned = 0; this.quick = -1;
      if (f.mode !== "air") Object.assign(f, { mode: "air", vx: a.x * v, vy: a.y * v, px: f.x, py: f.y });
      Object.assign(f, { home: false, air: 0, since: 0, doom: null, skip: new Set(), arm: 0, pierce: 0, bounces: this.bounces });
      if (leaving) this._leave();
    }
    // Sparks fall from above: most onto the ring one circles, the rest along the way up.
    _rain(n) {
      const w = this.wild, l = this.here, next = this.lantern(this.at + 1) || l;
      for (let i = 0; i < n; i++) {
        const way = i % 5 > 2, a = i * 2.4 + w.luck(), u = 0.25 + 0.5 * w.luck();
        const x = way ? l.x + (next.x - l.x) * u + (w.luck() - 0.5) * 40 : l.x + Math.cos(a) * l.orbit, ty = way ? l.y + (next.y - l.y) * u : l.y + Math.sin(a) * l.orbit;
        this.burst.rain.push({ x: clamp(x, 14, W - 14), y: ty + 190 + i * 26, ty, age: 0 });
      }
    }
    // After something changed in mid-air: will this flight still miss?
    _redoom() {
      const f = this.fly, p = this._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip, (f.air - f.since) * this.here.speed, f.arm);
      f.doom = p.lands || this.canTurn() ? null : { ...p, when: f.air + p.when, end: f.air + clamp(p.when + 0.2, 0.45, 1), told: false };
    }
    _glowStep(dt) {
      const b = this.burst, f = this.fly;
      if (b.t > 0 && (b.t = Math.max(0, b.t - dt)) === 0) this.events.push({ type: "burstend", id: b.kind });
      if (b.echo > 0 && !b.t && (b.echo -= dt) <= 0) { // the echo waits for a burst that lasts to be over first
        if (this.wild.rocket || f.home) b.echo = dt; else { b.echo = 0; this._fire(b.last, this.lamp.power * TUNE.glow.half, true); }
      }
      if (!b.rain.length) return;
      for (const q of b.rain) {
        q.age += dt; q.y = Math.max(q.ty, q.y - 300 * dt);
        if (q.y - q.ty < 30 && Math.hypot(q.x - f.x, q.y - f.y) < 28) { q.age = Infinity; this.sparks++; this.events.push({ type: "spark", x: q.x, y: q.y }); }
      }
      b.rain = b.rain.filter((q) => q.age < TUNE.glow.rain && q.ty > this.here.y - 130);
    }

    // ---- losing things
    _lose(id, by) {
      const w = this.wild, sore = id === "loser" ? w.powers.loser : this.has("loser"); if (!w.powers[id]) return;
      if (w.crack === id) w.crack = null; if (w.stolen === id) w.stolen = null;
      if (w.powers[id] > 1) w.powers[id]--; else delete w.powers[id];
      w.combos = w.combos.filter((c) => COMBOS[c].needs.every((q) => w.powers[q])); this.events.push({ type: "lose", id, by, left: w.powers[id] || 0 });
      if (sore) { this._all("loser"); w.meter += 15 * (sore - 1); }
    }
    // The cracked power breaks instead of the firefly. Without a crack nothing helps.
    _saved(why) {
      const w = this.wild, id = w.crack; if (!id) return false;
      w.saved++; this.events.push({ type: "saved", why, id, x: this.fly.x, y: this.fly.y }); this._lose(id, "crack"); w.crack = null; w.safe = 1; this._blast(this.fly.x, this.fly.y, 120, "crack");
      if (!w.pity && w.cards < 4) { w.pity = true; w.cardsAt = 0; w.gift = true; } // the first accident is followed by new cards at once
      return true;
    }
    _end(why) {
      const w = this.wild, f = this.fly, air = f.mode === "air"; if (!w) return super._end(why);
      if (air && this.ready("home")) { w.charge.home = 0; w.homes++; this.events.push({ type: "homesick", x: f.x, y: f.y }); const n = this.has("home"); if (n > 1) this._blast(f.x, f.y, 100 + 40 * n, "home"); if (this.both("house")) { this.events.push({ type: "house", x: f.x, y: f.y }); this._all("house"); } return this._goBack(); }
      // Low down, the three forgiven misses come first: they cost no power.
      if (this.saves > 0 && this.climbed < SAFE) { w.twin = w.rocket = null; w.turned = 0; w.safe = 1; this._fresh(); super._end(why); if (why === "out") { this.fly.left = Math.max(2.5, this.here.burn); for (const m of w.foes.slice()) if (m.sits) this._kill(m); } return; }
      if (air && this.burst.forgive) { this.burst.forgive = 0; this.events.push({ type: "forgiven", x: f.x, y: f.y }); return this._goBack(); } // Old Days
      if (!this._saved(why)) { const ate = why === "out" && w.foes.some((m) => m.sits); super._end(why); if (ate) this.events[this.events.length - 1].by = "moth"; return; }
      if (air) return this._goBack();
      this.here.lit = true; this.here.dead = false; f.left = Math.max(2.5, this.here.burn); this._fresh();
      for (const m of w.foes.slice()) if (m.sits) this._kill(m);
    }
    _goBack() { const w = this.wild; w.twin = null; w.turned = 0; w.safe = 1; this._fresh(); this._back(); this.fly.left = Math.max(2.5, this.here.burn); }

    // Was there a way off that a hand could take? No light goes out and no rock falls before. Slivers do not count, unless there were many.
    _fresh(late = 0) { Object.assign(this.wild, { way: 0, open: -late, slivers: 0 }); }
    _look(dt) {
      const w = this.wild; if (this.wouldCatch()) { w.open += dt; w.slivers += dt; } else { if (w.open >= TUNE.way) w.way = w.open; w.open = 0; }
      if (w.open >= TUNE.long || w.slivers >= TUNE.slivers) w.way = Math.max(w.open, TUNE.way);
    }

    // ---- flying. The same rules in thought and in truth.
    // Follows somebody until a lantern catches him or he is lost. skip: lanterns he is already through. arm: longer arms.
    _trace(x, y, vx, vy, bounces, skip = null, far = 0, arm = 0) {
      const up = this.lanterns.filter((l) => l.i > this.at && !l.dead && !(skip && skip.has(l.i))), v = Math.hypot(vx, vy), low = this.here.y - 230, most = FAR + (this.bounces ? 300 : 0); let near = Infinity, when = 0, which = null;
      for (let k = 1; ; k++) {
        const t = k * STEP; x += vx * STEP; y += vy * STEP;
        if (bounces > 0 && ((x < 4 && vx < 0) || (x > W - 4 && vx > 0))) { vx = -vx; bounces--; arm = TUNE.sprung; }
        for (const l of up) { const d = Math.hypot(this._swing(l, this.time + t) - x, l.y - y) - l.reach - GRACE - arm; if (d < 0) return { lands: true, t, which: l.i }; if (d < near) { near = d; when = t; which = l.i; } }
        const why = x < -EDGE || x > W + EDGE ? "side" : far + v * t > most || y < low ? "lost" : null;
        if (why) return { lands: false, near, when, which, why };
      }
    }
    // Lanterns from one pick to the next; high up they lie further apart.
    get every() { return (this.kit.every || TUNE.every) + Math.floor(Math.max(0, this.at - 30) / 12); }
    get bounces() { if (this.burst?.t > 0 && this.burst.kind === "love") return Math.max(0, TUNE.glow.walls - this.wear); const own = this.kit.bounce || 0, n = this.has("rubber"), more = [0, 1, 3][Math.min(2, n)]; return Math.max(0, (this.both("pinball") ? Math.max(6, own + more + 3) : own + more) - this.wear); }
    // Very high up, walls and lanterns grow hard: each step takes away a bounce and a lantern flown through. So no build lasts for ever.
    get wear() { return Math.max(0, Math.floor((this.at - TUNE.far) / TUNE.wear) + 1); }
    _ahead() {
      if (!this.wild) return super._ahead();
      if (this.ready("rocket")) return { lands: true, rocket: true, t: 0.8, which: this.at + Math.max(1, TUNE.reaches[Math.min(2, this.has("rocket")) - 1] - this.wear) };
      const f = this.fly, a = this.aim(), v = this.here.speed, p = this._trace(f.x, f.y, a.x * v, a.y * v, this.bounces);
      if (!p.lands && this.has("twin")) { const q = this._trace(f.x, f.y, -a.x * v, a.y * v, this.bounces, null, 0, TUNE.arm); if (q.lands) return { ...q, twin: true }; }
      return p;
    }
    // Does a tap land that comes a little too soon or too late as well? Then it is worth showing.
    sure(slack = 0.05) {
      if (!this.wouldCatch()) return false; const f = this.fly, l = this.here, { angle, x, y } = f, { time } = this; let all = true;
      for (const t of [-slack, slack]) { f.angle = angle + f.dir * l.turn * t; f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius; this.time = time + t; all = all && this.wouldCatch(); }
      Object.assign(f, { angle, x, y }); this.time = time; return all;
    }
    // What a tap would do now: lands, which lantern, t seconds from now, by twin or by rocket.
    plan() { return this._ahead(); }
    // Does a tap in the air do something?
    canTurn() { const w = this.wild; return !!w && this.fly.mode === "air" && !w.rocket && !w.turned && !!(this.has("turn") || this.has("egg")); }
    turnPlan() { const f = this.fly, v = this.here.speed, d = this._turnTo(); return this._trace(f.x, f.y, d.x * v, d.y * v, f.bounces, f.skip, 0, f.arm); }
    _turnTo() {
      const f = this.fly; let best = null, low = Infinity;
      if (this.has("turn") > 1) for (const l of this.lanterns) if (l.i > this.at && !l.dead && !f.skip.has(l.i) && l.y > f.y - 60) { const d = Math.hypot(l.x - f.x, l.y - f.y); if (d < low) { low = d; best = l; } }
      if (!best) return { x: 0, y: 1 };
      const x = this._swing(best, this.time + low / this.here.speed) - f.x, y = best.y - f.y, d = Math.hypot(x, y); return { x: x / d, y: y / d };
    }

    tap() {
      const w = this.wild, f = this.fly; if (!w) return super.tap(); if (this.over || this.choice) return false;
      if (f.mode === "air") { this.early = this.time; if (!this.canTurn() || !this._airTap()) return false; this.early = -1; return true; } // used up, so it does not jump again on landing
      if (f.home) return false;
      const p = this._ahead(), a = this.aim(), v = this.here.speed;
      this.quick = -1; w.chain = 0; w.turned = 0; w.twin = null;
      Object.assign(f, { mode: "air", vx: a.x * v, vy: a.y * v, air: 0, since: 0, doom: null, skip: new Set(), arm: 0, bounces: this.bounces, pierce: Math.max(0, (this.both("bowling") ? 9 : [0, 1, 3][Math.min(2, this.has("head"))]) - this.wear) });
      if (p.rocket) return this._launch(p.which);
      if (!p.lands && !this.canTurn()) f.doom = { ...p, end: clamp(p.when + 0.2, 0.45, 1), told: false };
      if (this.has("twin")) w.twin = { x: f.x, y: f.y, px: f.x, py: f.y, vx: -f.vx, vy: f.vy, bounces: f.bounces, arm: TUNE.arm, counts: !!p.twin };
      this.events.push({ type: "go" }); this._leave(); return true;
    }
    _airTap() {
      const w = this.wild, f = this.fly, now = this._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip, 0, f.arm); if (now.lands && now.t < 0.1) return false; // that tap was meant for the next lantern
      const e = this.has("egg"), n = this.has("turn"); w.turned++;
      if (e) {
        const r = grow(TUNE.egg, e); this.events.push({ type: "bomb", x: f.x, y: f.y });
        if (this.both("mail") && w.stars.filter((s) => !s.gone && Math.hypot(s.x - f.x, s.y - f.y) < r).length >= 3) { w.turned--; this.events.push({ type: "mail", x: f.x, y: f.y }); }
        this._blast(f.x, f.y, r, "egg", 0);
      }
      if (n) {
        if (n > 2) this._blast(f.x, f.y, 70 + 40 * (n - 2), "turn");
        const d = this._turnTo(), v = this.here.speed; Object.assign(f, { vx: d.x * v, vy: d.y * v, since: f.air, doom: null }); this.events.push({ type: "turn", x: f.x, y: f.y });
        const p = this._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip, 0, f.arm); if (w.twin) w.twin.counts = !p.lands;
        if (!p.lands && !this.canTurn()) f.doom = { ...p, when: f.air + p.when, end: f.air + clamp(p.when + 0.2, 0.45, 1), told: false };
      }
      return true;
    }
    _leave() {
      const w = this.wild, l = this.here, n = this.has("glass"); for (const m of w.foes.slice()) if (m.sits) this._kill(m); // the moth goes with the lantern
      this._crackLantern(l, l.bare); if (this.kit.lunch) this._blast(l.x, l.y, this.kit.lunch, "lunch", 0);
      if (n) { const k = Math.min(13, 1 + 2 * n); this._splinters(l, k, Math.PI / 2 - (k - 1) * 0.16, 0.32, 0.65 + 0.1 * Math.max(0, n - 2)); this.events.push({ type: "splinters", x: l.x, y: l.y, n: k, round: false }); }
    }
    // The rocket goes through every lantern up to number to, and always lands there.
    _launch(to) {
      const w = this.wild, n = this.has("rocket"); while (this.lanterns[this.lanterns.length - 1].i < to + 1) this._hang();
      w.rocket = { from: this.at, i: this.at + 1, to }; w.charge.rocket = this.both("stage") ? this.price("rocket") / 2 : 0; w.rocketAt = w.t + TUNE.rest;
      this.events.push({ type: "rocket", from: this.at, to, stage: this.both("stage") }); this._leave(); return true;
    }

    step() {
      const w = this.wild, f = this.fly, dt = STEP, had = this.sparks, greedy = this.opts.lamp === "greedy";
      if (!w) { super.step(); if (greedy) this._feed(this.sparks - had); return; } if (this.over) return;
      if (this.choice) { this.choice.wait = Math.max(0, this.choice.wait - dt); return; }
      const busy = this.bursting(); w.t += dt; w.safe -= dt; this._glowStep(dt);
      if (f.mode === "air") {
        this.time += dt; f.px = f.x; f.py = f.y; f.air += dt; for (const l of this.lanterns) { l.px = l.x; l.x = this._swing(l, this.time); }
        if (w.rocket) this._rocketStep(); else this._airStep();
      } else {
        w.tick = (w.tick || 0) + 1; if (w.way < TUNE.way && !f.home && w.tick % 3 === 0) this._look(3 * dt);
        if (w.way < TUNE.way) f.left = Math.max(f.left, 2.5 * dt); // the last glow holds until there was a way off
        const l = this.here, turn = l.turn, slow = this.slowed;
        if (slow < 1) { l.turn = turn * slow; if (this.burst.kind === "snap") f.left += dt; } // Cold Snap: nothing burns down
        super.step(); l.turn = turn;
      }
      if (greedy && !busy) this._feed(this.sparks - had);
      if (this.over || this.choice) return; this._world(); if (this.over) return;
      if (f.mode !== "orbit" || f.home) return;
      const due = this.at >= w.due, more = (w.gift || w.meter >= w.need) && w.t >= w.cardsAt; if (!due && !more) return; // a pick every few lanterns, and one more for breaking a lot
      w.due = due ? this.at + this.every : Math.max(w.due, this.at + 3);
      if (!due && !w.gift) { const k = ++w.bonus; w.need = TUNE.need[0] + TUNE.need[1] * k + TUNE.need[2] * k * k; }
      const g = w.gift; w.gift = false; this._offer(g);
    }
    _rocketStep() {
      const w = this.wild, f = this.fly, last = w.rocket.i === w.rocket.to, l = this.lantern(w.rocket.i), v = 1000 * STEP;
      const x = l.x + (last ? (f.x < l.x ? -1 : 1) * l.orbit : 0) - f.x, y = l.y - f.y, d = Math.hypot(x, y) || 1;
      f.vx = x / d * 1000; f.vy = y / d * 1000; f.x += x / d * Math.min(v, d); f.y += y / d * Math.min(v, d); this._brush(f.x, f.y, 60 + 40 * Math.max(0, this.has("rocket") - 2)); this._sparks();
      if (last && (d <= v || Math.hypot(l.x - f.x, l.y - f.y) < l.reach + GRACE)) { f.vx *= l.speed / 1000; f.vy *= l.speed / 1000; w.rocket = null; return this._catch(l); } // far up a ring can be smaller than the circle it is flown to: arriving counts
      if (!last && d <= v) { this._crackLantern(l, true); this._passed(l); if (w.rocket.rush) this._blast(l.x, l.y, TUNE.glow.lunch, "rush", 0); w.rocket.i++; }
    }
    _passed(l) { const c = this.has("cut"); if (c && !l.sulks) { l.sulks = true; this._blast(l.x, l.y, grow(TUNE.cut, c), "cut"); } }
    _sparks() { const f = this.fly; for (const b of this.bits) if (!b.taken && Math.hypot(b.x - f.x, b.y - f.y) < 24) { b.taken = true; this.sparks++; this.events.push({ type: "spark", x: b.x, y: b.y }); } }
    _wall(b, who) {
      if (!(b.bounces > 0 && ((b.x < 4 && b.vx < 0) || (b.x > W - 4 && b.vx > 0)))) return;
      b.vx = -b.vx; b.bounces--; b.arm = TUNE.sprung; this.events.push({ type: "bounce", x: b.x, y: b.y, who }); this._smash("wall", b.x, b.y);
      const n = this.has("rubber"), r = this.both("pinball") ? TUNE.pinball + 30 * n : n > 1 && grow(TUNE.wall, n); if (r) this._blast(b.x, b.y, r, "rubber");
      const u = this.burst; if (u.t > 0 && u.kind === "love") this._blast(b.x, b.y, TUNE.glow.love * Math.sqrt(u.long / TUNE.glow.time.love), "love");
    }
    _airStep() {
      const w = this.wild, f = this.fly, dt = STEP, t = w.twin, low = this.here.y - 230;
      f.x += f.vx * dt; f.y += f.vy * dt; this._wall(f, "you"); this._brush(f.x, f.y, 20); this._sparks();
      if (t) {
        t.px = t.x; t.py = t.y; t.x += t.vx * dt; t.y += t.vy * dt; this._wall(t, "twin"); this._brush(t.x, t.y, 20);
        const l = this.lanterns.find((q) => q.i > this.at && !q.dead && Math.hypot(q.x - t.x, q.y - t.y) < q.reach + GRACE + t.arm);
        if (l && t.counts) { this.events.push({ type: "swap", x: f.x, y: f.y, tx: t.x, ty: t.y }); Object.assign(f, { x: t.x, y: t.y, px: t.px, py: t.py, vx: t.vx, vy: t.vy }); return this._catch(l); }
        if (l) { this.events.push({ type: "twin", x: t.x, y: t.y, i: l.i }); this._crackLantern(l); const n = this.has("twin"); if (n > 1) this._blast(t.x, t.y, TUNE.twin + 40 * (n - 2), "twin"); w.twin = null; }
        else if (t.x < -EDGE || t.x > W + EDGE || t.y < low || f.air > 2.4) w.twin = null;
      }
      const l = this.lanterns.find((q) => q.i > this.at && !q.dead && !f.skip.has(q.i) && Math.hypot(q.x - f.x, q.y - f.y) < q.reach + GRACE + f.arm); if (l) return this._touch(l);
      const d = f.doom, side = f.x < -EDGE || f.x > W + EDGE;
      if (d && !d.told && f.air >= d.when) { d.told = true; if (d.near <= 20) this.events.push({ type: "near", i: d.which }); }
      if (w.twin && w.twin.counts) return; // the twin will land
      if (this.kind && this.at < 3 && d && (side || f.air >= d.end)) return this._goBack();
      if (side) this._end("side");
      else if (d && f.air >= d.end) this._end(d.why);
      else if ((f.air - f.since) * this.here.speed > FAR + (this.bounces ? 300 : 0) || f.y < low) this._end("lost");
    }
    // Hard Head goes through, but only if the same line reaches another lantern.
    _touch(l) {
      const f = this.fly, n = this.has("head");
      if (f.pierce > 0) {
        const skip = new Set(f.skip).add(l.i);
        if (this._trace(f.x, f.y, f.vx, f.vy, f.bounces, skip, (f.air - f.since) * this.here.speed, f.arm).lands) { f.skip = skip; f.pierce--; this.events.push({ type: "crash", x: l.x, y: l.y, i: l.i, strike: this.both("bowling") }); this._crackLantern(l); if (n > 1) this._blast(l.x, l.y, TUNE.head + 30 * (n - 2), "head"); this._passed(l); return; }
      }
      this._catch(l);
    }
    _catch(l) {
      const w = this.wild, from = this.at, passed = this.lanterns.filter((q) => q.i > from && q.i < l.i), busy = this.bursting(); super._catch(l);
      const e = this.events[this.events.length - 1];
      this.burst.rush = false; if (!busy) this._feed(e.isBullseye ? 2 : this.opts.lamp === "greedy" ? 0 : 1); // the glow
      if (!w) { if (this.at >= (this.kit.every || TUNE.first)) this._open(); return; }
      w.twin = null; this._fresh(TUNE.late); w.turned = 0; if (w.moon && e.isBullseye && (w.moon.left -= TUNE.eye) <= 0) this._moonBreaks(); // dead center cracks a big piece off: the whole of the first moon
      for (const q of passed) { this._crackLantern(q, true); this._passed(q); }
      const bird = w.foes.find((m) => m.kind === "magpie" && m.id && m.i <= l.i); if (bird && (bird.i === l.i)) this._kill(bird); // she sits here
      if (e.isBullseye && this.has("flop")) this._blast(l.x, l.y, grow(TUNE.flop, this.has("flop")), "flop", 0);
      if (e.isBullseye && this.both("firework")) { this._splinters(l, 10, 0, TAU / 10, 0.55); this.events.push({ type: "splinters", x: l.x, y: l.y, n: 10, round: true }); }
      if (this.has("dice")) this._roll(l);
    }
    // Rolls, and the nearest things break, one after the other. A six rolls again.
    _roll(l) {
      const w = this.wild, dice = []; for (let k = 0; k < this.has("dice"); k++) for (let q = 0; q < 3; q++) { const v = 1 + Math.floor(w.luck() * 6); dice.push(v); if (v < 6) break; }
      const top = l.y + SEE, far = (o) => Math.hypot(o.x - l.x, o.y - l.y), sum = dice.reduce((a, b) => a + b, 0), flips = this.both("table") && dice.includes(1);
      const all = [...w.stars.filter((s) => !s.gone && s.y < top), ...this.lanterns.filter((q) => q.i > this.at && !q.bare && q.y < top), ...w.foes.filter((m) => m.kind !== "rock")].sort((a, b) => far(a) - far(b));
      all.slice(0, sum).forEach((o, k) => w.hits.push({ o, at: this.time + 0.15 + k * 0.05 }));
      this.events.push({ type: "dice", x: l.x, y: l.y, dice, sum }); if (flips) { this.events.push({ type: "table", x: l.x, y: l.y }); this._all("table"); }
    }

    // ---- trouble. It comes late, comes alone the first time, and one good tap is the answer to each.
    _world() {
      const w = this.wild, f = this.fly, dt = STEP, here = this.here, angry = clamp((this.at - TUNE.from.moth) / 45, 0, 2);
      for (const s of w.splinters) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; this._brush(s.x, s.y, 16);
        const l = this.lanterns.find((q) => q.i > this.at && !q.bare && Math.hypot(q.x - s.x, q.y - s.y) < 30); if (l) { s.life = 0; this._crackLantern(l); }
      }
      w.splinters = w.splinters.filter((s) => s.life > 0);
      for (const h of w.hits.filter((q) => q.at <= this.time)) { if (h.o.kind) this._kill(h.o); else if (h.o.reach) { if (h.o.i > this.at) { const burn = h.o.burn; this._crackLantern(h.o); if (h.soft) h.o.burn = burn; } } else this._breakStar(h.o); } w.hits = w.hits.filter((q) => q.at > this.time);
      const due = w.blasts.filter((b) => b.at <= this.time); if (due.length) { w.blasts = w.blasts.filter((b) => b.at > this.time); for (const b of due) this._bang(b); }
      if (w.stars.length > 90) w.stars = w.stars.filter((s) => !s.gone && s.y > here.y - 230);
      this._moonStep();
      if ((this.at >= this._from("moth") || this.has("company")) && (w.next -= dt) <= 0) this._arrive(angry); // Bad Company does not wait
      for (const m of w.foes.slice()) if (w.foes.includes(m)) { this[`_${m.kind}Step`](m, angry); if (this.over) return; }
    }
    _from(kind) { return TUNE.from[kind] / (1 + 0.2 * (this.hard.busy || 0)); }
    _greet(kind, more) { const w = this.wild, first = !w.met[kind]; w.met[kind] = true; if (first) w.quiet = w.t + 4; this.events.push({ type: "threat", kind, first, ...more }); }
    // New trouble. Every kind comes alone the first time, so that one can read about it.
    _arrive(angry) {
      const w = this.wild, r = w.luck, here = this.here, c = this.has("company"), count = (k) => w.foes.filter((m) => m.kind === k).length, kinds = ["moth"];
      if (this.at >= this._from("rock") && (w.crack || this.at >= this._from("magpie"))) kinds.push("rock"); // early on only with a crack to save you
      if (this.at >= this._from("magpie") && !w.stolen && !count("magpie") && Object.keys(w.powers).some((id) => id !== w.crack)) kinds.push("magpie");
      const calm = !w.moon && w.t > w.quiet, fresh = calm ? kinds.find((k) => !w.met[k]) : null, known = kinds.filter((k) => w.met[k]), kind = fresh || known[Math.floor(r() * known.length)];
      w.next = TUNE.gap[0] * (TUNE.gap[1] / TUNE.gap[0]) ** (angry / 2) * (0.7 + 0.6 * r()) / [1, 3, 4][Math.min(c, 2)] / (1 + 0.15 * (this.hard.busy || 0));
      if (!kind || w.foes.length > 5) return;
      if (kind === "moth") { const m = { kind, x: r() < 0.5 ? -20 : W + 20, y: here.y + 260 + r() * 120, v: 120 + 90 * angry, sits: false }; w.foes.push(m); this._greet(kind, { x: m.x, y: m.y }); }
      if (kind === "magpie") { const m = { kind, x: r() < 0.5 ? -30 : W + 30, y: here.y + 330, wait: 2.2, id: null, i: 0 }; w.foes.push(m); this._greet(kind, { x: m.x, y: m.y }); }
      if (kind === "rock") for (let k = 0; k < (angry > 0.6 ? 2 : 1); k++) {
        const i = this.at + (k ? 3 : r() < 0.6 ? 1 : 2), l = this.lantern(i); if (count("rock") > 2 || w.foes.some((m) => m.kind === kind && m.i === i)) continue;
        const wait = Math.max(1.7, 2.5 - 0.5 * angry) + (k ? 0.9 : 0) + (i > this.at + 1 ? 0.5 : 0); w.foes.push({ kind, i, x: l.x, y: l.y, wait, long: wait }); this._greet(kind, { i, x: l.x, y: l.y });
      }
    }
    // Flies to your lantern and eats its light.
    _mothStep(m, angry) {
      const f = this.fly, l = this.here, d = Math.hypot(l.x - m.x, l.y - m.y); m.px = m.x; m.py = m.y; if (m.sits) { m.x = l.x; m.y = l.y; return; }
      if (d > 16) { m.x += (l.x - m.x) / d * m.v * STEP; m.y += (l.y - m.y) / d * m.v * STEP; return; }
      if (f.mode === "orbit" && !f.home) { m.sits = true; f.left = Math.min(f.left, 1.8 - 0.4 * angry); this._fresh(); this.events.push({ type: "moth", x: l.x, y: l.y }); }
    }
    // Falls on one marked lantern. In the air you are safe.
    _rockStep(m) {
      const w = this.wild, f = this.fly, l = this.lantern(m.i); if (!l || l.dead || m.i < this.at) { w.foes.splice(w.foes.indexOf(m), 1); return; }
      m.x = l.x; m.y = l.y; m.wait -= STEP; const on = this.at === m.i && f.mode === "orbit"; if (m.wait > 0) return;
      if (on && (w.way < TUNE.way || f.home)) { m.wait = STEP; return; }
      w.foes.splice(w.foes.indexOf(m), 1); const hit = on && w.safe <= 0; this.events.push({ type: "rock", i: m.i, x: l.x, y: l.y, hit });
      if (m.i > this.at) this._crackLantern(l); this._blast(l.x, l.y, 100, "rock", 0);
      if (hit) { f.left = Math.max(f.left, 1); this._end("rock"); }
    }
    // Takes a power, a shiny one first, never the cracked one, and sits with it two lanterns up. Land there and it is yours again.
    _magpieStep(m) {
      const w = this.wild, l = this.here; m.px = m.x; m.py = m.y; m.wait -= STEP;
      if (!m.id) {
        const k = 1 - Math.exp(-2.2 * STEP); m.x += (l.x - m.x) * k; m.y += (l.y + 70 - m.y) * k; if (m.wait > 0 || this.fly.mode === "air") return; // never in the middle of a flight that needs it
        const mine = Object.keys(w.powers).filter((id) => id !== w.crack).sort((a, b) => w.powers[b] - w.powers[a]); if (!mine.length || w.stolen) { w.foes.splice(w.foes.indexOf(m), 1); return; }
        m.id = w.stolen = mine[0]; m.i = this.at + 2; m.wait = 7; this.events.push({ type: "steal", id: m.id, i: m.i, x: m.x, y: m.y }); return;
      }
      const q = this.lantern(m.i); if (q && !q.dead) { const k = 1 - Math.exp(-6 * STEP); m.x += (q.x - m.x) * k; m.y += (q.y + 20 - m.y) * k; }
      if (m.wait <= 0 || this.at > m.i) { w.foes.splice(w.foes.indexOf(m), 1); this._lose(m.id, "magpie"); }
    }
    // Comes down now and then. Every thing that breaks cracks it. If it arrives, it takes as many powers as there have been moons.
    _moonStep() {
      const w = this.wild, m = w.moon;
      if (!m) { if (this.at >= this._from("moon") && w.t >= w.moonAt && (w.met.moon || w.t > w.quiet)) { const all = Math.round(TUNE.moon * TUNE.moonGrow ** w.moons); w.moons++; w.moon = { left: all, all, wait: TUNE.moonTime, long: TUNE.moonTime, n: w.moons }; this._greet("moon", { all, n: w.moons }); } return; }
      if ((m.wait -= STEP) > 0 || this.fly.mode !== "orbit") return;
      w.moon = null; w.moonAt = w.t + TUNE.moonGap; const took = [];
      // The first moon takes one level of one power, and each one after it takes one level more than the last.
      for (let k = 0; k < m.n; k++) { const held = Object.keys(w.powers).filter((id) => id !== w.stolen); if (!held.length) break; const id = !k && w.crack ? w.crack : held[Math.floor(w.luck() * held.length)]; took.push(id); this._lose(id, "moon"); }
      this.events.push({ type: "moonhit", took, n: m.n });
    }
    _moonBreaks() { const w = this.wild, n = w.moon.n; w.moonsBroken++; w.moon = null; w.moonAt = w.t + TUNE.moonGap; w.gift = true; this.score += 10; this.events.push({ type: "moonbroken", points: 10, n }); this._all("moon"); }

    // The second chance: with every power still there, a new crack, and the trouble gone.
    revive() {
      if (!super.revive()) return false; const w = this.wild; Object.assign(this.burst, { t: 0, echo: 0, rush: false, rain: [], forgive: 0, shine: w && w.gift ? this.burst.shine : 0 }); if (!w) return true; // a Gold Rush pick still to come stays shiny
      Object.assign(w, { foes: [], blasts: [], splinters: [], hits: [], twin: null, rocket: null, stolen: null, turned: 0, safe: 1.5, next: 3 }); this._fresh(); if (w.moon) w.moon.wait = Math.max(w.moon.wait, 6);
      this._crackOne(); return true;
    }
  }
  return { Wild, POWERS, COMBOS, THREATS, KITS, BURSTS, LAMPS, HARD, TUNE, SEE };
});
