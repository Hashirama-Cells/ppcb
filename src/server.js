// HTTP server: JSON API + static pages. No framework, only Node built-ins.
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { ConfigError, ROOT, loadBusinesses, defaultBusinessId, legacyOwnerId, publicUrl } from "./config.js";
import { DataFileError, Store } from "./store.js";
import { createAgent, detectMode } from "./agent.js";
import { LeadService } from "./leads.js";
import { dayOffFields, handledFields, leadFields, linkAction, messageText, visitFields } from "./input.js";
import { authorize, changeOwnerLink, ownerLink } from "./auth.js";
import { errorTrail } from "./log.js";
import { openSlots } from "./tools.js";
import { normalizePhone, twilioConfigured, validateTwilioSignature } from "./sms.js";
import { createSetupChecker } from "./setup.js";

const PUBLIC = path.join(ROOT, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };
const MAX_BODY = 100_000; // bytes
const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  // One strict policy for every page: nothing but our own files, so no script or style inside the HTML.
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
// What a client's own website may call from a visitor's browser. Everything else is for our pages only.
const PUBLIC_ROUTES = /^\/api\/(?:health|b\/[a-z0-9-]+\/(?:business|leads|leads\/[\w-]+\/messages))$/;

// Fixed-window limiter kept in memory: allow `limit` hits per key per window.
export function rateLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map();
  const allow = (key) => {
    const t = now();
    let entry = hits.get(key);
    if (!entry || t - entry.start >= windowMs) {
      entry = { start: t, count: 0 };
      hits.set(key, entry);
    }
    entry.count++;
    if (hits.size > 10_000) for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
    return entry.count <= limit;
  };
  // Looks without counting: has this key used up its hits?
  allow.spent = (key) => {
    const entry = hits.get(key);
    return Boolean(entry) && now() - entry.start < windowMs && entry.count >= limit;
  };
  return allow;
}

function clientIp(req, env) {
  // Behind a hosting proxy (Render, Railway, Fly) the visitor's address is in a header.
  if (env.TRUST_PROXY) {
    // Render sits behind Cloudflare, which always sets this one itself; a visitor can put anything first
    // in X-Forwarded-For. Without Cloudflare a visitor could make this one up, so it isn't read.
    const behindCloudflare = Boolean(env.RENDER) || env.TRUST_PROXY === "cloudflare";
    const cloudflare = behindCloudflare ? String(req.headers["cf-connecting-ip"] || "").trim() : "";
    if (cloudflare) return cloudflare;
    // Each proxy adds the address it saw at the end; everything before that is whatever the visitor sent.
    const proxies = Math.max(1, Number.parseInt(env.TRUST_PROXY, 10) || 1);
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (forwarded.length) return forwarded.at(-proxies) || forwarded[0];
  }
  return req.socket.remoteAddress || "unknown";
}

// What the limits count by. One household gets a whole block of IPv6 addresses (its first four
// groups), so the rest of the address is left out.
export function visitorKey(ip) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  if (!net.isIPv6(ip)) return ip;
  const [head, tail] = ip.toLowerCase().split("%")[0].split("::").map((part) => part.split(":").filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

// Posts events (new lead, booking, needs human) to a webhook: Zapier, Make, n8n, Slack, etc.
export async function webhookNotify(event) {
  console.log(`[event] ${event.type} ${event.lead?.id ?? ""}`.trim()); // no customer details in the log
  const url = process.env.NOTIFY_WEBHOOK_URL;
  if (!url) return;
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(event) });
}

async function readBody(req) {
  const tooLarge = () => Object.assign(new Error("body too large"), { status: 413 });
  if (Number(req.headers["content-length"]) > MAX_BODY) throw tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(req) {
  const body = await readBody(req);
  if (!body) return {};
  if ((req.headers["content-type"] || "").includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(body));
  }
  try { return JSON.parse(body); } catch { throw Object.assign(new Error("invalid JSON"), { status: 400 }); }
}

// Changes made from our own pages: JSON only, which no form on another website can send.
async function readOwnJson(req) {
  if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) throw Object.assign(new Error("send JSON"), { status: 415 });
  return readJson(req);
}

// The address as a URL, or a 400 when it makes no sense ("GET http://[", "/%zz").
function readUrl(req) {
  try {
    const url = new URL(req.url, "http://localhost");
    decodeURIComponent(url.pathname);
    return url;
  } catch {
    throw Object.assign(new Error("bad request address"), { status: 400 });
  }
}

function send(res, status, data) {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

// Everything under /api/b/<business>/admin/. The owner's key opens the first list, for his own business.
const OWNER_ROUTES = {
  "GET about": (service) => service.about(),
  "GET leads": (service) => service.leadList(),
  "GET bookings": (service) => service.bookingList(),
  "GET calendar": (service) => service.calendar(),
  "POST days-off": async (service, req) => service.changeDaysOff(dayOffFields(await readOwnJson(req))),
  "POST visit": async (service, req) => service.changeVisit(visitFields(await readOwnJson(req))),
  "POST handled": async (service, req) => service.handled(handledFields(await readOwnJson(req))),
};
const OPERATOR_ROUTES = {
  "GET stats": (service) => service.stats(),
  "GET slots": (service) => openSlots({ store: service.store, business: service.business, now: service.now }, 20),
  "GET owner-link": (service) => ownerLink(service.store),
  "POST owner-link": async (service, req) => changeOwnerLink(service.store, linkAction(await readOwnJson(req)), service.now()),
};

// What a visitor may see. No status: it would show whether the number he typed already has a visit.
const publicLead = (l) => ({ id: l.id, name: l.name, stopped: l.status === "opted_out", transcript: l.transcript.map(({ role, text, at }) => ({ role, text, at })) });
const publicBusiness = ({ id, name, agentName, phone, services, serviceArea, demo }) => ({ id, name, agentName, phone, services, serviceArea, demo: demo === true });

// services: Map of business id -> LeadService
export function createServer({ services, defaultId, env = process.env, limits = {}, setup = null }) {
  const pending = new Set(); // background work (incoming texts), so tests and shutdown can wait for it
  // Per visitor: new leads and chat messages. Stops one person from running up your AI bill.
  const leadLimit = rateLimiter({ limit: limits.leadsPerIp ?? 5, windowMs: 10 * 60 * 1000 });
  // A roofer trying his demo sends the form again and again, so demos get their own, larger allowance.
  const demoLeadLimit = rateLimiter({ limit: limits.demoLeadsPerIp ?? 20, windowMs: 10 * 60 * 1000 });
  const demoMessageLimit = rateLimiter({ limit: limits.demoMessagesPerIp ?? 200, windowMs: 10 * 60 * 1000 });
  const messageLimit = rateLimiter({ limit: limits.messagesPerIp ?? 40, windowMs: 10 * 60 * 1000 });
  const wrongKeys = rateLimiter({ limit: limits.wrongKeysPerIp ?? 10, windowMs: 10 * 60 * 1000 });
  const who = (req, service = null) => {
    const visitor = visitorKey(clientIp(req, env));
    return authorize(req, service?.business.id ?? null, env, service?.store, { spent: () => wrongKeys.spent(visitor), add: () => wrongKeys(visitor) });
  };
  const refuse = (res, [status, error]) => send(res, status, { error });
  const tooMany = (res) => send(res, 429, { error: "Too many requests. Please wait a few minutes or call us." });

  // Nothing a visitor sends may escape this try: an error outside it would stop the whole server.
  const server = http.createServer({ connectionsCheckingInterval: 5000 }, async (req, res) => {
    try {
      const url = readUrl(req);
      const p = url.pathname;
      const open = PUBLIC_ROUTES.test(p);
      if (open) res.setHeader("access-control-allow-origin", "*");
      if (req.method === "OPTIONS") {
        res.writeHead(204, open ? { "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type" } : {});
        return res.end();
      }

      if (req.method === "GET" && p === "/api/health") {
        return send(res, 200, { ok: true, mode: detectMode(), businesses: services.size, defaultBusiness: defaultId, sms: twilioConfigured(env), commit: (env.RENDER_GIT_COMMIT || "").slice(0, 7) || null });
      }

      if (req.method === "POST" && p === "/api/sms/inbound") return await handleInboundSms(req, res, url);

      if (req.method === "GET" && p === "/api/admin/businesses") {
        const { refused } = who(req);
        if (refused) return refuse(res, refused);
        return send(res, 200, [...services.values()].map((s) => ({ id: s.business.id, name: s.business.name, smsNumber: s.business.smsNumber || null })));
      }

      if (req.method === "GET" && p === "/api/admin/setup") {
        const { refused } = who(req);
        if (refused) return refuse(res, refused);
        if (!setup) return send(res, 404, { error: "setup checks not enabled" });
        return send(res, 200, await setup({ refresh: url.searchParams.has("refresh") }));
      }

      const b = p.match(/^\/api\/b\/([a-z0-9-]+)(\/.*)$/);
      if (b) {
        const service = services.get(b[1]);
        if (!service) return send(res, 404, { error: "unknown business" });
        const rest = b[2];
        if (req.method === "GET" && rest === "/business") return send(res, 200, publicBusiness(service.business));
        if (req.method === "POST" && rest === "/leads") {
          const allow = service.business.demo === true ? demoLeadLimit : leadLimit;
          if (!allow(visitorKey(clientIp(req, env)))) return tooMany(res);
          const { lead, reply } = await service.intake(leadFields(await readJson(req)));
          return send(res, 201, { lead: publicLead(lead), reply });
        }
        const m = rest.match(/^\/leads\/([\w-]+)\/messages$/);
        if (req.method === "POST" && m) {
          const allow = service.business.demo === true ? demoMessageLimit : messageLimit;
          if (!allow(visitorKey(clientIp(req, env)))) return tooMany(res);
          const { lead, reply } = await service.message(m[1], messageText(await readJson(req)));
          return send(res, 200, { lead: publicLead(lead), reply });
        }
        if (rest.startsWith("/admin/")) {
          const { role, refused } = who(req, service);
          if (refused) return refuse(res, refused);
          const route = `${req.method} ${rest.slice("/admin/".length)}`;
          if (Object.hasOwn(OWNER_ROUTES, route)) return send(res, 200, await OWNER_ROUTES[route](service, req));
          if (Object.hasOwn(OPERATOR_ROUTES, route)) return role === "operator" ? send(res, 200, await OPERATOR_ROUTES[route](service, req)) : refuse(res, [403, "not allowed"]);
        }
        return send(res, 404, { error: "not found" });
      }

      if (req.method === "GET" && !p.startsWith("/api/")) {
        const file = path.normalize(path.join(PUBLIC, p === "/" ? "index.html" : p));
        if (file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, { ...SECURITY_HEADERS, "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
          return fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
        }
      }
      send(res, 404, { error: "not found" });
    } catch (err) {
      if (req.destroyed && !req.complete) return res.destroy(); // the visitor hung up halfway
      const status = err.status && err.status < 500 ? err.status : 500;
      if (status === 500) console.error("[error]", errorTrail(err));
      if (!res.headersSent) send(res, status, { error: status === 500 ? "internal error" : err.message });
    }
  });

  // Twilio "A message comes in" webhook. Answers right away (Twilio waits at most 15s),
  // then lets the agent think and texts the reply through the REST API.
  async function handleInboundSms(req, res, url) {
    // Without the auth token we can't tell real Twilio requests from fakes, so accept none.
    if (!env.TWILIO_AUTH_TOKEN) return send(res, 503, { error: "SMS is not configured" });
    const params = Object.fromEntries(new URLSearchParams(await readBody(req)));
    // Twilio signs the exact public URL it called; behind a proxy we can't see it, so prefer PUBLIC_URL.
    const base = publicUrl(env) || `${req.headers["x-forwarded-proto"] || "http"}://${req.headers.host}`;
    const signed = validateTwilioSignature(env.TWILIO_AUTH_TOKEN, base + req.url, params, req.headers["x-twilio-signature"]);
    if (!signed) return send(res, 403, { error: "bad signature" });
    const to = normalizePhone(params.To);
    const service = [...services.values()].find((s) => to && normalizePhone(s.business.smsNumber) === to);
    if (!service) return send(res, 404, { error: "no business uses this number" });
    if (!params.From || !String(params.Body || "").trim()) return send(res, 400, { error: "From and Body are required" });

    res.writeHead(200, { "content-type": "text/xml" });
    res.end(EMPTY_TWIML);

    const job = service.inboundSms({ from: params.From, body: params.Body })
      .catch((err) => console.error("inbound sms failed:", errorTrail(err)))
      .finally(() => pending.delete(job));
    pending.add(job);
  }

  server.requestTimeout = 15_000; // slow or unfinished requests don't hold a connection open
  server.headersTimeout = 10_000;
  server.drain = () => Promise.all([...pending]);
  return server;
}

export function buildServices({ businesses, store, agent, notify = webhookNotify, sms, smsEnabled, now }) {
  const services = new Map();
  for (const business of businesses.values()) {
    if (business.demo === true) store.forBusiness(business.id).markTrials();
    store.forBusiness(business.id).markHandoffs();
    services.set(business.id, new LeadService({ store: store.forBusiness(business.id), business, agent, notify, sms, smsEnabled, now }));
  }
  return services;
}

function start() {
  const businesses = loadBusinesses();
  const defaultId = defaultBusinessId(businesses);
  const legacyId = legacyOwnerId(businesses);
  const dataFile = process.env.DATA_FILE || path.join(ROOT, "data", "db.json");
  const store = new Store(dataFile, { defaultBusinessId: legacyId });
  const services = buildServices({ businesses, store, agent: createAgent() });
  const setup = createSetupChecker({ services, skipped: businesses.skipped, warnings: businesses.warnings, dataFile, defaults: { wanted: legacyId, used: defaultId } });
  const port = Number(process.env.PORT || 3000);
  createServer({ services, defaultId, setup }).listen(port, () => {
    console.log(`LeadBot on http://localhost:${port}  (agent: ${detectMode()}, SMS: ${twilioConfigured() ? "on" : "off"})`);
    for (const b of businesses.values()) console.log(`  ${b.name}: /demo.html?b=${b.id}`);
    for (const { file, problem } of businesses.warnings) console.error(`  CHECK ${file}: ${problem}`);
    for (const { file, problems } of businesses.skipped) console.error(`  SKIPPED ${file}: ${problems.join(" ")}`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    start();
  } catch (err) {
    // A settings problem gets one plain sentence; anything else is a bug and keeps its trail.
    console.error(err instanceof ConfigError || err instanceof DataFileError ? err.message : err);
    process.exit(1);
  }
}
