{
const { Game, W, STEP, GOLD } = Core;
const $ = (id) => document.getElementById(id);
const canvas = $("view"), c = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (dt, k) => 1 - Math.exp(-k * dt);
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---- what is remembered on this phone
const KEY = "duskfly-v1";
const save = { best: 0, far: 0, last: 0, sparks: 0, owned: ["lime"], fly: "lime", sound: true, buzz: true, runs: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* starts fresh */ }
for (const k of ["best", "far", "last", "sparks", "runs"]) if (!Number.isFinite(save[k]) || save[k] < 0) save[k] = 0;
if (!Array.isArray(save.owned) || !save.owned.includes("lime")) save.owned = ["lime"];
if (!save.owned.includes(save.fly)) save.fly = "lime";
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* plays on without */ } };
Sound.set(save.sound);
const buzz = (pattern) => { if (save.buzz) try { navigator.vibrate?.(pattern); } catch { /* not every phone can */ } };

const FLIES = [
  { id: "lime", name: "Lime", cost: 0, glow: "216,245,106" }, { id: "peach", name: "Peach", cost: 15, glow: "255,176,132" },
  { id: "ice", name: "Ice", cost: 60, glow: "150,235,255" }, { id: "rose", name: "Rose", cost: 120, glow: "255,130,160" },
  { id: "snow", name: "Snow", cost: 200, glow: "255,255,255" }, { id: "gold", name: "Gold", cost: 500, glow: "255,214,64" },
];
const GIFT = 10; // sparks for watching an ad
const mine = () => FLIES.find((f) => f.id === save.fly);
const wanted = () => FLIES.find((f) => !save.owned.includes(f.id));
function buy(f) { if (save.owned.includes(f.id) || save.sparks < f.cost) return false; save.sparks -= f.cost; save.owned.push(f.id); save.fly = f.id; keep(); Sound.buy(); buzz([18, 40, 30]); return true; }

// ---- the screen
let wide = 0, high = 0, scale = 1, left = 0, sharp = 2; // sharp: the finest picture this phone can draw smoothly
function fit() {
  const dpr = Math.min(sharp, devicePixelRatio || 1);
  wide = innerWidth || W; high = innerHeight || 560; // a hidden frame has no size yet
  canvas.width = Math.round(wide * dpr); canvas.height = Math.round(high * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  scale = Math.min(wide / W, high / 560); left = (wide - W * scale) / 2;
  Art.paint(wide, scale, dpr);
}
const lettering = (weight, size) => { c.font = `${weight} ${size}px Grandstander, "Trebuchet MS", sans-serif`; };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
// The sky changes as you climb, a new one at every golden lantern, and round again after four.
const SKIES = [["#134750", "#4f8b80", "#f5a582"], ["#072029", "#0e3d47", "#2a7a74"], ["#05222b", "#0b5650", "#63cf9b"], ["#24566f", "#d98a7c", "#ffd7a3"]].map((s) => s.map(hex));
const NAMES = ["Dusk", "Night", "Northern lights", "Dawn"], NIGHT = [0.15, 1, 0.9, 0.1];
const STARS = Array.from({ length: 90 }, (_, i) => { const r = Core.rng(i + 40); r(); return { x: r(), y: r(), r: 0.5 + r() * 1.2, p: r() * TAU }; });

const shine = (rgb, x, y, r, a = 1) => { if (a <= 0 || r <= 0) return; c.globalAlpha = Math.min(1, a); c.drawImage(Art.light(rgb), x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };

// ---- the state of the program
let game = new Game(1), mode = "home", camera = 0, sky = 0, clock = 0, shake = 0, moon = 1, side = 1, stretch = 0, spare = 0;
let trail = [], dust = [], words = [], rings = [], flashes = [], wipe = null;
let pace = 1, since = 9, dark = 0, ticks = 0, tickAge = 9, hint = 0, deaf = 0, readyAt = 0, notedUntil = 0, noteRank = 0, found = 0;
let run = { before: 0, far: 0, last: 0, passed: false, paid: 0, gifted: false, top: 0 };
const isOpen = (id) => !$(id).hidden;

// One line under the score. More important news replaces less important news.
function say(text, rank = 0, loud = false, long = 1300) {
  const now = performance.now(); if (now < notedUntil && rank < noteRank) return;
  $("note").textContent = text; $("note").className = loud ? "on loud" : "on"; notedUntil = now + long; noteRank = rank;
}
function settleNote() {
  if (performance.now() < notedUntil) return;
  const close = mode === "play" && run.before >= 10 && !run.passed && run.before - game.score <= 5;
  if (close) { $("note").textContent = `Best: ${run.before}`; $("note").className = "on"; } else $("note").classList.remove("on");
}

function newRun(fromTitle) {
  const angle = game.fly.angle, turnsLeft = game.fly.dir;
  game = new Game((Date.now() ^ (Math.random() * 1e9)) >>> 0, save.runs < 2);
  if (fromTitle && turnsLeft === 1) game.startAt(angle); else trail = [];
  dust = []; words = []; rings = []; flashes = []; camera = 0; spare = 0; pace = 1; ticks = 0; hint = 0; stretch = 0; since = fromTitle ? 0 : 9; notedUntil = 0; found = 0;
  if (!fromTitle) { sky = 0; side = 1; }
  run = { before: save.best, far: save.far, last: save.last, passed: false, paid: 0, gifted: false, top: 0 };
  mode = "play"; $("home").classList.add("gone"); $("end").hidden = true; $("top").hidden = false; $("score").textContent = "0"; $("score").className = ""; $("note").className = ""; $("sound").hidden = true;
  Sound.wind(1, 0);
}
function goHome() {
  game = new Game(1); trail = []; dust = []; words = []; rings = []; flashes = []; camera = sky = spare = 0; pace = 1; since = 9; side = 1; moon = 1; mode = "home";
  $("home").classList.remove("gone"); $("end").hidden = true; $("top").hidden = true; $("sound").hidden = false; tellHome(); Sound.wind(1, 0);
}
function tellHome() {
  $("best").textContent = save.best ? `Best: ${save.best}` : ""; $("sparks").textContent = save.sparks;
  const f = wanted(), can = f && save.sparks >= f.cost, b = $("open-shop");
  b.textContent = !f ? "Fireflies" : can ? `${f.name} is ready` : `Next: ${f.name} ${save.sparks}/${f.cost}`; b.classList.toggle("ready", !!can);
  tellSwitches();
}
function tellSwitches() {
  $("sound").setAttribute("aria-pressed", save.sound);
  for (const b of document.querySelectorAll("[data-switch]")) { const k = b.dataset.switch; b.textContent = `${k === "sound" ? "Sound" : "Buzz"} ${save[k] ? "on" : "off"}`; b.setAttribute("aria-pressed", save[k]); b.hidden = k === "buzz" && !navigator.vibrate; }
}

// ---- the end of a flight
const WHY = { side: "You flew off into the dark", lost: "You missed the lantern", out: "The lantern went out" };
// Puts what this flight has earned so far into the save. run.paid keeps sparks from being counted twice.
function bank() { save.sparks += game.sparks - run.paid; run.paid = game.sparks; save.best = Math.max(save.best, game.score); save.far = Math.max(save.far, game.climbed); keep(); }
function ended(e) {
  mode = "end";
  found = game.sparks;
  const lastTime = run.last, isRecord = game.score > run.before && game.score > run.top; run.top = Math.max(run.top, game.score);
  save.last = game.climbed; bank();
  if (!game.revived) Ads.flightEnded(); // a flight with a second chance counts once
  const flight = game;
  setTimeout(async () => {
    if (mode !== "end" || game !== flight) return;
    // The break ad comes here, before the card, and never when a flight starts: Google Play forbids that.
    if (!document.hidden) await Ads.pause({ rounds: save.runs + 1, best: run.passed });
    showEnd(e, lastTime, isRecord);
  }, calm ? 300 : 450);
}
let offer = null;
function showEnd(e, lastTime, isRecord) {
  const { before } = run, score = game.score, gap = before - score, why = e.near <= 12 ? "So close!" : WHY[e.why];
  const head = score > before && before >= 5 ? "New best!" : before >= 10 && gap > 0 && gap <= 5 ? `${gap} from your best` : before >= 10 && gap === 0 ? "Level with your best" : game.climbed >= 5 && lastTime > 0 && game.climbed > lastTime ? "Further than last time" : why;
  $("end").classList.toggle("record", head === "New best!"); $("headline").textContent = head;
  $("why").textContent = head === why ? "" : why; $("end-best").textContent = score > before ? (before ? `Before: ${before}` : "Your first best score") : `Best: ${before}`;
  offer = pickOffer(); tellOffer(); tellNext(found);
  $("sparks").textContent = save.sparks; $("top").hidden = true; $("end").hidden = false; $("end").scrollTop = 0; countUp(score);
  readyAt = performance.now() + 250; // a last tap of the game must not press a button
  if (isRecord && score >= 5) { Sound.best(1, 0); buzz([20, 60, 20, 60, 40]); }
}
function countUp(n) {
  const from = performance.now(), long = calm ? 0 : Math.min(600, 200 + 20 * n), box = $("final");
  const tick = (now) => { const u = long ? clamp((now - from) / long, 0, 1) : 1; box.textContent = Math.round(n * (1 - (1 - u) ** 3)); if (u < 1 && isOpen("end")) requestAnimationFrame(tick); };
  tick(from);
}
// At most one ad is offered, the one that is worth most to the player.
function pickOffer() {
  const f = wanted(), lacks = f ? f.cost - save.sparks : 0;
  if (f && !run.gifted && lacks > 0 && lacks <= GIFT) return { what: "sparks", text: `Get the last ${many(lacks, "spark")} for ${f.name}`, small: "Watch an ad" };
  if (!game.revived && (game.climbed >= 5 || (run.before >= 10 && game.score >= run.before - 5))) return { what: "revive", text: `Keep going from ${game.score}`, small: "Watch an ad, once per flight" };
  if (f && !run.gifted && lacks > 0 && save.runs >= 3) return { what: "sparks", text: `Get ${GIFT} sparks`, small: "Watch an ad" };
  return null;
}
function tellOffer() { const b = $("offer"); b.hidden = !offer; if (offer) { b.children[0].textContent = offer.text; b.children[1].textContent = offer.small; } }
function tellNext(plus = 0) {
  const f = wanted(), can = f && save.sparks >= f.cost;
  $("next").hidden = !f || can; $("unlock").hidden = !can; $("unlock").disabled = false;
  if (can) $("unlock").textContent = `Unlock ${f.name}`;
  else if (f) {
    $("next").querySelector("i").style.cssText = `background:rgb(${f.glow});box-shadow:0 0 10px rgb(${f.glow})`;
    $("next-text").textContent = `${f.name}: ${save.sparks} of ${many(f.cost, "spark")}${plus ? `, +${plus}` : ""}`;
    const u = $("next").querySelector("u"), full = (n) => `${100 * clamp(n / f.cost, 0, 1)}%`; u.style.width = full(save.sparks);
    if (plus && !calm) u.animate([{ width: full(save.sparks - plus) }, { width: full(save.sparks) }], { duration: 500, easing: "ease-out", delay: 200, fill: "backwards" });
  }
}

// The second tap of a double tap does nothing. What counts is when the finger came down, however late a slow phone gets to it.
const hold = () => { readyAt = performance.now() + 350; };
const press = (id, what, noise = "button") => { const b = typeof id === "string" ? $(id) : id; b.addEventListener("click", (e) => { if (e.timeStamp < readyAt || wipe || isOpen("ad")) return; Sound.wake(); if (noise) { Sound[noise](); hold(); } what(); }); };
function again() {
  if (mode !== "end") return;
  hold(); countRun(); mode = "wait"; $("end").hidden = true; wipeTo(() => { lighten(); newRun(false); }, 0.1, 0.16);
}
press("again", again);
// A tap beside the card also plays again, a little later than the button, so that no offer is missed by accident.
$("end").addEventListener("click", (e) => { if (e.target === $("end") && e.timeStamp > readyAt + (offer ? 280 : 0) && !wipe) { Sound.wake(); Sound.button(); again(); } });
press("to-home", () => { if (mode !== "end") return; countRun(); mode = "wait"; $("end").hidden = true; wipeTo(goHome, 0.16, 0.2); }, "leave");
function countRun() { save.runs++; keep(); }
press("offer", async () => {
  if (!offer) return; const { what } = offer;
  if (what === "sparks") {
    if (!(await Ads.reward(many(GIFT, "spark")))) return hold();
    run.gifted = true; save.sparks += GIFT; keep(); offer = pickOffer(); tellOffer(); tellNext(GIFT); $("sparks").textContent = save.sparks; Sound.pick(); return hold();
  }
  if (!(await Ads.reward("a second chance")) || !game.revive()) return hold();
  trail = []; mode = "play"; pace = 0.25; ticks = 0; spare = 0; deaf = 0.3; $("end").hidden = true; $("top").hidden = false; say("Ready", 5, true, 800); Sound.revive(); Sound.wind(1, 0);
  $("paused").hidden = !document.hidden; // whoever left during the ad comes back to a pause
});
press("unlock", () => { const f = wanted(); $("unlock").disabled = true; if (!f || !buy(f)) return; hold(); $("sparks").textContent = save.sparks; tellNext(); $("unlock").disabled = true; setTimeout(() => { $("unlock").disabled = false; }, 400); offer = pickOffer(); tellOffer(); puff(W / 2, camera + 120, f.glow, 22, 160); }, null);
function flip(what) { save[what] = !save[what]; keep(); if (what === "sound") { Sound.set(save.sound); if (save.sound) Sound.pick(); } else if (save.buzz) buzz(28); tellSwitches(); }
press("sound", () => flip("sound"), null);
for (const b of document.querySelectorAll("[data-switch]")) press(b, () => flip(b.dataset.switch), null);
press("open-shop", () => { $("shop").hidden = false; showShop(); });
press("close-shop", () => { $("shop").hidden = true; tellHome(); }, "leave");
press("earn", async () => { if (await Ads.reward(many(GIFT, "spark"))) { save.sparks += GIFT; keep(); showShop(); Sound.pick(); } hold(); });
press("resume", () => { $("paused").hidden = true; pace = 0.25; });

function portrait(p, f, flap) { const g = p.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 144, 112); g.drawImage(Art.light(f.glow), 8, -8, 128, 128); g.translate(74, 64); g.rotate(-0.25); g.scale(4, 4); Art.bug(g, f.glow, flap); }
function showShop(said = "", bought = "") {
  $("sparks").textContent = save.sparks; $("shop-text").textContent = said || `You have ${many(save.sparks, "spark")}`; $("earn").hidden = save.runs < 3 || !wanted();
  $("flies").replaceChildren(...FLIES.map((f) => {
    const b = document.createElement("button"), p = document.createElement("canvas"), tag = document.createElement("b"), has = save.owned.includes(f.id), can = !has && save.sparks >= f.cost;
    p.width = 144; p.height = 112; portrait(p, f, 0.2);
    tag.textContent = save.fly === f.id ? "Flying" : has ? "Yours" : f.cost; tag.className = has ? "word" : ""; b.className = can ? "can" : "";
    b.append(p, f.name, document.createElement("br"), tag); b.setAttribute("aria-pressed", save.fly === f.id); b.setAttribute("aria-label", `${f.name}, ${save.fly === f.id ? "flying" : has ? "yours" : many(f.cost, "spark")}`);
    if (!has && !can) { const bar = document.createElement("div"), u = document.createElement("u"); bar.className = "bar"; u.style.width = `${100 * save.sparks / f.cost}%`; bar.append(u); b.append(bar); }
    if (bought === f.id && !calm) p.animate([{ transform: "scale(1)" }, { transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 400, easing: "ease-out" });
    b.onclick = (e) => {
      if (e.timeStamp < readyAt || isOpen("ad")) return;
      Sound.wake();
      if (has) { save.fly = f.id; keep(); Sound.pick(); return showShop(); }
      if (!buy(f)) { Sound.no(); buzz([20, 50, 20]); return showShop(`${f.name} needs ${many(f.cost - save.sparks, "more spark")}`); }
      showShop(`${f.name} is yours`, f.id);
    };
    return b;
  }));
}

function tapped(at = performance.now()) {
  if (["shop", "end", "ad", "paused"].some(isOpen) || at < readyAt) return;
  Sound.wake();
  if (mode === "home" && !wipe) { newRun(true); hold(); Sound.button(); } else if (mode === "play" && deaf <= 0) game.tap();
}
canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); tapped(e.timeStamp); });
addEventListener("keydown", (e) => { if (e.repeat || e.target.closest?.("button") || !["Space", "Enter", "ArrowUp"].includes(e.code)) return; e.preventDefault(); if (isOpen("end") && !isOpen("ad")) { if (e.timeStamp > readyAt && !wipe) again(); } else tapped(e.timeStamp); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) return; try { navigator.vibrate?.(0); } catch { /* nothing to stop */ } if (mode === "play") { bank(); wipe = null; $("paused").hidden = false; } });

// The picture closes on the firefly and opens again on the next flight.
function wipeTo(what, shut, open) { if (calm) return what(); wipe = { t: 0, shut, open, what }; }

// ---- what happens in the game, as light, sound and touch
function puff(x, y, rgb, n, force, toward = null, spread = Math.PI) {
  for (let i = 0; i < (calm ? n / 3 : n) && dust.length < 90; i++) { const a = toward === null ? Math.random() * TAU : toward + (Math.random() * 2 - 1) * spread, v = force * (0.35 + Math.random() * 0.75); dust.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, long: 0.45 + Math.random() * 0.45, rgb, r: 3 + Math.random() * 4, up: -30 }); }
}
const ring = (x, y, rgb, from, to, line, long, wait = 0) => { if (!calm) rings.push({ x, y, rgb, from, to, line, long, t: -wait }); };
const flash = (x, y, rgb, from, to, a, long) => flashes.push({ x, y, rgb, from, to, a, long, t: 0 });
const pop = (size, long) => { if (!calm) $("score").animate([{ transform: "scale(1)" }, { transform: `scale(${size})`, offset: 0.3 }, { transform: "scale(1)" }], { duration: long, easing: "ease-out" }); };

function caught(e) {
  const l = game.lantern(e.i) || game.here, back = Math.atan2(-e.vy, -e.vx);
  l.born = clock; l.push = Math.sign(e.vx) || 1; ticks = 0; tickAge = 9;
  $("score").textContent = game.score;
  Sound.catch(game.climbed, e.streak, e.hops); buzz(e.hops > 1 ? [15, 35, 28] : e.streak > 1 ? [18, 40, 28] : e.isBullseye ? 28 : 18);
  flash(e.x, e.y, "255,226,184", 70, 130, 0.7, 0.24); ring(e.x, e.y, "#ffe6b8", l.reach, 30, 3, 0.18);
  puff(e.fx, e.fy, "255,200,135", e.isBullseye ? 12 : 10, 140, back, 0.9);
  if (e.isBullseye) { puff(e.fx, e.fy, mine().glow, 12, 170, back, 0.9); ring(e.x, e.y, "#e9ff8a", 22, 112, 6, 0.42); pop(1.35, 320); if (save.fly === "gold") puff(e.x, e.y, "255,214,64", 12, 190); } else pop(1.18, 240);
  for (const w of words) w.t = Math.max(w.t, 0.95);
  const word = e.hops > 1 ? `Skipped ${["one", "two", "three", "four"][e.hops - 2] || e.hops - 1}!` : e.isBullseye ? (e.streak > 1 ? `Bullseye x${e.streak}` : "Bullseye") : "";
  words.push({ x: e.x, y: e.y - 92, t: 0, text: word ? `${word}  +${e.points}` : `+${e.points}`, big: !!word });
  // News of the climb, the most important last.
  const passed = (mark) => mark > 4 && e.from < mark && e.i >= mark;
  if (passed(run.last) && run.last !== run.far) { say("Past last time", 1); Sound.mark(); }
  if (passed(run.far)) { say("Farthest yet!", 2, true); Sound.mark(); }
  if (e.gold) { say(NAMES[Math.floor(e.i / GOLD) % 4], 3, true, 1500); Sound.sky(); puff(e.x, e.y, "255,214,64", 16, 150); tellSparks(); }
  if (run.before >= 5 && !run.passed && game.score > run.before) { run.passed = true; $("score").className = "best"; say("New best!", 4, true, 1600); Sound.best(0.5, 0.25); }
}
const tellSparks = () => { $("sparks").textContent = save.sparks + game.sparks - run.paid; };
function hear(e) {
  if (e.type === "go") Sound.go();
  if (e.type === "spark") { Sound.spark(game.sparks); puff(e.x, e.y, "216,245,106", 8, 80); ring(e.x, e.y, "#e9ff8a", 6, 30, 3, 0.25); tellSparks(); }
  if (e.type === "catch") caught(e);
  if (e.type === "near") { const l = game.lantern(e.i); if (l) l.missed = clock; Sound.near(); }
  if (e.type === "back") { hint = 1.6; Sound.back(); }
  if (e.type === "over") {
    const f = game.fly, x = clamp(f.x, 14, W - 14), y = Math.max(f.y, camera - (high * 0.3 - 14) / scale), l = game.here;
    if (e.why === "out") { Sound.out(); for (let i = 0; i < (calm ? 2 : 7); i++) dust.push({ x: l.x + (Math.random() - 0.5) * 16, y: l.y + 22, vx: (Math.random() - 0.5) * 14, vy: 34 + Math.random() * 22, t: -i * 0.04, long: 0.9, rgb: "200,210,200", r: 6 + i, up: 6 }); } else Sound.miss();
    puff(x, y, mine().glow, 26, 210, f.x < 0 ? 0 : f.x > W ? Math.PI : null, 1.2); ring(x, y, `rgb(${mine().glow})`, 10, 90, 5, 0.45); flash(x, y, mine().glow, 40, 95, 0.9, 0.3);
    buzz([35, 50, 60]); shake = calm ? 0 : 1; f.x = f.px = x; f.y = f.py = y; Sound.wind(0.4, 0); ended(e);
  }
}

// ---- drawing
let part = 1; // how far the picture is between two steps of the rules: smooth on every kind of screen
const X = (x) => left + x * scale, Y = (y) => high * 0.7 - (y - camera) * scale;
const now = (o) => ({ x: o.px + (o.x - o.px) * part, y: o.py === undefined ? o.y : o.py + (o.y - o.py) * part });
const bump = (v, a, b, d, e) => clamp((v - a) / (b - a), 0, 1) * clamp((e - v) / (e - d), 0, 1);
function drawSky() {
  const at = sky / GOLD, i = Math.floor(at) % 4, j = (i + 1) % 4, t = clamp(((at % 1) - 0.45) / 0.55, 0, 1), lap = sky % (GOLD * 4);
  const g = c.createLinearGradient(0, 0, 0, high);
  SKIES[i].forEach((v, k) => g.addColorStop([0, 0.55, 1][k], mix(v, SKIES[j][k], t)));
  c.fillStyle = g; c.fillRect(0, 0, wide, high);
  dark = NIGHT[i] + (NIGHT[j] - NIGHT[i]) * t;
  c.fillStyle = "#fff";
  for (const s of STARS) { c.globalAlpha = dark * (0.45 + (calm ? 0 : 0.4 * Math.sin(clock * 1.3 + s.p))); c.beginPath(); c.arc(s.x * wide, (s.y * high + camera * 0.05 * scale) % high, s.r, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
  const north = bump(lap, 18, 22, 31, 35);
  if (north > 0) { const slow = calm ? 0 : clock; c.globalCompositeOperation = "lighter"; Art.curtains.forEach((p, q) => { c.globalAlpha = north * (0.62 + 0.25 * Math.sin(slow * 0.5 + q * 2.4)); c.drawImage(p, wide * (-0.25 + 0.12 * Math.sin(slow * 0.13 + q * 2)), high * (0.02 + q * 0.1), wide * 1.5, high * 0.52); }); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; }
  const sun = bump(lap, 31, 36, 43, 47);
  if (sun > 0) { const y = high * (0.62 - 0.2 * clamp((lap - 31) / 13, 0, 1)); shine("255,240,200", wide * 0.3, y, wide * 0.62, sun); c.globalAlpha = sun; c.fillStyle = "#fff3cf"; c.beginPath(); c.arc(wide * 0.3, y, Math.min(wide * 0.12, high * 0.08), 0, TAU); c.fill(); c.globalAlpha = 1; }
  // The moon carries the title, then moves out of the way and sinks.
  const u = (1 - moon) / 0.55, mx = left + W * scale * (0.5 + 0.38 * u), my = high * (0.24 + 0.02 * u) + camera * 0.16 * scale, r = Math.min(wide * 0.36, high * 0.21) * moon;
  if (my < high + r * 2) {
    shine("255,226,184", mx, my, r * 2.3, 0.55 - 0.2 * u);
    c.save(); c.globalAlpha = 1 - 0.25 * u; c.beginPath(); c.arc(mx, my, r, 0, TAU); c.clip(); c.fillStyle = "#ffe6c4"; c.fillRect(mx - r, my - r, r * 2, r * 2);
    c.fillStyle = "#f3cfa6"; for (const [x, y, q] of [[-0.42, -0.3, 0.17], [0.38, 0.34, 0.22], [0.5, -0.38, 0.1], [-0.3, 0.5, 0.11]]) { c.beginPath(); c.arc(mx + x * r, my + y * r, q * r, 0, TAU); c.fill(); }
    c.fillStyle = "rgba(214,140,104,.28)"; c.beginPath(); c.arc(mx, my, r * 1.02, 0, TAU); c.arc(mx - r * 0.2, my - r * 0.2, r * 1.02, 0, TAU, true); c.fill("evenodd"); c.restore();
  }
  // Clouds: a bank at about every 8th lantern.
  for (let n = Math.max(0, Math.floor((camera / 185 - 26) / 8)); 15 + n * 8 < camera / 185 + 22; n++) {
    const i0 = 15 + n * 8, y = high * 0.42 + (camera - i0 * 185) * 0.3 * scale - 95 * scale; if (y > high || y < -230 * scale) continue;
    const p = Art.banks[Math.round((i0 - 4) / GOLD) % 4], drift = calm ? 0 : (clock * (4 + n % 3 * 2) + n * 137) % wide;
    c.drawImage(p, drift, y, wide, 230 * scale); c.drawImage(p, drift - wide, y, wide, 230 * scale);
  }
  for (const h of Art.HILLS) { const base = high - h.height * scale * 0.9 + camera * h.drift * scale - h.up; if (base < high) c.drawImage(h.picture, 0, base, wide, h.tall); }
  if (moon > 0.6) for (let k = 0; k < 4; k++) { const s = calm ? 0 : clock * 0.4; shine("216,245,106", wide * (0.16 + 0.23 * k + 0.05 * Math.sin(s + k * 2)), high * (0.66 + 0.055 * ((k * 3) % 4) + 0.02 * Math.cos(s * 1.3 + k)), (15 + k * 2) * scale, (moon - 0.6) * 1.1); }
}
function drawMark(l, text, colour) {
  const s = scale, y = Y(l.y), x = X(now(l).x), size = Math.max(14, 14 * s), gap = (l.reach + 6) * s, seen = clamp((y - 60) / 90, 0, 1); if (y > high + 20 || seen <= 0) return;
  lettering(700, size); const w = c.measureText(text).width + 20, onLeft = l.home > W / 2, px = onLeft ? left + 8 * s : left + W * s - w - 8 * s;
  c.globalAlpha = seen * 0.7; c.strokeStyle = colour; c.lineWidth = 2; c.setLineDash([2, 8]); c.lineCap = "round"; c.beginPath(); c.moveTo(left, y); c.lineTo(Math.max(left, x - gap), y); c.moveTo(Math.min(left + W * s, x + gap), y); c.lineTo(left + W * s, y); c.stroke(); c.setLineDash([]);
  c.globalAlpha = seen; c.fillStyle = colour; c.beginPath(); c.roundRect(px, y - size * 0.95, w, size * 1.9, size); c.fill(); c.fillStyle = "#12303a"; c.textAlign = "center"; c.fillText(text, px + w / 2, y + size * 0.36); c.globalAlpha = 1;
}
function drawLantern(l) {
  const s = scale, p = now(l), y = Y(p.y); if (y < -100 * s || y > high + 110 * s) return;
  const f = game.fly, isHere = l.i === game.at && f.mode === "orbit", age = l.born === undefined ? 9 : clock - l.born, share = isHere && Number.isFinite(l.burn) ? clamp(f.left / l.burn, 0, 1) : 1;
  const wob = Math.exp(-9 * age) * Math.cos(26 * age) * (calm ? 0 : 1), x = X(p.x) + (l.push || 0) * 7 * wob * s, big = l.gold ? 1.2 : 1;
  const enters = l.i > game.at ? clamp((since - 0.07 * (l.i - 1)) / 0.12, 0, 1) : 1, seen = enters * (l.i > game.at ? clamp((y - 60) / 90, 0.25, 1) : 1);
  const weak = share < 0.3 ? 0.55 + 0.45 * share / 0.3 : 1; // a steady dimming: no flicker
  if (l.lit) shine(l.gold ? "255,200,80" : "255,150,84", x, y, 118 * s * big, (0.8 + (calm ? 0 : 0.06 * Math.sin(clock * 3 + l.i))) * weak * (0.35 + 0.65 * share));
  if (l.i > game.at) { // the ring that counts
    const close = l.missed === undefined ? 9 : clock - l.missed;
    c.globalAlpha = seen; c.lineCap = "round"; c.beginPath(); c.arc(x, y, l.reach * s, 0, TAU);
    if (close < 0.35) { c.strokeStyle = "#ff7d52"; c.lineWidth = 4 * s; c.stroke(); } else {
      c.setLineDash([3 * s, 8 * s]); c.lineDashOffset = calm ? 0 : -clock * 8 * s; c.strokeStyle = "rgba(6,32,42,.38)"; c.lineWidth = 4.4 * s; c.stroke();
      c.strokeStyle = l.gold ? "rgba(255,214,64,.95)" : l.i === game.at + 1 ? "rgba(255,243,214,.9)" : "rgba(255,243,214,.42)"; c.lineWidth = 2.2 * s; c.stroke(); c.setLineDash([]);
    }
  }
  const pict = Art.lanterns[l.gold ? (l.lit ? "goldLit" : "gold") : l.lit ? "lit" : "dim"];
  c.save(); c.translate(x, y - 24 * s * big); c.rotate(calm ? 0 : Math.sin(clock * 1.6 + l.i * 2) * 0.05 + (l.push || 0) * Math.sin(14 * age) * 0.2 * Math.exp(-4 * age)); c.scale(s * big * (1 + 0.24 * wob), s * big * (1 - 0.18 * wob));
  c.globalAlpha = seen; c.drawImage(pict, -36, -12, 72, 84);
  if (l.lit) { c.globalAlpha = weak * (0.35 + 0.65 * share); c.drawImage(Art.light("255,246,200"), -20, 6, 40, 40); }
  c.restore(); c.globalAlpha = 1;
  if (isHere && Number.isFinite(l.burn) && !game.over) { // how long it still burns
    const r = Math.min(l.gold ? 34 : 31, l.orbit - (l.gold ? 7 : 9)) * s, beat = tickAge < 0.12 ? 3 * (1 - tickAge / 0.12) : 0; c.lineCap = "round";
    c.strokeStyle = "rgba(6,32,42,.6)"; c.lineWidth = 7 * s; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.strokeStyle = share < 0.3 ? "#ff5a3c" : "#ffd98a"; c.lineWidth = (4 + beat) * s; c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * share); c.stroke();
  }
}
function drawTrail() {
  const s = scale, f = mine(), rgb = f.glow;
  trail.forEach((p, i) => {
    const age = clock - p.t, k = clamp(1 - age / 0.37, 0, 1), x = X(p.x), y = Y(p.y); if (k <= 0) return;
    if (f.id === "peach") shine(rgb, x, y, (8 + 20 * k) * s, 0.32 * k);
    else if (f.id === "gold") shine(p.n % 4 < 2 ? rgb : "255,255,255", x, y, (4 + 12 * k) * s, 0.6 * k);
    else shine(rgb, x, y, (4 + 11 * k) * s, 0.5 * k);
    if (p.n % 3) return;
    if (f.id === "ice" || f.id === "rose") { const q = (3 + 5 * k) * s, fall = f.id === "rose" && !calm ? age * 30 * s : 0; c.globalAlpha = Math.min(1, k * 1.3); c.drawImage(f.id === "ice" ? Art.star : Art.petal, x - q, y - q + fall, q * 2, q * 2); c.globalAlpha = 1; }
    if (f.id === "snow") { c.globalAlpha = k; c.fillStyle = "#fff"; c.beginPath(); c.arc(x + Math.sin(p.n) * 5 * s, y + (calm ? 0 : age * 60 * s), 2 * s, 0, TAU); c.fill(); c.globalAlpha = 1; }
  });
}
// Where it is heading: from its real movement, so that body and path agree.
function heading() { const f = game.fly; if (f.mode === "air") return Math.atan2(-f.vy, f.vx); const vx = f.pull * Math.cos(f.angle) - f.spin * f.radius * Math.sin(f.angle), vy = f.pull * Math.sin(f.angle) + f.spin * f.radius * Math.cos(f.angle); return Math.atan2(-vy, vx); }
let gone = 0; // after a loss it shrinks away
function drawFly() {
  drawTrail(); const size = 1 - clamp(gone / 0.2, 0, 1); if (size <= 0) return;
  const f = game.fly, s = scale, p = now(f), x = X(p.x), y = Y(p.y), l = game.here, tired = f.mode === "orbit" && Number.isFinite(l.burn) && f.left / l.burn < 0.3;
  shine(mine().glow, x, y, (40 + (calm ? 0 : 3 * Math.sin(clock * 9))) * s * size, 0.9);
  const land = clock - (l.born ?? -9), squash = !calm && f.mode === "orbit" && land < 0.2 ? 0.2 * (1 - land / 0.2) : 0, roll = (side < 0 ? -1 : 1) * Math.max(0.25, Math.abs(side));
  c.save(); c.translate(x, y); c.rotate(heading()); c.scale(1.3 * s * size * (1 + 0.22 * stretch - squash), 1.3 * s * size * roll * (1 - 0.15 * stretch + squash));
  Art.bug(c, mine().glow, calm ? 0.3 : Math.sin(clock * 42), { tired, blink: !calm && clock % 3 < 0.1 }); c.restore();
}
// New players see where a tap would take them, on the first lanterns.
function drawGuide() {
  const f = game.fly; if (mode !== "play" || f.mode !== "orbit" || game.at > 2 || save.runs > 2 || game.over) return;
  const a = game.aim(), isGood = !f.home && game.wouldCatch(), s = scale, p = now(f);
  if (!f.home) for (let k = 1; k < 13; k++) { const x = X(p.x + a.x * (k * 15 + 6)), y = Y(p.y + a.y * (k * 15 + 6)), r = (isGood ? 3.4 : 2) * s; c.fillStyle = "rgba(6,32,42,.45)"; c.beginPath(); c.arc(x, y, r + 1.4 * s, 0, TAU); c.fill(); c.fillStyle = isGood ? "#d8f56a" : "rgba(247,243,223,.6)"; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
  if (game.at === 0) say2(hint > 0 ? "Not yet: wait for green" : "Tap when the line turns green", left + W * s / 2, Y(-104), 700, Math.max(14, 19 * s), "#f7f3df");
}
function say2(text, x, y, weight, size, colour) { lettering(weight, size); c.textAlign = "center"; c.lineJoin = "round"; c.lineWidth = size * 0.24; c.strokeStyle = "#0b2f36"; c.strokeText(text, x, y); c.fillStyle = colour; c.fillText(text, x, y); }
function draw() {
  part = game.over || mode === "end" ? 1 : clamp(spare / STEP, 0, 1);
  drawSky();
  const s = scale;
  c.save(); if (shake > 0) c.translate(Math.sin(clock * 90) * 7 * shake, Math.cos(clock * 77) * 5 * shake);
  if (mode === "play" || mode === "end") {
    const near = (i) => i > 4 && i >= game.lanterns[0].i ? game.lantern(i) : null;
    if (run.last !== run.far && near(run.last)) drawMark(near(run.last), "Last flight", "#f7f3df"); if (near(run.far)) drawMark(near(run.far), "Farthest", "#d8f56a");
  }
  if (mode !== "home") for (const b of game.bits) if (!b.taken) { const x = X(b.x), y = Y(b.y + (calm ? 0 : 3 * Math.sin(clock * 2.4 + b.x))); if (y < -30 || y > high + 30) continue; c.globalAlpha = clamp(since / 0.3, 0, 1); c.fillStyle = "rgba(11,47,54,.7)"; c.beginPath(); c.arc(x, y, 6.4 * s, 0, TAU); c.fill(); shine("216,245,106", x, y, 21 * s, 0.9 * clamp(since / 0.3, 0, 1)); c.fillStyle = "#f7ffd0"; c.beginPath(); c.arc(x, y, 4.2 * s, 0, TAU); c.fill(); }
  for (const l of game.lanterns) if (mode !== "home" || l.i < 1) drawLantern(l); // the title has the sky to itself
  for (const q of flashes) { const u = q.t / q.long; shine(q.rgb, X(q.x), Y(q.y), (q.from + (q.to - q.from) * u) * s, q.a * (1 - u)); }
  drawGuide(); drawFly();
  for (const q of rings) if (q.t > 0) { const u = q.t / q.long, e = 1 - (1 - u) ** 3; c.globalAlpha = 1 - u; c.strokeStyle = q.rgb; c.lineWidth = Math.max(0.5, q.line * (1 - u * 0.8)) * s; c.beginPath(); c.arc(X(q.x), Y(q.y), (q.from + (q.to - q.from) * e) * s, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  for (const d of dust) if (d.t > 0) shine(d.rgb, X(d.x), Y(d.y), d.r * s * 1.7, 1 - d.t / d.long);
  for (const w of words) {
    const k = calm ? 1 : w.t < 0.1 ? 0.6 + 6 * w.t : Math.max(1, 1.2 - (w.t - 0.1) * 2), size = (w.big ? 27 : 22) * s; lettering(900, size); const half = c.measureText(w.text).width / 2 * k + 8 * s;
    c.save(); c.globalAlpha = clamp((1.1 - w.t) / 0.3, 0, 1); c.translate(clamp(X(w.x), left + half, left + W * s - half), Y(w.y - 10 * (1 - Math.exp(-w.t * 5)))); c.scale(k, k); say2(w.text, 0, 0, 900, size, w.big ? "#d8f56a" : "#fff3d6"); c.restore();
  }
  c.restore();
  if (left > 1) { c.fillStyle = "#07212a"; c.fillRect(0, 0, left, high); c.fillRect(wide - left, 0, left + 1, high); } // wide screens: the edges of the way up
  if (gone > 0) { c.fillStyle = `rgba(4,22,29,${0.3 * clamp(gone / 0.25, 0, 1)})`; c.fillRect(0, 0, wide, high); }
  if (wipe) { const p = now(game.fly), full = Math.hypot(wide, high), r = wipe.t < wipe.shut ? full * (1 - wipe.t / wipe.shut) : full * clamp((wipe.t - wipe.shut) / wipe.open, 0, 1); c.fillStyle = "#06202a"; c.beginPath(); c.rect(0, 0, wide, high); c.arc(X(p.x), clamp(Y(p.y), 0, high), r, 0, TAU, true); c.fill(); }
}

const LIMITS = [0.3, 0.22, 0.15, 0.09, 0.04]; // how much light is left at each warning tick
let before = 0, count = 0, shopFrame = 0, times = [];
// A phone that cannot keep up gets a slightly coarser picture. It changes between flights, never during one.
let first = 0, settled = false; // first: the pace before the picture got coarser
function lighten() {
  if (times.length < 120 || settled) return; const middle = times.sort((a, b) => a - b)[times.length >> 1]; times = [];
  if (sharp <= 1) { settled = true; if (middle > first * 0.85) { sharp = 2; fit(); } } // coarser did not help: the phone itself holds the pace down
  else if (middle > 0.024) { first = first || middle; sharp = sharp > 1.4 ? 1.4 : 1; fit(); }
}
function advance(dt) {
  if (wipe) { wipe.t += dt; if (wipe.what && wipe.t >= wipe.shut) { const w = wipe.what; wipe.what = null; w(); } else if (wipe.t >= wipe.shut + wipe.open) wipe = null; }
  clock += dt; since += dt; shake = Math.max(0, shake - dt * 3); tickAge += dt; hint = Math.max(0, hint - dt); deaf = Math.max(0, deaf - dt); pace = Math.min(1, pace + dt * 1.5);
  if (mode === "play" || mode === "home") for (spare += dt * pace; spare >= STEP; spare -= STEP) {
    game.step(); for (const e of game.events.splice(0)) hear(e);
    if (game.over) { spare = 0; break; }
    if (++count % 2 === 0) trail.push({ x: game.fly.x, y: game.fly.y, t: clock, n: count / 2 });
  }
  trail = trail.filter((p) => clock - p.t < 0.37); gone = game.over ? gone + dt : 0;
  const f = game.fly, l = game.here, heads = Math.cos(heading());
  if (mode === "play" && f.mode === "orbit" && !game.over && ticks < LIMITS.length && f.left / l.burn < LIMITS[ticks]) { Sound.tick(ticks); if (ticks > 1) buzz(15); ticks++; tickAge = 0; }
  if (f.mode === "orbit" && Math.abs(heads) > 0.2) f.faces = heads < 0 ? -1 : 1;
  side = calm ? f.faces || 1 : side + ((f.faces || 1) - side) * ease(dt, 14); stretch += ((f.mode === "air" && !calm ? 1 : 0) - stretch) * ease(dt, 30);
  const goal = f.mode === "air" && !game.over ? Math.max(clamp(f.y - 20, l.y, l.y + 120), f.y - (high * 0.7 / scale - 180)) : l.y; // a long flight stays on the screen
  moon += ((mode === "home" ? 1 : 0.45) - moon) * ease(dt, 4); camera += (goal - camera) * ease(dt, 5); sky += (game.climbed - sky) * ease(dt, 1.5);
  for (const d of dust) { d.t += dt; if (d.t < 0) continue; d.x += d.vx * dt; d.y += d.vy * dt; const slow = 0.96 ** (dt * 60); d.vx *= slow; d.vy = d.vy * slow + d.up * dt; } dust = dust.filter((d) => d.t < d.long);
  for (const list of [words, rings, flashes]) for (const o of list) o.t += dt;
  words = words.filter((w) => w.t < 1.1); rings = rings.filter((q) => q.t < q.long); flashes = flashes.filter((q) => q.t < q.long);
  settleNote();
}
function frame(time) {
  requestAnimationFrame(frame);
  const took = (time - before) / 1000 || 0, dt = clamp(took, 0, 0.05); before = time;
  if (isOpen("paused") || isOpen("ad")) return;
  if (mode === "play" && dt > 0 && times.length < 600) times.push(took);
  advance(dt); draw();
  if (isOpen("shop") && !calm && ++shopFrame % 3 === 0) { const p = document.querySelector("#flies [aria-pressed=true] canvas"); if (p) portrait(p, mine(), Math.sin(clock * 42)); }
}
fit(); addEventListener("resize", () => { fit(); draw(); });
if (location.hash === "#test") window.firefly = { get game() { return game; }, get mode() { return mode; }, get run() { return run; }, save, tapped, advance, draw, quiet() { words = []; rings = []; flashes = []; dust = []; notedUntil = 0; camera = game.here.y; sky = game.climbed; } };
tellHome(); requestAnimationFrame(frame);
}
