// Draws the app icon and the store icon with the game's own art: node make-icons.cjs (needs Playwright)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const GAME = path.resolve(__dirname, "../game"), RES = path.join(__dirname, "android/app/src/main/res"), STORE = path.join(__dirname, "store");
const SIZES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

// Runs in the page. kind: front (see-through, for the round and square masks of phones), full, round
function icon({ size, kind }) {
  const s = document.createElement("canvas"); s.width = s.height = size; const g = s.getContext("2d");
  // the picture is 108 units wide; phones may cut away all but the middle 66
  const full = kind !== "front", zoom = full ? size / 76 : size / 108; g.translate(size / 2, size / 2); g.scale(zoom, zoom);
  if (kind === "round") { g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.clip(); }
  if (full) { g.fillStyle = "#1f5a5f"; g.fillRect(-54, -54, 108, 108); }
  g.fillStyle = "#ffe3c2"; g.beginPath(); for (let i = 0; i < 19; i++) { const a = (i + 0.35 * Math.sin(i * 7)) / 19 * Math.PI * 2, r = 25.4 + 0.5 * Math.sin(i * 5); g.lineTo(7 + Math.cos(a) * r, -5 + Math.sin(a) * r); } g.fill();
  g.fillStyle = "#f6cfa6"; for (const [x, y, r] of [[19, -17, 3.4], [22, 5, 4.4], [-6, 11, 3]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  const glow = (x, y, r, a) => { g.globalAlpha = a; g.drawImage(Art.light("216,245,106"), x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  glow(-12, 6, 30, 0.9);
  // the bug on a sheet of its own, then a cream piece cut out around it, which throws the shadow
  const [b, q] = [document.createElement("canvas")].flatMap((e) => { e.width = e.height = size; return [e, e.getContext("2d")]; });
  q.translate(size / 2, size / 2); q.scale(zoom, zoom); q.translate(-3, 3); q.rotate(-0.22); q.scale(2.15, 2.15); Art.bug(q, "216,245,106", 0.3);
  g.setTransform(1, 0, 0, 1, 0, 0); g.shadowColor = "#0b2a33"; g.shadowOffsetX = size * 0.012; g.shadowOffsetY = size * 0.016; const e = document.createElement("canvas"), m = e.getContext("2d"); e.width = e.height = size; for (let k = 0; k < 24; k++) m.drawImage(b, Math.cos(k * Math.PI / 12) * size * 0.012, Math.sin(k * Math.PI / 12) * size * 0.012); m.globalCompositeOperation = "source-in"; m.fillStyle = "#fff1d2"; m.fillRect(0, 0, size, size);
  g.drawImage(e, 0, 0); g.shadowColor = "transparent"; g.drawImage(b, 0, 0);
  return s.toDataURL();
}

(async () => {
  const b = await chromium.launch(), save = (file, url) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64")); };
  const p = await b.newPage({ viewport: { width: 1024, height: 500 } }); await p.goto(`file://${GAME}/index.html#test`); await p.waitForTimeout(700);
  for (const [name, size] of Object.entries(SIZES)) {
    save(`${RES}/mipmap-${name}/ic_launcher.png`, await p.evaluate(icon, { size, kind: "full" }));
    save(`${RES}/mipmap-${name}/ic_launcher_round.png`, await p.evaluate(icon, { size, kind: "round" }));
    save(`${RES}/mipmap-${name}/ic_launcher_foreground.png`, await p.evaluate(icon, { size: size * 2.25, kind: "front" }));
  }
  save(`${STORE}/icon-512.png`, await p.evaluate(icon, { size: 512, kind: "full" }));
  await b.close();
})();
