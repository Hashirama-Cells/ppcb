// The whole of Spinwreck's table: no screen, no sound, no clock and no chance.
// The same level, state and input give the same result, bit for bit, on every machine, because the
// simulation uses only + - * / and Math.sqrt on doubles, in a fixed order, at a fixed step.
// x goes right (0..100), y goes down (0..150), as on a canvas. Used by the page and by Node.
//
// A LEVEL, as written in levels.js (everything but the targets may be left out):
//   { id, name, world: 1|2|3, solution: { dir, str, spin, hop },
//     blocks:  [[x, y, w, h], { p: [x1, y1, x2, y2, x3, y3, ...] }],   tall walls; corners in order
//     rails:   [[x1, y1, x2, y2]],          low walls, can be hopped
//     gates:   [[x1, y1, x2, y2, "a"]],     tall; shut until a plate "a" is pressed, then open for good
//     plates:  [[x, y, "a", r]],            pressed by the top, a stone or a stomp
//     bumpers, posts, pots, bottles, kegs, stones, holes: [[x, y, r]],   r may be left out
//     start: [x, y], spin: bool, hop: bool }   normally from the world: spin from 2, hop from 3
//
// USE
//   const level = Physics.compile(def), state = Physics.createState(level);   // "Again": a new state
//   Physics.launch(state, dir 0..239, strength 1..12, spin -1|0|1);           // false if not allowed
//   alpha = Physics.advance(state, seconds);   // each frame; draw between px,py and x,y
//   Physics.hop(state);                        // the tap; returns the step it takes hold (0: none)
//   n = Physics.preview(state, dir, str, spin, out);   // dotted line: n points in out as x, y
//   Physics.shoot(state, solution);            // a whole stored shot at once
// Directions: 0 is up the table, 60 right, 120 down, 180 left. Physics.nearestDir(x, y) snaps a drag.
//
// TO DRAW: level.blocks/rails/gates/plates/circles/holes/stones/start/topR give the fixed places;
// state.x, y, vx, vy, mode (IDLE, SPINNING, TOPPLED, FELL), air (steps left in the air), spin,
// alive[i] and fuse[i] (for level.circles[i]), gate[g] (1 shut), plate[p] (1 pressed),
// stone[s*6 ..] (x, y, vx, vy, previous x, previous y), stoneAlive[s], left, cleared, shot, done.
//
// EVENTS: state.events is a list in the order things happened; read it and set its length to 0.
// Each has type and t (step): launch, hit {what, i, speed, x, y}, break {kind, i, x, y, by: top|
// stomp|blast|stone, n (combo count), banks, curve, hopped, left}, fuse, boom {i, x, y, r, n},
// clear {shot, stars} (for the slow moment), hop, land, plate, gate, stonefall, fall, topple,
// end {cleared, shot, broken, left}.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.Physics = make(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Everything that sets the feel. Lengths are table units, times seconds.
  const C = Object.freeze({
    W: 100, H: 150,
    STEPS: 240, // steps a second
    MAX_TICKS: 2880, // a shot is cut off after 12 s
    SHOTS: 3,
    DIRS: 240, // one and a half degrees apart
    NOTCHES: 12,
    V_MIN: 70, // launch speed at strength 1
    V_MAX: 340, // launch speed at strength 12
    V_CAP: 360, // nothing ever moves faster (so 1.5 units a step at most)
    FRICTION: 40, // steady slowing of the top, units/s each second
    DRAG: 0.12, // slowing in proportion to speed, per second
    TOPPLE_V: 18, // slower than this and the top falls over
    TOPPLE_FRICTION: 140,
    CURVE: 0.95, // how fast a spinning top turns its path, radians a second
    GRIP: 0.32, // sideways kick off a wall, as a share of the speed into it
    GRIP_MIN: 5, // softer touches than this do not grip
    SCRAPE: 0.02, // share of the speed along a wall lost in a bounce
    E_RIM: 0.86, E_BLOCK: 0.86, E_RAIL: 0.82, E_GATE: 0.82,
    E_BUMPER: 1.12, BUMPER_KICKS: 4, E_BUMPER_TIRED: 0.86, // one bumper kicks four times in a shot
    E_POST: 0.84,
    E_POT: 0.6, E_BOTTLE: 0.7, E_KEG: 0.6,
    POT_BREAK: 105, POT_KEEP: 0.82, // a medium hit
    BOTTLE_BREAK: 35, BOTTLE_KEEP: 0.93, // a light hit
    KEG_HIT: 60, KEG_STONE_HIT: 22,
    FUSE_HIT: 2, FUSE_CHAIN: 24, // steps before a lit keg bursts
    BLAST_R: 18, BLAST_TOP: 150, BLAST_STONE: 110,
    HOP_TICKS: 80, // in the air for a third of a second
    HOP_GRID: 12, // a tap takes hold on the next twentieth of a second
    STOMP_EXTRA: 1.5, STOMP_SHOVE: 85, STOMP_KEEP: 0.92,
    STONE_FRICTION: 85, STONE_DRAG: 0.35, STONE_STOP: 6,
    STONE_CRUSH: 14, STONE_KEEP: 0.85,
    E_BODY: 0.6, // top against stone, stone against stone
    STONE_DENSITY: 1 / 12, // stone mass = r * r * this; the top weighs 1
    PUSH_MAX: 1.2, // most two overlapping bodies are moved apart in one step
    HOLE_EDGE: 1, // falls when the middle is this far inside the edge
    TOP_R: 4,
    R: Object.freeze({ pot: 4.5, bottle: 3, keg: 4.5, bumper: 5, post: 2, stone: 6, hole: 6, plate: 5 }),
    RAIL_HW: 1.2, GATE_HW: 1.5, // half thickness
    START: Object.freeze([50, 132]),
  });
  const DT = 1 / C.STEPS;
  const TURN = C.CURVE * DT, TURN_SCALE = 1 / Math.sqrt(1 + TURN * TURN);

  const IDLE = 0, SPINNING = 1, TOPPLED = 2, FELL = 3;
  const BUMPER = 0, POST = 1, POT = 2, BOTTLE = 3, KEG = 4;
  const KIND_NAMES = ["bumper", "post", "pot", "bottle", "keg"];
  const BLOCK = 0, RAIL = 1, GATE = 2;
  const WALL_NAMES = ["block", "rail", "gate"];

  // sin of 0, 1.5, 3 ... 90 degrees, written out so that no machine has to work them out.
  const SIN = [
    0, 0.026176948, 0.052335956, 0.078459096, 0.104528463, 0.130526192, 0.156434465,
    0.182235525, 0.207911691, 0.233445364, 0.258819045, 0.284015345, 0.309016994, 0.333806859,
    0.35836795, 0.382683432, 0.406736643, 0.430511097, 0.4539905, 0.47715876, 0.5,
    0.522498565, 0.544639035, 0.566406237, 0.587785252, 0.608761429, 0.629320391, 0.649448048,
    0.669130606, 0.688354576, 0.707106781, 0.725374371, 0.743144825, 0.760405966, 0.777145961,
    0.79335334, 0.809016994, 0.824126189, 0.838670568, 0.852640164, 0.866025404, 0.878817113,
    0.891006524, 0.902585284, 0.913545458, 0.923879533, 0.933580426, 0.942641491, 0.951056516,
    0.958819735, 0.965925826, 0.97236992, 0.978147601, 0.983254908, 0.987688341, 0.991444861,
    0.994521895, 0.996917334, 0.998629535, 0.999657325, 1,
  ];
  // Direction 0 points up the table (away from the player); the numbers go round clockwise.
  const DIR_X = new Float64Array(C.DIRS), DIR_Y = new Float64Array(C.DIRS);
  for (let i = 0; i < C.DIRS; i++) {
    const q = (i / 60) | 0, k = i % 60, s = SIN[k], c = SIN[60 - k];
    DIR_X[i] = (q === 0 ? s : q === 1 ? c : q === 2 ? -s : -c) + 0; // + 0 turns -0 into 0
    DIR_Y[i] = (q === 0 ? -c : q === 1 ? s : q === 2 ? c : -s) + 0;
  }

  const speedFor = (strength) => C.V_MIN + ((strength - 1) * (C.V_MAX - C.V_MIN)) / (C.NOTCHES - 1);
  function launchVelocity(dir, strength, out = [0, 0]) {
    const v = speedFor(strength);
    out[0] = DIR_X[dir] * v; out[1] = DIR_Y[dir] * v;
    return out;
  }
  // The direction step closest to the way (x, y) points. For snapping a drag.
  function nearestDir(x, y) {
    let best = 0, most = -Infinity;
    for (let i = 0; i < C.DIRS; i++) { const d = x * DIR_X[i] + y * DIR_Y[i]; if (d > most) { most = d; best = i; } }
    return best;
  }

  // ---------------------------------------------------------------- levels

  const GRID = 10, NX = 10, NY = 15; // broad phase: which walls and objects are near each square
  const KEYS = ["id", "name", "world", "spin", "hop", "start", "blocks", "rails", "gates", "plates", "bumpers", "posts", "pots", "bottles", "kegs", "stones", "holes", "need", "solution", "hint", "note"];

  function segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - ax - dx * t, ey = py - ay - dy * t;
    return ex * ex + ey * ey;
  }

  // Turns a level as written in levels.js into the fixed part of the table. Never changes afterwards.
  function compile(def) {
    for (const key in def) if (!KEYS.includes(key)) throw new Error(`level ${def.name || def.id || ""}: unknown key "${key}"`);
    const fail = (what) => { throw new Error(`level ${def.name || def.id || ""}: ${what}`); };
    const num = (v, what) => (typeof v === "number" && v === v && v >= -10 && v <= 160 ? v : fail(`bad number in ${what}`));
    const world = def.world || 1;
    const level = {
      def, world,
      spin: def.spin !== undefined ? !!def.spin : world >= 2,
      hop: def.hop !== undefined ? !!def.hop : world >= 3,
      start: def.start ? [num(def.start[0], "start"), num(def.start[1], "start")] : [C.START[0], C.START[1]],
      topR: C.TOP_R,
      blocks: [], rails: [], gates: [], plates: [], circles: [], holes: [], stones: [], targets: 0,
    };

    const segs = []; // [ax, ay, bx, by, half width, bounce, gate number, kind]
    for (const b of def.blocks || []) {
      let pts;
      if (Array.isArray(b)) { const [x, y, w, h] = b; if (!(w > 0 && h > 0)) fail("a block needs a width and a height"); pts = [x, y, x + w, y, x + w, y + h, x, y + h]; }
      else pts = b.p.slice();
      if (pts.length < 6 || pts.length % 2) fail("a block needs at least three corners");
      pts.forEach((v) => num(v, "blocks"));
      level.blocks.push(pts);
      for (let i = 0; i < pts.length; i += 2) { const j = (i + 2) % pts.length; segs.push([pts[i], pts[i + 1], pts[j], pts[j + 1], 0, C.E_BLOCK, -1, BLOCK]); }
    }
    for (const r of def.rails || []) {
      const [x1, y1, x2, y2] = r.map((v) => num(v, "rails"));
      level.rails.push({ x1, y1, x2, y2, hw: C.RAIL_HW });
      segs.push([x1, y1, x2, y2, C.RAIL_HW, C.E_RAIL, -1, RAIL]);
    }
    for (const p of def.plates || []) level.plates.push({ x: num(p[0], "plates"), y: num(p[1], "plates"), id: String(p[2]), r: p[3] || C.R.plate, opens: [] });
    for (const g of def.gates || []) {
      const [x1, y1, x2, y2] = g.slice(0, 4).map((v) => num(v, "gates")), id = String(g[4]), n = level.gates.length;
      const mine = level.plates.filter((p) => p.id === id);
      if (!mine.length) fail(`no plate "${id}" for a gate`);
      for (const p of mine) p.opens.push(n);
      level.gates.push({ x1, y1, x2, y2, id, hw: C.GATE_HW });
      segs.push([x1, y1, x2, y2, C.GATE_HW, C.E_GATE, n, GATE]);
    }
    const kinds = [["bumpers", BUMPER], ["posts", POST], ["pots", POT], ["bottles", BOTTLE], ["kegs", KEG]];
    for (const [key, kind] of kinds) {
      for (const o of def[key] || []) {
        const r = o[2] || C.R[KIND_NAMES[kind]];
        level.circles.push({ kind: KIND_NAMES[kind], code: kind, x: num(o[0], key), y: num(o[1], key), r });
        if (kind === POT || kind === BOTTLE) level.targets++;
      }
    }
    let reach = C.TOP_R;
    for (const o of def.stones || []) {
      const r = o[2] || C.R.stone;
      if (!(r >= 3 && r <= 10)) fail("a stone's radius is from 3 to 10");
      level.stones.push({ x: num(o[0], "stones"), y: num(o[1], "stones"), r });
      if (r > reach) reach = r;
    }
    for (const o of def.holes || []) level.holes.push({ x: num(o[0], "holes"), y: num(o[1], "holes"), r: o[2] || C.R.hole });

    const S = (level.seg = new Float64Array(segs.length * 8));
    segs.forEach((s, i) => {
      const dx = s[2] - s[0], dy = s[3] - s[1], len2 = dx * dx + dy * dy;
      S.set([s[0], s[1], dx, dy, len2 > 0 ? 1 / len2 : 0, s[4], s[5], s[6]], i * 8);
    });
    level.segKind = Uint8Array.from(segs, (s) => s[7]);
    const O = (level.circle = new Float64Array(level.circles.length * 3));
    level.circles.forEach((o, i) => O.set([o.x, o.y, o.r], i * 3));
    level.kind = Uint8Array.from(level.circles, (o) => o.code);
    level.stoneR = Float64Array.from(level.stones, (s) => s.r);
    level.stoneM = Float64Array.from(level.stones, (s) => s.r * s.r * C.STONE_DENSITY);

    const segAt = new Int32Array(NX * NY + 1), objAt = new Int32Array(NX * NY + 1), segList = [], objList = [];
    const half = GRID * 0.7072; // from the middle of a square to its corner
    for (let cy = 0; cy < NY; cy++) {
      for (let cx = 0; cx < NX; cx++) {
        const c = cy * NX + cx, mx = (cx + 0.5) * GRID, my = (cy + 0.5) * GRID;
        segAt[c] = segList.length; objAt[c] = objList.length;
        segs.forEach((s, i) => { const d = s[4] + reach + 1 + half; if (segDist2(mx, my, s[0], s[1], s[2], s[3]) <= d * d) segList.push(i); });
        level.circles.forEach((o, i) => { const d = o.r + reach + 1 + half; if ((o.x - mx) * (o.x - mx) + (o.y - my) * (o.y - my) <= d * d) objList.push(i); });
      }
    }
    segAt[NX * NY] = segList.length; objAt[NX * NY] = objList.length;
    level.segAt = segAt; level.objAt = objAt;
    level.segList = Int16Array.from(segList); level.objList = Int16Array.from(objList);
    level.scratch = null; // used by preview()
    return level;
  }

  // ---------------------------------------------------------------- state

  // Everything that can change. One object is one level in progress: what is broken and where the
  // stones are stays from shot to shot.
  class State {
    constructor(level, record) {
      this.level = level;
      this.x = level.start[0]; this.y = level.start[1]; // the top
      this.px = this.x; this.py = this.y; // where it was one step ago, for drawing between steps
      this.vx = 0; this.vy = 0;
      this.spin = 0; // -1 left, 0, 1 right
      this.mode = IDLE;
      this.air = 0; // steps left in the air
      this.tick = 0;
      this.hopAt = 0; // step at which the hop begins; 0 for none
      this.hopped = 0;
      this.banks = 0; // bounces off walls, bumpers and posts in this shot
      this.combo = 0; // things broken in this shot
      this.shot = 0; // shots taken
      this.left = level.targets; // pots and bottles still whole
      this.cleared = 0;
      this.done = 1; // 1 when nothing is moving and a shot may be taken
      this.lit = 0; // kegs about to burst
      this.acc = 0; // time not yet simulated, for advance()
      const n = level.circles.length, m = level.stones.length;
      this.alive = new Uint8Array(n).fill(1);
      this.fuse = new Uint8Array(n);
      this.hits = new Uint8Array(n);
      this.gate = new Uint8Array(level.gates.length).fill(1); // 1 = shut
      this.plate = new Uint8Array(level.plates.length); // 1 = pressed
      this.stone = new Float64Array(m * 6); // x, y, vx, vy, previous x, previous y
      this.stoneAlive = new Uint8Array(m).fill(1);
      level.stones.forEach((s, i) => this.stone.set([s.x, s.y, 0, 0, s.x, s.y], i * 6));
      this.events = record ? [] : null;
    }
  }

  // A fresh level. events: false leaves out the event list (the solver does).
  const createState = (level, { events = true } = {}) => new State(level, events);

  // Copies everything but the event list into a state of the same level, without making garbage.
  function copyState(a, b) {
    b.x = a.x; b.y = a.y; b.px = a.px; b.py = a.py; b.vx = a.vx; b.vy = a.vy;
    b.spin = a.spin; b.mode = a.mode; b.air = a.air; b.tick = a.tick; b.hopAt = a.hopAt; b.hopped = a.hopped;
    b.banks = a.banks; b.combo = a.combo; b.shot = a.shot; b.left = a.left; b.cleared = a.cleared;
    b.done = a.done; b.lit = a.lit; b.acc = a.acc;
    for (let i = 0; i < a.alive.length; i++) { b.alive[i] = a.alive[i]; b.fuse[i] = a.fuse[i]; b.hits[i] = a.hits[i]; }
    for (let i = 0; i < a.gate.length; i++) b.gate[i] = a.gate[i];
    for (let i = 0; i < a.plate.length; i++) b.plate[i] = a.plate[i];
    for (let i = 0; i < a.stone.length; i++) b.stone[i] = a.stone[i];
    for (let i = 0; i < a.stoneAlive.length; i++) b.stoneAlive[i] = a.stoneAlive[i];
    return b;
  }
  const cloneState = (a, options) => copyState(a, createState(a.level, options || { events: false }));

  // ---------------------------------------------------------------- what happens

  function hitEvent(st, what, index, speed, x, y) {
    if (st.events && speed > 20) st.events.push({ type: "hit", what, i: index, speed, x, y, t: st.tick });
  }

  function breakThing(st, i, by) {
    st.alive[i] = 0;
    st.combo++;
    st.left--;
    const L = st.level;
    if (st.events) {
      const o = L.circles[i];
      st.events.push({ type: "break", kind: o.kind, i, x: o.x, y: o.y, by, n: st.combo, banks: st.banks, curve: st.spin !== 0, hopped: st.hopped === 1, left: st.left, t: st.tick });
    }
    if (st.left === 0 && !st.cleared) {
      st.cleared = 1;
      if (st.events) st.events.push({ type: "clear", shot: st.shot, stars: C.SHOTS + 1 - st.shot, t: st.tick });
    }
  }

  function light(st, i, fuse) {
    if (st.fuse[i]) return;
    st.fuse[i] = fuse;
    st.lit++;
    if (st.events) { const o = st.level.circles[i]; st.events.push({ type: "fuse", i, x: o.x, y: o.y, t: st.tick }); }
  }

  function capTop(st) {
    const v2 = st.vx * st.vx + st.vy * st.vy;
    if (v2 > C.V_CAP * C.V_CAP) { const k = C.V_CAP / Math.sqrt(v2); st.vx *= k; st.vy *= k; }
  }
  function capStone(st, b) {
    const a = st.stone, v2 = a[b + 2] * a[b + 2] + a[b + 3] * a[b + 3];
    if (v2 > C.V_CAP * C.V_CAP) { const k = C.V_CAP / Math.sqrt(v2); a[b + 2] *= k; a[b + 3] *= k; }
  }

  function burst(st, i) {
    const L = st.level, O = L.circle, x = O[i * 3], y = O[i * 3 + 1];
    st.alive[i] = 0;
    if (st.fuse[i]) { st.fuse[i] = 0; st.lit--; }
    st.combo++;
    if (st.events) st.events.push({ type: "boom", i, x, y, r: C.BLAST_R, n: st.combo, banks: st.banks, t: st.tick });
    for (let j = 0; j < L.kind.length; j++) {
      if (!st.alive[j] || L.kind[j] < POT) continue;
      const dx = O[j * 3] - x, dy = O[j * 3 + 1] - y, reach = C.BLAST_R + O[j * 3 + 2];
      if (dx * dx + dy * dy > reach * reach) continue;
      if (L.kind[j] === KEG) light(st, j, C.FUSE_CHAIN);
      else breakThing(st, j, "blast");
    }
    const a = st.stone;
    for (let s = 0; s < L.stoneR.length; s++) {
      if (!st.stoneAlive[s]) continue;
      const b = s * 6, dx = a[b] - x, dy = a[b + 1] - y, reach = C.BLAST_R + L.stoneR[s], d = Math.sqrt(dx * dx + dy * dy);
      if (d > reach) continue;
      const k = C.BLAST_STONE * (1 - (0.5 * d) / reach), nx = d > 0 ? dx / d : 0, ny = d > 0 ? dy / d : -1;
      a[b + 2] += nx * k; a[b + 3] += ny * k;
      capStone(st, b);
    }
    if (st.mode === SPINNING || st.mode === TOPPLED) {
      const dx = st.x - x, dy = st.y - y, reach = C.BLAST_R + L.topR, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= reach) {
        const k = C.BLAST_TOP * (1 - (0.5 * d) / reach);
        let nx, ny;
        if (d > 0.01) { nx = dx / d; ny = dy / d; } else { // stomped dead centre: thrown on the way it was going
          const v = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
          if (v > 0) { nx = st.vx / v; ny = st.vy / v; } else { nx = 0; ny = 1; }
        }
        st.vx += nx * k; st.vy += ny * k;
        capTop(st);
      }
    }
  }

  // The top meets something fixed, pushing outwards along (nx, ny). grips: it is a wall.
  function bounceTop(st, nx, ny, e, grips) {
    const vn = st.vx * nx + st.vy * ny;
    if (vn >= 0) return 0;
    const into = -vn;
    let tx = st.vx - vn * nx, ty = st.vy - vn * ny;
    if (grips) {
      tx *= 1 - C.SCRAPE; ty *= 1 - C.SCRAPE;
    }
    let ox = tx + e * into * nx, oy = ty + e * into * ny;
    // A spinning top bites the wall and is thrown the way it is turning: the bounce bends, and the
    // top never leaves faster than it arrived.
    if (grips && st.spin !== 0 && st.mode === SPINNING && into > C.GRIP_MIN) {
      const k = C.GRIP * into * st.spin, before = st.vx * st.vx + st.vy * st.vy;
      ox += -ny * k; oy += nx * k;
      const after = ox * ox + oy * oy;
      if (after > before) { const f = Math.sqrt(before / after); ox *= f; oy *= f; }
    }
    st.vx = ox; st.vy = oy;
    if (into > 8) st.banks++;
    capTop(st);
    return into;
  }

  function topAgainstWalls(st) {
    const L = st.level, S = L.seg, list = L.segList, r = L.topR;
    let cx = (st.x / GRID) | 0, cy = (st.y / GRID) | 0;
    cx = cx > NX - 1 ? NX - 1 : cx; cy = cy > NY - 1 ? NY - 1 : cy;
    const c = cy * NX + cx;
    for (let k = L.segAt[c], end = L.segAt[c + 1]; k < end; k++) {
      const i = list[k], b = i * 8, g = S[b + 7];
      if (g >= 0 && !st.gate[g]) continue;
      if (st.air > 0 && L.segKind[i] === RAIL) continue;
      const ax = S[b], ay = S[b + 1], dx = S[b + 2], dy = S[b + 3], min = r + S[b + 5];
      let t = ((st.x - ax) * dx + (st.y - ay) * dy) * S[b + 4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t, qy = ay + dy * t, ex = st.x - qx, ey = st.y - qy, d2 = ex * ex + ey * ey;
      if (d2 >= min * min) continue;
      let nx, ny;
      if (d2 > 1e-12) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; } else { // dead on a rail's middle line
        const len = Math.sqrt(dx * dx + dy * dy);
        nx = -dy / len; ny = dx / len;
        if (nx * st.vx + ny * st.vy > 0) { nx = -nx; ny = -ny; }
      }
      st.x = qx + nx * min; st.y = qy + ny * min;
      const into = bounceTop(st, nx, ny, S[b + 6], true);
      if (into) hitEvent(st, WALL_NAMES[L.segKind[i]], i, into, st.x - nx * r, st.y - ny * r);
    }
  }

  function topAgainstThings(st) {
    const L = st.level, O = L.circle, list = L.objList, r = L.topR;
    let cx = (st.x / GRID) | 0, cy = (st.y / GRID) | 0;
    cx = cx > NX - 1 ? NX - 1 : cx; cy = cy > NY - 1 ? NY - 1 : cy;
    const c = cy * NX + cx;
    for (let k = L.objAt[c], end = L.objAt[c + 1]; k < end; k++) {
      const i = list[k];
      if (!st.alive[i]) continue;
      const kind = L.kind[i];
      if (st.air > 0 && kind >= POT) continue; // over it
      const ox = O[i * 3], oy = O[i * 3 + 1], min = r + O[i * 3 + 2], ex = st.x - ox, ey = st.y - oy, d2 = ex * ex + ey * ey;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
      if (st.vx * nx + st.vy * ny < 0 && (kind === POT || kind === BOTTLE)) {
        const v2 = st.vx * st.vx + st.vy * st.vy, need = kind === POT ? C.POT_BREAK : C.BOTTLE_BREAK;
        if (v2 >= need * need) { // smashes straight through
          const keep = kind === POT ? C.POT_KEEP : C.BOTTLE_KEEP;
          st.vx *= keep; st.vy *= keep;
          breakThing(st, i, "top");
          continue;
        }
      }
      st.x = ox + nx * min; st.y = oy + ny * min;
      if (kind === KEG && st.vx * nx + st.vy * ny < 0 && st.vx * st.vx + st.vy * st.vy >= C.KEG_HIT * C.KEG_HIT) light(st, i, C.FUSE_HIT);
      let e = C.E_KEG;
      if (kind === BUMPER) e = st.hits[i] < C.BUMPER_KICKS ? C.E_BUMPER : C.E_BUMPER_TIRED;
      else if (kind === POST) e = C.E_POST;
      else if (kind === POT) e = C.E_POT;
      else if (kind === BOTTLE) e = C.E_BOTTLE;
      const into = bounceTop(st, nx, ny, e, false);
      if (into) {
        if (kind === BUMPER && into > 8 && st.hits[i] < 255) st.hits[i]++;
        hitEvent(st, KIND_NAMES[kind], i, into, ox + nx * O[i * 3 + 2], oy + ny * O[i * 3 + 2]);
      }
    }
  }

  function topAgainstRim(st) {
    const r = st.level.topR;
    if (st.x < r) { st.x = r; const v = bounceTop(st, 1, 0, C.E_RIM, true); if (v) hitEvent(st, "rim", 3, v, 0, st.y); }
    else if (st.x > C.W - r) { st.x = C.W - r; const v = bounceTop(st, -1, 0, C.E_RIM, true); if (v) hitEvent(st, "rim", 1, v, C.W, st.y); }
    if (st.y < r) { st.y = r; const v = bounceTop(st, 0, 1, C.E_RIM, true); if (v) hitEvent(st, "rim", 0, v, st.x, 0); }
    else if (st.y > C.H - r) { st.y = C.H - r; const v = bounceTop(st, 0, -1, C.E_RIM, true); if (v) hitEvent(st, "rim", 2, v, st.x, C.H); }
  }

  function bounceStone(st, b, nx, ny, e) {
    const a = st.stone, vn = a[b + 2] * nx + a[b + 3] * ny;
    if (vn >= 0) return 0;
    a[b + 2] -= (1 + e) * vn * nx; a[b + 3] -= (1 + e) * vn * ny;
    return -vn;
  }

  // Keeps stone s out of walls and objects, and lets it smash what it runs into.
  function stoneAgainstFixed(st, s) {
    const L = st.level, S = L.seg, O = L.circle, a = st.stone, b = s * 6, r = L.stoneR[s];
    let cx = (a[b] / GRID) | 0, cy = (a[b + 1] / GRID) | 0;
    cx = cx < 0 ? 0 : cx > NX - 1 ? NX - 1 : cx; cy = cy < 0 ? 0 : cy > NY - 1 ? NY - 1 : cy;
    const c = cy * NX + cx;
    for (let k = L.objAt[c], end = L.objAt[c + 1]; k < end; k++) {
      const i = L.objList[k];
      if (!st.alive[i]) continue;
      const kind = L.kind[i], ox = O[i * 3], oy = O[i * 3 + 1], min = r + O[i * 3 + 2], ex = a[b] - ox, ey = a[b + 1] - oy, d2 = ex * ex + ey * ey;
      if (d2 >= min * min || d2 === 0) continue;
      const v2 = a[b + 2] * a[b + 2] + a[b + 3] * a[b + 3];
      if ((kind === POT || kind === BOTTLE) && v2 >= C.STONE_CRUSH * C.STONE_CRUSH) {
        a[b + 2] *= C.STONE_KEEP; a[b + 3] *= C.STONE_KEEP;
        breakThing(st, i, "stone");
        continue;
      }
      const d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
      if (kind === KEG && v2 >= C.KEG_STONE_HIT * C.KEG_STONE_HIT) light(st, i, C.FUSE_HIT);
      // No further in one step than a body may be pushed, so that a stone is never thrown across a wall.
      const push = min - d < 2 * C.PUSH_MAX ? min - d : 2 * C.PUSH_MAX;
      a[b] += nx * push; a[b + 1] += ny * push;
      const into = bounceStone(st, b, nx, ny, kind === BUMPER ? 0.9 : kind === POST ? 0.75 : 0.3);
      if (into) hitEvent(st, KIND_NAMES[kind], i, into, ox + nx * O[i * 3 + 2], oy + ny * O[i * 3 + 2]);
    }
    for (let k = L.segAt[c], end = L.segAt[c + 1]; k < end; k++) {
      const i = L.segList[k], q = i * 8, g = S[q + 7];
      if (g >= 0 && !st.gate[g]) continue;
      const ax = S[q], ay = S[q + 1], dx = S[q + 2], dy = S[q + 3], min = r + S[q + 5];
      let t = ((a[b] - ax) * dx + (a[b + 1] - ay) * dy) * S[q + 4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + dx * t, qy = ay + dy * t, ex = a[b] - qx, ey = a[b + 1] - qy, d2 = ex * ex + ey * ey;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = ex / d, ny = ey / d;
      a[b] = qx + nx * min; a[b + 1] = qy + ny * min;
      const into = bounceStone(st, b, nx, ny, 0.5);
      if (into) hitEvent(st, WALL_NAMES[L.segKind[i]], i, into, qx, qy);
    }
    let into = 0;
    if (a[b] < r) { a[b] = r; into = bounceStone(st, b, 1, 0, 0.5); }
    else if (a[b] > C.W - r) { a[b] = C.W - r; into = bounceStone(st, b, -1, 0, 0.5); }
    if (a[b + 1] < r) { a[b + 1] = r; into = bounceStone(st, b, 0, 1, 0.5); }
    else if (a[b + 1] > C.H - r) { a[b + 1] = C.H - r; into = bounceStone(st, b, 0, -1, 0.5); }
    if (into) hitEvent(st, "rim", -1, into, a[b], a[b + 1]);
  }

  // Top against stone s, and stone against stone.
  function topAgainstStone(st, s) {
    const L = st.level, a = st.stone, b = s * 6, ex = st.x - a[b], ey = st.y - a[b + 1], min = L.topR + L.stoneR[s], d2 = ex * ex + ey * ey;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2), nx = d > 0 ? ex / d : 0, ny = d > 0 ? ey / d : 1, m = L.stoneM[s], share = m / (1 + m);
    const push = min - d < C.PUSH_MAX ? min - d : C.PUSH_MAX;
    st.x += nx * push * share; st.y += ny * push * share;
    a[b] -= nx * push * (1 - share); a[b + 1] -= ny * push * (1 - share);
    const vn = (st.vx - a[b + 2]) * nx + (st.vy - a[b + 3]) * ny;
    if (vn < 0) {
      const j = (-(1 + C.E_BODY) * vn) / (1 + 1 / m);
      st.vx += j * nx; st.vy += j * ny;
      a[b + 2] -= (j * nx) / m; a[b + 3] -= (j * ny) / m;
      capTop(st); capStone(st, b);
      if (-vn > 8) st.banks++;
      hitEvent(st, "stone", s, -vn, a[b] + nx * L.stoneR[s], a[b + 1] + ny * L.stoneR[s]);
    }
    stoneAgainstFixed(st, s);
  }

  function stoneAgainstStone(st, s, t) {
    const L = st.level, a = st.stone, p = s * 6, q = t * 6, ex = a[p] - a[q], ey = a[p + 1] - a[q + 1], min = L.stoneR[s] + L.stoneR[t], d2 = ex * ex + ey * ey;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2), nx = ex / d, ny = ey / d, m = L.stoneM[s], n = L.stoneM[t], share = n / (m + n);
    const push = min - d < C.PUSH_MAX ? min - d : C.PUSH_MAX;
    a[p] += nx * push * share; a[p + 1] += ny * push * share;
    a[q] -= nx * push * (1 - share); a[q + 1] -= ny * push * (1 - share);
    const vn = (a[p + 2] - a[q + 2]) * nx + (a[p + 3] - a[q + 3]) * ny;
    if (vn < 0) {
      const j = (-(1 + C.E_BODY) * vn) / (1 / m + 1 / n);
      a[p + 2] += (j * nx) / m; a[p + 3] += (j * ny) / m;
      a[q + 2] -= (j * nx) / n; a[q + 3] -= (j * ny) / n;
      hitEvent(st, "stone", t, -vn, a[q] + nx * L.stoneR[t], a[q + 1] + ny * L.stoneR[t]);
    }
    stoneAgainstFixed(st, s); stoneAgainstFixed(st, t);
  }

  // The top comes down on whatever is under it.
  function land(st) {
    const L = st.level, O = L.circle, list = L.objList;
    if (st.events) st.events.push({ type: "land", x: st.x, y: st.y, t: st.tick });
    st.vx *= C.STOMP_KEEP; st.vy *= C.STOMP_KEEP;
    const reach = L.topR + C.STOMP_EXTRA;
    for (let i = 0; i < L.kind.length; i++) {
      const kind = L.kind[i];
      if (!st.alive[i] || kind < POT) continue;
      const dx = O[i * 3] - st.x, dy = O[i * 3 + 1] - st.y, min = reach + O[i * 3 + 2];
      if (dx * dx + dy * dy >= min * min) continue;
      if (kind === KEG) burst(st, i);
      else breakThing(st, i, "stomp");
    }
    const a = st.stone;
    for (let s = 0; s < L.stoneR.length; s++) {
      if (!st.stoneAlive[s]) continue;
      const b = s * 6, dx = a[b] - st.x, dy = a[b + 1] - st.y, min = L.topR + L.stoneR[s], d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2), v = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
      const nx = d > 0.01 ? dx / d : v > 0 ? st.vx / v : 0, ny = d > 0.01 ? dy / d : v > 0 ? st.vy / v : -1;
      a[b + 2] += nx * C.STOMP_SHOVE; a[b + 3] += ny * C.STOMP_SHOVE;
      capStone(st, b);
      hitEvent(st, "stone", s, C.STOMP_SHOVE, a[b], a[b + 1]);
    }
  }

  function pressPlate(st, i, by) {
    const p = st.level.plates[i];
    st.plate[i] = 1;
    if (st.events) st.events.push({ type: "plate", i, x: p.x, y: p.y, by, t: st.tick });
    for (let k = 0; k < p.opens.length; k++) {
      const g = p.opens[k];
      if (!st.gate[g]) continue;
      st.gate[g] = 0;
      if (st.events) st.events.push({ type: "gate", i: g, t: st.tick });
    }
  }

  function finish(st) {
    for (let s = 0; s < st.stoneAlive.length; s++) { const b = s * 6; st.stone[b + 2] = 0; st.stone[b + 3] = 0; st.stone[b + 4] = st.stone[b]; st.stone[b + 5] = st.stone[b + 1]; }
    st.vx = 0; st.vy = 0; st.air = 0; st.acc = 0; st.px = st.x; st.py = st.y;
    st.done = 1;
    if (st.events) st.events.push({ type: "end", cleared: st.cleared === 1, shot: st.shot, broken: st.combo, left: st.left, t: st.tick });
  }

  // One step of 1/240 s. Returns true while the shot goes on.
  function step(st) {
    if (st.done) return false;
    const L = st.level;

    if (st.hopAt !== 0 && st.tick === st.hopAt && !st.hopped && st.mode === SPINNING) {
      st.hopped = 1;
      st.air = C.HOP_TICKS;
      if (st.events) st.events.push({ type: "hop", x: st.x, y: st.y, t: st.tick });
    }
    st.tick++;

    if (st.lit > 0) {
      for (let i = 0; i < L.kind.length; i++) if (st.fuse[i] && st.alive[i] && --st.fuse[i] === 0) { st.lit--; burst(st, i); }
    }

    st.px = st.x; st.py = st.y;
    if (st.mode === SPINNING || st.mode === TOPPLED) {
      if (st.air > 0) {
        st.x += st.vx * DT; st.y += st.vy * DT;
        if (--st.air === 0) land(st);
      } else {
        let v = Math.sqrt(st.vx * st.vx + st.vy * st.vy);
        if (st.mode === SPINNING && v < C.TOPPLE_V) {
          st.mode = TOPPLED;
          if (st.events) st.events.push({ type: "topple", x: st.x, y: st.y, t: st.tick });
        }
        if (v > 0) {
          if (st.spin !== 0 && st.mode === SPINNING) {
            const w = TURN * st.spin, vx = (st.vx - w * st.vy) * TURN_SCALE;
            st.vy = (st.vy + w * st.vx) * TURN_SCALE; st.vx = vx;
          }
          const lose = (st.mode === SPINNING ? C.FRICTION + C.DRAG * v : C.TOPPLE_FRICTION) * DT;
          const k = v > lose ? (v - lose) / v : 0;
          st.vx *= k; st.vy *= k;
          st.x += st.vx * DT; st.y += st.vy * DT;
        }
      }
    }

    const n = L.stoneR.length, a = st.stone;
    if (n > 0) {
      for (let s = 0; s < n; s++) {
        const b = s * 6;
        a[b + 4] = a[b]; a[b + 5] = a[b + 1];
        if (!st.stoneAlive[s] || (a[b + 2] === 0 && a[b + 3] === 0)) continue;
        const v = Math.sqrt(a[b + 2] * a[b + 2] + a[b + 3] * a[b + 3]), lose = (C.STONE_FRICTION + C.STONE_DRAG * v) * DT;
        const k = v - lose > C.STONE_STOP ? (v - lose) / v : 0;
        a[b + 2] *= k; a[b + 3] *= k;
        a[b] += a[b + 2] * DT; a[b + 1] += a[b + 3] * DT;
        stoneAgainstFixed(st, s);
      }
      for (let s = 0; s < n; s++) {
        if (!st.stoneAlive[s]) continue;
        for (let t = s + 1; t < n; t++) if (st.stoneAlive[t]) stoneAgainstStone(st, s, t);
        if (st.air === 0 && (st.mode === SPINNING || st.mode === TOPPLED)) topAgainstStone(st, s);
      }
    }

    if (st.mode === SPINNING || st.mode === TOPPLED) {
      topAgainstThings(st);
      topAgainstWalls(st);
      topAgainstRim(st);
    }

    for (let i = 0; i < L.plates.length; i++) {
      if (st.plate[i]) continue;
      const p = L.plates[i], r2 = (p.r + 1) * (p.r + 1);
      if (st.air === 0 && (st.mode === SPINNING || st.mode === TOPPLED) && (st.x - p.x) * (st.x - p.x) + (st.y - p.y) * (st.y - p.y) < r2) { pressPlate(st, i, "top"); continue; }
      for (let s = 0; s < n; s++) {
        const b = s * 6;
        if (st.stoneAlive[s] && (a[b] - p.x) * (a[b] - p.x) + (a[b + 1] - p.y) * (a[b + 1] - p.y) < r2) { pressPlate(st, i, "stone"); break; }
      }
    }

    let moving = 0;
    for (let i = 0; i < L.holes.length; i++) {
      const h = L.holes[i], inner = h.r - C.HOLE_EDGE, r2 = inner * inner;
      if (st.air === 0 && (st.mode === SPINNING || st.mode === TOPPLED) && (st.x - h.x) * (st.x - h.x) + (st.y - h.y) * (st.y - h.y) < r2) {
        st.mode = FELL; st.vx = 0; st.vy = 0;
        if (st.events) st.events.push({ type: "fall", hole: i, x: st.x, y: st.y, t: st.tick });
      }
      for (let s = 0; s < n; s++) {
        const b = s * 6;
        if (st.stoneAlive[s] && (a[b] - h.x) * (a[b] - h.x) + (a[b + 1] - h.y) * (a[b + 1] - h.y) < r2) {
          st.stoneAlive[s] = 0; a[b + 2] = 0; a[b + 3] = 0;
          if (st.events) st.events.push({ type: "stonefall", i: s, hole: i, x: h.x, y: h.y, t: st.tick });
        }
      }
    }
    for (let s = 0; s < n; s++) if (st.stoneAlive[s] && (a[s * 6 + 2] !== 0 || a[s * 6 + 3] !== 0)) moving++;

    const still = st.mode === FELL || (st.mode === TOPPLED && st.vx === 0 && st.vy === 0);
    if (still && moving === 0 && st.lit === 0) finish(st);
    else if (st.tick >= C.MAX_TICKS) {
      while (st.lit > 0) for (let i = 0; i < L.kind.length; i++) if (st.fuse[i]) burst(st, i);
      finish(st);
    }
    return st.done === 0;
  }

  // ---------------------------------------------------------------- shots

  // Starts a shot. Returns false if one is still going, the level is won or the shots are used up.
  // hopAt is only for replaying a known shot; a player's tap goes through hop().
  function launch(st, dir, strength, spin = 0, hopAt = 0) {
    if (!st.done || st.cleared || st.shot >= C.SHOTS) return false;
    const L = st.level;
    if (!(dir >= 0 && dir < C.DIRS && (dir | 0) === dir && strength >= 1 && strength <= C.NOTCHES && (strength | 0) === strength)) throw new Error(`bad aim ${dir}/${strength}`);
    st.shot++;
    st.done = 0;
    st.tick = 0;
    st.mode = SPINNING;
    st.x = L.start[0]; st.y = L.start[1]; st.px = st.x; st.py = st.y;
    const v = speedFor(strength);
    st.vx = DIR_X[dir] * v; st.vy = DIR_Y[dir] * v;
    st.spin = L.spin ? (spin > 0 ? 1 : spin < 0 ? -1 : 0) : 0;
    st.air = 0; st.hopped = 0; st.banks = 0; st.combo = 0; st.acc = 0;
    st.hopAt = L.hop ? hopAt : 0;
    st.hits.fill(0); st.fuse.fill(0); st.lit = 0;
    // A stone left on the chalk circle is nudged aside to make room for the top.
    for (let s = 0; s < L.stoneR.length; s++) {
      const b = s * 6, dx = st.stone[b] - st.x, dy = st.stone[b + 1] - st.y, min = L.topR + L.stoneR[s] + 0.5, d2 = dx * dx + dy * dy;
      if (!st.stoneAlive[s] || d2 >= min * min) continue;
      const d = Math.sqrt(d2), nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : -1;
      st.stone[b] = st.x + nx * min; st.stone[b + 1] = st.y + ny * min;
      stoneAgainstFixed(st, s);
      st.stone[b + 4] = st.stone[b]; st.stone[b + 5] = st.stone[b + 1];
    }
    if (st.events) st.events.push({ type: "launch", x: st.x, y: st.y, dir, strength, spin: st.spin, shot: st.shot, t: 0 });
    return true;
  }

  // The one tap in flight. Returns the step at which the hop begins, or 0 if there is no hop to be had.
  function hop(st) {
    if (st.done || !st.level.hop || st.hopped || st.hopAt !== 0 || st.mode !== SPINNING) return 0;
    const g = C.HOP_GRID;
    st.hopAt = st.tick < g ? g : st.tick + ((g - (st.tick % g)) % g);
    return st.hopAt;
  }

  // Runs a shot to its end (or until the level is won, if asked).
  function run(st, stopWhenCleared = false) {
    while (!st.done && !(stopWhenCleared && st.cleared)) step(st);
    return st;
  }

  // A whole shot from input { dir, str, spin, hop } as stored with a level (hop is a step, 0 for none).
  function shoot(st, input, stopWhenCleared = false) {
    if (!launch(st, input.dir, input.str, input.spin || 0, input.hop || 0)) return false;
    run(st, stopWhenCleared);
    return true;
  }

  // For the screen: simulates the time that has passed. Returns how far we are into the next step (0..1),
  // for drawing between px,py and x,y. A long stall is cut to a quarter of a second.
  function advance(st, seconds) {
    if (st.done) return 0;
    st.acc += seconds < 0.25 ? seconds : 0.25;
    while (st.acc >= DT && !st.done) { st.acc -= DT; step(st); }
    return st.done ? 0 : st.acc / DT;
  }

  // The dotted line: the top's first half second from this state. Fills out with x, y pairs and
  // returns how many points there are. The state is not touched.
  function preview(st, dir, strength, spin, out, ticks = 120, every = 8) {
    const L = st.level, p = L.scratch || (L.scratch = createState(L, { events: false }));
    copyState(st, p);
    p.done = 1; p.cleared = 0; p.shot = 0;
    launch(p, dir, strength, spin, 0);
    let n = 0;
    for (let t = 1; t <= ticks; t++) {
      const on = step(p);
      if (t % every === 0 || !on) { out[n * 2] = p.x; out[n * 2 + 1] = p.y; n++; }
      if (!on || p.mode === FELL) break;
    }
    return n;
  }

  const stars = (st) => (st.cleared ? C.SHOTS + 1 - st.shot : 0);

  return {
    C, DT, IDLE, SPINNING, TOPPLED, FELL, DIR_X, DIR_Y,
    compile, createState, copyState, cloneState,
    speedFor, launchVelocity, nearestDir,
    launch, hop, step, run, shoot, advance, preview, stars,
  };
});
