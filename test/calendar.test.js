// Days off and cancelled visits: what the owner changes on his page, and what customers are told after it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { changeOwnerLink } from "../src/auth.js";
import { ClaudeAgent, ScriptedAgent, buildSystemPrompt } from "../src/agent.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { buildServices, createServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { leadName, openSlots, runTool } from "../src/tools.js";

const roofer = { ...loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json")), demo: false };
const MONDAY = "2026-11-09T15:00:00Z"; // Monday Nov 9, 10 AM in New York
const TUE = "2026-11-10";
const FRI = "2026-11-13";

function setup({ store = new Store(null), business = roofer, agent = new ScriptedAgent(), at = MONDAY, sms } = {}) {
  const clock = { t: Date.parse(at) };
  const now = () => new Date((clock.t += 1000));
  const service = buildServices({ businesses: new Map([[business.id, business]]), store, agent, notify: async () => {}, smsEnabled: Boolean(sms), sms, now }).get(business.id);
  const c = {
    service, store, clock,
    open: () => openSlots({ store: service.store, business, now }),
    block: (from, to = from) => service.changeDaysOff({ action: "block", from, to }).daysOff,
    remove: (from, to = from) => service.changeDaysOff({ action: "remove", from, to }).daysOff,
    visit: (action, id = c.only().id) => service.changeVisit({ id, action }),
    only: () => service.store.listBookings()[0],
    shown: (lead) => service.leadList().find((l) => l.id === leadName(lead.id)),
    request: async (fields) => (await service.intake({ name: "Pat Jones", phone: "9105550123", service: "Leak repair", ...fields })).lead,
    say: async (lead, text) => (await service.message(lead.id, text)).reply,
    booked: async (time = "friday at 10", fields) => {
      const lead = await c.request(fields);
      await c.say(lead, time);
      assert.match(await c.say(lead, "yes"), /^You're booked/);
      return lead;
    },
  };
  return c;
}
const days = (slots) => [...new Set(slots.map((s) => s.slice(0, 10)))];
const CALLED_OFF = /^Your visit on Fri, Nov 13, 10:00 AM was called off by Sample Roofing Co\. You can call them at \(555\) 010-4400\. /;

// ---- days off

test("a blocked day offers nothing, live and demo, and removing it opens it again", async () => {
  for (const demo of [false, true]) {
    const c = setup({ business: { ...roofer, demo } });
    const before = c.open();
    assert.ok(days(before).includes(TUE));
    assert.deepEqual(c.block(TUE), [{ from: TUE, to: TUE }]);
    assert.deepEqual(c.open(), before.filter((s) => !s.startsWith(TUE)));
    const lead = await c.request();
    assert.doesNotMatch(lead.transcript.at(-1).text, /Nov 10/);
    assert.equal(runTool("book_appointment", { slot: `${TUE} 08:00`, service: "x", notes: "" }, c.service.ctx(lead, [])).error, true);
    assert.deepEqual(c.remove(TUE), []);
    assert.deepEqual(c.open(), before);
  }
});

test("a stretch, blocking twice, and stretches that overlap", () => {
  const c = setup();
  assert.deepEqual(c.block("2026-11-12", "2026-11-16"), [{ from: "2026-11-12", to: "2026-11-16" }]);
  assert.deepEqual(days(c.open()), ["2026-11-09", "2026-11-10", "2026-11-11"]);
  assert.equal(c.block("2026-11-12", "2026-11-16").length, 1);
  assert.equal(c.block(FRI).length, 1, "it is in there already");
  assert.deepEqual(c.block("2026-11-11", "2026-11-12"), [{ from: "2026-11-11", to: "2026-11-16" }]);
  assert.deepEqual(c.block("2026-11-10"), [{ from: "2026-11-10", to: "2026-11-10" }, { from: "2026-11-11", to: "2026-11-16" }], "days blocked one by one can be removed one by one");
  assert.throws(() => c.remove(FRI), /isn't on your list any more/);
});

test("only days that make sense can be blocked", () => {
  const c = setup();
  const refused = (from, to = from) => assert.throws(() => c.block(from, to), (err) => err.status === 400, `${from} ${to}`);
  refused("2026-11-08"); // yesterday
  refused("2027-11-10"); // more than a year ahead
  refused("2026-11-14"); // a Saturday, closed anyway
  refused("2026-11-14", "2026-11-15");
  refused("2026-11-10", "2027-03-10"); // four months
  assert.equal(c.block("2026-11-09").length, 1, "today");
  assert.equal(c.block("2027-11-09").length, 2, "a year from today");
  const mondays = Array.from({ length: 51 }, (_, i) => new Date(Date.parse("2026-11-16T12:00:00Z") + i * 7 * 86_400_000).toISOString().slice(0, 10));
  assert.throws(() => mondays.forEach((d) => c.block(d)), /list of days off is full/);
  assert.equal(c.service.calendar().daysOff.length, 50);
});

test("today is the business's own today, and days that are over leave the list", () => {
  const c = setup({ at: "2026-11-10T03:00:00Z" }); // still Monday evening in New York
  assert.equal(c.service.calendar().today, "2026-11-09");
  assert.equal(c.block("2026-11-09", TUE).length, 1);
  c.clock.t = Date.parse("2026-11-11T04:30:00Z"); // Tuesday 11:30 PM
  assert.equal(c.service.calendar().daysOff.length, 1);
  c.clock.t = Date.parse("2026-11-11T05:30:00Z"); // Wednesday
  assert.deepEqual(c.service.calendar().daysOff, []);
  c.block(FRI);
  assert.deepEqual(c.service.store.settings().daysOff, [{ from: FRI, to: FRI }]);
});

test("days off are kept over a restart, next to the owner's link, and belong to one business", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-calendar-")), "db.json");
  const c = setup({ store: new Store(file) });
  changeOwnerLink(c.service.store, "create");
  c.block(FRI);
  changeOwnerLink(c.service.store, "replace");
  const again = setup({ store: new Store(file) });
  assert.deepEqual(again.service.calendar().daysOff, [{ from: FRI, to: FRI }]);
  assert.ok(again.service.store.settings().ownerKey.hash);
  assert.deepEqual(setup({ store: new Store(file), business: { ...roofer, id: "other" } }).service.calendar().daysOff, []);
});

test("a time that was on the menu, or waiting for YES, is gone once its day is blocked", async () => {
  const after = async (first, then) => {
    const c = setup();
    const lead = await c.request();
    await c.say(lead, first);
    c.block(TUE);
    const reply = await c.say(lead, then);
    assert.equal(c.service.bookingList().length, 0, then);
    return reply;
  };
  for (const pick of ["1", "2", "the first one", "8am", "Tue, Nov 10, 8:00 AM", "2 please, do you do gutters?", "2, just text me dont call"]) {
    assert.match(await after("tuesday", pick), /Sorry, that time is gone\. We're off Tue, Nov 10\. .*We have openings: (?!.*Nov 10)/, pick);
  }
  assert.match(await after("tuesday", "tuesday at 8"), /^We're off Tue, Nov 10\. .*We have openings: (?!.*Nov 10)/);
  assert.match(await after("tuesday", "ok"), /^We have openings: (?!.*Nov 10)/);
  for (const yes of ["yes", "Liked \"Book Tue, Nov 10, 10:00 AM? Reply YES to confirm.\"", "tuesday at 10 is good", "will 10 work?", "yes my husband will be home", "yes and are you licensed?"]) {
    assert.match(await after("can you come tuesday at 10", yes), /^Sorry, that time is gone\. We're off Tue, Nov 10\. (?!.*that time is gone).*We have openings: (?!.*Nov 10)/, yes);
  }
});

test("a question about a day off never says they work then", async () => {
  for (const q of ["are you open friday", "are you open friday?", "do yall work friday", "can you come friday", "can someone come friday at 10", "how about friday", "you free friday?", "friday", "what time do you open friday", "what are your hours", "can you come the 13th?", "nov 13 at 10?"]) {
    const c = setup();
    c.block(FRI);
    const lead = await c.request();
    const reply = await c.say(lead, q);
    assert.match(reply, /we're off Fri, Nov 13\./i, q);
    assert.doesNotMatch(reply.replace(/we're off Fri, Nov 13/gi, ""), /Nov 13/, q);
  }
  for (const q of ["can you come the 25th", "are you open on the 25th?", "nov 25"]) {
    const c = setup();
    c.block("2026-11-25", "2026-11-27");
    assert.match(await c.say(await c.request(), q), /^We're off Wed, Nov 25\./, q);
  }
});

test("\"within a day or two\" isn't promised around a day off, and a blocked week says so", async () => {
  const c = setup();
  const lead = await c.request();
  assert.match(await c.say(lead, "how soon can you come"), /within a day or two/);
  c.block(TUE);
  assert.doesNotMatch(await c.say(lead, "how soon can you come"), /within a day or two/);
  c.block("2026-11-09", "2026-11-20");
  assert.match(await c.say(lead, "friday?"), /^We're off Fri, Nov 13\. We have no open times right now; someone from .* will call you/);
});

test("a visit on a day that gets blocked stays, and a question about that day goes to the owner", async () => {
  const c = setup();
  const lead = await c.booked();
  c.block(FRI);
  assert.deepEqual(c.service.bookingList().map((b) => b.slot), [`${FRI} 10:00`]);
  assert.equal(c.service.stats().booked, 1);
  const reply = await c.say(lead, "are you open friday?");
  assert.match(reply, /get back to you.*You're booked for Fri, Nov 13, 10:00 AM\./);
  assert.doesNotMatch(reply, /hours|We're off/);
  assert.deepEqual(c.shown(lead).needs.map((n) => n.kind), ["question"]);
});

// ---- cancelling a visit

test("a cancelled visit stops counting everywhere, its time is free, and Undo puts it back", async () => {
  const c = setup();
  const lead = await c.booked();
  const slot = `${FRI} 10:00`;
  assert.ok(!c.open().includes(slot));
  const { calledOff } = c.visit("cancel");
  assert.deepEqual(calledOff.map((b) => [b.leadId, b.slot, b.canUndo]), [[leadName(lead.id), slot, true]]);
  assert.ok(c.only().cancelledAt);
  assert.ok(c.open().includes(slot));
  assert.equal(c.service.store.bookedSlots().size, 0);
  assert.deepEqual([c.service.bookingList(), c.service.stats().booked, c.service.stats().bookingRate], [[], 0, 0]);
  assert.deepEqual([c.shown(lead).status, c.shown(lead).statusWords], ["contacted", ["Replied"]]);

  assert.deepEqual(c.visit("undo").calledOff, []);
  assert.ok(!c.open().includes(slot));
  assert.deepEqual([c.shown(lead).status, c.shown(lead).statusWords, c.service.stats().booked], ["booked", ["Booked"], 1]);
  assert.equal(await c.say(lead, "thanks"), "Thanks! What's the street address for the visit?", "they never hear of it");
});

test("open hand-offs stay open, and an unsubscribe stays an unsubscribe", async () => {
  const c = setup();
  const lead = await c.booked();
  await c.say(lead, "do you do gutters?");
  c.visit("cancel");
  assert.deepEqual([c.shown(lead).status, c.shown(lead).statusWords, c.shown(lead).needs.length], ["needs_human", ["Needs you"], 1]);
  c.service.handled({ leadId: leadName(lead.id), handoffs: c.shown(lead).needs.map((n) => n.name) });
  assert.equal(c.shown(lead).status, "contacted");
  c.visit("undo");

  await c.say(lead, "STOP");
  c.visit("cancel");
  assert.equal(c.shown(lead).status, "opted_out");
  assert.equal(await c.say(lead, "see you friday then, gate is open"), null);
  assert.match(c.shown(lead).needs.at(-1).reason, /^doesn't know their visit was cancelled, and wrote after unsubscribing/);
});

test("pressing twice, or from an old page, gets a plain answer and changes nothing", async () => {
  const c = setup();
  const lead = await c.booked();
  c.visit("cancel");
  const { cancelledAt } = c.only();
  assert.throws(() => c.visit("cancel"), (err) => err.status === 409 && /already cancelled/.test(err.message));
  assert.equal(c.only().cancelledAt, cancelledAt);
  c.visit("undo");
  assert.throws(() => c.visit("undo"), (err) => err.status === 409 && /on again/.test(err.message));
  assert.throws(() => c.visit("called"), /on again/);
  assert.throws(() => c.visit("cancel", "nope"), (err) => err.status === 404);

  c.visit("cancel");
  const other = await c.booked("friday at 10", { name: "Sam", phone: "9105550124" });
  assert.equal(c.service.calendar().calledOff[0].canUndo, false);
  assert.throws(() => c.visit("undo", c.service.calendar().calledOff[0].id), /booked by someone else/);
  assert.deepEqual(c.service.bookingList().map((b) => b.leadId), [leadName(other.id)]);
  assert.equal(c.shown(lead).status, "contacted");

  c.clock.t = Date.parse("2026-11-14T15:00:00Z");
  assert.throws(() => c.visit("cancel", c.service.bookingList()[0].id), /day is over/);
  assert.deepEqual(c.service.calendar().calledOff, []);
});

test("no undo once they were told, have been called, or booked again", async () => {
  const told = setup();
  const first = await told.booked();
  told.visit("cancel");
  await told.say(first, "thanks");
  assert.deepEqual(told.service.calendar().calledOff, [], "nothing left to call about");
  assert.throws(() => told.visit("undo"), /have been told/);

  const called = setup();
  const lead = await called.booked();
  called.visit("cancel");
  assert.deepEqual(called.visit("called").calledOff, []);
  assert.throws(() => called.visit("undo"), /have been told/);
  assert.match(await called.say(lead, "thanks"), CALLED_OFF);

  const again = setup();
  await again.booked();
  again.visit("cancel");
  await again.booked("thursday at 10"); // a new form with the same number
  const [off] = again.service.calendar().calledOff;
  assert.equal(off.canUndo, false);
  assert.throws(() => again.visit("undo", off.id), /booked another time/);
});

test("when they write again they are told once, first, and can book again", async () => {
  const c = setup();
  const lead = await c.booked();
  c.visit("cancel");
  assert.match(await c.say(lead, "ok see you friday!"), new RegExp(`${CALLED_OFF.source}If you'd still like a visit, pick a new time\\. We have openings: 1\\)`));
  assert.match(await c.say(lead, "friday at 10"), /^Book Fri, Nov 13, 10:00 AM\? Reply YES/);
  assert.match(await c.say(lead, "yes"), /^You're booked for Fri, Nov 13, 10:00 AM!/);
  assert.equal(c.service.bookingList().length, 1);
  c.visit("cancel", c.service.bookingList()[0].id);
  assert.match(await c.say(lead, "thanks"), CALLED_OFF, "the new one is news again");
});

test("whatever they write first, nothing in the reply takes the visit for granted", async () => {
  for (const [text, status = "contacted"] of [["are you still coming friday?"], ["what time are you coming"], ["is my appointment still on"], ["cancel"], ["cancel my appointment", "needs_human"], ["running late", "needs_human"], ["can we move it to thursday"], ["2"], ["1"], ["yes"], ["415 oak dr"], ["water is pouring through my ceiling", "needs_human"], ["call me", "needs_human"], ["never mind i found someone", "not_a_fit"], ["STOP", "opted_out"]]) {
    const c = setup();
    const lead = await c.booked();
    c.visit("cancel");
    const reply = await c.say(lead, text);
    assert.match(reply, CALLED_OFF, text);
    assert.doesNotMatch(reply, /see you|you're booked|still down for|Your visit is/i, text);
    assert.equal(c.shown(lead).status, status, text);
    assert.equal(c.service.bookingList().length, 0, text);
  }
});

test("past the message limit nothing is lost: the news goes with the next reply there is", async () => {
  const c = setup({ business: { ...roofer, limits: { messagesPerLead: 2 } } });
  const lead = await c.booked();
  c.visit("cancel");
  assert.equal(await c.say(lead, "see you friday"), null);
  assert.equal(c.service.calendar().calledOff.length, 1, "still not told");
  assert.match(await c.say(lead, "water is pouring through my ceiling"), new RegExp(`${CALLED_OFF.source}That sounds urgent`));
});

test("a visit booked on the web is only spoken of to that conversation, or to the phone itself", async () => {
  const sent = [];
  const c = setup({ business: { ...roofer, smsNumber: "+15550104400" }, sms: async (m) => { sent.push(m); return { sent: true }; } });
  await c.booked();
  c.visit("cancel");
  assert.equal(sent.length, 0, "cancelling texts nobody");
  const stranger = await c.request({ name: "Someone else" });
  assert.doesNotMatch(await c.say(stranger, "is my visit still on"), /called off/);
  const { reply } = await c.service.inboundSms({ from: "+19105550123", body: "see you friday" });
  assert.match(reply, CALLED_OFF);
  assert.doesNotMatch((await c.service.inboundSms({ from: "+19105550123", body: "ok" })).reply, /called off/);
});

test("the AI knows the days off, and that a visit was called off", async () => {
  assert.equal(buildSystemPrompt(roofer), buildSystemPrompt(roofer, []));
  const seen = [];
  const client = { beta: { messages: { create: async (body) => { seen.push(structuredClone(body)); return { stop_reason: "end_turn", content: [{ type: "text", text: "Sure!" }] }; } } } };
  const c = setup({ agent: new ClaudeAgent({ client }) });
  const lead = await c.request();
  runTool("book_appointment", { slot: `${FRI} 10:00`, service: "Leak repair", notes: "" }, c.service.ctx(lead, []));
  c.block("2026-11-12", FRI);
  c.visit("cancel");
  assert.match(await c.say(lead, "see you friday"), new RegExp(`${CALLED_OFF.source}Sure!`));
  assert.match(seen.at(-1).system[0].text, /Days off .*: Thu, Nov 12 to Fri, Nov 13/);
  assert.match(seen.at(-1).messages.at(-2).content, /^\[Office note\] .*Fri, Nov 13, 10:00 AM/);
  assert.equal(seen.at(-1).messages.at(-1).content, "see you friday");
});

test("requests and visits from when the business was a demo can't be changed", async () => {
  const store = new Store(null);
  const trial = setup({ store, business: { ...roofer, demo: true } });
  await trial.booked();
  const live = setup({ store });
  assert.throws(() => live.visit("cancel", trial.only().id), (err) => err.status === 404);
});

// ---- the routes

test("http: only the owner of that business, or the operator, and only what makes sense", async () => {
  const store = new Store(null);
  const other = { ...roofer, id: "other-roofing", name: "Other Roofing" };
  const services = buildServices({ businesses: new Map([[roofer.id, roofer], [other.id, other]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now: () => new Date(MONDAY) });
  const mine = services.get(roofer.id);
  const { lead } = await mine.intake({ name: "Pat", phone: "9105550123" });
  await mine.message(lead.id, "1");
  const [{ id }] = mine.bookingList();
  const { key } = changeOwnerLink(mine.store, "create");
  const { key: otherKey } = changeOwnerLink(services.get(other.id).store, "create");
  const server = createServer({ services, defaultId: roofer.id, env: { ADMIN_TOKEN: "x" } }).listen(0);
  try {
    const call = async (route, body, { as = key, business = roofer.id, type = "application/json" } = {}) => {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api/b/${business}/admin/${route}`, { method: body ? "POST" : "GET", headers: { ...(as && { authorization: `Bearer ${as}` }), ...(body && { "content-type": type }) }, body: body && JSON.stringify(body) });
      return [r.status, await r.json()];
    };
    for (const [route, body] of [["calendar"], ["days-off", { action: "block", from: TUE }], ["visit", { id, action: "cancel" }]]) {
      assert.equal((await call(route, body, { as: null }))[0], 401, route);
      assert.equal((await call(route, body, { as: otherKey }))[0], 401, route);
    }
    assert.equal((await call("visit", { id, action: "cancel" }, { as: otherKey, business: other.id }))[0], 404, "another business's visit");
    assert.equal((await call("visit", { id, action: "cancel" }, { type: "text/plain" }))[0], 415);
    for (const bad of [{}, { action: "block" }, { action: "block", from: 5 }, { action: "block", from: "2026-02-30" }, { action: "block", from: "2026-13-01" }, { action: "block", from: "tomorrow" }, { action: "block", from: FRI, to: TUE }, { action: "wipe", from: FRI }, { from: FRI }, []]) {
      assert.equal((await call("days-off", bad))[0], 400, JSON.stringify(bad));
    }
    for (const bad of [{}, { id }, { action: "cancel" }, { id: 5, action: "cancel" }, { id, action: "delete" }]) assert.equal((await call("visit", bad))[0], 400, JSON.stringify(bad));
    assert.deepEqual([mine.bookingList().length, mine.calendar().daysOff], [1, []], "nothing changed so far");

    const [status, calendar] = await call("days-off", { action: "block", from: TUE, to: "" });
    assert.deepEqual([status, calendar.daysOff, calendar.closedDays, calendar.lastDay], [200, [{ from: TUE, to: TUE }], ["sun", "sat"], "2027-11-09"]);
    assert.equal((await call("days-off", { action: "block", from: FRI }, { as: "x" }))[0], 200, "the operator");
    assert.equal((await call("days-off", { action: "remove", from: TUE, to: TUE }))[0], 200);

    const both = await Promise.all([call("visit", { id, action: "cancel" }), call("visit", { id, action: "cancel" })]);
    assert.deepEqual(both.map(([s]) => s).sort(), [200, 409]);
    const now = await call("calendar");
    assert.equal(now[1].calledOff[0].id, id);
    assert.ok(!JSON.stringify([now, both]).includes(lead.id), "the id that opens the chat stays inside");
  } finally { server.close(); }
});
