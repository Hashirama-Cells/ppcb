// Every business file and template that ships must load, and hold a conversation without garbage text.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { urgency } from "../src/reading.js";
import path from "node:path";
import { Store } from "../src/store.js";
import { ScriptedAgent, buildSystemPrompt } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { buildClientConfig, listNiches } from "../src/clients.js";
import { ANSWER_TOPICS, BUSINESSES_DIR, NICHES, TEMPLATES_DIR, loadBusiness, validateBusiness } from "../src/config.js";
import { GARBAGE, mondayMorning } from "./helpers/phrases.js";

const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const fromFiles = fs.readdirSync(BUSINESSES_DIR).filter((f) => f.endsWith(".json")).map((f) => loadBusiness(path.join(BUSINESSES_DIR, f)));
const fromTemplates = listNiches().map((niche) => ({
  ...buildClientConfig(read(path.join(TEMPLATES_DIR, `${niche}.json`)), { name: "Peak Co.", phone: "(555) 010-3300", city: "Boulder", timezone: "America/Denver" }),
  id: `${niche}-template`,
}));

test("there is one template per niche", () => {
  assert.deepEqual(listNiches(), [...NICHES].sort());
});

for (const business of [...fromFiles, ...fromTemplates]) {
  test(`${business.id}: the file is complete`, () => {
    assert.deepEqual(validateBusiness(business), []);
    assert.deepEqual(Object.keys(business.answers), ANSWER_TOPICS);
    assert.ok(business.emergencyNote.includes(business.phone), "the emergency note must give the phone number");
    if (business.niche === "roofing") assert.equal(business.emergencyNote, `If water is coming in right now, call ${business.phone}.`);
    const prompt = buildSystemPrompt(business);
    assert.doesNotMatch(prompt, GARBAGE);
    for (const answer of Object.values(business.answers).filter(Boolean)) assert.ok(prompt.includes(answer), answer);
  });

  test(`${business.id}: a customer can ask, book and give an address`, async () => {
    const now = mondayMorning(business);
    const service = new LeadService({ store: new Store(null).forBusiness(business.id), business, agent: new ScriptedAgent(), now: () => now, smsEnabled: false });
    // No name, service or message: the emptiest form there is.
    const { lead, reply } = await service.intake({ phone: "5550100123" });
    const replies = [reply];
    for (const text of ["what are your hours?", "do you have a warranty?", "1", "123 Main St", "thanks"]) replies.push((await service.message(lead.id, text)).reply);
    for (const r of replies) {
      assert.ok(r, "every message gets a reply");
      assert.doesNotMatch(r, GARBAGE);
    }
    const visits = service.store.listBookings();
    assert.equal(visits.length, 1);
    assert.equal(visits[0].address, "123 Main St");
  });
}

test("the fictional sample roofer has the answers and services the demo needs", () => {
  const b = fromFiles.find((f) => f.id === "sample-roofing");
  assert.equal(b.demo, true);
  assert.equal(b.phone, "(555) 010-4400");
  assert.equal(Object.values(b.answers).filter(Boolean).length, 6);
  for (const name of ["Roof repair", "Leak repair", "Roof replacement"]) assert.ok(b.services.some((s) => s.name === name), name);
});

test("a leaking appliance is a plumber's emergency and not a roofer's", () => {
  for (const said of ["water heater is leaking all over", "my dishwasher is leaking everywhere"]) {
    assert.equal(urgency(said, "plumbing"), "sure", said);
    assert.equal(urgency(said, "roofing"), null, said);
  }
});
