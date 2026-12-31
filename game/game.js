{
const { W, STEP, GOLD, Game } = Core;
const $ = (id) => document.getElementById(id);
const canvas = $("view"), c = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (dt, k) => 1 - Math.exp(-k * dt);
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// ---- what is remembered on this phone
const KEY = "duskfly-v1";
const save = { best: 0, far: 0, last: 0, sparks: 0, owned: ["lime"], fly: "lime", sound: true, buzz: true, runs: 0,
  found67: 0, doorMost: 0, bent: 0, taught: 0 }; // the last four are from an older game. They are kept as they are, so that no old save loses anything.
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* starts fresh */ }
for (const k of ["best", "far", "last", "sparks", "runs", "found67", "doorMost", "bent", "taught"]) if (!Number.isFinite(save[k]) || save[k] < 0) save[k] = 0;
if (!Array.isArray(save.owned) || !save.owned.includes("lime")) save.owned = ["lime"];
// ---- the bug fights: what stays between runs (book), and the run that is being fought or waits to be gone on with
const book = Duel.cleanBook(save.dusk?.book);
if (!save.dusk) book.short = save.found67 || save.runs >= 5 ? 5 : Math.floor(save.runs); // whoever has played a lot is not locked out of the fights
let climbNow = save.dusk?.run ? Duel.Climb.load(save.dusk.run, book) : null; // nothing, if it is damaged
const amount = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
let replay = !!(climbNow && save.dusk.replay), paid = climbNow ? amount(save.dusk.paid) : 0; // paid: sparks of this run that are in the purse already
let before = climbNow ? { best: amount(save.dusk.before?.best), far: amount(save.dusk.before?.far), last: amount(save.dusk.before?.last), sparks: amount(save.dusk.before?.sparks) } : { best: 0, far: 0, last: 0, sparks: 0 }; // how things stood when the run began
// Everything goes into one save. If the phone is full, the oldest runs of the history make room.
function keep() {
  try { save.dusk = { book, run: climbNow ? climbNow.save() : null, replay, paid, before }; Duel.store(book, (text) => localStorage.setItem(KEY, text), (b) => ({ ...save, dusk: { ...save.dusk, book: b } })); } catch { /* plays on without */ }
}
Sound.set(save.sound);
const buzz = (pattern) => { if (save.buzz) try { navigator.vibrate?.(pattern); } catch { /* not every phone can */ } };

const FLIES = [
  { id: "lime", name: "Norm", line: "The normal one. Good at it.", tilt: -0.22, cost: 0, glow: "216,245,106" },
  { id: "peach", name: "Clem", line: "Thinks every lantern is lunch.", tilt: -0.05, cost: 15, glow: "255,176,132" },
  { id: "ice", name: "Inga", line: "Not cold. Just blue.", tilt: -0.4, cost: 60, glow: "150,235,255" },
  { id: "rose", name: "Radish", line: "Leaves hearts. Says it is dust.", tilt: -0.3, cost: 120, glow: "255,130,160" },
  { id: "snow", name: "Gran", line: "Says it snowed more back then.", tilt: 0.08, cost: 200, glow: "255,255,255" },
  { id: "gold", name: "Gilbert", line: "Will tell you he is gold. Twice.", tilt: -0.5, cost: 500, glow: "255,214,64" },
];
save.owned = FLIES.map((f) => f.id).filter((id) => save.owned.includes(id)); if (!save.owned.includes(save.fly)) save.fly = "lime"; // a name nobody knows would stop the page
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
// The fixed words are cut first, then every button and page gets its piece of paper.
for (const [id, text] of [["start-text", "Tap to fly"], ["paused-title", "Paused"], ["shop-title", "Fireflies"], ["ad-title", "Test ad"]]) Paper.write($(id), text);
for (const el of document.querySelectorAll("[data-say]")) Paper.write(el, el.dataset.say);
for (const el of document.querySelectorAll("[data-cut]")) Paper.dress(el);
Paper.title($("logo"));
const lettering = (weight, size) => { c.font = `${weight} ${size}px Fredoka, "Trebuchet MS", sans-serif`; };

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
// The sky changes as you climb, a new one at every golden lantern, and round again after four.
const SKIES = [["#134750", "#4f8b80", "#f5a582"], ["#072029", "#0e3d47", "#2a7a74"], ["#05222b", "#0b5650", "#63cf9b"], ["#24566f", "#d98a7c", "#ffd7a3"]].map((s) => s.map(hex));
const NAMES = ["Dusk again", "Dark already", "Northern lights", "Good morning"], NIGHT = [0.15, 1, 0.9, 0.1];
const STARS = Array.from({ length: 90 }, (_, i) => { const r = Core.rng(i + 40); r(); return { x: r(), y: r(), r: 0.5 + r() * 1.2, p: r() * TAU }; });

const shine = (rgb, x, y, r, a = 1) => { if (a <= 0 || r <= 0) return; c.globalAlpha = Math.min(1, a); c.drawImage(Art.light(rgb), x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };

// ---- the state of the program
let game = new Game(1), mode = "home", camera = 0, sky = 0, clock = 0, shake = 0, moon = 1, side = 1, stretch = 0, spare = 0;
let trail = [], dust = [], words = [], rings = [], flashes = [], wipe = null;
let pace = 1, since = 9, dark = 0, ticks = 0, tickAge = 9, hint = 0, deaf = 0, readyAt = 0, notedUntil = 0, noteRank = 0, found = 0;
let run = { before: 0, far: 0, last: 0, passed: false, paid: 0, gifted: false, top: 0 };
// blocked: seconds until the rival lands, once a flight has got far enough; -1 while flying.
// bout: the climb on the screen. ending: the same, once it is lost and its end card is up.
let blocked = -1, bout = null, ending = null;
const isOpen = (id) => !$(id).hidden;

function note(text, loud = false) { const box = $("note"), on = box.classList; if (box.dataset.says === text && on.contains("on") && on.contains("loud") === loud) return; Paper.write(box, text); box.className = loud ? "on loud" : "on"; }
// One line under the score. More important news replaces less important news.
function say(text, rank = 0, loud = false, long = 1300) {
  const now = performance.now(); if (now < notedUntil && rank < noteRank) return;
  note(text, loud); notedUntil = now + long; noteRank = rank;
}
function settleNote() {
  if (performance.now() < notedUntil) return;
  const close = mode === "play" && run.before >= 10 && !run.passed && run.before - game.score <= 5;
  if (close) note(`Best: ${run.before}`); else $("note").classList.remove("on");
}

function newRun(fromTitle) {
  leaveFights(); $("scraps").replaceChildren(); const angle = game.fly.angle, turnsLeft = game.fly.dir;
  game = new Game((Date.now() ^ (Math.random() * 1e9)) >>> 0, save.runs < 2); game.saves = 3;
  if (fromTitle && turnsLeft === 1) game.startAt(angle); else trail = [];
  dust = []; words = []; rings = []; flashes = []; camera = 0; spare = 0; pace = 1; ticks = 0; hint = 0; stretch = 0; since = fromTitle ? 0 : 9; notedUntil = 0; found = 0;
  if (!fromTitle) { sky = game.climbed; side = 1; }
  run = { before: save.best, far: save.far, last: save.last, passed: false, paid: 0, gifted: false, top: 0 };
  mode = "play"; $("home").classList.add("gone"); $("end").hidden = true; $("top").hidden = false; Paper.write($("score"), String(game.score)); $("score").className = ""; $("note").className = ""; $("sound").hidden = true; $("pause").hidden = false;
  Sound.wind(1, 0); hearAll();
}
function goHome() {
  leaveFights(); game = new Game(1); trail = []; dust = []; words = []; rings = []; flashes = []; camera = sky = spare = 0; pace = 1; since = 9; side = 1; moon = 1; mode = "home";
  $("home").classList.remove("gone"); $("end").hidden = true; $("top").hidden = true; $("pause").hidden = true; $("sound").hidden = false; tellHome(); Sound.wind(1, 0);
}
const flyOf = (id) => FLIES.find((f) => f.id === id) || FLIES[0];
// Where a run stands, in words: a run from the title door has no lantern, it counts its fights.
const where = (d) => (d.door ? `fight ${d.wins + 1}` : `lantern ${d.at + d.wins}`);
let sure = false; // Give up asks once more
function tellHome() {
  $("best").firstElementChild.textContent = save.best ? `Best: ${save.best}` : ""; $("best").hidden = !save.best; $("sparks").textContent = save.sparks; $("hud").hidden = false;
  const d = climbNow?.d;
  Paper.write($("start-text"), d ? "Tap to go on" : "Tap to fly"); $("wait").hidden = !d; sure = false; $("give-up").firstElementChild.textContent = "Give up";
  if (d) $("wait-text").textContent = d.stage === "over" ? "Your last fight is over" : `${flyOf(d.fly).name} is waiting on ${where(d)}`;
  $("give-up").hidden = !d || d.stage === "over";
  $("door").hidden = !!d || !Duel.doorOpen(book); $("door").querySelector("small").textContent = book.doorMost ? `Won ${book.doorMost}` : "Pick a fight"; $("door").setAttribute("aria-label", `Fight right away.${book.doorMost ? ` Most fights won: ${book.doorMost}.` : ""}`);
  const f = wanted(), can = f && save.sparks >= f.cost;
  $("tag-name").textContent = !f ? "Fireflies" : can ? `Wake up ${f.name}` : `Next: ${f.name}`; $("tag-more").textContent = !f ? "All six are awake" : can ? "You have the sparks" : `${save.sparks} of ${many(f.cost, "spark")}`;
  $("tag-bar").hidden = !f || can; if (f) pile($("tag-bar"), save.sparks / f.cost);
  $("open-shop").classList.toggle("ready", !!can); Paper.window($("tag-fly"), f || mine()); Paper.portrait($("logo-fly"), mine());
  tellSwitches();
}
// Ten sparks of cut paper that fill up while the player saves. from: where they stood before; the new ones pop in.
function pile(el, share, from = share) {
  if (!el.children.length) el.innerHTML = '<i><svg viewBox="0 0 28 28"><use href="#i-none"/></svg><svg viewBox="0 0 28 28"><use href="#i-spark"/></svg></i>'.repeat(10);
  let late = 0; [...el.children].forEach((box, i) => {
    const part = clamp(share * 10 - i, 0, 1), had = clamp(from * 10 - i, 0, 1), on = box.lastElementChild; on.style.visibility = part > 0.01 ? "" : "hidden"; on.style.scale = part < 1 ? 0.35 + 0.3 * part : 1; // one that is not full must look so
    if (part > had + 0.001 && !calm) on.animate([{ transform: "scale(0) rotate(-60deg)" }, { transform: "scale(1.45)", offset: 0.6 }, { transform: "scale(1)" }], { duration: 300, delay: 450 + 70 * late++, easing: "ease-out", fill: "backwards" });
  });
}
function tellSwitches() {
  $("sound").setAttribute("aria-pressed", save.sound);
  for (const b of document.querySelectorAll("[data-switch]")) { const k = b.dataset.switch; b.querySelector("span").textContent = `${k === "sound" ? "Sound" : "Buzz"} ${save[k] ? "on" : "off"}`; b.setAttribute("aria-pressed", save[k]); b.hidden = k === "buzz" && !navigator.vibrate; }
}

// ---- from flying to fighting. The first catch at lantern 20 or later ends the flying for this run.
const newSeed = () => (Date.now() ^ (Math.random() * 1e9)) >>> 0;
function enterFight() {
  blocked = -1; ending = null; mode = "fight"; trail = []; words = []; notedUntil = 0; $("note").classList.remove("on"); $("home").classList.add("gone"); $("end").hidden = true; $("top").hidden = true; $("sound").hidden = true; $("pause").hidden = false; $("purse").style.visibility = "hidden"; Sound.wind(0.5, 1);
}
function startFight() {
  save.last = game.climbed; bank();
  before = { best: run.before, far: run.far, last: run.last, sparks: game.sparks }; replay = false; paid = 0;
  const climb = new Duel.Climb({ seed: newSeed(), fly: save.fly, at: game.climbed, score: game.score, revived: game.revived, key: Date.now().toString(36) }, book);
  climb.stamp = Date.now(); enterFight(); bout = climb; fightChanged(climb);
  Arena.block(climb.d.rivals[0].k, game.climbed);
}
// A run of fights with no flight before it: from the door on the title, or a past one again.
function startRun(entry = null, o = null) {
  replay = !!entry; paid = 0;
  const climb = new Duel.Climb(entry ? { replay: entry } : o || { seed: newSeed(), fly: save.fly, door: true, key: Date.now().toString(36) }, book);
  before = { best: climb.d.door ? book.doorMost : save.best, far: climb.d.door ? 0 : save.far, last: climb.d.door ? 0 : save.last, sparks: 0 };
  climb.stamp = Date.now(); enterFight(); bout = climb; fightChanged(climb); Arena.open(climb);
}
function goOn() { enterFight(); bout = climbNow; Arena.open(climbNow); }
function leaveFights() { blocked = -1; bout = null; ending = null; Between.close(); Arena.close(); $("purse").style.visibility = ""; }
function dropRun() { climbNow = null; replay = false; paid = 0; keep(); }
// Called after every change to a run, before it is shown: what it has earned goes into the purse and the records, and all of it is saved.
function fightChanged(climb) {
  const d = climb.d; climbNow = climb;
  if (!replay) {
    if (d.sparks > paid) { save.sparks += d.sparks - paid; paid = d.sparks; }
    if (!d.door) { save.far = Math.max(save.far, d.at + d.wins); save.best = Math.max(save.best, d.points); if (d.stage === "over") save.last = d.at + d.wins; }
  }
  keep();
}
// A lost fight ends the run. The break ad comes here, before the card, and never inside a run.
function fightLost(climb, e) {
  const d = climb.d; ending = climb; mode = "end"; $("pause").hidden = true; Between.close();
  if (e && !d.revived) Ads.flightEnded(); // a run with a second chance counts once
  setTimeout(async () => {
    if (mode !== "end" || ending !== climb) return;
    if (e && !document.hidden) await Ads.pause({ rounds: save.runs + 1, best: !replay && (d.door ? d.wins > before.best : d.points > before.best) });
    if (ending === climb) Between.news(climb, () => showFightEnd(climb));
  }, e ? (calm ? 400 : 700) : 0);
}
function showFightEnd(climb) {
  const d = climb.d, score = d.points, up = d.door ? d.wins : d.at + d.wins;
  run = { before: before.best, far: before.far, last: before.last, passed: false, paid: 0, gifted: false, top: 0 };
  const best = !replay && (d.door ? d.wins > before.best : score > before.best) && (d.door ? d.wins : d.wins > 0), lost = Arena.LOST[d.by] || "The light went out";
  const low = innerHeight < 360; // no room beside the words for the flags
  told = { now: d.at + d.wins, last: low ? 0 : before.last, far: low ? 0 : before.far, fly: flyOf(d.fly), label: d.door ? `You won ${many(d.wins, "fight")}.` : `You reached lantern ${d.at + d.wins}.` };
  Arena.close();
  const BLOWS = { heart: "dust", puff: "Puff", spit: "Spit Take", snatch: "lantern" }, move = Object.hasOwn(Duel.MOVES, d.blow) ? Duel.MOVES[d.blow].name : BLOWS[d.blow];
  const by = Duel.KINDS[d.by]?.name, ended = d.blow === "night" ? "The long night ended it" : !by ? "" : move ? `Ended by ${by}'s ${move}` : `Ended by ${by}`;
  endWords({
    record: best, head: best ? (d.door ? "Most fights yet" : "New best!") : lost,
    bestLine: d.door ? `${d.wins === 1 ? "Fight" : "Fights"} won` : best ? (before.best ? `Old best: ${before.best}` : "Something to beat") : before.best ? `Best: ${before.best}` : "",
    points: d.door || !before.best ? "" : before.best === 1 ? "point" : "points",
    reached: d.door ? `${many(score, "point")}\n${before.best ? `Most fights before: ${before.best}` : "First time through the door"}` : `${many(up, "lantern")} up\n${d.wins ? `${many(d.wins, "bug")} beaten` : "No bugs beaten"}`,
    why: ended,
    news: d.news.length ? `New: ${d.news.map((id) => Duel.UNLOCKS[id].name).join(", ")}` : "",
    cards: d.cards,
  });
  found = replay ? 0 : before.sparks + d.sparks; showEndCard(d.door ? d.wins : score, best); // by the door the big number is fights, which is its record
  if (best && score >= 5) { Sound.best(1, 0); buzz([20, 60, 20, 60, 40]); }
}

// ---- the end of a flight
const WHY = { // the next line each time, so none comes twice in a row
  near: ["Just missed it", "Missed by a whisker", "Nearly had that one"], side: ["Off into the dark", "Nothing out there", "Wrong way home"],
  lost: ["Flew right past it", "That was just sky", "The lantern waited"], out: ["The light went out", "One lap too many", "Stayed for the view"],
  rock: ["Flattened by a rock", "That rock was marked", "Hit by a rock"], moth: ["A moth ate the light", "Moths had your light", "Eaten dark by a moth"],
};
// Puts what this flight has earned so far into the save. run.paid keeps sparks from being counted twice.
function bank() { save.sparks += game.sparks - run.paid; run.paid = game.sparks; save.best = Math.max(save.best, game.score); save.far = Math.max(save.far, game.climbed); keep(); }
function ended(e) {
  mode = "end"; $("pause").hidden = true;
  found = game.sparks;
  const lastTime = run.last, isRecord = game.score > run.before && game.score > run.top; run.top = Math.max(run.top, game.score);
  save.last = game.climbed; if (!game.revived) Duel.flightEnded(book, game.climbed); bank();
  if (!game.revived) Ads.flightEnded(); // a flight with a second chance counts once
  const flight = game;
  setTimeout(async () => {
    if (mode !== "end" || game !== flight) return;
    // The break ad comes here, before the card, and never when a flight starts: Google Play forbids that.
    if (!document.hidden) await Ads.pause({ rounds: save.runs + 1, best: run.passed });
    showEnd(e, lastTime, isRecord);
  }, calm ? 300 : 450);
}
let offer = null, offerFrom = 0;
// What the picture on the end card is of.
let told = { now: 0, last: 0, far: 0, fly: FLIES[0], label: "" };
function showEnd(e, lastTime, isRecord) {
  const { before } = run, score = game.score, gap = before - score, lines = WHY[e.near <= 12 ? "near" : e.by || e.why], why = lines[save.runs % lines.length];
  const best = score > before && before >= 5; const head = best ? "New best!" : before >= 10 && gap > 0 && gap <= 5 ? `${gap} from your best` : before >= 10 && gap === 0 ? "Same as your best" : game.climbed >= 5 && lastTime > 0 && game.climbed > lastTime ? "Beat last time" : why;
  told = { now: game.climbed, last: run.last, far: run.far, fly: mine(), label: `You reached lantern ${game.climbed}.` };
  endWords({ record: best, head, bestLine: score > before ? (before ? `Old best: ${before}` : "Something to beat") : before ? `Best: ${before}` : "Everyone starts at 0", points: !before ? "" : before === 1 ? "point" : "points", reached: game.climbed ? `${many(game.climbed, "lantern")} up` : "", why: head === why ? "" : why, news: "", cards: {} });
  showEndCard(score, best);
  if (isRecord && score >= 5) { Sound.best(1, 0); buzz([20, 60, 20, 60, 40]); }
}
// The words of the end card, for a flight and for a lost fight.
function endWords({ record, head, bestLine, points, reached: up, why, news, cards }) {
  $("end").classList.toggle("record", record); $("end").classList.toggle("fought", !!ending); Paper.write($("headline"), head); $("headline").className = head.length > 24 ? "long two" : head.length > 14 ? "long" : "";
  $("end-best").textContent = bestLine; $("points").textContent = points; $("reached").textContent = up; $("why").textContent = why; $("end-news").textContent = news;
  Between.row($("haul"), cards); joy = null;
}
function showEndCard(score, best) {
  $("final").className = score > 999 ? "wide" : score > 99 ? "long" : ""; Paper.write($("final"), String(score)); $("sparks").textContent = save.sparks; $("top").hidden = true; $("end").hidden = false; $("end").scrollTop = 0; $("scraps").replaceChildren(); picture = null; reached = calm ? 1 : 0; tellNext(found); offer = pickOffer(); tellOffer(false); countUp(score, best);
  readyAt = performance.now() + 250; offerFrom = readyAt + 450; // a last tap of the game must not press a button, and even less open an ad
}
// The score counts up while the firefly climbs past its marks.
function countUp(n, crowned) {
  const from = performance.now() + (calm ? 0 : 160), // the page lands first
     long = calm ? 0 : Math.min(850, 300 + 30 * n), box = $("final"), flight = ending || game;
  const tick = (now) => {
    if (!isOpen("end") || (ending || game) !== flight) return;
    const u = long ? clamp((now - from) / long, 0, 1) : 1, e = 1 - (1 - u) ** 3; Paper.write(box, String(Math.round(n * e))); showClimb(e);
    if (u < 1) requestAnimationFrame(tick); else if (!calm) { box.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" }); if (crowned) Paper.scraps($("scraps"), box); }
  };
  if (crowned && !calm) $("stamp").animate([{ transform: "rotate(9deg) scale(1.7)", opacity: 0 }, { transform: "rotate(-5deg) scale(.95)", opacity: 1, offset: 0.7 }, { transform: "rotate(-4deg) scale(1)", opacity: 1 }], { duration: 260, delay: long + 60, easing: "ease-in", fill: "backwards" });
  // The card shows first; its picture is painted in the next frame, so that a slow phone does not stop here.
  const p = $("climb"); p.getContext("2d").clearRect(0, 0, p.width, p.height); Paper.write(box, calm ? String(n) : "0"); requestAnimationFrame(tick);
}
// The picture on the page. It is painted anew when the page changes its size: an offer that is gone, a phone that is turned.
// Where a piece lies in the picture behind it.
const inPicture = (e, p) => { let x = -p.offsetLeft, y = -p.offsetTop; for (let q = e; q && q !== p.offsetParent; q = q.offsetParent) { x += q.offsetLeft; y += q.offsetTop; } return { x, y, w: e.offsetWidth, h: e.offsetHeight }; };
let picture = null, reached = 1;
function showClimb(u = reached) {
  if (!isOpen("end")) return; reached = u;
  const p = $("climb"), w = p.offsetWidth, h = p.offsetHeight, name = `${w} ${h}`;
  if (picture?.name !== name) {
    // On the smallest phones the last lines of words give way to the buttons.
    const lines = [$("end-best").parentElement, $("reached"), $("why"), $("end-news"), $("haul")], room = $("end").querySelector(".ground"), floor = [...room.children].find((e) => e.offsetHeight)?.getBoundingClientRect().top ?? 1e9;
    const under = room.offsetLeft > w * 0.3 ? p.getBoundingClientRect().bottom - 30 : floor; for (const q of lines) q.style.display = "";
    for (const q of [$("end-news"), $("why"), $("haul"), $("reached")]) { if (Math.max(0, ...lines.filter((o) => o.offsetHeight).map((o) => o.getBoundingClientRect().bottom)) <= under - 2) break; q.style.display = "none"; }
    const g = $("end").querySelector(".ground"), box = inPicture(g, p), head = inPicture($("stamp"), p), n = inPicture($("final"), p), said = inPicture($("said"), p), r = (said.y - 5 - head.y - head.h * 0.45) / 2; // the moon of a new best fills the room between the ribbon and the words
    const wide = (q) => { const d = document.createRange(); d.selectNodeContents(q); return d.getBoundingClientRect().width + said.x; };
    picture = { name, show: Paper.climb(p, { w, h, ground: box, now: told.now, last: told.last, far: told.far, fly: told.fly, best: $("end").classList.contains("record"), head: head.y + head.h, text: said.y + said.h, wall: Math.max(n.x + n.w, ...[...$("said").querySelectorAll("p")].map(wide), $("haul").offsetHeight ? $("haul").offsetWidth + said.x : 0), sun: { x: Math.max(n.x + n.w / 2, r * 0.92), y: said.y - 5 - r, r } }) };
    p.setAttribute("aria-label", `${told.label}${told.last ? ` Last time: ${told.last}.` : ""}${told.far ? ` Farthest before: ${told.far}.` : ""}`);
  }
  picture.show(u);
}
// At most one ad is offered, the one that is worth most to the player.
function pickOffer() {
  const f = wanted(), lacks = f ? f.cost - save.sparks : 0;
  if (ending) { // after a lost fight the second chance is worth the most
    if (!ending.d.revived) return { what: "revive", text: "Try that fight again", small: "Watch an ad" };
    return f && !run.gifted && lacks > 0 && (lacks <= GIFT || save.runs >= 3) ? { what: "sparks", text: lacks <= GIFT ? `Get ${GIFT} sparks for ${f.name}` : `Get ${GIFT} sparks`, small: "Watch an ad" } : null;
  }
  if (f && !run.gifted && lacks > 0 && lacks <= GIFT) return { what: "sparks", text: `Get ${GIFT} sparks for ${f.name}`, small: "Watch an ad" };
  if (!game.revived && (game.climbed >= 5 || (run.before >= 10 && game.score >= run.before - 5))) return { what: "revive", text: `Keep going from ${game.score}`, small: "Watch an ad" };
  if (f && !run.gifted && lacks > 0 && save.runs >= 3) return { what: "sparks", text: `Get ${GIFT} sparks`, small: "Watch an ad" };
  return null;
}
function tellOffer(paint = true) { const b = $("offer"); b.hidden = !offer; if (offer) { b.querySelector("b").textContent = offer.text; b.querySelector("small").textContent = offer.small; } if (paint) showClimb(); }
let joy = null; // a firefly that has just woken up on this page
function tellNext(plus = 0) {
  const f = joy || wanted(), can = f && !joy && save.sparks >= f.cost, eye = $("next").querySelector("canvas");
  $("next").hidden = !f || can; $("unlock").hidden = !can; $("unlock").disabled = false; $("offer").classList.toggle("alone", !f); if (!f || !isOpen("end")) return;
  if (can) { $("unlock").querySelector("span").textContent = `Wake up ${f.name}`; Paper.portrait($("unlock").querySelector("canvas"), f, { blink: true }); return; }
  $("next-name").textContent = joy ? `${f.name} is awake` : f.name; $("next-text").textContent = joy ? f.line : `${save.sparks} of ${many(f.cost, "spark")}`;
  $("next").classList.toggle("joy", !!joy); $("next-plus").hidden = !plus || !!joy; $("next-plus").textContent = `+${plus}`; $("next-bar").hidden = !!joy; Paper.window(eye, f, { own: false });
  if (!joy) return pile($("next-bar"), save.sparks / f.cost, (save.sparks - plus) / f.cost);
  // It opens its eyes.
  const wake = () => { if (joy !== f || !isOpen("end")) return; Paper.window(eye, f, { own: true }); if (calm) return; eye.animate([{ transform: "scale(1)" }, { transform: "scale(1.3) rotate(-5deg)", offset: 0.4 }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" }); Paper.scraps($("scraps"), eye, 9); };
  if (calm) wake(); else setTimeout(wake, 380);
}

// The second tap of a double tap does nothing. What counts is when the finger came down, however late a slow phone gets to it.
const hold = () => { readyAt = performance.now() + 350; };
const press = (id, what, noise = "button") => { const b = typeof id === "string" ? $(id) : id; b.addEventListener("click", (e) => { if (e.timeStamp < readyAt || (id === "offer" && e.timeStamp < offerFrom) || wipe || isOpen("ad")) return; Sound.wake(); if (noise) { Sound[noise](); hold(); } what(); }); };
function again() {
  if (mode !== "end") return;
  const lost = ending, door = !!lost?.d.door; hold(); countRun(); if (lost) dropRun(); mode = "wait"; $("end").hidden = true; wipeTo(() => { lighten(); if (door) startRun(); else newRun(false); }, 0.1, 0.16);
}
press("again", again);
// A tap beside the card also plays again, a little later than the button, so that no offer is missed by accident.
$("end").addEventListener("click", (e) => { if (e.target === $("end") && e.timeStamp > readyAt + (offer ? 280 : 0) && !wipe) { Sound.wake(); Sound.button(); again(); } });
press("to-home", () => { if (mode !== "end") return; countRun(); if (ending) dropRun(); mode = "wait"; $("end").hidden = true; wipeTo(goHome, 0.16, 0.2); }, "leave");
function countRun() { save.runs++; keep(); }
press("door", () => { if (mode !== "home" || climbNow || !Duel.doorOpen(book)) return; $("home").classList.add("gone"); mode = "wait"; wipeTo(() => startRun(), 0.16, 0.16); });
press("give-up", () => {
  if (mode !== "home" || !climbNow || climbNow.d.stage === "over") return;
  if (!sure) { sure = true; $("give-up").firstElementChild.textContent = "Tap again to give up"; return; }
  const d = climbNow.d; if (!d.door && !replay) save.last = d.at + d.wins; countRun(); dropRun(); tellHome();
}, "leave");
press("offer", async () => {
  if (!offer) return; const { what } = offer, lost = ending;
  if (what === "sparks") {
    if (!(await Ads.reward(many(GIFT, "spark")))) return hold();
    run.gifted = true; save.sparks += GIFT; keep(); tellNext(GIFT); offer = pickOffer(); tellOffer(); $("sparks").textContent = save.sparks; Sound.pick(); return hold();
  }
  if (lost) {
    if (!(await Ads.reward("one more go at this fight")) || ending !== lost || !lost.revive()) return hold();
    fightChanged(lost); enterFight(); bout = lost; Arena.open(lost, "Once more"); Sound.revive(); hold();
  } else {
    if (!(await Ads.reward("one more chance in this flight")) || !game.revive()) return hold();
    trail = []; mode = "play"; pace = 0.25; ticks = 0; spare = 0; deaf = 0.3; $("end").hidden = true; $("top").hidden = false; $("pause").hidden = false; say("Once more", 5, true, 800); Sound.revive(); Sound.wind(1, 0);
  }
  if (document.hidden) rest(); // whoever left during the ad comes back to a pause
});
press("unlock", () => { const f = wanted(); $("unlock").disabled = true; if (!f || !buy(f)) return; hold(); $("sparks").textContent = save.sparks; joy = f; offer = pickOffer(); tellOffer(); tellNext(); const flight = ending || game; setTimeout(() => { if (joy !== f || (ending || game) !== flight || !isOpen("end")) return; joy = null; tellNext(); $("unlock").disabled = true; setTimeout(() => { $("unlock").disabled = false; }, 400); }, 2600); }, null);
function flip(what) { save[what] = !save[what]; keep(); if (what === "sound") { Sound.set(save.sound); if (save.sound) Sound.pick(); } else if (save.buzz) buzz(28); tellSwitches(); }
press("sound", () => flip("sound"), null);
for (const b of document.querySelectorAll("[data-switch]")) press(b, () => flip(b.dataset.switch), null);
press("open-shop", () => { $("shop").hidden = false; $("hud").hidden = true; const f = wanted(); looks = f && save.sparks >= f.cost ? f.id : save.fly; Pages.show("flies"); showShop(); });
press("close-shop", () => { $("shop").hidden = true; tellHome(); }, "leave");
press("earn", async () => { if (await Ads.reward(many(GIFT, "spark"))) { save.sparks += GIFT; keep(); showShop(); Sound.pick(); } hold(); });
press("resume", () => { $("paused").hidden = true; $("pause").hidden = false; pace = 0.25; $("pause").blur(); Arena.resume(); });
// Home from a pause ends a flight. Its score and sparks are already in the save, and it does not count towards the break ad.
// A run of fights is not ended by it: it waits on the title.
press("quit", () => {
  if (mode !== "play" && mode !== "fight") return;
  if (mode === "fight") keep(); else { bank(); if (game.climbed) { save.last = game.climbed; countRun(); } }
  mode = "wait"; $("paused").hidden = true; wipeTo(goHome, 0.16, 0.2);
}, "leave");
let byKeys = false; addEventListener("keydown", () => { byKeys = true; }, true); addEventListener("pointerdown", () => { byKeys = false; }, true);
// A rest: by the button, by Escape or by leaving the game.
function rest() {
  if ((mode !== "play" && mode !== "fight") || isOpen("paused")) return;
  if (wipe?.what) { const w = wipe.what; wipe = null; w(); } else wipe = null; // what the picture was closing on happens now
  if (mode !== "play" && mode !== "fight") return;
  if (mode === "fight") keep(); else bank(); Arena.pause();
  $("paused-text").textContent = mode === "fight" ? `${flyOf(bout.d.fly).name} is waiting on ${where(bout.d)}` : game.score ? `${mine().name} is napping on ${many(game.score, "point")}` : `${mine().name} is napping already`; $("paused").hidden = false; $("pause").hidden = true; if (byKeys) $("resume").focus({ preventScroll: true }); showRest();
}
function showRest() { const p = $("rest"), g = $("paused").querySelector(".ground"), words = inPicture($("paused-text"), p); Paper.rest(p, p.offsetWidth, p.offsetHeight, inPicture(g, p), mode === "fight" ? flyOf(bout.d.fly) : mine(), words.y + words.h); }
press("pause", rest);
addEventListener("keydown", (e) => { if (e.code === "Escape" && !e.repeat) { if (isOpen("paused")) $("resume").click(); else if (isOpen("ad") || isOpen("news")) return; else if (Pages.open) $("book-back").click(); else if (isOpen("shop")) $("close-shop").click(); else rest(); } });

// The collector's page: one firefly large in front, all six below. looks: the one in front.
let looks = save.fly;
const SPARK = '<svg class="spark" viewBox="0 0 28 28" aria-hidden="true"><use href="#i-spark"/></svg>';
function showShop(said = "") {
  const big = FLIES.find((f) => f.id === looks), mineToo = save.owned.includes(big.id), lacks = big.cost - save.sparks;
  $("sparks").textContent = $("shop-sparks").textContent = save.sparks; $("shop-text").textContent = said || (mineToo || lacks > 0 ? big.line : `Tap again to wake ${big.name} for ${big.cost}`); $("earn").hidden = save.runs < 3 || !wanted();
  Paper.write($("hero-name"), big.name);   $("hero-bar").classList.toggle("none", mineToo); pile($("hero-bar"), clamp(save.sparks / big.cost, 0, 1));
  const old = $("flies").children, focused = [...old].indexOf(document.activeElement);
  $("flies").replaceChildren(...FLIES.map((f) => {
    const b = document.createElement("button"), p = document.createElement("canvas"), name = document.createElement("strong"), bar = document.createElement("u"), tag = document.createElement("b"), has = save.owned.includes(f.id), can = !has && save.sparks >= f.cost;
    if (has) tag.textContent = save.fly === f.id ? "Flying" : "Awake"; else tag.innerHTML = `${SPARK}${f.cost}`; tag.className = has ? "mine" : ""; b.className = `${can ? "can" : ""}${looks === f.id ? " front" : ""}`;
    name.textContent = f.name; if (!has) { bar.append(document.createElement("i")); bar.firstChild.style.transform = `scaleX(${clamp(save.sparks / f.cost, 0, 1)})`; } b.append(p, name, tag); if (!has) b.append(bar); b.setAttribute("aria-pressed", save.fly === f.id); b.setAttribute("aria-label", `${f.name}, ${save.fly === f.id ? "flying" : has ? "awake" : many(f.cost, "spark")}`);
    b.onclick = (e) => {
      if (e.timeStamp < readyAt || isOpen("ad")) return;
      Sound.wake(); const seen = looks === f.id; looks = f.id;
      if (has) { save.fly = f.id; keep(); Sound.pick(); showShop(); return hop(); }
      if (!seen) { Sound.pick(); showShop(); return hop(); } // the first tap only looks, so nobody spends by accident
      if (!buy(f)) { Sound.no(); buzz([20, 50, 20]); showShop(`${f.name} needs ${many(f.cost - save.sparks, "more spark")}`); return hop(); }
      showShop(`${f.name} is awake`); hop(true);
    };
    return b;
  }));
  if (focused >= 0) $("flies").children[focused].focus({ preventScroll: true });
  [...$("flies").children].forEach((b, i) => Paper.window(b.firstElementChild, FLIES[i], { own: save.owned.includes(FLIES[i].id) }));
  Pages.kit(big); drawHero();
}
$("hero").addEventListener("click", () => $("flies").children[FLIES.findIndex((f) => f.id === looks)].click());
const drawHero = () => Paper.window($("hero"), FLIES.find((f) => f.id === looks), { big: 1, flap: calm ? 0.2 : Math.sin(clock * 42), clock: calm ? 0 : clock });
const hop = (far) => { if (!calm) $("hero").animate([{ transform: `scale(${far ? 0.9 : 0.96})` }, { transform: `scale(${far ? 1.05 : 1.015})`, offset: 0.45 }, { transform: "scale(1)" }], { duration: far ? 420 : 220, easing: "ease-out" }); };

function tapped(at = performance.now()) {
  if (["shop", "end", "ad", "paused", "news"].some(isOpen) || at < readyAt || blocked >= 0) return;
  Sound.wake();
  if (mode === "home" && !wipe) { if (climbNow) goOn(); else newRun(true); hold(); Sound.button(); } else if (mode === "play" && deaf <= 0) game.tap();
}
canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); if (mode === "fight") Arena.tap(e.clientX, e.clientY, e.timeStamp); else tapped(e.timeStamp); });
addEventListener("keydown", (e) => { if (e.repeat || e.target.closest?.("button") || !["Space", "Enter", "ArrowUp"].includes(e.code)) return; e.preventDefault(); if (isOpen("end") && !isOpen("ad")) { if (e.timeStamp > readyAt && !wipe) again(); } else tapped(e.timeStamp); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) return; try { navigator.vibrate?.(0); } catch { /* nothing to stop */ } rest(); });

// The picture closes on the firefly and opens again on the next flight.
function wipeTo(what, shut, open) { if (calm) return what(); wipe = { t: 0, shut, open, what }; }

// ---- what happens in the game, as light, sound and touch
function puff(x, y, rgb, n, force, toward = null, spread = Math.PI) {
  for (let i = 0; i < (calm ? n / 3 : n) && dust.length < 90; i++) { const a = toward === null ? Math.random() * TAU : toward + (Math.random() * 2 - 1) * spread, v = force * (0.35 + Math.random() * 0.75); dust.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, long: 0.45 + Math.random() * 0.45, rgb, r: 3 + Math.random() * 4, up: -30 }); }
}
const ring = (x, y, rgb, from, to, line, long, wait = 0) => { if (!calm) rings.push({ x, y, rgb, from, to, line, long, t: -wait }); };
const flash = (x, y, rgb, from, to, a, long) => flashes.push({ x, y, rgb, from, to, a, long, t: 0 });
const pop = (size, long) => { if (!calm) $("score").animate([{ transform: "scale(1)" }, { transform: `scale(${size})`, offset: 0.3 }, { transform: "scale(1)" }], { duration: long, easing: "ease-out" }); };

// A new best is news once in a flight.
function tellBest() {
  if (run.before < 5 || run.passed || game.score <= run.before) return; run.passed = true; say("New best!", 4, true, 1600); Sound.best(0.5, 0.25); $("score").className = "best";
}
function caught(e) {
  const l = game.lantern(e.i) || game.here, back = Math.atan2(-e.vy, -e.vx);
  l.born = clock; l.push = Math.sign(e.vx) || 1; ticks = 0; tickAge = 9;
  Paper.write($("score"), String(game.score));
  Sound.catch(game.climbed, e.streak, e.hops); buzz(e.hops > 1 ? [15, 35, 28] : e.streak > 1 ? [18, 40, 28] : e.isBullseye ? 28 : 18);
  flash(e.x, e.y, "255,226,184", 70, 130, 0.7, 0.24); ring(e.x, e.y, "#ffe6b8", l.reach, 30, 3, 0.18);
  puff(e.fx, e.fy, "255,200,135", e.isBullseye ? 12 : 10, 140, back, 0.9);
  if (e.isBullseye) { puff(e.fx, e.fy, mine().glow, 12, 170, back, 0.9); ring(e.x, e.y, "#e9ff8a", 22, 112, 6, 0.42); pop(1.35, 320); if (save.fly === "gold") puff(e.x, e.y, "255,214,64", 12, 190); } else pop(1.18, 240);
  for (const w of words) w.t = Math.max(w.t, 0.95);
  const word = e.hops > 1 ? `Skipped ${["one", "two", "three", "four"][e.hops - 2] || e.hops - 1}` : e.isBullseye ? (e.streak > 1 ? `Bullseye x${e.streak}` : "Bullseye") : "";
  words.push({ x: e.x, y: e.y - 92, t: 0, text: word ? `${word} +${e.points}` : `+${e.points}`, big: !!word });
  // News of the climb, the most important last.
  const passed = (mark) => mark > 4 && e.from < mark && e.i >= mark;
  if (passed(run.last) && run.last !== run.far) { say("Beat last time", 1); Sound.mark(); }
  if (passed(run.far)) { say("Farthest yet!", 2, true); Sound.mark(); }
  if (e.gold) { say(NAMES[Math.floor(e.i / GOLD) % 4], 3, true, 1500); Sound.sky(); puff(e.x, e.y, "255,214,64", 16, 150); tellSparks(); }
  tellBest();
  if (!bout && blocked < 0 && game.climbed >= 20) blocked = 0.6; // let the catch play, then somebody is in the way
}
// A caught spark flies along a bow into the counter, and the counter jumps a little.
let carried = 0;
function carry(x, y) {
  if (calm || carried > 2) return; const box = document.createElement("i"), to = $("purse-spark").getBoundingClientRect(); box.className = "mote"; box.innerHTML = '<svg class="spark" viewBox="0 0 28 28" aria-hidden="true"><use href="#i-spark"/></svg>'; document.body.append(box); carried++;
  box.animate([{ transform: `translateX(${x - 13}px)` }, { transform: `translateX(${to.left}px)` }], { duration: 480, easing: "cubic-bezier(.6,0,.9,.6)", fill: "both" });
  box.firstChild.animate([{ transform: `translateY(${y - 13}px) scale(.7)` }, { transform: `translateY(${(y - 13) * 0.55 + to.top * 0.45}px) scale(1.2) rotate(120deg)`, offset: 0.5 }, { transform: `translateY(${to.top}px) rotate(240deg)` }], { duration: 480, easing: "cubic-bezier(.2,.6,.5,1)", fill: "both" }).onfinish = () => { box.remove(); carried--; $("purse").animate([{ transform: "scale(1)" }, { transform: "scale(1.16)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 240, easing: "ease-out" }); };
}
const tellSparks = () => { $("sparks").textContent = save.sparks + game.sparks - run.paid; };
// Everything that has happened in the rules since the last look.
function hearAll() { for (const e of game.events.splice(0)) hear(e); }
function hear(e) {
  if (e.type === "go") Sound.go();
  if (e.type === "spark") { Sound.spark(game.sparks); puff(e.x, e.y, "216,245,106", 8, 80); ring(e.x, e.y, "#e9ff8a", 6, 30, 3, 0.25); tellSparks(); carry(X(e.x), Y(e.y)); }
  if (e.type === "catch") caught(e);
  if (e.type === "near") { const l = game.lantern(e.i); if (l) l.missed = clock; Sound.near(); }
  if (e.type === "back") { hint = 1.6; ticks = 0; Sound.back(); if (e.saves !== undefined) say(e.saves ? `Saved! ${e.saves} left` : "That was the last one", 3, true, 1600); }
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
// The colour of the sky, u from the top (0) to the bottom (1).
function skyAt(u) { const at = sky / GOLD, i = Math.floor(at) % 4, t = clamp(((at % 1) - 0.45) / 0.55, 0, 1), k = u < 0.55 ? 0 : 1, q = k ? (u - 0.55) / 0.45 : u / 0.55, mid = (s) => s[k].map((v, n) => v + (s[k + 1][n] - v) * q); return mix(mid(SKIES[i]), mid(SKIES[(i + 1) % 4]), t); }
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
  if (sun > 0) { const y = high * (0.42 + 0.75 * (1 - sun)); shine("255,240,200", wide * 0.3, y, wide * 0.62, sun); c.fillStyle = "#fff3cf"; c.beginPath(); c.arc(wide * 0.3, y, Math.min(wide * 0.12, high * 0.08), 0, TAU); c.fill(); c.globalAlpha = 1; }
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
  c.globalAlpha = seen; const flag = new Path2D(Paper.line(Paper.flag(w + 6, size * 1.8, 3).map(([a, b]) => [onLeft ? px + a : px + w - a, y - size * 0.9 + b]))); c.save(); c.translate(2.5, 3.5); c.fillStyle = "rgba(3,18,24,.4)"; c.fill(flag); c.restore(); c.fillStyle = colour; c.fill(flag); c.fillStyle = "#12303a"; c.textAlign = "center"; c.fillText(text, px + w / 2, y + size * 0.36); c.globalAlpha = 1;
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
  if (isHere && Number.isFinite(l.burn) && !game.over) { // how long it still burns; the handle and the tassels hang in front
    const r = Math.min(l.gold ? 34 : 31, l.orbit - (l.gold ? 7 : 9)) * s, beat = tickAge < 0.12 ? 3 * (1 - tickAge / 0.12) : 0; c.lineCap = "round";
    c.strokeStyle = "rgba(6,32,42,.6)"; c.lineWidth = 7 * s; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.strokeStyle = share < 0.3 ? "#ff5a3c" : "#ffd98a"; c.lineWidth = (4 + beat) * s; c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * share); c.stroke();
  }
  c.globalAlpha = 1;
  const pict = Art.lanterns[l.gold ? (l.lit ? "goldLit" : "gold") : l.lit ? "lit" : "dim"];
  const build = l.gold ? 0 : 0.09 * Math.sin(l.i * 2.4); // folded by hand: some are squat, some are tall
  c.save(); c.translate(x, y - 24 * s * big); c.rotate(calm ? 0 : Math.sin(clock * 1.6 + l.i * 2) * 0.05 + (l.push || 0) * Math.sin(14 * age) * 0.2 * Math.exp(-4 * age)); c.scale(s * big * (1 + build + 0.24 * wob), s * big * (1 - build - 0.18 * wob));
  c.globalAlpha = seen; c.drawImage(pict, -36, -12, 72, 84);
  if (l.lit) { c.globalAlpha = weak * (0.35 + 0.65 * share); c.drawImage(Art.light("255,246,200"), -20, 6, 40, 40); }
  c.restore(); c.globalAlpha = 1;
}
// The same cut star as in the counter.
function spark(r, colour) { c.fillStyle = colour; c.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? r * 0.56 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); c.fill(); }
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
  if (game.at === 0) { // the sign below the first lantern
    const flat = high < 480, text = hint > 0 ? "Not yet: wait for green" : "Tap when the line turns green", g = Paper.print(flat ? text : text.replace(hint > 0 ? ": " : "line ", (m) => `${m.trim()}\n`), Math.max(flat ? 19 : 21, 24 * s), "#fff1d2", { hot: "green", board: true });
    c.drawImage(g.p, left + W * s / 2 - g.w / 2, Math.min(Y(-78), high - g.h - 6), g.w, g.h);
  }
}
function draw() {
  if (inFight() && !Arena.landing) { Arena.draw(); return drawWipe(); } // the fight covers the whole picture
  part = game.over || mode === "end" ? 1 : clamp(spare / STEP, 0, 1);
  drawSky();
  const shade = clamp((1 - moon) / 0.5, 0, 1); // wide screens: beside the way up lies shade, on the title the forest is open
  if (left > 1 && shade > 0.01) for (const [x, far] of [[0, left], [wide - left, left + 1]]) { c.fillStyle = `rgba(4,24,31,${0.55 * shade})`; c.fillRect(x, 0, far, high); c.fillStyle = `rgba(4,24,31,${0.35 * shade})`; c.fillRect(x ? x : left - 3, 0, 3, high); }
  const s = scale;
  c.save(); if (shake > 0) c.translate(Math.sin(clock * 90) * 7 * shake, Math.cos(clock * 77) * 5 * shake);
  if (mode === "play" || mode === "end") {
    const near = (i) => i > 4 && i >= game.lanterns[0].i ? game.lantern(i) : null;
    if (run.last !== run.far && near(run.last)) drawMark(near(run.last), "Last time", "#f7f3df"); if (near(run.far)) drawMark(near(run.far), "Farthest", "#d8f56a");
  }
  if (mode !== "home") for (const b of game.bits) if (!b.taken) { const x = X(b.x), y = Y(b.y + (calm ? 0 : 3 * Math.sin(clock * 2.4 + b.x))); if (y < -30 || y > high + 30) continue; const seen = clamp(since / 0.3, 0, 1); shine("216,245,106", x, y, 21 * s, 0.9 * seen); c.save(); c.globalAlpha = seen; c.translate(x, y); c.rotate(calm ? 0.2 : 0.2 + 0.25 * Math.sin(clock * 1.7 + b.y)); spark(9.6 * s, "#12303a"); spark(7.6 * s, "#d8f56a"); spark(3.6 * s, "#fbffe0"); c.restore(); }
  for (const l of game.lanterns) if (mode !== "home" || l.i < 1) drawLantern(l); // the title has the sky to itself
  for (const q of flashes) { const u = q.t / q.long; shine(q.rgb, X(q.x), Y(q.y), (q.from + (q.to - q.from) * u) * s, q.a * (1 - u)); }
  drawGuide(); drawFly();
  for (const q of rings) if (q.t > 0) { const u = q.t / q.long, e = 1 - (1 - u) ** 3; c.globalAlpha = 1 - u; c.strokeStyle = q.rgb; c.lineWidth = Math.max(0.5, q.line * (1 - u * 0.8)) * s; c.beginPath(); c.arc(X(q.x), Y(q.y), (q.from + (q.to - q.from) * e) * s, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  for (const d of dust) if (d.t > 0) shine(d.rgb, X(d.x), Y(d.y), d.r * s * 1.7, 1 - d.t / d.long);
  for (const w of words) {
    const k = calm ? 1 : w.t < 0.1 ? 0.6 + 6 * w.t : Math.max(1, 1.2 - (w.t - 0.1) * 2), g = Paper.print(w.text, Math.round((w.big ? 34 : 30) * s), w.big ? "#d8f56a" : "#fff1d2"), half = g.w / 2 * k;
    c.save(); c.globalAlpha = clamp((1.1 - w.t) / 0.3, 0, 1); c.translate(clamp(X(w.x), left + half, left + W * s - half), Y(w.y) + 10 * s * (1 - Math.exp(-w.t * 5))); c.scale(k, k); c.drawImage(g.p, -g.w / 2, -g.h / 2, g.w, g.h); c.restore();
  }
  c.restore();
  if (gone > 0) { c.fillStyle = `rgba(4,22,29,${0.3 * clamp(gone / 0.25, 0, 1)})`; c.fillRect(0, 0, wide, high); }
  if (mode === "fight") Arena.draw(); // the rival lands on top of the flight
  drawWipe();
}
function drawWipe() {
  if (!wipe) return; const p = now(game.fly), full = Math.hypot(wide, high), r = wipe.t < wipe.shut ? full * (1 - wipe.t / wipe.shut) : full * clamp((wipe.t - wipe.shut) / wipe.open, 0, 1);
  c.fillStyle = "#06202a"; c.beginPath(); c.rect(0, 0, wide, high); c.arc(X(p.x), clamp(Y(p.y), 0, high), r, 0, TAU, true); c.fill();
}
const inFight = () => mode === "fight" || (mode === "end" && !!ending);

const LIMITS = [0.3, 0.22, 0.15, 0.09, 0.04]; // how much light is left at each warning tick
let lastFrame = 0, count = 0, shopFrame = 0, times = [];
// A phone that cannot keep up gets a slightly coarser picture. It changes between flights, never during one.
let first = 0, settled = false; // first: the pace before the picture got coarser
function lighten() {
  if (times.length < 120 || settled) return; const middle = times.sort((a, b) => a - b)[times.length >> 1]; times = [];
  if (sharp <= 1) { settled = true; if (middle > first * 0.85) { sharp = 2; fit(); } } // coarser did not help: the phone itself holds the pace down
  else if (middle > 0.024) { first = first || middle; sharp = sharp > 1.4 ? 1.4 : 1; fit(); }
}
function advance(dt) {
  if (blocked >= 0 && mode === "play" && (blocked -= dt) <= 0) return startFight();
  if (wipe) { wipe.t += dt; if (wipe.what && wipe.t >= wipe.shut) { const w = wipe.what; wipe.what = null; w(); } else if (wipe.t >= wipe.shut + wipe.open) wipe = null; }
  clock += dt;
  if (inFight()) return Arena.advance(dt);
  since += dt; shake = Math.max(0, shake - dt * 3); tickAge += dt; hint = Math.max(0, hint - dt); deaf = Math.max(0, deaf - dt); pace = Math.min(1, pace + dt * 1.5);
  if (mode === "play" || mode === "home") for (spare += dt * pace; spare >= STEP; spare -= STEP) {
    game.step(); if (game.events.length) hearAll();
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
  const took = (time - lastFrame) / 1000 || 0, dt = clamp(took, 0, 0.05); lastFrame = time;
  if (isOpen("paused") || isOpen("ad")) return;
  if (mode === "play" && dt > 0 && times.length < 600) times.push(took);
  advance(dt); draw();
  if (isOpen("shop") && !calm && ++shopFrame % 2 === 0) drawHero();
}
Arena.link({
  c, flies: FLIES, buzz, get wide() { return wide; }, get high() { return high; },
  paid: () => !replay,
  ahead() { const l = game.lantern(game.at + 1) || game.here; return [X(l.x), clamp(Y(l.y), high * 0.2, high * 0.55)]; }, // the next lantern, where the rival comes down
  arrived() { Arena.open(bout); },
  price: (id) => (save.owned.includes(id) ? 0 : FLIES.find((f) => f.id === id)?.cost || 0), // a rival nobody has woken yet can be woken
});
Between.link({ flies: FLIES, buzz, changed: (climb) => fightChanged(climb), next: (events) => Arena.rise(events) });
Pages.link({
  flies: FLIES, save, book, keep, awake: () => showShop(),
  waiting: () => climbNow?.d.key,
  again(entry) {
    if (climbNow || mode !== "home") return false;
    Pages.show("flies"); $("shop").hidden = true; $("home").classList.add("gone"); mode = "wait"; wipeTo(() => startRun(entry), 0.16, 0.16); return true;
  },
});
Object.assign(Arena.hooks, { changed: fightChanged, pick: (climb) => Between.pick(climb), lost: fightLost, news: (climb, then) => Between.news(climb, then) });
fit(); addEventListener("resize", () => { fit(); Arena.resize(); draw(); if (mode === "home") tellHome(); if (isOpen("shop")) showShop($("shop-text").textContent); if (isOpen("paused")) showRest(); if (isOpen("end")) tellNext(); showClimb(); Between.resize(); });
if (location.hash === "#test") window.firefly = { newRun, book, goHome, get climb() { return Arena.climb || bout || climbNow; }, fights(o = {}) { leaveFights(); startRun(null, o); return bout; }, get game() { return game; }, get mode() { return mode; }, get run() { return run; }, save, tapped, advance, draw, quiet() { words = []; rings = []; flashes = []; dust = []; notedUntil = 0; camera = game.here.y; sky = game.climbed; } };
tellHome(); requestAnimationFrame(frame);
}
