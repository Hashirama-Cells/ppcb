// The assistant used when there's no AI key, and as the backup if the AI fails.
// It follows docs/assistant-rules.md: a wrong guess may cost an extra tap or an extra call,
// never a visit nobody asked for or a need thrown away. respond() reads top to bottom in the
// rulebook's order (R1). How a message is read is in reading.js, days and times in timing.js,
// answers in answers.js. Clear stops never get here: leads.js handles them for every assistant.
import { formatSlot } from "./scheduling.js";
import { runTool, flagNeedsYou, isActiveBooking, openHandoffs } from "./tools.js";
import { answers } from "./answers.js";
import { chooseSlot, copiedFromMenu, openSlots } from "./timing.js";
import {
  normalize, bare, tapback, isYes, isNo, isThanks, isUnclearStop, isContactPreference, isCorrection, isWrongNumber, asksWho, isClearNo,
  urgency, isComplaint, wantsPerson, readPick, mentionsPick, isQuestion, isFlexible, wantsChange, cancelsVisit, findAddress,
} from "./reading.js";

const FORM = "[Form submission]";
const FOLLOW_UP_KINDS = ["emergency", "person", "upset", "reschedule"];
const OTHER_TIMES = /\b(?:none|neither|other (?:times?|days?|options?)|another (?:time|day)|different (?:time|day)|later (?:in the week|time|date)|next week|(?:do|does|will) not work|can not do (?:any|those|that|them|[1-3])|anything else|any other)\b/;
const GREETING = /^(?:(?:hey|hi|hello|good|morning|afternoon|evening|there|you|all) ?)+$/;
const WAITING = /\b(?:waiting|nobody|no one|no answer|not (?:called|heard)|has not|hello|it is been|did not (?:call|answer))\b/;

export class ScriptedAgent {
  async respond(ctx, userText) {
    const { lead, business, store } = ctx;
    const isForm = userText.startsWith(FORM);
    const raw = isForm ? lead.message : userText;
    const visit = store.listBookings().find((b) => b.leadId === lead.id && isActiveBooking(b));
    const lastReply = lead.transcript.findLast((x) => x.role === "agent")?.text || "";

    // Only the very next message can say yes to "Reply YES to confirm".
    const pending = lead.pendingSlot || null;
    if (pending) store.updateLead(lead.id, { pendingSlot: null });
    if (lead.status === "not_a_fit") store.updateLead(lead.id, { status: "contacted" }); // they're back

    const intro = isForm || !lastReply
      ? `Hi ${firstName(lead) || "there"}, this is ${business.agentName} with ${business.name.replace(/\.$/, "")}. Thanks for reaching out${lead.service ? ` about ${lead.service.toLowerCase()}` : ""}!`
      : "";
    const leadIn = []; // sentences that come before whatever the reply turns out to be
    const say = (...parts) => [intro, ...leadIn, ...parts].filter(Boolean).join(" ").replace(/! Thanks, I've/g, "! I've");
    const pass = (kind, reason, options) => flagNeedsYou(ctx, kind, `${reason}: "${raw.slice(0, 140)}"`, options);

    const reaction = tapback(raw);
    if (reaction) return reaction.agrees && pending ? this.#book(ctx, pending, say) : say("Got it, thanks!");

    // An address is kept wherever it turns up. What else they said is then read on its own.
    const found = findAddress(raw, { asked: Boolean(visit) && !visit.address && /\baddress\b/i.test(lastReply) });
    if (found) this.#saveAddress(ctx, visit, found.address);
    if (found && !visit) leadIn.push("Thanks, got your address!");
    const said = found ? found.rest : raw;
    const t = normalize(said);
    const urgent = urgency(normalize(raw));

    if (urgent === "sure") {
      pass("emergency", "possible emergency");
      return say(`That sounds urgent${firstName(lead) ? `, ${firstName(lead)}` : ""}. ${business.emergencyNote} I've also flagged this as urgent for ${business.name}`.replace(/\.$/, "") + ".");
    }

    if (pending) {
      const answer = t.replace(/\b(?:it is )?(?:not|no) (?:an |a )?(?:emergency|rush|hurry)\b/, "");
      if (isYes(answer) && !found) return this.#book(ctx, pending, say);
      if (isNo(t)) return say("No problem. What day would suit you better?");
      if (yesWithMore(answer)) {
        if (bare(answer).split(" ").length > 1) this.#keep(ctx, visit, said);
        return this.#askToConfirm(ctx, pending, say);
      }
    }

    // What they say about being contacted.
    if (asksWho(t)) {
      return say(`This is ${business.agentName}, the automated assistant for ${business.name.replace(/\.$/, "")}.${lead.service ? ` You asked us about ${lead.service.toLowerCase()}.` : ""} You can reach the office at ${business.phone}.`);
    }
    if (isWrongNumber(t, firstName(lead))) {
      return say(`Sorry about that. If you didn't contact ${business.name.replace(/\.$/, "")}, reply STOP and we won't message you again.`);
    }
    if (isCorrection(normalize(raw))) {
      this.#keep(ctx, visit, raw);
      pass("person", "corrected their details", { note: true });
      if (!isForm) return say(`Thanks, I've passed that correction on to ${business.name}`.replace(/\.$/, "") + ".");
    } else if (isContactPreference(t)) {
      pass("person", "how to contact them", { note: true });
      if (!isForm) return say(`Thanks, I've passed that on to ${business.name}`.replace(/\.$/, "") + ".");
    } else if (isUnclearStop(t)) {
      pass("person", "may want messages to stop");
      return say(`I've passed that on to ${business.name.replace(/\.$/, "")}. If you want no more messages, reply STOP.`);
    }

    // Someone at the business already has to call them: keep passing things on.
    const pick = !found && !isForm ? readPick(t, lead.offeredSlots?.length || 0) : null;
    const waitingOn = openHandoffs(lead).find((h) => !h.note && FOLLOW_UP_KINDS.includes(h.kind));
    if (waitingOn && !isForm && !(pick?.pure && !visit)) return this.#followUp(ctx, waitingOn, t, pass, say);

    // R13 goes here: Spanish. R7 and R9 have only their plainest cases so far.
    if (isComplaint(t)) {
      pass("upset", "unhappy customer");
      return say(`I'm sorry about that. I'll have someone from ${business.name} call you. You can also reach them at ${business.phone}.`);
    }
    if (wantsPerson(t)) {
      pass("person", "asked for a call");
      const promise = `Sure! I've asked someone from ${business.name} to call you${lead.phone ? ` at ${lead.phone}` : ""}. You can also reach them at ${business.phone}.`;
      return isForm ? this.#offer(ctx, null, say, promise) : say(promise);
    }

    if (urgent === "maybe") leadIn.unshift(business.emergencyNote);
    if (visit) return this.#afterBooking(ctx, { visit, found, said, t, pass, say });

    // A choice of time. Only a pure pick books; a choice with anything else in it is asked back.
    const open = openSlots(ctx);
    const copied = !found && !isForm && copiedFromMenu(t, lead.offeredSlots || []);
    if (copied) return this.#book(ctx, copied, say);
    if (pick) {
      const slot = lead.offeredSlots[pick.index];
      if (pick.pure) {
        const booked = this.#book(ctx, slot, say);
        if (!pick.rest) return booked;
        pass("question", "asked while booking");
        return `${booked} I've passed your question on to ${business.name.replace(/\.$/, "")}.`;
      }
      if (open.includes(slot)) {
        this.#keep(ctx, visit, said);
        return this.#askToConfirm(ctx, slot, say);
      }
      return this.#offer(ctx, open.slice(0, 3), say, "Sorry, that time just got taken.");
    }
    const info = answers(t, business);
    const choice = found ? null : chooseSlot(t, { offered: lead.offeredSlots, business, open, now: ctx.now() });
    const soonest = !isForm && isFlexible(t) && (lead.offeredSlots || []).find((s) => open.includes(s));
    if (soonest) return this.#askToConfirm(ctx, soonest, say);
    if (choice?.ask && !isForm) {
      this.#keep(ctx, visit, said, bare(t).split(" ").length > 6);
      return this.#askToConfirm(ctx, choice.ask, say, info);
    }
    // The form turn never books or asks: it shows the time they named first.
    if (choice?.ask) return this.#offer(ctx, [choice.ask, ...open.filter((s) => s > choice.ask)].slice(0, 3), say, ...info);
    if (choice) return this.#offer(ctx, choice.offer, say, ...info, isForm && open.length ? "" : choice.note);
    if (OTHER_TIMES.test(t) && !isForm) return this.#laterTimes(ctx, open, say, info);

    if (cancelsVisit(t) && !isForm) {
      pass("reschedule", "wants to cancel or change a visit we don't have on file here");
      return say(`I've let the team at ${business.name} know, and someone will call you to sort it out. You can also call ${business.phone}.`);
    }
    if (isClearNo(t) && !isForm) {
      runTool("update_lead_status", { status: "not_a_fit", reason: `said: "${raw.slice(0, 100)}"` }, ctx);
      return say(`No problem, thanks for letting us know! If anything changes, call ${business.phone} or just write back here.`);
    }

    if (info.length) return this.#offer(ctx, null, say, ...info);
    if (isQuestion(t)) {
      pass("question", "customer asked");
      return this.#offer(ctx, null, say, `Good question. I'll have someone from ${business.name} get back to you on that.`);
    }
    if (isForm || !bare(t)) return this.#offer(ctx, null, say); // the form is already saved with the lead
    if (isNo(t)) return say("No problem. What day would suit you better?");
    if ((isYes(t) || isThanks(t)) && lead.offeredSlots?.length) return say(`Great! Which time works best? ${replyWith(lead.offeredSlots.length)}.`);
    if (GREETING.test(bare(t))) return this.#offer(ctx, null, say, "Happy to help!");
    this.#keep(ctx, visit, said);
    return this.#offer(ctx, null, say, intro ? "" : "Thanks, I've added that to your request.");
  }

  // R8: the owner is told again, and the customer isn't sent back to the menu.
  #followUp(ctx, handoff, t, pass, say) {
    if (isYes(t) || isThanks(t)) return say("You're welcome.");
    if (isQuestion(t) && !WAITING.test(t)) pass("question", "customer asked");
    else pass(handoff.kind, WAITING.test(t) ? "still waiting" : "added");
    return say(`Thanks, I've passed that on too. If it's urgent, call ${ctx.business.phone}.`);
  }

  // R11: they hold a visit. It stays booked whatever they say; the owner sorts out changes.
  #afterBooking(ctx, { visit, found, said, t, pass, say }) {
    const { lead, business } = ctx;
    const when = formatSlot(visit.slot);
    const thanks = found ? "Got your address, thanks!" : "";
    if (found && bare(t).split(" ").length < 3 && !wantsChange(t)) return say(`Got it, thanks! See you ${when}.`);
    // Ask for the address twice, then let it be: the owner calls anyway.
    const askAddress = !visit.address && !found && lead.transcript.filter((x) => x.role === "agent" && /street address/i.test(x.text)).length < 3
      ? "What's the street address for the visit?" : "";
    if (!bare(t) || isThanks(t) || isYes(t)) return say(askAddress ? `Thanks! ${askAddress}` : `Great, see you ${when}!`);
    const choice = chooseSlot(t, { offered: lead.offeredSlots, business, open: openSlots(ctx), now: ctx.now() });
    const asksVisitTime = /\b(?:what time|when)\b.*\b(?:it|you|visit|appointment)\b/.test(bare(t));
    if (!asksVisitTime && (wantsChange(t) || isClearNo(t) || mentionsPick(t) || choice)) {
      pass("reschedule", "wants to change or cancel the visit");
      return say(thanks, `No problem. I've let the team at ${business.name} know, and someone will call you to sort it out. Your visit is still down for ${when} until then. You can also call ${business.phone}.`);
    }
    if (isNo(t)) return say(`Okay. You're booked for ${when}.`, askAddress);
    const info = answers(t, business);
    if (info.length) return say(thanks, ...info, `You're booked for ${when}.`);
    if (/\b(?:what time|when are you|(?:visit|appointment|we|you) still (?:on|coming|good))\b/.test(t) && isQuestion(t)) return say(thanks, `You're booked for ${when}.`);
    if (isQuestion(t)) {
      pass("question", "customer asked");
      return say(thanks, `Good question. I'll have someone from ${business.name} get back to you on that. You're booked for ${when}.`);
    }
    this.#keep(ctx, visit, said);
    return say(thanks, "Thanks, I've added that to the notes for your visit.", askAddress);
  }

  // Saves something the customer mentioned where the owner sees it: with the request, and on the visit.
  #keep(ctx, visit, text, worthIt = true) {
    const { lead, store } = ctx;
    const add = (old, room) => [old, text.trim()].filter(Boolean).join(" | ").slice(0, room);
    if (!worthIt || !text.trim() || (lead.message || "").includes(text.trim())) return;
    store.updateLead(lead.id, { message: add(lead.message, 4000) });
    if (visit) store.updateBooking(visit.id, { notes: add(visit.notes, 4000) });
  }

  #saveAddress(ctx, visit, address) {
    const { lead, store, events } = ctx;
    store.updateLead(lead.id, { address });
    if (!visit) return;
    const booking = store.updateBooking(visit.id, { address, notes: [visit.notes, `Address: ${address}`].filter(Boolean).join(" | ") });
    events.push({ type: "booking.updated", booking, lead: { id: lead.id, name: lead.name, phone: lead.phone } });
  }

  // The only place that sets pendingSlot.
  #askToConfirm(ctx, slot, say, info = []) {
    ctx.store.updateLead(ctx.lead.id, { pendingSlot: slot });
    return say(...info, `Book ${formatSlot(slot)}? Reply YES to confirm.`);
  }

  #laterTimes(ctx, open, say, info) {
    const { lead, business } = ctx;
    const last = (lead.offeredSlots || []).at(-1);
    const next = open.filter((s) => !last || s > last).slice(0, 3);
    if (next.length) return this.#offer(ctx, next, say, ...info, "No problem! Here are some other times.");
    flagNeedsYou(ctx, "no_times", "none of the open times work");
    return say(`No problem. I'll have someone from ${business.name} call you to find a time that works.`);
  }

  // Shows times. Without a list: the ones they were already looking at, if those are still open.
  #offer(ctx, slots, say, ...before) {
    const { lead, business, store } = ctx;
    const open = openSlots(ctx);
    const stillOpen = (lead.offeredSlots || []).filter((s) => open.includes(s));
    const list = slots?.length ? slots : stillOpen.length ? stillOpen : open.slice(0, 3);
    if (!list.length) {
      flagNeedsYou(ctx, "no_times", "no open slots");
      return say(...before, `We're fully booked right now; someone from ${business.name} will call you to find a time.`);
    }
    store.updateLead(lead.id, { offeredSlots: list });
    return say(...before, `We have openings: ${list.map((s, i) => `${i + 1}) ${formatSlot(s)}`).join("  ")}. ${replyWith(list.length)} to book.`);
  }

  #book(ctx, slot, say) {
    const { lead, store } = ctx;
    const notes = [lead.message, lead.address && `Address: ${lead.address}`].filter(Boolean).join(" | ");
    const out = runTool("book_appointment", { slot, service: lead.service || "Service visit", notes }, ctx);
    if (typeof out !== "string") return this.#offer(ctx, null, say, "Sorry, that time just got taken.");
    if (!lead.address) return say(`You're booked for ${formatSlot(slot)}! What's the street address for the visit?`);
    const booking = store.listBookings().find((b) => b.leadId === lead.id && isActiveBooking(b));
    store.updateBooking(booking.id, { address: lead.address });
    return say(`You're booked for ${formatSlot(slot)}! We'll come to ${lead.address}. Reply here if anything changes.`);
  }
}

const firstName = (lead) => (lead.name || "").split(" ")[0];
const replyWith = (n) => (n === 1 ? "Reply 1" : n === 2 ? "Reply 1 or 2" : "Reply 1, 2 or 3");
// "Yes my husband will be home": agreed, with something added. Asked once more rather than booked.
const yesWithMore = (t) => /^(?:yes|yeah|yep|yup|ok|okay|sure)\b/.test(t) && !isQuestion(t) && !wantsPerson(t) && !isComplaint(t) && !isContactPreference(t)
  && !/\b(?:but|not|no|wait|instead|other|another|different|if|unless|who|stop)\b|\d/.test(bare(t));
