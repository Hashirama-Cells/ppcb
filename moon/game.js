// The fight on the screen: moons, rubble, light, touch, and what is saved on the phone. The rules are in core.js.
{
const { Fight, TRICKS, rival, facing, turn, clamp, W, H, R, CORE, SIDE, STEP } = Core, TAU = Math.PI * 2, KEY = "knucklemoon-v1";
const $ = (id) => document.getElementById(id), canvas = $("view"), c = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const INK = "#0c0914", BONE = "#f4e9d8";
const LOOKS = { // rock, its light side, its shadow, the core, the core's glow
  you: { rock: "#d8b98d", light: "#f7e3bd", dark: "#94714d", core: "#ff8a2b", glow: "255,138,43", hot: "#ffe08a" },
  foes: [
    { rock: "#8f9bb3", light: "#c3cee2", dark: "#596580", core: "#5fd0ff", glow: "95,208,255", hot: "#d9f5ff" },
    { rock: "#7f9a78", light: "#b4cfa9", dark: "#4b6348", core: "#b6f03c", glow: "182,240,60", hot: "#f0ffc0" },
    { rock: "#9a74b8", light: "#cda8e8", dark: "#5e4080", core: "#ff4fb4", glow: "255,79,180", hot: "#ffc6e6" },
    { rock: "#6f7c86", light: "#a8b7c2", dark: "#3f4a54", core: "#ffd23b", glow: "255,210,59", hot: "#fff3b5" },
    { rock: "#5b4a5e", light: "#907795", dark: "#322636", core: "#ff3b3b", glow: "255,59,59", hot: "#ffb3a6" },
  ],
};
const save = { level: 0, tricks: {}, combo: 0, fights: 0, sound: true };
try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; for (const k of ["level", "combo", "fights"]) if (Number.isInteger(s[k]) && s[k] >= 0) save[k] = Math.min(s[k], 9999); if (s.sound === false) save.sound = false; for (const [k] of TRICKS) if (s.tricks && s.tricks[k] === true) save.tricks[k] = true; } catch { /* a new player, or a phone that saves nothing */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* the game works without it */ } };
const buzz = (x) => { try { if (save.sound) navigator.vibrate?.(x); } catch { /* not on this phone */ } };

let fight, wide = 1, high = 1, scale = 1, left = 0, top = 0, rubble, stage, shapes = {};
let bits = [], words = [], rings = [], freeze = 0, slow = 1, slowFor = 0, shake = 0, flash = 0, clock = 0, burst = null, mood = {}, lastBlow = null, chain = 0, found = [], shown = null, press = null, trail = [], punch = {}, taught = false;

// ---- the stage: sky and wall are painted once; dust, scars and splinters stay on it until the next fight
function layer(w, h) { const x = document.createElement("canvas"); x.width = Math.max(1, Math.round(w)); x.height = Math.max(1, Math.round(h)); return x; }
function fit() {
  if (!innerWidth || !innerHeight) return;
  const dpr = Math.min(2, devicePixelRatio || 1); wide = innerWidth; high = innerHeight; canvas.width = Math.round(wide * dpr); canvas.height = Math.round(high * dpr);
  const flat = wide - high * 0.6 > 350, bars = flat ? 28 : 86; scale = Math.min((wide - 12) / W, (high - bars) / H); left = (wide - W * scale) / 2; top = (flat ? 14 : 56) + Math.max(0, (high - bars - H * scale) * 0.35); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const old = rubble; rubble = layer(W * scale * dpr, H * scale * dpr); if (old) rubble.getContext("2d").drawImage(old, 0, 0, rubble.width, rubble.height);
  rubble.k = scale * dpr; stage = layer(wide * dpr, high * dpr); paintStage(stage.getContext("2d"), dpr);
}
function paintStage(g, dpr) {
  const r = Core.rng(11); g.scale(dpr, dpr); g.fillStyle = INK; g.fillRect(0, 0, wide, high);
  for (const [x, y, s, rgb] of [[0.2, 0.25, 0.7, "88,40,120"], [0.85, 0.6, 0.8, "30,60,120"], [0.4, 0.95, 0.6, "120,40,60"]]) { const q = g.createRadialGradient(x * wide, y * high, 0, x * wide, y * high, s * high * 0.6); q.addColorStop(0, `rgba(${rgb},.34)`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(0, 0, wide, high); }
  for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(255,245,230,${0.15 + r() * 0.6})`; const s = r() < 0.1 ? 1.6 : 0.8; g.beginPath(); g.arc(r() * wide, r() * high, s, 0, TAU); g.fill(); }
  // The ring of rock around the arena.
  g.save(); g.translate(left, top); g.scale(scale, scale);
  const edge = (out, rough) => { g.beginPath(); const n = 64; for (let i = 0; i < n; i++) { const u = i / n * 4, k = u % 1, s = Math.floor(u), x = [k * W, W, W - k * W, 0][s], y = [0, k * H, H, H - k * H][s], j = out + r() * rough, px = x + (s === 1 ? j : s === 3 ? -j : 0), py = y + (s === 0 ? -j : s === 2 ? j : 0); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); };
  edge(5, 9); g.fillStyle = "#2b2238"; g.fill(); g.lineWidth = 3; g.strokeStyle = "#07050c"; g.stroke(); edge(1, 4); g.fillStyle = "#41345a"; g.fill();
  g.fillStyle = "#130e20"; g.fillRect(0, 0, W, H); const q = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, H * 0.6); q.addColorStop(0, "rgba(74,52,110,.42)"); q.addColorStop(1, "rgba(8,5,16,.1)"); g.fillStyle = q; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,240,220,.07)"; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H / 2, 74, 0, TAU); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke(); g.restore();
}
function stamp(what) { const g = rubble.getContext("2d"); g.setTransform(rubble.k, 0, 0, rubble.k, 0, 0); what(g); }

// Each slab gets its own broken outline, so no two look alike.
function shapesFor(seed) {
  const r = Core.rng(seed); return Array.from({ length: 6 }, () => {
    const out = [], inn = [], cracks = [], half = SIDE / 2 - 0.035;
    for (let k = 0; k <= 6; k++) { out.push([-half + k / 6 * 2 * half, (r() - 0.5) * 3.4]); if (k % 2 === 0) inn.push([half - k / 6 * 2 * half, (r() - 0.5) * 2]); }
    for (let k = 0; k < 4; k++) { const a = (r() - 0.5) * half * 1.7; cracks.push([a, a + (r() - 0.5) * 0.32, a + (r() - 0.5) * 0.4]); } return { out, inn, cracks };
  });
}
const outer = (n) => R - 5 + Math.min(7, n) * 1.2;
function slabPath(g, s, n, inner = CORE + 1.5) { const o = outer(n); g.beginPath(); for (const [a, j] of s.out) g.lineTo(Math.cos(a) * (o + j), Math.sin(a) * (o + j)); for (const [a, j] of s.inn) g.lineTo(Math.cos(a) * (inner + j), Math.sin(a) * (inner + j)); g.closePath(); }

// ---- flying pieces
function splinter(x, y, angle, spread, n, force, look, big = 1) {
  if (calm) n = Math.ceil(n / 2);
  for (let i = 0; i < n && bits.length < 130; i++) {
    const a = angle + (Math.random() - 0.5) * 2 * spread, v = force * (0.25 + Math.random()), s = (1.5 + Math.random() ** 2 * 7) * big, p = [];
    for (let k = 0; k < 5; k++) { const q = k / 5 * TAU + Math.random() * 0.7, l = s * (0.6 + Math.random() * 0.6); p.push(Math.cos(q) * l, Math.sin(q) * l); }
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: Math.random() * TAU, spin: (Math.random() - 0.5) * 18, p, s, t: 0, long: 0.45 + Math.random() * 0.6, color: Math.random() < 0.3 ? look.light : Math.random() < 0.4 ? look.dark : look.rock });
  }
}
function sparks(x, y, angle, spread, n, force, rgb) { for (let i = 0; i < (calm ? n / 2 : n) && bits.length < 150; i++) { const a = angle + (Math.random() - 0.5) * 2 * spread, v = force * (0.4 + Math.random()); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, long: 0.16 + Math.random() * 0.3, rgb }); } }
function word(text, x, y, color, size, long = 0.9) { words = words.filter((w) => Math.abs(w.y - y) > 20 || w.t > 0.35); words.push({ text, x, y: clamp(y, 40, H - 30), color, size, t: 0, long }); }
const lookOf = (who) => (who === "you" ? LOOKS.you : LOOKS.foes[Math.min(fight.level, 4)]);
function hitStop(s, amount) { freeze = Math.max(freeze, s); shake = Math.max(shake, calm ? amount * 0.2 : amount); }
const feel = (who, what, long) => { mood[who] = { what, until: clock + long }; };

const HAPPENS = {
  hold() {}, drop() { Sound.pull(-1); },
  tick(e) { Sound.tick(e.n); },
  turn(e) { chain = 0; trail = []; if (e.who === "foe") { Sound.warn(); feel("foe", "mean", 1.2); } },
  launch(e) { Sound.pull(-1); Sound.launch(e.full); sparks(e.x, e.y, e.angle + Math.PI, 0.5, e.full ? 16 : 8, 260, lookOf(e.who).glow); if (e.full) shake = Math.max(shake, calm ? 0 : 3); buzz(e.full ? 18 : 8); },
  block() { Sound.turn(); buzz(8); }, brace() { rings.push({ x: fight.a.x, y: fight.a.y, r: R, t: 0, long: 0.22, rgb: "255,240,210", grow: 12 }); }, empty() { Sound.empty(); punch.charge = clock; },
  wall(e) { const f = clamp(e.v / 700, 0, 1); Sound.wall(f); hitStop(0, 1.5 + 5 * f); splinter(e.x, e.y, e.side + Math.PI, 1, Math.round(2 + 5 * f), 130, { rock: "#41345a", light: "#6b5790", dark: "#2b2238" }, 0.7); scar(e.x, e.y, 5 + 13 * f); },
  bump(e) { if (e.v > 60) Sound.wall(0.1); },
  clash(e) {
    lastBlow = e; const gap = Math.abs(e.A - e.B), force = clamp(gap / 6 + (e.full ? 0.2 : 0), 0.1, 1), mine = e.by === "you" ? e.A : e.B, its = e.by === "you" ? e.B : e.A;
    hitStop(0.05 + 0.08 * force, 4 + 9 * force); buzz(Math.round(15 + 45 * force)); rings.push({ x: e.x, y: e.y, r: 8, t: 0, long: 0.26, rgb: "255,245,225", grow: 60 + 60 * force });
    sparks(e.x, e.y, e.angle + Math.PI / 2, 0.5, 8 + 12 * force, 420, "255,240,200"); sparks(e.x, e.y, e.angle - Math.PI / 2, 0.5, 8 + 12 * force, 420, "255,240,200");
    shown = { mine, its, x: e.x, y: e.y, t: 0 }; if (e.parried) Sound.parry(); if (mine > its) feel("you", "glee", 0.9); if (its > mine) feel("foe", "glee", 1.1);
  },
  crack(e) { const l = lookOf(e.who); Sound.crack(clamp(e.by / 4, 0, 1)); splinter(e.x, e.y, e.angle, 1.1, 4 + 3 * e.by, 170 + 40 * e.by, l, 0.8); if (e.why !== "wear") feel(e.who, "hurt", 0.6); },
  break(e) { const l = lookOf(e.who); if (e.why === "spill") Sound.spill(); else Sound.smash(clamp(e.was / 5, 0.2, 1)); splinter(e.x, e.y, e.angle, 1.3, 14 + 3 * e.was, 300, l, 1.15); hitStop(0.09, 9); feel(e.who, "hurt", 0.9); scar(e.x, e.y, 12, l.dark); buzz([25, 20, 35]); },
  crush(e) { hitStop(0.08, 13); rings.push({ x: e.x, y: e.y, r: 10, t: 0, long: 0.3, rgb: "255,220,160", grow: 80 }); scar(e.x, e.y, 30); },
  heart(e) { const l = lookOf(e.who); Sound.heart(); hitStop(calm ? 0.1 : 0.2, 15); flash = calm ? 0 : 0.3; sparks(e.x, e.y, e.angle, 1, 34, 460, l.glow); feel(e.who, "agony", 1.6); buzz([60, 30, 90]); if (e.left > 0) word("CORE HIT", W / 2, e.y < H / 2 ? e.y + 135 : e.y - 150, l.hot, 30, 1.1); },
  patch(e) { Sound.patch(); rings.push({ x: e.x, y: e.y, r: 6, t: 0, long: 0.3, rgb: lookOf(e.who).glow, grow: 34 }); if (e.who === "foe") word(e.stolen ? "It took your crust" : "It patched itself", e.x, e.y - 40, "#cfc3dc", 17, 1.1); },
  trick(e) {
    const t = TRICKS.find(([k]) => k === e.name), isNew = !save.tricks[e.name]; chain++; Sound.trick(chain - 1);
    if (isNew) { save.tricks[e.name] = true; found.push(e.name); keep(); Sound.fresh(); }
    const y = (fight.b.y < H / 2 ? H * 0.6 : H * 0.2) + 34 * ((chain - 1) % 4); word(t[1].toUpperCase() + (isNew ? "! NEW" : "!"), W / 2, y, isNew ? "#ffd23b" : BONE, isNew ? 33 : 27, isNew ? 1.6 : 1);
    if (chain >= 2) { words = words.filter((w) => !w.text.startsWith("COMBO")); word(`COMBO x${chain}`, W / 2, (fight.b.y < H / 2 ? H * 0.6 : H * 0.2) - 42, LOOKS.you.core, 24 + 4 * chain, 1.3); if (chain > save.combo) { save.combo = chain; keep(); } }
  },
  over(e) { const m = e.winner === "you" ? fight.b : fight.a; slow = calm ? 0.5 : 0.12; slowFor = 0.75; burst = { m, t: 0, done: false }; feel(e.winner, "glee", 9); save.fights++; if (e.winner === "you") save.level = fight.level + 1; keep(); },
};
function scar(x, y, r, color = "#07050c") { stamp((g) => { g.globalAlpha = 0.5; g.strokeStyle = color; g.lineWidth = 1.8; for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6); g.lineTo(x + Math.cos(a + 0.5) * r, y + Math.sin(a + 0.4) * r); g.stroke(); } g.globalAlpha = 1; }); }

// The last heart is gone: silence, then everything flies apart.
function explode(m) {
  const l = lookOf(m.who); burst.done = true; Sound.burst(); shake = calm ? 4 : 26; flash = calm ? 0.15 : 0.7; buzz([120, 40, 160]);
  m.slabs.forEach((s, i) => splinter(m.x + Math.cos(m.rot + i * SIDE) * 34, m.y + Math.sin(m.rot + i * SIDE) * 34, m.rot + i * SIDE, 0.7, s.n ? 12 : 4, 420, l, 1.7));
  sparks(m.x, m.y, 0, Math.PI, 50, 560, l.glow); for (const grow of [90, 170, 260]) rings.push({ x: m.x, y: m.y, r: 12, t: 0, long: 0.35 + grow / 500, rgb: l.glow, grow });
  scar(m.x, m.y, 70); scar(m.x, m.y, 46, l.core); setTimeout(() => (m.who === "foe" ? Sound.win() : Sound.lose()), 500);
}

// ---- from fight to fight
function start(level) {
  fight = new Fight({ level, seed: (Math.random() * 1e9) | 0 }); shapes = { you: shapesFor(3), foe: shapesFor(level + 20) }; bits = []; words = []; rings = []; burst = null; mood = {}; found = []; shown = null; press = null; trail = []; slow = 1; slowFor = 0; freeze = 0; flash = 0; lastBlow = null; chain = 0;
  if (rubble) stamp((g) => g.clearRect(0, 0, W, H)); $("end").hidden = true; word(fight.foe.name, W / 2, H / 2, lookOf("foe").hot, 38, 1.3); fight.take();
}
function finish() {
  const won = fight.over === "you", b = lastBlow, mine = b && (b.by === "you" ? b.A : b.B), its = b && (b.by === "you" ? b.B : b.A), best = save.combo > 1 ? ` Best combo: x${save.combo}.` : "";
  $("headline").textContent = won ? `${fight.foe.name} is rubble` : `${fight.foe.name} broke you`;
  $("why").textContent = won ? `You needed ${Math.ceil(fight.launches / 2)} ${fight.launches > 2 ? "launches" : "launch"}.${best}` : b && !mine ? (b.by === "foe" ? "It hit your bare core. Turn a slab in the way." : "You hit it with a gap, so your core took it.") : "Your core was bare.";
  $("tricks").replaceChildren(...TRICKS.map(([k, name, hint]) => { const li = document.createElement("li"); li.textContent = save.tricks[k] ? name : `? ${hint}`; li.className = save.tricks[k] ? (found.includes(k) ? "new" : "") : "no"; return li; }));
  $("go").textContent = won ? `Next: ${rival(fight.level + 1).name}` : "Again"; readyAt = performance.now() + 350; $("end").hidden = false;
}
let readyAt = 0;
$("go").onclick = () => { if (performance.now() < readyAt) return; readyAt = performance.now() + 400; Sound.button(); start(save.level); };
const soundShown = () => $("sound").setAttribute("aria-pressed", save.sound); $("sound").onclick = () => { save.sound = !save.sound; Sound.set(save.sound); soundShown(); keep(); };

// ---- touch: pull back anywhere and let go; on the rival's turn, tap
// A second thumb may block, and a pull may start a little before your turn.
canvas.addEventListener("pointerdown", (e) => { if (!$("end").hidden) return; const theirs = fight.turn === fight.b, tapped = theirs && fight.tap(e.clientX < wide / 2 ? -1 : 1); if (press) return; press = { id: e.pointerId, x: e.clientX, y: e.clientY, early: theirs && !tapped && fight.phase !== "warn" }; try { canvas.setPointerCapture(e.pointerId); } catch { /* not needed everywhere */ } });
canvas.addEventListener("pointermove", (e) => {
  if (!press || e.pointerId !== press.id) return; press.nx = e.clientX; press.ny = e.clientY; if (fight.phase !== "aim") { if (!press.early) { press.x = e.clientX; press.y = e.clientY; } return; } pulled();
});
function pulled() { const dx = press.nx - press.x, dy = press.ny - press.y, d = Math.hypot(dx, dy); if (d < 16) return fight.drop(); fight.hold(Math.atan2(-dy, -dx), (d - 16) / 105); Sound.pull(fight.held ? fight.held.power : -1); }
const lift = (e) => { if (!press || e.pointerId !== press.id) return; press = null; if (e.type === "pointercancel") fight.drop(); else if (fight.release()) taught = true; Sound.pull(-1); };
canvas.addEventListener("pointerup", lift); canvas.addEventListener("pointercancel", lift);
addEventListener("keydown", (e) => { if (e.code !== "Space" || e.repeat || !$("end").hidden) return; if (document.activeElement === $("sound")) return; e.preventDefault(); if (fight.phase === "aim") { if (fight.held) fight.release(); else fight.hold(Math.atan2(fight.b.y - fight.a.y, fight.b.x - fight.a.x), 0.7); } else fight.tap(); });
addEventListener("keydown", (e) => { if ((e.code === "ArrowLeft" || e.code === "ArrowRight") && $("end").hidden && fight.phase !== "aim") fight.tap(e.code === "ArrowLeft" ? -1 : 1); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { press = null; fight.drop(); Sound.pull(-1); } });

// ---- time
let left_over = 0;
function advance(dt) {
  clock += dt; shake *= Math.exp(-dt * 9); flash = Math.max(0, flash - dt * 2.4);
  if (freeze > 0) freeze -= dt;
  else {
    let k = 1; if (slowFor > 0) { slowFor -= dt; k = slow; }
    left_over += dt * k; while (left_over >= STEP) { left_over -= STEP; fight.step(); for (const e of fight.take()) HAPPENS[e.type]?.(e); if (freeze > 0) { left_over = 0; break; } }
    const h = dt * k;
    for (const p of bits) { p.t += h; const q = Math.exp(-(p.p ? 3.2 : 4.5) * h); p.vx *= q; p.vy *= q; p.x += p.vx * h; p.y += p.vy * h; if (p.p) { p.rot += p.spin * h; if (p.x < 3 || p.x > W - 3) { p.vx = -p.vx * 0.6; p.x = clamp(p.x, 3, W - 3); } if (p.y < 3 || p.y > H - 3) { p.vy = -p.vy * 0.6; p.y = clamp(p.y, 3, H - 3); } } }
    // What has come to rest stays where it fell.
    const done = bits.filter((p) => p.p && p.t >= p.long); if (done.length) stamp((g) => { g.globalAlpha = 0.5; for (const p of done) if (p.s > 2.2) shard(g, p, 0.8); g.globalAlpha = 1; });
    bits = bits.filter((p) => p.t < p.long);
  }
  for (const r of rings) r.t += dt; rings = rings.filter((r) => r.t < r.long); for (const w of words) w.t += dt; words = words.filter((w) => w.t < w.long); if (shown) { shown.t += dt; if (shown.t > 0.75) shown = null; }
  if (fight.phase === "fly") { const m = fight.turn; trail.push([m.x, m.y]); if (trail.length > 14) trail.shift(); }
  if (burst) { burst.t += dt; if (!burst.done && burst.t > 0.62) explode(burst.m); if (burst.t > 1.75 && $("end").hidden) finish(); }
}

// ---- drawing
const letters = (size) => { c.font = `400 ${size}px "Titan One","Arial Black",Impact,sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; };
function print(text, x, y, size, color, line = size * 0.24) { letters(size); c.lineJoin = "round"; c.lineWidth = line; c.strokeStyle = INK; c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y); }
function shard(g, p, k = 1) { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.beginPath(); for (let i = 0; i < p.p.length; i += 2) g.lineTo(p.p[i] * k, p.p[i + 1] * k); g.closePath(); g.fillStyle = p.color; g.fill(); if (p.s > 3) { g.lineWidth = 1.4; g.strokeStyle = INK; g.stroke(); } g.restore(); }
function glow(x, y, r, rgb, a) { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = q; c.fillRect(x - r, y - r, r * 2, r * 2); }

function face(m, look, state, lookAt) {
  const a = Math.atan2(lookAt.y - m.y, lookAt.x - m.x), ex = Math.cos(a) * 3.2, ey = Math.sin(a) * 3.2, wide_ = state === "agony" || state === "scared", shut = state === "hurt", mean = state === "mean" || state === "glee";
  c.lineCap = "round"; c.lineJoin = "round";
  for (const s of [-1, 1]) {
    const x = s * 8.6 + ex * 0.6, y = -3 + ey * 0.6;
    if (shut) { c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(x - s * 4.5, y - 4); c.lineTo(x + s * 1, y); c.lineTo(x - s * 4.5, y + 4); c.stroke(); continue; }
    c.fillStyle = "#fffaf0"; c.beginPath(); c.ellipse(x, y, wide_ ? 6.8 : 6, wide_ ? 7.6 : 5.6, 0, 0, TAU); c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(x + ex * 0.75, y + ey * 0.75, wide_ ? 1.8 : 2.8, 0, TAU); c.fill();
    c.lineWidth = 3.6; c.beginPath(); const lift = wide_ ? -4 : mean ? 3.2 : 2; c.moveTo(x - s * 6.4, y - 5.5 + lift); c.lineTo(x + s * 6.2, y - 8.5 - (wide_ ? -3 : 0)); c.stroke();
  }
  const mx = ex * 0.6, my = 10 + ey * 0.4; c.lineWidth = 2.4; c.strokeStyle = INK; c.beginPath();
  if (state === "glee") { c.moveTo(mx - 9.5, my - 3); c.quadraticCurveTo(mx, my + 1, mx + 9.5, my - 3); c.quadraticCurveTo(mx + 5, my + 8, mx, my + 8); c.quadraticCurveTo(mx - 5, my + 8, mx - 9.5, my - 3); c.fillStyle = "#fffaf0"; c.fill(); c.stroke(); c.beginPath(); for (const q of [-4.5, 0, 4.5]) { c.moveTo(mx + q, my); c.lineTo(mx + q, my + 6); } c.lineWidth = 1.4; c.stroke(); }
  else if (wide_) { c.ellipse(mx, my + 1, 4.5, 5.5, 0, 0, TAU); c.fillStyle = INK; c.fill(); }
  else { c.moveTo(mx - 6.5, my + 1.5); c.lineTo(mx - 2.2, my - 0.5); c.lineTo(mx + 2.2, my + 1.5); c.lineTo(mx + 6.5, my - 0.5); c.stroke(); }
}
function drawMoon(m, focus) {
  const look = lookOf(m.who), open = m.slabs.filter((s) => !s.n).length, held = m.who === "you" && fight.held, strain = held ? held.power : 0, state = mood[m.who] && mood[m.who].until > clock ? mood[m.who].what : open >= 4 || m.hearts === 1 && open >= 2 ? "scared" : held ? "mean" : "calm";
  const j = calm ? 0 : strain * 1.3 + (burst && burst.m === m ? 3.5 : 0), px = m.x + (Math.random() - 0.5) * j * 2 - (held ? Math.cos(held.angle) * strain * 9 : 0), py = m.y + (Math.random() - 0.5) * j * 2 - (held ? Math.sin(held.angle) * strain * 9 : 0);
  glow(px, py, 74 + open * 7, look.glow, 0.16 + open * 0.05 + strain * 0.14);
  c.save(); c.translate(px, py);
  // The core: its light shows wherever the crust is gone.
  const beat = 1 + (calm ? 0 : 0.03 * Math.sin(clock * (m.hearts === 1 ? 11 : 5))), q = c.createRadialGradient(-6, -8, 2, 0, 0, CORE + 3); q.addColorStop(0, look.hot); q.addColorStop(0.6, look.core); q.addColorStop(1, look.core); c.fillStyle = q; c.beginPath(); c.arc(0, 0, (CORE + 1.5) * beat, 0, TAU); c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
  if (m.hearts === 1 && fight.foe.hearts + (m.who === "you" ? 2 : 0) > 1) { c.strokeStyle = INK; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-3, -27); c.lineTo(3, -19); c.lineTo(-2, -14); c.moveTo(25, 9); c.lineTo(17, 8); c.lineTo(13, 13); c.stroke(); }
  m.slabs.forEach((s, i) => {
    if (!s.n) return; const a = m.rot + i * SIDE, own = s.from ? lookOf(s.from) : look, lit = focus === i, shape = shapes[m.who][i], o = outer(s.n);
    c.save(); c.rotate(a); if (lit) c.translate(5, 0); slabPath(c, shape, s.n); c.fillStyle = own.rock; c.fill(); c.save(); c.clip();
    // Light from the upper left, whichever way the moon has turned.
    const day = Math.cos(a + 2.3); c.fillStyle = day > 0 ? own.light : own.dark; c.globalAlpha = 0.25 + 0.55 * Math.abs(day); c.beginPath(); c.arc(0, 0, o + 4, -0.6, 0.6); c.arc(0, 0, o - 8, 0.6, -0.6, true); c.fill(); c.globalAlpha = 0.55; c.fillStyle = own.dark; c.beginPath(); c.arc(0, 0, CORE + 5.5, -0.6, 0.6); c.arc(0, 0, CORE - 2, 0.6, -0.6, true); c.fill(); c.globalAlpha = 1;
    const worn = Math.min(4, Math.ceil((1 - s.n / s.max) * 4)); if (worn) { for (const pass of [0, 1]) { c.strokeStyle = pass ? look.hot : INK; c.lineWidth = pass ? 1.1 : 3.2; c.beginPath(); for (const [p, q2, r] of shape.cracks.slice(0, worn)) { c.moveTo(Math.cos(p) * (CORE), Math.sin(p) * CORE); c.lineTo(Math.cos(q2) * (CORE + 9), Math.sin(q2) * (CORE + 9)); c.lineTo(Math.cos(r) * (o + 3), Math.sin(r) * (o + 3)); } c.stroke(); } }
    c.restore(); slabPath(c, shape, s.n); c.lineJoin = "round"; c.lineWidth = lit ? 4 : 3; c.strokeStyle = lit ? "#fff6d8" : INK; c.stroke(); c.restore();
  });
  // Numbers stand upright, whatever the moon does.
  m.slabs.forEach((s, i) => { if (!s.n) return; const a = m.rot + i * SIDE, d = (CORE + outer(s.n)) / 2 + 0.8 + (focus === i ? 5 : 0); print(s.n, Math.cos(a) * d, Math.sin(a) * d + 0.8, focus === i ? 28 : 23, BONE, 5); });
  const foe = fight.other(m); face(m, look, burst && burst.m === m ? "agony" : state, { x: foe.x, y: foe.y }); c.restore();
}
function route(m, p, color, strong) {
  c.setLineDash([2, 11]); c.lineDashOffset = -clock * 60; c.lineCap = "round"; c.lineWidth = strong ? 5 : 3.5; c.strokeStyle = color; c.beginPath(); p.path.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.setLineDash([]);
  c.globalAlpha = 0.5; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, R - 2, 0, TAU); c.stroke(); c.globalAlpha = 1;
}
// Both numbers of the coming clash, yours on the left.
function duel(mine, its, x, y, size) { const win = mine > its, even = mine === its; print(mine, x - size * 0.95, y, size * (win ? 1.12 : 0.9), win ? "#ffd98a" : even ? BONE : "#a99db5"); print(even ? "=" : win ? ">" : "<", x, y - size * 0.03, size * (even ? 0.62 : 1), BONE); print(its, x + size * 0.95, y, size * (!win && !even ? 1.12 : 0.9), !win && !even ? "#ff6d5e" : even ? BONE : "#a99db5"); }
function thumb(x, y, down) { c.save(); c.translate(x, y); c.globalAlpha = 0.9; c.fillStyle = BONE; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, down ? 15 : 19, 0, TAU); c.fill(); c.stroke(); c.globalAlpha = 0.5; c.beginPath(); c.arc(0, 0, down ? 25 : 21, 0, TAU); c.strokeStyle = BONE; c.stroke(); c.restore(); }

function draw() {
  c.save(); c.drawImage(stage, 0, 0, wide, high);
  c.translate(left + (Math.random() - 0.5) * shake * 1.6, top + (Math.random() - 0.5) * shake * 1.6); c.scale(scale, scale); c.drawImage(rubble, 0, 0, W, H);
  const f = fight, held = f.held; let mineFocus = null, foeFocus = null, preview = null;
  if (held) { const p = f.predict(f.a, held.angle, held.power); mineFocus = facing(f.a, held.angle); foeFocus = p.slab; route(f.a, p, held.power > 0.8 ? "#ffb35c" : "#f4e9d8", held.power > 0.8); if (p.slab !== null) { const n = f.a.slabs[mineFocus].n, extra = (held.power > 0.8 ? 2 : 0) + (p.banks ? 2 : 0); preview = [n ? n + extra : 0, f.b.slabs[p.slab].n, p]; } }
  if (f.phase === "warn") { const p = f.predict(f.b, f.plan.angle, f.plan.power), u = clamp(f.clock / 0.3, 0, 1); foeFocus = f.plan.fist; c.globalAlpha = u; route(f.b, p, "#ff6d5e", f.plan.power > 0.8); c.globalAlpha = 1; if (p.slab !== null) { const at = Math.atan2(p.y - f.a.y, p.x - f.a.x), rot = f.a.want ?? f.a.rot, i = facing({ rot }, at), n = f.b.slabs[f.plan.fist].n; mineFocus = i; preview = [f.a.slabs[i].n, n ? n + (f.plan.power > 0.8 ? 2 : 0) + (p.banks ? 2 : 0) : 0, p]; } }
  if (f.phase === "fly") { const l = lookOf(f.turn.who); trail.forEach(([x, y], i) => { c.globalAlpha = i / trail.length * 0.3; c.fillStyle = l.core; c.beginPath(); c.arc(x, y, R * (0.35 + 0.55 * i / trail.length), 0, TAU); c.fill(); }); c.globalAlpha = 1; if (!f.shot.hits) { if (f.turn === f.a) mineFocus = f.shot.fist; else foeFocus = f.shot.fist; } }
  for (const p of f.loose) { const l = lookOf(p.from); c.save(); c.translate(p.x, p.y); c.rotate(p.rot); glow(0, 0, 26, l.glow, 0.28); c.translate(-40, 0); slabPath(c, shapes[p.from][2], 2); c.fillStyle = l.rock; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); c.restore(); }
  for (const m of f.turn === f.a ? [f.b, f.a] : [f.a, f.b]) if (!(burst && burst.done && burst.m === m)) drawMoon(m, m === f.a ? mineFocus : foeFocus);
  for (const p of bits) if (p.p) shard(c, p); else { const u = 1 - p.t / p.long; c.strokeStyle = `rgba(${p.rgb},${u})`; c.lineWidth = 1 + 2.4 * u; c.lineCap = "round"; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); c.stroke(); }
  for (const r of rings) { const u = r.t / r.long; c.strokeStyle = `rgba(${r.rgb},${1 - u})`; c.lineWidth = 7 * (1 - u) + 0.5; c.beginPath(); c.arc(r.x, r.y, r.r + r.grow * (1 - (1 - u) ** 2), 0, TAU); c.stroke(); }
  if (preview) { const [a, b, p] = preview, t = f.phase === "warn" ? f.a : f.b, y = f.phase === "warn" ? Math.max(40, t.y - 88) : t.y > 128 ? t.y - 84 : t.y + 88; duel(a, b, clamp(t.x, 62, W - 62), y, 34); }
  if (shown) { const u = shown.t / 0.75; c.globalAlpha = 1 - Math.max(0, u - 0.6) / 0.4; duel(shown.mine, shown.its, clamp(shown.x, 74, W - 74), clamp(shown.y, 40, H - 40), 46 * (1 + 0.9 * Math.exp(-shown.t * 16))); c.globalAlpha = 1; }
  for (const w of words) { const u = w.t / w.long, k = 1 + 0.7 * Math.exp(-w.t * 18); letters(w.size); const half = c.measureText(w.text).width / 2 + 8; c.globalAlpha = 1 - Math.max(0, u - 0.7) / 0.3; print(w.text, half * 2 > W ? W / 2 : clamp(w.x, half, W - half), w.y - 14 * u, Math.min(w.size * k, w.size * W / (half * 2)), w.color); c.globalAlpha = 1; }
  // Your charges for blocking, shown while they matter.
  if (f.phase === "warn" || (f.phase === "fly" && f.turn === f.b)) for (let i = 0; i < 2; i++) { const s = i < f.charge, no = clock - (punch.charge || -9) < 0.25 ? Math.sin(clock * 60) * 3 : 0; c.beginPath(); c.arc(f.a.x - 9 + i * 18 + no, Math.min(H - 8, f.a.y + 72), 6, 0, TAU); c.fillStyle = s ? BONE : "#00000080"; c.fill(); c.lineWidth = 2.5; c.strokeStyle = s ? INK : "#7d7090"; c.stroke(); }
  // The first launch and the first block are shown by a thumb.
  if (!taught && !save.fights && f.phase === "aim" && !held && !words.some((w) => w.y === H / 2 && w.t < 0.5)) { const u = (clock % 1.7) / 1.7, d = u < 0.65 ? 1 - (1 - u / 0.65) ** 2 : 1, y = f.a.y - 120 + d * 105; print("Pull back, let go", W / 2, f.a.y - 172, 21, BONE); c.strokeStyle = "rgba(244,233,216,.5)"; c.lineWidth = 4; c.beginPath(); c.moveTo(f.a.x + 84, f.a.y - 120); c.lineTo(f.a.x + 84, y); c.stroke(); thumb(f.a.x + 84, y, u < 0.72); }
  if (save.fights < 4 && f.phase === "warn" && f.charge && preview && preview[0] <= preview[1]) { print("Tap a side to turn", W / 2, clamp(f.a.y - 124, 24, H), 19, BONE); for (const s of [-1, 1]) { const x = f.a.x + s * 84, y = f.a.y, k = calm ? 0 : Math.sin(clock * 9) * 3; c.beginPath(); c.moveTo(x - s * 6 + s * k, y - 11); c.lineTo(x + s * 7 + s * k, y); c.lineTo(x - s * 6 + s * k, y + 11); c.lineWidth = 9; c.strokeStyle = INK; c.lineCap = "round"; c.lineJoin = "round"; c.stroke(); c.lineWidth = 4.5; c.strokeStyle = BONE; c.stroke(); } }
  c.restore();
  // Who is who, and how many hearts are left.
  const l = lookOf("foe"); letters(20); c.textAlign = "left"; c.fillStyle = l.hot; c.fillText(f.foe.name, 14, 30); let x = 14 + c.measureText(f.foe.name).width + 18; for (let i = 0; i < f.foe.hearts; i++, x += 20) { c.beginPath(); c.arc(x, 29, 7, 0, TAU); c.fillStyle = i < f.b.hearts ? l.core : "#ffffff1c"; c.fill(); }
  c.textAlign = "right"; c.fillStyle = LOOKS.you.hot; c.fillText("You", wide - 106, 30); for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(wide - 88 + i * 20, 29, 7, 0, TAU); c.fillStyle = i < f.a.hearts ? LOOKS.you.core : "#ffffff1c"; c.fill(); }
  if (flash > 0) { c.fillStyle = `rgba(255,248,235,${flash})`; c.fillRect(0, 0, wide, high); }
}
let before = 0;
function frame(now) { requestAnimationFrame(frame); const dt = clamp((now - before) / 1000 || 0, 0, 0.05); before = now; if (press && press.nx !== undefined && fight.phase === "aim" && !fight.over) pulled(); advance(dt); draw(); }
document.fonts?.load('20px "Titan One"').catch(() => {}); // the canvas alone would ask for it too late
start(save.level); fit(); soundShown(); Sound.set(save.sound); addEventListener("resize", fit);
if (location.hash === "#test") window.knuckle = { get fight() { return fight; }, save, start, advance, draw };
requestAnimationFrame(frame);
}
