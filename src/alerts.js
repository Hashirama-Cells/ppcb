// Alerts on the owner's phone through ntfy (https://ntfy.sh), a free alert app. What is worth an alert is decided
// in leads.js; here is what one says, how it is sent, and what is due later.
// Whoever learns the channel's name can read it and write to it. So an alert holds nothing a stranger
// could use, nothing here is done because of one, and the name is never logged.
import crypto from "node:crypto";
import { publicUrl } from "./config.js";
import { ConflictError, TooManyRequestsError, ValidationError } from "./leads.js";
import { DAY_MS, TEN_MINUTES, rateLimiter } from "./limits.js";
import { firstName } from "./reading.js";
import { formatSlot, localParts, openMinutes } from "./scheduling.js";
import { isActiveBooking, openHandoffs } from "./tools.js";

const WAIT_MS = 8000;
const RETRY_MS = 1000;
const TESTS = 10; // test alerts in ten minutes
const TEST_COUNTS_MS = 30 * 60_000; // how long "It arrived" may be said about a test
const REMIND_MINUTES = 120; // of opening hours
const AFTER_ALERT_MS = 60 * 60_000; // a reminder comes no sooner than this after the last alert
const MOST_REST = 15; // minutes between two tries by itself while the service is down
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

// ntfy's free server takes 250 alerts a day from one address, and every business on this server shares it. So all but the
// emergencies of live businesses stop earlier: demos first, then new requests and reminders ("later"), then the others.
const DAY_ROOM = { demo: 75, later: 110, other: 150 };
const DEMO_ROOM = 30; // for one demo
// What one business sends takes little from the others: past the first ones, once the shared room is used up, its
// emergencies ring together (see #tellTogether in leads.js), and each of the others still has a few of its own.
const OWN_ROOM = { emergency: 30, other: 10 };
const TOGETHER_MS = 30 * 60_000;
const REFUSED_MS = 30 * 60_000; // after "too many" only those emergencies are tried for a while
export function alertRoom() {
  let sent = []; // {id, at, share}
  let refusedAt = -Infinity;
  return {
    add: (id, at, share = "other") => { sent.push({ id, at, share }); },
    refused: (at) => { refusedAt = at; },
    has({ id, demo }, share, at) {
      sent = sent.filter((s) => at - s.at < DAY_MS);
      const own = sent.filter((s) => s.id === id);
      if (demo !== true && share === "emergency") {
        const urgent = own.filter((s) => s.share === share);
        return sent.length < DAY_ROOM.other || urgent.length < OWN_ROOM.emergency || at - urgent.at(-1).at >= TOGETHER_MS;
      }
      if (at - refusedAt < REFUSED_MS) return false;
      return demo === true ? sent.length < DAY_ROOM.demo && own.length < DEMO_ROOM : sent.length < DAY_ROOM[share] || own.filter((s) => s.share !== "emergency").length < OWN_ROOM.other;
    },
  };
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
  request: (name, about, when, then = "The assistant is answering them") => write(`New request: ${name}`, sentence(about, then), 3, "inbox_tray"),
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

export const newRequestAlert = (lead, business, then) => TURN.request(who(lead), service(business, lead.service), "", then);
export const manyAlert = (leads) => write(`News from ${leads.length} customers`, `Some alerts could not be sent earlier. ${leads.some((l) => openHandoffs(l, "emergency").length) ? "At least one is an emergency. " : ""}Please look at your page.`, leads.some((l) => openHandoffs(l, "emergency").length) ? 5 : 4, "bell");

// Several customers in one alert, or the one there is by name.
export const requestsAlert = (leads, business) => (leads.length === 1
  ? newRequestAlert(leads[0], business, "Please look at your page")
  : write(`${leads.length} more new requests`, "This is one alert for all of them. Please look at your page.", 3, "inbox_tray"));
export const quietAlert = (leads, business) => (leads.length === 1
  ? write(`${who(leads[0])} hasn't answered`, sentence(service(business, leads[0].service), "No visit is booked yet. A quick call may help"), 3, "hourglass")
  : write(`${leads.length} customers haven't answered`, "They have no visit yet. A quick call may help.", 3, "hourglass"));
// A visit he cancelled, and the customer still counts on it.
export const calledOffAlert = (leads, business) => (leads.length === 1
  ? write(`${who(leads[0])} doesn't know yet`, sentence(service(business, leads[0].service), "You cancelled this visit. Call them, then press \"I told them\" on your page"), 4, "calendar")
  : write(`${leads.length} customers don't know yet`, "You cancelled their visits. Please call them. They are on your page.", 4, "calendar"));
export function reminderAlert(leads, business) {
  const urgent = leads.some((l) => openHandoffs(l, "emergency").length);
  const priority = urgent ? 5 : 4;
  if (leads.length > 1) return write(`${leads.length} customers still wait for you`, `${urgent ? "At least one is an emergency. " : ""}Please look at your page.`, priority, "bell");
  return write(`${urgent ? "Emergency, still waiting" : "Still waiting for you"}: ${who(leads[0])}`, sentence(service(business, leads[0].service), "Call them, then press Handled on your page"), priority, "bell");
}
const testAlert = () => write("Test alert", "Your phone gets Oakwhistle's alerts. Go back to your page and tell us that it arrived.", 5, "white_check_mark");

// ---- what is due, read from the saved records. A small mark on each says that it was sent.

const age = (iso, now) => now - Date.parse(iso);

// One piece of news: {lead, what, handoff or booking, at, event}. what: the mark that is set once an alert about it went out.
export const newsKey = ({ lead, what, handoff, booking }) => JSON.stringify([lead.id, what, booking?.id, handoff?.at, handoff?.kind, handoff?.reason]);

// What no alert went out about yet for this customer, the most important first. A late address change isn't kept track of.
export function untold(lead, bookings) {
  const news = [
    ...openHandoffs(lead).filter((h) => !h.alerted).map((handoff) => ({ handoff, at: handoff.again || handoff.at, event: { type: "lead.needs_human", kind: handoff.kind } })),
    ...bookings.filter((b) => b.leadId === lead.id && !b.alerted && isActiveBooking(b)).map((booking) => ({ booking, at: booking.createdAt, event: { type: "booking.created", booking } })),
    ...(lead.alerted?.request ? [] : [{ what: "request", at: lead.createdAt, event: { type: "lead.created" } }]),
  ];
  return news.map((n) => ({ lead, what: "alerted", ...n, rank: importance(n.event) })).sort((a, b) => a.rank - b.rank);
}

// Of the last day, and from after alerts were switched on.
export const isRecent = ({ at }, now, since) => at >= since && age(at, now) < DAY_MS;

// New requests that came in too quickly to tell one by one, or that Oakwhistle stopped before it could tell.
export function untoldRequests(leads, now, since) {
  const list = leads.filter((l) => !l.alerted?.request && !l.continues && l.status !== "opted_out" && !openHandoffs(l).length && isRecent({ at: l.createdAt }, now, since));
  return list.some((l) => age(l.createdAt, now) >= TEN_MINUTES) ? list : [];
}

// Answered ten minutes ago and not a word from them since. Whoever needs the owner is on his list anyway.
export const isQuiet = (lead, now, since) => {
  const last = lead.transcript.at(-1);
  return last?.role === "agent" && !lead.alerted?.quiet && !lead.handoffs?.length && !["opted_out", "not_a_fit"].includes(lead.status)
    && last.at >= since && age(last.at, now) >= TEN_MINUTES && age(last.at, now) < DAY_MS;
};

// What still waits for the owner after two hours in which he works. Not right after a late alert about it. An
// emergency doesn't wait until he is open again, only for the morning.
const NIGHT = { from: "22:00", to: "07:00" };
export function isOverdue({ at, alerted, kind }, business, now, isOff) {
  if (age(alerted, now) < AFTER_ALERT_MS || age(at, now) < REMIND_MINUTES * 60_000) return false;
  const { time } = localParts(now, business.timezone || "UTC");
  if (kind === "emergency" && time >= NIGHT.to && time < NIGHT.from) return true;
  return openMinutes(business, new Date(at), now, isOff, REMIND_MINUTES) >= REMIND_MINUTES;
}

// A cancelled visit whose customer nobody told: like anything that waits, but on its own day from early on.
export function isCallDue({ slot, cancelledAt }, business, now, isOff) {
  const { date, time } = localParts(now, business.timezone || "UTC");
  const isToday = slot.slice(0, 10) === date && time >= NIGHT.to && age(cancelledAt, now) >= AFTER_ALERT_MS / 2;
  return slot.slice(0, 10) >= date && (isToday || isOverdue({ at: cancelledAt }, business, now, isOff));
}

// ---- the channel of one business

export class PhoneAlerts {
  // store: that business's view of the store. The channel is in its settings.
  // room: what all businesses on this server may send together.
  constructor({ store, business, now, env = process.env, room = alertRoom() }) {
    Object.assign(this, { store, business, now, room, server: alertServer(env), page: ownerPage(env, business.id) });
    this.sentAt = null; // the last one that worked, since the start
    this.failures = 0; // in a row
    this.restsUntil = 0; // what failed isn't tried again by itself before this
    this.tests = rateLimiter({ limit: TESTS, windowMs: TEN_MINUTES });
    // A live business that is paused: he may have a new phone, or no app any more, when it goes on.
    if (business.demo === true && this.#saved.confirmed?.demo === false) this.#trySave({ confirmed: undefined });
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
    return topic && this.#isNow(confirmed) ? confirmed.at : null;
  }
  #isNow(mark) { return mark?.demo === (this.business.demo === true); }

  // The test he may say "It arrived" about.
  get #test() {
    const { tested } = this.#saved;
    return this.#isNow(tested) && this.now() - Date.parse(tested.at) < TEST_COUNTS_MS ? tested : null;
  }

  // He said that a test didn't arrive, and nothing better since.
  get #missing() {
    const { missing } = this.#saved;
    return this.#isNow(missing) ? missing : null;
  }

  // share: "emergency", "later" or "other" (see DAY_ROOM).
  hasRoom(share) { return this.room.has(this.business, share, this.now().getTime()); }
  get isResting() { return this.now() < this.restsUntil; }

  // What the setup steps show. Only the owner's page and the operator may see it.
  state() {
    const { topic = null, createdAt = null, failed = null } = this.#saved;
    const state = !topic ? "off" : this.since ? "on" : "unconfirmed";
    const server = this.server && new URL(this.server);
    const link = topic && server ? `ntfy://${server.host}/${topic}?display=${encodeURIComponent(this.business.name)}${server.protocol === "http:" ? "&secure=false" : ""}` : null;
    return {
      state, topic, link, server: server && server.host !== "ntfy.sh" ? server.origin : null,
      createdAt, confirmedAt: this.since, testedAt: this.#test?.at || null, missingAt: this.#missing?.at || null, sentAt: this.sentAt, failed,
      heldBack: ["other", "later"].find((share) => !this.hasRoom(share)) || null, // the day's alerts are nearly used up
    };
  }

  // The operator makes, replaces or removes the channel.
  changeChannel(action) {
    const { topic } = this.#saved;
    if (action === "remove") this.store.updateSettings({ phoneAlerts: undefined });
    else if (action === "create" && topic) throw new ConflictError("There is already a channel. Replace it to get a new one.");
    else if (["create", "replace"].includes(action)) {
      // 160 random bits. ntfy keeps names that start with "up" for something else.
      this.store.updateSettings({ phoneAlerts: { topic: `oakwhistle-${crypto.randomBytes(20).toString("base64url")}`, createdAt: this.now().toISOString(), server: this.server } });
      this.sentAt = null;
    } else throw new ValidationError('"action" must be "create", "replace" or "remove".');
    console.log(`[security] phone alerts, ${action}: ${this.business.id}`);
    return this.state();
  }

  // "test" sends one. "confirm": it arrived and made a sound. "missing": it didn't, on the phone he holds. Another one may
  // work, so alerts that are on keep coming, and the pages ask him to check.
  async setUp(action) {
    const { topic } = this.#saved;
    const said = { at: this.now().toISOString(), demo: this.business.demo === true };
    if (!["test", "confirm", "missing"].includes(action)) throw new ValidationError('"action" must be "test", "confirm" or "missing".');
    if (!topic) throw new ConflictError("Phone alerts are not set up yet.");
    if (action === "test") {
      if (!this.tests("")) throw new TooManyRequestsError("That was a lot of tests. Please wait ten minutes.");
      if (!this.hasRoom("other")) throw new TooManyRequestsError("Too many alerts were sent today. Please test again tomorrow.");
      // Somebody is waiting for this answer, so it is tried once.
      if (await this.send(testAlert(), { tries: 1 }) && this.#saved.topic === topic) {
        this.#save({ tested: { ...said, at: this.now().toISOString() } });
        this.works();
      }
    } else if (action === "missing") this.store.allOrNothing(() => this.#save({ tested: undefined, missing: said }));
    else if (this.#test) this.store.allOrNothing(() => this.#save({ tested: undefined, missing: undefined, confirmed: { ...said, at: this.since || said.at } }));
    else if (!this.since || this.#missing) throw new ConflictError("Please send a new test alert first.");
    return this.state();
  }

  // Answers whether ntfy took it. That is no proof that the phone rang.
  async send(alert, { tries = 2, share = "other" } = {}) {
    const { topic } = this.#saved;
    if (!topic) return false;
    let status = 0;
    for (let i = 1; i <= tries && status !== 429; i++) {
      if (i > 1) await new Promise((done) => setTimeout(done, RETRY_MS));
      status = await this.#post({ topic, ...alert, ...(this.page && { click: this.page }) });
      if (status === 200) break;
    }
    const now = this.now().getTime();
    if (status === 200) {
      this.room.add(this.business.id, now, share);
      this.sentAt = this.now().toISOString();
      this.failures = this.restsUntil = 0;
      return true;
    }
    console.error(`phone alert for ${this.business.id} not sent: ${status > 0 ? `the alert service answered ${status}` : WHY[status]}`);
    if (status === 429) this.room.refused(now);
    if (!this.isResting) this.restsUntil = now + Math.min(MOST_REST, 2 ** this.failures++) * 60_000;
    if (topic === this.#saved.topic) this.#trySave({ failed: { at: this.now().toISOString(), why: WHY[status] || WHY[status >= 500 ? 500 : 400], isFull: status === 429 } });
    return false;
  }

  // Nothing that failed is left to send.
  works() { if (this.#saved.failed) this.#trySave({ failed: undefined }); }

  #trySave(patch) { try { this.#save(patch); } catch { /* the disk is full; the checklist says so */ } }

  // 200 when it was taken, the status when it was refused, or one of the numbers below 0 in WHY.
  async #post(body) {
    if (!this.server) return -1;
    try {
      const res = await fetch(this.server, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(WAIT_MS) });
      res.body?.cancel().catch(() => {});
      return res.ok ? 200 : res.status;
    } catch (err) {
      return err?.name === "TimeoutError" ? -2 : -3;
    }
  }
}

// In words for the owner. The number itself is in the log.
const WHY = {
  "-1": "NTFY_URL is not an https address", "-2": "the alert service took too long", "-3": "the alert service could not be reached",
  400: "the alert service refused it", 429: "too many alerts were sent today", 500: "the alert service has a problem",
};
