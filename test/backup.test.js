// The copy of what is saved, and deleting for good.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { ScriptedAgent } from "../src/agent.js";
import { changeOwnerLink } from "../src/auth.js";
import { ROOT, loadBusiness, loadBusinesses } from "../src/config.js";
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
  return { file, store, services, svc, port: server.address().port, other: services.get(plumber.id), texts, log, ask, customer, deleteCustomer, deleteBusiness, onDisk: () => fs.readFileSync(file, "utf8") };
}
// Without the names of requests and visits: in a copy they are others.
const same = (lists) => JSON.parse(JSON.stringify(lists, (key, value) => (["id", "leadId", "continues"].includes(key) ? undefined : value)));

test("a backup of everything starts a second Oakwhistle with the same records, and holds nothing that opens something", async (t) => {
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
    assert.deepEqual(same([after.leadList(), after.bookingList(), after.calendar(), after.stats()]), same([before.leadList(), before.bookingList(), before.calendar(), before.stats()]));
  }
  assert.deepEqual(same([b.store.data.leads, b.store.data.bookings]), same([a.store.data.leads, a.store.data.bookings]));
  assert.equal(b.store.data.bookings[0].leadId, b.svc.store.listLeads()[0].id);
  assert.deepEqual([b.svc.phoneAlerts.state().state, (await b.ask(`b/${roofer.id}/admin/owner-link`)).data.exists], ["off", false]);
  assert.equal((await b.ask(`b/${roofer.id}/admin/leads`, null, key)).status, 401);
  assert.equal(b.store.lastBackup(), JSON.parse(text).backup.madeAt);
});

test("whoever finds a backup can't open a customer's chat, neither here nor on an Oakwhistle started from it", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake(MARIA);
  a.store.data.leads.push({ ...lead, id: "a-text", phoneProven: true, continues: lead.id });
  const { text, data } = await a.ask("admin/backup", {});
  assert.ok(!text.includes(lead.id));
  assert.equal(data.leads[1].continues, data.leads[0].id);
  const file = tmpFile();
  fs.writeFileSync(file, text);
  const b = await setup(t, { file });
  for (const [on, id] of [[a, data.leads[0].id], [b, data.leads[0].id], [b, lead.id]]) {
    assert.equal((await on.ask(`b/${roofer.id}/leads/${id}/messages`, { text: "hello" }, null)).status, 404);
  }
  await b.svc.intake({ name: "Ann", phone: "9105550199" }); // saved now, so the ids stay
  assert.deepEqual(new Store(file).data.leads, b.store.data.leads);
  assert.equal(b.store.data.leads[1].continues, b.store.data.leads[0].id);
});

test("a backup counts only once the page says that all of it arrived", async (t) => {
  const a = await setup(t);
  await a.svc.intake(MARIA);
  const { port } = a;
  // Breaks off as soon as something of the answer is there.
  await new Promise((done) => {
    const body = "{}";
    const socket = net.connect(port, "127.0.0.1", () => socket.write(`POST /api/admin/backup HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${ADMIN}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`));
    socket.once("data", () => socket.destroy());
    socket.once("close", done);
  });
  const { data } = await a.ask("admin/backup", {});
  assert.equal(a.store.lastBackup(), null);
  const { madeAt } = data.backup;
  assert.equal((await a.ask("admin/backup-arrived", { madeAt }, "guess")).status, 401);
  for (const wrong of ["", "soon", undefined, "2999-01-01T00:00:00.000Z"]) assert.equal((await a.ask("admin/backup-arrived", { madeAt: wrong })).status, 400);
  assert.equal(a.store.lastBackup(), null);
  assert.equal((await a.ask("admin/backup-arrived", { madeAt })).data.lastBackup, madeAt);
  await a.ask("admin/backup-arrived", { madeAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(new Store(a.file).lastBackup(), madeAt, "an older one changes nothing");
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

test("a client's copy leaves out who only tried it out; a demo's copy has them", async (t) => {
  const file = tmpFile();
  const trial = await setup(t, { file, businesses: [demo] });
  const { lead } = await trial.svc.intake({ name: "Trial Tom", phone: "9105550111" });
  await trial.svc.message(lead.id, "1");
  const names = async (on) => (await on.ask("admin/backup", { business: roofer.id })).data.leads.map((l) => l.name);
  assert.deepEqual(await names(trial), ["Trial Tom"]);
  assert.deepEqual(await names(await setup(t, { file, businesses: [plumber] })), ["Trial Tom"], "a prospect's demo, gone from config/");
  const live = await setup(t, { file });
  assert.deepEqual((await live.ask("admin/backup", { business: roofer.id })).data.bookings, []);
  await live.svc.intake(MARIA);
  assert.deepEqual(await names(live), [MARIA.name]);
  assert.deepEqual(await names(await setup(t, { file, businesses: [plumber] })), [MARIA.name], "a client who left");
  assert.equal((await live.ask("admin/backup", {})).data.leads.length, 2, "everything is everything");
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
  assert.equal((await a.customer({ ...what, action: "show" })).data.check, seen.check, "somebody who keeps writing doesn't hold it up");
  await a.svc.message(lead.id, "please call me");
  const later = (await a.customer({ ...what, action: "show" })).data;
  assert.equal((await a.customer({ ...what, action: "delete", name: MARIA.name, check: seen.check })).status, 409, "needs him now");
  await a.svc.intake({ ...MARIA, message: "and one more" });
  assert.equal((await a.customer({ ...what, action: "delete", name: MARIA.name, check: later.check })).status, 409, "something new came in");
  assert.equal(a.svc.leadList().length, 4);
  assert.equal((await a.deleteCustomer(lead, " maria  LOPEZ ")).status, 200);
  assert.deepEqual([a.svc.leadList().map((l) => l.name), a.svc.bookingList(), a.other.leadList().length], [["Ann"], [], 1]);
  assert.ok(!a.svc.store.bookedSlots().has(visit.slot));
  const left = JSON.parse(a.onDisk());
  assert.deepEqual([left.leads.length, left.bookings.length], [2, 0]);
  assert.equal((await a.customer({ ...what, action: "show" })).status, 404);
  await assert.rejects(a.svc.message(lead.id, "hello?"), /lead not found/);
  assert.doesNotMatch(a.log.join("\n"), /Lopez|López|5550123/);
});

test("what is shown before deleting names everybody who goes, and whose visit is coming up", async (t) => {
  const a = await setup(t);
  const { lead } = await a.svc.intake({ ...MARIA, name: "Real Customer" });
  await a.svc.message(lead.id, "1");
  for (let i = 0; i < 11; i++) await a.svc.intake({ name: "Spam Sam", phone: PHONE });
  const spam = a.store.data.leads.find((l) => l.name === "Spam Sam");
  const { data } = await a.customer({ leadId: leadName(spam.id), action: "show" });
  assert.deepEqual([data.type, data.requests.filter((r) => r.name === "Real Customer").length, data.requests.length], ["Spam Sam", 1, 12]);
  assert.deepEqual(data.coming.map((v) => v.name), ["Real Customer"]);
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

  const broken = await setup(t, { file: a.file, businesses: [plumber], skipped: [`${roofer.id}.json`] });
  assert.equal((await broken.deleteBusiness(roofer.id)).status, 409, "its file has a mistake in it");
  assert.deepEqual((await broken.ask("admin/data")).data.ended, []);

  // Renamed by mistake, so that it can't be used and nobody can tell whose file it is.
  for (const renamed of ["Sample-Roofing.json", "sample roofing.json", "sample-roofing.JSON"]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));
    fs.writeFileSync(path.join(dir, renamed), JSON.stringify({ ...demo, id: undefined, demo: false }));
    fs.copyFileSync(path.join(ROOT, "config", "businesses", "summit-plumbing.json"), path.join(dir, "summit-plumbing.json"));
    const { skipped } = loadBusinesses({ dir, file: null, env: {} });
    const b = await setup(t, { file: a.file, businesses: [plumber], skipped: skipped.map((s) => s.file) });
    assert.deepEqual((await b.ask("admin/data")).data.ended, []);
    const { status, data } = await b.ask("admin/delete-business", { business: roofer.id, action: "show" });
    assert.deepEqual([status, data.error.includes(renamed)], [409, true]);
  }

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
