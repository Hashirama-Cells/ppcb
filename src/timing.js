// Days and times (R12): what the customer asked for, and which open slots match it.
// Every text given to these functions has been through normalize().
import { availableSlots, formatSlot, localParts, addDays } from "./scheduling.js";
import { bare, normalize } from "./reading.js";

const DAYS = [
  [/\b(sun|sundays?)\b/, 0], [/\b(mon|mondays?)\b/, 1], [/\btuesdays?\b/, 2], [/\b(wed|weds|wednesdays?)\b/, 3],
  [/\bthursdays?\b/, 4], [/\b(fri|fridays?)\b/, 5], [/\b(sat|saturdays?)\b/, 6],
];
const PARTS = [
  [/\bmornings?\b/, [0, 12 * 60]],
  [/\b(lunch|midday)\b/, [11 * 60, 14 * 60]],
  [/\bafternoons?\b/, [12 * 60, 17 * 60]],
  [/\b(evenings?|after work)\b/, [16 * 60, 24 * 60]],
];

// A time inside a sentence about something else is not a request: "I work at 2", "it stormed all day saturday".
const STORY = /\b(?:i|we|he|she|husband|wife|shift) (?:\w+ )?(?:work|works|get off|gets off|got off)\b|\blets out\b|\b(?:stormed|rained|hailed|hail|noticed|started|hit|fell|came|happened|leaked|since|ago|shift|church|been|supposed to rain|pitch|was|were)\b|\bhave (?:a|an|my) \b|\bdoctors?\b|\blast (?:night|week|month|year|time|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/;
const ASKS_FOR_TIME = /\b(?:can|could|come|stop by|book|schedule|appointment|visit|open|available|availability|works?|want|need|prefer|better|best|good|fine|great|how about|what about|free|anytime|any time|home|like|put me down|please|earliest|instead|one|lets|do)\b/;
const TIMING_WORDS = /\b(?:this|next|the|on|at|in|around|about|by|after|before|or|and|also|then|ok|yes|no|nope|hi|hey|maybe|make it|any|day|sometime|time|today|tonight|tomorrow|morning|noon|midday|lunch|afternoon|evening|after work|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|sun|mon|wed|fri|sat|\d{1,2}(?::\d\d)? ?(?:am|pm)?|am|pm|oclock|o clock)\b/g;

// The part of the message that asks for a day or time, or null.
export function timeRequest(t) {
  const clauses = t.split(/[.!?;,\n]+|\b(?:but|and|because|so)\b/).filter((c) => !STORY.test(c));
  const text = clauses.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return ASKS_FOR_TIME.test(text) || !bare(text).replace(TIMING_WORDS, "").trim() ? text : null;
}

const dayOfWeek = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
const minutesOf = (slot) => { const [h, m] = slot.slice(11).split(":").map(Number); return h * 60 + m; };

// When the customer names a day, time or part of day. Returns null if they didn't.
// To come (R12): "next tuesday", and days or times the customer rules out.
export function parseWhen(text, business, now) {
  const today = localParts(now, business.timezone || "UTC").date;
  let dates = null;
  if (/\b(today|tonight)\b/.test(text)) dates = [today];
  else if (/\btomorrow\b/.test(text)) dates = [addDays(today, 1)];
  else {
    for (const [rx, dow] of DAYS) {
      if (!rx.test(text)) continue;
      for (let i = 0; i < 14; i++) {
        const d = addDays(today, i);
        if (dayOfWeek(d) === dow) { (dates ||= []).push(d); break; }
      }
    }
  }
  let minutes = null;
  if (/\bnoon\b/.test(text)) minutes = 12 * 60;
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m|p\.m)\b/)
    || text.match(/\b(?:at|@|around|about|by)\s*(\d{1,2})(?::(\d{2}))?\b/)
    || text.match(/\b(\d{1,2}):(\d{2})\b/)
    || text.match(/\b(\d{1,2})() ?o'? ?clock\b/)
    || text.match(/\b(?:today|tomorrow|[a-z]+day),? (\d{1,2})()(?=$|[ ,.?!]*$| (?:please|works|would|is)\b)/)
    || text.match(/\b(\d{1,2})() (?:on )?(?=today\b|tomorrow\b|(?:sun|mon|tues|wednes|thurs|fri|satur)day\b)/)
    || text.match(/^(?:ok |yes )?(?:how about |what about |can you do |make it )?(1[0-2]|[4-9])()\W*$/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = (m[3] || "").replace(/\./g, "");
    if (h <= 23 && min < 60) {
      if (ap === "pm" && h < 12) h += 12;
      else if (ap === "am" && h === 12) h = 0;
      else if (!ap && h >= 1 && h <= 7 && !/\bmorning\b/.test(text)) h += 12; // "at 2" means 2 PM for a home visit
      minutes = h * 60 + min;
    }
  }
  const part = PARTS.find(([rx]) => rx.test(text))?.[1] || null;
  return dates || minutes != null || part ? { dates, minutes, part } : null;
}

const RULED_OUT = /\bnot\b|\bexcept\b/;

export const openSlots = ({ business, store, now }) => availableSlots(business, store.bookedSlots(), now(), 200);

// A line copied from the menu: "3) Tue, Nov 10, 8:00 AM". Returns the slot.
export function copiedFromMenu(t, offered) {
  const said = bare(t).replace(/^[1-3] (?=[a-z])/, "");
  return offered.find((s) => bare(normalize(formatSlot(s))) === said) || null;
}

// What to do about a day or time: {ask: slot} when it names one open slot (a confirm prompt comes next),
// {offer: [...], note} for times to choose from, or null if they didn't ask for one.
export function chooseSlot(t, { offered = [], business, open, now }) {
  const text = timeRequest(t);
  const when = text && parseWhen(text, business, now);
  if (!when) return null;
  const { dates, minutes, part } = when;
  let cands = open;
  if (dates) cands = cands.filter((s) => dates.includes(s.slice(0, 10)));
  if (part) cands = cands.filter((s) => minutesOf(s) >= part[0] && minutesOf(s) < part[1]);
  if (minutes != null) {
    const at = (list) => list.filter((s) => minutesOf(s) === minutes);
    const named = !dates && at(offered.filter((s) => open.includes(s))).length ? at(offered) : at(cands);
    if (named.length === 1 && RULED_OUT.test(text)) {
      return { offer: open.filter((s) => s.slice(0, 10) !== named[0].slice(0, 10)).slice(0, 3), note: "No problem! Here are some other times." };
    }
    if (named.length === 1) return { ask: named[0] };
    if (named.length) return { offer: named.slice(0, 3), note: "Here's what we have then." };
    const near = [...(cands.length ? cands : open)].sort((a, b) => Math.abs(minutesOf(a) - minutes) - Math.abs(minutesOf(b) - minutes)).slice(0, 3).sort();
    return { offer: near, note: "That exact time isn't open, but here's what's closest." };
  }
  if (cands.length) return { offer: cands.slice(0, 3), note: "Here's what we have then." };
  return { offer: open.slice(0, 3), note: "Nothing's open then, but here are the next openings." };
}
