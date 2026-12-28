// Computer players for balancing: node bots.cjs [fights per case]
const { Fight, facing, SIDE, STEP, rival } = require("./core.js");
const styles = {
  careless: { pick: 0.25, look: 0, block: 0, power: () => 1 }, ordinary: { pick: 0.55, look: 0.5, block: 0.4, power: (r) => (r() < 0.5 ? 1 : 0.5) },
  careful: { pick: 0.85, look: 0.9, block: 0.8, power: () => 0.75 }, brutal: { pick: 0.8, look: 0.9, block: 0.8, power: () => 1 },
};
function play(level, style, seed, max = 60) {
  const f = new Fight({ level, seed }), r = f.random, s = styles[style]; let plan = null, asked = -1, steps = 0;
  while (!f.over && f.launches < max && steps++ < 120 * 600) {
    if (f.phase === "aim") {
      if (!plan) {
        const straight = Math.atan2(f.b.y - f.a.y, f.b.x - f.a.x), power = s.power(r); let best = null;
        for (let k = -14; k <= 14; k++) { const angle = straight + k * 0.09, p = f.predict(f.a, angle, power); if (p.slab === null) continue; const n = f.b.slabs[p.slab].n, w = (r() < s.look ? (n ? -n : 4) + (p.banks ? 2 : 0) : 0) + r(); if (!best || w > best.w) best = { w, angle }; }
        const order = f.a.slabs.map((x, i) => [x.n, i]).sort((x, y) => y[0] - x[0]);
        plan = { angle: best ? best.angle : straight, power, fist: r() < s.pick ? order[0][1] : Math.floor(r() * 6) }; f.hold(plan.angle, power);
      }
      if (facing(f.a, plan.angle) === plan.fist) f.release();
    } else plan = null;
    if (f.phase === "warn" && f.clock > 0.7 && asked !== f.launches) {
      asked = f.launches;
      if (r() < s.block && f.charge) { const p = f.predict(f.b, f.plan.angle, f.plan.power); if (p.slab !== null && f.a.slabs[p.slab].n < f.a.slabs[(p.slab + 5) % 6].n) f.tap(); }
    }
    f.step(); f.take();
  }
  return f;
}
if (require.main === module) {
  const n = +process.argv[2] || 300;
  for (const style in styles) {
    const out = [];
    for (let level = 0; level < 6; level++) { let won = 0, len = 0, time = 0, stuck = 0; for (let i = 0; i < n; i++) { const f = play(level, style, i + 1); if (f.over === "you") won++; if (!f.over) stuck++; len += f.launches; time += f.time; } out.push(`${rival(level).name} ${Math.round(100 * won / n)}% ${(len / n).toFixed(1)} launches ${(time / n).toFixed(0)}s${stuck ? ` STUCK ${stuck}` : ""}`); }
    console.log(style.padEnd(9), out.join(" | "));
  }
}
module.exports = { play, styles };
