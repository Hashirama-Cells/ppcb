// Real customer conversations with the no-AI assistant.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { Store } from "../src/store.js";
import { ScriptedAgent } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { loadBusiness, ROOT } from "../src/config.js";
import { parseWhen } from "../src/timing.js";
import * as reading from "../src/reading.js";

const { normalize, isClearStop, urgency, findAddress, readPick } = reading;
const READERS = Object.entries(reading).filter(([name, f]) => typeof f === "function" && /^(is|wants|asks|cancels|mentions)/.test(name)).map(([, f]) => f);

const load = (id) => loadBusiness(path.join(ROOT, "config", "businesses", `${id}.json`));
const roofer = load("blue-ribbon-roofing");
const plumber = load("summit-plumbing");
const now = () => new Date("2026-11-09T14:30:00Z"); // Monday 9:30 AM Eastern

async function chat(business, form = {}) {
  const events = [];
  const service = new LeadService({ store: new Store(null).forBusiness(business.id), business, agent: new ScriptedAgent(), now, smsEnabled: false, notify: async (e) => events.push(e) });
  const { lead, reply } = await service.intake({ name: "Pat Jones", phone: "9105550123", service: "Roof repair", ...form });
  const say = async (text) => (await service.message(lead.id, text)).reply;
  return { service, lead, first: reply, say, events };
}

test("answers price, area, hours and FAQ questions from the business file", async () => {
  const c = await chat(roofer);
  assert.match(await c.say("How much does a roof inspection cost?"), /^Pricing: Drone roof inspection: ask for details\. We have openings/);
  assert.match(await c.say("Do you come out to St. Pauls?"), /^We serve Fayetteville, Hope Mills, Gray's Creek, Raeford and Cumberland County\./);
  assert.match(await c.say("Do you offer financing?"), /^Financing is available for qualifying residential projects\. We have/);
  const p = await chat(plumber);
  assert.match(await p.say("what are your hours?"), /Our hours are Mon–Fri 8 AM–5 PM, Sat 9 AM–1 PM\./);
});

test("an unknown question goes to the owner instead of being ignored", async () => {
  const c = await chat(roofer);
  assert.match(await c.say("are you licensed and insured?"), /Good question\. I'll have someone from Blue Ribbon/);
  assert.equal(c.lead.status, "needs_human");
  assert.match(c.lead.statusReason, /licensed and insured/);
});

test("picks times said in plain words", async () => {
  for (const [text, slot] of [
    ["the first one works", "2026-11-09 12:00"],
    ["the second one", "2026-11-09 14:00"],
    ["3", "2026-11-10 08:00"],
  ]) {
    const c = await chat(roofer);
    assert.match(await c.say(text), /You're booked/, text);
    assert.equal(c.service.store.listBookings()[0].slot, slot, text);
  }
  // A day and time in the customer's own words is asked back once.
  for (const [text, slot] of [
    ["Can you do Tuesday at 10?", "2026-11-10 10:00"],
    ["what about 2pm tuesday", "2026-11-10 14:00"],
    ["tomorrow at 12:00", "2026-11-10 12:00"],
  ]) {
    const c = await chat(roofer);
    assert.match(await c.say(text), /^Book Tue, Nov 10, \d+:00 [AP]M\? Reply YES to confirm\.$/, text);
    assert.equal(c.service.store.listBookings().length, 0, text);
    assert.match(await c.say("yes"), /You're booked/, text);
    assert.equal(c.service.store.listBookings()[0].slot, slot, text);
  }
});

test("offers matching times for a day or part of day, and the nearest when a time is taken", async () => {
  const c = await chat(roofer);
  assert.match(await c.say("tomorrow morning?"), /1\) Tue, Nov 10, 8:00 AM {2}2\) Tue, Nov 10, 10:00 AM\. Reply 1 or 2/);
  assert.match(await c.say("yes"), /Which time works best\? Reply 1 or 2/);
  assert.match(await c.say("2"), /You're booked for Tue, Nov 10, 10:00 AM/);
  const d = await chat(roofer);
  assert.match(await d.say("9am friday works"), /That exact time isn't open.*Fri, Nov 13, 8:00 AM.*Fri, Nov 13, 10:00 AM/);
  const e = await chat(roofer);
  assert.match(await e.say("none of those work"), /other times.*1\) Tue, Nov 10, 10:00 AM/);
});

test("a time in the form narrows the first offer", async () => {
  const c = await chat(roofer, { message: "I'm free Thursday afternoon" });
  assert.match(c.first, /1\) Thu, Nov 12, 12:00 PM {2}2\) Thu, Nov 12, 2:00 PM\. Reply 1 or 2/);
});

test("collects the address after booking and tells the owner", async () => {
  const c = await chat(roofer);
  assert.match(await c.say("2"), /What's the street address for the visit\?/);
  assert.match(await c.say("thanks!"), /What's the street address/);
  assert.equal(await c.say("123 Main St, St. Pauls"), "Got it, thanks! See you Mon, Nov 9, 2:00 PM.");
  const booking = c.service.store.listBookings()[0];
  assert.equal(booking.address, "123 Main St, St. Pauls");
  assert.ok(c.events.some((e) => e.type === "booking.updated"));
  assert.equal(await c.say("see you then"), "Great, see you Mon, Nov 9, 2:00 PM!");
});

test("uses the address from the form, or from a text before booking", async () => {
  const a = await chat(roofer, { address: "55 Oak Ln, Hope Mills" });
  assert.match(await a.say("1"), /We'll come to 55 Oak Ln, Hope Mills/);
  assert.equal(a.service.store.listBookings()[0].address, "55 Oak Ln, Hope Mills");
  const b = await chat(roofer);
  await b.say("9am friday works");
  assert.match(await b.say("it's 77 Elm Rd Raeford"), /^Thanks, got your address! We have openings: 1\) Fri, Nov 13/);
  assert.match(await b.say("1"), /We'll come to 77 Elm Rd Raeford\./);
});

test("handles a person request, cancelling, not interested and wrong number", async () => {
  const a = await chat(roofer);
  assert.match(await a.say("Can I just talk to someone?"), /I've asked someone from Blue Ribbon .* to call you at 9105550123/);
  assert.equal(a.lead.status, "needs_human");
  const b = await chat(roofer);
  await b.say("1");
  assert.match(await b.say("actually I need to cancel"), /someone will call you to sort it out/);
  assert.match(b.lead.statusReason, /cancel the visit: "actually I need to cancel"/);
  const c = await chat(roofer);
  assert.match(await c.say("not interested anymore, thanks"), /thanks for letting us know/);
  assert.equal(c.lead.status, "not_a_fit");
  const d = await chat(roofer);
  assert.match(await d.say("wrong number"), /^Sorry about that\. If you didn't contact Blue Ribbon .*, reply STOP/);
  assert.equal(d.lead.status, "contacted");
});

test("emergencies in the form go straight to the owner", async () => {
  const c = await chat(roofer, { message: "A tree fell on my roof last night" });
  assert.match(c.first, /That sounds urgent, Pat\. If water is coming in right now, call \(910\) 483-7663/);
  assert.equal(c.lead.status, "needs_human");
});

test("helpers", () => {
  const b = roofer;
  const n = now();
  assert.deepEqual(parseWhen("tuesday at 10", b, n), { dates: ["2026-11-10"], minutes: 600, part: null });
  assert.equal(parseWhen("2 pm", b, n).minutes, 14 * 60);
  assert.equal(parseWhen("at 3", b, n).minutes, 15 * 60);
  assert.equal(parseWhen("12am", b, n).minutes, 0);
  assert.equal(parseWhen("I need 2 estimates", b, n), null);
});

test("cleans up the way people text", () => {
  for (const [typed, clean] of [
    ["Yall comin thru tmrw?", "you coming through tomorrow?"],
    ["I’d like 2 👍🏽", "i would like 2 yes"],
    ["it AIN'T leakin, dont worry :)", "it is not leaking, do not worry"],
    ["Sí, mañana", "si, manana"],
    ["water threw the cieling", "water through the ceiling"],
    ["he threw it out", "he threw it out"],
    [null, ""],
  ]) assert.equal(normalize(typed), clean);
});

test("finds the customer's address and leaves the rest of the message", () => {
  assert.deepEqual(findAddress("I'm at 410 Pine St."), { address: "410 Pine St", rest: "" });
  assert.deepEqual(findAddress("it's 77 Elm Rd Raeford"), { address: "77 Elm Rd Raeford", rest: "" });
  assert.deepEqual(findAddress("123 Main St, St. Pauls NC 28384. gate code is 11"), { address: "123 Main St, St. Pauls NC 28384", rest: "gate code is 11" });
  assert.equal(findAddress("2pm"), null);
  assert.equal(findAddress("519 Cliffdale"), null);
  assert.equal(findAddress("519 Cliffdale", { asked: true }).address, "519 Cliffdale");
});

test("a late ok books nothing, and an address can come with the yes", async () => {
  const c = await chat(roofer);
  await c.say("tuesday at 10");
  assert.equal(c.lead.pendingSlot, "2026-11-10 10:00");
  await c.say("who is this");
  assert.equal(c.lead.pendingSlot, null);
  await c.say("ok");
  assert.equal(c.service.store.listBookings().length, 0);
  await c.say("tuesday at 10");
  assert.match(await c.say("yes, 12 Oak St Raeford"), /got your address! Book Tue, Nov 10, 10:00 AM\?/);
  assert.match(await c.say("yes"), /We'll come to 12 Oak St Raeford/);
});

test("what a customer adds to a choice of time reaches the visit", async () => {
  const c = await chat(roofer);
  assert.match(await c.say("2 works my husband will be home"), /^Book Mon, Nov 9, 2:00 PM\?/);
  await c.say("yes");
  assert.match(c.service.store.listBookings()[0].notes, /my husband will be home/);
});

test("stops and emergencies get through past the message cap and past the cut-off", async () => {
  const events = [];
  const service = new LeadService({ store: new Store(null).forBusiness("x"), business: { ...roofer, limits: { messagesPerLead: 1, textChars: 40 } }, agent: new ScriptedAgent(), now, smsEnabled: false, notify: async (e) => events.push(e) });
  const { lead } = await service.intake({ name: "Pat Jones", phone: "9105550123" });
  await service.message(lead.id, "its a metal roof");
  assert.equal((await service.message(lead.id, "hello")).reply, null);
  assert.match((await service.message(lead.id, "water is pouring in")).reply, /call \(910\) 483-7663/);
  assert.equal((await service.message(lead.id, "water is still pouring in")).reply, null);
  assert.equal(events.filter((e) => e.kind === "emergency").length, 1);
  assert.match((await service.message(lead.id, `${"the roof is old and grey. ".repeat(4)} STOP`)).reply, /unsubscribed/);
  assert.equal(lead.status, "opted_out");
});

test("a 5,000-character message is read in a few milliseconds", () => {
  const texts = ["ok ", "stop texting ", "no more ", "1 ", "12 oak ", "water the ceiling ", "do not call or ", "corner of a ", "not a ", "a", " ", "it is the ", "yes please thanks ", "roof hole ", "p.", "i want ", "'", "#1 ", "12a "]
    .map((s) => s.repeat(5000).slice(0, 5000));
  const readers = { normalize, isClearStop, urgency, findAddress: (t) => findAddress(t, { asked: true }), readPick: (t) => readPick(t, 3), all: (t) => READERS.forEach((f) => f(t)) };
  for (const [name, read] of Object.entries(readers)) {
    for (const text of texts) {
      const t = normalize(text);
      const times = [1, 2, 3].map(() => { const at = performance.now(); read(t); return performance.now() - at; });
      assert.ok(Math.min(...times) < 25, `${name} took ${Math.min(...times).toFixed(1)} ms on "${text.slice(0, 20)}"`);
    }
  }
});
