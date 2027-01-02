// Draws the app icon and the store icon: a painted top on the workshop wood. node make-icons.cjs (needs Playwright)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const RES = path.join(__dirname, "android/app/src/main/res"), STORE = path.join(__dirname, "store");
const OAK = "data:image/jpeg;base64," + fs.readFileSync(path.resolve(__dirname, "../spinwreck/assets/tex/oak.jpg")).toString("base64");
const SIZES = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

// Runs in the page. kind: front (see-through, for the round and square masks of phones), full, round, store
async function icon({ size, kind, oak }) {
  const img = new Image(); img.src = oak; await img.decode();
  const s = document.createElement("canvas"); s.width = s.height = size; const g = s.getContext("2d");
  // the picture is 108 units wide; phones may cut away all but the middle 66
  const full = kind !== "front", zoom = full ? size / 76 : size / 108; g.translate(size / 2, size / 2); g.scale(zoom, zoom);
  if (kind === "round") { g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.clip(); }
  if (full) {
    g.drawImage(img, -54, -54, 108, 108);
    const light = g.createRadialGradient(-6, -10, 2, 0, 0, 56); light.addColorStop(0, "rgba(255,196,110,.38)"); light.addColorStop(0.5, "rgba(60,30,10,.18)"); light.addColorStop(1, "rgba(5,2,1,.82)");
    g.fillStyle = light; g.fillRect(-54, -54, 108, 108);
  }
  const ellipse = (x, y, rx, ry, fill) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  // trails of the spin
  g.lineCap = "round";
  for (const [r, a0, a1, w, al] of [[27, 0.55, 1.35, 2.6, 0.85], [31.5, 2.2, 2.9, 1.8, 0.55], [27.5, 3.75, 4.45, 2.2, 0.7]]) {
    g.beginPath(); g.ellipse(0, 4, r, r * 0.72, 0, a0, a1); g.strokeStyle = `rgba(255,214,140,${al})`; g.lineWidth = w; g.stroke();
  }
  // shadow on the table
  g.save(); g.filter = `blur(${zoom * 2.2}px)`; ellipse(5, 13, 22, 11, "rgba(0,0,0,.6)"); g.restore();
  // body: the side, then the painted face
  const side = g.createLinearGradient(-23, 0, 23, 0); side.addColorStop(0, "#7c1d14"); side.addColorStop(0.35, "#d2483a"); side.addColorStop(1, "#5c130d");
  g.beginPath(); g.moveTo(-22, 2); g.bezierCurveTo(-19, 13, -8, 17, 0, 22); g.bezierCurveTo(8, 17, 19, 13, 22, 2); g.closePath(); g.fillStyle = side; g.fill();
  ellipse(0, 2, 22, 15, side);
  ellipse(0, 0, 22, 15, "#c63d2f"); ellipse(0, -0.2, 18.4, 12.5, "#f1e2bf"); ellipse(0, -0.4, 13.2, 9, "#1f5f86"); ellipse(0, -0.6, 7.6, 5.2, "#f1e2bf");
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.25; ellipse(Math.cos(a) * 20.2, -0.1 + Math.sin(a) * 13.7, 1.7, 1.2, "#f6ead0"); }
  const gloss = g.createRadialGradient(-9, -7, 0, -9, -7, 16); gloss.addColorStop(0, "rgba(255,255,255,.55)"); gloss.addColorStop(1, "rgba(255,255,255,0)");
  ellipse(0, 0, 22, 15, gloss);
  // spindle and brass knob, leaning a little
  g.strokeStyle = "#3a2210"; g.lineWidth = 7; g.beginPath(); g.moveTo(0.5, -1); g.lineTo(-3.5, -17); g.stroke();
  g.strokeStyle = "#b98a4d"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -2); g.lineTo(-3.2, -15); g.stroke();
  const brass = g.createRadialGradient(-6.5, -22.5, 0.5, -4, -20, 8); brass.addColorStop(0, "#fff3c4"); brass.addColorStop(0.35, "#e2b44c"); brass.addColorStop(1, "#6d4a12");
  ellipse(-4.2, -19.5, 7, 7, brass);
  if (full && kind !== "store") { g.strokeStyle = "rgba(226,180,76,.75)"; g.lineWidth = 2.2; g.beginPath(); if (kind === "round") g.arc(0, 0, 36.6, 0, Math.PI * 2); else g.roundRect(-36, -36, 72, 72, 9); g.stroke(); }
  return s.toDataURL();
}

(async () => {
  const b = await chromium.launch(), save = (file, url) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64")); };
  const p = await b.newPage({ viewport: { width: 600, height: 600 } }); await p.setContent("<body></body>");
  for (const [name, size] of Object.entries(SIZES)) {
    save(`${RES}/mipmap-${name}/ic_launcher.png`, await p.evaluate(icon, { size, kind: "full", oak: OAK }));
    save(`${RES}/mipmap-${name}/ic_launcher_round.png`, await p.evaluate(icon, { size, kind: "round", oak: OAK }));
    save(`${RES}/mipmap-${name}/ic_launcher_foreground.png`, await p.evaluate(icon, { size: size * 2.25, kind: "front", oak: OAK }));
  }
  save(`${STORE}/icon-512.png`, await p.evaluate(icon, { size: 512, kind: "store", oak: OAK })); // no frame: the store rounds the corners itself
  await b.close();
})();
