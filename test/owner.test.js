// "Handled" on the owner's page: only what was on the screen, and what is true afterwards.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changeOwnerLink } from "../src/auth.js";
import { ScriptedAgent } from "../src/agent.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { buildServices, createServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { flagNeedsYou, openHandoffs } from "../src/tools.js";

const roofer = { ...loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json")), demo: false };
const START = Date.parse("2026-11-09T15:00:00Z");

// A clock that moves a second every time it is read, so no two things happen at the same moment.
function setup({ store = new Store(null), business = roofer } = {}) {
  let t = START;
  const now = () => new Date((t += 1000));
  const service = buildServices({ businesses: new Map([[business.id, business]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now }).get(business.id);
  const shown = (id) => service.leadList().find((l) => l.id === id);
  return {
    service, store, shown,
    request: async (message, fields) => (await service.intake({ name: "Pat Jones", phone: "9105550123", service: "Leak repair", message, ...fields })).lead,
    say: async (lead, text) => (await service.message(lead.id, text)).reply,
    names: (id) => shown(id).needs.map((n) => n.name),
    raise: (lead, kind, reason) => flagNeedsYou({ store: service.store, business, lead, now, events: [] }, kind, reason),
  };
}

test("Handled clears what was on the screen, Undo brings it back, and twice is harmless", async () => {
  const { service, request, names, shown } = setup();
  const lead = await request("water is coming through my ceiling");
  const [need] = shown(lead.id).needs;
  assert.equal(need.kind, "emergency");
  assert.match(need.reason, /water is coming through my ceiling/);
  const seen = names(lead.id);

  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen }), { changed: seen, stillOpen: 0 });
  assert.deepEqual([shown(lead.id).needs, shown(lead.id).statusWords, shown(lead.id).status, service.stats().needsHuman], [[], ["Replied"], "contacted", 0]);
  const at = lead.handoffs[0].handledAt;
  assert.ok(at);
  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen }), { changed: [], stillOpen: 0 });
  assert.equal(service.store.getLead(lead.id).handoffs[0].handledAt, at, "the first time is kept");

  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen, undo: true }), { changed: seen, stillOpen: 1 });
  assert.deepEqual([names(lead.id), shown(lead.id).statusWords, shown(lead.id).status], [seen, ["Needs you"], "needs_human"]);
  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen, undo: true }).changed, []);
});

test("something newer than the screen stays open", async () => {
  const { service, request, say, names, shown } = setup();
  const lead = await request("please call me");
  const seen = names(lead.id);
  await say(lead, "water is pouring through my ceiling");
  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen }), { changed: seen, stillOpen: 1 });
  assert.deepEqual(shown(lead.id).needs.map((n) => n.kind), ["emergency"]);
  assert.equal(shown(lead.id).status, "needs_human");
});

test("writing again about the same thing counts as newer too", async () => {
  const { service, request, say, names } = setup();
  const lead = await request("please call me");
  const seen = names(lead.id);
  await say(lead, "hello? still waiting");
  assert.equal(names(lead.id).length, 1, "still one line");
  assert.deepEqual(service.handled({ leadId: lead.id, handoffs: seen }), { changed: [], stillOpen: 1 });
  assert.equal(service.handled({ leadId: lead.id, handoffs: names(lead.id) }).stillOpen, 0);
});

test("past the message limit, where the assistant is silent, a new message isn't cleared unseen", async () => {
  const { service, request, say, names } = setup({ business: { ...roofer, limits: { messagesPerLead: 1 } } });
  const lead = await request("");
  await say(lead, "do you do gutters?");
  await say(lead, "and skylights?");
  const seen = names(lead.id);
  await say(lead, "and the shed roof?");
  assert.ok(service.handled({ leadId: lead.id, handoffs: seen }).stillOpen >= 1);
  service.handled({ leadId: lead.id, handoffs: names(lead.id) });
  await say(lead, "are you there");
  assert.equal(names(lead.id).length, 1, "and it is raised again after that");
});

test("once nothing is open the assistant reads new messages as new", async () => {
  const { service, request, say, names } = setup();
  const lead = await request("please call me");
  assert.match(await say(lead, "the shed too"), /passed that on too/);
  service.handled({ leadId: lead.id, handoffs: names(lead.id) });
  assert.match(await say(lead, "i need a quote for my shed"), /We have openings/);
});

test("the status falls back to what is true", async () => {
  const { service, request, say, names, shown, raise } = setup();
  const clear = (lead) => { service.handled({ leadId: lead.id, handoffs: names(lead.id) }); return [shown(lead.id).status, shown(lead.id).statusWords.join()]; };

  const booked = await request("", { phone: "9105550101" });
  await say(booked, "1");
  await say(booked, "i need to reschedule");
  assert.equal(shown(booked.id).status, "needs_human");
  assert.deepEqual(clear(booked), ["booked", "Booked"]);

  const stopped = await request("", { phone: "9105550102" });
  await say(stopped, "STOP");
  await say(stopped, "water is pouring through my ceiling");
  assert.deepEqual(clear(stopped), ["opted_out", "Unsubscribed"]);

  const closed = await request("", { phone: "9105550103" });
  await say(closed, "not interested");
  raise(closed, "undelivered", "our text to them could not be sent");
  assert.equal(shown(closed.id).status, "needs_human");
  assert.deepEqual(clear(closed), ["not_a_fit", "Closed"]);

  const back = await request("", { phone: "9105550104" });
  await say(back, "not interested");
  raise(back, "undelivered", "our text to them could not be sent");
  await new Promise((r) => setTimeout(r, 5));
  await say(back, "please call me");
  assert.deepEqual(clear(back), ["contacted", "Replied"], "they came back");
});

test("hand-offs saved by the older version get a name, and a restart never reopens a handled one", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-owner-")), "db.json");
  const old = (id, extra) => ({ id, businessId: roofer.id, demo: false, name: "Pat", phone: "9105550123", service: "", message: "", status: "needs_human", statusReason: "asked to talk to a person", createdAt: "2026-11-09T14:00:00.000Z", transcript: [], apiMessages: [], ...extra });
  fs.writeFileSync(file, JSON.stringify({ bookings: [], leads: [old("status-only"), old("listed", { handoffs: [{ at: "2026-11-09T14:10:00.000Z", kind: "person", reason: "asked for a call" }] })] }));
  const first = setup({ store: new Store(file) });
  const seen = Object.fromEntries(["status-only", "listed"].map((id) => [id, first.names(id)]));
  const restarted = setup({ store: new Store(file) });
  for (const [id, names] of Object.entries(seen)) {
    assert.deepEqual(restarted.names(id), names, "the same name after a restart");
    assert.equal(restarted.service.handled({ leadId: id, handoffs: names }).changed.length, 1);
  }
  const again = setup({ store: new Store(file) });
  assert.equal(again.service.stats().needsHuman, 0);
  assert.equal(openHandoffs(again.store.getLead("status-only")).length, 0);
});

test("requests from when the business was a demo can't be reached", async () => {
  const store = new Store(null);
  const trial = setup({ store, business: { ...roofer, demo: true } });
  const lead = await trial.request("please call me");
  const live = setup({ store });
  assert.deepEqual(live.service.leadList(), []);
  assert.throws(() => live.service.handled({ leadId: lead.id, handoffs: ["x"] }), /not found/);
});

test("http: the owner's answers hold his business only, and none of the assistant's own notes", async () => {
  const store = new Store(null);
  const other = { ...roofer, id: "other-roofing", name: "Other Roofing" };
  const services = buildServices({ businesses: new Map([[roofer.id, roofer], [other.id, other]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now: () => new Date(START) });
  const mine = (await services.get(roofer.id).intake({ name: "Mine", phone: "9105550123", message: "please call me" })).lead;
  const theirs = (await services.get(other.id).intake({ name: "Theirs", phone: "9105550124", message: "please call me" })).lead;
  await services.get(roofer.id).message(mine.id, "1");
  await services.get(other.id).message(theirs.id, "1");
  const { key } = changeOwnerLink(services.get(roofer.id).store, "create");
  const server = createServer({ services, defaultId: roofer.id, env: { ADMIN_TOKEN: "x" } }).listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/b/${roofer.id}/admin`;
    const headers = { authorization: `Bearer ${key}`, "content-type": "application/json" };
    const post = async (body) => { const r = await fetch(`${base}/handled`, { method: "POST", headers, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
    const [about, leads, bookings] = await Promise.all(["about", "leads", "bookings"].map(async (r) => (await fetch(`${base}/${r}`, { headers })).json()));
    assert.deepEqual(about, { name: roofer.name, timezone: "America/New_York", demo: false, textAlerts: false });
    assert.deepEqual([leads.map((l) => l.name), bookings.map((b) => b.leadId)], [["Mine"], [mine.id]]);
    for (const hidden of ["apiMessages", "offeredSlots", "pendingSlot", "handoffs", "aiError"]) assert.ok(!(hidden in leads[0]), hidden);

    const seen = leads[0].needs.map((n) => n.name);
    const theirNames = services.get(other.id).leadList()[0].needs.map((n) => n.name);
    assert.equal((await post({ leadId: theirs.id, handoffs: theirNames }))[0], 404, "another business's request");
    assert.equal(openHandoffs(store.getLead(theirs.id)).length, theirNames.length);
    for (const bad of [{}, { leadId: mine.id }, { leadId: mine.id, handoffs: [] }, { leadId: mine.id, handoffs: "all" }, { leadId: mine.id, handoffs: [1] }, { leadId: 5, handoffs: seen }, { leadId: mine.id, handoffs: seen, undo: "yes" }]) {
      assert.equal((await post(bad))[0], 400, JSON.stringify(bad));
    }
    assert.deepEqual(await post({ leadId: mine.id, handoffs: seen }), [200, { changed: seen, stillOpen: 0 }]);
    assert.equal(services.get(roofer.id).leadList()[0].status, "booked");
    assert.deepEqual(await post({ leadId: mine.id, handoffs: seen, undo: true }), [200, { changed: seen, stillOpen: seen.length }]);
  } finally { server.close(); }
});
