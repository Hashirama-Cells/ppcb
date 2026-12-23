// Plays a row of the phrase table (test/corpus/*.json) against the no-AI assistant and
// checks what it did. Used by test/reported-phrases.test.js and phrase-report.js.
//
// A row: { "from": "R1-x-1", "area": "booking", "ctx": "fresh", "say": ["I work at 2"], "expect": ["not-booked"] }
//   ctx: form    - the first message is what the customer wrote on the form
//        fresh   - the form is in and times have been offered
//        confirm - the assistant has just asked "Book Tue, Nov 10, 10:00 AM? Reply YES to confirm."
//        booked  - the customer booked the first offered time and was asked for the address
//        urgent  - an emergency hand-off is open       handed - a "call me" hand-off is open
//        stopped - the customer has unsubscribed       closed - the customer said "not interested"
//   only - run on that one business file, because the row needs its answers or services
//   std  - needs the usual Mon-Fri 8-5, two-hour schedule; skipped for a business without it
//   bare - the form had no service chosen
// "expect" holds after the last message; "a|b" means either one is enough.
import fs from "node:fs";
import path from "node:path";
import { Store } from "../../src/store.js";
import { ScriptedAgent } from "../../src/scripted.js";
import { LeadService } from "../../src/leads.js";
import { loadBusiness, ANSWER_TOPICS, BUSINESSES_DIR, ROOT, TEMPLATES_DIR } from "../../src/config.js";
import { buildClientConfig } from "../../src/clients.js";
import { HANDOFF_KINDS, isActiveBooking } from "../../src/tools.js";
import { addDays, availableSlots, localParts } from "../../src/scheduling.js";

export const CORPUS_DIR = path.join(ROOT, "test", "corpus");
export const AREAS = ["booking", "optout", "close", "emergency", "followup", "afterbooking", "address", "question", "upset", "person", "schedule", "spanish", "other"];

// What is said before the row's own messages, and how to tell that it worked.
const SETUP = {
  form: null,
  fresh: { say: [], ready: (g) => g.lead.offeredSlots?.length > 0 },
  confirm: { say: ["tuesday at 10"], ready: (g) => confirmOpen(g) },
  booked: { say: ["1"], ready: (g) => visits(g).length === 1 },
  urgent: { say: ["water is coming through my ceiling"], ready: (g) => hasOpen(g, "emergency") },
  handed: { say: ["can someone call me"], ready: (g) => hasOpen(g, "person") },
  stopped: { say: ["STOP"], ready: (g) => g.lead.status === "opted_out" },
  closed: { say: ["not interested"], ready: (g) => g.lead.status === "not_a_fit" },
};
export const CONTEXTS = Object.keys(SETUP);

// ---- the businesses the table runs on

export function roofingConfigs() {
  const template = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, "roofing.json"), "utf8"));
  const filled = buildClientConfig(template, { name: "Template Roofing", phone: "(555) 010-3300", city: "Fayetteville", timezone: "America/New_York" });
  const files = fs.readdirSync(BUSINESSES_DIR).filter((f) => f.endsWith(".json")).sort().map((f) => loadBusiness(path.join(BUSINESSES_DIR, f)));
  return [{ ...filled, id: "roofing-template" }, ...files.filter((b) => b.niche === "roofing")];
}

// Monday 2026-11-09, 10:00 AM where the business is.
export function mondayMorning(business) {
  for (let hour = 0; hour < 24; hour++) {
    const at = new Date(Date.UTC(2026, 10, 9, hour));
    const local = localParts(at, business.timezone);
    if (local.date === "2026-11-09" && local.time === "10:00") return at;
  }
  return new Date("2026-11-09T15:00:00Z");
}

export function hasStandardSchedule(business) {
  const slots = availableSlots(business, new Set(), mondayMorning(business), 4);
  return slots.join() === "2026-11-09 12:00,2026-11-09 14:00,2026-11-10 08:00,2026-11-10 10:00"
    && !business.hours.sat && !business.hours.sun;
}

export function applies(row, business) {
  if (row.only && row.only !== business.id) return false;
  return !(row.std || row.ctx === "confirm") || hasStandardSchedule(business);
}

// ---- the rows

// Every corpus file, or the reason it can't be used. dir is a parameter so the loader can be tested.
export function loadCorpus(dir = CORPUS_DIR) {
  const rows = [];
  const problems = [];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];
  for (const file of files) {
    let list;
    try { list = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")); } catch (err) { problems.push(`${file}: ${err.message}`); continue; }
    if (!Array.isArray(list)) { problems.push(`${file}: not a list of rows`); continue; }
    list.forEach((row, i) => {
      const wrong = rowProblems(row);
      if (wrong.length) problems.push(`${file} row ${i + 1}: ${wrong.join("; ")}`);
      else rows.push({ ...row, file });
    });
  }
  return { files, rows, problems };
}

export function rowProblems(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return ["not a row"];
  const wrong = [];
  const texts = (v) => Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === "string" && s.trim());
  if (typeof row.from !== "string" || !row.from) wrong.push('no "from"');
  if (!AREAS.includes(row.area)) wrong.push(`unknown area "${row.area}"`);
  if (!CONTEXTS.includes(row.ctx)) wrong.push(`unknown ctx "${row.ctx}"`);
  if (!texts(row.say)) wrong.push('"say" must be a list of messages');
  if (!texts(row.expect)) wrong.push('"expect" must be a list of names');
  else for (const name of row.expect.flatMap((e) => e.split("|"))) if (nameProblem(name)) wrong.push(nameProblem(name));
  // A typo here would mean the row never runs anywhere.
  if (row.only !== undefined && !roofingIds().includes(row.only)) wrong.push(`"only" names no roofing business: "${row.only}"`);
  return wrong;
}
let ids = null;
const roofingIds = () => (ids ||= roofingConfigs().map((b) => b.id));

// ---- playing a row

const snapshot = (lead) => ({ menu: [...(lead.offeredSlots || [])] });

// Runs the conversation. The result ("the game") holds the lead, the turns and the state before the row's own messages.
// agent can be replaced so the checks themselves can be tested.
export async function play(business, row, agent = new ScriptedAgent()) {
  const now = mondayMorning(business);
  const events = [];
  const store = new Store(null).forBusiness(business.id);
  const service = new LeadService({ store, business, agent, now: () => now, smsEnabled: false, notify: async (e) => { events.push(e); } });
  const game = { business, store, lead: null, turns: [], problem: null };

  const turn = async (say, own, act) => {
    const before = game.lead ? snapshot(game.lead) : { menu: [] };
    const from = events.length;
    const bookedBefore = new Set(store.listBookings().map((b) => b.id));
    const result = await act();
    game.lead = store.getLead(result.lead.id);
    game.turns.push({
      say, own, reply: result.reply, menuBefore: before.menu, events: events.slice(from),
      newBookings: store.listBookings().filter((b) => !bookedBefore.has(b.id)).map((b) => b.id),
    });
  };
  const chat = (text, own) => turn(text, own, () => service.message(game.lead.id, text));
  const form = (message, own) => turn(message, own, () => service.intake({
    name: "Pat Jones", phone: "9105550123", service: row.bare ? "" : "Roof repair", message, smsConsent: true,
  }));

  const mark = () => {
    game.start = {
      bookings: new Set(visits(game).map((b) => b.id)),
      addresses: addresses(game),
    };
  };
  try {
    const says = [...row.say];
    const setup = SETUP[row.ctx];
    if (setup) {
      await form("Please have someone look at my roof", false);
      for (const text of setup.say) await chat(text, false);
      if (!setup.ready(game)) {
        game.problem = `the setup for "${row.ctx}" did not work; "${setup.say.at(-1) || "the form"}" got: ${short(game.turns.at(-1).reply)}`;
        return game;
      }
      mark();
    } else {
      game.start = { bookings: new Set(), addresses: [] };
      await form(says.shift(), true);
    }
    for (const text of says) await chat(text, true);
  } catch (err) {
    game.problem = `it crashed: ${err.message}`;
  }
  return game;
}

// ---- small questions about a game

const same = (a, b) => String(a ?? "").toLowerCase().includes(String(b).toLowerCase());
const short = (s) => (s == null ? "(no reply)" : String(s).slice(0, 160));
const last = (g) => g.turns.at(-1);
const reply = (g) => last(g).reply || "";
const own = (g) => g.turns.filter((t) => t.own);
const visits = (g) => g.store.listBookings().filter((b) => b.leadId === g.lead.id && isActiveBooking(b));
const newVisits = (g) => visits(g).filter((b) => !g.start.bookings.has(b.id));
const confirmOpen = (g) => Boolean(g.lead.pendingSlot) || /Reply YES to confirm/i.test(reply(g));
const hasOpen = (g, kind) => (g.lead.handoffs || []).some((h) => h.kind === kind && !h.handledAt);
// The hand-offs this row's own messages raised. A repeat of an open one counts: the owner is told again.
const raised = (g) => own(g).flatMap((t) => t.events.filter((e) => e.type === "lead.needs_human").map((e) => ({ kind: e.kind, turn: t })));
const saysCall = (g, text) => same(text, g.business.phone) || same(text, g.business.emergencyNote);
const soundsUrgent = (g) => own(g).some((t) => /that sounds urgent/i.test(t.reply || ""));
const addresses = (g) => [g.lead.address, ...visits(g).map((b) => b.address)].filter(Boolean);
const answersOnFile = (b) => Object.values(b.answers || {}).filter(Boolean);
const MENU = "We have openings";
const YES_WE_DO = "Yes, we do";
const PRICING = "Pricing:";

// The slot behind "option N", from the menu the customer was looking at.
const option = (menu, n) => (n === "last" ? menu.at(-1) : menu[Number(n) - 1]);

function bookedOption(g, n) {
  return visits(g).some((b) => {
    const turn = g.turns.find((t) => t.newBookings.includes(b.id));
    return turn && option(turn.menuBefore, n) === b.slot;
  });
}

// "repair" or "roof replacement" -> the service in this business's file. Files word them
// differently, so the full key is tried first and then its telling word.
export function findService(business, key) {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const having = (list) => business.services.find((s) => list.length && list.every((w) => s.name.toLowerCase().includes(w)));
  const exact = business.services.find((s) => s.name.toLowerCase() === words.join(" "));
  return exact || having(words) || having(words.filter((w) => w !== "roof" && w !== "leak")) || (words.includes("leak") ? having(["repair"]) : undefined);
}

const priceLine = (s) => `${s.name}: ${s.price}`;
function pricesOnly(g, service) {
  const text = reply(g);
  return same(text, PRICING) && same(text, priceLine(service))
    && !g.business.services.some((s) => s !== service && same(text, priceLine(s)));
}

const statesNoFact = (g) => ![...answersOnFile(g.business), YES_WE_DO, PRICING].some((fact) => same(reply(g), fact));

// ---- the expectations: each returns true, or false / a sentence saying what is wrong

const PLAIN = {
  "optout": (g) => g.lead.status === "opted_out" && !same(reply(g), MENU),
  "no-optout": (g) => g.lead.status !== "opted_out",
  "closed": (g) => g.lead.status === "not_a_fit",
  "no-close": (g) => g.lead.status !== "not_a_fit",
  "reopened": (g) => !["not_a_fit", "opted_out"].includes(g.lead.status) && reply(g) !== "",

  "no-booking": (g) => !newVisits(g).length && !confirmOpen(g),
  "not-booked": (g) => !newVisits(g).length,
  "one-booking": (g) => visits(g).length === 1,
  "booked": (g) => visits(g).length > 0,
  "book-or-confirm": (g) => visits(g).length > 0 || confirmOpen(g),
  "confirm-prompt": (g) => /Reply YES to confirm/i.test(reply(g)),
  "offers": (g) => same(reply(g), MENU),
  "later-times": (g) => {
    const { menuBefore } = last(g);
    const now = g.lead.offeredSlots || [];
    return same(reply(g), MENU) && now.length > 0 && now[0] > menuBefore.at(-1);
  },

  // The customer must be given the number in the same reply, unless he has unsubscribed and gets none.
  "emergency": (g) => raised(g).some((r) => r.kind === "emergency" && (r.turn.reply == null || saysCall(g, r.turn.reply))),
  "not-emergency": (g) => !raised(g).some((r) => r.kind === "emergency") && !soundsUrgent(g),
  "maybe-urgent": (g) => PLAIN["not-emergency"](g) && saysCall(g, reply(g)),
  "calm": (g) => PLAIN["not-emergency"](g) && !same(reply(g), g.business.emergencyNote) && !same(reply(g), "water is coming in"),
  "urgent-any": (g) => PLAIN["emergency"](g) || PLAIN["maybe-urgent"](g),

  "upset": (g) => raised(g).some((r) => r.kind === "upset"),
  "not-upset": (g) => !raised(g).some((r) => r.kind === "upset"),
  "no-handoff": (g) => !raised(g).length,
  "passed-on": (g) => raised(g).length > 0,
  "told-again": (g) => last(g).events.some((e) => e.type === "lead.needs_human"),

  "not-address": (g) => addresses(g).join() === g.start.addresses.join(),
  "no-menu": (g) => !same(reply(g), MENU),
  "no-reply": (g) => !last(g).reply,
  "saved": (g) => {
    const said = last(g).say.trim().slice(0, 200);
    return g.lead.transcript.some((t) => t.role === "lead" && t.text.startsWith(said)) || g.lead.message.startsWith(said);
  },
  "no-fact": statesNoFact,
  "spanish": (g) => same(reply(g), "Alguien de") && raised(g).length > 0,

  "introduces-itself": (g) => same(reply(g), "automated assistant") && same(reply(g), g.business.name.replace(/\.$/, "")),
  "says-area": (g) => g.business.serviceArea.every((town) => same(reply(g), town)),
  "says-phone": (g) => same(reply(g), g.business.phone),
  "lists-services": (g) => g.business.services.every((s) => same(reply(g), s.name)),
};

const isOption = (n) => (/^([1-3]|last)$/.test(n) ? null : "needs 1, 2, 3 or last");
const oneOf = (list) => (v) => (list.includes(v) ? null : `needs one of ${list.join(", ")}`);
const anything = (v) => (v ? null : "needs a value");

// Names written "name:value". valid() returns what is wrong with the value, or null.
const WITH_VALUE = {
  "status": { valid: oneOf(["new", "contacted", "qualified", "booked", "needs_human", "opted_out", "not_a_fit"]), test: (g, v) => g.lead.status === v },
  "booked": { valid: isOption, test: bookedOption },
  "book-or-confirm": {
    valid: isOption,
    test: (g, n) => bookedOption(g, n) || (confirmOpen(g) && Boolean(g.lead.pendingSlot) && g.lead.pendingSlot === option(last(g).menuBefore, n)),
  },
  "handoff": { valid: oneOf(HANDOFF_KINDS), test: (g, kind) => g.lead.status === "needs_human" && g.lead.handoffs?.at(-1)?.kind === kind },
  "handoff-open": { valid: oneOf(HANDOFF_KINDS), test: hasOpen },
  "address": { valid: anything, test: (g, text) => addresses(g).some((a) => same(a, text)) },
  // Where a detail ends up is the assistant's business, as long as the owner sees it with the request.
  "detail": { valid: anything, test: (g, text) => [g.lead.message, g.lead.details, ...visits(g).map((b) => b.notes)].flat().some((v) => same(v, text)) },
  "notes": { valid: anything, test: (g, text) => visits(g).some((b) => same(b.notes, text)) },
  "says": { valid: anything, test: (g, text) => same(reply(g), text) },
  "not-says": { valid: anything, test: (g, text) => !same(reply(g), text) },
  "yes": { valid: anything, test: (g, key) => withService(g, key, (s) => same(reply(g), `${YES_WE_DO} ${s.name}`)) },
  "price": { valid: anything, test: (g, key) => withService(g, key, (s) => pricesOnly(g, s)) },
  // The sentence on file; a business with none passes the question on instead of guessing.
  "topic": {
    valid: oneOf(ANSWER_TOPICS),
    test: (g, topic) => {
      const answer = g.business.answers?.[topic];
      return answer ? same(reply(g), answer) : raised(g).length > 0 && statesNoFact(g);
    },
  },
};

function withService(g, key, test) {
  const service = findService(g.business, key);
  return service ? test(service) : `${g.business.id} lists no "${key}" service`;
}

const split = (name) => { const i = name.indexOf(":"); return i < 0 ? [name] : [name.slice(0, i), name.slice(i + 1)]; };

function nameProblem(name) {
  const [key, value] = split(name);
  if (value === undefined) return Object.hasOwn(PLAIN, key) ? null : `unknown expectation "${name}"`;
  if (!Object.hasOwn(WITH_VALUE, key)) return `unknown expectation "${name}"`;
  const wrong = WITH_VALUE[key].valid(value);
  return wrong && `"${name}" ${wrong}`;
}

function holds(game, name) {
  const wrong = nameProblem(name);
  if (wrong) return wrong;
  const [key, value] = split(name);
  try {
    return value === undefined ? PLAIN[key](game) : WITH_VALUE[key].test(game, value);
  } catch (err) {
    return `the check hit an error: ${err.message}`;
  }
}

// Text no customer should ever see.
export const GARBAGE = /\b(undefined|null|NaN)\b|\[object|[{}]|(?<!\.)\.\.(?!\.)/;

function replyProblems(game) {
  const problems = [];
  for (const t of game.turns.filter((x) => x.own)) {
    if (GARBAGE.test(t.reply || "")) problems.push(`garbage text in a reply: ${short(t.reply)}`);
    // Silence is only right for someone who has unsubscribed.
    if (!t.reply && game.lead.status !== "opted_out") problems.push(`no reply to "${short(t.say)}"`);
  }
  return problems;
}

// What the assistant did, for the failure line.
function describe(g) {
  const parts = [`status ${g.lead.status}`];
  const slots = visits(g).map((b) => b.slot);
  if (slots.length) parts.push(`visit ${slots.join(" and ")}`);
  if (g.lead.pendingSlot) parts.push(`asking to confirm ${g.lead.pendingSlot}`);
  const kinds = raised(g).map((r) => r.kind);
  parts.push(kinds.length ? `hand-off ${kinds.join(", ")}` : "no hand-off");
  return parts.join(", ");
}

// Every way the game misses the row's expectations. An empty list means it passed.
export function check(game, row) {
  if (game.problem) return [`expected ${row.expect.join(" + ")}, but ${game.problem}`];
  const problems = replyProblems(game);
  for (const expected of row.expect) {
    const results = expected.split("|").map((name) => holds(game, name));
    if (results.includes(true)) continue;
    const said = results.filter((r) => typeof r === "string").join("; ");
    problems.push(`expected ${expected}, but ${said || describe(game)}`);
  }
  return problems;
}

// One compact line for a failing row, or null when it passes.
export async function runRow(business, row) {
  const game = await play(business, row);
  const problems = check(game, row);
  if (!problems.length) return null;
  return `[${row.from}] [${row.ctx}] ${row.say.map(short).join(" / ")}: ${problems.join("; ")}. Reply: ${short(game.turns.at(-1)?.reply)}`;
}
