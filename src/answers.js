// Questions (R10): what a message asks, and the sentence in the business's own file that answers it.
// A sentence is given only when the whole question is about that one thing. Every pattern here has
// to match a question from start to end, so "are you licensed" is answered and "do I need a license
// for a new roof" goes to the owner. When in doubt nothing is stated: the question is passed on.
// Every text given to these functions has been through normalize().
import { bare, isQuestion, isThanks, mentionsPick, normalize } from "./reading.js";
import { asksDeadline, asksForTimes, asksForVisitTime, saysSomethingElse, wantsOtherTimes } from "./timing.js";

const all = (part) => new RegExp(`^(?:${part})$`);
const words = (s) => s.split(" ").filter(Boolean);
const setOf = (s) => new Set(words(s));

// ---- the nine approved answers ("answers" in the business file)

const YOU = "(?:you|your (?:company|crew|guys?|team|business|roofers?|men|people|workers|outfit))(?: (?:guys|all|folks|people|also|still|even|actually))*";
const DO = `(?:(?:do|does|can|could|will|would|did) )?${YOU}`;
const ARE = `(?:(?:are|is) )?${YOU}(?: (?:are|is))?`;
const ROOF_JOB = "(?:your |the |my |a |any |all )?(?:work|repairs?|roofs?|new roofs?|roof replacements?|roof repairs?|jobs?|labor|it)";
const LOOK = "(?:an? |the |your |my )?(?:free )?(?:roof |roofing )?(?:estimates?|quotes?|inspections?|bids?)";
const INSURANCE = "(?:my |our |the |any |all |peoples )?(?:home ?owners? )?(?:insurance|home ?owners)(?: (?:claims?|company|companies|jobs?|work|adjusters?|people|stuff))?";

const TOPICS = {
  freeEstimates: [
    `${DO} (?:do|give|offer|have|provide|get) (?:any )?free ${LOOK}`, `(?:are|is) ${LOOK} (?:really |all |always )?free`, `free ${LOOK}`,
    `${DO} charge (?:anything |money |a fee |us |me )?(?:for|to (?:do|give|get)) ${LOOK}`, `${DO} charge (?:anything |a fee |me )?(?:to|for) (?:come|coming) (?:out|look|out and look|by|out to look)(?: at (?:it|my roof|the roof))?`,
    `(?:does|will|would|is) (?:it|there) (?:cost|a (?:charge|fee|cost))(?: anything| money| me)? (?:for|to (?:get|have)) ${LOOK}`, `how much (?:is|are|does|for|would|will)(?: it (?:be )?for)? (?:an?|the|your) (?:roof )?(?:estimate|quote|bid)(?: (?:cost|be|run))?`,
    `(?:is it free|(?:does|will) it cost (?:anything|money)) (?:for ${YOU} )?to (?:come|have you come)(?: (?:out|and|by|to|look|see|at|it|my|the|roof))*`,
  ],
  licensedInsured: [
    `${ARE} (?:a |an |all |fully |properly |both )*(?:licensed|insured)(?: (?:and|or) (?:fully )?(?:licensed|insured))?(?: (?:roofers?|contractors?|company|business|and all that))?`,
    `${DO} (?:have|carry|got)(?: an?| any| your| ur)?(?: (?:license|insurance)| (?:license|insurance) (?:and|or) (?:license|insurance))`, "licensed(?: and)? insured", "licensed|insured",
  ],
  insurance: [
    `${DO} (?:take|accept|do|handle|work with|deal with|help with|work on|help out with) ${INSURANCE}`, `${DO} (?:work|meet|deal)(?: with)? ${INSURANCE}`,
    `${DO} (?:meet|meet with|work with|deal with) (?:the |my |our |an |any )?(?:insurance )?adjusters?`, `${DO} (?:work|help|deal) with (?:the |my )?(?:roof |hail |storm )?insurance claims?`, "take insurance",
  ],
  warranty: [
    `${DO} (?:have|offer|give|provide|do|got) (?:a |any |some |your )?(?:kind of |sort of |type of )?(?:workmanship )?(?:warranty|warranties|guarantees?)(?: (?:on|for|with) ${ROOF_JOB})?`,
    `what (?:is (?:your|the) |kind of |type of |sort of |kinda )?(?:a )?(?:warranty|warranties|guarantee)(?: (?:do|does|is) ${YOU}(?: (?:have|offer|give|provide))?)?(?: (?:on|for|like|with)(?: ${ROOF_JOB})?)?`,
    "how long is (?:your|the) (?:warranty|guarantee)(?: good(?: for)?)?", `${DO} (?:guarantee|warranty|warrant|stand behind) your (?:work|repairs|roofs)`, `is (?:your|the) work (?:guaranteed|warrantied|warranted|under warranty)`,
    "(?:is there|does it come with|does it have) (?:a |any )?(?:warranty|guarantee)", "warranty|warranties",
  ],
  materials: [
    `what (?:(?:kind|type|brand|brands|sort|kinds|types)(?: of)? )?(?:roof |roofing )?(?:shingles?|materials?|brands?|products?) (?:do|does|will|would|are) ${YOU} (?:use|install|using|carry|put on|work with)`,
    `what (?:kind|type|brand) (?:do|does) ${YOU} (?:use|install)`, `what (?:shingles?|materials) (?:is|are) (?:used|you using)`,
  ],
  financing: [
    `${DO} (?:have|offer|do|provide|take|got|accept) (?:any |a )?(?:kind of )?(?:financing|finance|payment plans?|monthly payments)(?: (?:options?|plans?|available))?(?: (?:on|for) ${ROOF_JOB})?`,
    `${DO} finance(?: ${ROOF_JOB})?`, "is (?:there )?(?:any )?financing(?: available)?", `(?:can|could) (?:i|we) (?:finance|make payments on|get financing (?:on|for)) (?:a |the |my )?(?:it|this|new roof|roof|roof replacement)`,
    "(?:can|could) (?:i|we) (?:make payments|do payments|get financing|finance)", "financing(?: available| options)?",
  ],
  officeAddress: [
    `where (?:are |is )?${YOU}(?: (?:located|based|at|out of|located at|from))?`, "where is (?:your|the) (?:office|shop|store|location)(?: at| located)?", "what is (?:your|the) (?:office |shop |business )?address",
    `${DO} have (?:an?|your own) (?:office|shop|storefront|location)(?: (?:i|we) can (?:visit|come to|come by))?`,
  ],
  emergencyTarping: [
    `${DO} (?:do|offer|provide|have|handle) (?:any )?(?:emergency |temporary |roof )*(?:tarps?|tarping|tarp jobs|tarp services?)(?: (?:services?|work|roofs?))?`, `${DO} (?:tarp|put (?:a |up )?tarps? on|put up tarps) (?:a |the |my )?(?:roofs?|houses?)`, "emergency tarping",
  ],
};
const TOPIC_RX = Object.entries(TOPICS).map(([topic, patterns]) => [topic, all(patterns.join("|"))]);

// ---- hours, area, phone, the list of services

const DAY = "(?:(?:on |this |the )?(?:mon|tues|wednes|thurs|fri|satur|sun)days?|on (?:the )?weekends?|(?:the )?weekends?|weekdays|today|now|right now|tomorrow)";
const HOURS = all([
  "what (?:are|is) (?:your|the) (?:business |office |normal |regular )?hours(?: like)?", `what hours (?:are|do|is) ${YOU}(?: (?:open|work|keep|there))?`, "(?:your |business |office )?hours", `what (?:time|day|days) (?:(?:do|does|are) )?${YOU} (?:open|close|work|open up|get off|get in|start|quit)(?: (?:at|up|until|${DAY}))*`,
  `when (?:do|does|are) ${YOU} (?:open|close|closed|work)(?: (?:up|${DAY}))*`, `(?:what is the latest|how (?:late|early)) (?:do|are|can|will|would|does) ${YOU} (?:open|work|come|stay open|come out|start|run)(?: (?:until|${DAY}))*`,
  `(?:what is )?the (?:latest|earliest) (?:time )?${YOU} (?:open|work|close|can come|will come|come)(?: out)?`, `what is the latest(?: time)?(?: ${YOU} (?:can|will) come(?: out)?)?`, `${ARE} (?:open|closed)(?: (?:until|${DAY}))*`, `(?:(?:do|does) )?${YOU} (?:work|open|do (?:jobs|work|visits|estimates))(?: ${DAY})+`, `(?:do|does) ${YOU} come out (?:on )?(?:the )?(?:weekends?|[a-z]+days)`,
].join("|"));
const AREA = all([
  `what (?:areas?|towns?|cities|counties|parts?)(?: of (?:nc|north carolina|the county))? (?:do|does|are|is) ${YOU} (?:serve|service|cover|work in|go to|come to|in|work)`, "(?:what|where) is your (?:service )?area", "(?:your )?service area", `where (?:all )?(?:do|does) ${YOU} (?:work|go|serve|service|cover|travel)`,
  `how far (?:out )?(?:do|does|will|can|would) ${YOU} (?:go|travel|come|drive|work)(?: out)?`, `${DO} (?:serve|service|cover|work in|come (?:out )?to) (?:my|this|our|the) (?:area|town|county|neighborhood)`, `${DO} (?:come|come out|get|go) (?:out )?(?:here|this way|out this way|this far)`,
].join("|"));
const PLACE = new RegExp(`^(?:(?:do|does|can|will|would|are|is) )?${YOU} (?:(?:ever |all the way |even )*(?:come|go|travel|drive|get|work|working|do work|do jobs|do roofs|located|based|go out|come out)(?: (?:all the way|out|over|up|down|as far))* (?:to|in|as|around|near|into)|serve|service|cover|in|near)((?: [a-z]+){1,4})$`);
// "Do you work in the rain?" is not about a town.
const NOT_A_PLACE = /^ (?:the|a|an|my|our|your|this|that|it|me|any|all|if|when|on|with|and|for|to|pairs?|teams?|crews?|mornings?|winter|summer|rain|snow|person|touch|business|there|stock|town|january|february|march|april|may|june|july|august|september|october|november|december|spring|fall)\b|\b(?:roofs?|gutters?|damage|claims?|costs?|fees?|warranty|leaks?|shingles?|homes?|houses?|trailers?|buildings?|weekends?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|morning|today|tomorrow|hours?)\b/;
const CONTACT = all([
  "what is (?:your|the|a good|the best|the office) (?:phone |office |telephone |cell |business )?number(?: (?:to call|to reach you|there))?", `what (?:number|phone number) (?:do|can|should) (?:i|we) (?:call|use)`, "(?:your |the )?(?:phone |office )?number(?: please| to call)?",
  `(?:do ${YOU} have|is there|can i (?:get|have)) (?:a|your|the) (?:phone |office )?number(?: (?:i|we) can call| to call)?`, `how (?:do|can|would) (?:i|we) (?:call|reach|get (?:a )?hold of|get in touch with|contact) (?:you|someone|somebody|the office)(?: guys)?`, "can i (?:just )?call you",
].join("|"));
const SERVICES = all([
  `what (?:all )?(?:(?:kind|kinds|type|types|sort) of )?(?:services?|work|jobs?|stuff|things|repairs|roofing) (?:(?:do|does|can) )?${YOU} (?:do|offer|provide|have|handle)`, `what (?:all )?(?:do|does|can) ${YOU} (?:do|offer|fix|work on)`, "what (?:are )?your services", "(?:your )?services",
  `${DO} (?:do|offer|handle) (?:roofs?|roofing|roof work|roofing work)`, `${ARE} (?:a )?(?:roofers?|roofing company)`,
].join("|"));

// ---- which listed service a few words mean

const SMALL = setOf("a an the my our your some any of on for in to it this that these those just and or me us i we all kind sort type job jobs work service services thing things please out up here there house home");
const SAME = { fix: "repair", fixed: "repair", fixing: "repair", repairing: "repair", repaired: "repair", patch: "repair", patching: "repair", replace: "replacement", replacing: "replacement", replaced: "replacement", inspect: "inspection", inspecting: "inspection", check: "inspection", leaking: "leak", leaky: "leak", clean: "cleaning", install: "installation", installing: "installation", put: "installation", roofing: "roof", hvac: "ac", unclog: "clog" };
const canon = (w) => SAME[w] || (/[^s]s$/.test(w) && w.length > 3 ? w.slice(0, -1) : w);
const nameWords = (s) => words(bare(normalize(s.name))).map(canon);

// Everyday words for the jobs roofers list. "tell" is the word that gives the job away, and every
// other word has to be in "with": "a metal roof" or "a roof on a barn" is not a yes.
const ROOFING_JOBS = [
  { tell: "storm hail wind", with: "damage damaged roof shingle inspection", named: [/storm|hail/i] },
  { tell: "commercial", with: "roof building property", named: [/commercial/i] },
  { tell: "inspection", with: "roof", named: [/^(?!.*(?:storm|hail)).*(?:inspection|check)/i] },
  { tell: "new replacement reroof tear", with: "roof whole full complete entire old off installation", named: [/replacement/i] },
  { tell: "leak", with: "roof repair small stop bad ceiling", named: [/leak/i, /repair/i] },
  { tell: "repair", with: "roof shingle flashing missing few couple loose small minor", named: [/roof repair/i, /repair/i] },
  { tell: "replacement", with: "shingle flashing missing few couple loose", named: [/roof repair/i, /repair/i] }, // "replace some shingles"
].map((j) => ({ ...j, tell: setOf(j.tell), with: setOf(j.with) }));

// The listed service these words name, and nothing else. Undefined when any word is left over.
// lead: given when only one will do (a price). Then words that fit several mean the one on their
// request, and otherwise none.
function serviceFor(text, business, lead = null) {
  const said = words(text).filter((w) => !SMALL.has(w)).map(canon).filter((w) => !SMALL.has(w));
  if (!said.length || said.every((w) => w === "roof")) return undefined;
  const byName = business.services.filter((s) => said.every((w) => nameWords(s).includes(w)));
  if (lead && byName.length > 1) {
    const exact = byName.filter((s) => nameWords(s).every((w) => said.includes(w)));
    if (exact.length === 1) return exact[0];
    // Several fit: the one on their request, or the plainest when they all cost the same.
    return byName.find((s) => s.name === lead.service) || (byName.every((s) => s.price === byName[0].price) ? byName.sort((a, b) => a.name.length - b.name.length)[0] : undefined);
  }
  if (byName.length) return byName.sort((a, b) => a.name.length - b.name.length)[0];
  if (business.niche !== "roofing") return undefined;
  for (const job of ROOFING_JOBS) {
    if (!said.some((w) => job.tell.has(w)) || !said.every((w) => job.tell.has(w) || job.with.has(w))) continue;
    for (const rx of job.named) {
      const service = business.services.find((s) => rx.test(s.name));
      if (service) return service;
    }
  }
  return undefined;
}

const DOES_JOB = new RegExp(`^(?:do|does|can|could|will|would) ${YOU} (?:please )?(?:come (?:out )?(?:and )?|help (?:me )?(?:with )?)?(do|does|fix|repair|install|replace|offer|handle|work on|provide|inspect|patch|check|put on|put|clean|unclog|reroof|stop)\\b(.*)$`);
const PLAIN_VERB = setOf("do does offer handle provide");
function serviceAnswer(piece, business) {
  const m = DOES_JOB.exec(piece);
  if (!m) return null;
  const verb = m[1] === "work on" || PLAIN_VERB.has(m[1]) ? "" : m[1];
  const parts = m[2].split(/ (?:and|or) /);
  let found = parts.map((p) => serviceFor(`${verb} ${p}`, business));
  if (found.includes(undefined)) found = [serviceFor(`${verb} ${m[2]}`, business)];
  if (found.includes(undefined)) return null;
  return { fact: `Yes, we do ${listWords([...new Set(found.map((s) => lowerFirst(s.name)))])}.`, exact: true };
}

// ---- prices: only for the one service named, or the one on their request when none is

const ASKS_PRICE = /\bhow much\b|\b(?:what|whats)\b.*\b(?:cost|costs|charge|price|prices|pricing|rates?|run)\b|^(?:(?:do|does|can|could) (?:you|i|we) (?:have|get|give me) |(?:i |we )?(?:just )?(?:need|want|would like|looking for) (?:to get )?)?(?:a |the |your |any |some )?(?:rough |ballpark )?(?:price|cost|pricing|prices)\b/;
// "Ballpark on a new roof for 1800 sq ft": a price question without a question in it.
const WANTS_FIGURE = /^(?:(?:i|we|just|need|needs|want|would|like|looking|for|to|get|give|me|us|can|you|a|an|some|any) )*(?:ballpark|rough (?:price|cost|estimate|quote|idea|number|figure))\b/;
const PRICE_WORDS = setOf("how much what is are was be does do would will it this that cost costs price prices pricing charge charges run rate rates for of on to get have having give can could you your the a an my me us i we usually typically normally about roughly around average ballpark rough going so approximately need like quote quotes estimate estimates if want wanted looking at done all if please");
const VISIT_WORDS = setOf("come out look visit");

function priceAnswer(piece, business, lead) {
  if (!ASKS_PRICE.test(piece) && !WANTS_FIGURE.test(bare(piece))) return null;
  const left = words(piece).filter((w) => !PRICE_WORDS.has(w));
  if (left.length && left.every((w) => VISIT_WORDS.has(w))) return topicAnswer("freeEstimates", business, { asked: true });
  const wanted = left.length ? serviceFor(left.join(" "), business, lead) : business.services.find((s) => s.name === lead.service);
  return wanted ? { fact: `Pricing: ${wanted.name}: ${wanted.price}.`, exact: true } : WANTS_FIGURE.test(bare(piece)) ? { unsure: true } : null;
}

// ---- the sentences

const listWords = (items) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const lowerFirst = (s) => (/^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)); // "AC repair" stays
const fmtTime = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };

function hoursLine(b) {
  const label = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
  const groups = [];
  for (const d of Object.keys(label)) {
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

// asked: the question was "how much" or "do you charge", so a leading "Yes," would say the opposite.
function topicAnswer(topic, business, { asked = false } = {}) {
  const sentence = business.answers?.[topic];
  if (!sentence) return null;
  const plain = sentence.replace(/^yes, /i, "");
  return { fact: asked ? plain.charAt(0).toUpperCase() + plain.slice(1) : sentence };
}

// ---- towns

const townsOf = (business) => business.serviceArea.map((area) => {
  const name = area.replace(/ and (?:the )?surrounding areas?$/i, "");
  return { name, plain: bare(normalize(name)).replace(/ s\b/g, "s").replace(/\bsaint\b/g, "st") };
});
const areaLine = (business) => `We serve ${listWords(business.serviceArea)}.`;

function placeAnswer(piece, business) {
  const m = PLACE.exec(piece);
  if (!m || NOT_A_PLACE.test(m[1])) return null;
  const place = m[1].trim().replace(/ (?:nc|north carolina|area|too|at all)$/, "");
  const known = place.split(/ (?:and|or) /).map((p) => townsOf(business).find((t) => t.plain === p));
  if (known.every(Boolean)) return { fact: `Yes, we serve ${listWords(known.map((t) => t.name))}.`, exact: true };
  return { fact: areaLine(business), unsure: true };
}

// ---- job seekers and sellers: nobody to visit

const PITCH = new RegExp([
  "\\b(?:are |is )?(?:you|your company)(?: guys| all)? (?:currently |still )?hiring\\b", "\\blooking for (?:some |any |roofing |a |full time |part time )*(?:work|jobs?|employment|position)(?: as\\b.*| with you.*)?$", "\\byou (?:guys |all )?(?:currently |still |ever )?(?:need|needing|hire|hiring|looking for) (?:any |some |more |extra )*(?:help|workers|hands|laborers|labor|roofers|subs|subcontractors|installers|crews)\\b",
  "\\b(?:apply|application|applying) (?:to work|(?:for|to) (?:a |the |your |any )?(?:\\w+ )?(?:job|position|work|opening|crew))\\b", "\\bjob (?:openings?|application|opportunit\\w+|posting|listing|ad)\\b", "^(?:(?:hey|hi|hello) )*(?:hiring|can i apply)$", "\\b(?:buy|need|want|sell) (?:any |some |more |roofing )*leads\\b", "\\bwe buy (?:houses|homes)\\b", "\\b(?:top|first page|page one) of google\\b", "\\byou (?:need|want) (?:a |an )?(?:new |better )?(?:website|web site)\\b", "\\b(?:any|have a|have any|have|open) positions?\\b", "\\bi am (?:a )?(?:roofer|sub|subcontractor)\\b.*\\b(?:work|crew|years|experience)\\b",
  "\\b(?:get|bring|send|generate|give|sell|provide) (?:you|your (?:company|business)) (?:\\w+ ){0,3}(?:leads|customers|clients|jobs|traffic)\\b", "\\b(?:roofing|qualified|exclusive|more) leads\\b",
  "\\bwe (?:do|build|make|offer|provide|design|sell|help) (?:\\w+ ){0,5}(?:for|with|to|other) (?:\\w+ )?(?:roofers|contractors|roofing companies|companies|businesses|your business)\\b", "\\b(?:seo|your google (?:ranking|listing|reviews)|web ?design|grow your (?:business|company)|your (?:website|web site) (?:could|is|needs|looks))\\b",
].join("|"));
export const isSalesPitch = (t) => PITCH.test(bare(t));

// ---- reading the whole message

// Words around a question that ask nothing themselves.
const LEAD_IN = /^(?:(?:hey|hi|hello|ok|okay|so|and|also|well|but|plus|just|please|thanks|yes|yeah|no|sir|maam|good morning|good afternoon|good evening|morning|quick question|question|one more (?:question|thing)|i have a (?:quick )?question|by the way|btw|(?:i |we |i am |we are |my \w+ |was |just |is |he |she )*(?:wondering|curious|asking|(?:want|wants|need|needs|would like|wanted) to (?:know|ask|see))(?: (?:if|about|whether))?|(?:can|could|would|will) (?:you|someone|anyone) (?:please )?tell me(?: (?:if|about|whether))?|do you know(?: (?:if|whether))?|let me know(?: (?:if|whether))?|any chance(?: that)?|if|(?:what|how) about) )+/;
const TAIL = /(?: (?:please|thanks|thank you|too|as well|also|by the way|btw|at all|or not|or no|or what|right|ok|sir|maam|anyway|though|there|then|exactly|again|if so|if you do not mind me asking|if you do not mind))+$/;
const NAME_ONLY = /^(?:(?:hey|hi|hello|good \w+) )*(?:my name is|this is) \w+(?: \w+)?$/;
const HARMLESS = setOf("hey hi hello ok okay yes yeah no please thanks thank you sir maam just i we need want would like looking am are get a an the my our for free estimate estimates quote quotes roof here this is pat good morning afternoon evening curious wondering question quick have trying to of some prices price ballpark");
const QUESTION_NEXT = / (?:and|but|so|also|or|plus)(?: also)? (?=(?:what|when|where|who|why|how|(?:is|are|do|does|will|can) (?:today|tomorrow|any(?:one|body|thing)?|some(?:one|body)|[a-z]+days?)|(?:do|does|can|could|will|would|are|is|have|has) (?:you|your|i|we|it|there|someone|the|my|this|that))\b)/;

// "My roof is leaking do you do repairs": a question typed straight after a statement.
const RUN_ON = / (?=(?:(?:do|does|can|could|will|would|are) you|how (?:much|soon|long)|(?:do|should|can|will) i|is there|what (?:is|are|do|does)|when (?:can|do|will|could))\b)/;
const ALREADY_ASKING = /\b(?:what|when|where|who|why|how|which|if|whether|know|tell|see|wondering|curious|that|than|as|do|does|can|could|will|would|are|is)\b/;
function splitRunOn(p) {
  const m = RUN_ON.exec(p);
  return m && !ALREADY_ASKING.test(p.slice(0, m.index).replace(/\b(?:(?:do|does|did|can) not|is|are|will|can)\b/g, "")) ? [p.slice(0, m.index), ...splitRunOn(p.slice(m.index + 1))] : [p];
}
const pieces = (t) => (t.replace(/\bst\. (?=[a-z])/g, "st ").replace(/\b(?:etc|vs|approx)\./g, " ").match(/[^.!?;,\n]+[?]?/g) || [])
  .flatMap((p) => p.split(QUESTION_NEXT).map((s, i, list) => (i < list.length - 1 && p.endsWith("?") ? `${s}?` : s)))
  .flatMap(splitRunOn).map((p) => p.trim()).filter((p) => bare(p));

// What is left of "2 and do yall do gutters?" once the choice is taken out.
export const besidesPick = (t) => pieces(t).filter((p) => !mentionsPick(p)).join(", ");

// Did they say something besides the choice or the time? A question counts only where it holds the choice itself: the others are answered or passed on.
export const hasMore = (t) => pieces(t).some((p) => (!isQuestion(p) || mentionsPick(p) || asksForVisitTime(p)) && saysSomethingElse(p));

function answerPiece(piece, business, lead) {
  if (words(bare(piece)).length > 18) return null; // a stored sentence is for a short question
  const core = bare(piece).replace(LEAD_IN, "").replace(TAIL, "").replace(/ n /g, " and ").replace(/\bkinda\b/g, "kind of").replace(/\bsaint\b/g, "st");
  if (words(core).length > 12) return null;
  for (const [topic, rx] of TOPIC_RX) {
    if (!rx.test(core)) continue;
    // Financing for replacements says nothing about a repair.
    if (topic === "financing" && /\b(?:repair\w*|leak\w*|patch\w*)\b/.test(core) && !/repair/i.test(business.answers?.financing || "")) return { unsure: true };
    return topicAnswer(topic, business, { asked: /\bcharge\b|\bcost\b|\bhow much\b/.test(core) }) || { unsure: true };
  }
  if (HOURS.test(core)) return { fact: hoursLine(business), hours: true };
  if (AREA.test(core)) return { fact: areaLine(business), here: /\b(?:here|way|far|my|this|our|the)\b/.test(core) };
  if (CONTACT.test(core)) return { fact: `You can reach us at ${business.phone}.` };
  if (SERVICES.test(core)) return { fact: `We do ${listWords(business.services.map((s) => lowerFirst(s.name)))}.` };
  // "...in Hope Mills" adds nothing when we go there; any other town is a condition we can't answer.
  const local = townsOf(business).reduce((s, t) => s.replace(new RegExp(` (?:in|at|near|around|out in|over in) ${t.plain}(?: (?:nc|area))?$`), ""), core);
  return serviceAnswer(local, business) || priceAnswer(local, business, lead) || (asksForVisitTime(piece) ? null : placeAnswer(core, business));
}

// What a message asks:
//   facts - sentences on file that answer it     unsure - something is asked that the file can't answer
//   times - they want to know when we can come   rest   - what is left to read for a day or time
//   timing - a question about a day or time is in "rest"
//   statement - they also told us something worth keeping
//   hours  - which of the facts gives the opening hours: days off have to go with it
export function readQuestions(t, business, lead = {}) {
  const facts = [];
  const rest = [];
  const told = [];
  let unsure = false;
  let times = false;
  let timing = false;
  let hours = null;
  let exact = [];
  const insured = /\binsur(?:ance|ed)\b/.test(t);
  for (const raw of pieces(t).slice(0, 20)) {
    // "I have insurance, do you work with them?"
    const piece = insured ? raw.replace(/\b(work|deal) with (?:them|that|it)\b/, "$1 with insurance") : raw;
    const answer = answerPiece(piece, business, lead);
    if (answer) {
      if (answer.exact) exact.push(answer.fact);
      if (answer.fact) facts.push(answer.fact);
      if (answer.hours) hours = answer.fact;
      if (answer.unsure) unsure = true;
      if (answer.here && told.length) unsure = true; // "I'm in Laurinburg, do you come out here?"
    } else if (asksDeadline(piece)) unsure = true;
    else if (asksForTimes(piece)) times = true;
    else if (!isQuestion(piece) || asksForVisitTime(piece) || wantsOtherTimes(piece)) {
      rest.push(raw);
      if (isQuestion(piece)) timing = true;
      if (!isQuestion(piece) && !isThanks(piece) && !NAME_ONLY.test(bare(piece)) && !words(bare(piece)).every((w) => HARMLESS.has(w))) told.push(raw);
    } else unsure = true;
  }
  // "It's a double wide. Do you do roof replacement?" A yes or a price could be wrong here.
  if (told.length && exact.length) unsure = true;
  else exact = [];
  return { facts: [...new Set(facts)].filter((f) => !exact.includes(f)), unsure, times, timing, rest: rest.join(", "), statement: told.length > 0, hours };
}
