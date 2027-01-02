// The picture. Reads frames (copies of the simulation state) and events, never writes anything back.
import * as THREE from 'three';
import { HEX, col, TEAM, GUN_COLOUR } from './look.js';
import { allShapes, LEGS, LAMPS } from './shapes.js';
import { enamel, enamelDepth, Pool } from './paint.js';
import { buildBath, buildYard, buildSky, makeNoise } from './bath.js';
import { Bits, Streaks, Rings, Marks, MARK } from './fx.js';
import { CHASSIS, GUNS, FACES, mountAt, plateAt } from '../sim/parts.js';

const { sin, cos, PI, min, max, abs, random, hypot, exp, sqrt, atan2 } = Math, V3 = THREE.Vector3, UP = new V3(0, 1, 0);
const clamp = (x, a, b) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t, spread = k => (random() - .5) * 2 * k;
const DUST = '#FFF0DC', SUN = new V3(-.52, .74, .43).normalize(), ENV = .62;

export function createView(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.02; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.info.autoReset = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, .3, 420), noise = makeNoise();
  // surroundings for reflections: the same sky and a warm floor
  // It lives only on the graphics card: when a phone drops the card's memory it has to be made again
  const surround = () => { const s = new THREE.Scene(), sky = buildSky(SUN); s.add(sky); const f = new THREE.Mesh(new THREE.CircleGeometry(40, 24).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: '#D8B79A' })); f.position.y = -2.4; s.add(f); const p = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })); p.material.color.multiplyScalar(3.4); p.position.set(-9, 12, 6); p.lookAt(0, 0, 0); s.add(p); const g = new THREE.PMREMGenerator(gl); scene.environment = g.fromScene(s, .02, .1, 100).texture; g.dispose(); }; surround();
  const sun = new THREE.DirectionalLight('#FFE9C8', 3.1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 2.2; const sc = sun.shadow.camera; sc.near = 1; sc.far = 110; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#BFD6EA', '#C98F78', .55));
  const sky = buildSky(SUN); scene.add(sky);
  const bath = buildBath(noise, SUN, ENV), yard = buildYard(noise, ENV); scene.add(bath.root, yard.root); yard.root.visible = false;

  const shapes = allShapes(), skin = enamel(noise, ENV * 1.15), depth = enamelDepth(), pools = {}, geos = shapes;
  const sizes = k => /^(upper|shin|foot):/.test(k) ? 46 : /^wreck:/.test(k) ? 40 : /^hull:/.test(k) ? 8 : /^side:/.test(k) ? 40 : k === 'crate' ? 30 : /^lamp/.test(k) ? 28 : k === 'core' ? 12 : 30;
  for (const k in shapes) pools[k] = new Pool(scene, shapes[k], skin, sizes(k), { shadow: !/^lamp|^core/.test(k), depth });
  const rings = new Rings(scene), marks = new Marks(scene, SUN), bits = new Bits(scene, noise), streaks = new Streaks(scene);

  // ---------------------------------------------------------------- what the picture remembers
  let vis = new Map(), ground = [], trails = new Map(), time = 0, place = 'lido', ratio = min(2, devicePixelRatio || 1), slow = 0, fast = 0, W = 1, H = 1, quiet = false, looks = {};
  const box = { half: 22 }; const setBox = h => { box.half = h; sc.left = sc.bottom = -h; sc.right = sc.top = h; sc.updateProjectionMatrix(); }; setBox(22);

  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), C = new THREE.Matrix4(), HM = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), O = new V3(), P = new V3(), X = new V3(), Y = new V3(), Z = new V3(), D = new V3(), K = new V3(), ONE = new V3(1, 1, 1), white = new THREE.Color(1, 1, 1);
  const at = (m, x, y, z) => new V3(x, y, z).applyMatrix4(m), dirOf = (m, x, y, z) => new V3(x, y, z).transformDirection(m);

  const fresh = r => ({ feet: [0, 1, 2, 3].map(() => ({ p: new V3(0, -9, 0), from: new V3(), t: 1, dur: .2, air: true })), gun: [0, 1].map(() => ({ yaw: 0, pitch: 0, back: 0, spin: 0, snap: 0 })), flash: {}, marks: [], steam: 0, smoke: 0, wreckAt: null, m: new THREE.Matrix4(), hull: new V3(r.p.x, r.p.y, r.p.z), seed: random(), drop: 0, gyro: 0, grit: 0 });
  const of = r => { let v = vis.get(r.id); if (!v) vis.set(r.id, v = fresh(r)); return v; };
  const paintOf = r => col(looks[r.id]?.paint ?? TEAM[r.team]);

  /** nearest point of a shape's skin along a normal: so marks lie on the round enamel, not on the simulation's flat box */
  function project(geo, p, n) {
    const a = geo.attributes.position.array, ix = geo.index.array, full = geo.userData.full, ox = p.x + n.x * .9, oy = p.y + n.y * .9, oz = p.z + n.z * .9, dx = -n.x, dy = -n.y, dz = -n.z; let best = 1.5, hit = null;
    for (let i = 0; i < full; i += 3) { const u = ix[i] * 3, v = ix[i + 1] * 3, w = ix[i + 2] * 3, ax = a[u], ay = a[u + 1], az = a[u + 2], e1x = a[v] - ax, e1y = a[v + 1] - ay, e1z = a[v + 2] - az, e2x = a[w] - ax, e2y = a[w + 1] - ay, e2z = a[w + 2] - az, px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det < 1e-7) continue; const tx = ox - ax, ty = oy - ay, tz = oz - az, U = (tx * px + ty * py + tz * pz) / det; if (U < 0 || U > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, Vv = (dx * qx + dy * qy + dz * qz) / det; if (Vv < 0 || U + Vv > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) / det; if (t > 0 && t < best) { best = t; hit = [e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x]; } }
    return hit ? { p: new V3(ox + dx * best, oy + dy * best, oz + dz * best), n: new V3(...hit).normalize() } : null;
  }
  const spots = new Map();
  /** a fixed place on a hull or plate for numbers and chalk */
  function spot(chassis, part, x, y, z, nx, ny, nz) { const k = [chassis, part, x, y, z].join(); let s = spots.get(k); if (s === undefined) spots.set(k, s = project(geos[`${part}:${chassis}`], new V3(x, y, z), new V3(nx, ny, nz))); return s; }
  function frameOf(r, part, m) { if (!FACES.includes(part)) return m; const c = plateAt(CHASSIS[r.chassis], part); B.makeTranslation(c.x, c.y, c.z); C.multiplyMatrices(m, B); if (part === 'right') C.multiply(B.makeRotationY(PI)); return C.clone(); }
  const geoOf = (r, part) => geos[`${part === 'left' || part === 'right' ? 'side' : FACES.includes(part) ? part : 'hull'}:${r.chassis}`];
  function mark(r, part, p, n, along, cell, size, hot) {
    const v = of(r), m = frameOf(r, part, v.m), inv = m.clone().invert(), lp = new V3(p.x, p.y, p.z).applyMatrix4(inv), ln = new V3(n.x, n.y, n.z).transformDirection(inv), h = project(geoOf(r, part), lp, ln); if (!h) return;
    const la = along ? new V3(along.x, along.y, along.z).transformDirection(inv) : new V3(spread(1), spread(1), spread(1)); la.addScaledVector(h.n, -la.dot(h.n)); if (la.lengthSq() < 1e-4) la.set(h.n.y, h.n.z, h.n.x).cross(h.n); la.normalize();
    v.marks.push({ part, p: h.p, u: la.clone().multiplyScalar(size), v: new V3().crossVectors(h.n, la).multiplyScalar(size), cell, born: time, hot }); if (v.marks.length > 14) v.marks.shift();
  }
  const onGround = (p, cell, size) => { if (p.y > .3 || p.y < -.2) return; const a = random() * 6; ground.push({ p: new V3(p.x, .015, p.z), u: new V3(cos(a) * size, 0, sin(a) * size), v: new V3(sin(a) * size, 0, -cos(a) * size), cell, born: time }); if (ground.length > 26) ground.shift(); };

  // ---------------------------------------------------------------- effects of events

  const puff = (p, n, r, size, life, hex, up = 1, o = {}) => { for (let i = 0; i < n; i++) { const a = random() * 6.28; bits.add(0, { x: p.x + cos(a) * r * .3, y: p.y + random() * .2, z: p.z + sin(a) * r * .3 }, { x: cos(a) * r, y: random() * up, z: sin(a) * r }, size * (.6 + random() * .7), life * (.7 + random() * .6), hex, { a: .8, ...o }); } };
  const chips = (p, n, dir, speed, hex, size = .1) => { for (let i = 0; i < n; i++) bits.add(1, p, { x: dir.x * speed * random() + spread(speed * .45), y: dir.y * speed * random() + speed * .5 * random(), z: dir.z * speed * random() + spread(speed * .45) }, size * (.5 + random()), .7 + random() * .7, Array.isArray(hex) ? hex[i % hex.length] : hex); };
  const sparks = (p, n, dir, speed, hex = '#FFC04D', life = .45, w = .035) => { for (let i = 0; i < n; i++) streaks.spark(p, { x: dir.x * speed * (.4 + random()) + spread(speed * .35), y: dir.y * speed * (.4 + random()) + spread(speed * .35) + 1, z: dir.z * speed * (.4 + random()) + spread(speed * .35) }, life * (.5 + random()), hex, w); };
  const ringWater = (p, k = 1) => { const u = bath.water.material.uniforms.rings.value; u.unshift(u.pop()); u[0].set(p.x, p.z, time, k); };
  const splash = (p, k) => { ringWater(p, 1); for (let i = 0; i < 14 * k; i++) { const a = random() * 6.3, s = 1 + random() * 4 * k; bits.add(0, { x: p.x, y: -.1, z: p.z }, { x: cos(a) * s * .5, y: 3 + random() * 6 * k, z: sin(a) * s * .5 }, .14 + random() * .3 * k, .7 + random() * .5, HEX.foam, { g: 12, drag: .6, grow: .6, a: .85 }); } };
  const HEAVY = { breaker: 1, mortar: .7, needle: .4, spray: .12 };

  function event(e, fr) {
    const rec = id => fr.machines.find(m => m.id === id), k = HEAVY[e.gun] ?? .3;
    switch (e.type) {
      case 'shot': { const r = rec(e.id), v = r && of(r), g = v?.gun[e.slot]; if (!g) break; g.back = e.gun === 'spray' ? .07 : e.full ? .5 : .34; g.snap = .25; aimAt(r, g, e.slot, e.dir, 1);
        const c = GUN_COLOUR[e.gun], p = { x: e.p.x + e.dir.x * (e.gun === 'needle' ? .8 : .2), y: e.p.y + e.dir.y * .2, z: e.p.z + e.dir.z * (e.gun === 'needle' ? .8 : .2) };
        bits.add(2, p, { x: 0, y: 0, z: 0 }, .5 + k * 2.6, .07 + k * .07, c); if (e.gun !== 'spray') bits.add(2, p, { x: 0, y: 0, z: 0 }, .3 + k * 1.2, .06 + k * .05, '#ffffff');
        if (k > .3) { puff(p, 2 + k * 7, 1.4 * k, .16 + .3 * k, .5, '#F6E3CC', .8); sparks(p, 3 + k * 12, e.dir, 9 + k * 8, c, .22); }
        if (e.J > 8e3 && !r.airborne && r.p.y < 6) { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; bits.add(0, { x: r.p.x + cos(a) * 1.5, y: .15, z: r.p.z + sin(a) * 1.5 }, { x: cos(a) * 5, y: .5, z: sin(a) * 5 }, .28, .6, DUST, { a: .7 }); } rings.wave({ x: r.p.x, y: .05, z: r.p.z }, 4.2, .45, '#FFF6E4', .5); }
        trails.set(e.slug, { gun: e.gun, pts: [{ ...e.p, t: time }], done: false }); break; }
      case 'bounce': case 'thud': { point(e.slug, e.p, e.type === 'thud'); const n = e.n; if (e.gun === 'mortar') break;
        if (e.type === 'bounce') { sparks(e.p, 4 + k * 12, norm3(e.vel), 10, '#FFD98A', .35); if (e.on === 'steel') bits.add(2, off(e.p, n, .1), ZERO, .5 + k, .1, '#FFE6F4'); else puff(e.p, 1 + k * 5, 1.2, .2 + k * .2, .5, DUST); }
        else { const loose = e.on === 'loose'; puff(e.p, 1 + k * 8, 1.6 * k + .3, .16 + k * .4, .7, loose ? '#C98F74' : DUST, 1.6); chips(e.p, k > .3 ? 12 * k : 1, n, 6, loose ? ['#C98B6B', HEX.cream] : ['#F2E3CC', '#1D8F8C', '#C98F74'], .06 + .09 * k); if (k > .3) onGround(e.p, MARK.cracks, .5 + k * .9); }
        if (inWater(e.p)) splash(e.p, .3 + k * .5); break; }
      case 'hit': { point(e.slug, e.p, e.result !== 'glance'); if (e.gun === 'mortar') break; const r = rec(e.target); if (!r) break; const v = of(r), n = e.n, face = e.part, c = paintOf(r), few = e.gun === 'spray', solid = !/^leg|gun$/.test(face), out = norm3(e.vel), hex = '#' + c.getHexString();
        if (few && random() < .45) { sparks(e.p, 2, n, 7, '#FFC04D', .25, .025); break; }
        if (e.result === 'in') { if (solid) mark(r, face, e.p, n, null, MARK.hole, few ? .07 : .12 + k * .22, 1); sparks(e.p, 4 + k * 8, n, 7, '#FF9A3C', .35); sparks({ x: r.p.x + out.x * 1.3, y: r.p.y, z: r.p.z + out.z * 1.3 }, few ? 1 : 6 + k * 18, out, 12, '#FFB24D', .5); bits.add(2, e.p, ZERO, .5 + k * 1.6, .1, '#FF8A2C'); if (!few) puff(e.p, 3 + 4 * k, .8, .2 + .2 * k, .6, '#5B3A3C', 1.2); chips(e.p, few ? 1 : 5, n, 5, [hex, HEX.cream], .08); }
        else if (e.result === 'stop') { if (solid) mark(r, face, e.p, n, null, MARK.dent, few ? .07 : .16 + k * .42, 0); v.flash[face] = max(v.flash[face] ?? 0, few ? .15 : .5 + k * .5); chips(e.p, few ? 1 : 5 + k * 16, n, 5 + k * 4, [hex, hex, HEX.cream], .07 + .08 * k); sparks(e.p, few ? 1 : 5 + 8 * k, n, 8, '#FFE2A0', .25); bits.add(2, off(e.p, n, .15), ZERO, .5 + k * 2.4, .12, '#FFF4DC'); if (k > .8) { rings.wave({ x: r.p.x, y: .06, z: r.p.z }, 5, .4, '#FFF4DC', .55); puff(e.p, 6, 2.4, .3, .5, DUST); } }
        else { if (solid) mark(r, face, e.p, n, e.vel, MARK.scrape, few ? .14 : .28 + k * .4, .6); const o = e.vel, d = o.x * n.x + o.y * n.y + o.z * n.z, t = norm3({ x: o.x - n.x * d, y: o.y - n.y * d, z: o.z - n.z * d }); sparks(e.p, few ? 2 : 10 + k * 12, t, 17, '#FFE9B0', .4, .04); if (!few) streaks.line(e.p, off(e.p, t, 5), .06 + .06 * k, .25, '#FFF6DC'); chips(e.p, few ? 0 : 5, t, 7, [hex, HEX.cream], .07); }
        break; }
      case 'break': { const r = rec(e.id); if (!r) break; const v = of(r), c = '#' + paintOf(r).getHexString(), p = partPlace(r, e.part), d = norm3({ x: p.x - r.p.x, y: .3, z: p.z - r.p.z }); v.marks = v.marks.filter(q => q.part !== e.part); chips(p, 16, d, 9, [c, c, HEX.cream, HEX.iron], .15); sparks(p, 22, d, 12, '#FF9A3C', .7, .045); bits.add(2, p, ZERO, 2.6, .14, '#FFB24D'); puff(p, 7, 2, .35, .8, '#6B4644', 1.5); break; }
      case 'blast': { const p = e.p; bits.add(2, off(p, UP, .4), ZERO, 6.5, .2, '#FFD98A'); bits.add(2, off(p, UP, .4), ZERO, 3.2, .13, '#ffffff'); if (e.wet || inWater(p)) splash(p, 2); else { onGround(p, MARK.scorch, 1.9); puff(p, 14, 6, .5, .9, '#8A6258', 4); puff(p, 8, 3, .4, .5, '#FFB56B', 3); chips(p, 14, UP, 10, ['#F2E3CC', '#1D8F8C', '#C98F74'], .12); } sparks(p, 20, UP, 12, '#FFC04D', .6); rings.wave({ x: p.x, y: max(.05, p.y), z: p.z }, 6, .35, '#FFF4DC', .9); break; }
      case 'down': { const r = rec(e.id); if (!r) break; setTimeoutStep(.35, () => { puff({ x: r.p.x, y: .1, z: r.p.z }, 16, 5.5, .42, .8, DUST); rings.wave({ x: r.p.x, y: .05, z: r.p.z }, 4.6, .5, '#FFF4DC', .6); if (inWater(r.p)) splash(r.p, 1.4); }); break; }
      case 'up': { const r = rec(e.id); if (r) puff({ x: r.p.x, y: .2, z: r.p.z }, 7, 2.4, .26, .6, '#FFF8EC'); break; }
      case 'lock': { const r = rec(e.id); if (r) { const p = at(of(r).m, 0, .9, -CHASSIS[r.chassis].half.z); puff(p, 14, 2.2, .3, 1.1, '#FFFDF6', 3.6); } break; }
      case 'gadget': { const r = rec(e.id); if (!r) break; if (e.kind === 'tank') puff(off(r.p, UP, .7), 20, 3, .42, 1.4, '#FFFFFF', 3); if (e.kind === 'bolts') { bits.add(2, r.p, ZERO, 6, .16, '#FFD98A'); puff(r.p, 16, 6, .34, .7, DUST, 2); chips(r.p, 22, UP, 9, ['#' + paintOf(r).getHexString(), HEX.cream], .14); of(r).marks = of(r).marks.filter(q => !FACES.includes(q.part)); } break; }
      case 'mount': { const r = rec(e.id); if (!r) break; const m = mountAt(CHASSIS[r.chassis], e.slot), p = at(of(r).m, m.x, m.y, m.z); sparks(p, 16, UP, 6, '#FFE9B0', .4); bits.add(2, p, ZERO, 2, .16, GUN_COLOUR[e.gun]); rings.wave({ x: r.p.x, y: .05, z: r.p.z }, 3, .4, GUN_COLOUR[e.gun], .9); break; }
      case 'clang': if (e.speed * e.mass > 700) { puff(e.p, min(6, 1 + e.speed * e.mass / 2500), 1.2, .2, .5, DUST); if (e.speed > 4) sparks(e.p, 4, UP, 4, '#FFD98A', .25); if (inWater(e.p)) splash(e.p, min(1.2, e.mass / 700)); } break;
      case 'wreck': { const r = rec(e.id); if (!r) break; of(r).wreckAt = time; bits.add(2, r.p, ZERO, 4.5, .25, '#FFD98A'); sparks(r.p, 30, UP, 11, '#FF9A3C', .9, .05); puff(r.p, 10, 2.4, .4, 1, '#4B3034', 2.6); chips(r.p, 18, UP, 8, ['#' + paintOf(r).getHexString(), HEX.cream], .13); break; }
      case 'burst': { const p = e.p; bits.add(2, p, ZERO, 8, .24, '#FFB24D'); bits.add(2, p, ZERO, 4, .16, '#ffffff'); puff(p, 20, 5, .6, 1.2, '#5B3A3C', 4); puff(p, 8, 3, .5, .5, '#FF9A3C', 3); sparks(p, 30, UP, 14, '#FFC04D', .9, .05); rings.wave({ x: p.x, y: .06, z: p.z }, 7, .5, '#FFD98A', .8); onGround({ x: p.x, y: 0, z: p.z }, MARK.scorch, 2.4); vis.delete(e.id); break; }
      case 'return': case 'rescued': { const r = rec(e.id); if (!r) break; vis.delete(e.id); of(r); rings.wave({ x: r.p.x, y: .05, z: r.p.z }, 4, .6, '#' + paintOf(r).getHexString(), .9); puff({ x: r.p.x, y: .1, z: r.p.z }, 12, 4, .3, .7, DUST); break; }
      case 'crane': break;
    }
  }
  const ZERO = { x: 0, y: 0, z: 0 }, off = (p, n, k) => ({ x: p.x + n.x * k, y: p.y + n.y * k, z: p.z + n.z * k }), norm3 = v => { const l = hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
  const inWater = p => place === 'lido' && abs(p.x) < 9.6 && abs(p.z) < 8 && p.y < .25;
  const later = []; const setTimeoutStep = (t, f) => later.push({ at: time + t, f });
  function partPlace(r, part) { const c = CHASSIS[r.chassis], m = of(r).m; if (FACES.includes(part)) { const q = plateAt(c, part); return at(m, q.x, q.y, q.z); } if (part === 'roof' || part === 'belly') { const q = mountAt(c, part === 'roof' ? 0 : 1); return at(m, q.x, q.y, q.z); } if (/^leg/.test(part)) { const i = +part[3]; return at(m, (i & 1 ? 1 : -1) * c.foot[0], -c.half.y - .8, (i & 2 ? 1 : -1) * c.foot[1]); } return at(m, 0, .4, -c.half.z); }
  function point(id, p, end) { const t = trails.get(id); if (t) { t.pts.push({ ...p, t: time }); if (end) t.done = true; } }

  /** once for every simulation step that is shown */
  function step(fr) { for (const s of fr.slugs) { const t = trails.get(s.id); if (t && !t.done) t.pts.push({ x: s.x, y: s.y, z: s.z, t: time }); } }

  // ---------------------------------------------------------------- machines

  function aimAt(r, g, slot, d, k) { const q = Q2.set(r.q.x, r.q.y, r.q.z, r.q.w).invert(); D.set(d.x, d.y, d.z).applyQuaternion(q); let yaw = atan2(D.x, D.z), pitch = atan2(D.y, hypot(D.x, D.z)); if (r.up > .98) { yaw = pitch < -1.35 ? yaw : clamp(yaw, -PI / 3, PI / 3); pitch = clamp(pitch, slot ? -PI / 2 : -.87, slot ? .35 : .7); } let dy = atan2(sin(yaw - g.yaw), cos(yaw - g.yaw)); g.yaw += dy * k; g.pitch += (pitch - g.pitch) * k; }

  function feet(r, v, dt, c, L) {
    const sp = hypot(r.v.x, r.v.z), ground = !r.down && r.alive && !r.airborne, thr = .34 + .055 * sp; let busy = 0; for (const f of v.feet) if (f.t < 1) busy++;
    for (let i = 0; i < 4; i++) { const f = v.feet[i], s = r.feet[i], sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1;
      if (!ground) { const kick = r.down && r.alive ? .22 : 0, tuck = r.airborne ? .72 : .86; P.set(sx * c.foot[0] * (r.down ? 1.15 : .95), -c.half.y - c.stand * tuck + sin(time * 9 + i * 2.1) * kick, sz * c.foot[1] + cos(time * 7.3 + i * 1.7) * kick).applyMatrix4(v.m); if (r.down || !r.alive) P.y = max(P.y, .06); if (f.p.y < -8) f.p.copy(P); f.p.lerp(P, 1 - exp(-dt * 12)); f.air = true; f.t = 1; continue; }
      P.set(s.x, s.y, s.z); if (f.air || f.p.distanceToSquared(P) > 9) { f.p.copy(P); f.air = false; f.t = 1; continue; }
      if (f.t >= 1) { const e = hypot(P.x - f.p.x, P.z - f.p.z); if ((e > thr && (busy === 0 || (busy === 1 && v.feet[3 - i].t < 1))) || e > 1.3) { f.t = 0; f.dur = clamp(.21 - sp * .011, .1, .21); f.from.copy(f.p); busy++; } else f.p.y = mix(f.p.y, P.y, .5); }
      if (f.t < 1) { f.t = min(1, f.t + dt / f.dur); const k = f.t * f.t * (3 - 2 * f.t), lead = sp > .2 ? (f.dur * (1 - f.t) + thr * .75 / max(sp, 1)) : 0; f.p.set(mix(f.from.x, P.x + r.v.x * lead, k), mix(f.from.y, P.y, k) + sin(PI * f.t) * (.16 + .02 * sp), mix(f.from.z, P.z + r.v.z * lead, k)); if (f.t >= 1) { v.grit++; stepHeard?.(r, f.p); if (inWater(f.p) || r.wet > 0) { if (random() < .5) ringWater(f.p, .5); } else if (sp > 2) bits.add(0, { x: f.p.x, y: .08, z: f.p.z }, { x: spread(.6), y: .4, z: spread(.6) }, .16, .45, DUST, { a: .55 }); } }
    }
  }
  let stepHeard = null;

  const basis = (px, py, pz, dx, dy, dz, ox, oy, oz) => { Y.set(-dx, -dy, -dz).normalize(); X.set(ox, oy, oz); X.addScaledVector(Y, -X.dot(Y)); if (X.lengthSq() < 1e-5) X.set(1, 0, 0).addScaledVector(Y, -Y.x); X.normalize(); Z.crossVectors(X, Y); A.makeBasis(X, Y, Z); A.setPosition(px, py, pz); return A; };
  function legs(r, v, c, pc, heat, wet, dmg) {
    const L = LEGS[r.chassis], kind = r.chassis, m = v.m, fwd = dirOf(m, 0, 0, 1), left = dirOf(m, 1, 0, 0), up = dirOf(m, 0, 1, 0);
    for (let i = 0; i < 4; i++) { const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, f = v.feet[i], hip = at(m, sx * L.hip[0], L.hip[1], sz * L.hip[2]); D.subVectors(f.p, hip); D.y += L.slide ? .2 : .08; let l = D.length() || .01; const ok = r.ok[i];
      if (L.slide) { D.divideScalar(l); l = clamp(l, .7, 2.05); basis(hip.x, hip.y, hip.z, D.x, D.y, D.z, left.x, left.y, left.z); pools['upper:' + kind].put(A, pc, dmg, heat, 0, 0, 0, v.seed + i * .1, 0, wet); if (!ok) continue; const e = P.copy(hip).addScaledVector(D, l), o = K.copy(e).addScaledVector(D, -L.b); basis(o.x, o.y, o.z, D.x, D.y, D.z, left.x, left.y, left.z); pools['shin:' + kind].put(A, pc, dmg, heat, 0, 0, 0, v.seed + i * .1, 0, wet); foot(e.x, e.y - .2, e.z); continue; }
      const a = L.a, b = L.b, far = clamp(l, abs(a - b) + .02, a + b - .01); D.divideScalar(l); const x = (a * a - b * b + far * far) / (2 * far), h = sqrt(max(0, a * a - x * x));
      if (L.out) O.copy(left).multiplyScalar(sx).addScaledVector(up, .55).addScaledVector(fwd, sz * .35); else O.copy(fwd).multiplyScalar(-1).addScaledVector(left, sx * .3); O.addScaledVector(D, -O.dot(D)).normalize();
      if (!ok) { D.copy(O).multiplyScalar(.5).addScaledVector(up, -.85).normalize(); basis(hip.x, hip.y, hip.z, D.x, D.y, D.z, O.x, O.y, O.z); pools['upper:' + kind].put(A, pc, .7, heat, 0, 0, 0, v.seed, .7, wet); continue; }
      const kx = hip.x + D.x * x + O.x * h, ky = hip.y + D.y * x + O.y * h, kz = hip.z + D.z * x + O.z * h, ex = hip.x + D.x * far, ey = hip.y + D.y * far, ez = hip.z + D.z * far, ox = O.x, oy = O.y, oz = O.z;
      basis(hip.x, hip.y, hip.z, kx - hip.x, ky - hip.y, kz - hip.z, ox, oy, oz); pools['upper:' + kind].put(A, pc, dmg, heat, 0, 0, 0, v.seed + i * .1, 0, wet);
      basis(kx, ky, kz, ex - kx, ey - ky, ez - kz, ox, oy, oz); pools['shin:' + kind].put(A, pc, dmg, heat, 0, 0, 0, v.seed + i * .1, 0, wet); foot(ex, ey - .08, ez); }
    function foot(x, y, z) { if (r.up > .8 && !r.airborne) Q2.setFromAxisAngle(UP, atan2(fwd.x, fwd.z)); else Q2.setFromRotationMatrix(m); A.compose(P.set(x, y, z), Q2, ONE); pools['foot:' + kind].put(A, pc, 0, 0, 0, 0, 0, v.seed, 0, wet); }
  }

  function machine(a, b, k, dt, o) {
    const c = CHASSIS[b.chassis], v = of(b), r = b, h = c.half; if (b.p.y < -40) return;
    O.set(mix(a.p.x, b.p.x, k), mix(a.p.y, b.p.y, k) + (o.drop ?? 0), mix(a.p.z, b.p.z, k)); if (O.distanceToSquared(P.set(b.p.x, b.p.y + (o.drop ?? 0), b.p.z)) > 9) O.copy(P); Q.set(a.q.x, a.q.y, a.q.z, a.q.w).slerp(Q2.set(b.q.x, b.q.y, b.q.z, b.q.w), k); HM.compose(O, Q, ONE); v.m.copy(HM); v.hull.copy(O); Pool.off = !eye.intersectsSphere(ball.set(O, 5));
    const heat = clamp((r.T - 25) / 85, 0, 1.2), pc = paintOf(r), wreck = !r.alive, since = wreck && v.wreckAt != null ? time - v.wreckAt : 0, glow = wreck ? (since < .35 ? 1 : .001) : max(.08, r.core) * (r.core < .3 ? .6 + .4 * sin(time * 23 + v.seed * 9) : 1), dmg = wreck ? .92 : clamp((1 - r.core) * .55, 0, .7), wet = clamp(r.wet * 2, 0, 1), fl = v.flash;
    for (const f in fl) fl[f] = max(0, fl[f] - dt * 6);
    pools['hull:' + r.chassis].put(HM, pc, dmg, heat, max(fl.hull ?? 0, fl.roof ?? 0, fl.belly ?? 0, fl.hip ?? 0) + (r.fresh ? .12 + .1 * sin(time * 18) : 0), 0, glow, v.seed, wreck ? max(0, 1 - since * .4) : 0, wet);
    for (const f of FACES) if (r.plates[f] > 0) { const q = plateAt(c, f); B.makeTranslation(q.x, q.y, q.z); A.multiplyMatrices(HM, B); if (f === 'right') A.multiply(B.makeRotationY(PI)); pools[`${f === 'left' || f === 'right' ? 'side' : f}:${r.chassis}`].put(A, pc, wreck ? .9 : (1 - r.plates[f]) * .95, heat, (fl[f] ?? 0) + (r.fresh ? .1 : 0), 0, 0, v.seed + FACES.indexOf(f) * .17, 0, wet); }
    // guns turn to what they aim at
    for (let i = 0; i < 2; i++) { const name = r.guns[i], g = v.gun[i]; if (!name) continue; g.back = max(0, g.back - dt * (name === 'spray' ? 1.6 : 1.1)); g.snap = max(0, g.snap - dt); const mt = mountAt(c, i);
      const want = o.aim?.[i] ?? (r.alive && !r.down && o.targets?.get(r.target)); if (want && g.snap <= 0) { D.set(want.x, want.y, want.z); if (!o.aim?.[i]) { at(HM, mt.x, mt.y, mt.z); D.sub(at(HM, mt.x, mt.y, mt.z)); } aimAt(r, g, i, { x: D.x, y: D.y, z: D.z }, 1 - exp(-dt * 9)); }
      const ch = r.charge[i]; g.spin += dt * (r.T > 27 && g.back > 0 ? 24 : 0); E.set(-g.pitch, g.yaw, name === 'spray' ? g.spin : 0, 'YXZ'); B.makeRotationFromEuler(E); C.makeTranslation(mt.x + spread(.012 * ch), mt.y + spread(.012 * ch), mt.z); A.multiplyMatrices(HM, C).multiply(B); B.makeTranslation(0, 0, -g.back * g.back * 1.5 - ch * .1); A.multiply(B); pools['gun:' + name].put(A, white, 0, max(heat, ch * .95), fl[i ? 'belly gun' : 'roof gun'] ?? 0, 0, 0, v.seed, 0, wet);
      if (ch > .05 && r.alive) { const tip = P.set(0, 0, .95).applyMatrix4(A); if (random() < dt * 40) bits.add(2, tip, ZERO, .3 + ch * 1.0, .1, ch >= 1 ? '#FFFFFF' : GUN_COLOUR[name]); } }
    if (r.gadget && !(r.gadget !== 'gyro' && r.gadgetLeft === 0 && r.gadget === 'bolts')) { v.gyro += dt * (r.gadget === 'gyro' ? 14 + 20 * (1 - r.up) : 0); const p = { crab: [0, h.y + .5, -h.z * .98], stilt: [0, h.y + .16, -h.z * 1.02], slab: [0, h.y + .56, -h.z * .94] }[r.chassis], s = r.gadget === 'gyro' ? 1 : .8; E.set(0, v.gyro, 0); B.compose(P.set(p[0], p[1] - (r.gadget === 'tank' ? .02 : 0), p[2]), Q2.setFromEuler(E), K.set(s, r.gadget === 'tank' ? .4 + .4 * r.gadgetLeft / 2 : s, s)); A.multiplyMatrices(HM, B); pools['gadget:' + r.gadget].put(A, white, 0, 0, 0, 0, 0, 0, 0, wet); }
    // lamps: round for your side, square for the other
    const lp = LAMPS[r.chassis], blink = r.down && r.alive ? (sin(time * 16) > 0 ? .02 : .9) : wreck ? .001 : 1, lamp = pools[r.team ? 'lampSquare' : 'lampRound']; for (const s of [-1, 1]) { B.compose(P.set(s * lp.x, lp.y, lp.z), Q2.identity(), K.setScalar(lp.r)); A.multiplyMatrices(HM, B); lamp.put(A, white, 0, 0, 0, 0, blink); }
    if (r.down && r.alive) { B.compose(P.set(0, -h.y - .27, 0), Q2.setFromAxisAngle(X.set(1, 0, 0), PI / 2), K.set(.3, .3, .16)); A.multiplyMatrices(HM, B); lamp.put(A, white, 0, 0, blink < .5 ? 0 : .8, 0, blink); }
    feet(r, v, dt, c); legs(r, v, c, pc, heat, wet, dmg * .5);
    // marks
    for (const q of v.marks) { if (FACES.includes(q.part) && !(r.plates[q.part] > 0)) continue; const m = frameOf(r, q.part, HM); marks.put(q.cell, P.copy(q.p).applyMatrix4(m), X.copy(q.u).applyMatrix4(B.extractRotation(m)), Y.copy(q.v).applyMatrix4(B), 1, q.hot * max(0, 1 - (time - q.born) * .4)); }
    const look = looks[r.id]; if (look?.badge != null && !wreck) { const put = (part, s, size, cell, a = 1) => { if (!s) return; const m = frameOf(r, part, HM); B.extractRotation(m); X.set(1, 0, 0); if (abs(s.n.x) > .7) X.set(0, 0, -s.n.x); X.addScaledVector(s.n, -X.dot(s.n)).normalize(); Y.crossVectors(s.n, X); marks.put(cell, P.copy(s.p).addScaledVector(s.n, .015).applyMatrix4(m), X.multiplyScalar(size).applyMatrix4(B), Y.multiplyScalar(size).applyMatrix4(B), a); };
      const f = r.team ? 1 : -1; if (r.team) { put('hull', spot(r.chassis, 'hull', 0, h.y, h.z * .78, 0, 1, 0), .34, look.badge); } else put('hull', spot(r.chassis, 'hull', 0, h.y, h.z * .8, 0, 1, 0), .26, look.badge);
      for (const p of ['left', 'right']) if (r.plates[p] > 0) put(p, spot(r.chassis, 'side', .1, .02, 0, 1, 0, 0), .34, look.badge); if (look.chalk != null) { put('hull', spot(r.chassis, 'hull', h.x * .66, h.y, h.z * .3, 0, 1, 0), .34, look.chalk); put('hull', spot(r.chassis, 'hull', -h.x * .66, h.y, h.z * .3, 0, 1, 0), .34, look.chalk); } }
    // what leaks out
    if (!wreck) { const back = () => at(HM, spread(.4), h.y + .2, -h.z * .7), rate = (r.locked ? 16 : heat > .55 ? (heat - .55) * 14 : 0) + (r.radiator ? 0 : 6); v.steam += rate * dt; while (v.steam > 1) { v.steam--; const p = back(); bits.add(0, p, { x: spread(.4) + r.v.x * .4, y: 1.8 + random() * 1.6, z: spread(.4) + r.v.z * .4 }, .16 + random() * .16, .9 + random() * .5, '#FFFDF6', { a: .62, drag: 1 }); } }
    const sm = wreck ? 9 : r.core < .55 ? (.6 - r.core) * 14 : 0; v.smoke += sm * dt; while (v.smoke > 1) { v.smoke--; const p = at(HM, spread(h.x * .6), 0, spread(h.z * .6)); bits.add(0, p, { x: spread(.3) + r.v.x * .3, y: 1.6 + random(), z: spread(.3) + r.v.z * .3 }, .22 + random() * .2, 1.2, r.core < .25 || wreck ? '#3A2630' : '#7C625C', { a: .55, drag: .8 }); if (r.core < .28 && random() < .4) sparks(p, 3, UP, 5, '#FF9A3C', .5); }
  }

  const CRATE = ['#C98B6B', '#5FA79A', '#D9705A', '#B98BA8', '#D9A35A'];
  function loose(a, b, k) {
    const s = b.shape; O.set(b.p.x, b.p.y, b.p.z); Q.set(b.q.x, b.q.y, b.q.z, b.q.w); if (a) { O.set(mix(a.p.x, b.p.x, k), mix(a.p.y, b.p.y, k), mix(a.p.z, b.p.z, k)); Q.set(a.q.x, a.q.y, a.q.z, a.q.w).slerp(Q2.set(b.q.x, b.q.y, b.q.z, b.q.w), k); }
    if (s !== 'crate' && O.distanceToSquared(camera.position) > 36 && !eye.intersectsSphere(ball.set(O, 2.2))) return;
    const seed = (b.id * .37) % 1, wet = inWater(b.p) ? 1 : 0;
    if (s === 'crate') { A.compose(O, Q, K.set(b.half.x, b.half.y, b.half.z)); pools.crate.put(A, col(CRATE[b.id % 5]), .28, 0, b.hot > .9 ? .4 : 0, 0, 0, seed, 0, wet); return; }
    A.compose(O, Q, ONE); const [kind, x, y] = s.split(':'), pc = col(b.paint ?? TEAM[b.team ?? 0]);
    if (kind === 'gun') pools[s]?.put(A, white, 0, b.hot * .6, 0, 0, 0, seed, b.hot, wet);
    else if (kind === 'plate') { if (x === 'right') A.multiply(B.makeRotationY(PI)); pools[`${x === 'left' || x === 'right' ? 'side' : x}:${y}`]?.put(A, pc, .84, 0, 0, 0, 0, seed, b.hot, wet); }
    else if (kind === 'leg') { const L = LEGS[x], len = b.half.y * 2; B.compose(P.set(0, len / 2, 0), Q2.identity(), K.set(1, len / L.b, 1)); C.multiplyMatrices(A, B); pools['shin:' + x].put(C, pc, .7, 0, 0, 0, 0, seed, b.hot, wet); B.makeTranslation(0, -len / 2 - .04, 0); C.multiplyMatrices(A, B); pools['foot:' + x].put(C, pc, .5, 0, 0, 0, 0, seed, 0, wet); }
    else if (/^hull/.test(kind)) { const i = +kind[4], h = CHASSIS[x].half; B.makeTranslation((i & 1 ? -.5 : .5) * h.x, 0, (i & 2 ? -.5 : .5) * h.z); A.multiply(B); pools['wreck:' + x].put(A, pc, .95, b.hot * .8, 0, i + 1, .001, seed, b.hot, wet); }
    else if (kind === 'core') pools.core.put(A, white, 0, 0, 0, 0, .3 + b.hot * .7, 0, 0, wet);
  }

  /** a, b = the last two frames, k = how far between them. o = { you, aims: {id: [dir, dir]}, drops: {id: m}, path, arrows, rings } */
  const eye = new THREE.Frustum(), eyeM = new THREE.Matrix4(), ball = new THREE.Sphere();
  function draw(a, b, k, dt, o = {}) {
    camera.updateMatrixWorld(); eye.setFromProjectionMatrix(eyeM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    time += dt; for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= time) later.splice(i, 1)[0].f();
    for (const n in pools) pools[n].start(); rings.start(); marks.start(); streaks.start();
    const targets = new Map(b.machines.map(m => [m.id, m.p])), before = new Map(a.machines.map(m => [m.id, m])), lo = new Map(a.loose.map(l => [l.id, l]));
    for (const g of ground) marks.put(g.cell, g.p, g.u, g.v, min(1, 26 - (time - g.born)), 0); ground = ground.filter(g => time - g.born < 26);
    for (const m of b.machines) machine(before.get(m.id) ?? m, m, k, dt, { targets, aim: o.aims?.[m.id], drop: o.drops?.[m.id] }); Pool.off = false;
    for (const l of b.loose) loose(lo.get(l.id), l, k);
    for (const g of o.rings ?? []) rings.put(g.x, g.y, g.z, g.r, g.hex, g.a, g.width, g.part ?? 1, g.square ?? 0, g.dashes ?? 0);
    trailsOut(); if (o.path) path(o.path); for (const w of o.arrows ?? []) arrow(w);
    for (const n in pools) pools[n].end(); rings.end(dt); marks.end(); bits.step(dt); streaks.end(dt);
    bath.water.material.uniforms.time.value = time;
  }
  const LIFE = { breaker: .24, needle: .2, spray: .07, mortar: .42 }, WIDE = { breaker: .24, needle: .05, spray: .025, mortar: .13 };
  function trailsOut() { for (const [id, t] of trails) { const life = LIFE[t.gun], c = col(GUN_COLOUR[t.gun]), w = WIDE[t.gun]; while (t.pts.length && time - t.pts[0].t > life) t.pts.shift(); if (t.pts.length < 2) { if (t.done || !t.pts.length) trails.delete(id); if (!t.pts.length) continue; }
    for (let i = 1; i < t.pts.length; i++) { const p = t.pts[i - 1], q = t.pts[i], f = max(0, 1 - (time - p.t) / life), g = max(0, 1 - (time - q.t) / life); streaks.seg(p.x, p.y, p.z, w * f, q.x, q.y, q.z, w * g, c, f, 1, t.gun === 'breaker' ? .35 : 0); }
    if (!t.done && t.gun === 'breaker') { const q = t.pts.at(-1); bits.add(2, q, ZERO, .9, .05, '#FFF4DC'); } if (!t.done && t.gun === 'mortar' && random() < .7) { const q = t.pts.at(-1); bits.add(0, q, ZERO, .16, .5, '#CDB9E8', { a: .5 }); bits.add(2, q, ZERO, .8, .05, '#C7A6FF'); } } }
  /** the way a slug would fly */
  function path({ pts, hex }) { const c = col(hex), ink = col(HEX.ink); let run = -(time * 5 % 1.1); for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], l = hypot(q.x - p.x, q.y - p.y, q.z - p.z); let s = run; while (s < l) { const u = clamp(s / l, 0, 1), w = clamp((s + .62) / l, 0, 1); if (w > u) for (const [cc, ww] of [[ink, .1], [c, .055]]) streaks.seg(mix(p.x, q.x, u), mix(p.y, q.y, u), mix(p.z, q.z, u), ww, mix(p.x, q.x, w), mix(p.y, q.y, w), mix(p.z, q.z, w), ww, cc, .95, 0, 1); s += 1.1; } run = s - l; } }
  function arrow({ p, d, len, hex }) { const c = col(hex), e = { x: p.x + d.x * len, y: p.y + d.y * len, z: p.z + d.z * len }, h = min(.8, len * .45); streaks.seg(p.x, p.y, p.z, .06, e.x - d.x * h, e.y - d.y * h, e.z - d.z * h, .13, c, .92, 0, .9); streaks.seg(e.x - d.x * h, e.y - d.y * h, e.z - d.z * h, .36, e.x, e.y, e.z, .01, c, .92, 0, .9); }

  function render(focus) {
    if (focus) { const s = box.half * 2 / 1024; X.set(1, 0, 0); const tx = focus.x, tz = focus.z; sun.target.position.set(Math.round(tx / s / 4) * s * 4, 0, Math.round(tz / s / 4) * s * 4); sun.position.copy(sun.target.position).addScaledVector(SUN, 60); }
    bath.open(camera.position); gl.info.reset(); gl.render(scene, camera);
  }
  function resize(w, h) { W = w; H = h; gl.setPixelRatio(ratio); gl.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

  return {
    camera, draw, event, step, render, resize, bits, rings, streaks, gl, scene, sunDir: SUN,
    get time() { return time; }, get ratio() { return ratio; },
    set onStep(f) { stepHeard = f; },
    /** looks: { [id]: { paint, badge, chalk } } */
    reset(where, l) { place = where; looks = l ?? {}; vis = new Map(); ground = []; trails = new Map(); later.length = 0; bits.clear(); rings.clear(); streaks.clear(); const g = where === 'flat'; bath.root.visible = !g; yard.root.visible = g; setBox(g ? 9 : 22); },
    look: (id, l) => { looks[id] = { ...looks[id], ...l }; },
    place: id => vis.get(id)?.hull,
    screen(p, out = {}) { P.set(p.x, p.y, p.z).project(camera); out.x = (P.x * .5 + .5) * W; out.y = (.5 - P.y * .5) * H; out.front = P.z < 1; return out; },
    /** slower phones get fewer pixels: 2 s of slow frames, one notch down */
    pace(ms) { slow = ms > 21 ? slow + ms : max(0, slow - ms * 2); if (slow > 2000 && ratio > 1) { ratio = max(1, ratio > 1.5 ? 1.5 : ratio > 1.25 ? 1.25 : 1); slow = 0; resize(W, H); return true; } return false; },
    info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, programs: gl.info.programs.length, ratio, bits: bits.list.length }),
    /** the graphics card is back after it was lost */
    restore() { surround(); this.warm(); },
    warm() { for (const n in pools) { pools[n].mesh.visible = true; } gl.compile(scene, camera); for (const n in pools) pools[n].mesh.visible = pools[n].n > 0; },
  };
}
