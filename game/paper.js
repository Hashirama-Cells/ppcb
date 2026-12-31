// Cut paper for everything that is not the flight: pages, buttons, letters, the title and the picture of a climb.
// One light, up on the left. So every piece has a bright edge there and throws a hard shadow down to the right.
const Paper = (() => {
  const TAU = Math.PI * 2, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const line = (points) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
  const hash = (word) => { let h = 7; for (const ch of word) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h; };

  // ---- letters cut with scissors. 200 units to the line, the foot of the letter at 0. Outlines after Grandstander (Open Font License).
  const LETTERS = { "0": "109|54 3 35 -1 19 -17 10 -40 7 -72 10 -99 19 -118 35 -130 54 -134 73 -130 88 -116 97 -95 100 -65 97 -36 87 -15 72 -1|54 -34 63 -44 66 -70 63 -93 54 -100 46 -93 42 -71 45 -42", "1": "81|56 -32 71 -30 69 -1 7 1 7 -28 23 -30 26 -88 17 -78 0 -104 28 -131 55 -129", "2": "100|87 -41 91 -3 10 2 5 -34 40 -71 53 -97 45 -99 29 -84 2 -103 13 -118 49 -136 65 -135 80 -127 88 -109 86 -84 76 -64 53 -38", "3": "103|48 0 20 -6 4 -24 36 -39 45 -30 58 -33 53 -49 28 -54 26 -68 25 -80 45 -86 51 -99 41 -102 26 -92 3 -114 24 -129 49 -133 70 -129 84 -114 86 -91 67 -74 87 -61 94 -40 82 -12", "4": "110|100 -29 84 -29 85 -2 59 1 49 1 52 -27 11 -23 6 -54 54 -132 87 -134 85 -59 99 -59|60 -94 38 -56 56 -58", "5": "114|0 -25 26 -48 37 -37 52 -32 65 -37 71 -49 69 -62 61 -67 50 -65 44 -58 11 -57 7 -120 90 -133 96 -103 47 -98 47 -87 72 -94 96 -79 105 -46 94 -18 72 -3 47 0 19 -8", "6": "115|88 -112 60 -98 43 -75 70 -84 96 -76 106 -53 101 -24 89 -10 72 -1 52 1 32 -4 16 -19 8 -41 8 -69 18 -97 40 -124 71 -140|47 -50 45 -40 52 -33 64 -33 72 -40 66 -54", "7": "101|47 5 5 -8 27 -57 54 -98 11 -89 8 -126 93 -138 98 -107 64 -44", "8": "124|62 1 18 -10 7 -23 4 -38 9 -56 27 -71 9 -90 12 -116 32 -132 63 -137 88 -132 104 -117 105 -88 89 -69 106 -59 112 -38 108 -22 97 -10|59 -31 74 -36 73 -49 58 -52 45 -47 45 -36|59 -87 68 -91 71 -101 65 -107 54 -108 45 -95", "9": "107|92 -3 48 0 65 -54 50 -49 30 -51 6 -70 2 -85 5 -106 25 -130 47 -136 69 -135 84 -127 96 -113 103 -72|54 -108 38 -99 39 -88 46 -82 58 -83 65 -92 64 -104", "A": "121|42 2 0 0 31 -131 99 -132 116 -1 73 2 73 -31 48 -29|53 -64 72 -65 71 -100 59 -99", "B": "117|8 -3 11 -128 66 -130 90 -124 100 -112 101 -94 94 -81 79 -74 97 -69 108 -57 110 -38 104 -20 91 -9 71 -2|48 -37 69 -40 73 -51 48 -54|47 -86 65 -88 68 -98 46 -101", "C": "114|112 -21 89 -5 65 1 40 -2 18 -17 5 -42 3 -71 9 -100 23 -119 40 -129 65 -133 86 -128 104 -116 110 -107 80 -83 68 -97 53 -94 46 -61 54 -41 69 -40 84 -50", "D": "120|14 3 3 -130 58 -132 92 -123 106 -108 114 -81 114 -49 105 -22 76 -3|51 -38 67 -42 74 -57 69 -85 55 -98 47 -98", "E": "96|82 2 8 -3 8 -125 86 -133 84 -101 47 -96 47 -85 79 -86 78 -52 46 -54 45 -41 85 -40", "F": "95|54 0 11 -2 7 -130 88 -128 89 -94 45 -96 46 -85 79 -82 79 -50 49 -52", "G": "127|68 5 42 0 23 -14 10 -35 6 -59 9 -88 19 -111 36 -127 59 -134 92 -128 114 -111 82 -85 68 -95 53 -90 46 -63 52 -38 68 -30 82 -38 82 -42 62 -45 64 -73 117 -65 119 -54 117 -32 106 -12 90 1", "H": "109|9 0 6 -128 45 -130 45 -80 63 -81 64 -130 104 -130 99 -1 63 0 63 -47 47 -47 48 -2", "I": "59|47 2 10 1 10 -131 48 -132", "K": "112|8 3 3 -130 42 -130 44 -81 73 -133 106 -112 76 -68 110 -16 75 1 52 -44 46 -41 49 -1", "L": "96|6 -3 6 -128 51 -129 46 -43 89 -44 91 -5", "M": "149|8 -1 11 -124 60 -126 79 -52 74 -52 94 -125 138 -123 138 -1 102 -2 105 -61 85 -3 61 -3 46 -71 47 -1", "N": "128|51 1 9 -2 8 -126 48 -124 84 -57 81 -124 118 -121 116 0 81 -1 49 -62", "O": "135|67 5 42 2 22 -12 9 -32 4 -64 8 -91 21 -113 41 -127 67 -132 92 -128 112 -115 125 -94 130 -64 125 -35 113 -14 92 1|68 -35 85 -44 93 -67 88 -90 71 -99 52 -91 44 -67 49 -43", "P": "101|5 0 9 -126 54 -129 83 -122 97 -97 91 -64 72 -50 47 -49 45 1|46 -81 62 -84 62 -98 45 -100", "R": "109|10 2 3 -130 61 -133 90 -126 101 -114 104 -96 98 -79 85 -65 108 -9 70 2 54 -57 47 -56 51 0|44 -85 65 -89 68 -101 42 -104", "S": "115|56 2 24 -5 2 -24 28 -46 50 -30 67 -33 64 -47 20 -71 7 -92 8 -108 17 -122 56 -135 83 -130 104 -116 82 -93 58 -105 45 -99 96 -70 108 -43 94 -12", "T": "104|6 -97 3 -131 99 -131 96 -98 71 -99 77 -1 35 1 33 -98", "W": "134|77 2 65 -45 69 -47 54 0 9 -2 2 -136 46 -134 40 -43 53 -109 82 -109 93 -36 87 -35 94 -135 133 -139 116 -2", "Y": "107|40 -58 1 -125 40 -132 56 -97 73 -131 110 -119 75 -61 76 -2 38 -2", "a": "130|50 2 27 -2 12 -11 6 -24 7 -45 28 -63 56 -67 75 -63 73 -69 54 -77 34 -68 4 -87 35 -105 75 -106 101 -86 110 -33 121 -32 132 -5 105 0 87 -14 74 -3|58 -27 77 -33 77 -40 46 -39 46 -31", "b": "120|9 0 5 -138 42 -145 44 -79 69 -91 97 -85 112 -63 112 -31 103 -12 87 -2 65 -1 48 -11 48 2|46 -38 74 -37 77 -55 68 -60 53 -57 46 -50", "c": "103|99 -21 84 -7 64 0 41 0 22 -8 9 -23 2 -47 4 -73 14 -91 46 -109 67 -108 84 -100 96 -85 69 -71 60 -78 46 -76 39 -68 39 -53 52 -39 73 -50", "d": "120|74 0 74 -12 46 0 18 -9 5 -31 5 -62 14 -81 31 -93 57 -95 75 -85 80 -146 112 -142 108 1|53 -36 72 -43 73 -58 54 -64 42 -59 40 -43", "e": "112|105 -15 89 -3 64 1 40 -1 20 -11 9 -27 5 -44 8 -69 18 -88 34 -101 52 -106 76 -105 95 -95 106 -77 106 -49 43 -46 59 -35 82 -44|45 -70 73 -72 69 -80 58 -83", "f": "90|22 2 16 -42 6 -38 2 -65 2 -72 14 -75 16 -109 40 -133 78 -132 91 -121 77 -98 72 -90 56 -97 50 -88 51 -81 74 -80 75 -48 56 -47 64 0", "g": "123|66 -27 35 -32 14 -48 9 -76 27 -97 75 -105 94 -100 108 -86 113 -64 106 -43 91 -32|62 50 30 46 12 36 4 17 8 0 24 -13 45 -19 86 -21 108 -13 118 7 112 31 93 45|63 26 79 22 79 11 45 10 46 22|37 -8 12 -23 13 -34 23 -43 48 -32 42 -24 52 -20|63 -57 75 -60 76 -72 67 -77 52 -75 49 -62|106 -78 84 -97 106 -119 123 -96", "h": "112|44 1 5 0 5 -140 41 -144 48 -80 64 -89 83 -91 99 -86 106 -74 104 -1 67 -1 72 -48 63 -58 47 -49", "i": "61|47 0 7 0 13 -90 49 -91|32 -102 14 -108 7 -122 12 -138 29 -146 45 -142 54 -126 49 -110", "j": "72|65 -25 58 23 38 47 -2 52 -23 44 -36 29 -38 22 0 7 8 18 19 13 23 -27 14 -86 56 -88|28 -145 47 -138 54 -122 46 -105 28 -97 10 -103 3 -120 10 -138", "k": "116|79 6 51 -30 44 -25 43 2 4 2 11 -145 49 -143 46 -66 93 -103 114 -74 79 -50 116 -8", "l": "65|67 -4 30 4 16 -1 8 -12 4 -41 8 -143 44 -143 40 -38 45 -30 55 -35", "m": "186|10 1 8 -98 46 -103 46 -88 59 -101 80 -103 93 -96 100 -81 119 -100 143 -104 160 -99 171 -87 178 -56 178 1 139 1 144 -54 141 -66 134 -71 124 -66 119 -55 114 1 79 1 77 -58 66 -72 48 -59 51 1", "n": "133|46 1 7 0 10 -103 50 -103 50 -88 76 -105 107 -101 117 -90 122 -71 121 0 81 0 87 -56 82 -67 72 -71 49 -60", "o": "117|60 2 36 -2 19 -12 9 -29 5 -57 11 -79 24 -95 66 -106 86 -100 101 -87 111 -44 107 -25 96 -10|59 -34 71 -39 77 -53 73 -70 61 -77 48 -72 43 -57 47 -40", "p": "123|4 46 8 -102 45 -107 46 -91 71 -106 101 -102 112 -90 118 -68 111 -27 98 -13 80 -6 60 -7 44 -14 42 42|65 -44 81 -55 80 -68 72 -74 57 -74 46 -66 46 -52", "r": "85|41 -90 60 -106 85 -105 78 -65 61 -67 47 -58 54 -1 12 1 3 -101 37 -107", "s": "99|49 8 23 4 1 -7 19 -40 43 -26 57 -28 17 -58 8 -79 19 -103 54 -113 91 -101 75 -74 58 -84 44 -80 84 -53 94 -27 80 -2", "t": "96|95 -9 78 2 57 5 39 0 27 -12 22 -31 24 -81 1 -78 -2 -108 23 -113 22 -140 58 -143 59 -115 87 -116 88 -85 58 -83 57 -42 63 -29 76 -35", "u": "118|69 -96 109 -97 108 -37 99 -16 85 -1 68 6 43 5 25 -5 12 -26 7 -101 47 -99 47 -48 58 -30 66 -33 70 -46", "v": "101|63 -109 98 -100 93 -82 68 -4 35 -4 0 -101 33 -109 51 -46", "w": "152|44 -1 23 -7 9 -27 5 -59 7 -106 43 -104 41 -52 49 -37 58 -54 58 -104 91 -104 93 -46 101 -33 111 -49 112 -104 146 -103 146 -45 132 -12 114 -3 91 -3 77 -14 71 -33 79 -32 70 -12", "x": "114|25 4 0 -21 35 -57 0 -96 27 -117 56 -80 79 -116 111 -99 78 -56 108 -16 79 2 55 -29", "y": "108|46 53 20 49 -5 37 12 6 36 16 53 17 64 8 69 -14 41 -4 16 -17 5 -46 5 -96 43 -96 41 -54 51 -39 64 -53 67 -96 100 -94 100 -8 94 21 75 45", "z": "107|97 0 4 -1 6 -28 50 -77 6 -76 8 -106 96 -104 97 -79 52 -32 99 -33", "!": "71|49 -47 15 -49 10 -147 57 -145|33 3 16 -4 9 -18 14 -34 30 -41 48 -37 57 -23 52 -5", "+": "105|100 -54 3 -57 1 -90 102 -90|71 -118 71 -26 37 -27 32 -117", "'": "46|39 -138 35 -97 13 -97 5 -144 39 -145", ".": "48|14 2 4 -10 9 -31 29 -37 43 -23 40 -4 27 4", ",": "50|8 26 14 0 4 -11 9 -32 29 -38 44 -24 41 0 27 24", "Q": "139|67 5 42 2 22 -12 9 -32 4 -64 8 -91 21 -113 41 -127 67 -132 92 -128 112 -115 125 -94 130 -64 125 -38 117 -20 134 0 108 20 90 1|68 -35 74 -40 62 -54 84 -66 91 -58 93 -67 88 -90 71 -99 52 -91 44 -67 49 -43", "U": "118|8 -129 48 -131 46 -52 58 -36 70 -40 74 -54 72 -130 111 -128 112 -46 101 -16 80 0 54 4 28 -5 12 -24 6 -50", "V": "117|0 -128 41 -133 60 -62 76 -131 116 -126 80 0 40 2", "J": "90|44 -131 84 -129 82 -42 73 -15 53 0 28 1 9 -13 0 -38 30 -51 37 -39 46 -43", ":": "50|14 1 5 -12 10 -31 30 -36 44 -22 41 -4 28 4|15 -64 6 -78 12 -96 31 -101 45 -87 41 -68 28 -61" };
  const cut = (ch) => { const [wide, ...parts] = LETTERS[ch].split("|"); return { wide: +wide, parts: parts.map((p) => { const n = p.trim().split(" ").map(Number), out = []; for (let i = 0; i < n.length; i += 2) out.push([n[i], n[i + 1]]); return out; }) }; };
  const known = new Map(), letter = (ch) => { if (!known.has(ch)) known.set(ch, cut(ch)); return known.get(ch); };
  const put = (parts, x, y, size, turn) => { const a = Math.cos(turn) * size, b = Math.sin(turn) * size; return parts.map((p) => line(p.map(([u, v]) => [x + u * a - v * b, y + u * b + v * a]))).join(""); };
  // Every word is one small picture, so that long lines still wrap. The real text stays there for screen readers.
  function word(text) {
    const r = Core.rng(hash(text)); let x = 6, d = "";
    for (const ch of text) { const l = letter(LETTERS[ch] ? ch : "o"); d += put(l.parts, x + 2, (r() - 0.5) * 7, 1, (r() - 0.5) * 0.07); x += l.wide + 3; }
    return `<svg class="word" viewBox="0 -160 ${x + 10} 226" style="width:${((x + 10) / 200).toFixed(3)}em" aria-hidden="true"><path class="fall" d="${d}"/><path class="thick" d="${d}"/><path class="top" d="${d}"/></svg>`;
  }
  function write(el, text) {
    if (el.dataset.says === text) return; el.dataset.says = text;
    const said = document.createElement("span"); said.className = "said"; said.textContent = text;
    el.innerHTML = text.split(" ").filter(Boolean).map(word).join(""); el.prepend(said);
  }

  // The same letters for the flight, cut once and then copied: news over a lantern, and the sign for the first flight.
  // Lines are parted by "\n". hot: this one word is lime. board: they stand on a small sign with a cream edge.
  const prints = new Map();
  function print(text, size, colour, { hot = "", board = false, back = "#0b2f36" } = {}) {
    const name = `${text} ${size} ${colour} ${board ? 1 : back}`; if (prints.has(name)) return prints.get(name);
    if (prints.size > 24) prints.delete(prints.keys().next().value);
    const u = size / 200, r = Core.rng(hash(text)), parts = [], lines = text.split("\n"); let far = 0;
    const rows = lines.map((row, n) => { let x = 0; for (const w of row.split(" ")) { let d = ""; for (const ch of w) { const l = letter(LETTERS[ch] ? ch : "o"); d += put(l.parts, x + 2, n * 190 + (r() - 0.5) * 7, 1, (r() - 0.5) * 0.07); x += l.wide + 3; } parts.push({ d, n, colour: w === hot ? "#d8f56a" : colour }); x += 38; } far = Math.max(far, x - 41); return x - 41; });
    const room = board ? 20 : size * 0.2 + 3, w = Math.ceil(far * u + room * 2), h = Math.ceil(((lines.length - 1) * 190 + 165) * u + room * 1.6), p = document.createElement("canvas"), q = Math.min(2.5, (devicePixelRatio || 1) * 1.25); p.width = w * q; p.height = h * q;
    const g = p.getContext("2d"); g.scale(q, q); g.lineJoin = "round";
    if (board) { const a = line(sheet(w - 8, h - 9, 11, 2, 21)); g.translate(1, 1); fill(g, "rgba(3,21,27,.4)", a, 4, 6); fill(g, "#b9a67f", a, 1.2, 2.8); fill(g, "#f3e6c8", a); const b = line(sheet(w - 19, h - 20, 8, 1.6, 22)); fill(g, "#0f3b44", b, 5.5, 5.5); g.save(); g.translate(-4, -4); }
    g.translate(room, room * 0.8 + 140 * u);
    const each = (paint) => { for (const t of parts) { g.save(); g.scale(u, u); g.translate((far - rows[t.n]) / 2, 0); paint(t, new Path2D(t.d)); g.restore(); } };
    if (!board) { each((t, d) => { g.translate(9, 17); g.lineWidth = 20; g.strokeStyle = g.fillStyle = "rgba(3,21,27,.4)"; g.fill(d); }); each((t, d) => { g.translate(2, 5); g.lineWidth = 27; g.strokeStyle = g.fillStyle = back; g.stroke(d); g.fill(d); }); }
    each((t, d) => { g.fillStyle = t.colour; g.fill(d); });
    if (board) g.restore();
    const made = { p, w, h }; prints.set(name, made); return made;
  }

  // ---- pieces of paper behind buttons and pages
  function sheet(w, h, r, wob, seed) { // straight snips, corners taken off in three
    const q = Core.rng(seed), out = [], k = Math.min(r, w / 2, h / 2), j = () => q() * wob;
    const side = (x0, y0, x1, y1, nx, ny) => { const long = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(long / 64)); for (let i = 0; i <= n; i++) { const t = i / n, in_ = i % n ? j() : j() * 0.4; out.push([x0 + (x1 - x0) * t + nx * in_, y0 + (y1 - y0) * t + ny * in_]); } };
    const c = k * 0.3;
    side(k, 0, w - k, 0, 0, 1); out.push([w - c, c]); side(w, k, w, h - k, -1, 0); out.push([w - c, h - c]); side(w - k, h, k, h, 0, -1); out.push([c, h - c]); side(0, h - k, 0, k, 1, 0); out.push([c, c]);
    return out;
  }
  const ribbon = (w, h) => [[0, 2], [w * 0.4, 0], [w, 1.5], [w - h * 0.24, h * 0.52], [w - 1, h], [w * 0.55, h - 1.5], [1, h - 0.5], [h * 0.24, h * 0.5]];
  const round = (w, h, seed, n = 13) => { const q = Core.rng(seed); return Array.from({ length: n }, (_, i) => { const a = (i + q() * 0.35) / n * TAU, m = n > 20 ? 0.99 + q() * 0.01 : 0.97 + q() * 0.03; return [w / 2 + Math.cos(a) * w / 2 * m, h / 2 + Math.sin(a) * h / 2 * m]; }); };
  function ticket(w, h, seed) { // a bite out of each end
    const p = sheet(w, h, 5, 1.2, seed), bite = Math.min(9, h * 0.17), right = p.findIndex(([x, y]) => x > w * 0.9 && y > h / 2), mid = h / 2;
    p.splice(right, 0, [w, mid - bite], [w - bite * 0.8, mid - bite * 0.5], [w - bite * 0.8, mid + bite * 0.5], [w, mid + bite]);
    const left = p.findIndex(([x, y], i) => i > right + 5 && x < w * 0.1 && y < h / 2);
    p.splice(left, 0, [0, mid + bite], [bite * 0.8, mid + bite * 0.5], [bite * 0.8, mid - bite * 0.5], [0, mid - bite]); return p;
  }
  function flag(w, h, seed) { const p = sheet(w, h, 3, 1, seed), at = p.findIndex(([x, y]) => x > w * 0.9 && y > h * 0.5); p.splice(at, 0, [w - h * 0.28, h / 2]); return p; }
  function teeth(w, h) { const n = Math.round(w / 13), p = []; for (let i = 0; i <= n * 2; i++) p.push([w * i / n / 2, i % 2 ? 0 : 6]); for (let i = n * 2; i >= 0; i--) p.push([w * i / n / 2, i % 2 ? h : h - 6]); return p; }
  const SHAPES = { page: (w, h, s) => sheet(w, h, 13, 2.4, s), slab: (w, h, s) => sheet(w, h, 13, 2.4, s), chip: (w, h, s) => sheet(w, h, 9, 1.8, s), disc: (w, h, s) => round(w, h, s), ticket, ribbon, slip: teeth };
  let nth = 0;
  function dress(el) {
    const kind = el.dataset.cut, seed = 11 + nth++ * 7, box = document.createElementNS("http://www.w3.org/2000/svg", "svg"); let was = "";
    box.setAttribute("class", "cut"); box.setAttribute("aria-hidden", "true"); el.append(box);
    const lay = () => {
      const w = el.offsetWidth, h = el.offsetHeight; if (!w || !h || was === `${w} ${h}`) return; was = `${w} ${h}`;
      const d = line(SHAPES[kind](w, h, seed));
      box.innerHTML = `${kind === "page" ? `<g class="under"><path class="shade" d="${d}"/><path class="side" d="${d}"/></g>` : ""}<path class="shade" d="${d}"/><path class="side" d="${d}"/><path class="rim" d="${d}"/><path class="face" d="${d}"/><path class="grain" fill="url(#grain)" d="${d}"/>`;
    };
    if (window.ResizeObserver) new ResizeObserver(lay).observe(el); else addEventListener("resize", lay);
    lay();
  }
  // The grain of the paper: one small picture for all pieces.
  const grain = document.createElement("canvas"); grain.width = grain.height = 128;
  { const g = grain.getContext("2d"), r = Core.rng(3), spot = g.createImageData(128, 128); for (let i = 0; i < 128 * 128; i++) { const v = r(); spot.data.fill(v > 0.5 ? 255 : 0, i * 4, i * 4 + 3); spot.data[i * 4 + 3] = Math.abs(v - 0.5) * 30; } g.putImageData(spot, 0, 0);
    for (let i = 0; i < 46; i++) { const x = 8 + r() * 112, y = 8 + r() * 112, a = r() * TAU, l = 3 + r() * 6; g.strokeStyle = i % 2 ? "rgba(255,255,255,.14)" : "rgba(40,20,0,.10)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.6) * l * 1.5, y + Math.sin(a + 0.6) * l * 1.5); g.stroke(); } }

  // ---- fir trees and a row of them
  function fir(x, y, h, w, lean = 0) { const L = [], R = []; for (let k = 1; k <= 4; k++) { const b = y - h + h * 0.25 * k, s = w * (0.2 + 0.2 * k) / 2; if (k > 1) { const u = b - h * 0.22, q = s * 0.42; L.push([x - q, u]); R.push([x + q, u]); } L.push([x - s, b]); R.push([x + s, b + h * 0.012 * (k % 2 ? 1 : -1)]); } return [[x + lean, y - h], ...R, ...L.reverse()]; }
  function firs(x0, x1, y, n, low, more, seed) { const r = Core.rng(seed); return Array.from({ length: n }, (_, i) => { const h = low + r() * r() * more; return line(fir(x0 + (x1 - x0) * (i + 0.15 + r() * 0.7) / n, y + r() * 5, h, h * (0.5 + r() * 0.14), (r() - 0.5) * 3)); }).join(""); }

  // ---- the title: letters standing in the forest like a pop-up page, a lantern in the D, and the way your firefly has flown
  function title(el) {
    const place = [["D", 22, 122, 0.78, -0.07, "#ff8a5c"], ["u", 116, 116, 0.73, 0.05, "#ff9b66"], ["s", 189, 118, 0.72, -0.05, "#ffae74"], ["k", 256, 117, 0.75, 0.06, "#ffc184"], ["f", 141, 222, 0.76, -0.06, "#d8f56a"], ["l", 208, 220, 0.76, 0.03, "#d8f56a"], ["y", 257, 213, 0.77, -0.03, "#d8f56a"]];
    const piece = ([ch, x, y, size, turn, colour], i) => {
      const { parts } = letter(ch), d = put(ch === "D" ? parts.slice(0, 1) : parts, x, y, size, turn);
      const lamp = ch === "D" ? `<g transform="translate(67 71) rotate(-3)"><path class="hole" d="M-16 -36L13 -37 25 -20 27 2 22 24 11 38 -17 38Z"/><g transform="scale(1.2)"><path fill="none" stroke="#ff9a5c" stroke-width="2.6" stroke-linecap="round" d="M-4.500 21V27M0 21V29M4.500 21V27"/><path fill="#ffb52e" d="M-8 -17C-19 -11 -19 11 -8 17H8C19 11 19 -11 8 -17Z"/><path fill="#ffdf6e" d="M-6 -15C-13 -9 -13 9 -6 15H6C13 9 13 -9 6 -15Z"/><path fill="#fff8d2" d="M-3 -10C-7 -6 -7 6 -3 10H3C7 6 7 -6 3 -10Z"/><path fill="none" stroke="#c2571b" stroke-opacity=".55" stroke-width="1.300" d="M-14.500 -8Q0 -4 14.500 -8M-16 0Q0 4 16 0M-14.500 8Q0 12 14.500 8"/><path fill="#e0632f" d="M-9 -21.500H9V-16H-9ZM-8 16H8V21.500H-8Z"/></g></g>` : "";
      return { back: `<path d="${d}"/>`, front: `<g class="stand" style="--i:${i}"><path class="lt" d="${d}"/><path fill="${colour}" d="${d}"/><path fill="url(#grain)" d="${d}"/>${lamp}</g>` };
    }, all = place.map(piece);
    el.innerHTML = `<svg viewBox="0 0 360 276" aria-hidden="true">
      <g class="stand" style="--i:0"><path fill="#04161d" fill-opacity=".34" transform="translate(5 6)" d="${BACK}M8 236L352 236 346 264 20 264Z"/><path fill="#5d988c" transform="translate(-1.2 -1.2)" d="${BACK}"/><path fill="#2f706e" d="${BACK}${LAND}"/></g>
      <g class="stand" style="--i:1"><g fill="#04161d" fill-opacity=".34" stroke="#04161d" stroke-opacity="0" transform="translate(8 11)">${all.map((p) => p.back).join("")}</g><g class="mat">${all.map((p) => p.back).join("")}</g></g>
      ${all.map((p) => p.front).join("")}
      ${["way dim", "way"].map((k) => `<path class="${k}" d="M92 143C116 146 137 160 131 181C126 198 108 198 91 190"/>`).join("")}
      <g class="stand" style="--i:6"><path fill="#2b666a" transform="translate(-1.2 -1.4)" d="${FRONT}"/><path fill="#0d363e" d="${FRONT}"/><path fill="url(#grain)" d="${FRONT}"/></g></svg>`;
  }
  const BACK = firs(14, 346, 250, 15, 44, 60, 5);
  const LAND = "M12 243L120 239 230 242 349 238 342 266 18 266Z";
  // In front only at the left: the tail of the y has to stay whole.
  const FRONT = firs(20, 136, 267, 5, 34, 44, 23) + line([[10, 264], [60, 257], [128, 260], [190, 264], [262, 262], [318, 260], [350, 262], [340, 272], [240, 276], [120, 276], [22, 272]]);

  // ---- small pictures on canvas
  const easel = (p, w, h) => { const q = Math.min(2, devicePixelRatio || 1), W = Math.round(w * q), H = Math.round(h * q); if (p.width !== W || p.height !== H) { p.width = W; p.height = H; } const g = p.getContext("2d"); g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, w, h); g.globalAlpha = 1; return g; };
  const fill = (g, colour, d, dx = 0, dy = 0) => { g.save(); g.translate(dx, dy); g.fillStyle = colour; g.fill(new Path2D(d)); g.restore(); };
  const glow = (g, rgb, x, y, r, a = 1) => { g.globalAlpha = a; g.drawImage(Art.light(rgb), x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  const star = (g, x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * TAU / 8 + 0.2, q = k % 2 ? r * 0.36 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  // The hole in the page: what lies behind is in the shadow of its upper left edge.
  function hole(g, d, w, h, paint) { g.save(); g.clip(new Path2D(d)); paint(); g.fillStyle = grainOn(g); g.fillRect(0, 0, w, h); g.restore(); g.save(); g.clip(new Path2D(d)); g.fillStyle = "rgba(3,18,24,.42)"; g.beginPath(); g.rect(-20, -20, w + 60, h + 60); const p = new Path2D(); p.addPath(new Path2D(d), new DOMMatrix([1, 0, 0, 1, 4, 5])); const all = new Path2D(); all.rect(-20, -20, w + 60, h + 60); all.addPath(p); g.fill(all, "evenodd"); g.restore(); }
  const grainOn = (g) => g.createPattern(grain, "repeat");
  function firefly(g, f, x, y, size, turn, flap, looks) { glow(g, f.glow, x, y, size * 17, 0.85); g.save(); g.translate(x, y); g.rotate(turn); g.scale(size, size); Art.bug(g, f.glow, flap, looks); g.restore(); }

  // A cloud of paper across the picture: its lower edge hangs down in bows.
  const bows = (w, y, seed) => { const r = Core.rng(seed), p = [[-20, -40]]; p.push([w + 20, -40]); for (let x = w + 20; x > -20;) { const n = 26 + r() * 34, deep = 6 + r() * 7; p.push([x, y], [x - n * 0.2, y + deep * 0.8], [x - n * 0.5, y + deep], [x - n * 0.8, y + deep * 0.75]); x -= n; } p.push([-20, y]); return line(p); };
  // The skies of the game as sheets of paper, dark enough for words: dusk, night, northern lights, dawn. The edge is only a little lighter.
  const SKY = ["#2a6665", "#103f4a", "#0c5650", "#6d4650"], EDGE = ["#3b7976", "#205762", "#1f736a", "#8a5d62"];

  // Sideways the buttons lie on a sheet of their own, at the right.
  const desk = (g, x, w, h, edge = "#2b666a", face = "#0d363e") => { const d = line([[x - 8, -10], [x - 11, h * 0.3], [x - 7, h * 0.66], [x - 10, h + 10], [w + 10, h + 10], [w + 10, -10]]); fill(g, "rgba(3,18,24,.4)", d, -4, 4); fill(g, edge, d, -1.5, 0); fill(g, face, d); };
  // A hit in glass: jagged lines running away from one point.
  function cracks(g, x, y, far, seed, colour = "rgba(255,226,214,.34)", rays = 8, wide = 1.3) {
    const r = Core.rng(seed + 5); g.strokeStyle = colour; g.lineWidth = wide; g.lineJoin = "miter"; g.beginPath();
    for (let k = 0; k < rays; k++) { let a = (k + r() * 0.8) / rays * TAU, q = x, z = y; const long = far * (0.35 + r() * 0.65), n = 3 + Math.floor(r() * 3); g.moveTo(q, z); for (let i = 0; i < n; i++) { a += (r() - 0.5) * 0.7; q += Math.cos(a) * long / n; z += Math.sin(a) * long / n; g.lineTo(q, z); if (i === 1 && r() < 0.6) { const b = a + (r() < 0.5 ? -0.9 : 0.9); g.lineTo(q + Math.cos(b) * long * 0.2, z + Math.sin(b) * long * 0.2); g.moveTo(q, z); } } }
    g.stroke();
  }

  // How high this flight went. Everything that stands still is painted once; the returned function moves the firefly up its way, 0 to 1.
  // now, last and far count lanterns, and the flags say so. ground is the box that belongs to the buttons.
  // head: where the heading ends. foot of the words: text. sun: the middle of the score, for a new best.
  // glass: the flight went past 67, so the sky on the page is the broken one.
  const PLUM = { sky: ["#54203c", "#1f1229", "#1f1229", "#1f1229"], edge: ["#7a3a54", "#3d2549", "#3d2549", "#3d2549"], firs: ["#6e3350", "#421a36", "#5a2c4c", "#26102c"] }, TEAL = { sky: SKY, edge: EDGE, firs: ["#4b857d", "#1f585b", "#2b666a", "#0d363e"] };
  function climb(p, { w, h, ground, now, last, far, fly, best, head, text, sun, wall = 0, glass = false }) {
    const look = glass ? PLUM : TEAL, [f1, f2, f3, f4] = look.firs;
    const back = document.createElement("canvas"), g = easel(back, w, h), beside = ground.x > w * 0.3, foot = beside ? h - 24 : ground.y - 2, right = beside ? ground.x - 8 : w;
    const k = right > 450 ? 1.45 : right < 300 ? 0.9 : 1, edge = line(sheet(w, h, 8, 1.6, 5));
    // The flags. After a new best or a farthest climb only the old mark counts.
    const yet = now > far, marks = [];
    if (far > 0) marks.push({ i: far, text: yet ? "Before" : "Farthest", colour: yet ? "#f3e6c8" : "#d8f56a" });
    if (!yet && !best && last > 0 && last !== far && last !== now) marks.push({ i: last, text: "Last time", colour: "#f3e6c8" });
    const font = (weight) => { g.font = `${weight} ${13 * k}px "Patrick Hand", casual, "Trebuchet MS", sans-serif`; }, tall = 37 * k;
    for (const m of marks) { m.more = `lantern ${m.i}`; font(700); const a = g.measureText(m.text).width; font(500); m.wide = Math.max(a, g.measureText(m.more).width) + 25 * k; m.x = right - m.wide - 7 * k; }
    const roof = head + 26 * k, base = foot - 21 * k, top = Math.max(now, far, yet ? 0 : last, 8), up = (i) => base - (i / top) * (base - roof), swing = 14 * k, mid = Math.max(Math.min(right * 0.7, ...marks.map((m) => m.x - 24 * k - swing)), wall + 14 * k + swing); // clear of the words
    // As many lanterns as there is room for, the last one always the one that was reached.
    const step = Math.max(1, now / Math.max(1, Math.min(7, Math.floor((base - up(now)) / (33 * k))))), at = (i) => [mid + Math.sin(((i - now) / step + 0.5) * Math.PI) * swing * (0.45 + 0.9 * Core.rng(now * 31 + Math.round(i / step))()), up(i)];
    hole(g, edge, w, h, () => {
      // Two calm sheets of sky: the one it reached is above, also behind the words, and dusk is below.
      const high = Math.floor(now / 12) % 4, sky = now < 12 ? 1 : high; g.fillStyle = look.sky[0]; g.fillRect(0, 0, w, h);
      glow(g, "255,170,120", right * 0.62, foot + 6, right * 0.6, 0.55);
      const y = Math.min(text + 12, foot - 12), d = bows(w, y, 33 + now), low = sky || 1; fill(g, "rgba(3,18,24,.26)", d, 2, 5); fill(g, look.edge[low], d, 0, 1.5); fill(g, look.sky[low], d);
      if (glass) cracks(g, right * 0.8, Math.min(y * 0.6, foot * 0.4), Math.max(right, y), now);
      if (low !== 3 || glass) { const r = Core.rng(6 + now); g.fillStyle = "#ffe6b8"; for (let i = 0; i < 13; i++) { g.globalAlpha = 0.3 + r() * 0.45; star(g, right * (0.52 + r() * 0.47), 10 + r() * (y - 16), 1.5 + r() * 2.1); } g.globalAlpha = 1; }
      if (best) { // the moon behind the score
        const { x, y: m, r } = sun; g.save(); g.beginPath(); g.rect(0, 0, w, Math.max(y - 4, 0)); g.clip();
        g.restore(); const disc = (a, b, c, n, seed) => line(round(c * 2, c * 2, seed, n).map(([q, z]) => [q + a - c, z + b - c]));
        fill(g, "rgba(3,18,24,.35)", disc(x, m, r, 44, 4), 4, 6); fill(g, "#c99a76", disc(x, m, r, 44, 4), 1.2, 2.6); fill(g, "#ffe6c4", disc(x, m, r, 44, 4)); for (const [a, b, c] of [[-0.66, 0.1, 0.13], [0.62, -0.42, 0.18], [-0.3, -0.66, 0.12], [0.74, 0.3, 0.1]]) fill(g, "#f3cfa6", disc(x + a * r, m + b * r, c * r, 24, 7));
      }
      const far1 = firs(-6, right + 10, foot + 4, 17, 20 * k, 26 * k, 41 + now), near1 = firs(-6, right + 10, foot + 12, 11, 18 * k, 26 * k, 17 + now);
      fill(g, f1, far1, -1, -1); fill(g, f2, far1); fill(g, "rgba(3,18,24,.3)", near1, 4, 4); fill(g, f3, near1, -1, -1); fill(g, f4, near1);
      fill(g, f4, line([[-10, foot + 6], [right * 0.3, foot + 2], [right * 0.7, foot + 6], [w + 10, foot + 2], [w + 10, h + 10], [-10, h + 10]]));
      if (beside) desk(g, ground.x, w, h, f3, f4);
      // Two flags that lie close move apart. They stand to the right of the way, so they never hide the firefly.
      marks.sort((a, b) => a.i - b.i); let free = foot - 2; for (const m of marks) { m.y = Math.min(up(m.i), free - tall / 2); free = m.y - tall / 2 - 5; }
      let above = head + 3; for (const m of [...marks].reverse()) { m.y = Math.max(m.y, above + tall / 2); above = m.y + tall / 2 + 5; }
      g.textAlign = "center";
      for (const m of marks) {
        const y = up(m.i); g.strokeStyle = m.colour; g.globalAlpha = 0.65; g.lineWidth = 1.8 * k; g.lineCap = "round"; g.setLineDash([1.5, 6 * k]); g.beginPath(); g.moveTo(at(m.i)[0] + (m.i > now ? 0 : 14 * k), y); g.lineTo(m.x + 9 * k, m.y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        const d = line(flag(m.wide, tall, hash(m.text)).map(([a, b]) => [m.x + m.wide - a, m.y - tall / 2 + b])); fill(g, "rgba(3,18,24,.4)", d, 2.5, 3.5); fill(g, m.colour, d); g.fillStyle = "#12303a"; font(700); g.fillText(m.text, m.x + m.wide / 2 + 4 * k, m.y - 3 * k); font(500); g.fillText(m.more, m.x + m.wide / 2 + 4 * k, m.y + 12 * k);
      }
    });
    const c = easel(p, w, h), stops = [], clip = new Path2D(edge); for (let n = 0; n * step <= now + 0.01; n++) stops.push(n * step);
    return (u) => {
      const here = now * u; c.clearRect(0, 0, w, h); c.drawImage(back, 0, 0, w, h); c.save(); c.clip(clip);
      c.fillStyle = "#ffe6b8"; const dots = Math.max(1, Math.round((up(0) - up(now)) / 5.5)); for (let n = 0; n <= dots; n++) { const i = now * n / dots; if (i > here) break; const [x, y] = at(i); c.beginPath(); c.arc(x, y, 1.5 * k, 0, TAU); c.fill(); }
      for (const i of stops) { if (i > here + 0.01) break; const [x, y] = at(i), gold = i > 0 && Math.floor((i + 0.01) / 12) > Math.floor((i - step + 0.01) / 12), s = (gold ? 0.5 : 0.41) * k; glow(c, gold ? "255,200,80" : "255,150,84", x, y, (gold ? 32 : 23) * k, 0.8); c.drawImage(Art.lanterns[gold ? "goldLit" : "lit"], x - 36 * s, y - 36 * s, 72 * s, 84 * s); }
      const [x, y] = at(here); firefly(c, fly, x - 15 * k, y - 8 * k, 1.15 * k, -0.45, u < 1 ? Math.sin(u * 60) : 0.2, {}); c.restore();
    };
  }

  // The firefly asleep on a branch, for the pause.
  function rest(p, all, h, ground, fly, text) {
    const beside = ground.x > all * 0.3, w = beside ? ground.x : all, foot = beside ? h - 26 : ground.y - 4, g = easel(p, all, h), edge = line(sheet(all, h, 8, 1.6, 9));
    hole(g, edge, all, h, () => {
      g.fillStyle = "#103f4a"; g.fillRect(0, 0, all, h);
      const d = bows(w, text + 12, 33); const r = Core.rng(6); g.fillStyle = "#ffe6b8"; for (let i = 0; i < 16; i++) { g.globalAlpha = 0.35 + r() * 0.5; star(g, r() * w, text + 20 + r() * (foot - text - 20), 1.6 + r() * 2.4); } g.globalAlpha = 1;
      fill(g, "rgba(3,18,24,.3)", d, 2, 5); fill(g, EDGE[0], d, 0, 1.5); fill(g, SKY[0], d);
      const a = firs(-6, w + 10, foot + 4, 13, 22, 30, 12), b = firs(-6, w + 10, foot + 14, 9, 18, 26, 27); fill(g, "#3a7a76", a, -1, -1); fill(g, "#1f585b", a); fill(g, "#2b666a", b, -1, -1); fill(g, "#0d363e", b); g.fillStyle = "#0d363e"; g.fillRect(0, foot + 4, w, h);
      const y = text + (foot - text) * 0.62, x = w * 0.71, size = Math.min(3.1, w / 112, (foot - text) / 34), bough = line([[w + 10, y - 12], [w * 0.88, y - 3], [w * 0.7, y + 2], [w * 0.52, y + 1], [w * 0.4, y + 8], [w * 0.53, y + 10], [w * 0.7, y + 14], [w * 0.87, y + 16], [w + 10, y + 14]]), leaf = (q, up) => line([[q, y + 6], [q - 9, y + up * 17 + 2], [q - 27, y + up * 26 + 4], [q - 21, y + up * 11 + 6]]), twigs = [0.97, 0.9, 0.57, 0.5].map((q, i) => leaf(w * q, i % 2 ? -1 : 1)).join("");
      fill(g, "rgba(3,18,24,.4)", bough + twigs, 5, 7); fill(g, "#8a5a3c", bough, -1, -1.4); fill(g, "#5b3524", bough); fill(g, "#5d988c", twigs, -1, -1); fill(g, "#2f706e", twigs);
      firefly(g, fly, x, y - 6.2 * size, size, 0.06, -1.1, { blink: true }); if (beside) desk(g, ground.x, all, h);
    });
  }

  // A window in the collector's page with one firefly in it, large and awake.
  const windows = new Map(); // finished backgrounds, by size and firefly
  function window_(p, f, { flap = 0.2, clock = 0, big = 0, own = true } = {}) {
    const w = p.offsetWidth, h = p.offsetHeight; if (!w || !h) return;
    const name = `${w} ${h} ${big ? "big" : f.id} ${window.devicePixelRatio}`; let back = windows.get(name);
    const edge = line(big ? sheet(w, h, 26, 2, 4) : sheet(w, h, 10, 1.4, hash(f.id)));
    if (!back) {
      back = document.createElement("canvas"); const g = easel(back, w, h);
      hole(g, edge, w, h, () => {
        g.fillStyle = "#103f4a"; g.fillRect(0, 0, w, h); if (!big) return;
        const r = Core.rng(8); g.fillStyle = "#ffe6b8"; for (let i = 0; i < 18; i++) { g.globalAlpha = 0.3 + r() * 0.5; star(g, r() * w, r() * h * 0.7, 1.6 + r() * 2.6); } g.globalAlpha = 1;
        const m = Math.min(h * 0.38, w * 0.2), disc = (a, b, c, n) => line(round(c * 2, c * 2, 4, n).map(([x, y]) => [x + a - c, y + b - c])), x = w * 0.76, y = h * 0.42;
        fill(g, "rgba(3,18,24,.3)", disc(x, y, m, 44), 4, 6); fill(g, "#ffe6c4", disc(x, y, m, 44)); for (const [a, b, c] of [[0.5, 0.36, 0.2], [0.45, -0.5, 0.12], [-0.2, 0.7, 0.1]]) fill(g, "#f3cfa6", disc(x + a * m, y + b * m, c * m, 24));
        const a = firs(-6, w + 10, h * 0.97, 13, h * 0.12, h * 0.2, 12), b = firs(-6, w + 10, h + 6, 9, h * 0.1, h * 0.2, 27); fill(g, "#3a7a76", a, -1, -1); fill(g, "#1f585b", a); fill(g, "#2b666a", b, -1, -1); fill(g, "#0d363e", b);
      });
      if (windows.size > 20) windows.clear(); windows.set(name, back);
    }
    const g = easel(p, w, h); g.drawImage(back, 0, 0, w, h); g.save(); g.clip(new Path2D(edge));
    if (big) { const s = Math.min(h / 36, w / 62), x = w * 0.55 + Math.sin(clock * 1.7) * 5, y = h * 0.5 + Math.sin(clock * 2.6) * 4; tail(g, f, x - 6 * s, y + 3 * s, s, clock); firefly(g, f, x, y, s, -0.22, flap); }
    else firefly(g, f, w / 2 - 1, h * 0.56, Math.min(h / 27, w / 34), f.tilt, 0.2, { blink: !own });
    g.restore();
  }
  // The trail each firefly leaves in a flight, drawn out behind it.
  function tail(g, f, x, y, s, clock) {
    for (let i = 1; i < 11; i++) {
      const k = 1 - i / 11, u = (i + (clock * 5) % 1), q = x - u * 3.7 * s, v = y + Math.sin(u * 0.55 + 0.4) * 4 * s;
      glow(g, f.id === "gold" && i % 3 === 0 ? "255,255,255" : f.glow, q, v, (3.4 + (f.id === "peach" ? 7 : 5) * k) * s, f.id === "peach" ? 0.75 * k : 0.95 * k);
      if (i % 2 && (f.id === "ice" || f.id === "rose")) { const z = (1.4 + 1.8 * k) * s; g.globalAlpha = Math.min(1, k * 1.4); g.drawImage(f.id === "ice" ? Art.star : Art.petal, q - z, v - z + (f.id === "rose" ? i * 0.7 * s : 0), z * 2, z * 2); g.globalAlpha = 1; }
      if (i % 2 && f.id === "snow") { g.globalAlpha = k; g.fillStyle = "#fff"; g.beginPath(); g.arc(q, v + i * 0.9 * s, 0.9 * s, 0, TAU); g.fill(); g.globalAlpha = 1; }
    }
  }
  // Only the firefly, for small places.
  function portrait(p, f, looks) { const w = p.offsetWidth, h = p.offsetHeight; if (!w || !h) return; firefly(easel(p, w, h), f, w / 2, h * 0.56, Math.min(h / 25, w / 32), -0.22, 0.2, looks); }

  // Scraps of paper, thrown up once from the middle of a piece: a new best, or a firefly that wakes up. Few, for slow phones.
  function scraps(el, from, n = 12) {
    if (calm) return; const colours = ["#ff8a5c", "#d8f56a", "#ffd25e", "#f3e6c8", "#7cc7bb"], b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.random;
    el.replaceChildren(...Array.from({ length: n }, (_, i) => { const s = document.createElement("i"), a = -Math.PI * (0.1 + 0.8 * (i + r() * 0.8) / n), l = 90 + r() * 110, dx = Math.cos(a) * l, dy = Math.sin(a) * l, t = (r() - 0.5) * 700; s.style.cssText = `width:${7 + r() * 8}px;height:${8 + r() * 9}px;background:${colours[i % 5]};clip-path:polygon(${r() * 30}% 0,100% ${r() * 30}%,${70 + r() * 30}% 100%,0 ${70 + r() * 30}%)`;
      s.animate([{ transform: `translate(${x}px,${y}px) scale(.3)`, opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" }, { transform: `translate(${x + dx}px,${y + dy}px) rotate(${t * 0.5}deg)`, opacity: 1, offset: 0.35, easing: "cubic-bezier(.4,0,.8,.6)" }, { transform: `translate(${x + dx * 1.3}px,${y + dy + 260}px) rotate(${t}deg)`, opacity: 0 }], { duration: 1100 + r() * 500, fill: "both" }).onfinish = () => s.remove(); return s; }));
  }

  document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><pattern id="grain" width="128" height="128" patternUnits="userSpaceOnUse"><image href="${grain.toDataURL()}" width="128" height="128"/></pattern></defs></svg>`);
  return { write, print, dress, title, climb, rest, window: window_, portrait, scraps, line, flag, firefly, cracks, grain: grainOn };
})();
