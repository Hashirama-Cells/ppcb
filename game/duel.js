// The bug fights, without drawing or sound, so that they can be tested.
// Two bugs and a string of beads between them: one bead is one beat of one clock. A flash is a little lantern hung 1, 2 or 3 beads out.
// A turn is that clock standing still; real time is the same clock running. Everything is counted in whole ticks, and every chance comes from the seed.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.Duel = make(); })(typeof self !== "undefined" ? self : this, function () {
  const BEAT = 60; // ticks in a bead
  const T = {
    window: 15, // two lanterns this close land on the same bead
    hp: 40, glow: 2, cap: 3, spark: 4, star: 10, heart: 3, big: 8, dusk: 12, night: 36, knots: 8, loose: 4, breaths: 3,
    lag: 45, // once the string runs, ticks a rival stays dark after his lantern has gone: the player's moment to get in first
    rest: 45, // and ticks the player stays dark after theirs, so that a fast thumb is not a second lantern
    motes: { spark: 0.14, moth: 0.12, star: 0.025 }, slow: 2.0, quick: 1.1, quicker: 0.1, // seconds a bead takes when it runs
  };

  // size: how many beads out it hangs, which is also how bright it is. pow: what it does before the glow of the one it faces.
  const move = (id, name, size, pow, line, fx) => ({ id, name, size, pow, line, ...fx });
  const MOVES = Object.fromEntries([
    move("blink", "Blink", 1, 2, "Quick one. Twice running it is weak.", { base: true }),
    move("glow", "Glow", 2, 6, "Two beads out. Hits harder.", { base: true }),
    move("blaze", "Blaze", 3, 11, "Big one. You shine while it comes.", { base: true }),
    // Norm
    move("tidy", "Tidy", 2, 5, "Neat. Your next one comes sooner.", { soon: 1 }),
    move("ontime", "Right On Time", 1, 2, "Lands with his. Both hit.", { meet: true }),
    move("same", "Same Again", 1, 0, "What he said. Same size, from you.", { copy: true }),
    // Clem
    move("nibble", "Nibble", 1, 3, "Bites a bead off his light.", { nibble: true }),
    move("gulp", "Gulp", 2, 6, "Tastes him a bit. Heals you.", { sip: true }),
    move("crumbs", "Crumbs", 1, 1, "Eats the sparks ahead. Yum.", { crumbs: true }),
    // Inga
    move("frost", "Frost", 1, 4, "His lantern slides one bead back.", { slide: true }),
    move("still", "Hold Still", 2, 9, "Same bead? His goes out.", { eats: true }),
    move("drift", "Drift", 1, 3, "Sparks and moths all slide one back.", { drift: true }),
    // Radish
    move("dust", "Dust", 1, 0, "Just dust. Do not step on it.", { dust: true }),
    move("kiss", "Kiss", 2, 5, "A small one. Feels better.", { heal: 3 }),
    move("puff", "Puff", 1, 2, "All your dust goes off at once.", { puff: true }),
    // Gran
    move("again", "Back Then", 1, 0, "Your last one again, only sooner.", { again: true }),
    move("snow", "Snow", 2, 4, "Snow. His next one takes longer.", { snow: 1 }),
    move("knit", "Knit", 1, 1, "The next hit on her is half.", { knit: true }),
    // Gilbert
    move("twice", "Says It Twice", 1, 6, "He flashes. Then he flashes.", { twice: true }),
    move("gild", "Gold", 3, 17, "Nobody outshines gold. Nobody.", { solid: true }),
    move("polish", "Polish", 1, 2, "Moths turn gold. Gold is his.", { polish: true }),
    // bugs that are no fireflies
    move("flap", "Flap", 1, 3, "A dusty little flap.", {}),
    move("thud", "Thud", 2, 6, "Flies into you.", {}),
    move("slam", "Slam", 3, 10, "Slams. Brings its friends.", { moths: true }),
    move("flit", "Flit", 1, 3, "Here. No, here.", {}),
    move("hop", "Hop", 2, 6, "A hop and a sting.", {}),
    move("fade", "Fade", 2, 5, "Puts your sparks out.", { douse: true }),
    move("pluck", "Pluck", 1, 3, "Plucks the string.", {}),
    move("web", "Web", 2, 4, "Drags your lantern back.", { slide: true }),
    move("wrap", "Wrap", 3, 10, "Wraps you up. No big one next.", { wrap: true }),
  ].map((m) => [m.id, m]));
  const BASE = ["blink", "glow", "blaze"];

  // The six fireflies (the ids are the ones game.js uses) and the three bugs that only ever stand in the way.
  // habit: what it likes when it is not thinking. tell: how to know which of two lanterns is real.
  const KINDS = {
    lime: { name: "Norm", own: ["tidy", "ontime"], extra: "same", passive: "Moths leave him alone.", habit: { tidy: 2, glow: 2 }, likes: "Likes it tidy.", tell: "Never hangs a fake." },
    peach: { name: "Clem", own: ["nibble", "gulp"], extra: "crumbs", passive: "Sparks count double for her.", habit: { gulp: 4 }, likes: "Likes to gulp.", tell: "Hungry: near one. Full: far one." },
    ice: { name: "Inga", own: ["frost", "still"], extra: "drift", passive: "Her glow never counts past 2.", habit: { still: 3, frost: 2 }, likes: "Likes to hold still.", tell: "Never the same size twice. Else near." },
    rose: { name: "Radish", own: ["dust", "kiss"], extra: "puff", passive: "Leaves a heart behind. Says it is dust.", habit: { dust: 3, kiss: 2 }, likes: "Likes leaving dust.", tell: "Takes turns: near, far, near." },
    snow: { name: "Gran", own: ["again", "snow"], extra: "knit", passive: "Hit her and hers comes sooner.", habit: { snow: 3, again: 2 }, likes: "Likes snow.", tell: "Likes it how it was last time. Else far." },
    gold: { name: "Gilbert", own: ["twice", "gild"], extra: "polish", passive: "After his big ones you start late.", habit: { gild: 4, twice: 2 }, likes: "Likes gold. Likes it a lot.", tell: "Just hit him? Near one. If not, far." },
    moth: { name: "Moth", bug: true, own: ["flap", "thud", "slam"], passive: "Moths do not mind moths.", habit: { slam: 5, blaze: 5 }, likes: "Likes big ones.", tell: "Cannot lie. Not bright enough." },
    wisp: { name: "Wisp", bug: true, own: ["flit", "hop", "fade"], passive: "Too light to drag.", habit: { flit: 3, fade: 2 }, likes: "Likes quick ones.", tell: "Always the far one." },
    spider: { name: "Spider", bug: true, own: ["pluck", "web", "wrap"], passive: "Every hit of hers drags a little.", habit: { web: 4 }, likes: "Likes her web.", tell: "The one on a marked bead. Else near." },
  };
  const FLIES = ["lime", "peach", "ice", "rose", "snow", "gold"], BUGS = ["moth", "wisp", "spider"];

  // Cards change rules, luck or turns. They stack without a cap. open: must be found first.
  const CARDS = {
    gold: { name: "Gold Dust", kind: "luck", line: "Sparks count triple for you." },
    lamp: { name: "Night Lamp", kind: "luck", line: "Every 4th bead: a spark just for you." },
    embers: { name: "Embers", kind: "luck", line: "Your hits leave a spark ahead." },
    broom: { name: "Broom", kind: "luck", line: "Once a fight: sparks right ahead.", open: true },
    head: { name: "Head Start", kind: "turns", line: "Your first flash comes a bead sooner." },
    echo: { name: "Encore", kind: "turns", line: "Your Blink strikes twice." },
    back: { name: "Take Back", kind: "turns", line: "Once a fight, a big hit never was." },
    snatch: { name: "Pickpocket", kind: "turns", line: "Once a fight: his lantern hits him.", open: true },
    mouth: { name: "Big Mouth", kind: "rules", line: "Twice a fight, a tie goes to you." },
    hook: { name: "Hook", kind: "rules", line: "Blink drags his lantern. Extras tear it." },
    eyes: { name: "Sharp Eyes", kind: "rules", line: "His glow counts double for you." },
    torn: { name: "Torn Paper", kind: "rules", line: "After your Blaze, he starts late." },
    spit: { name: "Spit Take", kind: "rules", line: "What you swallow hits him, doubled.", open: true },
    wind: { name: "Second Wind", kind: "rules", line: "Once a fight, stay up with 1.", open: true },
  };
  // Two cards that do something together that neither does alone. Nothing extra is switched on: the rules just meet.
  const PAIRS = {
    reel: { needs: ["hook", "mouth"], name: "Reel Him In", line: "Drag his light over. Then eat it." },
    gulp: { needs: ["mouth", "spit"], name: "Big Gulp", line: "Eat it, then spit it back." },
    double: { needs: ["echo", "eyes"], name: "Double Take", line: "Two strikes, both see him twice." },
    trail: { needs: ["echo", "embers"], name: "Spark Trail", line: "Two strikes leave two sparks." },
    rush: { needs: ["gold", "lamp"], name: "Gold Rush", line: "Your own sparks, worth double." },
  };
  const TECHNIQUES = {
    swallow: { name: "Gulp Down", line: "You ate his light." },
    bright: { name: "Caught Shining", line: "A Blink on a full glow." },
    double: { name: "Two For One", line: "Two of yours before one of his." },
    heart: { name: "Watch Your Step", line: "He landed on your dust." },
    drag: { name: "Reel And Eat", line: "You moved his light. Then ate it." },
    spit: { name: "Return To Sender", line: "He got his own back." },
    big: { name: "Ouch", line: "Twenty or more in one flash." },
    snatch: { name: "Finders Keepers", line: "His lantern. Your hit." },
  };
  // What stays between runs. None of it adds health or damage. hint: shown while it is still dark.
  const UNLOCKS = {
    see: { name: "Long Look", gives: "See three more beads ahead.", hint: "Win a fight." },
    reroll: { name: "Again!", gives: "Deal the cards again, once a run.", hint: "Swallow a flash of his." },
    banish: { name: "Not That One", gives: "Throw a card out for the whole run.", hint: "Beat somebody who hangs fakes." },
    hold: { name: "Pocket", gives: "Keep one card for the next deal.", hint: "Win without a scratch." },
    start: { name: "Packed Lunch", gives: "Start your fights with a card you pick.", hint: "Let the string run." },
    choose: { name: "Fork", gives: "Choose who to climb past.", hint: "Win three live fights in one run." },
    snatch: { name: "Pickpocket", gives: "A new card in the deck.", hint: "Blink him when he shines most.", card: "snatch" },
    broom: { name: "Broom", gives: "A new card in the deck.", hint: "Land two before he lands one.", card: "broom" },
    spit: { name: "Spit Take", gives: "A new card in the deck.", hint: "Hold two cards that belong together.", card: "spit" },
    wind: { name: "Second Wind", gives: "A new card in the deck.", hint: "Win with hardly any health.", card: "wind" },
    star: { name: "Falling Stars", gives: "Rare beads worth a lot.", hint: "Beat a Wisp." },
    mothnight: { name: "Moth Night", gives: "A wild night you can switch on.", hint: "Beat a grown Moth." },
    downpour: { name: "Downpour", gives: "A wild night you can switch on.", hint: "Beat a Spider." },
    dares: { name: "Dares", gives: "Make it harder. As hard as you like.", hint: "Win ten fights in one run." },
    ...Object.fromEntries(FLIES.map((k) => [`swap_${k}`, { name: MOVES[KINDS[k].extra].name, gives: `${KINDS[k].name} can swap a move for it.`, hint: `As ${KINDS[k].name}, win using both own moves.`, fly: k }])),
  };
  const NIGHTS = { mothnight: { name: "Moth Night", line: "Moths everywhere. Sparks are huge." }, downpour: { name: "Downpour", line: "Something on every bead." } };
  // Harder rules the player picks. Every level stacks, without end.
  const DARES = {
    early: { name: "Early Birds", line: "Rivals start a bead sooner." },
    thick: { name: "Thick Skins", line: "Rivals have more health." },
    sharp: { name: "Sharp Teeth", line: "Rivals hit harder." },
    crowd: { name: "Full Pockets", line: "Rivals carry one more card." },
    sly: { name: "Liars", line: "Every rival hangs fakes." },
  };
  const TWISTS = { quick: "Starts early.", thick: "Extra chunky.", nasty: "Hits harder.", sly: "Hangs fakes." };

  // A number from 0 to 1 that depends only on what it is given.
  function hash(...n) { let h = 0x811c9dc5; for (const v of n) { h = Math.imul(h ^ (v >>> 0), 0x01000193); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; } return (h >>> 0) / 4294967296; }
  const beadOf = (tick) => Math.round(tick / BEAT);
  const count = (f, id) => f.c[id] || 0;
  const log = (s, e) => { if (s.log) s.log.push(e); };

  // ---- one fight. s is plain data; side 0 is the player, side 1 the rival.
  // k: kind, c: cards held, l: the lantern it has hanging, use: once-a-fight things left.
  function fighter(k, o = {}) {
    const c = o.c || {}, hp = o.hp || T.hp;
    return {
      k, hp, max: o.max || hp, plus: o.plus || 0, moves: o.moves || (KINDS[k].bug ? KINDS[k].own.slice() : BASE.concat(KINDS[k].own)), c,
      l: null, dark: 0, lag: o.lag || 0, last: null, prev: null, puffed: 0, soon: 0, slow: 0, guard: 0, hangs: 0, lies: 0, stung: 0, run: 0, drop: o.drop || 0, depth: o.depth || 2, sly: o.sly || 0,
      use: { head: count({ c }, "head"), mouth: 2 * count({ c }, "mouth"), back: count({ c }, "back"), wind: count({ c }, "wind"), snatch: count({ c }, "snatch"), broom: count({ c }, "broom"), letgo: o.letgo || 0, breath: o.breath || 0 },
    };
  }
  function fight(a, b, o = {}) { return { seed: (o.seed || 1) >>> 0, t: 0, no: 0, motes: o.motes === false ? 0 : 1, stars: o.stars ? 1 : 0, night: o.night || "", marks: {}, f: [a, b], over: null, log: o.log === false ? null : [] }; }
  const copyF = (f) => ({ ...f, l: f.l ? { ...f.l, ghost: f.l.ghost && { ...f.l.ghost } } : null, use: { ...f.use } });
  const copy = (s) => ({ ...s, marks: { ...s.marks }, f: [copyF(s.f[0]), copyF(s.f[1])], log: null });

  // What is on bead n: x is what everybody sees (spark, moth, star), h0/h1 a heart left by a side, s0/s1 a spark for one side only.
  function moteAt(s, n) {
    const m = s.marks[n]; let x = m ? m.x : undefined;
    if (x === undefined) {
      x = "";
      if (s.motes) {
        const r = hash(s.seed, n, 11), moth = s.night === "mothnight" ? 0.34 : T.motes.moth, star = s.stars ? T.motes.star : 0;
        if (r < T.motes.spark) x = "spark"; else if (r < T.motes.spark + moth) x = "moth"; else if (r < T.motes.spark + moth + star) x = "star";
        if (!x && s.night === "downpour") x = hash(s.seed, n, 12) < 0.55 ? "spark" : "moth";
      }
    }
    return { x, h0: m?.h0 || 0, h1: m?.h1 || 0, s0: m?.s0 || 0, s1: m?.s1 || 0 };
  }
  const mark = (s, n, key, v) => { s.marks[n] = { ...s.marks[n], [key]: v }; };
  const sparkWorth = (s, f) => T.spark * (f.k === "peach" ? 2 : 1) * (1 + 2 * count(f, "gold")) * (s.night === "mothnight" ? 2 : 1);
  const lampOn = (f, n) => { const k = count(f, "lamp"); return !!k && n % Math.max(1, 5 - k) === 0; };
  const duskAt = (n) => (n > T.dusk ? 1 + Math.floor((n - T.dusk) / 3) : 0);

  // Glow: how many beads the lantern a bug has hanging has been there. A shining bug is easy to hit.
  function glowOf(f, t) { return f.l ? Math.min(f.k === "ice" ? 2 : T.cap, Math.max(0, Math.floor((t - f.l.hung) / BEAT))) : 0; }
  // A Blink straight after a Blink is a flicker nobody falls for: half as hard, nothing from the other one's shine, no second strike. So a fast thumb is no plan.
  const stale = (s, i, L) => L.id === "blink" && s.f[i].prev?.id === "blink";
  // The glow that lantern L gets to use: that of the lantern it was hung against, if it is still there when L lands.
  function facing(s, i, L) { const d = s.f[1 - i]; return !stale(s, i, L) && d.l && d.l.no === L.aim && d.l.due >= L.due - T.window ? glowOf(d, L.due) : 0; }
  // What lantern L of side i does when it lands. Known before anybody chooses.
  function harm(s, i, L) {
    const me = s.f[i], d = s.f[1 - i], n = beadOf(L.due), m = moteAt(s, n);
    let x = L.pow + me.plus + duskAt(n) + T.glow * facing(s, i, L) * (1 + count(me, "eyes"));
    if (m.x === "spark" || (i ? m.s1 : m.s0)) x += sparkWorth(s, me);
    if (lampOn(me, n)) x += sparkWorth(s, me) + 2 * Math.max(0, count(me, "lamp") - 4);
    if (m.x === "star") x += T.star;
    if (m.x === "moth" && me.k !== "lime" && me.k !== "moth") x = Math.floor(x / 2);
    if (d.guard) x = Math.ceil(x / 2);
    if (stale(s, i, L)) x = Math.floor(x / 2);
    return x;
  }
  // Which of two lanterns that land on one bead stays lit: 0, 1 or -1 for both.
  function eater(s, a, b) {
    const bright = (i, L) => L.size + (s.f[i].use.mouth > 0 ? 0.5 : 0) + (MOVES[L.id].eats ? 10 : 0);
    const x = bright(0, a), y = bright(1, b);
    if (x > y && !MOVES[b.id].solid) return 0;
    if (y > x && !MOVES[a.id].solid) return 1;
    return -1;
  }

  // Why a move cannot be hung now, or "".
  function barred(s, i, id) {
    const f = s.f[i], m = MOVES[id], d = s.f[1 - i];
    if (!f.moves.includes(id)) return "none";
    if (m.size === 3 && !m.copy && f.puffed) return "puffed";
    if (!m.base && !KINDS[f.k].bug && f.last && f.last.id === id) return "rest"; // nobody does his own trick twice running
    if (m.again && (!f.last || f.last.size < 2)) return "nothing";
    if ((m.meet || m.copy) && !d.l) return "nothing";
    if (m.copy && d.l.size === 3 && f.puffed) return "puffed";
    return "";
  }
  const legal = (s, i) => s.f[i].moves.filter((id) => !barred(s, i, id));

  // The lantern move id would hang for side i right now.
  function lantern(s, i, id) {
    const f = s.f[i], d = s.f[1 - i], m = MOVES[id];
    let size = m.size, pow = m.pow, wait = m.size, extra = 0;
    if (m.again) { size = f.last.size; pow = Math.floor(f.last.pow * 0.75); wait = Math.max(1, size - 1); }
    if (m.meet) { size = d.l.size; wait = Math.max(1, Math.ceil((d.l.due - s.t) / BEAT)); }
    if (m.copy) { size = d.l.size; pow = d.l.pow; wait = d.l.size; }
    if (m.crumbs) for (let n = beadOf(s.t) + 1; n <= beadOf(s.t) + 4; n++) { const q = moteAt(s, n); if (q.x === "spark" || (i ? q.s1 : q.s0)) extra += 5; }
    wait += f.slow - f.soon - (f.use.head > 0 ? 1 : 0);
    let due = s.t + wait * BEAT;
    if (m.meet && !f.slow && d.l.due > s.t) { due = d.l.due; wait = Math.max(1, Math.ceil((due - s.t) / BEAT)); } // on his bead, exactly
    if (wait < 1) { pow += 3 * (1 - wait); wait = 1; due = s.t + BEAT; } // sooner than the next bead is not possible, so it hits harder
    return { id, size, pow: pow + extra, wait, hung: s.t, due, no: 0, aim: d.l ? d.l.no : 0, pushed: 0, reps: m.twice ? 1 : 0 };
  }
  function place(s, i, L) {
    const f = s.f[i], d = s.f[1 - i];
    L.no = ++s.no; f.l = L;
    if (d.l && !d.l.aim) d.l.aim = L.no;
  }
  function hang(s, i, id) {
    const f = s.f[i], m = MOVES[id], L = lantern(s, i, id);
    if (m.crumbs) for (let n = beadOf(s.t) + 1; n <= beadOf(s.t) + 4; n++) { if (moteAt(s, n).x === "spark") mark(s, n, "x", ""); mark(s, n, i ? "s1" : "s0", 0); }
    if (f.use.head > 0) f.use.head--;
    f.soon = 0; f.slow = 0;
    place(s, i, L);
    f.prev = f.last; f.last = { id, size: L.size, pow: m.copy || m.again ? L.pow : m.pow };
    f.puffed = L.size >= 3 ? 1 : 0; f.hangs++;
    if (i) f.stung = 0; // until he is hit again
    return L;
  }

  function hurt(s, i, n, why) {
    const f = s.f[i];
    if (n <= 0) return 0;
    f.hp -= n; if (i) f.stung = 1;
    log(s, { type: "hurt", side: i, n, why });
    if (f.hp <= 0 && f.use.wind > 0) { f.use.wind--; f.hp = 1; log(s, { type: "wind", side: i }); }
    return n;
  }
  function heal(s, i, n, why) { const f = s.f[i], k = Math.min(n, f.max - f.hp); if (k > 0 && f.hp > 0) { f.hp += k; log(s, { type: "heal", side: i, n: k, why }); } }
  // A lantern that is dragged or hurried takes its paper twin along, so that neither gives itself away.
  function shift(L, beads) {
    for (const q of [L, L.ghost]) if (q) { q.due += beads * BEAT; q.wait += beads; }
    if (L.ghost && L.ghost.clue.mark) L.ghost.clue = { ...L.ghost.clue, mark: L.ghost.clue.mark + beads * BEAT };
  }
  function push(s, i, beads, why) { const L = s.f[i].l; if (s.f[i].k === "wisp") return; shift(L, beads); L.pushed += beads; log(s, { type: "push", side: i, beads, why }); }
  const tech = (s, id) => log(s, { type: "tech", id });

  // The rival's lantern goes up when he is free and no longer dark.
  const rivalDue = (s) => !s.f[1].l && s.f[1].dark <= s.t;
  // A running clock: on to the tick `end`, hanging and landing whatever falls due on the way.
  function runTo(s, end) {
    for (let guard = 0; s.over === null && guard < 400; guard++) {
      if (rivalDue(s)) { rivalHang(s); continue; }
      const up = s.f[1].l ? Infinity : s.f[1].dark, down = nextLanding(s);
      if (Math.min(up, down) > end) break;
      if (up < down) s.t = up; else land(s);
    }
    if (s.over === null) { s.t = Math.max(s.t, end); if (rivalDue(s)) rivalHang(s); }
  }
  const nextLanding = (s) => Math.min(s.f[0].l ? s.f[0].l.due : Infinity, s.f[1].l ? s.f[1].l.due : Infinity);
  // Moves the clock to the next landing and settles it. Returns which sides landed: [bool, bool].
  function land(s) {
    const t = nextLanding(s);
    s.t = Math.max(s.t, t);
    const up = s.f.map((f) => !!f.l && f.l.due - t <= T.window), L = s.f.map((f, i) => (up[i] ? f.l : null)), n = beadOf(t), under = moteAt(s, n);
    const before = [s.f[0].hp, s.f[1].hp], guarded = [s.f[0].guard, s.f[1].guard];
    for (const i of [0, 1]) if (up[i]) L[i].due = t;
    const won = up[0] && up[1] ? eater(s, L[0], L[1]) : -1, eaten = [won === 1, won === 0];
    if (won >= 0 && L[0].size === L[1].size && !MOVES[L[won].id].eats) s.f[won].use.mouth--; // a tie that a big mouth settled
    const dmg = [0, 1].map((i) => (up[i] && !eaten[i] ? harm(s, i, L[i]) : 0));
    const lit = [0, 1].map((i) => (up[i] ? facing(s, i, L[i]) : 0));
    log(s, { type: "land", t, bead: n, mote: under.x, sides: [0, 1].filter((i) => up[i]).map((i) => ({ side: i, id: L[i].id, size: L[i].size, dmg: dmg[i], eaten: eaten[i], glow: lit[i] })) });
    for (const i of [0, 1]) if (up[i]) { s.f[i].l = null; s.f[i].dark = t + s.f[i].lag; s.f[i].run++; s.f[1 - i].run = 0; }
    for (const i of [0, 1]) if (up[i]) {
      const me = s.f[i], d = s.f[1 - i];
      // a heart of the other bug under your feet
      const h = moteAt(s, n)[i ? "h0" : "h1"];
      if (h) { mark(s, n, i ? "h0" : "h1", 0); hurt(s, i, T.heart + d.plus, "heart"); if (i) tech(s, "heart"); }
    }
    for (const i of [0, 1]) if (up[i]) {
      const me = s.f[i], d = s.f[1 - i], m = MOVES[L[i].id];
      if (me.k === "rose") mark(s, n + 1, i ? "h1" : "h0", 1);
      if (eaten[i]) {
        log(s, { type: "swallow", side: 1 - i });
        if (i) { tech(s, "swallow"); if (L[i].pushed) tech(s, "drag"); }
        if (count(d, "spit")) { if (hurt(s, i, (L[i].pow + me.plus) * 2 * count(d, "spit"), "spit") && i) tech(s, "spit"); }
        continue;
      }
      const strikes = 1 + (L[i].id === "blink" && !stale(s, i, L[i]) ? count(me, "echo") : 0);
      let dealt = 0;
      for (let k = 0; k < strikes; k++) {
        if (dmg[i] >= T.big && d.use.back > 0) { d.use.back--; log(s, { type: "back", side: 1 - i }); continue; }
        dealt += hurt(s, 1 - i, dmg[i], "flash");
      }
      if (guarded[1 - i]) d.guard = 0;
      if (!i) {
        if (L[i].size === 1 && lit[i] >= 2 && m.base) tech(s, "bright");
        if (dealt >= 20) tech(s, "big");
        if (me.run === 2) tech(s, "double");
      }
      if (dealt > 0) {
        if (d.k === "snow" && d.l && d.l.due - t > BEAT) { shift(d.l, -1); log(s, { type: "soon", side: 1 - i }); }
        for (let k = 0; k < Math.min(40, count(me, "embers") * strikes); k++) mark(s, n + 2 + k, i ? "s1" : "s0", 1); // farther than anybody can hang
        if (L[i].id === "blink" && d.l && !d.l.hooked && count(me, "hook")) {
          d.l.hooked = 1; d.l.pow = Math.max(0, d.l.pow - (count(me, "hook") - 1)); push(s, 1 - i, 1, "hook");
        }
        if (me.k === "spider" && d.l && d.l.pushed < 1) push(s, 1 - i, 1, "web");
      }
      if (m.soon) { me.soon += m.soon; log(s, { type: "soon", side: i }); }
      if (m.heal) heal(s, i, m.heal, "kiss");
      if (m.sip) heal(s, i, Math.min(6, Math.floor(dealt / 2)), "gulp");
      if (m.slide && d.l && d.l.pushed < 1 + count(me, "hook")) push(s, 1 - i, 1, "slide");
      if (m.snow) { d.slow += m.snow; log(s, { type: "slow", side: 1 - i }); }
      if (m.nibble && d.l && d.l.size > 1) { for (const q of [d.l, d.l.ghost]) if (q) { q.size = Math.max(1, q.size - 1); q.pow = Math.max(0, q.pow - 4); } log(s, { type: "nibble", side: 1 - i, size: d.l.size }); }
      if (m.knit) { me.guard = 1; log(s, { type: "guard", side: i }); }
      if (m.dust) { for (const k of [1, 2]) mark(s, n + k, i ? "h1" : "h0", 1); log(s, { type: "dust", side: i, beads: [n + 1, n + 2] }); }
      if (m.puff) { let k = 0; for (let b = n; b <= n + 40; b++) if (moteAt(s, b)[i ? "h1" : "h0"]) { mark(s, b, i ? "h1" : "h0", 0); k++; } if (k) hurt(s, 1 - i, k * (T.heart + 1), "puff"); }
      if (m.drift) { const was = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => moteAt(s, n + k).x); was.forEach((x, k) => mark(s, n + 2 + k, "x", x)); mark(s, n + 1, "x", ""); log(s, { type: "drift", side: i }); }
      if (m.polish) { for (let k = 1; k <= 6; k++) if (moteAt(s, n + k).x === "moth") { mark(s, n + k, "x", ""); mark(s, n + k, i ? "s1" : "s0", 1); } log(s, { type: "polish", side: i }); }
      if (m.moths) { for (const k of [1, 2]) mark(s, n + k, "x", "moth"); log(s, { type: "moths", side: i, beads: [n + 1, n + 2] }); }
      if (m.douse) { for (let k = 1; k <= 6; k++) { const q = moteAt(s, n + k); if (q.x === "spark" || q.x === "star") mark(s, n + k, "x", ""); mark(s, n + k, i ? "s0" : "s1", 0); } log(s, { type: "douse", side: i }); }
      if (m.wrap) { d.puffed = 1; log(s, { type: "wrap", side: 1 - i }); }
      if (L[i].size >= 3) { const late = count(me, "torn") + (me.k === "gold" ? 1 : 0); if (late) { d.slow += late; log(s, { type: "slow", side: 1 - i }); } }
    }
    // the ones that flash twice go straight back up
    for (const i of [1, 0]) if (up[i] && L[i].reps > 0 && !eaten[i]) {
      place(s, i, { ...L[i], wait: 1, hung: t, due: t + BEAT, aim: s.f[1 - i].l ? s.f[1 - i].l.no : 0, pushed: 0, reps: L[i].reps - 1, ghost: undefined });
      log(s, { type: "echo", side: i });
    }
    // night: nobody stays out for ever
    if (n >= T.night) { const d = 1 + Math.floor((n - T.night) / 2); for (const i of [0, 1]) { s.f[i].use.wind = 0; hurt(s, i, d, "night"); } }
    for (const k in s.marks) if (+k < n) delete s.marks[k];
    if (s.f[0].hp <= 0 || s.f[1].hp <= 0) {
      const [a, b] = s.f;
      s.over = a.hp > 0 ? 0 : b.hp > 0 ? 1 : before[1] > before[0] ? 1 : 0; // both down: whoever was better off
      log(s, { type: "over", win: s.over });
    }
    return up;
  }

  // Fire your own lantern now, as bright as it has become. Needs one bead of hanging.
  function canLetGo(s, i) { const L = s.f[i].l; return !!L && s.t - L.hung >= BEAT && L.due - s.t > T.window; }
  function letGo(s, i) {
    if (!canLetGo(s, i)) return false;
    const L = s.f[i].l, size = Math.min(L.size, Math.floor((s.t - L.hung) / BEAT));
    L.pow = Math.round((L.pow * size) / L.size); L.size = size; L.due = s.t; L.reps = 0;
    log(s, { type: "letgo", side: i, size });
    return true;
  }
  // His lantern turns on him: it goes out and he takes what it would have done. He has to hang another.
  function canSnatch(s, i) { const f = s.f[i], d = s.f[1 - i]; return f.use.snatch > 0 && !f.l && !!d.l && s.over === null; }
  function snatch(s, i) {
    if (!canSnatch(s, i)) return false;
    const f = s.f[i], d = s.f[1 - i], n = d.l.pow + d.plus;
    d.l = null; d.dark = s.t + d.lag; f.use.snatch--;
    log(s, { type: "snatch", side: i, n });
    hurt(s, 1 - i, n, "snatch");
    if (d.hp <= 0) { s.over = i; log(s, { type: "over", win: i }); }
    return true;
  }
  function broom(s, i) {
    const f = s.f[i]; if (f.use.broom <= 0) return false;
    f.use.broom--; const n = beadOf(s.t);
    for (let k = 1; k <= 3; k++) mark(s, n + k, i ? "s1" : "s0", 1);
    log(s, { type: "broom", side: i, beads: [n + 1, n + 2, n + 3] });
    return true;
  }

  // ---- thinking
  // How good a fight looks for side i.
  function worth(s, i) {
    const a = s.f[i], b = s.f[1 - i];
    if (s.over !== null) return s.over === i ? 500 + a.hp : -500 - b.hp;
    let v = a.hp - b.hp;
    for (const j of [0, 1]) { const L = s.f[j].l; if (L) v += ((j === i ? 0.6 : -0.6) * harm(s, j, L)) / (1 + (0.4 * (L.due - s.t)) / BEAT); }
    return v + 2 * (a.soon - b.soon) + 2 * (b.slow - a.slow) - a.puffed + b.puffed + 3 * (a.guard - b.guard);
  }
  // Whose choice it is: the rival first, so that you have seen it. -1: nobody's, the clock runs.
  const turnOf = (s) => (!s.f[1].l ? 1 : !s.f[0].l ? 0 : -1);
  function value(s, me, depth, lo, hi) {
    let who;
    for (let guard = 0; s.over === null && (who = turnOf(s)) < 0 && guard < 99; guard++) land(s);
    if (s.over !== null || depth <= 0) return worth(s, me);
    const max = who === me; let best = max ? -1e9 : 1e9;
    for (const id of legal(s, who)) {
      const c = copy(s); hang(c, who, id);
      const v = value(c, me, depth - 1, lo, hi);
      if (max) { if (v > best) best = v; if (best > lo) lo = best; } else { if (v < best) best = v; if (best < hi) hi = best; }
      if (lo >= hi) break;
    }
    return best;
  }
  // Every move of side i with how good it looks, looking `depth` choices ahead.
  function think(s, i, depth = 2) {
    return legal(s, i).map((id) => { const c = copy(s); hang(c, i, id); return { id, v: value(c, i, depth - 1, -1e9, 1e9) }; });
  }
  // What the rival does. Sometimes it follows its habit without thinking; with a sharper rival that happens less.
  function rivalPick(s) {
    const f = s.f[1], ids = legal(s, 1), K = KINDS[f.k], r = (k) => hash(s.seed, f.hangs, k);
    if (f.moves.length === 2 && !f.hangs && ids.includes("blaze")) return "blaze"; // the first fight anybody has begins with his big one, so that there is something to hit
    if (r(1) < f.drop) {
      const w = ids.map((id) => K.habit[id] || 1);
      let x = r(2) * w.reduce((a, b) => a + b, 0), k = 0;
      while (k < ids.length - 1 && (x -= w[k]) > 0) k++;
      return ids[k];
    }
    let best = ids[0], high = -Infinity;
    think(s, 1, f.depth).forEach((q, k) => { const v = q.v + 1.2 * (K.habit[q.id] || 0) * 0.3 + r(10 + k) * 1.5; if (v > high) { high = v; best = q.id; } });
    return best;
  }

  // ---- lies. A liar hangs a paper lantern beside the real one. Which is real follows one rule for each kind of bug,
  // from nothing but the clue: things that could be seen at the moment he hung them.
  // was: the size of his flash before; hungry: half his health or less; stung: hit since he last hung; turn: an even or odd lie; mark: the bead with something on it.
  function clueFor(s, a, b) {
    const f = s.f[1], x = moteAt(s, beadOf(a.due)).x, y = moteAt(s, beadOf(b.due)).x;
    return { was: f.last ? f.last.size : 0, hungry: f.hp * 2 <= f.max ? 1 : 0, stung: f.stung ? 1 : 0, turn: f.lies % 2, mark: x && !y ? a.due : y && !x ? b.due : 0 };
  }
  function realOne(kind, clue, a, b) {
    const near = a.due <= b.due ? a : b, far = near === a ? b : a, like = (q, other) => q.size === clue.was && other.size !== clue.was;
    switch (kind) {
      case "peach": return clue.hungry ? near : far;
      case "ice": return like(a, b) ? b : like(b, a) ? a : near;
      case "rose": return clue.turn ? far : near;
      case "snow": return like(a, b) ? a : like(b, a) ? b : far;
      case "gold": return clue.stung ? near : far;
      case "wisp": return far;
      case "spider": return clue.mark === a.due ? a : clue.mark === b.due ? b : near;
      default: return null;
    }
  }
  function rivalHang(s) {
    const f = s.f[1], id = rivalPick(s), L = lantern(s, 1, id);
    let ghost = null;
    if (f.sly && f.hangs % (f.sly > 1 ? 2 : 3) === 1) {
      const fakes = legal(s, 1).map((q) => lantern(s, 1, q)).filter((g) => g.due !== L.due && g.size !== L.size && realOne(f.k, clueFor(s, L, g), L, g) === L);
      if (fakes.length) { const g = fakes[Math.floor(hash(s.seed, f.hangs, 5) * fakes.length)]; ghost = { id: g.id, size: g.size, wait: g.wait, pow: g.pow, due: g.due, clue: clueFor(s, L, g) }; }
    }
    const real = hang(s, 1, id);
    if (ghost) { real.ghost = ghost; f.lies++; }
    log(s, { type: "hang", side: 1, lanterns: shown(s, 1), clue: ghost ? ghost.clue : null });
  }
  // The lanterns of a side as they are shown: one, or two that nobody is told apart, the near one first.
  function shown(s, i) {
    const L = s.f[i].l; if (!L) return [];
    const face = (q) => ({ id: q.id, size: q.size, wait: q.wait, due: q.due });
    return (L.ghost && L.ghost.due > s.t ? [face(L), face(L.ghost)] : [face(L)]).sort((a, b) => a.due - b.due || a.size - b.size);
  }
  // What the player's move would do if nothing new were hung against it. as: which shown lantern to believe.
  function foresee(s, id, as) {
    const c = copy(s); c.log = [];
    const g = c.f[1].l && c.f[1].l.ghost;
    if (g && as !== undefined) { const q = shown(s, 1)[as]; if (q.due === g.due && q.size === g.size) Object.assign(c.f[1].l, g, { no: c.f[1].l.no }); c.f[1].l.ghost = undefined; }
    if (id !== null) hang(c, 0, id);
    const me = c.f[0].l, out = { id, size: me.size, wait: Math.max(0, Math.ceil((me.due - s.t) / BEAT)), dmg: 0, eaten: false, eats: false, took: 0, heal: 0, hisFirst: false, win: false, lose: false };
    const no = me.no;
    for (let k = 0; k < 8 && c.over === null && c.f[0].l && c.f[0].l.no === no; k++) {
      const hisDue = c.f[1].l ? c.f[1].l.due : Infinity, mine = c.f[0].l.due;
      const from = c.log.length, up = land(c);
      if (!up[0] && hisDue < mine) out.hisFirst = true;
      for (const e of c.log.slice(from)) {
        if (e.type === "hurt") { if (e.side === 0) out.took += e.n; else if (up[0]) out.dmg += e.n; }
        if (e.type === "heal" && e.side === 0) out.heal += e.n;
        if (e.type === "swallow") out[e.side === 0 ? "eats" : "eaten"] = true;
      }
    }
    out.win = c.over === 0; out.lose = c.over === 1;
    // yours has landed and his is still on the string: what it will do is said too, so that no button looks free
    out.later = c.over === null && c.f[1].l && !c.f[0].l ? harm(c, 1, c.f[1].l) : 0;
    return out;
  }

  // ---- the climb: one run's fights, as plain data in this.d. book: what stays between runs.
  const freshBook = () => ({ v: 1, fought: 0, short: 0, open: {}, seen: {}, tells: {}, climbMost: 0, doorMost: 0, runs: [], best: null, dared: {}, swap: {}, start: "", night: "", dares: {} });
  const isNum = (v) => Number.isFinite(v) && v >= 0 && v < 1e9;
  const isSeed = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const flags = (v, among) => Object.fromEntries(Object.keys(isObj(v) ? v : {}).filter((k) => Object.hasOwn(among, k) && v[k]).map((k) => [k, 1]));
  const counts = (v, among) => Object.fromEntries(Object.keys(isObj(v) ? v : {}).filter((k) => Object.hasOwn(among, k) && isNum(v[k]) && v[k] >= 1).map((k) => [k, Math.floor(v[k])]));
  const known = (v, among) => (typeof v === "string" && Object.hasOwn(among, v) ? v : "");
  function cleanEntry(e) {
    if (!isObj(e) || !FLIES.includes(e.fly) || !isSeed(e.seed)) return null;
    const n = (v) => (isNum(v) ? Math.floor(v) : 0);
    return {
      key: typeof e.key === "string" ? e.key.slice(0, 40) : `${e.seed}`, seed: e.seed, fly: e.fly, at: n(e.at), score: n(e.score), wins: n(e.wins), points: n(e.points), cards: counts(e.cards, CARDS),
      by: known(e.by, KINDS), news: (Array.isArray(e.news) ? e.news : []).filter((k) => known(k, UNLOCKS)).slice(0, 30), door: e.door ? 1 : 0, live: e.live ? 1 : 0,
      lesson: Math.min(2, n(e.lesson)), had: (Array.isArray(e.had) ? e.had : []).filter((k) => known(k, UNLOCKS)).slice(0, 40), moves: (Array.isArray(e.moves) ? e.moves : []).filter((k) => known(k, MOVES)).slice(0, 5),
      start: known(e.start, CARDS), night: known(e.night, NIGHTS), dares: counts(e.dares, DARES),
      when: Number.isFinite(e.when) && e.when >= 0 && e.when < 1e14 ? Math.floor(e.when) : 0, // milliseconds fit
    };
  }
  function cleanBook(raw) {
    const b = freshBook(), r = isObj(raw) ? raw : {};
    for (const k of ["fought", "short", "climbMost", "doorMost"]) if (isNum(r[k])) b[k] = Math.floor(r[k]);
    b.open = flags(r.open, UNLOCKS); b.seen = flags(r.seen, TECHNIQUES); b.tells = flags(r.tells, KINDS);
    b.runs = (Array.isArray(r.runs) ? r.runs : []).map(cleanEntry).filter(Boolean).slice(0, 50);
    b.best = cleanEntry(r.best);
    for (const [k, v] of Object.entries(isObj(r.dared) ? r.dared : {}).slice(0, 60)) if (isNum(v)) b.dared[k.slice(0, 60)] = Math.floor(v);
    for (const k of FLIES) if (isObj(r.swap) && KINDS[k].own.includes(r.swap[k])) b.swap[k] = r.swap[k];
    b.start = known(r.start, CARDS); b.night = known(r.night, NIGHTS); b.dares = counts(r.dares, DARES);
    return b;
  }
  // The small door on the title: after the first fight anybody has had, or after five flights that never got there.
  const doorOpen = (book) => book.fought > 0 || book.short >= 5;
  const flightEnded = (book, lantern) => { if (!book.fought && lantern < 20) book.short++; };
  // Writes through write(text). If there is no room, older runs are dropped until it fits. write throws when full.
  function store(book, write, wrap = (b) => b) {
    for (const keep of [50, 20, 5, 0]) {
      try { if (book.runs.length > keep) book.runs.length = keep; write(JSON.stringify(wrap(book))); return true; } catch { /* try again with less */ }
    }
    return false;
  }
  // What the player's five buttons are: swap says which of the two own moves gives way to the third.
  function movesFor(fly, book) {
    const own = KINDS[fly].own.slice(), out = book.swap[fly], k = own.indexOf(out);
    if (k >= 0 && book.open[`swap_${fly}`]) own[k] = KINDS[fly].extra;
    return BASE.concat(own);
  }

  class Climb {
    // o: seed, fly, at (lantern reached), score, door, revived (the second chance is spent), and for a past run to fly again: replay (an entry of the history).
    constructor(o = {}, book = freshBook()) {
      this.book = book; this.events = []; this.spare = 0;
      if (o.data) { this.d = o.data; return; }
      const p = o.replay ? cleanEntry(o.replay) : null, fly = p ? p.fly : FLIES.includes(o.fly) ? o.fly : "lime";
      const had = p ? p.had : Object.keys(book.open), has = (k) => had.includes(k), door = p ? p.door : o.door ? 1 : 0;
      const at = p ? p.at : isNum(o.at) ? Math.floor(o.at) : 20, score = p ? p.score : isNum(o.score) ? Math.floor(o.score) : 0;
      const start = p ? p.start : has("start") && CARDS[book.start] && !CARDS[book.start].open ? book.start : "";
      const night = p ? p.night : book.night && has(book.night) ? book.night : "";
      const seed = (p ? p.seed : isNum(o.seed) ? o.seed : 1) >>> 0;
      // every run has its own line in the history, also one that is flown a second time
      const base = `${seed}-${o.key ?? `${fly}${at}`}`.slice(0, 36); let key = base;
      for (let n = 2; book.best?.key === key || book.runs.some((e) => e.key === key); n++) key = `${base}.${n}`;
      this.d = {
        v: 1, key, seed, fly, moves: p && p.moves.length === 5 ? p.moves : movesFor(fly, book), at: door ? 0 : at, score: door ? 0 : score, door,
        lesson: p ? p.lesson : Math.min(2, book.fought), had, start, night, dares: p ? p.dares : has("dares") ? counts(book.dares, DARES) : {},
        wins: 0, points: door ? 0 : score, sparks: 0, hp: T.hp, cards: start ? { [start]: 1 } : {}, knots: start && CARDS[start].kind === "turns" ? 1 : 0, live: 0, liveWins: 0,
        stage: "meet", rivals: [], rival: null, fight: null, offer: null, held: "", out: [], used: { reroll: 0, banish: 0 }, revived: o.revived ? 1 : 0, news: [], by: "", used2: {}, moment: "", tricked: 0, held2: 0,
      };
      this._meet();
    }
    get stage() { return this.d.stage; }
    get fight() { return this.d.fight; }
    get sight() { return this.d.had.includes("see") ? 8 : 5; }
    get beadSeconds() { return Math.max(T.quick, T.slow - T.quicker * this.d.liveWins); }
    get loose() { return Math.min(T.knots, this.d.knots); }
    canRun() { return !this.d.live && this.d.knots >= T.knots && (this.d.stage === "meet" || this.d.stage === "pick"); }
    has(k) { return this.d.had.includes(k); }
    _emit(e) { this.events.push(e); }
    _drain() {
      const s = this.d.fight; if (!s || !s.log) return;
      for (const e of s.log.splice(0)) {
        // what hit you last, for the end card: his move, or the other thing that did it
        if (e.type === "land") this._his = e.sides.find((q) => q.side === 1)?.id || this._his;
        if (e.type === "hurt" && e.side === 0) this.d.blow = e.why === "flash" ? this._his || "" : e.why;
        if (e.type === "tech") this._technique(e.id); else this.events.push(e);
      }
    }
    _unlock(id) { if (this.book.open[id]) return; this.book.open[id] = 1; this.d.news.push(id); this._emit({ type: "unlock", id }); }
    _technique(id) {
      const first = !this.book.seen[id]; this.book.seen[id] = 1; this._emit({ type: "tech", id, first });
      if (id === "swallow") this._unlock("reroll");
      if (id === "bright") this._unlock("snatch");
      if (id === "double") this._unlock("broom");
    }

    // ---- who is next
    _rival(w, alt) {
      const d = this.d, D = d.dares, first = d.lesson === 0 && w === 0;
      const order = FLIES.filter((k) => k !== d.fly).map((k, i) => [hash(d.seed, i, 21), k]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
      let k = order[(w - Math.floor((w + 1) / 4) + alt * 2) % order.length];
      if (w % 4 === 3) k = BUGS[(Math.floor(w / 4) + alt) % BUGS.length];
      if (first || (d.lesson === 1 && w === 0)) k = "moth";
      const R = (q) => hash(d.seed, w, alt, q);
      // soft at first, so that a beginner gets far enough to see the string come loose; then it climbs without end
      let hp = Math.round((34 + 1.4 * w + 0.27 * Math.min(w, 10) ** 2 + 3.5 * Math.max(0, w - 10)) * (KINDS[k].bug ? 1.05 : 1)), plus = w < 3 ? -2 : w < 7 ? -1 : Math.floor((w - 4) / 4);
      if (w >= 14) { hp += Math.round(Math.pow(1.13, w - 14) * 6); plus += Math.floor(Math.pow(1.1, w - 14)); }
      const twist = [];
      for (let n = 0; n < Math.floor((w - 1) / 4) && w >= 5; n++) twist.push(Object.keys(TWISTS)[Math.floor(hash(d.seed, n, 33) * 4)]);
      const c = {}, give = (id) => { c[id] = (c[id] || 0) + 1; };
      const deck = ["gold", "lamp", "embers", "head", "echo", "back", "mouth", "hook", "eyes", "torn"];
      for (let n = 0; n < (w >= 6 ? Math.floor((w - 4) / 2) : 0) + (D.crowd || 0); n++) give(deck[Math.floor(hash(d.seed, n, alt, 41) * deck.length)]);
      let sly = w >= 4 && !KINDS[k].bug ? 1 : w >= 4 && k !== "moth" ? 1 : 0;
      for (const t of twist) { if (t === "quick") give("head"); if (t === "thick") hp = Math.round(hp * 1.2); if (t === "nasty") plus++; if (t === "sly") sly++; }
      for (let n = 0; n < (D.early || 0); n++) give("head");
      hp = Math.round(hp * (1 + 0.15 * (D.thick || 0))); plus += D.sharp || 0; if (D.sly && k !== "lime" && k !== "moth") sly += D.sly;
      if (k === "lime" || k === "moth") sly = 0;
      let drop = Math.max(0.03, 0.9 - 0.08 * w), depth = w < 6 ? 1 : w < 10 ? 2 : 3;
      if (first) { hp = 38; plus = 0; drop = 0.55; depth = 1; } else if (d.lesson === 1 && w === 0) { hp = 40; plus = -1; drop = 0.62; }
      return { k, hp, plus, drop, depth, sly, cards: c, twist, pick: Math.floor(R(3) * 1e9) };
    }
    _meet() {
      const d = this.d, two = d.had.includes("choose") && d.wins > 0;
      d.rivals = two ? [this._rival(d.wins, 0), this._rival(d.wins, 1)] : [this._rival(d.wins, 0)];
      if (two && d.rivals[0].k === d.rivals[1].k) d.rivals.pop();
      d.stage = "meet";
      this._emit({ type: "meet", rivals: d.rivals, lantern: d.at + d.wins });
    }
    // Starts the fight against rival number i of those waiting.
    start(i = 0) {
      const d = this.d; if (d.stage !== "meet" || !d.rivals[i]) return false;
      d.rival = d.rivals[i]; d.stage = "fight"; d.used2 = {}; d.moment = ""; d.tricked = 0; d.blow = ""; this._his = "";
      const R = d.rival, lesson = d.wins === 0 ? d.lesson : 2;
      const moves = lesson === 0 ? ["blink", "blaze"] : lesson === 1 ? ["blink", "glow", "blaze"] : d.moves;
      const me = fighter(d.fly, { hp: d.hp, max: T.hp, moves, c: d.cards, letgo: d.knots >= T.loose ? 1 : 0, breath: T.breaths, lag: d.live ? T.rest : 0 });
      // the Moth of the first two fights anybody has does nothing clever
      const plain = lesson === 0 ? ["flap", "blaze"] : lesson === 1 && R.k === "moth" ? ["flap", "thud", "blaze"] : undefined;
      const him = fighter(R.k, { hp: R.hp, plus: R.plus, moves: plain, c: R.cards, drop: R.drop, depth: R.depth, sly: R.sly, lag: d.live ? T.lag : 0 });
      d.fight = fight(me, him, { seed: Math.floor(hash(d.seed, d.wins, 7, R.pick) * 4294967296), motes: lesson === 2, stars: this.has("star"), night: d.night });
      d.held2 = 0;
      this._emit({ type: "start", rival: R, lesson, lantern: d.at + d.wins });
      rivalHang(d.fight);
      this._drain();
      return true;
    }

    // ---- choosing. Each returns true if it did something.
    // Is the player's lantern slot free, so that a flash can be hung?
    free() { const s = this.d.fight; return this.d.stage === "fight" && !!s && !s.f[0].l && (this.d.live ? s.f[0].dark <= s.t : !!s.f[1].l); }
    choose(id) {
      if (!this.free() || barred(this.d.fight, 0, id)) return false;
      const s = this.d.fight;
      if (!MOVES[id].base) this.d.used2[id] = 1;
      this.d.held2 = 0; this.d.moment = ""; this.d.tricked = 0;
      hang(s, 0, id);
      this._emit({ type: "hang", side: 0, lanterns: shown(s, 0) });
      this._go();
      return true;
    }
    // In turns, when the game stopped to offer Let Go: do not.
    wait() { if (this.d.moment !== "letgo") return false; this.d.moment = ""; this._go(); return true; }
    canLetGo() { const s = this.d.fight; return this.d.stage === "fight" && (this.d.live ? true : this.d.moment === "letgo") && canLetGo(s, 0); }
    letGo() {
      if (!this.canLetGo()) return false;
      const s = this.d.fight;
      if (!this.d.live) s.f[0].use.letgo--;
      letGo(s, 0); this.d.moment = ""; this.d.held2 = 0;
      land(s); this._go();
      return true;
    }
    canSnatch() { return this.free() && !this.d.tricked && canSnatch(this.d.fight, 0); }
    snatch() {
      if (!this.canSnatch()) return false;
      const s = this.d.fight; snatch(s, 0); this.d.tricked = 1; this.d.moment = ""; this._drain(); this._technique("snatch"); this._go(); return true;
    }
    // One trick a turn, so that a turn is never more than two taps.
    canBroom() { return this.free() && !this.d.tricked && this.d.fight.f[0].use.broom > 0; }
    broom() { if (!this.canBroom()) return false; broom(this.d.fight, 0); this.d.tricked = 1; this._drain(); return true; }
    // Live only: the clock stands until your next flash. Only with a free slot, or there would be no next flash to end it.
    canBreathe() { return this.free() && !!this.d.live && !this.d.held2 && this.d.fight.f[0].use.breath > 0; }
    breath() { const s = this.d.fight; if (!this.canBreathe()) return false; s.f[0].use.breath--; this.d.held2 = 1; this._emit({ type: "breath", left: s.f[0].use.breath }); return true; }
    get holding() { return !!this.d.held2; }

    // Runs on until there is something for the player to do (turns), or just deals with what is due (live).
    _go() {
      const d = this.d, s = d.fight;
      if (d.live) runTo(s, s.t);
      else for (let guard = 0; s.over === null && guard < 400; guard++) {
        if (!s.f[1].l) rivalHang(s);
        if (!s.f[0].l) break;
        const up = land(s);
        if (s.over === null && up[1] && !up[0] && s.f[0].use.letgo > 0 && canLetGo(s, 0)) { if (!s.f[1].l) rivalHang(s); d.moment = "letgo"; this._emit({ type: "moment", what: "letgo" }); break; }
      }
      this._drain();
      if (s.over !== null) this._finish();
    }
    // Moves a running clock on by whole ticks. The same as ticking one by one.
    advance(ticks) {
      const d = this.d, s = d.fight;
      if (d.stage !== "fight" || !d.live || d.held2 || !(ticks > 0)) return false;
      runTo(s, s.t + Math.floor(ticks));
      this._drain();
      if (s.over !== null) this._finish();
      return true;
    }
    // Real seconds in, fixed ticks out.
    update(seconds) {
      if (this.d.stage !== "fight" || !this.d.live || this.d.held2) { this.spare = 0; return false; }
      this.spare += (Math.min(0.25, Math.max(0, seconds)) * BEAT) / this.beadSeconds;
      const n = Math.floor(this.spare); this.spare -= n;
      return n > 0 && this.advance(n);
    }

    // ---- what to show
    options() {
      const d = this.d, s = d.fight; if (d.stage !== "fight") return [];
      return s.f[0].moves.map((id) => {
        const why = barred(s, 0, id), m = MOVES[id], out = { id, name: m.name, line: m.line, why };
        if (why || !this.free() && !(d.live && !s.f[0].l)) return out; // while you are dark the numbers are there to read
        if (id === "blink" && s.f[0].last?.id === "blink") out.stale = 1;
        const two = shown(s, 1).length > 1;
        return Object.assign(out, foresee(s, id, two ? 0 : undefined), two ? { or: foresee(s, id, 1) } : null);
      });
    }
    view() {
      const d = this.d, s = d.fight; if (!s) return null;
      const n = beadOf(s.t), side = (i) => { const f = s.f[i], K = KINDS[f.k]; return { kind: f.k, name: K.name, hp: f.hp, max: f.max, glow: glowOf(f, s.t), puffed: f.puffed, soon: f.soon, slow: f.slow, guard: f.guard, last: (f.l ? f.prev : f.last)?.id || "", dark: !f.l && f.dark > s.t ? 1 : 0, lanterns: shown(s, i), use: { ...f.use }, cards: { ...f.c }, moves: f.moves.slice() }; };
      const beads = [];
      for (let k = n; k <= n + this.sight; k++) { const m = moteAt(s, k); beads.push({ n: k, x: m.x, heartMine: m.h0, heartHis: m.h1, sparkMine: m.s0 || (lampOn(s.f[0], k) ? 1 : 0), sparkHis: m.s1 || (lampOn(s.f[1], k) ? 1 : 0), night: k >= T.night ? 1 : 0, dusk: duskAt(k) }); }
      const him = side(1), K = KINDS[s.f[1].k];
      Object.assign(him, { likes: K.likes, passive: K.passive, tell: this.book.tells[s.f[1].k] ? K.tell : "", sly: s.f[1].sly, plus: s.f[1].plus, twist: d.rival.twist.slice(), clue: shown(s, 1).length > 1 ? { ...s.f[1].l.ghost.clue } : null });
      return { t: s.t, bead: s.t / BEAT, beads, me: side(0), him, moment: d.moment, holding: !!d.held2 };
    }

    // ---- after a fight
    _finish() {
      const d = this.d, s = d.fight, me = s.f[0], k = s.f[1].k, book = this.book;
      book.fought++; d.moment = ""; d.held2 = 0;
      if (s.over === 1) { d.stage = "over"; d.by = k; this._emit({ type: "lose", by: k, wins: d.wins, revive: !d.revived }); this._record(); return; }
      const clean = me.hp >= d.hp, points = 2 + (clean ? 1 : 0) + (d.live ? 1 : 0);
      const sparks = Math.floor((d.wins + 1) / (d.door ? 3 : 2)) - d.sparks;
      d.wins++; d.points += points; d.sparks += sparks;
      const loose = d.knots; d.knots++;
      if (d.door) book.doorMost = Math.max(book.doorMost, d.wins); else book.climbMost = Math.max(book.climbMost, d.wins);
      const level = Object.entries(d.dares).map(([q, v]) => `${q}${v}`).sort().join(" ");
      if (level) book.dared[level] = Math.max(book.dared[level] || 0, d.wins);
      this._emit({ type: "win", over: k, points, clean, sparks, lantern: d.at + d.wins });
      this._unlock("see");
      if (clean) this._unlock("hold");
      if (s.f[1].lies) { book.tells[k] = 1; this._unlock("banish"); }
      if (me.hp <= 8) this._unlock("wind");
      if (k === "wisp") this._unlock("star");
      if (k === "moth" && d.wins > 3) this._unlock("mothnight");
      if (k === "spider") this._unlock("downpour");
      if (d.wins >= 10) this._unlock("dares");
      if (d.live && ++d.liveWins >= 3) this._unlock("choose");
      if (KINDS[d.fly].own.concat(KINDS[d.fly].extra).filter((id) => d.used2[id]).length >= 2) this._unlock(`swap_${d.fly}`);
      d.hp = Math.min(T.hp, me.hp + Math.ceil((T.hp - me.hp) * 0.65) + 3); // a clean win is worth something, and no slow death sets in
      this._knot(loose);
      d.stage = "pick"; this._deal(0); this._record();
    }
    _knot(was) {
      const d = this.d;
      if (d.live || was >= T.knots) return;
      this._emit({ type: "knot", loose: this.loose, of: T.knots });
      if (was < T.loose && d.knots >= T.loose) this._emit({ type: "loose" });
      if (d.knots >= T.knots) this._emit({ type: "ready" });
    }
    _pool() { const d = this.d; return Object.keys(CARDS).filter((id) => (!CARDS[id].open || d.had.includes(id)) && !d.out.includes(id)); }
    // Three cards, never three of a kind, partners of what is held more often.
    _draw(have, salt) {
      const d = this.d, partner = (id) => Object.values(PAIRS).some((p) => p.needs.includes(id) && p.needs.some((q) => q !== id && d.cards[q]));
      let left = this._pool().filter((id) => !have.includes(id));
      if (have.length === 2 && CARDS[have[0]].kind === CARDS[have[1]].kind) left = left.filter((id) => CARDS[id].kind !== CARDS[have[0]].kind);
      const w = left.map((id) => (partner(id) ? 2.2 : 1) * (d.cards[id] ? 1.2 : 1));
      let x = hash(d.seed, d.wins, salt, have.length) * w.reduce((a, b) => a + b, 0), k = 0;
      while (k < left.length - 1 && (x -= w[k]) > 0) k++;
      return left[k];
    }
    _deal(salt) {
      const d = this.d, cards = d.held && this._pool().includes(d.held) ? [d.held] : [];
      while (cards.length < 3) { const id = this._draw(cards, 50 + salt); if (!id) break; cards.push(id); }
      d.offer = cards;
      this._emit({ type: "offer", cards: cards.slice() });
    }
    canReroll() { return this.d.stage === "pick" && this.has("reroll") && !this.d.used.reroll; }
    reroll() { if (!this.canReroll()) return false; this.d.used.reroll++; this._deal(1); return true; }
    canBanish() { return this.d.stage === "pick" && this.has("banish") && !this.d.used.banish && this._pool().length > 4; }
    banish(i) {
      const d = this.d; if (!this.canBanish() || !d.offer[i]) return false;
      d.used.banish++; d.out.push(d.offer[i]); if (d.held === d.offer[i]) d.held = "";
      const rest = d.offer.filter((_, k) => k !== i); d.offer[i] = this._draw(rest, 90);
      this._emit({ type: "banish", i, card: d.offer[i] }); return true;
    }
    canHold() { return this.d.stage === "pick" && this.has("hold") && !this.d.held; }
    hold(i) { const d = this.d; if (!this.canHold() || !d.offer[i]) return false; d.held = d.offer[i]; this._emit({ type: "hold", i, card: d.held }); return true; }
    pick(i) {
      const d = this.d; if (d.stage !== "pick" || !d.offer[i]) return false;
      const id = d.offer[i], had = Object.keys(PAIRS).filter((p) => PAIRS[p].needs.every((q) => d.cards[q]));
      d.cards[id] = (d.cards[id] || 0) + 1; if (d.held === id) d.held = "";
      this._emit({ type: "pick", id, n: d.cards[id] });
      for (const p in PAIRS) if (!had.includes(p) && PAIRS[p].needs.every((q) => d.cards[q])) { this._emit({ type: "pair", id: p }); this._unlock("spit"); }
      if (CARDS[id].kind === "turns") { const was = d.knots; d.knots++; this._knot(was); }
      d.offer = null; this._record(); this._meet();
      return true;
    }
    // Lets the string run, for the rest of this run. Only the player does this.
    letRun() {
      if (!this.canRun()) return false;
      this.d.live = 1; this._emit({ type: "live", seconds: this.beadSeconds }); this._unlock("start"); return true;
    }
    // The second chance: once a run, the lost fight starts again with full health.
    revive() {
      const d = this.d; if (d.stage !== "over" || d.revived) return false;
      d.revived = 1; d.hp = T.hp; d.by = ""; d.stage = "meet"; d.rivals = [d.rival];
      this._emit({ type: "revive" }); return this.start(0);
    }
    // ---- the history: one entry for this run, kept up to date
    entry(when = 0) {
      const d = this.d;
      return { key: d.key, seed: d.seed, fly: d.fly, at: d.at, score: d.score, wins: d.wins, points: d.points, cards: { ...d.cards }, by: d.by, news: d.news.slice(), door: d.door, live: d.live, lesson: d.lesson, had: d.had.slice(), moves: d.moves.slice(), start: d.start, night: d.night, dares: { ...d.dares }, when };
    }
    _record() {
      const b = this.book, k = b.runs.findIndex((e) => e.key === this.d.key), e = this.entry(k >= 0 ? b.runs[k].when : this.stamp || 0);
      if (k >= 0) b.runs[k] = e; else { b.runs.unshift(e); if (b.runs.length > 50) b.runs.length = 50; }
      if (!b.best || b.best.key === e.key || e.wins > b.best.wins || e.wins === b.best.wins && e.points > b.best.points) b.best = e;
    }

    // ---- saving. Plain data, small; a damaged one gives null and nothing else.
    save() { const d = this.d; return JSON.parse(JSON.stringify(d.fight ? { ...d, fight: { ...d.fight, log: [] } } : d)); }
    static load(raw, book = freshBook()) {
      try {
        const d = JSON.parse(JSON.stringify(raw));
        if (!sound(d)) return null;
        if (d.stage !== "fight") d.fight = null; // a fight that is over is not kept
        const g = new Climb({ data: d }, book);
        if (d.stage === "fight") { d.fight.log = []; g.options(); g.view(); copy(d.fight); }
        return g;
      } catch { return null; }
    }
  }

  // Is this a climb that can be gone on with? Every field is looked at.
  function sound(d) {
    const num = (...v) => v.every(isNum), ids = (a, among) => Array.isArray(a) && a.length < 80 && a.every((k) => known(k, among));
    const tally = (v, among) => isObj(v) && Object.entries(v).every(([k, n]) => known(k, among) && isNum(n) && n <= 1000);
    const rival = (r) => isObj(r) && known(r.k, KINDS) && num(r.hp, r.drop, r.depth, r.sly, r.pick) && Number.isFinite(r.plus) && r.depth <= 3 && tally(r.cards, CARDS) && ids(r.twist, TWISTS);
    const lamp = (L) => L === null || isObj(L) && known(L.id, MOVES) && num(L.size, L.pow, L.wait, L.hung, L.due, L.no, L.aim, L.pushed, L.reps) && L.size >= 1 && L.size <= 3 && L.reps < 1000
      && (L.ghost === undefined || isObj(L.ghost) && known(L.ghost.id, MOVES) && num(L.ghost.size, L.ghost.wait, L.ghost.pow, L.ghost.due) && isObj(L.ghost.clue));
    const bug = (f) => isObj(f) && known(f.k, KINDS) && Number.isFinite(f.hp) && Number.isFinite(f.plus) && num(f.max, f.puffed, f.soon, f.slow, f.guard, f.hangs, f.lies, f.stung, f.run, f.drop, f.depth, f.sly, f.dark, f.lag) && f.depth <= 3
      && ids(f.moves, MOVES) && f.moves.includes(KINDS[f.k].bug ? KINDS[f.k].own[0] : "blink") && tally(f.c, CARDS) && lamp(f.l) && isObj(f.use) && ["head", "mouth", "back", "wind", "snatch", "broom", "letgo", "breath"].every((k) => isNum(f.use[k]) && f.use[k] <= 2000)
      && [f.last, f.prev].every((q) => q === null || isObj(q) && known(q.id, MOVES) && num(q.size, q.pow));
    if (!isObj(d) || d.v !== 1 || typeof d.key !== "string" || !FLIES.includes(d.fly) || !ids(d.moves, MOVES) || d.moves.length !== 5) return false;
    if (!isSeed(d.seed) || !num(d.at, d.score, d.door, d.lesson, d.wins, d.points, d.sparks, d.hp, d.knots, d.live, d.liveWins, d.revived, d.used?.reroll, d.used?.banish) || d.hp > T.hp || ![d.wins, d.lesson, d.knots].every(Number.isInteger)) return false;
    if (!ids(d.had, UNLOCKS) || !ids(d.news, UNLOCKS) || !ids(d.out, CARDS) || !tally(d.cards, CARDS) || !tally(d.dares, DARES) || !isObj(d.used2)) return false;
    if (Object.values(d.cards).some((n) => n > 1000) || Object.values(d.dares).some((n) => n > 1000) || d.wins > 100000) return false;
    if (!Array.isArray(d.rivals) || !d.rivals.length || d.rivals.length > 2 || !d.rivals.every(rival) || !(d.rival === null || rival(d.rival))) return false;
    if (!["meet", "fight", "pick", "over"].includes(d.stage) || !["", "letgo"].includes(d.moment)) return false;
    if (d.stage === "pick" && !(ids(d.offer, CARDS) && d.offer.length)) return false;
    if ((d.stage === "fight" || d.stage === "over") && !d.rival) return false;
    if (d.stage !== "fight") return true;
    const s = d.fight;
    return isObj(s) && s.over === null && isSeed(s.seed) && num(s.t, s.no, s.motes, s.stars) && typeof s.night === "string" && isObj(s.marks) && Object.values(s.marks).every(isObj) && Array.isArray(s.f) && s.f.length === 2 && s.f.every(bug) && (d.live || s.f[1].l !== null);
  }

  return {
    BEAT, T, MOVES, BASE, KINDS, FLIES, BUGS, CARDS, PAIRS, TECHNIQUES, UNLOCKS, NIGHTS, DARES, TWISTS,
    hash, beadOf, fighter, fight, copy, runTo, moteAt, glowOf, harm, barred, legal, lantern, hang, land, nextLanding, turnOf, letGo, canLetGo, snatch, canSnatch, broom, think, worth, rivalPick, rivalHang, realOne, shown, foresee,
    Climb, freshBook, cleanBook, cleanEntry, doorOpen, flightEnded, store, movesFor,
  };
});
