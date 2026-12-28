// The rules of the fight, without drawing or sound, so that they can be tested alone.
// Two moons, six slabs of crust each. They launch in turns. The slab in front when you let go is your fist.
(function (root, make) { if (typeof module === "object") module.exports = make(); else root.Core = make(); })(typeof self === "undefined" ? this : self, () => {
  const W = 360, H = 620, R = 55, CORE = 27, TAU = Math.PI * 2, SIDE = TAU / 6, STEP = 1 / 120;
  const DRAG = 1.05, SLOW = 330, FAST = 800, HITS = 3; // speed lost per second, launch speeds, clashes per launch
  const BOUNCE = 0.82, SOFT = 70, HOME = 0.5, WARN = 1.15, PARRY = 0.17;
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const turn = (a) => { a %= TAU; return a > Math.PI ? a - TAU : a <= -Math.PI ? a + TAU : a; };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const YOU = [3, 1, 2, 3, 1, 2];
  // sharp: how well it picks its fist. mean: how often it goes for your weakest side. block: how often it turns a strong slab your way.
  const RIVALS = [
    { name: "Crumb", hearts: 1, ring: [1, 1, 1, 1, 1, 1], sharp: 0, mean: 0, block: 0, full: 0 },
    { name: "Gravel", hearts: 1, ring: [2, 1, 2, 1, 2, 1], sharp: 0.35, mean: 0.15, block: 0, full: 0.2 },
    { name: "Grudge", hearts: 2, ring: [3, 1, 2, 2, 3, 1], sharp: 0.55, mean: 0.4, block: 0.25, full: 0.4 },
    { name: "Hammer", hearts: 2, ring: [5, 1, 2, 4, 1, 2], sharp: 0.75, mean: 0.6, block: 0.4, full: 0.6 },
    { name: "Spite", hearts: 2, ring: [4, 2, 3, 4, 2, 3], sharp: 0.9, mean: 0.85, block: 0.6, full: 0.7 },
  ];
  // After the fifth, every rival is Spite again with one more point somewhere, and never above 7.
  function rival(n) {
    if (n < RIVALS.length) return RIVALS[n];
    const last = RIVALS[RIVALS.length - 1], ring = last.ring.slice(); for (let k = 0; k < n - RIVALS.length + 1; k++) ring[(k * 5) % 6] = Math.min(7, ring[(k * 5) % 6] + 1);
    return { ...last, name: `Spite ${n - RIVALS.length + 2}`, ring, sharp: 0.95, mean: 0.95 };
  }
  const moon = (who, x, y, ring, hearts, rot) => ({ who, x, y, vx: 0, vy: 0, rot, spin: 0, hearts, slabs: ring.map((n) => ({ n, max: n })) });
  // The slab of m that looks in direction a (in the world).
  const facing = (m, a) => ((Math.round((a - m.rot) / SIDE) % 6) + 6) % 6;
  const aim = (m, slab, a) => a - slab * SIDE; // the rotation that brings this slab to direction a

  class Fight {
    constructor({ level = 0, seed = 1, you = YOU } = {}) {
      this.level = level; this.foe = rival(level); this.random = rng(seed * 7919 + level);
      this.a = moon("you", W / 2, H - 100, you, 2, -Math.PI / 2 - 0.3); this.b = moon("foe", W / 2, 112, this.foe.ring, this.foe.hearts, Math.PI / 2);
      this.loose = []; this.events = []; this.time = 0; this.launches = 0; this.over = null; this.charge = 1; this.tricks = {};
      this.next(this.a);
    }
    say(type, more = {}) { this.events.push({ type, ...more }); }
    take() { const e = this.events; this.events = []; return e; }
    other(m) { return m === this.a ? this.b : this.a; }
    trick(name, x, y) { this.tricks[name] = (this.tricks[name] || 0) + 1; this.say("trick", { name, x, y }); }

    next(m) {
      this.turn = m; this.phase = m === this.a ? "aim" : "warn"; this.clock = 0; this.held = null; this.shot = null;
      if (m === this.b) this.plot();
      this.say("turn", { who: m.who });
    }
    // ---- your turn: hold, aim, let go
    hold(angle, power) { if (this.phase !== "aim" || this.over) return; if (!this.held) { this.held = { angle, power, t: 0 }; this.say("hold"); } this.held.angle = angle; this.held.power = clamp(power, 0, 1); }
    drop() { if (this.held) { this.held = null; this.say("drop"); } }
    release() { if (!this.held || this.phase !== "aim") return false; const { angle, power } = this.held; this.held = null; this.launch(this.a, angle, power); return true; }
    get full() { return this.held ? this.held.power > 0.8 : false; }

    // ---- the rival's turn: it shows where it will strike and with what, then it comes
    plot() {
      const m = this.b, t = this.a, f = this.foe, straight = Math.atan2(t.y - m.y, t.x - m.x), alive = (s) => s.n > 0;
      let best = null;
      const mean = this.random() < f.mean;
      for (let k = -4; k <= 4; k++) {
        const angle = straight + k * 0.05, p = this.predict(m, angle, 1); if (!p.slab && p.slab !== 0) continue;
        const n = t.slabs[p.slab].n, worth = (mean ? -n * 2 : 0) + (n === 0 && mean ? 4 : 0) - Math.abs(k) * 0.12 + this.random() * 0.6;
        if (!best || worth > best.worth) best = { angle, worth };
      }
      const order = m.slabs.map((s, i) => [s.n, i]).sort((x, y) => y[0] - x[0]), living = order.filter(([n]) => n > 0);
      const fist = this.random() < f.sharp || !living.length ? order[0][1] : living[Math.floor(this.random() * living.length)][1];
      const angle = (best ? best.angle : straight) + (this.random() - 0.5) * (this.level === 0 ? 0.5 : 0.08);
      this.plan = { angle, power: this.random() < f.full ? 1 : 0.55, fist, from: m.rot };
      if (!m.slabs.some(alive)) this.plan.fist = 0;
    }
    // You tap on its turn. Early: your moon turns by one slab, left or right, as long as you have a charge. In the last moment: a parry.
    tap(way = 1) {
      if (this.over || this.turn !== this.b) return false;
      if (this.phase === "warn" || (this.phase === "fly" && this.shot.hits === 0 && !this.near())) {
        // A tap that comes too early in the flight spoils the parry, so drumming on the screen is no defence.
        if (this.phase === "fly") this.shot.rash = true;
        if (this.charge < 1) { this.say("empty"); return false; }
        this.charge--; this.a.want = (this.a.want ?? this.a.rot) + (way < 0 ? -SIDE : SIDE); this.say("block"); return true;
      }
      if (this.phase === "fly" && this.shot.hits === 0 && !this.shot.braced && !this.shot.rash) { this.shot.braced = true; this.say("brace"); return true; }
      return false;
    }
    near() { const dx = this.a.x - this.b.x, dy = this.a.y - this.b.y, d = Math.hypot(dx, dy) || 1, v = ((this.b.vx - this.a.vx) * dx + (this.b.vy - this.a.vy) * dy) / d; return v > 0 && (d - 2 * R) / v < PARRY; }

    launch(m, angle, power) {
      const fist = facing(m, angle), v = SLOW + (FAST - SLOW) * power, full = power > 0.8;
      this.shot = { fist, full, power, hits: 0, banks: 0, t: 0, wait: 0, crushed: false };
      m.rot = aim(m, fist, angle); m.spin = 0; m.vx = Math.cos(angle) * v; m.vy = Math.sin(angle) * v; m.want = undefined;
      this.phase = "fly"; this.clock = 0; this.launches++;
      this.say("launch", { who: m.who, full, x: m.x, y: m.y, angle });
    }
    // Where a launch goes and which slab it meets first.
    predict(m, angle, power) {
      const t = this.other(m), path = [[m.x, m.y]], v0 = SLOW + (FAST - SLOW) * power; let x = m.x, y = m.y, vx = Math.cos(angle) * v0, vy = Math.sin(angle) * v0, banks = 0;
      const end = (slab) => ({ path: [...path, [x, y]], banks, slab, x, y });
      for (let k = 1; k < 260; k++) {
        const keep = Math.exp(-(k * STEP > 1.5 ? DRAG + (k * STEP - 1.5) * 9 : DRAG) * STEP); vx *= keep; vy *= keep; x += vx * STEP; y += vy * STEP; let wall = false;
        if (x < R || x > W - R) { x = clamp(x, R, W - R); vx *= -BOUNCE; wall = true; } if (y < R || y > H - R) { y = clamp(y, R, H - R); vy *= -BOUNCE; wall = true; }
        if (wall) { path.push([x, y]); if (++banks > 2) break; }
        const dx = t.x - x, dy = t.y - y, d = Math.hypot(dx, dy); if (d < 2 * R) { const v = (vx * dx + vy * dy) / d; if (v > 0) return end(v > SOFT ? facing(t, Math.atan2(-dy, -dx)) : null); }
      }
      return end(null);
    }
    bonus(shot) { return (shot.full ? 2 : 0) + (shot.banks > 0 && shot.hits === 0 ? 2 : 0) + shot.hits; }

    // ---- time
    step() {
      const h = STEP; this.time += h; this.clock += h;
      for (const m of [this.a, this.b]) if (m.want !== undefined) { const d = m.want - m.rot; if (Math.abs(d) < 0.02) { m.rot = m.want; m.want = undefined; } else m.rot += d * (1 - Math.exp(-h * 26)); }
      this.drift(h);
      if (this.over) { this.move(this.a, h, 2); this.move(this.b, h, 2); return; }
      if (this.phase === "aim") {
        if (!this.held) return;
        const p = this.held; p.t += h;
        // One lap takes 2.6 seconds, or 1.5 with a full pull, and it lingers as each slab comes to the front.
        const off = Math.abs(turn((p.angle - this.a.rot) - Math.round((p.angle - this.a.rot) / SIDE) * SIDE)) / (SIDE / 2), was = facing(this.a, p.angle);
        this.a.rot += (TAU / (2.6 - 1.1 * p.power)) * (0.45 + 1.1 * off) * h;
        if (facing(this.a, p.angle) !== was) this.say("tick", { n: this.a.slabs[facing(this.a, p.angle)].n });
      } else if (this.phase === "warn") {
        const p = this.plan, u = clamp(this.clock / (WARN * 0.55), 0, 1), goal = aim(this.b, p.fist, p.angle);
        this.b.rot = p.from + turn(goal - p.from) * (1 - (1 - u) ** 3);
        if (this.clock > WARN) this.launch(this.b, p.angle, p.power);
      } else if (this.phase === "fly") this.fly(h);
      else if (this.phase === "home") {
        // Both drift back to their own end, so that every blow gets its full run-up. They pass each other if they have to.
        const u = clamp(this.clock / HOME, 0, 1), k = u * u * (3 - 2 * u); for (const m of [this.a, this.b]) { const [x, y, hx, hy] = m.back; m.x = x + (hx - x) * k; m.y = y + (hy - y) * k; }
        if (u === 1) this.next(this.other(this.turn));
      }
    }
    move(m, h, drag) {
      const k = Math.exp(-drag * h); m.vx *= k; m.vy *= k; m.x += m.vx * h; m.y += m.vy * h; m.rot += m.spin * h; m.spin *= Math.exp(-3 * h);
      let hit = null; const v = Math.hypot(m.vx, m.vy);
      if (m.x < R) { m.x = R; m.vx = Math.abs(m.vx) * BOUNCE; hit = Math.PI; } else if (m.x > W - R) { m.x = W - R; m.vx = -Math.abs(m.vx) * BOUNCE; hit = 0; }
      if (m.y < R) { m.y = R; m.vy = Math.abs(m.vy) * BOUNCE; hit = -Math.PI / 2; } else if (m.y > H - R) { m.y = H - R; m.vy = -Math.abs(m.vy) * BOUNCE; hit = Math.PI / 2; }
      return hit === null ? null : { side: hit, v };
    }
    fly(h) {
      const s = this.shot, m = this.turn, t = this.other(m); s.t += h; s.wait -= h;
      const late = s.hits ? s.t - s.last - 0.35 : s.t - 1.5, drag = late > 0 ? DRAG + late * (s.hits ? 12 : 9) : DRAG; // it brakes soon after the last blow
      for (const q of [m, t]) {
        const wall = this.move(q, h, q === t && s.hits ? drag * 1.5 : drag); if (!wall || wall.v < 60) continue;
        const x = q.x + Math.cos(wall.side) * R, y = q.y + Math.sin(wall.side) * R;
        this.say("wall", { who: q.who, v: wall.v, x, y, side: wall.side });
        if (q === m && s.hits === 0) { s.banks++; m.rot = aim(m, s.fist, Math.atan2(m.vy, m.vx)); }
        // Knocked into the wall: whatever faces the wall breaks a little more.
        if (q === t && s.hits && !s.crushed && wall.v > 270) { s.crushed = true; const i = facing(t, wall.side); if (m === this.a) this.trick("crush", x, y); this.say("crush", { who: t.who, x, y }); if (t.slabs[i].n) this.crack(t, i, 1, wall.side, "wall"); if (this.over) return; }
      }
      const dx = t.x - m.x, dy = t.y - m.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
      if (d < 2 * R) {
        const push = (2 * R - d) / 2; m.x -= nx * push; m.y -= ny * push; t.x += nx * push; t.y += ny * push; for (const q of [m, t]) { q.x = clamp(q.x, R, W - R); q.y = clamp(q.y, R, H - R); }
        const v = (m.vx - t.vx) * nx + (m.vy - t.vy) * ny;
        if (v > 0) { const side = (m.vx - t.vx) * -ny + (m.vy - t.vy) * nx; this.clash(m, t, nx, ny, v, side); if (this.over) return; }
      }
      if ((s.t > 0.5 && Math.hypot(m.vx, m.vy) < 24 && Math.hypot(t.vx, t.vy) < 24) || s.t > 2.6) { this.phase = "home"; this.clock = 0; for (const q of [m, t]) { q.vx = q.vy = q.spin = 0; q.back = [q.x, q.y, W / 2 + (q.x - W / 2) * 0.55, q === this.a ? H - 100 : 112]; } }
    }
    clash(m, t, nx, ny, v, side) {
      const s = this.shot, counts = s.hits < HITS && s.wait <= 0 && v > SOFT, angle = Math.atan2(ny, nx), x = m.x + nx * R, y = m.y + ny * R;
      if (counts && s.hits === 0) m.rot = aim(m, s.fist, angle);
      const i = facing(m, angle), j = facing(t, angle + Math.PI);
      // Heavy, but it gives way: the one that is hit takes most of the speed.
      const give = Math.max(v, counts ? 200 : 0) * 0.92; m.vx -= nx * give; m.vy -= ny * give; t.vx += nx * give; t.vy += ny * give; m.vx *= 0.8; m.vy *= 0.8; if (counts && s.hits < HITS - 1) { m.vx += nx * 150; m.vy += ny * 150; }
      t.spin += clamp(side / 60, -5, 5); m.spin -= clamp(side / 90, -3, 3);
      if (!counts) return this.say("bump", { x, y, v });
      const parried = t === this.a && s.braced && s.hits === 0 && t.slabs[j].n > 0, bonus = this.bonus(s), mine = m.slabs[i].n, yours = t.slabs[j].n;
      const A = mine ? mine + bonus : 0, B = yours ? yours + (parried ? 3 : 0) : 0; s.hits++; s.wait = 0.1; s.last = s.t;
      if (m === this.a) { if (s.hits === 1 && s.banks) this.trick("bank", x, y); if (s.hits === 2) this.trick("double", x, y); if (s.hits === 3) this.trick("triple", x, y); }
      if (parried && yours) this.trick("parry", x, y);
      this.say("clash", { by: m.who, A, B, x, y, angle, v, hit: s.hits, parried, full: s.full });
      if (!mine && !yours) return;
      if (!yours) { this.crack(m, i, 1, angle, "wear"); return this.heart(t, m, x, y, angle); }
      if (!mine) { this.crack(t, j, 1, angle + Math.PI, "wear"); return this.heart(m, t, x, y, angle + Math.PI); }
      if (A === B) { this.crack(m, i, 1, angle, "tie"); this.crack(t, j, 1, angle + Math.PI, "tie"); return; }
      const [w, wi, wa, l, li, la, by] = A > B ? [m, i, angle, t, j, angle + Math.PI, A - B] : [t, j, angle + Math.PI, m, i, angle, B - A];
      const rest = by - l.slabs[li].n; this.crack(l, li, by, la, "beaten"); this.crack(w, wi, 1, wa, "wear");
      // More force than the slab could take runs on into its neighbours.
      if (rest >= 2) { if (w === this.a) this.trick("shatter", x, y); for (const k of [1, 5]) { const q = (li + k) % 6; if (l.slabs[q].n) this.crack(l, q, rest >= 4 ? 2 : 1, l.rot + q * SIDE, "spill"); } }
    }
    crack(m, i, by, angle, why) {
      const s = m.slabs[i], was = s.n; if (!was) return; s.n = Math.max(0, was - by);
      const x = m.x + Math.cos(angle) * 46, y = m.y + Math.sin(angle) * 46;
      this.say(s.n ? "crack" : "break", { who: m.who, i, by: was - s.n, left: s.n, x, y, angle, why, was });
      if (s.n) return;
      if (m === this.turn && this.phase === "fly") this.shot.hits = HITS; // the fist is gone: this launch is spent
      const v = 120 + this.random() * 90, a = angle + (this.random() - 0.5) * 1.6;
      this.loose.push({ x: m.x + Math.cos(angle) * (R + 6), y: m.y + Math.sin(angle) * (R + 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: angle, spin: (this.random() - 0.5) * 7, from: m.who, t: 0 });
      if (this.loose.length > 7) this.loose.shift();
      if (m === this.a) this.charge = Math.min(2, this.charge + 1);
    }
    heart(m, by, x, y, angle) {
      m.hearts--; if (m === this.a) this.charge = Math.min(2, this.charge + 1);
      this.say("heart", { who: m.who, left: m.hearts, x, y, angle });
      if (m.hearts > 0) return;
      this.over = by.who; this.phase = "over"; this.held = null; this.say("over", { winner: by.who, x: m.x, y: m.y });
    }
    // Loose crust floats about. The first moon that touches it with a gap on that side wears it.
    drift(h) {
      for (const p of this.loose) {
        p.t += h; const k = Math.exp(-1.6 * h); p.vx *= k; p.vy *= k; p.x += p.vx * h; p.y += p.vy * h; p.rot += p.spin * h; p.spin *= Math.exp(-0.6 * h);
        if (p.x < 16) { p.x = 16; p.vx = Math.abs(p.vx); } if (p.x > W - 16) { p.x = W - 16; p.vx = -Math.abs(p.vx); } if (p.y < 16) { p.y = 16; p.vy = Math.abs(p.vy); } if (p.y > H - 16) { p.y = H - 16; p.vy = -Math.abs(p.vy); }
        if (p.t < 0.45 || this.over) continue;
        for (const m of [this.a, this.b]) {
          const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy) || 1; if (d > R + 13) continue;
          const at = Math.atan2(dy, dx), i = facing(m, at), gap = [i, (i + 1) % 6, (i + 5) % 6].find((q) => !m.slabs[q].n && Math.abs(turn(m.rot + q * SIDE - at)) < SIDE * 1.1);
          if (gap !== undefined && this.phase === "fly" && (m === this.turn || this.shot.hits)) { m.slabs[gap] = { n: 2, max: 2, from: p.from }; p.gone = true; this.say("patch", { who: m.who, i: gap, x: p.x, y: p.y, stolen: p.from !== m.who }); if (m === this.a) this.trick(p.from === "foe" ? "steal" : "patch", p.x, p.y); break; }
          p.x = m.x + (dx / d) * (R + 13); p.y = m.y + (dy / d) * (R + 13); const v = Math.hypot(m.vx, m.vy); p.vx += (dx / d) * (20 + v * 0.35); p.vy += (dy / d) * (20 + v * 0.35);
        }
      }
      this.loose = this.loose.filter((p) => !p.gone);
    }
  }
  const TRICKS = [
    ["bank", "Bank shot", "bounce off a wall first"], ["crush", "Wall crush", "knock it into the wall"], ["shatter", "Shatter", "hit much harder than it can take"],
    ["double", "Double hit", "hit twice in one launch"], ["triple", "Triple hit", "hit three times in one launch"], ["parry", "Parry", "tap just before it hits you"],
    ["patch", "Patch", "catch your own broken crust"], ["steal", "Steal", "wear a piece you broke off"],
  ];
  return { Fight, TRICKS, RIVALS, rival, rng, facing, turn, clamp, W, H, R, CORE, SIDE, STEP, WARN };
});
