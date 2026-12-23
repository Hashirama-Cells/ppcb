// Ties one business's store view, the agent, SMS and notifications together.
import { formSubmissionText } from "./agent.js";
import { describeError } from "./log.js";
import { flagNeedsYou, isActiveBooking, needsYou, openHandoffs, runTool, statusWords, upcomingBookingFor, visitElsewhere } from "./tools.js";
import { isClearStop, isThanks, normalize, urgency } from "./reading.js";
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
// One person tries a demo many times, and a demo never texts anyone.
const DEMO_LIMITS = { leadsPerDay: 500 };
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

  #recentLeads() {
    const since = Date.now() - DAY_MS;
    return this.store.listLeads().filter((l) => Date.parse(l.createdAt) >= since);
  }

  #checkIntake(phoneE164) {
    const recent = this.#recentLeads();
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
    return null;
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
    const result = await this.sms({ to: lead.phoneE164, from: this.business.smsNumber, body: reply })
      .catch((err) => ({ sent: false, reason: describeError(err) }));
    if (!result.sent) console.error(`reply to lead ${lead.id} not texted: ${result.reason}`);
  }

  #holdsVisit(lead) {
    return Boolean(upcomingBookingFor(this.ctx(lead, []), { leadId: lead.id }));
  }

  #isStop(lead, text) {
    // "Cancel" is about the visit, or a no to "Reply YES to confirm", when there is one.
    const cancelIsStop = !this.#holdsVisit(lead) && !lead.pendingSlot;
    return isClearStop(text, { cancelIsStop, agentName: this.business.agentName });
  }

  // Someone asked us to stop. The owner still hears about water coming in.
  #unsubscribe(ctx, text) {
    ctx.store.updateLead(ctx.lead.id, { pendingSlot: null });
    runTool("update_lead_status", { status: "opted_out", reason: "asked to stop" }, ctx);
    const done = "You're unsubscribed and won't get more messages from us.";
    if (urgency(normalize(text)) !== "sure") return done;
    flagNeedsYou(ctx, "emergency", `possible emergency, and asked for no more messages: "${text.slice(0, 100)}"`);
    return `${done} ${this.business.emergencyNote}`;
  }

  // They unsubscribed earlier and wrote again: nothing is sent, but nothing important is lost.
  // Past the message cap the owner is told once of each kind, so nobody can flood him.
  async #afterStop(lead, text, tooMany) {
    const about = `wrote after unsubscribing: "${text.slice(0, 140)}"`;
    const tell = (kind, reason) => (tooMany && openHandoffs(lead, kind).length ? null : this.#needsYou(lead, kind, reason));
    if (urgency(normalize(text)) === "sure") await tell("emergency", about);
    else if (this.#holdsVisit(lead) && !isThanks(normalize(text)) && !this.#isStop(lead, text)) await tell("reschedule", `has a visit booked and ${about}`);
  }

  // They already hold a visit from an earlier request, so this one goes to the owner instead of booking
  // a second. The customer isn't told why: anyone can type someone else's number into the form.
  #passOn(ctx, held, text) {
    const { lead, business } = ctx;
    ctx.store.updateLead(lead.id, { pendingSlot: null });
    flagNeedsYou(ctx, "other", `new message from someone who already has a visit on ${formatSlot(held.slot)}: "${(text || "(no message)").slice(0, 140)}"`);
    const note = urgency(normalize(text)) === "maybe" ? `${business.emergencyNote} ` : "";
    return `${note}Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. If it's urgent, call ${business.phone}.`;
  }

  async #reply(ctx, userText, ownWords) {
    if (this.#isStop(ctx.lead, ownWords)) return this.#unsubscribe(ctx, ownWords);
    const held = visitElsewhere(ctx);
    if (held && urgency(normalize(ownWords)) !== "sure") return this.#passOn(ctx, held, ownWords);
    return this.agent.respond(ctx, userText);
  }

  // Stops are honoured here, before any assistant sees the message.
  async #turn(lead, userText, ownWords = userText) {
    const events = [];
    const ctx = this.ctx(lead, events);
    const reply = await this.#reply(ctx, userText, ownWords);
    lead.transcript.push({ role: "agent", text: reply, at: new Date().toISOString() });
    this.store.save();
    await this.#deliver(lead, reply);
    for (const e of events) await this.#emit(e);
    return reply;
  }

  #newLead(fields) {
    const lead = this.store.createLead(fields);
    return this.store.updateLead(lead.id, { phoneE164: normalizePhone(lead.phone) });
  }

  // New lead from a web form, ad form or webhook. Replies immediately.
  async intake(fields) {
    if (!fields.phone && !fields.email) throw new ValidationError("phone or email is required");
    this.#checkIntake(normalizePhone(fields.phone));
    const started = Date.now();
    const lead = this.#newLead(fields);
    await this.#emit({ type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: lead.service } });
    const reply = await this.#turn(lead, formSubmissionText(lead), lead.message);
    const patch = { firstResponseMs: Date.now() - started };
    if (lead.status === "new") patch.status = "contacted";
    this.store.updateLead(lead.id, patch);

    // SMS is live but we may not text this person: a human has to reach out instead.
    if (this.smsEnabled && !this.canText(lead) && !["booked", "needs_human", "opted_out"].includes(lead.status)) {
      await this.#needsYou(lead, "undelivered", this.#whyNoText(lead));
    }
    return { lead: this.store.getLead(lead.id), reply };
  }

  // A reply from the lead (from the demo chat widget, or an SMS via inboundSms).
  async message(leadId, text) {
    const lead = this.store.getLead(leadId);
    if (!lead) throw new NotFoundError("lead not found");
    const full = String(text || "").trim();
    const clean = full.slice(0, this.limits.textChars);
    if (!clean) throw new ValidationError("text is required");
    const tooMany = lead.transcript.filter((t) => t.role === "lead").length >= this.limits.messagesPerLead;
    lead.transcript.push({ role: "lead", text: clean, at: new Date().toISOString() });
    this.store.save();
    if (lead.status === "opted_out") {
      await this.#afterStop(lead, full, tooMany);
      return { lead, reply: null };
    }
    if (tooMany && !this.#isStop(lead, full)) {
      // A new emergency still gets through, once.
      if (urgency(normalize(full)) === "sure" && !openHandoffs(lead, "emergency").length) {
        await this.#needsYou(lead, "emergency", `possible emergency: "${clean.slice(0, 100)}"`);
        const reply = `That sounds urgent. ${this.business.emergencyNote}`;
        lead.transcript.push({ role: "agent", text: reply, at: new Date().toISOString() });
        this.store.save();
        await this.#deliver(lead, reply);
        return { lead, reply };
      }
      // Told once, even if something else already needs the owner: from here on the assistant is silent.
      if (!openHandoffs(lead, "long").length) await this.#needsYou(lead, "long", "long conversation; please take over");
      return { lead, reply: null };
    }
    const reply = await this.#turn(lead, clean, full);
    return { lead: this.store.getLead(lead.id), reply };
  }

  #stopAll(phoneE164) {
    for (const l of this.store.listLeads().filter((x) => x.phoneE164 === phoneE164 && x.status !== "opted_out")) {
      this.store.updateLead(l.id, { status: "opted_out", statusReason: "asked to stop", pendingSlot: null });
    }
  }

  // An incoming text to the business's Twilio number. Someone who texts us first has opted in.
  async inboundSms({ from, body }) {
    const phoneE164 = normalizePhone(from);
    if (!phoneE164) throw new ValidationError("invalid From number");
    // Their booked visit first: a later form, by them or by someone who typed their number, must not take over the thread.
    const held = this.business.demo === true ? null : upcomingBookingFor(this.ctx(null, []), { phoneE164 });
    const newest = this.store.findLeadByPhone(phoneE164);
    let lead = held ? this.store.getLead(held.leadId) : newest;
    // They stopped that conversation and signed up again since: answer the new one.
    if (lead?.status === "opted_out" && newest.status !== "opted_out") lead = newest;
    if (lead) {
      if (!lead.smsConsent) this.store.updateLead(lead.id, { smsConsent: true });
      const result = await this.message(lead.id, body);
      // A text proves whose number it is, so STOP covers every request made with it.
      if (this.#isStop(lead, String(body || ""))) this.#stopAll(phoneE164);
      return result;
    }
    this.#checkIntake(phoneE164);
    const started = Date.now();
    lead = this.#newLead({ phone: from, message: body, source: "sms", smsConsent: true });
    await this.#emit({ type: "lead.created", lead: { id: lead.id, name: lead.name, phone: lead.phone, service: "" } });
    const result = await this.message(lead.id, body);
    const patch = { firstResponseMs: Date.now() - started };
    if (result.lead.status === "new") patch.status = "contacted";
    this.store.updateLead(lead.id, patch);
    return { lead: this.store.getLead(lead.id), reply: result.reply };
  }

  // The leads as the dashboard shows them.
  leadList() {
    const visits = new Set(this.store.listBookings().filter(isActiveBooking).map((b) => b.leadId));
    return this.store.listLeads().map(({ apiMessages, ...l }) => ({
      ...l,
      statusWords: statusWords(l, visits.has(l.id)),
      waitingFor: openHandoffs(l).map((h) => h.reason),
    }));
  }

  stats() {
    const leads = this.store.listLeads();
    const times = leads.map((l) => l.firstResponseMs).filter((n) => typeof n === "number");
    // Counted from the visits, not the status: a booked customer who asks a question still has a visit.
    const withVisit = new Set(this.store.listBookings().filter(isActiveBooking).map((b) => b.leadId));
    const booked = leads.filter((l) => withVisit.has(l.id)).length;
    return {
      leads: leads.length,
      booked,
      needsHuman: leads.filter(needsYou).length,
      bookingRate: leads.length ? booked / leads.length : 0,
      avgFirstResponseMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  }
}

export class ValidationError extends Error { status = 400; }
export class NotFoundError extends Error { status = 404; }
export class TooManyRequestsError extends Error { status = 429; }
