#!/usr/bin/env node
// Tries every input a player can make for one shot, with the game's own physics, on all cores.
//
//   node tools/solve.cjs                      coarse pass over every level (for designing)
//   node tools/solve.cjs --level 7 --full     every input of one level (the final check)
//   node tools/solve.cjs --full --json        all levels as JSON
//   other options: --levels <file>  --workers <n>  --no-three
//
// --level takes a number (from 1), an id or a name. In --full mode the exit code is 1 if a level
// breaks a rule for shipping.
"use strict";
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs");
const P = require("../physics.js");

const G = P.C.HOP_GRID;
const SLOTS = Math.floor(P.C.MAX_TICKS / G) + 1; // tap slot 0 is "no tap", slot k is step k * HOP_GRID
const range = (from, to, by) => { const a = []; for (let i = from; i <= to; i += by) a.push(i); return a; };
const MODES = {
  full: { dirStep: 1, strs: range(1, P.C.NOTCHES, 1), tapStride: 1 },
  coarse: { dirStep: 3, strs: range(2, P.C.NOTCHES, 2), tapStride: 3 },
  probe: { dirStep: 4, strs: range(2, P.C.NOTCHES, 2), tapStride: 6 }, // for the three-shot question
};

const tapOf = (input) => (input.hop || 0) / G;
const inputOf = (dir, str, spin, slot) => ({ dir, str, spin, hop: slot * G });

// ------------------------------------------------------------------ one aim, all its taps

// Runs one aim from `from`. The path up to the tap is the same for every tap moment, so it is run
// once and copied at each slot. found(state, slot) is called for the untapped shot and every tapped one.
function trySet(level, from, s, h, dir, str, spin, tapStride, found) {
  P.copyState(from, s);
  if (!P.launch(s, dir, str, spin)) throw new Error("no shot to take from this state");
  const taps = level.hop;
  while (!s.done && !s.cleared) {
    const t = s.tick;
    if (taps && t >= G && t % G === 0 && (t / G - 1) % tapStride === 0 && s.mode === P.SPINNING) {
      P.copyState(s, h);
      h.hopAt = t;
      P.run(h, true);
      found(h, t / G);
    }
    P.step(s);
  }
  found(s, 0);
}

// What a finished shot leaves on the table, coarsely: shots with the same mark are taken as the same.
function mark(st) {
  let m = "";
  for (let i = 0; i < st.alive.length; i++) m += st.alive[i];
  for (let i = 0; i < st.gate.length; i++) m += st.gate[i];
  for (let s = 0; s < st.stoneAlive.length; s++) m += st.stoneAlive[s] ? `,${Math.round(st.stone[s * 6] / 3)}.${Math.round(st.stone[s * 6 + 1] / 3)}` : ",x";
  return m;
}

function stateAfter(level, prefix) {
  const st = P.createState(level, { events: false });
  for (const input of prefix) if (!P.shoot(st, input)) throw new Error("the shots before this one cannot be replayed");
  return st;
}

// ------------------------------------------------------------------ worker

function work() {
  const levels = new Map();
  parentPort.on("message", (job) => {
    let entry = levels.get(job.key);
    if (!entry) {
      const level = P.compile(job.def);
      entry = { level, s: P.createState(level, { events: false }), h: P.createState(level, { events: false }), prefix: null, from: null };
      levels.set(job.key, entry);
    }
    const { level, s, h } = entry, prefix = JSON.stringify(job.prefix);
    if (entry.prefix !== prefix) { entry.prefix = prefix; entry.from = stateAfter(level, job.prefix); }
    const from = entry.from;
    const out = { inputs: 0, progress: 0, mostBroken: 0, direct: 0, solves: [], baseClear: [], outcomes: [] };
    const seen = new Map();
    for (const str of job.strs) {
      trySet(level, from, s, h, job.dir, str, job.spin, job.tapStride, (end, slot) => {
        out.inputs++;
        const broken = from.left - end.left;
        if (broken > 0) out.progress++;
        if (broken > out.mostBroken) out.mostBroken = broken;
        if (end.cleared) {
          out.solves.push(str, slot);
          if (end.banks === 0) out.direct++;
          if (slot === 0) out.baseClear.push(str, end.tick);
        } else if (job.collect) {
          const m = mark(end), o = seen.get(m);
          if (o) o.count++;
          else seen.set(m, { mark: m, count: 1, left: end.left, input: inputOf(job.dir, str, job.spin, slot) });
        }
      });
    }
    if (job.collect) out.outcomes = [...seen.values()];
    parentPort.postMessage(out);
  });
}

// ------------------------------------------------------------------ the pool

function createPool(size = os.availableParallelism ? os.availableParallelism() : os.cpus().length) {
  const workers = Array.from({ length: size }, () => new Worker(__filename, { workerData: { spinwreckSolver: true } }));
  return {
    size,
    // Results come back in the order of the jobs, whatever the order the workers finish in.
    run(jobs) {
      return new Promise((resolve, reject) => {
        const results = new Array(jobs.length);
        let next = 0, done = 0;
        if (!jobs.length) { resolve(results); return; }
        const give = (w) => {
          if (next >= jobs.length) return;
          const i = next++;
          const onError = (e) => reject(e);
          w.once("error", onError);
          w.once("message", (out) => {
            w.off("error", onError);
            results[i] = out;
            if (++done === jobs.length) resolve(results);
            else give(w);
          });
          w.postMessage(jobs[i]);
        };
        workers.forEach(give);
      });
    },
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}

let keys = 0;

// Every aim of the lattice from the state after `prefix`.
async function sweep(pool, def, key, prefix, lattice, spins, collect) {
  const jobs = [];
  for (let dir = 0; dir < P.C.DIRS; dir += lattice.dirStep) for (const spin of spins) jobs.push({ key, def, prefix, dir, spin, strs: lattice.strs, tapStride: lattice.tapStride, collect });
  const results = await pool.run(jobs);
  const total = { inputs: 0, progress: 0, mostBroken: 0, direct: 0, solves: [], baseClear: [], outcomes: new Map() };
  results.forEach((r, j) => {
    const { dir, spin } = jobs[j];
    total.inputs += r.inputs; total.progress += r.progress; total.direct += r.direct;
    if (r.mostBroken > total.mostBroken) total.mostBroken = r.mostBroken;
    for (let i = 0; i < r.solves.length; i += 2) total.solves.push([dir, r.solves[i], spin, r.solves[i + 1]]);
    for (let i = 0; i < r.baseClear.length; i += 2) total.baseClear.push([dir, r.baseClear[i], spin, r.baseClear[i + 1]]);
    for (const o of r.outcomes) {
      const had = total.outcomes.get(o.mark);
      if (had) had.count += o.count;
      else total.outcomes.set(o.mark, o);
    }
  });
  return total;
}

// ------------------------------------------------------------------ tolerance

const aimKey = (dir, str, spin) => (dir * P.C.NOTCHES + str - 1) * 3 + spin + 1;

// The inputs one step away: direction, strength and (for a tapped shot) tap moment.
function neighbours([dir, str, spin, slot]) {
  const list = [[(dir + 1) % P.C.DIRS, str, spin, slot], [(dir + P.C.DIRS - 1) % P.C.DIRS, str, spin, slot]];
  if (str < P.C.NOTCHES) list.push([dir, str + 1, spin, slot]);
  if (str > 1) list.push([dir, str - 1, spin, slot]);
  if (slot > 0) {
    list.push([dir, str, spin, slot + 1]);
    if (slot > 1) list.push([dir, str, spin, slot - 1]);
  }
  return list;
}
// The wider block round an input, to choose between two with as many neighbours.
function block([dir, str, spin, slot]) {
  const list = [];
  for (let d = -2; d <= 2; d++) for (let v = -1; v <= 1; v++) for (let t = slot ? -1 : 0; t <= (slot ? 1 : 0); t++) {
    if (str + v < 1 || str + v > P.C.NOTCHES || (slot && slot + t < 1)) continue;
    list.push([(dir + d + P.C.DIRS) % P.C.DIRS, str + v, spin, slot + t]);
  }
  return list;
}

const count = (list, solves) => { let n = 0; for (const x of list) if (solves(x)) n++; return n; };
// More forgiving first; then easier to do and to watch (no tap, an early tap, straight); then a fixed order.
function better(a, b) {
  return a.neighbours - b.neighbours || a.around - b.around || (a.x[3] === 0) - (b.x[3] === 0) || b.x[3] - a.x[3] || (a.x[2] === 0) - (b.x[2] === 0) || b.x[0] - a.x[0] || b.x[1] - a.x[1];
}
// How much of the block solves, as a share, so that shots with and without a tap compare fairly.
const around = (x, solves) => { const b = block(x); return count(b, solves) / b.length; };
const rate = (x, solves) => ({ x, neighbours: count(neighbours(x), solves), around: around(x, solves) });

// Full mode: everything is known, so look it up.
// A shot aimed up the table: what a player's thumb would try, and what looks natural when shown.
const upTable = (dir) => dir < P.C.DIRS / 4 || dir > (P.C.DIRS * 3) / 4;
// The most forgiving solution; of those aimed up the table, if one has at least "least" neighbours.
function bestOfAll(total, least) {
  const tapped = new Uint8Array(P.C.DIRS * P.C.NOTCHES * 3 * SLOTS), clearAt = new Int32Array(P.C.DIRS * P.C.NOTCHES * 3);
  for (const [d, v, sp, slot] of total.solves) tapped[aimKey(d, v, sp) * SLOTS + slot] = 1;
  for (const [d, v, sp, tick] of total.baseClear) clearAt[aimKey(d, v, sp)] = tick;
  const solves = ([d, v, sp, slot]) => {
    const a = aimKey(d, v, sp);
    // A tap after the last target is already broken changes nothing.
    return slot < SLOTS && (tapped[a * SLOTS + slot] === 1 || (slot > 0 && clearAt[a] > 0 && slot * G >= clearAt[a]));
  };
  let best = null, up = null;
  for (const x of total.solves) {
    const n = count(neighbours(x), solves), isUp = n >= least && upTable(x[0]);
    if (best && n < best.neighbours && (!isUp || (up && n < up.neighbours))) continue;
    const c = { x, neighbours: n, around: around(x, solves) };
    if (!best || better(c, best) > 0) best = c;
    if (isUp && (!up || better(c, up) > 0)) up = c;
  }
  return up || best;
}

// Coarse mode: simulate round a spread of the solutions found, and climb towards the most forgiving.
function bestNear(def, total, spins) {
  if (!total.solves.length) return null;
  const level = P.compile(def), start = P.createState(level, { events: false }), s = P.createState(level, { events: false }), memo = new Map();
  const solves = ([d, v, sp, slot]) => {
    const key = (aimKey(d, v, sp) * SLOTS) + slot;
    let r = memo.get(key);
    if (r === undefined) {
      P.copyState(start, s);
      P.shoot(s, inputOf(d, v, sp, slot), true);
      memo.set(key, (r = s.cleared === 1));
    }
    return r;
  };
  const stride = Math.max(1, Math.floor(total.solves.length / 400));
  const first = [];
  for (let i = 0; i < total.solves.length; i += stride) first.push(rate(total.solves[i], solves));
  first.sort((a, b) => better(b, a));
  let best = first[0];
  for (let at of first.slice(0, 12)) {
    for (let moves = 0; moves < 8; moves++) {
      let up = null;
      for (const x of neighbours(at.x)) {
        if (!solves(x)) continue;
        const c = rate(x, solves);
        if (better(c, up || at) > 0) up = c;
      }
      if (!up) break;
      at = up;
    }
    if (better(at, best) > 0) best = at;
  }
  return best;
}

// ------------------------------------------------------------------ three shots

// Is the level much easier with three shots than with one? Sampled, not exhaustive: the coarse
// outcomes of the first shot are grouped by what they leave, the most promising are shot from
// again, and the same once more.
async function threeShots(pool, def, key, spins) {
  const targets = P.compile(def).targets;
  const first = await sweep(pool, def, key, [], MODES.probe, spins, true);
  const one = first.solves.length / first.inputs;
  const out = { oneShotShare: one, progressShare: first.progress / first.inputs, secondShotShare: 0, thirdShotShare: 0, setup: null, minShots: first.solves.length ? 1 : 0, muchEasier: false };
  const promising = (total, n) => {
    const list = [...total.outcomes.values()].filter((o) => o.left < targets);
    const few = [...list].sort((a, b) => a.left - b.left || b.count - a.count).slice(0, n);
    const often = [...list].sort((a, b) => b.count * (targets - b.left) - a.count * (targets - a.left) || a.left - b.left);
    for (const o of often) { if (few.length >= n * 2) break; if (!few.includes(o)) few.push(o); }
    return few;
  };
  const setups = promising(first, 3);
  const seconds = [];
  for (const o of setups) {
    const second = await sweep(pool, def, key, [o.input], MODES.probe, spins, true);
    const share = second.solves.length / second.inputs;
    seconds.push({ o, second });
    if (share > out.secondShotShare) { out.secondShotShare = share; out.setup = { first: o.input, targetsLeft: o.left, reachedByShare: o.count / first.inputs }; }
  }
  if (out.secondShotShare > 0 && !out.minShots) out.minShots = 2;
  // The third shot matters only where two are not enough or nearly so.
  if (out.secondShotShare < 0.01) {
    const pairs = [];
    for (const { o, second } of seconds) for (const p of promising(second, 1)) if (p.left < o.left) pairs.push({ prefix: [o.input, p.input], left: p.left, count: p.count });
    pairs.sort((a, b) => a.left - b.left || b.count - a.count);
    for (const p of pairs.slice(0, 4)) {
      const third = await sweep(pool, def, key, p.prefix, MODES.probe, spins, false);
      const share = third.solves.length / third.inputs;
      if (share > out.thirdShotShare) { out.thirdShotShare = share; if (!out.secondShotShare) out.setup = { shots: p.prefix, targetsLeft: p.left }; }
    }
    if (out.thirdShotShare > 0 && !out.minShots) out.minShots = 3;
  }
  const later = Math.max(out.secondShotShare, out.thirdShotShare);
  out.muchEasier = later >= 4 * Math.max(one, 1 / first.inputs);
  return out;
}

// ------------------------------------------------------------------ one level

async function solveLevel(def, { mode = "coarse", pool, three = true, number = 1 } = {}) {
  const own = !pool;
  if (own) pool = createPool();
  const began = process.hrtime.bigint();
  try {
    const level = P.compile(def), key = `L${++keys}`, lattice = MODES[mode];
    const spins = level.spin ? [-1, 0, 1] : [0];
    const total = await sweep(pool, def, key, [], lattice, spins, false);
    const least = level.world === 1 ? 3 : 2;
    const best = mode === "full" ? bestOfAll(total, least) : bestNear(def, total, spins);
    const solvingAims = new Set(total.solves.map(([d, v, sp]) => aimKey(d, v, sp))).size;
    const bySpin = { left: 0, straight: 0, right: 0 };
    let noHop = 0;
    for (const [, , sp, slot] of total.solves) { bySpin[sp < 0 ? "left" : sp > 0 ? "right" : "straight"]++; if (!slot) noHop++; }
    const report = {
      level: number, id: def.id, name: def.name, world: level.world, mode, targets: level.targets,
      inputs: total.inputs, solves: total.solves.length, share: total.inputs ? total.solves.length / total.inputs : 0,
      aims: (P.C.DIRS / lattice.dirStep) * lattice.strs.length * spins.length, solvingAims,
      mostBroken: total.mostBroken, directSolves: total.direct,
      solvesWithoutHop: noHop, solvesBySpin: bySpin,
      best: best ? { ...inputOf(...best.x), neighbours: best.neighbours, of: neighbours(best.x).length } : null,
    };
    if (three) report.three = await threeShots(pool, def, key, spins);

    const need = def.need !== undefined ? def.need : level.world === 2 ? "spin" : level.world === 3 ? "hop" : null;
    const fails = [], warns = [];
    if (!best) fails.push(mode === "full" ? "no single shot clears it" : "no shot in the coarse pass clears it (--full tries them all)");
    else if (best.neighbours < least) fails.push(`pixel hunt: the best solution has ${best.neighbours} solving neighbours, needs ${least}`);
    if (need === "spin" && bySpin.straight > 0) fails.push(`spin is not needed: ${bySpin.straight} straight shots clear it`);
    if (need === "hop" && noHop > 0) fails.push(`the hop is not needed: ${noHop} shots without a tap clear it`);
    if (number <= 3 && level.world === 1 && report.share < 0.04) warns.push("one of the first three levels, but not very forgiving");
    if (def.solution) {
      const st = P.createState(level, { events: false });
      P.shoot(st, def.solution, true);
      if (!st.cleared) fails.push("the stored solution does not clear it");
    }
    report.fails = fails; report.warns = warns;
    report.ok = mode === "full" ? fails.length === 0 : null; // a coarse pass cannot prove anything
    report.seconds = Number(process.hrtime.bigint() - began) / 1e9;
    return report;
  } finally {
    if (own) await pool.close();
  }
}

// ------------------------------------------------------------------ command line

function loadLevels(file) {
  const mod = require(path.resolve(file));
  const list = Array.isArray(mod) ? mod : mod.LEVELS || mod.levels;
  if (!Array.isArray(list)) throw new Error(`${file} does not export a list of levels (module.exports)`);
  return list;
}
function defaultLevels() {
  const real = path.join(__dirname, "..", "levels.js");
  return fs.existsSync(real) ? real : path.join(__dirname, "trial-levels.js");
}

const pct = (x) => (x * 100).toFixed(x < 0.001 ? 4 : x < 0.1 ? 2 : 1) + "%";
const SIDE = { "-1": "left", 0: "straight", 1: "right" };
function print(r) {
  const lines = [`${r.level}. ${r.name || r.id || ""} (world ${r.world}, ${r.targets} targets, ${r.mode}, ${r.seconds.toFixed(1)} s)`];
  lines.push(`   single shots that clear: ${r.solves} of ${r.inputs} (${pct(r.share)}), ${r.solvingAims} of ${r.aims} aims; most broken by one shot: ${r.mostBroken}/${r.targets}`);
  if (r.best) lines.push(`   to store (most forgiving, up the table if it can be): dir ${r.best.dir}, strength ${r.best.str}, spin ${SIDE[r.best.spin]}, ${r.best.hop ? `tap at ${(r.best.hop / P.C.STEPS).toFixed(2)} s` : "no tap"}; ${r.best.neighbours} of ${r.best.of} neighbours solve   solution: ${JSON.stringify({ dir: r.best.dir, str: r.best.str, spin: r.best.spin, hop: r.best.hop })}`);
  lines.push(`   without a tap: ${r.solvesWithoutHop}; left/straight/right: ${r.solvesBySpin.left}/${r.solvesBySpin.straight}/${r.solvesBySpin.right}; with no bounce: ${r.directSolves}`);
  if (r.three) {
    const t = r.three;
    lines.push(`   three shots (sampled): first shot clears ${pct(t.oneShotShare)}, makes progress ${pct(t.progressShare)}; best second ${pct(t.secondShotShare)}${t.thirdShotShare ? `, best third ${pct(t.thirdShotShare)}` : ""}; fewest shots found ${t.minShots || "none"}; ${t.muchEasier ? "much easier than in one" : "not much easier than in one"}`);
  }
  for (const f of r.fails) lines.push(`   FAIL ${f}`);
  for (const w of r.warns) lines.push(`   note ${w}`);
  return lines.join("\n");
}

async function main(argv) {
  const opt = { mode: "coarse", json: false, three: true, level: null, levels: null, workers: undefined };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], value = () => { if (i + 1 >= argv.length) throw new Error(`${a} needs a value`); return argv[++i]; };
    if (a === "--full") opt.mode = "full";
    else if (a === "--coarse") opt.mode = "coarse";
    else if (a === "--json") opt.json = true;
    else if (a === "--no-three") opt.three = false;
    else if (a === "--level") opt.level = value();
    else if (a === "--levels") opt.levels = value();
    else if (a === "--workers") opt.workers = Number(value());
    else throw new Error(`unknown option ${a}`);
  }
  const all = loadLevels(opt.levels || defaultLevels());
  let picked = all.map((def, i) => ({ def, number: i + 1 }));
  if (opt.level !== null) {
    picked = picked.filter(({ def, number }) => String(number) === opt.level || String(def.id) === opt.level || def.name === opt.level);
    if (!picked.length) throw new Error(`no level "${opt.level}"`);
  }
  const pool = createPool(opt.workers);
  const reports = [];
  try {
    for (const { def, number } of picked) {
      const r = await solveLevel(def, { mode: opt.mode, pool, three: opt.three, number });
      reports.push(r);
      if (!opt.json) console.log(print(r));
    }
  } finally {
    await pool.close();
  }
  if (opt.json) console.log(JSON.stringify(reports, null, 2));
  else {
    const bad = reports.filter((r) => r.fails.length);
    console.log(`\n${reports.length} level(s), ${bad.length ? `${bad.length} with a broken rule: ${bad.map((r) => r.level).join(", ")}` : "no broken rules"}${opt.mode === "coarse" ? " (coarse pass: run --full before shipping)" : ""}`);
  }
  if (opt.mode === "full" && reports.some((r) => !r.ok)) process.exitCode = 1;
}

if (!isMainThread && workerData && workerData.spinwreckSolver) work();
else {
  module.exports = { solveLevel, createPool, loadLevels, neighbours, trySet, MODES };
  if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exitCode = 2; });
}
