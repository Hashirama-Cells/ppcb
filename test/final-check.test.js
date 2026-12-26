// The last round before a first client: one business can't take what the others need, what fails is undone, and nobody
// who still has to hear something is forgotten.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { ClaudeAgent, FallbackAgent, ScriptedAgent } from "../src/agent.js";
import { alertRoom } from "../src/alerts.js";
import { changeOwnerLink } from "../src/auth.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { firstName, phonesIn, showPhone } from "../src/reading.js";
import { buildServices, webhookNotify } from "../src/server.js";
import { createSetupChecker } from "../src/setup.js";
import { Store } from "../src/store.js";
import { leadName, openHandoffs } from "../src/tools.js";

const roofer = { ...loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json")), demo: false };
const WITH_TEXTS = { ...roofer, smsNumber: "+15550104400" };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WEDNESDAY = Date.parse("2026-11-11T14:00:00Z"); // 9 AM in New York
const URGENT = "water is pouring through my ceiling";
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-")), "db.json");
const visitor = (key) => ({ key, block: null });

function setup({ business = roofer, store = new Store(null), agent = new ScriptedAgent(), smsEnabled = false, env = {}, at = WEDNESDAY } = {}) {
  const clock = { t: at };
  const sent = [];
  const svc = buildServices({ businesses: new Map([[business.id, business]]), store, agent, notify: async () => {}, sms: async (m) => { sent.push(m); return { sent: true }; }, smsEnabled, env, now: () => new Date(clock.t) }).get(business.id);
  let n = 0;
  return {
    svc, store, sent, clock,
    form: async (fields = {}, options) => (await svc.intake({ name: "Pat Jones", phone: `910555${1000 + n++}`, service: "Roof repair", message: "", ...fields }, options)),
    shown: (lead) => svc.leadList().find((l) => l.id === leadName(lead.id)),
  };
}

// ---- alerts

test("a flood at one business leaves the others their alerts, and its own emergencies still ring", () => {
  const room = alertRoom();
  const [busy, calm] = [{ id: "busy", demo: false }, { id: "calm", demo: false }];
  const start = Date.now();
  let sent = 0;
  for (let i = 0; i < 400; i++) if (room.has(busy, "emergency", start + i * 1000)) { room.add("busy", start + i * 1000, "emergency"); sent++; }
  assert.ok(sent >= 100 && sent <= 160, `${sent}`);
  const now = start + 10 * MINUTE;
  for (const share of ["emergency", "other", "later"]) assert.ok(room.has(calm, share, now), share);
  assert.ok(room.has(busy, "emergency", now + 40 * MINUTE), "together, every half hour");
  for (let i = 0; i < 30; i++) { assert.ok(room.has(calm, "emergency", now)); room.add("calm", now, "emergency"); }
});

async function withAlerts(t, options = {}) {
  const got = [];
  const server = http.createServer((req, res) => { let body = ""; req.on("data", (d) => { body += d; }).on("end", () => { got.push(JSON.parse(body)); res.end("{}"); }); }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  t.mock.timers.enable({ apis: ["Date"], now: options.at || WEDNESDAY });
  const a = setup({ ...options, env: { NTFY_URL: `http://127.0.0.1:${server.address().port}` } });
  a.svc.now = a.svc.phoneAlerts.now = () => new Date();
  const settled = async () => { while (a.svc.background.size) await Promise.all(a.svc.background); };
  a.svc.phoneAlerts.changeChannel("create");
  await a.svc.phoneAlerts.setUp("test");
  await a.svc.phoneAlerts.setUp("confirm");
  await settled();
  got.length = 0;
  return { ...a, got, settled, titles: () => got.map((x) => x.title), goTo: async (iso) => { t.mock.timers.setTime(Date.parse(iso)); await a.svc.check(); await settled(); } };
}

test("a cancelled visit nobody phoned about is reminded of once, stays on his page and shows on the dashboard", async (t) => {
  const a = await withAlerts(t);
  const { lead } = await a.form({ name: "Bea Long" });
  await a.svc.message(lead.id, "thursday at 10");
  assert.match((await a.svc.message(lead.id, "yes")).reply, /You're booked for Thu, Nov 12/);
  await a.goTo("2026-11-11T14:05:00Z");
  const { id } = a.svc.store.listBookings()[0];
  a.svc.changeVisit({ id, action: "cancel" });
  a.got.length = 0;
  await a.goTo("2026-11-11T15:00:00Z");
  assert.deepEqual(a.titles(), []);
  await a.goTo("2026-11-11T16:30:00Z");
  assert.deepEqual(a.titles(), ["Bea doesn't know yet"]);
  await a.goTo("2026-11-12T13:00:00Z");
  assert.equal(a.got.length, 1, "once");
  await a.goTo("2026-11-13T13:00:00Z");
  assert.deepEqual([a.svc.calendar().calledOff.length, a.shown(lead).statusWords, a.svc.stats().needsHuman], [1, ["Cancelled, not told yet"], 1], "also after its day");
  a.svc.changeVisit({ id, action: "called" });
  assert.deepEqual([a.svc.calendar().calledOff.length, a.svc.stats().needsHuman], [0, 0]);
});

test("cancelled late in the day: the reminder comes on the morning of the visit, and none once he called", async (t) => {
  const a = await withAlerts(t, { at: Date.parse("2026-11-11T21:30:00Z") });
  const ids = [];
  for (const [name, time] of [["Bea Long", "thursday at 10"], ["Fay Open", "thursday at 2"]]) {
    const { lead } = await a.form({ name });
    await a.svc.message(lead.id, time);
    await a.svc.message(lead.id, "yes");
    ids.push(a.svc.store.listBookings().find((b) => b.leadId === lead.id).id);
  }
  for (const id of ids) a.svc.changeVisit({ id, action: "cancel" });
  a.svc.changeVisit({ id: ids[1], action: "called" });
  await a.settled();
  a.got.length = 0;
  await a.goTo("2026-11-12T03:00:00Z");
  assert.ok(!a.titles().some((x) => /know yet/.test(x)));
  await a.goTo("2026-11-12T12:05:00Z");
  assert.deepEqual(a.titles().filter((x) => /know yet/.test(x)), ["Bea doesn't know yet"]);
});

test("a missed emergency on Friday evening is reminded of the same evening, a late one in the morning", async (t) => {
  const a = await withAlerts(t, { at: Date.parse("2026-11-13T21:40:00Z") });
  await a.form({ name: "Ed Hill", message: URGENT });
  await a.form({ name: "Uma Reed", message: "please call me" });
  await a.settled();
  a.got.length = 0;
  await a.goTo("2026-11-13T23:45:00Z");
  assert.deepEqual(a.titles(), ["Emergency, still waiting: Ed"]);
  t.mock.timers.setTime(Date.parse("2026-11-14T02:30:00Z"));
  await a.form({ name: "Lou Webb", message: URGENT });
  await a.settled();
  a.got.length = 0;
  await a.goTo("2026-11-14T06:00:00Z");
  assert.deepEqual(a.titles(), [], "not at night");
  await a.goTo("2026-11-14T12:05:00Z");
  assert.deepEqual(a.titles(), ["Emergency, still waiting: Lou"]);
});

// ---- what fails is undone

test("what the owner changes is on the disk or didn't happen", async (t) => {
  t.mock.method(console, "log", () => {});
  const store = new Store(tmpFile());
  const a = setup({ store });
  const { file } = store;
  const { lead } = await a.form({ message: "please call me" });
  await a.svc.message(lead.id, "1");
  const { id } = a.svc.store.listBookings()[0];
  const { needs: [need] } = a.shown(lead);
  const { hash } = (changeOwnerLink(a.svc.store, "create"), a.svc.store.settings().ownerKey);
  const memory = () => JSON.stringify(store.data);
  const before = memory();
  store.file = "/dev/null/db.json";
  for (const change of [
    () => a.svc.changeVisit({ id, action: "cancel" }), () => a.svc.handled({ leadId: leadName(lead.id), handoffs: [need.name] }),
    () => a.svc.changeDaysOff({ action: "block", from: "2026-11-13", to: "2026-11-13" }), () => changeOwnerLink(a.svc.store, "replace"),
  ]) {
    assert.throws(change, { code: "EEXIST" });
    assert.equal(memory(), before);
  }
  store.file = file;
  assert.equal(a.svc.store.settings().ownerKey.hash, hash);
  a.svc.changeVisit({ id, action: "cancel" });
  assert.ok(JSON.parse(fs.readFileSync(file, "utf8")).bookings[0].cancelledAt, "and the second try works");
});

// ---- the AI and its backup

const says = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const uses = (input) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "book_appointment", input }] });
function withAi(answers, options) {
  const asked = [];
  const create = async ({ messages }) => {
    asked.push(structuredClone(messages));
    const next = answers.shift();
    if (!next) throw new Error("529 overloaded");
    return next;
  };
  return { ...setup({ agent: new FallbackAgent(new ClaudeAgent({ client: { beta: { messages: { create } } } })), ...options }), asked };
}

test("the AI knows what was booked with a button, and the address sent next is kept", async (t) => {
  t.mock.method(console, "error", () => {});
  const a = withAi([null, says("Got it, see you then!")]);
  const { lead, choices } = await a.form({ message: "roof repair" });
  const { reply } = await a.svc.message(lead.id, "Mon", { choice: choices.options[0].choice });
  assert.match(reply, /You're booked for .* What's the street address/);
  await a.svc.message(lead.id, "12 Oak Street, Raeford");
  assert.equal(a.svc.store.listBookings()[0].address, "12 Oak Street, Raeford");
  assert.ok(a.asked.at(-1).some((m) => m.role === "assistant" && m.content === reply));
});

test("booked by the AI, and then its next call fails or is refused: the customer hears the time", async (t) => {
  t.mock.method(console, "error", () => {});
  for (const after of [null, { stop_reason: "refusal", content: [] }]) {
    const a = withAi([says("Hi! We have Thursday at 10."), uses({ slot: "2026-11-12 10:00", service: "Roof repair", notes: "" }), after]);
    const { lead } = await a.form();
    const { reply } = await a.svc.message(lead.id, "2 please");
    assert.match(reply, /^You're booked for Thu, Nov 12, 10:00 AM!/);
    assert.ok(!openHandoffs(a.svc.store.getLead(lead.id), "reschedule").length);
    assert.equal(a.svc.store.getLead(lead.id).apiMessages.at(-1).content, reply);
  }
});

test("a phone number the model made up isn't passed on", async () => {
  const reply = async (text) => (await withAi([says(text)]).form({ phone: "9105550123" })).reply;
  assert.equal(await reply("We can help. Call us at (910) 555-9999 now. Which day suits you?"), "We can help. Which day suits you?");
  for (const fine of [`Call us at ${roofer.phone}.`, "We'll call you at 910-555-0123."]) assert.equal(await reply(fine), fine);
});

// ---- texts

test("START after STOP by text brings the answers back, for the phone that sent it only", async () => {
  const a = setup({ business: WITH_TEXTS, smsEnabled: true });
  const text = async (body, from = "+19105550123") => (await a.svc.inboundSms({ from, body })).reply;
  await text("need roof repair");
  assert.match(await text("STOP"), /unsubscribed/);
  assert.equal(await text("i want to start over"), null);
  assert.equal(await text("START"), "You'll get our messages again. Reply STOP to end them. How can Sample Roofing Co help?");
  assert.match(await text("i need my roof looked at after all"), /We have openings/);
  assert.match(await text("STOP"), /unsubscribed/);
  assert.match(await text("Unstop."), /again/);

  const web = setup();
  const { lead } = await web.form();
  await web.svc.message(lead.id, "STOP");
  assert.equal((await web.svc.message(lead.id, "START")).reply, null, "typed on the web it proves nothing");
});

test("what a form says isn't read out to a phone as something it could open", async () => {
  const a = setup({ business: WITH_TEXTS, smsEnabled: true });
  await a.form({ phone: "9105550123 evil-prize.com/win", smsConsent: true, address: "12 Oak St evil-prize.com/win", message: "please call me" });
  await a.svc.inboundSms({ from: "+19105550123", body: "1" });
  assert.equal(a.svc.bookingList().length, 1);
  assert.ok(a.sent.length >= 2);
  assert.doesNotMatch(a.sent.map((m) => m.body).join("\n"), /evil/);
  assert.match(a.sent[0].body, /call you at \(910\) 555-0123\./);
});

test("names, numbers and room words are read the way people write them", () => {
  assert.deepEqual(["Mrs. Adele Whitley", "Mr Whitley", "Dr.", "Rev. John Paul Smith", "Missy Hall"].map((name) => firstName({ name })), ["Adele", "Mr Whitley", "", "John", "Missy"]);
  assert.deepEqual(["+19105550123", "910.555.0123", "1 (910) 555-0123", "call me"].map(showPhone), ["(910) 555-0123", "(910) 555-0123", "(910) 555-0123", "call me"]);
  assert.deepEqual(phonesIn("old 910 555 0123, new (910)555-0124 or 1-910-555-0124, order 12345678901234"), ["+19105550123", "+19105550124"]);
});

// ---- a break: live, then a demo again

test("during a break nobody who came before it is booked as a trial, and the form of an open page is turned away", async () => {
  const store = new Store(null);
  const live = setup({ store });
  const { lead } = await live.form({ name: "Bea Long" });
  const paused = setup({ store, business: { ...roofer, demo: true } });
  const { reply } = await paused.svc.message(lead.id, "1");
  assert.match(reply, /can't be booked here right now.*Please call \(555\) 010-4400/);
  assert.equal(store.data.bookings.length, 0);
  assert.equal(paused.svc.about().isPaused, true);
  await assert.rejects(paused.form({ name: "Fay Open", fromCustomerPage: true }), (err) => err.status === 409 && /call \(555\) 010-4400/.test(err.message));
  const trial = await paused.form({ name: "Tim Trial" });
  await paused.svc.message(trial.lead.id, "1");
  assert.deepEqual([paused.svc.bookingList().length, paused.shown(trial.lead).isTrial, paused.shown(lead).isTrial], [1, true, false], "trying it out works as always");
  const again = setup({ store });
  assert.deepEqual(again.shown(lead).needs.map((n) => n.kind), ["other"], "on his list when he goes on");
  assert.equal(again.svc.about().isPaused, undefined);
});

// ---- strangers

test("one sender can't fill the file, and an emergency is kept in full", async () => {
  const a = setup();
  const long = "ж".repeat(990);
  const { lead } = await a.form({ message: long }, { visitor: visitor("9.9.9.9") });
  for (let i = 0; i < 29; i++) await a.svc.message(lead.id, `${i} ${long}`, { visitor: visitor("9.9.9.9") });
  const { lead: second } = await a.form({}, { visitor: visitor("9.9.9.9") });
  for (let i = 0; i < 29; i++) await a.svc.message(second.id, `${i} ${long}`, { visitor: visitor("9.9.9.9") });
  const last = () => a.svc.store.getLead(second.id).transcript.findLast((x) => x.role === "lead").text;
  assert.equal(last().length, 103);
  const urgent = `${URGENT} ${"and it is getting worse ".repeat(10)}`.trim();
  await a.svc.message(second.id, urgent, { visitor: visitor("9.9.9.9") });
  assert.equal(last(), urgent);
  for (let i = 0; i < 25; i++) await a.form({ message: long.repeat(2) }, { visitor: visitor("9.9.9.9") });
  const extra = store(a).filter((l) => l.extra === "visitor");
  assert.ok(extra.length && extra.every((l) => l.message.length <= 300 && !l.apiMessages.length));
});
const store = (a) => a.svc.store.listLeads();

test("past a number of visits a day booked on the web the owner confirms the rest", async () => {
  const a = setup({ business: { ...roofer, limits: { webVisitsPerDay: 2 } } });
  const replies = [];
  for (let i = 0; i < 3; i++) {
    const { lead } = await a.form({}, { visitor: visitor(`9.9.9.${i}`) });
    replies.push((await a.svc.message(lead.id, "1", { visitor: visitor(`9.9.9.${i}`) })).reply);
  }
  assert.match(replies[1], /^You're booked/);
  assert.match(replies[2], /^Thanks! I've passed .* someone will call you to confirm it/);
  assert.equal(a.svc.bookingList().length, 2);
});

test("no message takes long because of its pattern", async () => {
  const a = setup();
  const lead = a.svc.store.createLead({ name: "Pat", phone: "9105550123" });
  for (const piece of ["0/", "7/", "nov 7 ", "10 works ", "coming thru the light ", "can i cancel my ", "910 555 ", "you can stop "]) {
    const text = piece.repeat(4000 / piece.length);
    const once = async () => { const started = performance.now(); await new ScriptedAgent().respond(a.svc.ctx(lead, []), text); return performance.now() - started; };
    const best = Math.min(await once(), await once(), await once());
    assert.ok(best < 60, `${piece}: ${Math.round(best)} ms`);
  }
});

test("neither the webhook nor the log holds the id that opens a customer's chat", async (t) => {
  const lines = [];
  t.mock.method(console, "log", (line) => lines.push(line));
  let body;
  t.mock.method(globalThis, "fetch", async (_, options) => { body = options.body; return new Response("ok"); });
  process.env.NOTIFY_WEBHOOK_URL = "http://127.0.0.1:1/hook";
  t.after(() => { delete process.env.NOTIFY_WEBHOOK_URL; });
  const event = { type: "booking.created", lead: { id: "secret-id", name: "Pat" }, booking: { id: "b1", leadId: "secret-id" } };
  await webhookNotify(event);
  assert.doesNotMatch(body + lines.join(), /secret-id/);
  assert.deepEqual([JSON.parse(body).lead.id, JSON.parse(body).booking.leadId, event.lead.id], [leadName("secret-id"), leadName("secret-id"), "secret-id"]);
});

test("the checklist says when the data file gets large", async () => {
  const dataFile = tmpFile();
  const check = async (bytes) => {
    fs.writeFileSync(dataFile, "");
    fs.truncateSync(dataFile, bytes);
    const { checks } = await createSetupChecker({ env: { ADMIN_TOKEN: "x".repeat(24) }, services: new Map(), dataFile })();
    return checks.find((c) => c.label === "Size of the data file")?.status;
  };
  assert.deepEqual([await check(1000), await check(26_000_000), await check(61_000_000)], [undefined, "warn", "error"]);
});
