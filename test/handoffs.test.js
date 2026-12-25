// Handing a lead to the owner, and counting visits.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { Store } from "../src/store.js";
import { ClaudeAgent, ScriptedAgent } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { flagNeedsYou, leadName, openHandoffs, runTool } from "../src/tools.js";
import { loadBusiness, ROOT } from "../src/config.js";

const business = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const now = () => new Date("2026-11-09T15:00:00Z");

function context() {
  const store = new Store(null).forBusiness(business.id);
  const lead = store.createLead({ name: "Pat Jones", phone: "9105550123" });
  return { store, business, lead, now, events: [] };
}
const list = (lead) => lead.handoffs.map((h) => `${h.kind}: ${h.reason}`);

async function chat(agent = new ScriptedAgent(), limits, clock = now) {
  const events = [];
  const service = new LeadService({ store: new Store(null).forBusiness(business.id), business: { ...business, limits }, agent, now: clock, smsEnabled: false, notify: async (e) => { events.push(e); } });
  const { lead } = await service.intake({ name: "Pat Jones", phone: "9105550123", service: "Roof repair" });
  return { service, lead, events, say: async (text) => (await service.message(lead.id, text)).reply };
}

test("a hand-off is kept on the lead and the owner is told", () => {
  const ctx = context();
  flagNeedsYou(ctx, "person", "asked for a call");
  assert.equal(ctx.lead.status, "needs_human");
  assert.equal(ctx.lead.statusReason, "asked for a call");
  assert.deepEqual(ctx.lead.handoffs, [{ at: "2026-11-09T15:00:00.000Z", kind: "person", reason: "asked for a call" }]);
  assert.deepEqual(ctx.events, [{ type: "lead.needs_human", kind: "person", lead: { id: ctx.lead.id, name: "Pat Jones", phone: "9105550123" }, reason: "asked for a call" }]);
  assert.throws(() => flagNeedsYou(ctx, "persn", "typo"), /unknown hand-off kind/);
});

test("repeating an open hand-off tells the owner again without listing it twice", () => {
  const ctx = context();
  flagNeedsYou(ctx, "person", "asked for a call");
  flagNeedsYou(ctx, "person", "still waiting");
  assert.deepEqual(list(ctx.lead), ["person: asked for a call"]);
  assert.deepEqual(ctx.events.map((e) => e.reason), ["asked for a call", "still waiting"]);
  // Once the first is dealt with, a new one counts again.
  ctx.lead.handoffs[0].handledAt = "2026-11-09T16:00:00Z";
  flagNeedsYou(ctx, "person", "asked again");
  assert.deepEqual(list(ctx.lead), ["person: asked for a call", "person: asked again"]);
});

test("every different question is kept", () => {
  const ctx = context();
  for (const q of ["gutters?", "skylights?", "gutters?"]) flagNeedsYou(ctx, "question", q);
  assert.deepEqual(list(ctx.lead), ["question: gutters?", "question: skylights?"]);
});

test("a lead keeps ten hand-offs: handled ones go first, and an open emergency stays", () => {
  const ctx = context();
  flagNeedsYou(ctx, "emergency", "water");
  flagNeedsYou(ctx, "person", "call");
  ctx.lead.handoffs[1].handledAt = "2026-11-09T16:00:00Z";
  for (let i = 1; i <= 9; i++) flagNeedsYou(ctx, "question", `q${i}`);
  assert.equal(ctx.lead.handoffs.length, 10);
  assert.ok(!list(ctx.lead).includes("person: call"));
  flagNeedsYou(ctx, "question", "q10");
  assert.deepEqual(list(ctx.lead).slice(0, 2), ["emergency: water", "question: q2"]);
  assert.equal(list(ctx.lead).at(-1), "question: q10");
});

test("someone who unsubscribed stays unsubscribed when the owner is told", () => {
  const ctx = context();
  runTool("update_lead_status", { status: "opted_out", reason: "asked to stop" }, ctx);
  flagNeedsYou(ctx, "emergency", "water");
  assert.equal(ctx.lead.status, "opted_out");
  assert.deepEqual(list(ctx.lead), ["emergency: water"]);
});

test("every place that hands off names its kind", async () => {
  const kindAfter = async (...texts) => {
    const c = await chat();
    for (const t of texts) await c.say(t);
    return c.lead.handoffs?.at(-1)?.kind;
  };
  assert.equal(await kindAfter("the basement is flooding"), "emergency");
  assert.equal(await kindAfter("can I talk to someone"), "person");
  assert.equal(await kindAfter("do you put up christmas lights?"), "question");
  assert.equal(await kindAfter("1", "I need to reschedule"), "reschedule");

  const chatty = await chat(new ScriptedAgent(), { messagesPerLead: 1 });
  await chatty.say("can I talk to someone");
  assert.equal(await chatty.say("hello?"), null);
  await chatty.say("hello??");
  assert.deepEqual(chatty.lead.handoffs.map((h) => h.kind), ["person", "long"]);
  assert.equal(chatty.events.filter((e) => e.kind === "long").length, 1);

  const client = { beta: { messages: { create: async () => ({ stop_reason: "refusal", content: [] }) } } };
  assert.equal((await chat(new ClaudeAgent({ client }))).lead.handoffs[0].kind, "ai_declined");
  const ctx = context();
  runTool("update_lead_status", { status: "needs_human", reason: "wants a person" }, ctx);
  assert.equal(ctx.lead.handoffs[0].kind, "other");
});

test("a full calendar is handed over as no_times", async () => {
  const closed = { ...business, hours: { mon: ["08:00", "10:00"] }, bookingDaysAhead: 1 };
  const service = new LeadService({ store: new Store(null).forBusiness(business.id), business: closed, agent: new ScriptedAgent(), now, smsEnabled: false });
  const { lead } = await service.intake({ name: "Pat Jones", phone: "9105550123" });
  assert.equal(lead.handoffs[0].kind, "no_times");
});

test("booked counts customers who hold a visit, whatever their status says", async () => {
  const c = await chat();
  assert.equal(c.service.stats().booked, 0);
  await c.say("1");
  await c.say("I need to reschedule");
  assert.equal(c.lead.status, "needs_human");
  assert.deepEqual([c.service.stats().booked, c.service.stats().bookingRate], [1, 1]);
  c.service.store.updateBooking(c.service.store.listBookings()[0].id, { cancelledAt: "2026-11-09T16:00:00Z" });
  assert.equal(c.service.stats().booked, 0);
});

test("a cancellation after an earlier change is on the owner's list too", async () => {
  const { service, lead, say } = await chat();
  await say("1");
  await say("running late");
  await say("actually cancel it, we found someone");
  const waiting = service.leadList().find((l) => l.id === leadName(lead.id)).waitingFor;
  assert.equal(waiting.length, 2);
  assert.match(waiting[1], /cancel it/);
});

test("a full list drops other things before a cancellation", () => {
  const ctx = context();
  flagNeedsYou(ctx, "emergency", "water");
  flagNeedsYou(ctx, "reschedule", "cancel it");
  for (let i = 0; i < 20; i++) flagNeedsYou(ctx, "person", `call me ${i}`);
  for (let i = 0; i < 20; i++) flagNeedsYou(ctx, "emergency", `more water ${i}`);
  assert.deepEqual([ctx.lead.handoffs.length, list(ctx.lead)[0]], [10, "emergency: water"]);
});

test("a promised call holds the conversation for two days, then new messages are read as new", async () => {
  let now = new Date("2026-11-09T15:00:00Z");
  const { service, lead } = await chat(undefined, undefined, () => now);
  const say = async (text) => (await service.message(lead.id, text)).reply;
  await say("call me");
  assert.match(await say("the shed too"), /passed that on too/);
  now = new Date("2026-11-12T15:00:00Z");
  assert.match(await say("i need a quote for my shed"), /We have openings/);
  assert.match(await say("nobody ever called me"), /passed that on too|sorry about that/);
  assert.ok(openHandoffs(lead, "person").length, "still on the owner's list");
});

test("small follow-ups never push the request that opened a hand-off off the list", async () => {
  for (const request of ["please cancel my appointment", "call me please", "refund me you ripped me off"]) {
    const { service, lead, say } = await chat();
    await say("friday at 10");
    await say("yes");
    await say("415 Oak Dr");
    await say(request);
    for (const letter of "abcdefghijkl") await say(`the gate code is ${letter}`);
    const waiting = service.leadList().find((l) => l.id === leadName(lead.id)).waitingFor;
    assert.equal(waiting.length, 10);
    assert.ok(waiting.some((w) => w.includes(request)), request);
  }
});

test("a cancellation after a call request is not just an added detail", async () => {
  const { service, lead, say } = await chat();
  await say("1");
  await say("call me please");
  await say("cancel my appointment");
  for (const letter of "abcdefghijkl") await say(`the gate code is ${letter}`);
  assert.ok(openHandoffs(service.store.getLead(lead.id), "reschedule").some((h) => h.reason.includes("cancel my appointment")));
});

test("thanks, days after asking to cancel, is not answered with see you there", async () => {
  let now = new Date("2026-11-09T15:00:00Z");
  const { lead, say } = await chat(undefined, undefined, () => now);
  await say("friday at 10");
  await say("yes");
  await say("415 Oak Dr");
  await say("please cancel my appointment");
  now = new Date("2026-11-12T15:00:00Z");
  assert.equal(await say("thanks"), "You're welcome.");
  assert.ok(openHandoffs(lead, "reschedule").length);
});

test("an emergency past the cut-off raises the alarm and is quoted", async () => {
  const filler = "We bought this house from my aunt and we like the porch and the yard a lot. ".repeat(13);
  for (const start of ["Can someone come friday at 10? ", "1. ", "friday at 10 works for us. "]) {
    const { lead, say } = await chat();
    const reply = await say(`${start}${filler}Water is pouring through my ceiling right now.`);
    assert.match(reply, /That sounds urgent.*call \(555\) 010-4400/, start);
    assert.match(openHandoffs(lead, "emergency")[0].reason, /Water is pouring through my ceiling/);
  }
});

test("the owner's alert quotes the emergency from a long form, wherever it stands", async () => {
  const filler = "We bought this house from my aunt and we like the porch and the yard a lot. ".repeat(10);
  const endless = filler.replaceAll(".", "");
  const quoted = async (message) => {
    const { service } = await chat();
    const { lead } = await service.intake({ name: "Sam Lee", phone: "9105550199", service: "Roof repair", message });
    return openHandoffs(lead, "emergency")[0].reason;
  };
  assert.match(await quoted(`${filler}Water is pouring through my ceiling right now. ${filler}`), /: "Water is pouring through my ceiling right now\."$/);
  assert.match(await quoted(`${endless}water is pouring through my ceiling ${endless}`), /water is pouring through my ceiling/);
  assert.match(await quoted(`Water is pouring through my ceiling. ${filler}`), /^possible emergency: "Water is pouring/);
});

test("an emergency at the end of a long message is quoted after a stop and past the message cap too", async () => {
  const filler = "We bought this house from my aunt and we like the porch and the yard a lot. ".repeat(4);
  const stopped = await chat();
  await stopped.say("STOP");
  await stopped.say(`${filler}Water is pouring through my ceiling.`);
  assert.match(openHandoffs(stopped.lead, "emergency")[0].reason, /Water is pouring through my ceiling/);
  const capped = await chat();
  capped.lead.messageCount = 30;
  await capped.say(`${filler}Water is pouring through my ceiling.`);
  assert.match(openHandoffs(capped.lead, "emergency")[0].reason, /Water is pouring through my ceiling/);
});

test("the emergency line is said once", async () => {
  const { say } = await chat();
  await say("water is pouring through my ceiling");
  const reply = await say("can someone come right now its urgent");
  assert.equal(reply.split("If water is coming in right now").length, 2, reply);
});
