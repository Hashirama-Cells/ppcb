// The server around the assistant: demos that keep working, honest counts, quiet logs, odd requests.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { Store } from "../src/store.js";
import { ScriptedAgent, FallbackAgent } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { leadFields, messageText } from "../src/input.js";
import { errorTrail } from "../src/log.js";
import { flagNeedsYou, leadName, openSlots, runTool, statusWords, upcomingBookingFor } from "../src/tools.js";
import { legacyOwnerId, loadBusiness, loadBusinesses, ROOT } from "../src/config.js";
import { buildServices, createServer, webhookNotify } from "../src/server.js";
import { sendSms } from "../src/sms.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, demo: false };
const MONDAY = new Date("2026-11-09T15:00:00Z");
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));

function service(business, { at = { now: MONDAY }, agent = new ScriptedAgent(), ...options } = {}) {
  const events = [];
  const svc = new LeadService({ store: new Store(null).forBusiness(business.id), business, agent, now: () => at.now, smsEnabled: false, notify: async (e) => { events.push(e); }, ...options });
  return { svc, events };
}
const PAT = { name: "Pat Jones", phone: "(910) 555-0123", service: "Roof repair" };

async function withServer(business, fn, { env = {}, limits, notify = async () => {} } = {}) {
  const services = buildServices({ businesses: new Map([[business.id, business]]), store: new Store(null), agent: new ScriptedAgent(), notify, smsEnabled: false, now: () => MONDAY });
  const server = createServer({ services, defaultId: business.id, env, limits });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  try { await fn(server.address().port, services.get(business.id), server); } finally { server.closeAllConnections(); server.close(); }
}
const post = (url, body, headers = {}) => fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

// ---- P1: demo calendars

test("a demo still has times after 60 bookings in a row", async () => {
  const { svc } = service(demo);
  for (let i = 0; i < 60; i++) {
    const { lead, reply } = await svc.intake(PAT);
    assert.match(reply, /Reply 1, 2 or 3 to book/, `visitor ${i + 1}`);
    assert.match((await svc.message(lead.id, "1")).reply, /You're booked for/, `visitor ${i + 1}`);
  }
  assert.equal(svc.store.listBookings().length, 60);
});

test("a demo booking holds its time for a day; a live one holds it for good", async () => {
  for (const [business, freed] of [[demo, true], [live, false]]) {
    const at = { now: MONDAY };
    const { svc } = service(business, { at });
    const { lead } = await svc.intake(PAT);
    await svc.message(lead.id, "wednesday at 8");
    await svc.message(lead.id, "yes");
    const slot = svc.store.listBookings()[0].slot;
    const isOpen = () => openSlots({ store: svc.store, business, now: () => at.now }).includes(slot);
    assert.equal(slot, "2026-11-11 08:00");
    assert.equal(isOpen(), false);
    at.now = new Date(MONDAY.getTime() + 25 * 60 * 60 * 1000);
    assert.equal(isOpen(), freed);
  }
});

// ---- P2 and P3: who needs the owner

test("someone who books after a promised call still needs the owner", async () => {
  const { svc } = service(demo);
  const { lead } = await svc.intake(PAT);
  await svc.message(lead.id, "do yall put up christmas lights?");
  await svc.message(lead.id, "1");
  assert.equal(lead.status, "booked");
  assert.deepEqual([svc.stats().needsHuman, svc.stats().booked], [1, 1]);
  const [shown] = svc.leadList();
  assert.deepEqual(shown.statusWords, ["Booked", "Needs you"]);
  assert.match(shown.waitingFor[0], /christmas lights/);
  assert.equal(shown.apiMessages, undefined);
  svc.store.updateLead(lead.id, { handoffs: lead.handoffs.map((h) => ({ ...h, handledAt: MONDAY.toISOString() })) });
  assert.equal(svc.stats().needsHuman, 0);
});

test("the dashboard's words for a lead", () => {
  const words = (lead, visit = false) => statusWords(lead, visit).join(" + ");
  assert.equal(words({ status: "new" }), "New");
  assert.equal(words({ status: "contacted" }), "Replied");
  assert.equal(words({ status: "qualified" }), "Replied");
  assert.equal(words({ status: "booked" }, true), "Booked");
  assert.equal(words({ status: "needs_human" }), "Needs you"); // saved before hand-offs were kept
  assert.equal(words({ status: "opted_out" }), "Unsubscribed");
  assert.equal(words({ status: "opted_out", handoffs: [{ kind: "emergency" }] }), "Needs you + Unsubscribed");
  assert.equal(words({ status: "not_a_fit" }), "Closed");
});

// ---- P4: logs

async function captureLog(fn) {
  const lines = [];
  const kept = ["log", "info", "warn", "error"].map((k) => [k, console[k]]);
  for (const [k] of kept) console[k] = (...args) => lines.push(args.map((a) => (a instanceof Error ? `${a.stack} ${JSON.stringify(a)}` : typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  try { await fn(); } finally { for (const [k, original] of kept) console[k] = original; }
  return lines.join("\n");
}

test("the server log never holds a customer's details", async () => {
  const customer = { name: "Zelda Quimby", phone: "(910) 555-0187", email: "zelda@example.com", address: "77 Heron Ct", service: "Roof repair", message: "the pantry wall is stained", smsConsent: true };
  const secrets = /zelda|quimby|555.{0,2}0187|5550187|example\.com|heron|pantry|crimson|hooks/i;
  const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t" };
  const refuses = async () => ({ ok: false, status: 400, json: async () => ({ message: "The 'To' number +19105550187 is not valid" }) });
  const breaks = async () => { throw new Error("could not text +19105550187: the crimson shingles"); };
  const texting = { ...live, smsNumber: "+15550100001", ownerPhone: "+15550100002" };
  const setups = [
    { sms: (m) => sendSms(m, { env, fetch: refuses }), smsEnabled: true, notify: webhookNotify },
    { sms: (m) => sendSms(m, { env: {} }), smsEnabled: true, notify: webhookNotify },
    { sms: breaks, smsEnabled: true, notify: async () => { throw new Error("Zelda: could not post to https://hooks.example.com/secret"); } },
    { smsEnabled: false, agent: new FallbackAgent({ respond: async () => { throw new Error("no answer for Zelda Quimby"); } }) },
  ];
  for (const setup of setups) {
    const log = await captureLog(async () => {
      const { svc } = service(texting, setup);
      const { lead } = await svc.intake(customer);
      await svc.message(lead.id, "the crimson shingles came loose, call me at 910 555 0187");
      await svc.message(lead.id, "1");
    });
    assert.ok(log, "something was logged");
    assert.doesNotMatch(log, secrets);
  }
  // A crash while answering a request.
  const log = await captureLog(() => withServer(demo, async (port, svc) => {
    svc.intake = async () => { throw new Error("broke on Zelda Quimby"); };
    const r = await post(`http://127.0.0.1:${port}/api/b/${demo.id}/leads`, customer);
    assert.deepEqual([r.status, await r.json()], [500, { error: "internal error" }]);
  }));
  assert.match(log, /\[error\] Error\n\s+at /);
  assert.doesNotMatch(log, secrets);
  assert.doesNotMatch(errorTrail(new Error("first line\nZelda Quimby")), secrets);
});

// ---- P6: limits

test("demos get room to be tried; live businesses keep their limits", async () => {
  assert.equal(service(demo).svc.limits.leadsPerDay, 500);
  assert.equal(service(live).svc.limits.leadsPerDay, 100);
  assert.equal(service({ ...demo, limits: { leadsPerDay: 7 } }).svc.limits.leadsPerDay, 7);
  const statuses = async (business, count) => {
    const seen = new Set();
    await withServer(business, async (port) => {
      const url = `http://127.0.0.1:${port}/api/b/${business.id}/leads/none/messages`;
      for (let i = 0; i < count; i++) seen.add((await post(url, { text: "hi" })).status);
    });
    return [...seen];
  };
  assert.deepEqual(await statuses(demo, 200), [404]);
  assert.deepEqual(await statuses(demo, 201), [404, 429]);
  assert.deepEqual(await statuses(live, 41), [404, 429]);
});

// ---- P7: the default business

test("old records wait for the configured business while its file is broken", () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, "good-co.json"), JSON.stringify(demo));
  fs.writeFileSync(path.join(dir, "acme.json"), "{");
  const businesses = loadBusinesses({ dir });
  assert.equal(legacyOwnerId(businesses, "acme"), "acme");
  assert.equal(legacyOwnerId(businesses, ""), "acme"); // first by name, as before it broke
  fs.writeFileSync(path.join(dir, "Acme copy.json"), "{");
  assert.equal(legacyOwnerId(loadBusinesses({ dir }), ""), "acme"); // a stray copy was never a business
  const store = new Store(null, { defaultBusinessId: legacyOwnerId(businesses, "acme") });
  store.data.leads.push({ id: "old", createdAt: "2026-01-01T00:00:00Z", transcript: [] });
  assert.equal(store.forBusiness("good-co").listLeads().length, 0);
  assert.equal(store.forBusiness("acme").listLeads().length, 1);
});

// ---- P9: input

test("lead fields: only known ones, only text, cut to length", () => {
  assert.deepEqual(leadFields({ name: " Pat ", phone: "1", status: "booked", id: "x", handoffs: [], smsConsent: "on" }), { name: "Pat", phone: "1", smsConsent: true });
  assert.deepEqual(leadFields({ email: null, smsConsent: "false" }), { smsConsent: false });
  assert.equal(leadFields({ message: "x".repeat(5000) }).message.length, 2000);
  assert.equal(leadFields({ name: "Pat\u0000\u0007 J", message: "a\nb" }).name, "Pat   J");
  assert.equal(leadFields({ message: "a\nb" }).message, "a\nb");
  for (const bad of [{ name: ["a"] }, { phone: 9105550123 }, { message: { a: 1 } }, { source: true }, { smsConsent: 1 }, { smsConsent: ["true"] }]) {
    assert.throws(() => leadFields(bad), (err) => err.status === 400 && /must be/.test(err.message), JSON.stringify(bad));
  }
  for (const bad of [null, [], "x", 3]) {
    assert.throws(() => leadFields(bad), { status: 400 });
    assert.throws(() => messageText(bad), { status: 400 });
  }
  for (const bad of [["1"], 1, { a: 1 }, true]) assert.throws(() => messageText({ text: bad }), /"text" must be text/);
  const sneaky = leadFields(JSON.parse('{"phone":"1","__proto__":{"name":"x","admin":true},"constructor":{"prototype":{"admin":true}}}'));
  assert.deepEqual([sneaky.name, sneaky.admin, {}.admin, Object.keys(sneaky)], [undefined, undefined, undefined, ["phone", "smsConsent"]]);
});

test("http: fields that aren't text get a plain 400, and nothing is saved", async () => {
  await withServer(demo, async (port, svc) => {
    const api = `http://127.0.0.1:${port}/api/b/${demo.id}`;
    for (const body of [{ phone: "1", name: ["a"] }, { phone: 1 }, [], "null", '"x"']) {
      const r = await post(`${api}/leads`, body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok((await r.json()).error);
    }
    assert.equal(svc.store.listLeads().length, 0);
    const form = await post(`${api}/leads`, "name=Pat&phone=9105550123&smsConsent=on&status=booked", { "content-type": "application/x-www-form-urlencoded" });
    const { lead } = await form.json();
    assert.deepEqual([form.status, lead.status, svc.store.getLead(lead.id).status, svc.store.getLead(lead.id).smsConsent], [201, undefined, "contacted", true]);
    assert.equal((await post(`${api}/leads/${lead.id}/messages`, { text: ["1"] })).status, 400);
    assert.equal((await post(`${api}/leads`, { phone: "1", message: "x".repeat(200_000) })).status, 413);
    assert.equal(svc.store.listLeads().length, 1);
  });
});

// ---- P10 and malformed requests

test("http: behind a proxy, visitors are told apart by the address the proxy vouches for", async () => {
  const statuses = async (env, headers) => {
    const out = [];
    await withServer(live, async (port) => {
      for (const h of headers) out.push((await post(`http://127.0.0.1:${port}/api/b/${live.id}/leads`, {}, h)).status);
    }, { env, limits: { leadsPerIp: 1 } });
    return out;
  };
  const forged = [1, 2].map((n) => ({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": `198.51.100.${n}` }));
  assert.deepEqual(await statuses({ TRUST_PROXY: "true", RENDER: "true" }, forged), [400, 429]);
  assert.deepEqual(await statuses({ TRUST_PROXY: "cloudflare" }, forged), [400, 429]);
  // Nobody vouches for Cloudflare's header here, so making one up doesn't help.
  assert.deepEqual(await statuses({ TRUST_PROXY: "true" }, [1, 2].map((n) => ({ "cf-connecting-ip": `203.0.113.${n}`, "x-forwarded-for": "198.51.100.1" }))), [400, 429]);
  assert.deepEqual(await statuses({ TRUST_PROXY: "true" }, [{ "x-forwarded-for": "198.51.100.1" }, { "x-forwarded-for": "198.51.100.2" }]), [400, 400]);
  assert.deepEqual(await statuses({}, [{ "cf-connecting-ip": "203.0.113.1" }, { "cf-connecting-ip": "203.0.113.2" }]), [400, 429]);
});

// Sends bytes as they are and returns what comes back.
function raw(port, bytes) {
  return new Promise((resolve, reject) => {
    let got = "";
    const socket = net.connect(port, "127.0.0.1", () => socket.write(bytes));
    socket.setTimeout(3000, () => { socket.destroy(); reject(new Error(`no answer to ${JSON.stringify(bytes.slice(0, 40))}`)); });
    socket.on("data", (d) => { got += d; });
    socket.on("error", reject);
    socket.on("close", () => resolve(got));
  });
}

test("http: a malformed request gets a 400 and the server carries on", async () => {
  await withServer(demo, async (port, svc, server) => {
    const line = (target, extra = "") => `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${extra}\r\n`;
    for (const bytes of [
      line("http://["), line("//["), line("http://x:99999/"), line("/%zz"), line("/%"), line("/api/b/%E0%A4%A/business"),
      line("/", "Bad Header: x\r\n"), line("/", ": x\r\n"), line("/", "Content-Length: nope\r\n"),
      "GET\r\n\r\n", "GARBAGE\r\n\r\n", "\u0000\u0001\u0002\r\n\r\n",
    ]) {
      assert.match(await raw(port, bytes), /^HTTP\/1\.1 400 /, JSON.stringify(bytes));
      assert.equal((await fetch(`http://127.0.0.1:${port}/api/health`)).status, 200);
    }
    // Odd but legal: no such page.
    for (const target of ["/%00", "/..%2f..%2fpackage.json", "/%5c..%5c"]) assert.match(await raw(port, line(target)), /^HTTP\/1\.1 404 /, target);
    assert.deepEqual([server.requestTimeout, server.headersTimeout], [15000, 10000]);
  });
});

test("http: a visitor who hangs up halfway changes nothing", async () => {
  const log = await captureLog(() => withServer(demo, async (port, svc) => {
    await new Promise((done) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.write(`POST /api/b/${demo.id}/leads HTTP/1.1\r\nHost: x\r\nContent-Length: 500\r\n\r\n{"phone"`);
        setTimeout(() => { socket.destroy(); setTimeout(done, 50); }, 50);
      });
    });
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/health`)).status, 200);
    assert.equal(svc.store.listLeads().length, 0);
  }));
  assert.equal(log, "");
});

// ---- P12: the data file

test("a data file with a list missing loads as if it were empty", () => {
  const file = path.join(tmpDir(), "db.json");
  fs.writeFileSync(file, '{"leads":[{"id":"a","businessId":"x","createdAt":"2026-01-01"}],"settings":{"k":1}}');
  const store = new Store(file);
  assert.deepEqual([store.forBusiness("x").listLeads().length, store.forBusiness("x").listBookings()], [1, []]);
  assert.deepEqual(store.data.settings, { k: 1 });
});

const start = (env) => spawnSync(process.execPath, [path.join(ROOT, "src", "server.js")], { env: { PATH: process.env.PATH, PORT: "0", LEADBOT_MODE: "scripted", ...env }, encoding: "utf8", timeout: 5000 });

test("a damaged data file stops start-up with one plain line and is left alone", () => {
  const dir = tmpDir();
  for (const content of ["", "  ", '{"leads":[', "[]", "null", '{"leads":{}}']) {
    const file = path.join(dir, "db.json");
    fs.writeFileSync(file, content);
    const run = start({ DATA_FILE: file });
    assert.equal(run.status, 1, content);
    assert.equal(run.stderr.trim().split("\n").length, 1, run.stderr);
    assert.ok(run.stderr.includes(file));
    assert.match(run.stderr, /Oakwhistle did not start/);
    assert.equal(fs.readFileSync(file, "utf8"), content);
    assert.deepEqual(fs.readdirSync(dir), ["db.json"]);
  }
  const missing = start({ BUSINESSES_DIR: path.join(dir, "nope") });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /^The business folder .*nope does not exist\. Check BUSINESSES_DIR\.\n$/);
});

// ---- P14: one visit per customer

test("live: a second form from someone who holds a visit is passed on, without saying why", async () => {
  const { svc, events } = service(live);
  const first = (await svc.intake(PAT)).lead;
  await svc.message(first.id, "1");
  // The form gets the answer any other number gets, so it can't be used to find out who has a visit.
  const again = await svc.intake({ ...PAT, phone: "910-555-0123", message: "can you look at the gutters too" });
  assert.equal(again.reply, (await svc.intake({ ...PAT, phone: "9105550177", message: "can you look at the gutters too" })).reply);
  assert.match(again.reply, /Reply 1, 2 or 3 to book/);
  const passedOn = "Thanks, I've passed that on to Sample Roofing Co. If it's urgent, call (555) 010-4400.";
  assert.notEqual(again.lead.id, first.id);
  assert.deepEqual(again.lead.handoffs.map((h) => h.kind), ["other", "question"]);
  assert.match(events.find((e) => e.kind === "other").reason, /already has a visit on Mon, Nov 9, 12:00 PM: "can you look at the gutters too"/);

  // Nothing they type on that second request books, or shows what the first one holds.
  for (const text of ["1", "tuesday at 10", "yes", "when is my visit?", "what address do you have"]) {
    assert.equal((await svc.message(again.lead.id, text)).reply, passedOn, text);
  }
  assert.equal(svc.store.listBookings().length, 1);
  assert.equal(svc.leadList().find((l) => l.id === leadName(again.lead.id)).waitingFor.length, 7, "the owner sees every one of them");
  // What must always work still does.
  assert.match((await svc.message(again.lead.id, "water is pouring through the ceiling")).reply, /^That sounds urgent/);
  assert.match((await svc.message(again.lead.id, "STOP")).reply, /unsubscribed/);
  assert.match((await svc.intake({ ...PAT, message: "its leaking and a storm is coming" })).reply, / If water is coming in right now, call/);
});

test("live: an unbooked older request can't book a second visit either", async () => {
  const { svc } = service(live);
  const a = (await svc.intake(PAT)).lead;
  const b = (await svc.intake(PAT)).lead;
  await svc.message(b.id, "1");
  assert.match((await svc.message(a.id, "2")).reply, /^Thanks, I've passed that on/);
  assert.equal(svc.store.listBookings().length, 1);
  const out = runTool("book_appointment", { slot: "2026-11-11 08:00", service: "x", notes: "" }, svc.ctx(a, []));
  assert.equal(out.error, true);
  assert.doesNotMatch(out.text, /Nov|visit|already/);
  // Another number, or another visit once this one is over, books as usual.
  assert.match((await svc.intake({ ...PAT, phone: "9105550199" })).reply, /Reply 1, 2 or 3/);
});

test("a visit in the past never blocks a new one", async () => {
  const at = { now: MONDAY };
  const { svc } = service(live, { at });
  const { lead } = await svc.intake(PAT);
  await svc.message(lead.id, "1"); // today at noon
  const ctx = svc.ctx(lead, []);
  at.now = new Date("2026-11-09T22:00:00Z"); // same day: still about this visit
  assert.equal(upcomingBookingFor(ctx, { leadId: lead.id }).slot, "2026-11-09 12:00");
  at.now = new Date("2026-11-10T15:00:00Z");
  assert.equal(upcomingBookingFor(ctx, { phoneE164: "+19105550123" }), null);
  assert.equal(upcomingBookingFor(ctx, {}), null);
  const again = await svc.intake(PAT);
  assert.match(again.reply, /Reply 1, 2 or 3/);
  assert.match((await svc.message(again.lead.id, "1")).reply, /You're booked/);
});

test("a demo can be booked again and again from one phone", async () => {
  const { svc } = service(demo);
  for (let i = 0; i < 3; i++) await svc.message((await svc.intake(PAT)).lead.id, "1");
  assert.equal(svc.store.listBookings().length, 3);
});

test("texts from someone with a visit stay with that visit, whoever filled in a form since", async () => {
  const { svc } = service(live);
  const { lead } = await svc.inboundSms({ from: "+19105550123", body: "need a roof repair" });
  await svc.inboundSms({ from: "+19105550123", body: "1" });
  await svc.intake({ name: "Someone Else", phone: PAT.phone });
  const r = await svc.inboundSms({ from: "+19105550123", body: "123 Main St" });
  assert.equal(r.lead.id, lead.id);
  assert.equal(svc.store.listBookings()[0].address, "123 Main St");
});

test("STOP by text covers every request on that number; STOP typed on the web covers only its own", async () => {
  const { svc } = service({ ...live, smsNumber: "+15550100001" }, { smsEnabled: true, sms: async () => ({ sent: true }) });
  const a = (await svc.intake({ ...PAT, smsConsent: true })).lead;
  await svc.message(a.id, "1");
  const b = (await svc.intake({ ...PAT, smsConsent: true })).lead;
  await svc.message(b.id, "STOP");
  assert.deepEqual([a.status, b.status], ["booked", "opted_out"]); // anyone can type a stranger's number
  const c = (await svc.intake({ ...PAT, smsConsent: true })).lead;
  await svc.inboundSms({ from: PAT.phone, body: "STOP" });
  assert.deepEqual([a.status, c.status], ["opted_out", "opted_out"]);
  assert.equal((await svc.message(c.id, "hello")).reply, null);
});

test("someone who stopped and signed up again is answered", async () => {
  const { svc } = service(live);
  const a = (await svc.intake(PAT)).lead;
  await svc.message(a.id, "1");
  await svc.inboundSms({ from: PAT.phone, body: "STOP" });
  const c = (await svc.intake({ ...PAT, smsConsent: true })).lead;
  const r = await svc.inboundSms({ from: PAT.phone, body: "do yall do gutters?" });
  assert.equal(r.lead.continues, c.id);
  assert.match(r.reply, /passed that on/);
});

test("visits booked while it was a demo don't count once the business is live", async () => {
  const store = new Store(null).forBusiness(demo.id);
  const make = (business) => new LeadService({ store, business, agent: new ScriptedAgent(), now: () => MONDAY, smsEnabled: false });
  const tried = make(demo);
  await tried.message((await tried.intake(PAT)).lead.id, "1");
  const real = make(live);
  const { lead, reply } = await real.intake(PAT);
  assert.match(reply, /1\) Mon, Nov 9, 12:00 PM/);
  assert.match((await real.message(lead.id, "1")).reply, /You're booked for Mon, Nov 9, 12:00 PM/);
});

test("after the visit, thanks is just thanks, and anything else reaches the owner", async () => {
  const after = async (text) => {
    const at = { now: MONDAY };
    const { svc } = service(live, { at });
    const { lead } = await svc.intake(PAT);
    await svc.message(lead.id, "1");
    at.now = new Date("2026-11-10T15:00:00Z");
    return { lead, reply: (await svc.message(lead.id, text)).reply };
  };
  for (const text of ["thanks!", "ok"]) assert.equal((await after(text)).reply, "You're welcome.");
  const note = await after("the new shingles look great");
  assert.match(note.reply, /^Thanks, I've passed that on to Sample Roofing Co\./);
  assert.equal(note.lead.handoffs[0].kind, "other");
  assert.match((await after("can someone come thursday at 10")).reply, /^Book Thu, Nov 12, 10:00 AM\? Reply YES/);
});

test("a hand-off that only the owner's note caused still counts as needing him", () => {
  const { svc } = service(demo);
  const lead = svc.store.createLead(PAT);
  flagNeedsYou(svc.ctx(lead, []), "person", "text, don't call", { note: true });
  assert.equal(svc.stats().needsHuman, 1);
});

// ---- P15 and the pages

test("new-client refuses to write a file Oakwhistle would skip, and says what is wrong", () => {
  const dir = tmpDir();
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, "scripts", "new-client.js"), "--name", "Peak Roofing", "--niche", "roofing", "--city", "Boulder", ...args], { env: { PATH: process.env.PATH, BUSINESSES_DIR: dir }, encoding: "utf8" });
  const bad = run("--phone", "555-0100");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Nothing was written.*area code/);
  assert.deepEqual(fs.readdirSync(dir), []);
  const good = run("--phone", "(555) 010-3300");
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /"answers"/);
  assert.doesNotMatch(good.stdout, /faq/i);
  assert.deepEqual(fs.readdirSync(dir), ["peak-roofing.json"]);
});

test("the pages and sales documents promise only what is built", () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
  const index = read("public/index.html");
  assert.doesNotMatch(index, /missed call|CRM|\bAI\b|your calendar|config\//i);
  assert.match(index, /demo\.html\?b=sample-roofing/);
  assert.match(index, /\$250</);
  assert.match(index, /\$99\/mo/);
  assert.doesNotMatch(read("public/demo.html"), /texts you back|value="[^"]*555/i);
  for (const f of ["README.md", "docs/service-agreement.md", "docs/sales-playbook.md", "docs/prospects-fayetteville.md"]) {
    assert.doesNotMatch(read(f), /texts (?:back|every)/i, f);
  }
});

// ---- records saved before hand-offs were kept

test("someone already waiting when the update starts keeps waiting", async () => {
  const file = path.join(tmpDir(), "db.json");
  const lead = (id, statusReason, extra) => ({ id, businessId: demo.id, name: "Pat Jones", phone: "9105550123", service: "Roof repair", message: "", status: "needs_human", statusReason, createdAt: "2026-11-09T14:00:00.000Z", transcript: [{ role: "agent", text: "We have openings", at: "2026-11-09T14:30:00.000Z" }], apiMessages: [], offeredSlots: ["2026-11-10 08:00"], ...extra });
  fs.writeFileSync(file, JSON.stringify({ bookings: [], leads: [
    lead("call", "asked to talk to a person"),
    lead("water", 'possible emergency: "the ceiling collapsed and water pouring in"'),
    lead("odd", "no valid mobile number"),
    lead("new", "x", { handoffs: [] }),
    lead("elsewhere", "asked to talk to a person", { businessId: "someone-else" }),
  ] }));
  const store = new Store(file);
  const svc = buildServices({ businesses: new Map([[demo.id, demo]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now: () => MONDAY }).get(demo.id);
  assert.deepEqual(["call", "water", "odd"].map((id) => store.getLead(id).handoffs.map((h) => `${h.kind} ${h.at}`).join()), ["person", "emergency", "other"].map((k) => `${k} 2026-11-09T14:30:00.000Z`));
  assert.deepEqual(store.getLead("new").handoffs, []);
  assert.equal(store.getLead("elsewhere").handoffs, undefined);
  assert.equal((await svc.message("call", "ok thanks")).reply, "You're welcome.");
  assert.doesNotMatch((await svc.message("water", "still waiting")).reply, /We have openings/);
  await svc.message("call", "1");
  await svc.message("odd", "not interested");
  const shown = Object.fromEntries(["call", "water", "odd"].map((id) => [id, svc.leadList().find((l) => l.id === leadName(id))]));
  assert.deepEqual(shown.call.statusWords, ["Booked", "Needs you"]);
  assert.deepEqual(shown.call.waitingFor, ["asked to talk to a person"]);
  assert.match(shown.water.waitingFor[0], /ceiling collapsed/);
  assert.deepEqual(shown.odd.statusWords, ["Needs you", "Closed"]);
  // Converted once: the next start changes nothing.
  const saved = fs.readFileSync(file, "utf8");
  new Store(file).forBusiness(demo.id).markHandoffs();
  assert.equal(fs.readFileSync(file, "utf8"), saved);
});
