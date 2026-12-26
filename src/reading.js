// Reads a customer's message for the no-AI assistant: cleans up the spelling, then answers
// small yes/no questions about it ("is this a clear stop?", "is water coming in?").
// Nothing here changes a lead. The rules are in docs/assistant-rules.md (R0 to R7, R9, R11, R13).

// ---- R0: cleaning. Contractions are spelled out so that "not" is the only negation to look for.

const WORDS = {
  u: "you", yall: "you", yalls: "your", ur: "your", r: "are", ya: "ya", thru: "through",
  cieling: "ceiling", celing: "ceiling", cealing: "ceiling", ceilling: "ceiling", ceilin: "ceiling", cielin: "ceiling", cielings: "ceilings",
  emergancy: "emergency", emergincy: "emergency", emergeny: "emergency", emergecy: "emergency",
  tonite: "tonight", "2nite": "tonight", "2day": "today", "2morrow": "tomorrow", tomorow: "tomorrow", tommorow: "tomorrow", tommorrow: "tomorrow", tmrw: "tomorrow", tmr: "tomorrow",
  wensday: "wednesday", wendsday: "wednesday", wednsday: "wednesday", tue: "tuesday", tues: "tuesday", thu: "thursday", thur: "thursday", thurs: "thursday",
  plz: "please", pls: "please", thx: "thanks", ty: "thanks", thanx: "thanks", b4: "before", nvm: "never mind", nevermind: "never mind",
  txt: "text", txts: "texts", txting: "texting", txtin: "texting", msg: "message", msgs: "messages", appt: "appointment", appts: "appointments",
  comming: "coming", mornin: "morning", evenin: "evening", nite: "night", watter: "water", h2o: "water", sposed: "supposed", supposably: "supposed",
  cept: "except", nothin: "nothing", stopall: "stop all", optout: "opt out", unsubcribe: "unsubscribe", unsuscribe: "unsubscribe", gonna: "going to", wanna: "want to", gotta: "got to", cancle: "cancel", stpo: "stop", sotp: "stop", wter: "water", watr: "water", comig: "coming", leek: "leak", leeks: "leaks", leeking: "leaking", intrested: "interested", intersted: "interested", msging: "messaging", powerline: "power line", powerlines: "power lines", underwater: "under water", gimme: "give me", yessir: "yes sir", yesmaam: "yes maam",
  im: "i am", ive: "i have", id: "i would", ill: "i will", dont: "do not", cant: "can not", cannot: "can not", wont: "will not", didnt: "did not", doesnt: "does not",
  isnt: "is not", wasnt: "was not", arent: "are not", werent: "were not", hasnt: "has not", havent: "have not", hadnt: "had not",
  couldnt: "could not", wouldnt: "would not", shouldnt: "should not", aint: "is not", its: "it is", itll: "it will", thats: "that is", thatll: "that will", thatd: "that would", itd: "it would", theres: "there is",
  bedrm: "bedroom", bdrm: "bedroom", bedrms: "bedrooms", bdrms: "bedrooms", bathrm: "bathroom", bthrm: "bathroom", livingroom: "living room", wat: "what", wut: "what", whut: "what", wats: "what is", wuts: "what is",
  whats: "what is", hows: "how is", wheres: "where is", whos: "who is", whens: "when is", youre: "you are", youll: "you will", theyre: "they are", weve: "we have", lets: "lets",
};
// Real words without the apostrophe, so they only count with it.
const WITH_APOSTROPHE = { "we're": "we are", "we'll": "we will", "we'd": "we would", "he's": "he is", "she's": "she is", "they'll": "they will", "they've": "they have", "you've": "you have" };
const DROPPED_G = /^(com|leak|sagg?|dripp?|pour|flood|text|call|runn?|gett|gush|blow|fall|cav|stick|bulg|rain|messag|bother|spray|look|need|work|start|try|go|stay|wait|mak|mov|tak|liv|tear|ripp|fly|collaps|send|keep|spamm|contact|harass|happen|sound|hav|hir|back|drain|rush|stream|gush)in$/;

function word(w) {
  if (Object.hasOwn(WITH_APOSTROPHE, w)) return WITH_APOSTROPHE[w];
  const plain = w.replaceAll("'", "");
  if (plain === "id" || plain === "ill") return w.includes("'") ? WORDS[plain] : w; // "ill" and "id" are words too
  if (Object.hasOwn(WORDS, plain)) return WORDS[plain];
  if (DROPPED_G.test(w)) return `${w}g`;
  return w;
}

const THUMBS_UP = /\u{1F44D}[\u{1F3FB}-\u{1F3FF}]?/gu;
const EMOJI = /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u200d\ufe0f]/gu;

export function normalize(text) {
  return String(text ?? "")
    .replace(THUMBS_UP, " yes ").replace(EMOJI, " ")
    .normalize("NFKD").replace(/\p{M}/gu, "") // "sí" -> "si"
    .toLowerCase().replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"')
    .replace(/(^|\s)(?:[:;]-?[()dp]|<3|:'\()(?=\s|$)/g, " ")
    .replace(/\b(a|p)\.m\b\.?/g, "$1m")
    .replace(/\bs([ .-])t\1o\1p\b|\bsto+pp+\b|\bst op\b/g, "stop")
    .replace(/(?:\b(?:around|about|at|by) )?\b(\d{1,2}(?::\d\d)?) ?-?ish\b/g, "at $1") // "around 10ish"
    .replace(/[a-z0-9]+(?:'[a-z]+)*/g, word)
    .replace(/\bid (?=like\b|love\b|rather\b|prefer\b)/g, "i would ")
    .replace(/\bwed (?=like\b|love\b|rather\b|prefer\b)/g, "we would ")
    .replace(/\bill (?=take\b|do\b|be\b|go\b|have\b|call\b|get\b|need\b)/g, "i will ")
    .replace(/\bsomethings (?=burning\b|on fire\b|smoking\b)/g, "something is ").replace(/\bwrong #(?! ?\d)/g, "wrong number").replace(/\bsealing (?=is\b|fell\b|leak|caved\b|sag|just\b)/g, "ceiling ")
    .replace(/\bwere (?=all set\b|good now\b)/g, "we are ")
    .replace(/\b(water|ceiling|roof|leak|kitchen|house|basement)'?s (?=[a-z]+ing\b)/g, "$1 is ")
    .replace(/\bthrew (?=the\b|my\b|a\b|our\b|ceiling\b|roof\b|wall\b)/g, "through ")
    .replace(/(?<!\b(?:number|option|choice) |# ?)\b2 (?=(?:come|fix|check on|talk|look at)\b)/g, "to ") // "2 come look at it"
    .replace(LONG_WORD, "$& ")
    .replace(/\s+/g, " ").trim();
}
// "Ahhhhh" a hundred times over: no word is this long, and the patterns below get slow on one that is.
const LONG_WORD = /[a-z0-9:'_]{60}(?=[a-z0-9:'_])/g;

// The words alone, without punctuation.
export const bare = (t) => t.replace(/[^a-z0-9:]+/g, " ").trim();
// Anyone can type anything into the form, and this goes out as a text: only a plain first name is repeated.
// Some letters can't be seen at all, such as the Korean filler.
// "Mrs. Adele Whitley" is Adele, and "Mrs. Whitley" stays that.
const TITLE = /^(?:mrs?|ms|miss|dr|rev)\.?$/i;
const plainName = (word) => /^(?!.*\p{Default_Ignorable_Code_Point})\p{L}[\p{L}'’-]{0,19}\.?$/u.exec(word || "")?.[0] || "";
export function firstName(lead) {
  const [first, ...rest] = (lead?.name || "").trim().split(/\s+/);
  if (!TITLE.test(first)) return plainName(first);
  return rest.length === 1 && plainName(rest[0]) ? `${first} ${rest[0]}` : plainName(rest[0]);
}
export const sentences = (t) => t.replace(/\bno\. ?(?=[1-3]\b)/g, "number ").split(/[.!?;\n]+|\s[-–—]+\s/).map(bare).filter(Boolean);
const wordCount = (s) => (s ? s.split(" ").length : 0);
const all = (part) => new RegExp(`^(?:${part})$`);

// A phone's reaction to a message ("Liked "We have openings...""). Null when it isn't one.
export function tapback(text) {
  const m = /^\s*(liked|loved|emphasized|disliked|laughed at|questioned)\s+["“]([\s\S]*)/i.exec(text);
  return m && { agrees: /^(liked|loved)$/i.test(m[1]) && /reply yes to confirm/i.test(m[2]) };
}

// ---- short answers

const WELL_WISHES = "appreciate (?:it|you)|(?:you )?have an? (?:great|good|nice|blessed) (?:day|evening|night|one|weekend)";
const YES = all("(?:(?:yes|y|yep|yeah|yup|ya|ok|okay|k|sure|alright|perfect|great|good|correct|confirm|confirmed|si|absolutely|definitely"
  + "|cool|awesome|bet|gracias|go ahead|sounds (?:good|great|perfect)|looks good|works|(?:that|it) (?:works|is (?:good|fine|great|perfect))|(?:that|it) (?:will|would) (?:work|do|be (?:fine|great|good|perfect))|do it|go for it|lock (?:it|me|us) in|lets do it|book it|book me|please do"
  + "|sure thing|affirmative|10 4|i confirm|that (?:time|day) (?:works|is (?:good|fine|great|perfect))|that sounds (?:good|great|perfect|fine)|(?:i|we) will be (?:here|home|there|ready)|see (?:you|ya)(?: (?:then|there|soon))?|(?:yes|yeah) lord|and|so much|very much|a lot"
  + "|please|thanks|thank you|maam|ma am|sir|that one|that time|(?:for|to|with) (?:me|us)|por favor|" + WELL_WISHES + ")(?: |$))+");
export const isYes = (t) => wordCount(bare(t)) <= 8 && YES.test(bare(t)) && !THANKS_ONLY.test(bare(t));
const THANKS_ONLY = all("(?:(?:" + WELL_WISHES + "|please|thanks|thank you|gracias|maam|sir|that time|so much|very much|a lot|lord|and|for me|for us|(?:i|we) will be (?:here|home|there|ready))(?: |$))+");

const NO_ALONE = all("(?:(?:yes|yeah|ok|okay|well|actually|sorry) (?=cancel|never mind|not that one))*(?:no|nope|nah|not that one|cancel|never mind)(?: (?:no|nope|cancel|never mind|sir|maam|ma am|thanks|thank you|gracias|please|that|it|not that one|that one))*");
const NO_BECAUSE = /^(?:no|nope|nah)\b.*\b(?:too (?:early|late|soon)|not (?:good|work|that)|bad)\b/;
export const isNo = (t) => NO_ALONE.test(bare(t)) || (wordCount(bare(t)) <= 8 && NO_BECAUSE.test(bare(t)));

const THANKS = all("(?:(?:yes|yeah|yep|ok|okay|k|alright|cool|great|perfect|awesome|good|sounds good|got it|thanks|gracias|muchas gracias|thank you|thank ya|so much|very much|again|appreciate (?:it|you)|will do|bye"
  + "|see (?:you|ya)(?: (?:then|soon|there|later|today|tomorrow|[a-z]+day))?|(?:you )?have a (?:great|good|nice|blessed) (?:day|evening|night|one|weekend)|you too|all|both|and|sir|maam|riley)(?: |$))+");
export const isThanks = (t) => wordCount(bare(t)) <= 12 && THANKS.test(bare(t));

// "Yes tuesday at 10 is good" to "Book Tue, Nov 10, 10:00 AM?": every word is agreement or that same time.
// said: how that time can be written, as a pattern.
export const agreesTo = (t, said) => !isQuestion(t) && onlyNamesTime(bare(t), said);
// "Will 10 work?", "is tuesday at 10 good": about that same time, but asking rather than agreeing.
export const questionsTime = (t, said) => isQuestion(t) && onlyNamesTime(bare(t).replace(/^(?:(?:so|ok|and|hey|will|would|is|does|do|can you do|could you do) )+/, ""), said);
function onlyNamesTime(s, said) {
  if (wordCount(s) > 14) return false;
  const time = new RegExp(`\\b(?:${said.hour})\\b`);
  if (!time.test(s) && !(/^(?:yes|yeah|yep|yup|ok|okay|sure)\b/.test(s) && new RegExp(`\\b(?:${said.day})\\b`).test(s))) return false;
  const left = s.replace(new RegExp(`\\b(?:${said.day}|${said.hour})\\b`, "g"), " ")
    .replace(/\b(?:i|we) will be (?:here|home|there|ready)\b/g, " ").replace(/\b(?:at|on|the|is|it|this|that|will|be|for|me|us|good|fine|great|perfect|best|works?|sounds|with)\b/g, " ").replace(/ +/g, " ").trim();
  return !left || YES.test(left);
}

// ---- R3: stops. A stop is a whole sentence that says nothing else once the filler is gone.

const STOP_FILLER = "please|ok|okay|yes|no(?! (?:more|mas|me|quiero|texts?|messages|calls|phone))|just|hey|now|thanks|thank you|already|i said|and|anymore|any more|again|ever|immediately|right now|por favor|i (?:have |already )*(?:told|asked) you(?: to| already)?|nah|nope|dude|bro|man|omg|oh|seriously|kindly|could you|i would like you to|can you|will you|would you|you need to|i want you to|i need you to|asap";
const US = "(?:me|us|this number|this phone|my number|my phone)";
const ING = "(?:text|messag|call|contact|bother|harass|spamm|send|bugg|annoy)ing";
const TEXTS = "(?:text messages|texts?|messages?|msgs|texting|messaging|sms)";
const MESSAGES = `(?:${TEXTS}|calls)`;
const MY_NUMBER = "(?:me|us|my (?:name|number) and (?:name|number|info)|(?:my|this|our) (?:(?:phone |cell )?number|name|info|information|phone|cell))";
const ANY_MORE = "(?:any more|anymore|no more|any|no|more|your|these|the|all)";
const STOP_WORD = "(?:stop|stop all|unsubscribe|opt out|opting out|alto|parar)(?: (?:it|this|stop|all of it))*";
const STOP_AT_US = [
  `(?:stop|quit) ${ING}(?: (?:and|or) ${ING})?(?: (?:to )?${US})?(?: (?:these|this|them|those|stuff))?(?: ${MESSAGES})?`,
  `(?:stop|quit) (?:all )?(?:of )?(?:this|the|these|your) ${ING}`, "do not (?:text|message) here",
  `(?:i (?:would like|want|need|wish) to )?(?:stop|quit) (?:receiving|getting) (?:${ANY_MORE} ){0,2}(?:of )?(?:these |your )?${MESSAGES}(?: from you)?`,
  `(?:stop|quit|end) (?:with |w )?(?:the |these |those |all |all the |all these |your |any )?${MESSAGES}`,
  // Not "no calls": that says how they want to be reached.
  `(?:no more|no) (?:of )?(?:the |these |those |all |all the |all these |your |any )?${TEXTS}(?: from you)?`,
  `how (?:do|can|would) (?:i|we) (?:unsubscribe|opt out|get off (?:this|your|the) (?:\\w+ )?list|stop (?:getting )?(?:these|the|your|this) ${TEXTS})(?: from (?:this|these|you))?`,
  `(?:i (?:would like|want|need|wish) to )?(?:unsubscribe|opt out|opt me out|be removed)(?: ${US})?(?: (?:from|of|to) (?:this|these|all|all this|your (?:list|texts|messages)|the list|these texts|these messages))?`,
  `(?:remove|delete|lose|erase) ${MY_NUMBER}(?: (?:from|off|off of) (?:this|your|the|all|these) ?(?:list|lists|texts|messages|system)?)?`,
  `(?:take|get|scratch|remove) ${MY_NUMBER} (?:off|off of|out of|from) (?:this|these|(?:of )?(?:your|the|this|that) (?:\\w+ )?list|your (?:texts|messages|phone))`,
  `(?=.*\\b(?:text|message|contact|bother)\\b)(?:do not|never)(?: (?:you|ever|never|even|again))* (?:(?:call|text|message|contact|bother)(?: (?:or|and) )?){1,3} ${US}(?: back)?`,
  `(?:do not|never)(?: (?:you|ever|never))* send (?:me |us )?${ANY_MORE}?(?: of)?(?: (?:these|your|those))? ?${TEXTS}(?: from you)?`,
  `(?:stop|quit) (?:blowing|filling|lighting|clogging) up my (?:phone|inbox)(?: with (?:(?:these|your|all) )*${TEXTS})?`, "quit (?:it|this)", "cease and desist", `no (?:more )?(?:texting|messaging)(?: ${US})?`, `(?:i am )?not interested in (?:your|these|the|any) ${TEXTS}`, "(?:remove|take me|take us) (?:from|off) list", "(?:i want )?(?:off|out)(?: of)? (?:your list|(?:these|your) texts)", `(?:how (?:do|can|would) (?:i|we) )?make (?:these|the|your) ${TEXTS} stop`, "block (?:me|my number|this number)", "i do not want to hear from you",
  `take ${MY_NUMBER} out of (?:your|the|this) (?:\\w+ )?(?:system|phone|computer|database)`, "take (?:my|this) (?:\\w+ )?number off", "i want off(?: of)? (?:this|your|the) list", "cancel (?:all |the |these |your )*(?:texts|messages)", `i do not want to be (?:texted|contacted|messaged)`,
  `(?:i |we )?do not (?:want|need) (?:to get |to receive |to be getting )?(?:${ANY_MORE} ){0,2}(?:of )?(?:these |your )?${TEXTS}(?: from you)?`,
  "leave (?:me|us|this number) (?:the \\w+ )?alone", `(?:put|add) ${MY_NUMBER} (?:on|to) (?:your|the) (?:do not call|no call) list`, `(?:i am|we are|(?:my|this) (?:\\w+ )?number is)(?: already)? on (?:your|the|a) (?:\\w+ )?(?:do not call|no call) (?:list|registry)`, "(?:fuck|piss|bug|buzz|screw|f) off", "go away", "get lost", "no mas (?:mensajes|textos)", "(?:ya )?no (?:quiero|me (?:manden?|envien?))(?: (?:mas|recibir|estos|sus))* (?:mensajes|textos)", "(?:ya )?no me (?:(?:escriban?|contacten?)(?: mas)?|llamen? mas)", "dejen? de (?:mandarme|enviarme|escribirme|molestar(?:me)?)(?: (?:mensajes|textos))?",
].join("|");
const STOP_SENTENCE = all(`(?:you (?:guys |all |people )?)?(?:${STOP_WORD}|${STOP_AT_US})(?: no more)?(?: you(?: guys| all| people)?(?: (?:\\w+ )?(?:scammers?|spammers?|crooks?|idiots?|jerks?|assholes?|creeps?))?)?(?: or (?:else|(?:ill|i will|i am going to) (?:report|block|sue|call)(?: \\w+){0,4}))?`);
const STOP_ALONE = all(`(?:${STOP_WORD}|quit|end|cancel|remove)(?: ${STOP_WORD})?`); // "end" and "cancel" only as the whole message
const LEADING = new RegExp(`^(?:${STOP_FILLER}) `);
const TRAILING = new RegExp(` (?:${STOP_FILLER})$`);
const TAKEN_BACK = /\b(wait|oops|sorry|never mind|did not mean|meant|actually|ignore|keep (me|texting|going|sending)|do not stop|still (want|need)|wrong person)\b/;
const STILL_WANTS = /\b(keep (me|texting|going|sending)|do not stop|still (want|need))\b/;
const OTHER_CHANNEL = /\b(call|text|email|e mail|message) (me|us)\b|\binstead\b|\b(text|texts|texting|email|calls?) (only|is (fine|ok|okay|better|good|best))\b|\b(just|only) (text|call|email)\b/;

function trimStop(s, agentName) {
  let out = s.replace(/\b(?:fucking?|freaking?|goddamn|damn(?:ed)?)\b ?/g, "").trim();
  const name = bare(normalize(agentName));
  if (name) out = out.replace(new RegExp(`^${name} | ${name}$`, "g"), "");
  for (let before = ""; before !== out;) {
    before = out;
    out = out.replace(LEADING, "").replace(TRAILING, "");
  }
  return out;
}
// "Do not text again": without "again" it may only be about how to reach them.
const NOT_AGAIN = /^(?:please )?(?:do not|never)(?: ever)? (?:text|message)(?: here)? (?:again|anymore|any more)(?: please)?$/;
const isStopSentence = (s, agentName) => NOT_AGAIN.test(s) || STOP_SENTENCE.test(trimStop(s, agentName));
const stopsUs = (s, agentName) => wordCount(s) <= 10 && (isStopSentence(s, agentName) || reasonThenStop(s, agentName));

// "Not interested stop texting", "wrong number quit messaging me": why, and then the stop, without a full stop between.
const REASON_WORDS = all("(?:fuck|piss|screw|f) (?:off|you)|go to hell|shut up|do me a favor|no more|i hate (?:these|this|your|getting (?:these|your))(?: (?:text|message)s?)?|(?:i |we )?do not (?:own|have) a (?:house|home|roof)|(?:quit|stop|enough)(?: it| already)?|(?:is )?this (?:is )?(?:a )?(?:scam|spam)|(?:(?:i|we) )?(?:already )?(?:(?:sold|moved out of) (?:the|my|our|that) (?:house|home|place)|sold it|moved|do not (?:live there|own (?:it|the house|that house)|need (?:it|you|this|a roof|anything)))(?: (?:anymore|any more|already|now))?|(?:it is |it got |i |we )?already fixed(?: it)?|(?:i|we|my \\w+) (?:already |just )?(?:handled|fixed|got|took care of) it|(?:you )?(?:have |got )?(?:the )?wrong (?:number|person)|(?:i am |this is )?(?:just )?(?:not (?:the |a )?(?:home ?)?owner|not my (?:house|home|roof|place)|(?:a )?rent(?:er|ing))|(?:i|we) (?:just |only )?rent|(?:i |we )?(?:never|did not) (?:sign(?:ed)? up|ask(?:ed)?)(?: for (?:this|these|any of this|it))?");
const isReason = (s) => REASON_WORDS.test(s) || isClearNo(s) || isWrongNumber(s, "") || asksWho(s);
function reasonThenStop(s, agentName) {
  const said = s.split(" ");
  for (let i = 1; i < said.length; i++) {
    const [first, second] = [said.slice(0, i).join(" "), said.slice(i).join(" ")];
    if (isStopSentence(second, agentName) && [first.replace(/ (?:so|and|please|just)$/, ""), trimStop(first, agentName)].some(isReason)) return true;
    // "Stop not interested", "stop texting me i found someone". Not "stop, never mind", which takes it back.
    if (isStopSentence(first, agentName) && isReason(second) && !/\bnever mind\b|\bwrong person\b/.test(second)) return true;
  }
  return false;
}

// "My husband handled it, stop messaging us": a short remark, a comma, and the stop.
const REMARK_NOT_WHY = /\b(?:if|when|unless|until|before|after|he|she|they|him|her|them|tell|told|come|visit|works?|today|tomorrow|[a-z]+days?)\b|\d/;
function commaThenStop(s, agentName) {
  const at = s.lastIndexOf(",");
  if (at < 0 || wordCount(bare(s)) > 10) return false;
  const [why, stop] = [bare(s.slice(0, at)), bare(s.slice(at))];
  return /^(?:(?:please|just|so|now) )*(?:stop|quit|unsubscribe)\b/.test(stop) && isStopSentence(stop, agentName)
    && !REMARK_NOT_WHY.test(why) && !TAKEN_BACK.test(why) && !OTHER_CHANNEL.test(why) && !isQuestion(why);
}

// "Stop" belongs to what came before it: "the drip will not ever / stop", "we live by the bus / stop".
// The line must be unfinished. "I'll call when it rains", "we close on the first" and "i wish i could" are whole.
const WET_THING = "(?:it|this|that|(?:(?:the|this|that|my|our|all|these|of) )+(?:leaks|drips|rains|storms|(?:(?!(?:next|last|first|other)\\b)\\w+ )?(?:leak(?:ing)?|drip(?:ping)?|rain(?:ing)?|water|storm|noise|flood(?:ing)?|wind)))";
const WILL_NOT_YET = new RegExp(`(?<!\\b(?:i|we) )\\b(?:(?:will|would|do|does|did|can|could|should|must|is|are|was|has|have|may|might) not|never)(?: (?:ever|even|just|really|fully|completely|quite|yet|entirely|totally|all the way|going to|about to))+$`
  + `|\\b${WET_THING} (?:will|would|should|must|could)$|\\b(?:will|would|does|did|do|can|could) ${WET_THING} (?:ever|just|finally)$`
  + `|(?:\\b(?:make|makes|making|let|when will|when does|how soon will|wish|hope)|\\b(?:until|till|when|once)(?! (?:\\w+ ){1,3}storms?$)|\\bget(?! (?:it|this|that)$)|^(?:will|would|does|can)) ${WET_THING}$`);
const THE_KIND = "(?:(?:the|a|an|that|this|our|my|old|school|city|next|first|last|second|third) )+";
const KIND_OF_STOP = new RegExp(`\\b(?:at|near|past|behind|beside|around|across from|next to|close to|(?:houses?|doors?|blocks?|down|up|street|away) from|(?:left|right|turn|just|go|is|house|home|place|driveway|street|road) (?:before|after)|(?<!\\b(?:hit|over) )by|(?:has|is|are)(?= an? )) ${THE_KIND}(?:bus|train|rest|pit|tram|trolley|subway|shuttle)$`
  + `|\\b(?:at|past) ${THE_KIND}(?:truck|traffic)$`
  // "On the first", "by the third" and "you are the last" are whole.
  + "|\\b(?:\\d|two|three|four|five|all) ?way$|\\b(?:the|our|my|your) (?:very )?next$|\\b(?:at|near|past|(?:live|lives|house|home|place|street|is|right|just) by) (?:the|our|my|your) (?:very )?(?:last|first|second|third|only)$|\\ba (?:full|complete|sudden|dead|abrupt|hard|short|quick)$");
const goesOn = (before, line) => new RegExp(`^(?:ever |just |finally )?stop\\b(?! (?:${ING}|${MESSAGES}|all|the|these|those|sending|getting)\\b)`).test(line)
  && (WILL_NOT_YET.test(bare(before)) || (line.startsWith("stop") && KIND_OF_STOP.test(bare(before))));

// A line of its own is a sentence of its own, unless the line break falls in the middle of one ("can you stop / by tomorrow").
const lines = (text) => String(text ?? "").split(/[\r\n]+/).map(normalize).filter(Boolean)
  .reduce((all, line) => (all && !/[.!?,;]$/.test(all) && !goesOn(all, line) && !/(?:^| )(?:not|never|to|the|a|and|or|(?:make|let|get) it)$/.test(all) && !/^(?:by|in|over|at|on|past|the|a|my|to|from|texting|messaging|calling|for)\b/.test(line) ? `${all}. ${line}` : `${all} ${line}`.trim()), "");

// cancelIsStop: false while a visit or a confirm prompt is open, where "cancel" means that instead.
export function isClearStop(text, { cancelIsStop = true, agentName = "" } = {}) {
  const t = lines(text);
  const whole = bare(t);
  if (wordCount(whole) <= 8) {
    const said = trimStop(whole, agentName);
    if (STOP_ALONE.test(said)) return cancelIsStop || !said.startsWith("cancel");
  }
  if (commaThenStop(t, agentName)) return true;
  const parts = sentences(t);
  for (const i of new Set([0, parts.length - 1])) {
    if (!parts[i] || !stopsUs(parts[i], agentName)) continue;
    const rest = parts.filter((_, j) => j !== i).join(" . ");
    // "Don't call me. Just text me." is a preference; "Stop. Oh wait." is taken back ("Wrong person. Stop" isn't).
    if (!TAKEN_BACK.test(parts.slice(i + 1).join(" . ")) && !STILL_WANTS.test(rest) && !OTHER_CHANNEL.test(rest)) return true;
  }
  return false;
}

const ABOUT_STOPPING = [
  // Short, and about our messages in a way nothing above was sure of.
  /^(?=\S+(?: \S+){0,8} ?$)(?=.*\b(?:do not|no|never|quit|enough|not interested in|if you|told you)\b(?: (?!get|got|receive|see)\w+){0,3} (?:text|texts|texting|message|messages|messaging)\b)(?!.*\b(?:call|he|she|they|him|her|them|my (?:husband|wife|son|daughter|mom|dad|landlord|tenants?))\b)/,
  // "This texting mess has got to stop", "quit it with my phone".
  /^(?=(?:\S+ ){0,11}\S+$)(?=.*\b(?:texts?|texting|messages?|messaging|phone)\b)(?=.*(?<!\bnot |\bnever |\byou )\b(?:stop|quit)\b(?! (?:by|in|over|at|on|past|leak\w*|work\w*)\b))(?!.*\b(?:leak\w*|water|rain\w*|drip\w*|he|she|they|him|her|them|other|roofers?|company|my phone quit|quit my job|(?:text|message|call|phone) me (?:when|before|if|after))\b)/,
  /\btake (?:me|us) off$/, /\bblocking you\b/, /\b(?:tired|sick) of (?:these|your|the|getting) (?:\w+ )?(?:texts|messages)\b/, /\bblowing (?:me|my phone) up\b/, /\byou(?: \w+){0,3} to (?:stop|quit) texting\b/,
  new RegExp(`\\byou (?:all |guys )?to (?:stop|quit) ${ING}\\b`), /^(?!.*\b(?:not|to|the|a|leak\w*|rain\w*|water|drip\w*|it|bus|truck|next|last|first|pit|rest|then|before|you|they|he|she) stop$)(?:\w+ ){1,7}stop$/, // "enough of this, stop"
  new RegExp(`(?<!will not |never |not |to )\\b(?:stop|quit) (?:\\w+ )?${ING}\\b`),
  /\b(?:tell|ask|get) (?:him|her|them)\b.*\b(?:stop|quit) (?:text|call|messag)ing\b/,
  // "You can stop now", "im not a customer quit it". Not "how do i stop it" or "the leak will not quit it".
  /^(?:(?:ok|okay|well|so|and|thanks|no|please|hey) )*you (?:can|could|may) (?:just )?(?:stop|quit)(?: (?:now|it|this|already|please|any ?time))*$/, /^(?!.*\b(?:not|never|to|can|could|will|would|make|leak\w*|rain\w*|water|drip\w*|noise|he|she|they) (?:\w+ )?(?:stop|quit) (?:it|this)$)(?:\w+ ){1,7}(?:stop|quit) (?:it|this)$/,
  /^(?:please |ok |no )*(?:stop|opt out)\b(?! (?:by|in|over|at|on|past|the|water|leak\w*|it from|a|my|sign)\b)/,
  /\b(?:said|say|that|meant|saying|i) (?:to )?stop\b(?! (?:by|in|over|at|the|it|water|leak\w*|sign|a|my)\b)/,
  /\bunsubscribe\b/, /\bno more (?:\w+ ){0,2}(?:texts|messages)\b/, /\b(?:do not|never) (?:want|need|send) (?:\w+ ){0,3}(?:texts?|messages?)\b/, /^(?:(?:please|just) )*do not text(?: please)?$/, /\boff (?:of )?(?:this|your|the) (?:\w+ )?list\b/, /\bdo not call list\b/, /(?<!they )\bkeep (?:texting|messaging|sending|calling) (?:me|us)\b/,
  /\b(?:do not|never) (?:\w+ ){0,2}(?:text|message|contact) (?:me|us)\b/, /\btake me off this\b/, /\bno mas mensajes\b/,
];
// raw: the same as typed. "it leaks when it rains STOP": the capitals say that it is a word of its own,
// and so does a line of its own above the rest.
export function isUnclearStop(t, raw = "") {
  const before = / stop$/.test(bare(t)) && bare(t).slice(0, -5);
  return !(before && goesOn(before, "stop")) && (/[a-z][^A-Z]* STOP[.!]*\s*$|^\s*stop[.!]*\s*[\r\n]/.test(raw.replace(/^\s*STOP/, "stop")) || ABOUT_STOPPING.some((rx) => rx.test(bare(t))));
}

// "Don't call me, just text": how they want to be reached, not a stop.
export function isContactPreference(t) {
  const s = bare(t);
  return /(?<!you |they |he |she )\b(?:do not|never|can not) (?:call|phone|ring)\b(?! (?:it a|the|list)\b)/.test(s)
    || (/\b(?:do not|no) text/.test(s) && /\bcall\b/.test(s)) || new RegExp(NO_CALL.source).test(s) || /^(?:(?:please|ok|just) )*no (?:more )?(?:phone )?calls(?: (?:please|thanks|ever|at all|at work))*$/.test(s)
    || /\b(?:just |only )?(?:email|text|message) me (?:instead|only)\b|\b(?:text|email|call) only\b|\b(?:text|texting|email) is better\b|\btexting is (?:fine|best|better|easier|easiest|good)\b|\b(?:rather|prefer) not (?:to )?(?:(?:get|have|receive|take|do) )?(?:any )?(?:phone )?calls?\b|\bonly (?:text|email) me\b|\bi prefer (?:a |to )?(?:text|email)/.test(s)
    || /\bdo not (?:text|message) me (?:before|after|at|while|when|until|in the)\b/.test(s);
}

// ---- R4: wrong number, who is this

// "I put the wrong number on the form, my cell is..."
// The US phone numbers in a message, as +1XXXXXXXXXX, and a number the way people write it.
export const phonesIn = (raw) => [...new Set([...String(raw).matchAll(/(?<![\d-])(?:\+?1[\s.-]*)?\(?([2-9]\d{2})\)?[\s.-]*(\d{3})[\s.-]*(\d{4})(?![\d-])/g)].map((m) => `+1${m[1]}${m[2]}${m[3]}`))];
export const showPhone = (phone) => String(phone).replace(/^\s*(?:\+?1)?\D*(\d{3})\D*(\d{3})\D*(\d{4})\s*$/, "($1) $2-$3");
export const isCorrection = (t) => /\b(?:put|gave|entered|typed|wrote|left)\b.*\bwrong (?:number|address|phone|email|name)\b|^(?:sorry |oops )?wrong address\b|\bwrong (?:number|address|phone|email|name) on (?:the|my|file)\b|\bmy (?:\w+ )?(?:number|address|email) is wrong\b/.test(bare(t))
  && !/\bgave me\b/.test(t) || NEW_DETAILS.some((rx) => rx.test(bare(t)));
const DETAIL = "(?:(?:phone |cell |email |street |home )?(?:number|address|email|zip|cell))";
const NEW_DETAILS = [
  `\\b(?:my|our|the|that|this) (?:old )?${DETAIL}(?: (?:on|in|i|we|you|the|this|that|my|form|file|request|gave|have|got|put|typed|entered))* (?:is|was|has) (?:wrong|incorrect|not right|not correct|changed|old|different|a typo|no good|disconnected)\\b`,
  `\\b(?:my|our) ${DETAIL}(?: (?:just|has|recently|already))* changed\\b`,
  `\\b(?:typed|put|gave|entered|wrote|got)(?: you)? (?:my|the) ${DETAIL}(?: in| down)? wrong\\b`,
  `\\b(?:change|update|fix|correct) (?:my|the|our) ${DETAIL}\\b`, `\\b(?:that|this|it|which) (?:is|was) (?:my|our|an|the) old ${DETAIL}\\b`, `\\b(?:put|gave|entered|typed|wrote|left)(?: you)?(?: in| down)? (?:my|our|an|the) old ${DETAIL}\\b`,
  `\\buse (?:this|that|my other|the other|my new|this other) ${DETAIL}\\b(?! (?:if|when|for my)\\b)`, `\\b(?:my|our|the) new ${DETAIL} is\\b`, `^(?:sorry |oops |oh )*wrong (?:number|phone|cell) (?:on (?:there|here|it)|.*\\buse)\\b`, `\\b(?:got|have) a (?:new|different) ${DETAIL}\\b`,
].map((rx) => new RegExp(rx));

const CONTACT_WORDS = "(?:contact|contacted|request|requested|reach out|reached out|ask|asked|sign up|signed up|fill|filled|text|texted|call|called|message|messaged)";
const WRONG_NUMBER = all(`(?:(?:lo siento|perdon|es|tiene|tienes|este es) )*(?:el )?numero equivocado|(?:(?:sorry|hey|hi|i think|i am sorry|no|um|uh|oh|ok|oops|yeah) )*(?:(?:(?:you|this|i|we) (?:have|got|is|reached|dialed|called|texted|had) )?(?:the |a )?wrong (?:number|person|guy|house)(?: sorry| here)?|wrong (?:form|page|website|site|company)(?: sorry)?(?: (?:i|we) (?:was|were|am|are) looking for (?:an? )?(?!\\w*roof)\\w+)?`
  + `|(?:this is )?not (?:me|mine|my request)|i (?:never|did not) ${CONTACT_WORDS}(?: (?:for|to|out|up))*(?: (?:you|this|anything|any of this|anybody|anyone|a roofer|it|that|any forms?|a form))*(?: (?:out|in))?)`);
export function isWrongNumber(t, firstName) {
  const s = bare(t);
  const name = bare(normalize(firstName));
  if (name && new RegExp(`^(?:sorry |hi |no )*(?:this is not|i am not) ${name}$`).test(s)) return true;
  return wordCount(s) <= 9 && WRONG_NUMBER.test(s);
}

export const asksWho = (t) => wordCount(bare(t)) <= 7
  && /^(?:(?:hey|hi|hello|ok|um|sorry|wait) )*(?:who (?:is|are|dis)\b(?: (?:this|you|dis))?(?: (?:texting|with|please|calling).*)?|who (?:is )?(?:texting|messaging|calling)(?: me)?|who am i (?:talking|speaking|texting) (?:to|with)|what is your name)$/.test(bare(t));

// ---- R5: a clear no

const SOMEONE = "(?:someone|somebody|another (?:company|roofer|guy|contractor)|(?:a|our) (?:different )?(?:roofer|company|guy|contractor))(?: else)?";
const CLEAR_NO = all("(?:(?:sorry|ok|hey|hi|no|nah|nope|actually|yeah|thanks|thank you|but|well) )*(?:(?:"
  + "(?:i am |we are )?(?:not interested|no longer interested|all set)|no thanks|no thank you|no gracias|never mind|(?:i am |we are )good(?: now| here)?|(?:i |we )?changed (?:my|our) minds?"
  + `|(?:i |we )?(?:already |have |just |decided (?:to )?)*(?:go with|went with|found|hired|have|got|chose|using|going with) ${SOMEONE}`
  + "|(?:i |we )?(?:already |have |just )*(?:(?:got|had|have) (?:it|this) (?:fixed|done|handled|taken care of|repaired|figured out|worked out)|fixed it)"
  + "|(?:it is |it got )?(?:already )?(?:fixed|handled|taken care of)|(?:i |we )?decided not to(?: do it)?"
  + "|(?:i |we )?(?:do not|no longer) need (?:it|you|this|that|anything|the (?:visit|estimate|appointment))(?: any ?more(?: (?:(?:because|since|cause) )?(?:i am|we are) (?:moving|selling)(?: (?:it|out|the house))?)?)?"
  + "|(?:never mind|no|no thanks) (?:i|we) (?:will|am going to|are going to) (?:just )?(?:call|shop|look|ask) around"
  + ")(?: (?:already|now|then|anymore|any more|thanks|thank you|sorry|anyway|though|for your time|please|but|because|and|since))*(?: |$))+");
export const isClearNo = (t) => wordCount(bare(t)) <= 10 && CLEAR_NO.test(bare(t));

// ---- R6: emergencies

const ROOM = "(?:kitchen|bedrooms?|bathroom|living room|dining room|den|hallway|hall|attic|garage|basement|laundry room|house|home|trailer|room|closet|office|crawl space)";
const MOVING = "(?:coming|comes|pouring|pours|running|dripping|drips|gushing|leaking|falling|streaming|spraying|shooting|squirting|seeping|trickling|blowing|flowing|rushing|raining)";
const FAILING = "(?:dripping|drips|leaking|leaks|sagging|sags|bulging|bowing|caving|caved|collaps\\w+|pooch\\w*|ballooning|belly|bellying|fell|falling|fallen|came down|come down|coming down|gave way|gave out|bulge|bubble|bubbling|dropping|dropped|swelling|opened up|split open|busted open)";
const TREE = "(?:trees?|limbs?|branch|branches|(?:oak|pine|maple|pecan|poplar|cedar|elm|magnolia|sweetgum)(?! (?:st|street|rd|road|dr|drive|ln|lane|ave|ct|grove|needles?|straw|cones?|siding|boards?|shakes?|shingles?|wood|planks?|beams?|floors?|trim|deck\\w*|roof)\\b))";
const HOUSE_PART = "(?:ceilings?|lights?|light fixtures?|roof|walls?|attic|floor|window|fixture|vent|fan|chimney|skylight)";
// "It" is the water when it comes through or into the house: "its pouring in now".
const IT = "\\bit (?:is |has |just |still |really |now |started |starting |keeps |back )*";
// Not "house" or "garage" by itself: water running over those can be on the outside.
const INSIDE_FLOOR = "(?:floors?|carpets?|rugs?|hardwoods?|linoleum|kitchen|bed ?rooms?|bathroom|living room|dining room|den|hallway|hall|laundry room|closet)";
const LIKE_A_TAP = "(?:\\b(?:like|as) niag\\w+(?: falls)?|\\b(?<!\\b(?:would|i|we|you|they|also) )like (?:(?:someone|somebody) (?:left|turned on) )?(?:a|an|the) (?:\\w+ )?(?:faucet|spigot|fire hose|fire hydrant|hydrant|shower(?! (?:in|into|from|on) (?:\\w+ ){1,2}bathroom)|water ?fall|river|creek|fountain|sprinkler)(?! (?:rocks?|stones?|beds?|birch|look|colou?r|tiles?|curtain|stall|wall|surround|feature)\\b))";
// A water stain, a water line and the noise of the rain are not water on the move.
const NOT_ITSELF = "(?:stain\\w*|spots?|marks?|rings?|streaks?|damage\\w*|lines?|pipes?|hoses?|noises?|sounds?|heater|tank|meter|main|barrel)";
const AND_NOW = "(?:(?:and|now|still|just|also|it|is|so|but|because|then|already|again) )*";
const some = (n) => `(?: \\w+){0,${n}}`;
const SURE = [
  `\\bceilings?${some(4)} (?:pouring|gushing|spewing|spraying|raining|leaking|dripping) (?:rain ?)?water\\b`,
  `\\bwater${some(3)} (?:${MOVING}|gushing)${some(6)} (?:into|inside) (?:the|my|our) (?:\\w+ )?(?:${ROOM}|ceiling|walls?)\\b`,
  `\\bwater${some(3)} (?:spilling|spewing)${some(4)} (?:lights?|sockets?|outlets?|fixtures?|fan|ceiling|walls?|vents?)\\b`,
  // Where nothing says that it runs, a stream from a fan or a vent may be air.
  "\\b(?<!\\b(?:air|we|i|you|they|he|she|video|live) )streams? (?:is )?(?:coming|running|pouring) (?:out|down|through|from)(?: of| from)? (?:(?:the|my|our) )?(?:\\w+ )?(?:ceiling|attic|lights?|fixture|vents?|walls?|stairs|skylight)\\b",
  "\\b(?<!\\b(?:air|we|i|you|they|he|she|video|live) )streams? (?:out|down|through|from)(?: of| from)? (?:(?:the|my|our) )?(?:\\w+ )?(?:ceiling|attic|lights?|fixture|walls?|stairs|skylight)\\b(?! (?:fan|vent)s?\\b)",
  // Water going over the floor of a room, and a ceiling that runs like a tap.
  // "The leak is coming over the kitchen" and "going on the kitchen side" only say where it is.
  `(?<!\\b(?:stains?|spots?|marks?) from (?:(?:the|a) )?)\\b(?:water|rain|leak(?!(?: \\w+){0,2} (?:coming|comes)\\b))(?: (?!${NOT_ITSELF}\\b)\\w+){0,4} (?:${MOVING}|rolling|spilling|creeping|spreading|going(?! on\\b)) (?:all |right |clear )?(?:across|over|on|onto|along) (?:the|my|our) (?:\\w+ ){0,2}${INSIDE_FLOOR}\\b(?! (?:sides?|sinks?|faucet))`,
  `\\b${INSIDE_FLOOR}${some(2)} (?:water|rain) (?:is )?(?:${MOVING}|spreading) (?:all )?(?:across|over|on) it\\b`,
  `${LIKE_A_TAP}${some(3)} (?:out of|from|through|in|inside|into|down|on) (?:(?:the|my|our) )(?:\\w+ )?(?:${HOUSE_PART}|${ROOM})\\b`,
  `\\b(?:ceilings?|light fixtures?|lights?|roof|walls?|attic|skylight)${some(4)} ${LIKE_A_TAP}\\b`,
  "\\brivers? (?:is )?(?:coming|running|flowing|pouring) (?:down|through|out|out of|from) (?:the|my|our) (?:\\w+ )?(?:ceiling|attic|walls?|stairs|hallway|hall|kitchen|living room)\\b",
  `\\bniagara falls (?:is )?in (?:the|my|our) (?:\\w+ )?${ROOM}\\b`,
  `\\b(?:inch|inches|foot|feet) of (?:standing )?water (?:is )?(?:in|on|inside|across|all over) (?:the|my|our) (?:\\w+ )?(?:${ROOM}|floors?|carpet)\\b`,
  "\\b(?:buckets?|pots|pans|towels|bowls)(?: \\w+){0,8} (?:overflowing|filling up)\\b", "\\b(?:running|ran|run) out of (?:buckets|pots|pans|bowls)\\b",
  "\\b(leaking|dripping) \\1\\b", "\\b(?:bed|couch|sofa|tv|crib|table|desk|carpet|furniture|floor) (?:is |are )(?:getting |being )?(?:rained|dripped) on\\b",
  "\\b(?:it|this|that|whole thing) (?:is )?(?:(?:just|now|starting to|about to|fixing to|going to) )*(?:caving|cave|collapsing|giving way)\\b",
  `\\b(?:water|rain|drips?)${some(3)} ${MOVING}${some(2)} (?:in|into|inside|through|from|out|down)\\b`,
  `\\b${MOVING}${some(3)} water${some(2)} (?:from|out of|through|inside|into)\\b`,
  `${IT}(?:coming|pouring|running|dripping|gushing|leaking|streaming|raining)(?: right| straight| back| in| down| out)* (?:through|from) (?:(?:the|my|our|a) )?(?:\\w+ ){0,2}(?:${HOUSE_PART}|${ROOM})\\b`,
  `${IT}(?:coming|pouring|running|dripping|gushing|leaking|streaming)(?: right| straight)* (?:through|from|past) (?:the|my|our) (?:\\w+ ){1,3}(?:into|onto) (?:the|my|our) (?:\\w+ )?(?:${ROOM}|floor|carpet)\\b`, `${IT}(?:pouring|gushing|streaming)(?: right| straight)* through (?:the|my|our) (?:\\w+ )?(?:patch|tarp)\\b`,
  `(?<!\\b(?:air|light|sun\\w*|draft|cold|heat|wind|bugs|ants|bees|wasps|people|folks|customers|guests|kids|calls)(?: \\w+){0,2} )\\b(?:pouring|dripping|gushing|streaming) in (?:all )?(?:around|by|at|near|along|under|beside) (?:the|my|our) (?:\\w+ )?${HOUSE_PART}\\b`,
  `${IT}(?:pouring|dripping|gushing|leaking|streaming) in\\b`, `${IT}(?:coming|running|dripping|pouring) down (?:the|my|our) (?:\\w+ )?(?:walls?|stairs|lights?|chimney)\\b`,
  "\\bwater (?:just )?(?:keeps|kept)(?: on)? (?:coming|running|pouring)\\b", `${IT}getting (?:in|into|inside) (?:the|my|our) (?:\\w+ )?(?:${HOUSE_PART}|${ROOM})\\b`,
  `${IT}coming in(?:$| (?:now|again|bad|fast|right now|here|everywhere|through)\\b|(?: around| by| at)? (?:the|my|our) (?:\\w+ )?(?:${HOUSE_PART}|${ROOM})\\b)`,
  "\\b(?:soaked|wet|water|leak\\w*|poured|puddles?|buckets?|carpet|ceiling)\\b.*\\bstill (?:coming|pouring|dripping|running)\\b",
  "\\bcan not keep up with (?:(?:all|the|this|these|emptying|dumping|changing) ){0,3}(?:water|leak\\w*|drip\\w*|buckets?|pots|pans|towels|bowls)\\b", "\\b(?:buckets?|pots|pans|towels|water|leak\\w*)\\b.*\\bcan not keep up\\b", "\\b(?:buckets?|pots|pans|towels|bowls)(?: \\w+){0,2} (?:everywhere|all over|overflowing|filling up)\\b",
  "\\bwater ?falls?\\b(?! (?:feature|look|tiles?|rd|road|dr|drive|ln|lane|pool|countertop|in (?:the|my|our) (?:yard|back ?yard|pool|garden)))", "\\b(?:streams?|rivers?|sheets?) of water\\b",
  `\\b(?:ceilings?|sheetrock|drywall|plaster)${some(5)} (?:about|going|fixing|ready) to (?:give|come|fall|cave|collapse|bust|burst|drop|go)\\b`, "\\b(?:roof|house|porch)(?: \\w+){0,2} (?:about|going|fixing|ready) to (?:give way|cave|collapse|fall in|come down)\\b",
  "\\broof(?: \\w+){0,3} (?:peeled (?:back|off|up)|wide open)\\b", "\\b(?:peeled|rolled|blew)(?: \\w+){0,2} roof(?: \\w+)? (?:back|up)\\b", "\\b(?:roof|porch|chimney)(?: is| got| just)? (?:blew|blown|ripped|torn|tore|came|flew) (?:clean|right|completely|half|plumb|straight|partly|all) off\\b",
  "\\b(?:water|rain) (?:is|keeps) getting in\\b", "\\bwater (?:is )?(?:still )?(?:dripping|pouring|gushing)\\b", "\\bstill dripping\\b", "\\bwater (?:is )?all (?:in|on|over|through|down)\\b",
  `\\b(?:ceilings?|walls?)${some(6)} ${FAILING}\\b`, `\\blights?${some(4)} (?:dripping|leaking)\\b`,
  `\\b(?:ceiling|roof|light fixture)${some(4)} (?:water|rain)${some(2)} (?:${MOVING}|out)\\b`,
  `\\b(?:dripping|leaking|drips|pouring|raining|fell|falling|bulge|bubble)${some(4)} (?:ceilings?|light fixture|walls)\\b`,
  `\\b(?:raining|pouring)(?: rain| water)? (?:in|inside)(?: (?:the|my|our|here|this))?(?: ${ROOM}\\b|$| (?:here|through|bad))`,
  `\\bits? ?(?:is )?(?:raining|pouring) (?:in|inside) (?:my|our) `,
  `\\b${TREE}(?! (?:hang|rub|scrap|lean|grow|touch)\\w*)${some(5)} (?:on|through|into|onto|across|hit|split|took out)(?: top of)?${some(2)} (?:roof|porch|${ROOM})\\b(?! rub)`,
  `\\bholes?${some(3)} (?:roof|ceiling)\\b`, `\\b(?:roof|ceiling)${some(3)} holes?\\b`,
  "\\broof(?: \\w+){0,3} (?:lifted off|lifting off|flapping)\\b", "\\b(?:leaking|dripping) in (?:every|all the) \\w+\\b",
  "\\b(?:roof|porch|house|chimney)(?: \\w+){0,3} (?:blew off|blown off|caved|caving in|cave in|collaps\\w+|fell in|falling in|fell down|ripped off|torn off|tore off|came off|flew off|gone)\\b",
  "\\b(?:took|tore|ripped|blew)(?: \\w+){0,4} roof(?: \\w+)? off\\b", "\\b(?:sheetrock|drywall|plaster)(?: \\w+){0,2} (?:fell|falling|dropping|sagging|caved|coming down|came down)\\b", "\\b(?:sheetrock|drywall|plaster)(?: (?:is|and|just|now|still|wet|bubbling|bulging|soaked|started)){1,4} (?:dripping|leaking|pouring)\\b",
  "\\b(?:shingles?|roof|tin|metal)(?: \\w+){0,2} (?:blowing|flying|ripping|tearing|peeling) off\\b", "\\bblowing off right now\\b",
  "\\bflood(?:ing|ed)\\b(?! (?:with (?!(?:\\w+ )?(?:water|rain\\w*|sewage|mud|inches|feet))|at (?:work|the office|my job)|by (?!water|rain)))",
  `\\b(?:leak|leaks|leaking|leaked water|water|dripping)${some(3)} (?:bad|badly|everywhere|a lot|right now|all over|like crazy|heavily|nonstop|non stop)\\b`,
  `\\b(?:leak\\w*|water|drip\\w*|it)${some(3)} will not (?:(?:ever|even|just|seem to) )*(?:stop|quit)(?! (?:text|call|messag|send))\\b`, "\\bcan not (?:get it to stop|stop (?:it|the leak|the water|the leaking))\\b",
  "\\bemergency\\b(?! (?:rooms?|contacts?|exit|lights?|lines?|numbers?|brake|nurse|kit|fund|vehicle|vet|vets|veterinar\\w+|clinic|hospital|department|dept|responders?|shelter|doctor|services? (?:rd|road|st|street|dr|drive|ln|lane)))",
  // Water or a leak, a few words, and then where it comes in: "water is backing up under the shingles and coming in the bedroom".
  `\\b(?:water|rain|leak\\w*)\\b(?! ${NOT_ITSELF}\\b)(?: (?!(?:${NOT_ITSELF}|i|we|you|he|she|they|people|someone|somebody|who|guys?|crew)\\b)\\w+){0,10} (?:coming|pouring|dripping|running|raining) (?:in|into|inside|through) (?:(?:the|my|our) )?(?:\\w+ )?(?:${ROOM}|ceilings?|lights?)\\b`,
  // The same with nobody saying what: "coming through the light", "dripping in the bedroom", "dripping on the crib".
  `^${AND_NOW}(?:coming|pouring|dripping|running|leaking|raining|gushing|streaming)(?: right| straight| in| down| out)* (?:through|out of|from) (?:(?:the|my|our|a) )?(?:\\w+ ){0,2}(?:ceilings?|lights?|light fixtures?|fixture)\\b(?! tubes?)`,
  `^${AND_NOW}(?:coming|pouring|gushing|streaming)(?: right| straight| in| down)* through (?:(?:the|my|our|a) )?(?:roof|walls?|attic|skylight|vent|chimney)\\b`,
  `^${AND_NOW}(?:dripping|pouring|raining|gushing) (?:in|into|inside) (?:(?:the|my|our) )?(?:\\w+ )?${ROOM}\\b`,
  "\\b(?:dripping|leaking|pouring) (?:(?:right|all|down|straight) )*(?:on|onto|over|into)(?: top of)? (?:(?:the|my|our|her|his|a) )?(?:\\w+ ){0,2}(?:beds?|crib|couch|sofa|tv|computer|carpet|mattress|kids?|baby|breaker|fuse box|panel|outlets?)\\b(?! of)",
  "\\b(?:leak\\w*|water|drip\\w*|rain)(?: \\w+){0,3} (?:on|onto|over|above|into|in|by|near|next to)(?: top of)? (?:(?:the|my|our|a) )?(?:breaker|breaker box|fuse box|(?:electric\\w*|breaker|main) (?:panel|box))\\b",
  "\\b(?:lights?|globe|fixtures?|bulb)(?: (?!for\\b)\\w+){0,6} (?:has|have|had|got|with|is full of|full of|holding) (?:\\w+ )?water(?! (?:stain|spot|mark|ring|damage)\\w*)\\b",
  "\\b(?:ceilings?|lights?|walls?|sheetrock|drywall)(?: \\w+){0,6} (?:starting|starts|started|beginning|began) to (?:drip|leak|sag|cave|fall|bulge|bow|pour|come down)\\b",
  // Open to the sky.
  "\\b(?:wind|storm|tornado|hurricane)(?: just)? (?:took|ripped|tore|blew|peeled)(?: off)? (?:half|most|part|(?:the|my|our|a|one) (?:\\w+ ){0,2}(?:side|part|half|section|chunk|piece|corner))(?: off)? (?:of )?(?:(?:the|my|our) )?roof\\b",
  "\\bholes?(?: \\w+){0,7} see(?: \\w+){0,4} (?:rafters?|sky|daylight|outside|stars|attic|insulation|trusses)\\b", "\\bsee(?: \\w+){0,3} (?:sky|daylight|outside|stars) (?:through|from) (?:(?:the|my|our|a|this) )?(?:\\w+ )?(?:attic|hole|ceiling|roof)\\b", "\\bsee(?: \\w+){0,3} rafters? through\\b",
  "\\bskylights?(?: \\w+){0,4} (?:shattered|broke|broken|busted|smashed|blew|blown|caved|gone)\\b.*\\b(?:raining|pouring|rain is|rain (?:coming|getting)|water)\\b", "\\btarps?(?: \\w+){0,5} (?:blew|blown|ripped|flew|came|tore|torn|slid|slipped)(?: \\w+)? off\\b.*\\b(?:raining|pouring|storming|water (?:is )?(?:coming|getting))\\b",
  "\\bburst\\b", "\\bno heat\\b",
  "\\b(?:wind|storm|tornado|hurricane|it) (?:just )?took (?:(?:part|half|most|some|all|a (?:piece|chunk|section|corner)|(?:the|one|a) (?:\\w+ ){0,3}side) of )?(?:the |my |our )?(?:whole )?roof\\b", "\\broof(?: just| is| got)? (?:blew|blown|flew) away\\b", "\\broof is (?:\\w+ )?in (?:the|my|our) (?:\\w+ )?yard\\b",
  "\\b(?:side|half|part|section|chunk|most) of (?:the |my |our )?(?:\\w+ )?roof (?:is |just |has )*(?:missing|gone|came down|fell)\\b", "\\bsee (?:the )?(?:sky|stars|daylight|outside) (?:\\w+ )?(?:through|from) (?:(?:the|my|our) )?(?:\\w+ )?(?:ceiling|roof|bed ?room|living room|kitchen)\\b",
  "\\b(?:water|rain) (?:is |just )*(?:getting )?(?:in|on|inside|into) (?:the |my |our )?(?:light|outlets?|breaker|electric\\w*|fuse box|panel|ceiling fan)\\b", "\\bbreaker (?:box|panel)?(?: \\w+){0,3} (?:wet|buzzing|soaked)\\b",
  `\\bwater (?:is )?(?:pooling|collecting|building up|filling up) (?:in|inside|above|behind|on) (?:the|my|our) (?:\\w+ )?(?:ceiling|walls?|attic|floor|${ROOM})\\b`, "\\bceiling (?:is )?(?:full of|holding) water\\b", `\\b(?:${ROOM}|floor) (?:is )?under water\\b(?! (?:on|with))`,
  `\\b${TREE}(?: \\w+){0,3} (?:smashed|crushed|crashed|landed|punctured|destroyed|busted)(?: \\w+){0,3} (?:roof|house|home|porch|ceiling|${ROOM})\\b`, "\\b(?:trees?|limbs?|branch|branches)(?: \\w+){0,2} (?:sticking|poking)(?: \\w+){1,3} (?:roof|ceiling)\\b",
  "\\b(?:blew|ripped|tore|took|peeled) off (?:about |almost )?(?:half|part|most|all|a (?:section|chunk|corner)|one side)(?: of)?(?: (?:the|my|our))? roof\\b", "\\bceiling is (?:\\w+ )?on (?:the|my) (?:floor|bed|ground)\\b", `\\b(?:lights?|fixtures?|globe|bulb|ceiling|bubble|${ROOM})(?: \\w+){0,2} filling (?:up )?with (?:rain ?)?water\\b`, "\\bgushing water\\b", "\\bgetting soaked (?:in here|inside)\\b",
  "\\broof(?: \\w+){0,2} (?:ripped|split|torn|tore|busted|open) (?:open|to the sky)\\b", "\\bleaking (?:like (?:a|the|mad)|fast|heavy|hard)\\b", "\\b(?:light\\w*|fan|fixture)(?: \\w+){0,2} full of water\\b", "\\bdripping water\\b", "\\bshort(?:ing|ed)(?: \\w+){0,4} water\\b", "\\bwater short(?:ing|ed)\\b",
  "\\bbuckets? (?:is |are )?(?:already |all |almost )?full\\b(?! of (?!water))", "\\bleak\\w*(?: \\w+){0,5} it is pouring\\b(?! (?:rain|outside|down))",
  "\\b(?:leaking|dripping)(?: (?!(?:i|we|but|and|can|or)\\b)\\w+){0,6} right now\\b",
  "(?<!christmas |xmas )\\b(?:trees?|limbs?|branch|branches) (?:(?:is|are|just|now|stuck|laying|lying|sticking|fell|came|right) )*(?:in|inside|into) (?:the|my|our) (?:\\w+ )?(?:roof|ceiling|attic|house|living room|bed ?room|kitchen|bathroom|den)\\b", `\\b${TREE}${some(5)} (?:through|into)${some(2)} (?:ceiling|walls?|skylight)\\b`,
].map((s) => new RegExp(s));

// Fire, smoke, gas and live wires: 911 comes before us.
const NOT_A_FIRE = "(?! (?:pit|place|damage\\w*|department|dept|station|house|wood|rated|rating|proof|resistan\\w+|extinguisher|alarm|escape|marshal|hydrant|fighter|code|stick|ants?|chief|insurance|truck|sale|sprinkler|retardant|wall|exit|hazard|door)\\b)";
const DANGER = [
  "\\b(?:on|caught|caught on) fire\\b", "\\bgas (?:smell|leak)\\b", "\\bsmell\\w*(?: \\w+){0,3} (?:gas|burning|smoke)\\b",
  `\\b(?:there is|(?:am|are|is|be) having|i have|we have|we got|i got|got|have) (?:a |an )?(?:(?!(?:camp|bon|gun|cook|brush|no|gas|big|nice)\\b)\\w+ )?fire\\b${NOT_A_FIRE}`, `\\b(?:electrical|house|roof|kitchen|attic|chimney|grease|wall|ceiling) fire\\b${NOT_A_FIRE}`,
  "\\bsmoke (?:is )?(?:coming|pouring|billowing|in (?:the|my|our) (?:house|attic|kitchen|walls?|ceiling))\\b", `\\b(?:roof|attic|house|outlets?|wires?|wiring|lights?|fixture|ceiling|walls?|panel|breaker(?: box)?)(?: \\w+){0,2} smoking\\b`,
  "\\bsparking\\b", "\\b(?:burning|electrical|burnt|smoky|gassy) smell\\b", "\\bsomething is (?:burning|on fire|smoking)\\b", "\\bfire in (?:the|my|our) (?:attic|house|home|kitchen|wall|walls|roof|chimney flue|garage|bed ?room|ceiling)\\b", "\\bsparks\\b(?! joy)", "\\b(?:power|electric|electrical|utility|service) (?:lines?|wires?|cables?)(?: (?:is|are|came|fell|has|just|hanging|laying|lying))* (?:down|on|across|hanging|laying|lying)\\b", "\\blive wires?\\b", "\\b(?:trees?|limbs?|branch|branches)(?: \\w+){0,3} (?:on|hit|across|into|took down) (?:the |a |my |our )?(?:power|electric) lines?\\b", "\\bdowned (?:\\w+ )?(?:lines?|wires?|pole)\\b",
].map((s) => new RegExp(s));
const PAST_FIRE = /\b(?:i am|we are|you(?: guys| all)? are|business is) (?:\w+ )?on fire (?:today|lately|this (?:week|month))\b|\b(?:had|after|since|from|by|past|previous|old|another) (?:a |an |the |our |that )?(?:(?!still\b)\w+ )?fire\b/g;

// Outside water and roof chores are not water coming in.
const HARMLESS = /\b(?:flood|leak\w*|water\w*|rain|stream|river\w*) (?:ct|court|cir|circle|ave|avenue|trl|trail|loop|pkwy|parkway|blvd)\b|\bwater ?falls? (?:way|pl|place|terrace|st|street)\b|\b(?:flood|leak\w*|water\w*|rain) (?:rd|road|st|street|ln|lane|dr|drive|creek|insurance|zone|plain|heater|bill|meter|damage|pressure)\b|\b(?:gutters?|downspouts?|(?<!\blike (?:a|the) (?:\w+ )?)faucet|yard|driveway|street|ditch)(?: \w+){0,2} (?:dripping|leaking|flooding|flooded)\b/g;
// Things that come off a ceiling or spill without the roof leaking, and phones "flooded" with calls.
const INDOORS = [
  /\bsun(?:light|shine)? (?:\w+ ){0,3}(?:pouring|streaming|coming|flooding) (?:in|through)\b/g,
  /\b(?:paint|popcorn|texture|dust|spiders?|bugs?)(?: (?:chips|dust|is|are|keeps?|just|still|and|bits|flakes|pieces|starting to))* (?:falling|fall|fell|coming|came|peeling|flaking|dropping)(?: (?:off|from|out of|down|on|the|my|our|of))*(?: (?:ceilings?|walls?|roof))?\b/g,
  /\bspil(?:led|t)\b(?:(?! (?:and|but|because|cause|so|now|then|while|when|since|from)\b)[^.!?;,])*/g, /\bknocked over (?:(?:the|his|her|my|a|our) )?(?:\w+ )?(?:bucket|bowl|cup|glass|pitcher|cooler|tank|drink)\b(?:(?! (?:and|but|because|cause|so|now|then|while|when|since|from)\b)[^.!?;,])*/g,
  /\b(?:phones?|inbox|email|mail ?box|voicemail|calendar|schedule)(?: \w+){0,3} flood(?:ed|ing)\b/g,
];
// A roofer doesn't fix these. For a plumber they are the job.
const APPLIANCES = /\b(?:(?:hot )?water heater|dishwasher|washer|washing machine|fridge|refrigerator|freezer|toilet|sink|ice ?maker|shower|bath ?tub|aquarium|fish tank)(?: (?:is|was|has|started|keeps|still|just|been))* (?:leaking|leaks|leaked|dripping|flooding|flooded|overflow\w*|burst)(?: (?:water|all|over|everywhere|a lot|bad|badly|on|in|the|my|our|floor|kitchen|right now|now))*/g;
// "The basement flooded because of the sump pump": the water has another source.
const NOT_RAIN = /\b(?:flood\w*|leak\w*|water|wet)(?: \w+){0,3} (?:cause|because|from|due)(?: \w+){0,3} (?:sump pump|water heater|dishwasher|washer|washing machine|toilet|sink|bath ?tub|shower|ice ?maker|burst pipe|busted pipe)\b/g;
// "Not" cancels only what it sits beside. What is taken out is replaced by a comma, so words on each side don't join up.
const NOT_STOPPED = /\bnot (?:yet |even |really )?(?:stopped|stopping|quit)(?: (leaking|dripping|coming in|pouring))?/g;
const THING = "(?:emergency|emergencies|urgent|leaking|leaks?|leaked|water|dripping|sagging|flooding|flooded|raining|holes?|trees?|coming in|pouring|bad|rush|hurry|damage|falling|bulging|caving|(?:on )?fire|smoke|sparks)";
const NEGATED = new RegExp(`\\b(?:not|no|never|without|nothing)(?: (?:see|have|had|got|any|a|an|the|real|really|currently|actively|actually|even|that|this|much|is|it|think|been|getting|any more|big|active|having|considered|call|call it|in)){0,5} ${THING}(?: (?:coming|leaking|dripping|getting|running|pouring))?(?: (?:in|through|from|anymore|now|right now)\\b)?`, "g");
const STOPPED = /\b(?:stopped|quit|done|finished) (?:leaking|dripping|raining|coming in|pouring|flooding)(?: right now| now)?/g;
// A year counts only where one is meant: "2015 Oak Dr" is where the water is coming in.
const STORY = /\bwhat if\b|\bin case\b|\bif (?:it|the|a|my|there|we)\b|\blast (?:year|month|summer|winter|spring|fall|time)\b|\b(?:years?|yrs?|months?) (?:ago|back)\b|\bused to\b|\bneighbou?r'?s?\b(?! (?:yard|driveway|lawn|pool|side|fence|lot|car|field)\b)(?!.*\b(?:my|our) (?:house|home|roof|porch|kitchen|bathroom|bed ?room|living room|den|attic|garage)\b)|\b(?:was|were) (?:\w+ )?(?:like (?:a|an|the)|leaking|coming|dripping|pouring|running|flooding|sagging|flooded)\b|\bwhile back\b|\b(?:in|since|from|of|around|during|before|after|until|year|built|storm|hurricane \w+|(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\w*|spring|summer|fall|winter) (?:19|20)\d\d\b(?!(?: [\w.'-]+){1,5} (?:st|street|rd|road|dr|drive|ave|avenue|ln|lane|ct|court|cir|circle|blvd|hwy|highway|way|pl|place|trl|trail|pkwy|loop|ter|terrace)\b)|(?<!\b(?:at|is|address|house|number) )\b(?:19|20)\d\d$/;
// "We put a tarp up and its holding fine" asks for nothing. "The tarp is not holding" does.
const TARP_HOLDS = /^(?!.*\b(?:not|never|barely|hardly|doubt|hope|hoping|until|if|unless|need|needs|want|another|new|can|could|will|would|stopped|quit|then|till?|only|loose|flap\w*|blew|blown|flew|ripp\w*|rips|tore|torn|tearing|slip\w*|slid\w*|lifting|came (?:off|up|down)|coming (?:off|up|down)|leaking|leaks|dripping|drips|holding on (?:by|for dear)|now (?:it|the|there|we|water))\b).*\b(?:tarp(?:ed|s)?\b.*\b(?:holding|held|(?:doing|working|looks?|is|seems) (?:\w+ )?(?:fine|good|great|ok|okay|well))|(?:holding|held)\b.*\btarp(?:ed|s)?)\b(?! (?:water|off)\b)/;
const TARP_FINE_NOW = /\bnow (?:it|the tarp) (?:is )?(?=(?:holding|doing|fine|good|ok|okay)\b)/g;
const STILL_ON = /\b(?:still|now)\b/;
// "Is that an emergency or can it wait?"
const ASKS_IF_URGENT = /(^|[.!?;,\n]\s*|\b(?:but|and|so|hey|ok) )((?:is|would) (?:this|that|it)|(?:would|do|should|could) (?:you|i|we)(?: \w+){0,2} (?:this|that|it))((?: \w+){0,4}) emergency\b/g;
// "Is the leak on my roof an emergency": the leak stays to be judged. "Is the owner in, this is an emergency" says it is one.
const ASKS_IF_THING_IS = /(^|[.!?;,\n]\s*|\b(?:but|and|so|hey|ok|wondering|if) )(?:is|are|would)((?: (?!(?:it|this|that|i|we|you|he|she|they|there|here|some(?:one|body)|any(?:one|body)|no(?:body)?|is|are|has|have|having|got|need|because|cause|so|for|with|owner|office|crew|boss)\b)\w+){1,8})(?<!\bin)(?: (?:be|considered|really))* an? (?:\w+ )?emergency\b(?=\s*(?:$|[.!?;,\n]|or\b))/g;
// "Is it safe to stay if the ceiling is sagging": the "if" says what is so. "If it starts sagging" doesn't.
const IF_IT_IS = /\b((?:is|are) (?:it|we|they|you) (?:safe|ok|okay|bad|dangerous|normal)|(?:should|can|do|must) (?:i|we)|what (?:do|should|can) (?:i|we) do)\b(?! (?:know|tell|check|find out|see)\b)([^.!?;,\n]*?) (?:if|when) (?=(?:the|my|our) \w+ (?:is |are |has |just |already |now |all )*(?:(?!(?:going|getting|starting|beginning)\b)\w+ing|fell|caved|collapsed)\b)/g;
const ASKS_SERVICE = /\bwhat(?: \w+){0,12} (?:cost|run|charge)\b|\b(?:do|does|can|are) (?:you|your \w+) (?:\w+ )?(?:do|fix|repair|offer|handle|charge|cover|have|provide|replace|work|deal)\b|\bhow much\b|\bcharge\b|\bcounts? as\b/;
const FACTS = /\b(?:leak\w*|water|wet|stain\w*|drip\w*|sag\w*|flood\w*|puddles?|hole|caved?|ceiling fell)\b/;
const SOON = /\b(?:tonight|asap|as soon as possible|urgent|urgently|hurry|right away|immediately|before (?:the|it|this|that) (?:\w+ )?(?:rains?|storms?|hurricane|weather)|(?:storms?|hurricane|rain) (?:is )?(?:coming|on the way))\b/;
const CAME_IN = /\b(?:water|rain) (?:\w+ )?(?:came|come|got) (?:in|through|down|inside)\b/;
const WORSE = /\bgetting (?:worse|bigger)\b|\bspreading\b|\b(?:now|still) (?:\w+ ){0,3}leaking\b/;

// Spanish (R13). "No para de entrar agua" is water that won't stop, so only these forms of "no" calm it down.
const SURE_SPANISH = [
  /\b(?:agua|lluvia)(?: \w+){0,4} (?:entrando|entra|cayendo|cae|saliendo|sale|chorreando|metiendo|goteando|ahora|por todos lados|por todas partes)\b/, /\b(?:entra|entrando|entrar|cae|cayendo|sale|saliendo|metio|metiendo|goteando|chorreando|ahora)(?: \w+){0,4} agua\b/, /\bhay agua en (?:la|mi|el)\b/,
  /\bgoter\w*(?: \w+){0,5} (?:ahora|mucho|fuerte|mucha|grande)\b/, /\b(?:ahora|mucho)(?: \w+){0,4} goter\w*\b/, /\bgotea(?:ndo)?(?: \w+){0,4} (?:ahora|mucho|techo|agua)\b/, /\b(?:techo|tejado|cielo raso)(?: \w+){0,4} (?:cayendo|cayo|cae|derrumb\w+|colaps\w+|hundi\w+|goteando)\b/, /\b(?:cayendo|cayo|cae|derrumb\w+|colaps\w+|hundi\w+)(?: \w+){0,3} (?:techo|tejado|cielo raso)\b/,
  /\b(?:arbol|rama)(?: \w+){0,3} (?:cayo|encima|sobre|cayendo)\b/, /\b(?:cayo|callo)(?: \w+){0,2} (?:arbol|rama)\b/, /\binund\w+\b/, /\b(?:lloviendo|llueve)(?: \w+){0,2} (?:adentro|dentro|en mi casa|en la (?:casa|cocina|sala))\b/, /\b(?:hoyo|hueco|agujero)(?: \w+){0,3} (?:techo|tejado)\b/, /\bemergencia\b/, /\bincendio\b/,
];
const CALM_SPANISH = /\b(?:no es(?: \w+){0,2} emergencia|no (?:hay|esta|tengo|entra|cae|gotea)\b(?: \w+){0,3}|(?:ya|ahora) no\b(?: \w+){0,3})/g;
const PAST_SPANISH = /(?<!\bdesde (?:\w+ ){0,2})\bpasad[oa]\b(?!.*\bahora\b)/;
// Clause by clause: "no hay luz y entra agua" is an emergency, "el ano pasado entro agua" is a story.
const spanishEmergency = (t) => t.split(/[.!?;,\n]+|\b(?:y|pero)\b/).map(bare)
  .some((s) => !PAST_SPANISH.test(s) && SURE_SPANISH.some((rx) => rx.test(s.replace(CALM_SPANISH, ","))));

// "sure", "maybe" or null, from the customer's own words only. niche: the kind of business they wrote to.
export function urgency(t, niche = "roofing") {
  if (spanishEmergency(t)) return "sure";
  let calm = t.replace(/[^a-z0-9.!?;,\n' ]+/g, " ");
  calm = calm.replace(IF_IT_IS, "$1$2, ");
  for (const rx of niche === "roofing" ? [...INDOORS, NOT_RAIN, APPLIANCES] : INDOORS) calm = calm.replace(rx, ",");
  const said = calm.replace(PAST_FIRE, ",").replace(/\bin (?:a|any) (?=(?:big |real )?(?:hurry|rush)\b)/g, "").replace(HARMLESS, ",").replace(NOT_STOPPED, (_, what) => `leak will not stop ${what || ""}`);
  const wondered = said.search(ASKS_IF_URGENT) >= 0 || said.search(ASKS_IF_THING_IS) >= 0;
  const stated = said.replace(ASKS_IF_URGENT, "$1,$3,").replace(ASKS_IF_THING_IS, "$1,$2,").replace(NEGATED, ",").replace(STOPPED, ",");
  const denied = /\b(?:emergency|urgent)\b/.test(said) && !/\b(?:emergency|urgent)\b/.test(stated);
  // "Not an emergency but I got a hole in the roof": the hole is work to quote, not water coming in.
  const kept = denied ? stated.replace(/\bholes?\b/g, "wet spot") : stated;
  const told = (c) => STORY.test(c) && (!STILL_ON.test(c) || /\bwhat if\b/.test(c));
  const asked = (c) => ASKS_SERVICE.test(c) && !/\bmy\b|\bnow\b/.test(c);
  // "It flooded last year and now water is coming in": a story clause is read in its smaller pieces.
  const clauses = kept.split(/[.!?;,\n]+/).flatMap((c) => (told(c) || asked(c) ? c.split(/\b(?:and|but|so|because|cause)\b/) : c)).map(bare)
    .filter((c) => SURE.some((rx) => rx.test(c)) || DANGER.some((rx) => rx.test(c)));
  if (clauses.some((c) => !told(c) && !asked(c))) return "sure";
  const past = clauses.some(told);
  const facts = FACTS.test(kept);
  if (/^(?:please )?(?:help|911)(?: help| me| us| please| now)*$/.test(bare(kept)) || (!STORY.test(kept) && TREE_FELL.test(kept))) return "maybe";
  if (past || CAME_IN.test(kept) || (denied && (facts || wondered)) || (STORY.test(kept) && facts)) return "maybe";
  if (/\btarp(?:ed|s|ing)?\b/.test(kept.replace(TARP_FINE_NOW, "it is ").split(/[.!?;\n]+|\bbut\b(?! now\b)/).filter((c) => !TARP_HOLDS.test(c)).join(". ")) && !ASKS_SERVICE.test(kept)) return "maybe";
  if (/\b(?:urgent|urgently|asap|as soon as possible|hurry)\b/.test(kept)) return "maybe";
  // "Tonight" counts for the leak, not for when the customer is home.
  if (facts && (SOON.test(kept) || WORSE.test(kept)) && !/\b(?:i am|we are|be) (?:\w+ )?(?:home|here|off|free|at work)\b/.test(kept)) return "maybe";
  // Water or a ceiling next to "now", "still" or "everywhere" that nothing above was sure about: give them the number.
  if (!STORY.test(kept) && !ASKS_SERVICE.test(kept) && (NEAR_NOW.test(kept) || kept.split(/[.!?;,\n]+/).map(bare).some((c) => SOUNDS_BAD.some((rx) => rx.test(c))))) return "maybe";
  return null;
}
const WET = "(?:leak\\w*|water|wet|soaked|drip\\w*|stains?|puddles?|ceilings?|sagg\\w*)";
// Sounds bad without saying enough to be sure: water inside, a big leak, a tree or a lost roof in other words.
const SOUNDS_BAD = [
  `\\b(?:water|rain)\\b(?! (?:stain\\w*|spot\\w*|marks?|rings?|damage\\w*|barrel|line|lines|heater|bill|pressure|tank))(?: (?!stain|spot|mark|damage)\\w+){0,8} (?:ceilings?|walls?|lights?|floors?|inside|outlets?|breaker|panel|${ROOM})\\b`,
  "\\b(?:bad|big|huge|major|massive|serious|severe|terrible|awful) (?:\\w+ )?leak\\b",
  "\\b(?:trees?|limbs?|branch|branches)(?: (?!hang|over|near|by|next|touch|rub|yard|trim|cut)\\w+){0,5} (?:on|in|into|through|took|split|hit)(?: \\w+){0,3} (?:roof|house|home)\\b",
  "\\b(?:lost|losing|no|missing)(?: (?:part|half|most|some|all|a|piece|chunk|section|of|the|my|our))* roof\\b(?! (?:leaks?|damage|work|vents?|rack|access|problems?|issues?))", "\\b(?:drywall|sheetrock|plaster|insulation|attic|carpet|mattress|bed|furniture|floor|room|house|kitchen)(?: \\w+){0,2} (?:soaked|soaking|drenched)\\b",
  "\\blightning (?:struck|hit|strike)\\b", "\\broof(?: \\w+){0,3} (?:sagging|buckling|caving|bowing)\\b", "\\b(?:rafters?|beams?|trusses|truss|joists?)(?: \\w+){0,2} (?:broke|broken|cracked|snapped|split|sagging)\\b",
  "\\b(?:someone|somebody|come|here|help)(?: \\w+){0,3} right now\\b", "\\bcome (?:quick|quickly|fast|now)\\b|^sos$|\\b(?:it|this) can not wait\\b",
].map((s) => new RegExp(s));
const TREE_FELL = /\b(?:tree|limb|branch) (?:\w+ )?(?:fell|has fallen|came down)\b(?!.*\b(?:yard|street|road|driveway|fence|yesterday)\b)/;
const NEAR_NOW = new RegExp(`\\b${WET}${some(3)} (?:now|still|everywhere|all over)\\b|\\b(?:still|everywhere)${some(2)} ${WET}\\b`);

// "It's getting bad", "way worse than before": nothing says what, but it can't wait in the notes of a visit.
export const gotWorse = (t) => /\b(?:getting|got|gotten|gets|looks?|looking) (?:\w+ )?(?:bad|worse|bigger)\b|\b(?:way|much|lot|even|is|and) worse\b/.test(bare(t));

// Is it fire, smoke, gas or a live wire?
export const isDanger = (t) => DANGER.some((rx) => rx.test(bare(t.replace(PAST_FIRE, ","))));
// What to do right now, in front of "I've flagged this as urgent".
export const urgentAdvice = (t, business) => (isDanger(t) ? `If there's fire, smoke, a gas smell or a live wire, get out and call 911 first. ${business.emergencyNote}` : business.emergencyNote);

// The words that make a message an emergency, as the customer typed them: its start when that says
// it, or else the sentence that does. {words, late}.
export function urgentWords(text, niche, room = 140) {
  const said = String(text ?? "").trim();
  const sure = (s) => urgency(normalize(s), niche) === "sure";
  if (said.length <= room || sure(said.slice(0, room))) return { words: said.slice(0, room), late: false };
  const part = said.split(/(?<=[.!?\n])\s+/).find(sure);
  if (part && part.length <= room) return { words: part.trim(), late: true };
  // One long run without a full stop: the stretch of it that says so, with a little on each side.
  // Halving it first (the halves overlap, so nothing is cut in two) keeps this quick.
  let run = part || said;
  for (let half; run.length > room * 2; run = half) {
    const size = Math.ceil(run.length / 2) + room / 2;
    const [start, end] = [run.slice(0, run.lastIndexOf(" ", size) + 1 || size), run.slice(run.indexOf(" ", run.length - size) + 1 || run.length - size)];
    half = [start, end].find((h) => h.length < run.length && sure(h));
    if (!half) break;
  }
  const saysSo = [];
  for (let at = 0; at < run.length; at += room / 5) {
    const from = at && run.indexOf(" ", at) + 1;
    const stretch = run.slice(from, from + room).trim();
    if (sure(stretch)) saysSo.push(stretch);
    else if (saysSo.length) break;
  }
  return saysSo.length ? { words: saysSo[saysSo.length >> 1], late: true } : { words: run.slice(0, room), late: false };
}

// ---- R7: a complaint about this business. It needs "you" or "your crew" doing the thing, or words
// that only make sense said to the business ("give me my money back").

const OURS = "\\b(?:you|your (?:crew|guys?|company|roofers?|men|man|people|team|workers?|office|boss|son|salesm[ae]n|estimator|rep|outfit|business|work|service|driver|truck))\\b(?! (?:the|think) )";
const OTHERS = /\b(?:(?:last|old|other|previous|first|another|different|prior) (?:\w+ )?(?:roofers?|company|companies|guys?|crew|contractors?|one|people|owners?|place|outfit)|insurance|adjuster|landlord|tenants?|hoa|neighbou?rs?|someone else|somebody else|(?:a|the|this|some|three|two|three|several|[2-9]) (?:other )?(?:roofers?|company|companies|contractors?))\b/;
const between = (stops, n) => `(?: (?!(?:${stops})\\b)[a-z0-9:]+){0,${n}}`;
const GAP = between("if|when|storm|wind|tree|rain|roofer|company|contractor|insurance|neighbou?rs?|he|she|they|it|i|we", 9);
const NEAR = between("if|when|to|and|but|roofs?|shingles?|gutters?|leaks?|mine|my|our|he|she|they|it|i|we", 4);
const DID_WRONG = "(?:never (?:showed|shown|show|came|come|called|call|finished|fixed|got back|sent|answered|answer|returned|responded|did|even)|no (?:show|showed|call)|not (?:show|call|come|finish|answer|return|respond|fix|clean|do (?:the|your|my))\\b|ripped (?:me|us) off|ripping (?:me|us) off|(?:charged|billed) (?:me|us|my card) (?:twice|double|for|too)|overcharged"
  + "|(?:ruined|damaged|destroyed|broke|scratched|cracked|trashed|messed up|tore up|botched|screwed up|screwed|scammed|cheated|stood up|robbed|ignored|ignoring) (?:my|our|me|us|the|it)|stood (?:me|us) up|lied|lying to|stole|left (?:a (?:big |huge )?mess|nails|trash|holes?|my|without)|(?:went|came|go|drove) to the wrong (?:house|address)|at the wrong (?:house|address)|the wrong (?:house|shingles|color)"
  + "|suck|sucks|owe me|(?:cussed|cursed|yelled|screamed)|(?:did|do|does|doing) (?:a |an )?(?:\\w+ )?(?:terrible|bad|awful|horrible|crappy|shitty|poor|sloppy|half ass\\w*) (?:job|work)|(?:said|told (?:me|us)|promised) (?:you|someone|somebody|they) (?:would|will|were)|(?:fixed|repaired|patched|did|replaced|installed)(?: \\w+){1,7} (?:still leaks|still leaking|leaking again|leaks again|already leaking))";
// "You crushed it" is praise, so these need "my" or "our".
const BROKE_OURS = "(?:busted|wrecked|dented|smashed|crushed|ran over|backed into|knocked (?:over|down)|chipped|gouged|hit) (?:my|our) (?!(?:budget|price|neighbou?rs?)\\b)";
const IS_BAD = "(?:(?:are|is|was|were)(?: (?:so|very|really|just|all|a|an|the|always|bunch|of|2|two|three|hours?|minutes|an hour))* (?:late|rude|scammers?|crooks?|thie(?:f|ves)|liars?|terrible|horrible|awful|useless|worthless|joke|ridiculous|worst|unprofessional|idiots?|morons?|assholes?|trash|garbage|pathetic|scam|incompetent|sorry excuse)|late(?: again)?$)";
const ABOUT_US = [new RegExp(`${OURS}${GAP} ${DID_WRONG}\\b`), new RegExp(`${OURS}${NEAR} ${IS_BAD}\\b`), new RegExp(`${OURS}${NEAR} ${BROKE_OURS}`)];
// Money and threats count however they are put, as a question or with an "if".
const DEMANDS = [
  /\b(?:calling|call|contacting|contact|talking to|talk to|getting|hiring) (?:my|our|an?) (?:lawyer|attorney)\b(?! (?:first|before))/,
  /\b(?:my|our) money back\b/, /\b(?:want|need|demand|give me|get|getting|owed) (?:a |my |our )?(?:full )?refund\b/, /\brefund (?:me|us|my)\b|\bmy refund\b/, /\b(?:report|reporting|suing|sue) (?:you|your)\b/, /\b(?:take|taking) you to (?:\w+ )?court\b/,
  /\b(?:calling|contacting|going to|reporting (?:this |it )?to) the (?:bbb|better business bureau|attorney general|news)\b/, /\bhear(?:ing)? from my (?:lawyer|attorney)\b/, /\bmy (?:lawyer|attorney) (?:will|is going to|is calling|is contacting)\b/,
];
const COMPLAINTS = [
  /^(?:(?:and|they|he|still|just|but) )*never (?:showed|came|called (?:me|us|back)|showed up)\b/, /\bpaid you\b.*\b(?:not (?:heard|seen|done|been)|nothing|never|nobody|no one)\b/,
  /\byou (?:just |guys )?(?:put on|put in|installed|did|fixed|replaced|repaired|patched|built)\b.*\b(?:coming off|came off|falling off|blew off|lifting|(?:still|again|already|now) (?:leaking|leaks)|(?:leaking|leaks) (?:again|already|now)|failed)\b/,
  /\b(?:charged|billed) (?:me|us|my card) (?:twice|double|two times)\b/,
  /\b(?:file|filing|make|have|got|lodge) (?:a |an )?(?:formal )?complaint\b/, /\b(?:want|like|need|calling|writing) to complain\b|\bi complain\b/,
  /\b(?:terrible|awful|horrible|worst|bad|poor|lousy|crappy|shitty|sorry) (?:customer )?(?:service|company|experience|communication|business)\b/, /\b(?:this|that|it) is (?:just |so |completely |totally )?(?:ridiculous|unacceptable|bullshit|bs|a joke|a scam|a rip off)$/,
  /\b(?:bad|1 star|one star|negative) review\b/, /\b(?:screw|fuck|fuk|f) you\b|\bgo to hell\b|\bkiss my ass\b/, /^(?:(?:it was |another |a |still |so ) ?)*no show$/,   /\b(?:disappointed|unhappy|dissatisfied|not (?:\w+ )?(?:happy|satisfied)|pissed|furious|upset|mad|angry)(?: \w+)? (?:in|with|at|by|about) (?:how )?(?:you|your|the (?:\w+ )?(?:work|job|service|repair)\b(?! (?:on|of) (?:my|the) (?:gutters|house)))/,
  /\b(?:want|need|give me|get|where is|about) (?:all )?(?:my|our) (?:\w+ )?(?:money|deposit|payment) (?:back|returned|refunded)\b(?!.* if )/,
  /\b(?:paid|gave) you\b.*\b(?:still|leak\w*|nothing (?:got|was|has|is|ever))\b/, /\b(?:roof|job|work|shingles|gutters|repair|patch|flashing)(?: that)? you (?:guys |all )?(?:put (?:on|in|up)|did|done|fixed|installed|built|replaced)\b.*\b(?:leak\w*|coming (?:off|up|loose)|came (?:off|up|loose)|falling|fell|lifting|failed|bad|terrible)\b/,
  /\b(?:nobody|no one)(?: ever)? (?:from|at|in) your \w+\b.*\b(?:called|call|came|got back|answered|returned|showed)\b/, /\b(?:nobody|no one)(?: ever| has)* (?:got|gotten|get) back (?:to|with) (?:me|us)\b/,
  /\bwhy (?:has|have|did) (?:not )?(?:nobody|no one|anyone|anybody|someone|you)(?: not)?(?: ever)? (?:called|call|come|came|got back|get back|gotten back|showed|show|shown)\b/,
];
// The bill isn't what was said, the repair didn't hold, nobody came, or it has to be made right.
const YOU_WERE_HERE = "\\b(?:you(?: (?:all|guys))?|your (?:guys?|crew|men|man|people|team|workers?|roofers?)) (?:were|was|came|had been|have been) (?:\\w+ )?(?:here|out|by|over)\\b";
COMPLAINTS.push(
  /^(?=.*\b(?:bill|billed|charged|invoiced?)\b)(?=.*\byou (?:\w+ ){0,2}(?:quoted|told (?:me|us)|said)\b)(?=.*(?:\d{2}.*\b\d{2}|\b(?:more|extra|higher|double|wrong|different)\b))/, new RegExp(`${YOU_WERE_HERE}.*\\b(?:(?:leak\\w*|drip\\w*) (?:again|still)|(?:again|still) (?:leak\\w*|drip\\w*)|same (?:spot|place|leak))\\b`),
  /^(?:(?:and|but|so|hey|hi) )*(?:the|your) (?:crew|guys?|team|men|estimator|inspector|person) (?:never|did not) (?:came|come|showed|show|called|call|finished|finish)\b/,
  /\b(?:want|wants|need|needs|demand|better|have to|got to|going to)\b(?: \w+){0,3} (?:make (?:it|this|that|things) right|(?:it|this|that) made right)\b(?! (?:after|before|now|away|at|by|here|there|on)\b)/,
);
const NOBODY_CAME = /\b(?:nobody|no one|noone)(?: (?!will|can|would|could|if|in)\w+){0,2} (?:came|comes|come|showed|shows|show|shown|called|calls|call|returned|returns|answered|answers|here(?! (?:during|on|then|that|until|to|but|except|today|tomorrow|[a-z]+days?)\b))\b|\bstill nobody\b|\b(?:he|they|the guy|the crew) (?:is|are) (?:\w+ )?late\b/;
export function isComplaint(t) {
  const others = OTHERS.test(bare(t));
  return sentences(t).some((s) => {
    if (DEMANDS.some((rx) => rx.test(s)) && (!others || /\b(?:report|reporting|suing|sue|take|taking) you\b/.test(s))) return true;
    // "Will you leave a mess?" and "if you don't show" are not about something that happened.
    if (/\b(?:if you|hope you)\b/.test(s) || (/^(?:what|will|would|do|does|is|are|can|if|have|has) /.test(s) && isQuestion(s))) return false;
    return ABOUT_US.some((rx) => rx.test(s)) || (!others && (NOBODY_CAME.test(s) || COMPLAINTS.some((rx) => rx.test(s))));
  });
}

// ---- R9: a person, a bot

const SOMEONE_THERE = "(?:a |an |the |your |some ?)?(?:real |actual |live )?(?:one|body|person|human|human being|someone|somebody|owner|manager|boss|supervisor|office|roofer|representative|rep|people|guy|receptionist)";
const PHONE_CALL = "(?:call|phone|ring|buzz|holler at)";
// "Call me when you're on the way" and "my insurance will call me" don't ask for a call now.
const NOT_NOW = "(?! (?:back )?(?:(?:before|if|ahead|on (?:the|your) way|once)\\b|when (?:you|they|he)(?: are| is)? (?:get here|get close|close|on|here|there|leave|leaving|coming)|(?:19|20)\\d\\d|crazy))";
const WANTS_CALL = [
  new RegExp(`\\b(?:talk|speak|chat) (?:to|with) (?!(?:the|my|an?) (?:insurance|adjuster|tenant|landlord))${SOMEONE_THERE}\\b`),
  new RegExp(`(?<!\\b(?:not|never|will|would|did|i|you|they|he|she|who|to) )\\b${PHONE_CALL} (?:me|us|my (?:cell|phone|house|home|wife|husband|work|number|mom|dad|son|daughter))\\b${NOT_NOW}`),
  new RegExp(`\\b(?:can|could|will|would|have|need|needs|want|wants|get|ask|tell|like|please) (?:for )?(?:you|someone|somebody|anyone|anybody|the owner|the office|him|her|them|(?:your|a|the) (?!lawyer|attorney|insurance|adjuster|bank)\\w+)(?: (?:please|just|to|needs to|there))* (?:call|phone|ring|contact|reach out to)(?: back)?(?: (?:me|us|my|back|please|to me)\\b|$)${NOT_NOW}`),
  // "I need Lewis to call me", "could one of y'all holler at me", "can someone call me before they come"
  new RegExp(`\\b(?:need|want|like|ask|tell|get|have) (?!(?:my|it|the|an?|this|that|to|not|insurance)\\b)[a-z]+ (?:to )?${PHONE_CALL} (?:me|us)\\b${NOT_NOW}`), new RegExp(`\\bone of (?:you|your \\w+)(?: (?:please|just|guys|to))* ${PHONE_CALL}(?: (?:me|us)\\b|$)`),
  new RegExp(`\\b(?:can|could|have|get|ask|tell|want|need|like|for) (?:someone|somebody|anyone|anybody|him|her|them|you|the owner|the \\w+ guy)(?: (?:please|to))* (?:call|phone|ring)(?: (?:me|us))? (?:before|ahead|first)\\b`), /\bfor (?:someone|somebody|you|him|her|the owner) to (?:call|phone) (?:me|us)\b/,
  new RegExp(`\\byou (?:need|have|got) to ${PHONE_CALL} (?:me|us)\\b${NOT_NOW}`), /\brather (?:you|someone|somebody)(?: \w+){0,2} (?:call|phone)\b/, /\bbetter (?:on|over|by) the phone\b/, /\b(?:not|hate)(?: \w+){0,3} (?:texting|typing|text)\b.*\b(?:just|please) (?:call|phone)\b/,
  new RegExp(`\\b(?:give|gimme) (?:me |us |my \\w+ )?a (?:call|ring|holler|shout|buzz)\\b${NOT_NOW}`), new RegExp(`\\b(?:get|want|need|like|have|expecting|request|for) a (?:phone )?call(?: ?back)?\\b${NOT_NOW}`), /\bcall ?back (?:please|requested)\b|\b(?:return|returning) my call\b/,
  /^(?:please |just |yes |ok )*(?:call|call back|callback|call please)$/, /^(?:(?:a |an |the |get me |give me |i want |i need |i would like |need |real |live |actual |please |can i get )*)(?:person|human|human being|operator|representative|manager|owner|supervisor|agent)(?: (?:please|now))*$/, /\breal person\b|\ba human\b/,
  /\b(?:talk|speak) (?:on|over) the phone\b|\brather (?:just )?(?:talk|call|speak)\b/, /^(?:please |just |ok )*call (?:me )?(?:at )?\d{3}/, /\bwaiting (?:on|for) (?:a|your|the|my) (?:phone )?call\b/,
  /\b(?:can|could|may|like to|want to|need to|let me)(?: i| we)?(?: please| just)? (?:talk|speak) (?:to|with) (?!(?:my|our|his|her|him|them|the|an?|about|insurance)\b)\w+/, /\b(?:\w*one|\w*body|person|there) (?:i|we) can (?:talk|speak)\b/,
  /^(?:(?:hey|hi|hello|sorry) )*(?:i (?:just )?(?:missed|had|got) (?:a|your) (?:missed )?call|(?:you|someone|somebody) (?:just )?called me)\b/,
];
const NO_CALL = /\b(?:not|never)(?: \w+){0,2} (?:need|want|like|looking for|have to)(?: (?:you|someone|anyone|anybody|to|a|get|be|any|phone|have|me)){0,5} (?:calls?|called|talk|speak|phone)\b|\bno (?:phone )?calls? (?:needed|necessary|please)\b/g;
export const wantsPerson = (t) => { const s = bare(t).replace(NO_CALL, " , "); return WANTS_CALL.some((rx) => rx.test(s)); };

const BOT = "(?:(?:ro)?bots?|chat ?bots?|auto ?bot|automated|automatic|ai|a i|computers?|machine|recording|real|real one|human|human being|(?:real |actual |live )(?:person|human|human being|people|guy)|a person)";
const IS_BOT = new RegExp(`^(?:(?:hey|hi|hello|ok|wait|so|um|sorry|riley|lol) )*(?:(?:is|are|am) )?(?:this|you|i|it|that)(?: is| are)?(?: (?:just|even|really|actually|like|all|talking|texting|speaking|chatting|messaging|to|with|a|an|the|some|another|one|them|those|these|kind|of|or|not))* ${BOT}\\b(?: (?:or|a|an|the|just|is|this|not|bot|robot|person|human|real|live|actual|automated|response|message|text|thing|system|service|texting|talking|to|with|me|computer|machine|ai|what|lol|somebody|someone|here|there))*$`);
export const asksIfBot = (t) => wordCount(bare(t)) <= 14 && IS_BOT.test(bare(t)) && !/^(?:i|it is|that is)\b/.test(bare(t)) || /^(?:(?:hey|hi|lol|wait|ok) )*(?:robot|bot|ai|automated) ?\?+$/.test(t);

// ---- R13: Spanish

const SPANISH = new Set(("hola gracias necesito necesita necesitamos tengo tiene gotera goteras goteando techo tejado agua ayuda emergencia espanol hablo hablan habla hablar ingles favor cuanto cuesta cuando puede pueden puedo quiero quiere quisiera manana hoy ahora llamar llame llamen llamame"
  + " casa esta estan hay una mi por el los las del que para con donde como alguien arbol lluvia lloviendo tormenta entrando cayendo cayo roto rota danado arreglar reparar reparacion presupuesto estimado cotizacion precio trabajo trabajan buenos buenas dias tardes noches senor senora numero equivocado urgente mucho mucha muy porque pero nuevo cambiar cancelar visita cita venir tejas volaron quien eres es el la un de en se no caliente sirve encima sobre ese puedo mejor lunes martes miercoles jueves viernes sabado domingo").split(" "));
// Words that English messages use too ("casa", "para", "hay in the barn") don't make a message Spanish by themselves.
const ALSO_ENGLISH = new Set("casa hay mi por el los las para con que como una del visita hoy es el la un de en se no sobre ese".split(" "));
export function isSpanish(t) {
  if (/\bespanol\b|\bspeaks? spanish\b/.test(t)) return true;
  const said = bare(t).split(" ");
  const spanish = new Set(said.filter((w) => SPANISH.has(w)));
  const telling = [...spanish].filter((w) => !ALSO_ENGLISH.has(w)).length;
  return spanish.size >= 2 && telling >= 1 && (telling >= 2 || said.filter((w) => SPANISH.has(w)).length * 2 >= said.length);
}

// ---- R2: picking an option from the menu

const NUMBERED = "(?:(?:number|option|choice|slot|time) )?([1-3])";
const NAMED = "(?:the )?(first|1st|second|2nd|third|3rd|last|middle) (?:one|option|time|slot|choice)";
const PICK_FILLER = "(?:ok|okay|yes|yeah|yep|yup|sure|please|(?:thanks|thank you)(?: (?:so much|very much|a lot))?|hey|hi|well|alright|cool|great|perfect|good|then|the|definitely|probably|sir|maam|ma am|and|appreciate (?:it|you)|(?:you )?have an? (?:great|good|nice|blessed) (?:day|evening|night|one|weekend)"
  + "|give me|i will (?:take|do)|we will (?:take|do)|i would like|we would like|i want|we want|lets (?:do|go with)|go with|put (?:me|us) (?:down|in) for|sign me up for|book me for|book"
  + "|(?:can|could|may) (?:i|we|you) (?:do|get|have|take|book)|i can do|we can do|how about|what about|i think|i guess|i reckon|it is"
  + "|would be (?:great|good|best|perfect|fine|nice)|is (?:good|fine|great|perfect|best)|(?:will|should|would|could) work(?: for (?:me|us))?|works?(?: (?:for|with) (?:me|us))?|looks? (?:good|great)|sounds (?:good|great)(?: to (?:me|us))?|for (?:me|us)|my (?:wife|husband) said)";
const PURE_PICK = new RegExp(`^(?:${PICK_FILLER} )*(?:${NUMBERED}|${NAMED})(?: ${PICK_FILLER})*$`);
const ONLY_FILLER = new RegExp(`^(?:${PICK_FILLER}(?: |$))+$`);
const AFTER_PICK = "(?=$| (?:works?|please|is (?:good|fine|better|still|best|open)|sounds|looks|will|would|should|still|if|and|or|but|because|my|not|thanks)\\b)";
const LOOKS_PICKED = [
  new RegExp(`\\b(?:number|option|choice) ([1-3])\\b`, "g"),
  new RegExp("\\b(first|1st|second|2nd|third|3rd|last|middle) (?:one|option|slot)\\b", "g"),
  new RegExp(`(?:^|\\b(?:want|take|reckon|guess|think|do|pick|is|with|prefer|choose|yes|ok|for|meant|maybe|actually|nope|no|then|and|or) )([1-3])${AFTER_PICK}`, "g"),
];
const INDEX = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2 };

function optionIndex(name, count) {
  if (/^\d$/.test(name)) return Number(name) - 1;
  if (name === "last") return count - 1;
  if (name === "middle") return count === 3 ? 1 : -1;
  return INDEX[name];
}

// Which offered option the message points at: {index, pure, rest}. "pure" means nothing else was
// said; "rest" is what came after it, when that is a question. Null when it isn't a choice of one option.
export function readPick(t, count) {
  const text = t.replace(/#\s*(?=[1-3]\b)/g, "number ").replace(/\b(number|option|choice) (one|two|three)\b/g, (_, what, n) => `${what} ${{ one: 1, two: 2, three: 3 }[n]}`);
  const parts = sentences(text).filter((s) => !(wordCount(s) <= 6 && ONLY_FILLER.test(s)));
  if (!parts.length || !count) return null;
  const m = wordCount(parts[0]) <= 14 && PURE_PICK.exec(parts[0]);
  let index;
  let pure = false;
  if (m) {
    index = optionIndex(m[1] || m[2], count);
    pure = parts.length === 1 || parts.slice(1).every(isQuestion);
  } else {
    const s = parts.join(" ");
    // "2, is that central time": the choice, then something else after a comma.
    const [start, ...after] = text.split(",");
    const chosen = after.length && !/^\s*\d/.test(after[0]) && !mentionsPick(after.join(",")) ? PURE_PICK.exec(bare(start)) : null;
    const at = chosen ? optionIndex(chosen[1] || chosen[2], count) : -1;
    if (at >= 0 && at < count && !refusedPick(t, count)) return { index: at, pure: false, rest: "" };
    if (wordCount(s) > 25 || /\b\d (?:or|to) \d [a-z]+s\b(?<!works)|\b[1-3] [1-3]\b/.test(s)) return null; // "2 or 3 shingles", "1, 2 or 3"
    const found = LOOKS_PICKED.flatMap((rx) => [...s.matchAll(rx)]);
    const picks = new Set(found.map((x) => optionIndex(x[1], count)));
    if (picks.size !== 1) return null;
    // "1 won't work", "I can't do 2", "no thanks 2"
    const picked = s.replace(/ (?:but|and) (?:i|we|nobody|no one) (?:will|would) (?:not )?be (?:home|here|there)\b.*$/, ""); // "2 but i will not be home"
    if (/^(?:no|nope|nah)\b|\bneither\b/.test(s) || found.some((x) => /\bnot\b/.test(`${picked.slice(0, x.index).split(" ").slice(-4).join(" ")} ${picked.slice(x.index).split(" ").slice(0, 5).join(" ")}`))) return null;
    index = [...picks][0];
    if (refusedPick(t, count)) return null;
  }
  if (!(index >= 0 && index < count)) return null;
  return { index, pure, rest: parts.slice(1).join(". ") };
}
// "Anything but the first one", "the first one is too soon", "im busy for 2": the option they turned down,
// as {index, tooSoon}. Null when they didn't turn one down this way.
const OPTION = "(?:the )?(?:(?:number |option )?([1-3])|(first|1st|second|2nd|third|3rd|last|middle)(?: (?:one|option|slot|time))?)";
const REFUSED = [
  new RegExp(`^(?:(?:no|nope|nah|just|maybe) )*not ${OPTION}$`),
  new RegExp(`\\b(?:any|anything|any one|any time|all|everything|either|whichever)(?: \\w+){0,3} (?:but|except(?: for)?|besides|other than|not) ${OPTION}$`), new RegExp(`\\b(?:except(?: for)?|besides|other than) ${OPTION}$`),
  new RegExp(`\\bbusy (?:for|at|on) ${OPTION}$`), new RegExp(`\\b${OPTION} (?:(?:is|are|was|would be|looks|way|a little|a bit|kind of|just|really) )*(?:(too (?:soon|early))|too late|no good|bad|out)\\b`),
];
export function refusedPick(t, count) {
  const text = t.replace(/#\s*(?=[1-3]\b)/g, "number ");
  const s = bare(text);
  if (wordCount(s) > 14) return null;
  // "Anything but the first one, kitchen is a lake": the part that turns it down is enough, unless another part picks.
  const parts = text.split(/[.,;!]+/).map(bare).filter((p, i, list) => list.length > 1 && !list.some((other, j) => j !== i && mentionsPick(other)));
  const m = [s, ...parts].flatMap((p) => REFUSED.map((rx) => rx.exec(p))).find(Boolean);
  const index = m ? optionIndex(m[1] || m[2], count) : -1;
  return index >= 0 && index < count ? { index, tooSoon: Boolean(m[3]) } : null;
}
export const isFlexible = (t) => /^(?:any(?: one)? of (?:those|them|these)|either(?: one)?|(?:i am |we are )?(?:pretty |very )?(?:any ?time|any day|flexible|whenever|open)|(?:the )?(?:first|next|soonest|earliest) (?:available|opening|one available|you (?:have|got|can))|(?:the )?sooner the better|as soon as (?:you can|possible)|whatever (?:day|time)|whichever|whatever|(?:whatever|whichever)(?: (?:one|time|day))? is (?:the )?(?:soonest|earliest|first|sooner|quickest)|you pick|it does not matter|does not matter)(?: (?:works|work|is fine|is good|for me|for you|please|you want|you can|you have|opening))*$/.test(bare(t));
// More than one number, or a choice they ruled out: a visit's customer may still mean a change.
export const mentionsPick = (t) => LOOKS_PICKED.some((rx) => bare(t).search(rx) >= 0) || PURE_PICK.test(bare(t).slice(0, 80));

// ---- questions (R10 decides what to answer)

const QUESTION = /^(?:(?:hey|hi|hello|ok|so|and|also|well|but|quick question|just|please|thanks) )*(?:what|when|where|who|why|how|which|any chance|wondering|i was wondering|need to know|want to know|(?:do|does|did|can|could|would|will|should|is|are|am|was|were|have|has) (?:(?<!(?:have|has) )(?:someone|somebody|a|an|the)|i|you|your|we|it|this|that|these|those|there|my|our|he|she|they|any|anyone|anybody|one|all|insurance|roofs?|estimates?|inspections?|quotes?|shingles|prices?|warranty|people|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:the )?\d{1,2}(?: ?[ap]m)?)\b)\b|\bis (?:that|this|it) (?:true|right|normal|ok|okay|possible|correct|covered|bad|safe)$|\bhow (?:much|soon|long|many) (?:is|are|do|does|will|would|it|you|can|for)\b|\b(?:want|wants|need|needs|like) to know\b|\b(?:wondering|curious) (?:if|about|what|how|when)\b|\b(?:let me know|tell me) (?:if|how|what|when|about)\b|\bany idea\b|\b(?:need|trying|like|want) to find out\b|\bnot sure (?:if|whether) you\b|\b(?:have|got) a question (?:about|on|regarding|for)\b/;
// "Yall take venmo", "you got references", "got any discounts": a question with its "do" or "have" dropped.
const DROPPED_DO = /^(?:(?:hey|hi|hello|ok|so|and|also|well|but) )*(?:(?:have )?(?:you )?(?:guys )?got any (?!of\b)|you (?:guys |all )?(?:(?:got|have|do|take|accept|handle|offer|carry|sell|use|charge|install|fix|repair|replace|clean|finance|provide|give|need|ever|going to|gonna)\b(?! (?:my|me|us|it|to|been|no|not|this|your|him|her|them|done|right|ripped|good|great|terrible|awful|horrible|bad|crappy|poor|nice|fine|excellent|amazing|the (?:wrong|best|worst|job|work|roof)|care$|care (?:now|too|of yourself)|a (?:good|great|nice|blessed|wrong|terrible|bad|horrible|awful))\b)|work with\b))/;
const DO_IT = /^(?:(?:ok|okay|yes|yeah|sure|so|well|just|and|please) )*do it(?: (?:please|then|thanks))*$/;
export const isQuestion = (t) => t.trim().endsWith("?") || !DO_IT.test(bare(t)) && (QUESTION.test(bare(t)) || DROPPED_DO.test(bare(t)));

// ---- R11: a visit is booked and they want something changed

const CHANGE = new RegExp([
  "^(?:ok |actually )?never mind\\b|\\breschedul\\w*|\\bpostpone\\b|\\brain check\\b|\\bcancel\\w*\\b(?! that thought)|\\bcancelar\\b",
  "\\b(?:change|move|switch|push|bump)\\b(?: (?:it|that|this|(?:my|our|the|your) (?:time|appointment|visit|day|date|slot|booking)|back|up|to|out)\\b|$)",
  "\\b(?:i|we) meant\\b|\\bthe other (?:one|time|day)\\b|\\b(?:different|wrong|another|better) (?:time|day|date)\\b|\\bnot (?:make|making) it\\b|\\bnot going to make\\b|\\bcan not (?:come|be (?:there|here|home)|do (?:it|that|this))\\b",
  "\\bnot be (?:able|home|there|here)\\b|\\b(?:something|stuff) came up\\b|\\b(?:running|be|gonna be) (?:\\w+ ){0,3}late\\b|\\boff (?:the|your) (?:schedule|calendar|books)\\b|\\bhold off\\b|\\bdo not (?:come|send)\\b|\\bdoes not work\\b|\\bdo not work\\b|\\bwill not work\\b",
  "\\bcome (?:\\w+ ){0,3}(?:earlier|later|sooner)\\b|\\binstead\\b",
  "\\bcall(?:ing)? (?:(?:it|this|that|everything|the (?:visit|appointment|job|whole thing)) )?off\\b|\\bscratch (?:that|the (?:visit|appointment)|my|our|it)\\b|^(?:ok |just )*forget (?:it|about it)\\b|\\boff for (?:[a-z]+day|today|tomorrow|now)\\b",
  "\\b(?:do not|no) (?:need|have)(?: for you)? to (?:come|send|be (?:here|out)|show)\\b|\\bdo not (?:want|need) (?:it|this|that|you|the (?:visit|appointment|estimate)|anyone|anybody)\\b|\\b(?:found|hired|went with|going with|using) (?:someone|somebody|another|a different)\\b|\\b(?:decided|going) to (?:wait|hold)\\b|\\bdecided (?:not|against)\\b|\\bsold (?:the|my|our) (?:house|home|place)\\b",
  "\\bno good\\b|\\b(?:picked|chose|clicked|pressed|hit|put) (?:the )?wrong\\b|\\brunning (?:(?:about|around|like|maybe|roughly|real|way|pretty|just|a|an|little|bit|few|half|\\d+|ten|fifteen|twenty|thirty|hours?|hrs?|mins?|minutes?|or|so) )*(?:late|behind)\\b|\\b(?:am|are|be) (?:about |around )?\\d+ (?:mins?|minutes?) (?:late|behind)\\b|\\bstuck (?:in traffic|at work)\\b|\\banother day\\b|\\bout of town\\b|\\b(?:double booked|forgot (?:i|we|about)|other plans|something else(?: is| was)? (?:scheduled|planned|going on|then|that day|came up))\\b|\\b(?:scheduled|planned) (?:something|another)\\b",
  "\\bchange of plans?\\b|\\bplans? (?:have |has |just )*changed\\b|\\b(?:make|do) (?:it|that|this) (?:(?:for|on|at|around|about|like|a|an) )*(?:\\d{1,2}\\b(?! (?:feet|ft|by|x|inch\\w*|layers?|leaks?|spots?))|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|noon|next|(?:\\w+ )?(?:later|earlier|sooner))|\\b(?:day|week|time|date|morning|afternoon)(?: (?:after|before))?(?: that)? (?:would|will|might|is|works?) (?:be |work )?(?:better|best|easier)\\b",
  "(?:^|\\b(?:i|we|he|she|wife|husband) )(?:am |are |is )?(?:(?:have|has|had|got|going) to (?:work|go|leave|take)|called in)\\b(?! (?:around|through|the (?:back|side|other)|to the (?:back|side)))|\\bcalled (?:me|him|her|us) in(?:to)?\\b|\\bcalled in (?:to|for|at) work\\b|\\b(?:funeral|doctors?|dentist|surgery|jury duty|got sick|hospital)\\b",
].join("|"));
// "A day later", "an hour earlier": a change, unless it tells what happened ("it leaked again a day later").
const SHIFTED = /\b(?:an?|one|two|three|\d|few|couple|half an) (?:days?|hours?|weeks?) (?:later|earlier|sooner)\b/;
const HAPPENED = /\b(?:leak\w*|rain\w*|storm\w*|drip\w*|came|was|were|fell|noticed|started|again|happened)\b/;
// The same, from someone who holds no visit (or not under this request): only the plain wordings. He may have booked
// by phone, so the business has to hear of it. A visit somebody else called off is not ours.
const THE_VISIT = "(?:my|the|our|this|that) (?:\\w+ )?(?:appointment|visit|inspection|estimate|booking|time)";
const CANCELS = new RegExp([
  "\\breschedul\\w*", "\\bcancel (?:\\w+ )?(?:appointment|visit|inspection)\\b", "\\b(?:need|want|have) to cancel(?: (?:it|that|please))?$", `\\b(?:cancel\\w*|(?:need|want|like|have|got|can i|could i|can we|could we|trying) (?:to )?(?:change|move|switch|push(?: back)?)|^(?:(?:hi|hey|hello|just|please) )*(?:changing|moving|change|move|switch)) ${THE_VISIT}\\b(?! (?:list|times))`, "\\boff (?:the|your) (?:schedule|calendar|books)\\b",
  `\\bnot (?:\\w+ ){0,4}(?:make|making|keep) (?:it )?(?:to |for )?${THE_VISIT}\\b`, "\\b(?:have|got|had) (?:an?|my) (?:\\w+ )?(?:appointment|visit|inspection)\\b.* (?:cancel|change|move|reschedule) (?:it|that)\\b",
  "^(?:(?:hi|hey|hello|sorry|ok|actually|yes|please) )*(?:i|we) (?:(?:am|are|just|really|will|do) )*(?:need|want|have|got|going|would like|like) to cancel(?: (?:it|that|please|sorry|today|tomorrow|for|on|my|with|you|this|next|week|[a-z]+day))*$",
].join("|"));
const OTHERS_CANCELLED = /\bif (?:i|we|needed|necessary|it)\b|\b(?:another|other|last|previous) (?:roofer|company|contractor|guy)\b|\b(?:they|he|she|company|roofers?|contractors?|guys?|insurance|adjuster|someone|somebody|nobody) (?:\w+ ){0,3}(?:cancel\w*|reschedul\w*|moved|changed)\b/;
export const cancelsVisit = (t) => CANCELS.test(bare(t)) && !OTHERS_CANCELLED.test(bare(t));
// Late with money or papers is not late for the visit: "we are 10 minutes late on the payment". The money has
// to be what is late: "got the paperwork, running behind" and "running late for the roof check" are about the visit.
const WHOSE = "(?:(?:the|my|our|your|this|that|a|an|insurance|first|second|last|next|final) )*";
const MONEY = "(?:payments?|bills?|rent|deposit|invoice|mortgage|premium|paperwork|money)";
const LATE_MONEY = new RegExp(`\\b(?:(?:running|run|am|are|is|be|been|get|getting) ){0,3}(?:(?:a|an|about|around|like|maybe|few|little|bit|\\d+|minutes?|mins?|hours?|days?|weeks?) ){0,4}(?:late|behind) (?:(?:on|with|paying|making|sending)(?: (?:paying|making|sending|getting))? ${WHOSE}(?:${MONEY}|check)|for ${WHOSE}${MONEY})\\b`
  + `|(?:^|, |\\b(?:and|but|so|because|that|think|afraid|sorry|hey|hi|ok) )${WHOSE}(?:${MONEY}|check)(?: (?:is|are|was|will|would|be|been|has|might|may|going|to|gonna|running|get|getting|there|come|coming|just|a|an|about|around|like|maybe|few|couple|of|little|bit|\\d+|minutes?|mins?|hours?|days?|weeks?))* (?:late|behind)\\b`, "g");
// "im late", said about themselves, with no more than a word or two in front.
const I_AM_LATE = /(?:^|, )(?:(?:sorry|hey|hi|ok|so|oh|you|you guys|just|and) ){0,3}(?:i|we) (?:am|are|might be|may be|will be) (?:(?:a|so|too|very|really|little|lil|bit|few|minutes?) ){0,3}late(?! (?:to the (?:game|party)|night))\b/;
export const wantsChange = (t) => {
  const said = bare(t.replace(/[^a-z0-9:]+/g, (gap) => (/[.!?;,\n]/.test(gap) ? " , " : " ")).trim().replace(LATE_MONEY, " x "));
  return CHANGE.test(said) || I_AM_LATE.test(said) || (SHIFTED.test(said) && !HAPPENED.test(said));
};

// ---- R11: addresses, read from the customer's own text

const STREET = "(?:st|street|rd|road|dr|drive|ave|avenue|ln|lane|ct|court|cir|circle|blvd|boulevard|hwy|highway|way(?!\\s+(?:out|too|more|back|over|past|up|down|to|off|in)\\b)|pl|place|trl|trail|pkwy|parkway|loop|ter|terrace)";
const NOT_A_NAME = "(?:minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|yrs?|story|stories|storey|feet|foot|ft|inch|inches|squares?|layers?|late|early|am|pm|a\\.m|p\\.m|o'?clock|is|are|was|were|it|its|running|meant|need|needs|dogs?|cats?|kids?|cars?|bedrooms?|beds?|baths?|leaks?|shingles?|spots?|holes?|houses?|dollars|bucks|percent|people|of|on|in|at|the|a|my|and|or|for|to|from|other|others|more|times?|works?|please|thanks|ok|yes|no|not|off|right|between|roofs?|rooms?|windows?|gutters?|vents?|pieces?|buckets?|open|good|best|would|will|can|down)";
const NAME = `(?!${NOT_A_NAME}\\b)[a-z0-9][\\w.'-]{0,24}`;
// "Unit 2", "apt b", but not "lots of damage" or "unit is upstairs".
const UNIT = "[\\s,]+(?:#\\s?\\w{1,5}|(?:apt|apartment|unit|suite|ste|lot|bldg)\\.?(?:\\s?#?\\s?\\d\\w{0,4}|\\s+#?(?:[a-z]\\d{0,3}|one|two|three|four))\\b)";
const UNIT_AFTER = new RegExp(`^${UNIT}`, "i"); // "310 W 5th St Lumberton apt 12"
const ADDRESS = [
  new RegExp(`\\b\\d{1,6}[a-z]?\\s+(?:${NAME}\\s+){1,5}?${STREET}\\b(?:\\s+[nsew]\\b)?(?:${UNIT})?`, "i"),
  /\b\d{1,6}\s+(?:old\s+)?(?:us|nc|sc|state|highway|hwy|route|rt|county road)[\s-]*(?:highway|hwy|road)?\s*\d{1,4}\b(?:\s+[nsew]\w{0,4}\b)?/i,
  /\bp\.?\s?o\.?\s?box\s+\d+/i,
  /\b(?:rr|rural route)\s*#?\d+,?\s+box\s+\d+/i,
  /\bcorner of\s+(?:[\w.'-]+\s+){1,4}?(?:and|&)\s+[\w.'-]+(?:\s+(?:st|rd|dr|ave|ln|hwy|blvd|road|street|drive|lane)\b)?/i,
];
const LOOSE = new RegExp(`^\\s*(?:it'?s\\s+|its\\s+)?(\\d{2,6}(?:\\s+${NAME}){1,4})\\s*[.!]*\\s*$`, "i");
// Words that follow an address without being part of it. "415 Oak Dr tuesday works" is a street and a day.
const NOT_A_TOWN = "(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:days?)?|today|tonight|tonite|tomorrow|tmrw|tomorow|tommorow|mornings?|afternoons?|evenings?|noon|weekends?|weekdays?|any ?time|any|every|next|this|that|these|early|earliest|asap|soon|now|right|around|about|while|after|before|since|until|till|by|if|as|also|and|then|still|just|both|all|every|each|he|she|they|them|him|her|his|our|your|their|should|could|might|may be|must|does|did|do|am|been|be|being|lets?|let's|think|want|wants|like|prefer|use|used|make|sure|works?|working|fine|great|perfect|better|available|free|home|house|property|rental|roof(?:ing)?|roofs|leak(?:s|ing|ed|y)?|drip(?:s|ping)?|water|rain|ceilings?|walls?|shingles|damaged?|storm|hail|wind|missing|repairs?|replace(?:d|ment)?|fix(?:ed)?|inspection|estimate|quote|visit|appointment|book|schedule|cancel|reschedule|stop|text|email|phone|cell|number|name|my|me|us|mine|brick|blue|yellow|two|one|three|(?:white|red|green|brown|gr[ea]y|tan)\\s+(?:house|home|brick|door|one|roof|trailer|truck|siding|shutters))";
const TOWN = new RegExp(`^(?:[\\s,.]+(?:in\\s+)?(?!(?:${NOT_A_NAME}|${NOT_A_TOWN}|i|we|you|yall|but|so|with|thats?|there|theres|can|when|how|do|if|look|use|gate|call|side|back|front|near|by|behind|says?|said|has|had|have|which|where|who|got|just|because|bring|park|ring|knock|watch|beware|dog|need|leave|see|come|tell|have|go|turn|thanks|thank|please|ok|yes|apt|apartment|unit|suite|ste|lots?|bldg|actually)\\b)[a-z][a-z.'-]{1,20}(?![\\w']))`, "i");
const ZIP = /^[\s,]+\d{5}(?:-\d{4})?\b/;
const SOMEONE_ELSES = /\byou (?:did|worked|roofed|fixed)\b|\blike the (?:one|house|roof|job)\b|\b(?:did|have) you (?:do|work|fix|roof|done)\b|\bwho did\b|\byour (?:office|shop|address)\b|\boffice\b|\bnext door\b|\bneighbou?rs?\b/;

// The words of an address in one spelling: "415 Oak Drive, Apt. 3" and "415 oak dr apt 3" agree.
const SHORT = { street: "st", road: "rd", drive: "dr", avenue: "ave", lane: "ln", court: "ct", circle: "cir", boulevard: "blvd", highway: "hwy", place: "pl", trail: "trl", parkway: "pkwy", terrace: "ter", north: "n", south: "s", east: "e", west: "w", apartment: "apt", suite: "ste", lot: "lot" };
const addressWords = (x) => bare(normalize(x)).split(" ").map((w) => SHORT[w] || w);
const STREET_TYPE = /^(?:st|rd|dr|ave|ln|ct|cir|blvd|hwy|way|pl|trl|pkwy|loop|ter)$/;

// {number, name, type, side, route, unit} of a street address.
function addressParts(x) {
  let [number, ...words] = addressWords(x);
  const unitAt = words.findIndex((w) => /^(?:apt|unit|ste|bldg)$/.test(w));
  const hash = /#\s?(\w{1,5})/.exec(x)?.[1].toLowerCase();
  const unit = hash || (unitAt >= 0 ? words[unitAt + 1] : /\blot \d+/.exec(words.join(" "))?.[0]);
  if (unitAt >= 0) words = words.slice(0, unitAt);
  const isSide = (w) => /^[nsew]$/.test(w);
  const typeAt = words.findIndex((w, i) => STREET_TYPE.test(w) && words.slice(0, i).some((n) => !isSide(n)));
  const side = isSide(words[0]) ? words[0] : typeAt >= 0 && isSide(words[typeAt + 1] || "") ? words[typeAt + 1] : undefined;
  return {
    number, unit, side,
    route: /^(?:(?:old|us|nc|sc|state|county|hwy|route|rt|rd) )+(\d{1,4})\b/.exec(words.join(" "))?.[1],
    type: typeAt >= 0 ? words[typeAt] : undefined,
    name: words.slice(0, typeAt >= 0 ? typeAt : undefined).filter((w, i) => !isSide(w) && !(i === 0 && w === "old")).join(" "),
  };
}

// The same place, perhaps with more or less of it typed. What only one of them says is no difference.
export function sameAddress(a, b) {
  if (!/^\s*\d/.test(a) || !/^\s*\d/.test(b)) return addressWords(a).slice(0, 4).join(" ") === addressWords(b).slice(0, 4).join(" ");
  const [x, y] = [addressParts(a), addressParts(b)];
  if (x.number !== y.number || x.route !== y.route || ["side", "unit", "type"].some((k) => x[k] && y[k] && x[k] !== y[k])) return false;
  if (x.route || x.name === y.name) return true;
  if (x.type && y.type) return false;
  return `${x.name} `.startsWith(`${y.name} `) || `${y.name} `.startsWith(`${x.name} `); // "519 Cliffdale" and "519 Cliffdale Rd"
}
// Nothing but a town left out may differ: "12 Oak St, Raeford" and "12 oak street", but no other town and no "Unit 9".
export function sameWholeAddress(a, b) {
  const [x, y] = [a, b].map((v) => addressWords(v).join(" ")).sort((p, q) => p.length - q.length);
  return sameAddress(a, b) && addressParts(a).unit === addressParts(b).unit && `${y} `.startsWith(`${x} `);
}
// Does the second say everything the first does? If not, the first is kept: "415 oak dr" doesn't drop the "apt 3".
export const saysMore = (old, typed) => { const words = new Set(addressWords(typed)); return addressWords(old).every((w) => words.has(w)); };

// "Actually it's 14 Pine St": this one instead of the one before, not as well. "Something is wrong at 14 Pine St" isn't that.
const INSTEAD = [
  /\bwrong address\b|\btypo\b|\bcorrection\b|\bcorrect address\b|\bnot \d{1,6}\b/, /\b(?:meant|mean)(?: (?:to|say|put|type|it|is|at|the))* \d/,
  /\b(?:actually|oops|sorry|wrong|no|wait)(?: \w+)? (?:it is|(?:the|my|our) (?:address|house|place)(?: is)?|that is|i am at|we are at|should be|make (?:it|that)|use)(?: (?:at|on|really|actually))* \d/,
  /\b(?:actually|oops|sorry|wait)(?: at)? \d(?!.*\b(?:has|needs?|leak\w*|roof|also|is|was)\b)/,
];
export const replacesAddress = (t) => isCorrection(t) || INSTEAD.some((rx) => rx.test(bare(t))) && !/\b(?:also|too|as well|another|rental|other (?:house|property|place))\b/.test(bare(t));

// {address, rest}: the address as typed, and the message without it. Null when there is none.
// asked: the assistant has just asked for it, so "519 Cliffdale" is enough.
export function findAddress(raw, { asked = false } = {}) {
  const text = String(raw).slice(0, 1000);
  const elsewhere = (said) => SOMEONE_ELSES.test(bare(normalize(said))) && !/\bmy (?:address|house|home|place)\b/i.test(said);
  for (const rx of ADDRESS) {
    const m = rx.exec(text);
    if (!m) continue;
    // Only the sentence it stands in counts: "905 Elm St. My neighbor said yall were good" is their own.
    if (elsewhere(`${text.slice(0, m.index).split(/[.!?;\n]/).at(-1)}${m[0]}${text.slice(m.index + m[0].length).split(/[.!?;\n]/)[0]}`)) return null;
    let end = m.index + m[0].length;
    for (let i = 0; i < 5; i++) { // up to five more: words of town and state, a zip code, a unit
      const more = ZIP.exec(text.slice(end)) || UNIT_AFTER.exec(text.slice(end)) || (/^\s*[.!?](?:\s|$)/.test(text.slice(end)) && !/\bst$/i.test(text.slice(0, end)) ? null : TOWN.exec(text.slice(end)));
      if (!more) break;
      end += more[0].length;
    }
    const rest = `${text.slice(0, m.index).replace(/(?:\b(?:it'?s|its|i'?m at|we'?re at|(?:i|we) live (?:at|on)|my address is|(?:the )?(?:address|house)(?: is)?(?: at)?:?|address|at)\s*)+$/i, "")} ${text.slice(end)}`;
    return { address: text.slice(m.index, end).trim().replace(/[.,!]+$/, "").slice(0, 200), rest: rest.replace(/^[\s.,!]+/, "").trim() };
  }
  const m = asked && !elsewhere(text) && LOOSE.exec(text);
  return m ? { address: m[1].trim(), rest: "" } : null;
}
