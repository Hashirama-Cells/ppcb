// The rules of the game, without drawing or sound, so that they can be tested. y goes up.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.Core = make(); })(typeof self !== "undefined" ? self : this, function () {
  const W = 360; // the world is 360 wide; its height depends on the screen
  const EDGE = 26; // how far off the side the firefly may go
  const BULLSEYE = 13; // a flight that would pass this close to the middle of a lantern
  const STEP = 1 / 120;

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const ramp = (i, from, to, a, b) => a + (b - a) * Math.max(0, Math.min(1, (i - from) / (to - from)));

  // How hard lantern number i is.
  const level = (i) => ({
    orbit: ramp(i, 4, 60, 46, 36),
    reach: ramp(i, 3, 60, 66, 48), // the firefly is caught this far from the middle
    turn: ramp(i, 2, 70, 2.5, 3.9), // radians a second
    speed: ramp(i, 2, 60, 430, 540),
    burn: i < 5 ? Infinity : ramp(i, 5, 60, 9, 4.2), // seconds until it goes out
    sway: i < 9 ? 0 : ramp(i, 9, 50, 14, 40),
  });

  class Game {
    constructor(seed = 1) {
      this.random = rng(seed);
      this.time = 0; this.score = 0; this.sparks = 0; this.streak = 0; this.climbed = 0; this.revived = false; this.over = null;
      this.lanterns = []; this.bits = []; this.events = [];
      for (let i = 0; i < 7; i++) this.#hang();
      this.at = 0;
      this.fly = { mode: "orbit", angle: -Math.PI / 2, dir: 1, radius: this.lanterns[0].orbit, left: Infinity, x: 0, y: 0, vx: 0, vy: 0, gone: 0 };
      this.#place();
    }
    lantern(i) { return this.lanterns[i - this.lanterns[0].i]; }
    get here() { return this.lantern(this.at); }

    #hang() {
      const last = this.lanterns[this.lanterns.length - 1];
      const i = last ? last.i + 1 : 0;
      const l = level(i);
      const gap = last ? 150 + this.random() * ramp(i, 1, 30, 20, 60) : 0;
      let x = W / 2;
      if (last) { const side = last.home < 120 ? 1 : last.home > 240 ? -1 : this.random() < 0.5 ? -1 : 1; x = last.home + side * (45 + this.random() * 85); }
      const swings = l.sway > 0 && this.random() < ramp(i, 9, 40, 0.35, 0.75);
      const room = 62 + (swings ? l.sway : 0);
      x = Math.max(room, Math.min(W - room, x));
      const lantern = { i, home: x, x, y: last ? last.y + gap : 0, ...l, sway: swings ? l.sway : 0, pace: 0.9 + this.random() * 0.7, phase: this.random() * 6.28, lit: i === 0 };
      this.lanterns.push(lantern);
      if (last && i > 1 && this.random() < 0.5) this.bits.push({ x: (last.home + x) / 2, y: (last.y + lantern.y) / 2, taken: false });
    }
    #place() {
      const f = this.fly, l = this.here;
      f.x = l.x + Math.cos(f.angle) * f.radius; f.y = l.y + Math.sin(f.angle) * f.radius;
    }
    // Which way it flies if you tap now.
    aim() { const f = this.fly; return { x: -Math.sin(f.angle) * f.dir, y: Math.cos(f.angle) * f.dir }; }

    tap() {
      if (this.over || this.fly.mode !== "orbit") return false;
      const a = this.aim(), f = this.fly;
      Object.assign(f, { mode: "air", vx: a.x * this.here.speed, vy: a.y * this.here.speed, gone: 0 });
      this.events.push({ type: "go" });
      return true;
    }
    step() {
      if (this.over) return;
      const dt = STEP, f = this.fly;
      this.time += dt;
      for (const l of this.lanterns) if (l.sway) l.x = l.home + Math.sin(this.time * l.pace + l.phase) * l.sway;
      if (f.mode === "orbit") {
        const l = this.here;
        f.radius += (l.orbit - f.radius) * Math.min(1, dt * 9);
        f.angle += f.dir * l.turn * dt;
        this.#place();
        f.left -= dt;
        if (f.left <= 0) this.#end("out");
        return;
      }
      f.x += f.vx * dt; f.y += f.vy * dt; f.gone += Math.hypot(f.vx, f.vy) * dt;
      for (const b of this.bits) if (!b.taken && Math.hypot(b.x - f.x, b.y - f.y) < 24) { b.taken = true; this.sparks++; this.events.push({ type: "spark", x: b.x, y: b.y }); }
      for (const l of this.lanterns) if (l.i > this.at && Math.hypot(l.x - f.x, l.y - f.y) < l.reach) return this.#catch(l);
      if (f.x < -EDGE || f.x > W + EDGE) this.#end("side");
      else if (f.gone > 760 || f.y < this.here.y - 230) this.#end("lost");
    }
    #catch(l) {
      const f = this.fly, dx = f.x - l.x, dy = f.y - l.y, v = Math.hypot(f.vx, f.vy);
      const cross = dx * f.vy - dy * f.vx;
      const isBullseye = Math.abs(cross) / v < BULLSEYE;
      const hops = l.i - this.at;
      this.streak = isBullseye ? this.streak + 1 : 0;
      const points = hops + (isBullseye ? Math.min(3, this.streak) : 0) + (hops > 1 ? hops - 1 : 0);
      this.score += points; this.climbed = l.i; this.at = l.i;
      Object.assign(f, { mode: "orbit", dir: cross >= 0 ? 1 : -1, angle: Math.atan2(dy, dx), radius: Math.hypot(dx, dy), left: l.burn });
      l.lit = true;
      this.events.push({ type: "catch", x: l.x, y: l.y, points, isBullseye, streak: this.streak, hops });
      while (this.lanterns[this.lanterns.length - 1].i < this.at + 6) this.#hang();
      while (this.lanterns[0].i < this.at - 2) this.lanterns.shift();
      this.bits = this.bits.filter((b) => !b.taken && b.y > l.y - 300);
    }
    #end(why) { this.over = why; this.streak = 0; this.events.push({ type: "over", why }); }
    // Once in a run: back on the last lantern, with a full light.
    revive() {
      if (!this.over || this.revived) return false;
      const l = this.here;
      Object.assign(this.fly, { mode: "orbit", angle: -Math.PI / 2, dir: 1, radius: l.orbit, left: Number.isFinite(l.burn) ? l.burn + 2 : Infinity });
      this.revived = true; this.over = null; this.#place();
      return true;
    }
    // Would a tap now reach a lantern? Used by the first-time guide and by the tests.
    wouldCatch() {
      const f = this.fly, a = this.aim(), v = this.here.speed;
      for (let t = 0; t < 1.2; t += STEP) {
        const x = f.x + a.x * v * t, y = f.y + a.y * v * t;
        if (x < -EDGE || x > W + EDGE) return false;
        for (const l of this.lanterns) if (l.i > this.at) {
          const lx = l.sway ? l.home + Math.sin((this.time + t) * l.pace + l.phase) * l.sway : l.x;
          if (Math.hypot(lx - x, l.y - y) < l.reach) return true;
        }
      }
      return false;
    }
  }
  return { Game, W, STEP, level, rng };
});
