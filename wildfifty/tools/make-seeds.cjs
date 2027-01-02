// Finds the working try of every board ahead of time, so that phones need not search: node tools/make-seeds.cjs
// Writes seeds.js. Run it again after any change to rules.js or animals.js; the tests notice if you forget.
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads"), fs = require("fs"), path = require("path");
const Rules = require("../rules.js");
const BOARDS = 300, DAYS = 1100;
if (isMainThread) {
  const jobs = [], parts = 4, out = { boards: [], days: [] };
  for (let k = 0; k < parts; k++) jobs.push(new Promise((done, fail) => new Worker(__filename, { workerData: { k, parts } }).on("message", done).on("error", fail)));
  Promise.all(jobs).then((lists) => {
    for (const l of lists) for (const [kind, n, go] of l) out[kind][n] = go;
    const text = (list) => list.map((g) => (g < 36 ? g.toString(36) : "-")).join("");
    fs.writeFileSync(path.join(__dirname, "../seeds.js"), `// Made by tools/make-seeds.cjs: which try makes a good board, one character each ("-": search for it).\nconst Seeds = {\n  boards: "${text(out.boards.slice(1))}",\n  days: "${text(out.days)}",\n  of(kind, at) { const c = this[kind][at]; return c && c !== "-" ? parseInt(c, 36) : 0; },\n};\nif (typeof module !== "undefined") module.exports = Seeds;\n`);
    const all = out.boards.slice(1).concat(out.days);
    console.log(all.length, "boards; tries needed: mean", (all.reduce((a, b) => a + b, 0) / all.length + 1).toFixed(1), "most", Math.max(...all) + 1);
  });
} else {
  const { k, parts } = workerData, out = [];
  for (let n = 1; n <= BOARDS; n++) if (n % parts === k) out.push(["boards", n, Rules.numbered(n).go]);
  for (let d = 0; d < DAYS; d++) if (d % parts === k) out.push(["days", d, Rules.daily(d).go]);
  parentPort.postMessage(out);
}
