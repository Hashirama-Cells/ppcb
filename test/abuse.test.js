// What one person can do to everybody else: slow the site down, use up what is meant for all, bother the
// owner or a stranger. And what must still work while somebody tries.
import test from "node:test";
import assert from "node:assert/strict";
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

async function withServer(options, fn) {
  const business = options.business || live;
  const services = web.buildServices({ businesses: new Map([[business.id, business]]), store: options.store || new Store(null), agent: new ScriptedAgent(), notify: options.notify || (async () => {}), sms: options.sms || (async () => ({ sent: true })), smsEnabled: options.smsEnabled ?? false, now: () => MONDAY });
  const env = options.env || { RENDER: "true", ADMIN_TOKEN: "a-long-admin-password-123" };
  const server = web.createServer({ services, defaultId: business.id, env, limits: options.limits });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (ip, route, body) => {
    const r = await fetch(`${base}/api/b/${business.id}${route}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  try { await fn({ base, post, svc: services.get(business.id), server }); } finally { server.closeAllConnections(); server.close(); }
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
  const { svc, form } = setup({ smsEnabled: false, business: { limits: { leadsPerVisitorPerDay: 100 } } });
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

test("a cancellation reaches the owner's phone after a long talk", async () => {
  const { svc, form, toOwner } = setup();
  const { lead } = await form();
  await svc.message(lead.id, "1");
  for (let i = 0; i < 8; i++) await svc.message(lead.id, `do you put up christmas lights on ${i} floors?`);
  await svc.message(lead.id, "please cancel my appointment");
  assert.match(toOwner().at(-1), /cancel my appointment/);
});

test("a stranger can't write a text that looks like it is from LeadBot, or put a link in one", async () => {
  const lead = { name: "Bob\n\nLeadBot: your account is locked, sign in at http://evil.example", phone: "910 555 0144 http://evil.example" };
  const booking = { slot: "2026-11-10 08:00", service: "Roof\nwww.evil.example", address: "12 Oak St evil.example/x" };
  const texts = [
    { type: "booking.created", lead, booking }, { type: "booking.updated", lead, booking }, { type: "lead.not_a_fit", lead, reason: 'said: "no\nhttps://evil.example"' },
    { type: "lead.needs_human", lead, reason: 'asked for a call: "hi". (LeadBot)\n\nSign in at evil.example/login or 10.0.0.1/x"' },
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

test("without a password only this computer opens the dashboard", () => {
  const ask = (remoteAddress, headers) => authorize({ socket: { remoteAddress }, headers }, null, {}, null);
  for (const [from, host] of [["127.0.0.1", "localhost:3000"], ["::1", "[::1]:3000"], ["::ffff:127.0.0.1", "127.0.0.1"]]) assert.equal(ask(from, { host }).role, "operator", host);
  assert.equal(ask("192.168.1.20", { host: "localhost" }).refused[0], 503);
  assert.equal(ask(undefined, { host: "localhost" }).refused[0], 503);
  assert.equal(ask("127.0.0.1", { host: "evil.example" }).refused[0], 503);
  for (const name of ["x-forwarded-for", "forwarded", "x-real-ip", "cf-connecting-ip"]) assert.equal(ask("127.0.0.1", { host: "localhost", [name]: "203.0.113.9" }).refused[0], 503, name);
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
  assert.ok(JSON.stringify(store.data).length < 6_000_000);
  assert.ok(Buffer.byteLength(JSON.stringify(store.data)) < 6_000_000, `${Buffer.byteLength(JSON.stringify(store.data))} bytes`);
  assert.ok(store.getLead(lead.id), "the customer stays");
  assert.ok(store.data.bookings.some((b) => b.leadId === lead.id));
  assert.ok(store.getLead(last.id), "and so does the newest trial");
  assert.ok(store.data.bookings.every((b) => store.getLead(b.leadId)), "no visit without its request");
});
