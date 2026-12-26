// Actions the assistant can take on a lead. Shared by the Claude agent (as tools)
// and the scripted agent, so both follow exactly the same booking rules.
import crypto from "node:crypto";
import { availableSlots, formatSlot, localParts } from "./scheduling.js";

export const HANDOFF_KINDS = ["emergency", "person", "upset", "question", "reschedule", "no_times", "long", "undelivered", "ai_declined", "other"];
const MAX_HANDOFFS = 10;
// Each different one is its own line for the owner: these quote what the customer wrote, and
// "running late" must not hide the "actually cancel it" that came after.
const KEPT_APART = ["question", "other", "person", "upset", "reschedule", "emergency"];
export const STILL_WAITING = "still waiting"; // a nudge about an open hand-off adds nothing new to the list

// A lead's hand-offs that nobody has dealt with yet.
export const openHandoffs = (lead, kind) =>
  (lead.handoffs || []).filter((h) => !h.handledAt && (!kind || h.kind === kind));

// The name a page uses for one hand-off, so that "Handled" clears what was on the screen and nothing
// else. Made from what the hand-off holds, so ones saved earlier have it too. It changes when the
// customer raises the same thing again: a page that hasn't shown that can't clear it.
export const handoffName = ({ at, again, kind, reason }) =>
  crypto.createHash("sha256").update(JSON.stringify([at, again || null, kind, reason])).digest("hex").slice(0, 16);

// The name the lists use for a request. The id itself lets its holder into the customer's own chat, and
// would keep doing so after an owner's link was replaced.
export const leadName = (id) => crypto.createHash("sha256").update(`request ${id}`).digest("hex").slice(0, 32);

// How many messages the customer has sent since the form.
export const messageCount = (lead) => lead.messageCount ?? lead.transcript.filter((t) => t.role === "lead").length;

// The customer wrote again about something already on the list.
export const raisedAgain = (handoffs, handoff, at, patch = {}) => handoffs.map((h) => (h === handoff ? { ...h, again: at.toISOString(), ...patch } : h));

// A visit that hasn't been called off.
export const isActiveBooking = (b) => !b.cancelledAt && b.status !== "cancelled";

// Leads and visits made while a business was a demo were people trying it out. They stop counting once it is live.
export const countsHere = (business, record) => business.demo === true || !record.demo;

// Does someone at the business still have to do something for this lead? Asked of the hand-offs, not
// the status: a customer who books after "please call me" is still waiting for that call.
// Leads saved before hand-offs were kept have only the status to go by.
export const needsYou = (lead) => (lead.handoffs ? openHandoffs(lead).length > 0 : lead.status === "needs_human");

// All that is left of a deleted customer whose phone said STOP (see backup.js). Not a request, until that phone writes again.
export const isOnlyBlock = (lead) => lead.onlyBlock === true && !lead.transcript.length;

// The words the dashboard shows for a lead. More than one can be true.
// isUntold: a visit of theirs was cancelled and nobody told them.
export function statusWords(lead, hasVisit, isUntold = false) {
  const words = [
    hasVisit && "Booked",
    needsYou(lead) && "Needs you",
    isUntold && "Cancelled, not told yet",
    lead.status === "opted_out" && "Unsubscribed",
    lead.status === "not_a_fit" && "Closed",
  ].filter(Boolean);
  return words.length ? words : [lead.status === "new" ? "New" : "Replied"];
}

// The visit this customer still has coming up, found by lead, by phone number, or both. A visit counts
// until the end of its day, so "where are you?" an hour in is still about that visit.
export function upcomingBookingFor({ store, business, now }, { leadId = null, phoneE164 = null }) {
  const theirs = new Set(phoneE164 ? store.listLeads().filter((l) => l.phoneE164 === phoneE164).map((l) => l.id) : []);
  if (leadId) theirs.add(leadId);
  const today = localParts(now(), business.timezone || "UTC").date;
  return store.listBookings().find((b) => theirs.has(b.leadId) && isActiveBooking(b) && countsHere(business, b) && b.slot.slice(0, 10) >= today) || null;
}

// On a live business: a visit held under the same phone number by another of this customer's requests.
// Demos are left out, because one person tries a demo many times.
export function visitElsewhere(ctx) {
  const { business, lead } = ctx;
  if (business.demo === true || !lead.phoneE164 || upcomingBookingFor(ctx, { leadId: lead.id })) return null;
  return upcomingBookingFor(ctx, { phoneE164: lead.phoneE164 });
}

// The days the owner blocked, as stretches: [{from: "2026-11-13", to: "2026-11-16"}]. Past ones are left out.
export function comingDaysOff({ store, business, now }) {
  const today = localParts(now(), business.timezone || "UTC").date;
  return (store.settings().daysOff || []).filter((d) => d.to >= today);
}
export function dayOffCheck(ctx) {
  const stretches = comingDaysOff(ctx);
  return (day) => stretches.some((d) => d.from <= day && day <= d.to);
}

// The times a customer can still book: the one place that offers them, so a blocked day is left out here.
// A demo is booked over and over by people trying it, so there a booking holds its time for a day at
// most, and only the newest ones count, never more than half the calendar. It can't run dry.
export function openSlots(ctx, limit = 200) {
  const { store, business, now } = ctx;
  const isOff = dayOffCheck(ctx);
  if (business.demo !== true) return availableSlots(business, store.bookedSlots(), now(), limit, isOff);
  const all = availableSlots(business, new Set(), now(), 200, isOff);
  const dayAgo = now().getTime() - 24 * 60 * 60 * 1000;
  const held = store.listBookings()
    .filter((b) => isActiveBooking(b) && Date.parse(b.createdAt) > dayAgo)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, Math.floor(all.length / 2));
  const taken = new Set(held.map((b) => b.slot));
  return all.filter((s) => !taken.has(s)).slice(0, limit);
}

// Every hand-off to the owner goes through here: it is kept on the lead, and the owner is told.
// Saying the same again tells him again without listing it twice. Anything new the customer
// wrote gets its own line, so a second request is never lost.
// note: something the owner should know ("text, don't call") that doesn't put the conversation on hold.
export function flagNeedsYou(ctx, kind, reason, { note = false } = {}) {
  const { store, lead, events } = ctx;
  if (!HANDOFF_KINDS.includes(kind)) throw new Error(`unknown hand-off kind "${kind}"`);
  let handoffs = [...(lead.handoffs || [])];
  const repeat = openHandoffs(lead, kind).find((h) => ((!KEPT_APART.includes(kind) || reason.startsWith(STILL_WAITING)) && !note && !h.note) || h.reason === reason);
  if (repeat) handoffs = raisedAgain(handoffs, repeat, ctx.now(), { alerted: undefined }); // his phone should ring again
  else handoffs.push({ at: ctx.now().toISOString(), kind, reason, ...(note && { note }) });
  while (handoffs.length > MAX_HANDOFFS) {
    // Make room with something handled, then a note, then an old question or message, and changes
    // to a visit after those.
    // The follow-ups ("added") go before the requests they were added to, and what opened each hand-off stays.
    const opened = (h) => !h.handledAt && !h.note && !["question", "other"].includes(h.kind) && h === handoffs.find((x) => x.kind === h.kind && !x.handledAt && !x.note);
    const first = [(h) => h.handledAt, (h) => h.note, (h) => h.reason.startsWith("added") && !opened(h), (h) => ["question", "other"].includes(h.kind), (h) => !["emergency", "reschedule"].includes(h.kind) && !opened(h), (h) => h.kind !== "emergency" && !opened(h), (h) => !opened(h)]
      .map((test) => handoffs.findIndex(test)).find((i) => i >= 0);
    handoffs.splice(first, 1);
  }
  // Someone who unsubscribed stays unsubscribed, even when the owner has to hear about it.
  const patch = lead.status === "opted_out" ? {} : { status: "needs_human", statusReason: reason };
  if (lead.status === "not_a_fit" && !lead.closed) patch.closed = closedNow(lead, lead.statusReason); // closed by an older version
  store.updateLead(lead.id, { ...patch, handoffs });
  events.push({ type: "lead.needs_human", kind, lead: { id: lead.id, name: lead.name, phone: lead.phone }, reason });
}

// Kept, because a closed request goes back to closed once the owner has dealt with a hand-off,
// unless the customer has written since.
const closedNow = (lead, reason) => ({ messages: messageCount(lead), reason });

// Runs one action against the store. Returns a string on success,
// or {error: true, text} when the action isn't allowed.
// ctx.visits: for somebody on the web, {spent(), add()}. spent() says why no further visit is booked now (see leads.js).
export function runTool(name, input, ctx) {
  const { store, business, lead, now, events } = ctx;
  const text = (v, max) => String(v ?? "").slice(0, max).toWellFormed();
  // STOP may have come in while an answer was still being written. Only the owner may still hear of it.
  if (lead.status === "opted_out" && name !== "get_available_slots" && input?.status !== "needs_human") {
    return { error: true, text: "This customer asked for no more messages. Do nothing more." };
  }
  if (name === "get_available_slots") {
    const slots = openSlots(ctx, 6);
    return slots.length ? slots.map((s) => `${s} (${formatSlot(s)})`).join("\n") : "No open slots in the next week.";
  }
  if (name === "book_appointment") {
    const existing = upcomingBookingFor(ctx, { leadId: lead.id });
    if (existing) {
      return { error: true, text: `This customer is already booked for ${formatSlot(existing.slot)}. Do not book again; tell them to call ${business.phone} to change it.` };
    }
    // One visit per customer, not per form. The answer names no visit: anyone can type someone else's number.
    if (visitElsewhere(ctx)) {
      return { error: true, text: `This customer can't book here. Tell them their message has been passed on, and to call ${business.phone}.` };
    }
    const open = openSlots(ctx);
    if (!open.includes(input.slot)) {
      return { error: true, text: `Slot "${input.slot}" is not open. If it was offered before, tell the customer that time is gone. Call get_available_slots and offer times from that list.` };
    }
    // A customer from before the business was set back to a demo. A visit booked now would be a trial, and nobody would come.
    if (business.demo === true && lead.demo === false) {
      flagNeedsYou(ctx, "other", `wants to come in on ${formatSlot(input.slot)}. Not booked, because the assistant is paused: call them`);
      return { error: true, passedOn: true, paused: true, text: `Visits can't be booked here right now. Tell them it has been passed on, and to call ${business.phone}.` };
    }
    const why = ctx.visits?.spent();
    if (why) {
      flagNeedsYou(ctx, "other", `wants to come in on ${formatSlot(input.slot)}. Not booked, because ${why}: call to confirm`);
      return { error: true, passedOn: true, text: "This time could not be booked here. Tell them it has been passed on, and that someone will call to confirm it." };
    }
    ctx.visits?.add();
    const booking = store.addBooking({ leadId: lead.id, slot: input.slot, service: text(input.service, 100), notes: text(input.notes, 5000), at: now(), demo: business.demo === true });
    store.updateLead(lead.id, { status: "booked" });
    events.push({ type: "booking.created", booking, lead: { id: lead.id, name: lead.name, phone: lead.phone } });
    return `Booked ${formatSlot(input.slot)} for ${input.service}. Booking id ${booking.id}.`;
  }
  if (name === "update_lead_status") {
    const reason = text(input.reason, 300);
    if (input.status === "needs_human") {
      flagNeedsYou(ctx, "other", reason);
      return "Status set to needs_human.";
    }
    if (!["contacted", "qualified", "not_a_fit", "opted_out"].includes(input.status)) return { error: true, text: `Unknown status ${text(input.status, 40)}` };
    store.updateLead(lead.id, { status: input.status, statusReason: reason, ...(input.status === "not_a_fit" && { closed: closedNow(lead, reason) }) });
    events.push({ type: `lead.${input.status}`, lead: { id: lead.id, name: lead.name, phone: lead.phone }, reason });
    return `Status set to ${input.status}.`;
  }
  return { error: true, text: `Unknown tool ${name}` };
}

