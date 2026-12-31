// The two big paper bugs of a fight, one drawing for each kind, and the little pictures that go with them.
// A bug is drawn about 100 units tall around its middle, looking right. One light, up on the left, also when it looks left.
const Bugs = (() => {
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  let lx = 1; // which way the light falls inside a bug that looks left

  // ---- paper
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  // An oval cut with scissors: straight snips, never quite round.
  function oval(cx, cy, rx, ry, seed = 1, n = 14, turn = 0, rough = 0.05) {
    const c = Math.cos(turn), s = Math.sin(turn), out = [];
    for (let i = 0; i < n; i++) { const a = (i + rnd(seed + i) * 0.3) / n * TAU, m = 1 - rough + rnd(seed * 7 + i) * rough * 2, x = Math.cos(a) * rx * m, y = Math.sin(a) * ry * m; out.push([cx + x * c - y * s, cy + x * s + y * c]); }
    return out;
  }
  function path(g, pts, dx = 0, dy = 0) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.closePath(); }
  // One piece of paper: a hard shadow, its cut edge, a lit rim and the face.
  function piece(g, pts, face, side = "rgba(3,14,20,.6)", rim = "rgba(255,255,255,.28)", shade = true) {
    if (shade) { path(g, pts, 2.6 * lx, 3.6); g.fillStyle = "rgba(3,18,24,.34)"; g.fill(); }
    path(g, pts, 0.9 * lx, 1.6); g.fillStyle = side; g.fill();
    path(g, pts, -0.9 * lx, -1.1); g.fillStyle = rim; g.fill();
    path(g, pts); g.fillStyle = face; g.fill();
  }
  const flat = (g, pts, colour) => { path(g, pts); g.fillStyle = colour; g.fill(); };
  const dot = (g, x, y, r, colour) => { g.fillStyle = colour; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  function strip(g, pts, width, colour, shade = true) {
    g.lineCap = "round"; g.lineJoin = "round";
    const go = (dx, dy, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.stroke(); };
    if (shade) go(2.4 * lx, 3.2, "rgba(3,18,24,.3)", width);
    go(0, 0, colour, width);
  }

  // ---- the parts every bug is made of
  function eyes(g, x, y, r, st, { one = false, white = "#fff8e8", lids = null } = {}) {
    const list = one ? [[x, y, r]] : [[x - r * 1.5, y + r * 0.2, r * 0.82], [x + r * 0.45, y, r]];
    for (const [ex, ey, er] of list) {
      if (st.dead > 0.5) { g.strokeStyle = "#0b1c22"; g.lineWidth = 2; g.beginPath(); g.moveTo(ex - er * 0.6, ey - er * 0.6); g.lineTo(ex + er * 0.6, ey + er * 0.6); g.moveTo(ex + er * 0.6, ey - er * 0.6); g.lineTo(ex - er * 0.6, ey + er * 0.6); g.stroke(); continue; }
      if (st.shut || st.blink) { g.strokeStyle = white; g.lineWidth = 2; g.lineCap = "round"; g.beginPath(); g.moveTo(ex - er * 0.8, ey); g.quadraticCurveTo(ex, ey + er * 0.8, ex + er * 0.8, ey); g.stroke(); continue; }
      piece(g, oval(ex, ey, er, er * 1.1, ex * 3 + ey, 11), white, "rgba(3,14,20,.5)", "#fff", false);
      const p = er * (st.tired ? 0.36 : st.hurt > 0.3 ? 0.3 : 0.55), lookX = ex + er * 0.3, lookY = ey + (st.size === 3 ? -er * 0.2 : er * 0.1);
      dot(g, lookX, lookY, p, "#0b2028"); dot(g, lookX + p * 0.35, lookY - p * 0.4, p * 0.35, "#fff");
      if (st.tired) flat(g, [[ex - er * 1.2, ey - er * 1.3], [ex + er * 1.2, ey - er * 1.3], [ex + er * 1.2, ey - er * 0.1], [ex - er * 1.2, ey - er * 0.35]], lids || "#1b3a42");
    }
    // brows: what it means to do to you
    if (st.dead > 0.5 || st.shut) return;
    const mad = st.angry || st.size > 0, k = mad ? 1 : st.tired || st.winded ? -0.8 : 0;
    if (k) for (const [ex, ey, er] of list) strip(g, [[ex - er * 1.05, ey - er * 1.55 - k * er * 0.45], [ex + er * 1.05, ey - er * 1.55 + k * er * 0.45]], 2.6, "#10070f", false);
  }
  function mouth(g, x, y, w, st, colour = "#2a0d16") {
    if (st.dead > 0.5) return strip(g, [[x - w * 0.5, y + 1], [x, y - 1], [x + w * 0.5, y + 1]], 1.8, colour, false);
    if (st.mouth === "wide") { piece(g, oval(x, y + 2, w * 0.95, w * 0.85, 9, 12), colour, "#14050a", "#8a3040", false); flat(g, [[x - w * 0.7, y - w * 0.35], [x - w * 0.35, y + 1], [x - w * 0.05, y - w * 0.45], [x + w * 0.3, y + 1], [x + w * 0.6, y - w * 0.3]], "#fff6e4"); dot(g, x, y + w * 0.55, w * 0.34, "#e0626c"); return; }
    if (st.mouth === "teeth") { piece(g, [[x - w * 0.8, y - 2], [x + w * 0.8, y - 3], [x + w * 0.5, y + w * 0.5], [x - w * 0.5, y + w * 0.5]], colour, "#14050a", "#8a3040", false); for (let i = -2; i < 3; i++) flat(g, [[x + i * w * 0.3 - 2, y - 2], [x + i * w * 0.3 + 2, y - 2], [x + i * w * 0.3, y + 2.5]], "#fff6e4"); return; }
    if (st.mouth === "kiss") { piece(g, oval(x + 1, y, w * 0.34, w * 0.42, 3, 9), "#e8637d", "#8e2740", "#ffb3bf", false); return; }
    if (st.winded) { piece(g, oval(x, y + 1, w * 0.42, w * 0.34, 5, 9), colour, "#14050a", "#8a3040", false); piece(g, oval(x + 2, y + w * 0.55, w * 0.22, w * 0.38, 6, 9), "#e87884", "#8e2740", "#ffc0c6", false); return; }
    if (st.hurt > 0.3) return strip(g, [[x - w * 0.5, y], [x - w * 0.2, y - 2], [x + w * 0.1, y + 1], [x + w * 0.5, y - 2]], 2, colour, false);
    if (st.smug) return strip(g, [[x - w * 0.55, y - 1], [x, y + 3], [x + w * 0.65, y - 3]], 2.2, colour, false);
    strip(g, st.angry || st.size ? [[x - w * 0.5, y + 2], [x, y - 1], [x + w * 0.5, y + 2]] : [[x - w * 0.5, y - 1], [x, y + 2], [x + w * 0.5, y - 1]], 2, colour, false);
  }
  // Two wings of thin paper. up: how high they are lifted.
  function wings(g, st, x, y, long, wide, up, tint = "rgba(236,250,255,.78)", edge = "#fff", pointed = false) {
    const torn = st.torn;
    for (const [off, k, n] of [[-0.42, 1, 0], [0.12, 0.76, 1]]) {
      g.save(); g.translate(x, y); g.rotate(-2.1 + off - up);
      const L = long * k, W = wide * k, pts = pointed ? [[0, 0], [L * 0.35, -W * 0.9], [L * 1.18, -W * 0.15], [L * 0.6, W * 0.25], [L * 0.3, W * 0.75]] : oval(L * 0.55, 0, L * 0.55, W, 40 + n, 12);
      // a torn wing has lost its tip and shows a ragged end
      const cut = torn && n === 0 ? [[0, 0], [L * 0.2, -W * 0.95], [L * 0.62, -W * 0.7], [L * 0.45, -W * 0.25], [L * 0.72, -W * 0.05], [L * 0.4, W * 0.2], [L * 0.6, W * 0.62], [L * 0.25, W * 0.8]] : pts;
      piece(g, cut, tint, "rgba(120,170,185,.55)", edge);
      strip(g, [[2, 0], [L * (torn && n === 0 ? 0.42 : 0.82), -W * 0.12]], 1.1, "rgba(40,90,100,.35)", false);
      g.restore();
    }
  }
  const legs = (g, list, colour, width = 3.4) => { for (const l of list) strip(g, l, width, colour); };
  function antenna(g, pts, tip, r, colour) { strip(g, pts, 2, colour, false); const [x, y] = pts[pts.length - 1]; piece(g, oval(x, y, r, r, 77, 9), tip, "rgba(3,14,20,.5)", "#fff", false); }
  // The lamp at the end of a firefly: the brighter it shines, the more there is to hit.
  function lamp(g, x, y, rx, ry, st, rgb, turn = 0) {
    piece(g, oval(x, y, rx, ry, 21, 15, turn), `rgb(${rgb})`, "rgba(120,70,20,.75)", "#fffbe0");
    flat(g, oval(x - rx * 0.24, y - ry * 0.05, rx * 0.56, ry * 0.58, 22, 11, turn), "rgba(255,255,238,.82)");
    for (const q of [0.05, 0.45]) strip(g, [[x + rx * q, y - ry * 0.8], [x + rx * (q + 0.18), y], [x + rx * q, y + ry * 0.8]], 1.5, "rgba(23,51,59,.4)", false);
    if (st.dead) flat(g, oval(x, y, rx * 1.02, ry * 1.02, 21, 15, turn), `rgba(20,26,34,${0.86 * st.dead})`);
  }
  // Where the hand is and which way it points what it holds. size: how big the flash it has hung is.
  function grip(st, rest, jab, back, high) {
    const at = st.sly ? rest : [rest, jab, back, high][st.size];
    let [x, y, a] = at;
    if (st.lunge) { x = mix(x, jab[0] + 14, st.lunge); y = mix(y, jab[1], st.lunge); a = mix(a, jab[2] + 0.15, st.lunge); }
    if (st.size === 3 && !st.still) a += Math.sin(st.t * 31) * 0.035;
    return [x, y, a];
  }
  const held = (g, [x, y, a], arm, shoulder, draw) => { strip(g, [shoulder, [(shoulder[0] + x) / 2 - 2, (shoulder[1] + y) / 2 + 7], [x, y]], 4.4, arm); g.save(); g.translate(x, y); g.rotate(a); draw(); g.restore(); piece(g, oval(x, y, 4.2, 4, 5, 8), arm, "#06141a", "rgba(255,255,255,.3)", false); };

  // ---- the nine
  const KIT = {
    // Norm: upright and neat, a bow tie, and a minute hand for a spear: he likes to be on time.
    lime(g, st) {
      const body = "#17333b", face = "#2c6068", rgb = "216,245,106", bob = st.still ? 0 : Math.abs(Math.sin(st.t * 3.2)) * -3;
      g.translate(0, bob);
      wings(g, st, -6, -12, 46, 12, st.flap);
      legs(g, [[[-16, 14], [-24, 28], [-18, 38 - bob]], [[2, 14], [2, 28], [10, 38 - bob]]], body);
      lamp(g, -24, 6, 22, 15, st, rgb, -0.25);
      piece(g, oval(0, 0, 17, 19, 3), body);
      piece(g, oval(13, -18, 18, 17, 4), face);
      strip(g, [[4, -33], [18, -37], [27, -30]], 4.5, body, false); // a tidy side parting
      antenna(g, [[14, -34], [16, -44], [24, -47]], `rgb(${rgb})`, 3.6, body); antenna(g, [[6, -33], [3, -43], [8, -49]], `rgb(${rgb})`, 3.6, body);
      eyes(g, 20, -20, 7, st); mouth(g, 22, -8, 11, st);
      piece(g, [[5, -4], [15, 1], [5, 6]], "#ff7d52", "#8c2f17", "#ffc0a6", false); piece(g, [[27, -4], [17, 1], [27, 6]], "#ff7d52", "#8c2f17", "#ffc0a6", false); piece(g, oval(16, 1, 3.4, 3.6, 8, 8), "#e0482c", "#8c2f17", "#ffb49c", false);
      held(g, grip(st, [17, 14, -1.25], [27, 4, -0.04], [-4, -10, -2.75], [16, -36, -1.55]), body, [6, 2], () => {
        piece(g, [[-18, -2.4], [36, -2.6], [36, -7], [52, 0], [36, 7], [36, 2.6], [-18, 2.4]], "#f3e6c8", "#9c855f", "#fffaf0");
        piece(g, oval(-20, 0, 7, 7, 12, 10), "#f3e6c8", "#9c855f", "#fffaf0"); dot(g, -20, 0, 2.6, "#17333b");
      });
    },
    // Clem: round as a plum, a napkin round her neck and a fork as tall as she is.
    peach(g, st) {
      const body = "#4b2b33", face = "#7a4650", rgb = "255,176,132", sway = st.still ? 0 : Math.sin(st.t * 2.1);
      g.translate(sway * 2, 0); g.rotate(sway * 0.035);
      wings(g, st, -10, -16, 34, 11, st.flap);
      legs(g, [[[-18, 22], [-24, 33], [-20, 38]], [[4, 24], [6, 33], [13, 38]]], body, 4.6);
      lamp(g, -22, 6, 26, 23, st, rgb, -0.15);
      piece(g, oval(0, 4, 24, 24, 5), body);
      piece(g, oval(14, -16, 22, 20, 6), face);
      antenna(g, [[14, -34], [20, -46], [30, -42]], `rgb(${rgb})`, 4, body); antenna(g, [[4, -33], [0, -45], [7, -52]], `rgb(${rgb})`, 4, body);
      eyes(g, 24, -23, 6.6, st, { lids: face });
      mouth(g, 25, -6, st.mouth === "wide" ? 18 : 14, st);
      if (!st.mouth && !st.winded && !st.dead) piece(g, oval(30, -2 + Math.sin(st.t * 4) * 1.2, 3.6, 5, 33, 9), "#e87884", "#8e2740", "#ffc0c6", false); // licking her lips
      piece(g, [[-2, 2], [34, 3], [26, 18], [20, 28], [12, 20], [4, 16]], "#fff1d2", "#9c855f", "#fffdf4"); for (const [x, y] of [[9, 8], [19, 12], [27, 8], [18, 21]]) dot(g, x, y, 2.3, "#e0482c"); // the napkin
      held(g, grip(st, [28, 16, -1.45], [30, 2, 0.02], [-10, -6, -2.55], [20, -38, -1.62]), body, [8, 6], () => {
        piece(g, [[-22, -3], [28, -3], [30, -11], [52, -11], [52, -7.5], [37, -7], [37, -1.8], [52, -1.8], [52, 1.8], [37, 1.8], [37, 7], [52, 7.5], [52, 11], [30, 11], [28, 3], [-22, 3]], "#cfe0dc", "#5c7a78", "#ffffff");
      });
    },
    // Inga: tall and thin, sharp wings, a long scarf, and an icicle held like a lance. She moves as little as she can.
    ice(g, st) {
      const body = "#1c3358", face = "#37598c", rgb = "150,235,255", float = st.still ? 0 : Math.sin(st.t * 1.3) * 2.4;
      g.translate(0, float);
      wings(g, st, -3, -16, 52, 11, st.flap * 0.4, "rgba(188,238,255,.82)", "#f2fdff", true);
      legs(g, [[[-8, 18], [-13, 30], [-10, 40 - float]], [[3, 18], [4, 31], [8, 40 - float]]], body, 2.6);
      lamp(g, -18, 16, 11, 22, st, rgb, 0.85);
      piece(g, oval(-1, -2, 11, 23, 13, 14, 0.12), body);
      piece(g, oval(6, -30, 14, 16, 14), face);
      for (const [x, y, h] of [[-3, -42, 11], [5, -46, 15], [13, -42, 10]]) piece(g, [[x - 4, y + 4], [x, y - h], [x + 4, y + 4]], "#bfefff", "#4d8ba6", "#fff", false); // frost in her hair
      eyes(g, 11, -31, 5.6, st, { lids: face }); mouth(g, 13, -21, 7, st);
      const tail = Math.sin(st.t * 1.7) * 3;
      piece(g, [[-4, -18], [-30, -14 + tail], [-44, -4 + tail * 1.4], [-38, 0 + tail], [-24, -8 + tail], [-2, -10]], "#4f8fd0", "#24497a", "#a8d4ff");
      piece(g, [[-9, -19], [13, -18], [15, -11], [-7, -10]], "#5aa0e0", "#24497a", "#bfe0ff", false);
      held(g, grip(st, [15, 8, -1.5], [26, -4, -0.02], [-12, -18, -2.95], [10, -48, -1.52]), body, [2, -8], () => {
        piece(g, [[-22, -2], [-14, -6], [16, -5], [58, 0], [18, 5], [-14, 6], [-22, 2]], "#dff7ff", "#5c9bbb", "#ffffff");
        strip(g, [[-8, -1], [34, -0.5]], 1.4, "#8fcbe4", false);
      });
    },
    // Radish: small and round, two big leaves on her head, and a feather duster. It is only dust.
    rose(g, st) {
      const body = "#5a2440", face = "#8d3f62", rgb = "255,130,160", hop = st.still ? 0 : Math.abs(Math.sin(st.t * 2.6)) * -5;
      g.translate(0, hop + 4);
      wings(g, st, -8, -8, 32, 11, st.flap);
      legs(g, [[[-12, 20], [-18, 30], [-12, 34 - hop]], [[6, 20], [8, 30], [15, 34 - hop]]], body, 3.4);
      lamp(g, -18, 9, 18, 16, st, rgb, -0.2);
      piece(g, oval(0, 7, 16, 16, 15), body);
      piece(g, oval(10, -12, 21, 19, 16), face);
      const leaf = (dx, dy, turn, k) => { g.save(); g.translate(8, -29); g.rotate(turn + Math.sin(st.t * 2.6 + k) * 0.06); piece(g, [[0, 2], [dx - 9, dy * 0.55], [dx - 4, dy], [dx + 4, dy * 1.12], [dx + 10, dy * 0.7], [5, -3]], k ? "#5fae5a" : "#7cc95f", "#2d6b34", "#c6f0a6"); strip(g, [[1, -2], [dx, dy * 0.82]], 1.3, "#2d6b34", false); g.restore(); };
      leaf(-20, -24, st.tired ? -0.8 : 0, 0); leaf(14, -28, st.tired ? 0.9 : 0, 1);
      eyes(g, 18, -15, 7, st, { lids: face }); mouth(g, 19, -3, 9, st);
      for (const x of [8, 28]) flat(g, oval(x, -6, 4, 2.6, x, 8), "rgba(255,140,160,.6)");
      held(g, grip(st, [20, 17, -0.95], [30, 6, -0.05], [-6, -4, -2.6], [22, -30, -1.5]), body, [6, 8], () => {
        strip(g, [[-8, 0], [24, 0]], 4, "#d9a066");
        for (const [x, y, a] of [[30, -8, -0.55], [38, -4, -0.25], [40, 4, 0.2], [32, 9, 0.6], [36, 0, 0]]) piece(g, oval(x, y, 11, 4.4, x + y, 10, a, 0.22), "#ff9db4", "#a8486a", "#ffd4de", false);
        piece(g, [[21, -5], [28, -4], [28, 4], [21, 5]], "#8c2f50", "#4e1830", "#e0809c", false);
      });
    },
    // Gran: bent over, a knitted shawl, round glasses, a bun, and two needles that are never idle.
    snow(g, st) {
      const body = "#3f4a63", face = "#66708c", rgb = "244,248,255", rock = st.still ? 0 : Math.sin(st.t * 1.5);
      g.rotate(0.07 + rock * 0.045);
      wings(g, st, -10, -10, 32, 10, st.flap * 0.5 - 0.25, "rgba(225,235,245,.6)");
      legs(g, [[[-16, 18], [-24, 30], [-20, 38]], [[2, 20], [6, 30], [12, 38]]], body, 3.6);
      lamp(g, -23, 9, 21, 17, st, rgb, -0.35);
      piece(g, oval(-1, 1, 18, 18, 17), body);
      piece(g, oval(17, -10, 17, 16, 18), face);
      piece(g, oval(3, -24, 10, 9, 19), "#f4f6fb", "#9aa6bd", "#fff"); strip(g, [[-6, -32], [14, -19]], 2.2, "#c9853f", false); // her bun, and the pin in it
      piece(g, [[6, -22], [18, -28], [32, -21], [31, -16], [19, -21], [9, -16]], "#eef1f8", "#9aa6bd", "#fff", false);
      eyes(g, 24, -12, 4.8, st, { lids: face });
      g.strokeStyle = "#e8b85a"; g.lineWidth = 1.8; g.beginPath(); g.arc(16.8, -11, 7.4, 0, TAU); g.moveTo(34.4, -12); g.arc(26.6, -12, 7.8, 0, TAU); g.stroke();
      mouth(g, 25, -1, 8, st);
      piece(g, [[-22, -14], [26, 0], [14, 7], [4, 19], [-4, 12], [-14, 20], [-18, 8], [-27, 4]], "#c9566a", "#7b2638", "#f2a0ac"); for (const [x, y] of [[-16, -2], [-6, 3], [4, 6], [-12, 11], [12, 2]]) strip(g, [[x - 3, y - 2], [x, y + 2], [x + 3, y - 2]], 1.4, "#ffd5da", false);
      const click = st.still || st.size ? 0 : Math.sin(st.t * 7) * 0.09;
      piece(g, oval(-6, 33, 8, 7, 23, 11), "#5aa0e0", "#24497a", "#bfe0ff"); strip(g, [[-9, 30], [-2, 36]], 1.2, "#dceeff", false); strip(g, [[0, 32], [18, 24], [22, 14]], 1.3, "#5aa0e0", false); // the ball of wool
      held(g, grip(st, [24, 12, -0.6], [29, 0, -0.03], [-2, -18, -2.6], [22, -34, -1.55]), body, [8, 0], () => {
        for (const k of [-1, 1]) { g.save(); g.rotate(k * (0.15 + click)); strip(g, [[-12, 0], [40, 0]], 2.8, "#f0e2c0"); dot(g, -13, 0, 3.4, "#e0482c"); g.restore(); }
      });
    },
    // Gilbert: chest out, a tall plume, a monocle, and a golden horn so that you hear it.
    gold(g, st) {
      const body = "#4d3716", face = "#7d5a1f", rgb = "255,214,64", strut = st.still ? 0 : Math.sin(st.t * 2.4);
      g.translate(0, strut > 0 ? -strut * 2.4 : 0); g.rotate(-0.06);
      wings(g, st, -10, -12, 44, 14, st.flap + 0.1, "rgba(255,240,190,.8)", "#fffbe0");
      legs(g, [[[-12, 18], [-17, 30], [-12, 39]], [[6, 18], [10, 30], [18, 38]]], body, 3.6);
      lamp(g, -25, 8, 23, 17, st, rgb, -0.4);
      piece(g, oval(4, 0, 20, 21, 25), body);
      flat(g, oval(12, 2, 9, 14, 26), "rgba(255,214,64,.34)"); for (const y of [-6, 2, 10]) dot(g, 13, y, 2, "#ffe9a0"); // gold buttons
      piece(g, oval(10, -26, 16, 16, 27), face);
      for (const [a, b, c, k] of [[-6, -60, 8, 0], [6, -66, 9, 1], [20, -58, 8, 2]]) piece(g, [[6, -38], [a - c * 0.5, (b - 38) / 2], [a, b + (st.tired ? 14 : 0) + Math.sin(st.t * 3 + k) * 1.5], [a + c, (b - 38) / 2 + 4], [13, -39]], k === 1 ? "#ffd95a" : "#f0b23a", "#8a5a14", "#fff6c8", false);
      eyes(g, 17, -27, 6, st, { lids: face });
      g.strokeStyle = "#ffe27a"; g.lineWidth = 2; g.beginPath(); g.arc(19.6, -27, 8.4, 0, TAU); g.stroke(); strip(g, [[26, -22], [27, -12], [22, -4]], 1, "#ffe27a", false); // his monocle
      mouth(g, 19, -15, 10, st);
      held(g, grip(st, [24, 14, -0.5], [28, -8, -0.02], [-2, -12, -2.75], [26, -32, -1.05]), body, [10, 0], () => {
        piece(g, [[-10, -3], [18, -4], [34, -10], [46, -17], [47, 17], [34, 10], [18, 4], [-10, 3]], "#ffd95a", "#8a5a14", "#fffbe0");
        piece(g, oval(46, 0, 5, 17, 29, 12), "#f0b23a", "#8a5a14", "#fff6c8", false); flat(g, oval(46.5, 0, 2.6, 11, 30, 10), "#4d3716");
      });
    },
    // The Moth: two big dusty wings that are all the weapon it has, feelers like combs, and a fur collar.
    moth(g, st) {
      const body = "#6b5347", face = "#8b7064", flap = st.still ? 0 : Math.sin(st.t * 6) * 0.12, lift = st.dead ? -0.55 : [0, 0.12, -0.3, 0.75][st.sly ? 0 : st.size] + flap + st.lunge * -0.6, droop = st.tired ? 0.3 : 0;
      g.translate(0, Math.sin(st.t * 3) * 3 * (st.still ? 0 : 1));
      const wing = (big, turn, tone, edge, n) => {
        g.save(); g.translate(-2, -6); g.rotate(turn); const k = big;
        const pts = st.torn && n === 1 ? [[0, 0], [-14 * k, -30 * k], [-34 * k, -40 * k], [-38 * k, -28 * k], [-50 * k, -30 * k], [-40 * k, -16 * k], [-56 * k, -6 * k], [-30 * k, 2 * k], [-40 * k, 16 * k], [-12 * k, 12 * k]] : [[0, 0], [-12 * k, -34 * k], [-38 * k, -52 * k], [-60 * k, -46 * k], [-56 * k, -22 * k], [-64 * k, -4 * k], [-48 * k, 8 * k], [-46 * k, 24 * k], [-18 * k, 18 * k]];
        piece(g, pts, tone, "#3a2a24", edge);
        dot(g, -36 * k, -28 * k, 8 * k, "#3a2a24"); dot(g, -36 * k, -28 * k, 4.4 * k, "#e8b85a"); // the two false eyes
        for (const [x, y] of [[-24, 4], [-42, -8], [-22, -20]]) strip(g, [[x * k, y * k], [(x - 10) * k, (y - 3) * k]], 1.6, "#d9c3a8", false);
        g.restore();
      };
      wing(1.02, 0.7 + lift - droop, "#8a7062", "#c8ad96", 0);
      wing(1.08, 0.02 + lift * 1.15 - droop, "#b39580", "#e8dccb", 1); // both behind it, so that they never hide what it is doing
      legs(g, [[[-4, 18], [-12, 30], [-8, 40]], [[8, 16], [14, 28], [12, 40]], [[14, 10], [26, 20], [30, 32]]], "#4a352c", 2.8);
      piece(g, oval(-14, 12, 22, 13, 31, 14, -0.45), "#a58a74", "#4a352c", "#d9c3a8"); for (const q of [-22, -14, -6]) strip(g, [[q, 2], [q + 3, 12], [q - 2, 22]], 1.8, "#6b5347", false);
      piece(g, oval(6, -2, 15, 16, 32), body);
      piece(g, oval(8, -4, 14, 11, 33, 18, 0.9, 0.22), "#e8dccb", "#8a7062", "#fff6e6"); // fur collar
      piece(g, oval(18, -17, 16, 15, 34), face);
      for (const [x, y] of [[8, -48], [30, -46]]) { strip(g, [[16, -28], [x, y]], 1.8, "#e8dccb", false); for (let i = 1; i < 5; i++) { const q = i / 5, px = mix(16, x, q), py = mix(-28, y, q); strip(g, [[px - 6, py - 2], [px, py], [px + 3, py - 7]], 1.4, "#e8dccb", false); } }
      eyes(g, 25, -18, 6.8, st, { lids: face }); mouth(g, 26, -7, 8, st);
    },
    // The Wisp: hardly a body at all, a pale torn flame with two eyes, and sparks that will not leave it alone.
    wisp(g, st) {
      const t = st.still ? 0 : st.t, jit = Math.sin(t * 9) * 1.4, up = [0, 0, -6, -12][st.sly ? 0 : st.size], big = [1, 0.95, 1.08, 1.26][st.sly ? 0 : st.size] * (st.dead ? 0.7 : 1);
      g.translate(Math.sin(t * 2.3) * 4 + st.lunge * 20, Math.sin(t * 3.1) * 5 + (st.tired ? 8 : 0)); g.scale(big, big);
      const w = (k) => Math.sin(t * 5 + k * 1.9) * 3.4;
      piece(g, [[2 + w(0), -44 + up], [15, -24], [26, -8], [27, 10], [16, 24], [0, 28], [-12, 22], [-22 + w(1), 32], [-30, 24], [-44 + w(2), 34], [-38, 18], [-52 + w(3), 14], [-30, 6], [-22, -10], [-12, -18], [-16 + w(4), -34], [-4, -24]], "#cfe6f4", "#5d84a8", "#ffffff");
      flat(g, [[3 + w(0), -30 + up * 0.6], [15, -10], [17, 8], [6, 18], [-8, 16], [-14, 2], [-6, -14]], "#eef9ff");
      flat(g, oval(2, 4, 9, 11, 35), "rgba(150,210,255,.75)");
      eyes(g, 14, -7, 6, st, { white: "#1b3a55", lids: "#cfe6f4" });
      if (!st.dead) for (const [x, y] of [[14, -7], [5, -5.8]]) dot(g, x + 1.6, y - 1, 2, "#fff");
      mouth(g, 15, 6, 8, st, "#1b3a55");
      const s = [[34, 0], [42, -16], [36, -30]][st.size === 3 ? 2 : st.size === 2 ? 1 : 0]; // its sting
      piece(g, [[18, 14], [s[0] + jit, s[1]], [s[0] + 16, s[1] - 4], [s[0] + 2 + jit, s[1] + 9], [22, 22]], "#eaf7ff", "#5d84a8", "#fff");
      for (let i = 0; i < 4; i++) { const a = t * 1.6 + i * TAU / 4; dot(g, Math.cos(a) * (38 + i * 3), Math.sin(a) * 22 - 4, 2.6 - i * 0.3, "#fff6c8"); }
    },
    // The Spider: dark, eight legs, a row of red eyes, hanging from her own thread with a needle of a sting.
    spider(g, st) {
      const t = st.still ? 0 : st.t, swing = Math.sin(t * 1.4) * 0.07, body = "#2a1b3a", up = [0, 0, -0.5, -1][st.sly ? 0 : st.size];
      g.translate(0, -52); g.rotate(swing); g.translate(st.lunge * 16, 52 + (st.tired ? 8 : 0));
      strip(g, [[-8, -130], [-8, -20]], 1.6, "#e8e2f2", false);
      const leg = (side, i) => { const a = i * 0.42 - 0.6, raise = side > 0 && i < 2 ? up : 0, x0 = -6 + side * 8, y0 = -2 + i * 5, kx = x0 + side * (24 + i * 3), ky = y0 - 22 + i * 9 + raise * 26 + Math.sin(t * 3 + i + side) * 1.5, ex = kx + side * (10 - i * 2) + (raise ? 12 : 0), ey = ky + 26 + a * 4 + raise * 4; strip(g, [[x0, y0], [kx, ky], [ex, ey]], 4, body); dot(g, kx, ky, 2.6, "#584070"); };
      for (let i = 0; i < 4; i++) leg(-1, i);
      for (let i = 0; i < 4; i++) leg(1, i);
      piece(g, oval(-14, 0, 24, 23, 37, 16), body, "#0e0816", "#7d5e9c");
      piece(g, [[-20, -12], [-8, -2], [-20, 10], [-30, -2]], "#e0482c", "#7c1f10", "#ff9a80", false);
      piece(g, oval(12, 2, 17, 15, 38), "#43305a", "#0e0816", "#9a7cba");
      if (st.dead > 0.5) eyes(g, 20, -2, 5, st); else { for (const [x, y, r] of [[18, -4, 4.6], [27, -2, 4], [13, -10, 2.4], [23, -11, 2.4]]) { dot(g, x, y, r + 1.2, "#12081a"); dot(g, x, y, r * (st.shut ? 0.25 : 1), "#ff5a3c"); dot(g, x + r * 0.3, y - r * 0.3, r * 0.3, "#ffe3d6"); } if (st.size || st.angry) strip(g, [[11, -14], [31, -7]], 2.6, "#10070f", false); }
      const open = st.mouth || st.size > 1 ? 5 : 2;
      for (const k of [-1, 1]) piece(g, [[19 + k * 4, 9], [24 + k * (3 + open), 11], [21 + k * (2 + open), 23]], "#fff1d2", "#9c855f", "#fff", false);
    },
  };

  // st: size 0..3, move, sly, t, flap, hurt, lunge, hop, tired, winded, torn, dead 0..1, angry, smug
  function draw(g, kind, st, dir = 1) {
    const move = st.sly ? "" : st.move;
    const s = { ...st, mouth: "", shut: false, still: !!st.calm };
    if (move === "gulp") s.mouth = "wide"; if (move === "nibble" || move === "crumbs") s.mouth = "teeth"; if (move === "kiss") s.mouth = "kiss";
    if (move === "still") { s.shut = true; s.still = true; }
    lx = dir;
    g.save(); g.scale(dir, 1);
    // what it is about to do shows in how it stands
    const size = st.sly ? 0 : st.size, lean = [0, 0.1, -0.13, -0.2][size] + (st.tired ? 0.14 : 0) - st.hurt * 0.3 + st.lunge * 0.22 + (st.dead || 0) * 0.45;
    const big = size === 3 ? 1.08 + (st.calm ? 0 : Math.sin(st.t * 9) * 0.015) : size === 1 ? 0.98 : 1;
    g.translate(st.lunge * 16 - st.hurt * 9 + (size === 2 ? -4 : 0), (st.dead || 0) * 14 + (st.tired ? 4 : 0) - (st.hop || 0) * 16 + (st.winded && !st.calm ? Math.sin(st.t * 8) * 1.6 : 0));
    g.rotate(lean); g.scale(big, big * (st.winded && !st.calm ? 1 + Math.sin(st.t * 8) * 0.02 : 1));
    KIT[kind](g, s);
    g.restore(); lx = 1;
  }

  // Holes that stay: bites torn out of the paper, with the pale edge torn paper has.
  function tears(g, list, dir = 1) {
    if (!list.length) return;
    g.save(); g.scale(dir, 1);
    for (const q of list) {
      const pts = []; for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rnd(q.seed + i) * 0.4, m = q.r * (i % 2 ? 0.45 + rnd(q.seed + i * 3) * 0.3 : 0.9 + rnd(q.seed + i * 5) * 0.5); pts.push([q.x + Math.cos(a) * m, q.y + Math.sin(a) * m]); }
      g.globalCompositeOperation = "source-atop"; path(g, pts); g.strokeStyle = "rgba(255,246,226,.95)"; g.lineWidth = 3.2; g.stroke();
      g.globalCompositeOperation = "destination-out"; path(g, pts); g.fillStyle = "#000"; g.fill();
    }
    g.globalCompositeOperation = "source-over"; g.restore();
  }

  // What rides along with the move it has hung: drawn over the bug, so that it reads even from far.
  function sign(g, move, t, dir = 1) {
    if (!move) return;
    g.save(); g.scale(dir, 1); lx = dir;
    const hold = (x, y, fn) => { g.save(); g.translate(x, y + Math.sin(t * 4) * 1.6); fn(); g.restore(); };
    const heart = (x, y, r, c = "#ff9db4") => { piece(g, [[x, y + r], [x - r, y], [x - r, y - r * 0.6], [x - r * 0.5, y - r], [x, y - r * 0.45], [x + r * 0.5, y - r], [x + r, y - r * 0.6], [x + r, y]], c, "#a8486a", "#ffd4de", false); };
    const star = (x, y, r, c) => piece(g, Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU - TAU / 4, m = i % 2 ? r * 0.45 : r; return [x + Math.cos(a) * m, y + Math.sin(a) * m]; }), c, "rgba(100,70,20,.7)", "#fff", false);
    const flake = (x, y, r) => { for (let i = 0; i < 3; i++) { const a = i * TAU / 6; strip(g, [[x - Math.cos(a) * r, y - Math.sin(a) * r], [x + Math.cos(a) * r, y + Math.sin(a) * r]], 1.8, "#eef8ff", false); } };
    switch (move) {
      case "tidy": hold(40, -38, () => { piece(g, [[-12, -7], [0, 0], [-12, 7]], "#d8f56a", "#66802a", "#fff", false); piece(g, [[12, -7], [0, 0], [12, 7]], "#d8f56a", "#66802a", "#fff", false); dot(g, 0, 0, 3, "#66802a"); }); break;
      case "ontime": hold(42, -34, () => { piece(g, oval(0, 0, 13, 13, 51, 14), "#f3e6c8", "#9c855f", "#fffaf0", false); strip(g, [[0, -8], [0, 0], [6, 3]], 2.2, "#17333b", false); }); break;
      case "same": hold(40, -40, () => { for (const x of [-9, 9]) piece(g, oval(x, 0, 7, 8, 52, 11), "#d8f56a", "#66802a", "#fff", false); }); break;
      case "nibble": case "crumbs": for (const [x, y] of [[44, -16], [50, 0], [41, 8]]) hold(x, y, () => piece(g, [[-3, -3], [3, -2], [1, 3]], "#ffd25e", "#8a5a14", "#fff", false)); break;
      case "gulp": for (let i = 0; i < 3; i++) { const u = (t * 1.4 + i / 3) % 1; strip(g, [[58 - u * 22, -26 + i * 18], [50 - u * 22, -23 + i * 14]], 2.6, "rgba(255,240,210,.85)", false); } break;
      case "frost": for (let i = 0; i < 4; i++) { const u = (t * 0.9 + i / 4) % 1; hold(34 + u * 30, -24 + i * 9, () => flake(0, 0, 4)); } break;
      case "still": g.strokeStyle = "rgba(190,238,255,.9)"; g.lineWidth = 2.2; g.setLineDash([3, 7]); g.beginPath(); g.arc(0, -8, 52, 0, TAU); g.stroke(); g.setLineDash([]); break;
      case "drift": case "flit": for (const y of [-34, -14, 8]) strip(g, [[-70 + Math.sin(t * 5 + y) * 4, y], [-46 + Math.sin(t * 5 + y) * 4, y]], 2.6, "rgba(225,244,255,.8)", false); break;
      case "dust": for (let i = 0; i < 6; i++) hold(34 + rnd(i) * 30, -36 + rnd(i + 9) * 46, () => heart(0, 0, 3.4)); break;
      case "kiss": hold(46, -28, () => heart(0, 0, 9, "#e8637d")); break;
      case "puff": for (const [x, y, r] of [[40, -30, 7], [50, -12, 5], [30, -46, 5]]) hold(x, y, () => piece(g, oval(0, 0, r, r, x, 11, 0, 0.18), "#ffc9d6", "#a8486a", "#fff", false)); break;
      case "again": g.globalAlpha = 0.5; hold(-46, -30, () => { g.strokeStyle = "#fff6e6"; g.lineWidth = 2.6; g.beginPath(); g.arc(0, 0, 11, 0.6, TAU - 0.2); g.stroke(); strip(g, [[14, -8], [11, 0], [4, -4]], 2.6, "#fff6e6", false); }); g.globalAlpha = 1; break;
      case "snow": for (let i = 0; i < 6; i++) { const u = (t * 0.45 + rnd(i)) % 1; flake(-30 + i * 13, -70 + u * 42, 3.6); } break;
      case "knit": hold(-40, -36, () => piece(g, [[-12, -9], [12, -9], [12, 4], [0, 14], [-12, 4]], "#c9566a", "#7b2638", "#f2a0ac", false)); break;
      case "twice": hold(44, -36, () => { star(-7, 0, 8, "#ffd95a"); star(9, -6, 8, "#ffd95a"); }); break;
      case "gild": for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + t * 0.4; strip(g, [[Math.cos(a) * 52, -10 + Math.sin(a) * 46], [Math.cos(a) * 66, -10 + Math.sin(a) * 58]], 3.4, "#ffd95a", false); } break;
      case "polish": for (const [x, y, r] of [[40, -34, 7], [52, -12, 5], [28, -50, 4]]) hold(x, y, () => star(0, 0, r, "#fff6c8")); break;
      case "flap": break;
      case "thud": for (const y of [-20, -2, 16]) strip(g, [[-72, y], [-58, y]], 3, "rgba(255,226,214,.8)", false); break;
      case "slam": for (const x of [-34, 30]) hold(x, -62, () => { strip(g, [[-7, -4], [0, 4], [7, -4]], 3.4, "#ff8a63", false); }); break;
      case "hop": strip(g, [[-20, 40], [0, 34], [20, 40]], 2.8, "rgba(225,244,255,.8)", false); break;
      case "fade": g.globalAlpha = 0.6; for (let i = 0; i < 4; i++) { const u = (t * 0.6 + i / 4) % 1; dot(g, 46 + u * 18, -30 + i * 14, 3.4 * (1 - u), "#9fb8c8"); } g.globalAlpha = 1; break;
      case "pluck": strip(g, [[46, -44], [58 + Math.sin(t * 14) * 4, -10], [46, 24]], 1.8, "#e8e2f2", false); break;
      case "web": { g.strokeStyle = "rgba(232,226,242,.95)"; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; g.moveTo(30, 0); g.lineTo(30 + Math.cos(a) * 40, Math.sin(a) * 40); } for (const r of [16, 28, 40]) { g.moveTo(30 + Math.cos(-0.8) * r, Math.sin(-0.8) * r); for (let i = 1; i < 5; i++) { const a = -0.8 + i * 0.4; g.lineTo(30 + Math.cos(a) * r, Math.sin(a) * r); } } g.stroke(); break; }
      case "wrap": g.strokeStyle = "rgba(232,226,242,.95)"; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(46, -16 + i * 7, 14 - i, 6, -0.3 + i * 0.3 + t, 0, TAU); g.stroke(); } break;
    }
    g.restore(); lx = 1;
  }

  // ---- little pictures
  const heart = (g, x, y, r, colour = "#ff9db4") => { g.fillStyle = colour; g.beginPath(); g.moveTo(x, y + r); g.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.7, y - r * 1.3, x, y - r * 0.4); g.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.7, y - r * 0.2, x, y + r); g.fill(); };
  const spark = (g, x, y, r, colour = "#ffd98a") => { g.fillStyle = colour; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, m = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * m, y + Math.sin(a) * m); } g.closePath(); g.fill(); };
  function littleMoth(g, x, y, r, colour = "#c49a7c") { flat(g, [[x, y], [x - r, y - r * 0.8], [x - r * 1.15, y + r * 0.2], [x - r * 0.3, y + r * 0.6], [x, y + r * 0.2], [x + r * 0.3, y + r * 0.6], [x + r * 1.15, y + r * 0.2], [x + r, y - r * 0.8]], colour); flat(g, [[x - r * 0.18, y - r * 0.55], [x + r * 0.18, y - r * 0.55], [x + r * 0.12, y + r * 0.75], [x - r * 0.12, y + r * 0.75]], "#3a2418"); }
  function fallingStar(g, x, y, r) { g.strokeStyle = "rgba(255,246,200,.7)"; g.lineWidth = r * 0.34; g.lineCap = "round"; g.beginPath(); g.moveTo(x - r * 1.6, y - r * 1.6); g.lineTo(x, y); g.stroke(); spark(g, x, y, r, "#fff6c8"); }

  // The sign of each card, inside a circle of radius r.
  const CARD = {
    gold: (g) => { spark(g, -2, 0, 8, "#a9761a"); spark(g, 5, -5, 4.4, "#a9761a"); },
    lamp: (g) => { flat(g, oval(0, 1, 6, 7, 61, 10), "#c9561f"); flat(g, [[-4, -8], [4, -8], [4, -6], [-4, -6]], "#12303a"); flat(g, [[-3, 8], [3, 8], [3, 10], [-3, 10]], "#12303a"); },
    embers: (g) => { flat(g, [[0, -10], [7, 1], [5, 8], [-5, 8], [-7, 1]], "#d8481f"); flat(g, [[0, -1], [3, 5], [-3, 5]], "#ffd25e"); },
    broom: (g) => { strip(g, [[7, -9], [-1, 1]], 2.6, "#8a5a3c", false); flat(g, [[-3, -3], [3, 3], [-2, 10], [-10, 2]], "#b0761c"); },
    head: (g) => { flat(g, [[-8, -7], [1, 0], [-8, 7]], "#12303a"); flat(g, [[1, -7], [10, 0], [1, 7]], "#12303a"); },
    echo: (g) => { g.strokeStyle = "#12303a"; g.lineWidth = 2.4; for (const r of [4, 9]) { g.beginPath(); g.arc(-4, 0, r, -0.9, 0.9); g.stroke(); } dot(g, -5, 0, 2.6, "#12303a"); },
    back: (g) => { g.strokeStyle = "#12303a"; g.lineWidth = 2.8; g.beginPath(); g.arc(0, 1, 7, -2.6, 1.9); g.stroke(); flat(g, [[-11, -6], [-1, -6], [-7, 3]], "#12303a"); },
    snatch: (g) => { flat(g, oval(0, 4, 7, 6, 62, 10), "#12303a"); for (const x of [-6, -2, 2, 6]) strip(g, [[x, 2], [x * 1.3, -8]], 2.6, "#12303a", false); },
    mouth: (g) => { flat(g, oval(0, 0, 10, 8, 63, 12), "#7c1f10"); for (const x of [-5, 0, 5]) { flat(g, [[x - 2.4, -7], [x + 2.4, -7], [x, -2]], "#fff"); flat(g, [[x - 2.4, 7], [x + 2.4, 7], [x, 2]], "#fff"); } },
    hook: (g) => { g.strokeStyle = "#12303a"; g.lineWidth = 2.8; g.lineCap = "round"; g.beginPath(); g.moveTo(3, -10); g.lineTo(3, 3); g.arc(-2, 3, 5, 0, Math.PI); g.lineTo(-7, -1); g.stroke(); },
    eyes: (g) => { for (const x of [-5, 5]) { dot(g, x, 0, 5.4, "#12303a"); dot(g, x, 0, 3.6, "#fff"); dot(g, x + 1, 0, 1.8, "#12303a"); } },
    torn: (g) => { flat(g, [[-9, -9], [1, -9], [-3, -3], [2, 2], [-4, 9], [-9, 9]], "#12303a"); flat(g, [[4, -9], [9, -9], [9, 9], [-1, 9], [5, 2], [0, -3]], "#12303a"); },
    spit: (g) => { flat(g, oval(-4, 0, 6, 6, 64, 10), "#1d7a63"); for (const [x, y, r] of [[5, -4, 2.8], [8, 2, 2.2], [3, 6, 1.8]]) dot(g, x, y, r, "#1d7a63"); },
    wind: (g) => { flat(g, [[1, -10], [6, 0], [4, 7], [-3, 8], [-6, 2], [-2, -1]], "#c9561f"); strip(g, [[-9, -6], [-3, -6]], 2, "#12303a", false); strip(g, [[-10, -1], [-6, -1]], 2, "#12303a", false); },
  };
  function card(g, id, x, y, r, n = 1, used = false) {
    g.save(); g.translate(x, y); g.scale(r / 14, r / 14);
    const box = [[-12, -13], [12, -12], [13, 13], [-13, 12]];
    piece(g, box, used ? "#5c6b6e" : "#f3e6c8", used ? "#2c3638" : "#9c855f", used ? "#90a0a2" : "#fffaf0");
    if (!used) CARD[id]?.(g); else strip(g, [[-6, -6], [6, 6]], 3, "#2c3638", false);
    if (n > 1) { flat(g, oval(11, 11, 8, 8, 65, 10), "#12303a"); g.fillStyle = "#fff1d2"; g.font = '700 12px Fredoka, "Trebuchet MS", sans-serif'; g.textAlign = "center"; g.fillText(String(n), 11, 15.5); }
    g.restore();
  }

  return { draw, tears, sign, oval, piece, strip, dot, flat, heart, spark, littleMoth, fallingStar, card, rnd };
})();
