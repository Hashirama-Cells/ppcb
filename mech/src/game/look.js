// Colours and small drawn textures. One place, so everything belongs together.
import * as THREE from 'three';

export const HEX = {
  salt: '#F2E9DA', shade: '#D9C6B2', water: '#1FA79F', foam: '#E9FBF4', plum: '#5A2A55', plumLight: '#E7A6C8', skyTop: '#F7A48B', skyLow: '#FFD9A0',
  you: '#1E4ED8', youRim: '#0F2466', foe: '#FF6B1A', foeRim: '#7A2408', cream: '#FFF4DC', iron: '#7B3326', dark: '#3A1C1E', ink: '#1B1430', sun: '#FFD23F',
  breaker: '#FFD23F', needle: '#2FD3B5', spray: '#F25CA2', mortar: '#9A6BF0',
};
const cache = new Map();
/** colour in the renderer's own (linear) space */
export const col = hex => { let c = cache.get(hex); if (!c) cache.set(hex, c = new THREE.Color(hex)); return c; };
export const GUN_COLOUR = { breaker: HEX.breaker, needle: HEX.needle, spray: HEX.spray, mortar: HEX.mortar };
/** the player's own paints. All of them cool, so nobody is ever taken for the other side */
export const PAINTS = { cobalt: '#1E4ED8', harbour: '#17307E', sky: '#2C8CEB', violet: '#5B3BD0', sea: '#0E8A86', slate: '#4A5F86' };
export const TEAM = [HEX.you, HEX.foe];

let s = 7; const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** one tile of noise for all materials: r soft blotches, g crack lines, b fine grain */
export function noiseTexture(size = 128) {
  const d = new Uint8Array(size * size * 4), grid = n => { const g = Array.from({ length: n * n }, rand); return (x, y) => { const u = x * n, v = y * n, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h), at = (p, q) => g[(p % n) + (q % n) * n]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const g1 = grid(6), g2 = grid(13), g3 = grid(29), g4 = grid(64), pts = Array.from({ length: 26 }, () => [rand(), rand()]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, k = (x + y * size) * 4; let a = 9, b = 9;
    const wu = u + (g2(u, v) - .5) * .05, wv = v + (g2(v, u) - .5) * .05;
    for (const [px, py] of pts) { let dx = Math.abs(wu - px), dy = Math.abs(wv - py); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const r = Math.hypot(dx, dy); if (r < a) { b = a; a = r; } else if (r < b) b = r; }
    d[k] = 255 * (g1(u, v) * .5 + g2(u, v) * .32 + g3(u, v) * .18); d[k + 1] = 255 * Math.min(1, (b - a) * 14); d[k + 2] = 255 * g4(u, v); d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** the floor picture: one pixel is one tile of 25 cm, so what is drawn here becomes a mosaic. x -30..30, z -20..20 */
export function mosaic() {
  const W = 240, H = 160, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  const X = x => (x + 30) * 4, Z = z => (z + 20) * 4;
  g.fillStyle = '#EFE4D2'; g.fillRect(0, 0, W, H);
  // borders along the walls and round the basin
  const frame = (x, z, w, h, t, f) => { g.fillStyle = f; g.fillRect(X(x), Z(z), w * 4, t); g.fillRect(X(x), Z(z + h) - t, w * 4, t); g.fillRect(X(x), Z(z), t, h * 4); g.fillRect(X(x + w) - t, Z(z), t, h * 4); };
  frame(-29.25, -19.25, 58.5, 38.5, 2, '#1D8F8C'); frame(-28.25, -18.25, 56.5, 36.5, 1, '#E58A6B');
  frame(-11.5, -9.5, 23, 19, 2, '#17307E'); frame(-12.25, -10.25, 24.5, 20.5, 1, '#1FA79F');
  // both ends in the colours of the two sides
  for (const [sx, a, b] of [[-1, '#3E68D9', '#1E3FA8'], [1, '#F08A4B', '#C9541B']]) {
    for (let k = 0; k < 3; k++) { g.fillStyle = k % 2 ? b : a; g.beginPath(); g.arc(X(sx * 26), Z(-9 + k * 9), 11, 0, 7); g.fill(); g.fillStyle = '#EFE4D2'; g.beginPath(); g.arc(X(sx * 26), Z(-9 + k * 9), 8, 0, 7); g.fill(); g.fillStyle = k % 2 ? a : b; g.beginPath(); g.arc(X(sx * 26), Z(-9 + k * 9), 4.5, 0, 7); g.fill(); }
    for (let k = -4; k <= 4; k++) { g.fillStyle = a; g.save(); g.translate(X(sx * 20.4), Z(k * 4.2)); g.scale(-sx, 1); g.beginPath(); g.moveTo(-4, -5); g.lineTo(3, 0); g.lineTo(-4, 5); g.lineTo(-1, 0); g.fill(); g.restore(); }
  }
  // the basin: deep water colours and a big squid
  const deep = g.createLinearGradient(X(-10), 0, X(10), 0); deep.addColorStop(0, '#BFE3D2'); deep.addColorStop(.3, '#3FB6AC'); deep.addColorStop(.7, '#3FB6AC'); deep.addColorStop(1, '#BFE3D2'); g.fillStyle = deep; g.fillRect(X(-10), Z(-8), 80, 64);
  g.fillStyle = '#17307E'; for (let k = -1; k <= 1; k++) if (k) g.fillRect(X(-10), Z(k * 5.6), 80, 2);
  g.save(); g.translate(X(0), Z(0)); g.lineCap = 'round'; g.strokeStyle = '#17307E'; g.lineWidth = 3.4;
  const arm = (a, b, c1, d1, e, f) => { g.beginPath(); g.moveTo(-3, a); g.bezierCurveTo(b, c1, d1, e, f, a * 2.2); g.stroke(); };
  for (const s of [-1, 1]) { arm(s * 2, 6, s * 3, 12, s * 14, 27); arm(s * 4, 5, s * 12, 14, s * 20, 22); arm(s * 6, 0, s * 18, 7, s * 24, 11); }
  g.beginPath(); g.moveTo(-3, 0); g.bezierCurveTo(10, 4, 16, -5, 31, 0); g.stroke();
  g.fillStyle = '#E8604C'; g.beginPath(); g.moveTo(2, -8); g.quadraticCurveTo(6, 0, 2, 8); g.quadraticCurveTo(-12, 9, -25, 0); g.quadraticCurveTo(-12, -9, 2, -8); g.fill();
  g.beginPath(); g.moveTo(-14, -5); g.lineTo(-24, -13); g.lineTo(-23, 0); g.lineTo(-24, 13); g.lineTo(-14, 5); g.fill();
  g.fillStyle = '#FFF4DC'; for (const s of [-1, 1]) { g.beginPath(); g.arc(0, s * 5, 3.2, 0, 7); g.fill(); } g.fillStyle = '#17307E'; for (const s of [-1, 1]) { g.beginPath(); g.arc(1, s * 5, 1.5, 0, 7); g.fill(); }
  g.restore();
  // rosettes in front of the bends
  for (const s of [-1, 1]) { g.save(); g.translate(X(s * 21), Z(s * -11)); for (let r = 0; r < 4; r++) { g.strokeStyle = ['#E7A6C8', '#8C4A83', '#EFE4D2', '#8C4A83'][r]; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 32 - r * 4, s > 0 ? -1.75 : 1.4, s > 0 ? .2 : 3.35); g.stroke(); } g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.flipY = false; return t;
}

/** soft dirt and shade where things stand: white is clean */
export function shadeMap(boxes) {
  const W = 480, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), X = x => (x + 30) * 8, Z = z => (z + 20) * 8;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const soft = (x, z, hx, hz, blur, a) => { g.save(); g.shadowColor = `rgba(70,30,50,${a})`; g.shadowBlur = blur; g.shadowOffsetX = 4000; g.fillStyle = '#000'; g.fillRect(X(x - hx) - 4000, Z(z - hz), hx * 16, hz * 16); g.restore(); };
  for (const b of boxes) if (b.on === 'concrete' && Math.abs(b.p.x) < 29 && Math.abs(b.p.z) < 20) { soft(b.p.x, b.p.z, b.half.x, b.half.z, 20, .55); soft(b.p.x, b.p.z, b.half.x, b.half.z, 6, .5); }
  for (const b of boxes) if (b.on === 'steel') soft(b.p.x, b.p.z, .8, .8, 14, .3);
  soft(0, 20.8, 32, 1, 26, .6); soft(0, -20.8, 32, 1, 26, .6); soft(30.8, 0, 1, 22, 26, .6); soft(-30.8, 0, 1, 22, 26, .6);
  for (let i = 0; i < 60; i++) { const r = 10 + rand() * 46, x = rand() * W, y = rand() * H, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(150,90,70,.09)'); q.addColorStop(1, 'rgba(150,90,70,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  g.strokeStyle = 'rgba(110,50,60,.16)'; g.lineWidth = 1; for (let i = 0; i < 26; i++) { let x = rand() * W, y = rand() * H, a = rand() * 6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { a += rand() - .5; x += Math.cos(a) * 7; y += Math.sin(a) * 7; g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; return t;
}
