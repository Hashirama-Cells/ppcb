// Answers to customers' questions, using only what's in the business's own file.
// Still the old word matching: the rules for questions (R10) are the next thing to write here.

const RX = {
  price: /\b(price|prices|pricing|cost|costs|how much|charge|charges|fee|fees|rates?|quote|estimate|free (estimate|inspection|quote)s?)\b/,
  area: /\b(service area|areas? (do )?you (serve|cover)|do you (serve|cover|come|go|travel|work in|service)|come out to|how far)\b/,
  hours: /\b(hours|are you open|open (on|today|tomorrow|saturdays?|sundays?|weekends?)|what time do you (open|close)|closed on|work (on )?weekends?)\b/,
  services: /\b(do you (do|fix|repair|install|replace|offer|handle|work on|clean|inspect)|what (services|kind of work|do you do)|services do you)\b/,
  contact: /\b(phone number|your number|number to call|how (do|can) i (call|reach))\b/,
};
const IGNORE_WORDS = new Set(["about", "would", "could", "should", "there", "their", "which", "where", "these", "those", "think",
  "please", "thanks", "hello", "still", "today", "tomorrow", "really", "something", "anything", "someone", "house", "home", "looking",
  "wondering", "question", "price", "prices", "service", "services", "offer", "doing", "need", "needs"]);

const fmtTime = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
const listWords = (items) => items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

function hoursLine(b) {
  const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const label = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
  const groups = [];
  for (const d of order) {
    const h = b.hours?.[d];
    const key = h ? h.join("-") : null;
    const last = groups.at(-1);
    if (last && last.key === key) last.days.push(d);
    else groups.push({ key, h, days: [d] });
  }
  const parts = groups.filter((g) => g.key).map((g) => {
    const days = g.days.length > 1 ? `${label[g.days[0]]}–${label[g.days.at(-1)]}` : label[g.days[0]];
    return `${days} ${fmtTime(g.h[0])}–${fmtTime(g.h[1])}`;
  });
  return parts.length ? `Our hours are ${parts.join(", ")}.` : `Call ${b.phone} for our hours.`;
}

// The sentences that answer a message (already through normalize()). Empty when nothing on file fits.
export function answers(text, b) {
  const out = [];
  const serviceWords = new Set(b.services.flatMap((s) => s.name.toLowerCase().match(/[a-z]{4,}/g) || []));
  const mentioned = b.services.filter((s) => (s.name.toLowerCase().match(/[a-z]{5,}/g) || [])
    .some((w) => !["roof", "repair", "replacement"].includes(w) && text.includes(w.slice(0, 6))));
  if (RX.price.test(text)) {
    const list = (mentioned.length ? mentioned : b.services.slice(0, 4)).map((s) => `${s.name}: ${s.price}`);
    out.push(`Pricing: ${list.join("; ")}.`);
  }
  const words = (text.match(/[a-z]{5,}/g) || []).filter((w) => !IGNORE_WORDS.has(w) && !serviceWords.has(w));
  const facts = [...(b.faq || []), ...Object.values(b.answers || {}).filter(Boolean)];
  const faqHits = facts.filter((f) => words.some((w) => f.toLowerCase().includes(w.length > 5 ? w.slice(0, 5) : w)));
  // "Do you offer financing?" is about the FAQ fact, not a request for the services list.
  if (RX.services.test(text) && !faqHits.length) out.push(`We do ${listWords(b.services.map((s) => s.name.toLowerCase()))}.`);
  if (RX.area.test(text)) out.push(`We serve ${listWords(b.serviceArea)}.`);
  if (RX.hours.test(text)) out.push(hoursLine(b));
  if (RX.contact.test(text)) out.push(`You can reach us at ${b.phone}.`);
  out.push(...faqHits.slice(0, 2));
  return [...new Set(out)];
}

