# Oakwhistle

Oakwhistle answers a local service business's new leads within seconds, replies to common questions in words the owner approved, and books them into an open appointment slot. Emergencies, upset customers and anything it can't handle are passed to the owner.

It answers on a web page that each business gets for its customers. The owner has a page of his own, and his phone rings through a free alert app. It also answers by text message once a business has its own approved text number ([section 4](#4-real-text-messages-twilio)).

You sell it to businesses like plumbers, HVAC companies, roofers and cleaners for a setup fee plus a monthly fee. One Oakwhistle server can run many businesses. See [`docs/sales-playbook.md`](docs/sales-playbook.md) for how to find and sign customers, [`docs/onboarding-questions.md`](docs/onboarding-questions.md) for what to ask a new one, and [`docs/go-live.md`](docs/go-live.md) for every step until he is live, from a phone.

**Contents:** [Try it](#1-try-it-on-your-computer) · [Add a business](#2-add-a-business-or-make-a-prospects-demo) · [Put it online](#3-put-it-online-render) · [Real text messages](#4-real-text-messages-twilio) · [Keeping it safe](#5-keeping-it-safe) · [Backup and deleting](#backup-restoring-and-deleting) · [Settings](#settings) · [Connecting lead sources](#connecting-lead-sources)

## 1. Try it on your computer

You need [Node.js](https://nodejs.org) version 20 or newer.

```bash
npm install
npm start
```

The terminal lists a demo link for each business. Open:

- `http://localhost:3000/demo.html?b=summit-plumbing`: pretend to be a customer. Fill in the form, then reply in the conversation box.
- `http://localhost:3000/dashboard.html`: your dashboard. Its password is printed where you started Oakwhistle, and changes at every start unless you set `ADMIN_TOKEN`. It shows everything (leads, who needs a call, bookings, booking rate, reply speed). Use the dropdown to switch businesses, and make the owner of each one a private link ([section 2](#2-add-a-business-or-make-a-prospects-demo)).
- `http://localhost:3000/`: a sales page you can show prospects.

Without an API key it runs in **scripted mode**, a rule-based assistant with no AI. It offers three times and books the one picked, answers questions the business file covers, and passes on everything else. Its rules are in [`docs/assistant-rules.md`](docs/assistant-rules.md): when it isn't sure, it asks or passes the message on, and never guesses.

To get real AI replies, get a key at https://console.anthropic.com and start it like this:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
```

## 2. Add a business (or make a prospect's demo)

```bash
npm run new-client -- --name "Peak Roofing" --niche roofing --phone "(555) 010-3300" --city Boulder --timezone America/Denver
```

- **Niches:** `plumbing`, `hvac`, `roofing`, `cleaning`. Files made before `niche` existed still run; the setup checklist shows a warning and the line to add.
- **Time zones:** `America/New_York`, `America/Chicago`, `America/Denver`, `America/Los_Angeles`.

This creates `config/businesses/peak-roofing.json` and prints the demo link (`/demo.html?b=peak-roofing`). Before you show it to anyone:

1. Open the file and check the services, prices, opening hours and service area against their website. The templates say "quoted on site" or "ask us for a quote" rather than guessing prices or promising anything free.
2. Fill in `"answers"` with sentences the owner approves, such as `"financing": "We offer financing."`. Leave one as `""` and the assistant passes that question on to the owner. **The assistant only states facts from this file.**
3. Restart Oakwhistle. Once it's online, commit and push the file, and Render redeploys automatically.

New businesses start with `"demo": true`. Their demo page says clearly that it's a demo not run by them, and it never sends real texts. When they become a paying client (their trial leads and visits then stop counting), change it to `"demo": false`. The customer page and phone alerts then work without anything else. Texting needs two phone numbers, set **on the server, not in the file** (in Render: the Environment tab). A file in this project can be read by anyone who can see the project, and stays in its history. For `peak-roofing` the settings are:
- `SMS_NUMBER_PEAK_ROOFING`: the Twilio number that texts their leads (see section 4).
- `OWNER_PHONE_PEAK_ROOFING`: the owner's mobile. They get a text for every booking and every lead that needs them. Alerts in an app on his phone work without texting; see below.

**The customer page.** A live business has its own page at `/r/<business>`, such as `/r/peak-roofing`. The dashboard shows the link with a copy button, and the owner finds it on his page too. He can put it on his website, or send it to people. It shows the business's name, a button that calls it, a short form and then the conversation. Times come as buttons, and typing works as well.

- While a business is a demo, that address leads to its demo page. Once it is live, the demo link leads to the customer page. So no customer sees a demo, and nobody takes a demo for the real thing.
- The box to agree to texts shows only when texting is on for that business. When it is off, the page says that the business will call and that the conversation is on this page only.
- The phone keeps the conversation for a day after the last message, so a reload doesn't lose it. A reloaded page says how old it is, because a visit may have been called off since. **Start over** clears it, after asking once.
- Search engines are asked not to list the page, so that it doesn't show up in place of the business's own website.

**Give the owner his page.** On the dashboard, pick the business and press **Create a link** under "Owner link". Copy it right away, because it is shown only once, and send it to the owner. It opens a page made for a phone: who needs him, with a Call button and **Handled**; upcoming visits with the address, a map and **Cancel visit**; his **days off**; and every request with its conversation. The link opens that one business and nothing else, and his phone remembers it. If he loses his phone or the link gets around, press **Replace the link**: the old one stops working at once. "Forget this phone" signs the phone out, but the link may still be in its messages and browser history, so replace the link whenever the phone changes hands. The alert app on the old phone knows nothing about that: if phone alerts are on, also make a **New channel** (the dashboard asks you after replacing the link). A wrong or old link never makes his phone forget the one that works.

**Days off and cancelled visits.** On his page the owner blocks a day, or a stretch of days, up to a year ahead. No customer is offered or can book a time then, and one who asks about that day is told the business is off. Days he never works (from `"hours"` in the business file) need no block. A visit that was already booked on a blocked day stays: the page names it, so he can call. "Open again" opens all of it, or only the days he picks.

Cancelling a visit frees its time, and the customer can book again. **Oakwhistle sends the customer nothing about it.** The page says so and keeps the Call button in view until he presses "I told them" (which he can take back), or until the customer writes: the assistant's next reply then starts with the news. If that reply can't be sent, the reminder to call stays. "Undo" works while the time is still free and the customer hasn't been told.

**Alerts on the owner's phone.** They come through [ntfy](https://ntfy.sh), a free app. On the dashboard, pick the business and press **Set up phone alerts**. That makes a private channel with a long random name. The owner then opens his page and follows four steps under "Phone alerts": get the app, add the channel, let it ring, and send a test. Alerts are on only after he presses **It arrived and made a sound**, within half an hour of the test. Do it together, on his phone. If he presses **It didn't arrive**, alerts that were on keep coming, because another phone may work, but his page and the checklist turn red until a new test arrives.

- He gets one alert each time a customer writes something he should know, about the most important thing in it: an emergency, a customer who needs him, a visit booked, a change to a visit, or a new request.
- Later he gets one alert if a customer hasn't answered for ten minutes and has no visit, and one reminder if something on his list still waits after two hours of his opening hours. For an emergency the two hours count around the clock, but nothing rings between 10 PM and 7 AM. A cancelled visit he hasn't called about is reminded of too, on the day of the visit at the latest. More than five new requests in ten minutes become one alert. A new emergency always gets its own; after five reminders about emergencies in a day the others come together. What was already waiting when alerts were switched on is told in one alert.
- An alert holds a first name, the service, what kind of news it is and the time of a visit. No phone number, no address and none of the customer's words. Tapping it opens his page.
- An alert counts as sent once ntfy has taken it. One that failed, or that a restart cut off, is sent later, for up to a day. In rare cases he gets the same one twice.
- **Alerts can be late or fail**, for example when the phone is off or has no internet. ntfy promises nothing about being up, and its free server takes 250 alerts a day from one address, which all businesses on your server share. Oakwhistle keeps the last 100 for emergencies of live businesses: demos stop first (at 75 in all, 30 for one demo), then new requests and reminders (at 110), then everything else (at 150). Each live business has 10 of its own even then. One with very many emergencies gets them together every half hour once the others' part begins, after 30 one by one. The dashboard and his page say so when that happens. That is why customers with an emergency are also given the phone number, and why he should still look at his page.
- The setup checklist is red while a live business has no owner link or no confirmed alerts, when the last one could not be sent, or when he said that a test didn't arrive.
- Whoever knows the channel's name can read the alerts, send fake ones and make real ones disappear from the phone. Oakwhistle never acts on an alert, and the name is only shown on his page. If it gets around, press **New channel**; he then does the steps again.
- A business that was paused (`"demo": true` for a while) needs a new test on the owner's phone when it goes on.
- A demo sends no alerts unless you set them up for it. That is how you show them to a prospect on your own phone. When the demo becomes a live business, the owner has to confirm them on his.

## 3. Put it online (Render)

You need this to send prospects a demo link, and for real clients.

1. Make an account at https://render.com and connect your GitHub account.
2. Click **New → Blueprint** and pick this repository. Render reads `render.yaml`.
   - Choose the branch that `render.yaml` names under `branch:`. Every push to that branch goes live.
3. It asks for a few settings. You can leave the optional ones blank for now:
   - `ANTHROPIC_API_KEY`: for real AI replies.
   - `TWILIO_*`: for real texts.
4. Click **Apply**. A few minutes later you get a web address like `https://leadbot-xxxx.onrender.com`.
5. Open your service's **Environment** tab and copy the `ADMIN_TOKEN` that Render generated. Your dashboard is `https://leadbot-xxxx.onrender.com/dashboard.html`, and that token is its password. The page forgets it when you close the tab. An old bookmark with `?token=` in it fills the password in, and you press the button; make a new bookmark without it. If you ever used such a bookmark, change `ADMIN_TOKEN` once: the old one is still in the browser's history.
6. Look at the **Setup checklist** at the top of the dashboard. It tests your live settings (password, saving, AI key, Twilio) and each business, says in plain words what works, what doesn't and what to fix, and shows the link to each live business's customer page. A live business without texting is fine. It also reminds you when the last backup is a week old. Click **Check again** after changing anything.

**Cost:** the blueprint uses Render's Starter plan (about $7/month) because saving leads needs a disk. The free plan works for demos, but it forgets leads whenever it restarts and is slow to wake up.

There's also a `Dockerfile` if you'd rather host it elsewhere (Railway, Fly.io, a VPS). Mount a disk at `/data`.

## 4. Real text messages (Twilio)

1. Sign up at https://www.twilio.com and buy a local phone number (about $1–2/month).
   - **Trial accounts can only text numbers you've verified.** Upgrade before a client goes live.
2. **Register for A2P 10DLC** in the Twilio console (Messaging → Regulatory compliance). US carriers block business texts from unregistered numbers.
   - Approval can take days to a few weeks, and there are small registration fees. Start this as soon as a client says yes.
3. In Render, under **Environment**, set `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. Both are on the Twilio console home page.
4. There too, set the client's `SMS_NUMBER_…` to the Twilio number and `OWNER_PHONE_…` to the owner's mobile ([section 2](#2-add-a-business-or-make-a-prospects-demo) shows the names). Never put them in the business file.
5. In Twilio, open the number's settings. Under **Messaging → A message comes in**, choose **Webhook**, enter `https://YOUR-APP.onrender.com/api/sms/inbound`, method **HTTP POST**. Save.
6. Test it by texting the number from your own phone. You should get a reply within a few seconds.

How Oakwhistle behaves once SMS is on:

- **Form leads are only texted if they ticked the consent box.** The customer page and the demo form have the standard wording; copy it onto the client's own form if he has one. Leads without consent are marked "needs human" and the owner is alerted to call them.
- **Anyone who texts the number first counts as opted in.** They get a reply and become a lead.
- **A form's first answer is texted; what follows is answered where it was written.** Someone who answers that text carries on by text, with the times it gave.
- **If a text can't be sent, the owner is told** to contact that person instead.
- **"STOP" opts the person out.** Twilio also blocks texts to them at the carrier level. START from the same phone brings the answers back.
- Incoming texts are checked against Twilio's signature, so nobody can fake them. If you use a custom domain, set `PUBLIC_URL` to it; on Render the address is detected automatically.

## 5. Keeping it safe

**Built in:**

| Risk | Protection |
|---|---|
| Someone floods the form | 5 new leads per visitor per 10 minutes and 40 messages (300 a day); 30 messages per customer, then the owner takes over. One IPv6 household counts as one visitor, and a larger block of addresses as three. A refused visitor is given the phone number. Demos allow more, because one person tries them many times |
| A flood uses up the day for real customers | Each web address has a share of the day (20 leads). What comes in over that, over 100 leads a day, or over 3 with one phone number is still kept and answered, but without AI and without a text to that number, and doesn't count against anybody else. Another 300 later, only a visitor's first two requests of the day and up to 500 emergencies are kept, 3000 in all, and the owner gets a text about it. Whoever comes after that still gets the phone number, and in an emergency what to do |
| Someone books up the calendar | One web visitor can take 5 times a day, and all of them together 15. Further ones go to the owner to confirm |
| One sender fills the server's memory | Of what one web address writes to a live business in a day, 200 messages of ordinary length are kept in full, then the first 100 characters of each. All of each is still read and answered, and emergencies are kept whole. The setup checklist turns yellow when the data file reaches 25 MB, and red at 60 MB |
| Someone runs up your AI bill | 1000 AI replies per business per day (300 for a demo), 100 per visitor. After that the assistant without AI answers |
| Someone floods the owner's phone | At most 20 alert texts an hour and 60 a day, 8 a day caused by one web visitor and 3 an hour about one customer, and then one that says there is more on his page. A customer's first emergency, a new visit and the first message about one have room of their own, and those that come by text don't share it with the web form. When it is used up, one text an hour says there are more. Alerts in the app follow the same limits, with room of their own for new requests (40 a day) and reminders, and part of the day's alerts is kept for emergencies ([section 2](#2-add-a-business-or-make-a-prospects-demo)). Alerts hold a plain first name and none of the customer's links |
| Someone enters a stranger's number to harass them | Anyone can tick the consent box for someone else, so forms cause at most one text per number per day, and messages typed on the web are never texted. A number that texted STOP gets nothing more until that phone writes again. The greeting repeats a name only if it is a plain name, never a link. When requests with one number don't all say the same, none of it is used, and the assistant asks |
| Programs that fill in every form | Our own forms have a field that people, browsers and screen readers don't get to see. A form with something in it gets the usual answer, but isn't kept and alerts nobody. It is kept if the words sound urgent, and as soon as somebody writes on in that conversation |
| One request arrives twice (a double tap, a bad connection, a reload) | The page gives each thing it sends a random id, and a repeat gets the first answer again. The id counts only together with the very same words, so it opens nothing |
| "SMS pumping" fraud with expensive foreign numbers | Only US and Canadian numbers are texted, not other +1 countries or 900 lines, unless you set `SMS_ALLOWED_COUNTRY_CODES` |
| Fake incoming texts | Every incoming text must carry Twilio's signature, and one that arrives twice is answered once; none are accepted until `TWILIO_AUTH_TOKEN` is set |
| A stranger learns the name of an alert channel | The name is 160 random bits, is never logged, and is shown only on the owner's page. An alert holds no phone number, address or customer's words, and nothing in Oakwhistle is done because of one |
| A customer's text gets no answer because something broke | It goes on the owner's "Needs you" list with an alert, as an emergency if the words are urgent. After a restart Oakwhistle looks for texts of the last day that were left without an answer, also when it had answered an earlier text of the same person |
| Strangers reading your leads | The dashboard never opens without a password. Online that is `ADMIN_TOKEN`, and without one it stays closed. The password and the owners' keys are never read from a web address, and a visitor gets 10 wrong tries per 10 minutes. The right one still works after that if it has 20 characters or more, so nobody can lock you out |
| One client reading another's leads | Each owner link holds a random key for that one business. Oakwhistle keeps only a fingerprint (hash) of the key, so a copy of the data file opens nothing |
| A customer types code into the form | The dashboard and the owner's page add customer text as plain text, and every page tells the browser to run nothing but Oakwhistle's own files |
| Someone types a customer's number to read that customer's texts | Texts are kept in a conversation of their own, which no web page can open. The dashboard shows which form it continues |
| A customer tells the AI to "ignore your rules" | The AI can only offer and book real slots (one per customer) or flag the lead; it's told to ignore instructions in customer messages, and a web address or phone number it makes up is taken out of its answer |
| A flood on a demo slows down your clients | Each demo keeps only its newest trial requests, up to half a megabyte (some hundred conversations), and requests that come in together are saved together. Requests of a live business are never removed |
| Reading files off the server | Only files in `public/` are served |
| Customer details in the server log | The log holds event names and a short code for the request, which opens nothing. The same code is sent to `NOTIFY_WEBHOOK_URL` |
| Odd or malformed requests | They get a 400; the lead and message routes accept a fixed list of text fields and drop the rest |

A customer who already holds a visit and sends another request (same phone number) can't book a second one. Every message goes to the owner as "Needs you". The form gets its normal answer, and later messages are answered "Thanks, I've passed that on". That never says when the visit is, because anyone can type someone else's number, but it differs from the answer others get.

You can change a business's limits in its file, e.g. `"limits": { "leadsPerDay": 300 }`; the names are at the top of `src/leads.js`. If a lead service such as Zapier sends all of a client's leads, they come from a few web addresses, so raise `leadsPerVisitorPerDay` for that client; his alert texts then follow it. The counts per visitor, for alerts and for AI start again when Oakwhistle restarts.

**Your part:**

1. **Turn on two-step login** for GitHub, Render, Anthropic and Twilio. Someone who gets into one of these accounts can do far more damage than any attack on the app.
2. **Set spending limits:**
   - Anthropic: console → Billing → set a monthly limit (start at $20).
   - Twilio: set usage alerts, and under Messaging → Geo permissions, allow only the US and Canada.
3. **Never paste keys or tokens into code, chats, emails or GitHub.** They belong only in Render's Environment tab. If one leaks, make a new one at the provider and delete the old one. If it was the dashboard password, also replace every owner link on the dashboard: links keep working when the password changes.
4. **Keep the dashboard password to yourself.** It opens every business. Send each client the owner link of their own business instead, and only to the owner: whoever has the link can read that business's requests.
5. **Customer data is personal information.** Keep backups private and only as long as you need them, and delete a client's data if they leave (see below).

### Backup, restoring and deleting

**Backup.** **Download backup** on the dashboard makes one file with everything Oakwhistle has saved for all businesses. Do it once a week. **Download only this business** makes a file with the part of one business, which is what a client may ask for; trial requests from before he was live are left out. Both hold customers' names, numbers, addresses and messages, so a lost file is bad enough. But it opens nothing: owner links and alert channels are left out, and requests get other ids than the ones that open a customer's chat. A backup counts as made only when the whole file has arrived in the browser. Files in `config/` and the settings in Render are not in it either.

**Restoring.** There is no button for it. Two ways exist:

1. **Render's own copies.** Render's manual says that it copies the disk once a day, keeps each copy for at least seven days, and lets you put one back on the service's **Disk** page. That replaces the whole disk: everything newer is lost. Download a backup first. This is the way that works from a phone.
2. **Your own file.** It is a complete data file. Somebody with a computer puts it on the disk under a new name, such as `/data/restored.json`, and sets `DATA_FILE` to that. Oakwhistle then starts from it. Never write over the file Oakwhistle is using: it saves its own version again. Afterwards, make every owner link and alert channel again; the checklist shows them in red. Customers who had a conversation open can't go on with it and have to start over.

The second way is tested with a second Oakwhistle, but neither was ever done on Render. Either way, everything since the copy was made is lost, or is as it was then:

- Requests, visits, cancelled visits and days off. A visit cancelled since then is back in the list, and a day blocked since then is offered again.
- Who said STOP. Before texting goes on, look in Twilio for numbers that sent STOP since then.
- Customers you deleted after the copy was made are back in it: delete them again.

**Deleting.** Only with the dashboard password, and for good:

- **Delete this customer**, at each request, takes every request, conversation and visit with the same phone number, in that business only. A visit that is still coming up goes too, and nobody tells the customer.
- **Delete all data of this business** works for a demo, and for a business whose file is gone from `config/`. It also takes the days off, the owner link and the alert channel. A live business has to be made a demo or taken out first. While the checklist says that a business file is skipped, nothing of a business without a file can be deleted, because the skipped file may be its own.
- Both show what will go (every name that uses the number, too), offer a backup and ask you to type the name.
- A phone that said STOP stays blocked. Its number is kept for that, and nothing else.
- Not touched: backups you downloaded, Render's own copies (gone after about a week), alerts already on a phone, and what Twilio or a connected webhook keeps.

## Settings

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Turns on AI replies. Without it, scripted mode. |
| `LEADBOT_MODE` | Force `claude` or `scripted`. |
| `LEADBOT_MODEL` | Which AI model to use (the default is in `src/agent.js`). |
| `ADMIN_TOKEN` | Password for the dashboard, typed on the page. **Always set this when online.** On your own computer Oakwhistle makes one up at every start and prints it. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Turn on real texting. |
| `PUBLIC_URL` | Your public address, e.g. `https://leads.example.com`. Optional on Render. |
| `SMS_ALLOWED_COUNTRY_CODES` | Country codes Oakwhistle may text, comma-separated (default `1`, US/Canada). List another +1 area by itself, such as `1,1876`. |
| `OWNER_PHONE_<BUSINESS>`, `SMS_NUMBER_<BUSINESS>` | A client's phone numbers, named after its file in capitals with `_` for `-`: `OWNER_PHONE_PEAK_ROOFING`. |
| `TRUST_PROXY` | Set to `true` behind a hosting proxy so rate limits see real visitor addresses (on Render it is on by itself). `false` switches it off. It reads the last address in `X-Forwarded-For`, the only one a visitor can't make up; behind two or more proxies, set their number instead, such as `2`. If you put Cloudflare in front of another host, use `cloudflare`. |
| `CONTACT_NAME`, `CONTACT_EMAIL`, `CONTACT_PHONE` | How to reach you, shown on the home page, `/privacy.html` and `/refunds.html`. Public, so use an address and a number meant for that. |
| `NOTIFY_WEBHOOK_URL` | Every event (new lead, booking, needs a person, opted out) is POSTed here as JSON. Use it for Zapier, Make, n8n or Slack. Use the final `https` address: Oakwhistle doesn't follow redirects. |
| `NTFY_URL` | The ntfy server for phone alerts (default `https://ntfy.sh`). Must be `https`, except on this computer. After changing it, the steps on each owner's phone have to be done again, and until then alerts count as off. On your own server set `upstream-base-url: "https://ntfy.sh"` in its settings, or iPhones get alerts hours late. |
| `DEFAULT_BUSINESS` | Which business `/demo.html` shows with no `?b=`. Defaults to the first alphabetically. If its file is broken, the setup checklist says so and its older records are kept for it. |
| `PORT` | Web port (default 3000). |
| `DATA_FILE` | Where leads, bookings, days off, the fingerprints of owner links and the names of alert channels are saved (default `data/db.json`). Keep it private. If this file is damaged, Oakwhistle won't start, and it leaves the file as it is. |
| `BUSINESSES_DIR` / `BUSINESS_CONFIG` | Load businesses from another folder, or just one file. |

## Connecting lead sources

Each business has its own endpoints under `/api/b/<business>/`:

```
POST /api/b/<business>/leads                {name, phone, email, address, service, message, source, smsConsent, requestId}  -> {lead, reply, choices}
POST /api/b/<business>/leads/:id/messages   {text, requestId} or {choice, requestId}  -> {lead, reply, choices}
POST /api/sms/inbound   Twilio webhook (all businesses; matched by the "To" number)
```

- **Website form:** POST the form to `/api/b/<business>/leads`. Form-encoded and JSON bodies both work. Every value must be text (put phone numbers in quotes in JSON), and a phone or email is required. Include a consent checkbox named `smsConsent` with value `true`.
- **Facebook/Google lead ads:** use a Zapier or Make "new lead" trigger, then a webhook step to the same address.

The reply comes back in the response, and the form's first answer also goes out by text when texting is on and the customer agreed to it. `lead` holds `id`, `name`, `stopped` (they asked for no more messages) and `transcript` (this web conversation only). **Without texting, a customer who used the website form doesn't see the reply**, unless the website shows it to them. The customer page (`/r/<business>`) does that, so linking to it is the easiest way.

- `requestId` is optional: 20 to 64 random letters and digits, new for each request or message. Sending the same thing again with the same id gives the first answer again and does nothing else.
- `choices` is there when the reply offers times or asks for a yes, and otherwise `null`: `text` is the reply without "Reply 1, 2 or 3", and `options` lists a `label` for each button and the `choice` to send back when it is pressed. A time is sent as `2026-11-10 10:00`. If it is gone by then, nothing is booked and the reply offers others. AI replies come without `choices`.

Private endpoints read `Authorization: Bearer <password or key>` and nothing else; `?token=` in the address no longer works.

- With `ADMIN_TOKEN`, or the owner's key for his own business: `GET /api/b/<business>/admin/about`, `…/leads`, `…/bookings` (cancelled visits are left out) and `…/calendar`, and `POST …/handled` with `{leadId, handoffs, seen, undo}`. `leadId` is the `id` from the list; it opens no customer chat and is not the `id` the public endpoints give. `handoffs` lists the `name` of each entry under `needs` that was dealt with, so anything newer stays open. `seen` is the time (`at`) of the newest customer message on the screen, or `""`: if they wrote after that, nothing is cleared.
  - `POST …/days-off` with `{action: "block" | "remove", from, to}`: dates like `2026-11-13` in the business's own time zone; leave `to` out for one day. `remove` opens those days, also in the middle of a longer stretch.
  - `POST …/visit` with `{id, action: "cancel" | "undo" | "called" | "uncalled"}`: `id` is the one from `…/bookings`; `called` means the owner has told the customer, `uncalled` takes that back. Both answer with the new `…/calendar`, or a 409 and a plain sentence when somebody else was first.
  - `GET …/alerts` shows the state of the phone alerts and the channel. `POST …/alerts` with `{action: "test" | "confirm" | "missing"}` sends a test, or says that it arrived or didn't. `confirm` needs a test from the last 30 minutes.
- With `ADMIN_TOKEN` only: `GET /api/admin/businesses`, `GET /api/admin/setup`, `GET /api/b/<business>/admin/stats` and `…/slots`, and `GET` or `POST …/owner-link` with `{action: "create" | "replace" | "remove"}`. `POST …/alert-channel` takes the same three.
  - `POST /api/admin/backup` with `{}` answers everything, with `{business}` one business's part. The first counts as a backup once `POST /api/admin/backup-arrived` got the `madeAt` that is in the file. `GET /api/admin/data` says when the last whole backup was made and which businesses are gone from `config/` but still have data.
  - `POST …/delete-customer` with `{leadId, action: "show"}` says what would go. Then `{leadId, action: "delete", name, check}` deletes it: `name` is the `type` from that answer, and `check` is refused when something changed since. `POST /api/admin/delete-business` works the same, with `business` instead of `leadId`.

`POST` bodies there must be JSON. Other websites can call only the public endpoints above and `/api/health`.

## Tests

```bash
npm test
```

The AI, Twilio and alert parts are tested against fakes, so the tests need no keys or accounts.

`test/corpus/` holds over a thousand things customers type and what must happen for each. `node test/helpers/phrase-report.js --all` plays them all and lists any that go wrong.

## Not built yet

- **Booking into the client's own calendar or CRM** (Google Calendar, Jobber, Housecall Pro). Today Oakwhistle keeps its own slot list, and the owner sees bookings on his page and in his alerts. It can't see the owner's other appointments.
- **Holidays.** Oakwhistle knows none. The owner blocks his days off on his page.
- **A button to put a backup back** ([what to do instead](#backup-restoring-and-deleting)).
- **Moving a visit to another time from the owner's page.** He can cancel it, and the customer can book again.
- **Missed-call text-back:** text people back when the owner misses their call. This is a good upsell.
- **A real database.** The JSON file is fine for a handful of clients.
