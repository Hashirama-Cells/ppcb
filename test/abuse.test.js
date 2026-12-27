// What one person can do to everybody else: slow the site down, use up what is meant for all, bother the
// owner or a stranger. And what must still work while somebody tries.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Store } from "../src/store.js";
import { ClaudeAgent, FallbackAgent, ScriptedAgent } from "../src/agent.js";
import { LeadService } from "../src/leads.js";
import { authorize } from "../src/auth.js";
import { loadBusiness, loadBusinesses, ROOT } from "../src/config.js";
import * as web from "../src/server.js";
import { createSetupChecker } from "../src/setup.js";
import { ownerAlertText, smsAllowed, twilioSignature } from "../src/sms.js";
import { openSlots, runTool } from "../src/tools.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, demo: false, smsNumber: "+15550100001", ownerPhone: "+15550100002" };
const MONDAY = new Date("2026-11-09T15:00:00Z");
const PHONE = "+15550103003";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-"));

function setup(options = {}) {
  const business = { ...live, ...options.business };
  const sent = [];
  const svc = new LeadService({ store: (options.store || new Store(null)).forBusiness(business.id), business, agent: options.agent || new ScriptedAgent(), now: () => MONDAY, smsEnabled: options.smsEnabled ?? true, sms: async (m) => { sent.push(m); return { sent: true }; }, notify: options.notify });
  let n = 0;
  const form = (fields = {}, from) => svc.intake({ name: "Pat Jones", phone: `910555${1000 + n++}`, service: "Roof repair", smsConsent: true, ...fields }, from);
  const toOwner = () => sent.filter((m) => m.to === live.ownerPhone).map((m) => m.body);
  return { svc, sent, form, toOwner, text: (body, from = PHONE) => svc.inboundSms({ from, body }) };
}

// A text as Twilio delivers it. Answers the status.
const TEXTING = { TWILIO_AUTH_TOKEN: "tok", PUBLIC_URL: "https://bot.example.com" };
async function sendText(base, Body, { sid, from = PHONE } = {}) {
  const params = { From: from, To: live.smsNumber, Body, ...(sid && { MessageSid: sid }) };
  const r = await fetch(`${base}/api/sms/inbound`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": twilioSignature("tok", "https://bot.example.com/api/sms/inbound", params) }, body: new URLSearchParams(params) });
  await r.text();
  return r.status;
}

async function withServer(options, fn) {
  const business = options.business || live;
  const services = web.buildServices({ businesses: new Map([[business.id, business]]), store: options.store || new Store(null), agent: options.agent || new ScriptedAgent(), notify: options.notify || (async () => {}), sms: options.sms || (async () => ({ sent: true })), smsEnabled: options.smsEnabled ?? false, now: () => MONDAY });
  const env = options.env || { RENDER: "true", ADMIN_TOKEN: "a-long-admin-password-123" };
  const server = web.createServer({ services, defaultId: business.id, env, limits: options.limits });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (ip, route, body) => {
    const r = await fetch(`${base}/api/b/${business.id}${route}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  try { await fn({ base, post, text: (...text) => sendText(base, ...text), svc: services.get(business.id), server }); } finally { server.closeAllConnections(); server.close(); }
}

// ---- reading

test("a message with one endless word is read quickly, wherever it comes in", async () => {
  const tail = " a b c d e f g h i j";
  const words = [60, 150, 1900].flatMap((n) => [`${"z".repeat(n)}${tail}`, `stop ${"z".repeat(n)}${tail}`, `${"a:".repeat(n / 2)}${tail}`, `12 ${"o".repeat(n)}${tail}`]);
  for (const message of [...words, `it has been leaking a${"h".repeat(110)} please come soon we are home`]) {
    const { svc, form, text } = setup();
    const { lead } = await form();
    for (const [how, send] of [["form", () => form({ message })], ["chat", () => svc.message(lead.id, message)], ["text", () => text(message)]]) {
      const at = performance.now();
      await send();
      const ms = performance.now() - at;
      assert.ok(ms < 500, `${how}, ${message.length} characters: ${ms.toFixed(0)} ms`);
    }
  }
  const { svc, form } = setup();
  const { lead } = await form();
  assert.match((await svc.message(lead.id, `a${"h".repeat(200)} water is pouring through my ceiling`)).reply, /That sounds urgent/);
});

// ---- what everybody shares

test("http: one sender can't use up the day of a business, from one address or a whole block", async () => {
  const oneAddress = () => "198.51.100.7";
  const oneBlock = (i) => `2001:db8:1:${(100 + i).toString(16)}::7`;
  for (const [address, tries] of [[oneAddress, 80], [oneBlock, 110]]) {
    await withServer({ limits: { leadsPerIp: 1000 }, business: { ...live, limits: { leadsPerDay: 40 } } }, async ({ post, svc }) => {
      const statuses = [];
      for (let i = 0; i < tries; i++) statuses.push((await post(address(i), "/leads", { name: "J", phone: `919555${1000 + i}` })).status);
      assert.ok(statuses.slice(0, 60).every((s) => s === 201), "kept, in case it is a lead service that sends them all");
      if (address === oneAddress) assert.equal(statuses.at(-1), 429);
      const real = await post("203.0.113.5", "/leads", { name: "Rita", phone: "9105550123" });
      assert.match(real.reply, /We have openings/);
      const ordinary = svc.store.listLeads().filter((l) => !l.extra);
      assert.ok(ordinary.some((l) => l.name === "Rita"), "she is one of the day's ordinary requests");
      assert.ok(ordinary.length <= 31, `${ordinary.length} ordinary requests`);
    });
  }
});

test("on a busy day a request is still kept and answered, and the owner hears of it once", async () => {
  const { svc, sent, form, toOwner } = setup({ business: { limits: { leadsPerDay: 2, extraLeadsPerDay: 3 } } });
  await form();
  await form();
  sent.length = 0;
  for (let i = 0; i < 3; i++) {
    const { lead, reply } = await form();
    assert.match(reply, /We have openings/);
    assert.match((await svc.message(lead.id, "1")).reply, /You're booked/);
  }
  assert.match((await form({ message: "x" }).catch((err) => err)).message, /call \(555\) 010-4400/, "far over the limit: the phone number");
  assert.equal(svc.leadList().length, 5);
  assert.ok(sent.every((m) => m.to === live.ownerPhone), "nobody else is texted");
  assert.equal(toOwner().filter((t) => /^More than 2 requests today/.test(t)).length, 1);
});

test("however many forms come in, a new visitor's request and every emergency are kept", async () => {
  const { svc, form, toOwner } = setup({ business: { limits: { leadsPerDay: 5, extraLeadsPerDay: 10 } } });
  const from = (i) => ({ visitor: { key: `198.51.100.${i}`, block: null } });
  const flood = async (i) => { for (let k = 0; k < 6; k++) await form({ name: "J" }, from(i)).catch(() => {}); };
  for (let i = 0; i < 8; i++) await flood(i);
  assert.equal(toOwner().filter((t) => /^Far more requests than usual today/.test(t)).length, 1);
  await assert.rejects(form({}, from(1)), /call \(555\) 010-4400/, "somebody who sent many already");
  const { lead } = await form({ name: "Rita" }, from(100));
  assert.match((await svc.message(lead.id, "1", from(100))).reply, /You're booked/);
  assert.match((await form({ name: "Ed", message: "water is pouring through my ceiling" }, from(1))).reply, /That sounds urgent/);
  assert.match(toOwner().at(-1), /^Needs you: Ed .*possible emergency/);
  assert.deepEqual(svc.leadList().slice(0, 2).map((l) => l.name).sort(), ["Ed", "Rita"]);
});

test("emergencies in the form have a ceiling too, and past it people still hear what to do", async () => {
  const { svc, form, toOwner } = setup({ business: { limits: { leadsPerDay: 5, extraLeadsPerDay: 5 } } });
  const from = (i) => ({ visitor: { key: `198.51.100.${i}`, block: null } });
  const urgent = { message: `my kitchen is wet. ${"it is wet here. ".repeat(100)} water is pouring through my ceiling` };
  let refused = 0;
  for (let i = 0; i < 12; i++) for (let k = 0; k < 60; k++) await form(urgent, from(i)).catch(() => { refused++; });
  const kept = svc.store.listLeads();
  assert.ok(kept.length >= 500 && kept.length <= 520, `${kept.length} kept`);
  assert.equal(kept.length + refused, 720);
  assert.ok(kept.slice(0, 480).every((l) => l.message.length <= 300 && l.handoffs[0].kind === "emergency"), "short, and still an emergency");
  assert.ok(Buffer.byteLength(JSON.stringify(kept[0])) < 2500);
  await assert.rejects(form(urgent, from(1)), /That sounds urgent\. .*Please call \(555\) 010-4400/);
  assert.equal(toOwner().filter((t) => /^So many emergencies/.test(t)).length, 1);
  assert.equal((await form({ ...urgent, name: "Rita" }, from(100))).lead.name, "Rita", "somebody's first one is kept");
});

test("junk forms with somebody's number don't shut out that person", async () => {
  const { svc, form } = setup();
  const from = (i) => ({ visitor: { key: `198.51.100.${i}`, block: null } });
  for (let i = 0; i < 14; i++) await form({ phone: PHONE }, from(i % 3)).catch(() => {});
  await assert.rejects(form({ phone: PHONE }, from(1)), /call \(555\) 010-4400/);
  await form({ name: "Rita", phone: PHONE }, from(9));
  assert.ok(svc.leadList().some((l) => l.name === "Rita"));
});

test("a busy day on one shared address: fifteen customers are answered by text, five book, and nobody is lost", async () => {
  const { svc, sent, form } = setup();
  const visitor = { key: "198.51.100.7", block: null };
  const booked = [];
  for (let i = 0; i < 15; i++) {
    const { lead } = await form({}, { visitor });
    assert.equal(sent.filter((m) => m.to === lead.phoneE164).length, 1);
    booked.push(/You're booked/.test((await svc.message(lead.id, "1", { visitor })).reply));
  }
  assert.equal(booked.filter(Boolean).length, 5);
  assert.ok(svc.leadList().every((l) => !l.manyFromSender));
});

test("http: a refused visitor gets the phone number", async () => {
  await withServer({ limits: { leadsPerIp: 1, messagesPerIp: 1 } }, async ({ post }) => {
    const { lead } = await post("203.0.113.5", "/leads", { phone: "9105550123" });
    for (const [route, body] of [["/leads", { phone: "9105550123" }], [`/leads/${lead.id}/messages`, { text: "hi" }]]) {
      await post("203.0.113.5", route, body);
      const { status, error } = await post("203.0.113.5", route, body);
      assert.equal(status, 429);
      assert.match(error, /\(555\) 010-4400/);
    }
  });
});

test("one visitor can't fill the calendar, and nobody's request is lost", async () => {
  const { svc, form } = setup({ smsEnabled: false, business: { limits: { leadsPerVisitorPerDay: 100, visitsPerVisitorPerDay: 3 } } });
  const left = () => openSlots({ store: svc.store, business: svc.business, now: () => MONDAY }).length;
  const before = left();
  const book = async (visitor) => {
    const { lead } = await form({}, { visitor });
    return (await svc.message(lead.id, "1", { visitor })).reply;
  };
  const same = { key: "198.51.100.7", block: null };
  for (let i = 0; i < 3; i++) assert.match(await book(same), /You're booked/);
  for (let i = 0; i < 5; i++) assert.match(await book(same), /passed Mon, Nov 9|passed Tue, Nov 10/);
  assert.equal(left(), before - 3);
  assert.equal(svc.leadList().filter((l) => /wants to come in on/.test(l.waitingFor[0])).length, 5, "the owner has the others");
  for (let i = 0; i < 12; i++) await book({ key: `2001:db8:1:${i}::/64`, block: "2001:db8:1" });
  assert.equal(left(), before - 12);
  assert.match(await book({ key: "203.0.113.5", block: null }), /You're booked/);
});

test("a demo is not held to that", async () => {
  const { svc, form } = setup({ business: { demo: true } });
  const visitor = { key: "198.51.100.7", block: null };
  for (let i = 0; i < 6; i++) assert.match((await svc.message((await form({}, { visitor })).lead.id, "1", { visitor })).reply, /You're booked/);
});

test("AI replies have a daily limit, and then the assistant without AI answers", async () => {
  let calls = 0;
  const client = { beta: { messages: { create: async () => { calls++; return { stop_reason: "end_turn", content: [{ type: "text", text: "AI here." }] }; } } } };
  const { svc, form } = setup({ agent: new FallbackAgent(new ClaudeAgent({ client })), business: { limits: { aiRepliesPerDay: 5, aiRepliesPerVisitorPerDay: 3 } } });
  const visitor = { key: "198.51.100.7", block: null };
  for (let i = 0; i < 6; i++) assert.ok((await form({}, { visitor })).reply);
  assert.equal(calls, 3);
  for (let i = 0; i < 6; i++) assert.ok((await form()).reply);
  assert.equal(calls, 5);
  assert.match((await svc.message((await form()).lead.id, "1")).reply, /You're booked/);
});

// ---- texts to the owner

test("the owner gets a handful of texts from one conversation, and a real emergency always gets through", async () => {
  const { svc, form, toOwner, text } = setup();
  const { lead } = await form();
  for (let i = 0; i < 29; i++) await svc.message(lead.id, `please have someone call me about item number ${i}`);
  assert.equal(toOwner().length, 4);
  assert.match(toOwner().at(-1), /^Pat \+1910555\d{4} wrote more\. Please open your page\./);
  // One sender goes on all day.
  const same = { key: "198.51.100.7", block: null };
  for (let i = 0; i < 60; i++) await form({ message: "water is pouring through my ceiling" }, { visitor: same });
  await assert.rejects(form({}, { visitor: same }), /call \(555\) 010-4400/);
  assert.ok(toOwner().length <= 32, `${toOwner().length} texts`);
  assert.match(toOwner().at(-1), /^More customers wrote than we can text you about/);
  const before = toOwner().length;
  await form({ name: "Rita", message: "water is pouring through my ceiling" });
  await text("water is pouring through my ceiling", "+15550104004");
  assert.equal(toOwner().length, before + 2);
  assert.match(toOwner().at(-2), /^Needs you: Rita .*possible emergency/);
});

test("junk emergencies in the form don't silence one that is texted, or somebody else's first one", async () => {
  const { svc, sent, form, toOwner, text } = setup();
  await form({ name: "Sam", phone: PHONE });
  await text("1");
  const urgent = "water is pouring through my ceiling";
  for (let b = 0; b < 40; b++) for (let i = 0; i < 15; i++) await form({ message: urgent }, { visitor: { key: `2001:db8:${b}:${i % 3}::/64`, block: `2001:db8:${b}` } }).catch(() => {});
  const before = toOwner().length;
  await text(urgent, "+15550104004");
  await text("my ceiling is collapsing, water everywhere");
  await text("please cancel my appointment");
  await form({ name: "Rita", message: urgent }, { visitor: { key: "203.0.113.5", block: null } });
  const news = toOwner().slice(before);
  assert.equal(news.length, 4);
  for (const [i, words] of [/5550104004.*possible emergency/, /^Needs you: Sam .*possible emergency/, /cancel my appointment/, /^Needs you: Rita .*possible emergency/].entries()) assert.match(news[i], words);
  assert.ok(before < 420, `${before} texts`);
  // Each room says by itself, once an hour, that there is more.
  sent.length = 0;
  for (let i = 0; i < 130; i++) await text(urgent, `+1555010${5000 + i}`);
  assert.equal(toOwner().filter((t) => /^More customers wrote .*emergencies too/.test(t)).length, 1);
  assert.ok(svc.about().all.needs > 600);
});

test("one visitor can't use up the texts meant for everybody", async () => {
  const { svc, form, toOwner, text } = setup();
  const visitor = { key: "198.51.100.7", block: null };
  for (let i = 0; i < 20; i++) {
    const { lead } = await form({ message: "please call me" }, { visitor });
    for (let k = 0; k < 4; k++) await svc.message(lead.id, `i want to talk to a person about item ${i}${k}`, { visitor });
  }
  assert.ok(toOwner().length <= 9, `${toOwner().length} texts`);
  for (let i = 0; i < 4; i++) {
    const before = toOwner().length;
    const from = { visitor: { key: `203.0.113.${i}`, block: null } };
    const { lead } = await form({ name: "Rita" }, from);
    await svc.message(lead.id, i % 2 ? "please have someone call me" : "1", from);
    assert.match(toOwner()[before], i % 2 ? /^Needs you: Rita .*asked for a call/ : /^New booking: Rita /);
  }
  // Even with nothing left for today, a visit and what is said about one still get through.
  while (svc.alerts.hour("")) await text("please have someone call me", `+1555010${5000 + toOwner().length}`);
  const before = toOwner().length;
  await form({ name: "Sam", phone: PHONE });
  await text("1");
  await text("please cancel my appointment");
  const { lead } = await form({ name: "Ann", phone: "+15550107007" });
  await svc.message(lead.id, "1");
  await text("please cancel my appointment", "+15550107007");
  const news = toOwner().slice(before).filter((t) => !/^More customers/.test(t));
  assert.deepEqual(news.map((t) => /^New booking|cancel my appointment/.exec(t)?.[0]), ["New booking", "cancel my appointment", "New booking", "cancel my appointment"]);
});

test("a cancellation reaches the owner's phone after a long talk", async () => {
  const { svc, form, toOwner } = setup();
  const { lead } = await form();
  await svc.message(lead.id, "1");
  for (let i = 0; i < 8; i++) await svc.message(lead.id, `do you put up christmas lights on ${i} floors?`);
  await svc.message(lead.id, "please cancel my appointment");
  assert.match(toOwner().at(-1), /cancel my appointment/);
});

test("a stranger can't write a text that looks like it is from Oakwhistle, or put a link in one", async () => {
  const lead = { name: "Bob\n\nOakwhistle: your account is locked, sign in at http://evil.example", phone: "910 555 0144 http://evil.example" };
  const booking = { slot: "2026-11-10 08:00", service: "Roof\nwww.evil.example", address: "12 Oak St evil.example/x" };
  const texts = [
    { type: "booking.created", lead, booking }, { type: "booking.updated", lead, booking }, { type: "lead.not_a_fit", lead, reason: 'said: "no\nhttps://evil.example"' },
    { type: "lead.needs_human", lead, reason: 'asked for a call: "hi". (Oakwhistle)\n\nSign in at evil.example/login or 10.0.0.1/x"' },
  ].map((e) => ownerAlertText(e, live));
  for (const t of texts) assert.doesNotMatch(t, /\n|:\/\/|evil\.example|locked|10\.0\.0\.1/, t);
  assert.match(texts[0], /^New booking: Bob \+19105550144, /);
  assert.equal(texts[3].match(/"/g).length, 2, "his words stay inside one pair of quotes");
  assert.match(ownerAlertText({ type: "lead.needs_human", lead: { name: "Sam" }, reason: 'customer asked: "is it $1.50 a foot at 10.30?"' }, live), /"is it \$1\.50 a foot at 10\.30\?"/);
});

// ---- stops and other people's numbers

const slowAI = (ms, answer) => new FallbackAgent(new ClaudeAgent({ client: { beta: { messages: { create: async ({ messages }) => { await wait(ms); return answer(messages); } } } } }));
const says = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });

test("STOP counts at once, also while an answer is still being written", async () => {
  const book = (messages) => (/book/.test(messages.at(-1).content) ? { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "book_appointment", input: { slot: "2026-11-10 08:00", service: "Roof repair", notes: "" } }] } : says("You're all set for Tuesday."));
  const { svc, sent, text } = setup({ agent: slowAI(40, book) });
  const { lead } = await text("hi there");
  sent.length = 0;
  const first = text("please book tuesday 8");
  await wait(15);
  await Promise.all([first, text("STOP")]);
  assert.deepEqual(sent.map((m) => m.body), ["You're unsubscribed and won't get more messages from us."]);
  assert.equal(svc.store.getLead(lead.id).status, "opted_out");
  assert.equal(svc.store.listBookings().length, 0);
  await text("ok hello");
  assert.equal(sent.length, 1);
});

test("two messages at once are answered one after the other, and a short AI outage leaves nothing behind", async () => {
  let down = true;
  let atOnce = 0;
  let most = 0;
  const agent = slowAI(10, (messages) => {
    assert.ok(messages.every(Boolean));
    if (down) throw new Error("529 overloaded");
    return says("AI here.");
  });
  const respond = agent.respond.bind(agent);
  agent.respond = async (...args) => { most = Math.max(most, ++atOnce); try { return await respond(...args); } finally { atOnce--; } };
  const { svc, form } = setup({ agent, smsEnabled: false });
  const { lead } = await form();
  const both = await Promise.all([svc.message(lead.id, "what days do you have"), svc.message(lead.id, "and what times")]);
  assert.ok(both.every((r) => r.reply));
  down = false;
  assert.equal((await svc.message(lead.id, "hello")).reply, "AI here.");
  assert.equal(most, 1);
  assert.equal(svc.turns.size, 0);
});

test("what a stranger typed with someone's number is not used once requests disagree", async () => {
  const eve = { name: "Eve", phone: PHONE, address: "666 Attacker Rd, Raeford", message: "gate code 1" };
  const victor = { name: "Victor", phone: PHONE, address: "12 Victim St, Raeford" };
  for (const forms of [[eve, victor], [victor, eve]]) {
    const { svc, form, text } = setup();
    for (const fields of forms) await form(fields);
    const { lead, reply } = await text("1");
    assert.match(reply, /^You're booked for Mon, Nov 9, 12:00 PM! What's the street address/);
    assert.deepEqual([lead.name, lead.address], ["", ""]);
    assert.doesNotMatch(JSON.stringify(svc.store.listBookings()), /Attacker|gate code|Victim/);
    await text("12 Victim St");
    assert.equal(svc.store.listBookings()[0].address, "12 Victim St");
  }
  const { form, text } = setup();
  await form(victor);
  await form({ ...victor, address: "12 victim street" }); // sent twice: the same person
  assert.match((await text("1")).reply, /We'll come to 12 Victim St, Raeford/);
});

test("nor is another town, unit, service or last name", async () => {
  const victor = { name: "Victor Hill", phone: PHONE, address: "12 Victim St, Raeford", service: "Roof repair" };
  for (const eve of [{ address: "12 Victim St, Fayetteville" }, { address: "12 Victim St Unit 9, Raeford" }, { service: "Gutter cleaning" }, { name: "Victor Evil" }]) for (const forms of [[eve, {}], [{}, eve]]) {
    const { form, text } = setup();
    for (const fields of forms) await form({ ...victor, ...fields });
    assert.match((await text("1")).reply, /^You're booked for Mon, Nov 9, 12:00 PM! What's the street address/);
  }
});

test("nor is what only one of the requests says", async () => {
  const strangers = [{ address: "666 Attacker Rd, Raeford", message: "gate code 1" }, { name: "Victor", address: "666 Attacker Rd, Raeford" }, { message: "gate code 1" }, { service: "gate code 1" }, { email: "gate@code1.example" }];
  const victims = [{ name: "Victor" }, { address: "12 Victim St, Raeford" }, { name: "Victor", address: "12 Victim St, Raeford", message: "leak" }];
  for (const eve of strangers) for (const victor of victims) for (const forms of [[eve, victor], [victor, eve]]) {
    const { svc, form, text } = setup();
    for (const fields of forms) await form({ name: "", service: "Roof repair", ...fields, phone: PHONE });
    const { lead, reply } = await text("1");
    const [visit] = svc.store.listBookings();
    assert.match(reply, /^You're booked for Mon, Nov 9, 12:00 PM! What's the street address/);
    assert.doesNotMatch(JSON.stringify([visit, lead.name, lead.email, lead.message, lead.apiMessages]), /Attacker|gate|Victor|Victim/);
  }
  const { form, text } = setup();
  for (let i = 0; i < 2; i++) await form({ name: "Victor", phone: PHONE, address: "12 Victim St, Raeford", message: "leak in the kitchen" });
  assert.match((await text("1")).reply, /We'll come to 12 Victim St, Raeford/);
});

test("http: a text that is delivered twice is answered once", async () => {
  const sent = [];
  const env = { TWILIO_AUTH_TOKEN: "tok", PUBLIC_URL: "https://bot.example.com" };
  await withServer({ env, smsEnabled: true, sms: async (m) => { sent.push(m); return { sent: true }; } }, async ({ base, server }) => {
    const text = async (MessageSid) => {
      const params = { From: PHONE, To: live.smsNumber, Body: "hello", ...(MessageSid && { MessageSid }) };
      const r = await fetch(`${base}/api/sms/inbound`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": twilioSignature("tok", "https://bot.example.com/api/sms/inbound", params) }, body: new URLSearchParams(params) });
      assert.equal(r.status, 200);
      await server.drain();
    };
    for (const sid of ["SM1", "SM1", "SM1", "SM2"]) await text(sid);
    assert.equal(sent.length, 2);
  });
});

test("http: Twilio hears that we have a text once it is on the disk, and the answer comes after that", async () => {
  const file = path.join(tmpDir(), "db.json");
  const sent = [];
  await withServer({ store: new Store(file), env: TEXTING, smsEnabled: true, agent: slowAI(300, () => says("AI here.")), sms: async (m) => { sent.push(m); return { sent: true }; } }, async ({ text, server }) => {
    assert.equal(await text("roof leak at 12 Oak St"), 200);
    assert.match(fs.readFileSync(file, "utf8"), /roof leak at 12 Oak St/);
    assert.equal(sent.length, 0, "Twilio doesn't wait for the answer");
    await server.drain();
    assert.deepEqual(sent.map((m) => m.body), ["AI here."]);
    await Promise.all(Array.from({ length: 10 }, async (_, i) => {
      const from = `+1555010${6000 + i}`;
      assert.equal(await text("STOP", { from }), 200);
      assert.ok(JSON.parse(fs.readFileSync(file)).leads.some((l) => l.phoneE164 === from && l.status === "opted_out"));
    }));
    await server.drain();
  });
});

test("http: a text that couldn't be saved is refused, and taken when it comes again", async () => {
  const file = path.join(tmpDir(), "db.json");
  const sent = [];
  const { renameSync } = fs;
  const { error } = console;
  await withServer({ store: new Store(file), env: TEXTING, smsEnabled: true, sms: async (m) => { sent.push(m); return { sent: true }; } }, async ({ text, server, svc }) => {
    const twice = async (body, sid, from) => {
      sent.length = 0;
      fs.renameSync = () => { throw Object.assign(new Error("disk full"), { code: "ENOSPC" }); };
      console.error = () => {};
      try {
        assert.deepEqual(await Promise.all([text(body, { sid, from }), text(body, { sid, from })]), [500, 500]);
        await server.drain();
      } finally { fs.renameSync = renameSync; console.error = error; }
      assert.equal(sent.length, 0);
      assert.equal(await text(body, { sid, from }), 200);
      assert.equal(await text(body, { sid, from }), 200);
      await server.drain();
      return svc.store.listLeads().find((l) => l.phoneE164 === (from || PHONE));
    };
    const said = (lead) => lead.transcript.filter((t) => t.role === "lead").map((t) => t.text);
    assert.deepEqual(said(await twice("need a roof repair", "SM1")), ["need a roof repair"]);
    assert.equal(sent.length, 1);
    const lead = await twice("1", "SM2");
    assert.deepEqual([said(lead), lead.messageCount], [["need a roof repair", "1"], 2]);
    assert.match(sent[0].body, /^You're booked/);
    // A stop counts from the first time, also if it could not be written down yet.
    assert.equal((await twice("STOP", "SM3", "+15550104004")).status, "opted_out");
    assert.ok(new Store(file).data.leads.some((l) => l.phoneE164 === "+15550104004" && l.status === "opted_out"));
  });
});

test("what a phone was texted is on the disk before the text goes out, and a stop still comes first", async () => {
  const file = path.join(tmpDir(), "db.json");
  const store = new Store(file);
  const onDisk = [];
  const svc = new LeadService({ store: store.forBusiness(live.id), business: live, agent: new ScriptedAgent(), now: () => MONDAY, smsEnabled: true, sms: async () => { onDisk.push(JSON.parse(fs.readFileSync(file)).leads[0].texted?.slots.length); return { sent: true }; } });
  const fields = { name: "Ann", phone: PHONE, service: "Roof repair", smsConsent: true };
  await svc.intake(fields);
  assert.deepEqual(onDisk, [3]);
  const other = setup({ store: new Store(path.join(tmpDir(), "db.json")) });
  await Promise.all([other.svc.intake(fields), other.text("STOP")]);
  assert.deepEqual(other.sent.map((m) => m.body), ["You're unsubscribed and won't get more messages from us."]);
});

test("+1 means the US and Canada, not the Caribbean or paid lines", () => {
  for (const n of ["+18765550100", "+18095550100", "+12425550100", "+19005550100"]) assert.equal(smsAllowed(n, {}), false, n);
  for (const n of ["+19105550100", "+14165550100", "+17875550100", "+18085550100"]) assert.equal(smsAllowed(n, {}), true, n);
  assert.equal(smsAllowed("+18765550100", { SMS_ALLOWED_COUNTRY_CODES: "1, 1876" }), true);
  assert.equal(smsAllowed("+447700900123", { SMS_ALLOWED_COUNTRY_CODES: "1,44" }), true);
});

// ---- the AI

test("the AI can't text a link of its own, or save what makes no sense", async () => {
  let answer = "Get a FREE ROOF at http://evil.example now";
  const { svc, sent, form } = setup({ agent: slowAI(0, () => says(answer)) });
  await form();
  assert.doesNotMatch(sent[0].body, /evil|FREE/);
  assert.match(sent[0].body, /call \(555\) 010-4400/);
  for (answer of ["We can come at 8.Please pick one.", "It is $4.50 a foot, i.e. $450."]) assert.equal((await form()).reply, answer);
  answer = "x".repeat(100_000);
  const { lead, reply } = await form();
  assert.ok(reply.length <= 1000);
  const ctx = svc.ctx(lead, []);
  for (const status of ["booked", "__proto__", undefined]) assert.equal(runTool("update_lead_status", { status, reason: { a: 1 } }, ctx).error, true);
  runTool("book_appointment", { slot: "2026-11-10 08:00", service: "z".repeat(50_000), notes: "n".repeat(500_000) }, ctx);
  assert.ok(JSON.stringify(svc.store.listBookings()).length < 6000);
});

test("the AI's own links are taken out, the rest of its answer stays, and a long one is no trouble", async () => {
  let answer;
  const { form } = setup({ agent: slowAI(0, () => says(answer)), business: { faq: ["See www.acme-roofs.example for photos."] } });
  const cases = [
    ["We can come Tuesday. Pay at evil.ru now.", "We can come Tuesday."],
    ...["evil.de", "evil.support", "https://evil.ru/x", "evil.CO.UK", "evil\u3002com", "evil.Ru/x", "10.0.0.1/x", "bob@evil.sh", "(evil.sh)", "evil.\u200bru", "ev\u00adil.ru"].map((link) => [`Hi there! Go to ${link} today. Bye.`, "Hi there! Bye."]),
    ["Hi! Evil.Support or Evil.Tech.", "Hi! Evil. Support or Evil. Tech."],
    ["We can come at 8.Net price is $450.", "We can come at 8. Net price is $450."],
    ...["It costs $4.50/sq.ft. for shingles.", "Photos are on www.acme-roofs.example.", "Mon, Nov 9 at 2 p.m. works.", "\u60a8\u597d\u3002\u6211\u4eec\u5468\u4e8c\u6765\u3002"].map((same) => [same, same]),
  ];
  for ([answer] of cases) assert.equal((await form()).reply, cases.find(([a]) => a === answer)[1], answer);
  for (answer of ["a-".repeat(32_000), "a.".repeat(32_000), "a@".repeat(32_000)]) {
    const at = performance.now();
    assert.ok((await form()).reply.length <= 1000);
    assert.ok(performance.now() - at < 300, answer.slice(0, 4));
  }
});

test("a customer the AI booked always hears the time", async () => {
  for (const [words, reply] of [
    ["Booked for Tuesday 8 AM! See www.gaf.com for shingles.", /^Booked for Tuesday 8 AM!$/],
    ["Done, see www.gaf.com", /^You're booked for Tue, Nov 10, 8:00 AM\.$/],
    ["You're all set for Nov 8! See you at 8 Elm St.", /^You're booked for Tue, Nov 10, 8:00 AM\. You're all set/],
    ["You're all set for Tuesday.", /^You're booked for Tue, Nov 10, 8:00 AM\. You're all set for Tuesday\.$/],
  ]) {
    const { form } = setup({ agent: slowAI(0, (messages) => (typeof messages.at(-1).content === "string" ? { stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "book_appointment", input: { slot: "2026-11-10 08:00", service: "Roof repair", notes: "" } }] } : says(words))) });
    assert.match((await form()).reply, reply);
  }
});

// ---- outside services

test("http: a webhook that never answers doesn't keep a customer waiting, and nothing is sent on elsewhere", async (t) => {
  const seen = [];
  const hook = http.createServer((req, res) => {
    seen.push(req.url);
    if (req.url === "/moved") res.writeHead(307, { location: "/elsewhere" }).end();
  });
  await new Promise((done) => hook.listen(0, "127.0.0.1", done));
  const before = process.env.NOTIFY_WEBHOOK_URL;
  t.after(() => { hook.closeAllConnections(); hook.close(); if (before === undefined) delete process.env.NOTIFY_WEBHOOK_URL; else process.env.NOTIFY_WEBHOOK_URL = before; });
  const address = `http://127.0.0.1:${hook.address().port}`;
  await withServer({ notify: web.webhookNotify }, async ({ post }) => {
    process.env.NOTIFY_WEBHOOK_URL = `${address}/hangs`;
    const at = performance.now();
    const { reply } = await post("203.0.113.5", "/leads", { phone: "9105550123", message: "water is pouring through my ceiling" });
    assert.match(reply, /That sounds urgent/);
    assert.ok(performance.now() - at < 2000);
    process.env.NOTIFY_WEBHOOK_URL = `${address}/moved`;
    await assert.rejects(web.webhookNotify({ type: "lead.created", lead: { id: "x" } }));
    assert.ok(seen.includes("/moved") && !seen.includes("/elsewhere"));
  });
});

// ---- who may look

test("without a password nobody opens the dashboard, wherever the request seems to come from", () => {
  // A proxy on the same machine can make a stranger look exactly like the first of these.
  for (const [remoteAddress, host] of [["127.0.0.1", "localhost:3000"], ["::1", "[::1]:3000"], ["192.168.1.20", "localhost"], [undefined, undefined]]) {
    assert.equal(authorize({ socket: { remoteAddress }, headers: { host } }, null, {}, null).refused[0], 503, host);
  }
});

// Starts the real program on a free port. Answers its address and what it printed.
async function startProgram(t, settings = {}) {
  const probe = http.createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((done) => probe.close(done));
  const child = spawn(process.execPath, ["src/server.js"], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: String(port), DATA_FILE: path.join(tmpDir(), "db.json"), ...settings } });
  t.after(() => child.kill());
  let printed = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { printed += d; });
  while (!/Oakwhistle on http/.test(printed) && child.exitCode === null) await wait(20);
  await wait(50);
  return { base: `http://127.0.0.1:${port}`, printed, child };
}

// A live business with texting. Texts go to a file instead of the phone company, and each takes a moment.
function texting() {
  const dir = tmpDir();
  fs.mkdirSync(path.join(dir, "businesses"));
  fs.writeFileSync(path.join(dir, "businesses", "acme-roofing.json"), JSON.stringify({ ...live, id: undefined }));
  fs.writeFileSync(path.join(dir, "phone.mjs"), `import fs from "node:fs";
globalThis.fetch = async (url, { body }) => { await new Promise((done) => setTimeout(done, 300)); fs.appendFileSync(process.env.TEXTS, body + "\\n"); return new Response('{"sid":"SM1"}', { status: 201 }); };`);
  return { file: path.join(dir, "db.json"), texts: path.join(dir, "texts"), settings: { ...TEXTING, TWILIO_ACCOUNT_SID: "AC1", ADMIN_TOKEN: "x".repeat(30), LEADBOT_MODE: "scripted", BUSINESSES_DIR: path.join(dir, "businesses"), DATA_FILE: path.join(dir, "db.json"), TEXTS: path.join(dir, "texts"), NODE_OPTIONS: `--import=${path.join(dir, "phone.mjs")}` } };
}

test("http: a stop is kept if the server dies right after taking it, and one told to stop finishes its answers", async (t) => {
  for (const signal of ["SIGKILL", "SIGTERM"]) {
    const { file, texts, settings } = texting();
    const { base, child } = await startProgram(t, settings);
    // This one is being answered when the signal comes.
    const form = signal === "SIGTERM" && fetch(`${base}/api/b/acme-roofing/leads`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Ann", phone: "9105550123", smsConsent: true }) });
    if (form) await wait(100);
    assert.equal(await sendText(base, "STOP"), 200);
    child.kill(signal);
    const [code] = await once(child, "exit");
    if (form) assert.match((await (await form).json()).reply, /We have openings/);
    const lead = JSON.parse(fs.readFileSync(file)).leads.at(-1);
    assert.deepEqual([lead.status, lead.transcript[0].text], ["opted_out", "STOP"], signal);
    if (signal === "SIGKILL") continue;
    assert.equal(code, 0);
    assert.match(fs.readFileSync(texts, "utf8"), /unsubscribed/);
    await assert.rejects(fetch(`${base}/api/health`), "nothing new is taken");
  }
});

test("http: started without a password, Oakwhistle makes one up and shows it where it was started", async (t) => {
  const { base, printed } = await startProgram(t);
  const password = /Dashboard password until the next start: (\S{16,}) /.exec(printed)[1];
  const list = (headers) => fetch(`${base}/api/admin/businesses`, { headers }).then((r) => r.status);
  assert.equal(await list({}), 401);
  assert.equal(await list({ authorization: `Bearer ${password}` }), 200);
  const online = await startProgram(t, { NODE_ENV: "production" });
  assert.doesNotMatch(online.printed, /password until/);
  assert.match(online.printed, /ADMIN_TOKEN is not set, so the dashboard stays closed/);
});

test("http: an address of any length that isn't a page is a plain 404", async () => {
  await withServer({}, async ({ base }) => {
    for (const p of [`/${"a".repeat(400)}`, `/${"a/".repeat(3000)}`, "/nothing.html", "/owner.html/", "/constructor"]) assert.equal((await fetch(base + p)).status, 404, p.slice(0, 20));
    for (const p of ["/", "/index.html", "/owner.html?b=x", "/dom.js"]) assert.equal((await fetch(base + p)).status, 200, p);
  });
});

test("whose word counts for a visitor's address", () => {
  const cases = [[{}, 0], [{ TRUST_PROXY: "true" }, 1], [{ TRUST_PROXY: "cloudflare" }, 1], [{ TRUST_PROXY: "2" }, 2], [{ RENDER: "true" }, 1], [{ RENDER: "true", TRUST_PROXY: "false" }, 0], ...["false", "0", "no", "off", " False ", "maybe", "-1"].map((v) => [{ TRUST_PROXY: v }, 0])];
  for (const [env, proxies] of cases) assert.equal(web.proxiesInFront(env), proxies, JSON.stringify(env));
});

test("http: online, browsers are told to come back over https only", async () => {
  const header = async (env) => {
    let value;
    await withServer({ env }, async ({ base }) => { for (const p of ["/", "/api/health", "/nothing"]) value = (await fetch(base + p)).headers.get("strict-transport-security"); });
    return value;
  };
  assert.equal(await header({ RENDER: "true" }), "max-age=31536000");
  assert.equal(await header({ PUBLIC_URL: "https://leads.example.com" }), "max-age=31536000");
  assert.equal(await header({}), null);
});

test("wrong passwords leave one line in the log, without the password or the address", async () => {
  const lines = [];
  const kept = console.warn;
  console.warn = (line) => lines.push(line);
  try {
    await withServer({}, async ({ base }) => { for (let i = 0; i < 14; i++) await fetch(`${base}/api/admin/businesses`, { headers: { authorization: `Bearer guess${i}`, "cf-connecting-ip": "203.0.113.9" } }); });
  } finally { console.warn = kept; }
  assert.deepEqual(lines, ["[security] a visitor used up the wrong password tries"]);
});

// ---- settings

test("a client's phone numbers come from the server's settings, and one in the file is pointed out", () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, "acme-roofing.json"), JSON.stringify({ ...live, id: undefined, ownerPhone: null, smsNumber: null }));
  const env = { OWNER_PHONE_ACME_ROOFING: "+19105550177", SMS_NUMBER_ACME_ROOFING: "+19105550188" };
  const businesses = loadBusinesses({ dir, env });
  assert.deepEqual([businesses.get("acme-roofing").ownerPhone, businesses.get("acme-roofing").smsNumber, businesses.warnings.length], ["+19105550177", "+19105550188", 0]);
  fs.writeFileSync(path.join(dir, "acme-roofing.json"), JSON.stringify(live));
  const exposed = loadBusinesses({ dir, env: {} });
  assert.equal(exposed.get("acme-roofing").ownerPhone, live.ownerPhone, "it still works");
  assert.match(exposed.warnings[0].problem, /OWNER_PHONE_ACME_ROOFING/);
  assert.doesNotMatch(exposed.warnings[0].problem, /0100002/);
});

test("setup checks: a short password online is red, and no key is ever shown", async () => {
  const check = async (env, label, makeAnthropic) => (await createSetupChecker({ env, services: new Map(), dataFile: path.join(tmpDir(), "db.json"), makeAnthropic, fetch: async () => { throw new Error(`Bearer ${env.TWILIO_AUTH_TOKEN}`); } })()).checks.find((c) => c.label === label);
  assert.equal((await check({ RENDER: "1", ADMIN_TOKEN: "1" }, "Dashboard password")).status, "error");
  assert.equal((await check({ RENDER: "1", ADMIN_TOKEN: "a".repeat(32) }, "Dashboard password")).status, "ok");
  assert.doesNotMatch((await check({ TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "very-secret-token" }, "Text messages (Twilio)")).detail, /secret/);
  const before = process.env.LEADBOT_MODE;
  process.env.LEADBOT_MODE = "claude";
  try {
    for (const key of ["sk-very-secret-key", "sk-very-secret\nkey"]) {
      const { status, detail } = await check({ ANTHROPIC_API_KEY: key }, "AI replies", () => ({ models: { retrieve: async () => { throw new TypeError(`"Bearer ${key}" is an invalid header value.`); } } }));
      assert.notEqual(status, "ok");
      assert.doesNotMatch(detail, /secret/);
    }
  } finally { if (before === undefined) delete process.env.LEADBOT_MODE; else process.env.LEADBOT_MODE = before; }
});

// ---- the data file

test("a request that can't be saved isn't on the list, and the health page says so", async () => {
  const file = path.join(tmpDir(), "data", "db.json");
  const store = new Store(file);
  await withServer({ store }, async ({ base, post, svc }) => {
    assert.equal((await post("203.0.113.5", "/leads", { phone: "9105550123" })).status, 201);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
    const health = async () => (await (await fetch(`${base}/api/health`)).json()).saving;
    assert.equal(await health(), true);
    const { renameSync } = fs;
    const { error } = console;
    fs.renameSync = () => { throw Object.assign(new Error("disk full"), { code: "ENOSPC" }); };
    console.error = () => {};
    try {
      for (let i = 0; i < 3; i++) assert.equal((await post("203.0.113.5", "/leads", { phone: "9105550199" })).status, 500);
    } finally { fs.renameSync = renameSync; console.error = error; }
    assert.equal(await health(), false);
    assert.equal(svc.store.listLeads().length, 1);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ["db.json"], "no half copy is left");
    assert.equal((await post("203.0.113.5", "/leads", { phone: "9105550199" })).status, 201);
    assert.equal(await health(), true);
    assert.equal(new Store(file).data.leads.length, 2);
  });
});

test("http: requests that come in together are written to the disk together, and all before they are answered", async (t) => {
  const file = path.join(tmpDir(), "db.json");
  const store = new Store(file);
  let writes = 0;
  const { renameSync } = fs;
  fs.renameSync = (...args) => { writes++; return renameSync(...args); };
  t.after(() => { fs.renameSync = renameSync; });
  await withServer({ store, business: demo }, async ({ post, svc }) => {
    const { lead } = await post("203.0.113.5", "/leads", { phone: "9105550123", message: "roof leak" });
    assert.equal(writes, 1, "one request, one write");
    const texts = Array.from({ length: 25 }, (_, i) => `do you do gutters ${i}`);
    const answers = await Promise.all(texts.map(async (text) => {
      const { status } = await post("203.0.113.5", `/leads/${lead.id}/messages`, { text });
      return status === 200 && fs.readFileSync(file, "utf8").includes(text);
    }));
    assert.ok(answers.every(Boolean), "answered only once it is on the disk");
    assert.ok(writes <= 26, `${writes} writes`);
    // What the owner changes is on the disk as well when he gets his answer.
    svc.changeDaysOff({ action: "block", from: "2026-11-13", to: "2026-11-13" });
    assert.match(fs.readFileSync(file, "utf8"), /2026-11-13/);
  });
});

test("trial requests that grow by chat make room too, but not the one in use", async () => {
  const store = new Store(null);
  const { svc, form } = setup({ store, business: { demo: true } });
  const { lead } = await form();
  await svc.message(lead.id, "1");
  const newer = [];
  for (let i = 0; i < 6; i++) newer.push((await form()).lead);
  for (const l of [lead, ...newer]) l.transcript.push({ role: "lead", text: "x".repeat(100_000), at: MONDAY.toISOString() });
  await svc.message(lead.id, "hello");
  assert.ok(store.getLead(lead.id), "somebody is using it");
  assert.equal(store.data.leads.length, 4);
  newer.at(-1).transcript.push({ role: "lead", text: "x".repeat(200_000), at: MONDAY.toISOString() });
  await svc.message(newer.at(-1).id, "hello");
  assert.equal(store.getLead(lead.id), null);
  assert.equal(store.data.bookings.length, 0, "no visit without its request");
});

test("one sender with long messages doesn't push out somebody who is trying the demo", async () => {
  const { svc, form } = setup({ business: { demo: true } });
  const { lead } = await form({ name: "Prospect" });
  await svc.message(lead.id, "1");
  const junk = [];
  for (let i = 0; i < 20; i++) junk.push((await form({ message: "\u4e2d".repeat(2000) })).lead);
  for (let k = 0; k < 9; k++) for (const l of junk) await svc.message(l.id, "\u4e2d".repeat(1000)).catch(() => {});
  assert.ok((await svc.message(lead.id, "do you do gutters?")).reply);
  assert.equal(svc.bookingList().length, 1);
});

test("strangers on a demo can't grow the data file without end, and customers are never removed", async () => {
  const store = new Store(null);
  const real = setup({ store, business: { id: demo.id } });
  const { lead } = await real.form({ name: "Rita" });
  await real.svc.message(lead.id, "1");
  const trial = setup({ store, business: { demo: true } });
  let last;
  for (let i = 0; i < 60; i++) {
    last = (await trial.form({ message: "\u4e2d".repeat(2000) })).lead;
    if (i % 2) await trial.svc.message(last.id, "1");
    last.transcript.push({ role: "lead", text: "\u4e2d".repeat(60_000), at: MONDAY.toISOString() });
  }
  assert.ok(Buffer.byteLength(JSON.stringify(store.data)) < 1_000_000, `${Buffer.byteLength(JSON.stringify(store.data))} bytes`);
  assert.ok(store.getLead(lead.id), "the customer stays");
  assert.ok(store.data.bookings.some((b) => b.leadId === lead.id));
  assert.ok(store.getLead(last.id), "and so does the newest trial");
  assert.ok(store.data.bookings.every((b) => store.getLead(b.leadId)), "no visit without its request");
});
