// What happens from 67 points on, without drawing or sound. The sky turns out to be glass, and the firefly is the stone.
// Up to 67 a flight is exactly the one in core.js. Everything random after that comes from a second generator, seeded by the flight's own.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(require("./core.js")); else root.Wild = make(root.Core); })(typeof self !== "undefined" ? self : this, function (Core) {
  const { Game, W, EDGE, FAR, GRACE, STEP, level, rng } = Core;
  const FLIP = 67; // points
  const DOOR = 44; // the lantern where a flight through the door starts, about where the others reach 67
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
    house: { needs: ["company", "home"], name: "Open House", line: "Miss on purpose. Everything breaks." },
  };
  const THREATS = {
    moth: { name: "Moths", line: "Moths eat light. Go." },
    rock: { name: "Rocks", line: "Rocks! Not that one." },
    magpie: { name: "The magpie", line: "A magpie. It steals." },
    moon: { name: "The moon", line: "The moon. Break it." },
  };
  const TUNE = {
    stars: 6, // glass stars between two lanterns
    bare: 0.7, // a lantern without glass burns this much of its time
    need: [24, 14, 3], // things to break before the next cards: a + b k + c k², k = cards taken since the first
    shiny: 0.15, again: 1.6, partner: 1.8, // chance of a shiny card; how much likelier a power you own and the partner of one are
    safe: 0.8, // seconds after a card in which nothing can hurt
    way: 0.15, long: 0.35, late: 0.12, slivers: 0.6, // see _look: a way off counts if it is open this long without a break; one this long need not end first; so much at the start is missed while landing; or this much in many short pieces
    arm: 14, sprung: 20, // the twin is caught from this much farther away, and whoever comes off a wall from this much
    shut: 0.4, lock: 0.25, apart: 5, // seconds a card shows its back, then its face without being taken; seconds of play between two choices
    ease: { over: 45, reach: 10, turn: 0.6, burn: 1.2 }, spin: 0.014, // the first lanterns are kinder; from the 60th on each turns faster
    first: 6, gap: [6.5, 2], ramp: 90, // seconds until the first trouble, between two at first and after ramp seconds; it goes on for ramp seconds more
    rockAt: 16, birdAt: 40, moonAt: 28, moonGap: 15, moonTime: 14, moon: 30, moonGrow: 1.6, // each moon is harder than the last
    rocket: [60, 40], reaches: [4, 6], rest: 6, // things a rocket costs, lanterns it climbs, seconds between two
    home: [20, 12], homeMore: 8, // things until Homesick works again, more after each time
    star: [46, 74], big: 34, egg: [140, 200], flop: [190, 250], cut: [165, 230], twin: 160, head: 150, wall: [0, 130], pinball: 170, company: [220, 290], // how far bangs reach
  };

  class Wild extends Game {
    // door: starts right at 67 points, with nothing.
    constructor(seed = 1, kind = false, door = false) {
      super(seed, kind); this.wild = null; this.choice = null; this.door = door;
      if (!door) return;
      const l = this.lanterns[0]; Object.assign(l, level(DOOR), { i: DOOR, sway: 0 }); this.lanterns = [l]; this.bits = [];
      for (let k = 0; k < 6; k++) this._hang();
      this.at = this.climbed = DOOR; this.score = FLIP; Object.assign(this.fly, { radius: l.orbit, spin: l.turn, left: l.burn }); this._place(true); this._flip();
    }
    // What you hold of a power: 0, 1 for plain, 2 for shiny. What the magpie has does not work.
    has(id) { const w = this.wild; return w && w.stolen !== id ? w.powers[id] || 0 : 0; }
    both(id) { const [a, b] = COMBOS[id].needs; return !!(this.has(a) && this.has(b)); }

    _flip() {
      this.wild = { luck: rng(Math.floor(this.random() * 4294967296)), from: this.at, t: 0, powers: {}, combos: [], crack: null, stolen: null,
        broken: 0, chain: 0, best: 0, meter: 0, need: 0, cards: 0, charge: {}, homes: 0, gift: false, pity: false, cardsAt: 0, safe: 0, way: 0, open: 0, slivers: 0, turned: false, rocketAt: 0,
        stars: [], blasts: [], splinters: [], hits: [], foes: [], twin: null, rocket: null, next: TUNE.first, met: {}, quiet: 0, moon: null, moons: 0, moonAt: TUNE.moonAt };
      for (const l of this.lanterns) if (l.i > this.at) this._glaze(l);
      this.events.push({ type: "wild", door: this.door });
      this._offer();
    }
    _hang() { super._hang(); if (this.wild) this._glaze(this.lanterns[this.lanterns.length - 1]); }
    // Lanterns after the flip: a little kinder at first, then faster and faster, with glass stars below them.
    _glaze(l) {
      const w = this.wild, kind = Math.max(0, 1 - (l.i - w.from) / TUNE.ease.over);
      l.reach += TUNE.ease.reach * kind; l.burn += TUNE.ease.burn * kind; l.turn += Math.min(5, Math.max(0, l.i - 60) * TUNE.spin) - TUNE.ease.turn * kind;
      for (let k = 0; k < TUNE.stars; k++) w.stars.push({ x: 14 + w.luck() * (W - 28), y: l.y - w.luck() * 185, gone: false });
    }

    // ---- cards
    _offer(gift = false) {
      const w = this.wild, r = w.luck, cards = [], pool = Object.keys(POWERS).filter((id) => (w.powers[id] || 0) < 2 && w.stolen !== id);
      const mate = (id) => Object.keys(COMBOS).find((c) => COMBOS[c].needs.includes(id)), other = (id) => COMBOS[mate(id)].needs.find((q) => q !== id);
      const weight = (id) => POWERS[id].weight * (w.powers[id] ? TUNE.again : w.powers[other(id)] ? TUNE.partner : 1);
      while (cards.length < 3) {
        let left = pool.filter((id) => !cards.some((c) => c.id === id));
        if (cards.length === 2 && cards[0].kind === cards[1].kind) left = left.filter((id) => POWERS[id].kind !== cards[0].kind); // never three of a kind
        if (!w.cards && !cards.length) left = left.filter((id) => POWERS[id].kind === "move"); // the first choice always has a new way to fly
        if (!left.length) break;
        let sum = left.reduce((a, id) => a + weight(id), 0) * r(), id = left[0]; for (const q of left) { id = q; if ((sum -= weight(q)) <= 0) break; }
        const again = !!w.powers[id], shiny = again || r() < TUNE.shiny || (gift && !cards.length);
        cards.push({ id, kind: POWERS[id].kind, shiny, again, combo: !again && w.powers[other(id)] ? mate(id) : null });
      }
      w.meter = 0;
      if (cards.length < 3) { this.events.push({ type: "soldout" }); w.cardsAt = w.t + TUNE.apart; return this._all("soldout"); } // nearly everything is shiny already
      for (let k = 2; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [cards[k], cards[j]] = [cards[j], cards[k]]; }
      this.choice = { cards, wait: TUNE.shut + TUNE.lock, gift }; const f = this.fly; f.px = f.x; f.py = f.y; for (const l of this.lanterns) l.px = l.x; // the picture stands still
      this.events.push({ type: "offer", cards, gift });
    }
    // Takes card n, but not in the first moments: such a tap was meant for flying. step() counts them.
    pick(n) {
      const w = this.wild, card = this.choice && this.choice.cards[n]; if (!card || this.choice.wait > 0 || this.over) return false;
      this.choice = null; w.powers[card.id] = card.shiny ? 2 : 1; w.cards++;
      const k = w.cards - 1; w.need = Math.round(TUNE.need[0] + TUNE.need[1] * k + TUNE.need[2] * k * k);
      this.events.push({ type: "pick", id: card.id, shiny: card.shiny });
      for (const id in COMBOS) if (!w.combos.includes(id) && COMBOS[id].needs.every((q) => w.powers[q])) { w.combos.push(id); this.events.push({ type: "combo", id }); }
      if (card.id === "company") w.next = Math.min(w.next, 1); // it does not keep you waiting
      this._crackOne(); w.safe = TUNE.safe; w.cardsAt = w.t + TUNE.apart; this._fresh(); this.early = this.quick = -1; this.fly.left = Math.max(this.fly.left, this.here.burn);
      return true;
    }
    // A finger comes down while the cards already show their faces but cannot be taken yet: whoever is still tapping has not read them, so that wait starts again.
    hush() { const q = this.choice; if (q && q.wait > 0 && q.wait < TUNE.lock) q.wait = TUNE.lock; }
    // One power gets a crack. It breaks instead of the firefly, once.
    _crackOne() {
      const w = this.wild, mine = Object.keys(w.powers).filter((id) => id !== w.stolen); if (!mine.length) return;
      w.crack = mine[Math.floor(w.luck() * mine.length)]; this.events.push({ type: "crack", id: w.crack });
    }

    // ---- breaking things
    _smash(what, x, y, i) {
      const w = this.wild; w.broken++; w.chain++; w.meter++; w.best = Math.max(w.best, w.chain);
      for (const id of ["rocket", "home"]) if (this.has(id)) this._charge(id, 1);
      this.events.push({ type: "smash", what, x, y, i, n: w.chain });
      const d = this.has("domino"); if (d && what !== "wall") this._blast(x, y, TUNE.star[d - 1] + (what === "star" ? 0 : TUNE.big), "domino");
      if (w.moon && --w.moon.left <= 0) this._moonBreaks();
    }
    _charge(id, n) {
      const w = this.wild, was = this.ready(id); w.charge[id] = (w.charge[id] || 0) + n;
      if (!was && this.ready(id)) this.events.push({ type: "ready", id });
    }
    price(id) { const w = this.wild, n = Math.max(0, this.has(id) - 1); return id === "rocket" ? TUNE.rocket[n] : w.homes ? TUNE.home[n] + TUNE.homeMore * (w.homes - 1) : 0; }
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
      this._smash(m.kind, m.x, m.y); const c = this.has("company"); if (c) this._blast(m.x, m.y, TUNE.company[c - 1], "company");
    }
    _splinters(l, n, from, gap, life) { for (let k = 0; k < n; k++) { const a = from + k * gap; this.wild.splinters.push({ x: l.x, y: l.y, vx: Math.cos(a) * 750, vy: Math.sin(a) * 750, life }); } }

    // ---- losing things
    _lose(id, by) {
      const w = this.wild, sore = id === "loser" ? w.powers.loser : this.has("loser"); if (!w.powers[id]) return;
      if (w.crack === id) w.crack = null; if (w.stolen === id) w.stolen = null;
      if (w.powers[id] > 1) w.powers[id] = 1; else delete w.powers[id];
      w.combos = w.combos.filter((c) => COMBOS[c].needs.every((q) => w.powers[q])); this.events.push({ type: "lose", id, by, left: w.powers[id] || 0 });
      if (sore) { this._all("loser"); if (sore > 1) w.meter += 15; }
    }
    // The cracked power breaks instead of the firefly. Without a crack nothing helps.
    _saved(why) {
      const w = this.wild, id = w.crack; if (!id) return false;
      this.events.push({ type: "saved", why, id, x: this.fly.x, y: this.fly.y }); this._lose(id, "crack"); w.crack = null; w.safe = 1; this._blast(this.fly.x, this.fly.y, 120, "crack");
      if (!w.pity && w.cards < 4) { w.pity = true; w.cardsAt = 0; w.meter = Math.max(w.meter, w.need); } // the first accident is followed by new cards at once
      return true;
    }
    _end(why) {
      const w = this.wild, f = this.fly, air = f.mode === "air"; if (!w) return super._end(why);
      if (air && this.ready("home")) { w.charge.home = 0; w.homes++; this.events.push({ type: "homesick", x: f.x, y: f.y }); if (this.has("home") > 1) this._blast(f.x, f.y, 180, "home"); if (this.both("house")) { this.events.push({ type: "house", x: f.x, y: f.y }); this._all("house"); } return this._goBack(); }
      if (!this._saved(why)) { const ate = why === "out" && w.foes.some((m) => m.sits); super._end(why); if (ate) this.events[this.events.length - 1].by = "moth"; return; }
      if (air) return this._goBack();
      this.here.lit = true; this.here.dead = false; f.left = Math.max(2.5, this.here.burn); this._fresh();
      for (const m of w.foes.slice()) if (m.sits) this._kill(m);
    }
    _goBack() { const w = this.wild; w.twin = null; w.turned = false; w.safe = 1; this._fresh(); this._back(); this.fly.left = Math.max(2.5, this.here.burn); }

    // Was there a way off that a hand could take? No light goes out and no rock falls before. Slivers do not count, unless there were many.
    _fresh(late = 0) { Object.assign(this.wild, { way: 0, open: -late, slivers: 0 }); }
    _look(dt) {
      const w = this.wild; if (this.wouldCatch()) { w.open += dt; w.slivers += dt; } else { if (w.open >= TUNE.way) w.way = w.open; w.open = 0; }
      if (w.open >= TUNE.long || w.slivers >= TUNE.slivers) w.way = Math.max(w.open, TUNE.way);
    }

    // ---- flying. The same rules in thought and in truth.
    // Follows somebody until a lantern catches him or he is lost. skip: lanterns he is already through. arm: longer arms.
    _trace(x, y, vx, vy, bounces, skip = null, far = 0, arm = 0) {
      const up = this.lanterns.filter((l) => l.i > this.at && !l.dead && !(skip && skip.has(l.i))), v = Math.hypot(vx, vy), low = this.here.y - 230, most = FAR + (this.has("rubber") ? 300 : 0); let near = Infinity, when = 0, which = null;
      for (let k = 1; ; k++) {
        const t = k * STEP; x += vx * STEP; y += vy * STEP;
        if (bounces > 0 && ((x < 4 && vx < 0) || (x > W - 4 && vx > 0))) { vx = -vx; bounces--; arm = TUNE.sprung; }
        for (const l of up) { const d = Math.hypot(this._swing(l, this.time + t) - x, l.y - y) - l.reach - GRACE - arm; if (d < 0) return { lands: true, t, which: l.i }; if (d < near) { near = d; when = t; which = l.i; } }
        const why = x < -EDGE || x > W + EDGE ? "side" : far + v * t > most || y < low ? "lost" : null;
        if (why) return { lands: false, near, when, which, why };
      }
    }
    get bounces() { return this.both("pinball") ? 6 : [0, 1, 3][this.has("rubber")]; }
    _ahead() {
      if (!this.wild) return super._ahead();
      if (this.ready("rocket")) return { lands: true, rocket: true, t: 0.8, which: this.at + TUNE.reaches[this.has("rocket") - 1] };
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
      if (f.mode === "air") { this.early = this.time; return this.canTurn() ? this._airTap() : false; }
      if (f.home) return false;
      const p = this._ahead(), a = this.aim(), v = this.here.speed;
      this.quick = -1; w.chain = 0; w.turned = false; w.twin = null;
      Object.assign(f, { mode: "air", vx: a.x * v, vy: a.y * v, air: 0, since: 0, doom: null, skip: new Set(), arm: 0, bounces: this.bounces, pierce: this.both("bowling") ? 9 : [0, 1, 3][this.has("head")] });
      if (p.rocket) return this._launch(p.which);
      if (!p.lands && !this.canTurn()) f.doom = { ...p, end: clamp(p.when + 0.2, 0.45, 1), told: false };
      if (this.has("twin")) w.twin = { x: f.x, y: f.y, px: f.x, py: f.y, vx: -f.vx, vy: f.vy, bounces: f.bounces, arm: TUNE.arm, counts: !!p.twin };
      this.events.push({ type: "go" }); this._leave(); return true;
    }
    _airTap() {
      const w = this.wild, f = this.fly, now = this._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip, 0, f.arm); if (now.lands && now.t < 0.1) return false; // that tap was meant for the next lantern
      const e = this.has("egg"), n = this.has("turn"); w.turned = true;
      if (e) {
        const r = TUNE.egg[e - 1]; this.events.push({ type: "bomb", x: f.x, y: f.y });
        if (this.both("mail") && w.stars.filter((s) => !s.gone && Math.hypot(s.x - f.x, s.y - f.y) < r).length >= 3) { w.turned = false; this.events.push({ type: "mail", x: f.x, y: f.y }); }
        this._blast(f.x, f.y, r, "egg", 0);
      }
      if (n) {
        const d = this._turnTo(), v = this.here.speed; Object.assign(f, { vx: d.x * v, vy: d.y * v, since: f.air, doom: null }); this.events.push({ type: "turn", x: f.x, y: f.y });
        const p = this._trace(f.x, f.y, f.vx, f.vy, f.bounces, f.skip, 0, f.arm); if (!p.lands && w.turned) f.doom = { ...p, when: f.air + p.when, end: f.air + clamp(p.when + 0.2, 0.45, 1), told: false };
      }
      return true;
    }
    _leave() {
      const w = this.wild, l = this.here, n = this.has("glass"); for (const m of w.foes.slice()) if (m.sits) this._kill(m); // the moth goes with the lantern
      this._crackLantern(l, l.bare); if (n) { const k = n > 1 ? 5 : 3; this._splinters(l, k, Math.PI / 2 - (k - 1) * 0.16, 0.32, 0.65); this.events.push({ type: "splinters", x: l.x, y: l.y, n: k, round: false }); }
    }
    // The rocket goes through every lantern up to number to, and always lands there.
    _launch(to) {
      const w = this.wild, n = this.has("rocket"); while (this.lanterns[this.lanterns.length - 1].i < to + 1) this._hang();
      w.rocket = { from: this.at, i: this.at + 1, to }; w.charge.rocket = this.both("stage") ? TUNE.rocket[n - 1] / 2 : 0; w.rocketAt = w.t + TUNE.rest;
      this.events.push({ type: "rocket", from: this.at, to, stage: this.both("stage") }); this._leave(); return true;
    }

    step() {
      const w = this.wild, f = this.fly, dt = STEP; if (!w) return super.step(); if (this.over) return;
      if (this.choice) { this.choice.wait = Math.max(0, this.choice.wait - dt); return; }
      w.t += dt; w.safe -= dt;
      if (f.mode === "air") {
        this.time += dt; f.px = f.x; f.py = f.y; f.air += dt; for (const l of this.lanterns) { l.px = l.x; l.x = this._swing(l, this.time); }
        if (w.rocket) this._rocketStep(); else this._airStep();
      } else {
        w.tick = (w.tick || 0) + 1; if (w.way < TUNE.way && !f.home && w.tick % 3 === 0) this._look(3 * dt);
        if (w.way < TUNE.way) f.left = Math.max(f.left, 2.5 * dt); // the last glow holds until there was a way off
        super.step();
      }
      if (this.over || this.choice) return; this._world(); if (this.over) return;
      if (f.mode === "orbit" && !f.home && (w.gift || w.meter >= w.need) && w.t >= w.cardsAt) { const g = w.gift; w.gift = false; this._offer(g); }
    }
    _rocketStep() {
      const w = this.wild, f = this.fly, last = w.rocket.i === w.rocket.to, l = this.lantern(w.rocket.i), v = 1000 * STEP;
      const x = l.x + (last ? (f.x < l.x ? -1 : 1) * l.orbit : 0) - f.x, y = l.y - f.y, d = Math.hypot(x, y) || 1;
      f.vx = x / d * 1000; f.vy = y / d * 1000; f.x += x / d * Math.min(v, d); f.y += y / d * Math.min(v, d); this._brush(f.x, f.y, 60); this._sparks();
      if (last && Math.hypot(l.x - f.x, l.y - f.y) < l.reach + GRACE) { f.vx = x / d * l.speed; f.vy = y / d * l.speed; w.rocket = null; return this._catch(l); }
      if (!last && d <= v) { this._crackLantern(l, true); this._passed(l); w.rocket.i++; }
    }
    _passed(l) { const c = this.has("cut"); if (c && !l.sulks) { l.sulks = true; this._blast(l.x, l.y, TUNE.cut[c - 1], "cut"); } }
    _sparks() { const f = this.fly; for (const b of this.bits) if (!b.taken && Math.hypot(b.x - f.x, b.y - f.y) < 24) { b.taken = true; this.sparks++; this.events.push({ type: "spark", x: b.x, y: b.y }); } }
    _wall(b, who) {
      if (!(b.bounces > 0 && ((b.x < 4 && b.vx < 0) || (b.x > W - 4 && b.vx > 0)))) return;
      b.vx = -b.vx; b.bounces--; b.arm = TUNE.sprung; this.events.push({ type: "bounce", x: b.x, y: b.y, who }); this._smash("wall", b.x, b.y);
      const r = this.both("pinball") ? TUNE.pinball : TUNE.wall[this.has("rubber") - 1]; if (r) this._blast(b.x, b.y, r, "rubber");
    }
    _airStep() {
      const w = this.wild, f = this.fly, dt = STEP, t = w.twin, low = this.here.y - 230;
      f.x += f.vx * dt; f.y += f.vy * dt; this._wall(f, "you"); this._brush(f.x, f.y, 20); this._sparks();
      if (t) {
        t.px = t.x; t.py = t.y; t.x += t.vx * dt; t.y += t.vy * dt; this._wall(t, "twin"); this._brush(t.x, t.y, 20);
        const l = this.lanterns.find((q) => q.i > this.at && !q.dead && Math.hypot(q.x - t.x, q.y - t.y) < q.reach + GRACE + t.arm);
        if (l && t.counts) { this.events.push({ type: "swap", x: f.x, y: f.y, tx: t.x, ty: t.y }); Object.assign(f, { x: t.x, y: t.y, px: t.px, py: t.py, vx: t.vx, vy: t.vy }); return this._catch(l); }
        if (l) { this.events.push({ type: "twin", x: t.x, y: t.y, i: l.i }); this._crackLantern(l); if (this.has("twin") > 1) this._blast(t.x, t.y, TUNE.twin, "twin"); w.twin = null; }
        else if (t.x < -EDGE || t.x > W + EDGE || t.y < low || f.air > 2.4) w.twin = null;
      }
      const l = this.lanterns.find((q) => q.i > this.at && !q.dead && !f.skip.has(q.i) && Math.hypot(q.x - f.x, q.y - f.y) < q.reach + GRACE + f.arm); if (l) return this._touch(l);
      const d = f.doom, side = f.x < -EDGE || f.x > W + EDGE;
      if (d && !d.told && f.air >= d.when) { d.told = true; if (d.near <= 20) this.events.push({ type: "near", i: d.which }); }
      if (w.twin && w.twin.counts) return; // the twin will land
      if (side) this._end("side");
      else if (d && f.air >= d.end) this._end(d.why);
      else if ((f.air - f.since) * this.here.speed > FAR + (this.has("rubber") ? 300 : 0) || f.y < low) this._end("lost");
    }
    // Hard Head goes through, but only if the same line reaches another lantern.
    _touch(l) {
      const f = this.fly, n = this.has("head");
      if (f.pierce > 0) {
        const skip = new Set(f.skip).add(l.i);
        if (this._trace(f.x, f.y, f.vx, f.vy, f.bounces, skip, (f.air - f.since) * this.here.speed, f.arm).lands) { f.skip = skip; f.pierce--; this.events.push({ type: "crash", x: l.x, y: l.y, i: l.i, strike: this.both("bowling") }); this._crackLantern(l); if (n > 1) this._blast(l.x, l.y, TUNE.head, "head"); this._passed(l); return; }
      }
      this._catch(l);
    }
    _catch(l) {
      const w = this.wild, from = this.at, passed = this.lanterns.filter((q) => q.i > from && q.i < l.i), gold = this.lanterns.filter((q) => q.gold && q.i > from && q.i <= l.i).length; super._catch(l);
      if (!w) { if (this.score >= FLIP) this._flip(); return; }
      const e = this.events[this.events.length - 1]; if (this.door) this.sparks -= 2 * gold; // a golden lantern gives one spark here: the door is no spark mine
      w.twin = null; this._fresh(TUNE.late); w.turned = false;
      for (const q of passed) { this._crackLantern(q, true); this._passed(q); }
      const bird = w.foes.find((m) => m.kind === "magpie" && m.id && m.i <= l.i); if (bird && (bird.i === l.i)) this._kill(bird); // she sits here
      if (e.isBullseye && this.has("flop")) this._blast(l.x, l.y, TUNE.flop[this.has("flop") - 1], "flop", 0);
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

    // ---- the sky fights back
    _world() {
      const w = this.wild, f = this.fly, dt = STEP, here = this.here, angry = Math.min(2, w.t / TUNE.ramp);
      for (const s of w.splinters) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; this._brush(s.x, s.y, 16);
        const l = this.lanterns.find((q) => q.i > this.at && !q.bare && Math.hypot(q.x - s.x, q.y - s.y) < 30); if (l) { s.life = 0; this._crackLantern(l); }
      }
      w.splinters = w.splinters.filter((s) => s.life > 0);
      for (const h of w.hits.filter((q) => q.at <= this.time)) { if (h.o.kind) this._kill(h.o); else if (h.o.reach) { if (h.o.i > this.at) this._crackLantern(h.o); } else this._breakStar(h.o); } w.hits = w.hits.filter((q) => q.at > this.time);
      const due = w.blasts.filter((b) => b.at <= this.time); if (due.length) { w.blasts = w.blasts.filter((b) => b.at > this.time); for (const b of due) this._bang(b); }
      if (w.stars.length > 60) w.stars = w.stars.filter((s) => !s.gone && s.y > here.y - 230);
      this._moonStep();
      if ((w.next -= dt) <= 0) this._arrive(angry);
      for (const m of w.foes.slice()) if (w.foes.includes(m)) { this[`_${m.kind}Step`](m, angry); if (this.over) return; }
    }
    _greet(kind, more) { const w = this.wild, first = !w.met[kind]; w.met[kind] = true; if (first) w.quiet = w.t + 4; this.events.push({ type: "threat", kind, first, ...more }); }
    // New trouble. Every kind comes alone the first time, so that one can read about it.
    _arrive(angry) {
      const w = this.wild, r = w.luck, here = this.here, c = this.has("company"), count = (k) => w.foes.filter((m) => m.kind === k).length, kinds = ["moth"];
      if (w.t > TUNE.rockAt && (w.crack || w.t > 55)) kinds.push("rock"); // early on only with a crack to save you
      if (w.t > TUNE.birdAt && !w.stolen && !count("magpie") && Object.keys(w.powers).some((id) => id !== w.crack)) kinds.push("magpie");
      const calm = !w.moon && w.t > w.quiet, fresh = calm ? kinds.find((k) => !w.met[k]) : null, known = kinds.filter((k) => w.met[k]), kind = fresh || known[Math.floor(r() * known.length)];
      w.next = TUNE.gap[0] * (TUNE.gap[1] / TUNE.gap[0]) ** angry * (0.7 + 0.6 * r()) / [1, 3, 4][c];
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
      if (f.mode === "orbit" && !f.home) { m.sits = true; f.left = Math.min(f.left, 1.8 - 0.4 * angry); this.events.push({ type: "moth", x: l.x, y: l.y }); }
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
      if (!m) { if (w.t >= w.moonAt && (w.met.moon || w.t > w.quiet)) { const all = Math.round(TUNE.moon * TUNE.moonGrow ** w.moons); w.moons++; w.moon = { left: all, all, wait: TUNE.moonTime, long: TUNE.moonTime, n: w.moons }; this._greet("moon", { all, n: w.moons }); } return; }
      if ((m.wait -= STEP) > 0 || this.fly.mode !== "orbit") return;
      w.moon = null; w.moonAt = w.t + TUNE.moonGap; const took = [];
      for (let k = 0; k < m.n; k++) { const mine = Object.keys(w.powers).filter((id) => id !== w.stolen); if (!mine.length) break; const id = !k && w.crack ? w.crack : mine[Math.floor(w.luck() * mine.length)]; took.push(id); this._lose(id, "moon"); }
      this.events.push({ type: "moonhit", took, n: m.n });
    }
    _moonBreaks() { const w = this.wild, n = w.moon.n; w.moon = null; w.moonAt = w.t + TUNE.moonGap; w.gift = true; this.score += 10; this.events.push({ type: "moonbroken", points: 10, n }); this._all("moon"); }

    // The second chance: as before 67, with every power still there, a new crack, and the trouble gone.
    revive() {
      if (!super.revive()) return false; const w = this.wild; if (!w) return true;
      Object.assign(w, { foes: [], blasts: [], splinters: [], hits: [], twin: null, rocket: null, stolen: null, turned: false, safe: 1.5, next: 3 }); this._fresh(); if (w.moon) w.moon.wait = Math.max(w.moon.wait, 6);
      this._crackOne(); return true;
    }
  }
  return { Wild, POWERS, COMBOS, THREATS, TUNE, FLIP, DOOR, SEE };
});
