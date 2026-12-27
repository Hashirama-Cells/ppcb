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
import { PhoneAlerts, alertRoom, alertServer } from "../src/alerts.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { firstName } from "../src/reading.js";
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
  assert.match(topic, /^oakwhistle-[\w-]{27}$/); // 160 bits; ntfy takes 64 characters of these at most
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
  assert.doesNotMatch(lines.join("\n"), /oakwhistle-/);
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

test("a live business that was paused needs a new test on the owner's phone when it goes on", async (t) => {
  const store = new Store(null);
  const a = await setup(t, { store });
  assert.equal(a.svc.phoneAlerts.state().state, "on");
  assert.equal((await setup(t, { on: false, store, fake: a.phone })).svc.phoneAlerts.state().state, "on", "a restart alone changes nothing");
  await setup(t, { business: demo, on: false, store, fake: a.phone });
  const again = (await setup(t, { on: false, store, fake: a.phone })).svc.phoneAlerts;
  assert.deepEqual([again.state().state, Boolean(again.state().topic)], ["unconfirmed", true]);
  await again.setUp("test");
  assert.equal((await again.setUp("confirm")).state, "on");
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
  for (const [route, who] of [["/business", null], ["/admin/about", key], ["/admin/leads", key], ["/admin/owner-link", "operator"]]) assert.doesNotMatch(JSON.stringify(await ask(route, who)), /oakwhistle-/, route);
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
  assert.equal(svc.phoneAlerts.state().failed.why, "the alert service has a problem");
  assert.match(lines.join("\n"), /answered 500/);
  assert.deepEqual([(await line()).status, svc.phoneAlerts.state().state], ["error", "on"]);
  phone.answer = () => 200;
  const { failed } = await svc.phoneAlerts.setUp("test");
  assert.deepEqual([failed, (await line()).status], [null, "ok"]);
  await settled(); // the one that got no answer was given up after 8 seconds and tried again
  assert.equal(phone.titles().filter((x) => /Ann/.test(x)).length, 2);
  assert.equal(svc.phoneAlerts.state().failed, null);
  await form();
  assert.doesNotMatch(lines.join("\n"), /oakwhistle-|9105550124/);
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

test("a request Oakwhistle had no time to tell about is told after a restart; older ones aren't news", async (t) => {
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

test("when the answer can't be saved the owner hears of an emergency at once, of the rest once saving works, and once only", async (t) => {
  quiet(t);
  const { svc, store, phone, text, toOwner, later, restart } = await setup(t, { smsEnabled: true, store: new Store(tmpFile()) });
  await text("hello");
  phone.got.length = 0;
  const { renameSync } = fs;
  t.after(() => { fs.renameSync = renameSync; });
  const broken = () => { fs.renameSync = () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); }; };
  await text("hello", "+15550104004");
  phone.got.length = 0;
  await assert.rejects(svc.inboundSms({ from: PHONE, body: URGENT, onSaved: broken }));
  fs.renameSync = renameSync;
  await assert.rejects(svc.inboundSms({ from: "+15550104004", body: "do you do gutters", onSaved: broken }));
  await wait(50);
  await assert.rejects(svc.check());
  assert.deepEqual(phone.titles(), ["Emergency: Someone"]);
  assert.equal(toOwner().filter((m) => /possible emergency/.test(m)).length, 1);
  fs.renameSync = renameSync;
  await later(MINUTE);
  assert.deepEqual(phone.titles(), ["Emergency: Someone", "Someone needs you"]);
  assert.equal(toOwner().filter((m) => /possible emergency/.test(m)).length, 1);
  const saved = new Store(store.file).data.leads.find((l) => l.phoneE164 === PHONE);
  assert.deepEqual(openHandoffs(saved).map((h) => h.kind), ["emergency", "undelivered"]);
  await (await restart()).later(MINUTE);
  assert.equal(phone.got.length, 2);
});

test("texts of the last day that Oakwhistle never got to answer are found at the next start", async (t) => {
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
  add(people.lost, "do you do gutters", { open: true });
  people.lost.transcript.push({ role: "agent", text: "Yes.", at: new Date().toISOString() }); // was on its way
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

const slowly = (gates) => ({ respond: async (ctx, said) => { await gates[said]; return "We can help with that."; } });
const gate = () => { let open; const shut = new Promise((done) => { open = done; }); return [shut, open]; };

test("a text that came in while an earlier one was being answered is never taken for answered", async (t) => {
  quiet(t);
  const first = "can you help with my roof";
  // Killed after the first answer, while the second one is being written.
  const [shutA, openA] = gate();
  const [shutB, openB] = gate();
  const a = await setup(t, { smsEnabled: true, store: new Store(tmpFile()), agent: slowly({ [first]: shutA, [URGENT]: shutB }) });
  const one = a.svc.inboundSms({ from: PHONE, body: first });
  const two = a.svc.inboundSms({ from: PHONE, body: URGENT });
  await wait(20);
  openA();
  await one;
  while (a.svc.background.size) await Promise.all(a.svc.background);
  assert.deepEqual(a.phone.titles(), ["New request: Someone"]);
  a.phone.got.length = 0;
  const b = await setup(t, { on: false, smsEnabled: true, store: new Store(a.store.file), fake: a.phone });
  await b.later(0);
  assert.deepEqual(a.phone.titles(), ["Emergency: Someone"]);
  assert.deepEqual(openHandoffs(b.svc.store.listLeads()[0]).map((h) => h.kind), ["emergency", "undelivered"]);
  assert.match(b.toOwner()[0], /possible emergency/);
  await (await b.restart()).later(MINUTE);
  assert.equal(a.phone.got.length, 1, "once");
  openB();
  await two;
  // Its own answer is refused, or can't be saved.
  for (const how of ["refused", "disk full"]) {
    const [shut, open] = gate();
    const c = await setup(t, { smsEnabled: true, store: new Store(tmpFile()), agent: slowly({ [first]: shut }), fake: a.phone });
    const answers = [c.svc.inboundSms({ from: PHONE, body: first }), c.svc.inboundSms({ from: PHONE, body: URGENT })];
    await wait(20);
    const { renameSync } = fs;
    c.svc.sms = async (m) => {
      if (m.to !== PHONE) return { sent: true };
      if (/^We can help/.test(m.body) && c.sent.push(m) === 1) return { sent: true };
      return { sent: false, reason: "twilio 500: error" };
    };
    if (how === "disk full") c.svc.agent = { respond: async (ctx, said) => { if (said === URGENT) fs.renameSync = () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); }; else await shut; return "We can help with that."; } };
    a.phone.got.length = 0;
    open();
    await Promise.allSettled(answers);
    await c.settled();
    fs.renameSync = renameSync;
    assert.ok(a.phone.titles().includes("Emergency: Someone"), how);
    assert.ok(!a.phone.titles().includes("Someone needs you"), how);
  }
});

// ---- nothing is lost, and nothing told twice

test("an alert counts as sent once the service took it: cut off by a stop, it goes out at the next start", async (t) => {
  quiet(t);
  const a = await setup(t, { store: new Store(tmpFile()) });
  a.phone.answer = () => null; // takes its time
  await a.svc.intake({ name: "Rita", phone: "9105550123", message: URGENT });
  await a.svc.intake({ name: "Uma", phone: "9105550124", message: "please call me" });
  const { lead } = await a.svc.intake({ name: "Bob", phone: "9105550125", service: "Leak repair" });
  await a.svc.message(lead.id, "1");
  await a.svc.intake({ name: "Ned", phone: "9105550126" });
  await wait(50);
  await a.svc.check(); // they are still on their way
  await wait(50);
  assert.equal(a.phone.got.length, 5);
  const left = tmpFile();
  fs.copyFileSync(a.store.file, left);
  a.phone.answer = () => 200;
  a.phone.got.length = 0;
  const b = await setup(t, { on: false, store: new Store(left), fake: a.phone });
  await b.later(0);
  assert.deepEqual(a.phone.got.map((x) => [x.title, x.priority]), [["Emergency: Rita", 5], ["News from 2 customers", 4]]);
  await (await b.restart()).later(11 * MINUTE);
  assert.deepEqual(a.phone.titles().slice(2), ["Ned hasn't answered", "New request: Ned"]);
  const c = await b.restart();
  await c.later(MINUTE);
  assert.equal(a.phone.got.length, 4);
  await c.later(3 * HOUR);
  assert.deepEqual(a.phone.titles().slice(4).sort(), ["Emergency, still waiting: Rita", "Still waiting for you: Uma"]);
});

test("the owner's phone rings before the customer's answer has gone out, once, and never calmly about an emergency", async (t) => {
  quiet(t);
  const a = await setup(t, { smsEnabled: true, store: new Store(tmpFile()) });
  const [shut, open] = gate();
  a.svc.sms = async (m) => { if (m.to !== live.ownerPhone) await shut; return { sent: false, reason: "twilio 500: error" }; };
  const jobs = [a.svc.inboundSms({ from: PHONE, body: URGENT }), a.svc.intake({ name: "Rita", phone: "9105550123", message: URGENT, smsConsent: true })];
  await wait(100);
  assert.deepEqual(a.phone.titles().sort(), ["Emergency: Rita", "Emergency: Someone"]);
  // Killed right now, the owner has heard of both already.
  await (await setup(t, { on: false, store: new Store(a.store.file), fake: a.phone })).later(11 * MINUTE);
  assert.equal(a.phone.got.length, 2);
  open();
  await Promise.all(jobs);
  await a.settled();
  assert.equal(a.phone.got.length, 2, "one alert a turn");
  // On the list, but killed before any alert: told as what it is.
  const c = await setup(t, { store: new Store(tmpFile()), smsEnabled: true, fake: a.phone });
  const lead = c.svc.store.createLead({ name: "Vera", phone: PHONE, phoneE164: PHONE, message: URGENT });
  const at = new Date().toISOString();
  c.svc.store.updateLead(lead.id, { phoneProven: true, status: "needs_human", transcript: [{ role: "lead", text: URGENT, at, open: true }], handoffs: [{ at, kind: "emergency", reason: `possible emergency: "${URGENT}"` }] });
  await c.later(0);
  assert.deepEqual(a.phone.titles(), ["Emergency: Vera"]);
  assert.match(c.toOwner()[0], /possible emergency/);
  await c.later(11 * MINUTE);
  assert.equal(a.phone.got.length, 1);
});

test("what failed is tried again later, less and less often, and shows red until it went out", async (t) => {
  quiet(t);
  const a = await setup(t);
  await a.form({ name: "Uma", message: "please call me" });
  await a.form({ name: "Quinn" });
  a.phone.got.length = 0;
  a.phone.answer = () => 500;
  await a.later(2 * HOUR + MINUTE);
  const tries = () => a.phone.titles().filter((x) => /Uma/.test(x)).length;
  assert.equal(tries(), 2);
  await a.later(MINUTE / 2);
  assert.equal(tries(), 2);
  for (let i = 0; i < 20; i++) await a.later(MINUTE);
  assert.ok(tries() > 4 && tries() <= 12, String(tries()));
  a.phone.answer = () => 200;
  a.phone.got.length = 0;
  for (let i = 0; i < 5; i++) await a.later(HOUR);
  assert.deepEqual(a.phone.titles().sort(), ["Quinn hasn't answered", "Still waiting for you: Uma"]);
  assert.equal(a.svc.phoneAlerts.state().failed, null);
  // A newer one that works doesn't hide an emergency that didn't get through.
  a.phone.answer = () => 500;
  await a.form({ name: "Ann", message: URGENT });
  a.phone.answer = () => 200;
  await a.form({ name: "Bea" });
  assert.ok(a.svc.phoneAlerts.state().failed);
  await a.later(MINUTE);
  assert.equal(a.phone.titles().at(-1), "Emergency: Ann");
  assert.equal(a.svc.phoneAlerts.state().failed, null);
});

test("what waited before alerts were on is told in one alert", async (t) => {
  const store = new Store(tmpFile());
  const early = await setup(t, { on: false, store });
  for (let i = 0; i < 12; i++) await early.form({ name: `E${"abcdefghijkl"[i]}`, message: i % 2 ? URGENT : "please call me" });
  t.mock.timers.setTime(Date.now() + 30 * HOUR);
  const a = await setup(t, { store, fake: early.phone });
  await a.later(MINUTE / 2);
  assert.deepEqual(a.phone.got.map((x) => [x.title, x.priority]), [["12 customers still wait for you", 5]]);
  await a.later(5 * HOUR);
  assert.equal(a.phone.got.length, 1);
});

test("a new request is told once, also while it is still being answered, and never when it was taken back", async (t) => {
  quiet(t);
  const [shut, open] = gate();
  const scripted = new ScriptedAgent();
  const agent = { respond: async (ctx, said) => { if (ctx.lead.name === "Slow") await shut; return scripted.respond(ctx, said); } };
  const a = await setup(t, { store: new Store(tmpFile()), agent, smsEnabled: true });
  for (let i = 0; i < 7; i++) await a.form({ name: `C${"abcdefg"[i]}`, message: "" });
  a.phone.got.length = 0;
  t.mock.timers.setTime(Date.now() + 10 * MINUTE + 1000);
  const slow = a.form({ name: "Slow" });
  await wait(20);
  await a.svc.check();
  open();
  await slow;
  assert.equal(a.phone.titles().filter((x) => /Slow/.test(x)).length, 1);
  assert.equal(a.phone.titles().filter((x) => /3 more/.test(x)).length, 0);
  // The first save fails, so the text is sent again.
  const b = await setup(t, { store: new Store(tmpFile()), smsEnabled: true, fake: a.phone });
  const { renameSync } = fs;
  t.after(() => { fs.renameSync = renameSync; });
  fs.renameSync = () => { fs.renameSync = renameSync; throw Object.assign(new Error("full"), { code: "ENOSPC" }); };
  await assert.rejects(b.text("can you look at my roof"));
  await b.settled();
  await b.text("can you look at my roof");
  assert.deepEqual(a.phone.titles(), ["New request: Someone"]);
});

test("\"hasn't answered\" isn't about someone who writes elsewhere, and comes when a called-off visit was the only one", async (t) => {
  const { svc, form, say, later, phone } = await setup(t);
  const twice = { name: "Pat", phone: "9105550123" };
  await form(twice);
  t.mock.timers.setTime(Date.now() + 5 * MINUTE);
  const { lead } = await form(twice);
  phone.got.length = 0;
  await later(4 * MINUTE);
  await say(lead, "do you work on sundays?");
  phone.got.length = 0;
  await later(2 * MINUTE);
  assert.deepEqual(phone.titles(), []);
  const booked = (await form({ name: "Kim" })).lead;
  await say(booked, "1");
  t.mock.timers.setTime(Date.now() + 20 * MINUTE);
  svc.changeVisit({ id: svc.store.listBookings()[0].id, action: "cancel" });
  phone.got.length = 0;
  await later(MINUTE);
  assert.ok(!phone.titles().includes("Kim hasn't answered"), "he has only just cancelled it himself");
  await say(booked, "ok what other days do you have");
  await later(11 * MINUTE);
  assert.equal(phone.titles().filter((x) => x === "Kim hasn't answered").length, 1);
});

test("a day off that is over still counts as one after the list was changed", async (t) => {
  const { svc, form, phone, later } = await setup(t, { at: Date.parse("2026-11-09T21:00:00Z") }); // Monday 4 PM
  await form({ name: "Uma", message: "please call me" });
  svc.changeDaysOff({ action: "block", from: "2026-11-10", to: "2026-11-10" });
  phone.got.length = 0;
  await later(39 * HOUR + 5 * MINUTE); // Wednesday 7:05
  assert.equal(svc.changeDaysOff({ action: "block", from: "2026-11-20", to: "2026-11-20" }).daysOff.length, 1);
  assert.equal(svc.changeDaysOff({ action: "remove", from: "2026-11-20", to: "2026-11-20" }).daysOff.length, 0);
  assert.throws(() => svc.changeDaysOff({ action: "remove", from: "2026-11-10", to: "2026-11-10" }), /isn't blocked/);
  await later(MINUTE);
  assert.equal(phone.got.length, 0);
  await later(2 * HOUR);
  assert.deepEqual(phone.titles(), ["Still waiting for you: Uma"]);
  t.mock.timers.setTime(Date.now() + 20 * 24 * HOUR);
  svc.changeDaysOff({ action: "block", from: "2026-12-10", to: "2026-12-10" });
  assert.deepEqual(svc.store.settings().daysOff.map((d) => d.from), ["2026-12-10"]);
});

test("\"It didn't arrive\" on one phone doesn't silence another, and only a fresh test can be confirmed", async (t) => {
  quiet(t);
  const a = await setup(t);
  const { phoneAlerts } = a.svc;
  for (let i = 0; i < 7; i++) await a.form({ name: `C${"abcdefg"[i]}` });
  t.mock.timers.setTime(Date.now() + MINUTE);
  await phoneAlerts.setUp("test");
  const now = await phoneAlerts.setUp("missing");
  assert.deepEqual([now.state, now.testedAt, Boolean(now.missingAt)], ["on", null, true]);
  const line = async () => (await createSetupChecker({ env: {}, services: a.services, dataFile: tmpFile() })()).businesses.find((b) => /phone alerts/.test(b.label));
  assert.equal((await line()).status, "error");
  a.phone.got.length = 0;
  await a.form({ name: "Rita", message: URGENT });
  assert.deepEqual(a.phone.titles(), ["Emergency: Rita"]);
  await assert.rejects(phoneAlerts.setUp("confirm"), /new test alert first/);
  await phoneAlerts.setUp("test");
  t.mock.timers.setTime(Date.now() + 31 * MINUTE);
  assert.equal(phoneAlerts.state().testedAt, null, "too old to ask about");
  await assert.rejects(phoneAlerts.setUp("confirm"), /new test alert first/);
  await phoneAlerts.setUp("test");
  assert.equal((await phoneAlerts.setUp("confirm")).missingAt, null);
  assert.equal((await line()).status, "ok");
  a.phone.got.length = 0;
  await a.later(MINUTE);
  assert.ok(a.phone.titles().includes("2 more new requests"), "those from before the doubt are still told");
  // A test from when the business was a demo says nothing about the owner's phone.
  const store = new Store(null);
  const trial = await setup(t, { business: demo, on: false, store, fake: a.phone });
  trial.svc.phoneAlerts.changeChannel("create");
  await trial.svc.phoneAlerts.setUp("test");
  const nowLive = await setup(t, { on: false, store, fake: a.phone });
  assert.equal(nowLive.svc.phoneAlerts.state().testedAt, null);
  await assert.rejects(nowLive.svc.phoneAlerts.setUp("confirm"), /new test alert first/);
});

test("demos, news and reminders can't use up what a live business's emergencies need", async (t) => {
  quiet(t);
  const room = alertRoom();
  const real = { id: "real", demo: false };
  const at = Date.now();
  for (let i = 0; i < 40; i++) if (room.has({ id: "d1", demo: true }, "emergency", at)) room.add("d1", at);
  for (let i = 0; i < 300; i++) for (const id of ["d2", "d3", "d4"]) if (room.has({ id, demo: true }, "other", at)) room.add(id, at);
  let sent = 0;
  while (room.has({ id: "d5", demo: true }, "other", at)) room.add("d5", at);
  while (room.has(real, "later", at)) { room.add("real", at); sent++; }
  assert.equal(sent, 110 - 75);
  while (room.has(real, "other", at)) { room.add("real", at); sent++; }
  assert.equal(sent, 150 - 75);
  assert.ok(room.has(real, "emergency", at));
  assert.ok(room.has(real, "later", at + 25 * HOUR));
  room.refused(at + 25 * HOUR);
  assert.deepEqual([room.has(real, "other", at + 25 * HOUR), room.has(real, "emergency", at + 25 * HOUR), room.has(real, "other", at + 26 * HOUR)], [false, true, true]);
  // "Too many" isn't tried a second time, and is said in plain words. All businesses on the server are in it together.
  const a = await setup(t);
  a.phone.answer = () => 429;
  await a.form({ name: "Rita", message: URGENT });
  assert.equal(a.phone.got.length, 1);
  const { failed, heldBack } = a.svc.phoneAlerts.state();
  assert.deepEqual([failed.why, failed.isFull, heldBack], ["too many alerts were sent today", true, "other"]);
  await a.form({ name: "Uma", message: "please call me" });
  assert.equal(a.phone.got.length, 1, "only emergencies are tried");
  await assert.rejects(a.svc.phoneAlerts.setUp("test"), /tomorrow/);
  a.phone.answer = () => 200;
  a.phone.got.length = 0;
  await a.form({ name: "Vera", message: URGENT });
  await a.later(31 * MINUTE);
  assert.deepEqual(a.phone.titles().filter((x) => !/hasn't/.test(x)), ["Emergency: Vera", "Emergency: Rita", "Uma needs you"]);
});

test("reminders for many emergencies come together after the first few", async (t) => {
  const a = await setup(t);
  for (let i = 0; i < 9; i++) await a.form({ name: `E${"abcdefghi"[i]}`, message: URGENT });
  a.phone.got.length = 0;
  await a.later(2 * HOUR);
  assert.equal(a.phone.got.length, 6);
  assert.deepEqual([a.phone.titles().at(-1), a.phone.got.at(-1).priority], ["4 customers still wait for you", 5]);
});

test("a name nobody can see is no name", () => {
  for (const code of [0x3164, 0x115f, 0x1160, 0xffa0]) for (const name of [String.fromCodePoint(code), `${String.fromCodePoint(code)}Pat`, `Pat${String.fromCodePoint(code)}`]) assert.equal(firstName({ name }), "");
  assert.equal(firstName({ name: "José Díaz" }), "José");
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
  fs.writeFileSync(file, JSON.stringify({ leads: [], bookings: [], settings: { "acme-roofing": { phoneAlerts: { topic: "leadbot-test", server: `${phone.url}/`, confirmed: { at: "2026-01-01T00:00:00.000Z", demo: false } } } } }));
  const start = async () => {
    const probe = net.createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const { port } = probe.address();
    await new Promise((done) => probe.close(done));
    const child = spawn(process.execPath, ["src/server.js"], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: String(port), DATA_FILE: file, BUSINESSES_DIR: path.join(dir, "businesses"), ADMIN_TOKEN: "x".repeat(30), LEADBOT_MODE: "scripted", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "tok", PUBLIC_URL: "https://bot.example.com", NTFY_URL: phone.url, TEXTS: path.join(dir, "texts"), NODE_OPTIONS: `--import=${path.join(dir, "phone.mjs")}` } });
    t.after(() => child.kill("SIGKILL"));
    let printed = "";
    for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { printed += d; });
    while (!/Oakwhistle on http/.test(printed) && child.exitCode === null) await wait(20);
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

  // Killed when the first of two texts has its answer and the second one hasn't.
  await wait(200);
  fs.writeFileSync(path.join(dir, "texts"), "");
  assert.equal((await text(run.port, "do you do siding")).status, 200);
  assert.equal((await text(run.port, URGENT)).status, 200);
  while (!/To=%2B15550103003/.test(fs.readFileSync(path.join(dir, "texts"), "utf8"))) await wait(20);
  await wait(300);
  await stop(run, "SIGKILL");
  const heard = phone.got.length;
  run = await start();
  for (let i = 0; i < 100 && phone.got.length === heard; i++) await wait(20);
  assert.ok(phone.titles().includes("Emergency: Someone"));
  await stop(run, "SIGKILL");
});
