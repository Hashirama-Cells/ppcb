// The phrase table is only worth something if its checks can fail. A stand-in assistant with
// known behaviour proves each kind of expectation in both directions.
import test from "node:test";
import assert from "node:assert/strict";
import { runTool, flagNeedsYou } from "../src/tools.js";
import { CONTEXTS, check, findService, play, roofingConfigs, rowProblems } from "./helpers/phrases.js";

const business = roofingConfigs().find((b) => b.id === "sample-roofing");
const MENU = "We have openings: 1) A  2) B  3) C. Reply 1, 2 or 3 to book.";
const SLOTS = ["2026-11-09 12:00", "2026-11-09 14:00", "2026-11-10 08:00"];

// Knows just the setup messages, and "act" for the row's own message.
function standIn(act) {
  return { async respond(ctx, text) {
    const { lead, store } = ctx;
    const book = (slot) => { runTool("book_appointment", { slot, service: "x", notes: lead.message }, ctx); return "You're booked!"; };
    const setup = {
      "tuesday at 10": () => { store.updateLead(lead.id, { pendingSlot: "2026-11-10 10:00" }); return "Book Tue? Reply YES to confirm."; },
      "1": () => book(SLOTS[0]),
      "water is coming through my ceiling": () => { flagNeedsYou(ctx, "emergency", "water"); return `That sounds urgent. ${business.emergencyNote}`; },
      "can someone call me": () => { flagNeedsYou(ctx, "person", "call"); return "Sure."; },
      "STOP": () => { runTool("update_lead_status", { status: "opted_out" }, ctx); return "Done."; },
      "not interested": () => { runTool("update_lead_status", { status: "not_a_fit" }, ctx); return "Bye."; },
    };
    if (setup[text]) return setup[text]();
    if (text.startsWith("[Form") && !text.includes("test")) { store.updateLead(lead.id, { offeredSlots: SLOTS }); return MENU; }
    return act({ ctx, lead, store, book, flag: (kind, reason = "r") => flagNeedsYou(ctx, kind, reason) });
  } };
}

// Which of these expectations hold after one "test" message?
async function holding(names, act, ctx = "fresh") {
  const game = await play(business, { ctx, say: ["test"] }, standIn(act));
  assert.equal(game.problem, null);
  return names.filter((name) => check(game, { expect: [name] }).length === 0);
}

async function expectSplit(act, ctx, yes, no) {
  assert.deepEqual(await holding([...yes, ...no], act, ctx), yes);
}

test("booking checks", async () => {
  await expectSplit(({ book }) => book(SLOTS[1]), "fresh",
    ["booked", "booked:2", "one-booking", "book-or-confirm:2", "no-menu"], ["booked:1", "booked:last", "no-booking", "not-booked", "confirm-prompt"]);
  await expectSplit(({ store, lead }) => { store.updateLead(lead.id, { pendingSlot: SLOTS[2] }); return "Book it? Reply YES to confirm."; }, "fresh",
    ["confirm-prompt", "not-booked", "book-or-confirm", "book-or-confirm:3", "book-or-confirm:last"], ["no-booking", "book-or-confirm:1", "booked"]);
  await expectSplit(() => "ok", "booked", ["no-booking", "not-booked", "one-booking", "booked:1"], ["booked:2"]);
  await expectSplit(({ store, lead }) => { store.updateLead(lead.id, { offeredSlots: ["2026-11-10 10:00"] }); return MENU; }, "fresh", ["offers", "later-times"], ["no-menu"]);
  await expectSplit(() => MENU, "fresh", ["offers"], ["later-times"]);
});

test("stop and close checks", async () => {
  const set = (status) => ({ ctx }) => { runTool("update_lead_status", { status }, ctx); return "Done."; };
  await expectSplit(set("opted_out"), "fresh", ["optout", "no-close", "status:opted_out"], ["no-optout", "closed", "reopened"]);
  await expectSplit(set("not_a_fit"), "fresh", ["closed", "no-optout"], ["no-close", "optout"]);
  await expectSplit(set("contacted"), "closed", ["reopened", "no-close"], ["closed"]);
});

test("urgency checks", async () => {
  await expectSplit(({ flag }) => { flag("emergency"); return `That sounds urgent. ${business.emergencyNote}`; }, "fresh",
    ["emergency", "urgent-any", "passed-on", "handoff:emergency", "handoff-open:emergency", "told-again"], ["not-emergency", "maybe-urgent", "calm", "no-handoff"]);
  await expectSplit(({ flag }) => { flag("emergency"); return "Thanks!"; }, "fresh", [], ["emergency", "not-emergency"]);
  await expectSplit(() => `${business.emergencyNote} ${MENU}`, "fresh", ["maybe-urgent", "urgent-any", "not-emergency", "says-phone", "no-handoff"], ["emergency", "calm"]);
  await expectSplit(() => MENU, "fresh", ["calm", "not-emergency"], ["maybe-urgent", "urgent-any"]);
  // An emergency from the setup is not this message's emergency.
  await expectSplit(() => "ok", "urgent", ["not-emergency", "no-handoff", "handoff-open:emergency"], ["emergency", "passed-on", "told-again"]);
  await expectSplit(({ flag }) => { flag("person", "still waiting"); return "ok"; }, "handed", ["told-again", "passed-on"], ["upset"]);
});

test("detail and address checks", async () => {
  await expectSplit(({ store, lead }) => { store.updateLead(lead.id, { address: "12 Oak St" }); return "ok"; }, "fresh", ["address:12 oak"], ["address:14 Elm", "not-address"]);
  await expectSplit(({ store }) => { store.updateBooking(store.listBookings()[0].id, { notes: "metal roof" }); return "ok"; }, "booked", ["notes:metal", "detail:metal", "not-address", "saved"], ["notes:slate"]);
});

test("what the reply says", async () => {
  const b = business;
  await expectSplit(() => b.answers.warranty, "fresh", ["topic:warranty"], ["no-fact", "topic:insurance", "topic:materials"]);
  // A topic with no answer on file has to be passed on.
  await expectSplit(({ flag }) => { flag("question"); return "Good question."; }, "fresh", ["topic:materials", "no-fact"], ["topic:warranty"]);
  await expectSplit(() => "Yes, we do roof repair.", "fresh", ["yes:repair", "yes:roof repair"], ["no-fact", "yes:replacement", "yes:gutters"]);
  await expectSplit(() => "Pricing: Leak repair: from $250.", "fresh", ["price:leak repair"], ["price:replacement", "no-fact"]);
  await expectSplit(() => "Pricing: Leak repair: from $250; Roof inspection: free.", "fresh", [], ["price:leak repair"]);
  await expectSplit(() => `We serve ${b.serviceArea.join(", ")}. We do ${b.services.map((s) => s.name).join(", ")}.`, "fresh", ["says-area", "lists-services", "not-says:warranty"], ["says:warranty"]);
  await expectSplit(() => "This is Riley, the automated assistant for Sample Roofing Co.", "fresh", ["introduces-itself"], ["spanish"]);
  await expectSplit(({ flag }) => { flag("person"); return "Alguien de Sample Roofing Co. le llamará pronto."; }, "fresh", ["spanish"], ["introduces-itself"]);
  await expectSplit(({ flag }) => { flag("upset"); return "Sorry."; }, "fresh", ["upset"], ["not-upset"]);
});

test("silence, garbage, crashes and a failed setup are reported, never thrown", async () => {
  const run = async (act, row = {}) => {
    const full = { ctx: "fresh", say: ["test"], expect: ["no-optout"], ...row };
    return check(await play(business, full, standIn(act)), full).join("; ");
  };
  assert.equal(await run(() => "fine"), "");
  assert.match(await run(() => null), /no reply to "test"/);
  assert.equal(await run(() => null, { ctx: "stopped", expect: ["no-reply"] }), "");
  for (const bad of ["Hi undefined", "Hi {name}", "Sample Roofing Co.. Thanks"]) assert.match(await run(() => bad), /garbage/, bad);
  assert.match(await run(() => { throw new Error("boom"); }), /crashed: boom/);
  assert.match(await run(() => "fine", { expect: ["nonsense"] }), /unknown expectation "nonsense"/);
  assert.equal(await run(() => "fine", { expect: ["optout|no-optout"] }), "");
  assert.match(check(await play(business, { ctx: "handed", say: ["x"] }, { respond: async (c) => { c.store.updateLead(c.lead.id, { offeredSlots: SLOTS }); return "hm"; } }), { expect: ["no-optout"] })[0], /setup for "handed" did not work/);
});

test("row shapes: a good row has no problems, a bad one lists each", () => {
  const good = { from: "x", area: "booking", ctx: "fresh", say: ["hi"], expect: ["no-booking|booked:2", "topic:warranty"] };
  assert.deepEqual(rowProblems(good), []);
  assert.deepEqual(CONTEXTS.flatMap((ctx) => rowProblems({ ...good, ctx })), []);
  assert.equal(rowProblems({ from: "", area: "x", ctx: "y", say: [], expect: ["booked:9", "optuot"], only: "nobody" }).length, 7);
});

test("service keys fit files that word their services differently", () => {
  const roofers = roofingConfigs();
  const name = (id, key) => findService(roofers.find((b) => b.id === id), key)?.name;
  assert.equal(name("sample-roofing", "roof repair"), "Roof repair");
  assert.equal(name("britt-and-britt-roofing", "roof repair"), "Leak repair");
  assert.equal(name("blue-ribbon-roofing", "leak"), "Roof repair");
  assert.equal(name("britt-and-britt-roofing", "replacement"), "Roof replacement estimate");
  assert.equal(name("sample-roofing", "gutters"), undefined);
});
