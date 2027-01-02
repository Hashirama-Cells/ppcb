// Everything seen on the table: one warm lamp, objects that stand up off the wood and cast soft
// shadows away from it, the spinning top, and all that flies when something breaks.
// Drawn in table units. A height z lifts a thing z * LIFT up the screen; round things are squashed to
// TILT, as if the table were seen a little from the near side. Where things touch the table is
// exactly where physics.js has them.
const Render = (() => {
  "use strict";
  const TAU = Math.PI * 2, LIFT = 0.74, TILT = 0.84;
  const LAMP = { x: 24, y: 8, z: 120 };
  const RIM = 4.6, RIM_H = 3.2;
  const DROP = 2.2; // the near edge of the table, seen side-on
  const BOX = { x0: -RIM, y0: -RIM - RIM_H * LIFT, x1: 100 + RIM, y1: 150 + RIM + DROP };

  const SKINS = [
    { id: "cherry", name: "Cherry", need: 0, a: "#d2372c", b: "#f6e4bb", c: "#24557f", knob: "#e9b75a", trail: "255,150,90" },
    { id: "kingfisher", name: "Kingfisher", need: 9, a: "#12808c", b: "#f3a13a", c: "#0c3f57", knob: "#f6d27e", trail: "80,220,230" },
    { id: "meadow", name: "Meadow", need: 21, a: "#4f8f36", b: "#f8efd2", c: "#c8452f", knob: "#f1c668", trail: "170,230,110" },
    { id: "plum", name: "Plum", need: 36, a: "#6b2f7c", b: "#f0b8c8", c: "#2c1c52", knob: "#e9c16a", trail: "225,130,255" },
    { id: "hornet", name: "Hornet", need: 54, a: "#f0ac1c", b: "#22180f", c: "#f0ac1c", knob: "#f8e2a2", trail: "255,215,70" },
    { id: "frost", name: "Frost", need: 72, a: "#e9f1f6", b: "#5b93bd", c: "#1f3a63", knob: "#cfe4f2", trail: "170,215,255" },
    { id: "ebony", name: "Ebony", need: 90, a: "#231a17", b: "#c9a051", c: "#231a17", knob: "#f3d58c", trail: "255,205,120" },
    { id: "gold", name: "Master", need: 108, a: "#ffd45e", b: "#a8641b", c: "#fff0bd", knob: "#ffffff", trail: "255,230,140" },
  ];
  const GLASS = [
    { body: "44,150,92", deep: "14,66,42", lit: "170,255,205" },
    { body: "204,126,30", deep: "104,52,8", lit: "255,222,140" },
    { body: "52,112,196", deep: "16,42,100", lit: "170,214,255" },
  ];

  const tex = {};
  let canvas, ctx, W = 0, H = 0, dpr = 1, k = 4;
  let lay = { s: 3, ox: 0, oy: 0 };
  let scene = null, reduced = false;
  const fx = { shards: [], dust: [], sparks: [], flashes: [], rings: [], texts: [], glints: [] };
  let shake = 0, zoom = { amount: 0, target: 0, x: 50, y: 75 };
  const topAnim = { angle: 0, phase: 0, fallen: 0, sunk: 0, trail: [] };
  let clock = 0;

  // A number from 0 to 1 that depends only on what is given: for grain, speckle and chalk.
  const noise = (a, b = 0) => {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a); // only for where sparks and splinters fly

  function load(done) {
    const names = ["table", "oak", "iron", "stone"];
    let left = names.length;
    for (const n of names) {
      const img = new Image();
      img.onload = img.onerror = () => { if (--left === 0) done(); };
      img.src = `assets/tex/${n}.jpg`;
      tex[n] = img;
    }
  }

  function init(c) {
    canvas = c;
    ctx = canvas.getContext("2d", { alpha: false });
  }

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }

  // Where the table goes: as large as fits between the margins, in the middle of what is left.
  function resize(w, h, ratio, m) {
    W = w; H = h; dpr = ratio;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    const bw = BOX.x1 - BOX.x0, bh = BOX.y1 - BOX.y0;
    const s = Math.min((w - m.left - m.right) / bw, (h - m.top - m.bottom) / bh);
    lay = {
      s,
      ox: m.left + (w - m.left - m.right - bw * s) / 2 - BOX.x0 * s,
      oy: m.top + (h - m.top - m.bottom - bh * s) / 2 - BOX.y0 * s,
    };
    k = s * ratio;
    return { s, ox: lay.ox, oy: lay.oy, left: lay.ox + BOX.x0 * s, right: lay.ox + BOX.x1 * s, top: lay.oy + BOX.y0 * s, bottom: lay.oy + BOX.y1 * s };
  }

  const toScreen = (x, y) => ({ x: lay.ox + x * lay.s, y: lay.oy + y * lay.s });

  // ------------------------------------------------------------ small drawing helpers

  function pattern(g, img, unitsAcross, dx = 0, dy = 0, turn = 0) {
    if (!img || !img.width) return "#6a4326";
    const p = g.createPattern(img, "repeat");
    const m = new DOMMatrix().translate(dx, dy).rotate(turn).scale(unitsAcross / img.width);
    p.setTransform(m);
    return p;
  }
  function ellipse(g, x, y, rx, ry = rx * TILT) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); }
  function fillEllipse(g, x, y, rx, ry, style) { ellipse(g, x, y, rx, ry); g.fillStyle = style; g.fill(); }
  function poly(g, pts, dx = 0, dy = 0) {
    g.beginPath(); g.moveTo(pts[0] + dx, pts[1] + dy);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] + dx, pts[i + 1] + dy);
    g.closePath();
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function radial(g, x, y, r0, r1, stops, x1 = x, y1 = y) {
    const gr = g.createRadialGradient(x, y, r0, x1, y1, r1);
    for (const [at, color] of stops) gr.addColorStop(at, color);
    return gr;
  }
  function linear(g, x0, y0, x1, y1, stops) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    for (const [at, color] of stops) gr.addColorStop(at, color);
    return gr;
  }

  // Unit vector on the table from a point towards the lamp, and how strongly it is lit there.
  function lampAt(x, y) {
    const dx = LAMP.x - x, dy = LAMP.y - y, d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d, d, dim: clamp((d - 45) / 300, 0, 0.3) };
  }
  // How far the shadow of something of height h reaches, away from the lamp.
  function castAt(x, y, h) {
    return { x: ((x - LAMP.x) * h) / LAMP.z + h * 0.16, y: ((y - LAMP.y) * h) / LAMP.z + h * 0.24 };
  }

  let softDot = null;
  function dot() {
    if (softDot) return softDot;
    softDot = makeCanvas(96, 96);
    const g = softDot.getContext("2d");
    g.fillStyle = radial(g, 48, 48, 4, 48, [[0, "rgba(0,0,0,0.9)"], [0.45, "rgba(0,0,0,0.68)"], [0.75, "rgba(0,0,0,0.22)"], [1, "rgba(0,0,0,0)"]]);
    g.fillRect(0, 0, 96, 96);
    return softDot;
  }

  // A soft shadow under a round thing of radius r and height h, and a tight one where it touches.
  function shadow(g, x, y, r, h, strength = 1, lifted = 0) {
    const c = castAt(x, y, h + lifted), len = Math.hypot(c.x, c.y), a = Math.atan2(c.y, c.x);
    const from = castAt(x, y, lifted);
    g.save();
    g.translate(x + (c.x + from.x) / 2, y + (c.y + from.y) / 2);
    g.rotate(a);
    g.globalAlpha = 0.72 * strength;
    const rx = r * 1.45 + len * 0.34, ry = r * 1.28;
    g.drawImage(dot(), -rx, -ry, rx * 2, ry * 2);
    g.restore();
    if (!lifted) {
      g.globalAlpha = 0.7 * strength;
      g.drawImage(dot(), x - r * 1.18, y - r * 0.9 + r * 0.14, r * 2.36, r * 1.9);
      g.globalAlpha = 1;
    }
  }

  // A sprite: drawn once at screen size, then copied each frame. The box is around the anchor.
  function sprite(x0, y0, x1, y1, draw) {
    const c = makeCanvas((x1 - x0) * k, (y1 - y0) * k), g = c.getContext("2d");
    g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    draw(g);
    return { c, x: x0, y: y0, w: c.width / k, h: c.height / k };
  }
  const put = (g, sp, x = 0, y = 0) => g.drawImage(sp.c, x + sp.x, y + sp.y, sp.w, sp.h);

  function speckle(g, alpha, unitsAcross, mode = "multiply") {
    g.save();
    g.globalCompositeOperation = mode; g.globalAlpha = alpha;
    g.fillStyle = pattern(g, tex.stone, unitsAcross);
    g.fill();
    g.restore();
  }

  // ------------------------------------------------------------ the things on the table

  // An upright round body from height z0 (radius r0) to z1 (radius r1).
  function frustum(g, x, y, z0, r0, z1, r1, style) {
    const y0 = y - z0 * LIFT, y1 = y - z1 * LIFT;
    g.beginPath();
    g.moveTo(x - r1, y1);
    g.lineTo(x - r0, y0);
    g.ellipse(x, y0, r0, r0 * TILT, 0, Math.PI, 0, true);
    g.lineTo(x + r1, y1);
    g.ellipse(x, y1, r1, r1 * TILT, 0, 0, Math.PI, false);
    g.closePath();
    g.fillStyle = style; g.fill();
  }
  // Light across a round body: bright on the lamp's side, dark on the far one.
  function across(g, x, r, lx, dark, mid, light) {
    const side = lx < 0 ? -1 : 1;
    return linear(g, x - r * side, 0, x + r * side, 0, [[0, dark], [0.42, mid], [0.74, light], [1, mid]]);
  }

  function potSprite(x, y, r) {
    const l = lampAt(x, y), h = 7.6, rt = r * 1.02, rb = r * 0.74;
    return sprite(-r * 1.6, -h * LIFT - r * 1.6, r * 1.6, r * 1.5, (g) => {
      frustum(g, 0, 0, 0, rb, h - 2, rt * 0.97, across(g, 0, rt, l.x, "#5c230f", "#b4552c", "#e98a51"));
      speckle(g, 0.5, 26);
      // a cream band painted round the belly
      g.strokeStyle = "rgba(244,222,174,0.9)"; g.lineWidth = r * 0.16;
      g.beginPath(); g.ellipse(0, -h * 0.34 * LIFT, r * 0.86, r * 0.86 * TILT, 0, 0.06, Math.PI - 0.06); g.stroke();
      g.strokeStyle = "rgba(50,16,4,0.35)"; g.lineWidth = r * 0.07;
      g.beginPath(); g.ellipse(0, -h * 0.22 * LIFT, r * 0.83, r * 0.83 * TILT, 0, 0.06, Math.PI - 0.06); g.stroke();
      // the thick lip
      frustum(g, 0, 0, h - 2, rt * 1.1, h, rt * 1.13, across(g, 0, rt * 1.13, l.x, "#6a2a12", "#c26134", "#f29a5e"));
      const top = -h * LIFT;
      fillEllipse(g, 0, top, rt * 1.13, rt * 1.13 * TILT, linear(g, l.x * r, top + l.y * r, -l.x * r, top - l.y * r, [[0, "#f6a868"], [1, "#a94c27"]]));
      // the dark inside, its far wall catching the lamp
      fillEllipse(g, 0, top + 0.05, rt * 0.82, rt * 0.82 * TILT, "#2a0f06");
      g.save(); ellipse(g, 0, top + 0.05, rt * 0.82); g.clip();
      fillEllipse(g, -l.x * r * 0.34, top - l.y * r * 0.3 - r * 0.16, rt * 0.8, rt * 0.66, "#7a3418");
      fillEllipse(g, l.x * r * 0.06, top + r * 0.26, rt * 0.86, rt * 0.62, radial(g, 0, top + r * 0.5, 0, r, [[0, "#140602"], [1, "#31130a"]]));
      g.restore();
      g.strokeStyle = "rgba(255,214,170,0.55)"; g.lineWidth = r * 0.07;
      const a = Math.atan2(l.y, l.x);
      g.beginPath(); g.ellipse(0, top, rt * 1.08, rt * 1.08 * TILT, 0, a - 1, a + 1); g.stroke();
      shade(g, l.dim);
    });
  }

  function shade(g, amount) {
    if (amount <= 0.005) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = `rgba(12,6,10,${amount})`;
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.restore();
  }

  function bottlePath(g, r) {
    const bw = r * 1.06, nw = r * 0.4, y1 = -6 * LIFT, y2 = -9.6 * LIFT, y3 = -12.6 * LIFT;
    g.beginPath();
    g.moveTo(-bw, y1);
    g.lineTo(-bw, -0.5);
    g.bezierCurveTo(-bw, bw * TILT * 0.95, bw, bw * TILT * 0.95, bw, -0.5);
    g.lineTo(bw, y1);
    g.bezierCurveTo(bw, y1 - 1.7, nw, y2 + 1.2, nw, y2);
    g.lineTo(nw, y3);
    g.lineTo(-nw, y3);
    g.lineTo(-nw, y2);
    g.bezierCurveTo(-nw, y2 + 1.2, -bw, y1 - 1.7, -bw, y1);
    g.closePath();
  }

  function bottleSprite(x, y, r, hue) {
    const l = lampAt(x, y), C = GLASS[hue], side = l.x < 0 ? -1 : 1;
    return sprite(-r * 1.8, -13.6 * LIFT - r, r * 1.8, r * 1.6, (g) => {
      const bw = r * 1.06, nw = r * 0.4, y1 = -6 * LIFT, y3 = -12.6 * LIFT;
      bottlePath(g, r);
      g.fillStyle = linear(g, -bw, 0, bw, 0, [[0, `rgba(${C.deep},0.97)`], [0.24, `rgba(${C.body},0.88)`], [0.55, `rgba(${C.body},0.62)`], [0.8, `rgba(${C.body},0.86)`], [1, `rgba(${C.deep},0.97)`]]);
      g.fill();
      g.save(); bottlePath(g, r); g.clip();
      // light gathered in the foot of the glass, on the side away from the lamp
      fillEllipse(g, -side * bw * 0.25, 0.1, bw * 0.75, bw * 0.5, radial(g, -side * bw * 0.25, 0.4, 0, bw, [[0, `rgba(${C.lit},0.9)`], [1, `rgba(${C.lit},0)`]]));
      g.strokeStyle = `rgba(${C.lit},0.45)`; g.lineWidth = r * 0.1;
      g.beginPath(); g.ellipse(0, -0.5, bw * 0.9, bw * 0.9 * TILT, 0, 0.1, Math.PI - 0.1); g.stroke();
      g.restore();
      if (hue === 1) { // a paper label
        g.fillStyle = linear(g, -bw, 0, bw, 0, [[0, "#9c8a63"], [0.4, "#f0e2bb"], [0.75, "#fff3d0"], [1, "#b3a078"]]);
        g.beginPath();
        g.moveTo(-bw, y1 + 0.7); g.quadraticCurveTo(0, y1 + 1.9, bw, y1 + 0.7);
        g.lineTo(bw, -1.1); g.quadraticCurveTo(0, 0.2, -bw, -1.1); g.closePath(); g.fill();
        g.strokeStyle = "#8a2d1c"; g.lineWidth = r * 0.14;
        g.beginPath(); g.moveTo(-bw * 0.85, y1 * 0.52); g.quadraticCurveTo(0, y1 * 0.52 + 1.2, bw * 0.85, y1 * 0.52); g.stroke();
      }
      bottlePath(g, r);
      g.strokeStyle = `rgba(${C.lit},0.62)`; g.lineWidth = r * 0.11; g.stroke();
      // the lip and its mouth
      g.fillStyle = `rgba(${C.body},1)`;
      roundRect(g, -nw * 1.34, y3 - 0.9, nw * 2.68, 1.3, 0.5); g.fill();
      fillEllipse(g, 0, y3 - 0.85, nw * 1.25, nw * 0.72, `rgba(${C.lit},0.92)`);
      fillEllipse(g, 0, y3 - 0.82, nw * 0.72, nw * 0.4, `rgba(${C.deep},1)`);
      // the shine
      g.lineCap = "round";
      g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = r * 0.22;
      g.beginPath(); g.moveTo(side * bw * 0.58, y1 + 0.2); g.lineTo(side * bw * 0.58, -1.3); g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = r * 0.11;
      g.beginPath(); g.moveTo(side * nw * 0.42, -9.6 * LIFT); g.lineTo(side * nw * 0.42, y3 + 0.7); g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = r * 0.1;
      g.beginPath(); g.moveTo(-side * bw * 0.76, y1 + 0.6); g.lineTo(-side * bw * 0.76, -1); g.stroke();
      fillEllipse(g, side * bw * 0.5, y1 - 0.9, r * 0.17, r * 0.24, "rgba(255,255,255,0.95)");
      shade(g, l.dim * 0.6);
    });
  }

  function kegSprite(x, y, r) {
    const l = lampAt(x, y), h = 8.2, end = r * 0.9, belly = r * 1.14, side = l.x < 0 ? -1 : 1;
    return sprite(-r * 1.6, -h * LIFT - r * 2.2, r * 1.6, r * 1.6, (g) => {
      const ty = -h * LIFT, my = -h * 0.5 * LIFT;
      const body = () => {
        g.beginPath();
        g.moveTo(-end, ty);
        g.quadraticCurveTo(-belly * 1.07, my, -end, 0);
        g.ellipse(0, 0, end, end * TILT, 0, Math.PI, 0, true);
        g.quadraticCurveTo(belly * 1.07, my, end, ty);
        g.closePath();
      };
      body(); g.fillStyle = pattern(g, tex.oak, 22, 0, 0, 90); g.fill();
      g.fillStyle = across(g, 0, belly, l.x, "rgba(40,12,0,0.8)", "rgba(70,30,6,0.25)", "rgba(255,190,110,0.2)"); g.fill();
      g.save(); body(); g.clip();
      // the red band that says what is inside
      g.fillStyle = across(g, 0, belly, l.x, "#6d100b", "#c22a1d", "#ee5038");
      g.beginPath();
      g.ellipse(0, -h * 0.66 * LIFT, belly * 1.08, belly * TILT, 0, 0, Math.PI);
      g.ellipse(0, -h * 0.34 * LIFT, belly * 1.08, belly * TILT, 0, Math.PI, 0, true);
      g.fill();
      g.strokeStyle = "rgba(30,10,2,0.5)"; g.lineWidth = 0.28;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * end * 0.4, ty + 2); g.quadraticCurveTo(i * belly * 0.5, my + 2, i * end * 0.4, 3); g.stroke(); }
      for (const z of [0.86, 0.14]) {
        const w = z > 0.5 ? end * 1.07 : end * 1.09;
        g.strokeStyle = "#1e1b1c"; g.lineWidth = 1.15;
        g.beginPath(); g.ellipse(0, -h * z * LIFT, w, w * TILT, 0, -0.1, Math.PI + 0.1); g.stroke();
        g.strokeStyle = "rgba(255,238,210,0.55)"; g.lineWidth = 0.28;
        g.beginPath(); g.ellipse(0, -h * z * LIFT - 0.34, w, w * TILT, 0, Math.PI / 2 - side * 0.2, Math.PI / 2 + side * 0.9, side < 0); g.stroke();
      }
      // a painted flame on the band
      g.fillStyle = "#ffe6a8";
      g.beginPath();
      const fy = -h * 0.5 * LIFT + belly * TILT * 0.92;
      g.moveTo(0, fy - 2.3); g.bezierCurveTo(1.7, fy - 0.8, 1.5, fy + 0.9, 0, fy + 0.9);
      g.bezierCurveTo(-1.5, fy + 0.9, -1.5, fy - 0.3, -0.6, fy - 0.9);
      g.quadraticCurveTo(-0.4, fy - 0.1, 0.1, fy - 0.3); g.quadraticCurveTo(0.6, fy - 1, 0, fy - 2.3); g.fill();
      g.restore();
      fillEllipse(g, 0, ty, end * 1.02, end * 1.02 * TILT, "#2a2224");
      ellipse(g, 0, ty, end * 0.84); g.fillStyle = pattern(g, tex.oak, 26, 3, 1); g.fill();
      g.fillStyle = radial(g, l.x * r * 0.5, ty + l.y * r * 0.4, 0, r * 1.5, [[0, "rgba(255,210,140,0.25)"], [1, "rgba(30,10,0,0.55)"]]); g.fill();
      // bung and fuse
      fillEllipse(g, 0.3, ty, r * 0.24, r * 0.18, "#3a1c0c");
      g.lineCap = "round"; g.strokeStyle = "#2b1a10"; g.lineWidth = 0.85;
      g.beginPath(); g.moveTo(0.3, ty); g.bezierCurveTo(0.2, ty - 2.6, 2.6, ty - 1.6, 2.5, ty - 3.4); g.stroke();
      g.strokeStyle = "#e8d2a4"; g.lineWidth = 0.42; g.stroke();
      fillEllipse(g, 2.5, ty - 3.4, 0.55, 0.55, "#ffb23e");
      shade(g, l.dim);
    });
  }

  function bumperSprite(x, y, r) {
    const l = lampAt(x, y), h = 3.4;
    return sprite(-r * 1.4, -h * LIFT - r * 1.4, r * 1.4, r * 1.4, (g) => {
      const ty = -h * LIFT;
      frustum(g, 0, 0, 0, r * 0.98, h * 0.25, r * 1.04, "#0e0b0c");
      frustum(g, 0, 0, h * 0.2, r * 1.04, h, r, across(g, 0, r, l.x, "#0f0c0d", "#2c2728", "#665a58"));
      fillEllipse(g, 0, ty, r, r * TILT, radial(g, l.x * r * 0.4, ty + l.y * r * 0.4, 0, r * 1.5, [[0, "#57504f"], [1, "#1c181a"]]));
      fillEllipse(g, 0, ty, r * 0.76, r * 0.76 * TILT, radial(g, l.x * r * 0.3, ty + l.y * r * 0.3, 0, r, [[0, "#ff7a55"], [0.65, "#d4352a"], [1, "#8c1a16"]]));
      fillEllipse(g, 0, ty, r * 0.46, r * 0.46 * TILT, "#f3dfb4");
      fillEllipse(g, 0, ty, r * 0.24, r * 0.24 * TILT, radial(g, l.x * 0.5, ty + l.y * 0.5, 0, r * 0.3, [[0, "#fff0b8"], [1, "#a8741f"]]));
      g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = r * 0.08; g.lineCap = "round";
      const a = Math.atan2(l.y, l.x);
      g.beginPath(); g.ellipse(0, ty, r * 0.89, r * 0.89 * TILT, 0, a - 0.75, a + 0.75); g.stroke();
      shade(g, l.dim);
    });
  }

  function postSprite(x, y, r) {
    const l = lampAt(x, y), h = r > 5 ? 6 : 8;
    return sprite(-r * 1.4, -h * LIFT - r * 1.4 - 2, r * 1.4, r * 1.4, (g) => {
      const ty = -h * LIFT;
      const barrel = () => frustum(g, 0, 0, 0, r, h, r, "#3c3a3e");
      barrel(); g.fillStyle = pattern(g, tex.iron, 24, x, y); g.fill();
      g.fillStyle = across(g, 0, r, l.x, "rgba(5,4,8,0.82)", "rgba(20,16,20,0.3)", "rgba(255,205,150,0.28)"); g.fill();
      g.strokeStyle = "#c89240"; g.lineWidth = Math.min(1, r * 0.2);
      g.beginPath(); g.ellipse(0, -h * 0.7 * LIFT, r, r * TILT, 0, 0, Math.PI); g.stroke();
      ellipse(g, 0, ty, r); g.fillStyle = pattern(g, tex.iron, 30, x + 9, y); g.fill();
      g.fillStyle = radial(g, l.x * r * 0.5, ty + l.y * r * 0.5, 0, r * 1.7, [[0, "rgba(255,222,176,0.48)"], [1, "rgba(10,6,14,0.5)"]]); g.fill();
      g.strokeStyle = "rgba(255,225,180,0.5)"; g.lineWidth = Math.min(0.6, r * 0.12); g.stroke();
      const n = r > 5 ? 10 : 0;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        rivet(g, Math.cos(a) * r * 0.74, ty + Math.sin(a) * r * 0.74 * TILT, 0.65);
      }
      const d = Math.min(r * 0.46, 3);
      fillEllipse(g, 0, ty - 0.3, d, d * TILT, radial(g, l.x * d * 0.4, ty - 0.3 + l.y * d * 0.4, 0, d * 1.3, [[0, "#ffe7a6"], [0.55, "#c28c36"], [1, "#6a4514"]]));
      shade(g, l.dim);
    });
  }

  function rivet(g, x, y, r) {
    fillEllipse(g, x + r * 0.3, y + r * 0.35, r, r, "rgba(0,0,0,0.55)");
    fillEllipse(g, x, y, r, r, radial(g, x - r * 0.35, y - r * 0.4, 0, r * 1.3, [[0, "#fff0c0"], [0.5, "#b58436"], [1, "#54360f"]]));
  }

  function stoneSprite(r, index) {
    return sprite(-r * 1.25, -r * 2.1, r * 1.25, r * 1.1, (g) => {
      const cy = -r * 0.72;
      ellipse(g, 0, cy, r, r); g.fillStyle = "#8d878c"; g.fill();
      speckle(g, 0.75, 34, "overlay");
      g.save(); ellipse(g, 0, cy, r, r); g.clip();
      for (let i = 0; i < 150; i++) {
        const a = noise(i, index + 3) * TAU, d = Math.sqrt(noise(i, index + 11)) * r, s = 0.18 + noise(i, 29) * 0.42;
        const c = ["rgba(30,24,30,0.8)", "rgba(240,232,228,0.75)", "rgba(190,130,120,0.7)", "rgba(60,52,62,0.7)"][i & 3];
        fillEllipse(g, Math.cos(a) * d, cy + Math.sin(a) * d, s, s * 0.8, c);
      }
      g.restore();
      ellipse(g, 0, cy, r, r);
      g.fillStyle = radial(g, -r * 0.42, cy - r * 0.48, 0, r * 1.75, [[0, "rgba(255,240,215,0.62)"], [0.25, "rgba(255,225,190,0.18)"], [0.56, "rgba(30,18,30,0.22)"], [1, "rgba(6,3,12,0.85)"]]);
      g.fill();
      g.strokeStyle = "rgba(255,170,90,0.4)"; g.lineWidth = r * 0.07;
      g.beginPath(); g.arc(0, cy, r * 0.93, 0.35, 1.75); g.stroke();
    });
  }

  function blockSprite(pts) {
    const h = 5, lift = h * LIFT;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, area = 0;
    for (let i = 0; i < pts.length; i += 2) {
      minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1]);
      const j = (i + 2) % pts.length;
      area += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
    }
    const wide = maxX - minX >= maxY - minY;
    const sp = sprite(minX - 1, minY - lift - 1, maxX + 1, maxY + 1, (g) => {
      const edges = [];
      for (let i = 0; i < pts.length; i += 2) {
        const j = (i + 2) % pts.length, ax = pts[i], ay = pts[i + 1], bx = pts[j], by = pts[j + 1];
        const len = Math.hypot(bx - ax, by - ay) || 1, sign = area > 0 ? 1 : -1;
        edges.push({ ax, ay, bx, by, nx: ((by - ay) / len) * sign, ny: (-(bx - ax) / len) * sign });
      }
      const oak = pattern(g, tex.oak, 44, minX * 7, minY * 3, wide ? 0 : 90);
      for (const e of edges) {
        if (e.ny <= 0.02) continue;
        g.beginPath(); g.moveTo(e.ax, e.ay); g.lineTo(e.bx, e.by); g.lineTo(e.bx, e.by - lift); g.lineTo(e.ax, e.ay - lift); g.closePath();
        g.fillStyle = oak; g.fill();
        g.fillStyle = `rgba(36,12,0,${0.54 + e.nx * 0.14})`; g.fill();
        g.strokeStyle = "rgba(20,6,0,0.6)"; g.lineWidth = 0.25; g.stroke();
      }
      poly(g, pts, 0, -lift);
      g.fillStyle = oak; g.fill();
      const l = lampAt((minX + maxX) / 2, (minY + maxY) / 2);
      g.fillStyle = linear(g, minX, minY - lift, maxX, maxY - lift, [[0, "rgba(255,214,150,0.32)"], [0.5, "rgba(190,110,40,0.14)"], [1, "rgba(70,26,0,0.3)"]]);
      g.fill();
      g.save(); poly(g, pts, 0, -lift); g.clip();
      for (const e of edges) { // bevels
        const lit = e.nx * l.x + e.ny * l.y;
        g.strokeStyle = lit > 0 ? `rgba(255,232,180,${0.35 + lit * 0.5})` : `rgba(45,16,0,${0.4 - lit * 0.4})`;
        g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(e.ax, e.ay - lift); g.lineTo(e.bx, e.by - lift); g.stroke();
      }
      g.restore();
      poly(g, pts, 0, -lift); g.strokeStyle = "rgba(38,14,2,0.75)"; g.lineWidth = 0.32; g.stroke();
      // a nail at each end of a plank
      if (pts.length === 8) {
        const bw = maxX - minX, bh = maxY - minY, in_ = Math.min(2.4, Math.min(bw, bh) / 2);
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2 - lift;
        if (wide) { rivet(g, minX + in_, cy, 0.7); rivet(g, maxX - in_, cy, 0.7); }
        else { rivet(g, cx, minY - lift + in_, 0.7); rivet(g, cx, maxY - lift - in_, 0.7); }
      }
      shade(g, l.dim);
    });
    sp.sortY = maxY;
    return sp;
  }

  function railSprite(r) {
    const lift = 2.1 * LIFT;
    const x0 = Math.min(r.x1, r.x2) - 3, x1 = Math.max(r.x1, r.x2) + 3, y0 = Math.min(r.y1, r.y2) - lift - 3, y1 = Math.max(r.y1, r.y2) + 3;
    const sp = sprite(x0, y0, x1, y1, (g) => {
      const dx = r.x2 - r.x1, dy = r.y2 - r.y1, len = Math.hypot(dx, dy) || 1, n = Math.max(1, Math.round(len / 24));
      g.lineCap = "round";
      for (let i = 0; i <= n; i++) { // the little stands
        const x = r.x1 + (dx * i) / n, y = r.y1 + (dy * i) / n;
        frustum(g, x, y, 0, 1.3, 1.9, 0.9, "#4a3212");
      }
      const line = (w, style, off = 0) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.moveTo(r.x1, r.y1 - lift + off); g.lineTo(r.x2, r.y2 - lift + off); g.stroke(); };
      line(2.5, "#3c2506");
      line(2, "#a87722");
      line(1.15, "#e4b24c", -0.22);
      line(0.42, "#fff2c2", -0.5);
      for (const [x, y] of [[r.x1, r.y1], [r.x2, r.y2]]) rivet(g, clamp(x, 1.5, 98.5), y - lift, 1.5);
    });
    sp.sortY = Math.max(r.y1, r.y2);
    return sp;
  }

  function plateDraw(g, p, pressed, t) {
    const r = p.r;
    fillEllipse(g, p.x, p.y + 0.4, r + 1.2, (r + 1.2) * 0.96, "rgba(10,4,0,0.65)");
    const lift = pressed ? 0 : 0.9;
    fillEllipse(g, p.x, p.y - lift, r, r * 0.95, linear(g, p.x - r, p.y - r, p.x + r, p.y + r, pressed ? [[0, "#5d4416"], [1, "#8e6a24"]] : [[0, "#f3cc6c"], [0.55, "#b07d28"], [1, "#6e4a12"]]));
    g.lineWidth = r * 0.17;
    g.strokeStyle = pressed ? "#7ffbe6" : "#2aa694";
    if (pressed) { g.save(); g.shadowColor = "#5ff5dd"; g.shadowBlur = 3 * k; }
    ellipse(g, p.x, p.y - lift, r * 0.66, r * 0.63); g.stroke();
    if (pressed) g.restore();
    else {
      g.strokeStyle = `rgba(150,255,235,${0.16 + 0.14 * Math.sin(t * 3)})`;
      ellipse(g, p.x, p.y - lift, r * 0.66, r * 0.63); g.stroke();
    }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.78; rivet(g, p.x + Math.cos(a) * r * 0.86, p.y - lift + Math.sin(a) * r * 0.82, 0.55); }
  }

  // An iron portcullis: it sinks into its slot when its plate is pressed.
  function gateDraw(g, gt, up) {
    const dx = gt.x2 - gt.x1, dy = gt.y2 - gt.y1, len = Math.hypot(dx, dy), n = Math.max(2, Math.round(len / 5.5));
    const lift = 6.4 * LIFT * up;
    g.lineCap = "round";
    if (up > 0.02) {
      for (let i = 0; i <= n; i++) {
        const x = gt.x1 + (dx * i) / n, y = gt.y1 + (dy * i) / n;
        g.strokeStyle = "#17161a"; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, y + 0.2); g.lineTo(x, y - lift); g.stroke();
        g.strokeStyle = "#8d8a94"; g.lineWidth = 0.4; g.beginPath(); g.moveTo(x - 0.35, y); g.lineTo(x - 0.35, y - lift); g.stroke();
      }
    }
    const bar = (w, style, off) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.moveTo(gt.x1, gt.y1 - lift + off); g.lineTo(gt.x2, gt.y2 - lift + off); g.stroke(); };
    if (up > 0.02) { bar(3, "#17161a", 0); bar(1.8, "#2aa694", -0.25); bar(0.5, "#a8fff0", -0.7); }
  }

  // ------------------------------------------------------------ the top

  function drawTop(g, o) {
    const skin = o.skin, z = o.z || 0, tx = o.tiltX || 0, ty = o.tiltY || 0, R = 4.9, a = o.angle || 0, blur = clamp(o.blur || 0, 0, 1);
    g.save();
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    g.translate(o.x, o.y);
    if (o.scale) g.scale(o.scale, o.scale);
    const base = -z * LIFT;
    const lean = Math.min(1, Math.hypot(tx, ty));
    const cx = tx * 3.6, cy = base - 3.4 * LIFT * (1 - lean * 0.3) + ty * 2.6;
    const kx = tx * 9.4, ky = base - 10.4 * LIFT * (1 - lean * 0.55) + ty * 6.6;
    // the tip and the cone under the shoulder
    g.beginPath();
    g.moveTo(0, base + 0.2);
    g.lineTo(cx - R * 0.96, cy + 0.8);
    g.lineTo(cx + R * 0.96, cy + 0.8);
    g.closePath();
    g.fillStyle = linear(g, cx - R, 0, cx + R, 0, [[0, "#6a4722"], [0.35, "#d9a864"], [0.62, "#a6723a"], [1, "#3e2610"]]);
    g.fill();
    fillEllipse(g, 0, base - 0.1, 0.65, 0.5, "#d8d4cc");
    // the shoulder: a painted drum
    const ry = R * 0.8, thick = 1.5;
    g.beginPath();
    g.ellipse(cx, cy + thick, R, ry, 0, 0, Math.PI);
    g.ellipse(cx, cy, R, ry, 0, Math.PI, 0, true);
    g.closePath();
    g.fillStyle = skin.a; g.fill();
    g.fillStyle = linear(g, cx - R, 0, cx + R, 0, [[0, "rgba(0,0,0,0.45)"], [0.3, "rgba(255,255,255,0.14)"], [1, "rgba(0,0,0,0.6)"]]); g.fill();
    // painted rings on top, and what is painted across them, turning
    const disc = (r, color) => fillEllipse(g, cx + (kx - cx) * (1 - r) * 0.1, cy - (1 - r) * 0.9, R * r, ry * r, color);
    disc(1, skin.a);
    disc(0.8, skin.b);
    disc(0.6, skin.c);
    disc(0.36, skin.b);
    const marks = 5;
    for (let ghost = 0; ghost < (blur > 0.3 ? 4 : 1); ghost++) {
      const ga = (g.globalAlpha = (o.alpha === undefined ? 1 : o.alpha) * (ghost ? 0.32 - ghost * 0.07 : 0.95));
      if (ga <= 0) continue;
      const turn = a - ghost * 0.22 * blur;
      for (let i = 0; i < marks; i++) {
        const m = turn + (i * TAU) / marks;
        g.beginPath();
        g.ellipse(cx, cy - 0.2, R * 0.98, ry * 0.98, 0, m, m + 0.42);
        g.ellipse(cx, cy - 0.2, R * 0.82, ry * 0.82, 0, m + 0.42, m, true);
        g.closePath();
        g.fillStyle = skin.b; g.fill();
        const q = m + TAU / (marks * 2);
        fillEllipse(g, cx + Math.cos(q) * R * 0.7, cy - 0.35 + Math.sin(q) * ry * 0.7, R * 0.09, ry * 0.09, skin.a === skin.c ? skin.b : "#fff6dc");
      }
    }
    g.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    // one lamp: a gloss that does not turn
    ellipse(g, cx, cy - 0.15, R, ry);
    g.fillStyle = radial(g, cx - R * 0.45, cy - ry * 0.55, 0, R * 1.75, [[0, "rgba(255,250,235,0.62)"], [0.22, "rgba(255,240,210,0.16)"], [0.55, "rgba(0,0,0,0)"], [1, "rgba(20,5,0,0.52)"]]);
    g.fill();
    g.strokeStyle = "rgba(255,245,220,0.5)"; g.lineWidth = 0.28;
    g.beginPath(); g.ellipse(cx, cy - 0.1, R - 0.15, ry - 0.15, 0, Math.PI * 0.95, Math.PI * 1.6); g.stroke();
    if (blur > 0.2) { // streaks of light chasing round
      g.strokeStyle = `rgba(255,255,255,${0.35 * blur})`; g.lineWidth = 0.35;
      for (let i = 0; i < 2; i++) { const m = a * 1.7 + i * Math.PI; g.beginPath(); g.ellipse(cx, cy - 0.3, R * 0.9, ry * 0.9, 0, m, m + 1.1); g.stroke(); }
    }
    // the stem and its brass knob
    g.lineCap = "round";
    g.strokeStyle = "#3c220d"; g.lineWidth = 1.9;
    g.beginPath(); g.moveTo(cx, cy - 0.7); g.lineTo(kx, ky); g.stroke();
    g.strokeStyle = "#c79456"; g.lineWidth = 0.75;
    g.beginPath(); g.moveTo(cx - 0.3, cy - 0.9); g.lineTo(kx - 0.3, ky + 0.2); g.stroke();
    fillEllipse(g, kx, ky, 1.75, 1.65, radial(g, kx - 0.6, ky - 0.65, 0, 2.5, [[0, "#ffffff"], [0.22, skin.knob], [0.85, skin.knob], [1, "#8a5a1c"]]));
    fillEllipse(g, kx, ky, 1.75, 1.65, radial(g, kx - 0.5, ky - 0.6, 0.6, 2.3, [[0, "rgba(0,0,0,0)"], [1, "rgba(60,28,0,0.42)"]]));
    g.restore();
  }

  function topIcon(c, skin, css) {
    const r = Math.min(window.devicePixelRatio || 1, 2.5), size = css * r;
    c.width = size; c.height = size;
    c.style.width = c.style.height = `${css}px`;
    const g = c.getContext("2d"), u = size / 13.5;
    g.setTransform(u, 0, 0, u, size / 2, size * 0.8);
    g.globalAlpha = 0.5; g.drawImage(dot(), -5, -2, 11.5, 4.5); g.globalAlpha = 1;
    drawTop(g, { x: 0, y: 0, skin, angle: 0.5 });
  }

  // ------------------------------------------------------------ the table that does not move

  function buildScene(level, opts) {
    const old = scene;
    const sc = {
      level, opts,
      floor: makeCanvas(canvas.width, canvas.height),
      debris: makeCanvas(canvas.width, canvas.height),
      sprites: [], blocks: [], rails: [], stones: [],
      gateUp: level.gates.map(() => 1), pulse: new Float32Array(level.circles.length),
      lay: { ox: lay.ox, oy: lay.oy, s: lay.s, dpr },
    };
    level.circles.forEach((c, i) => {
      let sp;
      if (c.kind === "pot") sp = potSprite(c.x, c.y, c.r);
      else if (c.kind === "bottle") sp = bottleSprite(c.x, c.y, c.r, hueOf(i));
      else if (c.kind === "keg") sp = kegSprite(c.x, c.y, c.r);
      else if (c.kind === "bumper") sp = bumperSprite(c.x, c.y, c.r);
      else sp = postSprite(c.x, c.y, c.r);
      sc.sprites.push(sp);
    });
    sc.blocks = level.blocks.map(blockSprite);
    sc.rails = level.rails.map(railSprite);
    sc.stones = level.stones.map((s, i) => stoneSprite(s.r, i));
    paintFloor(sc);
    // A turned phone keeps its litter.
    if (old && opts && opts.keep) {
      const g = sc.debris.getContext("2d"), a = old.lay, f = (lay.s * dpr) / (a.s * a.dpr);
      g.setTransform(f, 0, 0, f, lay.ox * dpr - a.ox * a.dpr * f, lay.oy * dpr - a.oy * a.dpr * f);
      g.drawImage(old.debris, 0, 0);
    }
    scene = sc;
  }

  const hueOf = (i) => (i * 2 + 0) % 3;

  function paintFloor(sc) {
    const g = sc.floor.getContext("2d"), L = sc.level, cw = sc.floor.width, ch = sc.floor.height;
    const world = () => g.setTransform(k, 0, 0, k, lay.ox * dpr, lay.oy * dpr);
    // the dark room round the table
    g.fillStyle = "#0d0806"; g.fillRect(0, 0, cw, ch);
    world();
    g.fillStyle = pattern(g, tex.table, 190, 31, 11, 0);
    g.globalAlpha = 0.22;
    g.fillRect(-lay.ox / lay.s - 2, -lay.oy / lay.s - 2, W / lay.s + 4, H / lay.s + 4);
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const mx = (lay.ox + 38 * lay.s) * dpr, my = (lay.oy + 45 * lay.s) * dpr;
    g.fillStyle = radial(g, mx, my, 40 * k, Math.max(cw, ch) * 0.85, [[0, "rgba(255,150,60,0.10)"], [0.45, "rgba(10,5,2,0.35)"], [1, "rgba(3,2,2,0.9)"]]);
    g.fillRect(0, 0, cw, ch);
    world();

    // the table's own shadow in the room
    g.save();
    g.shadowColor = "rgba(0,0,0,0.85)"; g.shadowBlur = 16 * k; g.shadowOffsetX = 3 * k; g.shadowOffsetY = 6 * k;
    g.fillStyle = "#1a100a";
    g.fillRect(-RIM, -RIM - RIM_H * LIFT, 100 + RIM * 2, 150 + RIM * 2 + RIM_H * LIFT + DROP);
    g.restore();

    // the worn wood under the lamp
    g.save();
    g.beginPath(); g.rect(0, -RIM_H * LIFT, 100, 150 + RIM_H * LIFT); g.clip();
    g.fillStyle = pattern(g, tex.table, 118, -7, 3);
    g.fillRect(0, -RIM_H, 100, 150 + RIM_H);
    g.fillStyle = "rgba(34,16,8,0.2)"; g.fillRect(0, -RIM_H, 100, 160);
    g.globalCompositeOperation = "soft-light";
    g.fillStyle = radial(g, LAMP.x + 14, LAMP.y + 40, 0, 120, [[0, "rgba(255,214,140,0.9)"], [0.55, "rgba(255,170,90,0.35)"], [1, "rgba(30,14,50,0.7)"]]);
    g.fillRect(0, -RIM_H, 100, 160);
    g.globalCompositeOperation = "lighter";
    g.fillStyle = radial(g, LAMP.x + 10, LAMP.y + 34, 0, 95, [[0, "rgba(120,72,30,0.24)"], [0.5, "rgba(80,40,14,0.1)"], [1, "rgba(0,0,0,0)"]]);
    g.fillRect(0, -RIM_H, 100, 160);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = radial(g, 40, 62, 42, 132, [[0, "rgba(10,4,2,0)"], [1, "rgba(10,4,2,0.62)"]]);
    g.fillRect(0, -RIM_H, 100, 160);
    g.restore();

    // old marks on the bench
    g.lineCap = "round";
    const seed = (L.def.name || "").length * 31 + (L.def.id ? L.def.id.charCodeAt(3) * 97 + L.def.id.charCodeAt(1) : 5);
    for (let i = 0; i < 26; i++) {
      const x = 4 + noise(seed, i) * 92, y = 4 + noise(seed, i + 100) * 142, a = noise(seed, i + 200) * TAU, len = 1.5 + noise(seed, i + 300) * 7;
      g.strokeStyle = i % 3 ? "rgba(20,8,2,0.28)" : "rgba(255,214,160,0.13)";
      g.lineWidth = 0.18 + noise(seed, i + 400) * 0.22;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.3) * len * 0.5, y + Math.sin(a + 0.3) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
    // two rings left by old mugs
    for (let i = 0; i < 2; i++) {
      const x = 12 + noise(seed, i + 500) * 76, y = 12 + noise(seed, i + 600) * 126;
      g.strokeStyle = "rgba(25,9,2,0.2)"; g.lineWidth = 0.9;
      g.beginPath(); g.arc(x, y, 6 + noise(seed, i + 700) * 3, noise(seed, i) * 5, noise(seed, i) * 5 + 4.4); g.stroke();
    }

    if (!sc.opts || !sc.opts.noStart) chalkCircle(g, L.start[0], L.start[1], 7.6);

    // chalk lines from each plate to its gate
    for (const p of L.plates) {
      for (const n of p.opens) {
        const gt = L.gates[n], ex = (gt.x1 + gt.x2) / 2, ey = (gt.y1 + gt.y2) / 2;
        g.strokeStyle = "rgba(140,240,220,0.42)"; g.lineWidth = 0.75; g.setLineDash([2, 2.4]);
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
      }
    }
    for (const gt of L.gates) { // the slot a gate sinks into
      g.strokeStyle = "rgba(8,3,0,0.8)"; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(gt.x1, gt.y1); g.lineTo(gt.x2, gt.y2); g.stroke();
    }

    for (const h of L.holes) holeDraw(g, h);

    // shadows of what never moves
    const blurred = (draw, blur, color) => {
      g.save();
      const far = 4000;
      g.shadowColor = color; g.shadowBlur = blur * k; g.shadowOffsetX = far * k; g.shadowOffsetY = 0;
      g.translate(-far, 0);
      draw();
      g.restore();
    };
    for (const pts of L.blocks) {
      let cx = 0, cy = 0; for (let i = 0; i < pts.length; i += 2) { cx += pts[i]; cy += pts[i + 1]; }
      cx /= pts.length / 2; cy /= pts.length / 2;
      const c = castAt(cx, cy, 8);
      g.save(); g.beginPath(); g.rect(0, 0, 100, 150); g.clip();
      blurred(() => {
        g.fillStyle = "#000";
        // the block swept along its shadow
        for (let t = 0; t <= 1; t += 0.25) { poly(g, pts, c.x * t, c.y * t); g.fill(); }
      }, 2.6, "rgba(8,3,0,0.68)");
      blurred(() => { g.fillStyle = "#000"; poly(g, pts, 0.4, 0.7); g.fill(); }, 0.9, "rgba(8,3,0,0.75)");
      g.restore();
    }
    for (const r of L.rails) {
      g.save(); g.beginPath(); g.rect(0, 0, 100, 150); g.clip();
      blurred(() => {
        g.strokeStyle = "#000"; g.lineWidth = 2; g.lineCap = "round";
        const c = castAt((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2, 3.2);
        g.beginPath(); g.moveTo(r.x1 + c.x, r.y1 + c.y); g.lineTo(r.x2 + c.x, r.y2 + c.y); g.stroke();
      }, 1, "rgba(8,3,0,0.6)");
      g.restore();
    }
    L.circles.forEach((c) => { if (c.kind === "bumper" || c.kind === "post") shadow(g, c.x, c.y, c.r, c.kind === "post" ? 8 : 4.5); });

    // the rim's shadow falls in along the two sides nearest the lamp
    g.fillStyle = linear(g, 0, -RIM_H * LIFT, 0, 7, [[0, "rgba(8,3,0,0.6)"], [1, "rgba(8,3,0,0)"]]);
    g.fillRect(0, 0, 100, 7);
    g.fillStyle = linear(g, 0, 0, 6, 0, [[0, "rgba(8,3,0,0.55)"], [1, "rgba(8,3,0,0)"]]);
    g.fillRect(0, 0, 6, 150);
    g.fillStyle = linear(g, 100, 0, 97, 0, [[0, "rgba(8,3,0,0.35)"], [1, "rgba(8,3,0,0)"]]);
    g.fillRect(97, 0, 3, 150);

    rimDraw(g);
  }

  function chalkCircle(g, x, y, r) {
    g.lineCap = "round";
    for (let pass = 0; pass < 3; pass++) {
      const n = 46;
      for (let i = 0; i < n; i++) {
        if (noise(i, pass + 77) < 0.14) continue;
        const a = (i / n) * TAU, b = ((i + 0.85) / n) * TAU, rr = r + (noise(i, pass) - 0.5) * 0.55;
        g.strokeStyle = `rgba(246,236,214,${0.18 + noise(i, pass + 5) * 0.34})`;
        g.lineWidth = 0.28 + noise(i, pass + 9) * 0.34;
        g.beginPath(); g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); g.lineTo(x + Math.cos(b) * rr, y + Math.sin(b) * rr); g.stroke();
      }
    }
    for (let i = 0; i < 4; i++) { // tick marks
      const a = (i / 4) * TAU;
      g.strokeStyle = "rgba(246,236,214,0.4)"; g.lineWidth = 0.45;
      g.beginPath(); g.moveTo(x + Math.cos(a) * (r + 1.2), y + Math.sin(a) * (r + 1.2)); g.lineTo(x + Math.cos(a) * (r + 2.8), y + Math.sin(a) * (r + 2.8)); g.stroke();
    }
  }

  // A hole must read as one at a glance: a worn brass-edged mouth with nothing under it.
  function holeDraw(g, h) {
    const r = h.r;
    fillEllipse(g, h.x, h.y, r + 1.1, r + 1.1, radial(g, h.x, h.y, r - 0.4, r + 1.1, [[0, "rgba(15,6,0,0.9)"], [1, "rgba(15,6,0,0)"]]));
    fillEllipse(g, h.x, h.y, r, r, "#050203");
    g.save(); ellipse(g, h.x, h.y, r, r); g.clip();
    // the far wall of the shaft, catching a little lamp light
    fillEllipse(g, h.x, h.y, r, r, linear(g, h.x, h.y - r, h.x, h.y + r * 0.35, [[0, "rgba(124,70,36,0.95)"], [0.35, "rgba(52,26,14,0.7)"], [1, "rgba(0,0,0,0)"]]));
    fillEllipse(g, h.x + r * 0.05, h.y + r * 0.34, r * 0.98, r * 0.94, radial(g, h.x, h.y + r * 0.4, r * 0.35, r, [[0, "#020101"], [0.8, "#050203"], [1, "rgba(5,2,3,0.4)"]]));
    g.restore();
    g.lineWidth = 0.8;
    g.strokeStyle = linear(g, h.x - r, h.y - r, h.x + r, h.y + r, [[0, "rgba(60,32,12,0.95)"], [0.5, "rgba(150,100,44,0.9)"], [1, "rgba(255,210,130,0.95)"]]);
    ellipse(g, h.x, h.y, r - 0.25, r - 0.25); g.stroke();
    g.lineWidth = 0.22; g.strokeStyle = "rgba(0,0,0,0.65)";
    ellipse(g, h.x, h.y, r + 0.3, r + 0.3); g.stroke();
  }

  // A high iron rim with a brass lip, bolted at the corners.
  function rimDraw(g) {
    const up = RIM_H * LIFT;
    // the inner face of the far side
    g.fillStyle = linear(g, 0, -up, 0, 0, [[0, "#4a3b36"], [0.25, "#2a201e"], [1, "#0d0807"]]);
    g.fillRect(0, -up, 100, up);
    g.fillStyle = "rgba(255,196,110,0.18)"; g.fillRect(0, -up, 100, 0.5);
    // the top of the rim: its near side is level with the floor, so that nothing there is covered
    const tall = 150 + RIM * 2 + up;
    const frame = () => {
      g.beginPath();
      g.rect(-RIM, -RIM - up, 100 + RIM * 2, tall);
      g.rect(100, -up, -100, 150 + up);
    };
    frame(); g.fillStyle = pattern(g, tex.iron, 40); g.fill("evenodd");
    g.fillStyle = linear(g, -RIM, -RIM, 100, 150, [[0, "rgba(255,196,130,0.22)"], [0.35, "rgba(40,22,16,0.25)"], [1, "rgba(4,2,4,0.62)"]]); g.fill("evenodd");
    // its outer edge, and the drop below the near side
    g.strokeStyle = "rgba(0,0,0,0.8)"; g.lineWidth = 0.6;
    g.strokeRect(-RIM, -RIM - up, 100 + RIM * 2, tall);
    g.strokeStyle = "rgba(255,214,160,0.3)"; g.lineWidth = 0.35;
    g.strokeRect(-RIM + 0.6, -RIM - up + 0.6, 100 + RIM * 2 - 1.2, tall - 1.2);
    g.fillStyle = linear(g, 0, 150 + RIM, 0, 150 + RIM + DROP, [[0, "#382a25"], [1, "#0b0706"]]);
    g.fillRect(-RIM, 150 + RIM, 100 + RIM * 2, DROP);
    // brass lip round the inside
    const lip = linear(g, 0, 0, 100, 150, [[0, "#ffe0a0"], [0.3, "#c08c3c"], [0.65, "#8a5f24"], [1, "#6a4718"]]);
    g.strokeStyle = lip; g.lineWidth = 1.1;
    g.strokeRect(-0.55, -up - 0.55, 101.1, 150 + up + 1.1);
    g.strokeStyle = "rgba(30,14,0,0.7)"; g.lineWidth = 0.25;
    g.strokeRect(-1.15, -up - 1.15, 102.3, 150 + up + 2.3);
    // corner plates and bolts
    const mid = RIM / 2 + 0.4;
    for (const [x, y, sx, sy] of [[-RIM, -RIM - up, 1, 1], [100 + RIM, -RIM - up, -1, 1], [-RIM, 150 + RIM, 1, -1], [100 + RIM, 150 + RIM, -1, -1]]) {
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x + sx * 13, y); g.lineTo(x + sx * 13, y + sy * RIM); g.lineTo(x + sx * RIM, y + sy * RIM); g.lineTo(x + sx * RIM, y + sy * 13); g.lineTo(x, y + sy * 13); g.closePath();
      g.fillStyle = linear(g, x, y, x + sx * 12, y + sy * 12, [[0, "#f0c574"], [0.4, "#b27f30"], [1, "#6d4815"]]); g.fill();
      g.strokeStyle = "rgba(40,20,0,0.75)"; g.lineWidth = 0.3; g.stroke();
      rivet(g, x + sx * mid, y + sy * mid, 1.25);
      rivet(g, x + sx * 10.5, y + sy * RIM / 2, 0.8);
      rivet(g, x + sx * RIM / 2, y + sy * 10.5, 0.8);
    }
    for (let i = 1; i <= 3; i++) { rivet(g, -RIM / 2, (150 * i) / 4 - up, 0.85); rivet(g, 100 + RIM / 2, (150 * i) / 4 - up, 0.85); }
    rivet(g, 50, -RIM / 2 - up, 0.85); rivet(g, 50, 150 + RIM / 2, 0.85);
  }

  function setLevel(level, opts = {}) {
    clearFx();
    scene = null;
    buildScene(level, opts);
  }
  function rebuild() { if (scene) buildScene(scene.level, Object.assign({}, scene.opts, { keep: true })); }

  function clearFx() {
    for (const key in fx) fx[key].length = 0;
    shake = 0; zoom = { amount: 0, target: 0, x: 50, y: 75 };
    topAnim.trail.length = 0; topAnim.fallen = 0; topAnim.sunk = 0;
  }
  // The same level, whole again: "Again" sweeps the litter away.
  function sweep() {
    if (!scene) return;
    clearFx();
    scene.debris.getContext("2d").clearRect(0, 0, scene.debris.width, scene.debris.height);
    scene.gateUp = scene.level.gates.map(() => 1);
    scene.pulse.fill(0);
  }

  // ------------------------------------------------------------ things that fly

  function addShards(x, y, n, colors, edge, vx, vy, opts = {}) {
    const size = opts.size || 1.7, power = opts.power || 52;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.25, 1) * power, s = size * (i < n * 0.25 ? rnd(1.1, 1.7) : rnd(0.45, 1.05));
      const pts = [], corners = 3 + ((Math.random() * 2) | 0);
      for (let c = 0; c < corners; c++) { const q = (c / corners) * TAU + rnd(-0.5, 0.5), rr = s * rnd(0.5, 1.25); pts.push(Math.cos(q) * rr, Math.sin(q) * rr * (opts.long || 0.8)); }
      fx.shards.push({
        x: x + Math.cos(a) * rnd(0, 2.5), y: y + Math.sin(a) * rnd(0, 2), z: rnd(1, 9),
        vx: Math.cos(a) * v + vx * 0.28, vy: Math.sin(a) * v + vy * 0.28, vz: rnd(8, 58),
        a: rnd(0, TAU), va: rnd(-14, 14), flip: rnd(0, TAU), pts,
        color: colors[(Math.random() * colors.length) | 0], edge, age: 0,
      });
    }
    if (fx.shards.length > 420) fx.shards.splice(0, fx.shards.length - 420).forEach(settle);
  }
  function addDust(x, y, n, color, size, spread = 20, z = 2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.2, 1) * spread;
      fx.dust.push({ x: x + rnd(-1.5, 1.5), y: y + rnd(-1.5, 1.5), z: z + rnd(0, 3), vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: size * rnd(0.5, 1), grow: size * rnd(1.4, 2.6), life: 0, max: rnd(0.45, 0.95), color });
    }
    if (fx.dust.length > 160) fx.dust.splice(0, fx.dust.length - 160);
  }
  function addSparks(x, y, n, color, power, z = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.35, 1) * power;
      fx.sparks.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(0, 40), life: rnd(0.15, 0.45), color });
    }
  }
  function settle(s) {
    if (!scene) return;
    const g = scene.debris.getContext("2d");
    g.setTransform(k, 0, 0, k, lay.ox * dpr, lay.oy * dpr);
    g.globalAlpha = 0.86;
    drawShard(g, s, true);
    g.globalAlpha = 1;
  }
  function drawShard(g, s, resting) {
    const sx = s.x, sy = s.y - (resting ? 0 : s.z * LIFT);
    if (sx < 0.5 || sx > 99.5 || s.y < 0.5 || s.y > 149.5) return;
    const squash = resting ? 0.85 : Math.max(0.25, Math.abs(Math.cos(s.flip)));
    const c = Math.cos(s.a), sn = Math.sin(s.a), p = s.pts;
    const path = (dx, dy) => {
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) {
        const px = sx + dx + p[i] * c - p[i + 1] * sn, py = sy + dy + (p[i] * sn + p[i + 1] * c) * squash;
        if (i) g.lineTo(px, py); else g.moveTo(px, py);
      }
      g.closePath();
    };
    path(0.45, resting ? 0.6 : 0.5 + s.z * 0.5);
    g.fillStyle = "rgba(8,3,0,0.4)"; g.fill();
    path(0, 0);
    g.fillStyle = s.color; g.fill();
    g.strokeStyle = s.edge; g.lineWidth = 0.28; g.stroke();
  }

  // One word at a time, by the latest break: a long chain counts up in place instead of filling the table.
  function float(x, y, text, size, color = "#ffd774") {
    const had = fx.texts[0];
    // a count that follows at once stays where it is and jumps; a later one moves to the new break
    if (had && had.life < 0.22) { x = had.x; y = had.y; }
    fx.texts.length = 0;
    fx.texts.push({ x: clamp(x, 14, 86), y: clamp(y, 14, 142), text, size, color, life: 0 });
  }

  function scorch(x, y, r) {
    const g = scene.debris.getContext("2d");
    g.setTransform(k, 0, 0, k, lay.ox * dpr, lay.oy * dpr);
    g.save(); g.beginPath(); g.rect(0, 0, 100, 150); g.clip();
    // burnt wood: a soft ragged patch and a spray of soot, never a hard shape
    const blot = (bx, by, br, a) => {
      g.fillStyle = radial(g, bx, by, 0, br, [[0, `rgba(10,4,1,${a})`], [0.55, `rgba(16,7,2,${a * 0.55})`], [1, "rgba(20,8,2,0)"]]);
      g.fillRect(bx - br, by - br, br * 2, br * 2);
    };
    blot(x, y, r, 0.6);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + rnd(-0.3, 0.3), d = r * rnd(0.3, 0.75);
      blot(x + Math.cos(a) * d, y + Math.sin(a) * d, r * rnd(0.2, 0.42), 0.34);
    }
    g.fillStyle = "rgba(8,3,0,0.45)";
    for (let i = 0; i < 46; i++) {
      const a = rnd(0, TAU), d = r * rnd(0.55, 1.2);
      g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(0.12, 0.45), 0, TAU); g.fill();
    }
    g.restore();
  }

  function kick(amount) { if (!reduced) shake = Math.min(3.2, shake + amount); }

  // Turns what physics.js says happened into what is seen.
  function event(e, st) {
    if (!scene) return;
    const L = scene.level, vx = st.vx, vy = st.vy;
    if (e.type === "break") {
      const c = L.circles[e.i];
      if (e.kind === "pot") {
        addShards(e.x, e.y, 22, ["#b95a30", "#a84a26", "#d77a47", "#8a3a1c", "#e4945c"], "rgba(255,196,146,0.65)", vx, vy, { size: 2 });
        addDust(e.x, e.y, 11, "208,132,90", 3.6, 24);
      } else {
        const C = GLASS[hueOf(e.i)];
        addShards(e.x, e.y, 24, [`rgba(${C.body},0.9)`, `rgba(${C.body},0.72)`, `rgba(${C.lit},0.82)`], "rgba(255,255,255,0.75)", vx, vy, { size: 1.5, long: 0.55, power: 66 });
        addSparks(e.x, e.y, 16, C.lit, 72, 5);
        addDust(e.x, e.y, 4, C.lit, 2.6, 18);
        for (let i = 0; i < 6; i++) fx.glints.push({ x: e.x + rnd(-7, 7), y: e.y + rnd(-9, 4), life: -rnd(0, 0.25), size: rnd(1.4, 3) });
      }
      fx.flashes.push({ x: e.x, y: e.y - 3, r: 9, life: 0, max: 0.14, color: "255,236,200" });
      kick(c.kind === "pot" ? 1 : 0.75);
      if (e.n >= 2) float(e.x, e.y - 11, `×${e.n}`, Math.min(13, 6 + e.n * 0.45));
      else if (e.by === "stomp") float(e.x, e.y - 11, "Stomp!", 6.6);
      else if (e.banks > 0 && e.by === "top") float(e.x, e.y - 11, "Bank!", 6.6);
      zoom.x = e.x; zoom.y = e.y;
    } else if (e.type === "boom") {
      scorch(e.x, e.y, e.r * 0.8);
      fx.flashes.push({ x: e.x, y: e.y - 2, r: e.r * 1.7, life: 0, max: 0.26, color: "255,190,90" });
      fx.rings.push({ x: e.x, y: e.y, r: e.r, life: 0, max: 0.38 });
      addShards(e.x, e.y, 18, ["#8a5a2c", "#a8743c", "#5c3818", "#2a2628"], "rgba(255,200,130,0.5)", 0, 0, { size: 2.3, long: 0.4, power: 74 });
      addSparks(e.x, e.y, 26, "255,196,90", 105, 5);
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * TAU, v = rnd(4, 30);
        fx.dust.push({ x: e.x, y: e.y, z: rnd(2, 8), vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 3, grow: rnd(5, 9), life: -rnd(0, 0.06), max: rnd(0.25, 0.42), color: i % 2 ? "255,150,40" : "255,214,110", glow: true });
      }
      addDust(e.x, e.y, 12, "92,78,74", 6.5, 22, 6);
      kick(2.1);
      if (e.n >= 2) float(e.x, e.y - 13, `×${e.n}`, Math.min(13, 6 + e.n * 0.45), "#ffb347");
      zoom.x = e.x; zoom.y = e.y;
    } else if (e.type === "hit") {
      if (e.what === "bumper") { scene.pulse[e.i] = 1; addSparks(e.x, e.y, 7, "255,190,140", 40); }
      else if (e.what === "rim" || e.what === "post" || e.what === "rail" || e.what === "gate") { if (e.speed > 50) addSparks(e.x, e.y, Math.min(12, 2 + e.speed / 26), "255,214,130", 30 + e.speed * 0.22); }
      else if (e.what === "block") { if (e.speed > 40) { addDust(e.x, e.y, 3, "196,150,100", 2, 13); if (e.speed > 120) addShards(e.x, e.y, 3, ["#b98750", "#d0a268"], "rgba(255,220,170,0.4)", 0, 0, { size: 0.8, long: 0.3, power: 24 }); } }
      else if (e.what === "stone") { if (e.speed > 45) addDust(e.x, e.y, 4, "190,182,188", 2.2, 16); }
      if (e.speed > 180) kick(0.35);
    } else if (e.type === "hop") {
      addDust(e.x, e.y, 6, "222,190,150", 2.4, 18, 0);
      fx.rings.push({ x: e.x, y: e.y, r: 8, life: 0, max: 0.3, thin: true });
    } else if (e.type === "land") {
      addDust(e.x, e.y, 12, "222,190,150", 3.4, 30, 0);
      fx.rings.push({ x: e.x, y: e.y, r: 11, life: 0, max: 0.28, thin: true });
      kick(0.9);
    } else if (e.type === "stonefall") {
      addDust(e.x, e.y, 9, "120,100,90", 3.4, 16, 0); kick(1.1);
    } else if (e.type === "fall") {
      addDust(st.x, st.y, 5, "120,100,90", 2.4, 10, 0);
    } else if (e.type === "plate") {
      fx.rings.push({ x: e.x, y: e.y, r: 14, life: 0, max: 0.4, thin: true, color: "130,255,230" });
    } else if (e.type === "gate") {
      const gt = L.gates[e.i];
      for (let i = 0; i <= 4; i++) addDust(gt.x1 + ((gt.x2 - gt.x1) * i) / 4, gt.y1 + ((gt.y2 - gt.y1) * i) / 4, 2, "170,140,120", 2.4, 9, 0);
      kick(0.6);
    }
  }

  function updateFx(dt) {
    for (let i = fx.shards.length - 1; i >= 0; i--) {
      const s = fx.shards[i];
      s.age += dt;
      s.vz -= 190 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.a += s.va * dt; s.flip += s.va * dt * 0.8;
      s.vx *= 1 - 1.2 * dt; s.vy *= 1 - 1.2 * dt;
      if (s.x < 1) { s.x = 1; s.vx = Math.abs(s.vx) * 0.5; } if (s.x > 99) { s.x = 99; s.vx = -Math.abs(s.vx) * 0.5; }
      if (s.y < 1) { s.y = 1; s.vy = Math.abs(s.vy) * 0.5; } if (s.y > 149) { s.y = 149; s.vy = -Math.abs(s.vy) * 0.5; }
      if (s.z <= 0) {
        s.z = 0;
        if (s.vz < -16) { s.vz = -s.vz * 0.34; s.vx *= 0.6; s.vy *= 0.6; s.va *= 0.6; }
        else {
          fx.shards.splice(i, 1);
          // what lands in a hole is gone
          if (!scene.level.holes.some((h) => (s.x - h.x) * (s.x - h.x) + (s.y - h.y) * (s.y - h.y) < h.r * h.r)) settle(s);
        }
      }
    }
    for (const list of [fx.dust, fx.sparks, fx.flashes, fx.rings, fx.texts, fx.glints]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life += list === fx.sparks ? -dt : dt;
        if (list === fx.dust) { p.x += p.vx * dt; p.y += p.vy * dt; p.z += 5 * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; if (p.life > p.max) list.splice(i, 1); }
        else if (list === fx.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vz -= 150 * dt; p.z = Math.max(0, p.z + p.vz * dt); if (p.life <= 0) list.splice(i, 1); }
        else if (list === fx.texts) { if (p.life > 1.05) list.splice(i, 1); }
        else if (list === fx.glints) { if (p.life > 0.34) list.splice(i, 1); }
        else if (p.life > p.max) list.splice(i, 1);
      }
    }
  }

  function drawFx(g) {
    for (const s of fx.shards) drawShard(g, s, false);
    for (const p of fx.dust) {
      if (p.life < 0) continue;
      const t = p.life / p.max, r = p.r + p.grow * Math.sqrt(t), a = (p.glow ? 0.85 : 0.46) * (1 - t);
      if (p.glow) g.globalCompositeOperation = "lighter";
      g.fillStyle = radial(g, p.x, p.y - p.z * LIFT, 0, r, [[0, `rgba(${p.color},${a})`], [0.6, `rgba(${p.color},${a * 0.6})`], [1, `rgba(${p.color},0)`]]);
      g.fillRect(p.x - r, p.y - p.z * LIFT - r, r * 2, r * 2);
      g.globalCompositeOperation = "source-over";
    }
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    for (const p of fx.sparks) {
      g.strokeStyle = `rgba(${p.color},${Math.min(1, p.life * 4)})`; g.lineWidth = 0.5;
      g.beginPath(); g.moveTo(p.x, p.y - p.z * LIFT); g.lineTo(p.x - p.vx * 0.028, p.y - p.z * LIFT - p.vy * 0.028); g.stroke();
    }
    const big = fx.flashes.reduce((n, f) => n + (f.r > 20 ? 1 : 0), 0);
    for (const f of fx.flashes) {
      const t = f.life / f.max, r = f.r * (0.6 + 0.6 * t);
      // many blasts at once share the light, so the table never burns out to white
      const a = (0.8 * (1 - t)) / Math.sqrt(f.r > 20 ? Math.max(1, big) : 1);
      g.fillStyle = radial(g, f.x, f.y, 0, r, [[0, `rgba(255,255,235,${a})`], [0.3, `rgba(${f.color},${a * 0.75})`], [1, `rgba(${f.color},0)`]]);
      g.fillRect(f.x - r, f.y - r, r * 2, r * 2);
    }
    for (const q of fx.rings) {
      const t = q.life / q.max, r = q.r * (0.25 + 0.85 * Math.sqrt(t));
      g.strokeStyle = `rgba(${q.color || "255,222,170"},${(q.thin ? 0.6 : 0.85) * (1 - t)})`;
      g.lineWidth = q.thin ? 0.7 : 2.4 * (1 - t) + 0.4;
      ellipse(g, q.x, q.y, r, r * 0.92); g.stroke();
    }
    for (const q of fx.glints) {
      if (q.life < 0) continue;
      const s = q.size * Math.sin((q.life / 0.34) * Math.PI);
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.beginPath();
      g.moveTo(q.x - s, q.y); g.quadraticCurveTo(q.x, q.y, q.x, q.y - s); g.quadraticCurveTo(q.x, q.y, q.x + s, q.y);
      g.quadraticCurveTo(q.x, q.y, q.x, q.y + s); g.quadraticCurveTo(q.x, q.y, q.x - s, q.y); g.fill();
    }
    g.globalCompositeOperation = "source-over";
  }

  function drawTexts(g) {
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    for (const t of fx.texts) {
      const pop = t.life < 0.16 ? 0.4 + (t.life / 0.16) * 0.85 : t.life < 0.28 ? 1.25 - ((t.life - 0.16) / 0.12) * 0.25 : 1;
      g.globalAlpha = t.life > 0.75 ? Math.max(0, 1 - (t.life - 0.75) / 0.3) : 1;
      g.save();
      g.translate(t.x, t.y - t.life * 6);
      g.scale(pop, pop);
      g.font = `800 ${t.size}px Fraunces, Georgia, serif`;
      g.lineWidth = t.size * 0.24; g.strokeStyle = "rgba(35,12,2,0.92)";
      g.strokeText(t.text, 0, 0);
      g.fillStyle = t.color; g.fillText(t.text, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ the aim

  // The slingshot: a leather band drawn back behind the top, one stud for each notch of strength.
  function drawBand(g, x, y, dir, str, quiet) {
    const dx = Physics.DIR_X[dir], dy = Physics.DIR_Y[dir], len = 6.5 + str * 1.85, px = -dy, py = dx;
    const ex = x - dx * len, ey = y - dy * len, h = 2.4;
    g.lineCap = "round"; g.lineJoin = "round";
    g.globalAlpha = quiet ? 0.45 : 1;
    const band = (w, style) => {
      g.strokeStyle = style; g.lineWidth = w;
      g.beginPath();
      g.moveTo(x + px * 4.6, y + py * 4.6 - h); g.lineTo(ex + px * 1.4, ey + py * 1.4 - h);
      g.lineTo(ex - px * 1.4, ey - py * 1.4 - h); g.lineTo(x - px * 4.6, y - py * 4.6 - h);
      g.stroke();
    };
    band(1.7, "rgba(30,10,0,0.75)");
    band(0.9, "#e0a865");
    g.strokeStyle = "#7a4520"; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(ex + px * 1.5, ey + py * 1.5 - h); g.lineTo(ex - px * 1.5, ey - py * 1.5 - h); g.stroke();
    g.globalAlpha = 1;
  }

  function drawPips(g, x, y, dir, str, quiet) {
    // Twelve studs in a fan behind the top: how hard, at a glance and always in the same places.
    const back = Math.atan2(-Physics.DIR_Y[dir], -Physics.DIR_X[dir]), R = 12.2;
    g.globalAlpha = quiet ? 0.5 : 1;
    for (let i = 0; i < 12; i++) {
      const a = back - (i - 5.5) * 0.15, px = x + Math.cos(a) * R * 1.72, py = y + Math.sin(a) * R * 1.72 - 2.4;
      const on = i < str;
      g.fillStyle = "rgba(20,8,0,0.75)"; g.beginPath(); g.arc(px, py, on ? 1.35 : 0.95, 0, TAU); g.fill();
      g.fillStyle = on ? `hsl(${48 - i * 3.6},100%,${68 - i * 1.5}%)` : "rgba(255,240,214,0.4)";
      g.beginPath(); g.arc(px, py, on ? 0.95 : 0.55, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  function drawDots(g, pts, n, t, color) {
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1], f = i / Math.max(1, n - 1);
      const r = 1.18 - f * 0.55 + (reduced ? 0 : 0.14 * Math.sin(t * 7 - i * 0.9));
      g.globalAlpha = 1 - f * 0.65;
      g.fillStyle = "rgba(24,10,0,0.8)"; g.beginPath(); g.arc(x, y - 0.8, r + 0.42, 0, TAU); g.fill();
      g.fillStyle = color || "#fff3d6"; g.beginPath(); g.arc(x, y - 0.8, r, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  // The flick that "Show me" made, left on the table to copy.
  function drawGuide(g, guide, t) {
    const path = guide.path;
    const pulse = reduced ? 1 : 1 + 0.12 * Math.sin(t * 5);
    g.lineCap = "round"; g.lineJoin = "round";
    if (guide.tapOnly) return drawTapMark(g, guide.hop, pulse);
    g.strokeStyle = "rgba(140,232,255,0.5)"; g.lineWidth = 0.95; g.setLineDash([2.2, 2.6]);
    g.lineDashOffset = reduced ? 0 : -t * 7;
    g.beginPath();
    for (let i = 0; i < path.length; i += 2) { if (i) g.lineTo(path[i], path[i + 1]); else g.moveTo(path[i], path[i + 1]); }
    g.stroke(); g.setLineDash([]); g.lineDashOffset = 0;
    // where to pull back to
    const dx = Physics.DIR_X[guide.dir], dy = Physics.DIR_Y[guide.dir], len = 6.5 + guide.str * 1.85;
    const ex = guide.x - dx * len, ey = guide.y - dy * len - 2.4;
    g.strokeStyle = guide.matched ? "#aaffb0" : "rgba(150,236,255,0.95)"; g.lineWidth = 0.85;
    g.beginPath(); g.arc(ex, ey, 3.3 * pulse, 0, TAU); g.stroke();
    g.beginPath(); g.arc(ex, ey, 0.8, 0, TAU); g.fillStyle = g.strokeStyle; g.fill();
    if (guide.hop) drawTapMark(g, guide.hop, pulse);
  }

  // where to tap
  function drawTapMark(g, { x, y }, pulse) {
    g.strokeStyle = "rgba(255,224,130,0.95)"; g.lineWidth = 0.75;
    g.beginPath(); g.arc(x, y, 3.4 * pulse, 0, TAU); g.stroke();
    g.beginPath(); g.arc(x, y, 5.6 * pulse, 0, TAU); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1;
    g.font = "800 5px Fraunces, Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 1.3; g.strokeStyle = "rgba(30,12,0,0.9)";
    const tx = clamp(x, 12, 88), ty = y - 9.5;
    g.strokeText("TAP", tx, ty); g.fillStyle = "#ffe089"; g.fillText("TAP", tx, ty);
  }

  // A pointing hand, its fingertip at (x, y) in screen pixels.
  function drawHand(x, y, pressed, alpha) {
    const g = ctx;
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = alpha;
    g.translate(x, y);
    const s = pressed ? 0.94 : 1.04;
    g.scale(s, s);
    g.rotate(-0.32);
    const capsule = (x1, y1, x2, y2, r) => { g.beginPath(); g.lineCap = "round"; g.lineWidth = r * 2; g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    const parts = (grow) => {
      capsule(0, 8, 0, 34, 8 + grow); // the pointing finger
      capsule(12, 30, 12, 42, 7 + grow);
      capsule(23, 34, 23, 45, 6.6 + grow);
      capsule(-12, 44, -4, 54, 7 + grow); // the thumb
      capsule(2, 44, 20, 46, 12 + grow);
      capsule(2, 52, 18, 54, 11 + grow);
    };
    g.save(); g.shadowColor = "rgba(0,0,0,0.6)"; g.shadowBlur = 12; g.shadowOffsetY = 7;
    g.strokeStyle = "#3b1d0c"; parts(2.6); g.restore();
    g.strokeStyle = "#ffe9cc"; parts(0);
    g.strokeStyle = "rgba(150,90,50,0.55)"; g.lineWidth = 1.6; g.lineCap = "round";
    for (const [a, b, c] of [[6, 30, 42], [17.6, 34, 44]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(a, c); g.stroke(); }
    g.restore();
  }

  function drawPull(from, to, str) {
    // the thumb's own mark, in screen pixels
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = "rgba(255,240,214,0.55)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(from.x, from.y, 13, 0, TAU); ctx.stroke();
    ctx.setLineDash([2, 6]); ctx.lineCap = "round"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = str ? "rgba(255,226,170,0.34)" : "rgba(255,120,100,0.4)";
    ctx.beginPath(); ctx.arc(to.x, to.y, 24, 0, TAU); ctx.fill();
    ctx.strokeStyle = "rgba(255,240,214,0.8)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  // ------------------------------------------------------------ a frame

  // view: { state, alpha, skin, top: "live"|"idle"|"none", pop, aim, guide, demo, ghost, hopFlash }
  function frame(dt, view) {
    if (!scene) return;
    clock += dt;
    const L = scene.level, st = view.state, t = clock;
    updateFx(view.fxDt === undefined ? dt : view.fxDt);
    shake = Math.max(0, shake - dt * 9);
    zoom.amount += (zoom.target - zoom.amount) * Math.min(1, dt * 7);
    const g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#0d0806"; g.fillRect(0, 0, canvas.width, canvas.height);
    const sx = shake ? Math.sin(t * 91) * shake * k * 0.55 : 0, sy = shake ? Math.cos(t * 77) * shake * k * 0.55 : 0;
    let z = 1 + (reduced ? 0 : zoom.amount);
    const zx = (lay.ox + zoom.x * lay.s) * dpr, zy = (lay.oy + zoom.y * lay.s) * dpr;
    const base = () => g.setTransform(z, 0, 0, z, zx * (1 - z) + sx, zy * (1 - z) + sy);
    base();
    g.drawImage(scene.floor, 0, 0);
    g.drawImage(scene.debris, 0, 0);
    const world = () => { base(); g.translate(lay.ox * dpr, lay.oy * dpr); g.scale(k, k); };
    world();

    const a = st && view.alpha !== undefined ? view.alpha : 0;
    // plates and gates
    L.plates.forEach((p, i) => plateDraw(g, p, st && st.plate[i], t));
    L.gates.forEach((gt, i) => { const want = st && !st.gate[i] ? 0 : 1; scene.gateUp[i] += clamp(want - scene.gateUp[i], -dt * 2.6, dt * 6); });

    // where the top is
    const top = topPose(dt, st, a, view);

    // its trail lies on the table, under everything that stands
    drawTrail(g, view.skin, dt, top, view);

    const items = [];
    const O = L.circles;
    for (let i = 0; i < O.length; i++) {
      const c = O[i];
      if (st && !st.alive[i]) continue;
      if (c.kind === "bottle" || c.kind === "pot" || c.kind === "keg") {
        shadow(g, c.x, c.y, c.kind === "bottle" ? c.r * 1.06 : c.r, c.kind === "bottle" ? 11 : 8, c.kind === "bottle" ? 0.82 : 1);
        if (c.kind === "bottle") { // coloured light through the glass
          const off = castAt(c.x, c.y, 9), col = GLASS[hueOf(i)];
          const px = c.x + off.x * 0.55 + 0.4, py = c.y + off.y * 0.55 + 0.6;
          g.globalCompositeOperation = "lighter";
          g.fillStyle = radial(g, px, py, 0, 3.6, [[0, `rgba(${col.body},0.38)`], [1, `rgba(${col.body},0)`]]);
          g.fillRect(px - 4, py - 4, 8, 8);
          g.globalCompositeOperation = "source-over";
        }
      }
      items.push({ y: c.y, i });
    }
    for (let i = 0; i < L.stones.length; i++) {
      if (st && !st.stoneAlive[i]) continue;
      const b = i * 6, s = st ? st.stone : null;
      const x = s ? s[b + 4] + (s[b] - s[b + 4]) * a : L.stones[i].x, y = s ? s[b + 5] + (s[b + 1] - s[b + 5]) * a : L.stones[i].y;
      shadow(g, x, y, L.stones[i].r, L.stones[i].r * 1.4);
      items.push({ y, stone: i, x });
    }
    scene.blocks.forEach((sp) => items.push({ y: sp.sortY, sp }));
    scene.rails.forEach((sp) => items.push({ y: sp.sortY - 1, sp }));
    L.gates.forEach((gt, i) => items.push({ y: Math.max(gt.y1, gt.y2), gate: i }));
    if (top) {
      if (top.sunk < 0.9) shadow(g, top.x, top.y, 4.2 * (1 - top.sunk) * (view.bigTop || 1), 5 * (view.bigTop || 1), top.ghost ? 0.4 : 1, top.z);
      items.push({ y: top.z > 2 ? top.y + 40 : top.y, top });
    }
    items.sort((p, q) => p.y - q.y);

    if (view.guide) drawGuide(g, view.guide, t);
    if (view.bigTop && top) chalkCircle(g, top.x, top.y - 1, 7.2 * view.bigTop);

    for (const it of items) {
      if (it.sp) put(g, it.sp);
      else if (it.gate !== undefined) gateDraw(g, L.gates[it.gate], scene.gateUp[it.gate]);
      else if (it.stone !== undefined) put(g, scene.stones[it.stone], it.x, it.y);
      else if (it.top) {
        const o = it.top;
        if (o.sunk > 0) { g.save(); ellipse(g, o.hx, o.hy, o.hr, o.hr); g.rect(0, -20, 100, o.hy + 20); g.clip(); }
        drawTop(g, o);
        if (o.sunk > 0) g.restore();
      } else {
        const c = O[it.i], sp = scene.sprites[it.i];
        if (c.kind === "bumper") {
          const p = scene.pulse[it.i];
          scene.pulse[it.i] = Math.max(0, p - dt * 4.5);
          const f = 1 + p * 0.2;
          g.save(); g.translate(c.x, c.y); g.scale(f, f); put(g, sp); g.restore();
          if (p > 0.05) {
            g.globalCompositeOperation = "lighter";
            g.fillStyle = radial(g, c.x, c.y - 2.5, 0, c.r * 2.1, [[0, `rgba(255,150,100,${p * 0.55})`], [1, "rgba(255,80,40,0)"]]);
            g.fillRect(c.x - c.r * 2.1, c.y - 2.5 - c.r * 2.1, c.r * 4.2, c.r * 4.2);
            g.globalCompositeOperation = "source-over";
          }
        } else if (c.kind === "keg" && st && st.fuse[it.i]) {
          const f = 1 + 0.08 * Math.sin(t * 60);
          g.save(); g.translate(c.x, c.y); g.scale(f, f); put(g, sp); g.restore();
          g.globalCompositeOperation = "lighter";
          g.fillStyle = radial(g, c.x, c.y - 4, 0, 11, [[0, "rgba(255,120,40,0.65)"], [1, "rgba(255,80,0,0)"]]);
          g.fillRect(c.x - 11, c.y - 15, 22, 22);
          g.globalCompositeOperation = "source-over";
          if (Math.random() < 0.7) addSparks(c.x + 2.5, c.y, 1, "255,230,140", 22, 12);
        } else {
          put(g, sp, c.x, c.y);
        }
      }
    }
    // a top behind something tall still shows through, faintly
    if (top && !top.ghost && top.z <= 2 && top.sunk === 0 && hidden(L, st, top)) drawTop(g, Object.assign({}, top, { alpha: 0.32 }));

    drawFx(g);

    if (view.aim && view.aim.str) {
      const p = view.aim;
      drawBand(g, p.x, p.y, p.dir, p.str, p.quiet);
      drawDots(g, p.dots, p.n, t);
      drawPips(g, p.x, p.y, p.dir, p.str, p.quiet);
      // the top itself sits in the band
      if (top) drawTop(g, top);
    }
    drawTexts(g);

    if (view.aim && view.aim.from) drawPull(view.aim.from, view.aim.to, view.aim.str);
    if (view.hand) drawHand(view.hand.x, view.hand.y, view.hand.pressed, view.hand.alpha);
    // a warm bloom when a keg goes off
    let bloom = 0;
    for (const f of fx.flashes) if (f.r > 20) bloom = Math.max(bloom, 1 - f.life / f.max);
    if (bloom > 0 && !reduced) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "lighter";
      g.fillStyle = `rgba(255,150,60,${0.1 * bloom})`;
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.globalCompositeOperation = "source-over";
    }
  }

  // Is the top covered by a block, a post or a stone standing in front of it?
  function hidden(L, st, top) {
    const x = top.x, y = top.y - 2.5;
    for (let n = 0; n < L.blocks.length; n++) {
      const pts = L.blocks[n];
      let maxY = -1e9; for (let i = 1; i < pts.length; i += 2) maxY = Math.max(maxY, pts[i]);
      if (top.y >= maxY) continue;
      let inside = false;
      const py = y + 5 * LIFT;
      for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
        if ((pts[i + 1] > py) !== (pts[j + 1] > py) && x < ((pts[j] - pts[i]) * (py - pts[i + 1])) / (pts[j + 1] - pts[i + 1]) + pts[i]) inside = !inside;
      }
      if (inside) return true;
    }
    return L.circles.some((c, i) => (!st || st.alive[i]) && c.y > top.y && Math.abs(c.x - x) < c.r + 2 && c.y - top.y < c.r + 7);
  }

  // How the top stands this frame: spinning upright, wobbling as it slows, over on its side,
  // in the air, or dropping out of sight.
  function topPose(dt, st, a, view) {
    if (view.top === "none") return null;
    const L = scene.level;
    if (view.top === "idle" || !st) {
      const p = view.pop === undefined ? 1 : view.pop;
      topAnim.angle += dt * 1.6;
      topAnim.phase += dt * 2.2;
      topAnim.fallen = 0; topAnim.sunk = 0;
      const drop = (1 - p) * (1 - p);
      const x = view.at ? view.at.x : L.start[0], y = view.at ? view.at.y : L.start[1];
      const w = view.bigTop ? 0.13 : 0.075;
      return { x, y, z: drop * 14, tiltX: Math.cos(topAnim.phase) * w, tiltY: Math.sin(topAnim.phase) * w * 0.6, angle: view.bigTop ? (topAnim.angle += dt * 13) : topAnim.angle, blur: view.bigTop ? 0.9 : 0, skin: view.skin, scale: view.bigTop, sunk: 0, alpha: Math.min(1, p * 2) };
    }
    const moving = !st.done;
    const x = st.px + (st.x - st.px) * a, y = st.py + (st.y - st.py) * a;
    const speed = Math.hypot(st.vx, st.vy);
    const spinning = st.mode === Physics.SPINNING && moving;
    if (spinning) topAnim.angle += dt * (7 + speed * 0.055) * (st.spin < 0 ? -1 : 1) * (view.slow || 1);
    // wobble grows as it slows
    const tired = clamp((90 - speed) / 72, 0, 1);
    topAnim.phase += dt * (5 + tired * 9) * (st.spin < 0 ? -1 : 1) * (view.slow || 1);
    let lean = spinning ? 0.04 + tired * tired * 0.34 : 0;
    // a curving top leans into its curve
    let tx = Math.cos(topAnim.phase) * lean, ty = Math.sin(topAnim.phase) * lean * 0.8;
    if (spinning && st.spin && speed > 1) { tx += (-st.vy / speed) * st.spin * 0.1; ty += (st.vx / speed) * st.spin * 0.1; }
    if (st.mode === Physics.TOPPLED) {
      topAnim.fallen = Math.min(1, topAnim.fallen + dt * 3.4);
      const f = topAnim.fallen, settle_ = Math.sin(f * Math.PI * 3) * (1 - f) * 0.2;
      const dir = topAnim.phase;
      tx = Math.cos(dir) * (f * 0.82 + settle_); ty = Math.sin(dir) * (f * 0.4 + settle_) + f * 0.35;
    } else topAnim.fallen = 0;
    const air = st.air > 0 ? clamp(1 - (st.air - a) / Physics.C.HOP_TICKS, 0, 1) : -1;
    let z = air >= 0 ? 4 * air * (1 - air) * 12 : 0;
    const pose = { x, y, z, tiltX: tx, tiltY: ty, angle: topAnim.angle, blur: spinning ? clamp(speed / 150, 0.3, 1) : 0, skin: view.skin, sunk: 0, scale: air >= 0 ? 1 + 4 * air * (1 - air) * 0.22 : undefined, alpha: view.ghost ? 0.55 : undefined, ghost: view.ghost };
    if (st.mode === Physics.FELL) {
      let hole = null, best = 1e9;
      for (const h of L.holes) { const d = (h.x - st.x) ** 2 + (h.y - st.y) ** 2; if (d < best) { best = d; hole = h; } }
      if (hole) {
        topAnim.sunk = Math.min(1, topAnim.sunk + dt * 2.4);
        const f = topAnim.sunk;
        pose.x = x + (hole.x - x) * Math.min(1, f * 1.6); pose.y = y + (hole.y - y) * Math.min(1, f * 1.6) + f * f * 9;
        pose.scale = 1 - f * 0.5;
        pose.alpha = (view.ghost ? 0.55 : 1) * (f > 0.6 ? 1 - (f - 0.6) / 0.4 : 1);
        pose.hx = hole.x; pose.hy = hole.y; pose.hr = hole.r; pose.sunk = Math.max(0.01, f);
        pose.angle = topAnim.angle += dt * 9;
      }
    }
    return pose;
  }

  function drawTrail(g, skin, dt, top, view) {
    const trail = topAnim.trail;
    for (const p of trail) p.age += dt * (view.slow || 1);
    if (top && view.top === "live" && view.state && !view.state.done && view.state.mode === Physics.SPINNING) {
      const last = trail[trail.length - 1];
      const y = top.y - top.z * LIFT;
      if (!last || (top.x - last.x) ** 2 + (y - last.y) ** 2 > 1.2) trail.push({ x: top.x, y, age: 0, air: top.z > 1 });
    }
    while (trail.length && (trail[0].age > 0.55 || trail.length > 90)) trail.shift();
    if (trail.length < 2) return;
    g.lineCap = "round";
    g.globalCompositeOperation = "lighter";
    for (let i = 1; i < trail.length; i++) {
      const p = trail[i - 1], q = trail[i], f = 1 - q.age / 0.55;
      if (f <= 0 || (q.x - p.x) ** 2 + (q.y - p.y) ** 2 > 90) continue;
      g.strokeStyle = `rgba(${skin.trail},${f * f * (view.ghost ? 0.55 : 0.34)})`;
      g.lineWidth = f * 5.2 + 0.3;
      g.beginPath(); g.moveTo(p.x, p.y - 2); g.lineTo(q.x, q.y - 2); g.stroke();
    }
    g.globalCompositeOperation = "source-over";
  }

  return {
    SKINS, load, init, resize, setLevel, rebuild, sweep, frame, event, float, toScreen, drawTop, topIcon,
    slowZoom(on) { zoom.target = on && !reduced ? 0.07 : 0; },
    clearTrail() { topAnim.trail.length = 0; },
    set reduced(v) { reduced = !!v; },
    get reduced() { return reduced; },
    get layout() { return lay; },
    get busy() { return fx.shards.length + fx.dust.length + fx.sparks.length + fx.flashes.length + fx.texts.length; },
  };
})();
