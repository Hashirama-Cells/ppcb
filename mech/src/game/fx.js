// Everything short-lived, in four draw calls: puffs and chips, streaks, rings on the ground, marks on steel.
import * as THREE from 'three';
import { HEX, col } from './look.js';
import { GLYPHS, BADGES } from './signs.js';

const { sin, cos, PI, min, max, random, hypot } = Math;
const dyn = (g, name, n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
const quadGeo = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; return g; };
const flush = (n, ...as) => { for (const a of as) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };
const blend = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// ---------------------------------------------------------------- puffs, chips, flashes

const MAX = 340;
export class Bits {
  constructor(scene, noise) {
    const g = quadGeo(); this.a = dyn(g, 'pos', MAX, 4); this.b = dyn(g, 'tint', MAX, 4); this.c = dyn(g, 'way', MAX, 4); this.list = []; this.geo = g;
    const m = new THREE.ShaderMaterial({ ...blend, uniforms: { noiseMap: { value: noise } },
      vertexShader: `attribute vec4 pos, tint, way; varying vec2 vU; varying vec4 vT; varying vec4 vWay;
        void main() { vU = position.xy; vT = tint; vWay = way; float c = cos(way.x), s = sin(way.x); vec2 q = mat2(c, s, -s, c) * position.xy; if (way.y > .5 && way.y < 1.5) q.y *= .25 + .75 * abs(sin(way.x * 2.7)); vec4 v = viewMatrix * vec4(pos.xyz, 1.0); v.xy += q * pos.w; if (way.y < .5) v.z += pos.w * .5; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform sampler2D noiseMap; varying vec2 vU; varying vec4 vT; varying vec4 vWay;
        void main() { float r = length(vU), a; vec3 c = vT.rgb; float add = 0.0;
          if (vWay.y < .5) { float n = texture2D(noiseMap, vU * .22 + vWay.w).r; float e = 1.0 - r - (n - .3) * .75 - vWay.z * .35; a = smoothstep(.0, .07, e) * vT.a; c *= .84 + .2 * smoothstep(-.1, .1, vU.y + (n - .5) * 1.4); }
          else if (vWay.y < 1.5) { a = step(max(abs(vU.x) * .8 + abs(vU.y) * .6, abs(vU.y)), .8) * vT.a; }
          else { float k = max(0.0, 1.0 - r); float star = max(0.0, 1.0 - abs(vU.x * vU.y) * 14.0) * k; a = (k * k + star * .8) * vT.a; add = 1.0; }
          if (a < .01) discard;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add)); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o);
  }
  /** kind 0 puff, 1 chip, 2 flash */
  add(kind, p, v, size, life, hex, o = {}) { if (this.list.length >= MAX) this.list.splice(0, 12); this.list.push({ kind, x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, s: size, grow: o.grow ?? (kind === 0 ? 1.6 : 0), life, age: 0, c: col(hex), a: o.a ?? 1, g: o.g ?? (kind === 1 ? 9.81 : 0), drag: o.drag ?? (kind === 0 ? 2.4 : .4), r: random() * 6, w: o.w ?? (kind === 1 ? 9 : .5) * (random() - .5) * 2, seed: random() }); }
  step(dt) {
    for (const q of this.list) { q.age += dt; const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy = q.vy * k - q.g * dt; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.r += q.w * dt; if (q.kind === 1 && q.y < .03 && q.vy < 0 && !(Math.abs(q.x) < 10 && Math.abs(q.z) < 8)) { q.y = .03; q.vy *= -.35; q.vx *= .6; q.vz *= .6; q.w *= .5; } }
    if (this.list.some(q => q.age >= q.life)) this.list = this.list.filter(q => q.age < q.life);
    const n = this.list.length; this.geo.instanceCount = n; if (!n) return;
    this.list.forEach((q, i) => { const t = q.age / q.life, j = i * 4, A = this.a.array, B = this.b.array, C = this.c.array; A[j] = q.x; A[j + 1] = q.y; A[j + 2] = q.z; A[j + 3] = q.kind === 2 ? q.s * (1 - t * .6) : q.s * (1 + q.grow * Math.sqrt(t)) * (q.kind === 0 ? Math.sqrt(min(1, (1 - t) * 1.7)) : 1); B[j] = q.c.r; B[j + 1] = q.c.g; B[j + 2] = q.c.b; B[j + 3] = q.a * (q.kind === 0 ? min(1, (1 - t) * 4) : q.kind === 1 ? min(1, (1 - t) * 4) : 1 - t); C[j] = q.r; C[j + 1] = q.kind; C[j + 2] = t; C[j + 3] = q.seed; });
    flush(n, this.a, this.b, this.c);
  }
  clear() { this.list = []; }
}

// ---------------------------------------------------------------- streaks: slugs, sparks, the drawn path of a shot

const SEG = 700;
export class Streaks {
  constructor(scene) {
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = dyn(g, 'from', SEG, 4); this.b = dyn(g, 'to', SEG, 4); this.c = dyn(g, 'tint', SEG, 4); this.d = dyn(g, 'mode', SEG, 2); g.instanceCount = 0; this.n = 0; this.sparks = []; this.trails = new Map(); this.lines = [];
    const m = new THREE.ShaderMaterial({ ...blend, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 from, to, tint; attribute vec2 mode; varying vec2 vU; varying vec4 vT; varying vec2 vMo;
        void main() { vU = position.xy; vT = tint; vMo = mode; vec4 A = viewMatrix * vec4(from.xyz, 1.0), B = viewMatrix * vec4(to.xyz, 1.0); if (B.z > -.2) B = mix(A, B, clamp((-.2 - A.z) / (B.z - A.z), 0.0, 1.0)); vec4 p = mix(A, B, position.x); vec2 d = B.xy / -B.z - A.xy / -A.z; float l = length(d); vec2 n = l > 1e-5 ? vec2(-d.y, d.x) / l : vec2(0.0, 1.0); float w = mix(from.w, to.w, position.x); w = max(w, -p.z * .0011); p.xy += n * position.y * w; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec2 vU; varying vec4 vT; varying vec2 vMo; void main() { float e = 1.0 - abs(vU.y), a = vT.a * smoothstep(0.0, .55, e); vec3 c = vT.rgb; if (vMo.x > .5) c = mix(c, vec3(1.0), smoothstep(.55, 1.0, e) * .8); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * vMo.y); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; scene.add(o);
  }
  seg(ax, ay, az, wa, bx, by, bz, wb, c, alpha, core = 0, solid = 0) { if (this.n >= SEG) return; const i = this.n++ * 4, A = this.a.array, B = this.b.array, C = this.c.array; A[i] = ax; A[i + 1] = ay; A[i + 2] = az; A[i + 3] = wa; B[i] = bx; B[i + 1] = by; B[i + 2] = bz; B[i + 3] = wb; C[i] = c.r; C[i + 1] = c.g; C[i + 2] = c.b; C[i + 3] = alpha; this.d.array[i / 2] = core; this.d.array[i / 2 + 1] = solid; }
  spark(p, v, life, hex, w = .03) { if (this.sparks.length > 180) this.sparks.splice(0, 20); this.sparks.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life, age: 0, c: col(hex), w }); }
  /** a fading line that stays where it was drawn */
  line(p, q, w, life, hex) { this.lines.push({ p: { ...p }, q: { ...q }, w, life, age: 0, c: col(hex) }); if (this.lines.length > 60) this.lines.shift(); }
  start() { this.n = 0; }
  end(dt) {
    for (const s of this.sparks) { s.age += dt; s.vy -= 14 * dt; const k = 1 - 1.4 * dt; s.vx *= k; s.vz *= k; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < .03 && s.vy < 0 && !(Math.abs(s.x) < 10 && Math.abs(s.z) < 8)) { s.y = .03; s.vy *= -.4; } const t = 1 - s.age / s.life, l = .028; if (t > 0) this.seg(s.x, s.y, s.z, s.w * t, s.x - s.vx * l, s.y - s.vy * l, s.z - s.vz * l, 0, s.c, min(1, t * 2), 1, .2); }
    this.sparks = this.sparks.filter(s => s.age < s.life);
    for (const l of this.lines) { l.age += dt; const t = 1 - l.age / l.life; if (t > 0) this.seg(l.p.x, l.p.y, l.p.z, l.w * t, l.q.x, l.q.y, l.q.z, l.w * t, l.c, t, 1, 0); } this.lines = this.lines.filter(l => l.age < l.life);
    this.geo.instanceCount = this.n; if (this.n) flush(this.n, this.a, this.b, this.c, this.d);
  }
  clear() { this.sparks = []; this.lines = []; this.trails.clear(); }
}

// ---------------------------------------------------------------- rings on the ground

export class Rings {
  constructor(scene) {
    const g = this.geo = quadGeo(); this.a = dyn(g, 'pos', 40, 4); this.b = dyn(g, 'tint', 40, 4); this.c = dyn(g, 'look', 40, 4); this.n = 0; this.waves = [];
    const m = new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute vec4 pos, tint, look; varying vec2 vU; varying vec4 vT; varying vec4 vL; void main() { vU = position.xy; vT = tint; vL = look; gl_Position = projectionMatrix * viewMatrix * vec4(pos.x + position.x * pos.w, pos.y, pos.z - position.y * pos.w, 1.0); }`,
      // look = width, share of the round drawn, corners (0 round, 1 square), dashes
      fragmentShader: `varying vec2 vU; varying vec4 vT; varying vec4 vL; void main() { vec2 q = abs(vU); float r = mix(length(vU), max(max(q.x, q.y), (q.x + q.y) * .78), vL.z), aa = fwidth(r) * 1.2, a = smoothstep(1.0, 1.0 - aa, r) * smoothstep(1.0 - vL.x - aa, 1.0 - vL.x, r); float t = atan(vU.x, vU.y) / 6.28318 + .5; a *= step(t, vL.y); if (vL.w > .5) a *= step(.35, fract(t * vL.w)); a *= vT.a; if (a < .01) discard; gl_FragColor = vec4(vT.rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; scene.add(o);
  }
  start() { this.n = 0; }
  put(x, y, z, r, hex, a = 1, width = .12, part = 1, square = 0, dashes = 0) { if (this.n >= 40) return; const i = this.n++ * 4, c = col(hex); this.a.array.set([x, y, z, r], i); this.b.array.set([c.r, c.g, c.b, a], i); this.c.array.set([width, part, square, dashes], i); }
  wave(p, r, life, hex, a = .8) { this.waves.push({ x: p.x, y: p.y, z: p.z, r, life, age: 0, hex, a }); if (this.waves.length > 14) this.waves.shift(); }
  end(dt) { for (const w of this.waves) { w.age += dt; const t = w.age / w.life; if (t < 1) this.put(w.x, w.y, w.z, w.r * (1 - (1 - t) ** 3) + .1, w.hex, w.a * (1 - t), .34 * (1 - t) + .02); } this.waves = this.waves.filter(w => w.age < w.life); this.geo.instanceCount = this.n; if (this.n) flush(this.n, this.a, this.b, this.c); }
  clear() { this.waves = []; }
}

// ---------------------------------------------------------------- marks: holes, dents, numbers, chalk

export const MARK = { hole: 0, dent: 1, scrape: 2, scorch: 3, cracks: 4, spot: 5, badge: 8, mate: 16, chalk: 24 };
function atlas() {
  const N = 1024, U = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); const cell = (k, f) => { g.save(); g.translate((k % 8) * U + U / 2, Math.floor(k / 8) * U + U / 2); g.beginPath(); g.rect(-U / 2 + 1, -U / 2 + 1, U - 2, U - 2); g.clip(); f(g); g.restore(); };
  let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, blob = (r, wob, n = 16) => { g.beginPath(); for (let k = 0; k <= n; k++) { const a = k / n * 2 * PI, q = r * (1 + (k === n ? 0 : (rnd() - .5) * wob)); k && k < n ? g.lineTo(cos(a) * q, sin(a) * q) : k ? g.closePath() : g.moveTo(cos(a) * q, sin(a) * q); } };
  cell(0, () => { g.fillStyle = '#FFF4DC'; blob(54, .3); g.fill(); g.fillStyle = '#7B3326'; blob(43, .3); g.fill(); g.fillStyle = '#FF7A2A'; blob(30, .2); g.fill(); g.fillStyle = '#0C0507'; blob(25, .16); g.fill(); });
  cell(1, () => { g.strokeStyle = '#3A1C1E'; g.lineWidth = 3; for (let k = 0; k < 9; k++) { const a = k * .7 + rnd() * .3, r = 34 + rnd() * 24; g.beginPath(); g.moveTo(cos(a) * 12, sin(a) * 12); g.lineTo(cos(a + .1) * r * .6, sin(a + .1) * r * .6); g.lineTo(cos(a) * r, sin(a) * r); g.stroke(); } g.fillStyle = '#FFF4DC'; blob(30, .4); g.fill(); g.fillStyle = '#7B3326'; blob(23, .4); g.fill(); g.fillStyle = '#A65A41'; blob(10, .3); g.fill(); });
  cell(2, () => { g.fillStyle = '#FFF4DC'; g.beginPath(); g.moveTo(-60, 0); g.quadraticCurveTo(0, -20, 60, -2); g.quadraticCurveTo(0, 18, -60, 0); g.fill(); g.fillStyle = '#7B3326'; g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, -12, 54, -2); g.quadraticCurveTo(0, 10, -50, 0); g.fill(); g.strokeStyle = '#C98F74'; g.lineWidth = 2; for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(-34, k * 2); g.lineTo(38, k * 2.6); g.stroke(); } });
  cell(3, () => { const q = g.createRadialGradient(0, 0, 6, 0, 0, 62); q.addColorStop(0, 'rgba(24,10,16,.85)'); q.addColorStop(.5, 'rgba(50,22,28,.5)'); q.addColorStop(1, 'rgba(50,22,28,0)'); g.fillStyle = q; g.fillRect(-64, -64, 128, 128); g.strokeStyle = 'rgba(24,10,16,.5)'; g.lineWidth = 3; for (let k = 0; k < 14; k++) { const a = k * .45, r = 36 + rnd() * 26; g.beginPath(); g.moveTo(cos(a) * 18, sin(a) * 18); g.lineTo(cos(a) * r, sin(a) * r); g.stroke(); } });
  cell(4, () => { g.strokeStyle = 'rgba(70,30,40,.8)'; for (let k = 0; k < 8; k++) { let a = k * .8 + rnd() * .4, x = 0, y = 0; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); for (let j = 0; j < 5; j++) { a += (rnd() - .5) * .9; x += cos(a) * 11; y += sin(a) * 11; g.lineTo(x, y); } g.stroke(); } g.fillStyle = 'rgba(120,70,60,.8)'; blob(12, .5); g.fill(); });
  cell(5, () => { g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 56, 0, 7); g.fill(); });
  BADGES.forEach((b, k) => cell(MARK.badge + k, () => { g.fillStyle = '#FFF4DC'; g.beginPath(); g.roundRect(-58, -58, 116, 116, 22); g.fill(); g.strokeStyle = '#7A2408'; g.lineWidth = 6; g.stroke(); g.save(); g.scale(1.75, 1.75); g.translate(-24, -29); g.fillStyle = '#7A2408'; g.fill(new Path2D(b.path), 'evenodd'); g.restore(); g.font = '38px Shrikhand, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#FFF4DC'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeText(b.no, 26, 34); g.fillStyle = '#C93A12'; g.fillText(b.no, 26, 34); }));
  for (let k = 0; k < 3; k++) cell(MARK.mate + k, () => { g.fillStyle = '#FFF4DC'; g.beginPath(); g.arc(0, 0, 58, 0, 7); g.fill(); g.strokeStyle = '#0F2466'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#1E4ED8'; g.font = '84px Shrikhand, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k + 1, -4, 7); });
  Object.values(GLYPHS).forEach((d, k) => cell(MARK.chalk + k, () => { g.scale(2.1, 2.1); g.translate(-24, -24); g.strokeStyle = 'rgba(255,250,240,.95)'; g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(d)); g.globalCompositeOperation = 'destination-out'; for (let j = 0; j < 160; j++) g.fillRect(rnd() * 48, rnd() * 48, 1, .5); }));
  return c;
}
const DEC = 130;
export class Marks {
  constructor(scene, sun) {
    const g = this.geo = quadGeo(); this.o = dyn(g, 'at', DEC, 4); this.u = dyn(g, 'ux', DEC, 4); this.v = dyn(g, 'vx', DEC, 4); this.n = 0; this.tex = new THREE.CanvasTexture(atlas()); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const m = this.mat = new THREE.ShaderMaterial({ ...blend, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { map: { value: this.tex }, sun: { value: sun } },
      // at = centre and cell, ux and vx = half axes and strength, glow
      vertexShader: `attribute vec4 at, ux, vx; varying vec2 vU; varying vec3 vN; varying vec2 vS; void main() { vec2 c = vec2(mod(at.w, 8.0), floor(at.w / 8.0)); vec2 q = position.xy * .5 + .5; vU = vec2((c.x + .01 + q.x * .98) / 8.0, 1.0 - (c.y + 1.0 - .01 - q.y * .98) / 8.0); vN = normalize(cross(ux.xyz, vx.xyz)); vS = vec2(ux.w, vx.w); vec4 p = viewMatrix * vec4(at.xyz + ux.xyz * position.x + vx.xyz * position.y, 1.0); p.xyz *= .9985; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sun; varying vec2 vU; varying vec3 vN; varying vec2 vS; void main() { vec4 t = texture2D(map, vU); float a = t.a * vS.x; if (a < .02) discard; vec3 c = t.rgb / max(t.a, .001) * (.62 + .75 * max(0.0, dot(vN, sun))); c += vec3(1.8, .5, .08) * vS.y * smoothstep(.15, .5, t.r - t.b); gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 1; scene.add(o);
    // the lettering arrives later than the first picture
    document.fonts?.load('38px Shrikhand').then(() => { this.tex.image = atlas(); this.tex.needsUpdate = true; }).catch(() => {});
  }
  start() { this.n = 0; }
  put(cell, c, u, v, a = 1, glow = 0) { if (this.n >= DEC) return; const i = this.n++ * 4; this.o.array.set([c.x, c.y, c.z, cell], i); this.u.array.set([u.x, u.y, u.z, a], i); this.v.array.set([v.x, v.y, v.z, glow], i); }
  end() { this.geo.instanceCount = this.n; if (this.n) flush(this.n, this.o, this.u, this.v); }
}
