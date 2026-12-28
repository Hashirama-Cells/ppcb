// The picture of the arena: floor, walls, bends, water, and what stands round it. Every wall is drawn from the inside only, so the camera can look in from behind it.
import * as THREE from 'three';
import { HEX, col, mosaic, shadeMap, noiseTexture } from './look.js';
import { Shape, rbox, lathe, tube, ball, warp } from './shapes.js';
import { tile, waterMaterial, skyMaterial } from './paint.js';
import { ARENAS } from '../sim/arena.js';

const { sin, cos, PI, abs, atan2, hypot } = Math;
class Faces {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  quad(a, b, c, d, n, hex, kind) { const o = this.p.length / 3, q = col(hex); for (const v of [a, b, c, d]) { this.p.push(...v); this.n.push(...n); this.c.push(q.r, q.g, q.b); this.k.push(kind); } const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], dt = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]; dt > 0 ? this.i.push(o, o + 1, o + 2, o, o + 2, o + 3) : this.i.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  floor(x0, z0, x1, z1, y, hex = '#ffffff', kind = 1, y1 = y) { const l = hypot(x1 - x0, y1 - y), n = [-(y1 - y) / l, (x1 - x0) / l, 0]; this.quad([x0, y, z0], [x1, y1, z0], [x1, y1, z1], [x0, y, z1], n, hex, kind); }
  wall(x0, z0, x1, z1, y0, y1, hex, kind) { const l = hypot(x1 - x0, z1 - z0), n = [-(z1 - z0) / l, 0, (x1 - x0) / l]; this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], n, hex, kind); }
  /** a round-edged block from a primitive */
  solid(q, at, hex, kind) { const o = this.p.length / 3, c = col(hex); for (let k = 0; k < q.p.length; k += 3) { this.p.push(q.p[k] + at[0], q.p[k + 1] + at[1], q.p[k + 2] + at[2]); this.n.push(q.n[k], q.n[k + 1], q.n[k + 2]); this.c.push(c.r, c.g, c.b); this.k.push(kind); } for (const i of q.i) this.i.push(o + i); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 1)); g.setIndex(this.i); return g; }
}
/** what stands round the bath, cut into its four sides, so the side the camera looks in from can be left out */
function bySide(shape, mat, root) {
  const g = plainGeo(shape), p = g.attributes.position.array, i = g.index.array, l = [[], [], [], [], []];
  for (let k = 0; k < g.userData.full; k += 3) { const x = (p[i[k] * 3] + p[i[k + 1] * 3] + p[i[k + 2] * 3]) / 90, z = (p[i[k] * 3 + 2] + p[i[k + 1] * 3 + 2] + p[i[k + 2] * 3 + 2]) / 60, s = Math.max(abs(x), abs(z)) < .975 ? 0 : abs(x) > abs(z) ? (x > 0 ? 1 : 2) : z > 0 ? 3 : 4; l[s].push(i[k], i[k + 1], i[k + 2]); }
  const m = l.map(q => { const h = new THREE.BufferGeometry(); for (const n in g.attributes) h.setAttribute(n, g.attributes[n]); h.setIndex(q); const o = new THREE.Mesh(h, mat); const b = new THREE.Box3(), v = new THREE.Vector3(); for (const k of q) b.expandByPoint(v.fromArray(p, k * 3)); h.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); root.add(o); return o; });
  return c => { m[1].visible = c.x < 29.4; m[2].visible = c.x > -29.4; m[3].visible = c.z < 19.4; m[4].visible = c.z > -19.4; };
}
const plainGeo = s => { const g = s.geometry(); g.deleteAttribute('mask'); return g; };

export function buildBath(noise, sun, env) {
  const root = new THREE.Group(), boxes = ARENAS.lido.boxes, F = new Faces();
  // floor and basin
  F.floor(-30, -20, -10, 20, 0); F.floor(10, -20, 30, 20, 0); F.floor(-10, -20, 10, -8, 0); F.floor(-10, 8, 10, 20, 0);
  F.floor(-10, -8, -4, 8, 0, '#ffffff', 1, -1.6); F.floor(4, -8, 10, 8, -1.6, '#ffffff', 1, 0); F.floor(-4, -8, 4, 8, -1.6);
  F.wall(-10, -8, 10, -8, -1.6, 0, '#9ED8CB', 4); F.wall(10, 8, -10, 8, -1.6, 0, '#9ED8CB', 4);
  // outer walls: drawn from inside, 4 m, with a rolled top
  const H = 4; F.wall(-30, -20, 30, -20, 0, H, HEX.salt, 2); F.wall(30, 20, -30, 20, 0, H, HEX.salt, 2); F.wall(-30, 20, -30, -20, 0, H, HEX.salt, 2); F.wall(30, -20, 30, 20, 0, H, HEX.salt, 2);
  for (const b of boxes) if (b.on === 'concrete' && b.show == null) { const h = b.half; F.solid(rbox([h.x, h.y + .1, h.z], .12, 2), [b.p.x, b.p.y - .1, b.p.z], '#F4E3CB', 3); }
  const tiles = new THREE.Mesh(F.geometry(), tile(noise, mosaic(), shadeMap(boxes), env)); tiles.receiveShadow = true; tiles.castShadow = false; root.add(tiles);

  // trim, rails, poles, flags: one mesh
  const s = new Shape(), plum = { colour: HEX.plum }, coral = { colour: '#E8604C' }, cream = { colour: HEX.cream }, dark = { colour: HEX.dark }, teal = { colour: '#1D8F8C' }, metal = { colour: '#CDB9A8' };
  for (const z of [-1, 1]) s.add(rbox([30.5, .13, .28], .12, 1), { ...coral, at: [0, H + .04, z * 20.18] }); for (const x of [-1, 1]) s.add(rbox([.28, .13, 20.5], .12, 1), { ...coral, at: [x * 30.18, H + .04, 0] });
  for (const z of [-1, 1]) { s.add(rbox([10.1, .05, .22], .05, 1), { colour: '#FFF8EA', at: [0, .02, z * 8.2] }); }
  for (const b of boxes) if (b.on === 'concrete' && b.show == null) s.add(rbox([b.half.x + .07, .09, b.half.z + .07], .08, 1), { ...(abs(b.p.x) < 1 ? teal : plum), at: [b.p.x, b.p.y + b.half.y - .02, b.p.z] });
  // ladders into the basin
  for (const [x, z] of [[-6, -8], [6, 8], [2.6, -8], [-2.6, 8]]) for (const a of [-.32, .32]) { const o = Math.sign(z); s.add(tube([[x + a, .02, z + o * .75], [x + a, .75, z + o * .7], [x + a, .9, z + o * .35], [x + a, .7, z - o * .06], [x + a, -1.5, z - o * .1]], .045, 6), metal); if (a < 0) for (let k = 0; k < 4; k++) s.add(rbox([.32, .03, .07], .03, 1), { ...metal, at: [x, -.3 - k * .32, z - o * .1] }); }
  // poles with nets and flags above the walls
  const pole = (x, z) => { s.add(tube([[x, H, z], [x, 9.6, z]], [.11, .06], 6), cream); s.add(ball(.2, 8, 5), { ...coral, at: [x, 9.7, z] }); };
  const posts = []; for (let k = 0; k <= 6; k++) for (const z of [-20.4, 20.4]) posts.push([-30 + k * 10, z]); for (let k = 1; k < 4; k++) for (const x of [-30.4, 30.4]) posts.push([x, -20.4 + k * 10.2]); posts.forEach(q => pole(...q));
  const rope = (a, b, y, flags) => { const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([a[0] + (b[0] - a[0]) * t, y - 1.1 * 4 * t * (1 - t) * (flags ? 1 : .4), a[1] + (b[1] - a[1]) * t]); } s.add(tube(pts, .022, 3), dark);
    if (flags) for (let k = 0; k < 8; k++) { const p = pts[k], q = pts[k + 1], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], dx = (q[0] - p[0]) * .32, dz = (q[2] - p[2]) * .32, c = [HEX.sun, '#E8604C', '#1D8F8C', HEX.cream][k % 4], n = hypot(dx, dz) || 1, t = { p: [m[0] - dx, m[1], m[2] - dz, m[0] + dx, m[1], m[2] + dz, m[0], m[1] - .75, m[2], m[0] - dx, m[1], m[2] - dz, m[0] + dx, m[1], m[2] + dz, m[0], m[1] - .75, m[2]], n: [], e: [0, 0, 0, 0, 0, 0], i: [0, 1, 2, 3, 5, 4] }; for (const g of [1, -1]) for (let j = 0; j < 3; j++) t.n.push(-dz / n * g, .2, dx / n * g); s.add(t, { colour: c }); } };
  for (const z of [-20.4, 20.4]) for (let k = 0; k < 6; k++) { rope([-30 + k * 10, z], [-20 + k * 10, z], 9.2, true); rope([-30 + k * 10, z], [-20 + k * 10, z], 6.4, false); }
  for (const x of [-30.4, 30.4]) for (let k = 0; k < 4; k++) { rope([x, -20.4 + k * 10.2], [x, -10.2 + k * 10.2], 9.2, true); rope([x, -20.4 + k * 10.2], [x, -10.2 + k * 10.2], 6.4, false); }
  // outside: bathing cabins, the diving tower, a lighthouse, parasols
  const cabin = (x, z, turn, c) => { s.add(rbox([1.5, 2, 1.4], .08, 1), { colour: HEX.cream, at: [x, 1.7, z], rot: [0, turn, 0] }); for (let k = -2; k <= 2; k += 2) s.add(rbox([.3, 2.02, 1.43], .04, 1), { colour: c, at: [x + cos(turn) * k * .6, 1.7, z - sin(turn) * k * .6], rot: [0, turn, 0] }); s.add(lathe([[2.15, 0], [0, 1.5]], 4, PI / 4, PI / 4 + 2 * PI), { colour: c, at: [x, 3.7, z], rot: [0, turn, 0] }); };
  const cs = ['#E8604C', '#1D8F8C', HEX.plum, '#2C6BD0']; for (let k = 0; k < 14; k++) for (const z of [-1, 1]) if ((k + (z > 0)) % 5) cabin(-29 + k * 4.4, z * (24 + (k % 3) * .5), z > 0 ? PI : 0, cs[(k + (z > 0 ? 2 : 0)) % 4]); for (let k = 0; k < 8; k++) for (const x of [-1, 1]) if (k % 4 !== 2) cabin(x * 34.5, -17 + k * 4.8, x * PI / 2, cs[(k + (x > 0 ? 1 : 3)) % 4]);
  const tower = [44, -30]; for (const [a, b] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) s.add(tube([[tower[0] + a * 1.5, -1, tower[1] + b * 1.5], [tower[0] + a, 17, tower[1] + b]], .28, 6), cream); for (const [y, l] of [[8, 4], [12.5, 5], [17, 6.5]]) { s.add(rbox([2.2, .22, 2.2], .1, 1), { ...coral, at: [tower[0], y, tower[1]] }); s.add(rbox([l / 2, .13, .6], .1, 1), { ...cream, at: [tower[0] - l / 2 - 1, y + .1, tower[1]] }); }
  s.add(lathe([[4, -2], [2.6, 14], [2.5, 14.5], [3.3, 15], [3.3, 15.4], [1.9, 15.4]], 14), { colour: HEX.cream, at: [-62, 0, -58] }); for (const y of [2, 7.5]) s.add(lathe([[3.55 - y * .1, y], [3.25 - y * .1, y + 3]], 14), { ...coral, at: [-62, 0, -58] }); s.add(lathe([[1.8, 15.4], [1.8, 18]], 10), { colour: HEX.sun, at: [-62, 0, -58] }); s.add(lathe([[2.4, 18], [0, 20.5]], 12), { ...coral, at: [-62, 0, -58] });
  for (const [x, z, r, h] of [[-80, -95, 34, 13], [-48, -120, 40, 17], [96, 40, 30, 11], [-95, 60, 26, 9], [70, 108, 38, 15]]) s.add(warp(lathe([[1, 0], [.8, .45], [.4, .85], [0, 1]], 12), (a, b, c) => [a * r, b * h, c * r * .6]), { colour: z < 0 ? '#C98A8E' : '#B98295', at: [x, -2.5, z] });
  for (const [x, z, c] of [[-20, 30, '#E8604C'], [-7, 32, '#FFD23F'], [9, 31, '#1D8F8C'], [22, 33, '#E8604C'], [-14, -31, '#1D8F8C'], [16, -32, '#FFD23F'], [2, -30, '#E8604C']]) { s.add(tube([[x, 0, z], [x + .3, 5.2, z]], .08, 5), cream); s.add(lathe([[2.4, 0], [1.4, .7], [0, 1]], 8), { colour: c, at: [x + .3, 4.4, z] }); }
  const sand = new Shape(); for (const [x0, z0, x1, z1] of [[-60, -40, 60, -20], [-60, 20, 60, 40], [-60, -20, -30, 20], [30, -20, 60, 20]]) sand.add({ p: [x0, -.6, z0, x1, -.6, z0, x1, -.6, z1, x0, -.6, z1], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], e: [0, 0, 0, 0], i: [0, 2, 1, 0, 3, 2] }, { colour: '#E9C9A0' });
  const open = bySide(s, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, envMapIntensity: env }), root);
  root.add(new THREE.Mesh(plainGeo(sand), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, envMapIntensity: env })));

  // the two bends: a smooth band through the flat pieces of the simulation, 5 m high
  const b = new Shape(); for (const sg of [1, -1]) { const N = 36, p = [], n = [], e = [], i = []; for (let k = 0; k <= N; k++) { const a = -.05 * PI + k / N * .6 * PI, nx = -cos(a) * sg, nz = sin(a) * sg; for (const y of [0, .5, .5, 2.4, 2.4, 4.6, 4.6, 5]) { const r = 9 + (y > .4 && y < 4.7 ? 0 : -.03); p.push(sg * (21 + cos(a) * r), y, sg * (-11 - sin(a) * r)); n.push(nx, 0, nz); e.push(0); } } for (let k = 0; k < N; k++) for (let j = 0; j < 7; j++) { const q = k * 8 + j; i.push(q, q + 1, q + 9, q, q + 9, q + 8); }
    const q = { p, n, e, i }, o = b.p.length / 3; b.add(q, { colour: '#ffffff' }); for (let k = 0; k <= N; k++) [HEX.dark, HEX.dark, '#9C4F90', '#B467A6', '#B467A6', '#C983BB', HEX.sun, HEX.sun].forEach((h, j) => { const c = col(h), v = (o + k * 8 + j) * 3; b.c[v] = c.r; b.c[v + 1] = c.g; b.c[v + 2] = c.b; });
    // seams, drawn from the front like the steel itself, and a low kerb that shows from behind where the bend stands
    const quad = (a0, a1, r, y0, y1, out, colour) => { const P = (a, y) => [sg * (21 + cos(a) * r), y, sg * (-11 - sin(a) * r)], n = [cos(a0) * sg * out, 0, -sin(a0) * sg * out]; b.add({ p: [...P(a0, y0), ...P(a1, y0), ...P(a1, y1), ...P(a0, y1)], n: [...n, ...n, ...n, ...n], e: [0, 0, 0, 0], i: [0, 1, 2, 0, 2, 3] }, { colour }); };
    for (let k = 0; k <= 5; k++) { const a = -.05 * PI + k / 5 * .6 * PI; quad(a - .006, a + .006, 8.95, 0, 5, -1, '#7A3B72'); } for (let k = 0; k < 14; k++) quad(-.05 * PI + k / 14 * .6 * PI, -.05 * PI + (k + 1) / 14 * .6 * PI, 9.3, 0, .55, 1, '#9C4F90'); }
  // the winding of one bend is mirrored in the plan, so test it against the normals
  for (let k = 0; k < b.i.length; k += 3) { const [u, v, w] = [b.i[k] * 3, b.i[k + 1] * 3, b.i[k + 2] * 3], P = b.p, ax = P[v] - P[u], ay = P[v + 1] - P[u + 1], az = P[v + 2] - P[u + 2], bx = P[w] - P[u], by = P[w + 1] - P[u + 1], bz = P[w + 2] - P[u + 2]; if ((ay * bz - az * by) * b.n[u] + (az * bx - ax * bz) * b.n[u + 1] + (ax * by - ay * bx) * b.n[u + 2] < 0) { const t = b.i[k + 1]; b.i[k + 1] = b.i[k + 2]; b.i[k + 2] = t; } }
  const steel = new THREE.Mesh(plainGeo(b), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .16, metalness: .85, envMapIntensity: env * 1.5 })); steel.receiveShadow = true; root.add(steel);

  // what throws shadows without moving: walls and blocks as plain boxes, a few triangles
  const c = new Shape(); for (const x of boxes) if (x.on !== 'ground') { const h = x.show != null ? x.show / 2 : x.half.y, r = x.q ? 2 * atan2(x.q.y, x.q.w) : 0; c.add(rbox([x.half.x, h, x.half.z], .01, 1), { at: [x.p.x, x.show != null ? h : x.p.y, x.p.z], rot: [0, r, 0] }); }
  const casters = new THREE.Mesh(plainGeo(c), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); casters.castShadow = true; casters.material.shadowSide = THREE.DoubleSide; root.add(casters);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(18.9, 16).rotateX(-PI / 2), waterMaterial(noise)); water.position.y = -.15; water.material.uniforms.sun.value = sun; water.renderOrder = 1; root.add(water);
  return { root, water, casters, open };
}

/** the garage: a round of wet tiles under a crane, open to the sea */
export function buildYard(noise, env) {
  const root = new THREE.Group(), F = new Faces(); const R = 9.5;
  for (let k = 0; k < 40; k++) { const a = k / 40 * 2 * PI, b = (k + 1) / 40 * 2 * PI, o = F.p.length / 3, c = col('#F6E9D6'); for (const [x, z] of [[0, 0], [sin(a) * R, cos(a) * R], [sin(b) * R, cos(b) * R]]) { F.p.push(x, 0, z); F.n.push(0, 1, 0); F.c.push(c.r, c.g, c.b); F.k.push(3); } F.i.push(o, o + 1, o + 2); }
  const m = tile(noise, new THREE.Texture(), new THREE.Texture(), env), floor = new THREE.Mesh(F.geometry(), m); floor.receiveShadow = true; root.add(floor);
  const s = new Shape(), coral = { colour: '#E8604C' }, cream = { colour: HEX.cream }, teal = { colour: '#1D8F8C' };
  s.add(lathe([[R + .5, -.5], [R + .5, .02], [R + .3, .14], [R - .05, .14], [R - .1, 0]], 48), coral); s.add(lathe([[3.3, .004], [3.12, .012]], 40), teal); s.add(lathe([[3.75, .004], [3.66, .012]], 40), { colour: HEX.plum }); s.add(lathe([[R + 9, -1.2], [R + 6, -.62], [R + .4, -.5]], 40), { colour: '#E9C9A0' });
  for (let k = 0; k < 11; k++) { const a = PI * .62 + k * PI * .076, x = sin(a) * (R + 2.6), z = cos(a) * (R + 2.6), c = ['#E8604C', '#1D8F8C', HEX.plum, '#2C6BD0'][k % 4]; s.add(rbox([1.15, 1.8, 1], .08, 1), { ...cream, at: [x, 1.2, z], rot: [0, a, 0] }); for (const d of [-.7, 0, .7]) s.add(rbox([.2, 1.82, 1.03], .04, 1), { colour: c, at: [x + cos(a) * d, 1.2, z - sin(a) * d], rot: [0, a, 0] }); s.add(lathe([[1.7, 0], [0, 1.3]], 4, PI / 4, PI / 4 + 2 * PI), { colour: c, at: [x, 3, z], rot: [0, a, 0] }); }
  // the crane
  s.add(tube([[-8, 0, -6.5], [-8, 9.2, -6.5]], [.36, .26], 8), coral); s.add(tube([[-8, 9, -6.5], [-1, 10.6, -1]], [.26, .16], 7), coral); s.add(tube([[-8, 6, -6.5], [-4.6, 9.8, -3.8]], .1, 6), cream); s.add(lathe([[1, 0], [.9, .5], [.4, .7]], 12), { ...cream, at: [-8, 0, -6.5] }); s.add(tube([[-1, 10.5, -1], [-1, 7.4, -1]], .03, 4), { colour: HEX.dark }); s.add(tube([[-1, 7.4, -1], [-.8, 7.1, -1], [-1, 6.85, -1], [-1.2, 7, -1]], .07, 6), { colour: HEX.sun });
  const geo = s.geometry(); geo.deleteAttribute('mask'); const props = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, envMapIntensity: env })); props.receiveShadow = true; props.castShadow = false; root.add(props);
  return { root };
}
export const makeNoise = noiseTexture;
export function buildSky(sun) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), skyMaterial(sun)); m.frustumCulled = false; m.renderOrder = -1; return m; }
