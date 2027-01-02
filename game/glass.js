// How the cards look and sound: the powers, everything that breaks, the guests, and the rare sky of glass. The rules and all their words are in wild.js.
const Glass = (() => {
  const { POWERS, COMBOS, THREATS } = Wild, { W } = Core, $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const HOT = "#ff5a3c", INK = "#1d1226", CREAM = "#fff1d2", GOLD = "#ffd25e", VIOLET = "#8d6bb0", LIME = "#d8f56a", PINK = "#ff9db4", ORANGE = "#ff9a4d";
  const TILE = { move: LIME, boom: ORANGE, luck: PINK };
  let S = null; // the stage: what game.js lends to this file

  // ---- pictures cut from paper: [colour, outline] or [colour, line, width], 100 units wide
  const blob = (x, y, r, n = 11, k = 0.07) => { const q = Core.rng(Math.round(x * 7 + y * 13 + r)); return `M${Array.from({ length: n }, (_, i) => { const a = i / n * TAU, m = r * (1 - k + q() * k * 2); return `${(x + Math.cos(a) * m).toFixed(1)} ${(y + Math.sin(a) * m).toFixed(1)}`; }).join("L")}Z`; };
  const burst = (x, y, r, n = 9, deep = 0.55) => { const q = Core.rng(n * 31); return `M${Array.from({ length: n * 2 }, (_, i) => { const a = (i + q() * 0.5) / n * Math.PI, m = i % 2 ? r * deep * (0.85 + q() * 0.3) : r * (0.85 + q() * 0.25); return `${(x + Math.cos(a) * m).toFixed(1)} ${(y + Math.sin(a) * m).toFixed(1)}`; }).join("L")}Z`; };
  const PICTURES = {
    rubber: [[INK, "M75 5L95 6 94 94 76 95 58 51Z"], [CREAM, "M16 20L52 47 18 78", 10], [INK, blob(20, 78, 14)], [CREAM, blob(18, 75, 6)]],
    turn: [[INK, "M8 72L46 74 46 46 25 47 59 7 93 45 71 46 71 96 7 95Z"], [CREAM, "M8 72L24 73 23 96 7 95Z"]],
    twin: [[INK, blob(66, 40, 27)], [VIOLET, blob(66, 39, 24)], [INK, "M48 24L69 35 67 41 47 31ZM84 26L70 35 72 41 86 33Z"], [HOT, blob(61, 43, 5) + blob(76, 43, 5)], [INK, blob(33, 65, 27)], [CREAM, blob(33, 64, 24)], [INK, blob(28, 61, 5) + blob(43, 61, 5)], [INK, "M24 74L34 79 46 73", 4]],
    head: [[INK, "M14 66L16 42 30 24 50 16 72 24 85 43 87 66Z"], ["#ff7d52", "M19 62L21 44 33 29 50 21 69 29 80 45 82 62Z"], [CREAM, "M42 18L58 18 60 62 41 62Z"], [INK, "M3 62L97 59 98 76 4 79Z"], [CREAM, "M22 93L30 82 37 94M46 95L51 82 57 95M66 94L72 82 80 92", 4]],
    rocket: [["#ff7d52", "M36 68L64 68 60 84 50 99 41 85Z"], [CREAM, "M44 70L56 70 50 86Z"], [INK, "M34 42L11 78 36 70ZM66 42L89 78 64 70Z"], [INK, "M50 1L71 28 71 71 29 71 29 28Z"], [CREAM, "M50 8L66 30 66 67 34 67 34 30Z"], ["#ff7d52", "M50 8L64 28 36 28Z"], [INK, blob(50, 46, 9)]],
    domino: [[INK, "M6 26L34 18 52 82 23 91Z"], [CREAM, "M10 30L31 23 46 79 27 86Z"], [INK, "M17 56L38 50", 3.5], [INK, blob(24, 40, 5) + blob(30, 67, 4.5) + blob(37, 73, 4.5)], [INK, "M61 33L88 47 60 97 33 83Z"], [CREAM, "M63 40L82 49 59 91 40 82Z"], [INK, "M51 60L72 70", 3.5], [INK, blob(66, 54, 5) + blob(56, 76, 5)]],
    flop: [[INK, burst(50, 50, 49, 10, 0.62)], [CREAM, blob(50, 50, 27, 14)], ["#e0482c", blob(50, 50, 17, 12)], [CREAM, blob(50, 50, 7)]],
    glass: [[INK, "M4 40L22 20 42 58 27 97Z"], ["#dff5ee", "M10 41L21 28 36 58 27 88Z"], ["#8fc3b8", "M21 28L36 58 27 88Z"], [INK, "M34 36L54 0 70 38 52 98Z"], ["#dff5ee", "M40 37L54 9 64 38 52 88Z"], ["#8fc3b8", "M54 9L64 38 52 88Z"], [INK, "M62 60L84 18 97 46 76 97Z"], ["#dff5ee", "M68 60L83 28 91 47 76 87Z"], ["#8fc3b8", "M83 28L91 47 76 87Z"]],
    egg: [[INK, "M50 2L72 36 76 54 67 71 50 77 33 71 24 54 28 36Z"], [CREAM, "M50 12L66 38 70 53 63 66 50 71 37 66 30 53 34 38Z"], [INK, "M34 50L40 62", 4], [INK, "M4 92L22 80 34 88 48 81 62 89 78 80 96 92 82 99 18 99Z"], [CREAM, "M16 92L24 87 35 93 48 87 62 94 77 87 85 93Z"]],
    cut: [[INK, "M38 50L62 49 77 64 76 82 62 97 38 97 24 82 24 64Z"], ["#e0482c", "M40 55L60 54 71 66 70 80 59 91 41 91 30 80 30 66Z"], [INK, "M33 64L48 71M68 63L53 71", 5], [INK, "M40 84L50 79 60 84", 4.5], [INK, "M9 58L15 30 36 12 62 14 78 28", 12], [CREAM, "M9 58L15 30 36 12 62 14 78 28", 5], [INK, "M61 38L95 14 93 53Z"]],
    home: [[INK, "M21 46L79 46 81 96 20 97Z"], [CREAM, "M27 44L73 44 75 91 26 92Z"], [INK, "M1 51L50 4 99 50 87 60 50 26 13 61Z"], ["#e0482c", "M50 88L33 70 33 60 41 55 50 62 59 55 67 60 67 70Z"]],
    dice: [[INK, "M9 23L78 8 93 78 23 94Z"], [CREAM, "M16 28L73 16 86 73 28 87Z"], [INK, blob(32, 41, 7) + blob(62, 34, 7) + blob(51, 51, 7) + blob(41, 69, 7) + blob(71, 62, 7)]],
    loser: [[INK, blob(50, 53, 45, 13, 0.04)], ["#ff7d52", blob(50, 52, 39, 13, 0.04)], [INK, "M18 28L46 44 43 52 16 38ZM82 27L54 44 57 52 84 37Z"], [INK, blob(34, 53, 5) + blob(66, 53, 5)], [INK, "M27 82L36 65 64 64 74 81Z"], [CREAM, "M36 71L64 70 66 75 34 76Z"], ["#cfeeff", "M22 56L30 70 25 79 15 78 13 69Z"]],
    company: [[INK, "M46 40L8 8 2 50 22 62 8 86 40 82 50 66 60 82 92 86 78 62 98 50 92 8 54 40Z"], ["#6d4d68", "M42 45L14 20 9 46 32 56ZM58 45L86 20 91 46 68 56Z"], ["#6d4d68", blob(50, 52, 15)], [HOT, blob(43, 48, 5.5) + blob(57, 48, 5.5)], [CREAM, "M42 61L46 67 50 61 54 67 58 61", 3]],
  };
  const SQUARE = "M4 7L49 2 96 6 95 51 98 94 50 97 3 95 5 50Z";
  const piece = ([colour, d, wide]) => (wide ? `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${wide}"/>` : `<path fill="${colour}" d="${d}"/>`);
  // shiny: gold round the edge. empty: only the place where it was.
  function icon(id, { shiny = false, empty = false, crack = false, broken = false } = {}) {
    const tile = TILE[POWERS[id].kind], motif = PICTURES[id].map(piece).join("");
    if (empty) return `<svg viewBox="-8 -8 118 120" aria-hidden="true"><path d="${SQUARE}" fill="none" stroke="#b79fc0" stroke-width="5" stroke-dasharray="12 10"/></svg>`;
    const body = `<path fill="#07030b" opacity=".5" transform="translate(6 9)" d="${SQUARE}"/>${shiny ? `<path d="${SQUARE}" fill="${GOLD}" stroke="#8a5a14" stroke-width="17"/><path d="${SQUARE}" fill="${GOLD}" stroke="${GOLD}" stroke-width="11"/><path d="M-3 60L-2 0 48 -4" fill="none" stroke="#fff6c8" stroke-width="5"/>` : ""}<path fill="${tile}" d="${SQUARE}"/><g transform="translate(50 50) scale(.82) translate(-50 -50)" stroke-linejoin="bevel">${motif}</g>`;
    const zig = "M58 -4L44 22 60 40 38 60 54 78 44 104";
    if (broken) return `<svg viewBox="-8 -8 118 120" aria-hidden="true"><g opacity=".6"><g clip-path="url(#half-a)" transform="rotate(-9 40 90)">${body}</g><g clip-path="url(#half-b)" transform="translate(5 7) rotate(8 60 90)">${body}</g></g></svg>`;
    return `<svg viewBox="-8 -8 118 120" aria-hidden="true">${body}${crack ? `<path d="${zig}M60 40L82 46M38 60L16 56" fill="none" stroke="${INK}" stroke-width="11"/><path d="${zig}M60 40L82 46M38 60L16 56" fill="none" stroke="#fff" stroke-width="5"/>` : ""}</svg>`;
  }
  const paths = new Map(), path = (d) => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
  const paint = (g, parts) => { g.lineJoin = "bevel"; for (const [colour, d, wide] of parts) { if (wide) { g.strokeStyle = colour; g.lineWidth = wide; g.stroke(path(d)); } else { g.fillStyle = colour; g.fill(path(d)); } } };

  // ---- the trouble, and what a lantern spits out. A dark body, a pale cut edge, one hot colour.
  const SHAPES = {
    moth: [["#b7a3b4", "M48 34L10 2 -2 48 20 62 6 92 40 88 50 70 60 88 94 92 80 62 102 48 90 2 52 34Z"], ["#3b2a40", "M48 41L13 10 6 46 27 60 14 85 38 81 50 62 62 81 86 85 73 60 94 46 87 10 52 41Z"], ["#5f4860", "M38 44L18 22 14 42 32 52ZM62 44L82 22 86 42 68 52Z"], ["#1a0f20", "M42 26L50 20 58 26 60 60 50 92 40 60Z"], [HOT, blob(43, 30, 7) + blob(57, 30, 7)]],
    rock: [["#b7a3b4", "M30 1L74 -2 101 32 97 74 66 101 24 97 -2 62 3 24Z"], ["#35263a", "M32 7L71 4 94 34 91 71 64 94 27 91 5 60 9 27Z"], ["#594460", "M32 7L71 4 60 34 25 40 9 27Z"], ["#463350", "M60 34L94 34 91 71 58 66Z"], [HOT, "M25 40L40 58 34 74M58 66L48 80", 5]],
    bird: [["#e8dccb", "M4 42L24 24 48 27 76 48 104 40 100 62 72 74 42 77 18 62Z"], ["#3d2b49", "M9 43L25 29 46 32 74 53 98 46 95 58 71 69 43 72 22 59Z"], ["#fff6e6", "M32 53L54 50 66 62 45 70 31 62Z"], [GOLD, "M10 40L-9 49 12 53Z"], [HOT, blob(24, 40, 5.5)]],
    wing: [["#e8dccb", "M36 44L62 0 104 8 80 40 70 52Z"], ["#3d2b49", "M41 43L64 6 95 12 76 38 68 47Z"], ["#fff6e6", "M66 14L88 15 74 32Z"]],
    star0: [["#75617f", "M46 2L70 36 96 52 62 66 50 98 34 64 4 46 36 32Z"], ["#ad9ab4", "M46 2L50 50 4 46 36 32Z"], ["#92809b", "M50 50L96 52 62 66 50 98Z"]],
    star1: [["#75617f", "M20 14L62 4 94 40 80 86 38 96 6 58Z"], ["#ad9ab4", "M20 14L62 4 50 46 6 58Z"], ["#92809b", "M50 46L80 86 38 96Z"]],
    star2: [["#75617f", "M50 0L78 48 56 100 24 56Z"], ["#ad9ab4", "M50 0L50 54 24 56Z"], ["#92809b", "M50 54L78 48 56 100Z"]],
    table: [["#e8c79a", "M-14 26L114 20 116 38 -12 44Z"], ["#b98050", "M2 43L16 42 22 96 10 97ZM84 40L98 39 92 95 80 95Z"]],
  };
  const sprites = {};
  // Painted once for this screen, then copied.
  function bake(fine) {
    for (const [name, size] of [["moth", 44], ["rock", 46], ["bird", 62], ["wing", 62], ["star0", 17], ["star1", 14], ["star2", 19], ["table", 60]]) { const p = document.createElement("canvas"), q = size * fine / 100, g = (p.width = p.height = Math.ceil(130 * q), p.getContext("2d")); g.scale(q, q); g.translate(15, 15); paint(g, SHAPES[name]); sprites[name] = { p, size: size * 1.3 }; }
    for (const [i, colour] of [CREAM, ORANGE, PINK, LIME].entries()) { const q = document.createElement("canvas"); q.width = q.height = 160; const h = q.getContext("2d"); h.scale(1.6, 1.6); h.fillStyle = "rgba(7,3,11,.4)"; h.fill(path(burst(54, 56, 43, 11, 0.6))); h.fillStyle = colour; h.fill(path(burst(50, 50, 45, 11, 0.6))); h.fillStyle = i ? CREAM : "#fff"; h.fill(path(burst(50, 50, 24, 9, 0.6))); bursts[colour] = q; }
    digits.clear();
    if (pane) { cutPane(); measure(); if ($("note").classList.contains("on")) fit($("note")); }
  }
  const bursts = {}, digits = new Map();
  // Numbers from the same hand-cut letters, one picture for each digit.
  function number(text, x, y, size, colour, a = 1, hold = 0) {
    const { c } = S, fine = Math.round(46 * S.scale), k = size / fine, list = [...text].map((ch) => { const name = `${ch}${colour}${fine}`; if (!digits.has(name)) digits.set(name, Paper.print(ch, fine, colour, { back: INK })); return digits.get(name); }), lap = fine * 0.33 + 5, all = list.reduce((sum, g) => sum + g.w - lap, lap);
    if (hold) x = clamp(x, S.left + all * hold / fine / 2 + 4, S.left + W * S.scale - all * hold / fine / 2 - 4); // stays on the screen even at its largest
    c.save(); c.translate(x, y); c.scale(k, k); c.globalAlpha = a; let q = -all / 2; for (const g of list) { c.drawImage(g.p, q, -g.h / 2, g.w, g.h); q += g.w - lap; } c.restore();
  }

  // ---- the state of the picture
  let stand = 0, flip = null, bits = [], slabs = [], bangs = [], extras = [], open = false, asked = null, cards = [], chain = null, moonAge = 0, last = {}, bounceNo = 0, strikes = 0, loud = 0, kitLook = "", kitCrack = null, tellKitSoon = false, rung = {}, lesson = null, later = null, free = 0, noteBox = null;
  let pane = null, cells = [], holes = new Set(), wreck = 0, nextHole = 30, stamps = [], paneAt = null;
  let armed = ""; // "hold" or "toss": the next card tapped is kept, or thrown out
  function reset() {
    stand = 0; flip = null; bits = []; slabs = []; bangs = []; extras = []; open = false; asked = null; chain = null; moonAge = 0; last = {}; bounceNo = strikes = loud = 0; kitLook = ""; rung = {}; pane = null; cells = []; holes = new Set(); wreck = 0; nextHole = 30; stamps = []; tellKitSoon = false; lesson = later = null; free = 0; noteBox = null; armed = ""; $("note").style.fontSize = "";
    $("cards").hidden = $("combo").hidden = $("kit").hidden = $("meter").hidden = true; $("top").classList.remove("glass", "dealing", "flip");
  }
  // One row for every message: a long one gets smaller letters. Only what a new pair does may take two.
  function fit(box) {
    box.style.fontSize = ""; box.classList.remove("two"); const size = parseFloat(getComputedStyle(box).fontSize), k = (S.wide - (S.high < 460 ? 230 : 14)) / box.offsetWidth;
    if (k * size < 16) box.classList.add("two"); else if (k < 1) box.style.fontSize = `${Math.floor(k * size * 10) / 10}px`;
    noteBox = box.getBoundingClientRect();
  }
  // A message never lies on the lantern that comes next: then it goes down, below the one you circle.
  function dodge() {
    const on = $("note").classList; if (!on.contains("on") || on.contains("low") || !noteBox) return; const { game, scale: s } = S, l = game.lantern(game.at + 1); if (!l) return;
    const x = S.X(l.x), y = S.Y(l.y); if (y + 36 * s < noteBox.top || y - 40 * s > noteBox.bottom || x + 26 * s < noteBox.left || x - 26 * s > noteBox.right) return;
    let low = Math.min(S.high * 0.7 + 124 * s, S.high - 36), shift = 0; const wide = noteBox.width; // down there it keeps clear of the Burst button: to one side, or, if it is too wide for that, a little higher
    if (S.high - low < 150) { const over = wide / 2 + 100 - S.wide / 2; shift = Math.max(0, Math.min(over, (S.wide - wide) / 2 - 4)); if (over - shift > 12) low = Math.min(low, S.high - 100 - noteBox.height); }
    $("note").style.setProperty("--low", `${low}px`); $("note").style.setProperty("--shift", `${shift}px`); on.add("low");
  }
  // How far down the score, the powers and the meter reach in the middle of the screen. Whoever wants to be seen stays below.
  function measure() { free = Math.max(0, ...["score", "kit", "meter"].map((id) => { const r = $(id).getBoundingClientRect(); return r.width && r.left < S.wide / 2 && r.right > S.wide / 2 ? r.bottom : 0; })); }
  const isLow = () => $("note").classList.contains("on") && $("note").classList.contains("low"), floor = () => Math.max(free, noteBox && $("note").classList.contains("on") && !isLow() ? noteBox.bottom : 0);

  // ---- the sky is a pane. It breaks from the point where the firefly hit it, and it keeps every hit.
  function cutPane() {
    const { wide, high } = S, r = Core.rng(paneAt.seed), x0 = paneAt.x * wide, y0 = paneAt.y * high, far = Math.hypot(Math.max(x0, wide - x0), Math.max(y0, high - y0)), RAYS = 11, OUT = [0.1, 0.24, 0.44, 0.7, 1.25], at = [];
    for (let i = 0; i < RAYS; i++) { const a0 = i / RAYS * TAU + (r() - 0.5) * 0.3; let a = a0; at.push(OUT.map((k) => { a += (r() - 0.5) * 0.22; const d = far * k * (k > 1 ? 1 : 0.78 + r() * 0.44); return [x0 + Math.cos(a) * d, y0 + Math.sin(a) * d]; })); }
    cells = []; for (let i = 0; i < RAYS; i++) { const p = at[i], q = at[(i + 1) % RAYS]; cells.push([[x0, y0], p[0], q[0]]); for (let k = 1; k < OUT.length; k++) cells.push([p[k - 1], p[k], q[k], q[k - 1]]); }
    cells = cells.map((points) => { const x = points.reduce((s, p) => s + p[0], 0) / points.length, y = points.reduce((s, p) => s + p[1], 0) / points.length; return { points, x, y, tone: r(), size: Math.max(...points.map((p) => Math.hypot(p[0] - x, p[1] - y))) }; });
    pane = document.createElement("canvas"); pane.width = $("view").width; pane.height = $("view").height; const g = pane.getContext("2d"); g.setTransform(pane.width / wide, 0, 0, pane.height / high, 0, 0);
    cells.forEach((cell) => { trace(g, cell.points); g.fillStyle = g.strokeStyle = tint(cell); g.fill(); g.lineWidth = 1; g.stroke(); });
    g.fillStyle = Paper.grain(g); g.globalAlpha = 0.7; g.fillRect(0, 0, wide, high); g.globalAlpha = 1;
    g.lineJoin = "miter"; for (const cell of cells) { trace(g, cell.points); g.save(); g.translate(1.4, 1.8); g.strokeStyle = "rgba(6,2,10,.55)"; g.lineWidth = 1.6; g.stroke(); g.restore(); g.strokeStyle = "rgba(255,222,214,.2)"; g.lineWidth = 0.9; g.stroke(); }
    for (const n of holes) dig(n);
  }
  const trace = (g, points) => { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  // Aubergine above, dried blood below: none of the other skies has these colours.
  const tint = ({ y, tone }) => { const t = clamp(y / S.high, 0, 1), stops = [[24, 14, 34], [42, 21, 52], [88, 32, 58]], [a, b, k] = t < 0.55 ? [stops[0], stops[1], t / 0.55] : [stops[1], stops[2], (t - 0.55) / 0.45], m = 0.88 + tone * 0.26; return `rgb(${a.map((v, i) => Math.round((v + (b[i] - v) * k) * m)).join()})`; };
  // A piece of the sky is gone: behind it there is nothing at all.
  function dig(n) { const g = pane.getContext("2d"), { points } = cells[n]; g.save(); trace(g, points); g.fillStyle = "#07040b"; g.fill(); g.clip(); g.translate(3, 4); trace(g, points); g.strokeStyle = "#000"; g.lineWidth = 7; g.stroke(); g.translate(-3, -4); trace(g, points); g.strokeStyle = "rgba(255,205,190,.42)"; g.lineWidth = 2.4; g.stroke(); g.restore(); }
  function knockOut(x, y) {
    if (holes.size > cells.filter((q) => q.x > 0 && q.x < S.wide && q.y > 0 && q.y < S.high).length * 0.5) return; let best = -1, near = Infinity;
    cells.forEach((q, n) => { if (holes.has(n) || q.x < 0 || q.x > S.wide || q.y < 0 || q.y > S.high || q.size > S.high * 0.3) return; const d = Math.hypot(q.x - x, q.y - y); if (d < near) { near = d; best = n; } });
    if (best < 0) return; holes.add(best); dig(best); fall(cells[best], tint(cells[best]), x, y, 0.5);
  }
  function fall(cell, colour, x, y, force) { const dx = cell.x - x, dy = cell.y - y, d = Math.hypot(dx, dy) || 1, v = (260 + 380 * Math.random()) * force; slabs.push({ points: cell.points.map(([a, b]) => [a - cell.x, b - cell.y]), x: cell.x, y: cell.y, vx: dx / d * v, vy: dy / d * v - 160 * force, a: 0, va: (Math.random() - 0.5) * 5, colour, t: 0, near: force === 1 }); }
  // Every bang leaves its mark in the glass.
  function stamp(x, y, r) { const n = stamps.length; if (!pane || n > 24 || stamps.some(([a, b]) => Math.hypot(a - x, b - y) < 70 * S.scale)) return; stamps.push([x, y]); Paper.cracks(pane.getContext("2d"), x, y, r, n * 17, "rgba(255,222,210,.26)", 5 + n % 3, 1); }

  // ---- breaking
  const COLOURS = { star: ["#ad9ab4", "#d6c8da", "#75617f"], glass: ["#c4dccd", "#8fb8aa", "#ff9a5c"], frame: ["#d9b98f", "#8d6a5a", "#d9b98f"], wall: ["#5b2f52", "#7c4468", "#2a1534"], moth: ["#5f4860", "#b7a3b4", HOT], rock: ["#594460", "#35263a", "#b7a3b4"], magpie: ["#fff6e6", "#120b18", "#e8dccb"], shine: [GOLD, CREAM, ORANGE] };
  function shards(x, y, colours, n, force, up = 0) {
    const most = S.sharp <= 1 || calm ? 36 : 110;
    for (let i = 0; i < n && bits.length < most; i++) { const a = Math.random() * TAU, v = force * (0.35 + Math.random() * 0.8), r = 3.5 + Math.random() * 6; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + up, a, va: (Math.random() - 0.5) * 16, p: [r, 0, -r * (0.3 + Math.random() * 0.5), r * (0.4 + Math.random() * 0.5), -r * (0.2 + Math.random() * 0.6), -r * (0.3 + Math.random() * 0.6)], colour: colours[i % colours.length], t: 0, long: 0.5 + Math.random() * 0.45 }); }
  }
  const WHY = { turn: ORANGE, lunch: ORANGE, domino: ORANGE, rubber: LIME, twin: LIME, head: LIME, flop: ORANGE, egg: CREAM, cut: ORANGE, company: ORANGE, home: PINK, house: PINK, loser: PINK, table: PINK, crack: CREAM, moon: CREAM, rock: CREAM, soldout: PINK };
  const OF = { turn: "turn", domino: "domino", flop: "flop", egg: "egg", cut: "cut", home: "home", loser: "loser", company: "company" }; // the power behind a bang
  const often = (name, gap) => { if (S.clock - (rung[name] ?? -9) < gap) return false; rung[name] = S.clock; return true; };
  const shout = (id, text = COMBOS[id].name, gap = 2.6) => { if (often(id, gap)) S.word(text); };

  // ---- everything the rules report
  function hear(e) {
    const game = S.game, w = game.wild; if (!w) return;
    switch (e.type) {
      case "wild": $("top").classList.add("glass"); $("note").className = ""; tellKitSoon = true; return;
      case "glass": return begin();
      case "offer": asked = game.choice; open = false; break;
      case "go": bounceNo = strikes = 0; chain = null; if (w.twin) Sound.hum(); break;
      case "pick": Sound.take(e.shiny); S.buzz(24); if (e.id === "rubber" || e.id === "twin") S.bent(); break;
      case "combo": joined(e.id); break;
      case "crack": if (often("crack", 0.3)) Sound.tink(); tellKitSoon = true; if (!S.taught) teach(e.id); break;
      case "saved": {
        stand = Math.max(stand, 0.15); S.say(`${POWERS[e.id].name} broke. Not you.`, 8, true, 2200); if (S.taught < 2) later = { t: 2.3 }; Sound.broke(); S.buzz([40, 40, 90]); S.shake(1);
        S.ring(e.x, e.y, "#fff", 14, 190, 7, 0.5); shards(e.x, e.y, COLOURS.shine, 16, 420, 120); hop(e.id, "snap"); if (e.why !== "out" && e.why !== "rock") extras.push({ kind: "thread", t: 0, long: 0.7 }); knockOut(S.X(e.x), S.Y(e.y)); break;
      }
      case "lose":
        if (e.by === "magpie") { S.say("Gone. She says thanks.", 5, false, 1700); Sound.caw(); }
        tellKitSoon = true; break;
      case "steal": S.say(`She has your ${POWERS[e.id].name}.`, 6, true, 2000); Sound.caw(); S.buzz([20, 40, 20]); break;
      case "stolenback": S.say("Yours again.", 6, false, 1500); Sound.take(true); break;
      case "smash": smash(e, w); break;
      case "blast": blast(e, w); break;
      case "bounce": {
        bounceNo++; extras.push({ kind: "dent", x: e.x, y: e.y, t: 0, long: 0.3 }); const pins = game.both("pinball"); if (often("boing", 0.05)) { if (pins) Sound.bell(bounceNo); Sound.boing(bounceNo); }
        shards(e.x < W / 2 ? 6 : W - 6, e.y, COLOURS.wall, 5, 260); hop("rubber"); if (e.who === "you") S.squash(); if (pins) { hop("twin"); shout("pinball"); } break;
      }
      case "turn": Sound.whip(); hop("turn"); S.puff(e.x, e.y, "255,255,255", 6, 90); if (game.has("turn") > 1) extras.push({ kind: "line", x: e.x, y: e.y, vx: game.fly.vx, vy: game.fly.vy, t: 0, long: 0.35 }); break;
      case "twin": hop("twin"); S.puff(e.x, e.y, "176,130,220", 12, 170); break;
      case "swap": hop("twin"); Sound.giggle(); S.puff(e.x, e.y, S.glow, 16, 170); S.ring(e.tx, e.ty, "#c79bee", 8, 70, 5, 0.35); S.say("You are the twin now.", 2, false, 1300); break;
      case "crash": Sound.clonk(); hop("head"); strikes++; shards(e.x, e.y, COLOURS.glass, 8, 380); S.shake(0.45); if (e.strike) { hop("cut"); if (strikes > 1) shout("bowling", "Strike!", 0.2); } break;
      case "ready": hop(e.id); if (e.id === "rocket") { Sound.fuse(); S.say("Rocket ready. Tap.", 3, false, 1500); } else if (game.price("home") > 0) Sound.door(); break;
      case "rocket": Sound.launch(); hop("rocket"); S.shake(0.9); S.buzz([20, 20, 120]); if (e.stage) { hop("domino"); shout("stage"); } break;
      case "splinters": hop("glass"); if (often("shing", 0.1)) Sound.shing(); if (e.round) { hop("flop"); shout("firework"); } break;
      case "bomb": hop("egg"); Sound.plop(); extras.push({ kind: "egg", x: e.x, y: e.y, t: 0, long: 0.1 }); break;
      case "mail": hop("turn"); shout("mail"); break;
      case "homesick": hop("home"); Sound.yoink(); extras.push({ kind: "thread", t: 0, long: 0.7 }); S.say("Home again.", 4, false, 1000); break;
      case "house": hop("company"); hop("home"); S.word(COMBOS.house.name); S.shake(1); break;
      case "dice": Sound.dice(e.dice.includes(6)); hop("dice"); extras.push({ kind: "dice", x: e.x, y: e.y, dice: e.dice, t: 0, long: 1 }); break;
      case "table": hop("dice"); hop("loser"); extras.push({ kind: "table", x: e.x, y: e.y, t: 0, long: 0.8 }); S.word(COMBOS.table.name); S.shake(1); break;
      case "threat": threat(e); break;
      case "moth": Sound.munch(); S.buzz([15, 30, 15]); break;
      case "rock": Sound.thud(e.hit); S.shake(e.hit ? 1 : 0.4); shards(e.x, e.y, COLOURS.rock, 8, 240, 60); S.puff(e.x, e.y, "150,130,150", 8, 120); break;
      case "moonhit": {
        const n = e.took.length, names = e.took.map((id) => POWERS[id].name); moonAway(false); Sound.thud(true); if (n) Sound.gulp(); S.shake(1); S.buzz([60, 40, 60]); tellKitSoon = true;
        S.say(!n ? "The moon went hungry." : n === 1 ? `The moon ate ${names[0]}.` : `The moon ate ${n} powers.`, 7, true, 2300); break;
      }
      case "moonbroken": moonAway(true); Sound.moonfall(); S.shake(1); S.buzz([50, 30, 120]); S.say("You broke the moon.", 7, true, 1800); S.word(`Moon +${e.points}`); for (let i = 0; i < 3; i++) knockOut(Math.random() * S.wide, Math.random() * S.high * 0.6); S.score(); break;
      case "back": game.here.lit = true; break;
      default: return;
    }
    if (["pick", "combo", "steal", "stolenback", "ready", "rocket", "homesick"].includes(e.type)) tellKitSoon = true;
  }
  function smash(e, w) {
    const n = e.n, home = e.i !== undefined && e.i <= S.game.at; if (home && S.game.fly.mode === "air") S.game.here.lit = false;
    if (often("smash", 0.035)) Sound.smash(n);
    if (n < 15 || n % 2) shards(e.x, e.y, COLOURS[e.what] || COLOURS.star, S.sharp <= 1 || calm ? 1 : e.what === "star" ? 2 : 3, 230, 40);
    if (n >= 5) { chain = { n, t: 0, off: false, x: S.game.here.x < W / 2 ? W - 62 : 62 }; if (n === 5) S.buzz(25); }
    if (n === 10) S.say("Oh.", 1, false, 900); if (n === 25) S.say("Sorry, sky.", 1, false, 1100); if (n === 40) S.say("Nobody will notice.", 1, false, 1400);
    if (e.what === "magpie") S.say("Bye, bird.", 2, false, 1000);
    if (++wreck >= nextHole) { nextHole += 34 + 9 * holes.size; knockOut(S.X(e.x), S.Y(e.y)); }
    tellMeter();
  }
  function blast(e, w) {
    const colour = WHY[e.why] || CREAM, small = e.why === "domino"; if (e.why === "crack") return;
    if (bangs.length < (small ? 12 : 22)) bangs.push({ x: e.x, y: e.y, r: e.r, colour, small, t: 0, long: small ? 0.24 : clamp(0.26 + e.r / 1100, 0.3, 0.6) });
    if (!small || Math.random() < 0.2) stamp(S.X(e.x), S.Y(e.y), Math.min(e.r, 170) * S.scale * 0.8);
    if (OF[e.why]) hop(OF[e.why]);
    if (small) return; S.shake(clamp(e.r / 460, 0.2, 1));
    if (e.why === "flop") Sound.slap(); else if (e.why === "loser") { Sound.tantrum(); S.say("Sore Loser did that.", 4, false, 1200); } else if (e.why === "company") { if (often("burp", 0.12)) Sound.burp(); } else if (e.why === "cut") { if (often("grumble", 0.08)) Sound.grumble(); extras.push({ kind: "sulk", x: e.x, y: e.y, t: 0, long: 0.16 }); } else if (e.why === "table" || e.why === "soldout") Sound.tantrum(); else if (often("bang", 0.06)) Sound.bang(e.r);
  }
  function threat(e) {
    const line = THREATS[e.kind].line; if (e.first) S.say(line, 6, true, 2400);
    if (e.kind === "moth" && often("moth", 0.4)) Sound.flutter(); if (e.kind === "rock") Sound.whistle(); if (e.kind === "magpie") Sound.caw(); if (e.kind === "moon") { Sound.dread(); moonAge = 0; S.buzz([30, 60, 30]); if (!e.first) S.say("Moon again. Bigger.", 6, true, 1700); }
  }

  // ---- the flip. Everything stands still, a crack runs over the sky, and the sky comes down.
  function begin() {
    const { game } = S, x = S.X(game.here.x), y = S.Y(game.here.y), run = 0.34;
    paneAt = { x: x / S.wide, y: clamp(y / S.high, 0.2, 0.85), seed: game.at * 97 + game.score }; cutPane();
    flip = { t: 0, run: calm ? 0 : run, long: 1.5, x, y, done: false }; stand = flip.long; $("top").classList.add("flip"); $("note").className = ""; if (!calm) Sound.crackle(run);
  }
  // A run taken up again: the same sky, and the same powers in their row.
  function resume() {
    const { game } = S, w = game.wild; if (!w) return; $("top").classList.add("glass"); tellKit();
    if (w.glassed) { paneAt = { x: 0.5, y: 0.6, seed: w.from * 97 + 5 }; cutPane(); }
    if (game.choice) { asked = game.choice; open = false; }
  }
  function shatter() {
    flip.done = true; Sound.shatter(); Sound.slam(); S.buzz([40, 30, 110]); S.shake(1); if (calm) return;
    for (const cell of cells) if (cell.x > -80 && cell.x < S.wide + 80 && cell.y > -80 && cell.y < S.high + 80) fall(cell, S.skyAt(clamp(cell.y / S.high, 0, 1)), flip.x, flip.y, 1);
    shards(S.game.here.x, S.game.here.y, ["#fff1d2", "#ffd98a", "#8fb8aa"], 26, 620, 120);
  }
  // Is the old sky still up?
  const whole = () => !pane || (flip && !flip.done);

  // ---- cards
  function deal() {
    const { game } = S, ch = game.choice, w = game.wild; open = true; asked = null; armed = ""; $("cards").hidden = false; $("top").classList.add("dealing"); $("cards").className = calm ? "still down shut" : "down shut";
    Paper.write($("deal"), ch.take > 1 ? "Take two." : ch.gift ? "Lucky you." : w.cards ? "Pick one." : "Pick a power.");
    cards.forEach((el, n) => {
      const card = ch.cards[n]; el.hidden = !card; if (!card) return;
      const p = POWERS[card.id], line = card.shiny ? p.shiny : p.line, mate = card.combo && COMBOS[card.combo].needs.find((id) => id !== card.id);
      const more = card.held ? "Kept for next time." : mate ? `${card.shiny ? "Shiny! " : ""}With ${POWERS[mate].name}: ${COMBOS[card.combo].name}!` : card.gold ? "Gold: two levels at once." : card.level > 2 ? `Level ${card.level}. It keeps growing.` : card.again ? "You have it. This one shines." : card.shiny ? "A shiny one." : "";
      el.className = `card ${card.kind}${card.shiny ? " shiny" : ""}${mate ? " mate" : ""}${card.gold ? " gold" : ""}`; el.querySelector(".pic").innerHTML = icon(card.id, { shiny: card.shiny }); Paper.write(el.querySelector("strong"), p.name); el.querySelector("em").textContent = line;
      el.querySelector("small").innerHTML = more ? `${mate ? icon(mate, { shiny: w.powers[mate] > 1 }) : ""}<span></span>` : ""; if (more) el.querySelector("small span").textContent = more; el.setAttribute("aria-label", `${p.name}${card.shiny ? ", shiny" : ""}. ${line} ${more}`); el.disabled = false; el.style.setProperty("--n", n);
    });
    Sound.deal(); tellKit(); tellLuck();
  }
  // The buttons that push luck about, only those the run still has.
  function tellLuck() {
    const { game } = S; let any = false;
    for (const b of $("luck").children) {
      const how = b.dataset.luck; if (how === "ad") { b.hidden = !game.canRedeal(); any ||= !b.hidden; continue; } // the one that costs an ad, only when no reroll is left
      const n = game.left[how]; b.hidden = !n; any ||= n > 0; b.querySelector("b").textContent = armed === how ? "Which card?" : { reroll: "Deal again", hold: "Keep one", toss: "Throw out" }[how]; b.querySelector("i").textContent = armed === how ? "" : n > 1 ? `x${n}` : ""; b.setAttribute("aria-pressed", armed === how); }
    $("luck").hidden = !any; $("top").classList.toggle("lucky", any); $("cards").classList.toggle("lucky", any); $("cards").classList.toggle("arming", !!armed);
  }
  function push(how) {
    const { game } = S; if (!open || !game.choice || game.choice.wait > 0) return;
    if (how === "reroll") { if (game.reroll()) { open = false; S.hearAll(); } return; }
    if (how === "ad") { armed = ""; tellLuck(); S.newCards(); return; }
    armed = armed === how ? "" : how; Sound.pick(); tellLuck(); $("cards").classList.toggle("arming", !!armed);
  }
  function take(n) {
    const { game } = S; if (!open || !game.choice) return;
    if (armed) { if (game[armed](n)) { open = false; S.hearAll(); } else Sound.no(); return; }
    if (!game.pick(n)) return; open = false; $("cards").classList.add("gone"); cards.forEach((el, i) => { el.classList.toggle("taken", i === n); el.disabled = true; });
    const mine = game; setTimeout(() => { if (!open && S.game === mine && !mine.choice) $("cards").hidden = true; }, calm ? 60 : 240); $("top").classList.remove("dealing"); S.slow(); S.hearAll();
  }
  // The first power anybody picks: it gets its crack in large, says what that means, and flies into the row.
  function teach(id) {
    S.teach(1); lesson = id; stand = Math.max(stand, 1.7);
    $("combo").innerHTML = `<div class="one"><i>${icon(id, { shiny: S.game.wild.powers[id] > 1 })}</i><i>${icon(id, { shiny: S.game.wild.powers[id] > 1, crack: true })}</i></div><h2></h2><p>It breaks instead of you.</p>`; Paper.write($("combo").querySelector("h2"), "Cracked."); $("combo").hidden = false; $("top").classList.add("dealing");
  }
  function taught() {
    const from = $("combo").querySelector("i:last-child").getBoundingClientRect(), id = lesson; lesson = null; tellKit(); const to = $("kit").querySelector(`[data-id="${id}"]`)?.getBoundingClientRect(); if (calm || !to || !from.width) return;
    const i = document.createElement("i"); i.className = "gone-pw"; i.innerHTML = icon(id, { crack: true }); i.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;transform-origin:0 0`; document.body.append(i);
    i.animate([{ transform: "none" }, { transform: `translate(${to.left - from.left}px,${to.top - from.top}px) scale(${to.width / from.width})` }], { duration: 300, easing: "cubic-bezier(.5,0,.8,.6)" }).onfinish = () => { i.remove(); hop(id); };
  }
  // Two powers have found each other.
  function joined(id) {
    const [a, b] = COMBOS[id].needs, w = S.game.wild; stand = Math.max(stand, 0.95); Sound.lock(); S.buzz([30, 40, 80]);
    $("combo").innerHTML = `<div class="two"><i>${icon(a, { shiny: w.powers[a] > 1 })}</i><i>${icon(b, { shiny: w.powers[b] > 1 })}</i></div><h2></h2><p></p>`; Paper.write($("combo").querySelector("h2"), COMBOS[id].name); $("combo").querySelector("p").textContent = COMBOS[id].line; $("combo").hidden = false; $("top").classList.add("dealing");
  }

  // ---- the row of powers. The cracked one breaks next; a red frame: nothing saves you now.
  function tellKit() {
    const w = S.game.wild, box = $("kit"); tellKitSoon = false; if (!w) return; const ids = Object.keys(w.powers), pairs = w.combos.map((c) => COMBOS[c].needs), free = ids.filter((id) => !pairs.some((p) => p.includes(id)));
    const one = (id) => `<i class="pw${w.crack === id ? " crack" : ""}" data-id="${id}" title="${POWERS[id].name}">${icon(id, { shiny: w.powers[id] > 1, crack: w.crack === id, empty: w.stolen === id })}${id === "rocket" || id === "home" ? "<u><b></b></u>" : ""}${w.powers[id] > 2 ? `<s>${w.powers[id]}</s>` : ""}</i>`;
    const look = pairs.map((p) => `<span class="duo">${p.map(one).join("")}</span>`).join("") + free.map(one).join(""); box.hidden = !ids.length; $("meter").hidden = false; box.classList.toggle("bare", !w.crack);
    if (look !== kitLook) { kitLook = look; box.innerHTML = look; } box.setAttribute("aria-label", ids.length ? `Your powers: ${ids.map((id) => POWERS[id].name).join(", ")}` : ""); last.gauge = {}; tellMeter(); tellGauges(); measure();
  }
  function tellMeter() { const w = S.game.wild, u = w.need ? clamp(w.meter / w.need, 0, 1) : 0; if (Math.abs(u - (last.meter ?? -1)) > 0.01) { last.meter = u; $("meter").firstElementChild.style.transform = `scaleX(${u.toFixed(3)})`; $("meter").classList.toggle("full", u >= 1); } }
  function tellGauges() { const { game } = S, w = game.wild; for (const id of ["rocket", "home"]) if (w.powers[id]) { const price = game.price(id), u = price ? clamp((w.charge[id] || 0) / price, 0, 1) : 1; if (Math.abs(u - (last.gauge?.[id] ?? -1)) < 0.03 && u < 1) continue; if (last.gauge?.[id] === u) continue; (last.gauge ||= {})[id] = u; const el = $("kit").querySelector(`[data-id="${id}"]`); if (el) { el.querySelector("u b").style.transform = `scaleX(${u.toFixed(2)})`; el.classList.toggle("off", id === "home" && u < 1); el.classList.toggle("full", u >= 1); } } }
  // Whatever just worked jumps in the row, so that one learns who did it.
  function hop(id, how = "") {
    const el = $("kit").querySelector(`[data-id="${id}"]`); if (!el || calm || !often(`hop${id}`, 0.16)) return;
    if (how) { const b = el.getBoundingClientRect(), i = document.createElement("i"); i.className = "gone-pw"; i.innerHTML = icon(id, { broken: true }); i.style.cssText = `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`; document.body.append(i); i.animate([{ transform: "scale(1)" }, { transform: "scale(2.6) rotate(-8deg)", offset: 0.25 }, { transform: "scale(2.4) rotate(6deg) translateY(4px)", offset: 0.6, opacity: 1 }, { transform: "scale(1.6) rotate(40deg) translateY(90px)", opacity: 0 }], { duration: 800, easing: "ease-in" }).onfinish = () => i.remove(); return; }
    el.animate([{ transform: "scale(1)" }, { transform: "scale(1.42) rotate(-6deg)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 240, easing: "ease-out" });
  }

  // ---- one picture later
  function advance(dt) {
    const { game } = S, w = game.wild;
    if (stand > 0) stand = Math.max(0, stand - dt);
    if (flip) { flip.t += dt; if (!flip.done && flip.t >= flip.run) shatter(); if (flip.t > flip.long + 0.25) { flip = null; $("top").classList.remove("flip"); } }
    if (!$("combo").hidden && stand <= 0) { $("combo").hidden = true; $("top").classList.remove("dealing"); if (lesson) taught(); else S.say($("combo").querySelector("p").textContent, 5, false, 2400); }
    if (later && w && (later.t -= dt) <= 0) { later = null; if (!w.crack && Object.keys(w.powers).length && S.mode === "play" && !open) { S.teach(2); S.say("No crack left. Careful.", 7, true, 2000); } }
    for (const b of bits) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 900 * dt; b.a += b.va * dt; } bits = bits.filter((b) => b.t < b.long);
    for (const q of slabs) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 2300 * dt; q.a += q.va * dt; } slabs = slabs.filter((q) => q.t < 1.4 && q.y < S.high + 260);
    for (const q of bangs) q.t += dt; bangs = bangs.filter((q) => q.t < q.long); for (const q of extras) q.t += dt; extras = extras.filter((q) => q.t < q.long);
    if (!w) return; if (chain) { chain.t += dt; if (!w.chain) chain = null; } if (w.moon) moonAge += dt;
    if (asked && !open && stand <= 0 && game.choice) deal();
    if (open && game.choice && game.choice.wait <= 0) $("cards").classList.remove("shut"); if (open && game.choice && game.choice.wait <= Wild.TUNE.lock && $("cards").classList.contains("down")) { $("cards").classList.remove("down"); Sound.turnover(); }
    if (tellKitSoon && !lesson) tellKit(); tellGauges(); if (!open) dodge();
  }

  // ---- drawing, from far to near
  function drop(near) { const { c } = S; for (const q of slabs) if (q.near === near) { c.save(); c.translate(q.x, q.y); c.rotate(q.a); c.save(); c.translate(5, 8); trace(c, q.points); c.fillStyle = "rgba(5,2,8,.35)"; c.fill(); c.restore(); trace(c, q.points); c.fillStyle = q.colour; c.fill(); c.strokeStyle = "rgba(255,240,224,.5)"; c.lineWidth = 1.4; c.stroke(); c.restore(); } }
  function sky() { const { c, wide, high } = S; if (calm && flip) c.globalAlpha = clamp(flip.t / 0.4, 0, 1); c.drawImage(pane, 0, 0, wide, high); c.globalAlpha = 1; }
  const put = (name, x, y, turn = 0, sx = 1, sy = sx) => { const { c, scale } = S, { p, size } = sprites[name], q = size * scale; c.save(); c.translate(x, y); if (turn) c.rotate(turn); c.scale(sx, sy); c.drawImage(p, -q / 2, -q / 2, q, q); c.restore(); };
  // The moon, the bangs, falling sky and the stars of glass: behind the lanterns, and darker than every ring.
  function behind() {
    const { c, scale: s, game, X, Y, high } = S, w = game.wild; if (!w) return; if (w.moon) drawMoon(w.moon); drop(false);
    for (const st of w.stars) { if (st.gone) continue; const y = Y(st.y); if (y < -20 || y > high + 20) continue; const k = (st.x * 7 + st.y * 3) % 3 | 0, { p, size } = sprites[`star${k}`], q = size * s; c.drawImage(p, X(st.x) - q / 2, y - q / 2, q, q); }
    for (const q of bangs) {
      const u = clamp(q.t / q.long, 0, 1), e = 1 - (1 - u) ** 3, x = X(q.x), y = Y(q.y), r = q.r * s;
      if (!calm && u < 0.55) { const b = Math.min(q.r * 0.62, 118) * s * (0.55 + 0.45 * Math.min(1, u * 5)) * (u > 0.35 ? 1 - (u - 0.35) * 4 : 1); if (b > 1) { c.save(); c.translate(x, y); c.rotate(q.x); c.drawImage(bursts[q.colour], -b, -b, b * 2, b * 2); c.restore(); } }
      c.globalAlpha = 1 - u; c.strokeStyle = q.colour; c.lineWidth = Math.max(0.8, (q.small ? 3.4 : 7) * (1 - u)) * s; c.beginPath(); c.arc(x, y, Math.max(1, r * e), 0, TAU); c.stroke(); c.globalAlpha = 1;
    }
  }
  const moonAt = () => { const { wide, high, scale: s, left, game } = S, m = game.wild.moon, r = Math.min(W * s * 0.44, high * (high < 700 ? 0.19 : 0.23)), from = Math.max(high * 0.3, free + 38 + r), low = from + (Math.max(high * 0.57, from + high * 0.06) - from) * (1 - clamp(m.wait / m.long, 0, 1)), enter = calm ? 1 : clamp(moonAge / 0.7, 0, 1); return { r, x: left + W * s / 2, y: low * (1 - (1 - enter) ** 3) - r - (1 - enter) * 20 }; };
  let moonLast = null;
  function drawMoon(m) {
    const { c, scale: s } = S, { r, x, y } = moonAt(), u = 1 - m.left / m.all, k = r / 50; moonLast = { x, y, r };
    c.save(); c.translate(x - r, y - r); c.scale(k, k); paint(c, MOON);
    c.strokeStyle = HOT; c.lineWidth = 1.5; c.lineJoin = "miter"; MOONCRACKS.slice(0, Math.ceil(u * MOONCRACKS.length)).forEach((d) => c.stroke(path(d))); c.restore();
    const next = S.game.lantern(S.game.at + 1); number(String(m.left), x + (next && next.x > W / 2 ? -0.5 : 0.5) * r, Math.max(y + r * 0.86, floor() + 26 * s), // on its lower edge, below every word, on the side where the next lantern is not
      40 * s * (1 + 0.12 * Math.max(0, 1 - (S.clock - (rung.smash ?? 0)) * 6)), CREAM);
  }
  const MOON = [["#75586f", blob(50, 50, 51, 30, 0.012)], ["#3a2840", blob(50.4, 50.6, 49, 30, 0.012)], ["#4b3550", blob(48, 48, 44, 26, 0.02)], ["#38273f", blob(24, 30, 7) + blob(77, 66, 6) + blob(70, 18, 5) + blob(16, 58, 4)], ["#150b1b", "M20 40L45 50 42 58 21 52ZM80 39L55 50 58 58 80 51Z"], [HOT, blob(34, 51, 4) + blob(66, 51, 4)], ["#150b1b", "M27 66L38 71 50 73 62 71 74 65 70 74 58 80 42 80 31 75Z"], [CREAM, "M34 70.500L38 71.500 37 75ZM46 73L51 73 48.500 77ZM60 71.500L65 69.500 63.500 75Z"]];
  const MOONCRACKS = ["M50 0L46 14 53 24 48 36", "M100 44L84 42 76 48 66 42", "M2 40L14 44 22 38 31 42", "M80 10L70 20 72 30 60 38", "M12 80L24 72 26 62", "M90 78L78 72 74 62 64 60", "M48 36L38 34 30 24 18 20", "M53 24L64 20 68 10", "M50 100L54 88 48 82 50 64 44 58", "M66 42L54 46 48 36 40 46"];
  function moonAway(broken) {
    const m = moonLast; if (!m) return; const r = Core.rng(S.game.wild.moons * 7), n = broken ? 9 : 1;
    if (!broken || calm) return void S.ring((m.x - S.left) / S.scale, S.game.here.y + 200, "#ffb59a", 60, 200, 8, 0.5);
    for (let i = 0; i < n; i++) for (const [a, b] of [[0, 0.5], [0.5, 1]]) { const p = (q, k) => { const t = (q + r() * 0.12) / n * TAU; return [m.x + Math.cos(t) * m.r * k, m.y + Math.sin(t) * m.r * k]; }, points = a ? [p(i, a), p(i, b), p(i + 1, b), p(i + 1, a)] : [[m.x, m.y], p(i, b), p(i + 1, b)]; fall({ points, x: points.reduce((q, v) => q + v[0], 0) / points.length, y: points.reduce((q, v) => q + v[1], 0) / points.length }, i % 3 ? "#4b3550" : "#6a4d68", m.x, m.y, 1.5); }
  }
  // Around the lanterns: marks, bangs, glass in flight, the guests.
  function over() {
    const { c, scale: s, game, X, Y, high, clock } = S, w = game.wild; if (!w) return; const now = S.now;
    for (const m of w.foes) if (m.kind === "rock") {
      const l = game.lantern(m.i); if (!l) continue; const p = now(l), x = X(p.x), y = Y(p.y); if (y < -160 * s || y > high + 120) continue; const u = clamp(m.wait / m.long, 0, 1), q = 25 * s;
      c.fillStyle = `rgba(5,2,8,${0.5 * (1 - u)})`; c.beginPath(); c.arc(x, y, l.reach * s * (0.4 + 0.6 * (1 - u)), 0, TAU); c.fill();
      c.lineCap = "butt"; for (const [colour, wide, o] of [["#07030b", 12, 2.5], [HOT, 7.5, 0]]) { c.strokeStyle = colour; c.lineWidth = wide * s; c.beginPath(); c.moveTo(x - q + o, y - q + o); c.lineTo(x + q + o, y + q + o * 1.4); c.moveTo(x + q * 0.94 + o, y - q * 1.04 + o); c.lineTo(x - q * 1.03 + o, y + q * 0.96 + o * 1.4); c.stroke(); }
      c.strokeStyle = HOT; c.lineWidth = 3.4 * s; c.beginPath(); c.arc(x, y, (l.reach + 4 + 62 * u) * s, 0, TAU); c.stroke();
      if (m.wait < 0.5) put("rock", x + m.wait * 130 * s, y - m.wait * 980 * s, calm ? 0 : m.wait * 7);
    }
    for (const q of extras) extra(q);
    c.fillStyle = "#dff5ee"; for (const p of w.splinters) { const v = Math.hypot(p.vx, p.vy) || 1, x = X(p.x), y = Y(p.y), a = p.vx / v, b = -p.vy / v; c.globalAlpha = 0.4; c.beginPath(); c.moveTo(x - b * 3 * s, y + a * 3 * s); c.lineTo(x - a * 58 * s, y - b * 58 * s); c.lineTo(x + b * 3 * s, y - a * 3 * s); c.fill(); c.globalAlpha = 1; c.beginPath(); c.moveTo(x + a * 14 * s, y + b * 14 * s); c.lineTo(x - b * 5 * s, y + a * 5 * s); c.lineTo(x - a * 9 * s, y - b * 9 * s); c.lineTo(x + b * 5 * s, y - a * 5 * s); c.fill(); }
    for (const m of w.foes) {
      if (m.kind === "rock") continue; const p = m.px === undefined ? m : now(m), x = X(p.x), high_ = m.id ? floor() + 50 * s : -999, up = Y(p.y) < high_, y = up ? high_ : Y(p.y), flap = calm ? 0.8 : Math.sin(clock * (m.kind === "moth" ? 26 : 15) + m.x);
      if (m.kind === "moth") put("moth", x, y, calm ? 0 : Math.sin(clock * 5) * 0.2, m.sits ? 0.8 + 0.1 * flap : 0.75 + 0.35 * Math.abs(flap), 1); else {
        const away = m.id ? 1 : p.x > game.here.x ? 1 : -1; put("bird", x, y, 0, away, 1); if (!m.id || calm) put("wing", x, y - 5 * s, 0, away, calm ? 1 : 0.4 + 0.8 * flap);
        if (m.id) { const q = 30 * s; c.save(); c.translate(x - 26 * s - q, y - 4 * s); c.scale(q / 100, q / 100); paint(c, [["#07030b", SQUARE], [TILE[POWERS[m.id].kind], SQUARE]]); paint(c, PICTURES[m.id]); c.restore(); c.strokeStyle = HOT; c.lineWidth = 2.6 * s; c.beginPath(); c.arc(x, y, 34 * s, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(m.wait / 7, 0, 1)); c.stroke();
          if (up) { c.fillStyle = HOT; c.beginPath(); c.moveTo(x, y - 46 * s); c.lineTo(x + 9 * s, y - 35 * s); c.lineTo(x - 9 * s, y - 35.500 * s); c.fill(); } } // her lantern is still behind the score: she waits at the edge and points up
      }
    }
    if (w.twin) { const t = w.twin, p = now(t); for (let k = 1; k < 5; k++) S.shine("176,130,220", X(p.x - t.vx * 0.02 * k), Y(p.y - t.vy * 0.02 * k), (15 - 2 * k) * s, 0.5 - 0.1 * k); S.shine("176,130,220", X(p.x), Y(p.y), 34 * s, 0.8); c.save(); c.translate(X(p.x), Y(p.y)); c.rotate(Math.atan2(-t.vy, t.vx)); c.scale(1.3 * s, 1.3 * s * (t.vx < 0 ? -1 : 1)); Art.bug(c, "190,130,240", calm ? 0.3 : Math.sin(clock * 38), { body: "#2a1038", face: "#6b3f86", angry: true }); c.restore(); }
  }
  function extra(q) {
    const { c, scale: s, game, X, Y } = S, u = q.t / q.long, x = X(q.x), y = Y(q.y);
    if (q.kind === "dent") { const side = q.x < W / 2 ? 0 : W, d = side ? 1 : -1, deep = 22 * Math.cos(u * 9) * (1 - u); c.fillStyle = "#07040b"; c.beginPath(); c.moveTo(X(side), y - 74 * s); c.lineTo(X(side) + d * deep * 0.5 * s, y - 28 * s); c.lineTo(X(side) + d * deep * s, y); c.lineTo(X(side) + d * deep * 0.5 * s, y + 28 * s); c.lineTo(X(side), y + 74 * s); c.lineTo(X(side) + d * 40 * s, y); c.fill(); c.strokeStyle = CREAM; c.lineWidth = 2.4 * s; c.globalAlpha = 1 - u; c.beginPath(); c.moveTo(X(side), y); for (const [a, b] of [[16, -16], [30, -10], [46, -30]]) c.lineTo(X(side) - d * a * s, y + b * s); c.moveTo(X(side), y); for (const [a, b] of [[14, 14], [34, 18], [44, 40]]) c.lineTo(X(side) - d * a * s, y + b * s); c.stroke(); c.globalAlpha = 1; }
    if (q.kind === "egg") { c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y + 14 * u * s, 8 * s, 0, TAU); c.fill(); }
    if (q.kind === "sulk") { const l = game.lanterns.find((o) => Math.abs(o.x - q.x) < 1 && Math.abs(o.y - q.y) < 1); if (l && !l.dead) return; const k = s * (1 + 0.8 * u); c.globalAlpha = 1 - u * 0.5; c.drawImage(Art.lanterns.lit, x - 36 * k, y - 36 * k, 72 * k, 84 * k); c.globalAlpha = 1; }
    if (q.kind === "line") { c.fillStyle = LIME; c.globalAlpha = 1 - u; const v = Math.hypot(q.vx, q.vy); for (let k = 1; k < 14; k++) { c.beginPath(); c.arc(X(q.x + q.vx / v * k * 15), Y(q.y + q.vy / v * k * 15), 2.6 * s, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    if (q.kind === "thread") { const f = game.fly, l = game.here; if (!f.home) return; const p = S.now(f), a = X(l.x), b = Y(l.y), x1 = X(p.x), y1 = Y(p.y), n = 9; c.strokeStyle = "#07030b"; for (const [colour, wide] of [["#07030b", 6], [PINK, 3.4]]) { c.strokeStyle = colour; c.lineWidth = wide * s; c.lineJoin = "round"; c.beginPath(); c.moveTo(a, b); for (let k = 1; k < n; k++) { const o = (k % 2 ? 1 : -1) * 11 * (1 - u) * s, d = Math.hypot(x1 - a, y1 - b) || 1; c.lineTo(a + (x1 - a) * k / n - (y1 - b) / d * o, b + (y1 - b) * k / n + (x1 - a) / d * o); } c.lineTo(x1, y1); c.stroke(); } }
    if (q.kind === "table") { const k = q.t; put("table", x + 90 * k * s, y - (300 * k - 420 * k * k) * s, calm ? 0.5 : k * 9, 1.8); }
    if (q.kind === "dice") {
      const n = q.dice.length, roll = clamp(q.t / 0.15, 0, 1), side = 30 * s, below = Y(q.y) + 66 * s, fade = clamp((q.long - q.t) / 0.25, 0, 1);
      q.dice.forEach((v, i) => { const px = X(q.x) + (i - (n - 1) / 2) * 38 * s * roll, py = below - Math.sin(roll * Math.PI) * 26 * s - (1 - roll) * 40 * s; c.save(); c.globalAlpha = fade; c.translate(clamp(px, 24, S.wide - 24), py); c.rotate((calm ? 0 : (1 - roll) * 6) + (i % 2 ? 0.14 : -0.12)); c.fillStyle = "rgba(7,3,11,.5)"; c.fillRect(-side / 2 + 3, -side / 2 + 4, side, side); c.fillStyle = v === 6 ? GOLD : v === 1 ? "#ff8a6a" : CREAM; c.fillRect(-side / 2, -side / 2, side, side); c.fillStyle = INK; const show = roll < 1 && !calm ? 1 + Math.floor(q.t * 60 + i) % 6 : v; for (const [a, b] of PIPS[show]) { c.beginPath(); c.arc(a * side * 0.27, b * side * 0.27, side * 0.095, 0, TAU); c.fill(); } c.restore(); });
    }
  }
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  // What the firefly itself carries: a lit fuse, or the whole fire. Drawn in its own measure, looking right.
  function gear() {
    const { c, game, clock } = S, w = game.wild; if (!w) return; const j = calm ? 0 : Math.sin(clock * 47);
    if (w.rocket) for (const [colour, long, wide] of [["#e0482c", 46, 7.5], [ORANGE, 34, 5.4], [CREAM, 19, 3.2]]) { c.fillStyle = colour; c.beginPath(); c.moveTo(-9, -wide); c.lineTo(-9 - long * 0.5, -wide * (0.8 + 0.2 * j)); c.lineTo(-9 - long - 5 * j, 0); c.lineTo(-9 - long * 0.5, wide * (0.8 - 0.2 * j)); c.lineTo(-9, wide); c.fill(); }
    else if (game.ready("rocket")) { c.strokeStyle = "#e8c79a"; c.lineWidth = 1.7; c.beginPath(); c.moveTo(-12, 0); c.quadraticCurveTo(-17, 4, -21, 0); c.stroke(); S.shine("255,170,60", -21, 0, 11 + 2.5 * j, 1); c.fillStyle = CREAM; c.fill(path(FIZZ)); }
  }
  const FIZZ = burst(-21, 0, 4.4, 5, 0.4);
  function front() {
    const { c, scale: s, game, X, Y, wide, high } = S, w = game.wild;
    if (bits.length) { // one path for each colour
      const by = {}; for (const b of bits) (by[b.colour] ||= []).push(b);
      for (const colour in by) { c.fillStyle = colour; c.beginPath(); for (const b of by[colour]) { const k = s * Math.min(1, (b.long - b.t) * 5), q = Math.cos(b.a) * k, z = Math.sin(b.a) * k, x = X(b.x), y = Y(b.y), p = b.p; c.moveTo(x + p[0] * q - p[1] * z, y + p[0] * z + p[1] * q); c.lineTo(x + p[2] * q - p[3] * z, y + p[2] * z + p[3] * q); c.lineTo(x + p[4] * q - p[5] * z, y + p[4] * z + p[5] * q); c.closePath(); } c.fill(); }
    }
    if (chain && !open && !S.shouting) { /* the name of a burst has the place to itself */ const l = game.here, k = Math.min(1, 0.62 + chain.n / 70) * (calm ? 1 : 1 + 0.35 * Math.max(0, 1 - chain.t * 7)); number(`x${chain.n}`, X(chain.x), isLow() ? high * 0.7 + 62 * s : Math.min(Y(l.y) + 148 * s, high - (X(chain.x) > S.wide - 160 ? ($("burst").classList.contains("new") ? 190 : 124) : 30 * s)), 46 * s * k, chain.n >= 25 ? "#ff8a4c" : CREAM, 1, 62 * s); }
  }
  // Over everything on the canvas: the old sky coming down, the big number, and the dark behind the cards.
  function top() {
    const { c, scale: s, wide, high } = S;
    if (open || !$("combo").hidden) { c.fillStyle = "rgba(8,3,12,.5)"; c.fillRect(0, 0, wide, high); }
    drop(true);
    if (!flip) return; const t = flip.t, end = flip.long;
    if (!flip.done) { // the crack runs, faster and faster
      const u = clamp(t / flip.run, 0, 1), reach = 0.1 + 0.9 * u * u; c.lineJoin = "miter"; for (const [colour, wide_, o] of [["rgba(6,20,26,.6)", 5, 2], ["#fff6e6", 2.4, 0]]) { c.strokeStyle = colour; c.lineWidth = wide_; c.beginPath(); for (const cell of cells) { const [a, b] = [cell.points[0], cell.points[1]], da = Math.hypot(a[0] - flip.x, a[1] - flip.y), db = Math.hypot(b[0] - flip.x, b[1] - flip.y), far = reach * Math.hypot(wide, high) * 0.8; if (da > far) continue; const k = db > far ? (far - da) / (db - da) : 1; c.moveTo(a[0] + o, a[1] + o); c.lineTo(a[0] + (b[0] - a[0]) * k + o, a[1] + (b[1] - a[1]) * k + o); if (k === 1 && cell.points.length > 3 && far > db * 1.15) c.lineTo(cell.points[2][0] + o, cell.points[2][1] + o); } c.stroke(); }
      return;
    }
    const q = t - flip.run, away = clamp((t - end) / 0.18, 0, 1);
    if (q < 0.09 && !calm) { c.fillStyle = `rgba(255,246,230,${0.75 * (1 - q / 0.09)})`; c.fillRect(0, 0, wide, high); }
    const say = (text, size, y, from, turn, colour) => { const p = q - from; if (p < 0) return; const g = Paper.print(text, size, colour, { back: INK }), fits = Math.min(1, wide * 0.95 / g.w), k = fits * (calm ? 1 : 1 + 0.9 * Math.max(0, 1 - p / 0.1)); c.save(); c.globalAlpha = Math.min(1, p / 0.05) * (1 - away); c.translate(wide / 2, y); c.rotate(turn); c.scale(k, k); c.drawImage(g.p, -g.w / 2, -g.h / 2, g.w, g.h); c.restore(); };
    const line = Math.round(clamp(high * 0.05, 26, 40)), y = high * 0.34;
    if (!open) { say("Oh. The sky is glass.", line, y, 0.05, 0.015, CREAM); say("And you are the stone.", line, y + line * 1.3, 0.5, -0.02, LIME); }
  }
  // Where a tap leads, off the walls and by the twin: shown in the first two flights with such a power.
  function guide() {
    const { c, scale: s, game, X, Y } = S, f = game.fly; if (f.mode !== "orbit" || f.home || open || stand > 0 || game.choice || game.ready("rocket")) return;
    const a = game.aim(), p = game.plan(), v = game.here.speed, long = p.lands ? p.t * v : 330, from = S.now(f); let x = from.x, y = from.y, vx = p.twin ? -a.x : a.x, left = game.bounces;
    for (let d = 12; d < long; d += 12) { x += vx * 12; y += a.y * 12; if (left > 0 && ((x < 4 && vx < 0) || (x > W - 4 && vx > 0))) { vx = -vx; left--; } const r = (p.lands ? 3.2 : 1.8) * s; c.fillStyle = "rgba(7,3,11,.5)"; c.beginPath(); c.arc(X(x), Y(y), r + 1.3 * s, 0, TAU); c.fill(); c.fillStyle = p.lands ? (p.twin ? "#c79bee" : LIME) : "rgba(255,241,210,.5)"; c.beginPath(); c.arc(X(x), Y(y), r, 0, TAU); c.fill(); }
  }

  // ---- the page after a flight: what was carried, and what got broken on the way
  function haul(box, had) {
    const w = S.game.wild, ids = [...had], held = ids.filter((id) => w.powers[id]), lost = ids.filter((id) => !w.powers[id]), show = [...held, ...lost].slice(0, 8);
    box.innerHTML = show.map((id) => `<i title="${POWERS[id].name}">${icon(id, w.powers[id] ? { shiny: w.powers[id] > 1 } : { broken: true })}</i>`).join(""); box.setAttribute("aria-label", `Still carried: ${held.map((id) => POWERS[id].name).join(", ") || "nothing"}. Broken or gone: ${lost.map((id) => POWERS[id].name).join(", ") || "nothing"}.`);
  }

  function link(stage) {
    S = stage; cards = [...$("cards").querySelectorAll(".card")];
    document.body.insertAdjacentHTML("beforeend", '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><clipPath id="half-a"><path d="M-20 -20H58L44 22 60 40 38 60 54 78 44 120H-20Z"/></clipPath><clipPath id="half-b"><path d="M130 -20H58L44 22 60 40 38 60 54 78 44 120H130Z"/></clipPath></defs></svg>');
    addEventListener("pointerdown", () => { if (open && S.game.choice) S.game.hush(); }, true);
    // A finger must come down on a card that already lies open. A tap left over from the flight never counts.
    for (const b of $("luck").children) { let down = false; b.addEventListener("pointerdown", () => { down = open && !!S.game.choice && S.game.choice.wait <= 0; }); b.addEventListener("click", (e) => { if ((down || e.detail === 0) && S.free(e)) push(b.dataset.luck); down = false; }); }
    cards.forEach((el, n) => { let down = false; el.addEventListener("pointerdown", () => { down = open && !!S.game.choice && S.game.choice.wait <= 0; }); el.addEventListener("click", (e) => { const keys = e.detail === 0; if ((down || keys) && S.free(e)) take(n); down = false; }); });
    addEventListener("keydown", (e) => { const n = "123".indexOf(e.key); if (!open || e.repeat || !S.free(e)) return; if (S.game.choice?.wait > 0) S.game.hush(); else if (n >= 0 && e.key) take(n); });
  }
  return { link, bake, reset, resume, fit, hear, advance, sky, behind, over, front, top, guide, gear, haul, icon, take,
    get stand() { return stand; }, get cracking() { return !!flip && !flip.done; }, get open() { return open; }, get isUp() { return !whole(); }, get fading() { return calm && !!flip && flip.t < 0.4; } };
})();
