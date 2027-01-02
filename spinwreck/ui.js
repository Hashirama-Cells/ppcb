// The game around the table: screens, the thumb, turns, what is kept, and the daily trick.
// physics.js says what happens, render.js draws it, sound.js plays it, ads.js does the ads.
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const canvas = $("table");
  const WORLDS = [
    { name: "The Bench", about: "Bank shots" },
    { name: "Curve", about: "Spin" },
    { name: "Hop", about: "Tap to leap" },
  ];
  const HINTS = {
    "w1-01": "Pull back, let go",
    "w1-02": "Bounce off the wall",
    "w1-03": "Rubber throws you back",
    "w2-01": "New: pick a curve below",
    "w2-02": "A spinning top bends off walls",
    "w3-01": "New: tap while it flies",
    "w3-02": "Tap so you land on the pots",
    "w3-03": "Kegs burst what is near",
    "w3-09": "Send the stone rolling",
    "w3-10": "The brass plate opens the gate",
  };
  // The pull: how far the thumb goes for each of the twelve notches, in screen pixels.
  const CANCEL = 14, FIRST = 18, STEP = 11;
  const pullFor = (str) => FIRST + (str - 1) * STEP;

  // ---------------------------------------------------------------- what is kept

  const KEY = "spinwreck-v1";
  const fresh = () => ({ v: 1, started: false, stars: {}, skipped: {}, fails: {}, sound: true, music: true, top: "cherry", daily: { day: 0, level: "", streak: 0, last: -9 } });
  function read() {
    const s = fresh();
    try {
      const got = JSON.parse(localStorage.getItem(KEY));
      if (got && got.v === 1) {
        for (const key in s) if (got[key] !== undefined && typeof got[key] === typeof s[key] && got[key] !== null) s[key] = got[key];
      }
    } catch (e) { /* no storage, or nothing sensible in it: start fresh */ }
    return s;
  }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* played on without keeping */ } }
  let save = read();

  const starsOf = (i) => save.stars[LEVELS[i].id] || 0;
  const passed = (i) => starsOf(i) > 0 || !!save.skipped[LEVELS[i].id];
  const open = (i) => i === 0 || passed(i - 1) || passed(i);
  const totalStars = () => LEVELS.reduce((n, d, i) => n + starsOf(i), 0);
  const nextLevel = () => { const i = LEVELS.findIndex((d, j) => !passed(j)); return i < 0 ? LEVELS.length - 1 : i; };
  const skinNow = () => Render.SKINS.find((s) => s.id === save.top && s.need <= totalStars()) || Render.SKINS[0];
  const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const streakNow = () => (save.daily.last >= today() - 1 ? save.daily.streak : 0);

  // ---------------------------------------------------------------- icons

  const ICON = {
    back: '<path d="M14.5 5 7.5 12l7 7" fill="none" stroke-width="3.2"/>',
    restart: '<path d="M5.5 12a6.7 6.7 0 1 0 2.2-5" fill="none" stroke-width="2.8"/><path d="M4.2 3.6 5 9.4l5.7-1.2z" stroke="none" fill="currentColor"/>',
    sound: '<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z" fill="currentColor" stroke-width="1.5"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" fill="none" stroke-width="2.1"/>',
    mute: '<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4z" fill="currentColor" stroke-width="1.5"/><path d="m15.5 9.5 5 5m0-5-5 5" fill="none" stroke-width="2.3"/>',
    music: '<path d="M9 18V5.5l11-2.2v12.5" fill="none" stroke-width="2.2"/><ellipse cx="6.4" cy="18" rx="3" ry="2.4" fill="currentColor" stroke="none"/><ellipse cx="17.4" cy="15.9" rx="3" ry="2.4" fill="currentColor" stroke="none"/>',
    nomusic: '<path d="M9 18V5.5l11-2.2v12.5" fill="none" stroke-width="2.2" opacity=".45"/><ellipse cx="6.4" cy="18" rx="3" ry="2.4" fill="currentColor" stroke="none" opacity=".45"/><ellipse cx="17.4" cy="15.9" rx="3" ry="2.4" fill="currentColor" stroke="none" opacity=".45"/><path d="m4 4 16 16" stroke-width="2.6" fill="none"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor" stroke="none"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke-width="2.4"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke-width="2"/><path d="m10 9 5.5 3-5.5 3z" fill="currentColor" stroke="none"/>',
    flame: '<path d="M12.5 2.5c.7 4-4.8 6-5.8 10.2-.9 3.7 1.4 8.3 5.5 8.6 4.100.3 6.600-2.800 6.300-6.600-.2-2.6-1.8-4.4-2.6-5.3 0 1.8-.8 3-2 3.4 1-3.9-.1-7.9-1.4-10.3z" fill="currentColor" stroke="none"/>',
    grid: '<g fill="currentColor" stroke="none"><rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/></g>',
    left: '<path d="M15.5 20.5C16 13 13 9 7 8.2" fill="none" stroke-width="2.8"/><path d="m3.2 7.7 7-4.2-.8 9z" fill="currentColor" stroke="none"/>',
    straight: '<path d="M12 20.5V8.5" fill="none" stroke-width="2.8"/><path d="m12 2.8 4.6 7.2H7.4z" fill="currentColor" stroke="none"/>',
    right: '<path d="M8.5 20.5C8 13 11 9 17 8.2" fill="none" stroke-width="2.8"/><path d="m20.8 7.7-7-4.2.8 9z" fill="currentColor" stroke="none"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
  const STAR = "M12 1.6l3.1 6.5 7.1.9-5.2 4.9 1.4 7-6.4-3.5-6.4 3.5 1.4-7L1.8 9l7.1-.9z";
  const star = (on, cls = "") => `<svg class="star${on ? " on" : ""} ${cls}" viewBox="0 0 24 23" aria-hidden="true"><path d="${STAR}"/></svg>`;

  // ---------------------------------------------------------------- where we are

  let screen = "";          // "title", "map", "tops" or "play"
  let play = null;          // the level in hand
  let view = { W: 0, H: 0, table: null };
  let speed = 1;            // for testing only
  const guides = {};        // what "Show me" left behind, this visit
  const dots = new Float64Array(64);
  const still = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  // A table for the front page: nothing to do on it but look.
  const FRONT = {
    id: "front", name: "Front", world: 1,
    pots: [[13, 20], [86, 17], [91, 88]],
    bottles: [[27, 10], [73, 9], [9, 45], [92, 56]],
    kegs: [[89, 34]],
    bumpers: [[10, 82]],
  };

  function margins() {
    const W = window.innerWidth, H = window.innerHeight;
    if (screen === "title" && H > W) return { top: Math.round(H * 0.19), bottom: 0, left: 6, right: 6 }; // under the name
    // on its side the front table keeps to the left half, under the name, clear of the buttons
    if (screen === "title") return { top: Math.round(H * 0.25), bottom: 4, left: 6, right: Math.round(W * 0.46) };
    if (screen !== "play") return { top: 10, bottom: 10, left: 6, right: 6 };
    if (W > H) { const side = Math.max(132, Math.min(W * 0.26, 240)); return { top: 5, bottom: 5, left: side, right: side }; }
    return { top: Math.max(86, Math.min(H * 0.125, 112)), bottom: Math.max(66, Math.min(H * 0.1, 92)), left: 5, right: 5 };
  }

  function layout(rebuild) {
    const W = window.innerWidth, H = window.innerHeight;
    if (!W || !H) return;
    view = { W, H, table: Render.resize(W, H, Math.min(window.devicePixelRatio || 1, 2), margins()) };
    document.body.classList.toggle("wide", W > H);
    const t = view.table, css = document.documentElement.style;
    css.setProperty("--table-left", `${Math.max(0, t.left)}px`);
    css.setProperty("--table-right", `${Math.max(0, W - t.right)}px`);
    css.setProperty("--table-top", `${Math.max(0, t.top)}px`);
    css.setProperty("--table-foot", `${Math.round(t.oy + 150 * t.s)}px`);
    if (rebuild) Render.rebuild();
  }

  function show(name) {
    screen = name;
    for (const id of ["hud", "title", "map", "tops"]) $(id).hidden = id !== (name === "play" ? "hud" : name);
    $("card").hidden = true;
    document.body.dataset.screen = name;
  }

  // ---------------------------------------------------------------- the front page

  let front = null;
  function frontTable() {
    front = { level: Physics.compile(FRONT) };
    Render.setLevel(front.level, { noStart: true });
  }

  function toggles(box) {
    box.innerHTML = `<button class="round" data-set="sound" aria-label="Sound" aria-pressed="${save.sound}">${icon(save.sound ? "sound" : "mute")}</button><button class="round" data-set="music" aria-label="Music" aria-pressed="${save.music}">${icon(save.music ? "music" : "nomusic")}</button>`;
    for (const b of box.children) {
      b.onclick = () => {
        const what = b.dataset.set;
        save[what] = !save[what];
        write();
        if (what === "sound") Sound.setSound(save.sound); else Sound.setMusic(save.music);
        click();
        toggles(box);
      };
    }
  }

  function title() {
    play = null;
    show("title");
    layout(false);
    frontTable();
    Sound.spin(0);
    const i = nextLevel();
    $("play").innerHTML = `<b>Play</b><small>Level ${i + 1}</small>`;
    const cleared = LEVELS.some((d, j) => starsOf(j) > 0);
    const done = save.daily.last === today();
    $("daily").hidden = !cleared;
    $("daily").innerHTML = `${icon("flame")}<span><b>Daily trick</b><small>${done ? `Done today, ${streakNow()} in a row` : streakNow() ? `${streakNow()} in a row, keep it` : "One flick, one level"}</small></span>`;
    $("daily").classList.toggle("done", done);
    Render.topIcon($("tops-icon"), skinNow(), 30);
    $("total").innerHTML = `${star(true)}<span>${totalStars()}<i>/${LEVELS.length * 3}</i></span>`;
    toggles($("title-toggles"));
  }

  function map(world) {
    play = null;
    show("map");
    layout(false);
    if (!front) frontTable();
    Sound.spin(0);
    const w = world || LEVELS[nextLevel()].world;
    $("tabs").innerHTML = WORLDS.map((d, i) => `<button role="tab" aria-selected="${i + 1 === w}" data-world="${i + 1}"><b>${d.name}</b><small>${d.about}</small></button>`).join("");
    for (const b of $("tabs").children) b.onclick = () => { click(); map(Number(b.dataset.world)); };
    let html = "";
    for (let i = (w - 1) * 12; i < w * 12; i++) {
      const n = starsOf(i), can = open(i), skipped = !n && save.skipped[LEVELS[i].id];
      html += `<button class="tile${can ? "" : " locked"}${n ? " cleared" : ""}${can && !n && !skipped ? " next" : ""}" data-level="${i}" ${can ? "" : "disabled"} aria-label="Level ${i + 1}${can ? "" : ", locked"}">` +
        (can ? `<b>${i + 1}</b><span class="stars">${skipped ? "<em>skipped</em>" : star(n > 0) + star(n > 1) + star(n > 2)}</span>` : icon("lock")) + "</button>";
    }
    $("tiles").innerHTML = html;
    for (const b of $("tiles").children) b.onclick = () => { click(); startLevel(Number(b.dataset.level)); };
    const mine = LEVELS.reduce((n, d, i) => n + (d.world === w ? starsOf(i) : 0), 0);
    $("map-stars").innerHTML = `${star(true)}<span>${mine}<i>/36</i></span>`;
    toggles($("map-toggles"));
  }

  function tops() {
    show("tops");
    layout(false);
    const have = totalStars();
    $("tops-stars").innerHTML = `${star(true)}<span>${have}<i>/${LEVELS.length * 3}</i></span>`;
    $("rack").innerHTML = Render.SKINS.map((s) => {
      const can = s.need <= have;
      return `<button class="peg${s.id === skinNow().id ? " chosen" : ""}${can ? "" : " locked"}" data-id="${s.id}" ${can ? "" : "disabled"}><canvas></canvas><b>${s.name}</b><small>${can ? (s.id === skinNow().id ? "in hand" : "choose") : `${star(true)} ${s.need}`}</small></button>`;
    }).join("");
    [...$("rack").children].forEach((b, i) => {
      Render.topIcon(b.querySelector("canvas"), Render.SKINS[i], 62);
      b.onclick = () => { save.top = b.dataset.id; write(); click(); tops(); };
    });
  }

  // ---------------------------------------------------------------- a level

  function startLevel(index, { daily = false } = {}) {
    const def = LEVELS[index];
    show("play");
    layout(false);
    const level = Physics.compile(def);
    play = {
      index, def, level, daily,
      state: Physics.createState(level),
      spin: 0, aim: null, slow: 0, wait: 0, then: null, pop: 0, counted: false,
      ghost: null, hint: daily ? "" : HINTS[def.id] || "", tried: false, demo: def.id === "w1-01" && !starsOf(index), demoT: 0,
    };
    Render.setLevel(level);
    const guide = guides[def.id];
    if (guide && !daily) play.spin = guide.spin;
    $("lvl").textContent = daily ? "Daily trick" : `Level ${index + 1}`;
    $("lvl-name").textContent = daily ? `${def.name}, one flick` : def.name;
    hud();
  }

  const maxShots = () => (play.daily ? 1 : Physics.C.SHOTS);
  const ready = () => play && !play.ghost && play.state.done && !play.state.cleared && play.state.shot < maxShots() && $("card").hidden && !Ads.showing;

  function hud() {
    if (!play) return;
    const st = play.state, skin = skinNow();
    const shots = $("shots"), n = maxShots();
    if (shots.dataset.key !== `${n}/${st.shot}/${skin.id}`) {
      shots.dataset.key = `${n}/${st.shot}/${skin.id}`;
      shots.innerHTML = "";
      shots.setAttribute("aria-label", `${n - st.shot} shots left`);
      for (let i = 0; i < n; i++) {
        const c = document.createElement("canvas");
        Render.topIcon(c, skin, 30);
        if (i >= n - st.shot) c.className = "used";
        shots.appendChild(c);
      }
    }
    $("spin").hidden = !play.level.spin;
    for (const b of $("spin").children) b.setAttribute("aria-pressed", String(Number(b.dataset.spin) === play.spin));
    const fails = save.fails[play.def.id] || 0, helpers = !play.daily && !play.ghost && !st.cleared && st.done;
    $("showme").hidden = !(helpers && fails >= 3);
    $("skip").hidden = !(helpers && fails >= 6 && !passed(play.index));
    $("bottom").classList.toggle("full", play.level.spin && !($("showme").hidden && $("skip").hidden));
    $("spin").classList.toggle("look", play.def.id === "w2-01" && !play.tried && !play.ghost);
    const note = $("hint");
    note.classList.toggle("high", play.def.id === "w1-01");
    const text = play.ghost ? "Watch this flick" : play.hint;
    note.hidden = !text;
    if (note.textContent !== text) note.textContent = text;
    note.classList.toggle("watch", !!play.ghost);
  }

  // An attempt that ended without clearing the table.
  function failed() {
    if (!play || play.counted || play.daily || play.state.cleared || play.state.shot === 0) return;
    play.counted = true;
    save.fails[play.def.id] = (save.fails[play.def.id] || 0) + 1;
    write();
    Ads.levelEnded(play.index + 1);
  }

  function again() {
    if (!play) return;
    const { index, daily, spin, hint } = play, def = play.def;
    $("card").hidden = true;
    play.state = Physics.createState(play.level);
    Object.assign(play, { aim: null, slow: 0, wait: 0, then: null, pop: 0, counted: false, ghost: null, spin, hint, index, daily, def });
    Render.sweep();
    Render.slowZoom(false);
    hud();
  }

  function setSpin(spin) {
    if (!play || play.ghost || !play.state.done) return;
    play.spin = spin;
    play.tried = true;
    if (play.aim) aimAt(play.aim.x, play.aim.y);
    Sound.play("tick", { rate: 0.8 + spin * 0.15, vol: 0.7 });
    hud();
  }

  // ---------------------------------------------------------------- the thumb

  function aimAt(x, y) {
    const a = play.aim;
    a.x = x; a.y = y;
    const dx = x - a.x0, dy = y - a.y0, len = Math.hypot(dx, dy);
    let str = 0, dir = a.dir;
    if (len >= CANCEL) {
      str = Math.max(1, Math.min(Physics.C.NOTCHES, 1 + Math.round((len - FIRST) / STEP)));
      dir = Physics.nearestDir(-dx, -dy);
    }
    if (str !== a.str || dir !== a.dir || a.spin !== play.spin) {
      if (str && (str !== a.str || dir !== a.dir)) Sound.play("tick", { rate: 0.85 + str * 0.06, vol: str !== a.str ? 0.75 : 0.35, gap: 0.028 });
      a.str = str; a.dir = dir; a.spin = play.spin;
      a.n = str ? Physics.preview(play.state, dir, str, play.spin, dots) : 0;
    }
  }

  function down(e) {
    Sound.start();
    if (screen !== "play" || !play || Ads.showing) return;
    e.preventDefault();
    const st = play.state;
    if (play.ghost) return;
    if (!st.done) { // the one tap in flight
      Physics.hop(st);
      return;
    }
    if (play.then === "next-shot") returnTop();
    if (!ready() || play.aim) return;
    play.demo = false;
    play.hint = play.def.id === "w3-01" || play.def.id === "w3-02" ? play.hint : "";
    play.aim = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, str: 0, dir: 0, n: 0, spin: play.spin };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine without */ }
    hud();
  }

  function move(e) {
    if (!play || !play.aim || e.pointerId !== play.aim.id) return;
    e.preventDefault();
    aimAt(e.clientX, e.clientY);
  }

  function up(e) {
    if (!play || !play.aim || e.pointerId !== play.aim.id) return;
    const a = play.aim;
    play.aim = null;
    if (a.str && ready()) flick(a.dir, a.str, play.spin);
  }

  function flick(dir, str, spin) {
    const st = play.state;
    if (!Physics.launch(st, dir, str, spin)) return;
    save.started = true;
    write();
    play.tried = true;
    play.wait = 0; play.then = null;
    Render.clearTrail();
    Sound.play("hop", { rate: 1.25 + str * 0.03, vol: 0.5 + str * 0.03 });
    hud();
  }

  // The shot is over and the top comes back to the chalk circle.
  function returnTop() {
    play.then = null; play.wait = 0; play.pop = 0;
    Render.clearTrail();
    hud();
  }

  // ---------------------------------------------------------------- what happens on the table

  function heard(e, soft) {
    const v = soft ? 0.55 : 1;
    const pick = (name, i, n = 3) => `${name}${1 + ((i || 0) % n)}`;
    switch (e.type) {
      case "break":
        Sound.play(pick(e.kind === "pot" ? "pot" : "glass", e.i), { vol: 0.95 * v, rate: 0.95 + (e.i % 5) * 0.03 });
        if (e.kind === "pot") Sound.play("stone", { vol: 0.5 * v, rate: 1.2 });
        if (e.n >= 2) Sound.play("chime", { vol: 0.5 * v, rate: 0.63 * Math.pow(2, Math.min(e.n - 2, 11) / 9), delay: 0.02, gap: 0.01 });
        break;
      case "boom":
        Sound.play("boom", { vol: 1.1 * v, rate: 0.85 });
        Sound.play("thud", { vol: 0.9 * v, rate: 0.65, delay: 0.015 });
        if (e.n >= 2) Sound.play("chime", { vol: 0.45 * v, rate: 0.63 * Math.pow(2, Math.min(e.n - 2, 11) / 9), delay: 0.06 });
        break;
      case "hit": {
        const hard = Math.min(1, e.speed / 240) * v;
        if (e.what === "rim") Sound.play("rim", { vol: 0.25 + hard * 0.55, rate: 1.05 });
        else if (e.what === "block") Sound.play(pick("wood", e.i, 2), { vol: 0.25 + hard * 0.75, rate: 0.92 + (e.i % 4) * 0.06 });
        else if (e.what === "bumper") Sound.play("bumper", { vol: 0.9 * v, rate: 1.05 + (e.i % 3) * 0.12 });
        else if (e.what === "post") Sound.play("post", { vol: 0.2 + hard * 0.6 });
        else if (e.what === "rail" || e.what === "gate") Sound.play("post", { vol: 0.2 + hard * 0.5, rate: 1.5 });
        else if (e.what === "keg") Sound.play("wood2", { vol: 0.3 + hard * 0.6, rate: 0.72 });
        else if (e.what === "pot") Sound.play("stone", { vol: 0.15 + hard * 0.5, rate: 1.55 });
        else if (e.what === "bottle") Sound.play("glass1", { vol: 0.25 * v, rate: 1.8 });
        else if (e.what === "stone") Sound.play("stone", { vol: 0.3 + hard * 0.7, rate: 0.8 });
        break;
      }
      case "fuse": Sound.play("fuse", { vol: 0.8 * v, rate: 1.4 }); break;
      case "hop": Sound.play("hop", { vol: 0.9 * v, rate: 1.1 }); break;
      case "land": Sound.play("stomp", { vol: 0.7 * v }); break;
      case "stonefall": Sound.play("thud", { vol: 0.9 * v, rate: 0.6 }); break;
      case "fall": Sound.play("thud", { vol: 0.75 * v, rate: 0.5 }); Sound.play("lose", { vol: 0.35 * v, rate: 0.8, delay: 0.12 }); break;
      case "plate": Sound.play("plate", { vol: v, rate: 0.8 }); break;
      case "gate": Sound.play("gate", { vol: 0.9 * v, rate: 0.7 }); break;
      case "topple":
        for (let i = 0; i < 4; i++) Sound.play(i % 2 ? "wood2" : "wood1", { vol: (0.26 - i * 0.05) * v, rate: 1.7 + i * 0.15, delay: i * i * 0.035 + i * 0.07, gap: 0.001 });
        break;
      case "clear": Sound.play("clear", { vol: 0.8 * v, delay: 0.12 }); break;
    }
  }

  function drain(st, ghost) {
    const list = st.events;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      Render.event(e, st);
      heard(e, ghost);
      if (e.type === "clear") { play.slow = 0.85; Render.slowZoom(true); }
      if (e.type === "hop" && !ghost && (play.def.id === "w3-01" || play.def.id === "w3-02")) { play.hint = ""; hud(); }
      if (e.type === "end") ended(ghost);
    }
    list.length = 0;
  }

  function ended(ghost) {
    const st = play.state;
    if (ghost) { play.then = "ghost-over"; play.wait = 1.3; return; }
    if (st.cleared) { play.then = "won"; play.wait = 0.75; }
    else if (st.shot >= maxShots()) { play.then = "lost"; play.wait = 0.8; failed(); }
    else { play.then = "next-shot"; play.wait = 0.55; }
    hud();
  }

  // ---------------------------------------------------------------- the end card

  function card(html, buttons) {
    const box = $("card-box");
    box.innerHTML = html;
    const row = document.createElement("div");
    row.className = "buttons";
    for (const [id, cls, label, act] of buttons) {
      const b = document.createElement("button");
      b.id = id; b.className = cls; b.innerHTML = label;
      b.onclick = () => { click(); act(); };
      row.appendChild(b);
    }
    box.appendChild(row);
    $("card").hidden = false;
  }

  // A break ad, if one is due, then on to what was asked for.
  function onward(then) {
    const p = play;
    $("card").hidden = true;
    Ads.pause().then(() => { if (play === p) then(); });
  }

  const adLabel = (name) => `${icon("film")}<span><b>${name}</b><small>watch an ad</small></span>`;

  function won() {
    const st = play.state, i = play.index, def = play.def, n = Physics.stars(st);
    const before = totalStars();
    if (play.daily) {
      const day = today();
      if (save.daily.last !== day) {
        save.daily.streak = save.daily.last === day - 1 ? save.daily.streak + 1 : 1;
        save.daily.last = day;
      }
    } else {
      save.stars[def.id] = Math.max(starsOf(i), n);
      delete save.skipped[def.id];
      save.fails[def.id] = 0;
      delete guides[def.id];
    }
    write();
    Ads.levelEnded(i + 1);
    const after = totalStars(), prize = Render.SKINS.filter((s) => s.need > before && s.need <= after).pop();
    const last = i === LEVELS.length - 1;
    let html;
    if (play.daily) {
      html = `<h2>Nailed it</h2><div class="streak">${icon("flame")}<b>${streakNow()}</b></div><p>${streakNow() === 1 ? "day" : "days"} in a row. A new trick tomorrow.</p>`;
    } else {
      html = `<h2>${last ? "All wrecked!" : n === 3 ? "Wrecked!" : n === 2 ? "Cleared!" : "Just made it!"}</h2><div class="trophies">${star(n > 0, "a")}${star(n > 1, "b")}${star(n > 2, "c")}</div><p>${n === 3 ? "One flick. Nothing left." : n === 2 ? "Two flicks. Can you do it in one?" : "Three flicks. There is a one-flick way."}</p>`;
    }
    if (prize) html += `<div class="prize"><canvas></canvas><span><b>New top: ${prize.name}</b><small>Find it under Tops</small></span></div>`;
    const buttons = play.daily
      ? [["next", "brass big", "Done", () => onward(title)]]
      : [["next", "brass big", last ? "All levels" : "Next", () => onward(() => (last ? map(3) : startLevel(i + 1)))],
        ["again", "wood", `${icon("restart")}<span>Again</span>`, () => onward(again)],
        ["levels", "wood", `${icon("grid")}<span>Levels</span>`, () => onward(() => map(def.world))]];
    card(html, buttons);
    if (prize) Render.topIcon($("card-box").querySelector(".prize canvas"), prize, 46);
    if (!play.daily) for (let s = 0; s < n; s++) Sound.play("star", { vol: 0.8, rate: 0.9 + s * 0.16, delay: 0.25 + s * 0.24, gap: 0.001 });
  }

  function lost() {
    const st = play.state, def = play.def, i = play.index, fails = save.fails[def.id] || 0;
    const left = st.left;
    Sound.play("lose", { vol: 0.5 });
    if (play.daily) {
      Ads.levelEnded(i + 1);
      card(`<h2>So close</h2><p>The daily trick takes one flick. ${left} still standing.</p>`, [
        ["again", "brass big", "Try again", () => onward(again)],
        ["levels", "wood", "Home", () => onward(title)],
      ]);
      return;
    }
    const buttons = [["again", "brass big", "Again", () => onward(again)]];
    if (fails >= 3) buttons.push(["card-showme", "wood ad-button", adLabel("Show me"), showMe]);
    if (fails >= 6 && !passed(i)) buttons.push(["card-skip", "wood ad-button", adLabel("Skip"), skip]);
    buttons.push(["levels", "wood", `${icon("grid")}<span>Levels</span>`, () => onward(() => map(def.world))]);
    card(`<h2>Out of tops</h2><div class="left"><b>${left}</b></div><p>${left === 1 ? "thing" : "things"} still standing</p>`, buttons);
  }

  // ---------------------------------------------------------------- ads the player asks for

  function showMe() {
    const p = play;
    if (!p || p.ghost || !p.state.done) return;
    const card_ = $("card"), was = !card_.hidden;
    card_.hidden = true;
    p.aim = null;
    Ads.reward("see the winning flick").then((seen) => {
      if (play !== p) return;
      if (!seen) { card_.hidden = !was; return; }
      startGhost();
    });
  }

  // The stored shot, played by a see-through top on a fresh table.
  function startGhost() {
    const p = play, sol = p.def.solution;
    again();
    p.demo = false;
    p.hint = "";
    p.spin = sol.spin;
    const state = Physics.createState(p.level);
    p.ghost = { state, sol, wait: 1.25, path: [p.level.start[0], p.level.start[1]], hop: null, sampled: 0, n: Physics.preview(p.state, sol.dir, sol.str, sol.spin, dots) };
    Sound.play("chime", { vol: 0.35, rate: 0.75 });
    hud();
  }

  function endGhost() {
    const p = play, g = p.ghost;
    const guide = { dir: g.sol.dir, str: g.sol.str, spin: g.sol.spin, path: g.path, hop: g.hop, x: p.level.start[0], y: p.level.start[1] };
    guides[p.def.id] = guide;
    p.ghost = null;
    again();
    p.spin = guide.spin;
    p.hint = p.level.hop ? "Your turn: copy the pull, then tap" : "Your turn: pull back to the ring";
    hud();
  }

  function skip() {
    const p = play;
    if (!p || p.ghost || !p.state.done) return;
    const card_ = $("card"), was = !card_.hidden;
    card_.hidden = true;
    p.aim = null;
    Ads.reward("skip this level").then((seen) => {
      if (play !== p) return;
      if (!seen) { card_.hidden = !was; return; }
      save.skipped[p.def.id] = 1;
      write();
      if (p.index < LEVELS.length - 1) startLevel(p.index + 1); else map(3);
    });
  }

  // ---------------------------------------------------------------- the clock

  let lastTime = 0, handState = null;

  // The hand that shows the pull, on the first level, until the first touch.
  function demo(dt) {
    play.demoT = (play.demoT + dt) % 2.7;
    const t = play.demoT, sol = play.def.solution, from = Render.toScreen(play.level.start[0], play.level.start[1]);
    const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const pull = ease((t - 0.5) / 0.9), len = pullFor(sol.str) * pull;
    const x0 = from.x, y0 = from.y + 14;
    const x = x0 - Physics.DIR_X[sol.dir] * len, y = y0 - Physics.DIR_Y[sol.dir] * len;
    const held = t > 0.35 && t < 2.05;
    const alpha = t < 0.3 ? t / 0.3 : t > 2.25 ? Math.max(0, 1 - (t - 2.25) / 0.35) : 1;
    const str = len < CANCEL ? 0 : Math.max(1, Math.round((len - FIRST) / STEP) + 1);
    let aim = null;
    if (held && str) {
      const n = Physics.preview(play.state, sol.dir, Math.min(str, sol.str), 0, dots);
      aim = { x: play.level.start[0], y: play.level.start[1], dir: sol.dir, str: Math.min(str, sol.str), dots, n, from: { x: x0, y: y0 }, to: { x, y } };
    }
    return { aim, hand: { x, y: y + (held ? 0 : 6), pressed: held, alpha } };
  }

  function step(dt) {
    const p = play;
    let slowScale = 1;
    if (p.slow > 0) {
      p.slow -= dt;
      slowScale = 0.24;
      if (p.slow <= 0) Render.slowZoom(false);
    }
    const g = p.ghost;
    let active = p.state, alpha = 0;
    if (g) {
      active = g.state;
      if (g.wait > 0) {
        g.wait -= dt;
        if (g.wait <= 0) {
          Physics.launch(g.state, g.sol.dir, g.sol.str, g.sol.spin, g.sol.hop || 0);
          Render.clearTrail();
          Sound.play("hop", { rate: 1.3, vol: 0.5 });
        }
      } else if (!g.state.done) {
        // in small pieces, so that the path it leaves is smooth at any frame rate
        let time = dt * slowScale * 0.85;
        while (time > 0 && !g.state.done) {
          const piece = Math.min(time, 1 / 60);
          alpha = Physics.advance(g.state, piece);
          time -= piece;
          const s = g.state, last = g.path.length - 2;
          if (s.mode === Physics.SPINNING && !s.cleared && s.tick < 900 && (s.x - g.path[last]) ** 2 + (s.y - g.path[last + 1]) ** 2 > 4) g.path.push(s.x, s.y);
          if (!g.hop && g.sol.hop && s.tick >= g.sol.hop) g.hop = { x: s.x, y: s.y };
        }
        drain(g.state, true);
      }
    } else if (!p.state.done) {
      alpha = Physics.advance(p.state, dt * slowScale);
      drain(p.state, false);
    }

    if (p.then && p.wait > 0) {
      p.wait -= dt;
      if (p.wait <= 0) {
        const then = p.then;
        if (then === "won") { p.then = null; won(); }
        else if (then === "lost") { p.then = null; lost(); }
        else if (then === "next-shot") returnTop();
        else if (then === "ghost-over") { p.then = null; endGhost(); }
        if (play !== p) return;
      }
    }

    const now = p.ghost ? p.ghost.state : p.state;
    const moving = !now.done && (now.mode === Physics.SPINNING);
    Sound.spin(moving ? Math.hypot(now.vx, now.vy) * (slowScale < 1 ? 0.5 : 1) : 0, now.air > 0);

    // what to draw
    p.pop = Math.min(1, p.pop + dt * 4);
    const scene = { state: now, alpha, skin: skinNow(), top: "idle", pop: p.pop, slow: slowScale, fxDt: dt * (slowScale < 1 ? 0.42 : 1), ghost: !!p.ghost };
    const resting = now.done && (now.cleared || p.then === "next-shot" || p.then === "lost" || now.shot >= maxShots() || (p.ghost && p.ghost.wait <= 0));
    if (!now.done || (resting && now.shot > 0)) scene.top = "live";
    const guide = !p.ghost && now.done && !now.cleared && now.shot < maxShots() ? guides[p.def.id] : null;
    if (guide && !p.daily) {
      guide.matched = !!p.aim && p.aim.dir === guide.dir && p.aim.str === guide.str && p.spin === guide.spin;
      scene.guide = guide;
    }
    // in the player's own flight the "tap here" mark stays on the table until they have hopped
    const kept = guides[p.def.id];
    if (!p.ghost && !p.daily && !now.done && !now.hopped && now.mode === Physics.SPINNING && kept && kept.hop) {
      scene.guide = { hop: kept.hop, path: kept.path, tapOnly: true };
    }
    if (p.ghost && p.ghost.wait > 0) { // it shows its pull first
      const s = p.ghost.sol;
      scene.aim = { x: p.level.start[0], y: p.level.start[1], dir: s.dir, str: Math.max(1, Math.round(s.str * Math.min(1, (1.25 - p.ghost.wait) / 0.7))), dots, n: p.ghost.n, quiet: false };
    }
    if (p.aim) {
      scene.aim = { x: p.level.start[0], y: p.level.start[1], dir: p.aim.dir, str: p.aim.str, dots, n: p.aim.n, from: { x: p.aim.x0, y: p.aim.y0 }, to: { x: p.aim.x, y: p.aim.y } };
    } else if (p.demo && ready()) {
      const d = demo(dt);
      scene.aim = d.aim; scene.hand = d.hand;
    }
    handState = scene.hand || null;
    Render.frame(dt, scene);
    // the word to tap, while the first hop level's top is flying
    const tap = !p.ghost && !p.state.done && !p.state.hopped && p.state.mode === Physics.SPINNING && (p.def.id === "w3-01" || p.def.id === "w3-02") && !starsOf(p.index);
    $("tap").hidden = !tap;
  }

  function tick(time) {
    const dt = Math.max(0, Math.min(0.05, (time - lastTime) / 1000 || 0)) * speed;
    lastTime = time;
    if (!document.hidden && !(Ads.showing)) {
      if (screen === "play" && play) step(dt);
      else if (front) {
        // the front page: a big top turning under the name
        const L = Render.layout, W = view.W, H = view.H, wide = W > H;
        const size = wide ? 74 * L.s : Math.min(W * 0.46, H * 0.23);
        const cx = wide ? L.ox + 50 * L.s : W / 2, cy = wide ? L.oy + 88 * L.s : H * 0.47;
        const big = screen === "title" ? size / (10.5 * L.s) : 0;
        Render.frame(dt, { state: null, skin: skinNow(), top: big ? "idle" : "none", pop: 1, bigTop: big, at: { x: (cx - L.ox) / L.s, y: (cy - L.oy) / L.s } });
      }
    }
    requestAnimationFrame(tick);
  }

  // ---------------------------------------------------------------- starting

  function click() { Sound.play("click", { vol: 0.8 }); }

  function wire() {
    canvas.addEventListener("pointerdown", down, { passive: false });
    canvas.addEventListener("pointermove", move, { passive: false });
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", () => { if (play) play.aim = null; });
    document.addEventListener("pointerdown", () => Sound.start(), { capture: true });
    document.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("touchmove", (e) => { if (!e.target.closest(".scroll")) e.preventDefault(); }, { passive: false });
    document.addEventListener("visibilitychange", () => { Sound.hidden(document.hidden); if (play) play.aim = null; });
    window.addEventListener("pagehide", () => Sound.hidden(true));
    window.addEventListener("pageshow", () => Sound.hidden(document.hidden));
    let pending = 0;
    const resized = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => { if (play) play.aim = null; layout(true); }); };
    window.addEventListener("resize", resized);
    window.addEventListener("orientationchange", resized);

    $("back").innerHTML = icon("back");
    $("restart").innerHTML = icon("restart");
    for (const b of document.querySelectorAll("[data-back]")) b.innerHTML = icon("back");
    for (const b of $("spin").children) {
      const s = Number(b.dataset.spin);
      b.innerHTML = `${icon(s < 0 ? "left" : s > 0 ? "right" : "straight")}<small>${s < 0 ? "Left" : s > 0 ? "Right" : "Straight"}</small>`;
      b.onclick = () => setSpin(s);
    }
    $("showme").innerHTML = adLabel("Show me");
    $("skip").innerHTML = adLabel("Skip");
    $("showme").onclick = () => { click(); showMe(); };
    $("skip").onclick = () => { click(); skip(); };
    $("back").onclick = () => { click(); const w = play && play.def.world, daily = play && play.daily; failed(); if (daily) title(); else map(w); };
    $("restart").onclick = () => {
      if (!play || play.ghost || Ads.showing) return;
      click();
      const between = play.state.done;
      failed();
      if (between) onward(again); else again();
    };
    $("play").onclick = () => { click(); startLevel(nextLevel()); };
    $("levels").onclick = () => { click(); map(); };
    $("daily").onclick = () => {
      click();
      const day = today();
      if (save.daily.day !== day || !LEVELS.some((d) => d.id === save.daily.level)) {
        const cleared = LEVELS.map((d, i) => i).filter((i) => starsOf(i) > 0);
        save.daily.day = day;
        save.daily.level = LEVELS[cleared[day % cleared.length]].id;
        write();
      }
      startLevel(LEVELS.findIndex((d) => d.id === save.daily.level), { daily: true });
    };
    $("tops-button").onclick = () => { click(); tops(); };
    $("map-back").onclick = () => { click(); title(); };
    $("tops-back").onclick = () => { click(); title(); };

    // The Android app's back button: one step out, or false when there is nowhere to go but out.
    window.gameBack = () => {
      if (Ads.showing) return true;
      if (screen === "play") { $("back").onclick(); return true; }
      if (screen === "map" || screen === "tops") { title(); return true; }
      return false;
    };
  }

  function hooks() {
    // #test: enough to drive the game from a script and to see inside it.
    window.SW = {
      info() {
        const st = play && (play.ghost ? play.ghost.state : play.state);
        return {
          screen, card: !$("card").hidden, cardTitle: $("card").hidden ? "" : ($("card").querySelector("h2") || {}).textContent,
          level: play ? play.index + 1 : 0, daily: !!(play && play.daily), ghost: !!(play && play.ghost), then: play && play.then, spin: play ? play.spin : 0,
          shot: st ? st.shot : 0, done: st ? !!st.done : true, cleared: st ? !!st.cleared : false, left: st ? st.left : 0, tick: st ? st.tick : 0, hopAt: st ? st.hopAt : 0, hopped: st ? st.hopped : 0, mode: st ? st.mode : 0, x: st ? st.x : 0, y: st ? st.y : 0,
          aim: play && play.aim ? { dir: play.aim.dir, str: play.aim.str } : null, ready: !!ready(), ad: Ads.showing,
        };
      },
      // Client coordinates of a pull that makes this flick.
      dragFor({ dir, str }) {
        const len = pullFor(str), ux = -Physics.DIR_X[dir], uy = -Physics.DIR_Y[dir];
        const x = Math.max(8, Math.min(view.W - 8, view.W / 2 - (ux * len) / 2)), y = Math.max(8, Math.min(view.H - 8, view.H * 0.62 - (uy * len) / 2));
        return { from: { x, y }, to: { x: x + ux * len, y: y + uy * len } };
      },
      solution: (n) => LEVELS[n - 1].solution,
      play: (n, options) => startLevel(n - 1, options),
      title, map, tops,
      get save() { return save; },
      set(patch) { Object.assign(save, patch); write(); },
      reset() { save = fresh(); write(); for (const key in guides) delete guides[key]; title(); },
      speed(k) { speed = k; },
      toScreen: (x, y) => Render.toScreen(x, y),
      state: () => play && play.state,
      hand: () => handState,
      layout: () => view.table,
    };
  }

  function start() {
    Render.init(canvas);
    Render.reduced = still.matches;
    if (still.addEventListener) still.addEventListener("change", () => { Render.reduced = still.matches; });
    Sound.setSound(save.sound);
    Sound.setMusic(save.music);
    Ads.init({ open: () => { Sound.hush(true); if (play) play.aim = null; }, close: () => Sound.hush(false) });
    wire();
    if (location.hash.indexOf("test") >= 0) hooks();
    let going = false;
    const go = () => {
      if (going) return;
      going = true;
      if (save.started) title(); else startLevel(0);
      document.body.classList.add("ready");
      requestAnimationFrame(tick);
    };
    const fonts = document.fonts ? Promise.all([document.fonts.load("800 20px Fraunces"), document.fonts.load("600 20px Fraunces")]) : Promise.resolve();
    Render.load(() => { fonts.then(go, go); setTimeout(go, 1500); });
  }

  start();
})();
