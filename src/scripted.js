// The assistant used when there's no AI key, and as the backup if the AI fails.
// It follows docs/assistant-rules.md: a wrong guess may cost an extra tap or an extra call,
// never a visit nobody asked for or a need thrown away. respond() reads top to bottom in the
// rulebook's order (R1). How a message is read is in reading.js, days and times in timing.js,
// answers in answers.js. Clear stops never get here: leads.js handles them for every assistant.
import { addDays, formatSlot, formatStretch, localParts } from "./scheduling.js";
import { STILL_WAITING, comingDaysOff, countsHere, dayOffCheck, runTool, flagNeedsYou, isActiveBooking, openHandoffs, openSlots, upcomingBookingFor } from "./tools.js";
import { besidesPick, hasMore, isSalesPitch, readQuestions } from "./answers.js";
import { chooseSlot, copiedFromMenu, goneNote, isOnlyTime, wantsEarlier, wantsOtherTimes } from "./timing.js";
import {
  normalize, bare, firstName, tapback, isYes, isNo, isThanks, isUnclearStop, isContactPreference, isCorrection, isWrongNumber, asksWho, asksIfBot, isClearNo,
  agreesTo, questionsTime, refusedPick, gotWorse, phonesIn, showPhone, urgency, urgentAdvice, urgentWords, isComplaint, wantsPerson, isSpanish, sentences, readPick, mentionsPick, isQuestion, isFlexible, replacesAddress, sameAddress, saysMore, wantsChange, cancelsVisit, findAddress,
} from "./reading.js";

const FORM = "[Form submission]";
const FOLLOW_UP_KINDS = ["emergency", "person", "upset", "reschedule"];
const ON_HOLD_MS = 2 * 24 * 60 * 60 * 1000; // how long "they'll call you" keeps the assistant from offering times
const ASKS_VISIT = /\b(?:come|coming|stop by|swing by|send (?:someone|somebody)|book|schedule|appointment|visit|openings?|available|look at|check out|get (?:me|us) (?:in|on)|put me down)\b/;
const NO_CUSTOMER = "not a customer";
const SOONEST = /\b(?:soonest|earliest|how (?:soon|quick\w*|fast|early)|first (?:available|openings?|time|day|appointment))\b/;
const GREETING = /^(?:(?:hey|hi|hello|good|morning|afternoon|evening|there|you|all|hola|buenos dias|buenas tardes) ?)+$/;
const HAS_QUESTION = /^(?:(?:hey|hi|hello|ok|well|yes|so) )*(?:(?:i |we )?(?:have|got) (?:a |some |another |one more )?(?:quick |few )?questions?|(?:can|could|may) i ask (?:you )?(?:a (?:quick )?question|something)|quick question)(?: (?:please|for you|first|real quick))*$/;
const WAITING = /\b(?:waiting|nobody|no one|no answer|not (?:called|heard)|has not|hello|it is been|did not (?:call|answer))\b/;
// Said after the owner marked the request as handled. More words count then: he may only have reached
// their voicemail, and nothing else on his list stands for this customer any more.
const NO_CALL = /\b(?:still (?:waiting|no|nothing|not|have|has|did|leaking)|never (?:got|get|received|heard|called|came|showed|had)|no (?:call|response|reply|word)|(?:have|has|did|do) not (?:\w+ )?(?:get|got|gotten|receive|received|hear|heard|call|called|come|came|show|showed)|any ?(?:one|body) there|did you (?:get|see) my|where are you|(?:when|is|are|will)(?: \w+){1,4} (?:call(?:ing)?|coming|get(?:ting)? back))\b/;

// "Ok thank you he called": nothing left to do.
const ALL_GOOD = /^(?:ok |great |perfect )*(?:thanks|thank you)(?: (?:you|all|guys|he|she|they|we|so|much|for|the|a|call|called|calling|again|back|just|got|it)){0,7}$/;

export class ScriptedAgent {
  async respond(ctx, userText) {
    const { lead, business, store } = ctx;
    const isForm = userText.startsWith(FORM);
    const raw = isForm ? lead.message : userText;
    const visit = upcomingBookingFor(ctx, { leadId: lead.id });
    // Their visit is over: the menu it came from is history, and "thanks!" is about the work.
    const visited = !visit && store.listBookings().find((b) => b.leadId === lead.id && isActiveBooking(b) && countsHere(business, b));
    if (visited && lead.offeredSlots?.includes(visited.slot)) store.updateLead(lead.id, { offeredSlots: [] });
    const lastReply = lead.transcript.findLast((x) => x.role === "agent")?.text || "";

    // Only the very next message can say yes to "Reply YES to confirm".
    const pending = lead.pendingSlot || null;
    if (pending) store.updateLead(lead.id, { pendingSlot: null });
    if (lead.status === "not_a_fit") {
      if (isThanks(normalize(raw)) && !/^(?:yes|yeah|yep)$/.test(bare(normalize(raw)))) return "You're welcome."; // still goodbye
      store.updateLead(lead.id, { status: "contacted" }); // they're back
    }

    const intro = isForm || !lastReply
      ? `Hi ${firstName(lead) || "there"}, this is ${business.agentName} with ${business.name.replace(/\.$/, "")}. Thanks for reaching out${serviceAsked(ctx) ? ` about ${serviceAsked(ctx)}` : ""}!`
      : "";
    const leadIn = []; // sentences that come before whatever the reply turns out to be
    const say = (...parts) => [intro, ...leadIn, ...parts].filter(Boolean).join(" ").replace(/! Thanks, I've/g, "! I've");
    const pass = (kind, reason, options) => flagNeedsYou(ctx, kind, `${reason}: "${raw.slice(0, 140)}"`, options);

    const tapped = ctx.choice && this.#tapped(ctx, { choice: ctx.choice, visit, pending, say });
    if (tapped) return tapped;

    const reaction = tapback(raw);
    if (reaction) return reaction.agrees && pending ? this.#book(ctx, pending, say) : say("Got it, thanks!");

    // An address is kept wherever it turns up. What else they said is then read on its own.
    const found = findAddress(raw, { asked: Boolean(visit) && !visit.address && /\baddress\b/i.test(lastReply) });
    // A second address while a visit is booked somewhere else: the crew keeps going where it was sent.
    const replaces = found && visit?.address && replacesAddress(normalize(raw));
    const same = found && visit?.address && sameAddress(visit.address, found.address);
    const second = found && visit?.address && !same && !replaces;
    if (found && !second && !(same && !replaces && !saysMore(visit.address, found.address))) saveAddress(ctx, visit, found.address);
    else if (same && !saysMore(found.address, visit.address)) this.#keep(ctx, visit, raw); // "415 oak dr raeford": the town is noted
    if (replaces && !same) leadIn.push(`Your visit is now for ${found.address}.`);
    if (found && !visit) leadIn.push("Thanks, got your address!");
    let said = found ? found.rest : raw;
    let t = readLines(said);
    // A long message is cut before it gets here, so what they wrote is judged whole.
    const whole = ctx.ownWords || raw;
    const urgent = urgency(normalize(whole), business.niche);
    const ifUrgent = urgent ? "" : `If it's urgent, call ${business.phone}.`;
    // Nothing read the rest of a longer message, so the number goes with whatever is said about the part that was.
    const unread = (info, kept) => (kept && !info.some((s) => s.includes(business.phone)) ? [...info, ifUrgent] : info);

    if (urgent === "sure") {
      const { words, late } = urgentWords(whole, business.niche);
      flagNeedsYou(ctx, "emergency", `possible emergency${late ? ", late in a long message" : ""}: "${words}"`);
      if (isSpanish(t)) leadIn.push(`Eso suena urgente. Llame ahora al ${business.phone}. /`);
      return say(`That sounds urgent${firstName(lead) ? `, ${firstName(lead)}` : ""}. ${urgentAdvice(normalize(whole), business)} I've also flagged this as urgent for ${business.name}`.replace(/\.$/, "") + ".");
    }

    if (second) {
      this.#keep(ctx, visit, raw);
      pass("reschedule", `gave a second address, the visit is still for ${visit.address}`);
      return say(`Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. Your visit on ${formatSlot(visit.slot)} is still for ${visit.address}. If it's urgent, call ${business.phone}.`);
    }

    // Taken, or its day was blocked, since we asked. Said whatever else they wrote.
    const lost = pending && !isNo(t) && !openSlots(ctx).includes(pending);
    if (lost) leadIn.push(this.#gone(ctx, pending));
    if (pending) {
      const answer = t.replace(/\b(?:it is )?(?:not|no) (?:an |a )?(?:emergency|rush|hurry)\b/, "");
      if ((isYes(answer) || agreesTo(answer, waysToSay(pending))) && !found) return lost ? this.#offer(ctx, null, say) : this.#book(ctx, pending, say);
      if (isNo(t)) return this.#askForDay(ctx, visit, said, t, say, ifUrgent);
      if (questionsTime(answer, waysToSay(pending)) && !found) return lost ? this.#offer(ctx, null, say) : this.#askToConfirm(ctx, pending, say);
      if (yesWithMore(answer) && !lost) {
        if (bare(answer).split(" ").length > 1) this.#keep(ctx, visit, said);
        return this.#askToConfirm(ctx, pending, say, this.#answer(ctx, t, pass), hasMore(t) && ifUrgent); // "yes, and are you licensed?"
      }
    }

    // What they say about being contacted.
    if (asksWho(t)) {
      return say(`This is ${business.agentName}, the automated assistant for ${business.name.replace(/\.$/, "")}.${serviceAsked(ctx) ? ` You asked us about ${serviceAsked(ctx)}.` : ""} You can reach the office at ${business.phone}.`);
    }
    const others = sentences(t).filter((s) => !asksIfBot(s)).join(". "); // "Is this a bot? I need a new roof."
    if (asksIfBot(t) || others.length < sentences(t).join(". ").length) {
      const honest = `I'm ${business.agentName}, the automated assistant for ${business.name.replace(/\.$/, "")}. If you'd rather talk to a person, reply "call me" or call ${business.phone}.`;
      if (!others || asksIfBot(t)) return isForm ? this.#offer(ctx, null, say, honest) : say(honest);
      leadIn.push(honest);
      said = others;
      t = others;
    }
    if (isWrongNumber(t, firstName(lead))) {
      return say(`Sorry about that. If you didn't contact ${business.name.replace(/\.$/, "")}, reply STOP and we won't message you again.`);
    }
    const numbers = phonesIn(raw).filter((n) => n !== lead.phoneE164 && n !== phonesIn(business.phone)[0]);
    const chosen = !isForm && (readPick(t, lead.offeredSlots?.length || 0) || this.#chooseSlot(ctx, t));
    if (isCorrection(normalize(raw))) {
      this.#keep(ctx, visit, raw);
      pass("person", "corrected their details", { note: true });
      const noted = `Thanks, I've passed that correction on to ${business.name}`.replace(/\.$/, "") + ".";
      if (!isForm) return say(noted);
      leadIn.push(noted);
    } else if (numbers.length && !isForm && !chosen && !wantsPerson(t)) { // "my cell is 910 555 0142"
      this.#keep(ctx, visit, raw);
      pass("person", "gave another number", { note: true });
      return say(`Thanks, I've passed that number on to ${business.name.replace(/\.$/, "")}.`, ifUrgent);
    } else if (isContactPreference(t)) {
      pass("person", "how to contact them", { note: true });
      const noted = `Thanks, I've passed that on to ${business.name}`.replace(/\.$/, "") + ".";
      // "Don't call me, friday works": the day still counts, and so does a yes or a pick.
      const rest = t.split(/[.!?;,]+|\bbut\b|\band\b(?= (?:please )?(?:do not|just|only|text|no)\b)/).filter((c) => bare(c) && !isContactPreference(c)).map((c) => c.trim()).join(", ");
      const slot = isForm || found || visit ? null : pending && (isYes(rest) || agreesTo(rest, waysToSay(pending))) ? pending : lead.offeredSlots?.[readPick(rest, lead.offeredSlots.length)?.index];
      if (slot) return this.#askToConfirm(ctx, slot, say, [noted], hasMore(rest) && ifUrgent);
      const timed = !isForm && this.#chooseSlot(ctx, rest);
      if (!isForm && !timed) return say(noted);
      if (timed) { leadIn.push(noted); t = rest; }
    } else if (isUnclearStop(t, said)) {
      pass("person", "may want messages to stop");
      return say(`I've passed that on to ${business.name.replace(/\.$/, "")}. If you want no more messages, reply STOP.`);
    }

    // Someone at the business already has to call them: keep passing things on.
    const pick = !found && !isForm ? readPick(t, lead.offeredSlots?.length || 0) : null;
    const picking = pick && !visit;
    // A change to a visit that was called off since then holds nothing up: they can book like anyone.
    const settled = (h) => h.kind === "reschedule" && !visit && store.listBookings().some((b) => b.leadId === lead.id && b.cancelledAt >= h.at);
    const promised = openHandoffs(lead).filter((h) => !h.note && FOLLOW_UP_KINDS.includes(h.kind) && !settled(h));
    // It stays on the owner's list, but after two days a new message is read as a new message. A change
    // to a visit still coming up waits for as long as the visit does.
    const waitingOn = promised.find((h) => ctx.now() - Date.parse(h.at) < ON_HOLD_MS || (visit && h.kind === "reschedule")) || (WAITING.test(t) && !GREETING.test(bare(t)) ? promised[0] : undefined) || (promised.length ? undefined : this.#stillWaits(ctx, t));
    if (waitingOn && !isForm && this.#asksForTime(ctx, visit, t, lastReply)) {
      pass(FOLLOW_UP_KINDS.includes(waitingOn.kind) ? waitingOn.kind : "person", "asked for a visit time");
      if (waitingOn.kind === "emergency") leadIn.push(business.emergencyNote);
    } else if (waitingOn && !isForm && !(picking && pick.pure)) return this.#followUp(ctx, visit, waitingOn, t, pass, say);

    if (isSpanish(t) && !isYes(t) && !isNo(t) && !isClearNo(t) && !isThanks(t)) {
      const change = visit && /\b(?:cancelar|cambiar|no puedo|otr[oa] (?:hora|dia))\b/.test(t);
      pass(change ? "reschedule" : "person", change ? "Spanish speaker, wants to change the visit" : "Spanish speaker");
      return say(`Gracias. Alguien de ${business.name} le llamará pronto. También puede llamar al ${business.phone}. / Thanks. Someone from ${business.name} will call you soon. You can also call ${business.phone}.`);
    }
    if (isComplaint(t)) {
      pass("upset", "unhappy customer");
      return say(`I'm sorry about that. I'll have someone from ${business.name} call you. You can also reach them at ${business.phone}.`);
    }
    if (wantsPerson(t)) {
      pass("person", "asked for a call");
      const callAt = numbers.length ? numbers.length === 1 && numbers[0] : lead.phoneE164 || lead.phone;
      const promise = `Sure! I've asked someone from ${business.name} to call you${callAt ? ` at ${showPhone(callAt)}` : ""}. You can also reach them at ${business.phone}.`;
      if (isForm) return this.#offer(ctx, null, say, promise);
      if (!picking) return say(promise);
      leadIn.push(promise); // "2 and please have somebody call me before": the choice still counts
    }

    if (isSalesPitch(t)) {
      pass("other", `${NO_CUSTOMER}: job or sales message`);
      return say(`Thanks, I've passed that on to ${business.name}`.replace(/\.$/, "") + ".");
    }

    if (urgent === "maybe" && !leadIn.includes(business.emergencyNote)) leadIn.unshift(business.emergencyNote);
    if (HAS_QUESTION.test(bare(t)) && !isForm) return say("Sure, go ahead. What would you like to know?");
    if (visit) return this.#afterBooking(ctx, { visit, found, said, t, pass, say, unread });

    // This reply opens with the news that their visit was called off (leads.js), and they wrote about that
    // visit. They get new times.
    if (ctx.calledOff && (isNo(t) || !isClearNo(t))) {
      const change = wantsChange(t) || cancelsVisit(t);
      const choice = change && !/\bcancel/.test(t) && this.#chooseSlot(ctx, t); // "can we move it to thursday"
      if (choice?.ask) return this.#askToConfirm(ctx, choice.ask, say);
      if (change || !bare(t) || isThanks(t) || isYes(t) || isNo(t) || asksVisitTime(t)) {
        if (change && !choice && !isNo(t)) pass("other", "wrote about the visit you cancelled");
        return this.#offer(ctx, choice?.offer, say, choice ? choice.note : "If you'd still like a visit, pick a new time.");
      }
    }

    // A visit nobody here has on file: they may have booked it by phone.
    if (!ctx.calledOff && cancelsVisit(t)) {
      pass("reschedule", "wants to cancel or change a visit we don't have on file here");
      return say(`I've let the team at ${business.name} know, and someone will call you to sort it out. You can also call ${business.phone}.`);
    }

    // Words that nothing below reads are kept, and the phone number goes with the reply.
    const more = bare(t).split(" ").length > 6 || hasMore(t);
    // A choice of time. Only a pure pick books; a choice with anything else in it is asked back.
    const open = openSlots(ctx);
    const copied = !found && !isForm && copiedFromMenu(t, lead.offeredSlots || []);
    if (copied) return this.#book(ctx, copied, say);
    if (pick) {
      const slot = lead.offeredSlots[pick.index];
      const named = pick.pure ? null : this.#onTheirDay(ctx, t, slot);
      if (named) return this.#askToConfirm(ctx, named, say, [], more && ifUrgent);
      if (pick.pure) {
        const booked = this.#book(ctx, slot, say);
        return pick.rest ? [booked, ...this.#answer(ctx, pick.rest, pass)].join(" ") : booked;
      }
      this.#keep(ctx, visit, said);
      return this.#askToConfirm(ctx, slot, say, this.#answer(ctx, besidesPick(t), pass), more && ifUrgent);
    }
    const refused = !found && !isForm ? refusedPick(t, lead.offeredSlots?.length || 0) : null;
    if (refused) {
      const slot = lead.offeredSlots[refused.index];
      const others = [...new Set([...lead.offeredSlots, ...open])].filter((s) => open.includes(s) && s !== slot && !(refused.tooSoon && s < slot));
      this.#keep(ctx, visit, said, more);
      if (!others.length) return this.#noTimes(ctx, say, []);
      return this.#offer(ctx, others.slice(0, 3).sort(), say, more && ifUrgent, "No problem! Here are some other times.");
    }
    if (isThanks(t) && !isForm && !lead.offeredSlots?.length) return say("You're welcome.");
    if (!isForm && raw.includes("?") && (!bare(t) || GREETING.test(bare(t)))) this.#wroteAgain(ctx, t, pass); // "hello?", "??"
    if (GREETING.test(bare(t)) && !isForm) return this.#offer(ctx, null, say, "Happy to help!");
    const asked = readQuestions(t, business, lead);
    // Facts and "I'll have someone get back to you" go in front of whatever comes next.
    let answered = null;
    const info = () => (answered ||= this.#answer(ctx, asked, pass));
    const choice = found ? null : this.#chooseSlot(ctx, asked.rest);
    if (!isForm && isFlexible(t)) {
      const first = /\b(?:first|next|soon\w*|earliest)\b/.test(t); // of everything open, not of the menu
      const soonest = (!first && (lead.offeredSlots || []).find((s) => open.includes(s))) || open[0];
      return soonest ? this.#askToConfirm(ctx, soonest, say) : this.#offer(ctx, null, say);
    }
    if (choice?.ask && !isForm) {
      this.#keep(ctx, visit, said, more);
      return this.#askToConfirm(ctx, choice.ask, say, info(), more && ifUrgent);
    }
    // The form turn never books or asks: it shows the time they named first.
    if (choice?.ask) return this.#offer(ctx, [choice.ask, ...open.filter((s) => s > choice.ask)].slice(0, 3), say, ...unread(info(), more));
    if (choice) {
      this.#keep(ctx, visit, said, !isForm && more);
      if (!choice.offer.length && open.length) return this.#noTimes(ctx, say, info());
      return this.#offer(ctx, choice.offer, say, ...unread(info(), more), choice.note);
    }
    if ((wantsOtherTimes(asked.rest) || wantsEarlier(asked.rest)) && !isForm) {
      this.#keep(ctx, visit, said, more);
      return wantsOtherTimes(asked.rest) ? this.#laterTimes(ctx, open, say, unread(info(), more)) : this.#earlierTimes(ctx, open, say, unread(info(), more));
    }

    if (isClearNo(t) && !isForm) {
      runTool("update_lead_status", { status: "not_a_fit", reason: `said: "${raw.slice(0, 100)}"` }, ctx);
      return say(`No problem, thanks for letting us know! If anything changes, call ${business.phone} or just write back here.`);
    }

    if (asked.timing) asked.unsure = true; // "can you come when it stops raining?" named no time we could read
    if (asked.facts.length || asked.unsure || asked.times) {
      this.#keep(ctx, visit, said, asked.statement);
      return this.#offer(ctx, asked.times && SOONEST.test(bare(t)) ? open.slice(0, 3) : null, say, ...unread(info(), asked.statement));
    }
    // They wrote about a job or to sell something, so no visit times until they ask about a roof.
    if (!isForm && bare(t) && !visited && openHandoffs(lead).some((h) => h.reason.startsWith(NO_CUSTOMER)) && !ASKS_VISIT.test(t) && !/\b(?:roof\w*|leak\w*)\b/.test(t)) {
      if (isYes(t) || isThanks(t)) return say("You're welcome.");
      this.#keep(ctx, visit, said);
      return say(`Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. You can also call ${business.phone}.`);
    }
    if (isForm || !bare(t)) return this.#offer(ctx, null, say, bare(t) ? ifUrgent : ""); // the form is already saved with the lead
    if (isNo(t)) return this.#askForDay(ctx, visit, said, t, say, ifUrgent);
    if ((isYes(t) || isThanks(t)) && lead.offeredSlots?.some((s) => !open.includes(s))) return this.#offer(ctx, null, say);
    if ((isYes(t) || isThanks(t)) && lead.offeredSlots?.length) return say("Great! Which time works best?", this.#withButtons(ctx, { slots: lead.offeredSlots, said: `${replyWith(lead.offeredSlots.length)}.`, instead: "" }));
    if (visited && !lead.offeredSlots?.length) {
      if (isYes(t)) return say("You're welcome.");
      pass("other", "wrote after their visit");
      return say(`Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. If you'd like another visit, tell me what day suits you.`);
    }
    this.#keep(ctx, visit, said);
    const again = this.#wroteAgain(ctx, t, pass);
    // "Yes but the kitchen is a lake": still a yes to that time, asked once more.
    if (pending && !found && agreesInPart(t, waysToSay(pending)) && open.includes(pending)) return this.#askToConfirm(ctx, pending, say, [], ifUrgent);
    // Nothing above could read this one, so the number goes with it: no list of words covers every emergency.
    return this.#offer(ctx, null, say, intro ? "" : again ? `Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}.` : "Thanks, I've added that to your request.", ifUrgent);
  }

  // A button on our own page (see choices.js). It names the exact time, so nothing has to be read, and only that time
  // is booked. Null when they hold another visit: then it is read like any other message about a change.
  #tapped(ctx, { choice, visit, pending, say }) {
    const { lead } = ctx;
    if (visit) return choice === visit.slot ? say(`You're booked for ${formatSlot(visit.slot)}.`) : null;
    const open = openSlots(ctx);
    if (choice === "none") return this.#laterTimes(ctx, open, say, []);
    if (choice === "other") {
      const others = [...new Set([...(lead.offeredSlots || []), ...open])].filter((s) => open.includes(s) && s !== pending).slice(0, 3).sort();
      return others.length ? this.#offer(ctx, others, say, "No problem! Here are some other times.") : this.#noTimes(ctx, say, []);
    }
    if (ctx.calledOff) return this.#offer(ctx, null, say, "If you'd still like a visit, pick a new time.");
    if (open.includes(choice)) return this.#book(ctx, choice, say);
    return this.#offer(ctx, null, say, dayOffCheck(ctx)(choice.slice(0, 10)) ? goneNote(choice) : `Sorry, ${formatSlot(choice)} isn't open any more.`);
  }

  #chooseSlot(ctx, text) {
    return chooseSlot(text, { offered: ctx.lead.offeredSlots, business: ctx.business, open: openSlots(ctx), now: ctx.now(), isOff: dayOffCheck(ctx) });
  }

  // "The last one on tuesday": of that day, whatever the last one on the menu is. Null when the pick is on their day.
  #onTheirDay(ctx, t, slot) {
    const day = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/.exec(t)?.[0];
    const isThen = (s) => normalize(formatSlot(s)).startsWith(day);
    if (!day || isThen(slot) || !/\b(?:first|last|earliest|latest)\b/.test(t)) return null;
    const open = openSlots(ctx);
    const shown = ctx.lead.offeredSlots.filter((s) => isThen(s) && open.includes(s));
    return (shown.length ? shown : open.filter(isThen)).at(/\b(?:last|latest)\b/.test(t) ? -1 : 0) || null;
  }

  // The days off that start within so many days from now.
  #offWithin(ctx, days) {
    const last = addDays(localParts(ctx.now(), ctx.business.timezone || "UTC").date, days);
    return comingDaysOff(ctx).filter((d) => d.from <= last);
  }

  // R10: the sentences on file that answer them, and the owner is told about anything else they asked.
  #answer(ctx, asked, pass) {
    const { business, lead } = ctx;
    const q = typeof asked === "string" ? readQuestions(asked, business, lead) : asked;
    if (typeof asked === "string" && q.timing) q.unsure = true; // "1 please. could you come at 10 instead?"
    // "Within a day or two" isn't true around a day off, and the hours don't show one.
    const soon = q.times && business.answers?.howSoon && !this.#offWithin(ctx, 2).length ? [business.answers.howSoon] : [];
    const off = this.#offWithin(ctx, 14).map(formatStretch).join("; ");
    const facts = q.facts.map((f) => (off && f === q.hours ? `${f.replace(/\.$/, "")}, but we're off ${off}.` : f));
    if (!q.unsure) return [...facts, ...soon];
    pass("question", "customer asked");
    const person = `someone from ${business.name}`;
    return [...facts, ...soon, facts.length
      ? `I'll have ${person} get back to you about the rest. You can also call ${business.phone}.`
      : `Good question. I'll have ${person} get back to you on that. You can also call ${business.phone}.`];
  }

  // A clear request for a visit time gets times, even while someone still has to call them.
  #asksForTime(ctx, visit, t, lastReply) {
    const { lead, business } = ctx;
    if (openHandoffs(lead, "reschedule").length) return false; // they hold a visit already, so another one isn't offered
    if (visit || WAITING.test(t) || wantsPerson(t) || isComplaint(t) || isSpanish(t) || cancelsVisit(t)) return false;
    if (!ASKS_VISIT.test(t) && !/We have openings|Reply YES/.test(lastReply)) return false;
    return Boolean(this.#chooseSlot(ctx, readQuestions(t, business, lead).rest));
  }

  // Words nobody could read, from someone whose request was marked as handled. "Yall forgot about me" can be
  // said in too many ways to list, so all of it goes back to the owner. It doesn't put the conversation on hold.
  #wroteAgain({ lead }, t, pass) {
    if (!(lead.handoffs || []).some((h) => h.handledAt && !h.note) || isThanks(t) || ALL_GOOD.test(bare(t))) return false;
    pass("other", "wrote again after you marked this handled");
    return true;
  }

  // The hand-off they are still waiting on although the owner marked it as handled.
  #stillWaits({ lead, business }, t) {
    const last = (lead.handoffs || []).findLast((h) => h.handledAt && !h.note);
    if (!last || GREETING.test(bare(t))) return undefined;
    const worse = last.kind === "emergency" && (urgency(t, business.niche) || /\b(?:still|again)\b/.test(t));
    return worse || NO_CALL.test(t) || WAITING.test(t.replace(/\bhello\b/g, "")) ? last : undefined;
  }

  // R8: the owner is told again, and the customer isn't sent back to the menu.
  #followUp(ctx, visit, handoff, t, pass, say) {
    if (isYes(t) || isThanks(t)) return say("You're welcome.");
    const kind = FOLLOW_UP_KINDS.includes(handoff.kind) ? handoff.kind : "person";
    if (handoff.handledAt && kind === "emergency") pass(kind, urgency(t, ctx.business.niche) ? "possible emergency" : STILL_WAITING);
    else if (isComplaint(t)) pass("upset", "unhappy customer");
    else if (isQuestion(t) && !WAITING.test(t) && !handoff.handledAt) pass("question", "customer asked");
    else if (visit && (wantsChange(t) || isClearNo(t))) pass("reschedule", "wants to change or cancel the visit");
    else pass(kind, handoff.handledAt || WAITING.test(t) ? STILL_WAITING : "added");
    if (isSpanish(t)) return say(`Gracias, ya les avisé también. Si es urgente, llame al ${ctx.business.phone}. / Thanks, I've passed that on too. If it's urgent, call ${ctx.business.phone}.`);
    return say(`Thanks, I've passed that on too. If it's urgent, call ${ctx.business.phone}.`);
  }

  // R11: they hold a visit. It stays booked whatever they say; the owner sorts out changes.
  #afterBooking(ctx, { visit, found, said, t, pass, say, unread }) {
    const { lead, business } = ctx;
    const when = formatSlot(visit.slot);
    const thanks = found ? "Got your address, thanks!" : "";
    if (found && (!bare(t) || isThanks(t) || isYes(t))) return say(`Got it, thanks! See you ${when}.`);
    // Ask for the address twice, then let it be: the owner calls anyway.
    const askAddress = !visit.address && !found && lead.transcript.filter((x) => x.role === "agent" && /street address/i.test(x.text)).length < 3
      ? "What's the street address for the visit?" : "";
    if (!bare(t) || isThanks(t) || isYes(t)) return say(askAddress ? `Thanks! ${askAddress}` : `Great, see you ${when}!`);
    const asked = readQuestions(t, business, lead);
    // "Are you open friday?", with a visit on a friday that was blocked since: only the owner knows.
    if (asked.hours && dayOffCheck(ctx)(visit.slot.slice(0, 10))) {
      asked.facts = asked.facts.filter((f) => f !== asked.hours);
      asked.unsure = true;
    }
    const choice = this.#chooseSlot(ctx, asked.rest);
    const asksTime = asksVisitTime(t);
    if (!asksTime && (wantsChange(t) || isClearNo(t) || mentionsPick(t) || choice || wantsEarlier(t) || wantsOtherTimes(t))) {
      pass("reschedule", "wants to change or cancel the visit");
      return say(thanks, `No problem. I've let the team at ${business.name} know, and someone will call you to sort it out. Your visit is still down for ${when} until then. You can also call ${business.phone}.`);
    }
    if (isNo(t)) return say(`Okay. You're booked for ${when}.`, askAddress);
    const onlyTime = !asked.facts.length && ((asksTime && isQuestion(t)) || (asked.times && !asked.unsure));
    if (onlyTime) return say(thanks, `You're booked for ${when}.`);
    if (asked.timing) asked.unsure = true;
    if (asked.facts.length || asked.unsure) {
      this.#keep(ctx, visit, said, asked.statement);
      return say(thanks, ...unread(this.#answer(ctx, { ...asked, times: false }, pass), asked.statement), `You're booked for ${when}.`);
    }
    this.#keep(ctx, visit, said);
    if (gotWorse(t)) {
      pass("other", "says it is getting worse, before the visit");
      return say(thanks, `Thanks, I've passed that on to ${business.name.replace(/\.$/, "")}. If it's urgent, call ${business.phone}.`, askAddress);
    }
    this.#wroteAgain(ctx, t, pass);
    return say(thanks, `Thanks, I've added that to the notes for your visit. If it's urgent, call ${business.phone}.`, askAddress);
  }

  // Saves something the customer mentioned where the owner sees it: with the request, and on the visit.
  #keep(ctx, visit, text, worthIt = true) {
    const { lead, store } = ctx;
    const add = (old, room) => [old, text.trim()].filter(Boolean).join(" | ").slice(0, room);
    if (!worthIt || !text.trim() || (lead.message || "").includes(text.trim())) return;
    store.updateLead(lead.id, { message: add(lead.message, 4000) });
    if (visit) store.updateBooking(visit.id, { notes: add(visit.notes, 4000) });
  }

  // They turned the time down. "No thats too early, kitchen is a lake" says more than that.
  #askForDay(ctx, visit, said, t, say, ifUrgent) {
    const more = hasMore(t);
    this.#keep(ctx, visit, said, more);
    return say("No problem. What day would suit you better?", more && ifUrgent);
  }

  // The only place that sets pendingSlot.
  #askToConfirm(ctx, slot, say, info = [], after = "") {
    if (!openSlots(ctx).includes(slot)) return this.#offer(ctx, null, say, ...info, this.#gone(ctx, slot), after);
    ctx.store.updateLead(ctx.lead.id, { pendingSlot: slot });
    return say(...info, this.#withButtons(ctx, { slots: [slot], confirm: true, said: `Book ${formatSlot(slot)}? Reply YES to confirm.`, instead: `Book ${formatSlot(slot)}?` }), info.some((s) => s.includes(ctx.business.phone)) ? "" : after);
  }

  #laterTimes(ctx, open, say, info) {
    const { lead } = ctx;
    const last = (lead.offeredSlots || []).at(-1);
    const next = open.filter((s) => !last || s > last).slice(0, 3);
    if (next.length) return this.#offer(ctx, next, say, ...info, "No problem! Here are some other times.");
    return this.#noTimes(ctx, say, info);
  }

  #noTimes(ctx, say, info) {
    const { business } = ctx;
    flagNeedsYou(ctx, "no_times", "none of the open times work");
    return say(...info, `No problem. I'll have someone from ${business.name} call you to find a time that works. You can also call ${business.phone}.`);
  }

  #earlierTimes(ctx, open, say, info) {
    const first = (ctx.lead.offeredSlots || [])[0];
    const sooner = open.filter((s) => first && s < first).slice(-3);
    return sooner.length
      ? this.#offer(ctx, sooner, say, ...info, "Here's what we have before that.")
      : this.#offer(ctx, null, say, ...info, `Those are the first openings we have. If it can't wait, call ${ctx.business.phone}.`);
  }

  // Shows times. Without a list: the ones they were already looking at, if those are still open.
  #offer(ctx, slots, say, ...before) {
    const { lead, business, store } = ctx;
    const open = openSlots(ctx);
    const stillOpen = (lead.offeredSlots || []).filter((s) => open.includes(s));
    const list = slots?.length ? slots : stillOpen.length ? stillOpen : open.slice(0, 3);
    if (!list.length) {
      flagNeedsYou(ctx, "no_times", "no open slots");
      return say(...before, `${this.#offWithin(ctx, business.bookingDaysAhead || 7).length ? "We have no open times right now" : "We're fully booked right now"}; someone from ${business.name} will call you to find a time. You can also call ${business.phone}.`);
    }
    store.updateLead(lead.id, { offeredSlots: list });
    const said = `We have openings: ${list.map((s, i) => `${i + 1}) ${formatSlot(s)}`).join("  ")}. ${replyWith(list.length)} to book.`;
    return say(...before, this.#withButtons(ctx, { slots: list, said, instead: list.length > 1 ? "Which time works for you?" : "Does this time work for you?" }));
  }

  // Our own pages show the times of this reply as buttons (see choices.js). Answers the sentence for everybody else.
  #withButtons(ctx, offer) {
    ctx.offer = offer;
    return offer.said;
  }

  // Why a time they were shown can't be booked any more.
  #gone(ctx, slot) {
    return dayOffCheck(ctx)(slot.slice(0, 10)) ? goneNote(slot) : "Sorry, that time just got taken.";
  }

  #book(ctx, slot, say) {
    const { lead } = ctx;
    const notes = [lead.message, lead.address && `Address: ${lead.address}`].filter(Boolean).join(" | ");
    const out = runTool("book_appointment", { slot, service: lead.service || "Service visit", notes }, ctx);
    if (out.paused) return say(`Visits can't be booked here right now. I've passed ${formatSlot(slot)} on to ${ctx.business.name.replace(/\.$/, "")}. Please call ${ctx.business.phone} to set it up.`);
    if (out.passedOn) return say(`Thanks! I've passed ${formatSlot(slot)} on to ${ctx.business.name.replace(/\.$/, "")}, and someone will call you to confirm it. If it's urgent, call ${ctx.business.phone}.`);
    if (typeof out !== "string") return this.#offer(ctx, null, say, this.#gone(ctx, slot));
    return say(bookedWords(ctx, upcomingBookingFor(ctx, { leadId: lead.id })));
  }
}

export function saveAddress({ lead, store, events }, visit, address) {
  store.updateLead(lead.id, { address });
  if (!visit) return;
  const booking = store.updateBooking(visit.id, { address, notes: [visit.notes, `Address: ${address}`].filter(Boolean).join(" | ") });
  events.push({ type: "booking.updated", booking, lead: { id: lead.id, name: lead.name, phone: lead.phone } });
}

// A form's address may be read out on a phone that never typed it, so nothing a phone could open goes along.
const COULD_OPEN = /:\/\/|\w\.[a-z]{2,}\/|\w\.(?!(?:nc|sc|va|tn|ga)\b)[a-z]{2,}(?:$|[\s,])/i;
export function bookedWords({ lead, store }, { id, slot }) {
  const { address } = lead;
  if (!address) return `You're booked for ${formatSlot(slot)}! What's the street address for the visit?`;
  store.updateBooking(id, { address });
  return `You're booked for ${formatSlot(slot)}! ${COULD_OPEN.test(address) ? "" : `We'll come to ${address}. `}Reply here if anything changes.`;
}

const serviceAsked = ({ lead, business }) => business.services.find((s) => s.name.toLowerCase() === (lead.service || "").toLowerCase())?.name.toLowerCase() || "";
// The words that can stand for a time in "yes, tuesday at 10".
function waysToSay(slot) {
  const [weekday, month, date] = normalize(formatSlot(slot)).replace(/,/g, "").split(" ");
  const [h, m] = slot.slice(11).split(":").map(Number);
  const hour = ((h + 11) % 12) + 1;
  const half = h < 12 ? "am|in the morning" : h < 17 ? "pm|in the afternoon" : "pm";
  const minutes = m ? `[ :]${String(m).padStart(2, "0")}` : "(?:[ :]00)?";
  return { day: `${weekday}(?: (?:the )?${date}(?:th|st|nd|rd)?)?|the ${date}(?:th|st|nd|rd)|${month}\\w* ${date}(?:th|st|nd|rd)?`, hour: `${hour}${minutes}(?: ?(?:${half}|o ?clock))?${h === 12 && !m ? "|noon" : ""}` };
}
// A choice, a time or a yes on the first line stands by itself: "2" and then "kitchen is a lake".
function readLines(said) {
  const [first, ...more] = said.split(/[\r\n]+/).map(normalize).filter(Boolean);
  const alone = more.length && (isYes(first) || readPick(first, 3)?.pure || isOnlyTime(first));
  return alone && hasMore(more.join(" ")) ? `${first.replace(/[.,!;]+$/, "")}, ${more.join(" ")}` : normalize(said);
}
const replyWith = (n) => (n === 1 ? "Reply 1" : n === 2 ? "Reply 1 or 2" : "Reply 1, 2 or 3");
// "What time are you coming", "are we still on for friday": about the visit they hold.
const asksVisitTime = (t) => /\b(?:what time|when)\b.*\b(?:it|you|visit|appointment|someone)\b|\b(?:it|this|that|visit|appointment|we|you) still (?:on|coming|good|a go)\b/.test(bare(t)) && !/\bcall\b.*\bwhen\b/.test(bare(t));
// One part of it says yes to the time asked about, and no part takes that back.
const agreesInPart = (t, time) => (/^(?:yes|y|yeah|yep|yup|ya|k|ok|okay|sure|alright|perfect|sounds good|that works|book it|please do)\b/.test(t) || t.split(/[.!;,]+/).some((c) => isYes(c) || agreesTo(c, time)))
  && !/\b(?:not|no|wait|instead|other|another|different|if|unless|cancel|never mind|hold on|hold off|later|earlier|sooner|too (?:early|late|soon))\b/.test(bare(t).replace(/\bno one\b/g, "nobody"));
// "Yes my husband will be home": agreed, with something added. Asked once more rather than booked.
const yesWithMore = (t) => /^(?:yes|yeah|yep|yup|ok|okay|sure)\b/.test(t) && !isQuestion(t) && !wantsPerson(t) && !isComplaint(t) && !isContactPreference(t)
  && !/\b(?:but|not|no|wait|instead|other|another|different|if|unless|who|stop|cancel|never mind|hold on|hold off)\b|\d/.test(bare(t).replace(/\bno one\b/g, "nobody"));
