// Things customers really type, and what the no-AI assistant must do with each one. The rows
// are in test/corpus/*.json and follow docs/assistant-rules.md; the vocabulary is in
// test/helpers/phrases.js. The same table runs against the roofing template and every roofing
// business file. "node test/helpers/phrase-report.js" shows the failures by area.
import test from "node:test";
import assert from "node:assert/strict";
import { applies, loadCorpus, roofingConfigs, runRow } from "./helpers/phrases.js";

const { files, rows, problems } = loadCorpus();

test("reported phrases: every row is well formed", (t) => {
  if (!files.length) t.diagnostic("no files in test/corpus yet");
  assert.equal(problems.length, 0, `${problems.length} bad:\n${problems.join("\n")}`);
});

for (const business of roofingConfigs()) {
  test(`reported phrases: ${business.id}`, async () => {
    const mine = rows.filter((row) => applies(row, business));
    const failures = [];
    for (const row of mine) {
      const line = await runRow(business, row);
      if (line) failures.push(line);
    }
    assert.equal(failures.length, 0, `${failures.length} of ${mine.length} rows failed:\n${failures.join("\n")}`);
  });
}
