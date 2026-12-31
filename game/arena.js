// One bug fight on the screen: the rival that lands in the way, the two paper bugs, the string of beads, the buttons,
// and the moment the string comes loose and the fight runs live. Every rule and every number comes from duel.js; nothing is worked out here.
//
// What the climb between the fights can use:
//   Arena.block(rival, lantern)      a flight has ended: the rival lands on the next lantern
//   Arena.open(climb, title)         show a climb, whatever stage it is in
//   Arena.meet(), Arena.fight(i)     who is next; start the fight
//   Arena.rise(events)               a card has been taken: the short climb to the next lantern
//   Arena.letRun()                   the crossing over to real time (only when climb.canRun())
//   Arena.close()                    leave the fights
//   Arena.hooks                      changed(climb) after every call that changed it, before it is shown; pick(climb);
//                                    lost(climb, e); news(climb, then) shows what has just been found
const Arena = (() => {
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CREAM = "#fff1d2", LIME = "#d8f56a", CORAL = "#ff7d52", INK = "#0b2f36", PINK = "#ff9db4";
  const COLOURS = { moth: "196,164,140", wisp: "190,228,255", spider: "255,110,80" };
  const WON = { lime: "Better than\ngood at it", peach: "Clem skips\nlunch", ice: "Now she\nis cold", rose: "Swept up", snow: "Gran will\nblame the snow", gold: "Gilbert is\nbronze now", moth: "Moth put away", wisp: "Got the Wisp", spider: "Cut loose" };
  const LOST = { lime: "Norm was just better", peach: "Clem ate your light", ice: "Inga blew you out", rose: "Radish says that was dust", snow: "Gran saw that coming", gold: "Gilbert will tell you. Twice.", moth: "A moth ate the light", wisp: "It was never really there", spider: "Wrapped up for later" };

  let host = null, c = null, climb = null;
  let phase = "off"; // off, landing, meet, fight, won, pick, over, run, rise
  let D = null; // what is on the screen right now; it lags behind the rules while a turn is being shown
  let queue = [], pending = false, born = new Map(), loose = 0, wait = 0, roll = null, freeze = 0, shake = 0, t = 0, lock = 0, waiting = false, paused = false, saveIn = 0, optIn = 0;
  let fx = [], rest = [], tear = [[], [], []], state = [], scorch = new Set(), cracks = null, knotAt = null, result = null, crossing = null, landing = null;
  let climbing = null, lesson = 2, saidMove = new Set(), tips = new Set(), lines = [], lineFor = 0, slip = null, L = null, back = null, sheets = [], offered = false, ghost = null, shownOpts = [], landedOnce = false, ribbon = null;

  const mine = () => climb.d.fly;
  const rgbOf = (kind) => COLOURS[kind] || host.flies.find((f) => f.id === kind)?.glow || "216,245,106";
  const nameOf = (kind) => Duel.KINDS[kind].name;
  const live = () => !!climb && !!climb.d.live;

  // ---- what others may replace
  const hooks = { changed() {}, pick() {}, lost() {}, news(climb, then) { then(); } };

  // ---- where everything goes. Upright: the rival above, the string across, you below. Sideways: rival left, you right.
  function layout() {
    const W = host.wide, H = host.high, side = W > H * 1.15 && H < 620, hud = $("pause").getBoundingClientRect(), top = Math.max(2, hud.height ? hud.top - 8 : 4);
    const style = getComputedStyle($("a-panel")), pad = parseFloat(style.paddingBottom) || 8, row = $("a-panel").style, safeR = Math.max(0, (parseFloat(style.paddingRight) || 8) - 8), safeL = Math.max(0, (parseFloat(style.paddingLeft) || 8) - 8);
    const bh = side ? 62 : H < 620 ? 62 : 68, panel = side ? bh : bh * 2 + 6, cap = side ? 22 : 30;
    row.setProperty("--bh", `${bh}px`);
    const bottom = H - pad - panel - cap, F = bottom - top, l = { W, H, side, top, bottom };
    if (!side) {
      const a = F * 0.4, b = F * 0.33, m = F - a - b, wide = Math.min(W, 620), x = (W - wide) / 2;
      l.him = { x: x + wide * 0.65, y: top + a * 0.68, s: clamp(Math.min(wide / 250, a / 143), 0.7, 2.3), dir: -1, floor: top + a - 4 };
      l.me = { x: x + wide * 0.26, y: top + a + b + m * 0.57, s: clamp(Math.min(wide / 265, m / 104), 0.7, 2.1), dir: 1, floor: bottom - 2 };
      l.himInfo = { x: x + 12, y: top + 4, w: wide * 0.42 };
      l.meInfo = { x: x + wide * 0.52, y: top + a + b + Math.max(0, m * 0.5 - 52), w: wide * 0.46 };
      l.string = { x0: x + 30, x1: x + wide - 12, y: top + a + b * 0.5, tall: b };
      l.slip = { x: x + 12, y: top + Math.min(a - 40, 112), w: Math.min(180, wide * 0.46) };
    } else {
      const part = Math.min(300, W * 0.3), y = top + F * 0.66;
      l.him = { x: safeL + part * 0.52, y, s: clamp(Math.min(part / 205, F / 215), 0.55, 2.2), dir: 1, floor: bottom - 2 };
      l.me = { x: W - safeR - part * 0.52, y, s: l.him.s, dir: -1, floor: bottom - 2 };
      l.himInfo = { x: safeL + 14, y: top + 4, w: part - 20 };
      l.meInfo = { x: W - safeR - part + 4, y: top + 4, w: part - 66 };
      l.string = { x0: safeL + part + 22, x1: W - safeR - part - 8, y: top + F * 0.54, tall: Math.min(F, 190) };
      l.slip = { x: safeL + part + 10, y: top + 4, w: Math.min(220, W - part * 2 - 20) };
    }
    l.gap = (l.string.x1 - l.string.x0) / ((climb?.sight || 5) + 0.3); l.k = clamp(Math.min(l.gap / 50, l.string.tall / 140), 0.62, 1.4);
    return l;
  }
  function relayout() {
    if (phase === "off" || phase === "landing") return;
    L = layout(); back = null; cracks = null; rest = [];
  }

  // ---- paper that does not move: painted once for each size and sky
  function sheet(w, h) { const p = document.createElement("canvas"), q = Math.min(2, devicePixelRatio || 1); p.width = Math.max(1, Math.round(w * q)); p.height = Math.max(1, Math.round(h * q)); const g = p.getContext("2d"); g.scale(q, q); return { p, g, q }; }
  function backdrop(running, bare = false) {
    const { W, H, side } = L, s = sheet(W, H), g = s.g, zone = Math.floor((climb.d.at + climb.d.wins) / 12) % 4;
    const skies = running ? ["#161138", "#2a2062", "#4c3a7e"] : [["#134750", "#2f706e", "#6a8a7c"], ["#072029", "#0e3d47", "#2a7a74"], ["#05222b", "#0b5650", "#3f9a82"], ["#24566f", "#8a6a70", "#c99a76"]][zone];
    const f = g.createLinearGradient(0, 0, 0, H); skies.forEach((v, i) => f.addColorStop([0, 0.55, 1][i], v)); g.fillStyle = f; g.fillRect(0, 0, W, H);
    const r = Core.rng(17 + zone); g.fillStyle = "#ffe6b8"; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.18 + r() * 0.45; Bugs.spark(g, r() * W, r() * H * 0.7, 1 + r() * 2.2, "#ffe6b8"); } g.globalAlpha = 1;
    // the moon, high and large once the string runs
    const mx = side ? W * 0.5 : W * 0.14, my = side ? H * 0.12 : L.string.y - L.string.tall * 0.5, mr = running ? Math.min(W, H) * 0.19 : Math.min(W, H) * 0.09;
    Bugs.piece(g, Bugs.oval(mx, running ? my + mr * 0.4 : my, mr, mr, 5, 40, 0, 0.012), running ? "#ffe6c4" : "#f3cfa6", "#c99a76", "#fffaf0");
    for (const [a, b, q] of [[-0.4, -0.2, 0.17], [0.35, 0.3, 0.22], [0.4, -0.45, 0.1]]) Bugs.flat(g, Bugs.oval(mx + a * mr, (running ? my + mr * 0.4 : my) + b * mr, q * mr, q * mr, 9, 18), "rgba(214,160,120,.55)");
    // two sheets of firs behind the buttons
    for (const [y, tall, colour, rim, seed] of [[L.bottom + 8, 34, running ? "#34286a" : "#1f585b", running ? "#4c3a8a" : "#357672", 31], [L.bottom + 34, 44, running ? "#1c1440" : "#0b3038", running ? "#34286a" : "#1f585b", 47]]) {
      const q = Core.rng(seed), pts = [[-10, H + 10], [-10, y]];
      for (let x = -10; x < W + 20;) { const w = 14 + q() * 16, h = tall * (0.45 + q() * 0.75); pts.push([x + w * 0.2, y - h * 0.35], [x + w * 0.32, y - h * 0.3], [x + w * 0.5, y - h], [x + w * 0.68, y - h * 0.3], [x + w * 0.8, y - h * 0.35], [x + w, y]); x += w; }
      pts.push([W + 30, H + 10]);
      Bugs.piece(g, pts, colour, "rgba(3,18,24,.6)", rim);
    }
    // a paper lantern for each of them to stand on: the way up, and who is in it
    for (const [b, lit] of bare ? [] : [[L.him, false], [L.me, true]]) {
      if (!Art.lanterns.lit) continue;
      const k = b.s * 1.45, y = b.y + 56 * b.s;
      g.strokeStyle = "rgba(255,233,196,.35)"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(b.x, y - 24 * k); g.lineTo(b.x, lit ? y + 40 * k : Math.max(0, y - 36 * k)); g.stroke();
      g.globalAlpha = lit ? 0.9 : 0.62; g.drawImage(Art.lanterns[lit ? "lit" : "dim"], b.x - 36 * k, y - 36 * k, 72 * k, 84 * k); g.globalAlpha = 1;
    }
    g.fillStyle = Paper.grain(g); g.fillRect(0, 0, W, H);
    return s.p;
  }

  // ---- the display copy
  function fromView(v) {
    const side = (f) => f.lanterns.map((q) => ({ ...q, due: q.due / Duel.BEAT }));
    return { clock: v.bead, hp: [v.me.hp, v.him.hp], glow: [v.me.glow, v.him.glow], l: [side(v.me), side(v.him)], beads: new Map(v.beads.map((b) => [b.n, b])), me: v.me, him: v.him, moment: v.moment, holding: v.holding };
  }
  const freshState = () => [0, 1].map(() => ({ hurt: 0, lunge: 0, hop: 0, angry: 0, dead: 0, dying: false, flash: 0, won: false }));
  function reset() { queue = []; pending = false; born = new Map(); loose = climb ? climb.loose : 0; wait = 0; roll = null; freeze = 0; shake = 0; fx = []; rest = []; tear = [[], [], []]; state = freshState(); scorch = new Set(); cracks = null; knotAt = null; result = null; waiting = false; lines = []; lineFor = 0; slip = null; offered = false; ghost = null; shownOpts = []; landedOnce = false; ribbon = null; said(""); }

  // ---- words
  function said(text, big = false) { const el = $("a-say"); if (el.textContent !== text) el.textContent = text; el.classList.toggle("big", big); }
  // One line under the pictures. Later lines wait their turn, unless this one is news.
  function caption(text, long = 2.4, now = false) { if (now) lines = []; if (lines.some((q) => q.text === text) || (lineFor > 0 && $("a-say").textContent === text)) return; lines.push({ text, long }); if (now) lineFor = 0; }
  const once = (key, text, long, now) => { if (tips.has(key)) return; tips.add(key); caption(text, long, now); };

  // ---- the panel under the pictures: moves in a fight, a card of words between fights
  const moveButtons = () => [...$("a-moves").children];
  function show(what, extra) {
    phase = what;
    const moves = what === "fight", card = $("a-card");
    $("a-moves").hidden = !moves; card.hidden = moves || what === "run" || what === "landing" || what === "rise" || what === "pick";
    lock = performance.now() + 650;
    for (const id of ["a-title", "a-text", "a-go", "a-alt", "a-run", "a-note"]) $(id).hidden = true;
    card.className = what;
    const title = (text) => { $("a-title").hidden = false; Paper.write($("a-title"), text); };
    const words = (text) => { $("a-text").hidden = !text; $("a-text").textContent = text; };
    const button = (id, label, fn) => { const b = $(id); b.hidden = false; b.querySelector("span").textContent = label; b.onclick = (e) => { if (e.timeStamp < lock) return; Sound.wake(); fn(); }; };
    const d = climb.d;
    if (what === "meet") {
      const two = d.rivals.length > 1, run = climb.canRun() && !offered;
      if (run) {
        title("The string is loose"); $("a-note").hidden = false; $("a-note").textContent = "The beads move on their own. No going back this run.";
        button("a-run", "Let it run", letRun); button("a-alt", "Not yet", () => { offered = true; Sound.button(); show("meet"); });
      } else if (two) {
        title("Pick who to climb past"); words(live() ? "The beads move on their own." : "");
        button("a-go", nameOf(d.rivals[0].k), () => fight(0)); button("a-alt", nameOf(d.rivals[1].k), () => fight(1));
      } else {
        const k = d.rivals[0].k, K = Duel.KINDS[k], first = d.wins === 0 && !extra, cost = host.price(k);
        if (first && !d.door) title("Somebody is in the way");
        words(first && !d.door ? "From here on you climb by fighting." : [K.passive, climb.book.tells[k] ? `You know its tell: ${K.tell}` : "", cost ? `You can wake one. ${cost} sparks.` : ""].filter(Boolean).join(" "));
        button("a-go", "Fight", () => fight(0));
      }
    } else if (what === "won") {
      button("a-go", "Go on", () => { Sound.button(); phase = "pick"; $("a-card").hidden = true; hooks.pick(climb); });
    }
  }

  // ---- in and out
  function open(next, title = "") {
    climb = next; climb.stamp ||= Date.now(); $("arena").hidden = false; paused = false; lock = performance.now() + 450; reset(); D = null; L = layout(); back = null;
    climb.events.splice(0);
    if (climb.d.stage === "fight") { D = fromView(climb.view()); lesson = climb.d.wins === 0 ? climb.d.lesson : 2; show("fight"); waiting = live(); if (title) caption(title, 2.4, true); tellMoves(); }
    else if (climb.d.stage === "pick") { show("pick"); $("a-card").hidden = true; hooks.pick(climb); }
    else if (climb.d.stage === "over") hooks.lost(climb);
    else meet();
  }
  function meet(again = false) {
    offered = false; D = null; result = null; state = freshState(); tear = [[], [], []]; rest = []; cracks = null; back = null; scorch = new Set(); fx = []; said(""); lines = []; slip = null; L = layout();
    climb.events.splice(0);
    show("meet", again);
  }
  function close() { phase = "off"; paused = false; climb = null; D = null; queue = []; fx = []; landing = null; climbing = null; $("arena").hidden = true; said(""); }
  // A card has been taken. One lantern up, and somebody is sitting on it.
  function rise(events) {
    if (!climb || climb.d.stage !== "meet") return;
    const lines = [];
    for (const e of events) {
      if (e.type === "pair") lines.push(`${Duel.PAIRS[e.id].name}! ${Duel.PAIRS[e.id].line}`);
      else if (e.type === "ready") lines.push("All the knots are loose.");
      else if (e.type === "loose") lines.push("A loose end! You can let go early.");
      else if (e.type === "knot" && !events.some((q) => q.type === "loose" || q.type === "ready")) lines.push(`A knot slips. ${e.loose} of ${e.of}.`);
    }
    reset(); D = null; state = freshState(); tear = [[], [], []]; rest = []; cracks = null; L = layout();
    const paired = events.some((e) => e.type === "pair");
    climbing = { t: 0, lines, long: calm ? (paired ? 1.6 : 0.8) : paired ? 2.4 : 1.4, landed: false }; show("rise"); lock = performance.now() + 350;
    if (paired) Sound.best(1, 0.2); Sound.whip();
  }

  function fight(i) {
    if (!climb || climb.d.stage !== "meet") return;
    reset(); L = layout(); back = null;
    if (!climb.start(i)) return;
    hooks.changed(climb);
    const events = climb.events.splice(0), v = climb.view();
    D = fromView(v); D.l = [[], []];
    show("fight"); lock = performance.now() + 500; Sound.button();
    for (const e of events) if (e.type === "start") { lesson = e.lesson; if (lesson === 0) slip = { text: "He shines while it comes. Hit him.", long: 1e9 }; else if (lesson === 1) slip = { text: "A new one. Right in the middle.", long: 9 }; }
    if (live()) { waiting = true; D = fromView(v); } else play(events);
    tellMoves(); paintMoves();
  }
  // A new button says what it does, once.
  function tellMoves() { for (const id of climb.d.fight.f[0].moves) if (!saidMove.has(id)) { saidMove.add(id); caption(`${Duel.MOVES[id].name}: ${Duel.MOVES[id].line}`, 2.6); } }

  // ---- doing something in a fight. The rules move on at once and the change is handed over; then it is shown.
  function act(fn) {
    const offering = climb?.d.moment === "letgo";
    if (phase !== "fight" || !fn()) return false;
    if (offering) { lines = []; lineFor = 0; said(""); } // the offer to let go is over
    hooks.changed(climb);
    const events = climb.events.splice(0);
    if (live()) { D = fromView(climb.view()); for (const e of events) if (ENDS.includes(e.type)) later(e); else hear(e); }
    else play(events);
    paintMoves();
    return true;
  }
  const busy = () => pending;
  const later = (e) => { queue.push(...steps(e)); pending = true; };
  const choose = (id) => act(() => climb.choose(id));
  const letGo = () => act(() => climb.letGo());
  const passOn = () => act(() => climb.wait());
  const snatch = () => act(() => climb.snatch());
  const broom = () => act(() => climb.broom());
  const breath = () => act(() => climb.breath());

  // ---- showing a turn, step by step, in about a second and a half
  const ENDS = ["over", "win", "lose", "knot", "loose", "ready", "unlock"];
  const TIME = { hang: 0.2, land: 0.38, hurt: 0.16, heal: 0.14, swallow: 0.24, back: 0.3, wind: 0.3, push: 0.2, soon: 0.1, slow: 0.1, nibble: 0.14, guard: 0.14, dust: 0.14, drift: 0.2, polish: 0.14, douse: 0.14, moths: 0.14, wrap: 0.14, echo: 0.16, snatch: 0.36, broom: 0.2, letgo: 0.14, tech: 0.02, moment: 0, breath: 0 };
  function steps(e) {
    if (e.type === "land") {
      const long = 0.2;
      return [{ long, run: () => { if (D) roll = { from: D.clock, to: e.bead, t: 0, long }; } }, { long: TIME.land - long, run: (quiet) => hear(e, quiet) }];
    }
    const long = e.type === "over" ? 1 : e.type === "win" ? 0.5 : e.type === "lose" ? 0.4 : e.type === "knot" ? 0.35 : TIME[e.type] ?? 0.05;
    return [{ long, run: (quiet) => hear(e, quiet), end: e.type === "over" }];
  }
  function play(events) {
    const list = events.flatMap(steps), turn = list.filter((q) => !q.end), all = turn.reduce((a, q) => a + q.long, 0), squeeze = all > 1.5 ? 1.5 / all : 1;
    for (const q of turn) q.long *= squeeze;
    queue.push(...list); pending = true;
  }
  // A tap skips to the end of what is being shown. The finishing blow is always seen.
  function skip() {
    roll = null; wait = 0;
    while (queue.length) { const q = queue.shift(); if (q.end) { q.run(false); wait = 0.5; return; } q.run(true); }
    pending = false; settle();
  }
  // All shown: take the rules' word for how things stand now, and see whose move it is.
  function settle() {
    if (!climb || !climb.d.fight) return;
    const stage = climb.d.stage;
    if (stage === "fight") {
      D = fromView(climb.view()); tellMoves(); paintMoves();
      if (climb.d.moment === "letgo") caption("Tap your lantern: let go.", 1e9, true);
      else {
        if (climb.canSnatch()) once("snatch", "Tap his lantern to snatch it.", 3);
        if (climb.canBroom()) once("broom", "Tap the broom to sweep in sparks.", 3);
        if (lesson >= 2 && D.beads && [...D.beads.values()].some((b) => b.x === "moth" && b.n > D.clock)) once("moth", "Moths halve it.", 2.4);
        if (lesson >= 2 && [...D.beads.values()].some((b) => b.x === "spark" && b.n > D.clock)) once("spark", "Sparks add to it.", 2.4);
      }
    } else if (stage === "pick" && phase === "fight") show("won");
    else if (stage === "over" && phase === "fight") hooks.lost(climb, result);
  }

  // ---- effects
  const bug = (side) => (side ? L.him : L.me);
  const spot = (side, dx = 0, dy = 0) => { const b = bug(side); return [b.x + dx * b.s * b.dir, b.y + dy * b.s]; };
  const add = (o) => { if (fx.length < 90) fx.push({ t: 0, ...o }); };
  function number(text, x, y, colour, size = 30, long = 0.95) { add({ kind: "num", text, x, y, colour, size, long }); }
  const word = (text, x, y, colour = CREAM, size = 22) => add({ kind: "num", text, x: clamp(x, 60, L.W - 60), y, colour, size, long: 1.1, still: true });
  const burst = (x, y, r, colour, long = 0.32) => add({ kind: "burst", x, y, r, colour, long, seed: fx.length * 7 + 3 });
  // Scraps of paper torn off a bug: they fall to the floor under it and stay there.
  function scraps(side, x, y, n) {
    const b = bug(side), kind = side ? D.him.kind : D.me.kind, rgb = rgbOf(kind), colours = [`rgb(${rgb})`, "#f3e6c8", `rgb(${rgb})`, side ? "#4a2a3a" : "#2c6068", "#fffaf0"];
    for (let i = 0; i < n; i++) {
      // they end up on the lantern the bug stands on
      const r = 3 + Math.random() * 4.5, over = (Math.random() - 0.5) * 64, p = { x, y, a: Math.random() * TAU, colour: colours[i % colours.length], pts: [[r, 0], [-r * 0.6, r * (0.4 + Math.random() * 0.6)], [-r * 0.3, -r * (0.4 + Math.random() * 0.6)]], floor: b.y + (28 + over * over / 110) * b.s + Math.random() * 6, home: b.x + over * b.s };
      if (calm) { p.x = p.home; p.y = p.floor; rest.push(p); }
      else add({ kind: "scrap", ...p, vx: (Math.random() - 0.5) * 260 - b.dir * 60, vy: -60 - Math.random() * 220, va: (Math.random() - 0.5) * 14, long: 3 });
    }
    if (rest.length > 90) rest.splice(0, rest.length - 90);
  }
  function crack(side, n) {
    if (!cracks) cracks = sheet(L.W, L.H);
    const [x, y] = spot(side, -12 + Math.random() * 20, -18 + Math.random() * 20);
    Paper.cracks(cracks.g, x, y, clamp(30 + n * 4, 50, 130) * bug(side).s, Math.floor(Math.random() * 1000), "rgba(255,230,214,.55)", 7, 1.6);
  }
  const jolt = (hard, stop, buzz) => { if (!calm) { shake = Math.max(shake, hard); freeze = Math.max(freeze, stop); } if (buzz) host.buzz(buzz); };

  // One thing that happened in the rules, as light and sound. quiet: it is being skipped over, so no noise.
  function hear(e, quiet = false) {
    const S = quiet ? new Proxy({}, { get: () => () => {} }) : Sound;
    const q = e.side !== undefined && D ? spot(e.side, 0, -8) : null, other = 1 - (e.side || 0);
    switch (e.type) {
      case "hang": {
        if (!D) break;
        D.l[e.side] = e.lanterns.map((o) => ({ ...o, due: o.due / Duel.BEAT }));
        const id = e.lanterns[0].id;
        born.set(e.side, t);
        if (e.lanterns.length > 1) { S.giggle(); once("fake", "Two lanterns. One is paper.", 2.6, true); } else HANG[id]?.(S);
        if (e.side) state[1].hop = Math.max(state[1].hop, 0.2); else state[0].lunge = 0.35;
        break;
      }
      case "land": {
        if (!D) break;
        roll = null; D.clock = live() ? D.clock : e.bead;
        const x = beadX(e.bead), y = L.string.y;
        for (const s of e.sides) {
          if (!live()) D.l[s.side] = D.l[s.side].filter((o) => o.due > e.bead + 0.3);
          state[s.side].lunge = 1; state[s.side].angry = 1.2;
          burst(x, y + (s.side ? -18 : 18), (10 + s.size * 9) * L.k, `rgb(${rgbOf(s.side ? D.him.kind : D.me.kind)})`);
          if (s.id === "blink") S.tink(); else if (s.id === "gild") S.bang(260); else if (s.size >= 3) S.bang(180); else S.clonk();
          if (s.eaten) continue;
          // the flash reaches the other one
          if (s.dmg > 0) add({ kind: "bolt", x, y: y + (s.side ? -18 : 18), to: spot(1 - s.side, 0, -6), colour: `rgb(${rgbOf(s.side ? D.him.kind : D.me.kind)})`, wide: s.size * 3 + 2, long: 0.22 });
        }
        scorch.add(e.bead);
        const b = D.beads.get(e.bead); if (b) D.beads.set(e.bead, { ...b, x: "", heartMine: 0, heartHis: 0, sparkMine: 0, sparkHis: 0 });
        if (!landedOnce && lesson === 0) { landedOnce = true; slip = { text: "Far is bigger. But you shine while it comes.", long: 6 }; }
        break;
      }
      case "hurt": {
        if (!D) break;
        const side = e.side, n = e.n, big = n >= Duel.T.big;
        if (!live()) D.hp[side] = Math.max(0, D.hp[side] - n);
        state[side].hurt = 1; state[side].flash = 1;
        const [x, y] = spot(side, 4 + Math.random() * 16, -34);
        number(`${n}`, x, y, side ? LIME : CORAL, clamp(24 + n, 28, 48));
        if (e.why !== "flash") word({ heart: "Dust!", spit: "Spat back!", puff: "Puff!", night: "Night bites", snatch: "His own!" }[e.why] || "", x, y - 30, e.why === "heart" || e.why === "puff" ? PINK : CREAM, 18);
        for (let i = 0; i < (big ? 2 : 1); i++) if (tear[side].length < 16) tear[side].push({ x: -34 + Math.random() * 60, y: -34 + Math.random() * 52, r: clamp(3 + n * 0.45, 4, 11), seed: Math.floor(Math.random() * 999) });
        scraps(side, ...spot(side, 0, -4), clamp(2 + Math.floor(n * 0.8), 3, 14));
        jolt(clamp(n / 14, 0.25, 1), big ? 0.1 : 0.05, big ? [30, 40, 60] : 20);
        if (big) crack(side, n);
        if (e.why === "heart") S.plop(); else if (e.why === "night") S.dread(); else if (e.why === "puff") S.smash(8); else S.rip(n);
        break;
      }
      case "heal": if (!D) break; if (!live()) D.hp[e.side] += e.n; word(`+${e.n}`, q[0], q[1] - 34 * bug(e.side).s, "#9ff0a0", 26); add({ kind: "rise", x: q[0], y: q[1], colour: "#9ff0a0", long: 0.7 }); S.bell(4); break;
      case "swallow": {
        if (!D) break;
        const [x, y] = q, from = [beadX(D.clock), L.string.y];
        add({ kind: "gulp", x: from[0], y: from[1], to: [x, y], colour: `rgb(${rgbOf(e.side ? D.me.kind : D.him.kind)})`, long: 0.34 });
        word(e.side ? "He ate it" : "You ate it!", x, y - 46 * bug(e.side).s, e.side ? CORAL : LIME, 24); state[e.side].lunge = 0.7; S.gulp(); host.buzz(18);
        if (!e.side && lesson === 0) slip = { text: "You ate it!", long: 3 };
        break;
      }
      case "back": { if (!D) break; const [x, y] = q; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; add({ kind: "undo", x: x + Math.cos(a) * 90, y: y + Math.sin(a) * 90, to: [x, y], colour: i % 2 ? CREAM : LIME, long: 0.4 }); } burst(x, y, 40 * bug(e.side).s, "#bfe6ff", 0.45); word("Never happened", x, y - 46 * bug(e.side).s, "#bfe6ff"); S.back(); jolt(0, 0.18); break; }
      case "wind": if (!D) break; if (!live()) D.hp[e.side] = 1; word("Still up!", q[0], q[1] - 46 * bug(e.side).s, "#ffd25e", 26); burst(q[0], q[1], 50 * bug(e.side).s, "#ffd25e", 0.5); S.revive(); jolt(0.3, 0.2); break;
      case "push": if (!D) break; if (!live()) for (const o of D.l[e.side]) o.due += e.beads; word(e.why === "web" ? "Dragged" : "Later!", beadX(D.l[e.side][0]?.due ?? D.clock + 2), L.string.y + (e.side ? -52 : 52), CREAM, 18); if (e.why === "slide") S.shing(); else S.whip(); break;
      case "soon": if (!D) break; if (!live()) for (const o of D.l[e.side]) o.due -= 1; word("Sooner!", q[0], q[1] - 46 * bug(e.side).s, LIME, 20); S.tick(3); break;
      case "slow": if (!D) break; word("Late!", q[0], q[1] - 46 * bug(e.side).s, CORAL, 22); S.grumble(); break;
      case "nibble": if (!D) break; for (const o of D.l[e.side]) o.size = e.size; word("Nibbled", beadX(D.l[e.side][0]?.due ?? D.clock + 1), L.string.y + (e.side ? -52 : 52), "#ffb084", 18); S.munch(); break;
      case "guard": if (!D) break; word("Knitted", q[0], q[1] - 46 * bug(e.side).s, "#f2a0ac", 20); S.thud(); break;
      case "wrap": if (!D) break; word("Wrapped up", q[0], q[1] - 46 * bug(e.side).s, "#e8e2f2", 20); burst(q[0], q[1], 40 * bug(e.side).s, "rgba(232,226,242,.6)", 0.4); S.grumble(); break;
      case "dust": case "drift": case "polish": case "douse": case "moths": case "broom": {
        if (!D) break;
        const v = climb.view(); for (const b of v.beads) if (b.n >= D.clock - 0.5) D.beads.set(b.n, b);
        for (const n of e.beads || []) burst(beadX(n), L.string.y, 13, e.type === "dust" ? PINK : e.type === "moths" ? "#c49a7c" : "#ffd98a", 0.4);
        if (e.type === "drift" || e.type === "polish" || e.type === "douse") for (let i = 1; i < 5; i++) burst(beadX(D.clock + i), L.string.y, 9, e.type === "douse" ? "#6c8f9c" : e.type === "polish" ? "#ffd95a" : "#bfe6ff", 0.4);
        ({ dust: () => S.flutter(), drift: () => S.whip(), polish: () => S.shing(), douse: () => S.whistle(), moths: () => S.flutter(), broom: () => S.whip() })[e.type]();
        break;
      }
      case "echo": if (!D) break; born.set(e.side, t); if (!live()) { const v = climb.view(); D.l[e.side] = (e.side ? v.him : v.me).lanterns.map((o) => ({ ...o, due: o.due / Duel.BEAT })); if (!D.l[e.side].length) D.l[e.side] = [{ id: "twice", size: 1, wait: 1, due: D.clock + 1 }]; } word("Again!", q[0], q[1] - 46 * bug(e.side).s, "#ffd95a", 22); S.bell(3); break;
      case "snatch": {
        if (!D) break;
        const from = D.l[1 - e.side][0], x = from ? beadX(from.due) : q[0], y = L.string.y + (e.side ? 30 : -30);
        D.l[1 - e.side] = []; add({ kind: "gulp", x, y, to: spot(1 - e.side, 0, -6), colour: `rgb(${rgbOf(e.side ? D.me.kind : D.him.kind)})`, long: 0.3, big: true });
        word("Yoink!", x, y - 24, LIME, 26); S.yoink(); break;
      }
      case "letgo": if (!D) break; word("Let go!", beadX(D.clock), L.string.y + (e.side ? -56 : 56), LIME, 22); state[e.side].lunge = 1; S.whip(); break;
      case "breath": word("Holding", L.string.x1 - 40, L.string.y + L.string.tall * 0.3, "#bfe6ff", 20); S.breath(); break;
      case "moment": break;
      case "tech": { const T = Duel.TECHNIQUES[e.id]; if (e.first) { ribbon = { name: T.name, line: T.line, t: 0 }; S.mark(); host.buzz(30); } else caption(`${T.name}!`, 1.4, true); break; }
      case "unlock": { const U = Duel.UNLOCKS[e.id]; caption(`New: ${U.name}. ${U.gives}`, 3.2, true); break; }
      case "pair": { const P = Duel.PAIRS[e.id]; caption(`${P.name}! ${P.line}`, 3.5, true); S.best(1, 0); break; }
      case "over": {
        if (!D) break;
        const loser = 1 - e.win, [x, y] = spot(loser, 0, -6);
        D.l = [[], []]; D.hp[loser] = 0; state[loser].dying = true; state[loser].hurt = 1; state[e.win].won = true; state[e.win].hop = 0; slip = null;
        burst(x, y, 90 * bug(loser).s, "#fffaf0", 0.6); burst(x, y, 60 * bug(loser).s, "#ff8a5c", 0.5); crack(loser, 40); scraps(loser, x, y, 22);
        for (let i = 0; i < 5; i++) if (tear[loser].length < 22) tear[loser].push({ x: -34 + i * 15, y: -26 + ((i * 29) % 44), r: 9, seed: i * 77 });
        add({ kind: "flare", long: 0.35 });
        jolt(1, 0.34, [60, 60, 120]); S.finish(); said(""); lines = [];
        break;
      }
      case "win": {
        result = e; const head = e.clean ? "Not a scratch" : WON[e.over];
        state[0].hop = 0; add({ kind: "hop", long: 0.8 }); S.best(1, 0.15);
        result.head = head; result.at = t; break;
      }
      case "lose": result = e; S.out(); break;
      case "knot": knotAt = { loose: e.loose, t: 0 }; loose = e.loose; S.untie(e.loose); break;
      case "loose": caption("A loose end! Once a fight you can let go early.", 4, true); S.sky(); break;
      case "ready": caption("All loose. You may let it run.", 4, true); S.sky(); break;
      case "live": break;
    }
  }
  const HANG = {
    blink: (S) => S.tick(2), glow: (S) => S.boing(1), blaze: (S) => S.fuse(), tidy: (S) => S.bell(2), ontime: (S) => S.slap(), same: (S) => S.giggle(),
    nibble: (S) => S.munch(), gulp: (S) => S.gulp(), crumbs: (S) => { S.munch(); S.spark(1); }, frost: (S) => S.shing(), still: (S) => { S.whistle(); S.hum(); }, drift: (S) => S.whip(),
    dust: (S) => S.flutter(), kiss: (S) => S.bell(4), puff: (S) => { S.burp(); S.smash(6); }, again: (S) => S.yoink(), snow: (S) => S.hum(), knit: (S) => S.tick(0),
    twice: (S) => { S.bell(3); S.bell(7); }, gild: (S) => { S.take(true); S.bang(260); }, polish: (S) => S.shing(),
    flap: (S) => S.flutter(), thud: (S) => S.thud(), slam: (S) => S.slam(), flit: (S) => S.tink(), hop: (S) => S.boing(4), fade: (S) => S.whistle(), pluck: (S) => S.whip(), web: (S) => S.yoink(), wrap: (S) => { S.thud(); S.grumble(); },
  };

  // ---- the buttons. Every number on them is the rules' own.
  function paintMoves() {
    if (!climb || climb.d.stage !== "fight" || phase !== "fight") return;
    const opts = climb.options(), ready = climb.free() && !climb.d.moment && !(busy() && !live()) && !waiting;
    const box = $("a-moves"); box.dataset.n = opts.length;
    moveButtons().forEach((b, i) => {
      const o = opts[i]; b.hidden = !o; if (!o) return;
      b.dataset.id = o.id;
      const m = Duel.MOVES[o.id], old = shownOpts[i]?.id === o.id ? shownOpts[i] : null, full = o.dmg !== undefined ? o : old && !o.why ? { ...old, name: o.name, why: "" } : o;
      shownOpts[i] = full;
      const size = full.size || m.size, wait_ = full.wait ?? size, numbers = full.dmg !== undefined && !o.why;
      let flag = "", tone = "";
      if (o.why) flag = { puffed: "Winded", rest: "Just did that", nothing: "Nothing to copy", none: "" }[o.why];
      else if (numbers) {
        const tell = (p) => (p.win ? "That does it" : p.lose ? "That ends you" : p.eats ? "Eats his" : p.eaten ? "He eats it" : p.heal ? `Heals ${p.heal}` : p.hisFirst ? "His lands first" : "");
        if (full.or) { const a = tell(full), z = tell(full.or); flag = a === z ? a : a && z ? `${a} or not` : a ? `Near: ${a.toLowerCase()}` : `Far: ${z.toLowerCase()}`; tone = full.win && full.or.win ? "win" : full.lose || full.or.lose ? "lose" : ""; }
        else { flag = tell(full); tone = full.win ? "win" : full.lose ? "lose" : full.eats ? "eats" : full.eaten ? "eaten" : ""; }
      }
      const num = !numbers ? "" : full.or ? `<span><strong>${full.dmg}</strong><em>near</em></span><span><strong>${full.or.dmg}</strong><em>far</em></span>` : `<strong>${full.dmg}</strong>`;
      const took = !numbers ? "" : full.or ? (full.took || full.or.took ? `you ${full.took}/${full.or.took}` : "") : full.took ? `you take ${full.took}` : "";
      const html = `<span class="mv-top"><b>${o.name}</b><i class="mv-beads" title="beads">${"<u></u>".repeat(clamp(wait_, 1, 4))}</i></span><span class="mv-mid${full.or && numbers ? " two" : ""}">${num}<small>${took}</small></span><span class="mv-flag">${flag}</span>`;
      const body = b.querySelector(".mv-in");
      if (body.dataset.was !== html) { body.innerHTML = html; body.dataset.was = html; }
      b.className = `mv ${o.why ? "off" : ""} ${ready ? "" : "wait"} ${tone}`;
      b.setAttribute("aria-disabled", !!o.why || !ready);
      b.setAttribute("aria-label", `${o.name}, ${wait_} beads.${numbers ? ` ${full.dmg} damage${full.took ? `, you take ${full.took}` : ""}.` : ""} ${flag}`);
    });
  }
  // One tap plays it. Holding a button only says what it does and shows where it would hang.
  function buttons() {
    for (const b of moveButtons()) {
      let timer = 0, held = false;
      const drop = () => { clearTimeout(timer); ghost = null; };
      b.addEventListener("pointerdown", (e) => {
        held = false; if (e.timeStamp < lock || phase !== "fight") return;
        timer = setTimeout(() => { held = true; const id = b.dataset.id, o = shownOpts.find((q) => q?.id === id); ghost = { id, wait: o?.wait ?? Duel.MOVES[id].size, size: o?.size ?? Duel.MOVES[id].size }; caption(`${Duel.MOVES[id].name}: ${Duel.MOVES[id].line}`, 2.6, true); }, 420);
      });
      for (const type of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(type, drop);
      b.addEventListener("contextmenu", (e) => e.preventDefault());
      b.addEventListener("click", (e) => {
        if (held) { held = false; return; }
        if (e.timeStamp < lock) { lock = Math.max(lock, performance.now() + 350); return; }
        if (phase !== "fight" || paused) return;
        Sound.wake();
        if (waiting) { waiting = false; return; }
        if (!live() && busy()) return skip();
        if (climb.d.moment === "letgo") return void passOn();
        if (!choose(b.dataset.id)) { Sound.no(); const o = shownOpts.find((q) => q?.id === b.dataset.id); if (o?.why) caption({ puffed: "Winded. No big one right after a big one.", rest: "Not twice in a row.", nothing: "Nothing to copy." }[o.why] || "", 1.8, true); }
      });
    }
  }

  // ---- a finger on the picture itself
  const near = (x, y, p, r) => !!p && Math.hypot(x - p[0], y - p[1]) < r;
  function lanternAt(side) { const o = D?.l[side]?.[0]; return o ? [beadX(o.due), L.string.y + (side ? -30 : 30) * L.k] : null; }
  function tap(x, y, stamp = performance.now()) {
    if (phase === "off" || paused) return;
    if (stamp < lock) { lock = Math.max(lock, performance.now() + 350); return; }
    Sound.wake();
    if (phase === "run") return crossed();
    if (phase === "rise") return meet();
    if (phase !== "fight" || !D) return;
    if (waiting) { waiting = false; said(""); return; }
    if (!live() && busy()) return skip();
    if (climb.d.moment === "letgo") return void (near(x, y, lanternAt(0), 46) ? letGo() : passOn());
    if (climb.canSnatch() && D.l[1].some((o) => near(x, y, [beadX(o.due), L.string.y - 30 * L.k], 34))) return void snatch();
    if (climb.canBroom() && near(x, y, L.broom, 26)) return void broom();
    if (live()) {
      if (D.l[0].length && near(x, y, lanternAt(0), 46)) { if (!letGo()) caption("Not yet. It needs a bead on the string.", 1.6, true); return; }
      if (Math.abs(y - L.string.y) < L.string.tall * 0.55 && x > L.string.x0 - 30 && x < L.string.x1 + 20) breath();
    }
  }

  // ---- the crossing over: the knots slip one by one, the string comes loose and the beads start to roll
  function letRun() {
    if (!climb?.canRun() || !climb.letRun()) return false;
    hooks.changed(climb); climb.events.splice(0);
    show("run"); crossing = { t: 0, knots: 8, moved: 0, snapped: false }; said(""); lines = []; host.buzz(20);
    return true;
  }
  function crossed() {
    if (phase !== "run") return;
    crossing = null; back = null; meet(true); caption("The beads move on their own now.", 3, true); hooks.news(climb, () => {});
  }

  // ---- a flight ends: the rival drops out of the sky onto the next lantern
  function block(kind, lantern, door = false) { phase = "landing"; landing = { kind, lantern, t: 0, hit: false, door }; fx = []; rest = []; tear = [[], [], []]; state = freshState(); lock = performance.now() + 650; }
  const landingOf = () => (phase === "landing" ? landing : null);

  // ---- time
  function advance(dt) {
    if (phase === "off" || paused) return;
    if (phase === "landing") return land(dt);
    if (freeze > 0) { freeze -= dt; return; }
    t += dt; shake = Math.max(0, shake - dt * 3.2);
    for (const s of state) { s.hurt = Math.max(0, s.hurt - dt * 2.6); s.lunge = Math.max(0, s.lunge - dt * 3.4); s.flash = Math.max(0, s.flash - dt * 7); s.angry = Math.max(0, s.angry - dt); if (s.dying) s.dead = Math.min(1, s.dead + dt * 1.8); s.hop = Math.max(0, s.hop - dt); }
    for (const p of fx) {
      p.t += dt;
      if (p.kind === "scrap") { p.vy += 620 * dt; p.vx += (p.home - p.x) * dt * 9; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.vx *= 0.985; if (p.y >= p.floor && p.vy > 0) { p.y = p.floor; p.t = p.long; rest.push(p); if (rest.length > 90) rest.shift(); } }
    }
    fx = fx.filter((p) => p.t < p.long);
    if (ribbon && (ribbon.t += dt) > 2.4) ribbon = null;
    if (knotAt && (knotAt.t += dt) > 1.6) knotAt = null;
    if (slip && (slip.long -= dt) <= 0) slip = null;
    if (!waiting) lineFor -= dt; if (!waiting && lineFor <= 0) { const next = lines.shift(); if (next) { said(next.text); lineFor = next.long; } else if ($("a-say").textContent && !waiting) said(""); }
    if (phase === "run") return cross(dt);
    if (phase === "rise") { climbing.t += dt; if (!climbing.landed && climbing.t > 0.75) { climbing.landed = true; Sound.tick(3); host.buzz(14); } if (climbing.t > climbing.long) meet(); return; }
    if (!climb) return;
    if (roll) { roll.t += dt; D.clock = mix(roll.from, roll.to, calm ? 1 : Math.min(1, roll.t / roll.long)); }
    // the steps of what is being shown, one after the other
    if (wait > 0) wait -= dt;
    if (wait <= 0) {
      if (queue.length) do { const q = queue.shift(); wait = q.long; q.run(false); } while (wait <= 0 && queue.length);
      else if (pending) { pending = false; roll = null; settle(); }
    }
    if (phase !== "fight" || !D || climb.d.stage !== "fight") return;
    if (live() && !waiting && !pending) {
      const moved = climb.update(dt), events = moved ? climb.events.splice(0) : [];
      if (events.length || (saveIn -= dt) <= 0) { saveIn = 3; hooks.changed(climb); }
      const v = climb.view(); D = fromView(v); D.clock = (v.t + climb.spare) / Duel.BEAT;
      for (const e of events) { if (ENDS.includes(e.type)) later(e); else hear(e); optIn = 0; }
      if (climb.d.stage !== "fight") { pending = true; return; }
      if ((optIn -= dt) <= 0) { optIn = 0.2; paintMoves(); }
      if (climb.free()) { if (climb.canLetGo()) once("letgo-live", "Tap your lantern to let it go early.", 3); if (climb.canSnatch()) once("snatch", "Tap his lantern to snatch it.", 3); }
      if (climb.canLetGo()) once("letgo-live", "Tap your lantern to let it go early.", 3);
      if (climb.canBreathe() && D.l[1].length) once("breath", "Tap the string to hold your breath.", 3);
    } else if (!busy() && (optIn -= dt) <= 0) { optIn = 0.25; paintMoves(); }
    if (live() && waiting && phase === "fight") said("Tap when ready.", true);
  }
  function land(dt) {
    const g = landing; g.t += dt;
    if (!g.hit && g.t > 0.42) { g.hit = true; Sound.landing(); shake = calm ? 0 : 1; host.buzz([40, 40, 90]); }
    shake = Math.max(0, shake - dt * 2.6); t += dt;
    if (g.t > (calm ? 1.3 : 2.0) && !g.done) { g.done = true; host.arrived(g); }
  }
  function cross(dt) {
    const k = crossing; k.t += dt;
    const left = Math.max(0, 8 - Math.floor(Math.max(0, k.t - 0.25) / 0.12));
    if (left < k.knots) { k.knots = left; Sound.untie(8 - left); }
    if (!k.snapped && k.t > 1.3) { k.snapped = true; Sound.roll(); shake = calm ? 0 : 0.8; host.buzz([30, 30, 30, 30, 80]); add({ kind: "flare", long: 0.4 }); }
    if (k.snapped) k.moved += dt * 0.5 * Math.min(1, (k.t - 1.3) * 1.4);
    if (k.t > (calm ? 2.4 : 3.4)) crossed();
  }

  // ---- drawing
  const beadX = (n) => clamp(L.string.x0 + (n - (D ? D.clock : 0)) * L.gap, L.string.x0 - 24, L.string.x1 + 6);
  function text(str, x, y, size = 12, colour = CREAM, align = "left", weight = 600, edge = true) {
    c.font = `${weight} ${size}px Fredoka, "Trebuchet MS", sans-serif`; c.textAlign = align; c.textBaseline = "alphabetic";
    if (edge) { c.lineWidth = 3.2; c.lineJoin = "round"; c.strokeStyle = "rgba(4,22,29,.8)"; c.strokeText(str, x, y); }
    c.fillStyle = colour; c.fillText(str, x, y);
  }
  function wrap(str, wide, size, weight = 600) {
    c.font = `${weight} ${size}px Fredoka, "Trebuchet MS", sans-serif`; const out = [""];
    for (const w of str.split(" ")) { const next = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w; if (c.measureText(next).width > wide && out[out.length - 1]) out.push(w); else out[out.length - 1] = next; }
    return out;
  }
  function cut(str, x, y, size, colour, align = "center") {
    const p = Paper.print(str, Math.round(size), colour, { back: INK }), left = align === "left" ? x - 3 : align === "right" ? x - p.w + 3 : x - p.w / 2;
    c.drawImage(p.p, left, y - p.h / 2, p.w, p.h); return p;
  }

  // Each bug is painted on its own small sheet, so that holes can be torn right through it.
  function paintBug(i, b, kind, pose) {
    const q = Math.min(2, devicePixelRatio || 1), k = b.s * q, W = Math.ceil(240 * k), H = Math.ceil(220 * k);
    let p = sheets[i]; if (!p) p = sheets[i] = document.createElement("canvas");
    if (p.width !== W || p.height !== H) { p.width = W; p.height = H; }
    const g = p.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H);
    g.setTransform(k, 0, 0, k, 120 * k, 126 * k);
    Bugs.draw(g, kind, pose, b.dir);
    Bugs.tears(g, tear[i], b.dir);
    if (pose.dead > 0 || pose.flash > 0) { g.globalCompositeOperation = "source-atop"; g.fillStyle = pose.flash > 0 ? `rgba(255,250,240,${pose.flash * 0.75})` : `rgba(10,16,28,${pose.dead * 0.66})`; g.fillRect(-120, -126, 240, 220); g.globalCompositeOperation = "source-over"; }
    if (!pose.dead) Bugs.sign(g, pose.sly ? "" : pose.move, pose.t, b.dir);
    c.drawImage(p, b.x - 120 * b.s, b.y - 126 * b.s, 240 * b.s, 220 * b.s);
  }
  function poseOf(i, f, lanterns, hp, glow) {
    const s = state[i], sly = lanterns.length > 1, o = sly ? null : lanterns[0], kind = f.kind;
    const hop = s.won ? Math.abs(Math.sin(t * 9)) * Math.max(0, 1 - (t - (result?.at ?? t)) * 0.7) : s.hop * 2;
    return { t: t + i * 1.7, flap: calm ? 0.1 : Math.sin((t + i) * (f.puffed ? 5 : 11)) * 0.22, size: o ? o.size : sly ? 1 : 0, move: o ? o.id : "", sly, hurt: s.hurt, lunge: calm ? 0 : s.lunge, hop: calm ? 0 : hop, tired: hp <= f.max * 0.25, winded: !!f.puffed, torn: hp <= f.max * 0.5, dead: s.dead, angry: s.angry > 0, smug: sly || s.won, blink: !calm && (t + i * 1.3) % 3.7 < 0.12, calm, flash: s.flash, glow, kind };
  }
  // Health is a paper shade round each bug: it loses a strip with every hit.
  function shade(b, f, hp) {
    const n = 20, left = Math.ceil((hp / f.max) * n), r = 62 * b.s, rgb = rgbOf(f.kind), from = Math.PI * 0.5 + 0.62, span = TAU - 1.24;
    for (let k = 0; k < n; k++) {
      const a = from + span * (k / n) + 0.012, z = from + span * ((k + 1) / n) - 0.012, full = b.dir > 0 ? k >= n - left : k < left;
      const at = (ang, rad) => [b.x + Math.cos(ang) * rad, b.y - 6 * b.s + Math.sin(ang) * rad * 0.92];
      const pts = [at(a, r), at(z, r), at(z, r + 7 * b.s), at((a + z) / 2, r + (7.6 + (k % 3)) * b.s), at(a, r + 7 * b.s)];
      if (full) { c.globalAlpha = 0.92; Bugs.piece(c, pts, hp <= f.max * 0.25 ? CORAL : `rgb(${rgb})`, "rgba(40,30,10,.55)", "rgba(255,255,255,.55)"); c.globalAlpha = 1; }
      else { c.fillStyle = "rgba(4,22,29,.28)"; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); }
    }
  }
  function glowUnder(b, f, glow) {
    const rgb = rgbOf(f.kind), r = (52 + glow * 17) * b.s;
    c.globalAlpha = 0.3 + glow * 0.22; c.drawImage(Art.light(rgb), b.x - r, b.y - r, r * 2, r * 2); c.globalAlpha = 1;
    // the brighter it shines, the more rays stand round it: easy to hit
    for (let k = 0; k < glow * 4; k++) { const a = k / (glow * 4) * TAU + (calm ? 0 : t * 0.5); c.strokeStyle = `rgba(${rgb},.85)`; c.lineWidth = 3 * b.s; c.lineCap = "round"; c.beginPath(); c.moveTo(b.x + Math.cos(a) * 74 * b.s, b.y - 6 * b.s + Math.sin(a) * 66 * b.s); c.lineTo(b.x + Math.cos(a) * 84 * b.s, b.y - 6 * b.s + Math.sin(a) * 76 * b.s); c.stroke(); }
  }

  // name, health, how brightly it shines, and what is wrong with it
  function info(box, f, hp, glow, i, align = "left") {
    const x = align === "right" ? box.x + box.w : box.x, dir = align === "right" ? -1 : 1, small = L.H < 620 || box.w < 140, big = small ? 30 : 40;
    let y = box.y + (small ? 13 : 17);
    cut(f.name, x, y, small ? 22 : 27, i ? CREAM : LIME, align);
    y += small ? 29 : 37;
    const shown = Math.max(0, Math.ceil(hp)), p = cut(String(shown), x, y, big, hp <= f.max * 0.25 ? CORAL : "#ffffff", align);
    // how much light it has left, as a strip of paper with a torn end
    const bx = x + dir * (p.w + 2), bw = Math.min(box.w - p.w - 8, 92), share = clamp(hp / f.max, 0, 1);
    if (bw > 24) {
      const strip = (w) => { const x0 = dir > 0 ? bx : bx - bw, x1 = x0 + w; return [[x0, y - 5], [x1, y - 5], [x1 - 3, y - 1], [x1 + 1, y + 2], [x1 - 2, y + 5], [x0, y + 5]]; };
      Bugs.flat(c, [[dir > 0 ? bx : bx - bw, y - 5], [dir > 0 ? bx + bw : bx, y - 5], [dir > 0 ? bx + bw : bx, y + 5], [dir > 0 ? bx : bx - bw, y + 5]], "rgba(4,22,29,.55)");
      if (share > 0) Bugs.piece(c, strip(bw * share), share <= 0.25 ? CORAL : i ? "#f3e6c8" : LIME, "rgba(60,50,20,.8)", "#fffdf0", false);
    }
    y += small ? 20 : 25;
    for (let k = 0; k < 3; k++) { const px = x + dir * (7 + k * 15); Bugs.dot(c, px, y - 3, 6, "rgba(4,22,29,.6)"); if (k < glow) Bugs.spark(c, px, y - 3, 7.5, "#ffd95a"); }
    const state_ = [glow ? "Shining" : "", f.puffed ? "Winded" : "", f.slow ? "Late" : "", f.soon ? "Quick" : "", f.guard ? "Knitted" : ""].filter(Boolean).join(" · ");
    if (state_) {
      c.font = '600 12px Fredoka, "Trebuchet MS", sans-serif';
      const fits = c.measureText(state_).width <= box.w - 54; // beside the pips, or under them
      text(state_, fits ? x + dir * 50 : x, fits ? y + 1 : y + 15, 12, f.puffed || f.slow ? "#ffb59a" : "#ffe9a0", align);
      if (!fits) y += 14;
    }
    return y + 8;
  }
  function meInfo() {
    const box = L.meInfo, f = D.me, x = box.x, side = L.side;
    let y = info(box, f, D.hp[0], D.glow[0], 0, side ? "right" : "left");
    // the cards in hand
    const held = Object.entries(f.cards); L.broom = null;
    const per = Math.max(1, Math.floor(box.w / 29));
    held.slice(0, per * 2).forEach(([id, n], k) => {
      const cx = side ? box.x + box.w - 13 - (k % per) * 29 : x + 13 + (k % per) * 29, cy = y + 13 + Math.floor(k / per) * 29;
      const used = (id === "back" && !f.use.back) || (id === "wind" && !f.use.wind) || (id === "snatch" && !f.use.snatch) || (id === "broom" && !f.use.broom) || (id === "mouth" && !f.use.mouth);
      if (id === "broom" && !used) { L.broom = [cx, cy]; if (climb.canBroom()) { const r = 17 + (calm ? 0 : Math.sin(t * 6) * 2); c.strokeStyle = LIME; c.lineWidth = 2.4; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke(); } }
      Bugs.card(c, id, cx, cy, 13, n, used);
    });
  }
  function himInfo() {
    const box = L.himInfo, f = D.him, y = info(box, f, D.hp[1], D.glow[1], 1);
    // what he likes, what he did last, and the tell once it has been learned
    L.slipY = y + 4; if (slip && phase === "fight") return; // the lesson takes the place of his habits
    const rows = wrap(f.likes, box.w, 12).concat(f.last ? wrap(`Last: ${Duel.MOVES[f.last].name}`, box.w, 12) : [], f.sly ? ["Hangs fakes."] : [], f.tell ? wrap(`Tell: ${f.tell}`, box.w, 12) : []);
    const room = L.side ? (L.him.y - 80 * L.him.s - y) / 14 : 6;
    rows.slice(0, Math.max(1, Math.floor(room))).forEach((row, k) => text(row, box.x, y + 9 + k * 14, 12, row.startsWith("Tell") ? LIME : "#e6f0dc"));
  }

  // ---- the string
  function string(running) {
    const { x0, x1, y } = L.string;
    const wave = (x) => (running && !calm ? Math.sin(x * 0.045 - t * 5) * 2.6 : Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 4);
    const line = (dx, dy, colour, w) => { c.strokeStyle = colour; c.lineWidth = w; c.lineCap = "round"; c.beginPath(); for (let x = x0 - 26; x <= x1 + 12; x += 8) { const yy = y + wave(x); if (x === x0 - 26) c.moveTo(x + dx, yy + dy); else c.lineTo(x + dx, yy + dy); } c.stroke(); };
    line(2.5, 4, "rgba(3,18,24,.38)", 4); line(0, 0, "#c9a45c", 3.4); line(-0.6, -0.9, "#ffe9b8", 1.1);
    return wave;
  }
  function knots(wave, left) {
    const { x0, y } = L.string, five = (climb.sight || 5) < 8;
    // they sit between the places where beads stand, so that neither hides the other
    for (let i = 0; i < 8; i++) {
      const x = x0 + L.gap * (five ? Math.floor(i / 2) + (i % 2 ? 0.68 : 0.32) : i + 0.5), tied = i >= 8 - left, yy = y + wave(x);
      if (tied) for (const [a, b, d, e] of [[-3.6, -5.5, 3.6, 5.5], [3.6, -5.5, -3.6, 5.5], [-1, 4, -3, 11], [1, 4, 3.4, 10]]) Bugs.strip(c, [[x + a, yy + b], [x + d, yy + e]], 2.8, "#e08a3c", false);
      if (knotAt && i === 8 - left - 1 && knotAt.t < 1) { const u = knotAt.t; c.globalAlpha = 1 - u; Bugs.strip(c, [[x - 8 - u * 14, yy - 4 - u * 18], [x, yy - u * 8], [x + 8 + u * 14, yy - 6 - u * 14]], 2.6, "#ffd9a0", false); c.globalAlpha = 1; Bugs.spark(c, x, yy - 4, 14 * (1 - u), LIME); }
    }
  }
  function mote(b, x, y) {
    const hit = scorch.has(b.n);
    if (hit) Bugs.flat(c, Bugs.oval(x, y, 11, 8, b.n, 11, 0, 0.4), "rgba(20,8,6,.6)");
    Bugs.piece(c, Bugs.oval(x, y, b.night ? 6 : 4.6, b.night ? 6 : 4.6, b.n + 2, 9), b.night ? "#7c1f2c" : hit ? "#5b4a3a" : "#f3e6c8", "#6e4a1e", b.night ? "#c65a62" : "#fffaf0");
    if (b.x === "spark") { c.globalAlpha = 0.8; c.drawImage(Art.light("255,214,100"), x - 16, y - 16, 32, 32); c.globalAlpha = 1; Bugs.spark(c, x, y, 9, "#ffd25e"); }
    else if (b.x === "moth") Bugs.littleMoth(c, x, y - 1, 10);
    else if (b.x === "star") Bugs.fallingStar(c, x, y, 10);
    if (b.heartMine) Bugs.heart(c, x, y + 11, 6); if (b.heartHis) Bugs.heart(c, x, y - 11, 6);
    if (b.sparkMine) Bugs.spark(c, x + 7, y + 8, 5.5, LIME); if (b.sparkHis) Bugs.spark(c, x + 7, y - 8, 5.5, CORAL);
    if (b.dusk) text(`+${b.dusk}`, x - 9, y - 7, 11, "#ff9f9f", "center");
  }
  // A lantern on the string: how big it is says how big the flash is.
  function lantern(x, y, size, rgb, swell = 0, alpha = 1) {
    const r = [0, 10.5, 14, 18.5][size] * L.k * (1 + swell);
    c.globalAlpha = alpha * (0.4 + size * 0.18); c.drawImage(Art.light(rgb), x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8); c.globalAlpha = alpha;
    Bugs.piece(c, [[x - r * 0.5, y - r], [x + r * 0.5, y - r], [x + r * 0.98, y - r * 0.45], [x + r * 1.04, y + r * 0.35], [x + r * 0.55, y + r], [x - r * 0.55, y + r], [x - r * 1.04, y + r * 0.35], [x - r * 0.98, y - r * 0.45]], `rgb(${rgb})`, "rgba(80,30,10,.75)", "#fffbe6");
    Bugs.flat(c, Bugs.oval(x - r * 0.2, y - r * 0.05, r * 0.46, r * 0.6, 4, 12), "rgba(255,255,240,.7)");
    for (const q of [-0.45, 0.1, 0.62]) Bugs.strip(c, [[x - r * 0.95, y + r * q - r * 0.1], [x, y + r * q + r * 0.08], [x + r * 0.95, y + r * q - r * 0.1]], 1.1, "rgba(90,35,10,.35)", false);
    for (const q of [-1, 1]) Bugs.flat(c, [[x - r * 0.55, y + q * r * 0.95], [x + r * 0.55, y + q * r * 0.95], [x + r * 0.45, y + q * r * 1.28], [x - r * 0.45, y + q * r * 1.28]], "#3a1a10");
    c.globalAlpha = 1; return r;
  }
  function lanterns(wave) {
    const { y } = L.string;
    for (const i of [1, 0]) {
      const list = D.l[i], up = i ? -1 : 1, kind = i ? D.him.kind : D.me.kind, rgb = rgbOf(kind);
      list.forEach((o, n) => {
        const x = beadX(o.due), age = calm || !born.has(i) ? 1 : Math.min(1, (t - born.get(i)) / 0.18), drop = (1 - age) * 26, far = o.due - D.clock > climb.sight + 0.4;
        const swell = o.size >= 3 ? clamp(D.clock - (o.due - o.wait), 0, 3) * 0.07 : 0;
        const cy = y + wave(x) + up * (32 * L.k + - drop + (o.size >= 3 ? 3 : 0)) + (calm ? 0 : Math.sin(t * 2.4 + o.due * 2) * 1.4);
        c.strokeStyle = i ? "#e8d9b0" : "#c9a45c"; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + wave(x)); c.lineTo(x, cy); c.stroke();
        const r = lantern(x, cy, o.size, rgb, swell);
        if (o.id === "gild") { c.strokeStyle = "#ffd95a"; c.lineWidth = 3; c.beginPath(); c.arc(x, cy, r + 6, 0, TAU); c.stroke(); }
        if (o.id === "tidy") { Bugs.flat(c, [[x - 10, cy - r - 9], [x, cy - r - 3], [x - 10, cy - r + 3]], LIME); Bugs.flat(c, [[x + 10, cy - r - 9], [x, cy - r - 3], [x + 10, cy - r + 3]], LIME); }
        const two = list.length > 1, ly = cy + up * (r + (i ? 9 : 17)) + (two && n ? up * 13 : 0);
        text(Duel.MOVES[o.id].name, clamp(x, 34, L.W - 34), ly, 12, i ? "#ffe3d6" : "#eaffb0", "center");
        if (far) text("»", x + r + 4, cy + 4, 16, CREAM, "center");
        // hints of what a finger can do with it
        const ring = (colour) => { c.strokeStyle = colour; c.lineWidth = 2.6; c.setLineDash([4, 6]); c.lineDashOffset = calm ? 0 : -t * 14; c.beginPath(); c.arc(x, cy, r + 10 + (calm ? 0 : Math.sin(t * 6) * 2), 0, TAU); c.stroke(); c.setLineDash([]); };
        if (!i && (climb.d.moment === "letgo" || live() && climb.canLetGo())) { ring(LIME); if (climb.d.moment === "letgo") text("Tap it", x, cy + r + 34, 14, LIME, "center", 700); }
        if (i && !busy() && climb.canSnatch()) ring("#ffd95a");
      });
    }
    if (ghost && D.l[0].length === 0) { const x = beadX(D.clock + ghost.wait), cy = y + 32 * L.k; c.strokeStyle = "rgba(216,245,106,.8)"; c.setLineDash([4, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, cy); c.stroke(); c.beginPath(); c.arc(x, cy, [0, 10.5, 14, 18.5][ghost.size] * L.k, 0, TAU); c.stroke(); c.setLineDash([]); }
  }
  function nowFlag() {
    const { x0, y } = L.string;
    c.strokeStyle = "rgba(255,241,210,.5)"; c.lineWidth = 2; c.setLineDash([3, 5]); c.beginPath(); c.moveTo(x0, y - 40 * L.k); c.lineTo(x0, y + 40 * L.k); c.stroke(); c.setLineDash([]);
    Bugs.piece(c, [[x0 - 17, y - 9], [x0 + 6, y - 9], [x0 + 12, y], [x0 + 6, y + 9], [x0 - 17, y + 9]], "#f3e6c8", "#9c855f", "#fffaf0");
    text("NOW", x0 - 3.5, y + 3.6, 10, "#12303a", "center", 700, false);
  }

  function effects() {
    for (const p of fx) {
      const u = p.t / p.long;
      if (p.kind === "scrap") { const a = Math.cos(p.a), b = Math.sin(p.a); Bugs.flat(c, p.pts.map(([x, y]) => [p.x + x * a - y * b, p.y + x * b + y * a]), p.colour); }
      else if (p.kind === "burst") { const r = p.r * (calm ? 1 : 0.4 + 0.6 * Math.min(1, u * 2.4)); c.globalAlpha = 1 - u * u; Bugs.flat(c, Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU + Bugs.rnd(p.seed + i) * 0.2, m = r * (i % 2 ? 0.5 : 0.85 + Bugs.rnd(p.seed + i * 3) * 0.35); return [p.x + Math.cos(a) * m, p.y + Math.sin(a) * m]; }), p.colour); c.globalAlpha = 1; }
      else if (p.kind === "bolt") { if (calm) continue; const k = Math.min(1, u * 1.6), x = mix(p.x, p.to[0], k), y = mix(p.y, p.to[1], k), bx = mix(p.x, p.to[0], Math.max(0, k - 0.5)), by = mix(p.y, p.to[1], Math.max(0, k - 0.5)); c.globalAlpha = 1 - u * 0.5; c.strokeStyle = p.colour; c.lineWidth = p.wide; c.lineCap = "round"; c.beginPath(); c.moveTo(bx, by); c.lineTo(x, y); c.stroke(); Bugs.spark(c, x, y, p.wide * 2, "#fffdf0"); c.globalAlpha = 1; }
      else if (p.kind === "gulp") { const k = calm ? 1 : u * u, x = mix(p.x, p.to[0], k), y = mix(p.y, p.to[1], k) - Math.sin(k * Math.PI) * 50; lantern(x, y, p.big ? 3 : 2, p.colour.slice(4, -1), -u * 0.6); }
      else if (p.kind === "undo") { const k = u, x = mix(p.x, p.to[0], k), y = mix(p.y, p.to[1], k); Bugs.spark(c, x, y, 8 * (1 - u * 0.4), p.colour); }
      else if (p.kind === "rise") { for (let i = 0; i < 5; i++) { const x = p.x + (i - 2) * 16, y = p.y + 20 - u * 60 - (i % 2) * 14; c.globalAlpha = 1 - u; Bugs.flat(c, [[x - 2, y - 7], [x + 2, y - 7], [x + 2, y - 2], [x + 7, y - 2], [x + 7, y + 2], [x + 2, y + 2], [x + 2, y + 7], [x - 2, y + 7], [x - 2, y + 2], [x - 7, y + 2], [x - 7, y - 2], [x - 2, y - 2]], p.colour); c.globalAlpha = 1; } }
      else if (p.kind === "flare") { c.fillStyle = `rgba(255,248,230,${0.34 * (1 - u)})`; c.fillRect(-20, -20, L.W + 40, L.H + 40); }
    }
    for (const p of fx) if (p.kind === "num" && p.text) {
      const u = p.t / p.long, pop = calm || p.t > 0.14 ? 1 : 1.55 - p.t * 4, y = p.y - (p.still || calm ? 0 : u * 26);
      c.save(); c.globalAlpha = clamp((1 - u) * 3, 0, 1); c.translate(clamp(p.x, 30, L.W - 30), y); c.scale(pop, pop); cut(p.text, 0, 0, p.size, p.colour); c.restore();
    }
  }

  // Rival and you side by side, the string and what lies on it.
  function draw() {
    if (phase === "off") return;
    if (phase === "landing") return drawLanding();
    if (!L) L = layout();
    if (phase === "rise") return drawRise();
    const running = live() && !(crossing && !crossing.snapped);
    if (!back || back.live !== running) { back = backdrop(running); back.live = running; }
    c.save();
    c.drawImage(back, 0, 0, L.W, L.H);
    if (shake > 0) c.translate(Math.sin(t * 95) * 8 * shake, Math.cos(t * 81) * 6 * shake);
    if (phase === "fight" && D && (waiting || D.holding)) { c.fillStyle = "rgba(4,10,30,.3)"; c.fillRect(-20, -20, L.W + 40, L.H + 40); } // the world waits
    if (cracks) c.drawImage(cracks.p, 0, 0, L.W, L.H);
    if (running && !calm) for (let i = 0; i < 7; i++) { const y = L.string.y - L.string.tall * 0.6 + i * L.string.tall * 0.2, x = L.W - ((t * (90 + i * 23) + i * 137) % (L.W + 120)); c.fillStyle = "rgba(200,190,255,.2)"; c.fillRect(x, y, 34 + i * 5, 2); }
    if (D) drawFight(running); else drawMeeting();
    // the floor keeps what was torn off
    for (const p of rest) { const a = Math.cos(p.a), b = Math.sin(p.a) * 0.4; Bugs.flat(c, p.pts.map(([x, y]) => [p.x + x * a - y * b, p.y + (x * b + y * a) * 0.55]), p.colour); }
    effects();
    if (result?.head && (phase === "won" || phase === "fight")) winWords();
    if (ribbon) tellRibbon();
    if (slip && D && phase === "fight") tellSlip();
    c.restore();
  }
  function bugs(list) {
    for (const [i, f, hp, glow, lamps] of list) {
      const b = i ? L.him : L.me;
      glowUnder(b, f, glow); shade(b, f, hp);
      paintBug(i, b, f.kind, poseOf(i, f, lamps, hp, glow));
      if (lamps.length > 1) text("Which one?", b.x, b.y - 66 * b.s, 14, "#ffe9a0", "center", 700);
    }
  }
  function drawFight(running) {
    const wave = string(running);
    if (!climb.d.live && (climb.d.wins > 0 || loose > 0)) knots(wave, 8 - loose);
    const from = Math.max(0, Math.floor(D.clock));
    for (let n = from; n <= D.clock + climb.sight + 0.2; n++) {
      const b = D.beads.get(n) || { n, x: "" }, x = L.string.x0 + (n - D.clock) * L.gap;
      if (x > L.string.x0 - 8 && x < L.string.x1 + 8) mote(b, x, L.string.y + wave(x));
    }
    nowFlag();
    bugs([[1, D.him, D.hp[1], D.glow[1], D.l[1]], [0, D.me, D.hp[0], D.glow[0], D.l[0]]]);
    himInfo(); meInfo();
    lanterns(wave);
    if (live() && phase === "fight") { // breaths left
      const x = L.string.x1 - 4, y = L.string.y + L.string.tall * 0.46;
      for (let k = 0; k < 3; k++) Bugs.dot(c, x - k * 14, y, 5, k < D.me.use.breath ? "#bfe6ff" : "rgba(191,230,255,.22)");
      text("Breaths", x - 42, y + 4, 11, "#bfe6ff", "right");
    }
  }
  // Before the fight and between fights: who is there, and the string that will be between you.
  function drawMeeting() {
    const d = climb.d, list = d.rivals, two = phase === "meet" && list.length > 1;
    const wave = string(live() || !!crossing?.snapped);
    if (crossing) {
      const k = crossing;
      for (let n = Math.floor(k.moved) + 1; n <= k.moved + 7; n++) { const x = L.string.x0 + (n - k.moved) * ((L.string.x1 - L.string.x0) / 6.3), r = Bugs.rnd(n + d.seed % 97); if (x < L.string.x1 + 8) mote({ n: -n, x: r < 0.2 ? "spark" : r < 0.34 ? "moth" : "" }, x, L.string.y + wave(x)); }
      if (!k.snapped) knots(wave, k.knots);
      else { cut("It runs", L.W / 2, L.string.y - Math.max(46, L.string.tall * 0.3), Math.min(56, L.W * 0.15), LIME); wrap("The beads move on their own.", Math.min(L.W - 24, 320), 17, 700).forEach((row, i) => text(row, L.W / 2, L.string.y + 46 + i * 20, 17, CREAM, "center", 700)); }
    } else {
      if (!d.live && d.wins > 0 && climb.loose > 0) { const left = 8 - climb.loose; knots(wave, left); text(left ? `${climb.loose} of 8 knots loose` : "All 8 knots loose", L.W / 2, L.string.y + 30, 13, "#ffd9a0", "center"); }
      else if (!d.live && d.wins > 0) knots(wave, 8);
      for (let i = 1; i <= 5; i++) { const x = L.string.x0 + i * (L.string.x1 - L.string.x0) / 5.6; if (d.live || d.wins === 0) Bugs.piece(c, Bugs.oval(x, L.string.y + wave(x), 4.6, 4.6, i, 9), "#f3e6c8", "#6e4a1e", "#fffaf0"); }
    }
    const R = two ? list : [phase === "meet" || !d.rival ? list[0] : d.rival];
    const me = { kind: d.fly, name: nameOf(d.fly), max: Duel.T.hp, puffed: 0, cards: d.cards, use: {} };
    const hop = two ? 0.76 : 1;
    R.forEach((r, n) => {
      const him = L.him, wide = L.string.x1 - L.string.x0, b = two ? { ...him, x: L.side ? him.x + (n ? 112 : -12) * him.s : L.string.x0 + wide * (n ? 0.8 : 0.2), s: him.s * hop, y: him.y } : him, f = { kind: r.k, max: r.hp, puffed: 0 };
      glowUnder(b, f, 0); if (!two) shade(b, f, r.hp);
      paintBug(two && n ? 2 : 1, b, r.k, poseOf(1, f, [], r.hp, 0));
      if (two) {
        cut(nameOf(r.k), b.x, b.y + 56 * him.s, 19, CREAM); text(`${r.hp} light`, b.x, b.y + 56 * him.s + 19, 12, CREAM, "center");
        if (!L.side) wrap(Duel.KINDS[r.k].likes, L.W * 0.4, 11).slice(0, 2).forEach((row, i) => text(row, b.x, b.y + 56 * him.s + 33 + i * 13, 11, "#e6f0dc", "center"));
        // what makes this one worse, over its head, so that the choice is an open one
        const held = Object.entries(r.cards || {}).slice(0, 5), worse = [r.plus > 0 ? `Hits +${r.plus}` : "", r.sly ? "Fakes" : "", (r.twist || []).includes("quick") ? "Early" : "", (r.twist || []).includes("thick") ? "Chunky" : ""].filter(Boolean);
        const over = Math.max(L.top + (L.side ? 66 : 100), b.y - 66 * b.s);
        held.forEach(([id, n], i) => Bugs.card(c, id, b.x + (i - (held.length - 1) / 2) * 23, over, 10, n));
        if (worse.length) wrap(worse.join(", "), L.W * 0.44, 12).forEach((row, i, all) => text(row, b.x, over - (held.length ? 17 : 0) - (all.length - 1 - i) * 13, 12, "#ffb59a", "center", 700));
      }
    });
    bugs([[0, me, d.hp, 0, []]]);
    if (!two) {
      const r = R[0], K = Duel.KINDS[r.k], box = L.himInfo, small = L.H < 620;
      let y = box.y + (small ? 14 : 18); cut(K.name, box.x, y, small ? 24 : 30, CREAM, "left"); y += small ? 30 : 40; cut(String(r.hp), box.x, y, small ? 30 : 40, "#ffffff", "left");
      const marks = [...(r.twist || []).map((q) => Duel.TWISTS[q]), r.plus > 0 ? `Hits for ${r.plus} more.` : "", r.sly && !(r.twist || []).includes("sly") ? "Hangs fakes." : ""].filter(Boolean);
      const rows = [K.likes, ...marks].flatMap((q) => wrap(q, box.w, 12));
      rows.slice(0, L.side ? 3 : 5).forEach((row, k) => text(row, box.x, y + 26 + k * 14, 12, "#e6f0dc"));
      const held = Object.entries(r.cards || {}); held.slice(0, 5).forEach(([id, n], k) => Bugs.card(c, id, box.x + 12 + k * 26, y + 26 + Math.min(rows.length, L.side ? 3 : 5) * 14 + 8, 11, n));
    }
    D = null;
    const mx = L.meInfo;
    { const x = L.side ? mx.x + mx.w : mx.x, align = L.side ? "right" : "left", small = L.H < 620; let y = mx.y + (small ? 14 : 18); cut(nameOf(d.fly), x, y, small ? 22 : 27, LIME, align); y += small ? 30 : 38; cut(String(d.hp), x, y, small ? 28 : 36, "#ffffff", align); Object.entries(d.cards).slice(0, 10).forEach(([id, n], k) => Bugs.card(c, id, x + (L.side ? -1 : 1) * (13 + (k % 5) * 29), y + 30 + Math.floor(k / 5) * 29, 13, n)); }
    // what has been won so far stays in sight
    if (!crossing && !two) text(`${d.door ? `Fight ${d.wins + 1}` : `Lantern ${d.at + d.wins}`} · ${d.points} point${d.points === 1 ? "" : "s"}`, L.W / 2, L.string.y - 30, 14, CREAM, "center", 700);
  }
  function winWords() {
    const e = result, u = t - e.at, rows = e.head.split("\n"), size = Math.min(40, L.W * 0.105, L.string.tall * 0.3), y = L.string.y - (rows.length - 1) * size * 0.5 - 10;
    const k = calm || u > 0.18 ? 1 : 0.6 + u * 2.2;
    c.save(); c.translate(L.W / 2, y); c.scale(k, k); cut(e.head, 0, (rows.length - 1) * size * 0.42, size, LIME); c.restore();
    const n = Math.min(e.points, Math.floor(u * 7));
    const py = y + rows.length * size * 0.9 + 14;
    if (u > 0.2) cut(`+${n} point${n === 1 ? "" : "s"}`, L.W / 2, py, size * 0.72, CREAM);
    if (u > 0.5 && e.sparks > 0 && host.paid()) cut(`+${e.sparks} spark${e.sparks === 1 ? "" : "s"}`, L.W / 2, py + size * 0.95, size * 0.62, LIME);
  }
  function tellRibbon() {
    const u = ribbon.t, w = Math.min(280, L.W - 30), x = (L.W - w) / 2, y = L.bottom - 44, a = clamp(u * 7, 0, 1) * clamp((2.4 - u) * 3, 0, 1);
    c.globalAlpha = a; Bugs.piece(c, [[x, y], [x + w, y + 2], [x + w - 14, y + 22], [x + w - 1, y + 43], [x + 1, y + 41], [x + 15, y + 21]], "#d8f56a", "#7f9a28", "#f6ffc9");
    text(ribbon.name, L.W / 2, y + 19, 18, "#12303a", "center", 700, false); text(ribbon.line, L.W / 2, y + 36, 13, "#12303a", "center", 600, false); c.globalAlpha = 1;
  }
  function tellSlip() {
    const s = L.slip, size = L.W < 340 ? 13.5 : 15, rows = wrap(slip.text, s.w - 16, size, 700), h = rows.length * (size + 3) + 14, y = L.side ? s.y : L.slipY;
    Bugs.piece(c, [[s.x, y], [s.x + s.w - 4, y - 2], [s.x + s.w, y + h * 0.35], [s.x + s.w + 13, y + h * 0.45], [s.x + s.w, y + h * 0.62], [s.x + s.w - 2, y + h], [s.x + 2, y + h - 2]], "#f3e6c8", "#9c855f", "#fffaf0");
    rows.forEach((row, i) => text(row, s.x + s.w / 2, y + 6 + size + i * (size + 3), size, "#12303a", "center", 700, false));
  }
  // Over the flight itself: the rival falls onto the next lantern and stays there.
  function drawLanding() {
    const g = landing, W = host.wide, H = host.high, [lx, ly] = host.ahead(), s = clamp(Math.min(W / 300, H / 420), 0.75, 1.5);
    const u = clamp(g.t / 0.42, 0, 1), y = mix(-140, ly - 44 * s, calm ? 1 : u * u), squash = g.hit && !calm ? Math.max(0, 1 - (g.t - 0.42) * 5) : 0;
    c.save();
    c.fillStyle = `rgba(4,18,26,${0.4 * clamp(g.t * 2, 0, 1)})`; c.fillRect(0, 0, W, H);
    if (shake > 0) c.translate(Math.sin(t * 95) * 8 * shake, Math.cos(t * 81) * 6 * shake);
    if (g.hit) { const v = g.t - 0.42; if (!calm && v < 0.5) { c.globalAlpha = 1 - v * 2; c.strokeStyle = CREAM; c.lineWidth = 5 * (1 - v * 2); c.beginPath(); c.arc(lx, ly, 40 + v * 240, 0, TAU); c.stroke(); c.globalAlpha = 1; } Paper.cracks(c, lx, ly + 6, 100 * s, 7, "rgba(255,230,214,.7)", 9, 2); }
    c.globalAlpha = 0.9; c.drawImage(Art.light(rgbOf(g.kind)), lx - 110 * s, y - 110 * s, 220 * s, 220 * s); c.globalAlpha = 1;
    paintBug(1, { x: lx, y: y + squash * 14 * s, s: s * (1 + squash * 0.1), dir: lx > W / 2 ? -1 : 1 }, g.kind, { t, flap: calm ? 0.2 : Math.sin(t * (g.hit ? 9 : 30)) * 0.3, size: g.hit ? 2 : 3, move: "", sly: false, hurt: 0, lunge: 0, hop: 0, dead: 0, angry: g.hit, torn: false, tired: false, winded: false, calm, flash: 0 });
    if (g.t > 0.6) {
      const a = clamp((g.t - 0.6) * 4, 0, 1), size = Math.min(44, W * 0.11), ty = ly + 80 * s < H * 0.72 ? ly + 80 * s + size : Math.max(60, y - 130 * s);
      c.globalAlpha = a; cut("Somebody is\nin the way", W / 2, clamp(ty + size * 0.4, size * 1.6, H - 110), size, CREAM);
      if (!g.door) { const rows = wrap("From here on you climb by fighting.", Math.min(W - 30, 330), 17, 700); rows.forEach((row, i) => text(row, W / 2, clamp(ty + size * 0.4, size * 1.6, H - 110) + size * 1.45 + i * 21, 17, LIME, "center", 700)); }
      c.globalAlpha = 1;
    }
    // the picture closes on the newcomer
    const end = calm ? 1.3 : 2.0;
    if (!calm && g.t > end - 0.3) { const full = Math.hypot(W, H), r = full * clamp((end - g.t) / 0.3, 0, 1); c.fillStyle = "#06202a"; c.beginPath(); c.rect(-20, -20, W + 40, H + 40); c.arc(lx, y, r, 0, TAU, true); c.fill(); }
    c.restore();
  }

  // The way up moves down by one lantern: yours leaves the old one, the number goes up, and the next rival is on the next.
  function drawRise() {
    const g = climbing, { W, H, side } = L, d = climb.d, u = calm ? 1 : clamp((g.t - 0.12) / 0.65, 0, 1), e = u * u * (3 - 2 * u);
    if (!back || back.bare !== !!d.live) { back = backdrop(!!d.live, true); back.bare = !!d.live; back.live = null; }
    c.save(); c.drawImage(back, 0, 0, W, H);
    const step = H * 0.34, low = H * (side ? 0.72 : 0.7), s = clamp(Math.min(W / 420, H / 700), 0.6, 1.5), cx = W * 0.5;
    const at = (k) => [cx + (k % 2 ? 1 : -1) * W * (side ? 0.1 : 0.19), low - (k - e) * step];
    for (let k = -1; k <= 2; k++) {
      const [x, y] = at(k);
      c.strokeStyle = "rgba(255,233,196,.3)"; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y - 30 * s); c.lineTo(at(k + 1)[0], at(k + 1)[1] + 70 * s); c.stroke();
      if (Art.lanterns.lit) c.drawImage(Art.lanterns[k <= (u >= 1 ? 1 : 0) ? "lit" : "dim"], x - 46 * s, y - 14 * s, 92 * s, 107 * s);
    }
    const rival = d.rivals[0], [rx, ry] = at(2 - (d.rivals.length ? 0 : 1)), [a0, b0] = at(0), [a1, b1] = at(1);
    paintBug(1, { x: rx, y: ry - 6 * s, s: s * 0.72, dir: rx > cx ? -1 : 1 }, rival.k, { t, flap: calm ? 0.1 : Math.sin(t * 9) * 0.25, size: 0, move: "", sly: false, hurt: 0, lunge: 0, hop: 0, dead: 0, angry: false, torn: false, tired: false, winded: false, calm, flash: 0, blink: false });
    const x = mix(a0, a1, e), y = mix(b0, b1, e) - 20 * s - Math.sin(e * Math.PI) * 60 * s;
    c.drawImage(Art.light(rgbOf(mine())), x - 90 * s, y - 90 * s, 180 * s, 180 * s);
    paintBug(0, { x, y, s: s * 0.9, dir: a1 > a0 ? 1 : -1 }, mine(), { t, flap: calm ? 0.2 : Math.sin(t * 30) * 0.3, size: 0, move: "", sly: false, hurt: 0, lunge: 0, hop: 0, dead: 0, angry: false, torn: d.hp <= Duel.T.hp * 0.5, tired: false, winded: false, calm, flash: 0, blink: false });
    // the number goes up by one as you arrive
    const arrived = calm || g.t > 0.75, n = d.door ? d.wins + (arrived ? 1 : 0) : d.at + d.wins - (arrived ? 0 : 1), pop = !calm && g.t > 0.75 ? Math.max(0, 1 - (g.t - 0.75) * 5) : 0;
    const top = side ? H * 0.34 : H * 0.17, size = Math.min(34, W * 0.09), mid = side ? W * 0.2 : cx;
    text(d.door ? "Fight" : "Lantern", mid, top - size * 1.3, 16, CREAM, "center", 700);
    c.save(); c.translate(mid, top); c.scale(1 + pop * 0.4, 1 + pop * 0.4); cut(String(n), 0, 0, size * 1.9, arrived ? LIME : CREAM); c.restore();
    g.lines.flatMap((q) => wrap(q, Math.min(W - 36, 340), 16, 700)).forEach((row, i) => text(row, cx, H - (side ? 40 : 92) + i * 20 - (side ? 20 : 0), 16, i ? CREAM : LIME, "center", 700));
    c.restore();
  }

  function stop() { if (phase !== "off") paused = true; }
  function resume() { paused = false; lock = performance.now() + 400; if (phase === "fight" && live()) waiting = true; }

  function link(h) { host = h; c = h.c; buttons(); }
  return {
    link, hooks, LOST, open, meet, fight, rise, letRun, close, block, advance, draw, tap, resize: relayout, pause: stop, resume, choose, letGo, snatch, broom, breath, wait: passOn,
    get phase() { return phase; }, get climb() { return climb; }, get on() { return phase !== "off"; }, get busy() { return busy(); }, get waiting() { return waiting; }, get landing() { return landingOf(); }, get layout() { return L; },
  };
})();
