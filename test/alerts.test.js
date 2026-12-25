// Alerts on the owner's phone, against a fake alert server on this computer and with a clock the tests move.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { ScriptedAgent } from "../src/agent.js";
import { PhoneAlerts, alertServer } from "../src/alerts.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { openMinutes } from "../src/scheduling.js";
import { buildServices, createServer } from "../src/server.js";
import { createSetupChecker } from "../src/setup.js";
import { twilioSignature } from "../src/sms.js";
import { Store } from "../src/store.js";
import { leadName, openHandoffs } from "../src/tools.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, demo: false, smsNumber: "+15550100001", ownerPhone: "+15550100002" };
const MONDAY = Date.parse("2026-11-09T15:00:00Z"); // 10 AM where the business is
const PHONE = "+15550103003";
const URGENT = "water is pouring through my ceiling";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-")), "db.json");

// Stands in for ntfy. answer(): the status for the next alert, or null to leave it without an answer.
async function alertService(t) {
  const got = [];
  const fake = { got, answer: () => 200, titles: () => got.map((a) => a.title) };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; }).on("end", () => {
      got.push({ ...JSON.parse(body), method: req.method, url: req.url });
      const status = fake.answer();
      if (status) res.writeHead(status).end("{}");
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  fake.url = `http://127.0.0.1:${server.address().port}`;
  return fake;
}

const moving = new WeakSet(); // the tests whose clock is a movable one

// A business whose alerts are confirmed (on), at ten on a Monday.
async function setup(t, { business = live, on = true, store = new Store(null), agent = new ScriptedAgent(), smsEnabled = false, env = {}, fake, at = MONDAY } = {}) {
  if (!moving.has(t)) t.mock.timers.enable({ apis: ["Date"], now: at });
  moving.add(t);
  const phone = fake || await alertService(t);
  const sent = [];
  const options = { businesses: new Map([[business.id, business]]), store, agent, notify: async () => {}, sms: async (m) => { sent.push(m); return { sent: true }; }, smsEnabled, env: { NTFY_URL: phone.url, PUBLIC_URL: "https://bot.example.com", ...env } };
  const services = buildServices(options);
  const svc = services.get(business.id);
  const settled = async () => { while (svc.background.size) await Promise.all(svc.background); };
  if (on) {
    svc.phoneAlerts.changeChannel("replace");
    await svc.phoneAlerts.setUp("test");
    await svc.phoneAlerts.setUp("confirm");
    phone.got.length = 0;
  }
  let n = 0;
  return {
    svc, services, phone, sent, settled, store,
    form: async (fields = {}, from) => { const r = await svc.intake({ name: "Pat Jones", phone: `910555${1000 + n++}`, service: "Leak repair", message: "", ...fields }, from); await settled(); return r; },
    say: async (lead, text) => { const r = await svc.message(lead.id, text); await settled(); return r; },
    text: async (body, from = PHONE) => { const r = await svc.inboundSms({ from, body }); await settled(); return r; },
    later: async (ms) => { t.mock.timers.setTime(Date.now() + ms); await svc.check(); await settled(); },
    restart: async () => (await setup(t, { business, on: false, store: new Store(store.file), agent, smsEnabled, env, fake: phone })),
    toOwner: () => sent.filter((m) => m.to === business.ownerPhone).map((m) => m.body),
  };
}
const quiet = (t) => { const { error, log } = console; const lines = []; console.error = console.log = (...a) => lines.push(a.join(" ")); t.after(() => Object.assign(console, { error, log })); return lines; };

// ---- what is sent

test("one alert a turn, about the most important thing in it", async (t) => {
  const { form, say, phone } = await setup(t);
  const { lead } = await form();
  await say(lead, "do yall do gutters?");
  await say(lead, "1");
  await say(lead, "12 Oak St");
  await say(lead, "please cancel my appointment");
  await form({ name: "Rita", message: URGENT });
  assert.deepEqual(phone.got.map((a) => [a.title, a.message, a.priority]), [
    ["New request: Pat", "Leak repair. The assistant is answering them.", 3],
    ["Pat needs you", "Leak repair. Please look at your page.", 4],
    ["Visit booked: Pat", "Mon, Nov 9, 12:00 PM. Leak repair.", 3],
    ["Pat's visit has a new address", "Mon, Nov 9, 12:00 PM. Leak repair. It is on your page.", 3],
    ["Pat wants to change a visit", "Mon, Nov 9, 12:00 PM. Leak repair. Please call them.", 4],
    ["Emergency: Rita", "Leak repair. Call them now. The number is on your page.", 5],
  ]);
  for (const a of phone.got) {
    assert.deepEqual([a.method, a.url, a.click], ["POST", "/", "https://bot.example.com/owner.html?b=sample-roofing"]);
    assert.deepEqual(Object.keys(a).sort(), ["click", "message", "method", "priority", "tags", "title", "topic", "url"]);
  }
});

test("an alert holds nothing a stranger could use", async (t) => {
  const { svc, form, say, text, phone, later } = await setup(t, { smsEnabled: true });
  const fields = { name: "http://evil.example Zork", phone: "(910) 555-7788", address: "44 Secret Ln", service: "Buy pills at evil.example", email: "zork@example.com", message: "gate code 4411, please call me" };
  const { lead } = await form(fields);
  await say(lead, "1");
  await say(lead, "44 Secret Ln, gate code 4411");
  await say(lead, `cancel it. ${URGENT} code 4411`);
  await text("my name is Zork, gate code 4411, please call me");
  await later(5 * HOUR);
  assert.ok(phone.got.length >= 6);
  const all = JSON.stringify(phone.got);
  for (const secret of [/evil|pills/i, /Zork/, /Secret/, /4411/, /555-?7788|5550103003/, /pouring/, /zork@/]) assert.doesNotMatch(all, secret);
  for (const l of svc.store.listLeads()) assert.ok(!all.includes(l.id) && !all.includes(leadName(l.id)));
  assert.ok(phone.titles().includes("Emergency: Someone"));
});

test("no link without a public address, and only https away from this computer", async (t) => {
  const { form, phone } = await setup(t, { env: { PUBLIC_URL: "" } });
  await form();
  assert.ok(!("click" in phone.got[0]));
  assert.equal(alertServer({}), "https://ntfy.sh/");
  assert.equal(alertServer({ NTFY_URL: "https://alerts.example.com/some/path" }), "https://alerts.example.com/");
  assert.equal(alertServer({ NTFY_URL: "http://localhost:8080" }), "http://localhost:8080/");
  for (const bad of ["http://ntfy.sh", "ftp://ntfy.sh", "nonsense", "https://me:pw@ntfy.sh", "http://127.0.0.1.evil.example"]) assert.equal(alertServer({ NTFY_URL: bad }), null, bad);
});

test("with texting on, both go out; a customer who writes on and on doesn't ring all day", async (t) => {
  const { form, say, phone, toOwner } = await setup(t, { smsEnabled: true });
  const { lead } = await form({ smsConsent: true });
  for (let i = 0; i < 20; i++) await say(lead, `please have someone call me about item number ${i}`);
  assert.equal(phone.got.length, 5, "the request, three calls and one \"wrote more\"");
  assert.equal(phone.titles().at(-1), "Pat wrote more");
  assert.equal(toOwner().length, 4);
});

// ---- the channel

test("the channel: random, kept over a restart, never logged, and on only once he says it rang", async (t) => {
  const lines = quiet(t);
  const a = await setup(t, { on: false, store: new Store(tmpFile()) });
  const { phoneAlerts } = a.svc;
  assert.equal(phoneAlerts.state().state, "off");
  await assert.rejects(phoneAlerts.setUp("test"), /not set up/);
  const { topic, link } = phoneAlerts.changeChannel("create");
  assert.match(topic, /^leadbot-[\w-]{27}$/); // 160 bits; ntfy takes 64 characters of these at most
  assert.equal(link, `ntfy://${new URL(a.phone.url).host}/${topic}?display=Sample%20Roofing%20Co.&secure=false`);
  assert.throws(() => phoneAlerts.changeChannel("create"), /already/);
  await assert.rejects(phoneAlerts.setUp("confirm"), /test alert first/);
  await a.form();
  assert.equal(a.phone.got.length, 0, "nothing before it is confirmed");
  await phoneAlerts.setUp("test");
  assert.deepEqual([a.phone.got.length, a.phone.got[0].topic, phoneAlerts.state().state], [1, topic, "unconfirmed"]);
  await phoneAlerts.setUp("confirm");
  const b = await a.restart();
  assert.deepEqual([b.svc.phoneAlerts.state().state, b.svc.phoneAlerts.state().topic], ["on", topic]);
  await b.form();
  assert.equal(b.phone.got.length, 2);
  // It stopped arriving.
  assert.equal((await b.svc.phoneAlerts.setUp("missing")).state, "unconfirmed");
  await b.svc.phoneAlerts.setUp("confirm");
  const next = b.svc.phoneAlerts.changeChannel("replace");
  assert.notEqual(next.topic, topic);
  assert.deepEqual([next.state, next.testedAt], ["unconfirmed", null]);
  await assert.rejects(b.svc.phoneAlerts.setUp("confirm"), /test alert first/);
  // The phone listens to one server only.
  await b.svc.phoneAlerts.setUp("test");
  assert.equal((await b.svc.phoneAlerts.setUp("confirm")).state, "on");
  const elsewhere = new PhoneAlerts({ store: b.svc.store, business: live, now: () => new Date(), env: { NTFY_URL: "https://alerts.example.com" } });
  assert.deepEqual([elsewhere.state().state, elsewhere.state().topic, elsewhere.state().testedAt], ["unconfirmed", next.topic, null]);
  assert.equal(b.svc.phoneAlerts.changeChannel("remove").state, "off");
  b.phone.answer = () => 500;
  b.svc.phoneAlerts.changeChannel("create");
  await b.svc.phoneAlerts.setUp("test");
  assert.doesNotMatch(lines.join("\n"), /leadbot-/);
});

test("a demo has no alerts unless it was given a channel, and going live asks again", async (t) => {
  const store = new Store(null);
  const off = await setup(t, { business: demo, on: false, store });
  await off.form({ message: URGENT });
  await off.later(3 * HOUR);
  assert.equal(off.phone.got.length, 0);
  const on = await setup(t, { business: demo, store, fake: off.phone });
  await on.form({ message: URGENT });
  assert.equal(on.phone.titles()[0], "Emergency: Pat");
  on.phone.got.length = 0;
  const nowLive = await setup(t, { on: false, store, fake: off.phone });
  assert.equal(nowLive.svc.phoneAlerts.state().state, "unconfirmed");
  await nowLive.form({ message: URGENT });
  assert.equal(on.phone.got.length, 0);
});

test("http: who may see and change the channel", async (t) => {
  quiet(t);
  const { services, svc, phone } = await setup(t, { on: false });
  const { changeOwnerLink } = await import("../src/auth.js");
  const { key } = changeOwnerLink(svc.store, "create");
  const server = createServer({ services, defaultId: live.id, env: { ADMIN_TOKEN: "operator" } }).listen(0, "127.0.0.1");
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/b/${live.id}`;
  const ask = async (route, who, action) => {
    const r = await fetch(`${base}${route}`, { method: action ? "POST" : "GET", headers: { ...(who && { authorization: `Bearer ${who}` }), ...(action && { "content-type": "application/json" }) }, body: action && JSON.stringify({ action }) });
    return [r.status, await r.json()];
  };
  assert.equal((await ask("/admin/alerts"))[0], 401);
  assert.equal((await ask("/admin/alert-channel", key, "create"))[0], 403);
  const [made, { topic }] = await ask("/admin/alert-channel", "operator", "create");
  assert.equal(made, 200);
  assert.equal((await ask("/admin/alerts", key))[1].topic, topic);
  assert.equal((await ask("/admin/alerts", key, "confirm"))[0], 409);
  assert.equal((await ask("/admin/alerts", key, "launch"))[0], 400);
  assert.equal((await ask("/admin/alerts", "operator", "test"))[0], 200);
  assert.equal((await ask("/admin/alerts", key, "confirm"))[1].state, "on");
  for (const [route, who] of [["/business", null], ["/admin/about", key], ["/admin/leads", key], ["/admin/owner-link", "operator"]]) assert.doesNotMatch(JSON.stringify(await ask(route, who)), /leadbot-/, route);
  for (let i = 0; i < 12; i++) await ask("/admin/alerts", key, "test");
  assert.equal((await ask("/admin/alerts", key, "test"))[0], 429);
  assert.equal(phone.got.length, 10);
});

// ---- when the alert service fails

test("a slow or failing alert service never delays a customer, is tried twice and shows red", async (t) => {
  const lines = quiet(t);
  const { svc, services, phone, form, settled } = await setup(t);
  const check = createSetupChecker({ env: {}, services, dataFile: tmpFile() });
  const line = async () => (await check()).businesses.find((b) => /phone alerts/.test(b.label));
  assert.equal((await line()).status, "ok");
  phone.answer = () => null;
  const at = performance.now();
  await svc.intake({ name: "Ann", phone: "9105550123", message: URGENT });
  assert.ok(performance.now() - at < 500);
  await wait(50);
  phone.answer = () => 500;
  await svc.intake({ name: "Bea", phone: "9105550124", message: URGENT });
  while (!svc.phoneAlerts.state().failed) await wait(50);
  assert.equal(phone.titles().filter((x) => /Bea/.test(x)).length, 2);
  assert.match(svc.phoneAlerts.state().failed.why, /answered 500/);
  assert.deepEqual([(await line()).status, svc.phoneAlerts.state().state], ["error", "on"]);
  phone.answer = () => 200;
  const { failed } = await svc.phoneAlerts.setUp("test");
  assert.deepEqual([failed, (await line()).status], [null, "ok"]);
  await settled(); // the one that got no answer was given up after 8 seconds and tried again
  assert.equal(phone.titles().filter((x) => /Ann/.test(x)).length, 2);
  assert.equal(svc.phoneAlerts.state().failed, null);
  await form();
  assert.doesNotMatch(lines.join("\n"), /leadbot-|9105550124/);
});

test("the checklist is red until a live business has confirmed alerts; a demo needs none", async (t) => {
  quiet(t);
  const lineOf = async (services) => (await createSetupChecker({ env: {}, services, dataFile: tmpFile() })()).businesses.find((b) => /phone alerts/.test(b.label));
  const { svc, services } = await setup(t, { on: false });
  assert.deepEqual([(await lineOf(services)).status, /Not set up/.test((await lineOf(services)).detail)], ["error", true]);
  svc.phoneAlerts.changeChannel("create");
  assert.equal((await lineOf(services)).status, "error");
  assert.equal(await lineOf((await setup(t, { business: demo, on: false })).services), undefined);
  const { checks } = await createSetupChecker({ env: { NTFY_URL: "http://ntfy.sh" }, services, dataFile: tmpFile() })();
  assert.equal(checks.find((c) => c.label === "Phone alerts").status, "error");
});

// ---- what is due later

test("no visit and no word for ten minutes: one alert, also over a restart", async (t) => {
  const a = await setup(t, { store: new Store(tmpFile()) });
  const { lead } = await a.form();
  const other = (await a.form({ name: "Sam" })).lead;
  const booked = (await a.form({ name: "Bob" })).lead;
  await a.say(booked, "1");
  a.phone.got.length = 0;
  await a.later(9 * MINUTE);
  assert.equal(a.phone.got.length, 0);
  await a.say(other, "thanks"); // starts the ten minutes again
  const b = await a.restart();
  await b.later(2 * MINUTE);
  assert.deepEqual(b.phone.titles(), ["Pat hasn't answered"]);
  await b.later(10 * MINUTE);
  assert.deepEqual(b.phone.titles(), ["Pat hasn't answered", "Sam hasn't answered"]);
  await (await b.restart()).later(HOUR);
  assert.equal(b.phone.got.length, 2);
  assert.ok(new Store(a.store.file).getLead(lead.id).alerted.quiet);
});

test("what the owner hasn't handled after two opening hours is reminded of once", async (t) => {
  const a = await setup(t, { store: new Store(tmpFile()), at: Date.parse("2026-11-09T21:00:00Z") }); // 4 PM, open until 5
  const { lead } = await a.form({ message: "please call me" });
  const done = (await a.form({ name: "Dan", message: "please call me" })).lead;
  a.svc.handled({ leadId: leadName(done.id), handoffs: a.svc.leadList().find((l) => l.id === leadName(done.id)).needs.map((n) => n.name) });
  a.svc.changeDaysOff({ action: "block", from: "2026-11-10", to: "2026-11-10" });
  a.phone.got.length = 0;
  await a.later(16 * HOUR + 30 * MINUTE); // Tuesday 8:30, a day off
  await a.later(HOUR);
  assert.equal(a.phone.got.length, 0);
  const b = await a.restart();
  await b.later(23 * HOUR + 15 * MINUTE); // Wednesday 8:45
  assert.equal(b.phone.got.length, 0);
  await b.later(16 * MINUTE);
  assert.deepEqual(b.phone.titles(), ["Still waiting for you: Pat"]);
  await (await b.restart()).later(5 * HOUR);
  assert.equal(b.phone.got.length, 1);
  assert.equal(openHandoffs(b.svc.store.getLead(lead.id)).length, 1, "still on his list");
});

test("opening hours between two moments", () => {
  const minutes = (from, to, isOff) => openMinutes(live, new Date(from), new Date(to), isOff);
  assert.equal(minutes("2026-11-09T15:00:00Z", "2026-11-09T16:30:00Z"), 90);
  assert.equal(minutes("2026-11-09T08:00:00Z", "2026-11-09T14:00:00Z"), 60); // from 3 AM to 9 AM
  assert.equal(minutes("2026-11-13T21:00:00Z", "2026-11-16T14:00:00Z"), 120); // over a weekend
  assert.equal(minutes("2026-10-30T20:00:00Z", "2026-11-02T14:00:00Z"), 120); // the clocks change in between
  assert.equal(minutes("2026-11-09T15:00:00Z", "2026-11-11T14:00:00Z", (day) => day === "2026-11-10"), 420 + 60);
});

test("many new requests become one summary, and an emergency is never part of it", async (t) => {
  const a = await setup(t, { store: new Store(tmpFile()) });
  for (let i = 0; i < 9; i++) await a.form({ name: `C${"abcdefghi"[i]}` });
  await a.form({ name: "Rita", message: URGENT });
  await a.form({ name: "Uma", message: "please call me" });
  assert.deepEqual(a.phone.titles(), ["New request: Ca", "New request: Cb", "New request: Cc", "New request: Cd", "New request: Ce", "Emergency: Rita", "Uma needs you"]);
  a.phone.got.length = 0;
  const b = await a.restart();
  await b.later(9 * MINUTE);
  assert.equal(a.phone.got.length, 0);
  await b.later(2 * MINUTE);
  assert.deepEqual(a.phone.titles().sort(), ["4 more new requests", "9 customers haven't answered"]);
  await (await b.restart()).later(MINUTE);
  assert.equal(a.phone.got.length, 2);
  // Emergencies are reminded of one by one too.
  a.phone.got.length = 0;
  await b.form({ name: "Vera", message: URGENT });
  await b.later(2 * HOUR);
  assert.deepEqual(a.phone.got.map((x) => [x.title, x.priority]).slice(1), [["Emergency, still waiting: Vera", 5], ["Emergency, still waiting: Rita", 5], ["Still waiting for you: Uma", 4]]);
});

test("a request LeadBot had no time to tell about is told after a restart; older ones aren't news", async (t) => {
  const store = new Store(tmpFile());
  const early = await setup(t, { on: false, store });
  await early.form({ name: "Old" });
  t.mock.timers.setTime(Date.now() + MINUTE);
  const a = await setup(t, { store, fake: early.phone });
  a.svc.store.createLead({ name: "Lost Lee", phone: "9105550123", service: "Roof repair" });
  a.phone.got.length = 0;
  await (await a.restart()).later(11 * MINUTE);
  assert.deepEqual(a.phone.titles(), ["New request: Lost"]);
});

// ---- texts that got no answer

const failing = (says) => ({ respond: async (ctx) => { if (says) return says(ctx); throw new Error("broken"); } });

test("a text whose answer failed is on the owner's list, as an emergency when it is one", async (t) => {
  quiet(t);
  const { svc, phone, toOwner } = await setup(t, { smsEnabled: true, agent: failing() });
  await assert.rejects(svc.inboundSms({ from: PHONE, body: URGENT }));
  await assert.rejects(svc.inboundSms({ from: "+15550104004", body: "can you look at my roof" }));
  while (svc.background.size) await Promise.all(svc.background);
  assert.deepEqual(phone.titles(), ["Emergency: Someone", "Someone needs you"]);
  assert.match(toOwner()[0], /possible emergency: "water is pouring/);
  const kinds = (from) => openHandoffs(svc.store.listLeads().find((l) => l.phoneE164 === from)).map((h) => h.kind);
  assert.deepEqual([kinds(PHONE), kinds("+15550104004")], [["emergency", "undelivered"], ["undelivered"]]);
  // A text the phone company refuses, whatever the assistant made of it.
  const refused = await setup(t, { smsEnabled: true, agent: failing(() => "We can help with that."), fake: phone });
  phone.got.length = 0;
  refused.svc.sms = async () => ({ sent: false, reason: "twilio 500: error" });
  await refused.text(URGENT);
  assert.deepEqual(phone.titles(), ["Emergency: Someone"]);
});

test("when the answer can't be saved the owner hears of it once saving works, and once only", async (t) => {
  quiet(t);
  const { svc, store, phone, text, toOwner, later, restart } = await setup(t, { smsEnabled: true, store: new Store(tmpFile()) });
  await text("hello");
  phone.got.length = 0;
  const { renameSync } = fs;
  t.after(() => { fs.renameSync = renameSync; });
  const broken = () => { fs.renameSync = () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); }; };
  await assert.rejects(svc.inboundSms({ from: PHONE, body: URGENT, onSaved: broken }));
  await wait(20);
  await assert.rejects(svc.check());
  assert.equal(phone.got.length, 0);
  fs.renameSync = renameSync;
  await later(MINUTE);
  assert.deepEqual(phone.titles(), ["Emergency: Someone"]);
  assert.equal(toOwner().filter((m) => /possible emergency/.test(m)).length, 1);
  const saved = new Store(store.file).data.leads[0];
  assert.deepEqual(openHandoffs(saved).map((h) => h.kind), ["emergency", "undelivered"]);
  await (await restart()).later(MINUTE);
  assert.equal(phone.got.length, 1);
});

test("texts of the last day that LeadBot never got to answer are found at the next start", async (t) => {
  const a = await setup(t, { smsEnabled: true, store: new Store(tmpFile()) });
  const people = {};
  for (const [name, from] of Object.entries({ urgent: "+15550104001", plain: "+15550104002", stopped: "+15550104003", answered: "+15550104004", old: "+15550104005", lost: "+15550104006" })) people[name] = (await a.text("hello", from)).lead;
  const add = (lead, text, more) => lead.transcript.push({ role: "lead", text, at: new Date().toISOString(), ...more });
  add(people.old, URGENT);
  t.mock.timers.setTime(Date.now() + 25 * HOUR);
  add(people.urgent, "hey");
  add(people.urgent, URGENT);
  add(people.plain, "do you do gutters");
  add(people.stopped, URGENT);
  people.stopped.status = "opted_out";
  add(people.lost, "do you do gutters");
  people.lost.transcript.push({ role: "agent", text: "Yes.", at: new Date().toISOString(), sending: true }); // was on its way
  a.svc.store.save();
  a.phone.got.length = 0;
  const b = await a.restart();
  await b.svc.check();
  await b.settled();
  const kinds = Object.fromEntries(Object.entries(people).map(([name, { id }]) => [name, openHandoffs(b.svc.store.getLead(id)).map((h) => h.kind)]));
  assert.deepEqual(kinds, { urgent: ["emergency", "undelivered"], plain: ["undelivered"], stopped: [], answered: [], old: [], lost: ["undelivered"] });
  assert.equal(b.phone.titles().filter((x) => /needs you|Emergency/.test(x)).length, 3);
  const before = b.phone.got.length;
  // Handled, and started again: it isn't news a second time.
  for (const l of b.svc.leadList().filter((x) => x.needs.length)) b.svc.handled({ leadId: l.id, handoffs: l.needs.map((n) => n.name) });
  const c = await b.restart();
  await c.svc.check();
  await c.settled();
  assert.deepEqual([c.phone.got.length, c.svc.about().all.needs], [before, 0]);
});

test("a STOP that had to be sent twice is confirmed once", async (t) => {
  quiet(t);
  const { svc, sent, text } = await setup(t, { smsEnabled: true, store: new Store(tmpFile()) });
  const { renameSync } = fs;
  t.after(() => { fs.renameSync = renameSync; });
  fs.renameSync = () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); };
  await assert.rejects(svc.inboundSms({ from: PHONE, body: "STOP" }));
  fs.renameSync = renameSync;
  assert.equal(sent.length, 0);
  for (let i = 0; i < 3; i++) await text("STOP");
  assert.deepEqual(sent.filter((m) => m.to === PHONE).map((m) => m.body), ["You're unsubscribed and won't get more messages from us."]);
});

// ---- the real program

test("http: stopping doesn't wait for silent connections, finishes answers, and the next start finds the unanswered", async (t) => {
  const phone = await alertService(t);
  const dir = path.dirname(tmpFile());
  fs.mkdirSync(path.join(dir, "businesses"));
  fs.writeFileSync(path.join(dir, "businesses", "acme-roofing.json"), JSON.stringify({ ...live, id: undefined }));
  // Texts take a moment, and go to a file.
  fs.writeFileSync(path.join(dir, "phone.mjs"), `import fs from "node:fs"; const real = globalThis.fetch;
globalThis.fetch = async (url, o) => { if (!String(url).includes("twilio")) return real(url, o); await new Promise((done) => setTimeout(done, 1500)); fs.appendFileSync(process.env.TEXTS, o.body + "\\n"); return new Response('{"sid":"SM1"}', { status: 201 }); };`);
  const file = path.join(dir, "db.json");
  fs.writeFileSync(file, JSON.stringify({ leads: [], bookings: [], settings: { "acme-roofing": { phoneAlerts: { topic: "leadbot-test", server: `${phone.url}/`, testedAt: "2026-01-01T00:00:00.000Z", confirmed: { at: "2026-01-01T00:00:00.000Z", demo: false } } } } }));
  const start = async () => {
    const probe = net.createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address();
    await new Promise((done) => probe.close(done));
    const child = spawn(process.execPath, ["src/server.js"], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: String(port), DATA_FILE: file, BUSINESSES_DIR: path.join(dir, "businesses"), ADMIN_TOKEN: "x".repeat(30), LEADBOT_MODE: "scripted", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "tok", PUBLIC_URL: "https://bot.example.com", NTFY_URL: phone.url, TEXTS: path.join(dir, "texts"), NODE_OPTIONS: `--import=${path.join(dir, "phone.mjs")}` } });
    t.after(() => child.kill("SIGKILL"));
    let printed = "";
    for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { printed += d; });
    while (!/LeadBot on http/.test(printed) && child.exitCode === null) await wait(20);
    return { port, child, printed: () => printed };
  };
  const silent = async (port, text) => { const s = net.connect(port, "127.0.0.1"); s.on("error", () => {}); await once(s, "connect"); if (text) s.write(text); return s; };
  const text = (port, Body) => {
    const params = { From: PHONE, To: live.smsNumber, Body };
    return fetch(`http://127.0.0.1:${port}/api/sms/inbound`, { method: "POST", headers: { "x-twilio-signature": twilioSignature("tok", "https://bot.example.com/api/sms/inbound", params) }, body: new URLSearchParams(params) });
  };
  const stop = async ({ child }, signal = "SIGTERM") => { const at = performance.now(); child.kill(signal); await once(child, "exit"); return performance.now() - at; };

  let run = await start();
  await silent(run.port);
  await silent(run.port, "GET /api/health HTTP/1.1\r\nhost: x\r\n");
  await silent(run.port, "POST /api/b/acme-roofing/leads HTTP/1.1\r\nhost: x\r\ncontent-length: 5000\r\n\r\n{");
  await wait(100);
  const ms = await stop(run);
  assert.ok(ms > 700 && ms < 3000, `${ms.toFixed(0)} ms`);

  run = await start();
  assert.equal((await text(run.port, "hello")).status, 200);
  await stop(run);
  assert.match(fs.readFileSync(path.join(dir, "texts"), "utf8"), /To=%2B15550103003/, "the answer still went out");

  run = await start();
  assert.equal((await text(run.port, "do you do gutters")).status, 200);
  await stop(run, "SIGKILL"); // while the answer is on its way
  phone.got.length = 0;
  run = await start();
  for (let i = 0; i < 100 && !phone.got.length; i++) await wait(20);
  assert.deepEqual(phone.titles(), ["Someone needs you"]);
  assert.doesNotMatch(run.printed(), /leadbot-test/);
  await stop(run, "SIGKILL");
});
