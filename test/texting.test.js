// Texts and web forms about the same phone number: what a stranger who types someone's number can
// see, send or change (nothing), and what the person holding the phone can do.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { Store } from "../src/store.js";
import { ScriptedAgent } from "../src/agent.js";
import { LeadService, NotFoundError } from "../src/leads.js";
import { loadBusiness, ROOT } from "../src/config.js";
import { buildServices, createServer, visitorKey } from "../src/server.js";
import { flagNeedsYou, leadName } from "../src/tools.js";
import { twilioSignature } from "../src/sms.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, demo: false, smsNumber: "+15550100001" };
const PHONE = "+15550103003";
const MONDAY = new Date("2026-11-09T15:00:00Z");

function setup(business = live, store = new Store(null)) {
  const sent = [];
  const events = [];
  const svc = new LeadService({ store: store.forBusiness(business.id), business, agent: new ScriptedAgent(), now: () => MONDAY, smsEnabled: true, sms: async (m) => { sent.push(m); return { sent: true }; }, notify: async (e) => { events.push(e); } });
  const text = async (body, from = PHONE) => svc.inboundSms({ from, body });
  const form = async (fields = {}) => (await svc.intake({ name: "Pat Jones", phone: PHONE, service: "Roof repair", smsConsent: true, ...fields })).lead;
  const kinds = (kind) => events.filter((e) => e.type === "lead.needs_human" && (!kind || e.kind === kind));
  return { svc, sent, events, text, form, kinds };
}

// ---- who can read a text

test("http: a text is never readable through a form someone filled in with that number", async () => {
  const services = buildServices({ businesses: new Map([[live.id, live]]), store: new Store(null), agent: new ScriptedAgent(), notify: async () => {}, sms: async () => ({ sent: true }), smsEnabled: true, now: () => MONDAY });
  const server = createServer({ services, defaultId: live.id, env: { TWILIO_AUTH_TOKEN: "tok", PUBLIC_URL: "https://bot.example.com" } }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (url, body) => (await fetch(base + url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
  const text = async (Body) => {
    const params = { From: PHONE, To: live.smsNumber, Body };
    const r = await fetch(`${base}/api/sms/inbound`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": twilioSignature("tok", "https://bot.example.com/api/sms/inbound", params) }, body: new URLSearchParams(params) });
    assert.equal(r.status, 200);
    await server.drain();
  };
  try {
    for (const books of [false, true]) {
      const leads = `/api/b/${live.id}/leads`;
      const { lead } = await post(leads, { name: "Someone", phone: "(555) 010-3003", smsConsent: true, source: "sms" });
      if (books) await post(`${leads}/${lead.id}/messages`, { text: "1" });
      await text("hi my name is Vera Victim, leak at 12 Secret St, gate code 4411");
      for (const say of ["hello", "1", "where is the visit?"]) {
        const seen = JSON.stringify(await post(`${leads}/${lead.id}/messages`, { text: say }));
        assert.doesNotMatch(seen, /Vera|Secret|4411/);
      }
    }
    const store = services.get(live.id).store;
    const texted = store.listLeads().filter((l) => l.phoneProven);
    assert.ok(texted.some((l) => JSON.stringify(l).includes("4411")), "the owner has it");
    for (const l of texted) assert.ok((await post(`/api/b/${live.id}/leads/${l.id}/messages`, { text: "hello" })).error, "not from the web, even with its id");
  } finally {
    server.close();
  }
});

test("someone who was texted after the form just answers the text", async () => {
  const { svc, sent, text, form } = setup();
  const web = await form({ message: "brown spot in the den" });
  assert.match(sent[0].body, /1\) Mon, Nov 9, 12:00 PM/);
  await svc.message(web.id, "thursday"); // the menu on the page changes; the one on the phone doesn't
  const { lead, reply } = await text("1");
  assert.equal(reply, "You're booked for Mon, Nov 9, 12:00 PM! What's the street address for the visit?");
  assert.notEqual(lead.id, web.id);
  assert.deepEqual([lead.name, lead.service, lead.continues], ["Pat Jones", "Roof repair", web.id]);
  const booking = svc.store.listBookings()[0];
  assert.match(booking.notes, /brown spot/);
  await text("12 Oak St");
  assert.equal(svc.store.listBookings()[0].address, "12 Oak St");
  // One customer, not two.
  assert.deepEqual([svc.stats().leads, svc.stats().booked, svc.stats().bookingRate], [1, 1, 1]);
  assert.deepEqual(svc.leadList().filter((l) => l.continuedByText).map((l) => l.id), [leadName(web.id)]);
});

test("a later form that was texted gives the numbers their new meaning", async () => {
  const { svc, text, form } = setup();
  await text("need a roof repair");
  await text("tuesday at 8");
  const web = await form();
  const { lead, reply } = await text("2");
  assert.equal(lead.continues, web.id);
  assert.match(reply, /booked for Mon, Nov 9, 2:00 PM/);
  assert.equal(svc.store.listBookings().length, 1);
});

test("a confirm prompt opened on the web can't be answered from the phone", async () => {
  const { svc, text, form } = setup();
  const web = await form();
  assert.match((await svc.message(web.id, "tuesday at 10")).reply, /Reply YES/);
  await text("ok");
  assert.equal(svc.store.listBookings().length, 0);
});

test("forms with someone's number don't use up that person's own texts", async () => {
  const { text, form } = setup();
  for (let i = 0; i < 3; i++) await form();
  assert.ok((await text("hello")).reply);
});

// ---- what a form can send

test("web messages are answered on the web; a form causes one text a day", async () => {
  const { svc, sent, form, kinds } = setup();
  const web = await form();
  for (let i = 0; i < 10; i++) await svc.message(web.id, "hello");
  assert.equal(sent.length, 1);
  const second = await form();
  assert.equal(sent.length, 1);
  assert.match(second.statusReason, /already answered by text today/); // so the owner knows to call
  assert.equal(kinds("undelivered").length, 1);
});

test("a number that texted STOP hears nothing more, whatever is typed on the web", async () => {
  const { sent, text, form } = setup();
  await text("STOP");
  const before = sent.length;
  const web = await form();
  assert.equal(sent.length, before);
  assert.match(web.statusReason, /texted STOP/);
  // The phone itself writes again after signing up: that is a new conversation.
  assert.match((await text("can someone come tuesday")).reply, /Tue, Nov 10/);
  assert.equal(sent.length, before + 1);
});

test("the greeting repeats a plain name and a listed service, never a link", async () => {
  for (const name of ["http://evil.example/win", "evil.example", "Win500now", "x".repeat(40), "555-0100"]) {
    const { sent, form } = setup();
    await form({ name, service: "cheap pills at evil.example" });
    assert.match(sent[0].body, /^Hi there, this is Riley with Sample Roofing Co\. Thanks for reaching out!/, name);
  }
  for (const [name, first] of [["Pat Jones", "Pat"], ["José", "José"], ["O'Neil", "O'Neil"], ["Mary-Ann Lee", "Mary-Ann"]]) {
    const { sent, form } = setup();
    await form({ name });
    assert.ok(sent[0].body.startsWith(`Hi ${first}, this is Riley`), name);
  }
});

// ---- cancel and stop

test("by text, cancel at the confirm prompt is a no, and the talk goes on", async () => {
  const { text } = setup();
  await text("hi i need a roof repair");
  assert.match((await text("tuesday at 8")).reply, /Reply YES to confirm/);
  const { reply, lead } = await text("cancel");
  assert.equal(reply, "No problem. What day would suit you better?");
  assert.notEqual(lead.status, "opted_out");
  assert.match((await text("wednesday at 10")).reply, /^Book Wed, Nov 11, 10:00 AM\?/);
});

test("cancel by text after booking is a change, and STOP covers every request", async () => {
  const { svc, text, form, kinds } = setup();
  await form();
  await text("1");
  assert.match((await text("cancel")).reply, /someone will call you to sort it out/);
  assert.equal(kinds("reschedule").length, 1);
  await text("STOP");
  assert.deepEqual([...new Set(svc.store.listLeads().map((l) => l.status))], ["opted_out"]);
});

test("cancel on a second request goes to the owner while a visit is held", async () => {
  const { svc, form, kinds } = setup();
  await svc.message((await form()).id, "1");
  const second = await form();
  const told = kinds("other").length;
  const { reply, lead } = await svc.message(second.id, "cancel");
  assert.match(reply, /^Thanks, I've passed that on/);
  assert.notEqual(lead.status, "opted_out");
  assert.equal(kinds("other").length, told + 1);
  assert.match(kinds("other").at(-1).reason, /already has a visit on Mon, Nov 9, 12:00 PM: "cancel"/);
});

// ---- the owner's list, trial visits, saved messages

test("notes never push an open emergency off the owner's list", async () => {
  const { svc, form } = setup(demo);
  const lead = await form({ message: "water is pouring through the ceiling" });
  for (const at of ["1", "2", "3", "4", "5", "6", "7", "8 am", "9 am", "10 am", "11 am", "noon"]) await svc.message(lead.id, `dont call me before ${at}`);
  assert.equal(lead.handoffs.length, 10);
  assert.equal(lead.handoffs[0].kind, "emergency");
  // Not by anything else either.
  for (const kind of ["upset", "reschedule", "no_times", "long", "undelivered", "ai_declined", "person"]) flagNeedsYou(svc.ctx(lead, []), kind, kind);
  for (let i = 0; i < 12; i++) flagNeedsYou(svc.ctx(lead, []), "question", `q${i}`);
  assert.equal(lead.handoffs.length, 10);
  assert.ok(lead.handoffs.some((h) => h.kind === "emergency"));
});

test("trial visits from the demo don't show up once the business is live", async () => {
  const store = new Store(null);
  const trial = setup(demo, store);
  await trial.svc.message((await trial.form()).id, "1");
  assert.deepEqual([trial.svc.stats().booked, trial.svc.bookingList().length], [1, 1]);
  const { svc } = setup(live, store);
  assert.deepEqual([svc.stats().booked, svc.stats().bookingRate, svc.bookingList()], [0, 0, []]);
  assert.ok(svc.leadList().every((l) => !l.statusWords.includes("Booked")));
});

test("one conversation can't grow the data file without end", async () => {
  for (const first of ["STOP", "hello"]) {
    const { svc, form, kinds } = setup(demo);
    const lead = await form();
    await svc.message(lead.id, first);
    for (let i = 0; i < 300; i++) await svc.message(lead.id, `water is pouring in ${i}`);
    assert.ok(lead.transcript.length < 100, `${first}: ${lead.transcript.length}`);
    assert.equal(lead.transcript.at(-1).text, "water is pouring in 299");
    assert.ok(kinds("emergency").length <= 31, `${kinds("emergency").length} alerts`);
  }
});

test("a text conversation isn't found from the web", async () => {
  const { svc, text } = setup();
  const { lead } = await text("hello");
  await assert.rejects(svc.message(lead.id, "hello"), NotFoundError);
});

// ---- who counts as one visitor

test("an IPv6 household is one visitor", () => {
  const same = (...ips) => new Set(ips.map(visitorKey)).size === 1;
  assert.ok(same("2001:db8:1:2::", "2001:db8:1:2::7", "2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd", "2001:DB8:1:2:3::9"));
  assert.ok(!same("2001:db8:1:2::1", "2001:db8:1:3::1"));
  assert.ok(same("::ffff:203.0.113.9", "203.0.113.9"));
  assert.ok(!same("203.0.113.9", "203.0.113.10"));
  assert.ok(same("::1", "0:0:0:0:0:0:0:1"));
  assert.equal(visitorKey("unknown"), "unknown");
});

test("http: what a visitor writes in X-Forwarded-For doesn't make him a new visitor", async () => {
  const statuses = async (env, headers) => {
    const services = buildServices({ businesses: new Map([[live.id, live]]), store: new Store(null), agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now: () => MONDAY });
    const server = createServer({ services, defaultId: live.id, env, limits: { leadsPerIp: 1 } }).listen(0);
    try {
      const out = [];
      for (const h of headers) out.push((await fetch(`http://127.0.0.1:${server.address().port}/api/b/${live.id}/leads`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: "{}" })).status);
      return out;
    } finally { server.close(); }
  };
  const forged = [1, 2].map((i) => ({ "x-forwarded-for": `8.8.8.${i}, 7.7.7.7` }));
  assert.deepEqual(await statuses({ TRUST_PROXY: "true" }, forged), [400, 429]);
  assert.deepEqual(await statuses({ TRUST_PROXY: "2" }, forged), [400, 400]); // two proxies: the one before last
  assert.deepEqual(await statuses({ TRUST_PROXY: "true", RENDER: "true" }, [1, 2].map((i) => ({ "cf-connecting-ip": `2001:db8:1:2::${i}` }))), [400, 429]);
});

// ---- what the code review found

test("the form sent twice: the text still answers the times that were texted", async () => {
  const { svc, sent, text, form } = setup();
  const first = await form();
  await form({ name: "Pat J" });
  assert.equal(sent.length, 1);
  const { lead, reply } = await text("1");
  assert.equal(lead.continues, first.id);
  assert.match(reply, /booked for Mon, Nov 9, 12:00 PM/);
  assert.equal(svc.store.listBookings().length, 1);
});

test("a full day never drops an answer to our text, a stop or an emergency", async () => {
  const { svc, text, form, kinds } = setup({ ...live, limits: { leadsPerDay: 1 } });
  await form();
  await text("need a quote", "+15550104001");
  const over = await text("need a quote", "+15550104002"); // an ordinary one isn't dropped either
  assert.equal(over.lead.extra, "busy");
  assert.match(over.reply, /We have openings/);
  assert.equal((await text("stop texting me")).lead.status, "opted_out");
  assert.equal((await text("STOP", "+15550104003")).lead.status, "opted_out");
  assert.match((await text("water is pouring in", "+15550104004")).reply, /That sounds urgent/);
  assert.equal(kinds("emergency").length, 1);
  assert.equal(svc.store.listLeads().filter((l) => l.phoneE164 === "+15550104002").length, 1);
});

test("after STOP by text, calling off the visit booked on the web reaches the owner", async () => {
  const { svc, text, form, kinds } = setup();
  await svc.message((await form()).id, "1");
  await text("STOP");
  const { reply } = await text("I need to cancel my appointment");
  assert.equal(reply, null);
  assert.equal(kinds("reschedule").length, 1);
  await text("ok thanks");
  assert.equal(kinds("reschedule").length, 1);
});

test("a text that can't be sent goes to the owner, and doesn't use up the day's text", async () => {
  const { svc, form, text, kinds } = setup();
  const works = svc.sms;
  svc.sms = async () => ({ sent: false, reason: "twilio 500: error" });
  const lead = await form();
  assert.equal(kinds("undelivered").length, 1);
  assert.match(lead.statusReason, /could not be sent/);
  let tries = 0;
  svc.sms = async (m) => { tries++; return works(m); };
  assert.ok((await form()).texted);
  assert.equal(tries, 1);
  // Someone who said stop needs nobody to chase them.
  svc.sms = async () => { throw new Error("down"); };
  await text("STOP");
  assert.equal(kinds("undelivered").length, 1);
});

test("people who tried the demo aren't customers once the business is live", async () => {
  const store = new Store(null);
  const trial = setup(demo, store);
  const tried = await trial.form();
  await trial.svc.message(tried.id, "water is pouring in");
  assert.equal(trial.svc.stats().needsHuman, 1);
  const { svc, sent, form } = setup(live, store);
  assert.deepEqual([svc.stats().leads, svc.stats().needsHuman, svc.leadList()], [0, 0, []]);
  await assert.rejects(svc.message(tried.id, "1"), NotFoundError);
  await form();
  assert.deepEqual([svc.stats().leads, sent.length], [1, 1]);
});

test("records from before the demo mark get it while the business is still a demo", () => {
  const store = new Store(null);
  const start = (business) => buildServices({ businesses: new Map([[business.id, business]]), store, agent: new ScriptedAgent(), smsEnabled: false, now: () => MONDAY }).get(business.id);
  const old = { businessId: demo.id, leadId: "a", slot: "2026-11-09 12:00", createdAt: "2026-11-08T00:00:00Z" };
  store.data.leads.push({ id: "a", businessId: demo.id, phone: "1", status: "booked", createdAt: "2026-11-08T00:00:00Z", transcript: [] });
  store.data.bookings.push({ id: "b", ...old });
  start(demo);
  const svc = start(live);
  assert.deepEqual([svc.stats().leads, svc.bookingList().length], [0, 0]);
  assert.equal(svc.store.bookedSlots().size, 0);
  // A real customer stays one, even if the file says demo again for a day.
  svc.store.createLead({ phone: "2" });
  start(demo);
  assert.equal(start(live).stats().leads, 1);
});

test("a message as long as the server lets through is read quickly", async () => {
  const { svc, form, kinds } = setup();
  const lead = await form();
  await svc.message(lead.id, "STOP");
  for (const s of ["water ", "still water ", "stop texting ", "agua a ", "a"]) {
    const at = performance.now();
    await svc.message(lead.id, s.repeat(100_000).slice(0, 100_000));
    const ms = performance.now() - at;
    assert.ok(ms < 250, `"${s}" took ${ms.toFixed(0)} ms`);
  }
  // What matters is still found at either end.
  const filler = "the roof is old and has moss on it. ".repeat(2500);
  const before = kinds("emergency").length;
  await svc.message(lead.id, `${filler} Water is pouring through the ceiling`);
  assert.equal(kinds("emergency").length, before + 1);
  const other = await form();
  await svc.message(other.id, `${filler} STOP`);
  assert.equal(other.status, "opted_out");
});
