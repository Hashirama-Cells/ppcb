// Days and times (R12): what the customer asked for, what they ruled out, and which open slots are left.
// Every text given to these functions has been through normalize().
import { formatDay, formatSlot, localParts, addDays, worksOn } from "./scheduling.js";
import { bare, isQuestion, normalize } from "./reading.js";

const WEEKDAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const WEEKDAY = "(?:sun(?:days?)?|mon(?:days?)?|tuesdays?|wed(?:s|nesdays?)?|thursdays?|fri(?:days?)?|sat(?:urdays?)?)";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DATE = `(?:(?:the )?(?:[4-9]|[12]\\d|3[01])(?:st|nd|rd|th)|${MONTH} \\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}\\/\\d{1,2})`;
const PARTS = [
  [/\bmornings?\b/, [0, 12 * 60]],
  [/\b(lunch|lunchtime|midday)\b/, [11 * 60, 14 * 60]],
  [/\bafternoons?\b/, [12 * 60, 17 * 60]],
  [/\b(evenings?|nights?|tonight|after work)\b/, [16 * 60, 24 * 60]],
];
const PART = "(?:mornings?|lunch|lunchtime|midday|afternoons?|evenings?|nights?)";
const CLOCK = "(?:\\d{1,2}(?::\\d\\d)? ?(?:am|pm)|\\d{1,2}:\\d\\d|noon|(?:at|around|by) \\d{1,2})(?! ?(?:min|hour|day|week|year|squ|feet|ft))";

// ---- is this about a visit at all?

// A time inside a sentence about something else is not a request: "I work at 2", "it stormed all day saturday".
const STORY = /\b(?:i|we|he|she|husband|wife|shift) (?:\w+ )?(?:work|works|get off|gets off|got off)\b|\blets out\b|\bkids? (?:get|gets|nap|come|are)\b|\b(?:stormed|rained|hailed|hail|noticed|started|hit|fell|came|happened|leaked|since|ago|shift|church|been|supposed to rain|pitch|was|were)\b|\bhave (?:a|an|my) \b|\bdoctors?\b|\blast (?:night|week|month|year|time|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/;
const ASKS_FOR_TIME = /\b(?:(?:i am|we are) off(?= (?:on |all |tomorrow|today|[a-z]+days?\b))|ok|okay|possible|able|suits?|openings?|(?:my |our )?(?:only |one )?days? off|anything(?= (?:\w+ ){0,3}(?:[a-z]+day|this|next|today|tomorrow|mornings?|afternoons?|open|available)\b)|(?:gone|away|out of town|vacation|busy) (?:until|till?)|nothing (?:before|after|until|till?)|no (?:earlier|later) than|(?:has|have|got|needs?) to be|looks?|can|could|come|stop by|book|schedule|appointment|visit|open|available|availability|works?|want|need|prefer|rather|better|best|good|fine|great|how about|what about|free|anytime|any time|home|like|put me (?:down|in)|please|earliest|instead|one|lets|do|ideal)\b/;
const TIMING_WORDS = new RegExp(`\\b(?:this|next|the|on|at|in|around|about|by|after|before|between|from|to|until|till?|or|and|lol|haha|hah|lmao|also|then|later|than|no|not|actually|i guess|guess|any time|anytime|ok|yes|nope|hi|hey|maybe|make it|any|day|days|week|weekdays?|weekends?|sometime|time|today|tonight|tomorrow|mornings?|noon|midday|lunch|afternoons?|evenings?|nights?|after work|${WEEKDAY}|${MONTH}|\\d{1,2}(?::\\d\\d)? ?(?:am|pm)?|\\d{1,2}(?:st|nd|rd|th)|\\d{1,2} \\d{1,2}|am|pm|oclock|o clock|right now|now|minutes?|hours?|an|a|only|early|late|lunchtime|first thing|end of|month|year|couple|few|weeks?|of|through)\\b`, "g");

// The part of the message that asks for a day or time, or null.
export function timeRequest(t) {
  const clauses = t.split(/[.!?;,\n]+|\b(?:but|and|because|so)\b/).filter((c) => !STORY.test(c));
  const text = clauses.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return null;
  if (ASKS_FOR_TIME.test(text) || onlyTiming(text)) return text;
  // "Tuesday at 10, kitchen is a lake": the day stands by itself, so the rest doesn't take it away.
  const parts = t.split(/[.!?;,\n]+/);
  return parts.find((c, i) => onlyTiming(c) && !STORY.test(c) && (i ? DAY_AND_CLOCK : DAY_OR_CLOCK).test(c))?.trim()
    || (!STORY.test(parts[0]) && !OWN_PLANS.test(parts[0]) && STARTS_WITH_TIME.exec(parts[0])?.[0]) || null;
}
const onlyTiming = (c) => bare(c) && !bare(c).replace(TIMING_WORDS, "").trim();
const DAY_AND_CLOCK = new RegExp(`\\b(?:${WEEKDAY}|tomorrow)\\b.*\\b${CLOCK}|\\b${CLOCK}.*\\b(?:${WEEKDAY}|tomorrow)\\b`);
const STARTS_WITH_TIME = new RegExp(`^(?:(?:hi|hey|ok|yes|on|this|next) )*(?:${WEEKDAY}|tomorrow) ${CLOCK}`); // "tuesday at 10 kitchen is a lake"
const OWN_PLANS = /\b(?:comes|coming|gets|goes|going|have|has|had|took|starts|opens|closes|leaves|is when|is my|is our|dentist|vet|funeral|surgery|meeting|court|class|practice|interview|therapy|shift)\b/; // "tuesday at 10 my insurance guy comes"
const DAY_OR_CLOCK = new RegExp(`\\b(?:${WEEKDAY}|tomorrow|${CLOCK})(?!\\w)`);

// Does it say more than a choice, a time, a yes or a no, and the politeness around them? Whatever
// those words are, nothing here has read them.
const HOME = /\b(?:i|we|he|she|they|someone|somebody|my (?:husband|wife|son|daughter|mom|dad|mother|father|brother|sister|roommate)) (?:(?:will|can|should|would) be|am|are|is) (?:here|home|there|ready|around|free|off|available)\b/g;
const THE_JOB = /\b(?:look|check|inspect|see|fix|repair|replace|estimate|quote|inspection|appointment|visit|for)\b(?: (?:at|on|out|for|of|the|my|our|this|that|a|an|free|roof))* (?:roof|house|home|place|leak|repair|estimate|quote|inspection|it)\b/g;
const NOTHING_NEW = new Set(("yes y yep yeah yup ya ok okay k sure alright perfect great good correct confirm confirmed si absolutely definitely probably cool awesome bet gracias go ahead sounds sound looks look works work working fine nice do it is are am be was been will would could can may might should"
  + " book lock put sign up me us i we you guys all my your for with a an the that this those these one ones option options number choice slot slots time times thing affirmative and so much very lot please thanks thank maam ma sir por favor see there then soon later appreciate appreciated bye hey hi hello well actually maybe guess think reckon"
  + " give take get have got want need prefer rather better best like love how about what let lets pick choose someone somebody anyone guy open opening openings free available availability possible able blessed suit suits home here come out by over stop schedule scheduled appointment visit estimate quote inspection"
  + " no nope nah not never mind cancel too early late but if only just instead earlier sooner earliest soonest soon first second third last middle 1st 2nd 3rd other another different else anything something nothing none neither either any day days again as also works more husband wife said rush hurry").split(" "));
// Small words, but news all the same: "no one is home", "we can not get out".
const NOBODY_THERE = /\b(?:no one|nobody|noone)\b|\b(?:i|we|he|she|they|husband|wife) (?:(?:am|are|is|was|will|can|could|would|do|did|have|has) )?(?:not|never) (?:\w+ ){0,2}(?:home|here|there|out|up|in)\b|\bget (?:me|us|him|her|them) out\b/;
export const saysSomethingElse = (piece) => NOBODY_THERE.test(bare(piece)) || bare(piece).replace(HOME, " ").replace(THE_JOB, " ").replace(TIMING_WORDS, " ").split(/\s+/).some((w) => w && !NOTHING_NEW.has(w));
export const isOnlyTime = (line) => onlyTiming(line) && DAY_OR_CLOCK.test(line);

// "When can you come?" and nothing more: the open times are the answer.
const WHO = "(?:you|you guys|someone|somebody|anyone|anybody|a guy|one of your guys|your (?:guys?|crew|men|people))";
const OUT = "(?: (?:come|be|get|make it|stop|swing|send|look|start|available|open|free|here|out|over|by|to|at|and|someone|somebody|a|guy|my|the|our|this|it|roof|house|place|leak|take|see|check|do|give|me|us|an|estimate|quote|inspection|able|possibly|actually))*";
const FOR_A_LOOK = "(?:come|come out|come by|stop by|swing by|come over|send (?:someone|somebody|a guy|one of your guys)|take a look|look at|check out|check on|give (?:me|us) (?:an?|some)|schedule|set up|get (?:someone|somebody)|get (?:an?|my|me|us)|book)";
const TIMES_QUESTION = new RegExp(`^(?:(?:hey|hi|hello|ok|so|and|also|well|yes|just|please|wondering|i was|i am|do you know|any idea|need to know|want to know|was) )*(?:${[
  `(?:how (?:soon|quick|quickly|fast|early)|when|what (?:time|day|days|times)|what is (?:the )?(?:soonest|earliest|earliest time|first day|next day)(?: that)?|how long (?:before|until|till)) (?:can|could|will|would|is|are|do|might) ${WHO}${OUT}`,
  `(?:how soon|how long (?:before|until|till)|when) ${WHO} (?:can|could|will|would|are|is)${OUT}`, "how soon", "(?:what|which) (?:times?|days?)", "when (?:is|are) (?:your|the) (?:next|first|soonest|earliest) (?:openings?|available|appointments?|slots?|times?)(?: (?:open|available|slot|time|appointment|opening))*", "what (?:are|were) (?:the|those|your) (?:times?|options|openings)(?: (?:again|open|available|you have))*", "when can (?:we|i) (?:get|have|schedule|book|set up|do)(?: (?:this|it|an?|my|the|someone|somebody|estimate|quote|inspection|appointment|out|here|to|come|look|at|roof|over|by|visit))*",
  `what (?:is|are) your (?:next |first |earliest |soonest )?(?:availability|available times?|openings?|open times?|schedule)(?: like| look like| looking like)?(?: (?:this|next) week)?`, "what does your (?:schedule|availability|calendar|week) look like", `what (?:times?|days?|openings?|appointments?|slots?) (?:do you have|are|is|you have|you got|have you got)(?: (?:open|available|free|left))*`,
  `(?:do )?you (?:have|got) (?:any|some) (?:openings?|availability|times?|appointments?|slots?|spots?)(?: (?:open|available|left|soon|this week|coming up))*`, "(?:is there )?any (?:openings?|availability|times?)(?: (?:open|available|left|soon|this week))*", `are ${WHO} (?:available|free)(?: soon)?`,
  "how (?:far out|booked up|busy|backed up|far behind) are you(?: (?:booked|scheduled|booking|running|right now|guys))*", `what is (?:the |your )?(?:soonest|earliest|(?:next|first) (?:opening|available))(?: (?:appointment|time|opening|you (?:can|could|have|got)))?${OUT}`, "(?:your )?(?:earliest|soonest|availability)(?: (?:available|time|appointment|opening))?",
  `(?:can|could|will|would) (?:you|someone|somebody|i|we|you guys) (?:please )?(?:just )?${FOR_A_LOOK}(?: (?:come|out|by|over|here|to|and|look|take|a|an|at|my|the|our|this|it|roof|house|home|place|leak|damage|free|estimate|quote|inspection|appointment|visit|for|on|someone|somebody|me|us|scheduled|set|up|check|soon|sometime|see|give|get|with|you))*`,
].join("|")})(?: (?:please|thanks|soon|sir|maam|then|about it))*$`);
// "Are you able to come", "is it possible to get someone out": the same question as "can you".
const plainly = (piece) => bare(piece).replace(/\b(?:(?:are|would|will) you (?:guys )?(?:be )?(?:able|free) to|do you (?:guys )?have (?:the )?time to|(?:is|would) it (?:be )?possible (?:for (?:you|someone) )?to|(?:is there )?any (?:chance|way) (?:you|someone|we|i) (?:can|could)|think you (?:can|could)) /, "can you ");
export const asksForTimes = (piece) => bare(piece).length < 160 && TIMES_QUESTION.test(plainly(piece));

// "Can you come tuesday?" asks for a visit; "do I need to be home tuesday?" is a question for the owner.
const VISIT_QUESTION = new RegExp(`\\b(?:can|could|will|would|may|might|is|are|does|do) (?:\\w+ ){0,2}(?:come|be here|be out|make it|stop by|swing by|do|get|schedule|book|send|have|set|work|open|available|free|ok|okay|good|possible|fine|taken|still|too)\\b|\\b(?:how|what) about\\b|^how (?:does|is) |^you (?:available|free|open)\\b|\\bany (?:openings?|times?|chance|way|thing)\\b|\\banything\\b|^(?:(?:is|does|will|would|are|on|at|this|next|the|maybe|or|ok|how) )*(?:${WEEKDAY}|today|tomorrow|tonight|${PART}|${MONTH} \\d|\\d)`);
const NOT_A_VISIT = /\b(?:do|does|should|will|would|can|did|must) (?:i|we|my \w+) (?:have to|need|be|leave|move|pay|still|get my|stay|use|expect|hear)\b|\bneed (?:me|us|my)\b|^(?:why|how long|how much|how many|who|where)\b/;
const NAMES_A_TIME = new RegExp(`\\b(?:${WEEKDAY}|${MONTH} \\d|today|tomorrow|tonight|${PART}|week|weekends?|weekdays?|\\d{1,2}(?: ?(?:am|pm))?|noon|now|later|earlier|sooner)\\b`);
// "Can you do my whole roof by friday?" is about when the work is finished, and no visit time answers that.
const DEADLINE = /^(?!.*\b(?:come|look|stop by|swing by|inspect\w*|estimate|quote|someone|somebody|appointment|visit)\b).*\b(?:do|finish|fix|replace|repair|complete|have|get|done|patch|end|need|want|wrap up)\b.*\b(?:repairs?|roof|it|job|leak|replacement|work)\b.*\b(?:by|before|this week|this weekend|in (?:a|one|two|three|\d) (?:days?|weeks?))\b/;
// "I need the roof finished by friday". Not "I finish work by 3 on friday", which is their own day.
const FINISHED = /\b(?:finished|done|completed?|fixed|replaced|finish|end|wrap(?:ped)? up)\b/;
const OWN_DAY = /\b(?:i|we|he|she|they) (?:(?:am|are|is|will|get|be|usually|should) )*(?:finish|finished|done|end|get off)\b/;
export const asksDeadline = (piece) => bare(piece).length < 160 && DEADLINE.test(bare(piece)) && (isQuestion(piece) || (FINISHED.test(bare(piece)) && !OWN_DAY.test(bare(piece))));
// "Is the 17th ok" names a day. "The 10th street house" doesn't: the next word says what the 10th is. And
// "until the 30th" or "before the 20th" is about a visit only when they speak of one.
const A_DATE = /(?:\b(until|till?|before|after|by) )?\bthe \d{1,2}(?:st|nd|rd|th)\b(?: ([a-z]+))?/g;
const OF_A_VISIT = /\b(?:come|coming|stop by|swing by|make it|be here|be out|send|book|schedule|appointment|visit|you (?:\w+ )?(?:available|free|open))\b/;
const namesDate = (piece) => [...piece.matchAll(A_DATE)].some(([, limit, next]) => (!next || /^(?:still|taken)$/.test(next) || NOTHING_NEW.has(next) || onlyTiming(next)) && (!limit || OF_A_VISIT.test(piece)));
export const asksForVisitTime = (piece) => (NAMES_A_TIME.test(piece) || namesDate(piece)) && VISIT_QUESTION.test(plainly(piece)) && !NOT_A_VISIT.test(bare(piece));

const SOME = "(?:(?:ok|yes|no|hey|well|please|maybe|how about|what about|do you have|you have|have you got|got|is there|can (?:we|i|you) (?:do|come|make it)|could (?:we|i|you) (?:do|come|make it)|make it|i need|we need|i would like|we would like|something|anything|any times?|some ?time|a little(?: bit)?|a bit|much) )*";
const LATER = new RegExp(`^(?!maybe )(?:(?:no |nope |nah )?(?:that is |it is |those are |they are )?(?:a (?:little|bit) |kind of |way )?too (?:early|soon)(?: (?:for me|for us))?$)|^(?!maybe )${SOME}later(?: (?:in the week|that week|this week|on|times?|dates?|please|instead|than that|than those|would be better|is better|works better))*$`);
const EARLIER = new RegExp(`^${SOME}(?:earlier|sooner)(?: (?:in the week|times?|dates?|please|instead|than that|than those|would be better|is better|works better))*$`);
const LATER_IN_DAY = /\b(?:later|late) (?:in the|that|in) (?:day|afternoon)\b/;
const EARLY_IN_DAY = /\bearly (?:on )?(?:today|tomorrow|[a-z]+day)\b|\b(?:earlier|early|first thing) (?:in the|that) (?:day|morning)\b|\bfirst thing\b/;
const OTHER_TIMES = /\b(?:none|neither|other (?:times?|days?|options?)|another (?:time|day)|different (?:time|day)|later (?:in the week|time|date)|(?:do|does|will) not work|can not do (?:any|those|that|them|[1-3])|anything else(?= (?:open|available|later|earlier)|\W*$)|any other (?:times?|days?|options?|openings?|slots?|appointments?))(?!\w)/;
export const wantsOtherTimes = (t) => OTHER_TIMES.test(t) || LATER.test(bare(t));
export const wantsEarlier = (t) => EARLIER.test(bare(t));

// ---- dates and clock times

const dayOfWeek = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
const minutesOf = (slot) => { const [h, m] = slot.slice(11).split(":").map(Number); return h * 60 + m; };
const dayRun = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
const localNow = (business, now) => localParts(now, business.timezone || "UTC");

// "The 12th", "nov 12", "11/12": the next one to come.
const calendarDates = (text, today) => [...text.matchAll(new RegExp(`\\b${DATE}(?!\\w)`, "g"))].map((m) => calendarDate(m[0].replace(/^(?=\d+[a-z])/, "the "), today)).filter(Boolean);
function calendarDate(text, today) {
  const m = new RegExp(`\\b(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(text);
  const n = /\b(\d{1,2})\/(\d{1,2})\b/.exec(text);
  const d = /\bthe ([4-9]|[12]\d|3[01])(?:st|nd|rd|th)\b/.exec(text);
  if (!m && !n && !d) return null;
  const month = m ? MONTHS.indexOf(m[1].slice(0, 3)) + 1 : n ? Number(n[1]) : null;
  const day = Number(m ? m[2] : n ? n[2] : d[1]);
  return dayRun(today, 366).find((x) => Number(x.slice(8)) === day && (!month || Number(x.slice(5, 7)) === month)) || null;
}

const COUNT = { a: 1, one: 1, "a couple": 2, "a couple of": 2, couple: 2, two: 2, "a few": 3, three: 3, four: 4 };

// The dates a piece of text names, or null.
function datesIn(text, today) {
  const range = new RegExp(`\\b(${WEEKDAY}) (?:to|through) (${WEEKDAY})\\b`).exec(text);
  if (range) {
    const from = dayRun(today, 7).find((d) => dayOfWeek(d) === WEEKDAYS[range[1].slice(0, 3)]);
    return dayRun(from, 7).slice(0, dayRun(from, 7).findIndex((d) => dayOfWeek(d) === WEEKDAYS[range[2].slice(0, 3)]) + 1);
  }
  // "In 2 weeks", "next month": mostly further ahead than can be booked here, and chooseSlot says so.
  const weeks = /\bin (?:about )?(\d|a couple(?: of)?|a few|a|one|two|three|four) weeks?\b/.exec(text);
  if (weeks) return dayRun(addDays(today, 7 * (COUNT[weeks[1]] || Number(weeks[1]))), 7);
  const monthEnd = dayRun(today, 32).findIndex((d, i, list) => i < 31 && list[i + 1].slice(5, 7) !== d.slice(5, 7));
  if (/\bnext month\b/.test(text)) return dayRun(addDays(today, monthEnd + 1), 28);
  if (/\bend of the month\b/.test(text)) return dayRun(today, monthEnd + 1).slice(-7);
  if (/\b(?:today|tonight|right now|this (?:morning|afternoon|evening))\b/.test(text)) return [today];
  const sinceMonday = (dayOfWeek(today) + 6) % 7;
  const nextMonday = addDays(today, 7 - sinceMonday);
  const exact = calendarDates(text, today);
  const undated = text.replace(new RegExp(`\\b${WEEKDAY},? (?=${DATE}(?!\\w))`, "g"), " "); // "tuesday the 17th" is one day
  const named = [...undated.matchAll(new RegExp(`\\b(?:(a week from|next week on|next week|next|this) )?(${WEEKDAY})\\b( (?:of )?next week)?`, "g"))];
  let dates = exact;
  if (/\btomorrow\b/.test(text)) dates.push(addDays(today, 1));
  for (const [, which = "", name, after] of named) {
    const dow = WEEKDAYS[name.slice(0, 3)];
    const coming = dayRun(today, 7).find((d) => dayOfWeek(d) === dow);
    // "Next tuesday" is the one in the following calendar week, never tomorrow.
    if (which.startsWith("next") || after) dates.push(dayRun(nextMonday, 7).find((d) => dayOfWeek(d) === dow));
    else dates.push(which.startsWith("a week") ? addDays(coming, 7) : coming);
  }
  if (!dates.length) {
    if (/\bnext week\b/.test(text)) dates = dayRun(nextMonday, 7);
    else if (/\bthis week\b/.test(text)) dates = dayRun(today, 7 - sinceMonday);
    else if (/\b(?:end of|late(?:r)? in) the week\b/.test(text)) dates = dayRun(today, 7).filter((d) => [4, 5].includes(dayOfWeek(d)));
    if (/\bweekends?\b/.test(text)) dates = (dates.length ? dates : dayRun(today, 7)).filter((d) => [0, 6].includes(dayOfWeek(d)));
    else if (/\bweekdays?\b/.test(text)) dates = (dates.length ? dates : dayRun(today, 14)).filter((d) => ![0, 6].includes(dayOfWeek(d)));
  }
  return dates.length ? [...new Set(dates)] : null;
}

function clock(h, m, ap, morning) {
  let hour = Number(h);
  const min = Number(m || 0);
  if (hour > 23 || min > 59) return null;
  if (ap === "pm" && hour < 12) hour += 12;
  else if (ap === "am" && hour === 12) hour = 0;
  else if (!ap && hour >= 1 && hour <= 7 && !morning) hour += 12; // "at 2" means 2 PM for a home visit
  return hour * 60 + min;
}

// A bare number after a day, or by itself with nothing but manners around it, is an hour. "About 6 shingles" isn't.
const COUNTED = "(?! ?(?:min|hour|hr|day|week|month|year|feet|foot|ft|inch|percent|people|or \\d+ (?:day|week|year)))(?! (?:(?:loose|missing|broken|bad|old|new|more|small|big|other|different|square|separate|little|damaged|cracked) )*(?!(?:works|suits|thanks|is|was|yes|plus|always|perhaps)\\b)\\w{2,}s\\b)";
const HOUR_AFTER = new RegExp(`\\b(?:at|@|around|about|by)\\s*(\\d{1,2})(?::(\\d{2}))?\\b${COUNTED}`);
const DAY_THEN_HOUR = new RegExp(`\\b(?:today|tomorrow|${WEEKDAY}),? (\\d{1,2})()(?=$|[ ,.?!]*$| (?:please|works|would|is|will|should|then|sounds)\\b)`);
const HOUR_THEN_DAY = new RegExp(`\\b(\\d{1,2})() (?:on |in the )?(?=(?:today|tomorrow|morning|${WEEKDAY})(?!\\w))`);
const ONLY_HOUR = /^(?:(?:ok|yes|actually|i guess|maybe|how about|what about|can you do|make it) )*(1[0-2]|[4-9])()(?: (?:would|will|should|might|could|works?|is|be|sounds?|looks?|good|great|fine|ok|okay|perfect|ideal|best|better|for|me|us|then|please|thanks|instead))*\W*$/;
function minutesIn(text) {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m|p\.m)\b/)
    || text.match(HOUR_AFTER)
    || text.match(/\b(\d{1,2}):(\d{2})\b/)
    || text.match(/\b(\d{1,2})() ?o'? ?clock\b/)
    || text.match(DAY_THEN_HOUR) || text.match(HOUR_THEN_DAY) || text.match(ONLY_HOUR);
  if (m) return clock(m[1], m[2], (m[3] || "").replace(/\./g, ""), /\bmorning\b/.test(text));
  return /\bnoon\b/.test(text) ? 12 * 60 : null;
}

// "After 3", "before noon", "between 1 and 4", "not until 10": a span of the day, taken out of the text.
const HOUR = "(\\d{1,2})(?::(\\d\\d))? ?(am|pm)?(?! ?(?:(?:st|nd|rd|th)\\b|min|hour|hr|day|week|month|year|storm|bed|squ|people|layer|or \\d+ (?:day|week|year))|\\/)\\b";
const SPAN = {
  between: new RegExp(`\\b(?:between|from|anytime from) ${HOUR} (?:and|to|until|till|-) ${HOUR}`),
  after: new RegExp(`\\b(?:not (?:\\w+ ){0,3}(?:before|until|till?)|no earlier than|nothing before|after|past|any ?time after) (?:${HOUR}|(noon|lunch))\\b(?! \\d)`),
  before: new RegExp(`\\b(?:not after|no later than|nothing after|not past|before|(?:free|home|here|available|off|open) (?:until|till?)) (?:${HOUR}|(noon|lunch))\\b(?! \\d)`),
};
function spanIn(text) {
  const morning = /\bmorning\b/.test(text);
  let m = SPAN.between.exec(text);
  if (m) {
    const from = clock(m[1], m[2], m[3], morning);
    const to = clock(m[4], m[5], m[6], morning);
    return from != null && to > from ? { part: [from, to], rest: text.replace(m[0], " ") } : null;
  }
  for (const side of ["after", "before"]) {
    m = SPAN[side].exec(text);
    if (!m) continue;
    const at = m[4] ? (m[4] === "lunch" && side === "after" ? 13 * 60 : 12 * 60) : clock(m[1], m[2], m[3], morning);
    if (at != null) return { part: side === "after" ? [at, 24 * 60] : [0, at], rest: text.replace(m[0], " ") };
  }
  return null;
}

// "After wednesday", "before friday", "by thursday", "starting monday".
const DAY_SPAN = new RegExp(`\\b((?:not|gone|away|out of town|vacation|busy|booked|working|nothing) (?:\\w+ ){0,3}(?:until|till?|before)|after|past|before|by|until|till?|starting|beginning|(?<!week )from|no earlier than) (?:on )?((?:next |this )?${WEEKDAY}|tomorrow|today|${DATE})(?!\\w)(?! (?:to|through)\\b)|\\b((?:next |this )?${WEEKDAY}|tomorrow|${DATE}) (?:or (?:later|after)|on(?:ward|wards)?)\\b(?! \\d)`);
function daySpan(text, today) {
  const m = DAY_SPAN.exec(text);
  if (!m) return null;
  const day = datesIn(m[2] || m[3], today)?.[0];
  if (!day) return null;
  const how = m[1] || "from";
  const keep = /^(?:after|past)$/.test(how) ? (d) => d > day
    : how === "before" ? (d) => d < day
      : /^(?:by|until|till?)$/.test(how) ? (d) => d <= day
        : (d) => d >= day;
  return dayRun(today, 61).filter(keep);
}

// The dates, clock time and part of day the customer names. Null if they named none.
export function parseWhen(text, business, now) {
  const { date: today } = localNow(business, now);
  const span = spanIn(text);
  const left = span ? span.rest : text;
  const part = span?.part || (LATER_IN_DAY.test(left) ? [12 * 60, 24 * 60] : EARLY_IN_DAY.test(left) ? [0, 12 * 60] : null) || PARTS.find(([rx]) => rx.test(left))?.[1] || null;
  const dates = daySpan(left, today) || datesIn(left, today);
  const minutes = span ? null : minutesIn(left);
  return dates || minutes != null || part ? { dates, minutes, part } : null;
}

// ---- what they rule out

const WHENS = `(?:(?:next |this )?(?:${WEEKDAY}|today|tomorrow|tonight|weekends?|weekdays?|week)(?: ${PART})?(?: ${CLOCK})?|${DATE}|${PART}|${CLOCK})(?!\\w)`;
const WHEN_LIST = `(?:on |in |at |for |the |this |any |a )*${WHENS}(?:(?: ?, ?(?:and |or )?| and | or )(?:on |in |the |at )*${WHENS})*`;
const NOT_THEN = [
  // "any day but tuesday", "not mornings", "I can't do monday", "I work wednesdays"
  `(?:any ?(?:day|time|thing)|every ?day|all ?days?|most ?days|any ?where|all week|whenever)(?: \\w+){0,2} (?:but|except(?: for)?|besides|other than|not|just not) (${WHEN_LIST})`,
  `(?<!\\bwhy )\\b(?:except(?: for)?|just not|but not|not|besides|other than|avoid|never|unavailable) (?:be |available |free |home |here |able |do |doing |it |that |good |make it |come |there |around |have |to |on |in |any )*(${WHEN_LIST})(?! (?:is|are|would be|works?) (?:good|fine|better|best|ok|great|perfect))`,
  "\\bno ((?:(?:sun|mon|tues|wednes|thurs|fri|satur)days|mornings|afternoons|evenings|nights|weekends|weekdays)(?:(?: or | and )(?:(?:sun|mon|tues|wednes|thurs|fri|satur)days|mornings|afternoons|evenings|nights|weekends))*)\\b",
  `\\b(?:i|we|husband|wife|he|she)(?: am| are| is| have to| got to)? (?:work|works|working|busy|at work|gone|out of town|booked|tied up|away)(?: all day)? (?:on |every |in the )?((?:${WEEKDAY}|today|tomorrow|mornings?|afternoons?|weekdays|weekends)(?:(?: and | or | through | to |, ?)(?:${WEEKDAY}|tomorrow))*(?: ${PART})?)(?! (?:at|until|till|from|\\d))`,
  // "mondays don't work", "mornings are bad for me"
  `(${WHEN_LIST}) (?:(?:is|are|do|does|will|would|can)(?: (?:just|really|probably))? not (?:be |going to |really )*(?:work|good|suit|possible|great|ideal|do|an option|available|gonna work)|(?:is|are|will be|would be) (?:\\w+ )?(?:bad|out|no good|tough|hard|impossible|busy|hectic|crazy|too (?:early|late|soon))|no good)`,
].map((s) => new RegExp(s, "g"));

// Takes the ruled-out days and times out of the message: {rules, rest}.
function ruledOut(t, today) {
  const rules = [];
  const seen = new Set(); // the same words rule out the same times, so read them once
  let rest = t;
  for (const rx of NOT_THEN) {
    rest = rest.replace(rx, (whole, phrase) => {
      if (spanIn(whole) || /\bnot (?:until|till?|before|after)\b/.test(whole)) return whole; // "not before 10" is a span
      for (const one of phrase.split(/ ?, ?(?:and |or )?| and | or /)) {
        if (seen.has(one)) continue;
        seen.add(one);
        const found = datesIn(one, today);
        // "Not tuesday" rules out every tuesday; "not tomorrow" or "not the 12th" only that date.
        const everyWeek = found && !new RegExp(`\\b(?:today|tomorrow|tonight|next|this|week|month|${DATE})\\b`).test(one);
        rules.push({
          dates: everyWeek ? null : found,
          days: everyWeek ? new Set(found.map(dayOfWeek)) : null,
          part: PARTS.find(([p]) => p.test(one))?.[1] || null,
          minutes: minutesIn(one),
        });
      }
      return " , ";
    });
  }
  return { rules, rest };
}
const breaks = (slot, { dates, days, part, minutes }) => (!dates || dates.includes(slot.slice(0, 10))) && (!days || days.has(dayOfWeek(slot.slice(0, 10))))
  && (!part || (minutesOf(slot) >= part[0] && minutesOf(slot) < part[1])) && (minutes == null || minutesOf(slot) === minutes);

// ---- the open times that fit

// A line copied from the menu: "3) Tue, Nov 10, 8:00 AM". Returns the slot.
export function copiedFromMenu(t, offered) {
  const said = bare(t).replace(/^[1-3] (?=[a-z])/, "");
  return offered.find((s) => bare(normalize(formatSlot(s))) === said) || null;
}

// "Good morning, can someone come tuesday?" doesn't ask for a morning.
const HELLO = /\bgood (?:morning|afternoon|evening)\b(?! (?:for|to|works?|is|would|time))|^(?:morning|afternoon|evening)(?= ?[,.!]| you\b| sir\b)|\bhave an? (?:\w+ )?(?:morning|afternoon|evening|day|night|weekend)\b/g;
const AT_ONCE = /(?<!\b(?:busy|work|driving|home|out|sick|broke|meeting) )\b(?:right now|right away|immediately|(?:in|within) (?:the next )?(?:an?|\d{1,2}|a few|half an) (?:min|minutes?|hours?|hour or two))\b/;

// For a time that was offered before its day was blocked.
export const goneNote = (slot) => `Sorry, that time is gone. We're off ${formatDay(slot.slice(0, 10))}.`;

const MANY_NUMBERS = 24;

// What to do about a day or time: {ask: slot} when it names one open slot (a confirm prompt comes next),
// {offer: [...], note} for times to choose from ([] when they ruled out every one), or null if they named none.
// isOff: (day) => true for a day the owner blocked.
export function chooseSlot(said, { offered = [], business, open: every, now, isOff = () => false }) {
  // Whoever asks for a visit names one or two times, so a message full of them is read as far as that goes.
  said = said.slice(0, [...said.matchAll(/\d+/g)][MANY_NUMBERS]?.index);
  // "Between 1 and 4" is one span; the "and" would split it.
  const t = said.replace(HELLO, " ").replace(/\b(between (?:\d{1,2}(?::\d\d)? ?(?:am|pm)?|noon)) and (?=\d|noon)/g, "$1 to ");
  const local = localNow(business, now);
  const { rules, rest } = ruledOut(t, local.date);
  const text = timeRequest(rest);
  const when = text && parseWhen(text.replace(/\bright now\b/g, " ").replace(AT_ONCE, " "), business, now);
  const atOnce = text && !when && AT_ONCE.test(text);
  if (!when && !atOnce && !rules.length) return null;
  const open = every.filter((s) => !rules.some((r) => breaks(s, r)));
  const asked = when?.dates || [];
  if (asked.some(isOff) && asked.every((d) => isOff(d) || !worksOn(business, d))) {
    const off = asked.length === 1 ? `We're off ${formatDay(asked[0])}.` : "We're off then.";
    return { offer: open.slice(0, 3), note: open.length ? `${off} Here are the next openings.` : off };
  }
  if (!open.length) return { offer: [], note: "" };
  if (atOnce) return { offer: open.slice(0, 3), note: "That's sooner than we can get there. Here are the first openings." };
  if (!when) return { offer: open.slice(0, 3), note: "No problem! Here are some other times." };

  const { dates, minutes, part } = when;
  let cands = open;
  if (dates) cands = cands.filter((s) => dates.includes(s.slice(0, 10)));
  if (part) cands = cands.filter((s) => minutesOf(s) >= part[0] && minutesOf(s) < part[1]);
  if (minutes != null) {
    const at = (list) => list.filter((s) => minutesOf(s) === minutes);
    const shown = dates ? [] : at(offered.filter((s) => open.includes(s)));
    const named = shown.length ? shown : at(cands);
    const gone = !dates && !shown.length && at(offered).find((s) => isOff(s.slice(0, 10)));
    if (gone) return { offer: (named.length ? named : open).slice(0, 3), note: goneNote(gone) };
    // "Tuesday at 8, no wait": a "not" we couldn't place is never turned into that very time.
    if (named.length === 1 && /\bnot\b/.test(text)) {
      return { offer: open.filter((s) => s.slice(0, 10) !== named[0].slice(0, 10)).slice(0, 3), note: "No problem! Here are some other times." };
    }
    if (named.length === 1) return { ask: named[0] };
    if (named.length) return { offer: named.slice(0, 3), note: "Here's what we have then." };
    const near = [...(cands.length ? cands : open)].sort((a, b) => Math.abs(minutesOf(a) - minutes) - Math.abs(minutesOf(b) - minutes)).slice(0, 3).sort();
    const [h, m] = local.time.split(":").map(Number);
    if (dates?.length === 1 && dates[0] === local.date && minutes <= h * 60 + m + 60) return { offer: open.slice(0, 3), note: "That's sooner than we can get there. Here are the first openings." };
    return { offer: near, note: "That exact time isn't open, but here's what's closest." };
  }
  if (cands.length) return { offer: cands.slice(0, 3), note: "Here's what we have then." };
  const thatDay = dates ? open.filter((s) => dates.includes(s.slice(0, 10))) : open;
  if (part && thatDay.length && (part[0] > 12 * 60 || dates)) { // "after 3" with a last visit at 2
    const off = (s) => Math.max(part[0] - minutesOf(s), minutesOf(s) - part[1], 0);
    const near = [...thatDay].sort((a, b) => off(a) - off(b) || (a < b ? -1 : 1)).slice(0, 3).sort();
    return { offer: near, note: "That exact time isn't open, but here's what's closest." };
  }
  const lastDay = addDays(local.date, business.bookingDaysAhead || 7);
  if (dates && dates.every((d) => d > lastDay)) return { offer: open.slice(0, 3), note: `I can't book that far ahead here. For a later date, call ${business.phone}. These are the next openings.` };
  return { offer: open.slice(0, 3), note: "Nothing's open then, but here are the next openings." };
}
