{
const { Game, W, STEP } = Core;
const $ = (id) => document.getElementById(id);
const canvas = $("view"), c = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TAU = Math.PI * 2;

// ---- what is remembered on this phone
const KEY = "duskfly-v1";
const save = { best: 0, sparks: 0, owned: ["lime"], fly: "lime", sound: true, runs: 0 };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* starts fresh */ }
for (const k of ["best", "sparks", "runs"]) if (!Number.isFinite(save[k]) || save[k] < 0) save[k] = 0;
if (!Array.isArray(save.owned) || !save.owned.includes("lime")) save.owned = ["lime"];
if (!save.owned.includes(save.fly)) save.fly = "lime";
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* plays on without */ } };
const FLIES = [
  { id: "lime", name: "Lime", cost: 0, glow: "216,245,106" }, { id: "peach", name: "Peach", cost: 25, glow: "255,176,132" },
  { id: "ice", name: "Ice", cost: 60, glow: "150,235,255" }, { id: "rose", name: "Rose", cost: 120, glow: "255,130,160" },
  { id: "snow", name: "Snow", cost: 200, glow: "255,255,255" }, { id: "gold", name: "Gold", cost: 350, glow: "255,214,64" },
];
const glow = () => (FLIES.find((f) => f.id === save.fly) || FLIES[0]).glow;

// ---- sound: small plucked notes that climb with you
let audio = null;
const wake = () => { if (!save.sound) return; try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch { audio = null; } };
function note(hz, long = 0.35, loud = 0.16, type = "triangle", to = hz, wait = 0) {
  if (!save.sound || !audio) return;
  const t = audio.currentTime + wait, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(hz, t); if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, t + long);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + long + 0.02);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const pitch = (n) => 294 * 2 ** (SCALE[n % SCALE.length] / 12);
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* not every phone can */ } };

// ---- the screen
let wide = 0, high = 0, scale = 1, left = 0, tall = 0;
function fit() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  wide = innerWidth; high = innerHeight;
  canvas.width = Math.round(wide * dpr); canvas.height = Math.round(high * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  scale = Math.min(wide / W, high / 560); left = (wide - W * scale) / 2; tall = high / scale;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
// The sky changes as you climb: dusk, night, northern lights, dawn, and round again.
const SKIES = [["#134750", "#4f8b80", "#f5a582"], ["#072029", "#0e3d47", "#2a7a74"], ["#05222b", "#0b5650", "#63cf9b"], ["#24566f", "#d98a7c", "#ffd7a3"]].map((s) => s.map(hex));
const SPAN = 28;
const NIGHT = [0.15, 1, 0.9, 0.1];

const some = Core.rng(4);
const STARS = Array.from({ length: 90 }, () => ({ x: some(), y: some(), r: 0.5 + some() * 1.2, p: some() * TAU }));
const HILLS = [[0.10, 250, "#2f6c6a"], [0.18, 175, "#1c5054"], [0.30, 95, "#0c343b"]].map(([drift, height, colour], k) => ({
  drift, height, colour, trees: Array.from({ length: 46 }, (_, i) => ({ x: (i + some() * 0.8) / 46, h: 38 + some() * (46 + k * 26), w: 13 + some() * 9 + k * 4 })) }));

// The forest is painted once for each screen size: drawing every tree again and again is slow on older phones.
function plant() {
  const dpr = canvas.width / wide;
  for (const h of HILLS) {
    const p = document.createElement("canvas"), g = p.getContext("2d"), base = 160 * scale;
    h.tall = base + h.height * scale + 20; p.width = canvas.width; p.height = Math.ceil(h.tall * dpr); g.scale(dpr, dpr);
    g.fillStyle = h.colour; g.beginPath(); g.moveTo(0, h.tall);
    for (let x = 0; x <= wide + 12; x += 12) g.lineTo(x, base + Math.sin(x / wide * 5 + h.height) * 16 * scale);
    g.lineTo(wide + 12, h.tall); g.fill();
    for (const t of h.trees) {
      const x = t.x * wide, y = base + Math.sin(t.x * 5 + h.height) * 16 * scale + 6, H = t.h * scale, w = t.w * scale;
      g.beginPath(); for (let k = 0; k < 3; k++) { const top = y - H + k * H * 0.24, low = top + H * 0.5, q = w * (0.5 + k * 0.28); g.moveTo(x, top); g.lineTo(x + q, low); g.lineTo(x - q, low); } g.fill();
    }
    h.picture = p;
  }
}
addEventListener("resize", () => { fit(); plant(); }); fit(); plant();

// Soft round lights are painted once and then copied: cheap on slow phones.
const lights = new Map();
function light(rgb) {
  if (!lights.has(rgb)) {
    const s = document.createElement("canvas"); s.width = s.height = 128; const g = s.getContext("2d");
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, `rgba(${rgb},.95)`); r.addColorStop(0.18, `rgba(${rgb},.5)`); r.addColorStop(0.5, `rgba(${rgb},.13)`); r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r; g.fillRect(0, 0, 128, 128); lights.set(rgb, s);
  }
  return lights.get(rgb);
}
const shine = (rgb, x, y, r, a = 1) => { c.globalAlpha = Math.max(0, Math.min(1, a)); c.drawImage(light(rgb), x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };

// ---- the state of the program
let game = new Game(1), mode = "home", camera = 0, sky = 0, clock = 0, shake = 0, moon = 1, owed = 0, readyAt = 0;
let trail = [], dust = [], words = [];
const isOpen = (id) => !$(id).hidden;

function newRun() {
  game = new Game((Date.now() ^ (Math.random() * 1e9)) >>> 0); trail = []; dust = []; words = []; owed = 0; camera = 0;
  mode = "play"; $("home").hidden = true; $("end").hidden = true; $("score").hidden = false; $("score").textContent = "0"; $("sound").hidden = true;
}
function goHome() {
  game = new Game(1); trail = []; dust = []; words = []; camera = 0; mode = "home";
  $("home").hidden = false; $("end").hidden = true; $("score").hidden = true; $("sound").hidden = false; tellHome();
}
function tellHome() {
  $("best").textContent = save.best ? `Best: ${save.best}` : ""; $("sparks").textContent = save.sparks;
  $("sound").textContent = save.sound ? "Sound on" : "Sound off"; $("sound").setAttribute("aria-pressed", save.sound);
}
const WHY = { side: "You flew off into the dark", lost: "You missed the lantern", out: "The lantern went out" };
function ended() {
  mode = "end"; owed = game.sparks - (game.paid || 0); game.paid = game.sparks;
  const isBest = game.score > save.best;
  if (isBest) save.best = game.score;
  save.sparks += owed; keep();
  setTimeout(() => {
    if (mode !== "end") return;
    $("why").textContent = WHY[game.over]; $("final").textContent = game.score;
    $("end-best").textContent = isBest ? "Your new best!" : `Best: ${save.best}`;
    $("end-sparks").textContent = owed ? `You found ${owed} ${owed === 1 ? "spark" : "sparks"}` : "";
    $("revive").hidden = game.revived; $("double").hidden = !owed;
    $("sparks").textContent = save.sparks; $("score").hidden = true; $("end").hidden = false;
    readyAt = performance.now() + 350; // a last tap of the game must not press a button
  }, 650);
}
const press = (id, what) => $(id).addEventListener("click", () => { if (performance.now() < readyAt) return; wake(); what(); });

press("again", async () => { countRun(); $("end").hidden = true; mode = "wait"; await Ads.pause(); newRun(); });
press("to-home", () => { countRun(); goHome(); });
function countRun() { save.runs++; keep(); Ads.runEnded(); }
press("revive", async () => {
  if (!(await Ads.reward("a second chance"))) return;
  if (game.revive()) { trail = []; mode = "play"; $("end").hidden = true; $("score").hidden = false; }
});
press("double", async () => {
  if (!(await Ads.reward(`${owed} more ${owed === 1 ? "spark" : "sparks"}`))) return;
  save.sparks += owed; keep(); $("end-sparks").textContent = `You got ${owed * 2} sparks`; $("sparks").textContent = save.sparks; $("double").hidden = true; note(pitch(7));
});
press("sound", () => { save.sound = !save.sound; keep(); wake(); tellHome(); note(pitch(3)); });
press("open-shop", () => { $("shop").hidden = false; showShop(); });
press("close-shop", () => { $("shop").hidden = true; tellHome(); });
press("earn", async () => { if (await Ads.reward("15 sparks")) { save.sparks += 15; keep(); showShop(); note(pitch(7)); } });
press("resume", () => { $("paused").hidden = true; });
function showShop(said = "") {
  $("sparks").textContent = save.sparks; $("shop-text").textContent = said || `You have ${save.sparks} ${save.sparks === 1 ? "spark" : "sparks"}`;
  $("flies").replaceChildren(...FLIES.map((f) => {
    const b = document.createElement("button"), dot = document.createElement("i"), has = save.owned.includes(f.id);
    dot.style.cssText = `background:rgb(${f.glow});box-shadow:0 0 22px rgb(${f.glow})`;
    b.append(dot, f.name, document.createElement("br"), save.fly === f.id ? "Flying" : has ? "Yours" : `${f.cost} sparks`);
    b.setAttribute("aria-pressed", save.fly === f.id);
    b.onclick = () => {
      wake();
      if (!has && save.sparks < f.cost) return showShop(`${f.name} needs ${f.cost - save.sparks} more sparks`);
      if (!has) { save.sparks -= f.cost; save.owned.push(f.id); note(pitch(8)); }
      save.fly = f.id; keep(); showShop();
    };
    return b;
  }));
}

function tapped() {
  if (["shop", "end", "ad", "paused"].some(isOpen)) return;
  wake();
  if (mode === "home") newRun(); else if (mode === "play") game.tap();
}
canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); tapped(); });
addEventListener("keydown", (e) => { if (e.repeat || e.target.closest?.("button") || !["Space", "Enter", "ArrowUp"].includes(e.code)) return; e.preventDefault(); tapped(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && mode === "play" && !isOpen("ad")) $("paused").hidden = false; });

// ---- what happens in the game, as light and sound
function puff(x, y, rgb, n, force) {
  for (let i = 0; i < (calm ? n / 3 : n); i++) { const a = Math.random() * TAU, v = force * (0.3 + Math.random()); dust.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, long: 0.5 + Math.random() * 0.5, rgb, r: 3 + Math.random() * 5 }); }
}
function hear(e) {
  if (e.type === "go") note(520, 0.12, 0.05, "sine", 760);
  if (e.type === "spark") { note(1175, 0.25, 0.1, "sine"); note(1568, 0.3, 0.08, "sine", 1568, 0.06); puff(e.x, e.y, "216,245,106", 8, 70); $("sparks").textContent = save.sparks + game.sparks - (game.paid || 0); }
  if (e.type === "catch") {
    $("score").textContent = game.score; note(pitch(game.climbed)); if (e.isBullseye) note(pitch(game.climbed) * 1.5, 0.4, 0.1, "triangle", pitch(game.climbed) * 1.5, 0.05);
    buzz(e.isBullseye ? 18 : 8); puff(e.x, e.y, "255,170,96", e.isBullseye ? 22 : 10, e.isBullseye ? 150 : 90);
    const word = e.hops > 1 ? "Skipped one!" : e.isBullseye ? (e.streak > 1 ? `Bullseye x${e.streak}` : "Bullseye") : "";
    words.push({ x: e.x, y: e.y + 46, t: 0, text: word ? `${word}  +${e.points}` : `+${e.points}`, big: !!word });
  }
  if (e.type === "over") { note(330, 0.6, 0.14, "triangle", 98); buzz([30, 40, 30]); shake = calm ? 0 : 1; puff(game.fly.x, game.fly.y, glow(), 18, 120); ended(); }
}

// ---- drawing
const X = (x) => left + x * scale, Y = (y) => high * 0.70 - (y - camera) * scale;
function drawSky() {
  const at = sky / SPAN, i = Math.floor(at) % SKIES.length, j = (i + 1) % SKIES.length, t = Math.max(0, Math.min(1, ((at % 1) - 0.45) / 0.55));
  const g = c.createLinearGradient(0, 0, 0, high);
  SKIES[i].forEach((v, k) => g.addColorStop([0, 0.55, 1][k], mix(v, SKIES[j][k], t)));
  c.fillStyle = g; c.fillRect(0, 0, wide, high);
  const dark = NIGHT[i] + (NIGHT[j] - NIGHT[i]) * t;
  c.fillStyle = "#fff";
  for (const s of STARS) { c.globalAlpha = dark * (0.45 + 0.4 * Math.sin(clock * 1.3 + s.p)); c.beginPath(); c.arc(s.x * wide, ((s.y * high + camera * 0.05 * scale) % high), s.r, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
  const my = high * (0.24 + (1 - moon) * 0.5) + camera * 0.07 * scale, r = Math.min(wide * 0.36, high * 0.21) * moon;
  if (my < high + r * 2) {
    shine("255,226,184", wide * 0.5, my, r * 2.3, 0.55);
    c.fillStyle = "#ffe6c4"; c.beginPath(); c.arc(wide * 0.5, my, r, 0, TAU); c.fill();
    c.fillStyle = "#f3cfa6"; for (const [x, y, q] of [[-0.42, -0.3, 0.17], [0.38, 0.34, 0.22], [0.5, -0.38, 0.1], [-0.3, 0.5, 0.11]]) { c.beginPath(); c.arc(wide * 0.5 + x * r, my + y * r, q * r, 0, TAU); c.fill(); }
  }
  for (const h of HILLS) {
    const base = high - h.height * scale * 0.9 + camera * h.drift * scale;
    if (base < high + 160 * scale) c.drawImage(h.picture, 0, base - 160 * scale, wide, h.tall);
  }
}
function drawLantern(l) {
  const x = X(l.x), y = Y(l.y), s = scale, isHere = l.i === game.at && game.fly.mode === "orbit";
  if (y < -90 * s || y > high + 90 * s) return;
  const f = game.fly, share = isHere && Number.isFinite(l.burn) ? Math.max(0, Math.min(1, f.left / l.burn)) : 1;
  const flicker = share < 0.3 ? 0.65 + 0.35 * Math.sin(clock * 34) : 1;
  if (l.lit) shine("255,150,84", x, y, 108 * s, (0.75 + 0.06 * Math.sin(clock * 3 + l.i)) * flicker * (0.45 + 0.55 * share));
  if (l.i > game.at) { c.strokeStyle = "rgba(247,243,223,.34)"; c.lineWidth = 1.6 * s; c.setLineDash([3 * s, 7 * s]); c.lineCap = "round"; c.beginPath(); c.arc(x, y, l.reach * s, 0, TAU); c.stroke(); c.setLineDash([]); }
  c.strokeStyle = "rgba(6,32,42,.55)"; c.lineWidth = 1.5 * s; c.beginPath(); c.moveTo(x, y - 25 * s); c.lineTo(x, y - 40 * s); c.stroke();
  const body = c.createLinearGradient(x, y - 20 * s, x, y + 20 * s);
  if (l.lit) { body.addColorStop(0, "#ff7d52"); body.addColorStop(0.55, "#ffc06b"); body.addColorStop(1, "#ff8a55"); } else { body.addColorStop(0, "#3a7472"); body.addColorStop(1, "#245458"); }
  c.fillStyle = body; c.beginPath(); c.ellipse(x, y, 19 * s, 20 * s, 0, 0, TAU); c.fill();
  c.strokeStyle = l.lit ? "rgba(150,48,24,.38)" : "rgba(6,32,42,.4)"; c.lineWidth = 1.3 * s;
  for (const q of [6, 13]) { c.beginPath(); c.ellipse(x, y, q * s, 20 * s, 0, 0, TAU); c.stroke(); }
  c.fillStyle = l.lit ? "#7a2c1b" : "#0b2f36"; c.beginPath(); c.roundRect(x - 9 * s, y - 25 * s, 18 * s, 7 * s, 2 * s); c.roundRect(x - 8 * s, y + 18 * s, 16 * s, 6 * s, 2 * s); c.fill();
  c.strokeStyle = l.lit ? "#ff7d52" : "#0b2f36"; c.lineWidth = 2 * s; const sway = Math.sin(clock * 2 + l.i) * 3 * s; c.beginPath(); c.moveTo(x, y + 24 * s); c.quadraticCurveTo(x, y + 30 * s, x + sway, y + 36 * s); c.stroke();
  if (isHere && Number.isFinite(l.burn)) { c.strokeStyle = share < 0.3 ? "#ff7d52" : "#ffe6c4"; c.lineWidth = 4 * s; c.beginPath(); c.arc(x, y, 28 * s, -Math.PI / 2, -Math.PI / 2 + TAU * share); c.stroke(); }
}
function drawFly() {
  const f = game.fly, s = scale, rgb = glow();
  trail.forEach((p, i) => shine(rgb, X(p.x), Y(p.y), (4 + 11 * i / trail.length) * s, 0.5 * i / trail.length));
  if (game.over && mode === "end") return;
  const x = X(f.x), y = Y(f.y), a = game.aim(), dir = f.mode === "air" ? Math.atan2(-f.vy, f.vx) : Math.atan2(-a.y, a.x);
  shine(rgb, x, y, (40 + 4 * Math.sin(clock * 9)) * s, 0.95);
  c.save(); c.translate(x, y); c.rotate(dir);
  c.fillStyle = "rgba(255,255,255,.75)"; const flap = 0.55 + 0.45 * Math.sin(clock * 55);
  for (const q of [-1, 1]) { c.beginPath(); c.ellipse(-1 * s, q * 6 * s, 4.2 * s, 7.5 * s * flap + 1, q * 0.5, 0, TAU); c.fill(); }
  c.fillStyle = `rgb(${rgb})`; c.beginPath(); c.ellipse(-4.5 * s, 0, 6 * s, 4.6 * s, 0, 0, TAU); c.fill();
  c.fillStyle = "#12303a"; c.beginPath(); c.ellipse(3.5 * s, 0, 4.6 * s, 3.8 * s, 0, 0, TAU); c.fill();
  c.fillStyle = "#fff"; c.beginPath(); c.arc(5.4 * s, -1.9 * s, 1.25 * s, 0, TAU); c.arc(5.4 * s, 1.9 * s, 1.25 * s, 0, TAU); c.fill();
  c.restore();
}
// New players see where a tap would take them, on the first lanterns.
function drawGuide() {
  if (mode !== "play" || game.fly.mode !== "orbit" || game.at > 2 || save.runs > 2) return;
  const a = game.aim(), f = game.fly, isGood = game.wouldCatch(), s = scale;
  c.fillStyle = isGood ? "#d8f56a" : "rgba(247,243,223,.45)";
  for (let k = 1; k < 13; k++) { c.beginPath(); c.arc(X(f.x + a.x * k * 15), Y(f.y + a.y * k * 15), (isGood ? 3.2 : 2) * s, 0, TAU); c.fill(); }
  if (game.at === 0) { c.font = `700 ${19 * s}px Grandstander, sans-serif`; c.textAlign = "center"; c.fillStyle = "#f7f3df"; c.fillText("Tap when the line turns green", wide / 2, Y(-92)); }
}
function draw() {
  drawSky();
  c.save(); if (shake > 0) c.translate(Math.sin(clock * 90) * 7 * shake, Math.cos(clock * 77) * 5 * shake);
  if (mode !== "home") for (const b of game.bits) if (!b.taken) { shine("216,245,106", X(b.x), Y(b.y), 20 * scale, 0.9); c.fillStyle = "#f7ffd0"; c.beginPath(); c.arc(X(b.x), Y(b.y), 4.2 * scale, 0, TAU); c.fill(); }
  for (const l of game.lanterns) if (mode !== "home" || l.i < 1) drawLantern(l); // the title has the sky to itself
  drawGuide(); drawFly();
  for (const d of dust) shine(d.rgb, X(d.x), Y(d.y), d.r * scale * 1.6, 1 - d.t / d.long);
  c.textAlign = "center";
  for (const w of words) { c.globalAlpha = Math.max(0, 1 - w.t / 1.1); c.font = `900 ${(w.big ? 23 : 19) * scale}px Grandstander, sans-serif`; c.fillStyle = w.big ? "#d8f56a" : "#f7f3df"; c.fillText(w.text, Math.max(105 * scale + left, Math.min(X(255), X(w.x))), Y(w.y + w.t * 34)); }
  c.globalAlpha = 1; c.restore();
  if (left > 1) { c.fillStyle = "#07212a"; c.fillRect(0, 0, left, high); c.fillRect(wide - left, 0, left + 1, high); } // wide screens: the edges of the way up
}

let before = 0, spare = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - before) / 1000 || 0); before = now;
  if (isOpen("paused") || isOpen("ad")) return;
  clock += dt; shake = Math.max(0, shake - dt * 3);
  if (mode === "play" || mode === "home") for (spare += dt; spare >= STEP; spare -= STEP) {
    game.step(); for (const e of game.events.splice(0)) hear(e);
    if (game.over) { spare = 0; break; }
  }
  if (!game.over) { trail.push({ x: game.fly.x, y: game.fly.y }); if (trail.length > 22) trail.shift(); }
  const goal = game.fly.mode === "air" ? Math.max(game.here.y, Math.min(game.fly.y - 20, game.here.y + 120)) : game.here.y;
  moon += ((mode === "home" ? 1 : 0.72) - moon) * Math.min(1, dt * 4);
  camera += (goal - camera) * Math.min(1, dt * 5); sky += (game.climbed - sky) * Math.min(1, dt * 1.5);
  for (const d of dust) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= 0.96; d.vy = d.vy * 0.96 + 30 * dt; } dust = dust.filter((d) => d.t < d.long);
  for (const w of words) w.t += dt; words = words.filter((w) => w.t < 1.1);
  draw();
}
if (location.hash === "#test") window.firefly = { get game() { return game; }, get mode() { return mode; }, save, tapped };
tellHome(); requestAnimationFrame(frame);
}
