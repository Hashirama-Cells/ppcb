// The copy of what is saved, and deleting for good.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ScriptedAgent } from "../src/agent.js";
import { changeOwnerLink } from "../src/auth.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { buildServices, createServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { leadName } from "../src/tools.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const roofer = { ...demo, demo: false, smsNumber: "+15550100001", ownerPhone: "+15550100002" };
const plumber = { ...loadBusiness(path.join(ROOT, "config", "businesses", "summit-plumbing.json")), demo: false };
const ADMIN = "s3cret-admin-password";
const PHONE = "9105550123";
const MARIA = { name: "María López", phone: PHONE, email: "maria@example.com", address: "12 Oak St, Hope Mills", service: "Leak repair", message: "a leak in the kitchen", smsConsent: true };
const now = () => new Date("2026-11-09T15:00:00Z"); // a Monday, 10 AM there
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-")), "db.json");

// Two live businesses on one server. texts: what was sent.
async function setup(t, { file = tmpFile(), businesses = [roofer, plumber], smsEnabled = false, skipped = [], agent = new ScriptedAgent(), limits = { leadsPerIp: 100 } } = {}) {
  const log = [];
  for (const kind of ["log", "error", "warn"]) t.mock.method(console, kind, (...said) => log.push(said.join(" ")));
  const store = new Store(file, { defaultBusinessId: roofer.id });
  const texts = [];
  const services = buildServices({ businesses: new Map(businesses.map((b) => [b.id, b])), store, agent, notify: async () => {}, sms: async (m) => { texts.push(m); return { sent: true }; }, smsEnabled, now });
  const server = createServer({ services, defaultId: roofer.id, env: { ADMIN_TOKEN: ADMIN }, store, skipped, limits }).listen(0);
  t.after(() => server.close());
  const ask = async (route, body, key = ADMIN, headers = {}) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { "content-type": "application/json" }), ...headers } });
    const text = await r.text();
    return { status: r.status, headers: r.headers, text, data: JSON.parse(text) };
  };
  const svc = services.get(roofer.id);
  const customer = (body) => ask(`b/${roofer.id}/admin/delete-customer`, body);
  // Looks, then deletes what was shown.
  const gone = async (route, what, name) => { const { data } = await ask(route, { ...what, action: "show" }); return ask(route, { ...what, action: "delete", name: name ?? data.type, check: data.check }); };
  const deleteCustomer = (lead, name) => gone(`b/${roofer.id}/admin/delete-customer`, { leadId: leadName(lead.id) }, name);
  const deleteBusiness = (business, name) => gone("admin/delete-business", { business }, name);
  return { file, store, services, svc, other: services.get(plumber.id), texts, log, ask, customer, deleteCustomer, deleteBusiness, onDisk: () => fs.readFileSync(file, "utf8") };
}

test("a backup of everything starts a second LeadBot with the same records, and holds nothing that opens something", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  await a.svc.message(lead.id, "1");
  await a.svc.message(lead.id, "do you do metal roofs?");
  await a.other.intake({ name: "Bob", phone: "9105550124" });
  a.svc.changeDaysOff({ action: "block", from: "2026-11-13", to: "2026-11-16" });
  const { key } = changeOwnerLink(a.svc.store, "create");
  const { topic } = a.svc.phoneAlerts.changeChannel("create");
  const { hash } = a.store.data.settings[roofer.id].ownerKey;
  const { status, text } = await a.ask("admin/backup", {});
  assert.equal(status, 200);
  for (const secret of [key, hash, topic, ADMIN]) assert.ok(!text.includes(secret));
  assert.match(JSON.parse(text).backup.note, /Owner links and phone alert channels are left out/);

  const file = tmpFile();
  fs.writeFileSync(file, text);
  const b = await setup(t, { file });
  for (const [id, before] of a.services) {
    const after = b.services.get(id);
    assert.deepEqual([after.leadList(), after.bookingList(), after.calendar(), after.stats()], [before.leadList(), before.bookingList(), before.calendar(), before.stats()]);
  }
  assert.deepEqual(b.store.data.leads, a.store.data.leads);
  assert.deepEqual(b.store.data.bookings, a.store.data.bookings);
  assert.deepEqual([b.svc.phoneAlerts.state().state, (await b.ask(`b/${roofer.id}/admin/owner-link`)).data.exists], ["off", false]);
  assert.equal((await b.ask(`b/${roofer.id}/admin/leads`, null, key)).status, 401);
  assert.match((await b.svc.message(lead.id, "thanks")).reply, /\w/, "the customer's open page goes on");
  assert.equal(b.store.lastBackup(), JSON.parse(text).backup.madeAt);
});

test("one business's part holds nothing of the others, and no id that opens a customer's chat", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  await a.svc.message(lead.id, "1");
  await a.other.intake({ name: "Bob Other", phone: "9105550124" });
  delete a.store.data.leads[0].businessId; // from before records named their business
  changeOwnerLink(a.other.store, "create");
  const { text, data } = await a.ask("admin/backup", { business: roofer.id });
  assert.deepEqual([data.leads.length, data.bookings.length, data.leads[0].businessId, data.leads[0].message], [1, 1, roofer.id, MARIA.message]);
  assert.equal(data.bookings[0].leadId, data.leads[0].id);
  assert.ok(![lead.id, "Bob Other", plumber.id].some((x) => text.includes(x)));
  assert.equal((await a.ask("admin/data")).data.lastBackup, null, "a part is no backup of everything");
});

test("only the operator gets a backup: by header, not cached, noted in the log without contents", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  const { key } = changeOwnerLink(a.svc.store, "create");
  const routes = [["admin/backup", {}], ["admin/backup", { business: roofer.id }], ["admin/data", null], ["admin/delete-business", { business: roofer.id, action: "show" }]];
  for (const [route, body] of routes) for (const wrong of [key, "guess", null]) assert.equal((await a.ask(route, body, wrong)).status, 401, route);
  assert.equal((await a.ask(`b/${roofer.id}/admin/delete-customer`, { leadId: leadName(lead.id), action: "show" }, key)).status, 403);
  assert.equal((await a.ask(`admin/backup?token=${ADMIN}`, {}, null)).status, 401);
  assert.equal((await a.ask("admin/backup")).status, 404, "a plain address gives nothing");
  assert.equal((await a.ask("admin/backup", {}, ADMIN, { "content-type": "text/plain" })).status, 415);
  assert.equal(a.store.lastBackup(), null);
  const { headers } = await a.ask("admin/backup", {});
  assert.equal(headers.get("cache-control"), "no-store");
  assert.equal(headers.get("access-control-allow-origin"), null);
  assert.ok(Date.now() - Date.parse((await a.ask("admin/data")).data.lastBackup) < 60_000);
  assert.ok(new Store(a.file).lastBackup());
  assert.equal(a.log.filter((l) => /backup downloaded: everything/.test(l)).length, 1);
  assert.doesNotMatch(a.log.join("\n"), /Mar|5550123|Oak St/);
});

test("a full disk doesn't stop a backup", async (t) => {
  const a = await setup(t);
  await a.svc.intake(MARIA);
  t.mock.method(fs, "writeFileSync", () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); });
  const { status, data } = await a.ask("admin/backup", {});
  assert.deepEqual([status, data.leads[0].name], [200, MARIA.name]);
});

test("deleting a customer takes everything under that number, in that business only", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  await a.svc.message(lead.id, "1");
  const [visit] = a.svc.bookingList();
  await a.svc.intake({ ...MARIA, name: "M Lopez", phone: "+1 (910) 555-0123", message: "me again" });
  await a.svc.intake({ name: "Ann", phone: "9105550199", message: "roof repair" });
  await a.other.intake(MARIA);
  const what = { leadId: leadName(lead.id) };
  const { data: seen } = await a.customer({ ...what, action: "show" });
  assert.deepEqual([seen.type, seen.requests.length, seen.visits, seen.coming.length, seen.blocked, seen.hasPhone], [MARIA.name, 2, 1, 1, 0, true]);
  for (const name of ["", "Ann", undefined]) assert.equal((await a.customer({ ...what, action: "delete", name, check: seen.check })).status, 400);
  assert.equal((await a.customer({ ...what, action: "delete", name: MARIA.name })).status, 409, "without having looked");
  await a.svc.message(lead.id, "one more thing");
  assert.equal((await a.customer({ ...what, action: "delete", name: MARIA.name, check: seen.check })).status, 409, "something new came in");
  assert.equal(a.svc.leadList().length, 3);
  assert.equal((await a.deleteCustomer(lead, " maria  LOPEZ ")).status, 200);
  assert.deepEqual([a.svc.leadList().map((l) => l.name), a.svc.bookingList(), a.other.leadList().length], [["Ann"], [], 1]);
  assert.ok(!a.svc.store.bookedSlots().has(visit.slot));
  const left = JSON.parse(a.onDisk());
  assert.deepEqual([left.leads.length, left.bookings.length], [2, 0]);
  assert.equal((await a.customer({ ...what, action: "show" })).status, 404);
  await assert.rejects(a.svc.message(lead.id, "hello?"), /lead not found/);
  assert.doesNotMatch(a.log.join("\n"), /Lopez|López|5550123/);
});

test("a request without a full number goes alone, and one without a name asks for the number", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake({ email: "x@example.com" });
  await a.svc.intake({ email: "x@example.com" });
  assert.equal((await a.deleteCustomer(lead, "delete")).status, 200);
  assert.equal(a.svc.leadList().length, 1);
  const { lead: nameless } = await a.svc.intake({ phone: PHONE, name: "🙂" });
  assert.equal((await a.customer({ leadId: leadName(nameless.id), action: "show" })).data.type, PHONE);
  assert.equal((await a.deleteCustomer(nameless, "910-555-0123")).status, 200);
});

test("a phone that said STOP stays blocked, and only its number is kept", async (t) => {
  const a = await setup(t, { smsEnabled: true });
  const { lead } = await a.svc.intake(MARIA);
  await a.svc.inboundSms({ from: PHONE, body: "STOP" });
  assert.equal((await a.customer({ leadId: leadName(lead.id), action: "show" })).data.blocked, 1);
  assert.equal((await a.deleteCustomer(lead)).status, 200);
  assert.deepEqual([a.svc.leadList(), a.svc.stats().leads, a.svc.about().all.requests], [[], 0, 0]);
  assert.doesNotMatch(a.onDisk(), /López|Oak St|kitchen|maria@/);
  assert.equal(JSON.parse(a.onDisk()).leads.length, 1);

  // The same after a restart, from a backup too, and after being deleted again.
  const file = tmpFile();
  fs.writeFileSync(file, (await a.ask("admin/backup", {})).text);
  for (const next of [await setup(t, { file: a.file, smsEnabled: true }), await setup(t, { file, smsEnabled: true })]) {
    for (let i = 0; i < 2; i++) {
      const again = await next.svc.intake(MARIA);
      assert.ok(!next.texts.some((m) => m.to.includes(PHONE)), "not texted");
      assert.equal((await next.deleteCustomer(again.lead)).status, 200);
    }
    assert.equal(next.store.data.leads.length, 1);
    // What this phone writes itself is shown again.
    await next.svc.inboundSms({ from: PHONE, body: "actually, my roof is leaking badly, please call" });
    assert.deepEqual(next.svc.leadList().map((l) => [l.name, l.statusWords.includes("Unsubscribed")]), [["", true]]);
  }
});

test("someone who came back after STOP isn't blocked by being deleted", async (t) => {
  const a = await setup(t, { smsEnabled: true });
  await a.svc.intake(MARIA);
  await a.svc.inboundSms({ from: PHONE, body: "STOP" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 1000 });
  await a.svc.intake(MARIA);
  t.mock.timers.tick(1000);
  const { lead } = await a.svc.inboundSms({ from: PHONE, body: "hi, can you come?" });
  t.mock.timers.reset();
  assert.equal((await a.deleteCustomer(lead)).status, 200);
  assert.deepEqual(a.store.data.leads, []);
});

test("nothing is deleted while an answer is being written, or when it can't be saved", async (t) => {
  let write;
  const a = await setup(t, { agent: { respond: () => new Promise((done) => { write = done; }) } });
  const first = a.svc.intake(MARIA);
  const [lead] = a.store.data.leads;
  const busy = await a.deleteCustomer(lead);
  assert.deepEqual([busy.status, /right now/.test(busy.data.error)], [409, true]);
  write("Hello");
  await first;
  const full = t.mock.method(fs, "renameSync", () => { throw Object.assign(new Error("full"), { code: "ENOSPC" }); });
  assert.equal((await a.deleteCustomer(lead)).status, 500);
  assert.equal(a.svc.leadList().length, 1);
  full.mock.restore();
  assert.equal((await a.deleteCustomer(lead)).status, 200);
  assert.equal(JSON.parse(a.onDisk()).leads.length, 0);
});

test("all data of a business goes only when it isn't live, and nothing else goes with it", async (t) => {
  const a = await setup(t, { smsEnabled: true });
  await a.svc.intake(MARIA);
  await a.svc.inboundSms({ from: PHONE, body: "STOP" });
  const { lead } = await a.svc.intake({ name: "Ann", phone: "9105550199" });
  await a.svc.message(lead.id, "1");
  a.svc.changeDaysOff({ action: "block", from: "2026-11-13", to: "2026-11-13" });
  changeOwnerLink(a.svc.store, "create");
  a.svc.phoneAlerts.changeChannel("create");
  changeOwnerLink(a.other.store, "create");
  await a.other.intake({ name: "Bob", phone: "9105550124" });
  assert.equal((await a.deleteBusiness(roofer.id)).status, 409, "live");
  assert.deepEqual((await a.ask("admin/data")).data.ended, []);

  const broken = await setup(t, { file: a.file, businesses: [plumber], skipped: [roofer.id] });
  assert.equal((await broken.deleteBusiness(roofer.id)).status, 409, "its file has a mistake in it");
  assert.deepEqual((await broken.ask("admin/data")).data.ended, []);

  const copy = tmpFile();
  fs.copyFileSync(a.file, copy);
  const ended = await setup(t, { file: a.file, businesses: [plumber] });
  assert.deepEqual((await ended.ask("admin/data")).data.ended, [{ id: roofer.id, requests: 3, visits: 1 }]);
  assert.equal((await ended.ask("admin/backup", { business: roofer.id })).data.leads.length, 3);
  const asDemo = await setup(t, { file: copy, businesses: [demo, plumber] });
  for (const [b, name] of [[ended, roofer.id], [asDemo, demo.name]]) {
    const { data: seen } = await b.ask("admin/delete-business", { business: roofer.id, action: "show" });
    assert.deepEqual([seen.type, seen.requests.length, seen.visits, seen.blocked, seen.hasLink, seen.hasAlerts], [name, 3, 1, 1, true, true]);
    assert.equal((await b.deleteBusiness(roofer.id, "Summit Plumbing")).status, 400);
    assert.equal((await b.deleteBusiness(roofer.id)).status, 200);
    assert.deepEqual((await b.ask("admin/data")).data.ended, []);
    const left = JSON.parse(b.onDisk());
    assert.deepEqual([left.leads.map((l) => l.name), left.bookings, Object.keys(left.settings)], [["Bob", ""], [], [plumber.id]]);
    assert.doesNotMatch(b.onDisk(), /López|Ann|Oak St/);
  }
  assert.equal((await ended.ask("admin/delete-business", { business: "nobody", action: "show" })).status, 404);
  const back = await setup(t, { file: a.file, smsEnabled: true });
  await back.svc.intake(MARIA);
  assert.equal(back.texts.length, back.texts.filter((m) => !m.to.includes(PHONE)).length, "still blocked if the business comes back");
});

test("a form a bot filled in, kept only in the memory, goes too", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  await a.svc.intake({ ...MARIA, isBot: true });
  assert.equal(a.svc.aside.size, 1);
  assert.equal((await a.deleteCustomer(lead)).status, 200);
  assert.equal(a.svc.aside.size, 0);
});
