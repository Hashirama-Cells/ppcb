import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { slugify, loadBusinesses, defaultBusinessId, validateBusiness, TEMPLATES_DIR } from "../src/config.js";
import { createClientConfig, buildClientConfig, listNiches } from "../src/clients.js";
import { availableSlots } from "../src/scheduling.js";

const roofingTemplate = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, "roofing.json"), "utf8"));

test("slugify", () => {
  assert.equal(slugify("Summit Plumbing & Heating"), "summit-plumbing-and-heating");
  assert.equal(slugify("  José's Roofing, LLC "), "joses-roofing-llc");
  assert.equal(slugify("!!!"), "");
});

test("niche templates exist and every template produces bookable slots", () => {
  assert.deepEqual(listNiches(), ["cleaning", "hvac", "plumbing", "roofing"]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  for (const niche of listNiches()) {
    const { config } = createClientConfig({ name: `Test ${niche}`, niche, phone: "(555) 010-3300", city: "Boulder", timezone: "America/Denver" }, { businessesDir: dir });
    assert.ok(config.services.length > 0);
    assert.ok(availableSlots(config, new Set(), new Date("2026-11-09T16:30:00Z")).length > 0, niche);
    assert.doesNotMatch(JSON.stringify(config), /\{\w+\}/, `unfilled placeholder in ${niche}`);
  }
});

test("createClientConfig fills the template and refuses to overwrite", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  const opts = { name: "Peak Roofing", niche: "roofing", phone: "(555) 010-3300", city: "Boulder", timezone: "America/Denver" };
  const { id, file, config } = createClientConfig(opts, { businessesDir: dir });
  assert.equal(id, "peak-roofing");
  assert.equal(config.name, "Peak Roofing");
  assert.deepEqual(config.serviceArea, ["Boulder"]);
  assert.match(config.emergencyNote, /\(555\) 010-3300/);
  assert.equal(config.demo, true);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).timezone, "America/Denver");
  assert.throws(() => createClientConfig(opts, { businessesDir: dir }), /already exists/);
  assert.doesNotThrow(() => createClientConfig({ ...opts, force: true }, { businessesDir: dir }));

  const loaded = loadBusinesses({ dir });
  assert.equal(loaded.get("peak-roofing").name, "Peak Roofing");
  assert.equal(defaultBusinessId(loaded, "nope"), "peak-roofing");
});

test("a bad business file is skipped and reported, and the others still load", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  const { config } = createClientConfig({ name: "Good Co", niche: "roofing", phone: "(555) 010-3300", city: "Boulder" }, { businessesDir: dir });
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  write("a-typo.json", '{"name": "A",}');
  write("b-no-phone.json", { ...config, phone: "" });
  write("c-null.json", "null");
  write("Bad Name.json", config);
  const loaded = loadBusinesses({ dir });
  assert.deepEqual([...loaded.keys()], ["good-co"]);
  const reported = Object.fromEntries(loaded.skipped.map((s) => [s.file, s.problems.join(" ")]));
  assert.deepEqual(Object.keys(reported).sort(), ["Bad Name.json", "a-typo.json", "b-no-phone.json", "c-null.json"]);
  assert.match(reported["a-typo.json"], /not valid JSON/);
  assert.match(reported["b-no-phone.json"], /"phone"/);
  assert.match(reported["Bad Name.json"], /file name/);

  fs.rmSync(path.join(dir, "good-co.json"));
  assert.throws(() => loadBusinesses({ dir }), /No usable business file.*[\s\S]*b-no-phone\.json: "phone"/);
});

test("validateBusiness names each problem in plain words", () => {
  const good = buildClientConfig(roofingTemplate, { name: "X Co", phone: "(555) 010-3300", city: "Boulder" });
  assert.deepEqual(validateBusiness(good), []);
  const week = (day) => ({ mon: day, tue: null });
  for (const [change, expected] of [
    [{ name: " " }, /"name" is missing/],
    [{ phone: "010-3300" }, /area code/],
    [{ timezone: "Mars/Base" }, /"timezone"/],
    [{ niche: "dentist" }, /"niche" must be one of/],
    [{ demo: "true" }, /"demo" must be true or false/],
    [{ services: [] }, /"services"/],
    [{ services: [{ name: "Repair" }] }, /"services"/],
    [{ serviceArea: "Boulder" }, /"serviceArea"/],
    [{ hours: undefined }, /"hours" is missing/],
    [{ hours: week(null) }, /no open day/],
    [{ hours: week(["8:00", "17:00"]) }, /hours for mon must look like/],
    [{ hours: week(["17:00", "08:00"]) }, /close before they open/],
    [{ hours: week(["08:00", "09:00"]) }, /shorter than one visit/],
    [{ hours: { monday: null } }, /a day called "monday"/],
    [{ answers: { waranty: "x" } }, /unknown topic "waranty"/],
    [{ answers: { warranty: true } }, /answer for "warranty"/],
    [{ emergencyNote: undefined }, /"emergencyNote"/],
    [{ emergencyNote: "Call {phone}." }, /blank \{phone\} was never filled in/],
  ]) {
    const problems = validateBusiness({ ...good, ...change });
    assert.equal(problems.length, 1, `${JSON.stringify(change)}: ${problems}`);
    assert.match(problems[0], expected);
  }
  for (const odd of [null, [], "x", 3]) assert.equal(validateBusiness(odd).length, 1);
});

test("createClientConfig validates input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  const ok = { name: "X Co", niche: "hvac", phone: "1", city: "Y" };
  assert.throws(() => createClientConfig({ ...ok, niche: "dentist" }, { businessesDir: dir }), /niche must be one of/);
  assert.throws(() => createClientConfig({ ...ok, timezone: "Mars/Base" }, { businessesDir: dir }), /not valid/);
  assert.throws(() => createClientConfig({ ...ok, name: "" }, { businessesDir: dir }), /--name/);
  assert.throws(() => createClientConfig(ok, { businessesDir: dir }), /Nothing was written.*"phone"/);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.throws(() => createClientConfig({ ...ok, phone: "" }, { businessesDir: dir }), /--phone/);
});

test("a file from before niches still runs, with a line saying what to add", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  const { config } = createClientConfig({ name: "Good Co", niche: "roofing", phone: "(555) 010-3300", city: "Boulder" }, { businessesDir: dir });
  const { niche, ...old } = config;
  const write = (id, value) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(value));
  write("old-roofer", old);
  write("old-other", { ...old, name: "Handy Co", services: [{ name: "Odd jobs", price: "ask" }] });
  const loaded = loadBusinesses({ dir });
  assert.deepEqual(loaded.skipped, []);
  assert.deepEqual([loaded.get("old-roofer").niche, loaded.get("old-other").niche], ["roofing", "plumbing"]);
  assert.deepEqual(loaded.warnings.map((w) => w.file), ["old-other.json", "old-roofer.json"]);
  assert.match(loaded.warnings[1].problem, /Add "niche": "roofing"/);
});

test("a missing niche is guessed from whole words", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
  const { config } = createClientConfig({ name: "Good Co", niche: "roofing", phone: "(555) 010-3300", city: "Boulder" }, { businessesDir: dir });
  const guess = (name, service) => {
    const { niche, ...old } = config;
    fs.writeFileSync(path.join(dir, "guess.json"), JSON.stringify({ ...old, name, services: [{ name: service, price: "$1" }] }));
    return loadBusinesses({ dir }).get("guess").niche;
  };
  assert.deepEqual([
    guess("Proof Cleaning", "House cleaning"), guess("Waterproofing Pros", "Basement sealing"), guess("Carolina Rooftop AC", "AC repair"),
    guess("Peak Heating & Air", "Drain line flush"), guess("Smith & Sons", "Roof repair"), guess("Smith Roofers", "Repair"),
  ], ["cleaning", "plumbing", "hvac", "hvac", "roofing", "roofing"]);
});
