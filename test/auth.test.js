// Who may see and change what: the operator, the owner of one business, everybody else.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { authorize, changeOwnerLink } from "../src/auth.js";
import { ScriptedAgent } from "../src/agent.js";
import { ROOT, loadBusiness } from "../src/config.js";
import { buildServices, createServer } from "../src/server.js";
import { DataFileError, Store } from "../src/store.js";

const roofer = { ...loadBusiness(path.join(ROOT, "config", "businesses", "sample-roofing.json")), demo: false };
const plumber = { ...loadBusiness(path.join(ROOT, "config", "businesses", "summit-plumbing.json")), demo: false };
const ADMIN = "s3cret-admin-password";
const now = () => new Date("2026-11-09T15:00:00Z");
const bearer = (key) => ({ headers: { authorization: `Bearer ${key}` } });

async function withServer({ env = { ADMIN_TOKEN: ADMIN }, limits, store = new Store(null) } = {}, fn) {
  const services = buildServices({ businesses: new Map([[roofer.id, roofer], [plumber.id, plumber]]), store, agent: new ScriptedAgent(), notify: async () => {}, smsEnabled: false, now });
  const server = createServer({ services, defaultId: roofer.id, env, limits, setup: async () => ({ checks: [], businesses: [] }) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const ask = (route, { key, body, headers = {}, method = body ? "POST" : "GET" } = {}) => fetch(base + route, {
    method, body: body && JSON.stringify(body), headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { "content-type": "application/json" }), ...headers },
  });
  try { await fn({ ask, services, store, base, view: (b) => services.get(b.id).store }); } finally { server.close(); }
}
const admin = (business, route) => `/api/b/${business.id}/admin/${route}`;

test("the key is kept only as a hash, and a new one replaces the old one at once", () => {
  const store = new Store(null);
  const view = store.forBusiness(roofer.id);
  const { key, exists } = changeOwnerLink(view, "create", now());
  assert.equal(exists, true);
  assert.equal(Buffer.from(key, "base64url").length, 32);
  assert.ok(!JSON.stringify(store.data).includes(key));
  assert.equal(store.data.settings[roofer.id].ownerKey.hash, crypto.createHash("sha256").update(key).digest("hex"));
  assert.deepEqual(authorize(bearer(key), roofer.id, {}, view), { role: "owner" });
  assert.throws(() => changeOwnerLink(view, "create"), /already a link/);
  assert.deepEqual(authorize(bearer(key), roofer.id, {}, view), { role: "owner" }, "still works after a second create");

  const next = changeOwnerLink(view, "replace").key;
  assert.notEqual(next, key);
  assert.deepEqual(authorize(bearer(key), roofer.id, {}, view), { refused: [401, "unauthorized"] });
  assert.equal(authorize(bearer(next), roofer.id, {}, view).role, "owner");
  assert.deepEqual(changeOwnerLink(view, "remove"), { exists: false, createdAt: null });
  assert.ok(authorize(bearer(next), roofer.id, {}, view).refused);
  assert.throws(() => changeOwnerLink(view, "destroy"), /"action" must be/);
});

test("a business without a link lets no key in, and one business's view never opens another", () => {
  const store = new Store(null);
  const mine = store.forBusiness(roofer.id);
  const other = store.forBusiness(plumber.id);
  const { key } = changeOwnerLink(mine, "create");
  for (const given of ["", "undefined", "null", key]) assert.ok(authorize(bearer(given), plumber.id, { ADMIN_TOKEN: ADMIN }, other).refused, given);
  assert.ok(authorize(bearer(key), plumber.id, { ADMIN_TOKEN: ADMIN }, mine).refused, "the view of a different business");
  assert.ok(authorize(bearer(key), null, { ADMIN_TOKEN: ADMIN }, mine).refused, "a route that belongs to no business");
  assert.ok(authorize(bearer(store.data.settings[roofer.id].ownerKey.hash), roofer.id, { ADMIN_TOKEN: ADMIN }, mine).refused, "the saved hash is not a key");
});

test("without ADMIN_TOKEN the dashboard is closed, and owner keys work", () => {
  const view = new Store(null).forBusiness(roofer.id);
  const { key } = changeOwnerLink(view, "create");
  const none = { headers: {} };
  for (const env of [{ NODE_ENV: "production" }, { RENDER: "true" }, {}]) {
    assert.equal(authorize(none, roofer.id, env, view).refused[0], 503);
    assert.equal(authorize(none, null, env, null).refused[0], 503);
    assert.equal(authorize(bearer("guess"), null, env, null).refused[0], 503);
    assert.equal(authorize(bearer("guess"), roofer.id, env, view).refused[0], 401);
    assert.equal(authorize(bearer(key), roofer.id, env, view).role, "owner");
  }
  assert.equal(authorize(bearer("replaced"), roofer.id, {}, view).refused[0], 401, "a key that no longer works is refused here too");
});

test("http: an owner key opens three lists and Handled for its own business, and nothing else", async () => {
  await withServer({}, async ({ ask, view }) => {
    const { key } = changeOwnerLink(view(roofer), "create");
    changeOwnerLink(view(plumber), "create");
    for (const route of ["about", "leads", "bookings"]) {
      assert.equal((await ask(admin(roofer, route), { key })).status, 200, route);
      assert.equal((await ask(admin(plumber, route), { key })).status, 401, `other business: ${route}`);
      assert.equal((await ask(admin(roofer, route), { key: ADMIN })).status, 200, `operator: ${route}`);
      assert.equal((await ask(admin(roofer, route))).status, 401, `nobody: ${route}`);
    }
    for (const route of ["stats", "slots", "owner-link"]) {
      assert.equal((await ask(admin(roofer, route), { key })).status, 403, route);
      assert.equal((await ask(admin(plumber, route), { key })).status, 401, route);
      assert.equal((await ask(admin(roofer, route), { key: ADMIN })).status, 200, route);
    }
    for (const action of ["create", "replace", "remove"]) assert.equal((await ask(admin(roofer, "owner-link"), { key, body: { action } })).status, 403, action);
    for (const route of ["/api/admin/businesses", "/api/admin/setup"]) {
      assert.equal((await ask(route, { key })).status, 401, route);
      assert.equal((await ask(route, { key: ADMIN })).status, 200, route);
    }
    assert.equal((await ask(admin(roofer, "leads"), { key })).status, 200, "the link was not changed by any of that");
    assert.equal((await ask(admin(roofer, "constructor"), { key })).status, 404);
  });
});

test("http: a key or password in the address is never read", async () => {
  await withServer({}, async ({ ask, view }) => {
    const { key } = changeOwnerLink(view(roofer), "create");
    for (const query of [`token=${ADMIN}`, `token=${key}`, `k=${key}`]) assert.equal((await ask(`${admin(roofer, "leads")}?${query}`)).status, 401, query);
    assert.equal((await ask(`/api/admin/businesses?token=${ADMIN}`)).status, 401);
  });
});

test("http: the operator makes, replaces and removes a link, and sees the key once", async () => {
  await withServer({}, async ({ ask }) => {
    const change = async (action) => { const r = await ask(admin(roofer, "owner-link"), { key: ADMIN, body: { action } }); return { status: r.status, ...(await r.json()) }; };
    const opens = async (key) => (await ask(admin(roofer, "leads"), { key })).status;
    const first = await change("create");
    assert.equal(await opens(first.key), 200);
    assert.equal((await change("create")).status, 409);
    const state = await (await ask(admin(roofer, "owner-link"), { key: ADMIN })).json();
    assert.deepEqual(state, { exists: true, createdAt: now().toISOString() });
    const second = await change("replace");
    assert.deepEqual([await opens(first.key), await opens(second.key)], [401, 200]);
    await change("remove");
    assert.equal(await opens(second.key), 401);
    assert.equal((await change("nonsense")).status, 400);
  });
});

test("http: changes need a JSON body, so a form on another website can't make them", async () => {
  await withServer({}, async ({ ask, base, view }) => {
    const form = (type) => fetch(base + admin(roofer, "owner-link"), { method: "POST", headers: { "content-type": type, authorization: `Bearer ${ADMIN}` }, body: '{"action":"create"}' });
    for (const type of ["text/plain", "application/x-www-form-urlencoded"]) assert.equal((await form(type)).status, 415, type);
    assert.deepEqual(view(roofer).settings(), {});
    assert.equal((await ask(admin(roofer, "owner-link"), { key: ADMIN, body: [] })).status, 400);
    assert.equal((await ask(admin(roofer, "handled"), { key: ADMIN })).status, 404, "GET changes nothing");
  });
});

test("http: wrong keys run out, for one visitor, and never lock the owner out", async () => {
  await withServer({ env: { ADMIN_TOKEN: ADMIN, TRUST_PROXY: "true" }, limits: { wrongKeysPerIp: 3 } }, async ({ ask, view }) => {
    const { key } = changeOwnerLink(view(roofer), "create");
    const from = (ip) => ({ "x-forwarded-for": ip });
    const status = async (given, ip, route = admin(roofer, "leads")) => (await ask(route, { key: given, headers: from(ip) })).status;
    for (let i = 0; i < 3; i++) assert.equal(await status(`guess${i}`, "203.0.113.9"), 401);
    assert.equal(await status("guess3", "203.0.113.9"), 429);
    assert.equal(await status(ADMIN, "203.0.113.9", "/api/admin/businesses"), 200, "nor the operator, whose password is too long to guess");
    assert.equal(await status(key, "203.0.113.9"), 200, "the owner on the same network gets in");
    assert.equal(await status(ADMIN, "203.0.113.10", "/api/admin/businesses"), 200, "another visitor is not affected");
    for (let i = 0; i < 5; i++) assert.equal(await status(null, "203.0.113.11"), 401, "asking without a key is no guess");
    assert.equal(await status(ADMIN, "203.0.113.11", "/api/admin/businesses"), 200);
  });
});

test("http: a short password isn't confirmed once the wrong tries are used up", async () => {
  await withServer({ env: { ADMIN_TOKEN: "short-password" }, limits: { wrongKeysPerIp: 2 } }, async ({ ask }) => {
    const status = async (key) => (await ask("/api/admin/businesses", { key })).status;
    assert.deepEqual([await status("short-password"), await status("a"), await status("b"), await status("short-password")], [200, 401, 401, 429]);
    assert.equal((await ask("/index.html")).headers.get("cross-origin-opener-policy"), "same-origin");
  });
});

test("http: other websites may read the public routes only, and private answers aren't kept", async () => {
  await withServer({}, async ({ ask, view }) => {
    const { key } = changeOwnerLink(view(roofer), "create");
    const origin = (r) => r.headers.get("access-control-allow-origin");
    const made = await ask(`/api/b/${roofer.id}/leads`, { body: { name: "Pat", phone: "5550100123" } });
    const { lead } = await made.json();
    const open = [made, await ask("/api/health"), await ask(`/api/b/${roofer.id}/business`), await ask(`/api/b/${roofer.id}/leads/${lead.id}/messages`, { body: { text: "hi" } }), await ask(`/api/b/${roofer.id}/leads`, { body: {} })];
    for (const r of open) assert.equal(origin(r), "*", r.url);
    const shut = [await ask(admin(roofer, "leads"), { key }), await ask(admin(roofer, "leads")), await ask("/api/admin/businesses", { key: ADMIN }), await ask("/api/sms/inbound", { body: {} }), await ask("/owner.html")];
    for (const r of shut) assert.equal(origin(r), null, r.url);
    assert.equal(shut[0].headers.get("cache-control"), "no-store");
    assert.equal(origin(await ask(admin(roofer, "handled"), { method: "OPTIONS" })), null);
    const asked = await ask(`/api/b/${roofer.id}/leads`, { method: "OPTIONS" });
    assert.deepEqual([asked.status, origin(asked), asked.headers.get("access-control-allow-headers")], [204, "*", "content-type"]);
  });
});

test("every page carries one strict policy and holds no script or style of its own", async () => {
  await withServer({}, async ({ ask }) => {
    for (const page of fs.readdirSync(path.join(ROOT, "public")).filter((f) => f.endsWith(".html"))) {
      const r = await ask(`/${page}`);
      const policy = r.headers.get("content-security-policy");
      assert.match(policy, /default-src 'none'; script-src 'self';/, page);
      assert.doesNotMatch(policy, /unsafe|\*/, page);
      assert.equal(r.headers.get("referrer-policy"), "no-referrer", page);
      const html = await r.text();
      assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>|<style|\sstyle=|\son\w+=|javascript:/i, page);
    }
    for (const file of ["owner.js", "dashboard.js", "dom.js"]) assert.doesNotMatch(await (await ask(`/${file}`)).text(), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
  });
});

test("the data file: older ones open without settings, and a link survives a restart", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "leadbot-auth-")), "db.json");
  fs.writeFileSync(file, JSON.stringify({ leads: [{ id: "a", businessId: roofer.id, createdAt: "2026-11-09T14:00:00.000Z" }], bookings: [] }));
  const { key } = changeOwnerLink(new Store(file).forBusiness(roofer.id), "create");
  const again = new Store(file);
  assert.equal(authorize(bearer(key), roofer.id, {}, again.forBusiness(roofer.id)).role, "owner");
  assert.equal(again.data.leads.length, 1);
  fs.writeFileSync(file, JSON.stringify({ leads: [], bookings: [], settings: [] }));
  assert.throws(() => new Store(file), DataFileError);
});
