// Alerts on the owner's phone through ntfy (https://ntfy.sh), a free alert app. What is worth an alert is decided
// in leads.js; here is what one says, how it is sent, and what is due later.
// Whoever learns the channel's name can read it and write to it. So an alert holds nothing a stranger
// could use, nothing here is done because of one, and the name is never logged.
import crypto from "node:crypto";
import { publicUrl } from "./config.js";
import { ConflictError, TooManyRequestsError, ValidationError } from "./leads.js";
import { DAY_MS, TEN_MINUTES, rateLimiter } from "./limits.js";
import { firstName } from "./reading.js";
import { formatSlot, openMinutes } from "./scheduling.js";
import { openHandoffs } from "./tools.js";

const WAIT_MS = 8000;
const RETRY_MS = 1000;
const TESTS = 10; // test alerts in ten minutes
const REMIND_MINUTES = 120; // of opening hours
const HERE = /^(?:localhost|127\.0\.0\.1|\[::1\])$/;

// The address alerts are posted to: the server's root, as ntfy wants it. Null when NTFY_URL makes no sense.
export function alertServer(env = process.env) {
  try {
    const url = new URL(env.NTFY_URL?.trim() || "https://ntfy.sh");
    if (url.username || url.password) return null;
    return url.protocol === "https:" || (url.protocol === "http:" && HERE.test(url.hostname)) ? `${url.origin}/` : null;
  } catch { return null; }
}

// Where a tap leads: the owner's page without its key, which his phone has already. Null when nobody knows our address.
function ownerPage(env, id) {
  try { return new URL(`${publicUrl(env)}/owner.html?b=${encodeURIComponent(id)}`).href; } catch { return null; }
}

// ---- what an alert says

const who = (lead) => firstName(lead).replace(/\.$/, "") || "Someone";
// Only a name from the business's own list: anything else may be a customer's words.
const service = (business, ...names) => business.services.find((s) => names.some((n) => s.name.toLowerCase() === String(n || "").trim().toLowerCase()))?.name;
const sentence = (...parts) => parts.filter(Boolean).map((p) => `${p.replace(/\.$/, "")}.`).join(" ");
const write = (title, message, priority, tag) => ({ title, message, priority, tags: [tag] });

// The most important first.
const TURN = {
  emergency: (name, about) => write(`Emergency: ${name}`, sentence(about, "Call them now. The number is on your page"), 5, "rotating_light"),
  change: (name, about, when) => write(`${name} wants to change a visit`, sentence(when, about, "Please call them"), 4, "calendar"),
  needs: (name, about) => write(`${name} needs you`, sentence(about, "Please look at your page"), 4, "telephone_receiver"),
  booked: (name, about, when) => write(`Visit booked: ${name}`, sentence(when, about), 3, "calendar"),
  request: (name, about) => write(`New request: ${name}`, sentence(about, "The assistant is answering them"), 3, "inbox_tray"),
  address: (name, about, when) => write(`${name}'s visit has a new address`, sentence(when, about, "It is on your page"), 3, "memo"),
};
const KINDS = Object.keys(TURN);
export const importance = (event) => KINDS.indexOf(kindOf(event)); // 0 is the most important, -1 is no news for his phone

function kindOf({ type, kind }) {
  if (type === "lead.needs_human") return { emergency: "emergency", reschedule: "change" }[kind] || "needs";
  return { "booking.created": "booked", "booking.updated": "address", "lead.created": "request" }[type];
}

// visit: the one this customer has coming up, if any.
export function turnAlert(event, lead, business, visit = event.booking) {
  return TURN[kindOf(event)](who(lead), service(business, event.booking?.service, lead.service), visit && formatSlot(visit.slot));
}
export const moreFrom = (lead) => write(`${who(lead)} wrote more`, "Please look at your page.", 4, "telephone_receiver");
export const lookAtPage = (title, message = "Please look at your page.", priority = 4) => write(title, message, priority, "warning");

// Several customers in one alert, or the one there is by name.
export const requestsAlert = (leads, business) => (leads.length === 1
  ? turnAlert({ type: "lead.created" }, leads[0], business)
  : write(`${leads.length} more new requests`, "They came in quickly, so this is one alert for all of them. Please look at your page.", 3, "inbox_tray"));
export const quietAlert = (leads, business) => (leads.length === 1
  ? write(`${who(leads[0])} hasn't answered`, sentence(service(business, leads[0].service), "No visit is booked yet. A quick call may help"), 3, "hourglass")
  : write(`${leads.length} customers haven't answered`, "They have no visit yet. A quick call may help.", 3, "hourglass"));
export function reminderAlert(leads, business) {
  const urgent = leads.some((l) => openHandoffs(l, "emergency").length);
  const priority = urgent ? 5 : 4;
  if (leads.length > 1) return write(`${leads.length} customers still wait for you`, `${urgent ? "At least one is an emergency. " : ""}Please look at your page.`, priority, "bell");
  return write(`${urgent ? "Emergency, still waiting" : "Still waiting for you"}: ${who(leads[0])}`, sentence(service(business, leads[0].service), "Call them, then press Handled on your page"), priority, "bell");
}
const testAlert = () => write("Test alert", "Your phone gets LeadBot's alerts. Go back to your page and tell us that it arrived.", 5, "white_check_mark");

// ---- what is due, read from the saved records. A small mark on each says that it was sent.

const age = (iso, now) => now - Date.parse(iso);

// New requests nobody was told about yet: they came in too quickly, or LeadBot stopped before it could say so.
export function untoldRequests(leads, now, since) {
  const list = leads.filter((l) => !l.alerted?.request && !l.continues && l.status !== "opted_out" && l.createdAt >= since && age(l.createdAt, now) < DAY_MS);
  return list.some((l) => age(l.createdAt, now) >= TEN_MINUTES) ? list : [];
}

// Answered ten minutes ago and not a word from them since. Whoever needs the owner is on his list anyway.
export const isQuiet = (lead, now, since) => {
  const last = lead.transcript.at(-1);
  return last?.role === "agent" && !lead.alerted?.quiet && !lead.handoffs?.length && !["opted_out", "not_a_fit"].includes(lead.status)
    && last.at >= since && age(last.at, now) >= TEN_MINUTES && age(last.at, now) < DAY_MS;
};

// What still waits for the owner after two hours in which he works.
export const isOverdue = (handoff, business, now, isOff) => !handoff.handledAt && !handoff.remindedAt
  && age(handoff.at, now) >= REMIND_MINUTES * 60_000 && openMinutes(business, new Date(handoff.at), now, isOff, REMIND_MINUTES) >= REMIND_MINUTES;

// ---- the channel of one business

export class PhoneAlerts {
  // store: that business's view of the store. The channel is in its settings.
  constructor({ store, business, now, env = process.env }) {
    Object.assign(this, { store, business, now, server: alertServer(env), page: ownerPage(env, business.id) });
    this.sentAt = null; // the last one that worked, since the start
    this.started = this.finished = 0; // numbers of the last attempts, so that a slow old one doesn't overrule a newer one
    this.tests = rateLimiter({ limit: TESTS, windowMs: TEN_MINUTES });
  }

  // A phone listens to one server, so with another NTFY_URL only the channel's name is left.
  get #saved() {
    const saved = this.store.settings().phoneAlerts || {};
    return saved.server === this.server ? saved : { topic: saved.topic, createdAt: saved.createdAt };
  }
  #save(patch) { this.store.updateSettings({ phoneAlerts: { ...this.#saved, server: this.server, ...patch } }); }

  // Since when alerts count as on, or null. Someone may have tried them on his own phone while the business was a
  // demo, so going live needs the owner's word again. A demo has none unless the operator made it a channel.
  get since() {
    const { topic, confirmed } = this.#saved;
    return topic && confirmed && confirmed.demo === (this.business.demo === true) ? confirmed.at : null;
  }

  // What the setup steps show. Only the owner's page and the operator may see it.
  state() {
    const { topic = null, testedAt = null, failed = null } = this.#saved;
    const state = !topic ? "off" : this.since ? "on" : "unconfirmed";
    const server = this.server && new URL(this.server);
    const link = topic && server ? `ntfy://${server.host}/${topic}?display=${encodeURIComponent(this.business.name)}${server.protocol === "http:" ? "&secure=false" : ""}` : null;
    return { state, topic, link, server: server && server.host !== "ntfy.sh" ? server.origin : null, confirmedAt: this.since, testedAt, sentAt: this.sentAt, failed };
  }

  // The operator makes, replaces or removes the channel.
  changeChannel(action) {
    const { topic } = this.#saved;
    if (action === "remove") this.store.updateSettings({ phoneAlerts: undefined });
    else if (action === "create" && topic) throw new ConflictError("There is already a channel. Replace it to get a new one.");
    else if (["create", "replace"].includes(action)) {
      // 160 random bits. ntfy keeps names that start with "up" for something else.
      this.store.updateSettings({ phoneAlerts: { topic: `leadbot-${crypto.randomBytes(20).toString("base64url")}`, createdAt: this.now().toISOString(), server: this.server } });
      this.sentAt = null;
    } else throw new ValidationError('"action" must be "create", "replace" or "remove".');
    console.log(`[security] phone alerts, ${action}: ${this.business.id}`);
    return this.state();
  }

  // "test" sends one. "confirm": it arrived and made a sound. "missing": it didn't.
  async setUp(action) {
    const { topic, testedAt } = this.#saved;
    if (!["test", "confirm", "missing"].includes(action)) throw new ValidationError('"action" must be "test", "confirm" or "missing".');
    if (!topic) throw new ConflictError("Phone alerts are not set up yet.");
    if (action === "test") {
      if (!this.tests("")) throw new TooManyRequestsError("That was a lot of tests. Please wait ten minutes.");
      // Somebody is waiting for this answer, so it is tried once.
      if (await this.send(testAlert(), { tries: 1 }) && this.#saved.topic === topic) this.#save({ testedAt: this.now().toISOString() });
    } else if (action === "missing") this.#save({ confirmed: undefined });
    else if (!testedAt) throw new ConflictError("Please send a test alert first.");
    else if (!this.since) this.#save({ confirmed: { at: this.now().toISOString(), demo: this.business.demo === true } });
    return this.state();
  }

  // Answers whether ntfy took it. That is no proof that the phone rang.
  async send(alert, { tries = 2 } = {}) {
    const { topic } = this.#saved;
    if (!topic) return false;
    const number = ++this.started;
    let why = "";
    for (let i = 1; i <= tries; i++) {
      if (i > 1) await new Promise((done) => setTimeout(done, RETRY_MS));
      why = await this.#post({ topic, ...alert, ...(this.page && { click: this.page }) });
      if (!why) break;
    }
    if (why) console.error(`phone alert for ${this.business.id} not sent: ${why}`);
    if (number < this.finished || topic !== this.#saved.topic) return !why;
    this.finished = number;
    if (!why) this.sentAt = this.now().toISOString();
    try {
      if (why || this.#saved.failed) this.#save({ failed: why ? { at: this.now().toISOString(), why } : undefined });
    } catch { /* the disk is full; the checklist says so */ }
    return !why;
  }

  // Why it failed, or "".
  async #post(body) {
    if (!this.server) return "NTFY_URL is not an https address";
    try {
      const res = await fetch(this.server, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(WAIT_MS) });
      res.body?.cancel().catch(() => {});
      return res.ok ? "" : `the alert service answered ${res.status}`;
    } catch (err) {
      return err?.name === "TimeoutError" ? "the alert service took too long" : "the alert service could not be reached";
    }
  }
}
