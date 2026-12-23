// Handing a lead to the owner, and counting visits.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { Store } from "../src/store.js";
import { ClaudeAgent, ScriptedAgent } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { flagNeedsYou, runTool } from "../src/tools.js";
import { loadBusiness, ROOT } from "../src/config.js";

const business = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const now = () => new Date("2026-11-09T15:00:00Z");

function context() {
  const store = new Store(null).forBusiness(business.id);
  const lead = store.createLead({ name: "Pat Jones", phone: "9105550123" });
  return { store, business, lead, now, events: [] };
}
const list = (lead) => lead.handoffs.map((h) => `${h.kind}: ${h.reason}`);

async function chat(agent = new ScriptedAgent(), limits) {
  const events = [];
  const service = new LeadService({ store: new Store(null).forBusiness(business.id), business: { ...business, limits }, agent, now, smsEnabled: false, notify: async (e) => { events.push(e); } });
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
