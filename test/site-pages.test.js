// Oakwhistle's own website: the home page, privacy and refunds, and how visitors reach whoever runs it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, contactOf, loadBusiness } from "../src/config.js";
import { ScriptedAgent } from "../src/agent.js";
import { Store } from "../src/store.js";
import { buildServices, createServer } from "../src/server.js";
import { createSetupChecker } from "../src/setup.js";

const demo = loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json"));
const live = { ...demo, id: "acme-roofing", name: "Acme Roofing", demo: false };
const PAGES = ["/", "/privacy.html", "/refunds.html"];
const CONTACT = { CONTACT_NAME: "Pat O'Neil <b>", CONTACT_EMAIL: "hello@example.com", CONTACT_PHONE: "(910) 555-0123" };
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

async function withServer(env, fn) {
  const services = buildServices({ businesses: new Map([[demo.id, demo], [live.id, live]]), store: new Store(null), agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false });
  const server = createServer({ services, defaultId: demo.id, env }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  const text = async (p) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${p}`);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get("content-type"), /^text\/html/, p);
    return r.text();
  };
  try { await fn(text); } finally { server.close(); }
}

test("home, privacy and refunds say how to reach us, and nothing typed in the settings becomes code", async () => {
  await withServer(CONTACT, async (text) => {
    for (const p of PAGES) {
      const html = await text(p);
      assert.match(html, /<a href="mailto:hello@example\.com">hello@example\.com<\/a>/, p);
      assert.match(html, /<a href="tel:\+19105550123">\(910\) 555-0123<\/a>/, p);
      assert.match(html, /Pat O&#39;Neil &#60;b&#62;/, p);
      assert.doesNotMatch(html, /O'Neil <b>|\{\{|undefined/, p);
    }
  });
});

test("without contact details the pages open and say so", async () => {
  await withServer({}, async (text) => {
    for (const p of PAGES) {
      const html = await text(p);
      assert.match(html, /contact details will be here soon/, p);
      assert.doesNotMatch(html, /\{\{|undefined|mailto:|run by/, p);
    }
  });
});

test("a contact setting that makes no sense isn't shown", () => {
  assert.deepEqual(contactOf({ CONTACT_EMAIL: 'x"onclick=1@example.com', CONTACT_PHONE: "call me" }), { name: "", email: "", phone: "", wrong: ["CONTACT_EMAIL", "CONTACT_PHONE"] });
  assert.deepEqual(contactOf({ CONTACT_EMAIL: " a.b+c@mail.example.com ", CONTACT_PHONE: " 910-555-0123 " }), { name: "", email: "a.b+c@mail.example.com", phone: "910-555-0123", wrong: [] });
  assert.deepEqual(contactOf({}).wrong, []);
  const long = contactOf({ CONTACT_PHONE: `${" ".repeat(3)}call${".".repeat(40)}910-555-0123` });
  assert.deepEqual([long.phone, long.wrong], ["", ["CONTACT_PHONE"]], "what is cut off isn't checked as if it were shown");
});

test("the checklist asks for contact details until an email address and a phone number are there", async () => {
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-site-")), "db.json");
  const line = async (env) => (await createSetupChecker({ env, services: new Map(), dataFile })()).checks.find((c) => c.label === "Contact details on your website");
  assert.equal((await line({})).status, "warn");
  assert.match((await line({ CONTACT_EMAIL: "a@example.com" })).detail, /add CONTACT_PHONE/);
  assert.match((await line({ CONTACT_PHONE: "9105550123" })).detail, /add CONTACT_EMAIL/);
  assert.equal((await line({ CONTACT_EMAIL: "nope" })).status, "error");
  assert.match((await line({ CONTACT_EMAIL: "nope", CONTACT_PHONE: "12" })).detail, /not an email address, and CONTACT_PHONE is not a full phone number/);
  assert.match((await line({ ...CONTACT, CONTACT_NAME: "" })).detail, /Add CONTACT_NAME/);
  assert.equal((await line(CONTACT)).status, "ok");
});

test("whoever types in their details can read what happens with them", async () => {
  await withServer({}, async (text) => {
    for (const p of [`/r/${live.id}`, `/demo.html?b=${demo.id}`, "/", "/refunds.html"]) assert.match(await text(p), /href="\/privacy\.html"/, p);
    assert.match(await text("/"), /href="\/refunds\.html"/);
  });
});

test("the refund page and the agreement promise the same", () => {
  const [page, agreement] = [read("public/refunds.html"), read("docs/service-agreement.md")];
  for (const text of [page, agreement]) {
    assert.match(text, /at least one appointment in the first 30 days/);
    assert.match(text, /end of the month/);
    assert.match(text, /within 30 days after/);
    assert.match(text, /no cancellation fees?/);
    assert.match(text, /by email, text or phone/);
    assert.match(text, /within 14 days after/);
    assert.match(text, /second month/);
    assert.match(text, /An appointment counts when a customer picks a time through Oakwhistle, also if it is changed or cancelled later/);
    assert.match(text, /ready for (?:your|the Client's) customers within 30 days after/);
    assert.match(text, /not cover the setup fee|doesn't cover the setup fee/);
  }
  assert.match(read("docs/go-live.md"), /I am starting the setup of Oakwhistle/, "the message that ends the refund of the setup fee");
  assert.match(agreement, /setup fee is refunded in full if the Client cancels before the Provider has started/);
  assert.match(page, /cancel before we have started, you get all of it back/);
});

test("the privacy page fits demos, and programs that check links find the pages", async () => {
  const page = read("public/privacy.html");
  assert.match(page, /The business named there doesn't run it/);
  const services = buildServices({ businesses: new Map([[demo.id, demo]]), store: new Store(null), agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false });
  const server = createServer({ services, defaultId: demo.id, env: { CONTACT_NAME: "Acme Inc.", CONTACT_EMAIL: "a@example.com" } }).listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const p of [...PAGES, "/index.html", "/style.css"]) assert.equal((await fetch(base + p, { method: "HEAD" })).status, 200, p);
    assert.equal((await fetch(`${base}/nothing.html`, { method: "HEAD" })).status, 404);
    assert.match(await (await fetch(`${base}/refunds.html`)).text(), /run by Acme Inc\.<\/p>/);
  } finally { server.close(); }
});
