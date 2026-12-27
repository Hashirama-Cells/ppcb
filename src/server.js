// HTTP server: JSON API + static pages. No framework, only Node built-ins.
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { alertRoom, alertServer } from "./alerts.js";
import { backupOf, deleteBusiness, deleteCustomer, endedBusinesses } from "./backup.js";
import { ConfigError, ROOT, contactOf, loadBusinesses, defaultBusinessId, legacyOwnerId, publicUrl } from "./config.js";
import { DataFileError, Store } from "./store.js";
import { createAgent, detectMode } from "./agent.js";
import { LeadService, NotFoundError } from "./leads.js";
import { actionOf, arrivedFields, backupFields, dayOffFields, deleteFields, handledFields, leadFields, messageFields, visitFields } from "./input.js";
import { authorize, changeOwnerLink, isProduction, ownerLink } from "./auth.js";
import { DAY_MS, TEN_MINUTES, rateLimiter, visitorLimiter } from "./limits.js";
import { errorTrail } from "./log.js";
import { leadName, openSlots } from "./tools.js";
import { normalizePhone, twilioConfigured, validateTwilioSignature } from "./sms.js";
import { createSetupChecker, isShortPassword } from "./setup.js";

export { rateLimiter };
const PUBLIC = path.join(ROOT, "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };
const MAX_BODY = 100_000; // bytes
const WEBHOOK_WAIT_MS = 5000;
const STUCK_MS = 120_000; // a connection on which nothing moves; longer than any answer takes
const TEXTS_REMEMBERED = 1000;
const LAST_ANSWERS_MS = 8000; // for what is still running when the server is told to stop
const SILENT_MS = 1000; // and for a connection that hasn't sent its whole request by then
const CHECK_MS = 30_000; // how often the services look for what is due (see LeadService.check)
const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin", // a page that opened ours can't steer it
  "x-frame-options": "DENY",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  // One strict policy for every page: nothing but our own files, so no script or style inside the HTML.
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
// What a client's own website may call from a visitor's browser. Everything else is for our pages only.
const PUBLIC_ROUTES = /^\/api\/(?:health|b\/[a-z0-9-]+\/(?:business|leads|leads\/[\w-]+\/messages))$/;

// How many proxies stand in front of this server: 0 when nobody vouches for the visitor's address.
// Render always has one, so there it is on unless it is switched off.
export function proxiesInFront(env) {
  const said = String(env.TRUST_PROXY ?? "").trim().toLowerCase();
  if (!said) return env.RENDER ? 1 : 0;
  if (["true", "yes", "on", "cloudflare"].includes(said)) return 1;
  return /^[1-9]$/.test(said) ? Number(said) : 0;
}

function clientIp(req, env) {
  // Behind a hosting proxy (Render, Railway, Fly) the visitor's address is in a header.
  const proxies = proxiesInFront(env);
  if (proxies) {
    // Render sits behind Cloudflare, which always sets this one itself; a visitor can put anything first
    // in X-Forwarded-For. Without Cloudflare a visitor could make this one up, so it isn't read.
    const behindCloudflare = Boolean(env.RENDER) || /^\s*cloudflare\s*$/i.test(env.TRUST_PROXY);
    const cloudflare = behindCloudflare ? String(req.headers["cf-connecting-ip"] || "").trim() : "";
    if (cloudflare) return cloudflare;
    // Each proxy adds the address it saw at the end; everything before that is whatever the visitor sent.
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

// The visitor, and the larger IPv6 block (its first three groups) that one connection may be given whole.
function visitorOf(req, env) {
  const key = visitorKey(clientIp(req, env));
  return { key, block: key.endsWith("::/64") ? key.split(":").slice(0, 3).join(":") : null };
}

// Posts events (new lead, booking, needs human) to a webhook: Zapier, Make, n8n, Slack, etc. A request goes by the name
// the lists use, there and in the log: whoever has its id can open the customer's chat.
export async function webhookNotify({ ...event }) {
  if (event.lead) event.lead = { ...event.lead, id: leadName(event.lead.id) };
  if (event.booking) event.booking = { ...event.booking, leadId: leadName(event.booking.leadId) };
  console.log(`[event] ${event.type} ${event.lead?.id ?? ""}`.trim()); // no customer details in the log
  const url = process.env.NOTIFY_WEBHOOK_URL;
  if (!url) return;
  // Not sent on to wherever the answer points: it holds a customer's name and number.
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(event), redirect: "error", signal: AbortSignal.timeout(WEBHOOK_WAIT_MS) });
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

// The pages, read once: they change only with a new version. The disk is never asked for a name a visitor sent.
const pages = new Map(fs.readdirSync(PUBLIC).map((name) => [`/${name}`, fs.readFileSync(path.join(PUBLIC, name))]));
// The page for a business's own customers. Its name and number are put in here, so that they are on the screen before
// (and also when) anything else loads.
const requestPage = pages.get("/request.html").toString();
pages.delete("/request.html");
const REQUEST_PAGE = /^\/(?:r(?:\/([^?#]*?)\/?)?|request\.html)(?:[?#]|$)/i;
const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function customerPage({ name, phone }) {
  const values = { name, phone, tel: normalizePhone(phone) || phone.replace(/\D/g, "") };
  return requestPage.replace(/\{\{(\w+)\}\}/g, (_, key) => escapeHtml(values[key]));
}
// The pages of our own website, with how to reach us put in.
const SITE_PAGES = ["/index.html", "/privacy.html", "/refunds.html"];
function sitePages(env) {
  const { name, email, phone } = contactOf(env);
  const link = (href, text) => `<li><a href="${escapeHtml(href)}">${escapeHtml(text)}</a></li>`;
  const ways = [email && link(`mailto:${email}`, email), phone && link(`tel:${normalizePhone(phone)}`, phone)].filter(Boolean);
  const values = {
    who: name ? ` Oakwhistle is run by ${escapeHtml(name.replace(/\.$/, ""))}.` : "",
    contact: ways.length ? `<ul class="notes">${name ? `<li>${escapeHtml(name)}</li>` : ""}${ways.join("")}</ul>` : '<p class="banner">Our contact details will be here soon.</p>',
  };
  return new Map(SITE_PAGES.map((page) => [page, pages.get(page).toString().replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])]));
}
const pageOf = ({ business: { id, demo } }) => (demo === true ? `/demo.html?b=${id}` : `/r/${id}`);

function sendPage(res, status, page, type = TYPES[".html"]) {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type });
  res.end(page);
}
function sendTo(res, address) {
  res.writeHead(302, { ...SECURITY_HEADERS, location: address, "cache-control": "no-store" });
  res.end();
}

function send(res, status, data) {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

// Everything under /api/b/<business>/admin/. The owner's key opens the first list, for his own business.
const OWNER_ROUTES = {
  "GET about": (service) => service.about(),
  "GET leads": (service, req) => service.leadList(Math.max(100, Number(readUrl(req).searchParams.get("limit")) || 0)),
  "GET bookings": (service) => service.bookingList(),
  "GET calendar": (service) => service.calendar(),
  "POST days-off": async (service, req) => service.changeDaysOff(dayOffFields(await readOwnJson(req))),
  "POST visit": async (service, req) => service.changeVisit(visitFields(await readOwnJson(req))),
  "GET alerts": (service) => service.phoneAlerts.state(),
  "POST alerts": async (service, req) => service.phoneAlerts.setUp(actionOf(await readOwnJson(req))),
  "POST handled": async (service, req) => service.handled(handledFields(await readOwnJson(req))),
};
const OPERATOR_ROUTES = {
  "GET stats": (service) => service.stats(),
  "GET slots": (service) => openSlots({ store: service.store, business: service.business, now: service.now }, 20),
  "GET owner-link": (service) => ownerLink(service.store),
  "POST owner-link": async (service, req) => changeOwnerLink(service.store, actionOf(await readOwnJson(req)), service.now()),
  "POST alert-channel": async (service, req) => service.phoneAlerts.changeChannel(actionOf(await readOwnJson(req))),
  "POST delete-customer": async (service, req, store) => deleteCustomer(store, service, deleteFields(await readOwnJson(req), "leadId"), service.now()),
};

// What a visitor may see. No status: it would show whether the number he typed already has a visit.
const publicLead = (l) => ({ id: l.id, name: l.name, stopped: l.status === "opted_out", transcript: l.transcript.map(({ role, text, at }) => ({ role, text, at })) });
const publicBusiness = ({ business: { id, name, agentName, phone, services, serviceArea, demo }, smsEnabled }) => ({ id, name, agentName, phone, services, serviceArea, demo: demo === true, texting: smsEnabled });
// choices: what the reply lets them choose from, for a page that shows buttons (see choices.js).
const publicAnswer = ({ lead, reply, choices }) => ({ lead: publicLead(lead), reply, choices: choices || null });

// services: Map of business id -> LeadService. store: all the records. skipped: names of business files that couldn't be used.
export function createServer({ services, defaultId, env = process.env, limits = {}, setup = null, store = null, skipped = [] }) {
  const pending = new Set(); // background work (incoming texts), so tests and shutdown can wait for it
  // Per visitor: new leads and chat messages. Stops one person from running up your AI bill.
  // Per visitor, against floods. What one of them may use of a business's day is in leads.js.
  // A roofer trying his demo sends the form again and again, so demos get their own, larger allowance.
  const perTenMinutes = (limit) => visitorLimiter({ limit, windowMs: TEN_MINUTES });
  const perDay = (limit) => visitorLimiter({ limit, windowMs: DAY_MS });
  const live = {
    leads: perTenMinutes(limits.leadsPerIp ?? 5),
    messages: perTenMinutes(limits.messagesPerIp ?? 40), messagesToday: perDay(limits.messagesPerIpPerDay ?? 300),
  };
  const demo = {
    leads: perTenMinutes(limits.demoLeadsPerIp ?? 20),
    messages: perTenMinutes(limits.demoMessagesPerIp ?? 200), messagesToday: perDay(limits.demoMessagesPerIpPerDay ?? 1000),
  };
  const wrongKeys = rateLimiter({ limit: limits.wrongKeysPerIp ?? 10, windowMs: TEN_MINUTES });
  const textsSeen = new Map(); // MessageSid -> a promise: kept when it is on the disk
  const who = (req, service = null) => {
    const { key } = visitorOf(req, env);
    const add = () => { wrongKeys(key); if (wrongKeys.spent(key)) console.warn("[security] a visitor used up the wrong password tries"); };
    return authorize(req, service?.business.id ?? null, env, service?.store, { spent: () => wrongKeys.spent(key), add });
  };
  const refuse = (res, [status, error]) => send(res, status, { error });
  // What belongs to no single business, or to one that is gone from config/. Operator only.
  const ADMIN_ROUTES = {
    "GET businesses": () => [...services.values()].map((s) => ({ id: s.business.id, name: s.business.name, smsNumber: s.business.smsNumber || null })),
    "GET setup": (req, url) => {
      if (!setup) throw new NotFoundError("setup checks not enabled");
      return setup({ refresh: url.searchParams.has("refresh") });
    },
    "GET data": () => ({ lastBackup: store.lastBackup(), ended: endedBusinesses(store, new Set(services.keys()), skipped) }),
    "POST backup": async (req) => {
      const { business } = backupFields(await readOwnJson(req));
      console.log(`[security] backup downloaded: ${business ? (services.has(business) ? business : "one that is not running") : "everything"}`);
      return backupOf(store, business, services.get(business)?.business);
    },
    // Only the page knows whether the whole file arrived: a connection can break off after the last byte has left here.
    "POST backup-arrived": async (req) => {
      store.backedUp(arrivedFields(await readOwnJson(req)).madeAt);
      return { lastBackup: store.lastBackup() };
    },
    "POST delete-business": async (req) => {
      const { business: id, ...rest } = deleteFields(await readOwnJson(req), "business");
      return deleteBusiness(store, { id, service: services.get(id), skipped }, rest);
    },
  };
  const site = sitePages(env);
  const isOnline = Boolean(env.RENDER) || /^https:/i.test(publicUrl(env));

  // Nothing a visitor sends may escape this try: an error outside it would stop the whole server.
  const server = http.createServer({ connectionsCheckingInterval: 5000 }, async (req, res) => {
    try {
      if (isOnline) res.setHeader("strict-transport-security", "max-age=31536000");
      const customers = ["GET", "HEAD"].includes(req.method) && REQUEST_PAGE.exec(req.url); // people may type or shorten this address, so nothing in it is an error
      if (customers) {
        const service = services.get(customers[1]?.toLowerCase());
        if (!service) return sendPage(res, 404, pages.get("/unavailable.html"));
        if (service.business.demo === true) return sendTo(res, pageOf(service));
        return sendPage(res, 200, customerPage(service.business));
      }
      const url = readUrl(req);
      const p = url.pathname;
      const open = PUBLIC_ROUTES.test(p);
      if (open) res.setHeader("access-control-allow-origin", "*");
      if (req.method === "OPTIONS") {
        res.writeHead(204, open ? { "access-control-allow-methods": "GET,POST", "access-control-allow-headers": "content-type" } : {});
        return res.end();
      }

      if (req.method === "GET" && p === "/api/health") {
        const saving = [...services.values()].every((s) => !s.store.saveFailed());
        return send(res, 200, { ok: true, saving, mode: detectMode(), businesses: services.size, defaultBusiness: defaultId, sms: twilioConfigured(env), commit: (env.RENDER_GIT_COMMIT || "").slice(0, 7) || null });
      }

      if (req.method === "POST" && p === "/api/sms/inbound") return await handleInboundSms(req, res, url);

      const adminRoute = p.startsWith("/api/admin/") && `${req.method} ${p.slice("/api/admin/".length)}`;
      if (adminRoute && Object.hasOwn(ADMIN_ROUTES, adminRoute)) {
        const { refused } = who(req); // an owner's key opens none of these
        if (refused) return refuse(res, refused);
        return send(res, 200, await ADMIN_ROUTES[adminRoute](req, url));
      }

      const b = p.match(/^\/api\/b\/([a-z0-9-]+)(\/.*)$/);
      if (b) {
        const service = services.get(b[1]);
        if (!service) return send(res, 404, { error: "unknown business" });
        const rest = b[2];
        if (req.method === "GET" && rest === "/business") return send(res, 200, publicBusiness(service));
        if (req.method === "POST" && rest === "/leads") {
          const visitor = visitorOf(req, env);
          const { leads } = service.business.demo === true ? demo : live;
          const isOver = !leads(visitor);
          return send(res, 201, publicAnswer(await service.intake(leadFields(await readJson(req)), { visitor, isOver })));
        }
        const m = rest.match(/^\/leads\/([\w-]+)\/messages$/);
        if (req.method === "POST" && m) {
          const visitor = visitorOf(req, env);
          const { messages, messagesToday } = service.business.demo === true ? demo : live;
          const isOver = !messages(visitor) || !messagesToday(visitor, service.business.id);
          const { text, ...tapped } = messageFields(await readJson(req));
          return send(res, 200, publicAnswer(await service.message(m[1], text, { visitor, isOver, ...tapped })));
        }
        if (rest.startsWith("/admin/")) {
          const { role, refused } = who(req, service);
          if (refused) return refuse(res, refused);
          const route = `${req.method} ${rest.slice("/admin/".length)}`;
          const forOperator = Object.hasOwn(OPERATOR_ROUTES, route);
          if (forOperator && role !== "operator") return refuse(res, [403, "not allowed"]);
          if (forOperator || Object.hasOwn(OWNER_ROUTES, route)) {
            const answer = await (forOperator ? OPERATOR_ROUTES : OWNER_ROUTES)[route](service, req, store);
            if (req.method === "POST") await service.store.saved();
            return send(res, 200, answer);
          }
        }
        return send(res, 404, { error: "not found" });
      }

      if (["GET", "HEAD"].includes(req.method) && !p.startsWith("/api/")) {
        const name = p === "/" ? "/index.html" : p;
        const shown = name === "/demo.html" && services.get(url.searchParams.get("b") || defaultId);
        if (shown && shown.business.demo !== true) return sendTo(res, pageOf(shown));
        const page = site.get(name) ?? pages.get(name);
        if (page) return sendPage(res, 200, page, TYPES[path.extname(name)] || "application/octet-stream");
      }
      send(res, 404, { error: "not found" });
    } catch (err) {
      if (req.destroyed && !req.complete) return res.destroy(); // the visitor hung up halfway
      const status = err.status && err.status < 500 ? err.status : 500;
      if (status === 500) console.error("[error]", errorTrail(err));
      if (!res.headersSent) send(res, status, { error: status === 500 ? "internal error" : err.message });
    }
  });

  // Twilio "A message comes in" webhook. Answers as soon as the text is on the disk (Twilio waits at most 15s),
  // then lets the agent think and texts the reply through the REST API. When it can't be saved Twilio hears so.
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

    // The same text delivered twice is answered once, unless it couldn't be saved the first time.
    const sid = params.MessageSid;
    let saved = sid && textsSeen.get(sid);
    if (!saved) {
      saved = takeText(service, params);
      if (sid) {
        textsSeen.set(sid, saved);
        saved.catch(() => textsSeen.delete(sid));
        if (textsSeen.size > TEXTS_REMEMBERED) textsSeen.delete(textsSeen.keys().next().value);
      }
    }
    await saved;
    res.writeHead(200, { "content-type": "text/xml" });
    res.end(EMPTY_TWIML);
  }

  // Done once the text is on the disk; the answer goes on after that.
  function takeText(service, { From: from, Body: body }) {
    return new Promise((done, failed) => {
      const job = service.inboundSms({ from, body, onSaved: done })
        .catch((err) => {
          console.error("inbound sms failed:", errorTrail(err));
          failed(err);
        })
        .finally(() => pending.delete(job));
      pending.add(job);
    });
  }

  server.requestTimeout = 15_000; // slow or unfinished requests don't hold a connection open
  server.headersTimeout = 10_000;
  server.setTimeout(STUCK_MS); // nor does a visitor who asks and never reads the answer
  server.drain = async () => {
    await Promise.all([...pending]);
    await Promise.all([...services.values()].flatMap((s) => [...s.background]));
  };
  const connections = new Map(); // the open ones, and what each is answering or answered last
  server.on("connection", (socket) => {
    connections.set(socket, null);
    socket.once("close", () => connections.delete(socket));
  });
  server.on("request", (req, res) => connections.set(req.socket, { req, res }));
  // Takes no new requests, and is done once the running ones are answered. Nobody waits for one that never comes.
  server.finish = async () => {
    const closed = new Promise((done) => server.close(done));
    const since = Date.now();
    const tidy = setInterval(() => {
      server.closeIdleConnections();
      if (Date.now() - since < SILENT_MS) return;
      for (const [socket, last] of connections) if (!last?.req.complete || last.res.writableFinished) socket.destroy();
    }, 50);
    await closed;
    clearInterval(tidy);
    await server.drain();
  };
  return server;
}

export function buildServices({ businesses, store, agent, notify = webhookNotify, sms, smsEnabled, now, env }) {
  const services = new Map();
  const room = alertRoom(); // one for all of them
  for (const business of businesses.values()) {
    if (business.demo === true) {
      store.forBusiness(business.id).markTrials();
      store.forBusiness(business.id).trimTrials();
    }
    store.forBusiness(business.id).markHandoffs();
    services.set(business.id, new LeadService({ store: store.forBusiness(business.id), business, agent, notify, sms, smsEnabled, now, env, alertRoom: room }));
  }
  return services;
}

function settingsToCheck(env) {
  const said = String(env.TRUST_PROXY ?? "").trim();
  return [
    !env.ADMIN_TOKEN && "ADMIN_TOKEN is not set, so the dashboard stays closed.",
    env.ADMIN_TOKEN && isShortPassword(env) && "ADMIN_TOKEN is short enough to guess. Use at least 20 random characters.",
    !alertServer(env) && "NTFY_URL must start with https://, so phone alerts are off.",
    said && !proxiesInFront(env) && !/^(?:false|0|no|off)$/i.test(said) && "TRUST_PROXY makes no sense, so it is off. Use true, cloudflare or a number.",
  ].filter(Boolean);
}

function start() {
  const businesses = loadBusinesses();
  const defaultId = defaultBusinessId(businesses);
  const legacyId = legacyOwnerId(businesses);
  const dataFile = process.env.DATA_FILE || path.join(ROOT, "data", "db.json");
  const store = new Store(dataFile, { defaultBusinessId: legacyId });
  const services = buildServices({ businesses, store, agent: createAgent() });
  const check = () => { for (const s of services.values()) s.check().catch((err) => console.error("check failed:", errorTrail(err))); };
  check();
  setInterval(check, CHECK_MS).unref();
  const setup = createSetupChecker({ services, lastBackup: () => store.lastBackup(), skipped: businesses.skipped, warnings: businesses.warnings, dataFile, defaults: { wanted: legacyId, used: defaultId } });
  const port = Number(process.env.PORT || 3000);
  // Never open without a password: a request can look as if it came from this computer when a proxy passed it on.
  const madeUp = !process.env.ADMIN_TOKEN && !isProduction(process.env) && crypto.randomBytes(18).toString("base64url");
  const env = madeUp ? { ...process.env, ADMIN_TOKEN: madeUp } : process.env;
  const server = createServer({ services, defaultId, setup, env, store, skipped: businesses.skipped.map((s) => s.file) });
  // A new version is about to start: whoever wrote to us just now still gets his answer.
  process.once("SIGTERM", async () => {
    await Promise.race([server.finish(), new Promise((done) => setTimeout(done, LAST_ANSWERS_MS))]);
    await store.saved().catch((err) => console.error("last save failed:", errorTrail(err)));
    process.exit();
  });
  server.listen(port, () => {
    console.log(`Oakwhistle on http://localhost:${port}  (agent: ${detectMode()}, SMS: ${twilioConfigured() ? "on" : "off"})`);
    for (const s of services.values()) console.log(`  ${s.business.name}: ${pageOf(s)}`);
    if (madeUp) console.log(`  Dashboard password until the next start: ${madeUp}  (set ADMIN_TOKEN to choose your own)`);
    for (const problem of settingsToCheck(env)) console.error(`  CHECK ${problem}`);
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
