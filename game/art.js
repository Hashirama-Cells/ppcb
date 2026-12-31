// Everything that is painted once and then copied: cheap on slow phones. Also the firefly itself.
const Art = (() => {
  // Phones from before 2022 do not know roundRect.
  CanvasRenderingContext2D.prototype.roundRect ||= function (x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
  const TAU = Math.PI * 2;
  const sheet = (w, h) => { const p = document.createElement("canvas"); p.width = Math.max(1, Math.ceil(w)); p.height = Math.max(1, Math.ceil(h)); return [p, p.getContext("2d")]; };
  const fade = (g, y0, y1, ...stops) => { const f = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => f.addColorStop(Array.isArray(s) ? s[0] : i / (stops.length - 1), Array.isArray(s) ? s[1] : s)); return f; };

  // Soft round lights, one for each colour.
  const lights = new Map();
  function light(rgb) {
    if (!lights.has(rgb)) {
      const [s, g] = sheet(128, 128), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, `rgba(${rgb},.95)`); r.addColorStop(0.18, `rgba(${rgb},.5)`); r.addColorStop(0.5, `rgba(${rgb},.13)`); r.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = r; g.fillRect(0, 0, 128, 128); lights.set(rgb, s);
    }
    return lights.get(rgb);
  }

  // Paper lanterns: 72 x 84 units, hanging from the point (36, 12).
  const LOOKS = {
    lit: { paper: ["#f2643f", "#ffb35c", "#f47a48"], ribs: "rgba(140,40,20,.35)", metal: "#7a2c1b", threads: "#ff7d52" },
    dim: { paper: ["#c4dccd", "#97beb0", "#6f9c92"], ribs: "rgba(18,57,63,.35)", metal: "#c9a45c", threads: "#c9a45c" },
    gold: { paper: ["#fff0b8", "#ffd95a", "#f0b23a"], ribs: "rgba(140,84,10,.4)", metal: "#7a2c1b", threads: "#ffe9a0" },
    goldLit: { paper: ["#ffb02e", "#ffe27a", "#ff9f2e"], ribs: "rgba(150,70,10,.4)", metal: "#7a2c1b", threads: "#ffd640" },
    // After 67: the glass is gone, only the wire is left.
    wire: { ribs: "#d9b98f", metal: "#d9b98f", threads: "#8d6a5a" }, wireLit: { ribs: "#ffc58a", metal: "#ffc58a", threads: "#ff7d52", flame: true },
  };
  const lanterns = {};
  function hangLanterns(size) {
    for (const name in LOOKS) {
      const look = LOOKS[name], [p, g] = sheet(72 * size, 84 * size); g.scale(size, size); g.translate(36, 36); g.lineCap = g.lineJoin = "round";
      const body = () => { g.moveTo(-9, -20); g.bezierCurveTo(-27, -15, -27, 15, -9, 20); g.lineTo(9, 20); g.bezierCurveTo(27, 15, 27, -15, 9, -20); g.closePath(); };
      const caps = () => { g.roundRect(-10, -25, 20, 7, 3); g.roundRect(-9, 18, 18, 6, 3); };
      const handle = () => { g.beginPath(); g.arc(0, -25, 7, Math.PI, 0); }, threads = () => { g.beginPath(); for (const q of [-4, 0, 4]) { g.moveTo(q, 25); g.quadraticCurveTo(q, 31, q * 1.3, q ? 34 : 38); } };
      // A dark edge around the whole lantern keeps it clear of every sky.
      g.strokeStyle = "rgba(11,47,54,.55)"; g.lineWidth = 4.6; handle(); g.stroke(); threads(); g.stroke(); g.lineWidth = 3; g.beginPath(); body(); caps(); g.stroke();
      g.strokeStyle = look.metal; g.lineWidth = 1.9; handle(); g.stroke();
      if (look.paper) { g.fillStyle = fade(g, -20, 20, ...look.paper); g.beginPath(); body(); g.fill(); } else {
        g.strokeStyle = look.metal; g.lineWidth = 1.7; g.beginPath(); body(); g.moveTo(-3, -20); g.bezierCurveTo(-9, -10, -9, 10, -3, 20); g.moveTo(3, -20); g.bezierCurveTo(9, -10, 9, 10, 3, 20); g.stroke();
        g.fillStyle = "rgba(255,240,220,.5)"; g.beginPath(); g.moveTo(-15, 9); g.lineTo(-20, 4); g.lineTo(-17, -2); g.closePath(); g.moveTo(12, -17); g.lineTo(17, -8); g.lineTo(9, -13); g.closePath(); g.fill(); // splinters still stuck in the frame
        if (look.flame) { g.fillStyle = "#ff8a3c"; g.beginPath(); g.moveTo(0, -11); g.quadraticCurveTo(9, 4, 0, 12); g.quadraticCurveTo(-9, 4, 0, -11); g.fill(); g.fillStyle = "#fff2b0"; g.beginPath(); g.moveTo(0, -3); g.quadraticCurveTo(4, 5, 0, 9); g.quadraticCurveTo(-4, 5, 0, -3); g.fill(); }
      }
      g.strokeStyle = look.ribs; g.lineWidth = 1.2; g.beginPath(); for (const q of [-13, -6.5, 0, 6.5, 13]) { const w = Math.sqrt(1 - (q / 20) ** 2) * 21.5; g.moveTo(-w, q); g.quadraticCurveTo(0, q + 4, w, q); } g.stroke();
      g.strokeStyle = look.paper ? "rgba(255,255,255,.35)" : "transparent"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-14, -9); g.quadraticCurveTo(-18, 0, -14, 9); g.stroke();
      g.fillStyle = look.metal; g.beginPath(); caps(); g.fill();
      g.strokeStyle = look.threads; g.lineWidth = 2; threads(); g.stroke();
      lanterns[name] = p;
    }
  }

  // The forest in three layers, far to near.
  const some = Core.rng(4);
  const HILLS = [[0.10, 250, "#3a7a76", "#5d988c", 34, 30, 34, 9], [0.18, 175, "#1f585b", "#357672", 22, 52, 48, 15], [0.30, 95, "#0b3038", "#0d363e", 13, 84, 84, 25]].map(([drift, height, top, mist, n, low, more, w]) => ({
    drift, height, top, mist, trees: Array.from({ length: n }, (_, i) => { const big = some(); return { x: (i + some() * 0.9) / n, h: low + big * big * more, w: w * (0.75 + big * 0.6), lean: (some() - 0.5) * 4 }; }) }));
  function plant(wide, scale, dpr) {
    HILLS.forEach((h, layer) => {
      const base = 180 * scale; h.up = base; h.tall = base + h.height * scale + 24;
      const [p, g] = sheet(wide * dpr, h.tall * dpr); g.scale(dpr, dpr); g.fillStyle = fade(g, base - 60 * scale, base + 150 * scale, h.top, h.mist);
      const land = (x) => base + Math.sin(x / wide * 5 + h.height) * 16 * scale;
      g.beginPath(); g.moveTo(0, h.tall); for (let x = 0; x <= wide + 12; x += 12) g.lineTo(x, land(x) - [16, 26, 44][layer] * scale); g.lineTo(wide + 12, h.tall); g.fill();
      for (const t of h.trees) {
        const x = t.x * wide, y = land(x), H = t.h * scale, w = t.w * scale, half = (k) => w * (0.22 + 0.195 * k), low = (k) => y - H + H * 0.235 * k;
        g.beginPath(); g.moveTo(x + t.lean * scale, y - H);
        for (let k = 1; k <= 4; k++) { g.quadraticCurveTo(x + half(k) * 0.35, low(k) - H * 0.1, x + half(k), low(k)); if (k < 4) g.lineTo(x + half(k) * 0.5, low(k) - H * 0.03); }
        g.lineTo(x + half(4), y + 14 * scale); g.lineTo(x - half(4), y + 14 * scale); g.lineTo(x - half(4), low(4));
        for (let k = 4; k >= 1; k--) { if (k < 4) { g.lineTo(x - half(k) * 0.5, low(k) - H * 0.03); g.lineTo(x - half(k), low(k)); } g.quadraticCurveTo(x - half(k) * 0.35, low(k) - H * 0.1, k === 1 ? x + t.lean * scale : x, low(k) - H * 0.235); }
        g.closePath(); g.fill();
      }
      if (layer === 2) { // grass at the very front
        const r = Core.rng(9); g.fillStyle = "#061f26"; g.beginPath();
        for (let x = -6; x < wide + 6; x += 5 * scale) { const H = (16 + r() * 28) * scale, b = (r() - 0.5) * 16 * scale; g.moveTo(x, h.tall); g.quadraticCurveTo(x + 1, h.tall - H * 0.6, x + b, h.tall - 22 - H); g.quadraticCurveTo(x + 5 * scale, h.tall - H * 0.5, x + 7 * scale, h.tall); }
        g.fill();
      }
      h.picture = p;
    });
  }

  // Cloud banks in the colours of the four skies. They repeat sideways without a seam.
  const banks = [];
  function brew(wide, scale, dpr) {
    [["#e9a98c", "#6d8f86"], ["#2f7276", "#0f3f49"], ["#3f9a82", "#0c5a52"], ["#ffe3bd", "#e0958a"]].forEach(([a, b], k) => {
      const r = Core.rng(11 + k), n = Math.round(26 * Math.max(1, wide / scale / 360)), puffs = Array.from({ length: n }, (_, i) => ({ x: (i + r()) / n, y: r(), r: 20 + r() * 34 })), q = dpr / 2;
      const [p, g] = sheet(wide * q, 230 * scale * q); g.scale(q, q);
      const [back, front] = [[0, 1.15], [26, 0.9]].map(([dy, m]) => () => {
        g.fillStyle = fade(g, 45 * scale, 165 * scale, a, b); g.beginPath();
        for (const f of puffs) for (const o of [-1, 0, 1]) { const u = (f.x + dy / 90) % 1, x = (u + o) * wide, y = (102 + dy + f.y * 14 + 22 * Math.cos(u * TAU)) * scale, s = f.r * m * scale; g.moveTo(x + s, y); g.arc(x, y, s, 0, TAU); g.rect(x - s * 0.9, y, s * 1.8, 230 * scale); }
        g.fill();
      });
      g.globalAlpha = 0.45; back(); g.globalAlpha = 1; front();
      g.globalCompositeOperation = "destination-out"; g.fillStyle = fade(g, 90 * scale, 228 * scale, "rgba(0,0,0,0)", [0.55, "rgba(0,0,0,.62)"], "#000"); g.fillRect(0, 90 * scale, wide, 180 * scale);
      banks[k] = p;
    });
  }

  // Two curtains of northern light. They only slide and fade while playing.
  const curtains = [0, 1].map((q) => {
    const [strip, s] = sheet(1, 128); s.fillStyle = fade(s, 0, 128, "rgba(140,120,255,0)", [0.35, "rgba(110,200,255,.35)"], [0.8, "rgba(130,255,180,.85)"], [1, "rgba(130,255,180,0)"]); s.fillRect(0, 0, 1, 128);
    const [p, g] = sheet(256, 160);
    for (let x = 0; x < 256; x++) { const u = x / 256; g.globalAlpha = Math.sin(u * Math.PI) ** 0.5 * (0.6 + 0.4 * Math.sin(u * 10 + q * 2)); g.drawImage(strip, x, 14 + q * 26 + Math.sin(u * 6 + q * 2.4) * 13 + Math.sin(u * 13) * 4, 1, 84 + 14 * Math.sin(u * 8 + q)); }
    return p;
  });

  // The firefly, seen from the side and looking right. About 28 units long.
  function bug(g, rgb, flap = 0.2, { tired = false, blink = false, body = "#17333b", face = "#2c6068", angry = false, helmet = false } = {}) {
    g.lineCap = "round";
    g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.2; g.beginPath(); g.ellipse(-4.6, 0.3, 8.8, 6.6, 0, 0, TAU); g.moveTo(11.6, -0.4); g.ellipse(5, -0.4, 6.6, 6.4, 0, 0, TAU); g.stroke();
    g.fillStyle = "rgba(240,252,255,.55)"; g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 0.7;
    for (const [off, len] of [[-0.35, 11], [0.15, 8.5]]) { g.save(); g.translate(0.5, -3.5); g.rotate(-2.15 + off + flap * 0.45); g.beginPath(); g.ellipse(len * 0.62, 0, len * 0.68, 3.5, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); }
    const oval = (colour, x, y, a, b) => { g.fillStyle = colour; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fill(); };
    oval(body, -4.6, 0.3, 8.2, 6); oval(body, 5, -0.4, 6, 5.8);
    oval(`rgb(${rgb})`, -5, 0.3, 6.9, 4.8); oval("rgba(255,255,240,.85)", -6.6, 0.1, 3.6, 2.7);
    g.strokeStyle = "rgba(23,51,59,.45)"; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-2.2, -4); g.quadraticCurveTo(-1, 0.3, -2.2, 4.6); g.stroke();
    oval(face, 5, -0.4, 4.9, 4.7);
    if (blink) { g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(4.4, -0.9); g.quadraticCurveTo(6.6, 0.6, 8.8, -0.9); g.stroke(); }
    else { oval("#fff", 6.6, -1.1, 2.7, 3); const p = tired ? 1 : 1.6; oval("#0b2028", 7.5, -0.9, p, p); oval("#fff", 7.9, -1.6, 0.6, 0.6); }
    if (angry) { g.strokeStyle = "#12081a"; g.lineWidth = 2; g.beginPath(); g.moveTo(3, -4.6); g.lineTo(9.6, -2.2); g.stroke(); }
    g.strokeStyle = body; g.lineWidth = 1.2; g.beginPath(); g.moveTo(6, -5); g.quadraticCurveTo(7, -9, 10.5, -9.5); g.moveTo(4, -5.3); g.quadraticCurveTo(4, -9.5, 7, -11); g.stroke();
    oval(`rgb(${rgb})`, 10.5, -9.5, 1.3, 1.3); oval(`rgb(${rgb})`, 7, -11, 1.3, 1.3);
    if (helmet) { g.fillStyle = "#1d1226"; g.beginPath(); g.moveTo(-2.6, -2.6); g.lineTo(-1.4, -7.2); g.lineTo(3, -9.6); g.lineTo(8, -8.6); g.lineTo(11.4, -4.4); g.lineTo(13.6, -3); g.closePath(); g.fill(); g.fillStyle = "#ff8a4c"; g.beginPath(); g.moveTo(-1.6, -3.6); g.lineTo(-0.6, -6.6); g.lineTo(3.2, -8.6); g.lineTo(7.6, -7.7); g.lineTo(10.6, -4.2); g.closePath(); g.fill(); g.fillStyle = "#ffd9ae"; g.fillRect(2.2, -8.2, 1.9, 4.3); }
  }
  // Small shapes for the trails.
  const [star, sg] = sheet(32, 32); sg.translate(16, 16); sg.fillStyle = "#effcff"; sg.beginPath(); for (let k = 0; k < 8; k++) { const r = k % 2 ? 3.4 : 14, a = k * Math.PI / 4; sg.lineTo(Math.cos(a) * r, Math.sin(a) * r); } sg.fill();
  const [petal, pg] = sheet(32, 32); pg.translate(16, 16); pg.fillStyle = "#ff9db4"; pg.beginPath(); pg.moveTo(0, 13); pg.bezierCurveTo(-15, 0, -8, -14, 0, -6); pg.bezierCurveTo(8, -14, 15, 0, 0, 13); pg.fill();

  return { light, lanterns, HILLS, banks, curtains, bug, star, petal, paint(wide, scale, dpr) { plant(wide, scale, dpr); brew(wide, scale, dpr); hangLanterns(scale * dpr * 1.4); } };
})();
