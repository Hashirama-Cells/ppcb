// Storm fight, a look test: flat hand-drawn bug-people fighting on top of one of the flight's lanterns.
// build.py defines MOTION (traced movement) and ART (pictures and sounds as data: addresses) before this.
"use strict";
(() => {
const W = 900, H = 1800, HOR = 720, F = 1800, CAM = 2.1, TAU = Math.PI * 2, INK = "#0a0809";
const DECK = { D: 7.2, R: 2.6 };
const film = location.hash === "#film";

// ---------------------------------------------------------------- small tools
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = seeded(11);
const range = (a, b) => a + (b - a) * rand();
const pick = (list) => list[Math.floor(rand() * list.length)];
const noise = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return "#" + p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, "0")).join(""); };
const project = (X, D, y = 0) => [450 + (X * F) / D, HOR + (F * (CAM - y)) / D, F / D];
const canvas = (w = 1, h = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

// ---------------------------------------------------------------- the fighters
const BUGS = {
  firefly: { name: "FIREFLY", colour: "#e09c2c", bulk: 1.0, wings: [1.2, 0.42, 3], weapon: "sword", eye: "#fff0b0" },
  moth: { name: "MOTH", colour: "#a795b4", bulk: 0.95, wings: [1.5, 0.95, 6], weapon: "crescent", eye: "#1a1420" },
  beetle: { name: "BEETLE", colour: "#2f8c7c", bulk: 1.22, wings: [0.9, 0.5, 2], weapon: "axe", eye: "#f2e6c8" },
  mantis: { name: "MANTIS", colour: "#8ca83a", bulk: 0.86, wings: [1.4, 0.34, 3], weapon: "blades", eye: "#e8ff7a" },
  wasp: { name: "WASP", colour: "#c2512c", bulk: 1.0, wings: [1.3, 0.3, 2], weapon: "spear", eye: "#ffd23a" },
};
const RIVALS = ["moth", "beetle", "mantis", "wasp"];
const HOME = [{ X: -0.72, D: 5.62 }, { X: 0.66, D: 7.55 }];
const IDLE = "2H_Melee_Idle";
const MOVES = ["2H_Melee_Attack_Chop", "2H_Melee_Attack_Slice", "2H_Melee_Attack_Stab"];
const STRIDE = MOTION.points.length * 4 + 1;
const AT = Object.fromEntries(MOTION.points.map((n, i) => [n, i * 4]));

const KEEP = { Dodge_Left: 0.14, Dodge_Right: 0.16, Death_A: 0.4 };
function sample(clip, view, t) {
  const frames = MOTION.clips[clip][view];
  const f = clamp(t * MOTION.fps, 0, frames.length - 1), i = Math.floor(f), a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)], u = f - i;
  const out = new Float32Array(STRIDE);
  for (let k = 0; k < STRIDE; k++) out[k] = a[k] + (b[k] - a[k]) * u;
  const keep = KEEP[clip];
  if (keep !== undefined) { const dx = (out[0] - frames[0][0]) * (1 - keep); for (let k = 0; k < STRIDE - 1; k += 4) out[k] -= dx; }
  return out;
}

function newFighter(i, kind) {
  return { i, bug: BUGS[kind], view: i ? "front" : "back", hp: i ? 2 : 3, max: i ? 2 : 3, off: { X: 0, D: 0 }, lunge: { X: 0, D: 0 }, knock: 0, lift: 0,
    clip: IDLE, t: i * 0.4, loop: true, driven: false, from: null, blend: 1, pose: sample(IDLE, i ? "front" : "back", i * 0.4),
    mood: "angry", xray: 0, scorch: 0, slide: 0, slideTo: 0, cache: canvas(), box: null, trail: [] };
}
function setClip(f, clip, loop = false, t = 0) {
  if (f.clip !== clip) { f.from = f.pose; f.blend = 0; }
  f.clip = clip; f.loop = loop; f.t = t; f.driven = false;
}

// ---------------------------------------------------------------- hand-drawn shapes
// a rounded, tapering piece of a body; every piece runs the same way round, so overlapping pieces merge
function capsule(ax, ay, ar, bx, by, br) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), pts = [];
  if (d <= Math.abs(ar - br) + 0.5) {
    const [cx, cy, r] = ar > br ? [ax, ay, ar] : [bx, by, br];
    for (let i = 0; i < 16; i++) pts.push(cx + Math.cos((i / 16) * TAU) * r, cy + Math.sin((i / 16) * TAU) * r);
    return pts;
  }
  const base = Math.atan2(dy, dx), spread = Math.acos(clamp((ar - br) / d, -1, 1));
  const cap = (cx, cy, r, from, to) => { for (let i = 0; i <= 7; i++) { const a = lerp(from, to, i / 7); pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
  const side = (x, y) => { const n = pts.length, px = pts[n - 2], py = pts[n - 1]; pts.push(lerp(px, x, 0.33), lerp(py, y, 0.33), lerp(px, x, 0.67), lerp(py, y, 0.67)); };
  cap(bx, by, br, base - spread, base + spread);
  side(ax + Math.cos(base + spread) * ar, ay + Math.sin(base + spread) * ar);
  cap(ax, ay, ar, base + spread, base + TAU - spread);
  side(pts[0], pts[1]);
  return pts;
}
function oval(cx, cy, rx, ry, rot = 0, n = 22) {
  const pts = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry; pts.push(cx + x * c - y * s, cy + x * s + y * c); }
  return pts;
}
function trace(path, pts, seed, wob) {
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i] + (noise(seed + i * 0.71) - 0.5) * wob, y = pts[i + 1] + (noise(seed + i * 1.37 + 40) - 0.5) * wob;
    if (i) path.lineTo(x, y); else path.moveTo(x, y);
  }
  path.closePath();
}
const LIGHT = { x: 0.62, y: -0.78 }; // toward the moon

// outline, flat colour, a hard shadow on the side away from the moon, pencil hatching in the shadow
function paint(c, parts, base, shade, o) {
  const path = new Path2D();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  parts.forEach((p, j) => {
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    trace(path, p, o.seed + j * 31.7, o.wob);
  });
  c.lineJoin = "round"; c.lineCap = "round";
  c.strokeStyle = INK; c.lineWidth = o.line * 2; c.stroke(path);
  c.save(); c.clip(path);
  c.fillStyle = shade; c.fillRect(x0 - 6, y0 - 6, x1 - x0 + 12, y1 - y0 + 12);
  c.strokeStyle = "rgba(0,0,0,.42)"; c.lineWidth = Math.max(1, o.line * 0.34); c.beginPath();
  const step = Math.max(6, o.line * 1.7), tall = y1 - y0;
  for (let q = x0 - tall; q < x1; q += step) { c.moveTo(q, y1 + 4); c.lineTo(q + tall, y0 - 4); }
  c.stroke();
  c.translate(LIGHT.x * o.cel, LIGHT.y * o.cel);
  c.fillStyle = base; c.fill(path);
  c.restore();
  // a second, lighter pencil pass that does not quite meet the first
  const sketch = new Path2D();
  parts.forEach((p, j) => trace(sketch, p, o.seed * 1.9 + j * 17.3 + 5, o.wob * 2.6));
  c.save(); c.globalAlpha = 0.28; c.globalCompositeOperation = "destination-over"; c.strokeStyle = INK; c.lineWidth = Math.max(1, o.line * 0.5); c.stroke(sketch); c.restore();
  return path;
}
function shape(c, pts, fill, seed, line, wob) {
  const path = new Path2D(); trace(path, pts, seed, wob);
  c.lineJoin = "round"; c.strokeStyle = INK; c.lineWidth = line * 2; c.stroke(path);
  c.fillStyle = fill; c.fill(path);
  return path;
}
function stroke(c, pts, colour, width) {
  c.strokeStyle = colour; c.lineWidth = width; c.lineCap = "round"; c.lineJoin = "round";
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.stroke();
}
function glow(c, x, y, r, colour, alpha) {
  const f = c.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, colour); f.addColorStop(1, "rgba(0,0,0,0)");
  c.save(); c.globalCompositeOperation = "lighter"; c.globalAlpha = alpha; c.fillStyle = f; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
}

// ---------------------------------------------------------------- one drawing of one fighter
function joints(pose, ax, ay, U) {
  return (name) => { const i = AT[name]; return { x: ax + pose[i] * U, y: ay - pose[i + 1] * U, k: pose[i + 2], z: pose[i + 3] }; };
}
const between = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), k: lerp(a.k, b.k, t), z: lerp(a.z, b.z, t) });
const toward = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / d, y: (b.y - a.y) / d }; };

function figure(c, f, ax, ay, U, time, seed) {
  const bug = f.bug, pose = f.pose, P = joints(pose, ax, ay, U), facing = pose[STRIDE - 1];
  const base = mix(bug.colour, "#0c1a26", 0.14), shade = mix(bug.colour, "#05080f", 0.62), dark = mix(bug.colour, "#08090c", 0.45), pale = mix(bug.colour, "#fff2cf", 0.35);
  const o = { seed, line: 0.0145 * U, wob: 0.011 * U, cel: 0.055 * U };
  const R = (p, r) => r * U * p.k * bug.bulk;
  const cap = (a, b, ra, rb) => capsule(a.x, a.y, R(a, ra), b.x, b.y, R(b, rb));
  const groups = [];
  const hips = P("hips"), spine = P("spine"), chest = P("chest"), neck = P("neck"), head = P("head"), back = P("back");
  const lsh = P("lsh"), rsh = P("rsh"), lup = P("lup"), rup = P("rup");

  // a heavy line round the whole silhouette first; the lines drawn over it inside are finer
  const whole = [];
  for (const s of ["l", "r"]) {
    const up = P(s + "up"), knee = P(s + "knee"), ankle = P(s + "ankle"), sh = P(s + "sh"), el = P(s + "el"), wr = P(s + "wr");
    whole.push(cap(up, knee, 0.122, 0.076), cap(knee, ankle, 0.085, 0.046), cap(ankle, P(s + "toe"), 0.064, 0.04), cap(sh, el, 0.108, 0.066), cap(el, wr, 0.07, 0.044));
  }
  whole.push(cap(lup, rup, 0.115, 0.115), cap(hips, spine, 0.15, 0.125), cap(spine, chest, 0.125, 0.228), cap(lsh, rsh, 0.1, 0.1), cap(chest, neck, 0.165, 0.075));
  groups.push({ z: Math.min(hips.z, chest.z) - 0.2, draw() {
    const path = new Path2D(); whole.forEach((p, j) => trace(path, p, seed + 61 + j * 13.3, o.wob * 1.5));
    c.strokeStyle = INK; c.lineJoin = "round"; c.lineWidth = o.line * 3.4; c.stroke(path); c.fillStyle = shade; c.fill(path);
  } });
  const fine = { ...o, line: o.line * 0.62 };

  // legs, with cloth wraps on the shins
  for (const s of ["l", "r"]) {
    const up = P(s + "up"), knee = P(s + "knee"), ankle = P(s + "ankle"), toe = P(s + "toe"), calf = between(knee, ankle, 0.3);
    groups.push({ z: (knee.z + ankle.z) / 2 - 0.02, draw() {
      paint(c, [cap(up, knee, 0.122, 0.076), cap(knee, calf, 0.072, 0.092), cap(calf, ankle, 0.092, 0.046), cap(ankle, toe, 0.064, 0.04)], base, shade, fine);
      const u = toward(knee, ankle), n = { x: -u.y, y: u.x };
      for (const at of [0.5, 0.64, 0.78, 0.9]) {
        const p = between(knee, ankle, at), r = R(p, lerp(0.08, 0.048, (at - 0.5) / 0.4));
        stroke(c, [p.x - n.x * r, p.y - n.y * r - u.y * r * 0.25, p.x + n.x * r, p.y + n.y * r + u.y * r * 0.25], dark, o.line * 1.5);
      }
    } });
  }

  // the body
  groups.push({ z: (hips.z + chest.z) / 2, draw() {
    const path = paint(c, [cap(lup, rup, 0.115, 0.115), cap(hips, spine, 0.15, 0.125), cap(spine, chest, 0.125, 0.228), cap(lsh, rsh, 0.1, 0.1), cap(chest, neck, 0.165, 0.075)], base, shade, fine);
    const up = toward(hips, chest), n = { x: -up.y, y: up.x };
    const mid = (p, side, rise) => [p.x + n.x * side * U * p.k + up.x * rise * U * p.k, p.y + n.y * side * U * p.k + up.y * rise * U * p.k];
    c.save(); c.clip(path);
    if (bug === BUGS.wasp) for (const at of [0.15, 0.45, 0.75]) { const p = between(hips, chest, at); stroke(c, [...mid(p, -0.3, 0.02), ...mid(p, 0, -0.04), ...mid(p, 0.3, 0.02)], "#160c0a", 0.055 * U * p.k); }
    c.restore();
    if (facing > 0) { // chest and stomach
      stroke(c, [...mid(chest, -0.15, -0.02), ...mid(chest, -0.07, -0.09), ...mid(chest, 0, -0.05), ...mid(chest, 0.07, -0.09), ...mid(chest, 0.15, -0.02)], INK, o.line * 0.8);
      stroke(c, [...mid(chest, 0, -0.04), ...mid(spine, 0.005, -0.05)], INK, o.line * 0.6);
      for (const r of [0, -0.07]) stroke(c, [...mid(spine, -0.06, r), ...mid(spine, 0.06, r)], INK, o.line * 0.5);
    } else { // spine and shoulder blades
      stroke(c, [...mid(neck, 0, -0.06), ...mid(chest, 0.01, -0.02), ...mid(spine, -0.005, 0), ...mid(hips, 0, 0.05)], INK, o.line * 0.7);
      for (const s of [-1, 1]) stroke(c, [...mid(chest, s * 0.05, 0.07), ...mid(chest, s * 0.14, 0.0), ...mid(chest, s * 0.08, -0.11)], INK, o.line * 0.6);
    }
    // leather strap across the chest, and the belt
    stroke(c, [lsh.x, lsh.y, ...mid(spine, 0, 0.04), rup.x, rup.y], INK, 0.066 * U * spine.k);
    stroke(c, [lsh.x, lsh.y, ...mid(spine, 0, 0.04), rup.x, rup.y], "#3a2a1d", 0.048 * U * spine.k);
    const belt = [lup.x + n.x * 4, lup.y - R(lup, 0.05), hips.x, hips.y - R(hips, 0.06), rup.x - n.x * 4, rup.y - R(rup, 0.05)];
    stroke(c, belt, INK, 0.11 * U * hips.k); stroke(c, belt, "#2b1e16", 0.085 * U * hips.k);
    shape(c, oval(hips.x, hips.y - R(hips, 0.055), R(hips, 0.04), R(hips, 0.04), 0, 10), "#b08a48", seed, o.line * 0.5, o.wob);
    // torn cloth hanging from the belt
    for (let k = 0; k < 6; k++) {
      const t = k / 5, x = lerp(belt[0], belt[4], t), y = lerp(belt[1], belt[5], t) + R(hips, 0.03);
      const long = U * hips.k * (0.24 + 0.2 * noise(f.i * 9 + k)), wide = R(hips, 0.055), sway = Math.sin(time * 4.2 + k * 1.3 + f.i) * U * 0.02;
      shape(c, [x - wide, y, x + wide, y, x + wide * 0.5 + sway, y + long * 0.8, x + sway * 1.4, y + long, x - wide * 0.2 + sway, y + long * 0.72, x - wide * 0.7 + sway, y + long * 0.9], k % 2 ? dark : shade, seed + k, o.line * 0.6, o.wob);
    }
  } });

  // extras per bug
  if (bug === BUGS.beetle) groups.push({ z: back.z + 0.01, draw() {
    const up = toward(spine, neck), rot = Math.atan2(up.y, up.x) + Math.PI / 2, x = back.x, y = back.y + 0.02 * U;
    paint(c, [oval(x, y, R(back, 0.25), R(back, 0.34), rot)], mix(base, "#0a2c2c", 0.3), shade, o);
    stroke(c, [x + up.x * R(back, 0.32), y + up.y * R(back, 0.32), x - up.x * R(back, 0.33), y - up.y * R(back, 0.33)], INK, o.line);
    stroke(c, [x + up.x * R(back, 0.2) + R(back, 0.1), y + up.y * R(back, 0.2), x + R(back, 0.16), y], "rgba(220,255,240,.55)", o.line * 1.1);
  } });
  if (bug === BUGS.wasp) { const tail = P("tail"); groups.push({ z: tail.z, draw() {
    const root = between(hips, tail, 0.12), tipx = tail.x + (tail.x - hips.x) * 0.3, tipy = tail.y + (tail.y - hips.y) * 0.3;
    const path = paint(c, [cap(root, between(hips, tail, 0.6), 0.09, 0.17), cap(between(hips, tail, 0.6), tail, 0.17, 0.03)], mix(base, "#e8a52c", 0.45), shade, o);
    c.save(); c.clip(path);
    const u = toward(hips, tail), n = { x: -u.y, y: u.x };
    for (const at of [0.42, 0.68, 0.9]) { const p = between(hips, tail, at); stroke(c, [p.x - n.x * U * 0.25, p.y - n.y * U * 0.25, p.x + n.x * U * 0.25, p.y + n.y * U * 0.25], "#140b08", 0.06 * U * p.k); }
    c.restore();
    shape(c, [tail.x - 5, tail.y, tipx, tipy, tail.x + 5, tail.y - 6], "#1b1210", seed, o.line * 0.6, o.wob * 0.4);
  } }); }
  if (bug === BUGS.moth) groups.push({ z: neck.z + 0.015, draw() {
    const pts = [], r0 = R(neck, 0.2), r1 = R(neck, 0.13);
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU, r = (i % 2 ? r1 : r0) * (0.85 + 0.3 * noise(i + seed * 0.01)); pts.push(neck.x + Math.cos(a) * r * 1.15, neck.y + R(neck, 0.04) + Math.sin(a) * r * 0.62); }
    paint(c, [pts], mix(base, "#f3ead6", 0.55), mix(shade, "#f3ead6", 0.2), o);
  } });
  if (bug === BUGS.firefly) { const lamp = P("lamp"), tail = P("tail"); groups.push({ z: lamp.z, draw() {
    const pulse = 0.85 + 0.15 * Math.sin(time * 6), root = between(hips, lamp, 0.25), end = between(lamp, tail, 0.95);
    glow(c, end.x, end.y, R(end, 0.6), "#ffd25a", 0.5 * pulse);
    const belly = paint(c, [cap(root, lamp, 0.075, 0.13), cap(lamp, between(lamp, end, 0.5), 0.13, 0.11)], mix(base, "#5a2a12", 0.45), shade, fine);
    const u = toward(root, end), n = { x: -u.y, y: u.x };
    c.save(); c.clip(belly);
    for (const at of [0.35, 0.75]) { const p = between(root, lamp, at); stroke(c, [p.x - n.x * U * 0.2, p.y - n.y * U * 0.2, p.x + u.x * U * 0.035, p.y + u.y * U * 0.035, p.x + n.x * U * 0.2, p.y + n.y * U * 0.2], "#1c100a", o.line * 1.4); }
    c.restore();
    const light = shape(c, capsule(between(lamp, end, 0.25).x, between(lamp, end, 0.25).y, R(end, 0.11), end.x, end.y, R(end, 0.04)), "#ffe680", seed + 3, o.line * 0.7, o.wob);
    c.save(); c.clip(light); glow(c, between(lamp, end, 0.45).x, between(lamp, end, 0.45).y, R(end, 0.13), "#ffffff", 0.7 * pulse); c.restore();
  } }); }

  // head and face
  groups.push({ z: head.z + 0.03, draw() {
    const up = toward(neck, head), side = { x: -up.y, y: up.x }, rot = Math.atan2(up.y, up.x) + Math.PI / 2;
    const skull = [oval(head.x, head.y, R(head, 0.132), R(head, 0.165), rot)];
    if (bug === BUGS.mantis) skull.push([head.x + side.x * R(head, 0.15), head.y + side.y * R(head, 0.15), head.x - up.x * R(head, 0.24), head.y - up.y * R(head, 0.24), head.x - side.x * R(head, 0.15), head.y - side.y * R(head, 0.15)]);
    paint(c, skull, base, shade, o);
    const at = (a, b) => [head.x + side.x * a * U * head.k + up.x * b * U * head.k, head.y + side.y * a * U * head.k + up.y * b * U * head.k];
    // headgear
    if (bug === BUGS.beetle) shape(c, [...at(-0.06, 0.12), ...at(-0.02, 0.3), ...at(0.08, 0.38), ...at(0.03, 0.26), ...at(0.06, 0.13)], "#cfc3a4", seed, o.line * 0.8, o.wob * 0.5);
    if (bug === BUGS.wasp) shape(c, [...at(-0.09, 0.12), ...at(-0.05, 0.25), ...at(-0.01, 0.16), ...at(0.03, 0.27), ...at(0.06, 0.15), ...at(0.11, 0.2), ...at(0.09, 0.1)], "#1b1210", seed, o.line * 0.6, o.wob * 0.4);
    if (bug === BUGS.firefly) { stroke(c, [...at(-0.125, 0.045), ...at(0, 0.075), ...at(0.125, 0.045)], INK, 0.06 * U * head.k); stroke(c, [...at(-0.125, 0.045), ...at(0, 0.075), ...at(0.125, 0.045)], "#7a2c1b", 0.042 * U * head.k);
      if (facing <= 0) stroke(c, [...at(0.02, 0.06), ...at(0.1 + Math.sin(time * 7) * 0.02, -0.1), ...at(0.13 + Math.sin(time * 7 + 1) * 0.03, -0.24)], "#7a2c1b", 0.035 * U * head.k); }
    if (facing > -0.15) face(c, f, P, U, head, up, side, seed, o);
    else stroke(c, [...at(-0.08, -0.04), ...at(0, -0.085), ...at(0.08, -0.04)], INK, o.line * 0.6);
  } });

  // arms, with a band at the wrist and a fist
  for (const s of ["l", "r"]) {
    const sh = P(s + "sh"), el = P(s + "el"), wr = P(s + "wr"), mid = between(el, wr, 0.28);
    groups.push({ z: (el.z + wr.z) / 2 + 0.02, draw() {
      paint(c, [cap(sh, sh, 0.118, 0.118), cap(sh, el, 0.108, 0.066), cap(el, mid, 0.064, 0.081), cap(mid, wr, 0.081, 0.044)], base, shade, fine);
      const u = toward(el, wr), n = { x: -u.y, y: u.x };
      for (const at of [0.68, 0.8, 0.92]) { const p = between(el, wr, at), r = R(p, 0.058); stroke(c, [p.x - n.x * r, p.y - n.y * r, p.x + n.x * r, p.y + n.y * r], "#2b1e16", o.line * 1.7); }
      paint(c, [oval(wr.x + u.x * R(wr, 0.035), wr.y + u.y * R(wr, 0.035), R(wr, 0.068), R(wr, 0.062), 0, 14)], dark, shade, { ...o, cel: o.cel * 0.5 });
    } });
  }

  // weapon
  const rwr = P("rwr"), butt = P("butt"), tip = P("tip");
  if (bug.weapon === "blades") for (const s of ["l", "r"]) {
    const el = P(s + "el"), wr = P(s + "wr");
    groups.push({ z: (el.z + wr.z) / 2 + 0.01, draw() { sickle(c, el, wr, U, seed, o); } });
  } else groups.push({ z: rwr.z, draw() { weapon(c, bug, butt, rwr, tip, U, seed, o, time); } });

  // wings: behind a fighter who faces us, over the back of one who does not
  const flare = 1 + (f.clip.includes("Attack") ? 0.18 : 0) + Math.sin(time * (f.lift > 0 ? 60 : 9) + f.i * 2) * (f.lift > 0 ? 0.14 : 0.05);
  const near = f.view === "back";
  groups.push({ z: near ? back.z + 0.02 : Math.min(back.z, spine.z) - 0.25, draw() {
    const [len, wide, teeth] = bug.wings;
    for (const [name, l, w] of [["llow", 0.62, 0.7], ["rlow", 0.62, 0.7], ["lwing", 1, 1], ["rwing", 1, 1]])
      wing(c, back, P(name), len * l * flare * (near ? 0.6 : 1), wide * w * U * back.k * (near ? 0.4 : 0.62), teeth, bug, near ? 0.2 : 0.55, seed, o);
  } });

  // antennae
  groups.push({ z: head.z + 0.04, draw() {
    for (const s of ["l", "r"]) {
      const a = P(s + "ant0"), b = P(s + "ant1"), e = P(s + "ant2"), sway = Math.sin(time * 5 + (s === "l" ? 0 : 2) + f.i) * U * 0.025;
      const pts = [];
      for (let i = 0; i <= 10; i++) { const t = i / 10, u = 1 - t; pts.push(u * u * a.x + 2 * u * t * (2 * b.x - (a.x + e.x) / 2) + t * t * (e.x + sway), u * u * a.y + 2 * u * t * (2 * b.y - (a.y + e.y) / 2) + t * t * e.y); }
      stroke(c, pts, INK, o.line * 2.3); stroke(c, pts, pale, o.line * 0.9);
      if (bug === BUGS.moth) for (let i = 2; i <= 10; i += 1) { const x = pts[i * 2], y = pts[i * 2 + 1], dx = x - pts[i * 2 - 2], dy = y - pts[i * 2 - 1], d = Math.hypot(dx, dy) || 1, r = 0.05 * U * (1 - i / 16); stroke(c, [x - (dy / d) * r - dx / d * r, y + (dx / d) * r - dy / d * r, x, y, x + (dy / d) * r - dx / d * r, y - (dx / d) * r - dy / d * r], pale, o.line * 0.6); }
      const ex = pts[20], ey = pts[21];
      if (bug === BUGS.firefly) glow(c, ex, ey, 0.09 * U * e.k, "#ffcf66", 0.8);
      shape(c, oval(ex, ey, 0.028 * U * e.k, 0.028 * U * e.k, 0, 10), bug === BUGS.firefly ? "#ffe27a" : pale, seed, o.line * 0.6, o.wob * 0.3);
    }
  } });

  groups.sort((a, b) => a.z - b.z);
  for (const g of groups) g.draw();
  return P;
}

function face(c, f, P, U, head, up, side, seed, o) {
  const bug = f.bug, le = P("leye"), re = P("reye"), cx = (le.x + re.x) / 2, cy = (le.y + re.y) / 2;
  const big = bug === BUGS.mantis || bug === BUGS.moth ? 1.45 : bug === BUGS.beetle ? 0.8 : 1.05;
  for (const e of [le, re]) {
    if (e.z < head.z - 0.02) continue;
    const inward = { x: cx - e.x, y: cy - e.y }, d = Math.hypot(inward.x, inward.y);
    const ix = d > 2 ? inward.x / d : side.x, iy = d > 2 ? inward.y / d : side.y;
    const rx = 0.038 * U * e.k * big, ry = (f.mood === "hurt" ? 0.008 : 0.024) * U * e.k * big, tilt = Math.atan2(side.y, side.x) + (ix * side.x + iy * side.y > 0 ? 0.3 : -0.3);
    shape(c, oval(e.x, e.y, rx, ry, tilt, 12), f.mood === "hurt" ? INK : bug.eye, seed, o.line * 0.6, o.wob * 0.3);
    if (f.mood !== "hurt" && bug !== BUGS.moth) shape(c, oval(e.x + ix * rx * 0.3, e.y + iy * rx * 0.3, ry * 0.55, ry * 0.55, 0, 8), INK, seed + 1, 0.5, 0);
    if (bug === BUGS.moth) shape(c, oval(e.x - rx * 0.3, e.y - ry * 0.4, ry * 0.35, ry * 0.35, 0, 8), "#fff", seed + 1, 0.3, 0);
    if (bug === BUGS.firefly || bug === BUGS.wasp) glow(c, e.x, e.y, 0.09 * U * e.k, bug.eye, 0.5);
    stroke(c, [e.x - ix * rx * 1.25 + up.x * ry * 2.6, e.y - iy * rx * 1.25 + up.y * ry * 2.6, e.x + ix * rx * 0.9 + up.x * ry * 0.9, e.y + iy * rx * 0.9 + up.y * ry * 0.9], INK, o.line * 1.5);
  }
  const fp = P("face");
  const mx = lerp(cx, fp.x, 0.2) - up.x * 0.085 * U * head.k, my = lerp(cy, fp.y, 0.2) - up.y * 0.085 * U * head.k, w = 0.05 * U * head.k;
  if (f.mood === "hurt") shape(c, oval(mx, my, w * 0.55, w * 0.75, 0, 12), "#1b0d0d", seed, o.line * 0.6, o.wob * 0.3);
  else if (f.mood === "cheer") { shape(c, [mx - w * 1.2, my - w * 0.3, mx + w * 1.2, my - w * 0.3, mx + w * 0.6, my + w * 0.8, mx - w * 0.6, my + w * 0.8], "#1b0d0d", seed, o.line * 0.6, o.wob * 0.3); stroke(c, [mx - w * 0.9, my - w * 0.1, mx + w * 0.9, my - w * 0.1], "#eee6d0", o.line * 0.9); }
  else { stroke(c, [mx - w, my + w * 0.3, mx - w * 0.3, my - w * 0.1, mx + w * 0.5, my + w * 0.05, mx + w, my + w * 0.35], INK, o.line * 1.1); }
}

function wing(c, root, tipAt, len, wide, teeth, bug, alpha, seed, o) {
  const tx = root.x + (tipAt.x - root.x) * len, ty = root.y + (tipAt.y - root.y) * len, dx = tx - root.x, dy = ty - root.y, d = Math.hypot(dx, dy) || 1;
  let nx = -dy / d, ny = dx / d;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const at = (a, b) => [root.x + dx * a + nx * b * wide, root.y + dy * a + ny * b * wide];
  const bez = (p0, p1, p2, p3, t) => { const u = 1 - t; return [0, 1].map((i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]); };
  const pts = [];
  for (let i = 0; i <= 9; i++) pts.push(...bez(at(0, 0), at(0.28, -0.42), at(0.78, -0.5), at(1, 0), i / 9));
  for (let i = 1; i < 14; i++) { const p = bez(at(1, 0), at(0.82, 0.95), at(0.34, 0.82), at(0, 0), i / 14); if (i % 2 === 0 && teeth > 1) { const q = at(1 - i / 14, 0.12); p[0] = lerp(p[0], q[0], 0.16 + teeth * 0.012); p[1] = lerp(p[1], q[1], 0.16 + teeth * 0.012); } pts.push(...p); }
  const path = new Path2D(); trace(path, pts, seed + len * 100, o.wob);
  c.save();
  c.globalAlpha = alpha; c.fillStyle = mix(bug.colour, "#cfe8ee", 0.5); c.fill(path);
  c.globalAlpha = Math.min(1, alpha + 0.4); c.strokeStyle = INK; c.lineWidth = o.line * 1.1; c.lineJoin = "round"; c.stroke(path);
  c.globalAlpha = alpha * 0.9; c.lineWidth = o.line * 0.55;
  for (const [a, b] of [[0.92, 0.02], [0.72, 0.4], [0.45, 0.52]]) { c.beginPath(); c.moveTo(...at(0.02, 0)); c.quadraticCurveTo(...at(a * 0.5, b * 0.15), ...at(a, b)); c.stroke(); }
  if (bug === BUGS.moth) { c.globalAlpha = 0.7; c.fillStyle = "#2a1d33"; const [x, y] = at(0.66, 0.08); c.beginPath(); c.arc(x, y, wide * 0.14, 0, TAU); c.fill(); c.fillStyle = "#e8d9a0"; c.beginPath(); c.arc(x, y, wide * 0.055, 0, TAU); c.fill(); }
  c.restore();
}

function weapon(c, bug, butt, hand, tip, U, seed, o, time) {
  const u = toward(butt, tip), n = { x: -u.y, y: u.x }, s = U * hand.k;
  const along = (a, b = 0) => [hand.x + u.x * a * s + n.x * b * s, hand.y + u.y * a * s + n.y * b * s];
  const haft = (from, to, width) => { stroke(c, [...along(from), ...along(to)], INK, (width + 0.024) * s); stroke(c, [...along(from), ...along(to)], "#4a3425", width * s); stroke(c, [...along(from + 0.04, -width * 0.22), ...along(to - 0.04, -width * 0.22)], "#8a6b48", width * 0.2 * s); };
  const steel = "#9fb0b4", edge = "#eef8f6";
  if (bug.weapon === "sword") {
    haft(-0.42, 0.14, 0.05);
    shape(c, oval(...along(-0.46), 0.045 * s, 0.045 * s, 0, 10), "#b08a48", seed, o.line * 0.7, o.wob * 0.3);
    for (let k = 0; k < 5; k++) stroke(c, [...along(-0.34 + k * 0.09, -0.03), ...along(-0.3 + k * 0.09, 0.03)], "#20140e", o.line);
    shape(c, [...along(0.12, -0.19), ...along(0.19, -0.16), ...along(0.18, 0.16), ...along(0.11, 0.19), ...along(0.14, 0)], "#b08a48", seed, o.line * 0.7, o.wob * 0.3);
    shape(c, [...along(0.18, -0.066), ...along(1.0, -0.05), ...along(1.24, 0), ...along(1.0, 0.05), ...along(0.18, 0.066)], steel, seed + 2, o.line, o.wob * 0.5);
    stroke(c, [...along(0.24, 0), ...along(1.0, 0)], "#5f7176", o.line);
    stroke(c, [...along(0.22, -0.045), ...along(0.98, -0.033), ...along(1.2, -0.004)], edge, o.line * 0.9);
    glow(c, ...along(0.8), 0.42 * s, "#ffb640", 0.28 + 0.08 * Math.sin(time * 8));
  } else if (bug.weapon === "crescent") {
    haft(-0.5, 1.38, 0.042);
    shape(c, [...along(1.12, 0.03), ...along(1.10, 0.17), ...along(1.20, 0.29), ...along(1.44, 0.29), ...along(1.58, 0.15), ...along(1.43, 0.19), ...along(1.33, 0.16), ...along(1.28, 0.09), ...along(1.32, 0.02)], steel, seed, o.line, o.wob * 0.5);
    stroke(c, [...along(1.14, 0.17), ...along(1.22, 0.26), ...along(1.43, 0.26), ...along(1.54, 0.17)], edge, o.line * 0.9);
    shape(c, [...along(1.34, -0.045), ...along(1.60, 0), ...along(1.34, 0.035)], steel, seed + 1, o.line * 0.8, o.wob * 0.4);
  } else if (bug.weapon === "axe") {
    haft(-0.5, 1.62, 0.062);
    for (const d of [-1, 1]) {
      shape(c, [...along(1.24, d * 0.03), ...along(1.12, d * 0.25), ...along(1.27, d * 0.33), ...along(1.45, d * 0.36), ...along(1.63, d * 0.31), ...along(1.70, d * 0.23), ...along(1.52, d * 0.04)], steel, seed + d, o.line, o.wob * 0.6);
      stroke(c, [...along(1.15, d * 0.24), ...along(1.28, d * 0.3), ...along(1.45, d * 0.33), ...along(1.62, d * 0.28)], edge, o.line);
      stroke(c, [...along(1.30, d * 0.11), ...along(1.38, d * 0.2), ...along(1.34, d * 0.26)], "#4c5a5e", o.line * 0.9);
    }
    shape(c, oval(...along(1.40), 0.06 * s, 0.06 * s, 0, 10), "#3d474a", seed, o.line * 0.7, o.wob * 0.3);
  } else {
    haft(-0.55, 1.26, 0.036);
    shape(c, [...along(1.22, -0.04), ...along(1.30, -0.12), ...along(1.28, -0.04), ...along(1.62, 0), ...along(1.28, 0.04), ...along(1.30, 0.12), ...along(1.22, 0.04)], steel, seed, o.line, o.wob * 0.4);
    stroke(c, [...along(1.28, -0.015), ...along(1.56, 0)], edge, o.line * 0.8);
    for (let k = 0; k < 3; k++) stroke(c, [...along(1.14 - k * 0.04), ...along(1.02 - k * 0.04, 0.08 + Math.sin(time * 9 + k) * 0.03)], "#b32d20", o.line * 1.3);
  }
}
function sickle(c, el, wr, U, seed, o) {
  const u = toward(el, wr), s = U * wr.k;
  let n = { x: -u.y, y: u.x };
  if (n.y < 0) n = { x: -n.x, y: -n.y };
  const along = (a, b = 0) => [wr.x + u.x * a * s + n.x * b * s, wr.y + u.y * a * s + n.y * b * s];
  shape(c, [...along(-0.05, -0.05), ...along(0.25, -0.12), ...along(0.55, -0.08), ...along(0.78, 0.08), ...along(0.84, 0.3), ...along(0.68, 0.12), ...along(0.48, 0.04), ...along(0.25, 0.02), ...along(0.02, 0.06)], "#a9bfae", seed, o.line, o.wob * 0.5);
  stroke(c, [...along(0.04, -0.05), ...along(0.28, -0.09), ...along(0.54, -0.055), ...along(0.73, 0.08), ...along(0.81, 0.24)], "#f0fbf0", o.line * 0.9);
  for (let k = 0; k < 4; k++) shape(c, [...along(0.14 + k * 0.1, 0.02), ...along(0.19 + k * 0.1, 0.085), ...along(0.21 + k * 0.1, 0.025)], "#a9bfae", seed + k, o.line * 0.5, o.wob * 0.2);
}

// white bones over a black body: what lightning shows
function bones(c, f, P, U) {
  const bone = "#eef6ee";
  const seg = (a, b, w) => { stroke(c, [a.x, a.y, b.x, b.y], bone, w * U * a.k); for (const p of [a, b]) { c.fillStyle = bone; c.beginPath(); c.arc(p.x, p.y, w * U * p.k * 0.75, 0, TAU); c.fill(); } };
  for (const s of ["l", "r"]) { seg(P(s + "up"), P(s + "knee"), 0.038); seg(P(s + "knee"), P(s + "ankle"), 0.032); seg(P(s + "ankle"), P(s + "toe"), 0.026); seg(P(s + "sh"), P(s + "el"), 0.034); seg(P(s + "el"), P(s + "wr"), 0.028); }
  const hips = P("hips"), chest = P("chest"), neck = P("neck"), head = P("head");
  seg(hips, chest, 0.035); seg(chest, neck, 0.03); seg(P("lup"), P("rup"), 0.05); seg(P("lsh"), P("rsh"), 0.026);
  const up = toward(hips, chest), n = { x: -up.y, y: up.x };
  for (let k = 0; k < 4; k++) {
    const p = between(chest, hips, k * 0.13 - 0.05), r = (0.17 - k * 0.018) * U * p.k;
    stroke(c, [p.x - n.x * r, p.y - n.y * r + 0.05 * U, p.x, p.y, p.x + n.x * r, p.y + n.y * r + 0.05 * U], bone, 0.022 * U * p.k);
  }
  c.fillStyle = bone; c.beginPath(); c.ellipse(head.x, head.y, 0.11 * U * head.k, 0.13 * U * head.k, 0, 0, TAU); c.fill();
  c.fillStyle = "#05080a";
  for (const d of [-1, 1]) { c.beginPath(); c.ellipse(head.x + d * 0.045 * U, head.y, 0.03 * U, 0.038 * U, 0, 0, TAU); c.fill(); }
  c.fillRect(head.x - 0.05 * U, head.y + 0.072 * U, 0.1 * U, 0.012 * U);
}

// a sliver of light down the side of a figure that faces (dx, dy)
const spare = canvas();
function rim(c, cv, w, h, dx, dy, colour) {
  const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
  if (spare.width < hw || spare.height < hh) { spare.width = Math.max(spare.width, hw); spare.height = Math.max(spare.height, hh); }
  const t = spare.getContext("2d");
  t.globalCompositeOperation = "copy"; t.drawImage(cv, 0, 0, w, h, 0, 0, hw, hh);
  t.globalCompositeOperation = "destination-out"; t.drawImage(cv, 0, 0, w, h, -dx / 2, -dy / 2, hw, hh);
  t.globalCompositeOperation = "source-in"; t.fillStyle = colour; t.fillRect(0, 0, hw, hh);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-atop"; c.drawImage(spare, 0, 0, hw, hh, 0, 0, w, h); c.restore();
}

// ---------------------------------------------------------------- screen
const screen = document.getElementById("stage"), g = screen.getContext("2d");
let S = 1, offX = 0, offY = 0;
const grain = document.getElementById("grain");
(() => { const t = canvas(220, 220), c = t.getContext("2d"), d = c.createImageData(220, 220), r = seeded(5); for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 24; } c.putImageData(d, 0, 0); grain.style.backgroundImage = "url(" + t.toDataURL() + ")"; })();
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1), cw = window.innerWidth, ch = window.innerHeight;
  screen.width = Math.round(cw * dpr); screen.height = Math.round(ch * dpr);
  screen.style.width = cw + "px"; screen.style.height = ch + "px";
  S = screen.width / screen.height > 0.66 ? screen.height / H : Math.max(screen.width / W, screen.height / H);
  offX = (screen.width - W * S) / 2; offY = (screen.height - H * S) * 0.62;
  for (const fighter of fighters) fighter.box = null;
}

// ---------------------------------------------------------------- the storm
const STORMS = ["DRIZZLE", "HARD RAIN", "DOWNPOUR", "WHY IS THERE A DUCK", "FISH FORECAST", "COW WARNING", "SHARKS. REALLY.", "NOAH CALLED"];
const stormName = (n) => (n <= STORMS.length ? STORMS[n - 1] : "NOAH CALLED +" + (n - STORMS.length));
const rainCount = (n) => Math.min(1400, Math.round(150 * Math.pow(n, 1.35)));
const boltEvery = (n) => Math.max(1.5, 6.5 / Math.pow(n, 0.85));
const slant = (n) => 0.1 + Math.min(n, 10) * 0.05;
const flood = (n) => (n < 3 ? 0 : Math.min(0.26, (n - 2) * 0.045));
const pace = (n) => 1 + Math.min(n - 1, 9) * 0.07;

let level = 1, time = 0, water = 0, shake = 0, poseClock = 0, poseStep = 0;
let flashAt = -9, flashPower = 0, flash = 0, bolt = null, nextBolt = 2.2;
let drops = [], splashes = [], bits = [], pops = [], ducks = [], fishes = [], cows = [];
let fishClock = 1, cowClock = 1.5, quackClock = 2;
const levelLog = [], soundLog = [];
let fighters = [];

function setLevel(n, loud = true) {
  level = clamp(Math.round(n), 1, 14);
  levelLog.push([time, level]);
  const want = rainCount(level);
  while (drops.length < want) drops.push({ x: range(-200, W + 200), y: range(-H, H), v: range(1500, 2300), len: range(0.022, 0.042), near: rand() < 0.42 });
  drops.length = want;
  ducks = [];
  for (let k = 0; k < (level >= 4 ? Math.min(6, level - 3) : 0); k++) ducks.push({ X: range(-2, 2), D: range(5.4, 9), v: range(0.1, 0.35) * (rand() < 0.5 ? -1 : 1), p: range(0, 6) });
  if (level < 5) fishes = [];
  if (level < 6) cows = [];
  if (loud) pops.push({ text: "HEIGHT " + level, sub: stormName(level), x: 450, y: 400, colour: "#fff1d2", size: 76, t: 0, life: 1.5, tilt: -0.04 });
  if (soundTo) soundTo.rain(level);
  hud();
}
function lightning(power, at) {
  flashAt = time; flashPower = power;
  const from = { x: at ? at.x + range(-160, 160) : range(80, 820), y: -40 }, to = at || { x: from.x + range(-180, 180), y: range(700, 780) };
  const jag = (a, b, depth, spread) => {
    if (depth === 0) return [a, b];
    const m = { x: (a.x + b.x) / 2 + range(-spread, spread), y: (a.y + b.y) / 2 + range(-spread * 0.4, spread * 0.4) };
    return [...jag(a, m, depth - 1, spread * 0.55), ...jag(m, b, depth - 1, spread * 0.55).slice(1)];
  };
  const main = jag(from, to, 6, 120), branches = [];
  for (let k = 0; k < 3; k++) { const i = Math.floor(range(0.15, 0.7) * main.length), a = main[i]; branches.push(jag(a, { x: a.x + range(-220, 220), y: a.y + range(80, 260) }, 4, 46)); }
  bolt = { main, branches, onDeck: !!at };
  sound("thunder", at ? 0.95 : 0.3 + 0.5 * power, at ? 1.12 : range(0.85, 1.05), at ? 0 : range(0.15, 0.9));
}
const flashNow = () => { const t = time - flashAt; if (t < 0 || t > 0.7) return 0; const v = t < 0.07 ? 1 : t < 0.13 ? 0.15 : t < 0.2 ? 0.85 : 0.85 * Math.exp(-(t - 0.2) * 9); return v * flashPower; };

// ---------------------------------------------------------------- sound
let soundTo = null, muted = false;
function sound(name, gain = 1, rate = 1, delay = 0) {
  if (film) soundLog.push([time + delay, name, gain, rate]);
  else if (soundTo) soundTo.play(name, gain, rate, delay);
}
const bytes = (address) => Uint8Array.from(atob(address.slice(address.indexOf(",") + 1)), (ch) => ch.charCodeAt(0)).buffer;
async function mixer(ac) {
  const buffers = {};
  await Promise.all(Object.entries(ART.sounds).map(async ([name, address]) => { buffers[name] = await ac.decodeAudioData(bytes(address)); }));
  const master = ac.createGain(); master.gain.value = 0.9;
  const squash = ac.createDynamicsCompressor(); master.connect(squash); squash.connect(ac.destination);
  const loop = (buffer, gain, rate = 1, start = 0) => {
    const s = ac.createBufferSource(), v = ac.createGain();
    s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; v.gain.value = gain;
    s.connect(v); v.connect(master); s.start(start);
    return v;
  };
  loop(buffers.music, 0.34);
  const rainA = loop(buffers.rain, 0.5), rainB = loop(buffers.rain, 0, 1.31);
  const voice = (from, to, long, gain, cut, at) => { // a synthetic animal
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), v = ac.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long);
    f.type = "bandpass"; f.frequency.value = cut; f.Q.value = 3;
    v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(gain, at + 0.03); v.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(f); f.connect(v); v.connect(master); o.start(at); o.stop(at + long + 0.05);
  };
  return {
    master,
    rain(n, at = ac.currentTime) { rainA.gain.setTargetAtTime(Math.min(1.5, 0.42 + n * 0.11), at, 0.4); rainB.gain.setTargetAtTime(n >= 3 ? Math.min(1.1, (n - 2) * 0.2) : 0, at, 0.4); },
    play(name, gain, rate, delay, at = ac.currentTime + delay) {
      if (!(gain > 0)) return;
      if (name === "quack") { voice(420, 250, 0.14, gain, 1100, at); voice(380, 230, 0.16, gain * 0.8, 1000, at + 0.19); return; }
      if (name === "moo") { voice(150, 105, 1.0, gain, 420, at); return; }
      const s = ac.createBufferSource(), v = ac.createGain();
      s.buffer = buffers[name]; s.playbackRate.value = rate; v.gain.value = gain;
      s.connect(v); v.connect(master); s.start(at);
    },
  };
}
let audio = null, starting = false;
async function startSound() {
  if (audio || starting) return;
  starting = true;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try {
    audio = new Context();
    audio.resume().catch(() => {});
    soundTo = await mixer(audio);
    soundTo.rain(level);
    soundTo.master.gain.value = muted ? 0 : 0.9;
  } catch { // no sound on this phone; the fight goes on without it
    audio = null; starting = false;
  }
}
// the whole soundtrack of a recording, as a WAV file in base64
async function soundtrack(seconds) {
  const rate = 44100, ac = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate), m = await mixer(ac);
  for (const [at, n] of levelLog) m.rain(n, at);
  for (const [at, name, gain, speed] of soundLog) if (at < seconds) m.play(name, gain, speed, 0, at);
  const out = await ac.startRendering(), n = out.length, buf = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at, s) => [...s].forEach((ch, i) => buf.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF"); buf.setUint32(4, 36 + n * 4, true); text(8, "WAVEfmt "); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 2, true);
  buf.setUint32(24, rate, true); buf.setUint32(28, rate * 4, true); buf.setUint16(32, 4, true); buf.setUint16(34, 16, true); text(36, "data"); buf.setUint32(40, n * 4, true);
  const L = out.getChannelData(0), Rr = out.getChannelData(1);
  for (let i = 0; i < n; i++) { buf.setInt16(44 + i * 4, clamp(L[i], -1, 1) * 32767, true); buf.setInt16(46 + i * 4, clamp(Rr[i], -1, 1) * 32767, true); }
  const u8 = new Uint8Array(buf.buffer); let s = "";
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
}

// ---------------------------------------------------------------- the fight itself
const fight = { phase: "rest", t: 0, wait: 1.0, att: 1, def: 0, move: MOVES[0], outcome: "hit", zap: false, reacted: false, side: 1, stop: 0 };
const times = () => { const s = pace(level); return { wind: 0.66 / s, hit: 0.14 / s, rec: 0.7 / s }; };

function startExchange() {
  if (rand() < 0.66) fight.att = 1 - fight.att;
  fight.def = 1 - fight.att;
  const a = fighters[fight.att], d = fighters[fight.def], mine = fight.att === 0, roll = rand();
  fight.move = pick(MOVES);
  fight.outcome = roll < (mine ? 0.2 : 0.4) ? "block" : roll < (mine ? 0.34 : 0.68) ? "dodge" : "hit";
  if (fight.outcome === "hit" && d.hp <= 1) fight.outcome = "down";
  fight.zap = (fight.outcome === "hit" || fight.outcome === "down") && level >= 3 && rand() < Math.min(0.8, 0.17 * (level - 2));
  fight.phase = "wind"; fight.t = 0; fight.reacted = false; fight.side = rand() < 0.5 ? -1 : 1;
  if (fight.def === 0) fight.side = 1; // your own fighter only dodges inward, so it never leaves the screen
  setClip(a, fight.move, false, 0); a.driven = true;
  d.mood = "angry"; a.trail = [];
}
function burst(x, y, count, colour, speed, size, gravity, spread = TAU, heading = 0) {
  for (let k = 0; k < count; k++) { const a = heading + range(-spread / 2, spread / 2), v = range(0.3, 1) * speed; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: range(0.22, 0.6), size: range(0.5, 1) * size, colour, gravity }); }
}
const say = (text, x, y, colour = "#fff1d2", size = 70, life = 0.8) => pops.push({ text, x, y, colour, size, t: 0, life, tilt: range(-0.2, 0.2) });

function contact() {
  const a = fighters[fight.att], d = fighters[fight.def];
  const [ax, ay, U] = place(a), P = joints(a.pose, ax, ay, U), tip = P("tip");
  const [dx, dy, V] = place(d), Q = joints(d.pose, dx, dy, V), chest = Q("chest"), head = Q("head");
  const hx = lerp(chest.x, tip.x, 0.35), hy = lerp(chest.y, tip.y, 0.35), away = fight.def === 1 ? -0.7 : 2.4;
  const at = { x: hx, y: hy };
  if (fight.outcome === "block") {
    setClip(d, "Block_Hit"); burst(at.x, at.y, 34, "#ffd98a", 900, 5, 1400); glow2(at.x, at.y);
    say(pick(["CLANG!", "TINK!", "CLONK!"]), at.x + range(-40, 40), at.y - 90); sound(pick(["clang1", "clang2", "clang3"]), 0.9, range(0.92, 1.08));
    shake = Math.max(shake, 14); fight.stop = 0.09;
  } else if (fight.outcome === "dodge") {
    say(pick(["WHIFF", "nope", "MISSED ME"]), head.x + fight.side * 90, head.y - 60, "#bfe6ee", 54); sound("swish2", 0.5, 0.8);
  } else {
    const ko = fight.outcome === "down";
    d.hp = ko ? 0 : d.hp - 1; d.mood = "hurt"; d.knock = ko ? 1.5 : 1;
    setClip(d, ko ? "Death_A" : pick(["Hit_A", "Hit_B"]));
    if (ko) d.slideTo = d.i ? -0.3 : 1.3;
    burst(chest.x, chest.y, ko ? 46 : 26, mix(d.bug.colour, "#ffffff", 0.1), 760, ko ? 15 : 11, 1800, 2.6, away);
    burst(chest.x, chest.y, 20, "#cfe6ee", 620, 6, 1500);
    say(ko ? "K.O.!" : pick(["OOF", "BONK", "SPLAT", "THWAK", "OW. OW."]), chest.x + range(-50, 50), head.y - 70, ko ? "#ffd95a" : "#fff1d2", ko ? 150 : 80, ko ? 1.4 : 0.8);
    sound(pick(["clang1", "clang3"]), 0.8, range(0.6, 0.72)); sound("swish1", 0.6, 0.7);
    shake = Math.max(shake, ko ? 34 : 20); fight.stop = ko ? 0.2 : 0.11;
    if (fight.zap) { lightning(1, { x: head.x, y: head.y }); d.xray = 0.75; d.scorch = 2.2; say("ZAP!", head.x + 110, head.y - 150, "#cdeeff", 96, 0.9); shake = 40; }
    hud();
  }
}
let sparkAt = null;
const glow2 = (x, y) => { sparkAt = { x, y, t: time }; };

function direct(dt) {
  const a = fighters[fight.att], d = fighters[fight.def], T = times(), clip = MOTION.clips[fight.move];
  const gap = { X: HOME[fight.def].X - HOME[fight.att].X, D: HOME[fight.def].D - HOME[fight.att].D };
  const lunge = (v) => { const far = fight.att ? 0.5 : 0.36; a.lunge.X = gap.X * v * far; a.lunge.D = gap.D * v * far; };
  fight.t += dt;
  if (fight.phase === "rest") {
    if (fight.t >= fight.wait && fighters.every((f) => f.lift <= 0)) startExchange();
  } else if (fight.phase === "wind") {
    const u = clamp(fight.t / T.wind, 0, 1);
    a.t = (clip.strike - 0.2) * ease(u); lunge(0.4 * u * u);
    if (fight.outcome === "block" && !fight.reacted && u > 0.45) { fight.reacted = true; setClip(d, "Blocking", true); }
    if (fight.outcome === "dodge" && !fight.reacted && u > 0.86) { fight.reacted = true; setClip(d, fight.side < 0 ? "Dodge_Left" : "Dodge_Right"); }
    if (u >= 1) { fight.phase = "hit"; fight.t = 0; sound(pick(["swish1", "swish2"]), 0.75, range(0.9, 1.15)); }
  } else if (fight.phase === "hit") {
    const u = clamp(fight.t / T.hit, 0, 1);
    a.t = lerp(clip.strike - 0.2, clip.strike + 0.03, u); lunge(lerp(0.4, 1, u));
    if (u >= 1) { contact(); fight.phase = "rec"; fight.t = 0; }
  } else if (fight.phase === "rec") {
    const u = clamp(fight.t / T.rec, 0, 1);
    a.t = lerp(clip.strike + 0.03, clip.dur, ease(u)); lunge(1 - ease(clamp((u - 0.25) / 0.75, 0, 1)));
    if (u >= 1) {
      lunge(0); setClip(a, IDLE, true, range(0, 1));
      if (fight.outcome === "down") { fight.phase = "ko"; fight.t = 0; setClip(a, "Cheer", true); a.mood = "cheer"; }
      else { fight.phase = "rest"; fight.t = 0; fight.wait = range(0.2, 0.75) / pace(level); if (d.clip === "Blocking") setClip(d, IDLE, true); }
    }
  } else if (fight.phase === "ko") {
    if (fight.t > 1.9) {
      const lost = fight.def;
      if (lost === 1) { // the winner climbs; a new rival drops out of the storm
        setLevel(level + 1);
        fighters[1] = newFighter(1, RIVALS[(level - 1) % RIVALS.length]);
        fighters[1].lift = 1;
        fighters[0].hp = Math.min(fighters[0].max, fighters[0].hp + 1); fighters[0].mood = "angry"; setClip(fighters[0], IDLE, true);
      } else {
        const me = fighters[0]; me.hp = me.max; me.mood = "angry"; setClip(me, "Lie_StandUp"); say("GET UP!", 300, 900, "#ffe27a", 80, 1.1);
        setClip(fighters[1], IDLE, true); fighters[1].mood = "angry";
      }
      fight.phase = "rest"; fight.t = 0; fight.wait = lost === 1 ? 0.7 : 2.2; fight.att = 1;
      hud();
    }
  }
}

function place(f) {
  const X = HOME[f.i].X + f.lunge.X + f.slide + (f.i ? 0.16 : -0.04) * f.knock, D = HOME[f.i].D + f.lunge.D + (f.i ? 0.3 : -0.1) * f.knock;
  const [x, y, U] = project(X, D, 0);
  return [x, y - f.lift * f.lift * 1100, U, y, D];
}

function update(dt) {
  time += dt;
  shake *= Math.exp(-dt * 9);
  water = lerp(water, flood(level), 1 - Math.exp(-dt * 1.2));
  if (time >= nextBolt && time - flashAt > 1.1) { lightning(range(0.45, 0.85)); nextBolt = time + boltEvery(level) * range(0.75, 1.4); }
  flash = flashNow();

  if (fight.stop > 0) fight.stop -= dt;
  else {
    direct(dt);
    for (const f of fighters) {
      const dur = MOTION.clips[f.clip].dur;
      if (!f.driven) f.t = f.loop ? (f.t + dt * pace(level)) % dur : Math.min(dur, f.t + dt * (f.clip === "Lie_StandUp" ? 1.4 : pace(level)));
      if (!f.loop && !f.driven && f.t >= dur && f.clip !== "Death_A") { setClip(f, IDLE, true); f.mood = "angry"; f.slideTo = 0; }
      f.blend = Math.min(1, f.blend + dt / 0.12);
      f.knock *= Math.exp(-dt * 2.6);
      f.slide = lerp(f.slide, f.slideTo, 1 - Math.exp(-dt * 5));
      if (f.lift > 0) { f.lift -= dt / 0.75; if (f.lift <= 0) { f.lift = 0; const [x, y] = place(f); burst(x, y, 50, "#cfe6ee", 700, 7, 1600, 2.6, -Math.PI / 2); shake = 26; sound("thunder", 0.35, 1.5); say(f.bug.name + "!", x, y - 520, "#fff1d2", 74, 1.2); } }
      f.xray = Math.max(0, f.xray - dt); f.scorch = Math.max(0, f.scorch - dt);
      if (f.scorch > 0 && f.xray <= 0 && rand() < dt * 14) { const [x, y, U] = place(f), h = joints(f.pose, x, y, U)("head"); bits.push({ x: h.x + range(-30, 30), y: h.y - 20, vx: range(-20, 40), vy: range(-110, -60), t: 0, life: 1.1, size: range(12, 24), colour: "smoke", gravity: -30 }); }
    }
  }

  // drawings change twelve times a second, like frames traced from film
  poseClock += dt;
  if (poseClock >= 1 / 12 - 1e-6) {
    poseClock %= 1 / 12; poseStep++;
    for (const f of fighters) {
      const pose = sample(f.clip, f.view, f.t);
      if (f.blend < 1 && f.from) { const w = ease(f.blend); for (let k = 0; k < STRIDE; k++) pose[k] = lerp(f.from[k], pose[k], w); }
      f.pose = pose;
      f.box = null;
    }
  }
  for (const f of fighters) if (!f.box) render(f);

  // rain, splashes, debris
  const wind = slant(level);
  for (const d of drops) {
    const v = d.v * (d.near ? 1.25 : 0.85) * (1 + Math.min(level, 8) * 0.04);
    d.y += v * dt; d.x += v * wind * dt;
    if (d.y > H + 60) { d.y -= H + 260; d.x = range(-260, W + 100); }
    if (d.x > W + 220) d.x -= W + 420;
  }
  let fresh = Math.min(5, level) * 34 * dt + rand();
  while (fresh >= 1) {
    fresh--;
    const X = range(-DECK.R, DECK.R), D = DECK.D + range(-DECK.R, DECK.R);
    if (X * X + (D - DECK.D) ** 2 > DECK.R * DECK.R * 0.94) continue;
    const [x, y, U] = project(X, D, water);
    splashes.push({ x, y, t: 0, s: U / 260 });
  }
  for (const s of splashes) s.t += dt;
  splashes = splashes.filter((s) => s.t < 0.34);
  for (const b of bits) { b.t += dt; b.vy += b.gravity * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
  bits = bits.filter((b) => b.t < b.life);
  for (const p of pops) p.t += dt;
  pops = pops.filter((p) => p.t < p.life);

  // the weather gets silly
  for (const d of ducks) { d.X += d.v * dt; d.p += dt * 3; if (Math.abs(d.X) > 2.2) { d.v *= -1; d.X = clamp(d.X, -2.2, 2.2); } }
  if (ducks.length && (quackClock -= dt) < 0) { quackClock = range(1.4, 3.6); sound("quack", 0.22); const d = pick(ducks), [x, y, U] = project(d.X, d.D, water); say("quack", x, y - 0.5 * U, "#ffe27a", 40, 0.7); }
  if (level >= 5 && (fishClock -= dt) < 0) { fishClock = range(0.5, 1.5) / (level - 4); const X = range(-2.3, 2.3), D = range(5.2, 9.2), [x, y, U] = project(X, D, water); fishes.push({ x: x - range(80, 260), y: range(-200, -40), tx: x, ty: y, v: range(500, 800), r: range(0, 6), vr: range(-7, 7), s: U / 330, t: 0 }); }
  for (const q of fishes) {
    if (q.y < q.ty) { q.v += 1500 * dt; q.y += q.v * dt; q.x = lerp(q.x, q.tx, 1 - Math.exp(-dt * 2.2)); q.r += q.vr * dt; if (q.y >= q.ty) { q.y = q.ty; burst(q.x, q.y, 14, "#cfe6ee", 380, 5, 1400, 2.4, -Math.PI / 2); sound("swish2", 0.18, 0.55); } }
    else { q.t += dt; q.r = Math.sin(q.t * 22) * 0.4; }
  }
  fishes = fishes.filter((q) => q.t < 1.1);
  if (level >= 6 && (cowClock -= dt) < 0) { cowClock = range(2.5, 4.5) / Math.max(1, (level - 5) * 0.7); const dir = rand() < 0.5 ? 1 : -1; const close = rand() < 0.3; cows.push({ x: dir > 0 ? -300 : W + 300, y: close ? range(520, 900) : range(260, 640), vx: dir * range(280, 520) * (close ? 1.6 : 1), vy: range(-60, 40), r: range(0, 6), vr: range(-3, 3), s: close ? range(2.3, 2.8) : range(0.55, 1.15), close }); sound("moo", 0.32); say("MOO", dir > 0 ? 130 : W - 130, range(330, 620), "#f2eee0", 46, 0.9); }
  for (const q of cows) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 30 * dt; q.r += q.vr * dt; }
  cows = cows.filter((q) => q.x > -420 && q.x < W + 420);
}

// ---------------------------------------------------------------- drawing each fighter into its own picture
function render(f) {
  const [x, y, U, ground] = place(f);
  const P = joints(f.pose, x, y, U);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  const take = (px, py) => { x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); };
  for (const name of MOTION.points) { const p = P(name); take(p.x, p.y); }
  const back = P("back"), reach = f.bug.wings[0] * 1.3;
  for (const name of ["lwing", "rwing", "llow", "rlow"]) { const p = P(name); take(back.x + (p.x - back.x) * reach, back.y + (p.y - back.y) * reach); }
  const tip = P("tip"), hand = P("rwr"); take(hand.x + (tip.x - hand.x) * 1.6, hand.y + (tip.y - hand.y) * 1.6);
  const m = 0.42 * U, box = { x: Math.floor(x0 - m), y: Math.floor(y0 - m) };
  const rs = clamp(S, 0.45, 0.82), w = Math.ceil((x1 - x0 + 2 * m) * rs), h = Math.ceil((y1 - y0 + 2 * m) * rs);
  const cv = f.cache;
  if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
  const c = cv.getContext("2d");
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, cv.width, cv.height);
  c.setTransform(rs, 0, 0, rs, -box.x * rs, -box.y * rs);
  figure(c, f, x, y, U, time, f.i * 100 + (poseStep % 3) * 7.3);
  const s = Math.max(2, 0.017 * U * rs);
  if (f.scorch > 0) { c.save(); c.globalCompositeOperation = "source-atop"; c.fillStyle = "rgba(12,8,8," + 0.55 * clamp(f.scorch / 1.2, 0, 1) + ")"; c.fillRect(box.x, box.y, w / rs, h / rs); c.restore(); }
  rim(c, cv, w, h, s, -s, "rgba(150,214,232,.72)");           // the moon
  rim(c, cv, w, h, -s * 0.9, s * 0.8, "rgba(255,150,58,.55)"); // lantern light from below
  if (flash > 0.3 && f.xray <= 0) rim(c, cv, w, h, s * 2, -s * 1.6, "rgba(230,244,255,.92)");
  c.globalCompositeOperation = "source-atop";
  if (water > 0.005 && f.lift <= 0) { const line = ground - water * U; c.fillStyle = "rgba(14,52,66,.66)"; c.fillRect(box.x, line, w / rs, box.y + h / rs - line); c.fillStyle = "rgba(190,230,235,.75)"; c.fillRect(box.x, line, w / rs, 3); }
  if (f.xray > 0 && (poseStep & 1) === 0) { c.fillStyle = "rgba(3,6,9,.94)"; c.fillRect(box.x, box.y, w / rs, h / rs); c.globalCompositeOperation = "source-over"; bones(c, f, P, U); glow(c, P("chest").x, P("chest").y, U * 0.7, "#8fc8ff", 0.35); }
  c.globalCompositeOperation = "source-over";
  // the streak a fast blade leaves
  if (fight.att === f.i && (fight.phase === "hit" || (fight.phase === "rec" && fight.t < 0.14))) {
    const u = f.bug.weapon === "blades" ? { a: P("rel"), b: P("rwr"), far: 0.7 } : { a: hand, b: tip, far: 1.15 };
    f.trail.push([lerp(u.a.x, u.b.x, u.far), lerp(u.a.y, u.b.y, u.far), lerp(u.a.x, u.b.x, 0.45), lerp(u.a.y, u.b.y, 0.45)]);
    if (f.trail.length > 4) f.trail.shift();
  } else f.trail = [];
  f.box = box; f.w = w; f.h = h; f.rs = rs; f.ground = ground;
}

// ---------------------------------------------------------------- the scene
const images = {};
const mirror = canvas(450, 380);

function drawFighter(f) {
  const [x, , U, ground] = place(f);
  // shadow where the feet are
  const P = joints(f.pose, x, ground, U);
  g.fillStyle = "rgba(0,0,0," + (0.5 * (1 - f.lift)) + ")";
  for (const s of ["l", "r"]) { const p = P(s + "ankle"); g.beginPath(); g.ellipse(p.x, ground - 2.1 * (1 - p.k) * U - water * U, 0.2 * U, 0.052 * U, 0, 0, TAU); g.fill(); }
  g.drawImage(f.cache, 0, 0, f.w, f.h, f.box.x, f.box.y, f.w / f.rs, f.h / f.rs);
  if (f.bug === BUGS.firefly) glow(g, P("tail").x, P("tail").y - f.lift * f.lift * 1100, U * 0.9, "#ff9d2c", 0.2);
  if (f.trail.length > 1) {
    g.save(); g.globalCompositeOperation = "lighter";
    for (let i = 1; i < f.trail.length; i++) { const a = f.trail[i - 1], b = f.trail[i]; g.fillStyle = "rgba(200,232,236," + (0.06 + 0.09 * i) + ")"; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo((a[0] + b[0]) / 2 + 12, (a[1] + b[1]) / 2 - 12, b[0], b[1]); g.lineTo(b[2], b[3]); g.lineTo(a[2], a[3]); g.fill(); }
    g.restore();
  }
  if (water > 0.005 && f.lift <= 0) {
    g.strokeStyle = "rgba(190,230,235,.45)"; g.lineWidth = 3;
    for (const s of ["l", "r"]) { const p = P(s + "ankle"), y = ground - water * U, r = 0.17 * U + 8 * Math.sin(time * 5 + p.x); g.beginPath(); g.ellipse(p.x, y, r, r * 0.22, 0, 0, TAU); g.stroke(); }
  }
}
function reflections() {
  const m = mirror.getContext("2d");
  m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = "source-over"; m.clearRect(0, 0, 450, 380);
  for (const f of fighters) {
    if (!f.box || f.lift > 0.2) continue;
    m.setTransform(0.5, 0, 0, -0.5, 0, (2 * f.ground - 1040) * 0.5);
    m.drawImage(f.cache, 0, 0, f.w, f.h, f.box.x, f.box.y, f.w / f.rs, f.h / f.rs);
  }
  m.setTransform(1, 0, 0, 1, 0, 0);
  if (water < 0.02) { m.globalCompositeOperation = "destination-in"; m.drawImage(images.puddles, 0, 0, 450, 380); }
  g.globalAlpha = water < 0.02 ? 0.62 : 0.28;
  g.drawImage(mirror, 0, 1040, 900, 760);
  g.globalAlpha = 1;
}
const DECK_EDGE = Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * TAU; return [DECK.R * 0.97 * Math.sin(a), DECK.D - DECK.R * 0.97 * Math.cos(a)]; });
function flooded() {
  if (water < 0.005) return;
  g.beginPath();
  DECK_EDGE.forEach(([X, D], i) => { const [x, y] = project(X, D, water); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.closePath();
  g.fillStyle = "rgba(16,52,66," + clamp(water * 3.4, 0, 0.62) + ")"; g.fill();
  g.strokeStyle = "rgba(180,220,230,.4)"; g.lineWidth = 3; g.stroke();
  g.save(); g.clip();
  g.strokeStyle = "rgba(170,210,220,.2)"; g.lineWidth = 2.5;
  for (let k = 0; k < 26; k++) { const x = ((k * 173 + time * (40 + (k % 5) * 14)) % 1100) - 100, y = 1120 + ((k * 89) % 380), w = 30 + (k % 4) * 22; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 7 + Math.sin(time * 4 + k) * 5, x + w, y); g.stroke(); }
  g.restore();
  // pouring off the front edge
  g.strokeStyle = "rgba(170,208,222,.32)"; g.lineWidth = 4;
  for (let k = 0; k < 40; k++) {
    const a = -1.1 + (k / 39) * 2.2, [x, y] = project(DECK.R * Math.sin(a), DECK.D - DECK.R * Math.cos(a), 0);
    const fall = (time * 520 + k * 67) % 190;
    g.beginPath(); g.moveTo(x, y + fall); g.lineTo(x + 2, y + fall + 30 + water * 120); g.stroke();
  }
}
function rope(x0, y0, x1, y1, sway) {
  const mx = (x0 + x1) / 2 + sway, my = (y0 + y1) / 2;
  const line = (colour, width, dash) => { g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash || []); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mx, my, x1, y1); g.stroke(); };
  line(INK, 15); line("#2b2015", 10); line("#6b5236", 6, [5, 11]); g.setLineDash([]);
}
function lanternAt(name, lx, ly, ld, phase) {
  const im = images[name], s = ((F / ld) * 1.25) / 84 / 4, w = im.width * s, h = im.height * s;
  const [x, y] = project(lx, ld, ly), sway = Math.sin(time * 1.3 + phase) * slant(level) * 90, bob = Math.sin(time * 2 + phase) * 6;
  g.save(); g.translate(x + sway, y + bob - h * 0.4); g.rotate(-Math.sin(time * 1.3 + phase) * slant(level) * 0.45 - slant(level) * 0.25);
  g.drawImage(im, -w / 2, 0, w, h); g.restore();
  if (name === "lanternLit") glow(g, x + sway, y + bob, w * 1.15, "#ff9a3c", 0.33 + 0.05 * Math.sin(time * 9));
}
function cow(q) {
  g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.scale(q.s, q.s);
  const ink = (w) => { g.strokeStyle = INK; g.lineWidth = w; g.stroke(); };
  g.lineCap = "round";
  for (const [x, a] of [[-48, 0.5], [-24, -0.4], [24, 0.35], [46, -0.5]]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + Math.sin(a + Math.sin(time * 14 + x)) * 34, 66); g.strokeStyle = INK; g.lineWidth = 16; g.stroke(); g.strokeStyle = "#b9b6aa"; g.lineWidth = 9; g.stroke(); }
  g.beginPath(); g.ellipse(0, 0, 68, 40, 0, 0, TAU); g.fillStyle = "#c9c6ba"; g.fill(); ink(5);
  g.save(); g.clip(); g.fillStyle = "#1c1a1c"; for (const [x, y, r] of [[-30, -12, 24], [20, 14, 20], [38, -24, 16], [-52, 22, 14]]) { g.beginPath(); g.ellipse(x, y, r, r * 0.75, 0.5, 0, TAU); g.fill(); } g.restore();
  g.beginPath(); g.ellipse(76, -18, 26, 22, 0.3, 0, TAU); g.fillStyle = "#c9c6ba"; g.fill(); ink(5);
  g.beginPath(); g.ellipse(92, -10, 14, 11, 0.2, 0, TAU); g.fillStyle = "#c48b86"; g.fill(); ink(4);
  g.fillStyle = "#fff"; g.beginPath(); g.arc(74, -26, 8, 0, TAU); g.arc(90, -28, 7, 0, TAU); g.fill(); g.fillStyle = INK; g.beginPath(); g.arc(76, -26, 3.4, 0, TAU); g.arc(88, -28, 3.4, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(-66, -8); g.quadraticCurveTo(-96, -30, -92, 4); ink(6);
  g.restore();
}
function ark() {
  if (level < 8) return;
  const x = ((time * 34 + 500) % 1500) - 300, y = 742 + Math.sin(time * 1.4) * 6;
  g.save(); g.translate(x, y); g.rotate(Math.sin(time * 1.4) * 0.05);
  g.fillStyle = "#1d1410"; g.strokeStyle = "rgba(160,200,205,.5)"; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(-110, -6); g.lineTo(116, -6); g.quadraticCurveTo(100, 40, 60, 42); g.lineTo(-66, 42); g.quadraticCurveTo(-104, 34, -110, -6); g.fill(); g.stroke();
  g.beginPath(); g.rect(-58, -44, 98, 38); g.moveTo(-68, -44); g.lineTo(-9, -70); g.lineTo(52, -44); g.fill(); g.stroke();
  g.fillStyle = "#ffc86a"; for (const wx of [-42, -14, 14]) g.fillRect(wx, -32, 12, 14);
  g.strokeStyle = "#1d1410"; g.lineWidth = 11; g.lineCap = "round"; g.beginPath(); g.moveTo(58, -6); g.lineTo(78, -86); g.stroke();
  g.fillStyle = "#1d1410"; g.beginPath(); g.ellipse(86, -90, 16, 9, -0.3, 0, TAU); g.fill();
  g.restore();
}
function duck(d) {
  const [x, y, U] = project(d.X, d.D, water), s = U * 0.0034, face = d.v > 0 ? 1 : -1;
  g.save(); g.translate(x, y - 8 * s + Math.sin(d.p) * 6 * s); g.rotate(Math.sin(d.p * 0.7) * 0.1); g.scale(face * s, s);
  const fill = (c) => { g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 6; g.stroke(); };
  g.beginPath(); g.moveTo(-60, -30); g.quadraticCurveTo(-62, 16, -6, 18); g.quadraticCurveTo(52, 16, 52, -18); g.quadraticCurveTo(10, -22, -12, -20); g.quadraticCurveTo(-36, -18, -60, -30); fill("#c99a1c");
  g.beginPath(); g.arc(34, -42, 26, 0, TAU); fill("#d9ac24");
  g.beginPath(); g.moveTo(54, -44); g.quadraticCurveTo(82, -42, 84, -34); g.quadraticCurveTo(70, -28, 54, -32); g.closePath(); fill("#c4561c");
  g.fillStyle = INK; g.beginPath(); g.arc(42, -48, 5, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(-28, -8); g.quadraticCurveTo(-2, 8, 22, -8); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  g.restore();
  g.strokeStyle = "rgba(190,230,235,.4)"; g.lineWidth = 2.5; g.beginPath(); g.ellipse(x, y, 62 * s, 12 * s, 0, 0, TAU); g.stroke();
}
function sharkPlace() { const a = time * 0.9; return { X: Math.sin(a) * 2.15, D: DECK.D - Math.cos(a) * 2.15, dir: Math.cos(a) >= 0 ? 1 : -1 }; }
function shark(q) {
  const [x, y, U] = project(q.X, q.D, water), s = U * 0.0052;
  g.save(); g.translate(x, y); g.scale(q.dir * s, s);
  g.beginPath(); g.moveTo(-46, 0); g.quadraticCurveTo(-8, -34, 18, -96); g.quadraticCurveTo(20, -40, 44, 0); g.closePath(); g.fillStyle = "#7d93a0"; g.fill(); g.strokeStyle = INK; g.lineWidth = 7; g.stroke();
  g.beginPath(); g.moveTo(-28, -10); g.quadraticCurveTo(-2, -34, 14, -76); g.strokeStyle = "#cfe0e6"; g.lineWidth = 6; g.stroke();
  g.strokeStyle = "rgba(200,232,236,.7)"; g.lineWidth = 5; for (const k of [0, 1, 2]) { g.beginPath(); g.moveTo(-46 - k * 34, 2 + k * 6); g.quadraticCurveTo(-90 - k * 40, -6, -130 - k * 46, 8 + k * 10); g.stroke(); }
  g.restore();
}
function fishDraw(q) {
  g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.scale(q.s, q.s);
  g.beginPath(); g.moveTo(34, 0); g.quadraticCurveTo(8, -26, -24, -6); g.lineTo(-44, -20); g.lineTo(-40, 0); g.lineTo(-44, 20); g.lineTo(-24, 6); g.quadraticCurveTo(8, 26, 34, 0);
  g.fillStyle = "#7f9aa6"; g.fill(); g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(17, -5, 7, 0, TAU); g.fill(); g.fillStyle = INK; g.beginPath(); g.arc(19, -5, 3.2, 0, TAU); g.fill();
  g.restore();
}
function rain(near) {
  const wind = slant(level);
  g.strokeStyle = near ? "rgba(196,222,232,.36)" : "rgba(150,186,204,.2)";
  g.lineWidth = near ? 2.6 + Math.min(level, 9) * 0.12 : 1.6;
  g.beginPath();
  for (const d of drops) if (d.near === near) { const l = d.len * d.v * (near ? 1.3 : 0.8) * (1 + Math.min(level, 8) * 0.03); g.moveTo(d.x, d.y); g.lineTo(d.x - l * wind, d.y - l); }
  g.stroke();
}
function words() {
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  for (const p of pops) {
    const k = p.t < 0.12 ? lerp(1.7, 1, p.t / 0.12) : 1, fade = clamp((p.life - p.t) / 0.25, 0, 1);
    g.font = "700 " + p.size + "px Fredoka, sans-serif";
    const half = Math.min(400, g.measureText(p.text).width / 2 + p.size * 0.2);
    g.save(); g.globalAlpha = fade; g.translate(clamp(p.x, 44 + half, W - 44 - half), p.y - p.t * 26); g.rotate(p.tilt); g.scale(k, k);
    const line = (text, y, size, colour) => { g.font = "700 " + size + "px Fredoka, sans-serif"; const room = g.measureText(text).width; if (room > 820) { size = size * 820 / room; g.font = "700 " + size + "px Fredoka, sans-serif"; } g.strokeStyle = INK; g.lineWidth = size * 0.22; g.strokeText(text, 0, y); g.fillStyle = colour; g.fillText(text, 0, y); };
    line(p.text, 0, p.size, p.colour);
    if (p.sub) line(p.sub, p.size * 0.82, p.size * 0.5, "#d9f07a");
    g.restore();
  }
}

function draw() {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  g.fillStyle = "#03070a"; g.fillRect(0, 0, screen.width, screen.height);
  const jx = shake > 0.5 ? (noise(time * 91) - 0.5) * shake : 0, jy = shake > 0.5 ? (noise(time * 57 + 9) - 0.5) * shake : 0;
  g.setTransform(S, 0, 0, S, offX + jx * S, offY + jy * S);
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.drawImage(images.sky, 0, 0, W, H);
  if (flash > 0.01) {
    g.save(); g.globalCompositeOperation = "lighter";
    const f = g.createLinearGradient(0, 0, 0, 860); f.addColorStop(0, "rgba(100,130,160," + flash * 0.36 + ")"); f.addColorStop(1, "rgba(140,178,200," + flash * 0.5 + ")");
    g.fillStyle = f; g.fillRect(-60, -60, W + 120, 920); g.restore();
  }
  g.drawImage(images.moon, 440, 140);
  const drift = 14 + level * 9;
  g.drawImage(images.cloud, ((time * drift + 900) % 1700) - 760, 170);
  g.globalAlpha = 0.85; g.drawImage(images.cloud, ((time * drift * 1.6 + 250) % 1900) - 800, 20, 860, 400); g.globalAlpha = 1;
  if (bolt && flash > 0.05 && !bolt.onDeck) drawBolt();
  g.drawImage(images.forest, 0, 660);
  ark();
  for (const q of cows) if (!q.close) cow(q);
  lanternAt("lanternLit", -1.95, 2.6, 9.2, 0.4);
  lanternAt("lanternDim", 2.15, 3.05, 9.8, 2.1);
  rain(false);
  const tug = Math.sin(time * 1.1) * slant(level) * 40;
  rope(187, 1145, 392, -80, tug); rope(742, 1152, 508, -80, tug);
  g.drawImage(images.deck, 0, 1040);
  if (flash > 0.02) { g.globalAlpha = Math.min(1, flash); g.drawImage(images.deckFlash, 0, 1040); g.globalAlpha = 1; }
  reflections();
  flooded();
  g.lineWidth = 2.5;
  for (const s of splashes) {
    const u = s.t / 0.34;
    g.strokeStyle = "rgba(186,220,232," + 0.55 * (1 - u) + ")";
    g.beginPath(); g.ellipse(s.x, s.y, (4 + u * 26) * s.s, (1.5 + u * 7) * s.s, 0, 0, TAU); g.stroke();
    if (u < 0.5) { g.beginPath(); for (const d of [-1, 0, 1]) { g.moveTo(s.x + d * 9 * s.s * u * 2, s.y - 4 * s.s); g.lineTo(s.x + d * 16 * s.s * u * 2, s.y - (20 - d * d * 8) * s.s * u * 1.8 - 4 * s.s); } g.stroke(); }
  }
  // everything standing on the lantern, farthest first
  const standing = fighters.map((f) => ({ D: place(f)[4], draw: () => drawFighter(f) }));
  for (const d of ducks) standing.push({ D: d.D, draw: () => duck(d) });
  if (level >= 7) { const q = sharkPlace(); standing.push({ D: q.D, draw: () => shark(q) }); }
  standing.sort((a, b) => b.D - a.D);
  for (const s of standing) s.draw();
  if (bolt && flash > 0.05 && bolt.onDeck) drawBolt();
  if (sparkAt && time - sparkAt.t < 0.18) { const u = (time - sparkAt.t) / 0.18; glow(g, sparkAt.x, sparkAt.y, 180, "#ffd27a", 1 - u); g.strokeStyle = "rgba(255,240,200," + (1 - u) + ")"; g.lineWidth = 7; g.beginPath(); for (let k = 0; k < 9; k++) { const a = k * 0.7 + 0.3, r0 = 26 + u * 40, r1 = 70 + u * 90 + (k % 3) * 24; g.moveTo(sparkAt.x + Math.cos(a) * r0, sparkAt.y + Math.sin(a) * r0); g.lineTo(sparkAt.x + Math.cos(a) * r1, sparkAt.y + Math.sin(a) * r1); } g.stroke(); }
  for (const b of bits) {
    const left = 1 - b.t / b.life;
    if (b.colour === "smoke") { g.fillStyle = "rgba(20,22,24," + 0.5 * left + ")"; g.beginPath(); g.arc(b.x, b.y, b.size * (1.8 - left), 0, TAU); g.fill(); continue; }
    g.globalAlpha = clamp(left * 1.6, 0, 1); g.strokeStyle = b.colour; g.lineCap = "round"; g.lineWidth = b.size * (0.4 + 0.6 * left);
    g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); g.stroke();
  }
  g.globalAlpha = 1;
  rain(true);
  for (const q of fishes) fishDraw(q);
  for (const q of cows) if (q.close) cow(q);
  if (flash > 0.5) { g.save(); g.globalCompositeOperation = "lighter"; g.fillStyle = "rgba(130,170,200," + (flash - 0.5) * 0.3 + ")"; g.fillRect(-60, -60, W + 120, H + 120); g.restore(); }
  words();
  g.restore();
  // film grain that changes with each drawing
  if (grainStep !== poseStep) { grainStep = poseStep; grain.style.transform = "translate(" + -Math.floor(noise(poseStep * 3.1) * 200) + "px," + -Math.floor(noise(poseStep * 7.7) * 200) + "px)"; }
}
let grainStep = -1;
function drawBolt() {
  const line = (pts, width, colour) => { g.strokeStyle = colour; g.lineWidth = width; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
  g.save(); g.globalCompositeOperation = "lighter";
  for (const [pts, k] of [[bolt.main, 1], ...bolt.branches.map((b) => [b, 0.45])]) {
    line(pts, 34 * k, "rgba(90,140,220," + 0.16 * flash + ")");
    line(pts, 13 * k, "rgba(160,205,255," + 0.45 * flash + ")");
    line(pts, 4.5 * k, "rgba(245,252,255," + flash + ")");
  }
  g.restore();
}

// ---------------------------------------------------------------- the words above the fight
const el = (id) => document.getElementById(id);
let shown = "";
function hud() {
  if (!fighters.length) return;
  const hearts = (f) => "♥".repeat(Math.max(0, f.hp)) + "♡".repeat(Math.max(0, f.max - f.hp));
  const text = [fighters[0].bug.name, fighters[1].bug.name, hearts(fighters[0]), hearts(fighters[1]), "HEIGHT " + level, stormName(level)];
  if (text.join() === shown) return;
  shown = text.join();
  ["n0", "n1", "h0", "h1", "height", "storm"].forEach((id, i) => (el(id).textContent = text[i]));
}

async function start() {
  await Promise.all(Object.entries(ART.images).map(([name, address]) => new Promise((ok, no) => { const im = new Image(); im.onload = () => { images[name] = im; ok(); }; im.onerror = no; im.src = address; })));
  await Promise.all(["600", "700"].map((w) => document.fonts.load(w + " 30px Fredoka"))).catch(() => {});
  fighters = [newFighter(0, "firefly"), newFighter(1, "moth")];
  resize();
  addEventListener("resize", resize);
  setLevel(window.claude?.hot?.data?.level || 1, false);
  window.claude?.hot?.snapshot?.(() => ({ level }));
  fight.wait = 0.9;
  if (film) {
    document.body.classList.add("film");
    window.bugs = { step(dt) { update(dt); draw(); }, update, draw, flush: () => g.getImageData(0, 0, 1, 1).data[0], setLevel, soundtrack, get level() { return level; }, get fight() { return fight; }, fighters: () => fighters,
      rival(kind) { fighters[1] = newFighter(1, kind); fight.phase = "rest"; fight.t = 0; fight.wait = 9; hud(); }, go() { fight.wait = 0; }, zap() { const f = fighters[1], [x, y, U] = place(f), h = joints(f.pose, x, y, U)("head"); lightning(1, { x: h.x, y: h.y }); f.xray = 0.75; f.scorch = 2.2; say("ZAP!", h.x + 110, h.y - 150, "#cdeeff", 96, 0.9); } };
    update(1 / 30); draw();
    return;
  }
  el("climb").addEventListener("click", () => setLevel(level + 1));
  el("calmer").addEventListener("click", () => setLevel(level - 1));
  el("sound").addEventListener("click", () => {
    if (!audio) { startSound(); el("sound").textContent = "Sound off"; return; }
    muted = !muted;
    if (soundTo) soundTo.master.gain.value = muted ? 0 : 0.9;
    el("sound").textContent = muted ? "Sound on" : "Sound off";
  });
  document.addEventListener("visibilitychange", () => { if (audio) audio[document.hidden ? "suspend" : "resume"](); });
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (now - last < 30) return;
    const dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    update(dt); draw();
  };
  requestAnimationFrame(frame);
  window.bugs = { setLevel, get level() { return level; }, fighters: () => fighters };
}
if (window.claude?.hot?.ready) window.claude.hot.ready(() => start()); else start();
})();
