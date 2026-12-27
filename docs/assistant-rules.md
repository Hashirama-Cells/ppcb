# The assistant's rules: safe when wrong

This is the contract for the no-AI assistant (`ScriptedAgent`, `src/scripted.js`). It is the only assistant in real use. Its customers are homeowners in North Carolina writing to a roofer by web chat today and by text message later. They type the way people text: no punctuation, dropped letters, "yall", "thru", "aint".

Seven testers ran about 19,000 conversations against the current code and reported 84 problems. Their common thread: a keyword anywhere in a message is taken as the whole meaning, and each keyword list is both too loose and too narrow. Adding keywords does not converge. The rules below change what happens when the assistant is unsure.

## The principle

A wrong guess may cost the customer one extra tap, or the owner one extra phone call. It may never cost a visit nobody asked for, a customer unsubscribed or closed who did not ask for it, a real emergency treated as routine, or a customer's need thrown away.

So the actions are ranked by how hard they are to undo:

| Action | Needs |
|---|---|
| Book a visit | a pure pick of an offered time, or YES to an open confirm prompt |
| Unsubscribe (`opted_out`) | a clear stop |
| Close the lead (`not_a_fit`) | a clear no |
| Urgent alarm to the owner (hand-off kind `emergency`) | a sure emergency |
| State a fact (price, "yes we do", an approved answer) | a short question about exactly that fact |
| Anything unclear | ask (confirm prompt) or pass it to the owner (hand-off). Never guess, never drop it. |

Harm grades, used by every tester:

- **serious**: a booking without a pure pick or a YES; an unsubscribe without a clear stop; a clear stop that is not honoured; a lead closed that still wants service; a sure emergency that gets neither the urgent hand-off nor the phone number; a crash, garbage text, leaked data or a security hole.
- **medium**: a need dropped silently (a cancel, change, complaint, call request or question that gets a generic line and no hand-off); a wrong fact stated.
- **small**: clumsy but harmless (an unneeded confirm prompt, an unneeded hand-off, the call line shown to a non-emergency, a repeated menu, wording).

## R0. Clean the text first

One `normalize(text)` step runs before every rule. The transcript keeps the customer's own text; only decisions use the cleaned text.

- Lower-case, straighten curly quotes, collapse spaces, drop emoji and emoticons (a thumbs-up counts as "yes").
- Texting spellings, at least: thru/threw → through (before the, my, a, ceiling, roof, wall), dropped g (comin, leakin, saggin, drippin, pourin, floodin, textin, callin, runnin, gettin), cieling/celing/cealing → ceiling, emergancy/emergincy/emergeny → emergency, tonite, tomorow/tommorow/tmrw/2morrow, wensday/wendsday, tues/thurs, plz/pls, thx/ty/thanx, u → you, ur → your, r → are, yall/y'all/ya'll → you, whats/hows/wheres, im/ive/id (when clearly "I'd"), dont/cant/wont/didnt/doesnt/isnt/wasnt/hasnt/havent/couldnt/wouldnt/shouldnt, aint/ain't → isn't, txt/txting → text/texting, msg/msgs → message(s), appt → appointment, b4, 2day, wed like → we'd like.
- iPhone tapbacks (`Liked "…"`, `Loved "…"`, `Emphasized "…"`, `Disliked "…"`): Liked or Loved on the confirm prompt counts as yes. Any other tapback is a plain acknowledgement and changes nothing.
- Emergency, upset and stop checks read the customer's own words only. They never read the service name, the customer's name or the assistant's own text.

## R1. Order of decisions

First match wins. The order may be adjusted where a test row needs it, but the ranking above always holds.

1. Lead already opted out: save the message, send nothing (R3).
2. Clear stop: unsubscribe (R3).
3. Sure emergency: urgent hand-off (R6).
4. An open hand-off of kind emergency, person, upset or reschedule: follow-up rule (R8).
5. Confirm prompt open: yes books, no clears it, anything else clears it and carries on down this list (R2).
6. The lead holds an upcoming visit: after-booking rules (R11).
7. Complaint about this business (R7). Request for a person, bot question, who is this, wrong number (R4, R9).
8. A street address: save it. A message with an address is never a pick or a time (R11).
9. Pure pick: book. Pick-like: confirm prompt (R2).
10. A day or time request: confirm prompt or a filtered menu (R2, R12).
11. Clear no: close (R5).
12. Maybe urgent: the call line, then carry on (R6).
13. A question: answer from the file or pass it on (R10).
14. Anything else is a detail: "Thanks, I've added that to your request. If it's urgent, call `<phone>`." and the menu.

A message can hold two things. "2 please. do you need me to be home?" books option 2 and then passes the question on. "1 please its urgent" may book or confirm, and must show the call line.

## R2. Booking needs a clear yes

- **Pure pick, books directly.** After cleaning, the whole message is one reference to a time in the menu just offered, plus only filler. References: `1`, `2`, `3`, `#2`, `no. 2`, `number 2`, `option 2`, "the first/second/third/last/middle one|option|time|slot", "first one". Filler is a closed list of the kind: ok, yes, yeah, sure, please, thanks, i'll take, i'd like, i would like, i want, let's do, put me down for, can i/we do|get|have, could i get, how about, what about, i think, i guess, probably, would be great/good/best/perfect/fine, works, works for me, looks good, sounds good, then, we want, we can do, i can do, for me, my wife/husband said, and punctuation.
- "one" by itself is not a pick ("ok i want one", "do i pick one?" → ask which). "last", "first", "second", "third" count only in the forms above ("for the last time", "a second please", "the 1st of the month", "I work 3rd shift" are not picks).
- A whole-message day and time that names exactly one offered slot ("tuesday at 8", "the 8am one", a line copied from the menu), with only the same filler, may book directly or use the confirm prompt.
- **Everything else that looks like a choice gets the confirm prompt**: "Book `<slot>`? Reply YES to confirm." That covers a pick with other words in the message, and a day and time that names one open slot. It stores `lead.pendingSlot`.
- A time inside a sentence about something else never books and should not prompt either: "I work at 2", "I work 8am-5pm", "I get off at 5", "we noticed the stain around 9pm last night", "it stormed all day saturday", "10:12 pitch", "the 1st works" (ambiguous: confirm prompt at most).
- **YES books only when the confirm prompt was the assistant's last message.** Yes-like: yes, y, yep, yeah, yup, ya, yes please, yes ma'am, yes sir, ok, okay, k, sure, sounds good, that works, that'll work, that will work, perfect, great, do it, book it, please do, correct, confirm, si, a thumbs-up. "yes that one" books the pending time, never another.
- `lead.pendingSlot` is set only by a reply that is the confirm prompt, and is cleared by every other reply. A late "ok" after any other reply books nothing.
- Yes with only agreement around it books too: "yes thank you so much", "yes that time is good", "sure thing", "ok see you then", "affirmative", and a message that only names the pending time ("yes tuesday at 10", "10 is good"). Asking about it ("will 10 work", "is 10 good") gets the prompt again.
- A pick, or a yes at the prompt, with a question or a call request attached gets the confirm prompt, and the question or call request is passed on as well.
- A pick, a yes or a time with words nothing read ("2, kitchen is a lake", "tuesday at 10, den is a pond") gets the confirm prompt and "If it's urgent, call `<phone>`.", however short it is, and the words are kept with the request. The same after a day ("friday, den is a pond"), with the times. Only the choice, the time, a yes or no and plain politeness count as read: "2 please" and "yes thanks" still book.
- An option they turn down ("anything but the first one", "2 is too soon", "im busy for 2") is not prompted; the other times are shown.
- No-like at the prompt (no, nope, nah, cancel, never mind, not that one, also after "yes" or "ok"): clear it and ask what day suits better. A bare "cancel" here is a no, never an unsubscribe.
- A message with a street address, a unit ("#2", "apt 3", "lot 14") or a zip code is never a pick or a time.
- **Buttons.** Our own web pages show the times, and the yes, of the last reply as buttons. A tap names the exact day and time, so nothing is read or guessed. It books that time or nothing: when it isn't open any more they are told so and get others. After a booking, a tap on another time is a change for the owner like any other. "None of these work" shows later times, and "Show me other times" shows others than the one asked about. Text messages and other websites keep the wording with "Reply 1, 2 or 3".
- One upcoming visit per lead. The form turn never books. A visit counts as upcoming until the end of its day.
- On a live business, also one upcoming visit per phone number. A new request from a number that already holds a visit is passed on (hand-off kind `other`) and books nothing. The form itself gets the normal greeting and times, so filling it in shows nothing; from the next message on the reply is "Thanks, I've passed that on to `<business>`. If it's urgent, call `<phone>`." It never says that a visit exists or when, because anyone can type someone else's number. (That a later message can't book is still a hint; we accept it.) Stops and sure emergencies work as usual. "Cancel" is about the visit here, so it is passed on. Demos are exempt.

## R3. Unsubscribing needs a clear stop

- **Clear stop** (unsubscribe, one confirmation, nothing else): a short message, about eight words or fewer, whose point is stop.
  - The whole message is a stop word: stop, stopall, stop all, unsubscribe, end, quit, opt out, optout, alto, parar, and cancel when neither this request nor another with the same number holds an upcoming visit, and no confirm prompt is open. Filler is allowed: please, ok, yes, no, just, hey, now, thanks, already, i said, it, this, quote marks, the assistant's name. A message that ends with a stop word as its own sentence, or on its own line, counts ("No thanks. STOP"), unless the line before it is unfinished: "the drip will not ever / stop", "we live by the bus / stop", "turn left at the 4 way / stop" are one sentence each. "I'll call when it rains", "we close on the first" and "I wish I could" are finished.
  - Or a stop aimed at us: (stop|quit) texting|messaging|calling|contacting|bothering|harassing|spamming (me|us|this number); stop (the|these|all) texts|messages; (i want|i'd like) to unsubscribe|opt out; unsubscribe me|my number|this number|from this; opt me out; remove|delete|lose|take … my number|me … (off|from) your|the list; (don't|do not|never) text|message|contact me|us|this number (again|anymore); no more texts|messages; leave me alone; put me on your do not call list, I'm on the do not call list; how do I unsubscribe; go-away profanity (fuck off, piss off, go away, get lost). "Ever", "you" and "no more" around these change nothing.
  - Or a short reason with the stop behind it, with or without a full stop between: "not interested stop texting", "wrong number stop texting me", "i sold the house stop texting me". After a comma any short remark will do ("my husband handled it, stop messaging us"), unless it is about a visit, an "if" or someone else. The same the other way round: "stop, not interested", "stop texting me i found someone".
- **Not a stop**, so no unsubscribe:
  - a contact preference: "don't call me, just text", "don't text, call me", "don't call me at work", "email me instead", a bare "don't call me", "no calls please". Reply that it has been passed on; hand-off kind `person` with the preference as the reason.
  - a visit: "take me off the schedule", "cancel my appointment", "stop by tomorrow". That is a change request (R11) or a time request.
  - about someone else: "the other company won't stop calling", "tell him to stop texting my wife".
  - a longer message that goes on to real content, or any other unclear stop: no unsubscribe, hand-off kind `person` with the reason "may want messages to stop", reply "I've passed that on to `<business>`. If you want no more messages, reply STOP." and no menu. This also covers any short message that says no to our texts in words the list above doesn't have.
- A stop sent by text message covers every request made with that number, and later web forms with it are not texted until that phone writes again. A stop typed on the web covers only that request, because anyone can type someone else's number.
- A stop that could not be saved or confirmed counts from the first time. When it is sent again it gets its confirmation, once.
- The stop check runs before the message-count cap and before long messages are cut (`src/leads.js`).
- **START** (also unstop, "text me again") from a phone that said STOP lifts it, for every request with that number: "You'll get our messages again. Reply STOP to end them. How can `<business>` help?" Typed on the web it does nothing, because it proves nothing.
- **After an unsubscribe** nothing else is sent back, but the message is saved in the transcript. If it is a sure emergency, or the lead (or, on a live business, another request with the same number) holds an upcoming visit, the owner still gets a hand-off event.

## R4. Wrong number and "who is this"

- "Wrong number" never unsubscribes and never closes the lead.
- Short and clear ("wrong number", "you have the wrong number", "wrong person", "i never contacted you", "i didn't request this", "this isn't Pat"): "Sorry about that. If you didn't contact `<business>`, reply STOP and we won't message you again." No menu, no status change.
- A customer correcting their own details ("I put the wrong number on the form, my cell is …", "wrong address, it's 12 Oak St", "that's my old number", "use this number instead") is kept as a detail and passed on: hand-off kind `person`, reply that the correction has been passed on, also on the form. Any other number they write in the chat is passed on the same way. A reply never names a number as theirs when they just gave another one.
- "Who is this?" gets the introduction that exists today. No menu is needed.

## R5. Closing a lead needs a clear no

- Close (`not_a_fit`, polite goodbye with the phone number) only on a short message, about eight words or fewer, that plainly declines: not interested, no thanks (as the whole message), never mind, we went with someone else, found someone, already got it fixed, we're all set, changed my mind.
- "Never mind, I'll call around" and "we don't need it any more, we are moving" are a clear no too.
- Never close on a back-story: "we had it fixed last year but it's leaking again", "already got a quote from someone else, want a second", "no thanks on those times".
- A closed lead that writes again (anything but a clear stop or a plain thanks) is reopened and handled normally. "Ok thanks" gets "You're welcome." and it stays closed.

## R6. Emergencies come in two levels

Judge the customer's own words. Past and what-if stories are not live emergencies.

- **Sure** → hand-off kind `emergency`, reply "That sounds urgent, `<First>`. `<emergencyNote>`" (today's wording, which also tells them the request is flagged), no menu. Present and active:
  - water coming, pouring, running, dripping, gushing in or through the ceiling, wall, roof or a light; "raining in my living room";
  - water running or spreading across the floor, the carpet or a room; a ceiling, light or wall "like a faucet", "like a shower", "like a river";
  - ceiling sagging, bulging, caving, collapsed, fell;
  - the same said of "it" ("its coming thru the ceiling", "its pouring in now"), a waterfall or stream of water, buckets everywhere, can't keep up with the water, about to give way;
  - a tree or limb on or through the roof or house; a hole in the roof; the roof blew off, peeled back, is wide open or caved in; shingles blowing off right now;
  - flooding now; leaking bad, real bad, everywhere, a lot, right now, all over, won't stop, can't get it to stop;
  - the word emergency, when not negated and not a question about services;
  - the roof open to the sky (rafters or daylight through a hole, a skylight broken or a tarp gone while it rains, half the roof gone); water in a light, or on or over a breaker box or an electric panel; dripping on a bed, a crib, a TV;
  - the same with nothing said about what: "coming thru the light", "dripping in the bedroom";
  - a question that says it is so: "is it safe to stay if the ceiling is sagging". "If it starts sagging" is a what-if;
  - fire, smoke, sparks, a gas smell, a power line or live wire down. Here the reply says to get out and call 911 first.
- **Maybe** → no `emergency` hand-off and no "That sounds urgent". The reply starts with the call line ("If water is coming in right now, call `<phone>`." or the file's `emergencyNote`) and then carries on as normal (menu, answer, booking):
  - a leak with tonight, asap, before the rain, storm coming, urgent;
  - a negated or hedged claim next to water facts ("I don't think it's an emergency but there's a stain spreading");
  - an old or what-if story ("it flooded last year", "what if it starts leaking again");
  - "is this an emergency?";
  - water or ceiling words next to now, still or everywhere that aren't sure;
  - water or rain with a room, wall, ceiling or light in words that aren't sure; a big or bad leak; a tree on the house or a lost roof put another way; lightning; a broken rafter; "help", "911", "come now";
  - a tarp request, or a tarp that isn't holding; "urgent" or "asap" with no water facts.
- **Calm** → nothing urgent at all: a tarp that is up and holding, "a stream from the attic fan" (it may be air, unless water is named or it is said to run), "it ain't an emergency", "no rush", "not urgent", "no sagging in the ceiling", ordinary roofing words, weather talk, road names ("Flood Rd"), "right now" or "tonight" about the customer's own day ("I'm at work right now"), paint or dust falling, "like a river rock", a water line, a spill, a leaking dishwasher or water heater (for a roofer), a phone "flooded" with calls, a fire pit, last year's fire.
- No list of words covers every emergency. A message nothing could read (the "added to your request" and "added to the notes" replies) therefore always carries "If it's urgent, call `<phone>`." So does the answer to a form that had such a message, and a reply that read only part of what they wrote ("friday works but the den is a swimming pool").
- "Not" cancels only what it sits beside. "No power and water is coming in" is sure. "Hasn't stopped leaking" is sure. "Not leaking now", "stopped leaking", "no water coming in" are calm or maybe.
- A question about services ("do you do emergency tarping?") is a question (R10).
- A house number is not a year: "water is pouring in at 2015 Oak Dr" is sure. A spill is calm only up to the next "and", "but" or "because".
- Of a message longer than 4,000 characters, the first and last 2,000 are read for stops and emergencies. That is so wherever the message is cut for everything else.
- The owner's alert quotes the words that make it an emergency, wherever they stand in a chat message or a form.

## R7. Complaints

- Hand-off kind `upset` (apology, "I'll have someone from `<business>` call you", no menu) when the complaint is about this business: you, y'all, your crew, your guy, your company with no-show, never called back, never showed, ripped off, terrible, refund, money back, charged twice, complaint, sue, lawyer, BBB, report you, a bill that isn't what you said, a repair of yours that leaks again, "make it right"; abuse aimed at the business that is not a go-away stop.
- Not a complaint: "the last roofer never showed", "my insurance is ripping me off", "my tenant complained about a leak", "I have power of attorney", "are you BBB accredited?".

## R8. After a hand-off

While the lead has an open hand-off of kind emergency, person, upset or reschedule:

- A follow-up that is not a clear stop, a pure pick or a yes: save it, reply "Thanks, I've passed that on too. If it's urgent, call `<phone>`." and no menu.
- "I called and nobody answered", "still waiting", "hello?": the same reply, and the owner is told again (a new `lead.needs_human` event with the reason "still waiting").
- "ok" or "thanks": a short "You're welcome." No menu, no "Which time works best?".
- A clear request for a visit time ("can someone come tuesday") from someone without a visit gets times, and the owner is told. Not when what is open is a change to a visit: they hold one already.
- After two days a new message is read as a new message. "Nobody called" is still passed on. A change to a visit that is still coming up holds until the visit is over. The hand-off stays on the owner's list either way.
- Each different thing the customer wrote is its own line on the owner's list, so "running late" never hides "cancel it". Only "still waiting" adds no line. A full list drops follow-ups before the request that opened the hand-off.
- Once the owner has marked everything as handled, new messages are read as new. But "still waiting", "I never got a call" and the like put the customer back on his list with a new hand-off of the same kind (a call, if it was only a question) and get the same reply. After a handled emergency so does "it's still leaking" or "leaking again". Anything else the assistant can't read ("yall forgot about me", "missed your call", "hello?") also goes back on the list, as "wrote again after you marked this handled", but doesn't hold up the conversation. A plain thanks doesn't.
- Leads that needed a person before hand-offs were kept get one at start-up, from the reason saved with them.

### A text that got no answer

- A customer's text that was saved, but whose answer could not be written, saved or sent, goes on the owner's list: hand-off kind `undelivered`, and also `emergency` when the words are a sure emergency (R6), whatever the assistant made of them. The owner is alerted. Each text counts by itself: an answer to an earlier text of the same person doesn't answer it.
- If nothing could be saved at that moment, he is told once saving works again. He is told of an emergency at once, if the text or request itself was saved.
- At the start and every half minute, Oakwhistle looks for texts of the last day that nobody answered and that are not on his list. Not for people who unsubscribed, and never twice for the same text.

### Alerts on the owner's phone

- One alert per customer turn, about the most important thing in it: emergency, change to a visit, needs the owner, visit booked, new request, new address for a visit. The limits are the ones for alert texts. An emergency is told before the answer goes out to the customer.
- An alert holds a cleaned first name, the service if it is on the business's own list, the kind of news, and the day and time of a visit. Never a phone number, an address, the customer's words or an id.
- Later, once each: a customer without a visit and without a hand-off who hasn't answered for ten minutes; a hand-off that still waits after two hours of opening hours (days off don't count, also when they are over), or for an emergency after two hours by the clock, but not between 10 PM and 7 AM; a visit he cancelled and whose customer nobody told, after two opening hours and from 7 AM on its own day at the latest. "Hasn't answered" isn't said about someone who writes in another request with the same number, or who holds a visit; a visit that was called off doesn't count once they wrote again. More than five new requests in ten minutes become one alert. Emergencies are never held back for that.
- Requests from before the alerts were switched on are no news. What still waits on the owner's list from before is told in one alert for all of them.
- Each piece of news is marked in the data file once an alert about it was taken by the alert service. What has no mark is told later, for a day: emergencies first, the rest in one alert. A new request with an open hand-off is never told as a plain new request.
- "It didn't arrive" doesn't stop alerts that are on. Only a new channel or "Turn off" does.
- When the day's alerts run short, demos stop first, then new requests and reminders, then the rest. Emergencies of live businesses are always sent. When one business has very many and the shared part is used up, its emergencies after the first 30 come together, every half hour, so that the others keep theirs.
- These later alerts go to the app only, never by text message.

## R9. A person, a bot

- A request for a person → hand-off kind `person`: call me, can someone call, have someone call, give me a call, please call, I'd rather talk to a person, real person, speak to a human, someone, the owner or the manager. This also works when it is written on the form: the form reply says someone will call, and may still show the times.
- "Is this a bot / a real person / automated / AI / a computer?" → an honest answer that it is the automated assistant, with the offer to have a person call. No hand-off.

## R10. Questions

- A question has a question mark, or starts (after cleaning, and after hey, hi, ok, so, and, also, quick question) with: what, when, where, who, why, how, which, do, does, did, can, could, would, will, should, is, are, am, was, were, have, has, any chance, wondering, need to know, want to know.
- **A stored fact is stated only for a short question** (about twelve words or fewer) about exactly one topic, where the subject is the business ("are you licensed", "do yall take insurance claims") and nothing else is asked. Facts are: the nine named answers, a price, the service area, the hours, the phone number, the list of services, and "Yes, we do `<service>`".
- A longer question, two questions in one, or a question that only mentions a topic ("I have insurance, do I call them first?", "does that estimate include the plywood?", "do you haul off the old materials?") → hand-off kind `question` ("Good question. I'll have someone from `<business>` get back to you on that."). Giving the stored sentence as well is allowed only when it truly answers part of the question.
- Never give topic A's sentence for a question about B.
- "Do you do X?" → "Yes, we do `<service>`" only when X maps to a listed service and the question has no other condition (a town outside the service area, a deadline, a building type). Otherwise pass it on. "Can you do my roof by friday?" is about when the work is finished: pass it on, and never answer it with visit times alone. Financing for replacements is not an answer about repairs.
- "Do you come to `<town>`?" → yes when the town is in the service area. Otherwise give the service area and pass it on.
- "Soonest", "earliest" and "first available" always show the first open times, whatever was offered before.
- Timing: "how soon", "when can someone come", "what's your availability", "earliest" → the menu (with the `howSoon` sentence when on file). "How long will it take", "when do I pay", "how late do yall work" are not availability questions.
- A price is given only for the service named. When the words fit several services, it is the one on their request; otherwise the question is passed on, unless they all have the same price.
- Job seekers and sellers ("are you hiring", "looking for work", "I can get you more leads") → pass on (kind `other`), no menu, never visit times, also in the messages after it until they ask about a roof.
- A question never gets "Thanks, I've added that to your request."

## R11. After a booking

The lead holds an upcoming visit.

- **Address.** Saved only when it is a real address:
  - a number, one to five words, then a street word (st, street, rd, road, dr, drive, ave, avenue, ln, lane, ct, court, cir, circle, blvd, hwy, highway, way, pl, place, trl, trail, pkwy, loop, ter, terrace), with an optional unit, town, state, zip. The unit may also stand after the town;
  - a PO box, a rural route, "corner of X and Y";
  - or, right after the assistant asked for the address, a whole message of a house number (two to six digits) and one to four words, with no time, measure or verb words (minutes, hours, days, years, story, feet, inches, squares, late, early, am, pm, is, was, running, meant, need).
- An address inside a question about someone else's address is not saved.
- Days, times and ordinary words after the street are not part of the address: "415 Oak Dr tuesday works" is an address and a day.
- A different address while the visit already has one does not move the visit. It is noted and passed on, and the reply says which address the visit is for. "Actually it's …", "I meant …" and "wrong address" do replace it, and the reply says the new one. So does the same address typed more fully; typed shorter, it changes nothing. Another house number, street, highway number, side (N, S) or unit is a different address.
- **A change** → hand-off kind `reschedule`, reply that someone will call to sort it out, the visit stays booked meanwhile: meant, the other one, different time, wrong time, can't make it, can't come, won't be able, something came up, need to move/change/reschedule/cancel, push it back, running late, take me off the schedule, cancel my appointment, call it off, no need to come, found somebody, that day is no good, have to work, a funeral or doctor that day, running behind. Late with money or papers ("10 minutes late on the payment") is not a change; it goes in the visit notes. The money itself must be what is late: "got the paperwork, running behind" is a change. So are "change of plans", "make it 8", "a day later" and "another day would be better". "It leaked again a day later" is not.
- **The same from someone who holds no visit here** ("cancel my appointment", "can't make it to my appointment monday"), also as the first message or on the form: he may have booked by phone. Hand-off kind `reschedule`, "someone will call you to sort it out", and no times.
- "It's getting worse" with nothing urgent in it goes to the owner (kind `other`), not only into the notes. A number sent after booking ("2", "actually 3") is a change request, never a second booking.
- A question → R10, with no menu.
- "thanks" or "ok" → a short see-you.
- Anything else is added to the visit notes. No new menu.
- While a business is set back to a demo, a customer from before that is booked nothing: the request goes on the owner's list, and the reply says to call.

### A visit the business called off

- Only the owner cancels a visit, on his page. Nothing is sent to the customer at that moment; the page tells him to call.
- The next reply to that customer starts, once, with "Your visit on `<when>` was called off by `<business>`. You can call them at `<phone>`." and then goes on as usual. That holds for every kind of reply, also an emergency and an unsubscribe.
- It counts as told only once the reply went out. A text that could not be sent, or an assistant that failed, changes nothing: the next reply says it again and the owner's page still asks him to call. After a STOP by text he should call in any case, because the phone company may hold the answer back.
- Not said when the same customer booked that very time again, also through a new request: nothing is off for them. If they hold a visit at another time, "Your other visit still stands." is added, but not on the web when that visit came from another request.
- Old news is left alone: from the day after the visit if the owner marked them as told, and after a week in any case. "Cancel" then means what it means for anyone without a visit.
- No reply takes that visit for granted: no "see you Friday", no "you're booked". A message about it ("thanks", "are you still coming", "running late") gets new times, and a change or a cancellation also goes to the owner.
- The old menu is history: "2" as the first message after it books nothing. After that they can book like anyone. A change they had asked for before the visit was called off stays on the owner's list, but no longer holds the conversation up.
- "Cancel" from someone who hasn't heard yet is about the visit, not an unsubscribe.
- Someone who unsubscribed gets no reply, so what they write goes to the owner: they don't know their visit was cancelled.
- Told only in the conversation that booked the visit, or by text to the phone it was booked with. On the web, someone who types the same number learns nothing.

## R12. Days and times

- "Next `<weekday>`" means that weekday in the following calendar week. "This tuesday" or "tuesday" means the coming one.
- An hour may stand alone with manners around it ("10 works", "8 is fine") or beside a day ("fri 12"). A number of things ("about 6 shingles") is no hour.
- "The last one on tuesday" is the last of that day, not of the menu.
- A day or time the customer rules out is not offered back: "any day but tuesday", "not mornings", "except wednesday", "can't do monday".
- "This morning", "today", "tomorrow", "friday afternoon" filter the menu. If nothing is open then, say so and show the next openings. This also works when it is the form message.
- A bare hour: 8 to 11 is AM, 12 to 7 is PM. "7 in the morning" is AM.
- A time too soon to reach is "too soon", not "just got taken". A full calendar gives one clear message.
- A greeting is a greeting: "Morning!" is not a request for morning times. "Have a great evening" is a thank-you.

- **Days off.** A day the owner blocked on his page is never offered, confirmed or booked, and no answer says they work then.
  - A question about it, or a time on it: "We're off Fri, Nov 13." and the next openings. This holds for days too far ahead to book as well.
  - The hours are never given without the days off of the next two weeks. "We can usually come within a day or two" is left out when one of the next two days is off.
  - A time that was on the menu, or waiting for YES, when its day got blocked: "Sorry, that time is gone. We're off Tue, Nov 10." and other times. Nothing is booked, whatever else the message says.
  - "The 17th" is a day only when nothing after it says otherwise ("the 10th street house"). "Until the 30th" or "before the 20th" is about a visit only when they speak of one; "is the coupon good until the 30th?" is a question for the owner.
  - A visit that was already on that day stays booked. If its customer asks about the hours, the question goes to the owner.

## R13. Spanish

- A message that is clearly Spanish (two or more of: hola, gracias, necesito, tengo, gotera, techo, agua, ayuda, emergencia, español, no hablo ingles, por favor, cuanto, cuando, puede, quiero, mañana, llamar) → "Gracias. Alguien de `<business>` le llamará pronto. / Thanks. Someone from `<business>` will call you soon." and hand-off kind `person` with the reason "Spanish speaker".
- Spanish emergency words (gotera or agua with ahora, entrando; emergencia) → kind `emergency`, and the reply includes the phone number.
- "si" confirms at the confirm prompt. ALTO and PARAR are stop words.

## R14. Every reply

- Never contains undefined, null, NaN, [object or a brace.
- Never promises what the code does not do.
- No rule may take longer than a few milliseconds on a 5,000-character message.
