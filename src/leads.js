// Ties one business's store view, the agent, SMS and notifications together.
import { formSubmissionText } from "./agent.js";
import { describeError } from "./log.js";
import { countsHere, flagNeedsYou, handoffName, isActiveBooking, leadName, messageCount, needsYou, openHandoffs, raisedAgain, runTool, statusWords, upcomingBookingFor, visitElsewhere } from "./tools.js";
import { isClearStop, isThanks, normalize, urgency, urgentAdvice, urgentWords } from "./reading.js";
import { normalizePhone, sendSms, smsAllowed, twilioConfigured, ownerAlertText } from "./sms.js";
import { formatSlot } from "./scheduling.js";

// Abuse limits. Each AI reply costs money and each text goes to a real phone, so cap what
// strangers on the internet can trigger. A business file can override them under "limits".
export const DEFAULT_LIMITS = {
  leadsPerDay: 100, // new leads per business per 24h
  leadsPerPhonePerDay: 3, // stops someone using the form to spam one person's phone
  messagesPerLead: 30, // after this many texts from one customer, hand off to a person
  textChars: 1000, // longer customer messages are cut off
};
const LATE_KEPT = 20; // messages saved after an unsubscribe or past the message cap
// One person tries a demo many times, and a demo never texts anyone.
const DEMO_LIMITS = { leadsPerDay: 500 };
const READ_CHARS = 2000; // of a very long message, this much of each end is read for stops and emergencies
const SHOWN = ["name", "phone", "phoneE164", "email", "address", "service", "message", "source", "status", "statusReason", "createdAt"];
const DAY_MS = 24 * 60 * 60 * 1000;

export class LeadService {
  // store: a business-scoped view from Store.forBusiness(business.id)
  // sms:   async ({to, from, body}) => {sent, reason}; defaults to Twilio
  // notify: async (event) => {}; e.g. the NOTIFY_WEBHOOK_URL poster
  constructor({ store, business, agent, notify = async () => {}, sms = sendSms, smsEnabled, now }) {
    Object.assign(this, { store, business, agent, notify, sms, now: now || (() => new Date()) });
    // A demo business (the default) never texts anyone, whatever else is configured.
    this.smsEnabled = business.demo === true
      ? false
      : smsEnabled ?? (twilioConfigured() && Boolean(normalizePhone(business.smsNumber)));
    this.limits = { ...DEFAULT_LIMITS, ...(business.demo === true && DEMO_LIMITS), ...(business.limits || {}) };
  }

  // This business's customers. People who tried it out while it was a demo aren't.
  #leads() {
    return this.store.listLeads().filter((l) => countsHere(this.business, l));
  }

  #recentLeads() {
    const since = Date.now() - DAY_MS;
    return this.#leads().filter((l) => Date.parse(l.createdAt) >= since);
  }

  // Texts are counted apart from forms, so forms typed with someone's number can't use up that person's own texts.
  #checkIntake(phoneE164, { byText = false } = {}) {
    const recent = this.#recentLeads().filter((l) => Boolean(l.phoneProven) === byText);
    const busy = `We're getting a lot of requests right now. Please call ${this.business.phone}.`;
    if (recent.length >= this.limits.leadsPerDay) throw new TooManyRequestsError(busy);
    if (this.business.demo === true) return;
    if (phoneE164 && recent.filter((l) => l.phoneE164 === phoneE164).length >= this.limits.leadsPerPhonePerDay) {
      throw new TooManyRequestsError(busy);
    }
  }

  #whyNoText(lead) {
    if (!lead.phoneE164) return "no valid mobile number";
    if (!smsAllowed(lead.phoneE164)) return "phone number is outside the allowed countries";
    if (!lead.smsConsent) return "no SMS consent on the form";
    if (lead.phoneProven) return null;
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
  async #needsYou(lead, kind, reason) {
    const events = [];
    flagNeedsYou(this.ctx(lead, events), kind, reason);
    for (const e of events) await this.#emit(e);
  }

  // The owner isn't told a second time, but a page that hasn't shown this message can't clear it.
  #alreadyTold(lead, kind) {
    const open = openHandoffs(lead, kind)[0];
    if (open) this.store.updateLead(lead.id, { handoffs: raisedAgain(lead.handoffs, open, this.now()) });
    return Boolean(open);
  }

  async #emit(event) {
    await this.notify(event).catch((err) => console.error("notify failed:", describeError(err)));
    const text = ownerAlertText(event, this.business);
    if (text && this.smsEnabled && normalizePhone(this.business.ownerPhone)) {
      await this.sms({ to: this.business.ownerPhone, from: this.business.smsNumber, body: text })
        .catch((err) => console.error("owner alert failed:", describeError(err)));
    }
  }

  async #deliver(lead, reply) {
    if (!reply || !this.canText(lead)) return;
    // What the phone was shown, for when it texts back (see #startTextLead).
    const isForm = !lead.phoneProven;
    if (isForm) this.store.updateLead(lead.id, { texted: { at: new Date().toISOString(), text: reply, slots: [...(lead.offeredSlots || [])], message: lead.message, address: lead.address, history: lead.apiMessages.length } });
    const result = await this.sms({ to: lead.phoneE164, from: this.business.smsNumber, body: reply })
      .catch((err) => ({ sent: false, reason: describeError(err) }));
    if (result.sent) return;
    console.error(`reply to lead ${lead.id} not texted: ${result.reason}`);
    if (isForm) this.store.updateLead(lead.id, { texted: null }); // so the next form may be texted
    // They heard nothing, so a person has to reach out. Someone who said stop needs no more from us.
    if (lead.status !== "opted_out") await this.#needsYou(lead, "undelivered", `our text to them could not be sent (${result.reason})`);
  }

  #holdsVisit(lead) {
    return Boolean(upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id }));
  }

  #urgency(text) {
    return urgency(normalize(text), this.business.niche);
  }

  #urgentWords(text) {
    return urgentWords(text, this.business.niche).words;
  }

  #isStop(lead, text) {
    // "Cancel" is about the visit (this request's or another's), or a no to "Reply YES to confirm", when there is one.
    const cancelIsStop = !this.#holdsVisit(lead) && !visitElsewhere(this.ctx(lead, [])) && !lead.pendingSlot;
    return isClearStop(text, { cancelIsStop, agentName: this.business.agentName });
  }

  // Someone asked us to stop. The owner still hears about water coming in.
  #unsubscribe(ctx, text) {
    ctx.store.updateLead(ctx.lead.id, { pendingSlot: null });
    runTool("update_lead_status", { status: "opted_out", reason: "asked to stop" }, ctx);
    const done = "You're unsubscribed and won't get more messages from us.";
    if (this.#urgency(text) !== "sure") return done;
    flagNeedsYou(ctx, "emergency", `possible emergency, and asked for no more messages: "${this.#urgentWords(text)}"`);
    return `${done} ${urgentAdvice(normalize(text), this.business)}`;
  }

  // They unsubscribed earlier and wrote again: nothing is sent, but nothing important is lost.
  // Past the message cap the owner is told once of each kind, so nobody can flood him.
  async #afterStop(lead, text, tooMany) {
    const about = (words = text.slice(0, 140)) => `wrote after unsubscribing: "${words}"`;
    const tell = (kind, reason) => (tooMany && this.#alreadyTold(lead, kind) ? null : this.#needsYou(lead, kind, reason));
    if (this.#urgency(text) === "sure") await tell("emergency", about(this.#urgentWords(text)));
    // By text the visit may belong to the form this phone filled in, or to an earlier request.
    else if ((this.#holdsVisit(lead) || visitElsewhere(this.ctx(lead, []))) && !isThanks(normalize(text)) && !this.#isStop(lead, text)) await tell("reschedule", `has a visit booked and ${about()}`);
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

  async #reply(ctx, userText, ownWords, isForm) {
    ctx.ownWords = ownWords; // all of a long message, for the assistant's own check for emergencies
    if (this.#isStop(ctx.lead, ownWords)) return this.#unsubscribe(ctx, ownWords);
    const held = visitElsewhere(ctx);
    if (held && this.#urgency(ownWords) !== "sure") {
      if (!isForm) return this.#passOn(ctx, held, ownWords);
      // A form gets the answer every form gets, or it would show who has a visit. A form never books.
      this.#tellOfVisit(ctx, held, ownWords);
    }
    return this.agent.respond(ctx, userText);
  }

  // Stops are honoured here, before any assistant sees the message.
  // What is typed on the web is answered on the web; only a form's first answer is also texted.
  async #turn(lead, userText, { ownWords = userText, isForm = false, byText = false } = {}) {
    const events = [];
    const ctx = this.ctx(lead, events);
    const reply = await this.#reply(ctx, userText, ownWords, isForm);
    lead.transcript.push({ role: "agent", text: reply, at: new Date().toISOString() });
    this.store.save();
    if (byText || isForm) await this.#deliver(lead, reply);
    for (const e of events) await this.#emit(e);
    return reply;
  }

  #newLead(fields) {
    const lead = this.store.createLead({ ...fields, demo: this.business.demo === true });
    return this.store.updateLead(lead.id, { phoneE164: normalizePhone(lead.phone) });
  }

  // New lead from a web form, ad form or webhook. Replies immediately.
  async intake(fields) {
    if (!fields.phone && !fields.email) throw new ValidationError("phone or email is required");
    this.#checkIntake(normalizePhone(fields.phone));
    const started = Date.now();
    const lead = this.#newLead(fields);
    await this.#emit({ type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: lead.service } });
    const reply = await this.#turn(lead, formSubmissionText(lead), { ownWords: lead.message, isForm: true });
    const patch = { firstResponseMs: Date.now() - started };
    if (lead.status === "new") patch.status = "contacted";
    this.store.updateLead(lead.id, patch);

    // SMS is live but we may not text this person: a human has to reach out instead.
    if (this.smsEnabled && !lead.texted && !this.canText(lead) && !["booked", "needs_human", "opted_out"].includes(lead.status)) {
      await this.#needsYou(lead, "undelivered", this.#whyNoText(lead));
    }
    return { lead: this.store.getLead(lead.id), reply };
  }

  // A message typed on the web. A conversation held by text can't be continued, or read, from here.
  async message(leadId, text) {
    const lead = this.store.getLead(leadId);
    if (!lead || lead.phoneProven || !countsHere(this.business, lead)) throw new NotFoundError("lead not found");
    return this.#receive(lead, text, false);
  }

  async #receive(lead, text, byText) {
    const full = ends(text);
    const clean = full.slice(0, this.limits.textChars).toWellFormed();
    if (!clean) throw new ValidationError("text is required");
    const before = messageCount(lead);
    const tooMany = before >= this.limits.messagesPerLead;
    const late = lead.status === "opted_out" || (tooMany && !this.#isStop(lead, full));
    lead.transcript.push({ role: "lead", text: clean, at: new Date().toISOString(), ...(late && { late }) });
    lead.messageCount = before + 1;
    // Nobody answers these any more, so only the newest are kept. A hand-off quotes the message that raised it.
    const old = late && lead.transcript.filter((t) => t.late).at(-LATE_KEPT - 1);
    if (old) lead.transcript.splice(lead.transcript.indexOf(old), 1);
    this.store.save();
    if (lead.status === "opted_out") {
      await this.#afterStop(lead, full, tooMany);
      return { lead, reply: null };
    }
    if (late) {
      // A new emergency still gets through, once.
      if (this.#urgency(full) === "sure" && !openHandoffs(lead, "emergency").length) {
        await this.#needsYou(lead, "emergency", `possible emergency: "${this.#urgentWords(full)}"`);
        const reply = `That sounds urgent. ${urgentAdvice(normalize(full), this.business)}`;
        lead.transcript.push({ role: "agent", text: reply, at: new Date().toISOString() });
        this.store.save();
        if (byText) await this.#deliver(lead, reply);
        return { lead, reply };
      }
      // Told once, even if something else already needs the owner: from here on the assistant is silent.
      if (!this.#alreadyTold(lead, "long")) await this.#needsYou(lead, "long", "long conversation; please take over");
      return { lead, reply: null };
    }
    const reply = await this.#turn(lead, clean, { ownWords: full, byText });
    return { lead: this.store.getLead(lead.id), reply };
  }

  #stopAll(phoneE164) {
    for (const l of this.#leads().filter((x) => x.phoneE164 === phoneE164 && x.status !== "opted_out")) {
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
  // but nothing typed on the web since.
  #startTextLead(from, body, form) {
    const known = form && form.status !== "opted_out" ? form : null;
    const texted = known?.texted;
    const lead = this.#newLead({
      name: known?.name, service: known?.service, email: known?.email, address: texted?.address,
      phone: from, message: texted ? texted.message : body, source: "sms", smsConsent: true,
    });
    return this.store.updateLead(lead.id, {
      phoneProven: true,
      ...(known && { continues: known.id }),
      ...(texted && {
        offeredSlots: [...texted.slots],
        transcript: [{ role: "agent", text: texted.text, at: texted.at }],
        apiMessages: structuredClone(known.apiMessages.slice(0, texted.history)),
      }),
    });
  }

  // An incoming text to the business's Twilio number. Someone who texts us first has opted in.
  async inboundSms({ from, body }) {
    const phoneE164 = normalizePhone(from);
    if (!phoneE164) throw new ValidationError("invalid From number");
    const text = ends(body);
    const form = this.#formFor(phoneE164);
    let lead = this.#conversationFor(phoneE164, form);
    const started = Date.now();
    const isNew = !lead;
    if (isNew) {
      // The cap is for strangers on a busy day. It never drops the answer to our own text, a stop or an emergency.
      const mustRead = form || this.#isStop({ id: null, phoneE164 }, text) || this.#urgency(text) === "sure";
      if (!mustRead) this.#checkIntake(phoneE164, { byText: true });
      lead = this.#startTextLead(from, body, form);
      if (!lead.continues) await this.#emit({ type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: "" } });
    }
    // Read before the reply, which may close the prompt or book the visit that "cancel" was about.
    const stop = this.#isStop(lead, text);
    const result = await this.#receive(lead, body, true);
    // A text proves whose number it is, so STOP covers every request made with it.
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
    return this.store.listBookings().filter((b) => countsHere(this.business, b)).map((b) => ({ ...b, leadId: leadName(b.leadId) }));
  }

  // The owner dealt with these hand-offs, or takes that back (undo). Only the ones named, so something
  // that came in after his page was loaded stays open. Doing it twice changes nothing.
  // leadId: as in the lists. seen: when the newest customer message on his screen was written.
  handled({ leadId, handoffs: names, seen, undo = false }) {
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

  // "Needs a person" ends with the last open hand-off; what else is true shows again.
  #statusNow(lead) {
    const open = openHandoffs(lead);
    if (open.length) return ["contacted", "not_a_fit"].includes(lead.status) ? { status: "needs_human", statusReason: open.at(-1).reason } : {};
    if (lead.status !== "needs_human") return {}; // unsubscribed, booked or closed already
    if (this.#visits().some((b) => b.leadId === lead.id)) return { status: "booked", statusReason: null };
    const cameBack = lead.closed && messageCount(lead) > lead.closed.messages;
    if (lead.closed && !cameBack) return { status: "not_a_fit", statusReason: lead.closed.reason };
    return { status: "contacted", statusReason: null };
  }

  // What the owner's page needs to know about the business.
  about() {
    const { name, timezone, demo, ownerPhone } = this.business;
    return { name, timezone, demo: demo === true, textAlerts: Boolean(this.smsEnabled && normalizePhone(ownerPhone)) };
  }

  // The leads as the dashboard and the owner's page show them. Only what is listed here: a lead also
  // holds the assistant's own notes.
  leadList() {
    const leads = this.#leads();
    const visits = new Set(this.#visits().map((b) => b.leadId));
    const byText = new Set(leads.map((l) => l.continues).filter(Boolean));
    return leads.map((l) => ({
      id: leadName(l.id),
      ...Object.fromEntries(SHOWN.map((key) => [key, l[key]])),
      transcript: l.transcript.map(({ role, text, at }) => ({ role, text, at })),
      needs: openHandoffs(l).map((h) => ({ name: handoffName(h), kind: h.kind, reason: h.reason, at: h.at, again: h.again })),
      statusWords: statusWords(l, visits.has(l.id)),
      waitingFor: openHandoffs(l).map((h) => h.reason),
      continuedByText: byText.has(l.id),
    }));
  }

  stats() {
    const leads = this.#leads();
    const times = leads.map((l) => l.firstResponseMs).filter((n) => typeof n === "number");
    // Counted from the visits, not the status: a booked customer who asks a question still has a visit.
    // A form and the texts that continue it are one customer.
    const customer = (l) => (l.continues && this.store.getLead(l.continues) ? l.continues : l.id);
    const total = new Set(leads.map(customer)).size;
    const withVisit = new Set(this.#visits().map((b) => b.leadId));
    const booked = new Set(leads.filter((l) => withVisit.has(l.id)).map(customer)).size;
    return {
      leads: total,
      booked,
      needsHuman: new Set(leads.filter(needsYou).map(customer)).size,
      bookingRate: total ? booked / total : 0,
      avgFirstResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  }
}

// A long message without its middle. The checks for stops and emergencies compare words far apart, so
// their cost grows much faster than the text; a stop stands at one end, as a sentence of its own.
function ends(text) {
  const all = String(text || "").trim();
  return all.length <= 2 * READ_CHARS ? all : `${all.slice(0, READ_CHARS)}\n${all.slice(-READ_CHARS)}`;
}

export class ValidationError extends Error { status = 400; }
export class NotFoundError extends Error { status = 404; }
export class ConflictError extends Error { status = 409; }
export class TooManyRequestsError extends Error { status = 429; }
