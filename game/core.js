// The rules of the game, without drawing or sound, so that they can be tested. y goes up.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.Core = make(); })(typeof self !== "undefined" ? self : this, function () {
  const W = 360; // the world is 360 wide; its height depends on the screen
  const EDGE = 26; // how far off the side the firefly may go
  const FAR = 760; // how far it flies before it is lost
  const GRACE = 8; // the firefly is this big: touching the ring counts
  const BULLSEYE = 13; // a flight that would pass this close to the middle of a lantern
  const GOLD = 12; // every 12th lantern is golden: easier, and the sky changes there
  const STEP = 1 / 120;
  const SAFE = 20; // the way up to here is gentle, and a miss can be saved

  function rng(seed) {
    let a = seed >>> 0;
    const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    next.state = (v) => (v === undefined ? a : (a = v >>> 0)); // so that a run can be kept and taken up again
    return next;
  }
  const ramp = (i, from, to, a, b) => a + (b - a) * Math.max(0, Math.min(1, (i - from) / (to - from)));

  // How hard lantern number i is.
  function level(i) {
    const gold = i > 0 && i % GOLD === 0;
    return {
      gold,
      orbit: ramp(i, 4, 60, 46, 36),
      reach: (i < 6 ? ramp(i, 0, 6, 82, 76) : i < SAFE ? ramp(i, 6, SAFE, 76, 68) : ramp(i, SAFE, 60, 68, 48)) + (gold ? 16 : 0), // the firefly is caught this far from the middle
      turn: (i < 6 ? ramp(i, 0, 6, 1.8, 2.05) : i < SAFE ? ramp(i, 6, SAFE, 2.05, 2.3) : ramp(i, SAFE, 70, 2.3, 3.9)) - (gold ? 0.7 : 0), // radians a second
      speed: ramp(i, 2, 60, 430, 540),
      burn: i < 5 ? Infinity : ramp(i, 5, 60, 9, 4.2), // seconds until it goes out
      sway: i < 14 || gold ? 0 : ramp(i, 14, 50, 8, 40),
      grip: ramp(i, 3, 60, 12, 18), // how firmly a landing is pulled into the circle
    };
  }

  // Names with a _ belong to the rules alone; wild.js, the cards, changes some of them.
  class Game {
    // kind: for somebody new. A miss on the first three lanterns brings the firefly back.
    constructor(seed = 1, kind = false) {
      this.random = rng(seed); this.kind = kind;
      this.saves = 0; // misses that are forgiven below lantern SAFE; the screen hands them out
      this.time = 0; this.score = 0; this.sparks = 0; this.streak = 0; this.climbed = 0; this.revived = false; this.over = null;
      this.lanterns = []; this.bits = []; this.events = [];
      for (let i = 0; i < 7; i++) this._hang();
      this.at = 0; this.early = -1; this.quick = -1;
      this.fly = { mode: "orbit", angle: -Math.PI / 2, dir: 1, radius: this.lanterns[0].orbit, pull: 0, spin: level(0).turn, left: Infinity, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, air: 0, doom: null, home: false };
      this._place(true);
    }
    lantern(i) { return this.lanterns[i - this.lanterns[0].i]; }
    get here() { return this.lantern(this.at); }
    startAt(angle) { this.fly.angle = angle; this._place(true); }

    _hang() {
      const last = this.lanterns[this.lanterns.length - 1];
      const i = last ? last.i + 1 : 0;
      const l = level(i);
      const gap = last ? 150 + this.random() * ramp(i, 1, 30, 20, 60) : 0;
      let x = W / 2;
      if (last) { const side = last.home < 120 ? 1 : last.home > 240 ? -1 : this.random() < 0.5 ? -1 : 1; x = last.home + side * (45 + this.random() * 85); }
      const swings = l.sway > 0 && this.random() < ramp(i, 9, 40, 0.35, 0.75);
      const room = 62 + (swings ? l.sway : 0);
      x = Math.max(room, Math.min(W - room, x));
      const lantern = { i, home: x, x, px: x, y: last ? last.y + gap : 0, ...l, sway: swings ? l.sway : 0, pace: 0.9 + this.random() * 0.7, phase: this.random() * 6.28, lit: i === 0, dead: false };
      this.lanterns.push(lantern);
      if (last && i > 1 && this.random() < 0.5) this.bits.push({ x: (last.home + x) / 2, y: (last.y + lantern.y) / 2, taken: false });
    }
    _place(jump) {
      const f = this.fly, l = this.here;
      f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius;
      if (jump) { f.px = f.x; f.py = f.y; }
    }
    _swing(l, time) { return l.sway ? l.home + Math.sin(time * l.pace + l.phase) * l.sway : l.x; }
    // Which way it flies if you tap now.
    aim() { const f = this.fly; return { x: -Math.sin(f.angle) * f.dir, y: Math.cos(f.angle) * f.dir }; }
    // Flies ahead in thought, by the same rules as step(). Says whether it lands, and if not, where it came closest.
    _ahead() {
      const f = this.fly, a = this.aim(), v = this.here.speed, up = this.lanterns.filter((l) => l.i > this.at);
      let near = Infinity, when = 0, which = null;
      for (let k = 1; ; k++) {
        const t = k * STEP, x = f.x + a.x * v * t, y = f.y + a.y * v * t;
        for (const l of up) {
          const d = Math.hypot(this._swing(l, this.time + t) - x, l.y - y) - l.reach - GRACE;
          if (d < 0) return { lands: true };
          if (d < near) { near = d; when = t; which = l.i; }
        }
        const why = x < -EDGE || x > W + EDGE ? "side" : v * t > FAR || y < this.here.y - 230 ? "lost" : null;
        if (why) return { lands: false, near, when, which, why };
      }
    }
    // Would a tap now reach a lantern?
    wouldCatch() { return this._ahead().lands; }

    tap() {
      const f = this.fly;
      if (this.over) return false;
      if (f.mode === "air") { this.early = this.time; return false; } // see _catch
      if (f.home) return false;
      const a = this.aim(), plan = this._ahead();
      Object.assign(f, { mode: "air", vx: a.x * this.here.speed, vy: a.y * this.here.speed, air: 0, doom: null });
      // A flight that cannot land is not dragged out.
      if (!plan.lands) f.doom = { ...plan, end: Math.min(1, Math.max(0.45, plan.when + 0.2)), told: false };
      this.quick = -1;
      this.events.push({ type: "go" });
      return true;
    }
    step() {
      if (this.over) return;
      const dt = STEP, f = this.fly;
      this.time += dt; f.px = f.x; f.py = f.y;
      for (const l of this.lanterns) { l.px = l.x; l.x = this._swing(l, this.time); }
      if (f.mode === "orbit") {
        const l = this.here;
        f.pull += ((l.orbit - f.radius) * l.grip * l.grip - 2 * l.grip * f.pull) * dt; f.radius += f.pull * dt;
        f.spin += (f.dir * l.turn - f.spin) * Math.min(1, dt * l.grip); f.angle += f.spin * dt;
        this._place();
        if (f.home && f.radius < l.orbit + 6) f.home = false;
        f.left -= dt;
        if (f.left <= 0) { l.lit = false; l.dead = true; this._end("out"); } else if (this.time < this.quick && this.wouldCatch()) this.tap();
        return;
      }
      f.x += f.vx * dt; f.y += f.vy * dt; f.air += dt;
      for (const b of this.bits) if (!b.taken && Math.hypot(b.x - f.x, b.y - f.y) < 24) { b.taken = true; this.sparks++; this.events.push({ type: "spark", x: b.x, y: b.y }); }
      for (const l of this.lanterns) if (l.i > this.at && Math.hypot(l.x - f.x, l.y - f.y) < l.reach + GRACE) return this._catch(l);
      const d = f.doom, side = f.x < -EDGE || f.x > W + EDGE;
      if (d && !d.told && f.air >= d.when) { d.told = true; if (d.near <= 20) this.events.push({ type: "near", i: d.which }); }
      if (this.kind && this.at < 3 && d && (side || f.air >= d.end)) return this._back();
      if (side) this._end("side");
      else if (d && f.air >= d.end) this._end(d.why);
      else if (f.air * this.here.speed > FAR || f.y < this.here.y - 230) this._end("lost");
    }
    _back() {
      const f = this.fly, l = this.here;
      Object.assign(f, { mode: "orbit", angle: Math.atan2(f.y - l.y, f.x - l.x), radius: Math.hypot(f.x - l.x, f.y - l.y), pull: 0, spin: f.dir * l.turn, home: true, doom: null });
      this.streak = 0; this.events.push({ type: "back" });
    }
    _catch(l) {
      const f = this.fly, dx = f.x - l.x, dy = f.y - l.y, v = Math.hypot(f.vx, f.vy), r = Math.hypot(dx, dy), from = this.at;
      const cross = dx * f.vy - dy * f.vx;
      const isBullseye = Math.abs(cross) / v < BULLSEYE;
      const hops = l.i - from;
      this.streak = isBullseye ? this.streak + 1 : 0;
      const points = hops + (isBullseye ? Math.min(3, this.streak) : 0) + (hops > 1 ? hops - 1 : 0);
      this.score += points; this.climbed = l.i; this.at = l.i;
      const e = { type: "catch", i: l.i, from, x: l.x, y: l.y, fx: f.x, fy: f.y, vx: f.vx, vy: f.vy, points, isBullseye, streak: this.streak, hops, gold: false };
      for (const g of this.lanterns) if (g.gold && g.i > from && g.i <= l.i) { this.sparks += 3; e.gold = true; }
      // It lands with the speed it had and is drawn into the circle.
      Object.assign(f, { mode: "orbit", dir: cross >= 0 ? 1 : -1, angle: Math.atan2(dy, dx), radius: r, pull: (dx * f.vx + dy * f.vy) / r, spin: cross / (r * r), left: l.burn, doom: null });
      l.lit = true;
      this.quick = this.time - this.early < 0.1 ? this.time + 0.06 : -1; // a tap just before landing still counts
      this.events.push(e);
      while (this.lanterns[this.lanterns.length - 1].i < this.at + 6) this._hang();
      while (this.lanterns[0].i < this.at - 2) this.lanterns.shift();
      this.bits = this.bits.filter((b) => !b.taken && b.y > l.y - 300);
    }
    _end(why) {
      if (this.saves > 0 && this.climbed < SAFE) {
        this.saves--;
        if (why === "out") { const l = this.here; l.lit = true; l.dead = false; this.fly.left = l.burn + 2; this.streak = 0; this.events.push({ type: "back" }); } else { this._back(); this.fly.left = Math.max(this.fly.left, this.here.burn); } // or the light dies on the way home and takes a second one
        this.events[this.events.length - 1].saves = this.saves;
        return;
      }
      this.over = why; this.streak = 0; this.events.push({ type: "over", why, near: this.fly.doom ? this.fly.doom.near : Infinity }); }
    // Once in a run: back on the last lantern, with a full light.
    revive() {
      if (!this.over || this.revived) return false;
      const l = this.here;
      Object.assign(this.fly, { mode: "orbit", angle: -Math.PI / 2, dir: 1, radius: l.orbit, pull: 0, spin: l.turn, left: l.burn + 2, doom: null, home: false });
      l.lit = true; l.dead = false; this.early = this.quick = -1;
      this.revived = true; this.over = null; this._place(true);
      return true;
    }
  }
  return { Game, W, EDGE, FAR, GRACE, STEP, GOLD, SAFE, level, rng };
});
