// The page a live business gives to its customers (/r/<business>), the buttons in a conversation, and requests that
// are sent twice or by a program.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/store.js";
import { FallbackAgent, ScriptedAgent } from "../src/agent.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { TRAP, leadFields, messageFields } from "../src/input.js";
import { buildServices, createServer } from "../src/server.js";
import { openHandoffs } from "../src/tools.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, id: "acme-roofing", name: 'Acme & Sons "Roofing" <b>', demo: false };
const MONDAY = new Date("2026-11-09T15:00:00Z"); // 10:00 AM there
const PAT = { name: "Pat Jones", phone: "9105550123", service: "Roof repair", message: "Shingles came off" };
const newId = () => crypto.randomUUID();
const read = (file) => fs.readFileSync(path.join(ROOT, "public", file), "utf8");
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-page-")), "db.json");

function setup({ business = live, store = new Store(null), agent = new ScriptedAgent(), smsEnabled = false } = {}) {
  const sent = [];
  const events = [];
  const services = buildServices({ businesses: new Map([[demo.id, demo], [business.id, business]]), store, agent, notify: async (e) => { events.push(e.type); }, sms: async (m) => { sent.push(m); return { sent: true }; }, smsEnabled, now: () => MONDAY });
  const svc = services.get(business.id);
  const tap = (lead, choice, requestId) => svc.message(lead.id, messageFields({ choice }).text, { choice, requestId });
  return { services, svc, sent, events, store, tap, visits: () => svc.store.listBookings().map((b) => b.slot) };
}

async function withServer(options, fn) {
  const all = setup(options);
  const server = createServer({ services: all.services, defaultId: demo.id, env: { TRUST_PROXY: "true" }, limits: options.limits }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (p) => fetch(base + p, { redirect: "manual" });
  const post = async (route, body) => {
    const r = await fetch(`${base}/api/b/${live.id}/leads${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  try { await fn({ ...all, base, get, post }); } finally { server.closeAllConnections(); server.close(); }
}

// ---- the addresses

test("http: a live business and a demo each have their own page, and the other address leads there", async () => {
  await withServer({}, async ({ get }) => {
    const page = await get("/r/acme-roofing");
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-security-policy"), /default-src 'none'; script-src 'self';/);
    assert.match(html, /<h1>Acme &#38; Sons &#34;Roofing&#34; &#60;b&#62;<\/h1>/, "the name can't become part of the page");
    assert.match(html, /<a class="btn" href="tel:\+1\d{10}">Call \(\d{3}\) \d{3}-\d{4}<\/a>/);
    assert.match(html, /name="robots" content="noindex/);
    assert.doesNotMatch(html, /\{\{|demo|undefined/i);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)|<style|\sstyle=|\son\w+=/i);
    for (const p of ["/r/acme-roofing/", "/r/ACME-Roofing", "/R/acme-roofing", "/r/acme-roofing?utm_source=card"]) assert.equal(await (await get(p)).text(), html, p);

    const leadsTo = async (p) => { const r = await get(p); return [r.status, r.headers.get("location")]; };
    assert.deepEqual(await leadsTo(`/r/${demo.id}`), [302, `/demo.html?b=${demo.id}`]);
    assert.deepEqual(await leadsTo("/demo.html?b=acme-roofing"), [302, "/r/acme-roofing"]);
    assert.deepEqual(await leadsTo(`/demo.html?b=${demo.id}`), [200, null]);
    assert.deepEqual(await leadsTo("/demo.html"), [200, null], "the default business is a demo");
  });
});

test("http: a link checker that asks for the head only hears that the page is there", async () => {
  await withServer({}, async ({ base }) => {
    const head = async (p) => { const r = await fetch(base + p, { method: "HEAD", redirect: "manual" }); return [r.status, r.headers.get("content-type"), r.headers.get("location"), await r.text()]; };
    assert.deepEqual(await head("/r/acme-roofing"), [200, "text/html; charset=utf-8", null, ""]);
    assert.deepEqual(await head("/r/nobody"), [404, "text/html; charset=utf-8", null, ""]);
    assert.deepEqual((await head(`/r/${demo.id}`)).slice(0, 3), [302, null, `/demo.html?b=${demo.id}`]);
  });
});

test("http: an address that names no business is a plain page", async () => {
  await withServer({}, async ({ get }) => {
    for (const p of ["/r/nobody", "/r/", "/r", "/r?x", "/R/", "/r/%zz", "/r/constructor", "/r/a/b", "/r/<script>", `/r/${"a".repeat(3000)}`, "/request.html"]) {
      const r = await get(p);
      assert.deepEqual([r.status, r.headers.get("content-type")], [404, "text/html; charset=utf-8"], p.slice(0, 30));
      assert.match(await r.text(), /This page isn't here/);
    }
  });
});

test("the form: what it asks, what is optional, and the trap no person meets", async () => {
  const html = read("request.html");
  for (const field of ["name", "phone"]) assert.match(html, new RegExp(`<input id="${field}"[^>]* required`));
  for (const field of ["address", "service", "message"]) assert.doesNotMatch(html, new RegExp(`id="${field}"[^>]* required`));
  const consent = (page) => /class="consent".*?<span>(.*?)<\/label>/s.exec(page)[1].replace(/(class="biz-name">)[^<]*/, "$1");
  assert.equal(consent(html), consent(read("demo.html")));
  assert.match(html, /id="consent"[^>]* hidden><input type="checkbox" name="smsConsent" value="true" disabled>/, "hidden, unticked and not sent unless texting is on");
  assert.match(html, new RegExp(`<div hidden><label[^>]*>Leave this empty</label><input[^>]* name="${TRAP}" tabindex="-1" autocomplete="off"`));
  for (const file of ["chat.js", "request.js", "demo.js"]) assert.doesNotMatch(read(file), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);

  const texting = async (options) => { let b; await withServer(options, async ({ get }) => { b = await (await get(`/api/b/${live.id}/business`)).json(); }); return b.texting; };
  assert.deepEqual([await texting({}), await texting({ smsEnabled: true })], [false, true]);
  await withServer({ smsEnabled: true }, async ({ get }) => assert.equal((await (await get(`/api/b/${demo.id}/business`)).json()).texting, false));
});

test("until the form works, the page itself says to call, and the scripts are what takes that back", () => {
  const html = read("request.html");
  assert.match(html, /disabled>Send<\/button><\/p>\s*<p id="loading" class="muted">The form is still loading\. If this stays here, please call \{\{phone\}\}\.<\/p>/);
  assert.match(read("request.js"), /startChat\(business\);\s*\$\("loading"\)\.hidden = true;/, "not before Send works");
});

// ---- the buttons

test("a reply tells the page what can be chosen, and everybody else reads what they always read", async () => {
  const { svc, tap, visits } = setup();
  const { lead, reply, choices } = await svc.intake(PAT);
  assert.match(reply, /We have openings: 1\) Mon, Nov 9, 12:00 PM  2\) Mon, Nov 9, 2:00 PM  3\) Tue, Nov 10, 8:00 AM\. Reply 1, 2 or 3 to book\.$/);
  assert.match(choices.text, /^Hi Pat, .*Which time works for you\?$/);
  assert.doesNotMatch(choices.text, /Reply/);
  assert.deepEqual(choices.options.map((o) => o.choice), [...lead.offeredSlots, "none"]);
  assert.equal(choices.options[1].label, "Mon, Nov 9, 2:00 PM");

  const booked = await tap(lead, "2026-11-09 14:00");
  assert.match(booked.reply, /^You're booked for Mon, Nov 9, 2:00 PM!/);
  assert.equal(booked.choices, null);
  assert.deepEqual(visits(), ["2026-11-09 14:00"]);
  assert.equal(lead.transcript.at(-2).text, "Mon, Nov 9, 2:00 PM", "the owner reads which time it was");
  assert.match((await tap(lead, "2026-11-09 14:00")).reply, /^You're booked for Mon, Nov 9, 2:00 PM\.$/);
  await tap(lead, "2026-11-10 08:00");
  assert.deepEqual([visits(), openHandoffs(lead).map((h) => h.kind)], [["2026-11-09 14:00"], ["reschedule"]], "another time is a change for the owner");
});

test('"Reply YES" becomes a yes with the time in it, and typing works as before', async () => {
  const { svc, tap, visits } = setup();
  const { lead } = await svc.intake(PAT);
  const asked = await svc.message(lead.id, "wednesday at 10");
  assert.match(asked.reply, /Book Wed, Nov 11, 10:00 AM\? Reply YES to confirm\./);
  assert.equal(asked.choices.text, "Book Wed, Nov 11, 10:00 AM?");
  assert.deepEqual(asked.choices.options, [{ label: "Yes, book Wed, Nov 11, 10:00 AM", choice: "2026-11-11 10:00" }, { label: "Show me other times", choice: "other" }]);
  const others = await tap(lead, "other");
  assert.ok(others.choices.options.length > 1 && others.choices.options.every((o) => o.choice !== "2026-11-11 10:00"));
  assert.equal(lead.pendingSlot, null);
  // The question is closed by now, but the button still says which time it is.
  assert.match((await tap(lead, "2026-11-11 10:00")).reply, /booked for Wed, Nov 11, 10:00 AM/);
  assert.deepEqual(visits(), ["2026-11-11 10:00"]);

  const second = (await svc.intake({ ...PAT, phone: "9105550124" })).lead;
  const [first] = second.offeredSlots;
  assert.match((await svc.message(second.id, "1")).reply, /You're booked/);
  assert.ok(visits().includes(first));
});

test("a time that is gone by the time of the tap is never booked as another one", async () => {
  const { svc, tap, visits } = setup();
  const { lead } = await svc.intake(PAT);
  const [first] = lead.offeredSlots;
  const quick = (await svc.intake({ ...PAT, phone: "9105550124" })).lead;
  await tap(quick, first);
  const taken = await tap(lead, first);
  assert.match(taken.reply, /^Sorry, Mon, Nov 9, 12:00 PM isn't open any more\. We have openings: 1\) Mon, Nov 9, 2:00 PM/);
  assert.ok(taken.choices.options.every((o) => o.choice !== first));
  svc.changeDaysOff({ action: "block", from: "2026-11-10", to: "2026-11-10" });
  const off = await tap(lead, "2026-11-10 08:00");
  assert.match(off.reply, /^Sorry, that time is gone\. We're off Tue, Nov 10\./);
  assert.match((await tap(lead, "2026-11-08 08:00")).reply, /isn't open any more/); // yesterday's page
  assert.deepEqual(visits(), [first]);
  // The menu in the meantime is another one: the button still means its own time.
  await svc.message(lead.id, "friday");
  await tap(lead, "2026-11-11 14:00");
  assert.deepEqual(visits(), [first, "2026-11-11 14:00"]);
});

test('"None of these work" shows later times, and when there are no more somebody calls', async () => {
  const { svc, tap } = setup();
  const { lead, choices } = await svc.intake(PAT);
  const seen = choices.options.map((o) => o.choice).filter((c) => c !== "none");
  let answer;
  do {
    answer = await tap(lead, "none");
    for (const { choice } of answer.choices?.options || []) if (choice !== "none") { assert.ok(!seen.includes(choice)); seen.push(choice); }
  } while (answer.choices);
  assert.ok(seen.length > 10);
  assert.match(answer.reply, /call you to find a time that works/);
  assert.deepEqual(openHandoffs(lead).map((h) => h.kind), ["no_times"]);
});

test("a tap while somebody has to call them books, and one after the business called the visit off doesn't", async () => {
  const { svc, tap, visits } = setup();
  const waiting = (await svc.intake({ ...PAT, message: "please have someone call me" })).lead;
  assert.deepEqual(openHandoffs(waiting).map((h) => h.kind), ["person"]);
  await tap(waiting, "2026-11-10 10:00");
  assert.deepEqual([visits(), openHandoffs(waiting).length], [["2026-11-10 10:00"], 1]);

  const { lead } = await svc.intake({ ...PAT, phone: "9105550124" });
  await tap(lead, "2026-11-11 08:00");
  svc.changeVisit({ id: svc.store.listBookings().find((b) => b.leadId === lead.id).id, action: "cancel" });
  const old = await tap(lead, "2026-11-11 08:00");
  assert.match(old.reply, /^Your visit on Wed, Nov 11, 8:00 AM was called off by .*pick a new time\. We have openings/);
  assert.match(old.choices.text, /was called off.*Which time works for you\?$/);
  assert.equal(svc.store.listBookings().filter((b) => !b.cancelledAt).length, 1);
});

test("no buttons where there is nothing to choose, and none from the AI's own words", async () => {
  const { svc } = setup();
  assert.equal((await svc.intake({ ...PAT, message: "water is pouring through my ceiling" })).choices, null);
  let isDown = true;
  const ai = { respond: async () => { if (isDown) throw new Error("down"); return "Would 2 PM on Monday work?"; } };
  const b = setup({ agent: new FallbackAgent(ai) });
  const { lead, choices } = await b.svc.intake(PAT);
  assert.equal(choices.options.length, 4, "the backup's own times");
  isDown = false;
  assert.equal((await b.svc.message(lead.id, "hm")).choices, null);
  assert.match((await b.tap(lead, "2026-11-09 14:00")).reply, /You're booked for Mon, Nov 9, 2:00 PM/); // a page that was still open
});

test("texted conversations read as before", async () => {
  const { svc, sent } = setup({ business: { ...live, smsNumber: "+15550100001" }, smsEnabled: true });
  const { reply } = await svc.intake({ ...PAT, smsConsent: true });
  assert.equal(sent[0].body, reply);
  assert.match(reply, /Reply 1, 2 or 3 to book\.$/);
  await svc.inboundSms({ from: "+19105550123", body: "wednesday at 10" });
  assert.match(sent[1].body, /^Book Wed, Nov 11, 10:00 AM\? Reply YES to confirm\.$/);
});

test("only a choice that can exist is taken", () => {
  for (const choice of ["1", "yes", "", "2026-11-10", "2026-13-10 10:00", "2026-02-30 10:00", "2026-11-10 25:00", "2026-11-10 10:00 ", "constructor", ["none"], 1]) assert.throws(() => messageFields({ choice }), { status: 400 }, JSON.stringify(choice));
  assert.deepEqual(messageFields({ text: "2", choice: "2026-11-10 10:00" }), { text: "Tue, Nov 10, 10:00 AM", choice: "2026-11-10 10:00" }, "the words are ours, so they can't say another time");
});

// ---- the same thing sent twice

test("http: a request that comes again is answered the same and stays one request", async () => {
  await withServer({ limits: { leadsPerIp: 2 } }, async ({ post, svc, events }) => {
    const form = { ...PAT, requestId: newId() };
    const [a, b, c] = await Promise.all([post("", form), post("", form), post("", form)]);
    const later = await post("", form); // over the limit by now, and still answered
    assert.equal(a.status, 201);
    for (const again of [b, c, later]) assert.deepEqual(again, a);
    assert.deepEqual([svc.store.listLeads().length, events.filter((e) => e === "lead.created").length], [1, 1]);
    assert.equal((await post("", { ...form, requestId: newId() })).status, 429);

    const [slot] = a.choices.options;
    const tap = { choice: slot.choice, requestId: newId() };
    const [one, two] = await Promise.all([post(`/${a.lead.id}/messages`, tap), post(`/${a.lead.id}/messages`, tap)]);
    assert.match(one.reply, /You're booked/);
    assert.deepEqual([two, await post(`/${a.lead.id}/messages`, tap)], [one, one]);
    const text = { text: "the ladder is by the shed", requestId: newId() };
    const first = await post(`/${a.lead.id}/messages`, text);
    assert.deepEqual(await post(`/${a.lead.id}/messages`, text), first);
    assert.equal(svc.store.listBookings().length, 1);
    assert.deepEqual(svc.store.getLead(a.lead.id).transcript.filter((t) => t.role === "lead").map((t) => t.text), [slot.label, text.text]);
  });
});

test("the id by itself opens nothing", async () => {
  const { svc } = setup();
  const requestId = newId();
  const mine = await svc.intake({ ...PAT, requestId });
  const other = await svc.intake({ name: "Eve", phone: "9105550199", requestId });
  assert.notEqual(other.lead.id, mine.lead.id);
  assert.doesNotMatch(JSON.stringify([other.reply, other.lead.transcript]), /Pat/);
  const said = await svc.message(mine.lead.id, "the gate code is 4711", { requestId });
  const eve = await svc.message(other.lead.id, "the gate code is 4711", { requestId });
  assert.equal(svc.store.listLeads().length, 2);
  assert.notEqual(eve.lead.id, said.lead.id);
  assert.doesNotMatch(JSON.stringify(svc.store.listLeads()), new RegExp(requestId), "it isn't kept");
  // One that anybody could come up with doesn't count, and costs nobody his request.
  assert.deepEqual([1, "1", "x".repeat(65), ["a".repeat(30)], null].map((id) => leadFields({ phone: "1", requestId: id }).requestId), [undefined, undefined, undefined, undefined, undefined]);
});

test("a repeat is known after a restart, and one that could not be saved the first time is new", async () => {
  const file = tmpFile();
  const form = { ...PAT, requestId: newId() };
  const a = setup({ store: new Store(file) });
  const first = await a.svc.intake(form);
  const tapId = newId();
  const [slot] = first.lead.offeredSlots;
  const booked = await a.tap(first.lead, slot, tapId);
  const b = setup({ store: new Store(file) });
  const again = await b.svc.intake(form);
  assert.deepEqual([again.lead.id, again.reply, again.choices], [first.lead.id, first.reply, null], "their buttons are history once something else was said");
  assert.deepEqual([(await b.tap(again.lead, slot, tapId)).reply, b.visits()], [booked.reply, [slot]]);

  const broken = setup({ store: new Store(tmpFile()) });
  const dir = path.dirname(broken.store.file);
  fs.rmSync(dir, { recursive: true });
  fs.writeFileSync(dir, "in the way");
  await assert.rejects(broken.svc.intake(form));
  assert.equal(broken.svc.store.listLeads().length, 0);
  fs.rmSync(dir);
  assert.match((await broken.svc.intake(form)).reply, /Which time|We have openings/);
  assert.equal(new Store(broken.store.file).data.leads.length, 1);
});

test("a form that was stopped by text before its answer is still one request when it comes again", async () => {
  let finish;
  const agent = { respond: () => new Promise((done) => { finish = () => done("Hi, what day?"); }) };
  const file = tmpFile();
  const texting = { business: { ...live, smsNumber: "+15550100001" }, smsEnabled: true };
  const { svc, sent } = setup({ ...texting, store: new Store(file), agent });
  const form = { ...PAT, smsConsent: true, requestId: newId() };
  const first = svc.intake(form);
  while (!finish) await new Promise(setImmediate);
  await svc.inboundSms({ from: "+19105550123", body: "STOP" });
  finish();
  const { lead, reply } = await first;
  assert.deepEqual([reply, lead.status], [null, "opted_out"]);
  const forms = (s) => s.store.listLeads().filter((l) => !l.phoneProven).length;
  for (const s of [svc, setup({ ...texting, store: new Store(file) }).svc]) { // also after a restart
    const again = await s.intake(form);
    assert.deepEqual([again.lead.id, again.reply, again.choices, forms(s)], [lead.id, null, null, 1]);
  }
  assert.ok(sent.every((m) => !m.body.includes("what day")));
});

test("a repeat of a message that got no answer gets none either", async () => {
  const { svc } = setup();
  const { lead } = await svc.intake(PAT);
  await svc.message(lead.id, "STOP");
  const requestId = newId();
  for (let i = 0; i < 2; i++) assert.equal((await svc.message(lead.id, "hello", { requestId })).reply, null);
  assert.equal(lead.transcript.filter((t) => t.text === "hello").length, 1);
});

// ---- the trap

test("http: a form a program filled in is answered like any other, kept nowhere, and nobody hears of it", async () => {
  await withServer({}, async ({ post, svc, events }) => {
    const real = await post("", PAT);
    const form = { ...PAT, phone: "9105550124", [TRAP]: "http://buy.example" };
    const bot = await post("", { ...form, requestId: newId() });
    const shape = (o) => JSON.stringify(o, (k, v) => (["id", "at"].includes(k) ? k : v));
    assert.equal(shape(bot), shape(real));
    await Promise.all([...svc.background]);
    assert.deepEqual([svc.store.listLeads().length, events.length], [1, 1]);
    // Browsers may leave a space, and that is nobody.
    await post("", { ...form, [TRAP]: " " });
    assert.equal(svc.store.listLeads().length, 2);
  });
});

test("the trap never costs an emergency or somebody who writes on", async () => {
  const { svc, tap, events, visits } = setup();
  const bot = { ...PAT, isBot: true };
  const urgent = await svc.intake({ ...bot, message: "water is pouring through my ceiling" });
  assert.deepEqual(openHandoffs(svc.store.getLead(urgent.lead.id)).map((h) => h.kind), ["emergency"]);

  const { lead, choices } = await svc.intake({ ...bot, phone: "9105550124", message: "please have someone call me" });
  await svc.intake({ ...bot, phone: "9105550125" });
  assert.equal(svc.store.listLeads().length, 1);
  const before = events.length;
  const [{ choice }] = choices.options;
  assert.match((await tap(lead, choice)).reply, /You're booked/);
  await Promise.all([...svc.background]);
  assert.deepEqual([visits(), svc.store.listLeads().length], [[choice], 2]);
  assert.deepEqual(events.slice(before), ["lead.created", "lead.needs_human", "booking.created"], "the owner hears all of it now");
  assert.deepEqual(openHandoffs(svc.store.getLead(lead.id)).map((h) => h.kind), ["person"]);
  await assert.rejects(svc.message("nobody", "hi"), { status: 404 });
});

test("whoever fills in the trap and writes on rings the owner's phone no more often than anybody else", async () => {
  const OWNER = "+15550100002";
  const texting = { business: { ...live, smsNumber: "+15550100001", ownerPhone: OWNER }, smsEnabled: true };
  const alertsFor = async (isBot, message, count) => {
    const { svc, sent } = setup(texting);
    const visitor = { key: "203.0.113.7", block: null };
    let last;
    for (let i = 0; i < count; i++) {
      const { lead } = await svc.intake({ name: "Pat", phone: `91055501${10 + i}`, message, ...(isBot && { isBot }) }, { visitor });
      await svc.message(lead.id, "ok", { visitor });
      last = svc.store.getLead(lead.id);
    }
    await Promise.all([...svc.background]);
    return { alerts: sent.filter((m) => m.to === OWNER).length, kinds: openHandoffs(last).map((h) => h.kind) };
  };
  const plain = await alertsFor(false, "please have someone call me", 15);
  const trapped = await alertsFor(true, "please have someone call me", 15);
  assert.ok(plain.alerts > 0 && plain.alerts < 15);
  assert.ok(trapped.alerts <= plain.alerts, `${trapped.alerts} against ${plain.alerts}`);
  // Nobody may text this one, so the owner has to call, however the form was filled in.
  for (const isBot of [false, true]) assert.deepEqual(await alertsFor(isBot, "old roof", 1), { alerts: 1, kinds: ["undelivered"] });
});
