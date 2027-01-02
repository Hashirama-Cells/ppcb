// All solid shapes, built from a few round primitives. Hull frame: +z front, +x left, y up, metres.
// Every vertex carries a colour and a mask: paint (takes the machine's colour), rim (dark rolled edge), hot (glows with the real temperature), core (glows with what is left of the core).
import * as THREE from 'three';
import { HEX, col, GUN_COLOUR } from './look.js';
import { CHASSIS, plateHalf } from '../sim/parts.js';

const { sin, cos, PI, abs, max, min, hypot, sign, sqrt } = Math;

// ---------------------------------------------------------------- primitives: { p, n, e, i }

/** a box with round edges. r may differ per axis. rim marks the border of the faces along one axis */
export function rbox([hx, hy, hz], r = .1, s = 2, rim = null) {
  const R = Array.isArray(r) ? r : [min(r, hx), min(r, hy), min(r, hz)], H = [hx, hy, hz], p = [], n = [], e = [], idx = [], N = 2 * s + 2;
  for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, base = p.length / 3;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const cu = i <= s ? -1 : 1, cv = j <= s ? -1 : 1, du = i <= s ? i / s - 1 : (i - s - 1) / s, dv = j <= s ? j / s - 1 : (j - s - 1) / s, d = [0, 0, 0];
      d[ax] = sg; d[u] = Math.tan(du * PI / 4); d[v] = Math.tan(dv * PI / 4); const l = hypot(...d), q = [0, 0, 0], m = [0, 0, 0];
      const c = [0, 0, 0]; c[ax] = sg; c[u] = cu; c[v] = cv;
      for (let k = 0; k < 3; k++) { q[k] = c[k] * (H[k] - R[k]) + d[k] / l * R[k]; m[k] = d[k] / l / (R[k] || 1e-3); }
      const ml = hypot(...m); p.push(...q); n.push(m[0] / ml, m[1] / ml, m[2] / ml); e.push(rim === ax ? max(abs(du), abs(dv)) : rim == null ? 0 : 1);
    }
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = base + i + j * N, b = a + 1, c = a + N, d = c + 1; sg > 0 ? idx.push(a, b, d, a, d, c) : idx.push(a, d, b, a, c, d); }
  }
  return { p, n, e, i: idx };
}
/** turned on a lathe round y. profile = [[radius, y], ...] from the bottom up on the outside */
export function lathe(prof, seg = 14, a0 = 0, a1 = 2 * PI) {
  const p = [], n = [], e = [], idx = [], nrm = [], rows = [];
  for (let k = 0; k < prof.length - 1; k++) { const dx = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], l = hypot(dx, dy) || 1; nrm.push([dy / l, -dx / l]); }
  for (let k = 0; k < prof.length - 1; k++) { const mix = (a, b) => { if (!b || a[0] * b[0] + a[1] * b[1] < .75) return a; const x = a[0] + b[0], y = a[1] + b[1], l = hypot(x, y); return [x / l, y / l]; }; rows.push([prof[k], mix(nrm[k], nrm[k - 1])], [prof[k + 1], mix(nrm[k], nrm[k + 1])]); }
  for (const [[r, y], [nr, ny]] of rows) for (let j = 0; j <= seg; j++) { const a = a0 + (a1 - a0) * j / seg; p.push(sin(a) * r, y, cos(a) * r); n.push(sin(a) * nr, ny, cos(a) * nr); e.push(0); }
  for (let k = 0; k < rows.length; k += 2) for (let j = 0; j < seg; j++) { const a = k * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  return { p, n, e, i: idx };
}
export const ball = (r, seg = 12, rows = 7) => { const f = []; for (let k = 0; k <= rows; k++) { const a = -PI / 2 + PI * k / rows; f.push([max(0, cos(a) * r), sin(a) * r]); } return lathe(f, seg); };
/** a tube along points with a radius at each */
export function tube(pts, radii, seg = 8) {
  const p = [], n = [], e = [], idx = [], P = pts.map(a => new THREE.Vector3(...a)); let side = null;
  P.forEach((q, k) => { const t = new THREE.Vector3().subVectors(P[min(k + 1, P.length - 1)], P[max(k - 1, 0)]).normalize(); side ??= abs(t.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(side, t).normalize(), v = new THREE.Vector3().crossVectors(t, u); side = v.clone(); const r = Array.isArray(radii) ? radii[k] : radii;
    for (let j = 0; j <= seg; j++) { const a = 2 * PI * j / seg, d = u.clone().multiplyScalar(cos(a)).addScaledVector(v, sin(a)); p.push(q.x + d.x * r, q.y + d.y * r, q.z + d.z * r); n.push(d.x, d.y, d.z); e.push(0); } });
  for (let k = 0; k < P.length - 1; k++) for (let j = 0; j < seg; j++) { const a = k * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  for (const [k, s] of [[0, -1], [P.length - 1, 1]]) { const c = p.length / 3, t = new THREE.Vector3().subVectors(P[k ? k : 1], P[k ? k - 1 : 0]).normalize().multiplyScalar(s); p.push(P[k].x, P[k].y, P[k].z); n.push(t.x, t.y, t.z); e.push(0); const r0 = k * (seg + 1); for (let j = 0; j <= seg; j++) { p.push(p[(r0 + j) * 3], p[(r0 + j) * 3 + 1], p[(r0 + j) * 3 + 2]); n.push(t.x, t.y, t.z); e.push(0); if (j < seg) s > 0 ? idx.push(c, c + 1 + j, c + 2 + j) : idx.push(c, c + 2 + j, c + 1 + j); } }
  return { p, n, e, i: idx };
}
/** move every point by a function and work the normals out again, smooth across the seams */
export function warp(q, f) {
  for (let k = 0; k < q.p.length; k += 3) { const a = f(q.p[k], q.p[k + 1], q.p[k + 2]); q.p[k] = a[0]; q.p[k + 1] = a[1]; q.p[k + 2] = a[2]; }
  const sum = new Map(), key = k => `${q.p[k * 3].toFixed(3)},${q.p[k * 3 + 1].toFixed(3)},${q.p[k * 3 + 2].toFixed(3)}`, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), at = k => new THREE.Vector3(q.p[k * 3], q.p[k * 3 + 1], q.p[k * 3 + 2]);
  for (let t = 0; t < q.i.length; t += 3) { const [a, b, c] = [q.i[t], q.i[t + 1], q.i[t + 2]]; A.copy(at(a)); B.copy(at(b)).sub(A); C.copy(at(c)).sub(A); B.cross(C); for (const k of [a, b, c]) { const s = sum.get(key(k)) ?? sum.set(key(k), new THREE.Vector3()).get(key(k)); s.add(B); } }
  for (let k = 0; k < q.p.length / 3; k++) { const s = sum.get(key(k)); if (!s || s.lengthSq() < 1e-14) continue; A.copy(s).normalize(); q.n[k * 3] = A.x; q.n[k * 3 + 1] = A.y; q.n[k * 3 + 2] = A.z; }
  return q;
}

/** a plain box, 12 triangles */
export function cube([hx, hy, hz]) { const q = { p: [], n: [], e: [], i: [] }; for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) { const u = (ax + 1) % 3, v = (ax + 2) % 3, o = q.p.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const c = [0, 0, 0], n = [0, 0, 0]; c[ax] = sg; c[u] = a; c[v] = b; n[ax] = sg; q.p.push(c[0] * hx, c[1] * hy, c[2] * hz); q.n.push(...n); q.e.push(0); } sg > 0 ? q.i.push(o, o + 1, o + 2, o, o + 2, o + 3) : q.i.push(o, o + 2, o + 1, o, o + 3, o + 2); } return q; }
/** a carapace seen from above as a rounded square of power n, with a rolled lip. edge(a) may scallop it */
export function dome(rx, rz, h, n, { seg = 28, lip = .1, edge = () => 1, flat = 3 } = {}) {
  const q = { p: [], n: [], e: [], i: [] }, rows = [[0, h, 0], [.45, 0, 0], [.72, 0, 0], [.9, 0, 0], [1, 0, .8], [1.03, -lip * .5, 1], [1, -lip, 1], [.86, -lip * .9, 1]];
  for (const [t, y0, e] of rows) for (let k = 0; k <= seg; k++) { const a = k / seg * 2 * PI, c = cos(a), s = sin(a), r = 1 / (abs(c) ** n + abs(s) ** n) ** (1 / n), g = t > .8 ? edge(a) : 1 + (edge(a) - 1) * t; q.p.push(s * r * rx * t * g, t <= 1 && y0 >= 0 ? h * (1 - t ** flat) : y0, c * r * rz * t * g); q.n.push(0, 1, 0); q.e.push(e); }
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < seg; k++) { const a = j * (seg + 1) + k, b = a + 1, c = a + seg + 1, d = c + 1; if (j) q.i.push(a, d, b); q.i.push(a, c, d); }
  return warp(q, (x, y, z) => [x, y, z]);
}

// ---------------------------------------------------------------- collecting parts into one geometry

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), T = new THREE.Vector3(), S = new THREE.Vector3(), Nm = new THREE.Matrix3(), W = new THREE.Vector3();
export class Shape {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; }
  /** o = { at, rot, scale, colour, paint, hot, core, inner: colour of everything that looks backwards along z } */
  add(q, o = {}) {
    const base = this.p.length / 3, c = col(o.colour ?? HEX.cream), inner = o.inner ? col(o.inner) : null, sc = o.scale ?? 1; T.set(...(o.at ?? [0, 0, 0])); Q.setFromEuler(E.set(...(o.rot ?? [0, 0, 0]))); Array.isArray(sc) ? S.set(...sc) : S.setScalar(sc);
    M.compose(T, Q, S); Nm.getNormalMatrix(M); const flip = M.determinant() < 0;
    for (let k = 0; k < q.p.length; k += 3) {
      W.set(q.p[k], q.p[k + 1], q.p[k + 2]).applyMatrix4(M); this.p.push(W.x, W.y, W.z);
      const back = inner && q.n[k + 2] < -.5; W.set(q.n[k], q.n[k + 1], q.n[k + 2]).applyMatrix3(Nm).normalize(); this.n.push(W.x, W.y, W.z);
      const u = back ? inner : c; this.c.push(u.r, u.g, u.b); this.m.push(back ? 0 : o.paint ? 1 : 0, back ? 0 : o.rim ?? q.e[k / 3], o.hot ?? 0, o.core ?? 0);
    }
    for (let k = 0; k < q.i.length; k += 3) flip ? this.i.push(base + q.i[k], base + q.i[k + 2], base + q.i[k + 1]) : this.i.push(base + q.i[k], base + q.i[k + 1], base + q.i[k + 2]);
    return this;
  }
  both(q, o) { const a = o.at ?? [0, 0, 0], r = o.rot ?? [0, 0, 0]; this.add(q, o); return this.add(q, { ...o, at: [-a[0], a[1], a[2]], rot: [r[0], -r[1], -r[2]] }); }
  turnY(a) { const c = cos(a), s = sin(a); for (const v of [this.p, this.n]) for (let k = 0; k < v.length; k += 3) { const x = v[k], z = v[k + 2]; v[k] = x * c + z * s; v[k + 2] = z * c - x * s; } return this; }
  geometry(lite = 0) {
    if (lite) { const s = Object.assign(new Shape(), { p: this.p, n: this.n, c: this.c, m: this.m, i: this.rough(lite, true) }); return s.geometry(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('mask', new THREE.Float32BufferAttribute(this.m, 4)); const n = this.i.length; g.setIndex([...this.i, ...this.rough()]); g.setDrawRange(0, n); g.userData = { full: n, rough: g.index.count - n }; return g;
  }
  /** a coarse version for the shadow: points that lie close together become one */
  rough(cells = 6, colours = false) {
    const lo = [9, 9, 9], hi = [-9, -9, -9]; this.p.forEach((x, k) => { lo[k % 3] = min(lo[k % 3], x); hi[k % 3] = max(hi[k % 3], x); }); const size = [0, 1, 2].map(k => max(colours ? .05 : .09, (hi[k] - lo[k]) / cells)), seen = new Map(), to = [];
    for (let k = 0; k < this.p.length; k += 3) { const key = [0, 1, 2].map(j => Math.round((this.p[k + j] - lo[j]) / size[j])).join() + (colours ? this.c[k].toFixed(2) + this.c[k + 2].toFixed(2) + this.m[k / 3 * 4] : ''); if (!seen.has(key)) seen.set(key, k / 3); to.push(seen.get(key)); }
    const out = [], had = new Set(); for (let k = 0; k < this.i.length; k += 3) { const t = [to[this.i[k]], to[this.i[k + 1]], to[this.i[k + 2]]]; if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; const key = [...t].sort((a, b) => a - b).join(); if (had.has(key)) continue; had.add(key); out.push(...t); } return out;
  }
}
const iron = { colour: HEX.iron }, dark = { colour: HEX.dark }, cream = { colour: HEX.cream }, paint = { colour: '#ffffff', paint: 1 };

// ---------------------------------------------------------------- hulls

/** what every hull has under its plates: tray, posts, the core behind four round windows, hip balls */
function bones(s, c) {
  const { x, y, z } = c.half;
  s.add(rbox([x * .8, .15, z * .8], .1, 1), { ...iron, at: [0, -y - .1, 0] });
  s.add(cube([x * .93, .06, z * .93]), { ...dark, at: [0, -y + .06, 0] });
  s.add(rbox([x * .74, y * .72, z * .74], .16, 1), { ...cream, at: [0, -.04, 0] });
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.add(tube([[a * x * .86, -y + .05, b * z * .86], [a * x * .9, 0, b * z * .9], [a * x * .84, y - .1, b * z * .84]], .07, 4), iron);
  const eye = lathe([[.30, 0], [.33, .05], [.27, .09]], 10), lens = lathe([[.27, .05], [.2, .11], [0, .14]], 10);
  for (const [px, pz] of [[0, z * .74], [0, -z * .74], [x * .74, 0], [-x * .74, 0]]) s.add(eye, { ...iron, ...ring(px, pz) }).add(lens, { colour: '#FFE58A', core: 1, ...ring(px, pz) });
  for (const k of [0, 2]) for (const a of [-1, 1]) s.add(tube([[a * x * .77, -.25 + k * .2, z * .5], [a * x * .77, -.25 + k * .2, -z * .5]], .035, 4), { colour: k ? HEX.breaker : HEX.iron });
}
const ring = (px, pz) => ({ at: [px, -.02, pz], rot: abs(px) > abs(pz) ? [0, 0, -sign(px) * PI / 2] : [sign(pz) * PI / 2, 0, 0] });
/** cooling fins on the back: they show the real temperature */
function fins(s, w, y, z0, z1, n, h = .13) { s.add(cube([w + .06, .05, (z1 - z0) / 2 + .06]), { ...dark, at: [0, y, (z0 + z1) / 2] }); for (let k = 0; k < n; k++) s.add(warp(cube([w, h, .026]), (a, b, d) => [b > 0 ? a * .86 : a, b, d]), { colour: '#C9A892', hot: 1, at: [0, y + h, z0 + (z1 - z0) * k / (n - 1)] }); }
const mountRing = (s, y) => { s.add(lathe([[.5, 0], [.5, .06], [.42, .11], [0, .11]], 14), { ...dark, at: [0, y, .1] }); s.add(lathe([[.36, .1], [.36, .15], [0, .15]], 12), { ...cream, at: [0, y, .1] }); };

const HULLS = {
  crab(c) {
    const s = new Shape(), { x, y, z } = c.half; bones(s, c);
    s.add(dome(1.5, 1.52, .26, 2.9, { seg: 32, lip: .16, edge: a => 1 + .035 * cos(a * 16) }), { ...paint, at: [0, y - .14, -.04] });
    mountRing(s, y + .1); fins(s, .44, y + .02, -z * .98, -z * .55, 5);
    for (const [a, b, r] of [[.78, .1, .17], [.7, .62, .12], [.8, -.42, .13]]) s.both(ball(r, 8, 4), { ...paint, at: [a, y + .04, b], scale: [1, .5, 1] });
    s.both(tube([[.46, y - .05, z * .72], [.52, y + .2, z * .88], [.54, y + .34, z * .9]], [.12, .09, .1], 7), { ...paint, rim: 1 });
    s.both(lathe([[0, -.2], [.15, -.15], [.2, 0], [.16, .1]], 10), { ...paint, at: [.54, y + .45, z * .86], rot: [PI / 2 - .2, 0, 0] });
    s.both(tube([[x * .72, y - .1, -z * .7], [x * .8, y + .26, -z * .8], [x * .84, y + .36, -z * 1.02]], [.1, .11, .14], 7), cream);
    for (const b of [-1, 1]) s.both(ball(.25, 8, 5), { ...paint, rim: 1, at: [x * .9, -y - .02, b * z * .74] });
    return s;
  },
  stilt(c) {
    const s = new Shape(), { x, y, z } = c.half; bones(s, c);
    s.add(dome(1.0, 1.06, .42, 2.25, { seg: 24, lip: .13, flat: 2.6 }), { ...paint, at: [0, y - .34, 0] });
    mountRing(s, y + .04); fins(s, .28, y - .06, -z * .98, -z * .58, 4, .12);
    // a crest swept back
    for (const [a, h, l] of [[0, .75, .5], [.3, .5, .42], [-.3, .5, .42]]) s.add(warp(rbox([.05, .12, l], [.045, .12, l * .7], 2), (p, q, r) => { const t = (l - r) / (2 * l); return [p * (1 - .6 * t) + a * .9 * t, q * (1 - .5 * t) + h * t ** 1.5, r]; }), { ...paint, at: [a * .8, y + .02, -z * .62 - .28], rim: a ? 0 : 1 });
    s.both(lathe([[0, -.22], [.17, -.17], [.23, 0], [.18, .1]], 12), { ...paint, at: [.37, y - .04, z * .84], rot: [PI / 2, 0, .5] });
    for (const b of [-1, 1]) s.both(ball(.2, 8, 5), { ...paint, rim: 1, at: [x * .84, -y - .02, b * z * .7] });
    return s;
  },
  slab(c) {
    const s = new Shape(), { x, y, z } = c.half; bones(s, c);
    s.add(dome(1.72, 1.94, .36, 3.3, { seg: 32, lip: .24, flat: 3.4 }), { ...paint, at: [0, y - .2, 0] });
    // the scutes of a shell
    for (const [a, b, w, d] of [[1.0, .82, .36, .44], [1.05, -.06, .36, .38], [1.0, -.9, .36, .4]]) s.both(rbox([w, .1, d], [w * .7, .1, d * .7], 1), { ...paint, at: [a, y + .11, b], rot: [0, 0, -.2] });
    s.add(rbox([.5, .1, .3], [.3, .1, .2], 1), { ...paint, at: [0, y + .12, 1.14], rot: [.14, 0, 0] });
    mountRing(s, y + .15); fins(s, .5, y + .1, -z * .98, -z * .5, 6, .14);
    s.both(tube([[x * .5, y, -z * .72], [x * .58, y + .42, -z * .78], [x * .58, y + .52, -z * .92]], [.14, .13, .17], 8), cream);
    s.both(lathe([[0, -.18], [.17, -.14], [.22, 0], [.17, .08]], 10), { ...paint, at: [.62, y + .12, z * .95], rot: [PI / 2, 0, 0] });
    for (const b of [-1, 1]) s.both(ball(.42, 9, 5), { ...paint, rim: 1, at: [x * .84, -y - .02, b * z * .74], scale: [1, .8, 1] });
    return s;
  },
};
/** where the two lamps of a hull sit, and how big they are */
export const LAMPS = { crab: { x: .54, y: 1.06, z: 1.2, r: .15 }, stilt: { x: .42, y: .57, z: .8, r: .17 }, slab: { x: .62, y: .87, z: 1.63, r: .17 } };

// ---------------------------------------------------------------- plates. Made looking along +z, in their own frame

/** a bulging panel with cut corners and a rolled rim. taper: narrower below, lean: further out below */
const shell = (w, h, t, { bow = .1, round = .1, taper = 0, lean = 0, cut = .16 } = {}, s = 2) => warp(rbox([w, h, t], [min(.3, w * .34), min(.26, h * .45), t], s, 2), (a, b, d) => { const u = a / w, v = b / h; return [a * sqrt(1 - cut * v * v) * (1 - taper * max(0, .5 - v / 2)), b * sqrt(1 - cut * u * u), d + bow * (1 - u * u) * (1 - .4 * v * v) + round * (1 - v * v) - lean * v]; });
const rivets = (s, w, h, z, n) => { const r = lathe([[.055, 0], [.04, .04], [0, .045]], 5); for (let k = 0; k < n; k++) for (const v of [-1, 1]) { const u = (k / (n - 1) * 2 - 1) * .72; s.add(r, { ...cream, at: [u * w, v * h * .6, z(u, v * .6)], rot: [PI / 2, 0, 0] }); } };
const PLATES = {
  crab: {
    front(w, h) { const s = new Shape(); s.add(shell(w * 1.04, h, .1, { bow: .24, round: .14 }), { ...paint, inner: HEX.cream });
      // two folded claws
      for (const a of [1]) { s.both(rbox([.42, .3, .24], [.4, .29, .23], 2), { ...paint, at: [.62, -.2, .4], rot: [0, .3, .35] });
        s.both(warp(rbox([.11, .13, .28], [.1, .12, .24], 1), (p, q, d) => { const t = (d + .28) / .56; return [p * (1 - .6 * t) - .2 * t * t, q * (1 - .5 * t), d]; }), { ...paint, rim: 1, at: [.42, -.12, .68], rot: [.1, -.45, 0] });
        s.both(warp(rbox([.09, .1, .22], [.08, .09, .18], 1), (p, q, d) => { const t = (d + .22) / .44; return [p * (1 - .6 * t) - .12 * t * t, q * (1 - .5 * t) + .06 * t, d]; }), { ...paint, rim: 1, at: [.5, -.4, .64], rot: [-.1, -.45, 0] }); }
      s.add(rbox([.36, .05, .05], .045, 1), { ...dark, at: [0, .27, .46] }); return s; },
    side(w, h) { const s = new Shape(); s.add(shell(w * 1.02, h, .085, { bow: .1, round: .16 }), { ...paint, inner: HEX.cream }); rivets(s, w, h, (u, v) => .1 + .1 * (1 - u * u) + .14 * (1 - v * v), 4); return s; },
    rear(w, h) { const s = new Shape(); s.add(shell(w, h, .075, { bow: .12, round: .1 }), { ...paint, inner: HEX.cream }); for (let k = 0; k < 4; k++) s.add(cube([w * .48, .03, .06]), { colour: '#C9A892', hot: .8, at: [0, .27 - k * .15, .27 - .1 * ((.27 - k * .15) / h) ** 2], rot: [.5, 0, 0] }); s.both(lathe([[.17, 0], [.17, .05], [.1, .08], [0, .08]], 9), { ...cream, at: [w * .72, -.24, .15], rot: [PI / 2, 0, 0] }); return s; },
  },
  stilt: {
    front(w, h) { const s = new Shape(); s.add(shell(w, h, .08, { bow: .26, round: .14, taper: .4, lean: -.1 }), { ...paint, inner: HEX.cream });
      s.add(warp(rbox([.23, .17, .56], [.2, .16, .44], 2), (a, b, d) => { const t = d / 1.12 + .5; return [a * (1 - .85 * t), b * (1 - .82 * t) - .42 * t * t, d]; }), { ...cream, at: [0, .1, .82] }); s.add(rbox([.27, .21, .08], [.22, .2, .08], 1), { ...paint, rim: 1, at: [0, .1, .36] }); return s; },
    side(w, h) { const s = new Shape(); s.add(shell(w, h, .07, { bow: .18, round: .16, taper: .4, lean: -.12 }), { ...paint, inner: HEX.cream }); for (let k = 0; k < 3; k++) s.add(warp(rbox([w * (.62 - k * .1), .1, .045], [.3, .1, .045], 1), (a, b, d) => [a, b - .12 * (a / w) ** 2 + .1 * a, d - .12 * (a / w) ** 2]), { ...paint, rim: k % 2, at: [-.05 * k, .24 - k * .2, .36 - k * .02], rot: [-.25 + k * .22, 0, 0] }); return s; },
    rear(w, h) { const s = new Shape(); s.add(shell(w, h, .06, { bow: .16, round: .12, taper: .4, lean: -.1 }), { ...paint, inner: HEX.cream }); for (const a of [-.4, 0, .4]) s.add(warp(rbox([.14, .05, .42], [.12, .05, .32], 1), (p, q, d) => { const t = d / .84 + .5; return [p * (1 - .5 * t), q + .38 * t * t, d]; }), { ...paint, rim: a ? 1 : 0, at: [a * .7, .12, .5], rot: [0, a, 0] }); for (let k = 0; k < 2; k++) s.add(cube([w * .36, .028, .05]), { colour: '#C9A892', hot: .8, at: [0, -.12 - k * .14, .3 - k * .05], rot: [.5, 0, 0] }); return s; },
  },
  slab: {
    front(w, h) { const s = new Shape(); s.add(shell(w * 1.04, h, .13, { bow: .16, round: .1, lean: .12, cut: .1 }), { ...paint, inner: HEX.cream });
      s.add(rbox([.62, .36, .32], [.42, .3, .28], 2), { ...paint, at: [0, -.1, .52] }); s.add(rbox([.46, .04, .06], .04, 1), { ...dark, at: [0, -.2, .82] }); s.both(cube([.05, .04, .04]), { ...dark, at: [.16, .04, .82] }); return s; },
    side(w, h) { const s = new Shape(); s.add(shell(w, h, .11, { bow: .06, round: .1, lean: .16, cut: .08 }), { ...paint, inner: HEX.cream }); for (const a of [-.62, 0, .62]) s.add(rbox([.42, h * .55, .09], [.26, .24, .09], 1), { ...paint, at: [a * w, 0, .26], rot: [.2, 0, 0] }); return s; },
    rear(w, h) { const s = new Shape(); s.add(shell(w, h, .09, { bow: .1, round: .08, lean: .1, cut: .1 }), { ...paint, inner: HEX.cream }); for (let k = 0; k < 4; k++) s.add(cube([w * .42, .035, .07]), { colour: '#C9A892', hot: .8, at: [0, .3 - k * .18, .24 + k * .02], rot: [.5, 0, 0] }); s.both(rbox([.26, .38, .08], [.2, .24, .08], 1), { ...paint, at: [w * .72, 0, .2], rot: [.13, 0, 0] }); return s; },
  },
};

// ---------------------------------------------------------------- legs. Upper and shin hang down from their joint at the origin; the foot stands on its origin

export const LEGS = {
  crab: { a: 1.12, b: 1.42, out: 1, hip: [.98, -.55, .92] }, stilt: { a: 1.2, b: 1.22, out: 0, hip: [.78, -.6, .6] }, slab: { a: 0, b: 1.0, out: 0, hip: [1.2, -.6, 1.2], slide: true },
};
const LEG = {
  crab: {
    upper() { const s = new Shape(), l = LEGS.crab.a; s.add(ball(.2, 8, 5), { ...iron }); s.add(warp(rbox([.2, l / 2, .17], [.19, .3, .16], 1), (a, b, d) => [a * (1 + .3 * sin((b / l + .5) * PI)), b, d]), { ...paint, at: [.03, -l / 2, 0] }); s.add(tube([[-.14, -.1, 0], [-.2, -l * .5, 0], [-.1, -l + .08, 0]], .045, 5), cream); return s; },
    shin() { const s = new Shape(), l = LEGS.crab.b; s.add(ball(.21, 8, 5), { ...paint, rim: 1 }); s.add(tube([[0, 0, 0], [.07, -l * .35, 0], [.03, -l * .78, 0]], [.18, .18, .1], 7), paint); s.add(tube([[.06, -l * .45, 0], [.045, -l * .58, 0]], [.195, .17], 7), { ...paint, rim: 1 }); s.add(tube([[.03, -l * .76, 0], [0, -l, 0]], [.11, .06], 6), dark); return s; },
    foot() { const s = new Shape(); s.add(lathe([[.22, 0], [.2, .06], [.08, .14], [0, .14]], 10), dark); return s; },
  },
  stilt: {
    upper() { const s = new Shape(), l = LEGS.stilt.a; s.add(tube([[0, 0, 0], [0, -l * .3, 0], [0, -l, 0]], [.19, .17, .09], 7), paint); s.add(tube([[0, -.05, -.13], [0, -l + .1, -.09]], .035, 5), cream); return s; },
    shin() { const s = new Shape(), l = LEGS.stilt.b; s.add(ball(.14, 8, 5), { ...paint, rim: 1 }); s.add(tube([[0, 0, 0], [0, -l * .5, 0], [0, -l, 0]], [.085, .065, .06], 6), cream); for (let k = 0; k < 3; k++) s.add(tube([[0, -.35 - k * .16, 0], [0, -.41 - k * .16, 0]], .085, 7), { ...paint, rim: 1 }); return s; },
    foot() { const s = new Shape(); s.add(ball(.1, 8, 5), { ...paint, rim: 1, at: [0, .1, 0] }); for (const a of [-.65, 0, .65, PI]) s.add(tube([[0, .1, 0], [sin(a) * .22, .1, cos(a) * .22], [sin(a) * .42, .02, cos(a) * .42]], [.05, .045, .02], 5), dark); return s; },
  },
  slab: {
    upper() { const s = new Shape(); s.add(lathe([[0, .1], [.3, .06], [.36, -.1], [.36, -.62], [.3, -.72], [.24, -.74]].reverse(), 12), paint); s.add(tube([[0, -.5, 0], [0, -.6, 0]], .39, 12), { ...paint, rim: 1 }); return s; },
    shin() { const s = new Shape(), l = LEGS.slab.b; s.add(tube([[0, 0, 0], [0, -l, 0]], .22, 10), cream); s.add(tube([[0, -l + .3, 0], [0, -l + .02, 0]], [.28, .32], 11), iron); return s; },
    foot() { const s = new Shape(); s.add(lathe([[.5, 0], [.52, .1], [.4, .22], [0, .25]], 14), { ...paint, rim: 1 }); for (const a of [-.5, 0, .5]) s.add(rbox([.09, .07, .1], .07, 1), { ...cream, at: [sin(a) * .5, .07, cos(a) * .5] }); return s; },
  },
};

// ---------------------------------------------------------------- guns: the box is .28 .28 .9, the mouth looks along +z

const along = { rot: [PI / 2, 0, 0] };
const GUNS = {
  breaker() { const s = new Shape(), m = { colour: GUN_COLOUR.breaker }; s.add(rbox([.27, .25, .34], .14, 1), { ...cream, at: [0, 0, -.5] }); s.add(lathe([[.2, -.3], [.24, -.2], [.24, .45], [.27, .55]], 11), { ...cream, ...along });
    for (let k = 0; k < 4; k++) s.add(lathe([[.24, -.05], [.31, -.05], [.31, .05], [.24, .05]], 11), { colour: '#B06A4C', hot: 1, at: [0, 0, -.12 + k * .17], ...along });
    s.add(lathe([[.26, .5], [.3, .62], [.44, .86], [.47, .92], [.42, .95], [.33, .8], [.19, .55], [0, .5]], 18), { ...m, ...along }); s.add(lathe([[.15, .6], [0, .6]], 12), { ...dark, ...along }); s.both(rbox([.06, .1, .28], .05, 1), { ...iron, at: [.28, -.05, -.45] }); return s; },
  needle() { const s = new Shape(), m = { colour: GUN_COLOUR.needle }; s.add(rbox([.17, .19, .46], .12, 1), { ...cream, at: [0, 0, -.42] }); s.add(tube([[0, 0, -.1], [0, 0, 1.55]], [.09, .055], 6), cream); for (let k = 0; k < 6; k++) s.add(lathe([[.05, -.022], [.14 - k * .008, -.022], [.14 - k * .008, .022], [.05, .022]], 8), { colour: '#B06A4C', hot: 1, at: [0, 0, .12 + k * .17], ...along }); s.add(lathe([[.06, 1.42], [.1, 1.46], [.1, 1.62], [.04, 1.68], [0, 1.6]], 8), { ...m, ...along }); s.add(rbox([.05, .13, .2], .04, 1), { ...m, at: [0, .2, -.5] }); return s; },
  spray() { const s = new Shape(), m = { colour: GUN_COLOUR.spray }; s.add(lathe([[0, -.85], [.24, -.8], [.28, -.6], [.28, -.15], [.22, -.05], [0, -.05]], 11), { ...cream, ...along }); s.add(rbox([.3, .14, .22], .1, 1), { ...m, at: [0, -.18, -.5] }); for (let k = 0; k < 7; k++) { const a = k * PI / 3, r = k < 6 ? .15 : 0; s.add(tube([[sin(a) * r, cos(a) * r, -.1], [sin(a) * r, cos(a) * r, .85]], .055, 5), { colour: '#C99A7E', hot: 1 }); } for (const z of [.2, .72]) s.add(lathe([[.13, -.03], [.24, -.03], [.24, .03], [.13, .03]], 11), { ...(z > .5 ? m : iron), at: [0, 0, z], ...along }); return s; },
  mortar() { const s = new Shape(), m = { colour: GUN_COLOUR.mortar }; s.add(lathe([[0, -.7], [.2, -.68], [.38, -.45], [.42, -.1], [.36, .3], [.34, .42]], 11), { ...cream, ...along }); s.add(lathe([[.32, .36], [.42, .4], [.44, .48], [.4, .54], [.3, .5], [.26, .1], [0, .05]], 11), { ...m, ...along }); s.add(lathe([[.41, -.12], [.45, -.12], [.45, 0], [.41, 0]], 11), { colour: '#B06A4C', hot: 1, ...along }); s.both(tube([[.3, .1, -.5], [.5, .16, -.3], [.44, .1, 0]], .05, 6), iron); return s; },
};
const GADGETS = {
  gyro() { const s = new Shape(); s.add(lathe([[.2, -.07], [.32, -.07], [.32, .07], [.2, .07], [.2, -.07]], 18), { colour: HEX.sun }); s.add(rbox([.2, .03, .03], .02, 1), cream); s.add(rbox([.03, .03, .2], .02, 1), cream); s.add(ball(.08, 8, 5), iron); return s; },
  tank() { const s = new Shape(); s.both(lathe([[0, -.3], [.14, -.27], [.17, -.18], [.17, .16], [.12, .27], [.05, .32], [.05, .38], [0, .38]], 10), { colour: '#2BB7AE', at: [.2, 0, 0] }); s.both(lathe([[.16, -.02], [.185, -.02], [.185, .05], [.16, .05]], 10), { ...cream, at: [.2, 0, 0] }); return s; },
  bolts() { const s = new Shape(); for (const a of [-1, 0, 1]) { s.add(lathe([[.1, 0], [.1, .16], [.06, .2], [0, .2]], 6), { colour: '#E8432A', at: [a * .24, 0, 0] }); s.add(lathe([[.13, -.03], [.13, .03], [0, .03]], 6), { ...iron, at: [a * .24, 0, 0] }); } return s; },
};
const EXTRA = {
  crate() { const s = new Shape(); s.add(cube([.93, .93, .93]), paint); for (const a of [-1, 1]) for (const b of [-1, 1]) { s.add(cube([.13, 1, .13]), { ...cream, at: [a * .87, 0, b * .87] }); s.add(cube([.74, .13, .13]), { ...cream, at: [0, a * .87, b * .87] }); s.add(cube([.13, .13, .74]), { ...cream, at: [a * .87, b * .87, 0] }); } return s; },
  core() { const s = new Shape(); s.add(ball(.24, 8, 5), { colour: '#FFE58A', core: 1 }); for (let k = 0; k < 3; k++) s.add(tube([...Array(11)].map((_, j) => [sin(j * PI / 5) * .29, cos(j * PI / 5) * .29, 0]), .035, 4), { ...iron, rot: [0, k * PI / 3, 0] }); return s; },
  lampRound() { const s = new Shape(); s.add(ball(1, 9, 5), { colour: '#FFF1B8', core: 1, scale: [1, 1, .7] }); return s; },
  lampSquare() { const s = new Shape(); s.add(rbox([.92, .92, .6], .12, 1), { colour: '#FFF1B8', core: 1 }); return s; },
};

/** every shape by the name the drawing code uses */
export function allShapes() {
  const out = {};
  for (const [k, c] of Object.entries(CHASSIS)) {
    const hull = HULLS[k](c); out['hull:' + k] = hull.geometry(); out['wreck:' + k] = hull.geometry(12); // the torn pieces of a wreck get a lighter copy
    for (const f of ['front', 'side', 'rear']) { const h = plateHalf(c, f === 'side' ? 'left' : f), w = f === 'side' ? h.z : h.x, s = PLATES[k][f](w, h.y); if (f === 'side') s.turnY(PI / 2); if (f === 'rear') s.turnY(PI); out[`${f}:${k}`] = s.geometry(); }
    for (const p of ['upper', 'shin', 'foot']) out[`${p}:${k}`] = LEG[k][p]().geometry();
  }
  for (const k in GUNS) out['gun:' + k] = GUNS[k]().geometry();
  for (const k in GADGETS) out['gadget:' + k] = GADGETS[k]().geometry();
  for (const k in EXTRA) out[k] = EXTRA[k]().geometry();
  return out;
}
