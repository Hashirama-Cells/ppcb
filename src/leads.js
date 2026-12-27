// Ties one business's store view, the agent, SMS and notifications together.
import crypto from "node:crypto";
import { formSubmissionText } from "./agent.js";
import { choicesFor } from "./choices.js";
import { PhoneAlerts, calledOffAlert, importance, isCallDue, isOverdue, isQuiet, isRecent, lookAtPage, manyAlert, moreFrom, newRequestAlert, newsKey, quietAlert, reminderAlert, requestsAlert, turnAlert, untold, untoldRequests } from "./alerts.js";
import { describeError } from "./log.js";
import { comingDaysOff, countsHere, flagNeedsYou, handoffName, isActiveBooking, isOnlyBlock, leadName, messageCount, needsYou, openHandoffs, raisedAgain, runTool, statusWords, upcomingBookingFor, visitElsewhere } from "./tools.js";
import { bare, isClearStop, isThanks, normalize, sameWholeAddress, urgency, urgentAdvice, urgentWords } from "./reading.js";
import { normalizePhone, sendSms, smsAllowed, twilioConfigured, ownerAlertText, whoAlert } from "./sms.js";
import { DAY_MS, TEN_MINUTES, rateLimiter, visitorLimiter } from "./limits.js";
import { DAY_KEYS, addDays, formatSlot, localParts, worksOn } from "./scheduling.js";

// Abuse limits. Each AI reply costs money and each text goes to a real phone, so cap what
// strangers on the internet can trigger. A business file can override them under "limits".
// A real customer on a busy day is not turned away: a live business keeps and answers what comes in over
// these limits ("extra" leads), but without AI and without texting the form's number.
export const DEFAULT_LIMITS = {
  leadsPerDay: 100, // new leads per business per 24h
  leadsPerPhonePerDay: 3, // stops someone using the form to spam one person's phone
  leadsPerVisitorPerDay: null, // from one web address: a fifth of leadsPerDay unless set; raise it when a lead service sends all of them from its own
  extraLeadsPerDay: 300, // of each kind, over those limits; after that only new visitors and emergencies are kept
  visitsPerVisitorPerDay: 5, // times one web visitor can take; the owner confirms further ones
  webVisitsPerDay: 15, // the same for all of them together, or strangers could fill the calendar with invented numbers
  aiRepliesPerDay: 1000, // after that the assistant without AI answers
  aiRepliesPerVisitorPerDay: 100,
  alertsPerHour: 20, // texts to the owner, apart from first emergencies and news about visits
  alertsPerDay: 60,
  alertsPerVisitorPerDay: 8, // of those, caused from one web address; more when leadsPerVisitorPerDay is raised
  alertsPerLeadPerHour: 3,
  messagesPerLead: 30, // after this many texts from one customer, hand off to a person
  textChars: 1000, // longer customer messages are cut off
};
const LATE_KEPT = 20; // messages saved after an unsubscribe or past the message cap
// One person tries a demo many times, and a demo never texts anyone.
const DEMO_LIMITS = { leadsPerDay: 500, leadsPerVisitorPerDay: 60, aiRepliesPerDay: 300 };
const VISITOR_KEPT = 60; // forms a day from one address that are kept, or three times leadsPerVisitorPerDay
const PHONE_ROOM = 4; // forms with one number that are kept: this many times leadsPerPhonePerDay
const PHONE_MOST = 50; // and up to this many from visitors who haven't used that number yet
const FIRST_FORMS = 2; // of a visitor each day: these are kept however busy it is
const MOST_PER_DAY = 3000; // forms, whatever they say
const EMERGENCIES_KEPT = 500; // forms a day with an emergency, from anybody; after that only among a visitor's first ones
const SHORT_CHARS = 300; // of the message, when an emergency is kept although the day is full
// Alerts a day with room of their own. What comes from a phone and what comes from the web never share one.
const VISIT_ALERTS = 30; // a new visit, or a first message about one
const EMERGENCY_ALERTS = { text: 100, first: 200, web: 100 }; // first: a visitor's first ones, so that a few senders of many can't use it up
const FIRST_EMERGENCIES = 2;
// New requests and reminders go to his alert app only. They never use up what the others need.
const REQUEST_ALERTS = 40; // told one by one
const REMINDERS = { emergency: 5, other: 20 }; // of each kind; emergencies past that go together
const FEW_REQUESTS = 5; // new requests in ten minutes that are told one by one
const LISTED = 100; // the newest requests, and as many that wait for the owner, are shown at first
const VISITOR_TEXT = { part: 200, parts: 200 }; // characters of one visitor's messages kept in full each day, counted in parts
const KEPT_CHARS = 100; // of each message after that
const HOUR_MS = 60 * 60 * 1000;
const READ_CHARS = 2000; // of a very long message, this much of each end is read for stops and emergencies
const SHOWN = ["name", "phone", "phoneE164", "email", "address", "service", "message", "source", "status", "statusReason", "createdAt"];
const OFF_AHEAD = 365; // how far ahead a day can be blocked, in days
const OFF_STRETCH = 92; // days in one go; longer is more likely a slip in the date
const OFF_ENTRIES = 50;
const OFF_KEPT = 14; // days a day off is kept after it is over, for the reminders
const ASIDE = 200; // forms filled in by bots that are remembered, in case it was a person after all
const NEWS_DAYS = 7; // how long after its day a called-off visit is still news to a customer nobody told

export class LeadService {
  // store: a business-scoped view from Store.forBusiness(business.id)
  // sms:   async ({to, from, body}) => {sent, reason}; defaults to Twilio
  // notify: async (event) => {}; e.g. the NOTIFY_WEBHOOK_URL poster
  constructor({ store, business, agent, notify = async () => {}, sms = sendSms, smsEnabled, now, env, alertRoom }) {
    Object.assign(this, { store, business, agent, notify, sms, now: now || (() => new Date()) });
    this.phoneAlerts = new PhoneAlerts({ store, business, now: this.now, env, room: alertRoom });
    // A demo business (the default) never texts anyone, whatever else is configured.
    this.smsEnabled = business.demo === true
      ? false
      : smsEnabled ?? (twilioConfigured() && Boolean(normalizePhone(business.smsNumber)));
    this.telling = new Set(); // called-off visits whose customer is being told right now
    this.limits = { ...DEFAULT_LIMITS, ...(business.demo === true && DEMO_LIMITS), ...(business.limits || {}) };
    this.turns = new Map(); // the answer being written for each lead, so that they are written one after the other
    this.background = new Set(); // messages to the owner on their way; no customer waits for them
    this.answering = new Set(); // the messages being answered right now (see #begin)
    this.underway = new Map(); // the same by the id the page gave them (see #once)
    this.aside = new Map(); // lead id -> {lead, events}: forms a bot filled in (see #setAside)
    this.ringing = new Set(); // news in alerts that are on their way right now
    this.unsaved = []; // texts to the owner that wait until saving works again
    this.unsavedSince = new WeakMap(); // for a new lead, how many saves had worked before it
    this.senders = new WeakMap(); // the web visitor behind a lead, until the next restart
    this.limits.leadsPerVisitorPerDay ??= Math.max(10, Math.round(this.limits.leadsPerDay / 5));
    const { leadsPerVisitorPerDay, visitsPerVisitorPerDay, aiRepliesPerDay, aiRepliesPerVisitorPerDay, alertsPerHour, alertsPerDay, alertsPerLeadPerHour } = this.limits;
    const alertsPerVisitorPerDay = business.limits?.alertsPerVisitorPerDay ?? Math.max(this.limits.alertsPerVisitorPerDay, business.limits?.leadsPerVisitorPerDay || 0);
    this.visitorLeads = visitorLimiter({ limit: leadsPerVisitorPerDay, windowMs: DAY_MS });
    this.visitorLeadsKept = visitorLimiter({ limit: Math.max(VISITOR_KEPT, 3 * leadsPerVisitorPerDay), windowMs: DAY_MS });
    this.firstForms = visitorLimiter({ limit: FIRST_FORMS, windowMs: DAY_MS });
    this.visits = visitorLimiter({ limit: visitsPerVisitorPerDay, windowMs: DAY_MS });
    this.visitorText = visitorLimiter({ limit: VISITOR_TEXT.parts, windowMs: DAY_MS });
    this.ai = rateLimiter({ limit: aiRepliesPerDay, windowMs: DAY_MS });
    this.visitorAi = visitorLimiter({ limit: aiRepliesPerVisitorPerDay, windowMs: DAY_MS });
    this.alerts = {
      hour: rateLimiter({ limit: alertsPerHour, windowMs: HOUR_MS }),
      day: rateLimiter({ limit: alertsPerDay, windowMs: DAY_MS }),
      visitor: visitorLimiter({ limit: alertsPerVisitorPerDay, windowMs: DAY_MS }),
      lead: rateLimiter({ limit: alertsPerLeadPerHour, windowMs: HOUR_MS }),
      first: rateLimiter({ limit: 1, windowMs: DAY_MS }), // of each kind that can't wait, for each customer
      visits: rateLimiter({ limit: VISIT_ALERTS, windowMs: DAY_MS }),
      emergencies: Object.fromEntries(Object.entries(EMERGENCY_ALERTS).map(([room, limit]) => [room, rateLimiter({ limit, windowMs: DAY_MS })])),
      few: rateLimiter({ limit: FIRST_EMERGENCIES, windowMs: DAY_MS }),
      requests: rateLimiter({ limit: REQUEST_ALERTS, windowMs: DAY_MS }),
      reminders: Object.fromEntries(Object.entries(REMINDERS).map(([room, limit]) => [room, rateLimiter({ limit, windowMs: DAY_MS })])),
      more: rateLimiter({ limit: 1, windowMs: HOUR_MS }), // "there is more on your page"
      busy: rateLimiter({ limit: 1, windowMs: DAY_MS }),
    };
  }

  // This business's customers. People who tried it out while it was a demo aren't.
  #leads() {
    return this.store.listLeads().filter((l) => countsHere(this.business, l));
  }

  // Those a person may want to see.
  #requests() {
    return this.#leads().filter((l) => !isOnlyBlock(l));
  }

  // For deleting (see backup.js): is an answer to one of them being written? And what is only in the memory goes too.
  isAnswering(isTheirs) { return [...this.answering].some((turn) => isTheirs(turn.lead)); }
  forget(isTheirs) { for (const [id, { lead }] of this.aside) if (isTheirs(lead)) this.aside.delete(id); }

  #recentLeads() {
    const since = Date.now() - DAY_MS;
    return this.#leads().filter((l) => Date.parse(l.createdAt) >= since);
  }

  // {extra, isFull}. extra: null for an ordinary request, or why it is over a limit: "visitor" (one sender, many
  // forms), "busy" (many requests today) or "phone" (many with this number). Extra ones don't use up what others share.
  // Texts are counted apart from forms, so forms typed with someone's number can't use up that person's own texts.
  // However many come in, somebody's first requests of the day and hundreds of emergencies are kept.
  // advice: what to do in an emergency, when it is one. They hear that also when nothing more is kept.
  #overLimit(phoneE164, { byText = false, visitor = null, advice = "" } = {}) {
    const { leadsPerDay, leadsPerPhonePerDay, extraLeadsPerDay } = this.limits;
    const recent = this.#recentLeads().filter((l) => Boolean(l.phoneProven) === byText);
    const ordinary = recent.filter((l) => !l.extra).length;
    const samePhone = phoneE164 ? recent.filter((l) => l.phoneE164 === phoneE164).length : 0;
    const refuse = (when) => { if (when) throw new TooManyRequestsError(`${advice && `That sounds urgent. ${advice} `}We're getting a lot of requests right now. Please call ${this.business.phone}.`); };
    const manyFromVisitor = Boolean(visitor) && !this.visitorLeads(visitor);
    const isFirst = byText || Boolean(visitor && this.firstForms(visitor)); // only a text from a new number comes here
    if (this.business.demo === true) {
      refuse(manyFromVisitor || (ordinary >= leadsPerDay && !isFirst));
      return { extra: null, isFull: false };
    }
    refuse(visitor && !this.visitorLeadsKept(visitor));
    const newToPhone = Boolean(visitor && this.firstForms(visitor, phoneE164)) && samePhone < PHONE_MOST;
    const extra = manyFromVisitor ? "visitor" : samePhone >= leadsPerPhonePerDay ? "phone" : ordinary >= leadsPerDay ? "busy" : null;
    const isFull = Boolean(extra) && recent.filter((l) => l.extra === extra).length >= extraLeadsPerDay;
    if (isFull && extra === "busy" && this.alerts.busy("full")) this.#tellOwner("Far more requests than usual", `Far more requests than usual today. We keep the first ones of every visitor and hundreds of emergencies; the rest get your phone number. Please look at your page. (${this.business.name} Oakwhistle)`);
    const urgentToo = Boolean(advice) && recent.length < MOST_PER_DAY && recent.filter((l) => l.handoffs?.some((h) => h.kind === "emergency")).length < EMERGENCIES_KEPT;
    const full = !urgentToo && ((samePhone >= PHONE_ROOM * leadsPerPhonePerDay && !newToPhone) || (isFull && !(isFirst && recent.length < MOST_PER_DAY)));
    if (full && advice && this.alerts.more("not kept")) this.#tellOwner("Many emergencies", `So many emergencies come in through the website that we can't keep them all. The rest are told to call you, so please watch your phone. (${this.business.name} Oakwhistle)`, 5);
    refuse(full);
    if (extra === "busy" && this.alerts.busy("")) this.#tellOwner("A busy day", `More than ${leadsPerDay} requests today. New ones are still answered and on your page, but website customers get no text from us, so please look there. (${this.business.name} Oakwhistle)`);
    return { extra, isFull };
  }

  #whyNoText(lead) {
    if (!lead.phoneE164) return "no valid mobile number";
    if (!smsAllowed(lead.phoneE164)) return "phone number is outside the allowed countries";
    if (!lead.smsConsent) return "no SMS consent on the form";
    if (lead.phoneProven) return null;
    if (lead.extra) return "there were more requests than usual today";
    // A STOP sent by the phone itself holds until that phone writes again after a new request.
    if (this.#textLead(lead.phoneE164)?.status === "opted_out") return "this number texted STOP, so only a person may contact them";
    // Anyone can type a stranger's number, so forms cause one text a day at most.
    const since = Date.now() - DAY_MS;
    if (this.#leads().some((l) => l !== lead && l.phoneE164 === lead.phoneE164 && Date.parse(l.texted?.at) >= since)) {
      return "a form with this number was already answered by text today";
    }
    return null;
  }

  // Leads started by a text. Only code sets phoneProven: a form can claim any "source".
  #textLead(phoneE164) {
    return this.#leads().find((l) => l.phoneProven && l.phoneE164 === phoneE164) || null;
  }

  ctx(lead, events) {
    return { store: this.store, business: this.business, lead, now: this.now, events };
  }

  canText(lead) {
    return this.smsEnabled && !this.#whyNoText(lead);
  }

  // A hand-off raised here rather than by the assistant.
  #needsYou(turn, kind, reason) {
    const events = [];
    flagNeedsYou(this.ctx(turn.lead, events), kind, reason);
    for (const e of events) this.#emit(e, turn);
  }

  // The owner isn't told a second time, but a page that hasn't shown this message can't clear it.
  #alreadyTold(lead, kind) {
    const open = openHandoffs(lead, kind)[0];
    if (open) this.store.updateLead(lead.id, { handoffs: raisedAgain(lead.handoffs, open, this.now()) });
    return Boolean(open);
  }

  // One message being answered. entry: its text in the conversation, if it came by text message. Its owner news is gathered in
  // happened, as {event, told}, for one alert. before: the news that was already there. told: an alert went out.
  // key: what a repeat of it is known by (see #once). choices: what the page can show as buttons with the reply.
  #begin(lead, key = null) {
    const turn = { lead, key, choices: null, entry: null, happened: [], before: new Set(this.#notAlerted(lead).map(newsKey)), told: false };
    this.answering.add(turn);
    return turn;
  }
  #notAlerted(lead, visits = this.#visits()) { return untold(lead, visits); }

  #emit(event, turn) {
    this.#inBackground("notify", () => this.notify(event));
    const told = this.#alertFor(event);
    const atOnce = event.kind === "emergency";
    if (told) this.#textOwner(told.text, event.lead.id, atOnce);
    turn.happened.push({ event, told });
    if (atOnce) this.#tell(turn); // before the customer's answer is sent, which can take a while
  }

  // A slow service must not keep a customer from his answer. Nobody hears of what could not be saved, or of a request
  // that isn't there any more (leadId). waits: told once saving works again. atOnce: an emergency, told anyway when
  // the request itself is on the disk.
  #inBackground(what, work, { waits = false, leadId = null, atOnce = false } = {}) {
    const isThere = () => !leadId || Boolean(this.store.getLead(leadId));
    const job = this.store.saved().then(() => { this.#tellUnsaved(); return isThere() && work(); }, (err) => {
      if (atOnce && isThere() && this.unsavedSince.get(this.store.getLead(leadId)) !== this.store.saves()) return work();
      if (!waits) throw err;
      this.unsaved.push({ what, work, leadId });
    }).catch((err) => console.error(`${what} failed:`, describeError(err))).finally(() => this.background.delete(job));
    this.background.add(job);
    return job;
  }
  #tellUnsaved() {
    for (const { what, work, leadId } of this.unsaved.splice(0)) this.#inBackground(what, work, { waits: true, leadId });
  }

  #textOwner(body, leadId = null, atOnce = false) {
    if (!this.smsEnabled || !normalizePhone(this.business.ownerPhone)) return;
    this.#inBackground("owner alert", () => this.sms({ to: this.business.ownerPhone, from: this.business.smsNumber, body }), { waits: true, leadId, atOnce });
  }

  // news: what this alert tells (see untold in alerts.js). It is marked once the alert went out. Until then check()
  // finds it again, also after a restart.
  #alertPhone(alert, { news = [], share = "other" } = {}) {
    if (!this.phoneAlerts.since || !this.phoneAlerts.hasRoom(share)) return;
    const keys = news.map(newsKey);
    for (const key of keys) this.ringing.add(key);
    const ring = async () => {
      if (!await this.phoneAlerts.send(alert, { share })) return;
      await this.store.saveTogether(async () => {
        this.#mark(news);
        if (!this.#owed().length) this.phoneAlerts.works();
      });
    };
    this.#inBackground("phone alert", ring, { waits: !news.length, leadId: news[0]?.lead.id, atOnce: share === "emergency" })
      .finally(() => { for (const key of keys) this.ringing.delete(key); });
  }

  #mark(news) {
    const at = this.now().toISOString();
    for (const { lead, what, handoff, booking } of news) {
      const isIt = (h) => newsKey({ lead, what, handoff: h }) === newsKey({ lead, what, handoff });
      if (booking) this.store.updateBooking(booking.id, { [what]: at });
      else if (handoff) this.store.updateLead(lead.id, { handoffs: lead.handoffs.map((h) => (isIt(h) ? { ...h, [what]: at } : h)) });
      else this.store.updateLead(lead.id, { alerted: { ...lead.alerted, [what]: at } });
    }
  }

  // About no customer in particular.
  #tellOwner(title, body, priority) {
    this.#textOwner(body);
    this.#alertPhone(lookAtPage(title, body, priority), { share: priority === 5 ? "emergency" : "other" });
  }

  #endTurn(turn) {
    this.#tell(turn);
    this.answering.delete(turn);
  }

  // One alert for a customer's turn, about the most important thing in it that #alertFor let through. A new request with
  // nothing else to it is told by itself while there are few of them. What #alertFor held back counts as told.
  #tell(turn) {
    const { lead } = turn;
    const happened = turn.happened.splice(0).filter(({ event }) => importance(event) >= 0);
    if (!happened.length || !this.phoneAlerts.since || !this.store.getLead(lead.id)) return;
    const news = this.#notAlerted(lead);
    const isNew = happened.some(({ event }) => event.type === "lead.created");
    const held = happened.filter(({ event, told }) => !told && event.type !== "lead.created").map(({ event }) => importance(event));
    const best = turn.told ? null : happened.filter(({ told }) => told).sort((a, b) => importance(a.event) - importance(b.event))[0];
    const covered = best ? news.filter((n) => n.rank >= importance(best.event)) : [];
    this.#mark(news.filter((n) => !covered.includes(n) && !turn.before.has(newsKey(n)) && (turn.told || held.includes(n.rank) || (held.length && n.what === "request"))));
    if (best) {
      turn.told = true;
      const missed = news.find((n) => n.event.kind === "emergency" && turn.before.has(newsKey(n)) && !this.ringing.has(newsKey(n)) && isRecent(n, this.now(), this.phoneAlerts.since)); // its own alert failed
      if (missed) return this.#alertPhone(turnAlert(missed.event, lead, this.business), { news, share: "emergency" });
      const { event, told } = best;
      const visit = event.booking || upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id, phoneE164: lead.phoneProven ? lead.phoneE164 : null });
      const more = () => (told.about === "them" ? moreFrom(lead) : event.kind === "emergency" ? lookAtPage("More emergencies came in", undefined, 5) : lookAtPage("More customers wrote"));
      this.#alertPhone(told.about === "this" ? turnAlert(event, lead, this.business, visit) : more(), { news: covered, share: event.kind === "emergency" ? "emergency" : "other" });
    } else if (isNew && !held.length && !turn.told && lead.status !== "opted_out" && this.#isAlone(lead)) {
      this.#alertPhone(newRequestAlert(lead, this.business), { news, share: "later" }); // the others: see #tellDue
    }
  }

  #isAlone(lead) {
    const lately = this.now() - TEN_MINUTES;
    const sender = this.senders.get(lead);
    return this.#leads().filter((l) => Date.parse(l.createdAt) > lately).length <= FEW_REQUESTS
      && (!sender || this.alerts.visitor(sender, "requests")) && this.alerts.requests("");
  }

  // Texts that got no answer, and what is due later. Runs at the start and every half minute. What is due is read from
  // the saved records, so a restart neither loses nor repeats anything. While nothing can be saved it waits.
  async check() {
    await this.store.saveTogether(async () => {
      await this.store.saved();
      this.#tellUnsaved();
      const lately = new Date(this.now() - DAY_MS).toISOString();
      for (const lead of this.smsEnabled ? this.#leads() : []) {
        if (!lead.phoneProven || lead.status === "opted_out" || this.#isAnswering(lead)) continue;
        const texts = unanswered(lead).filter((t) => t.at >= lately);
        if (!texts.length) continue;
        const turn = this.#begin(lead);
        this.#noAnswer(turn, undefined, texts);
        this.#endTurn(turn);
      }
      if (this.phoneAlerts.since && !this.phoneAlerts.isResting) this.#tellDue();
    });
  }
  #isAnswering(lead) { return [...this.answering].some((turn) => turn.lead === lead); }

  // What the owner should have been told at once and wasn't, one list for each customer.
  #owed() {
    const now = this.now();
    const visits = this.#visits().filter((b) => !b.alerted);
    return this.#leads().filter((l) => !this.#isAnswering(l))
      .map((l) => this.#notAlerted(l, visits).filter((n) => isRecent(n, now, this.phoneAlerts.since)))
      .filter((news) => news.some((n) => n.what !== "request"));
  }

  // lists: news, one list for each customer. Emergencies one by one while there is room, the rest in one alert.
  #tellTogether(kind, lists, { alert, isUrgent = () => false, share = "later" }) {
    const { reminders, more } = this.alerts;
    const others = lists.filter((news) => {
      const alone = isUrgent(news) && this.phoneAlerts.hasRoom(share) && reminders.emergency(kind);
      if (alone) this.#alertPhone(alert([news]), { news, share });
      return !alone;
    });
    const rest = share === "emergency" && !others.some(isUrgent) ? "other" : share;
    if (others.length && this.phoneAlerts.hasRoom(rest) && (reminders.other(kind) || more(kind))) this.#alertPhone(alert(others), { news: others.flat(), share: rest });
  }

  #tellDue() {
    const { business, phoneAlerts: { since } } = this;
    const now = this.now();
    const leads = this.#leads().filter((l) => !this.#isAnswering(l));
    const isRinging = (news) => news.some((n) => this.ringing.has(newsKey(n)));
    const names = (lists) => lists.map(([{ lead }]) => lead);

    const visitOf = (lead) => upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id });

    // An alert that failed, or that Oakwhistle had no time to send before it stopped.
    const all = this.#owed();
    const owed = all.filter((news) => !isRinging(news));
    this.#tellTogether("owed", owed, {
      share: "emergency", isUrgent: ([first]) => first.event.kind === "emergency",
      alert(lists) {
        if (lists.length > 1) return manyAlert(names(lists));
        const [{ event, lead, booking }] = lists[0];
        return turnAlert(event, lead, business, booking || visitOf(lead));
      },
    });

    const daysOff = this.store.settings().daysOff || []; // also the ones that are over by now
    const isOff = (day) => daysOff.some((d) => d.from <= day && day <= d.to);
    const isLate = (h) => isOverdue(h, business, now, isOff);
    const isOwed = new Set(names(all));
    // Visits he cancelled, and nobody told the customer.
    const toCall = this.#toCall().filter((b) => !b.remindedAt && this.store.getLead(b.leadId) && isCallDue(b, business, now, isOff))
      .map((booking) => [{ lead: this.store.getLead(booking.leadId), what: "remindedAt", booking }]).filter((news) => !isRinging(news));
    this.#tellTogether("called off", toCall, { alert: (lists) => calledOffAlert(names(lists), business) });

    const reminders = (list, isPart) => list.filter((l) => !isOwed.has(l))
      .map((lead) => openHandoffs(lead).filter((h) => !h.remindedAt && isPart(h)).map((handoff) => ({ lead, what: "remindedAt", handoff })))
      .filter((news) => news.length && !isRinging(news));
    const alert = (lists) => reminderAlert(names(lists), business);
    // What waits from before alerts were on is told once, all together.
    const old = reminders(leads, (h) => h.at < since);
    if (old.flat().some((n) => isLate(n.handoff))) this.#tellTogether("old", old, { alert });
    // What came in since is part of a reminder too, apart from a new emergency.
    const late = reminders(leads.filter((l) => openHandoffs(l).some((h) => h.at >= since && !h.remindedAt && isLate(h))), (h) => h.kind !== "emergency" || isLate(h));
    this.#tellTogether("reminders", late, { alert, isUrgent: ([{ lead }]) => openHandoffs(lead, "emergency").length > 0 });

    // Someone who went on in another request, or who holds a visit, isn't waiting for an answer.
    // After a visit was called off they are, once they wrote again.
    const goneOn = new Set(leads.map((l) => l.continues).filter(Boolean));
    const visits = this.store.listBookings();
    const lastWord = (l) => l.transcript.at(-1)?.at || "";
    const holds = (l) => visits.some((b) => b.leadId === l.id && (isActiveBooking(b) || b.cancelledAt > lastWord(l))) || Boolean(visitElsewhere(this.ctx(l, [])));
    const lastOf = new Map(); // phone number -> the last word in any of its requests
    for (const l of this.#leads()) if (l.phoneE164 && !(lastOf.get(l.phoneE164) > lastWord(l))) lastOf.set(l.phoneE164, lastWord(l));
    const isElsewhere = (l) => goneOn.has(l.id) || lastOf.get(l.phoneE164) > lastWord(l);
    const oneEach = (what, list) => list.map((lead) => [{ lead, what }]).filter((news) => !isRinging(news));
    const quiet = leads.filter((l) => isQuiet(l, now, since) && !isElsewhere(l) && !holds(l));
    this.#tellTogether("quiet", oneEach("quiet", quiet), { alert: (lists) => quietAlert(names(lists), business) });

    const requests = oneEach("request", untoldRequests(leads, now, since).filter((l) => !isOwed.has(l)));
    this.#tellTogether("requests", requests, { alert: (lists) => requestsAlert(names(lists), business) });
  }

  // What the owner is told, by text and in his alert app: {text, about}, or null. about: "this", "them" (one customer
  // wrote more) or "all" (more customers than he can be told of). Texts cost him money and strangers cause them, so
  // there are limits, and one sender can use up only a few of those meant for all. The first emergency of a customer and
  // the first news about a visit don't wait for the others: they have room of their own.
  // What is held back is on his page, and one text an hour says that there is more, for each room by itself.
  #alertFor(event) {
    const text = ownerAlertText(event, this.business);
    if (!text) return null;
    const { alerts } = this;
    const { id } = event.lead;
    const lead = this.store.getLead(id);
    const sender = this.senders.get(lead);
    const kind = event.kind || event.type;
    const aboutVisit = ["booking.created", "reschedule", "other"].includes(kind) && this.#aboutVisit(lead);
    const first = (aboutVisit || ["emergency", "reschedule"].includes(kind)) && alerts.first(`${kind} ${id}`);
    const byPhone = Boolean(lead?.phoneProven);
    let room = "";
    if (first && kind === "emergency") {
      room = byPhone ? "text" : !sender || alerts.few(sender.block || sender.key) ? "first" : "web";
      if ((!sender || alerts.visitor(sender, "emergencies")) && alerts.emergencies[room]("")) return { text, about: "this" };
    } else if (first && aboutVisit && (!sender || alerts.visitor(sender, "visits")) && alerts.visits(byPhone)) return { text, about: "this" };
    const forLead = first || alerts.lead(id);
    if (!forLead && !alerts.more(id)) return null;
    if ((!sender || alerts.visitor(sender)) && alerts.hour("") && alerts.day("")) {
      return forLead ? { text, about: "this" } : { text: `${whoAlert(event.lead)} wrote more. Please open your page. (${this.business.name} Oakwhistle)`, about: "them" };
    }
    return alerts.more(room) ? { text: `More customers wrote than we can text you about${room && ", emergencies too"}. Please open your page. (${this.business.name} Oakwhistle)`, about: "all" } : null;
  }

  // Answers whether the text went out.
  async #deliver(turn, reply) {
    const { lead } = turn;
    if (!reply) return false;
    if (!this.canText(lead)) {
      if (this.smsEnabled && lead.phoneProven && lead.status !== "opted_out") this.#noAnswer(turn, this.#whyNoText(lead));
      return false;
    }
    // What the phone was shown, for when it texts back (see #startTextLead).
    const isForm = !lead.phoneProven;
    const stopped = lead.status === "opted_out";
    if (isForm) this.store.updateLead(lead.id, { texted: { at: new Date().toISOString(), text: reply, slots: [...(lead.offeredSlots || [])], message: lead.message, address: lead.address, history: lead.apiMessages.length } });
    const send = () => (lead.status === "opted_out" && !stopped ? { sent: false, reason: "they asked to stop" } : this.sms({ to: lead.phoneE164, from: this.business.smsNumber, body: reply }));
    // On the disk before the text goes out, so that a restart doesn't forget it.
    const result = await (isForm ? this.store.saved() : Promise.resolve()).then(send)
      .catch((err) => ({ sent: false, reason: describeError(err) }));
    if (result.sent) return true;
    console.error(`reply to request ${leadName(lead.id)} not texted: ${result.reason}`);
    if (isForm) this.store.updateLead(lead.id, { texted: null }); // so the next form may be texted
    // They heard nothing, so a person has to reach out. Someone who said stop needs no more from us.
    if (lead.status !== "opted_out") this.#noAnswer(turn, `our text to them could not be sent (${result.reason})`);
    return false;
  }

  // Someone got no answer from us, so a person has to reach out. Urgent words in a text count as an emergency,
  // whatever the assistant made of them, unless they are on the list as one already.
  // left: texts that were found without an answer. Then "on the list" is not enough: the owner may not have heard of it.
  #noAnswer(turn, why = "something went wrong on our side", left = null) {
    const { lead } = turn;
    const events = [];
    const ctx = this.ctx(lead, events);
    const texts = left || (turn.entry ? [turn.entry] : []);
    for (const t of texts) t.open = false;
    const words = texts.map((t) => t.text).join("\n");
    const isListed = openHandoffs(lead, "emergency").some((h) => (h.again || h.at) >= texts[0]?.at && (!left || h.alerted));
    if (this.#urgency(words) === "sure" && !isListed) flagNeedsYou(ctx, "emergency", `possible emergency: "${this.#urgentWords(words)}"`);
    flagNeedsYou(ctx, "undelivered", why);
    for (const e of events) this.#emit(e, turn);
  }

  #holdsVisit(lead) {
    return Boolean(upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id }));
  }

  // Does this customer have a visit coming up? For one booked with another request only their own phone counts.
  #aboutVisit(lead) {
    return Boolean(lead) && (this.#holdsVisit(lead) || Boolean(lead.phoneProven && visitElsewhere(this.ctx(lead, []))));
  }

  #urgency(text) {
    return urgency(normalize(text), this.business.niche);
  }

  #urgentWords(text) {
    return urgentWords(text, this.business.niche).words;
  }

  #isStop(lead, text) {
    // "Cancel" is about the visit (this request's or another's), or a no to "Reply YES to confirm", when there is one.
    // The same for a visit that was called off without them knowing.
    const cancelIsStop = !this.#holdsVisit(lead) && !visitElsewhere(this.ctx(lead, [])) && !lead.pendingSlot && !this.#untold(lead).length;
    return isClearStop(text, { cancelIsStop, agentName: this.business.agentName });
  }

  // Visits the business called off that this customer hasn't heard about from us. Those made with the same
  // number count only when the message came from that phone: on the web anyone can type a number.
  // Old news is left alone: from the next day on if the owner told them, and after a week in any case.
  #untold(lead) {
    const theirs = (b) => b.leadId === lead.id || (lead.phoneProven && this.store.getLead(b.leadId)?.phoneE164 === lead.phoneE164);
    const today = this.#today();
    const isNews = (b) => b.slot.slice(0, 10) >= (b.calledAt ? today : addDays(today, -NEWS_DAYS));
    const standing = this.#visits();
    return this.store.listBookings().filter((b) => b.cancelledAt && !b.toldAt && countsHere(this.business, b) && theirs(b) && isNews(b)
      && !standing.some((v) => this.#sameAgain(v, b)));
  }

  // The same customer booked the very same time again, maybe through a new request.
  #sameAgain(a, b) {
    if (a.slot !== b.slot || a.leadId === b.leadId) return a.slot === b.slot;
    const phone = (v) => this.store.getLead(v.leadId)?.phoneE164;
    return this.business.demo !== true && Boolean(phone(a)) && phone(a) === phone(b);
  }

  // What the next reply has to open with, or null.
  // The menu that visit came from is history: a "2" now is no choice from it.
  #news(lead) {
    const visits = this.#untold(lead).filter((b) => !this.telling.has(b.id));
    if (!visits.length) return null;
    for (const b of visits) this.telling.add(b.id);
    const when = [...new Set(visits.map((b) => formatSlot(b.slot)))].join(" and ");
    // For the AI, whose own history still says "booked". Kept there whichever assistant answers this time.
    lead.apiMessages.push({ role: "user", content: `[Office note] The business called off this customer's visit on ${when}. It no longer stands. A sentence saying so goes in front of your next reply, so don't repeat it. They can book a new time.` });
    this.store.updateLead(lead.id, { offeredSlots: [], pendingSlot: null });
    const other = upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id, phoneE164: lead.phoneProven ? lead.phoneE164 : null });
    const { name, phone } = this.business;
    return { visits, when, words: `Your visit on ${when} was called off by ${name.replace(/\.$/, "")}. ${other ? "Your other visit still stands. " : ""}You can call them at ${phone}.` };
  }

  // Writes a reply and sends it. News of a called-off visit goes in front, and counts as told only once
  // the reply went out: until then the next reply has it again, and the owner is still asked to call.
  // write: makes the reply, given the called-off visits in words.
  async #respond(turn, { isForm = false, stop = false }, write) {
    const { lead } = turn;
    const byText = Boolean(turn.entry);
    const news = this.#news(lead);
    try {
      const words = await write(news?.when || "");
      if (words === null) return null;
      const reply = [news?.words, words].filter(Boolean).join(" ");
      this.#write(turn, reply);
      this.store.save();
      const sent = byText || isForm ? await this.#deliver(turn, reply) : true;
      if (byText && stop && this.smsEnabled) this.store.updateLead(lead.id, { stopUnsaid: !sent || undefined });
      // After a STOP the phone company may hold back even a text it took from us, so he should still call.
      const mark = byText && stop ? "maybeToldAt" : "toldAt";
      if (sent) for (const b of news?.visits || []) this.store.updateBooking(b.id, { [mark]: this.now().toISOString() });
      return reply;
    } finally {
      for (const b of news?.visits || []) this.telling.delete(b.id);
    }
  }

  #write(turn, reply) {
    const choices = turn.offer ? choicesFor(reply, turn.offer) : null;
    turn.choices = choices;
    turn.lead.transcript.push({ role: "agent", text: reply, at: new Date().toISOString(), ...(turn.key && { key: turn.key, ...(choices && { choices }) }) });
  }

  // Someone asked us to stop. The owner still hears about water coming in.
  #unsubscribe(ctx, text) {
    ctx.store.updateLead(ctx.lead.id, { pendingSlot: null });
    runTool("update_lead_status", { status: "opted_out", reason: "asked to stop" }, ctx);
    if (this.#urgency(text) === "sure") flagNeedsYou(ctx, "emergency", `possible emergency, and asked for no more messages: "${this.#urgentWords(text)}"`);
    return this.#goodbye(text);
  }
  #goodbye(text) {
    const advice = this.#urgency(text) === "sure" ? ` ${urgentAdvice(normalize(text), this.business)}` : "";
    return `You're unsubscribed and won't get more messages from us.${advice}`;
  }

  // They unsubscribed earlier and wrote again: nothing is sent, but nothing important is lost.
  // Past the message cap the owner is told once of each kind, so nobody can flood him.
  #afterStop(turn, text, tooMany) {
    const { lead } = turn;
    const about = (words = text.slice(0, 140)) => `wrote after unsubscribing: "${words}"`;
    const tell = (kind, reason) => { if (!tooMany || !this.#alreadyTold(lead, kind)) this.#needsYou(turn, kind, reason); };
    if (this.#urgency(text) === "sure") tell("emergency", about(this.#urgentWords(text)));
    else if (isThanks(normalize(text)) || this.#isStop(lead, text)) return;
    // By text the visit may belong to the form this phone filled in, or to an earlier request.
    else if (this.#holdsVisit(lead) || visitElsewhere(this.ctx(lead, []))) tell("reschedule", `has a visit booked and ${about()}`);
    // Nothing is sent to them any more, so only a call can tell them.
    else if (this.#untold(lead).some((b) => !b.calledAt)) tell("reschedule", `doesn't know their visit was cancelled, and ${about()}`);
  }

  // They already hold a visit from an earlier request, so this one goes to the owner instead of booking
  // a second. The customer isn't told why: anyone can type someone else's number into the form.
  #tellOfVisit(ctx, held, text) {
    flagNeedsYou(ctx, "other", `new message from someone who already has a visit on ${formatSlot(held.slot)}: "${(text || "(no message)").slice(0, 140)}"`);
  }

  #passOn(ctx, held, text) {
    const { lead, business } = ctx;
    ctx.store.updateLead(lead.id, { pendingSlot: null });
    this.#tellOfVisit(ctx, held, text);
    const note = this.#urgency(text) === "maybe" ? `${business.emergencyNote} ` : "";
    return `${note}Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. If it's urgent, call ${business.phone}.`;
  }

  async #reply(ctx, userText, ownWords, isForm, stop) {
    ctx.ownWords = ownWords; // all of a long message, for the assistant's own check for emergencies
    if (stop) return this.#unsubscribe(ctx, ownWords);
    const held = visitElsewhere(ctx);
    if (held && this.#urgency(ownWords) !== "sure") {
      if (!isForm) return this.#passOn(ctx, held, ownWords);
      // A form gets the answer every form gets, or it would show who has a visit. A form never books.
      this.#tellOfVisit(ctx, held, ownWords);
    }
    return this.agent.respond(ctx, userText);
  }

  // Why the owner has to confirm the next visit somebody books on the web, or null.
  #noMoreVisits(visitor) {
    if (this.visits.spent(visitor)) return "several visits came from the same connection today";
    const since = this.now() - DAY_MS;
    const today = this.#visits().filter((b) => Date.parse(b.createdAt) >= since && !this.store.getLead(b.leadId)?.phoneProven);
    return today.length >= this.limits.webVisitsPerDay ? "unusually many visits were booked on the website today" : null;
  }

  // Stops are honoured here, before any assistant sees the message.
  // What is typed on the web is answered on the web; only a form's first answer is also texted.
  async #turn(turn, userText, { ownWords = userText, isForm = false, visitor = null, choice = null } = {}) {
    const { lead } = turn;
    const byText = Boolean(turn.entry);
    const events = [];
    const pass = () => { for (const e of events.splice(0)) this.#emit(e, turn); };
    const ctx = { ...this.ctx(lead, events), choice };
    ctx.aiSpent = () => Boolean(lead.extra) || Boolean(visitor && !this.visitorAi(visitor)) || !this.ai("");
    if (visitor && this.business.demo !== true) ctx.visits = { spent: () => this.#noMoreVisits(visitor), add: () => this.visits(visitor) };
    const stop = this.#isStop(lead, ownWords); // read first: "cancel" may be about the visit that was called off
    const reply = await this.#respond(turn, { isForm, stop }, async (calledOff) => {
      ctx.calledOff = calledOff;
      const words = await this.#reply(ctx, userText, ownWords, isForm, stop);
      turn.offer = ctx.offer;
      const stoppedNow = events.some((e) => e.type === "lead.opted_out");
      if (events.some((e) => e.kind === "emergency")) pass(); // the owner doesn't wait for the text to the customer
      if (this.smsEnabled && byText) await this.store.saved(); // before a text tells them about it; for a form see #deliver
      // They said STOP while this was being written, so it stays here.
      const stoppedMeanwhile = lead.status === "opted_out" && !stoppedNow;
      return stoppedMeanwhile ? null : words;
    }).catch((err) => {
      // A stop sent again gets its confirmation then. Anybody else heard nothing from us and won't.
      if (byText && stop) this.store.updateLead(lead.id, { stopUnsaid: true });
      else if (byText && lead.status !== "opted_out") this.#noAnswer(turn);
      throw err;
    }).finally(pass);
    return reply;
  }

  #newLead(given) {
    return this.#add(this.#draft(given));
  }
  #draft(given) {
    const fields = Object.fromEntries(Object.entries(given).map(([key, v]) => [key, typeof v === "string" ? customersOwn(v) : v]));
    return this.store.draftLead({ ...fields, phoneE164: normalizePhone(fields.phone), demo: this.business.demo === true });
  }
  #add(lead) {
    this.unsavedSince.set(lead, this.store.saves());
    return this.store.addLead(lead);
  }

  // What a page sends a second time (after a slow connection, or a reload while sending) gets the answer of the
  // first time and does nothing else, also after a restart. lead: the conversation that may hold that answer.
  async #once(key, lead, work) {
    if (!key) return work();
    const first = this.underway.get(key);
    if (first) return first;
    const said = lead?.transcript.find((t) => t.key === key);
    if (said) {
      await this.store.saved();
      const isLast = said === lead.transcript.findLast((t) => t.role === "agent");
      return { lead, reply: said.role === "agent" ? said.text : null, choices: isLast ? said.choices : null };
    }
    if (lead?.key === key) return { lead, reply: null, choices: null };
    const job = work().finally(() => this.underway.delete(key));
    this.underway.set(key, job);
    return job;
  }

  // New lead from a web form, ad form or webhook. Replies immediately.
  // visitor: who sent it, {key, block} (see limits.js). isOver: they sent too many just now. A repeat is still answered.
  async intake(fields, { visitor = null, isOver = false } = {}) {
    const key = requestKey(fields);
    const sentBefore = key && [...this.#leads(), ...[...this.aside.values()].map((a) => a.lead)].find((l) => l.key === key || l.transcript[0]?.key === key);
    return this.#once(key, sentBefore, async () => {
      if (isOver) this.#tooManyFromHere();
      // Their page was opened before the business was set back to a demo, so it doesn't say that this is one.
      if (fields.fromCustomerPage && this.business.demo === true) throw new ConflictError(`Requests can't be sent here right now. Please call ${this.business.phone}.`);
      if (!fields.phone && !fields.email) throw new ValidationError("phone or email is required");
      const isCalm = !this.#urgency(ends(fields.message));
      return fields.isBot && isCalm ? this.#setAside(fields, key) : this.#newRequest(fields, { visitor, key });
    });
  }
  #tooManyFromHere() { throw new TooManyRequestsError(`Too many requests from this connection. Please wait a while, or call ${this.business.phone}.`); }

  // A form with the hidden field filled in (see TRAP in input.js). It gets the usual answer, but isn't kept, and nobody is
  // told. Only when they write on in that conversation it was a person after all, and it becomes a request (#takeBack).
  async #setAside(fields, key) {
    const lead = this.#draft(fields);
    const events = [];
    const store = { ...this.store, updateLead: (_, patch) => Object.assign(lead, patch) };
    const ctx = { ...this.ctx(lead, events), store, aiSpent: () => true };
    const turn = { lead, key };
    const reply = await this.#reply(ctx, formSubmissionText(lead), lead.message, true, this.#isStop(lead, lead.message));
    turn.offer = ctx.offer;
    this.#write(turn, reply);
    if (lead.status === "new") lead.status = "contacted";
    this.aside.set(lead.id, { lead, events });
    if (this.aside.size > ASIDE) this.aside.delete(this.aside.keys().next().value);
    console.log("[form] one that a bot filled in was not kept");
    return { lead, reply, choices: turn.choices };
  }
  #takeBack(id, visitor) {
    const { lead, events } = this.aside.get(id);
    const { extra } = this.#overLimit(lead.phoneE164, { visitor });
    if (extra) lead.extra = extra;
    this.aside.delete(id);
    const turn = this.#begin(this.#add(lead));
    turn.before.clear();
    if (visitor) this.senders.set(lead, visitor); // before anything is told, so that it counts against them
    for (const e of [this.#created(lead), ...events]) this.#emit(e, turn);
    this.#checkReach(turn);
    this.#endTurn(turn);
  }
  #created(lead) { return { type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: lead.service } }; }

  async #newRequest(fields, { visitor, key }) {
    const said = ends(fields.message);
    const advice = this.#urgency(said) === "sure" ? urgentAdvice(normalize(said), this.business) : "";
    const { extra, isFull } = this.#overLimit(normalizePhone(fields.phone), { visitor, advice });
    if (extra === "visitor" && !advice) fields = { ...fields, message: said.slice(0, SHORT_CHARS) }; // the tenth form of one sender holds no more than that
    if (isFull && advice && said.length > SHORT_CHARS) {
      const { words } = urgentWords(said, this.business.niche, SHORT_CHARS);
      if (this.#urgency(words) === "sure") fields = { ...fields, message: words };
    }
    const saves = this.store.saves();
    let lead;
    try {
      return await this.store.saveTogether(async () => {
        lead = this.#newLead({ ...fields, extra });
        const turn = this.#begin(lead, key);
        turn.before.clear(); // all of it is new
        try { return await this.#answerForm(turn, visitor); } finally { this.#endTurn(turn); }
      });
    } catch (err) {
      // They are told that it failed, so nobody may count on it.
      if (lead && this.store.saveFailed() && this.store.saves() === saves) this.store.removeLead(lead.id);
      throw err;
    }
  }

  async #answerForm(turn, visitor) {
    const { lead } = turn;
    const started = Date.now();
    if (visitor) this.senders.set(lead, visitor);
    this.#emit(this.#created(lead), turn);
    const reply = await this.#turn(turn, formSubmissionText(lead), { ownWords: lead.message, isForm: true, visitor });
    const patch = { firstResponseMs: Date.now() - started };
    if (lead.status === "new") patch.status = "contacted";
    if (reply === null && turn.key) patch.key = turn.key; // no answer is the answer
    this.store.updateLead(lead.id, patch);
    this.#checkReach(turn);
    return { lead, reply, choices: turn.choices };
  }

  // SMS is live but we may not text this person: a human has to reach out instead.
  #checkReach(turn) {
    const { lead } = turn;
    if (this.smsEnabled && !lead.texted && !this.canText(lead) && !["booked", "needs_human", "opted_out"].includes(lead.status)) {
      this.#needsYou(turn, "undelivered", this.#whyNoText(lead));
    }
  }

  // A message typed on the web. A conversation held by text can't be continued, or read, from here.
  // choice: what they tapped, when it was a button (see choices.js).
  async message(leadId, text, { visitor = null, isOver = false, choice = null, requestId = null } = {}) {
    const isTheirs = (l) => l && !l.phoneProven && countsHere(this.business, l);
    const key = requestKey({ requestId, leadId, text, choice });
    return this.#once(key, [this.store.getLead(leadId)].find(isTheirs), async () => {
      if (isOver) this.#tooManyFromHere();
      return this.store.saveTogether(async () => {
        if (this.aside.has(leadId)) this.#takeBack(leadId, visitor);
        const lead = this.store.getLead(leadId);
        if (!isTheirs(lead)) throw new NotFoundError("lead not found");
        if (visitor) this.senders.set(lead, visitor);
        if (lead.demo === true) this.store.trimTrials(lead);
        const turn = this.#begin(lead, key);
        try { return await this.#keep(turn, text, { visitor, choice }).answer(); } finally { this.#endTurn(turn); }
      });
    });
  }

  // One answer at a time for each lead: a second message waits until the first is answered.
  #inTurn(lead, work) {
    const before = this.turns.get(lead.id) || Promise.resolve();
    const mine = before.catch(() => {}).then(work);
    this.turns.set(lead.id, mine);
    const done = () => { if (this.turns.get(lead.id) === mine) this.turns.delete(lead.id); };
    mine.then(done, done);
    return mine;
  }

  // One sender could fill the file with long messages, and every business shares it. All of each is still read and answered.
  #hasWrittenMuch(visitor, chars) {
    if (this.business.demo === true) return false; // trials have their own limit (see trimTrials in store.js)
    let isOver = false;
    for (let n = 0; n < chars && !isOver; n += VISITOR_TEXT.part) isOver = !this.visitorText(visitor);
    return isOver;
  }

  // The message goes into the conversation at once. Answers {entry, answer}: what was added, and what writes
  // the reply. A stop doesn't wait for its turn, and is marked as soon as answer() is called.
  // A text stays open until its own answer has gone out, or the owner has it on his list.
  #keep(turn, text, { byText = false, visitor = null, choice = null }) {
    const { lead } = turn;
    const full = ends(text);
    const clean = full.slice(0, this.limits.textChars).toWellFormed();
    if (!clean) throw new ValidationError("text is required");
    const before = messageCount(lead);
    const tooMany = before >= this.limits.messagesPerLead;
    const isBack = byText && lead.status === "opted_out" && WANTS_BACK.test(bare(normalize(full)));
    const late = !isBack && (lead.status === "opted_out" || (tooMany && !this.#isStop(lead, full)));
    const isLong = visitor && clean.length > KEPT_CHARS && this.#urgency(full) !== "sure" && this.#hasWrittenMuch(visitor, clean.length);
    const entry = { role: "lead", text: isLong ? `${clean.slice(0, KEPT_CHARS).toWellFormed()}...` : clean, at: new Date().toISOString(), ...(late && { late }), ...(byText && { open: true }) };
    if (byText) turn.entry = entry;
    lead.transcript.push(entry);
    lead.messageCount = before + 1;
    // Nobody answers these any more, so only the newest are kept. A hand-off quotes the message that raised it.
    const old = late && lead.transcript.filter((t) => t.late).at(-LATE_KEPT - 1);
    if (old) lead.transcript.splice(lead.transcript.indexOf(old), 1);
    this.store.save();
    const answer = () => this.#answer(turn, { full, clean, tooMany, late, isBack, visitor, choice }).then((result) => {
      if (turn.key && result.reply === null) entry.key = turn.key; // no answer is the answer
      return { ...result, choices: turn.choices };
    }).finally(() => {
      if (!byText) return;
      entry.open = false;
      this.store.save();
    });
    const stop = this.#isStop(lead, full);
    return { entry, answer: () => (stop ? answer() : this.#inTurn(lead, answer)) };
  }

  async #answer(turn, { full, clean, tooMany, late, isBack, visitor, choice }) {
    const { lead } = turn;
    const byText = Boolean(turn.entry);
    turn.before = new Set(this.#notAlerted(lead).map(newsKey)); // others may have been answered while this one waited
    if (lead.status === "opted_out" && isBack) {
      for (const l of this.#leads().filter((x) => x.phoneE164 === lead.phoneE164 && x.status === "opted_out")) this.store.updateLead(l.id, { status: "contacted", statusReason: null, stopUnsaid: undefined });
      return { lead, reply: await this.#respond(turn, {}, () => `You'll get our messages again. Reply STOP to end them. How can ${this.business.name.replace(/\.$/, "")} help?`) };
    }
    if (lead.status === "opted_out") {
      // The first time it could not be saved or confirmed, so it was sent again.
      if (byText && lead.stopUnsaid && this.#isStop(lead, full)) {
        lead.stopUnsaid = undefined;
        const reply = await this.#respond(turn, { stop: true }, () => this.store.saved().then(() => this.#goodbye(full)))
          .catch((err) => { lead.stopUnsaid = true; throw err; });
        return { lead, reply };
      }
      this.#afterStop(turn, full, tooMany);
      return { lead, reply: null };
    }
    if (late) {
      // A new emergency still gets through, once.
      if (this.#urgency(full) === "sure" && !openHandoffs(lead, "emergency").length) {
        this.#needsYou(turn, "emergency", `possible emergency: "${this.#urgentWords(full)}"`);
        const reply = await this.#respond(turn, {}, () => `That sounds urgent. ${urgentAdvice(normalize(full), this.business)}`);
        return { lead, reply };
      }
      // Told once, even if something else already needs the owner: from here on the assistant is silent.
      if (!this.#alreadyTold(lead, "long")) this.#needsYou(turn, "long", "long conversation; please take over");
      return { lead, reply: null };
    }
    const reply = await this.#turn(turn, clean, { ownWords: full, visitor, choice });
    return { lead, reply };
  }

  #stopAll(phoneE164, except = null) {
    for (const l of this.#leads().filter((x) => x.id !== except && x.phoneE164 === phoneE164 && x.status !== "opted_out")) {
      this.store.updateLead(l.id, { status: "opted_out", statusReason: "asked to stop", pendingSlot: null });
    }
  }

  // The form a text answers: the newest one with this number, unless an earlier one that day is the one
  // whose times were texted. Sending the form twice, or a stranger typing the number, changes nothing.
  #formFor(phoneE164) {
    const forms = this.#leads().filter((l) => l.phoneE164 === phoneE164 && !l.phoneProven);
    const newest = forms[0] || null;
    if (!newest || newest.texted) return newest;
    const since = Date.parse(newest.createdAt) - DAY_MS;
    return forms.find((l) => l.status !== "opted_out" && Date.parse(l.texted?.at) >= since) || newest;
  }

  // The conversation a text belongs to, or null to start a new one. It is never one that was started on
  // the web: whoever filled in that form can read it there, and may have typed a stranger's number.
  #conversationFor(phoneE164, form) {
    const lead = this.#textLead(phoneE164);
    if (!lead || !form) return lead;
    // They stopped, and signed up again since: answer the new request.
    if (lead.status === "opted_out") return form.status !== "opted_out" ? null : lead;
    // A newer form was answered by text, so "1" means a time from that answer. A booked visit keeps its thread.
    const newer = form.id !== lead.continues && form.texted?.at >= lead.transcript.at(-1)?.at;
    return newer && !this.#holdsVisit(lead) ? null : lead;
  }

  // A text conversation of its own. It carries over what the form said and what this phone was texted,
  // but nothing typed on the web since. When requests with this number don't say the same, a stranger may
  // have typed one of them: then only the times that were texted carry over.
  #startTextLead(from, body, form, extra) {
    const known = form && form.status !== "opted_out" ? form : null;
    const texted = known?.texted;
    const disputed = known && this.#disputed(known);
    const theirs = disputed ? { message: "" } : { name: known?.name, email: known?.email, address: texted?.address, message: texted?.message };
    const onList = this.business.services.some((s) => s.name === known?.service);
    const lead = this.#newLead({ ...theirs, message: texted ? theirs.message : body, service: disputed && !onList ? "" : known?.service, phone: from, source: "sms", smsConsent: true, extra });
    return this.store.updateLead(lead.id, {
      phoneProven: true,
      ...(known && { continues: known.id }),
      ...(texted && {
        offeredSlots: [...texted.slots],
        transcript: [{ role: "agent", text: texted.text, at: texted.at }],
        apiMessages: disputed
          ? [{ role: "user", content: `[Office note] This phone was texted these open times: ${texted.slots.join(", ") || "none"}. Requests with this number don't agree on the details, so ask for the name and the address.` }]
          : structuredClone(known.apiMessages.slice(0, texted.history)),
      }),
    });
  }

  // Does another request of the last days with this number say anything else? Something that only one of them
  // says counts too, apart from the town. A form that was sent twice doesn't.
  #disputed(form) {
    const words = (l) => [l.name, l.email, l.service, l.message].map((v) => normalize(v || "")).join("\n");
    const samePlace = (l) => (l.address && form.address ? sameWholeAddress(l.address, form.address) : l.address === form.address);
    const differs = (l) => words(l) !== words(form) || !samePlace(l);
    const near = (l) => Math.abs(Date.parse(l.createdAt) - Date.parse(form.createdAt)) < NEWS_DAYS * DAY_MS;
    return this.#leads().some((l) => l !== form && l.phoneE164 === form.phoneE164 && near(l) && differs(l));
  }

  // An incoming text to the business's Twilio number. Someone who texts us first has opted in.
  // onSaved: called once the words, and for a stop the mark, are on the disk. The answer comes after that.
  // When they can't be saved this fails without having called it, and the same text can simply come again.
  async inboundSms({ from, body, onSaved = () => {} }) {
    const phoneE164 = normalizePhone(from);
    if (!phoneE164) throw new ValidationError("invalid From number");
    return this.store.saveTogether(() => this.#answerText(phoneE164, { from, body, onSaved }));
  }

  async #answerText(phoneE164, { from, body, onSaved }) {
    const text = ends(body);
    const form = this.#formFor(phoneE164);
    let lead = this.#conversationFor(phoneE164, form);
    const started = Date.now();
    const isNew = !lead;
    if (isNew) {
      // The cap is for strangers on a busy day. It never drops the answer to our own text, a stop or an emergency.
      const mustRead = form || this.#isStop({ id: null, phoneE164 }, text) || this.#urgency(text) === "sure";
      const extra = mustRead ? null : this.#overLimit(phoneE164, { byText: true }).extra;
      lead = this.#startTextLead(from, body, form, extra);
    }
    const turn = this.#begin(lead);
    if (isNew && !lead.continues) this.#emit({ type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: "" } }, turn);
    try { return await this.#answerKept(turn, body, { text, phoneE164, isNew, started, onSaved }); } finally { this.#endTurn(turn); }
  }

  async #answerKept(turn, body, { text, phoneE164, isNew, started, onSaved }) {
    const { lead } = turn;
    // Read before the reply, which may close the prompt or book the visit that "cancel" was about.
    const stop = this.#isStop(lead, text);
    // A text proves whose number it is, so STOP covers every request made with it: also one that is being answered.
    if (stop) this.#stopAll(phoneE164, lead.id);
    const { entry, answer } = this.#keep(turn, body, { byText: true });
    const stopping = stop && answer();
    try { await this.store.saved(); } catch (err) {
      // It will be sent again, so it is taken back. A stop is not: it counts from the first time we saw it.
      if (stop) await stopping.catch(() => {});
      else if (isNew) this.store.removeLead(lead.id);
      else {
        lead.transcript = lead.transcript.filter((t) => t !== entry);
        lead.messageCount--;
      }
      throw err;
    }
    onSaved();
    const result = await (stopping || answer());
    if (stop) this.#stopAll(phoneE164);
    if (isNew) {
      const patch = lead.continues ? {} : { firstResponseMs: Date.now() - started };
      if (lead.status === "new") patch.status = "contacted";
      this.store.updateLead(lead.id, patch);
    }
    return { lead: this.store.getLead(lead.id), reply: result.reply };
  }

  // Visits that count: not called off, and not a trial from when the business was a demo.
  #visits() {
    return this.store.listBookings().filter((b) => isActiveBooking(b) && countsHere(this.business, b));
  }

  // The visits as the dashboard and the owner's page show them.
  bookingList() {
    const customer = ({ name, phone } = {}) => ({ name, phone }); // the request itself may be too old for the other list
    const byId = new Map(this.#leads().map((l) => [l.id, l]));
    return this.#visits().map((b) => ({ ...b, leadId: leadName(b.leadId), customer: customer(byId.get(b.leadId)) }));
  }

  #today() {
    return localParts(this.now(), this.business.timezone || "UTC").date;
  }

  // Visits he cancelled whose customer hasn't heard of it, also for some days after they would have been.
  #toCall() {
    const from = addDays(this.#today(), -NEWS_DAYS);
    const all = this.store.listBookings().filter((b) => countsHere(this.business, b));
    return all.filter((b) => b.cancelledAt && !b.toldAt && !b.calledAt && b.slot.slice(0, 10) >= from)
      .filter((b) => !all.some((v) => v.createdAt > b.createdAt && this.#sameAgain(v, b))); // the newest one says it all
  }

  // What the owner's page needs for days off, and the cancelled visits he still has to call about.
  calendar() {
    const today = this.#today();
    return {
      today,
      lastDay: addDays(today, OFF_AHEAD),
      closedDays: DAY_KEYS.filter((d) => !this.business.hours?.[d]),
      daysOff: comingDaysOff(this.ctx(null, [])),
      calledOff: this.#toCall()
        .map((b) => ({ id: b.id, leadId: leadName(b.leadId), slot: b.slot, service: b.service, address: b.address, canUndo: !this.#whyNoUndo(b) })),
    };
  }

  // Blocks a day or a stretch, or opens days again, also in the middle of a stretch. Visits already on
  // those days stay. Days that are over stay in the file for a while, because reminders count without them.
  changeDaysOff({ action, from, to }) {
    const today = this.#today();
    const kept = (d) => d.to >= addDays(today, -OFF_KEPT);
    const isComing = (d) => d.to >= today;
    let list = (this.store.settings().daysOff || []).filter(kept);
    if (action === "remove") {
      if (!list.some((d) => isComing(d) && d.from <= to && from <= d.to)) throw new ConflictError(from === to ? "That day isn't blocked." : "Those days aren't blocked.");
      const left = list.flatMap((d) => (d.to < from || to < d.from ? [d] : [{ from: d.from, to: addDays(from, -1) }, { from: addDays(to, 1), to: d.to }]));
      const works = ({ from: first, to: last }) => Array.from({ length: 7 }, (_, i) => addDays(first, i)).some((d) => d <= last && worksOn(this.business, d));
      list = left.filter((d) => kept(d) && works(d)); // a weekend that is left over needs no block
    } else {
      if (from < today) throw new ValidationError("That day is already over.");
      if (to > addDays(today, OFF_AHEAD)) throw new ValidationError("You can block days up to one year ahead.");
      const days = Array.from({ length: OFF_STRETCH }, (_, i) => addDays(from, i)).filter((d) => d <= to);
      if (days.at(-1) < to) throw new ValidationError("That is more than three months. Please block a shorter stretch.");
      if (!days.some((d) => worksOn(this.business, d))) throw new ValidationError("You take no visits then anyway, so there is nothing to block.");
      if (list.some((d) => d.from <= from && to <= d.to)) return this.calendar(); // blocked already
      const overlaps = (d) => d.from <= to && from <= d.to;
      const joined = [...list.filter(overlaps), { from, to }];
      const whole = { from: joined.map((d) => d.from).sort()[0], to: joined.map((d) => d.to).sort().at(-1) };
      list = [...list.filter((d) => !overlaps(d)), whole].sort((a, b) => a.from.localeCompare(b.from));
      if (list.filter(isComing).length > OFF_ENTRIES) throw new ValidationError("Your list of days off is full. Remove one first.");
    }
    this.store.allOrNothing(() => this.store.updateSettings({ daysOff: list }));
    return this.calendar();
  }

  // The owner cancels a visit or takes that back ("undo"), says he has called the customer about it or
  // takes that back ("uncalled").
  // Whoever comes second, or from an old page, gets a plain answer and changes nothing.
  changeVisit(change) { return this.store.allOrNothing(() => this.#changeVisit(change)); }
  #changeVisit({ id, action }) {
    const visit = this.store.listBookings().find((b) => b.id === id && countsHere(this.business, b));
    if (!visit) throw new NotFoundError("That visit isn't there any more.");
    if (action === "cancel") {
      if (!isActiveBooking(visit)) throw new ConflictError("That visit is already cancelled.");
      if (visit.slot.slice(0, 10) < this.#today()) throw new ConflictError("That visit's day is over.");
      this.store.updateBooking(id, { cancelledAt: this.now().toISOString() });
    } else {
      if (isActiveBooking(visit)) throw new ConflictError("That visit is on again.");
      const why = action === "undo" && this.#whyNoUndo(visit);
      if (why) throw new ConflictError(why);
      this.store.updateBooking(id, { undo: { cancelledAt: undefined }, called: { calledAt: visit.calledAt || this.now().toISOString() }, uncalled: { calledAt: undefined } }[action]);
    }
    const lead = this.store.getLead(visit.leadId);
    if (lead) this.store.updateLead(lead.id, this.#statusNow(lead));
    return this.calendar();
  }

  // Why a cancelled visit can't be put back, or null when it can.
  #whyNoUndo(visit) {
    if (this.telling.has(visit.id)) return "They are writing to us right now and are being told that this visit is off. Please call them.";
    if (visit.maybeToldAt) return "They may have heard that this visit is off, so it can't be put back. Please call them.";
    if (visit.toldAt || visit.calledAt) return "They have been told that this visit is off, so it can't be put back. Please call them.";
    if (visit.slot.slice(0, 10) < this.#today()) return "That visit's day is over.";
    if (this.#visits().some((b) => b.slot === visit.slot)) return "That time has been booked by someone else since. Please call them.";
    const phoneE164 = this.business.demo === true ? null : this.store.getLead(visit.leadId)?.phoneE164;
    if (upcomingBookingFor(this.ctx(null, []), { leadId: visit.leadId, phoneE164 })) return "They have booked another time since.";
    return null;
  }

  // The owner dealt with these hand-offs, or takes that back (undo). Only the ones named, so something
  // that came in after his page was loaded stays open. Doing it twice changes nothing.
  // leadId: as in the lists. seen: when the newest customer message on his screen was written.
  handled(change) { return this.store.allOrNothing(() => this.#handled(change)); }
  #handled({ leadId, handoffs: names, seen, undo = false }) {
    const lead = this.#leads().find((l) => leadName(l.id) === leadId);
    if (!lead) throw new NotFoundError("request not found");
    const changed = [];
    // Not every message raises a hand-off. One he hasn't seen keeps the request on his list.
    const unseen = !undo && seen !== undefined && lead.transcript.some((t) => t.role === "lead" && t.at > seen);
    if (unseen && openHandoffs(lead).every((h) => names.includes(handoffName(h)))) return { changed, stillOpen: openHandoffs(lead).length };
    const handoffs = (lead.handoffs || []).map((h) => {
      if (Boolean(h.handledAt) !== undo || !names.includes(handoffName(h))) return h;
      changed.push(handoffName(h));
      return { ...h, handledAt: undo ? undefined : this.now().toISOString() };
    });
    if (changed.length) this.store.updateLead(lead.id, { handoffs, ...this.#statusNow({ ...lead, handoffs }) });
    return { changed, stillOpen: openHandoffs(lead).length };
  }

  // "Needs a person" ends with the last open hand-off, "booked" with the visit; what else is true shows again.
  #statusNow(lead) {
    const open = openHandoffs(lead);
    const hasVisit = this.#visits().some((b) => b.leadId === lead.id);
    const passed = ["contacted", "not_a_fit"].includes(lead.status) || (lead.status === "booked" && !hasVisit);
    if (open.length) return passed ? { status: "needs_human", statusReason: open.at(-1).reason } : {};
    if (!["needs_human", "booked", "contacted"].includes(lead.status)) return {}; // unsubscribed or closed already
    if (hasVisit) return { status: "booked", statusReason: null };
    if (lead.status === "contacted") return {};
    const cameBack = lead.closed && messageCount(lead) > lead.closed.messages;
    if (lead.closed && !cameBack) return { status: "not_a_fit", statusReason: lead.closed.reason };
    return { status: "contacted", statusReason: null };
  }

  // What the owner's page needs to know about the business. all: how many there are, also those not in the list.
  about() {
    const { name, timezone, demo, ownerPhone } = this.business;
    const leads = this.#requests();
    const isPaused = demo === true && leads.some((l) => l.demo === false); // it was live before
    return { name, timezone, demo: demo === true, ...(isPaused && { isPaused }), textAlerts: Boolean(this.smsEnabled && normalizePhone(ownerPhone)), all: { requests: leads.length, needs: leads.filter((l) => openHandoffs(l).length).length } };
  }

  // The leads as the dashboard and the owner's page show them. Only what is listed here: a lead also
  // holds the assistant's own notes. Newest first: the newest ones (limit), the most urgent of those that wait
  // for the owner (as many again), and everybody with a visit he may have to call about.
  leadList(limit = LISTED) {
    const leads = this.#requests();
    const visits = new Set(this.#visits().map((b) => b.leadId));
    const byText = new Set(leads.map((l) => l.continues).filter(Boolean));
    const rank = (l) => (openHandoffs(l, "emergency").length ? 0 : 3) + (l.phoneProven ? 0 : l.extra === "visitor" ? 2 : 1); // from a real phone first
    const waiting = leads.filter((l) => openHandoffs(l).length).map((l) => [rank(l), l]).sort(([a], [b]) => a - b).map(([, l]) => l);
    const today = this.#today();
    const notTold = new Set(this.#toCall().map((b) => b.leadId));
    const coming = [...notTold, ...this.store.listBookings().filter((b) => b.slot.slice(0, 10) >= today).map((b) => b.leadId)];
    const listed = new Set([...leads.slice(0, limit), ...waiting.slice(0, limit)].map((l) => l.id).concat(coming));
    return leads.filter((l) => listed.has(l.id)).map((l) => ({
      id: leadName(l.id),
      ...Object.fromEntries(SHOWN.map((key) => [key, l[key]])),
      transcript: l.transcript.map(({ role, text, at }) => ({ role, text, at })),
      needs: openHandoffs(l).map((h) => ({ name: handoffName(h), kind: h.kind, reason: h.reason, at: h.at, again: h.again })),
      statusWords: statusWords(l, visits.has(l.id), notTold.has(l.id)).map((w) => (w === "Replied" && !l.handoffs?.length ? "No visit yet" : w)), // whom "6 customers haven't answered" is about
      isTrial: l.demo === true,
      waitingFor: openHandoffs(l).map((h) => h.reason),
      continuedByText: byText.has(l.id),
      manyFromSender: l.extra === "visitor", // sorted after the others on the owner's page
    }));
  }

  stats() {
    const leads = this.#requests();
    const times = leads.map((l) => l.firstResponseMs).filter((n) => typeof n === "number");
    // Counted from the visits, not the status: a booked customer who asks a question still has a visit.
    // A form and the texts that continue it are one customer.
    const customer = (l) => (l.continues && this.store.getLead(l.continues) ? l.continues : l.id);
    const total = new Set(leads.map(customer)).size;
    const withVisit = new Set(this.#visits().map((b) => b.leadId));
    const booked = new Set(leads.filter((l) => withVisit.has(l.id)).map(customer)).size;
    const notTold = new Set(this.#toCall().map((b) => b.leadId));
    return {
      leads: total,
      booked,
      needsHuman: new Set(leads.filter((l) => needsYou(l) || notTold.has(l.id)).map(customer)).size,
      bookingRate: total ? booked / total : 0,
      avgFirstResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  }
}

// The texts that still need an answer or the owner. In a conversation from before texts carried the mark, those are
// the ones after our last answer.
function unanswered({ transcript }) {
  const answered = transcript.findLastIndex((t) => t.role !== "lead");
  return transcript.filter((t, i) => t.role === "lead" && (t.open ?? (i > answered && !t.late)));
}

// What a page sent, by the id it made for it and all the rest of it. The same id with anything else in it is
// something new, so an id alone shows and changes nothing. The id itself isn't saved.
const requestKey = ({ requestId, ...sent }) => (requestId ? crypto.createHash("sha256").update(JSON.stringify([requestId, sent])).digest("hex").slice(0, 32) : null);

// A long message without its middle. The checks for stops and emergencies compare words far apart, so
// their cost grows much faster than the text; a stop stands at one end, as a sentence of its own.
function ends(text) {
  const all = customersOwn(String(text || "")).trim();
  return all.length <= 2 * READ_CHARS ? all : `${all.slice(0, READ_CHARS)}\n${all.slice(-READ_CHARS)}`;
}

// From a phone that said STOP before: START is what the phone companies know, too.
const WANTS_BACK = /^(?:(?:please|yes|ok) )*(?:start|unstop|resubscribe|subscribe)(?: (?:again|please|texts?|messages))*$|^(?:(?:please|yes|ok|you can) )*(?:text|message) me again(?: please)?$/;

// "[Office note]" and "[Form submission]" start the messages this program writes itself. In what a
// customer types they lose the bracket that makes them count.
const customersOwn = (text) => text.replace(/\[(?=\W{0,20}(?:office\W{0,20}note|form\W{0,20}submission))/gi, "(");

export class ValidationError extends Error { status = 400; }
export class NotFoundError extends Error { status = 404; }
export class ConflictError extends Error { status = 409; }
export class TooManyRequestsError extends Error { status = 429; }
