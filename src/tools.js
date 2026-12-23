// Actions the assistant can take on a lead. Shared by the Claude agent (as tools)
// and the scripted agent, so both follow exactly the same booking rules.
import { availableSlots, formatSlot } from "./scheduling.js";

export const HANDOFF_KINDS = ["emergency", "person", "upset", "question", "reschedule", "no_times", "long", "undelivered", "ai_declined", "other"];
const MAX_HANDOFFS = 10;

// A lead's hand-offs that nobody has dealt with yet.
export const openHandoffs = (lead, kind) =>
  (lead.handoffs || []).filter((h) => !h.handledAt && (!kind || h.kind === kind));

// A visit that hasn't been called off.
export const isActiveBooking = (b) => !b.cancelledAt && b.status !== "cancelled";

// Every hand-off to the owner goes through here: it is kept on the lead, and the owner is told.
// Repeating an open one tells him again without listing it twice. Questions are the exception:
// each different question gets its own line, so a second one is never lost.
// note: something the owner should know ("text, don't call") that doesn't put the conversation on hold.
export function flagNeedsYou(ctx, kind, reason, { note = false } = {}) {
  const { store, lead, events } = ctx;
  if (!HANDOFF_KINDS.includes(kind)) throw new Error(`unknown hand-off kind "${kind}"`);
  const handoffs = [...(lead.handoffs || [])];
  const repeat = openHandoffs(lead, kind).some((h) => (kind !== "question" && !note && !h.note) || h.reason === reason);
  if (!repeat) handoffs.push({ at: ctx.now().toISOString(), kind, reason, ...(note && { note }) });
  while (handoffs.length > MAX_HANDOFFS) {
    // Make room with something handled, then with an old question; an open emergency stays.
    const handled = handoffs.findIndex((h) => h.handledAt);
    const question = handoffs.findIndex((h) => h.kind === "question");
    handoffs.splice(handled >= 0 ? handled : Math.max(question, 0), 1);
  }
  // Someone who unsubscribed stays unsubscribed, even when the owner has to hear about it.
  const patch = lead.status === "opted_out" ? {} : { status: "needs_human", statusReason: reason };
  store.updateLead(lead.id, { ...patch, handoffs });
  events.push({ type: "lead.needs_human", kind, lead: { id: lead.id, name: lead.name, phone: lead.phone }, reason });
}

// Runs one action against the store. Returns a string on success,
// or {error: true, text} when the action isn't allowed.
export function runTool(name, input, ctx) {
  const { store, business, lead, now, events } = ctx;
  if (name === "get_available_slots") {
    const slots = availableSlots(business, store.bookedSlots(), now(), 6);
    return slots.length ? slots.map((s) => `${s} (${formatSlot(s)})`).join("\n") : "No open slots in the next week.";
  }
  if (name === "book_appointment") {
    const existing = store.listBookings().find((b) => b.leadId === lead.id && isActiveBooking(b));
    if (existing) {
      return { error: true, text: `This customer is already booked for ${formatSlot(existing.slot)}. Do not book again; tell them to call ${business.phone} to change it.` };
    }
    const open = availableSlots(business, store.bookedSlots(), now(), 100);
    if (!open.includes(input.slot)) {
      return { error: true, text: `Slot "${input.slot}" is not open. Call get_available_slots and pick one from that list.` };
    }
    const booking = store.addBooking({ leadId: lead.id, slot: input.slot, service: input.service, notes: input.notes });
    store.updateLead(lead.id, { status: "booked" });
    events.push({ type: "booking.created", booking, lead: { id: lead.id, name: lead.name, phone: lead.phone } });
    return `Booked ${formatSlot(input.slot)} for ${input.service}. Booking id ${booking.id}.`;
  }
  if (name === "update_lead_status") {
    if (input.status === "needs_human") {
      flagNeedsYou(ctx, "other", input.reason);
      return "Status set to needs_human.";
    }
    store.updateLead(lead.id, { status: input.status, statusReason: input.reason });
    events.push({ type: `lead.${input.status}`, lead: { id: lead.id, name: lead.name, phone: lead.phone }, reason: input.reason });
    return `Status set to ${input.status}.`;
  }
  return { error: true, text: `Unknown tool ${name}` };
}

