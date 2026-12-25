// "Handled" on the owner's page: only what was on the screen, and what is true afterwards.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changeOwnerLink } from "../src/auth.js";
import { ScriptedAgent } from "../src/agent.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { leadFields } from "../src/input.js";
import { buildServices, createServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { flagNeedsYou, leadName, openHandoffs } from "../src/tools.js";

const roofer = { ...loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json")), demo: false };
const START = Date.parse("2026-11-09T15:00:00Z");

// A clock that moves a second every time it is read, so no two things happen at the same moment.
function setup({ store = new Store(null), business = roofer } = {}) {
  let t = START;
  const now = () => new Date((t += 1000));
  const service = buildServices({ businesses: new Map([[business.id, business]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now }).get(business.id);
  const shown = (id) => service.leadList().find((l) => l.id === leadName(id));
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

  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen }), { changed: seen, stillOpen: 0 });
  assert.deepEqual([shown(lead.id).needs, shown(lead.id).statusWords, shown(lead.id).status, service.stats().needsHuman], [[], ["Replied"], "contacted", 0]);
  const at = lead.handoffs[0].handledAt;
  assert.ok(at);
  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen }), { changed: [], stillOpen: 0 });
  assert.equal(service.store.getLead(lead.id).handoffs[0].handledAt, at, "the first time is kept");

  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen, undo: true }), { changed: seen, stillOpen: 1 });
  assert.deepEqual([names(lead.id), shown(lead.id).statusWords, shown(lead.id).status], [seen, ["Needs you"], "needs_human"]);
  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen, undo: true }).changed, []);
});

test("something newer than the screen stays open", async () => {
  const { service, request, say, names, shown } = setup();
  const lead = await request("please call me");
  const seen = names(lead.id);
  await say(lead, "water is pouring through my ceiling");
  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen }), { changed: seen, stillOpen: 1 });
  assert.deepEqual(shown(lead.id).needs.map((n) => n.kind), ["emergency"]);
  assert.equal(shown(lead.id).status, "needs_human");
});

test("writing again about the same thing counts as newer too", async () => {
  const { service, request, say, names } = setup();
  const lead = await request("please call me");
  const seen = names(lead.id);
  await say(lead, "hello? still waiting");
  assert.equal(names(lead.id).length, 1, "still one line");
  assert.deepEqual(service.handled({ leadId: leadName(lead.id), handoffs: seen }), { changed: [], stillOpen: 1 });
  assert.equal(service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) }).stillOpen, 0);
});

test("past the message limit, where the assistant is silent, a new message isn't cleared unseen", async () => {
  const { service, request, say, names } = setup({ business: { ...roofer, limits: { messagesPerLead: 1 } } });
  const lead = await request("");
  await say(lead, "do you do gutters?");
  await say(lead, "and skylights?");
  const seen = names(lead.id);
  await say(lead, "and the shed roof?");
  assert.ok(service.handled({ leadId: leadName(lead.id), handoffs: seen }).stillOpen >= 1);
  service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
  await say(lead, "are you there");
  assert.equal(names(lead.id).length, 1, "and it is raised again after that");
});

test("once nothing is open the assistant reads new messages as new", async () => {
  const { service, request, say, names } = setup();
  const lead = await request("please call me");
  assert.match(await say(lead, "the shed too"), /passed that on too/);
  service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
  assert.match(await say(lead, "i need a quote for my shed"), /We have openings/);
});

test("a customer who still waits after Handled is back on the list", async () => {
  for (const first of ["please call me", "water is coming through my ceiling", "you ripped me off"]) {
    for (const nudge of ["still waiting", "i never got a call", "i haven't heard back", "when is someone calling me"]) {
      const { service, request, say, names, shown } = setup();
      const lead = await request(first);
      const kind = shown(lead.id).needs[0].kind;
      service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
      assert.match(await say(lead, nudge), /passed that on too/, `${first} / ${nudge}`);
      assert.deepEqual([shown(lead.id).needs.map((n) => n.kind), shown(lead.id).statusWords], [[kind], ["Needs you"]], `${first} / ${nudge}`);
      assert.match(shown(lead.id).needs[0].reason, /^still waiting: "/);
      assert.match(await say(lead, "hello?"), /passed that on too/, "and it holds again");
    }
  }
});

test("after Handled, words the assistant can't read go back to the owner, a plain thanks doesn't", async () => {
  for (const visit of [false, true]) {
    for (const [said, back] of [["yall forgot about me", 1], ["missed your call", 1], ["tried the number no luck", 1], ["he said he would come and didnt", 1], ["hello?", visit ? null : 1], ["??", visit ? null : 1], ["ok thank you he called", 0], ["thanks yall", 0], ["thanks", 0]]) {
      if (back === null) continue; // with a visit booked these get the visit's time
      const { service, request, say, names, shown } = setup();
      const lead = await request("please call me");
      if (visit) await say(lead, "2");
      service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
      assert.equal(shown(lead.id).needs.length, 0);
      await say(lead, said);
      assert.equal(shown(lead.id).needs.length, back, `${said}${visit ? ", with a visit" : ""}`);
      if (back && !visit) assert.match(shown(lead.id).needs[0].reason, /^wrote again after you marked this handled: "/);
    }
  }
});

test("after a handled emergency, water that still comes in is an emergency again", async () => {
  for (const nudge of ["it's still leaking", "it's leaking again"]) {
    const { service, request, say, names, shown } = setup();
    const lead = await request("water is coming through my ceiling");
    service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
    assert.match(await say(lead, nudge), /passed that on too.*call \(555\) 010-4400/);
    assert.deepEqual(shown(lead.id).needs.map((n) => n.kind), ["emergency"], nudge);
  }
});

test("a question that was handled but never answered comes back too, as a call to make", async () => {
  const { service, request, say, names, shown } = setup();
  const lead = await request("what warranty do you give on slate?");
  assert.deepEqual(shown(lead.id).needs.map((n) => n.kind), ["question"]);
  service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
  await say(lead, "nobody got back to me");
  assert.ok(shown(lead.id).needs.length);
  service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) });
  assert.match(await say(lead, "hello, i need a quote for my shed"), /We have openings/, "a greeting is no complaint");
  assert.match(await say(lead, "1"), /You're booked/);
});

test("a message the screen didn't show keeps the request on the list", async () => {
  const later = () => new Promise((r) => setTimeout(r, 5));
  const { service, request, say, shown } = setup();
  const lead = await request("what warranty do you give on slate?");
  const tap = (card, seen = card.transcript.findLast((t) => t.role === "lead")?.at || "") => service.handled({ leadId: card.id, handoffs: card.needs.map((n) => n.name), seen });
  const before = shown(lead.id);
  await later();
  await say(lead, "there is also a new water stain in the garage, getting bigger");
  assert.deepEqual(tap(before), { changed: [], stillOpen: 1 });
  assert.deepEqual(tap(before), { changed: [], stillOpen: 1 }, "a second tap on the old card doesn't clear it either");
  const fresh = shown(lead.id);
  await later();
  assert.equal(tap(fresh).stillOpen, 0);
  assert.equal(service.handled({ leadId: fresh.id, handoffs: fresh.needs.map((n) => n.name), seen: "", undo: true }).stillOpen, 1, "Undo always works");
});

test("nothing in the lists opens the customer's own chat", async () => {
  const { service, request, say } = setup();
  const lead = await request("please call me");
  await say(lead, "1");
  const [shown] = service.leadList();
  assert.equal(service.bookingList()[0].leadId, shown.id);
  assert.ok(!JSON.stringify([service.leadList(), service.bookingList()]).includes(lead.id));
  await assert.rejects(service.message(shown.id, "hello"), /not found/);
  assert.throws(() => service.handled({ leadId: lead.id, handoffs: ["x"] }), /not found/);
});

test("a long list is loaded in parts: the newest, the most urgent, and everybody with a visit", async () => {
  const { service, store, request, say } = setup({ business: { ...roofer, limits: { leadsPerDay: 1000, leadsPerPhonePerDay: 1000 } } });
  const visitor = await request("", { name: "Vera", phone: "9105550199" });
  await say(visitor, "1");
  await request("water is pouring through my ceiling", { name: "Walt" });
  await request("please call me", { name: "Cal" });
  for (let i = 0; i < 150; i++) await request("please call me", { name: "Later" });
  for (let i = 0; i < 120; i++) await request("", { name: "Newest" });
  store.data.leads.forEach((l, i) => { l.createdAt = new Date(START - 1e9 + i * 1000).toISOString(); });
  const names = (list) => new Set(list.map((l) => l.name));
  const first = service.leadList();
  assert.deepEqual(service.about().all, { requests: 273, needs: 152 });
  assert.equal(first.filter((l) => l.needs.length).length, 100);
  assert.deepEqual(first.slice(0, 100).map((l) => l.name), Array(100).fill("Newest"));
  for (const name of ["Walt", "Vera"]) assert.ok(names(first).has(name), name);
  assert.ok(!names(first).has("Cal"));
  assert.ok(first.length <= 201);
  assert.ok(names(service.leadList(200)).has("Cal"), "and the others are one tap away");
  assert.equal(service.leadList(300).length, 273);
  assert.deepEqual(service.bookingList()[0].customer, { name: "Vera", phone: visitor.phone });
});

test("a cut emoji never leaves half a character", async () => {
  const { service, request } = setup();
  await request("", { address: `${"1".repeat(298)}\ud83c\udfe0` });
  const fields = leadFields({ address: `${"1".repeat(299)}\ud83c\udfe0`, name: "Pat \ud800", phone: "9105550123" });
  for (const text of [fields.address, fields.name]) assert.doesNotThrow(() => encodeURIComponent(text));
  await service.intake({ name: "Pat", phone: "9105550123", address: `${"1".repeat(299)}\ud83c\udfe0` });
  for (const l of service.leadList()) assert.doesNotThrow(() => encodeURIComponent(l.address));
});

test("the status falls back to what is true", async () => {
  const { service, request, say, names, shown, raise } = setup();
  const clear = (lead) => { service.handled({ leadId: leadName(lead.id), handoffs: names(lead.id) }); return [shown(lead.id).status, shown(lead.id).statusWords.join()]; };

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

  // The other assistant leaves the status at closed until it hands over.
  const returned = await request("", { phone: "9105550105" });
  await say(returned, "not interested");
  returned.messageCount += 1; // "I changed my mind, call me"
  raise(returned, "other", "changed their mind");
  assert.deepEqual(clear(returned), ["contacted", "Replied"]);
});

test("Undo on a closed request brings back only Needs you", async () => {
  const { service, request, say, names, shown, raise } = setup();
  const lead = await request("");
  await say(lead, "not interested");
  raise(lead, "undelivered", "our text to them could not be sent");
  const seen = names(lead.id);
  service.handled({ leadId: leadName(lead.id), handoffs: seen });
  assert.deepEqual(shown(lead.id).statusWords, ["Closed"]);
  service.handled({ leadId: leadName(lead.id), handoffs: seen, undo: true });
  assert.deepEqual(shown(lead.id).statusWords, ["Needs you"]);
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
    assert.equal(restarted.service.handled({ leadId: leadName(id), handoffs: names }).changed.length, 1);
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
  assert.throws(() => live.service.handled({ leadId: leadName(lead.id), handoffs: ["x"] }), /not found/);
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
    assert.deepEqual(about, { name: roofer.name, timezone: "America/New_York", demo: false, textAlerts: false, all: { requests: 1, needs: 1 } });
    assert.deepEqual([leads.map((l) => l.name), bookings.map((b) => b.leadId)], [["Mine"], [leadName(mine.id)]]);
    for (const hidden of ["apiMessages", "offeredSlots", "pendingSlot", "handoffs", "aiError"]) assert.ok(!(hidden in leads[0]), hidden);

    const seen = leads[0].needs.map((n) => n.name);
    const theirNames = services.get(other.id).leadList()[0].needs.map((n) => n.name);
    assert.equal((await post({ leadId: leadName(theirs.id), handoffs: theirNames }))[0], 404, "another business's request");
    assert.equal(openHandoffs(store.getLead(theirs.id)).length, theirNames.length);
    for (const bad of [{}, { leadId: leadName(mine.id) }, { leadId: leadName(mine.id), handoffs: [] }, { leadId: leadName(mine.id), handoffs: "all" }, { leadId: leadName(mine.id), handoffs: [1] }, { leadId: 5, handoffs: seen }, { leadId: leadName(mine.id), handoffs: seen, undo: "yes" }, { leadId: leadName(mine.id), handoffs: seen, seen: 5 }]) {
      assert.equal((await post(bad))[0], 400, JSON.stringify(bad));
    }
    const chat = await fetch(`${base.replace("/admin", "")}/leads/${leads[0].id}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"text":"hello"}' });
    assert.equal(chat.status, 404, "what the list calls a request opens no chat");
    assert.deepEqual(await post({ leadId: leadName(mine.id), handoffs: seen }), [200, { changed: seen, stillOpen: 0 }]);
    assert.equal(services.get(roofer.id).leadList()[0].status, "booked");
    assert.deepEqual(await post({ leadId: leadName(mine.id), handoffs: seen, undo: true }), [200, { changed: seen, stillOpen: seen.length }]);
  } finally { server.close(); }
});
