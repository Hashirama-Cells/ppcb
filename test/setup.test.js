import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { changeOwnerLink } from "../src/auth.js";
import { PhoneAlerts } from "../src/alerts.js";
import { createSetupChecker } from "../src/setup.js";
import { Store } from "../src/store.js";

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-")), "db.json");
const services = new Map([
  ["demo-co", { business: { name: "Demo Co", demo: true } }],
  ["live-co", { business: { name: "Live Co", demo: false, smsNumber: "+15550100001", ownerPhone: null } }],
]);
const byLabel = (r, label) => r.checks.find((c) => c.label === label);
const fakeError = (Cls) => Object.assign(Object.create(Cls.prototype), { message: "x" });

async function withMode(mode, fn) {
  const before = process.env.LEADBOT_MODE;
  process.env.LEADBOT_MODE = mode;
  try { return await fn(); } finally {
    if (before === undefined) delete process.env.LEADBOT_MODE; else process.env.LEADBOT_MODE = before;
  }
}

test("fresh local setup: scripted AI, no Twilio, saving works", async () => {
  const r = await withMode("scripted", () => createSetupChecker({ env: {}, services, dataFile: tmp() })());
  assert.equal(byLabel(r, "AI replies").status, "off");
  assert.equal(byLabel(r, "Text messages (Twilio)").status, "off");
  assert.equal(byLabel(r, "Saving leads").status, "ok");
  assert.equal(byLabel(r, "Dashboard password").status, "warn");
  assert.equal(r.businesses[0].status, "off");
  assert.deepEqual([r.businesses[1].status, /Twilio isn't connected/.test(r.businesses[1].detail)], ["warn", true]); // it has a text number
});

test("AI check: working key, bad key, missing model", async () => {
  const run = (retrieve) => withMode("claude", () =>
    createSetupChecker({ env: {}, services, dataFile: tmp(), makeAnthropic: () => ({ models: { retrieve } }) })());
  assert.equal(byLabel(await run(async (id) => ({ id })), "AI replies").status, "ok");
  const badKey = byLabel(await run(async () => { throw fakeError(Anthropic.AuthenticationError); }), "AI replies");
  assert.equal(badKey.status, "error");
  assert.match(badKey.detail, /rejected the API key/);
  assert.equal(byLabel(await run(async () => { throw fakeError(Anthropic.NotFoundError); }), "AI replies").status, "error");
});

test("Twilio check: active, trial and bad credentials", async () => {
  const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t" };
  const run = (status, body) => withMode("scripted", () => createSetupChecker({
    env, services, dataFile: tmp(),
    fetch: async (url, init) => {
      assert.equal(url, "https://api.twilio.com/2010-04-01/Accounts/AC1.json");
      assert.match(init.headers.authorization, /^Basic /);
      return { status, ok: status === 200, json: async () => body };
    },
  })());
  assert.equal(byLabel(await run(200, { status: "active", type: "Full" }), "Text messages (Twilio)").status, "ok");
  assert.equal(byLabel(await run(200, { status: "active", type: "Trial" }), "Text messages (Twilio)").status, "warn");
  assert.equal(byLabel(await run(401, {}), "Text messages (Twilio)").status, "error");
});

test("storage check catches data that would be lost on Render", async () => {
  const onRender = await withMode("scripted", () => createSetupChecker({ env: { RENDER: "true" }, services, dataFile: tmp() })());
  assert.equal(byLabel(onRender, "Saving leads").status, "warn");
  const aFile = tmp();
  fs.writeFileSync(aFile, "{}"); // a file can't contain a folder, so saving under it must fail
  const unwritable = await withMode("scripted", () => createSetupChecker({ env: {}, services, dataFile: path.join(aFile, "sub", "db.json") })());
  assert.equal(byLabel(unwritable, "Saving leads").status, "error");
});

test("a business file that was skipped shows as a red line with the reason", async () => {
  const skipped = [{ file: "peak-roofing.json", problems: ['"phone" must be a full phone number with area code.'] }];
  const r = await withMode("scripted", () => createSetupChecker({ env: {}, services, skipped, dataFile: tmp() })());
  assert.deepEqual([r.businesses[0].label, r.businesses[0].status], ["peak-roofing.json", "error"]);
  assert.match(r.businesses[0].detail, /not running.*"phone" must be a full phone number/);
  assert.equal(r.businesses.length, 3);
});

test("results are cached until a refresh is asked for", async () => {
  let calls = 0;
  const check = createSetupChecker({ env: {}, services, dataFile: tmp(), makeAnthropic: () => ({ models: { retrieve: async (id) => { calls++; return { id }; } } }) });
  await withMode("claude", async () => { await check(); await check(); await check({ refresh: true }); });
  assert.equal(calls, 2);
});

test("a default business that isn't running shows as a red line naming the file", async () => {
  const check = (skipped, defaults) => withMode("scripted", () => createSetupChecker({ env: {}, services, skipped, defaults, dataFile: tmp() })());
  const broken = byLabel(await check([{ file: "acme.json", problems: ["x"] }], { wanted: "acme", used: "demo-co" }), "Default business");
  assert.equal(broken.status, "error");
  assert.match(broken.detail, /Fix acme\.json/);
  assert.match(byLabel(await check([], { wanted: "typo", used: "demo-co" }), "Default business").detail, /no typo\.json\. Check DEFAULT_BUSINESS/);
  assert.equal(byLabel(await check([], { wanted: "demo-co", used: "demo-co" }), "Default business"), undefined);
});

test("a business file that runs but needs a look shows as a warning", async () => {
  const warnings = [{ file: "old.json", problem: '"niche" is missing.' }];
  const r = await withMode("scripted", () => createSetupChecker({ env: {}, services, warnings, dataFile: tmp() })());
  assert.deepEqual([r.businesses[0].label, r.businesses[0].status], ["old.json", "warn"]);
});

test("a live business without texting: red until it has an owner link and alerts, then nothing asks for Twilio", async () => {
  const business = { id: "live-co", name: "Live Co", demo: false, timezone: "America/New_York", smsNumber: null, ownerPhone: null };
  const store = new Store(null).forBusiness(business.id);
  const phoneAlerts = new PhoneAlerts({ store, business, now: () => new Date(), env: {} });
  const lines = async (b = business) => (await withMode("scripted", () => createSetupChecker({ env: {}, services: new Map([[b.id, { business: b, store, phoneAlerts }]]), dataFile: tmp() })())).businesses;
  const states = async () => Object.fromEntries((await lines()).map((l) => [l.label, l.status]));
  assert.deepEqual(await states(), { "Live Co": "ok", "Live Co: owner link": "error", "Live Co: phone alerts": "error" });
  const [main] = await lines();
  assert.equal(main.page, "/r/live-co");
  assert.match(main.detail, /customer page answers.*Texting is off: customers get no texts/);
  changeOwnerLink(store, "create");
  store.updateSettings({ phoneAlerts: { topic: "x", server: "https://ntfy.sh/", confirmed: { at: new Date().toISOString(), demo: false } } });
  assert.deepEqual(await states(), { "Live Co": "ok", "Live Co: owner link": "ok", "Live Co: phone alerts": "ok" });
  assert.doesNotMatch(JSON.stringify(await lines()), /Twilio|SMS_NUMBER|OWNER_PHONE/);
  assert.deepEqual((await lines({ ...business, demo: true })).map((l) => l.label), ["Live Co", "Live Co: phone alerts"], "a demo needs no link");
});

test("with texting the line says who is texted", async () => {
  const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t" };
  const line = async (ownerPhone) => (await withMode("scripted", () => createSetupChecker({
    env, services: new Map([["a", { business: { id: "live-co", name: "Live Co", demo: false, smsNumber: "+15550100001", ownerPhone } }]]), dataFile: tmp(), fetch: async () => ({ status: 200, ok: true, json: async () => ({}) }),
  })())).businesses[0];
  assert.match((await line("+15550100002")).detail, /texted from \+15550100001, and the owner gets alert texts at \+15550100002/);
  assert.deepEqual([(await line(null)).status, /no alert texts.*OWNER_PHONE_LIVE_CO/.test((await line(null)).detail)], ["ok", true]);
});

test("a gentle reminder when there is a live business and no backup of the last week", async () => {
  const day = 24 * 60 * 60 * 1000;
  const line = async (days, list = services) => byLabel(await withMode("scripted", () => createSetupChecker({
    env: {}, services: list, dataFile: tmp(), lastBackup: () => (days === null ? null : new Date(Date.now() - days * day - 1000).toISOString()),
  })()), "Backup");
  assert.deepEqual([(await line(null)).status, /None yet/.test((await line(null)).detail)], ["warn", true]);
  assert.deepEqual([(await line(0)).status, (await line(6)).status, (await line(7)).status], ["ok", "ok", "warn"]);
  assert.match((await line(9)).detail, /9 days old/);
  assert.equal(await line(null, new Map([["demo-co", services.get("demo-co")]])), undefined, "demos need none");
});

test("the backup line is never an old one from the cache", async () => {
  let at = null;
  const check = createSetupChecker({ env: {}, services, dataFile: tmp(), lastBackup: () => at });
  await withMode("scripted", async () => {
    assert.equal(byLabel(await check(), "Backup").status, "warn");
    at = new Date().toISOString();
    assert.equal(byLabel(await check(), "Backup").status, "ok");
  });
});
