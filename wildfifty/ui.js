// The screens: home, the draft, the fights, the result, the list of boards.
(() => {
  "use strict";
  const app = document.getElementById("app"), root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const SHARE_LINK = ""; // the public address, once there is one; goes under the squares people share
  const GROUND = ["land", "water", "sky"], WHERE = ["on land", "in the water", "in the sky"], WHEN = ["", " at night", " in the snow"];
  const save = Save.load(), boards = new Map(), latest = new Map(), halves = new Map(); // latest: wins per round last time; halves: drafts left half way
  let run = null, ui = {}, screen = "", fight = null, later = 0;

  // ---------------------------------------------------------------- small helpers

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "on") e.onclick = v; else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat(2).filter((k) => k !== null && k !== undefined && k !== false).map((k) => (typeof k === "number" ? String(k) : k)));
    return e;
  }
  function icon(name, cls = "") {
    if (name === "giant") return h("i", { class: `i xl ${cls}`, "aria-hidden": "true" }, "XL");
    const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
    s.setAttribute("class", `i ${cls}`); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", `#i-${name}`); s.append(u);
    return s;
  }
  const face = (a, cls = "") => h("img", { class: cls, src: `assets/animals/${a.id}.webp`, alt: "", draggable: "false" });
  const say = (text) => { document.getElementById("say").textContent = text; };
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const keep = () => Save.store(save);

  function getBoard(kind, n) {
    const key = kind + n;
    if (!boards.has(key)) boards.set(key, kind === "day" ? Rules.daily(n, Seeds.of("days", n)) : Rules.numbered(n, Seeds.of("boards", n - 1)));
    return boards.get(key);
  }

  // Puts up a screen over a scene, in that scene's colours.
  function put(name, scene, ...kids) {
    screen = name;
    colours(scene);
    app.className = name;
    app.replaceChildren(...kids);
  }
  function colours(scene) {
    const s = Scenes.S[scene];
    root.style.setProperty("--on", s.on);
    root.style.setProperty("--dark", s.dark);
    root.style.setProperty("--low", Scenes.low(scene));
    root.style.setProperty("--halo", s.sky);
  }

  function soundButton() {
    const b = h("button", { class: "round", on: () => { save.sound = !save.sound; keep(); Sound.set(save.sound); show(); Sound.play("click"); } });
    const show = () => { b.replaceChildren(icon(save.sound ? "sound" : "mute")); b.setAttribute("aria-label", save.sound ? "Turn sound off" : "Turn sound on"); };
    show();
    return b;
  }
  const bar = (title, back) => h("header", { class: "bar" }, h("button", { class: "round", "aria-label": "Back to the start", on: back || (() => leave(home)) }, icon("back")), h("span", { class: "where" }, title), soundButton());

  // Everything that ends a screen early goes through here.
  function leave(to) {
    clearTimeout(later);
    if (fight) { fight.stop(); fight = null; }
    Sound.play("click");
    to();
  }
  // Between two runs there may be a break ad; nowhere else.
  const between = (to) => () => { Sound.play("click"); Ads.pause(save.runs).then(to); };

  // ---------------------------------------------------------------- the ten rounds

  const toughest = (r, giant) => Math.max(...r.rivals.map((v) => v.need[giant ? 1 : 0]));
  const named = (r) => `${WHERE[r.ground]}${WHEN[r.weather]}${r.giant ? ", against Giants" : ""}`;

  // mode "plan": bars that fill as the team grows. mode "score": five marks a round, one for each rival.
  function chart(board, mode, tap) {
    const giants = board.rounds.some((r) => r.giant);
    const cols = board.rounds.map((r, i) => h(tap ? "button" : "div", { class: `col g${r.ground} w${r.weather}`, on: tap && (() => tap(i)), "aria-label": tap && `Round ${i + 1}, ${named(r)}` },
      h("span", { class: "cell" }, mode === "plan" ? [h("i", { class: "more" }), h("i", { class: "fill" })] : [4, 3, 2, 1, 0].map(() => h("i", { class: "pip" })), r.weather ? icon(r.weather === 1 ? "night" : "snow", "when") : null),
      icon(GROUND[r.ground]), giants && h("span", { class: "foe" }, r.giant && icon("giant"))));
    const el = h("div", { class: `chart ${mode}${giants ? " giants" : ""}` }, cols);
    const pip = (i, k) => cols[i].querySelectorAll(".pip")[4 - k];
    return {
      el, cols,
      fill(team, extra) {
        const all = extra ? [...team, extra] : team;
        board.rounds.forEach((r, i) => {
          const now = Rules.total(team, r.ground, r.weather, r.giant) / toughest(r, Rules.hasGiant(team)), then = Rules.total(all, r.ground, r.weather, r.giant) / toughest(r, Rules.hasGiant(all));
          cols[i].style.setProperty("--now", Math.min(1, Math.min(now, then)));
          cols[i].style.setProperty("--then", Math.min(1, Math.max(now, then)));
          cols[i].classList.toggle("down", then < now);
          cols[i].classList.toggle("full", then >= 1);
        });
      },
      before(wins) { wins.forEach((w, i) => cols[i].append(h("small", { class: w === 5 ? "all" : "" }, w))); },
      mark(i, k, win) { pip(i, k).classList.add(win ? "won" : "lost"); },
      at(i) { cols.forEach((c, j) => c.classList.toggle("on", i === j)); },
    };
  }

  // ---------------------------------------------------------------- home

  function home() {
    run = null;
    const day = Save.today(), began = save.boards[1] !== undefined, next = Save.next(save);
    const board = began ? getBoard("day", day) : getBoard("n", 1), scene = began ? board.theme.scene : "savanna";
    Stage.go(scene);
    const done = save.days[day], row = Save.streak(save.days, day);
    const crowd = [], seen = new Set();
    for (let i = 0; crowd.length < 7; i++) { const p = Zoo.PLACES[(day * 7 + i * 5) % 18], a = p.animals[(day * 3 + i * 2) % p.animals.length]; if (!seen.has(a.pic)) { seen.add(a.pic); crowd.push(face(a, "walker")); } }
    put("home", scene,
      h("header", { class: "bar" }, h("button", { class: "round", "aria-label": "How to play", on: help }, "?"), h("span", { class: "where" }, row > 1 ? `${row} days in a row` : ""), soundButton()),
      h("h1", { class: "logo" }, "Wild", h("br"), "Fifty"),
      h("div", { class: "parade", "aria-hidden": "true" }, h("div", {}, crowd.slice(0, 3)), h("div", {}, crowd.slice(3))),
      h("p", { class: "what" }, "Draft five animals. Win fifty fights."),
      h("nav", {},
        began
          ? [h("button", { class: "main tall", on: between(() => open("day", day)) }, h("span", {}, "Today’s board", h("small", {}, done ? `${done[0]}–${50 - done[0]} on your first try` : board.theme.name)), h("span", { class: "side" }, done ? (done[1] === 50 ? "50–0" : `Best ${done[1]}`) : "New")),
            h("button", { class: "plain tall", on: between(() => open("n", next)) }, h("span", {}, `Board ${next}`, h("small", {}, getBoard("n", next).theme.name)), h("span", { class: "side" }, "Next")),
            h("button", { class: "ghost", on: () => leave(list) }, "All boards")]
          : h("button", { class: "main tall one", on: () => { Sound.start(); open("n", 1); } }, "Play")));
  }

  function list() {
    const next = Save.next(save), last = Math.max(next, ...Object.keys(save.boards).map(Number));
    const tiles = [];
    for (let n = 1; n <= last; n++) {
      const best = save.boards[n];
      tiles.push(h("button", { class: `tile${best === 50 ? " gold" : best === undefined ? " new" : ""}`, on: between(() => open("n", n)), "aria-label": `Board ${n}${best === undefined ? ", new" : `, best ${best} wins`}` }, h("b", {}, n), h("small", {}, best === undefined ? "New" : `${best}–${50 - best}`)));
    }
    const perfect = Object.values(save.boards).filter((b) => b === 50).length + Object.values(save.days).filter((d) => d[1] === 50).length;
    put("list", Stage.scene.id, bar("All boards"), h("p", { class: "count" }, perfect ? `${plural(perfect, "perfect board")} so far` : "Win all fifty to turn a board gold"), h("div", { class: "tiles" }, tiles));
  }

  function help() {
    Sound.play("click");
    const rows = Object.entries(Zoo.TRAITS).map(([id, t]) => h("li", {}, h("span", { class: "chip" }, icon(id), t.name), h("span", {}, t.text)));
    const d = h("dialog", { class: "sheet", "aria-label": "How to play" },
      h("h2", {}, "How to play"),
      h("p", {}, "Five spins show you five places. Take one animal from each."),
      h("p", { class: "keys" }, GROUND.map((g, i) => h("span", { class: `num g${i}` }, icon(g), g))),
      h("p", {}, "Your team then fights ten rounds of five rivals. Add up your animals’ numbers for that ground: if you match the rival or beat it, you win."),
      h("ul", {}, rows),
      h("p", {}, "There are no dice. The same team always gets the same record, and every board can be won 50–0."),
      h("p", { class: "credit" }, "Animal pictures: Fluent Emoji © Microsoft, MIT licence."),
      h("button", { class: "main", on: () => d.close() }, "Got it"));
    d.onclose = () => d.remove();
    d.onclick = (e) => { if (e.target === d) d.close(); };
    document.body.append(d);
    d.showModal();
    d.scrollTop = 0; // opening it jumps to the button at the bottom
  }

  // ---------------------------------------------------------------- the draft

  const label = (kind, n) => (kind === "day" ? Save.dayText(n) : `Board ${n}`);

  function open(kind, n) {
    if (halves.has(kind + n)) { run = halves.get(kind + n); draft(); return; }
    run = { kind, n, board: getBoard(kind, n), label: label(kind, n), spin: 0, team: [], swapped: [0, 0, 0, 0, 0], free: 1, paid: 1, sel: -1, last: latest.get(kind + n) };
    if (run.last) draft(); else intro();
  }

  function intro() {
    const b = run.board, count = (f) => b.rounds.filter(f).length, night = count((r) => r.weather === 1), snow = count((r) => r.weather === 2), giant = count((r) => r.giant);
    Stage.go(b.theme.scene);
    const plan = chart(b, "score");
    const key = (cls, name, text) => h("li", {}, h("span", { class: cls }, icon(name)), text);
    put("intro", b.theme.scene, bar(run.label),
      h("div", { class: "big" }, h("h2", {}, b.theme.name)),
      h("section", { class: "panel" },
        h("p", {}, "Your ten rounds. Each one has five rivals."),
        plan.el,
        h("ul", { class: "legend" },
          [0, 1, 2].map((g) => key(`num g${g}`, GROUND[g], `${count((r) => r.ground === g)} ${WHERE[g]}`)),
          night > 0 && key("key night", "night", `${night} at night`), snow > 0 && key("key snow", "snow", `${snow} in the snow`), giant > 0 && key("key", "giant", `${giant} against Giants`))),
      h("button", { class: "main tall one", on: () => { Sound.start(); draft(); } }, "First spin"));
  }

  const offered = () => (run.swapped[run.spin] ? run.board.others : run.board.spins)[run.spin];

  function draft() {
    ui = {
      chart: chart(run.board, "plan"), step: h("small"), title: h("h2"), cards: h("div", { class: "cards" }), tip: h("p", { class: "tip" }),
      slots: [0, 1, 2, 3, 4].map(() => h("span", { class: "slot" })), swap: h("button", { class: "swap", on: swap }), take: h("button", { class: "main", on: () => take() }),
    };
    ui.place = h("div", { class: "place" }, ui.step, ui.title);
    if (run.last) ui.chart.before(run.last);
    ui.chart.el.setAttribute("role", "img");
    halves.set(run.kind + run.n, run);
    run.team.forEach((a, k) => { ui.slots[k].replaceChildren(face(a)); ui.slots[k].classList.add("in"); });
    ui.chart.fill(run.team);
    put("draft", Stage.scene.id, bar(`${run.label} · ${run.board.theme.name}`), ui.chart.el, ui.place, ui.cards, ui.tip, h("div", { class: "slots", "aria-hidden": "true" }, ui.slots), h("div", { class: "go" }, ui.swap, ui.take));
    run.spin = Math.min(4, run.team.length);
    if (run.team.length === 5) ready(); else spin();
  }

  // The wheel only shows off: what comes up on a board is fixed and the same for everyone.
  function spin() {
    const set = offered(), names = Zoo.PLACES.filter((p) => p !== set.place), turn = ++run.turn || (run.turn = 1);
    run.sel = -1; run.busy = true;
    ui.cards.replaceChildren();
    ui.tip.textContent = ""; buttons();
    const land = () => {
      if (!run || run.turn !== turn) return;
      ui.place.replaceChildren(ui.step, ui.title);
      ui.step.textContent = `Spin ${run.spin + 1} of 5`; ui.title.textContent = set.place.name;
      Stage.go(set.place.id, { round: true }); colours(set.place.id);
      Sound.play("stomp", { vol: 0.5 }); Sound.note(2 + run.spin, { vol: 0.35 }); Sound.note(4 + run.spin, { vol: 0.35, delay: 0.07 });
      ui.cards.replaceChildren(...set.animals.map(card));
      run.busy = false; buttons(); hint();
      say(`Spin ${run.spin + 1}: ${set.place.name}. ${set.animals.map((a) => a.name).join(", ")}.`);
    };
    if (calm.matches) { land(); return; }
    const rows = [], from = run.spin * 5 + run.swapped[run.spin] * 3;
    for (let i = 0; i < 12; i++) rows.push(names[(from + i * 5) % names.length]);
    rows.push(set.place);
    const strip = h("div", { class: "strip" }, rows.map((p) => h("span", { style: `background:${Scenes.S[p.id].sky};color:${Scenes.S[p.id].on}` }, p.name)));
    ui.place.replaceChildren(h("div", { class: "reel" }, strip));
    const len = run.spin || run.last ? 800 : 1300, step = 100 / rows.length;
    const a = strip.animate([{ transform: "translateY(0)" }, { transform: `translateY(-${step * (rows.length - 1)}%)` }], { duration: len, easing: "cubic-bezier(.15,.6,.25,1)", fill: "forwards" });
    for (let i = 0; i < 9; i++) Sound.play("tick", { vol: 0.35, delay: (len / 1000) * 0.9 * Math.pow(i / 9, 2.1) });
    a.onfinish = land;
    ui.place.onclick = () => a.finish();
  }

  function card(a, i) {
    return h("button", { class: "card", style: `--i:${i}`, "aria-pressed": "false", on: () => choose(i), "aria-label": `${a.name}: land ${a.n[0]}, water ${a.n[1]}, sky ${a.n[2]}${a.trait ? `, ${Zoo.TRAITS[a.trait].name}` : ""}` },
      face(a), h("span", { class: "nums" }, a.n.map((v, g) => h("span", { class: `num g${g}${v ? "" : " none"}` }, icon(GROUND[g]), v || "–"))),
      h("b", {}, a.name), a.trait ? h("span", { class: "chip" }, icon(a.trait), Zoo.TRAITS[a.trait].name) : h("span", { class: "chip off" }, "No power"));
  }

  // What the animal's power means for this team on this board.
  function power(a) {
    const have = (t) => run.team.filter((b) => b.trait === t).length, rounds = (f) => run.board.rounds.filter(f).length;
    switch (a.trait) {
      case "pack": { const n = have("pack"); return n === 2 ? "Your third Pack animal: +2 for each of them." : n > 2 ? "A fourth Pack animal breaks the Pack bonus. It needs exactly three." : `Exactly three Pack animals get +2 each. You have ${n}.`; }
      case "loner": return have("loner") ? "You already have a Loner. Two Loners get no bonus." : "+2 as long as it is your only Loner.";
      case "venom": { const n = rounds((r) => r.giant); return n ? `+6 in the ${n > 1 ? `${n} rounds` : "round"} against Giants.` : "+6 against Giants, but there are none on this board."; }
      case "night": { const n = rounds((r) => r.weather === 1); return n > 1 ? `+6 in the ${n} night rounds.` : n ? "+6 in the night round." : "+6 at night, but this board has no night."; }
      case "snow": { const n = rounds((r) => r.weather === 2); return n > 1 ? `+6 in the ${n} snow rounds.` : n ? "+6 in the snow round." : "+6 in the snow, but this board has none."; }
      case "giant": return "Very strong, but rivals with Venom get +6 against you.";
      case "mimic": return "Fights as well as your best other animal there, minus 1.";
      default: return "No special power, just its numbers.";
    }
  }

  // A few words the first time round, one thing at a time.
  function hint() {
    const first = ["Pick one animal. The bars above are your ten rounds.", "Fill a bar to the top and you win all of that round.", "A dash means it cannot fight there.", "Tap an animal to read its power."];
    ui.tip.textContent = save.runs === 0 && first[run.spin] ? first[run.spin] : run.last && run.spin === 0 ? "The small numbers show how many you beat last time." : "";
  }

  function choose(i) {
    if (run.busy) return;
    if (run.sel === i) { if (performance.now() - run.when > 400) take(); return; } // a double tap is not a decision
    run.when = performance.now();
    const a = offered().animals[i];
    run.sel = i;
    [...ui.cards.children].forEach((c, k) => c.setAttribute("aria-pressed", String(k === i)));
    ui.tip.textContent = power(a);
    ui.chart.fill(run.team, a);
    Sound.note(1 + i, { vol: 0.4 });
    buttons();
  }

  function buttons() {
    const full = run.team.length === 5, a = run.sel >= 0 ? offered().animals[run.sel] : null;
    ui.take.disabled = run.busy || (!a && !full);
    ui.take.textContent = full ? "Start the fights" : a ? `Take ${a.name}` : "Pick an animal";
    const done = run.swapped[run.spin], can = !full && !done && !run.busy && (run.free || run.paid);
    ui.swap.hidden = full;
    ui.swap.disabled = !can;
    ui.swap.replaceChildren(icon(run.free || !run.paid || done ? "swap" : "film"), h("span", {}, "New place", h("small", {}, done ? "used here" : run.free ? "1 free" : run.paid ? "1 for an ad" : "none left")));
  }

  function swap() {
    if (run.busy || run.swapped[run.spin]) return;
    const go = () => { run.swapped[run.spin] = 1; spin(); };
    if (run.free) { run.free--; Sound.play("click"); go(); return; }
    if (!run.paid) return;
    const r = run;
    Ads.reward("see another place").then((seen) => { if (seen && run === r) { run.paid--; go(); } });
  }

  function take() {
    if (run.team.length === 5) { battle(); return; }
    if (run.busy || run.sel < 0) return;
    const k = run.team.length, a = offered().animals[run.sel], el = ui.cards.children[run.sel].querySelector("img"), slot = ui.slots[k], r = run;
    run.busy = true;
    run.team.push(a);
    Sound.play("star", { vol: 0.5, rate: 0.9 + k * 0.06 });
    const settle = () => { slot.replaceChildren(face(a)); slot.classList.add("in"); };
    if (calm.matches) settle();
    else {
      const p = el.getBoundingClientRect(), q = slot.getBoundingClientRect(), fly = face(a, "fly");
      fly.style.cssText = `left:${p.left}px;top:${p.top}px;width:${p.width}px;height:${p.height}px`;
      document.body.append(fly);
      const dx = q.left + q.width / 2 - p.left - p.width / 2, dy = q.top + q.height / 2 - p.top - p.height / 2, z = q.width / p.width;
      fly.animate([{ transform: "none" }, { transform: `translate(${dx * 0.45}px,${dy * 0.45 - 60}px) scale(${(1 + z) / 2})`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(${z})` }], { duration: 360, easing: "ease-in-out" }).onfinish = () => { fly.remove(); settle(); };
      el.style.visibility = "hidden";
      ui.cards.classList.add("out");
    }
    ui.chart.fill(run.team);
    ui.tip.textContent = "";
    ui.take.disabled = true;
    later = setTimeout(() => {
      if (run !== r) return;
      ui.cards.classList.remove("out");
      if (run.team.length === 5) ready(); else { run.spin++; spin(); }
    }, calm.matches ? 0 : 400);
  }

  function ready() {
    run.busy = false;
    ui.step.textContent = "Your team"; ui.title.textContent = "All five";
    ui.cards.replaceChildren(h("div", { class: "lineup" }, run.team.map((a, i) => h("figure", { style: `--i:${i}` }, face(a), h("figcaption", {}, a.name)))));
    ui.tip.textContent = "Ten rounds, fifty rivals. Same team, same result, every time.";
    buttons();
    Sound.play("chime", { vol: 0.5 });
    say("Your team is complete. Start the fights.");
  }

  // ---------------------------------------------------------------- the fights

  function battle() {
    const b = run.board, result = Rules.play(b, run.team), score = chart(b, "score"), r = run;
    let wins = 0, lost = 0;
    run.result = result;
    const num = h("div", { class: "tally" }, "0–0"), what = h("p", { class: "round-name" });
    const end = () => { fight = null; if (run === r) finish(); };
    put("battle", ["land", "water", "air"][b.rounds[0].ground], bar(run.label), score.el, num, what, h("button", { class: "plain skip", on: () => { if (fight) { const f = fight; fight = null; f.stop(); end(); } } }, "Skip"));
    if (calm.matches) { end(); return; }
    const wide = window.innerWidth > window.innerHeight;
    fight = Stage.fight(b, run.team, result, {
      round(i) {
        score.at(i);
        const q = b.rounds[i];
        const s = Scenes.S[["land", "water", "air"][q.ground]];
        root.style.setProperty("--on", q.weather === 1 ? "#ffffff" : s.on);
        root.style.setProperty("--halo", q.weather === 1 ? "#2b2563" : q.weather === 2 ? "#f3f7fb" : s.sky);
        what.textContent = `Round ${i + 1}: ${named(q)}`;
        Sound.play("tick", { vol: 0.5 });
      },
      fight(i, k, win) {
        if (win) wins++; else lost++;
        score.mark(i, k, win);
        num.textContent = `${wins}–${lost}`;
        if (win) Sound.note(k * 2 + (i % 2), { vol: 0.42 }); else Sound.drop(0.55);
      },
      end,
    }, { quick: save.runs > 0, top: (wide ? score.el : what).getBoundingClientRect().bottom + 6, bottom: wide ? window.innerHeight - 8 : app.querySelector(".skip").getBoundingClientRect().top - 6 });
    app.onclick = (e) => { if (fight && !e.target.closest("button")) fight.hurry(); };
  }

  // ---------------------------------------------------------------- the result

  function finish() {
    app.onclick = null;
    const { board: b, result, kind, n } = run, wins = result.wins, perfect = wins === 50;
    const news = Save.finish(save, kind === "day" ? { day: n, wins } : { number: n, wins });
    keep(); Ads.runEnded();
    latest.set(kind + n, result.rounds.map((r) => r.wins)); halves.delete(kind + n);
    const beaten = Math.floor(Rules.beats(b.census.tally, wins) * 100), all = b.census.all.toLocaleString("en-US");
    const score = chart(b, "score", (i) => { Sound.play("click"); detail(i); }), about = h("div", { class: "about" });
    result.rounds.forEach((r, i) => r.fights.forEach((f, k) => score.mark(i, k, f.win)));
    const detail = (i) => {
      score.at(i);
      const res = result.rounds[i];
      about.replaceChildren(
        h("p", {}, h("b", {}, `Round ${i + 1}`), ` ${named(b.rounds[i])}. Your strength: `, h("b", {}, res.mine)),
        h("ol", {}, res.fights.map((f) => h("li", { class: f.win ? "won" : "lost" }, h("span", { class: "faces" }, f.rival.map((a) => face(a))), h("b", {}, f.theirs), h("span", {}, f.win ? "Won" : "Lost")))));
    };
    const worst = result.rounds.reduce((w, r, i) => (r.wins < result.rounds[w].wins ? i : w), 0);
    const streak = kind === "day" ? Save.streak(save.days, n) : 0;
    const lostOn = [0, 0, 0]; b.rounds.forEach((r, i) => { lostOn[r.ground] += 5 - result.rounds[i].wins; });
    const weak = WHERE[lostOn.indexOf(Math.max(...lostOn))];
    const line = perfect ? `Perfect. Only ${plural(b.census.tally[50], "team")} out of ${all} can do that here.` : `${wins >= 45 ? `Only ${50 - wins} short of perfect. ` : ""}Better than ${beaten}% of possible teams.${wins < 45 ? ` You lost most ${weak}.` : ""}`;
    const note = kind === "day" && news.first ? (streak > 1 ? `${streak} days in a row` : "Your first try counts for today") : news.best && news.before !== null ? `New best. It was ${news.before}.` : "";
    const share = h("button", { class: "plain", on: () => send(share) }, icon("share"), "Share");
    const next = kind === "day" ? Save.next(save) : n + 1;
    Stage.go(b.theme.scene);
    put(`result${perfect ? " perfect" : ""}`, b.theme.scene, bar(run.label),
      h("div", { class: "record" }, h("h2", { "aria-label": `${wins} wins, ${50 - wins} losses` }, `${wins}–${50 - wins}`), note && h("p", { class: "note" }, note)),
      h("section", { class: "panel" }, h("p", { class: "line" }, line), score.el, about, save.runs < 4 && h("p", { class: "soft" }, "Tap a round to see its rivals.")),
      h("div", { class: "ends" }, perfect ? h("button", { class: "main", on: between(() => open("n", next)) }, `Board ${next}`) : h("button", { class: "main", on: between(() => open(kind, n)) }, "Try again"),
        h("div", { class: "pair" }, share, perfect ? h("button", { class: "plain", on: between(home) }, "Home") : h("button", { class: "plain", on: between(() => open("n", next)) }, `Board ${next}`))));
    detail(worst);
    if (perfect) { Sound.play("clear"); party(); } else Sound.play(wins >= 40 ? "chime" : "star", { vol: 0.6 });
    say(`${wins} wins, ${50 - wins} losses. ${line}`);
  }

  // Ten rounds across, five rivals up: the shape of the run without giving the team away.
  function squares() {
    const rows = [];
    for (let k = 4; k >= 0; k--) rows.push(run.result.rounds.map((r) => (r.fights[k].win ? "🟩" : "🟥")).join(""));
    return [`Wild Fifty, ${run.label}: ${run.result.wins}–${50 - run.result.wins}`, ...rows, SHARE_LINK].filter(Boolean).join("\n");
  }
  function send(button) {
    const text = squares(), told = (t) => { button.replaceChildren(icon(t === "Copied" ? "check" : "share"), t); setTimeout(() => button.replaceChildren(icon("share"), "Share"), 1800); };
    Sound.play("click");
    const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => told("Copied"), () => {
      const t = h("textarea", { class: "off-screen" }); t.value = text; document.body.append(t); t.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e) { /* told below */ }
      t.remove(); told(ok ? "Copied" : "Can’t copy here");
    });
    if (navigator.share && matchMedia("(pointer: coarse)").matches) navigator.share({ text }).catch((e) => { if (!e || e.name !== "AbortError") copy(); }); else copy();
  }

  function party() {
    if (calm.matches) return;
    const box = h("div", { class: "party", "aria-hidden": "true" }), c = ["#ffd32e", "#ffffff", "#ff6b57", "#33b6ff", "#7cdb4b"];
    for (let i = 0; i < 60; i++) box.append(h("i", { style: `left:${(i * 37) % 100}%;background:${c[i % 5]};animation-delay:${(i % 12) * 0.09}s;animation-duration:${2.2 + (i % 7) * 0.25}s;--r:${(i * 71) % 360}deg` }));
    document.body.append(box);
    setTimeout(() => box.remove(), 5200);
  }

  // ---------------------------------------------------------------- start

  window.addEventListener("pointerdown", () => Sound.start(), { passive: true });
  window.addEventListener("keydown", (e) => {
    if (Ads.showing || document.querySelector("dialog[open]") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (screen === "draft" && /^[1-4]$/.test(e.key) && ui.cards.children[e.key - 1]) { Sound.start(); choose(e.key - 1); }
    else if (e.key === "Escape" && screen !== "home") leave(home);
    else if (e.key === "Enter" && document.activeElement === document.body) { const b = app.querySelector(".main:not(:disabled)"); if (b) { e.preventDefault(); b.click(); } }
  });
  document.addEventListener("visibilitychange", () => Sound.hidden(document.hidden));
  // The Android back button: true if the game used it.
  window.gameBack = () => {
    if (Ads.showing) return true;
    const d = document.querySelector("dialog[open]");
    if (d) { d.close(); return true; }
    if (screen === "home") return false;
    leave(home);
    return true;
  };
  Sound.set(save.sound);
  Ads.init({ open() { Sound.hush(true); }, close() { Sound.hush(false); } });
  if (location.hash === "#test") window.WF = { get run() { return run; }, get screen() { return screen; }, save, getBoard, open, squares, get busy() { return !!(run && run.busy); } };
  home();
})();
