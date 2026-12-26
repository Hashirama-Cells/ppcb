# Build plan: get LeadBot ready for a first paying roofer, one piece a day

## Context

The new version (`c070362`) is live and works as a demo. A real roofer still couldn't use it:
- nothing alerts them when a customer writes;
- "Needs you" can never be cleared, because nothing sets `handledAt`;
- they can't block a day off or cancel a visit;
- customers have only the demo page.

The user said "finalize everything", chose **Ready for a first client**, and wants it **built each day**. Texting stays off. Results summary, new sales papers and texting research are not part of this.

## How the daily build works

- One scheduled task sends a message into this session every day at 1:42 PM New York time (`create_trigger`, `CRON_TZ=America/New_York 42 13 * * *`, `initiation: human_request`). Day 1 starts as soon as this plan is approved; the timer covers the days after.
- This plan is saved as `docs/build-plan.md` with a tick box per day, so a replaced machine loses nothing. Each run does the next unticked day and nothing else.
- Each day: build, `npm test` and `phrase-report --all` green, independent review, fix, then commit and push to `backup/push1`. That branch doesn't deploy.
- A day that isn't finished stays unticked and continues in the next run. One job at a time, at most 5 agents a day, because of the usage limit.
- Each run ends with a short plain message: what was built, what is weak.
- **The live site changes only after the user says yes to that push.** The timer firing is not a yes. I ask twice: after day 1 and after day 7.
- After day 7 I delete the scheduled task. If the user says stop, I delete it at once.

## The days

- [x] **Day 1: last known mistakes** (`src/scripted.js`, `src/reading.js`)
- A short pick plus something unread ("2, kitchen is a lake") gets the confirm prompt **and** the phone number, and the words are kept.
- "water running across the floor" and "like a faucet out of the ceiling" raise the alarm.
- Fewer false alarms: "stream from the attic fan", "tarp is holding fine", "late on the payment".
- "the drip will not ever / stop" across a line break doesn't unsubscribe.
- An alert about a long form quotes the emergency sentence.
- New rows in `test/corpus/round6.json`. Then ask for a yes to push this live.

- [x] **Day 2: a private page for the roofer** (new `src/auth.js`, `public/owner.html`, `public/owner.js`)
- Each business gets a random key. Only its hash is stored, in the data file. The link is `/owner.html?b=<id>#k=<key>`; the key travels in a header, never in a web address the server sees. It can be replaced.
- `authorize()` replaces `adminDenied` in `src/server.js`: operator, that one business, or refused.
- Phone-first page: "Needs you" on top with the reason, the customer's words, Call and **Handled**; then visits; then all requests.
- "Handled" sets `handledAt` only on the items that were on screen, so a newer message isn't cleared by accident.
- The operator dashboard gets "create / copy / replace client link". Its password moves out of the web address. Scripts on both pages move into files, with a content-security-policy.
- `access-control-allow-origin: *` stays only on the public request routes.

- [x] **Day 3: days off and cancelling** (`src/scheduling.js`, `src/tools.js`, `src/store.js`)
- Block and unblock whole days from the roofer's page. `openSlots()` in `src/tools.js` is already the one place that offers times, so it applies everywhere.
- A visit already on a blocked day stays, and the page says so.
- Cancel a visit: sets `cancelledAt` (`isActiveBooking` already reads it), frees the time in `bookedSlots` and `addBooking`, and lets the customer book again. The page says to call the customer, because nothing texts them.

- [x] **Day 4: alerts on the roofer's phone** (new `src/alerts.js`, called from `#emit` in `src/leads.js`)
- Uses ntfy, a free alert app. One alert per customer turn: new request, booked, needs you, emergency (highest priority).
- An alert holds a cleaned first name, the service and the kind of request. No phone number, no address, none of the customer's words, no request id. Tapping it opens the roofer's page.
- The channel name is long, random and kept only in the data file. "Send a test alert" on the dashboard; alerts count as set up only after the roofer confirms the test arrived.
- No booking and no reply for 10 minutes: one alert. Still waiting after 2 hours in opening hours: one reminder. More than 5 new requests in 10 minutes become one summary.
- 8-second time limit; a failed alert is retried once, never blocks the customer's reply, and shows red on the setup checklist.
- Known limits, from ntfy's own docs: 250 alerts a day per sending address, no uptime promise, and the Android app can be late unless "Instant delivery" is on. The setup steps cover that switch. Replies to customers keep giving the phone number.
  - Also: a customer's text whose answer could not be written or sent goes on the owner's list, with an alert if it is urgent, and again after a restart. Needed before texting is switched on for a client.
  - Also: someone whose STOP had to be sent twice gets the confirmation once, and a stop of the server doesn't wait 8 seconds for a silent connection.
  - Left for day 7: a real phone has to show that the app link opens, that an alert arrives and that it makes a sound. The agreement (`docs/service-agreement.md`) still speaks of alerts by text only: day 6.

- [x] **Day 5: the page real customers use** (new `public/request.html`, `public/chat.js`)
- `/r/<id>` for a live business; demos keep `/demo.html`, and each address sends you to the right one.
- Name, phone, tap-to-call, automated-assistant label, and time buttons instead of "Reply 1, 2 or 3". The text consent line shows only when texting is on.
- The chat code moves out of `public/demo.html` so both pages share it.
- A double tap on Send makes one request. A hidden trap field catches spam bots. If sending fails: "We couldn't send this. Please call."
  - Left for day 7: a real phone, autofill and a screen reader on `/r/<id>`. Correcting the form after a lost answer makes a second request; the owner sees both.

- [x] **Day 6: handover** (`docs/`, `README.md`, `scripts/new-client.js`, `src/setup.js`)
- `docs/onboarding-questions.md`: what to ask a roofer. `docs/go-live.md`: every step as phone taps, including the alert app.
- "Download backup" on the operator dashboard, so a copy of the data exists.
- The checklist is red when a live business has no confirmed alerts or no client link.
- Website and agreement wording match what now exists. Prices stay as they are.
  - Added to the plan: deleting one customer, or all data of a business that is no longer live, because the agreement promises it.
  - Left for day 7: a real Android phone has to show that the backup lands in Downloads and that the delete window works with a phone keyboard. Putting a backup back was never tried on Render.

- [ ] **Day 7: final check**
- Fresh testers, a security tester (one client reaching another's data, stolen or replaced keys, customer text shown on pages, alert contents) and the `code-review` skill (high) over everything since `c070362`.
- Practice update from the live version on a made-up data file, and back again.
- Fix, recheck, then ask for the yes to go live.

## Limits kept

- The repo is public: no keys, channel names or customer data in it. Scan before every backup.
- No new dependencies. `render.yaml`, `Dockerfile` and the business files' `demo: true` stay as they are. No pull request. I contact no roofers or customers.
- Outside this machine, the plan creates one scheduled task and pushes to `backup/push1`.

## How it is tested

1. Unit tests per day: `test/auth.test.js`, `test/calendar.test.js`, `test/alerts.test.js`, `test/request-page.test.js`, with a fake alert server and a clock the tests can move.
2. A local run at 390 px with a scratch copy of the sample roofer set to `demo: false`: send a request on `/r/<id>`, get one alert with no phone number in it, open the roofer's page, tap Handled, block tomorrow and see no times for tomorrow, cancel the visit and see its time offered again.
3. A client key is refused on another business and on every operator route.
4. After each live push I read `/api/health` and the pages on the live site.
5. Only the user's phone can prove that a real alert arrives and makes a sound. That is the one check I ask for after day 7.

## Still up to the user before the first paying client

The real roofer's answers, the attorney's look at the agreement, and how they want to be paid.

## Notes for later days

- Speed: `npm test` already runs the whole phrase table on every roofing business. To see failing rows, run `phrase-report.js --business <id>` for each business side by side instead of `--all`. Run `npm test` by itself: its speed test can fail on a busy machine.
- Left from day 1, for day 7. All of these were the same before day 1:
  - "it leaks when it rains STOP" on one line, and "stop" on a line above "the leak is fixed", don't unsubscribe and don't mention "reply STOP".
  - "the house after the bus / stop" across a line break does unsubscribe.
  - "2 but i will not be home" gets the times again instead of a confirm prompt.
- New in day 1, for day 7: "people pouring in by the window" raises a false alarm.
- Left from day 2, for day 7:
  - Owner page tried only in Chromium, not in Safari on an iPhone.
  - A handled request can be put back only until the next tap or reload.
  - An opened owner link stays in that browser's history. Replace the link when a phone changes hands.
- Left from day 3, for day 7:
  - "Nobody is waiting for you right now" also shows when a cancelled customer still has to be called. That card is under Upcoming visits.
  - Holiday names ("are you open Thanksgiving") go to the owner as a question. They aren't read as dates.
  - The "called off" sentence is English only.
  - The date fields are untested on an iPhone.
