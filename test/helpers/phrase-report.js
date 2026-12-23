#!/usr/bin/env node
// Shows which rows of test/corpus fail, by area. Always exits 0.
//   node test/helpers/phrase-report.js [--area a,b] [--from R1-x] [--business id] [--all] [--limit N] [--passing]
import { parseArgs } from "node:util";

async function main() {
  const { values: opts } = parseArgs({
    options: {
      area: { type: "string" },
      from: { type: "string" }, // rows whose "from" starts with this
      business: { type: "string", default: "sample-roofing" },
      all: { type: "boolean", default: false }, // every roofing business
      limit: { type: "string", default: "Infinity" }, // failing lines to print per business
      passing: { type: "boolean", default: false }, // also list the rows that pass
    },
  });
  // Loaded here so a mistake in src/ is reported instead of ending with an error code.
  const { applies, loadCorpus, roofingConfigs, runRow } = await import("./phrases.js");
  const configs = roofingConfigs().filter((b) => opts.all || b.id === opts.business);
  if (!configs.length) return console.log(`No roofing business "${opts.business}".`);

  const { files, rows, problems } = loadCorpus();
  console.log(`${files.length} files, ${rows.length} rows${problems.length ? `, ${problems.length} bad:\n  ${problems.join("\n  ")}` : ""}`);
  const areas = opts.area?.split(",").map((a) => a.trim());
  const wanted = rows.filter((r) => (!areas || areas.includes(r.area)) && (!opts.from || r.from.startsWith(opts.from)));

  let ran = 0;
  let failed = 0;
  for (const business of configs) {
    const counts = {};
    const lines = [];
    const passing = [];
    for (const row of wanted.filter((r) => applies(r, business))) {
      const line = await runRow(business, row);
      const count = (counts[row.area] ||= { rows: 0, failing: 0 });
      count.rows++;
      if (line) { count.failing++; lines.push(line); } else passing.push(`[${row.from}] [${row.ctx}] ${row.say.join(" / ")}`);
    }
    const total = Object.values(counts).reduce((n, c) => n + c.rows, 0);
    ran += total;
    failed += lines.length;
    console.log(`\n${business.id}: ${lines.length} of ${total} failing`);
    for (const [area, c] of Object.entries(counts)) console.log(`  ${area.padEnd(13)} ${String(c.failing).padStart(4)} of ${c.rows}`);
    for (const line of lines.slice(0, Number(opts.limit))) console.log(line);
    if (opts.passing) for (const line of passing) console.log(`pass ${line}`);
  }
  if (configs.length > 1) console.log(`\nAll: ${failed} of ${ran} failing`);
}

main().catch((err) => console.log(`Could not run: ${err.message}`));
