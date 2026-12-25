# Sales playbook: getting your first paying client

The software is the easy part. Money comes from talking to business owners. Realistic expectations: most people need **dozens of messages to land one client**, and the first one usually takes a few weeks. Nothing here is guaranteed.

## Your first week

- [ ] Put LeadBot online (README section 3) so you have a link to send. Demos need no paid accounts: the assistant answers the questions covered in the business's file and passes on the rest.
- [ ] Pick one niche and one area, e.g. roofers in your city.
- [ ] List 30 businesses in a spreadsheet (section 2).
- [ ] Test the response time of 10 of them by filling in their website form.
- [ ] Make a personal demo for the 5 slowest (section 3) and send your first messages.
- [ ] Follow up 3 days later.

## 1. Who to sell to

Pick **one** type of business so your pitch and demo fit it exactly. Good fits share three traits: leads come in through forms or ads, one job is worth a lot, and the owner is usually busy on a job site and can't answer fast.

| Niche | Typical job value | Why they care |
|---|---|---|
| Plumbers / HVAC | $200–$10,000 | Emergencies; the first company to answer wins |
| Roofers | $8,000–$25,000 | One extra job pays for years of LeadBot |
| Remodelers / contractors | $5,000+ | Slow to reply, lots of leads go cold |
| House cleaners | $150 recurring | High lead volume |
| Med spas / dentists | $300–$3,000 | Front desk misses after-hours leads |

**Start with whoever you can reach easily**: businesses in your town, ones you or your family have used, or friends of friends.

## 2. Finding them

- Google Maps: search "plumber near [your city]". Each listing shows a website and phone number.
- Look for signs they're losing leads: a contact form that only says "we'll get back to you", ads running, slow review replies.
- **Test them yourself:** fill in their website form as a customer and time how long they take to reply. If it's hours, or they never reply, that's your opening.

Track everything in a simple spreadsheet: business, owner name, contact, date contacted, reply time you measured, status.

## 3. Make their personal demo first

Before you contact a business, spend 10 minutes making a demo with **their** name and services:

```bash
npm run new-client -- --name "Peak Roofing" --niche roofing --phone "(555) 010-3300" --city Boulder --timezone America/Denver
```

Check the file against their website (README section 2) and push it. Your demo link is `https://YOUR-APP.onrender.com/demo.html?b=peak-roofing`. Owners respond far better to "here's your business, try it" than to a generic demo.

If they don't sign up, delete their file after a few weeks.

## 4. What to say

**Email or contact form (after you've tested their response time):**

> Subject: Your website form took 6 hours to reply
>
> Hi [Name], I filled out the request form on [business] Tuesday at 2pm, as a test, and heard back around 8pm. Most people who fill out a form call the next company on Google if they don't hear back within a few minutes.
>
> I set up an automated assistant that answers every new request within seconds, handles the common questions and books the appointment, 24/7. I made a version for [business] you can try as a customer, it takes a minute: [their personal demo link]
>
> Worth a 10-minute call this week?
> [Your name], [phone]

**Short version for Facebook/Instagram DMs or text:**

> Hey [Name], quick one. I tested your website form and it took [X hours] to hear back. I build an automated assistant that answers every lead in seconds and books the visit. I made one set up for [business], want the link?

**Follow up** 3 days later and again a week later. Most replies come from follow-ups.

## 5. The demo call (10 minutes)

1. Ask: "What happens right now when a lead comes in at 8pm, or while you're on a job?" Then let them talk.
2. Ask: "Roughly what's one job worth to you?"
3. Have them open their personal demo **on their own phone** and play the customer.
4. Do the maths together: "If this saves you one extra job a month, that's $[job value] for $297."
5. Say plainly what happens next: the demo answers on the page. For their customers it answers by text message, and that starts once the phone carriers approve their number, which can take a few weeks. You start that the day they sign.
6. Offer the guarantee and ask: "Want me to start the setup this week?"

If they ask, be straight about it: it's an automated assistant and says so. It keeps its own list of visits and doesn't connect to their calendar yet. It only states facts they've approved.

## 6. Pricing

- **Setup:** $750, one time. For the first 1–2 clients, consider $0–$300 setup in exchange for a testimonial.
- **Monthly:** $297. This is where the steady income is: 10 clients is about $3,000 a month.
- **Guarantee:** "If it doesn't book at least one appointment in the first 30 days after going live, I refund the first month." (The agreement says the same.)
- How to take payment, what to sign and what to set aside for taxes: [`getting-paid.md`](getting-paid.md) and [`service-agreement.md`](service-agreement.md).

These prices are common in the automation-agency guides, not proven numbers. Adjust them after your first few calls.

## 7. Your costs (estimates, check them yourself)

- AI replies: nothing, unless you turn them on. The built-in assistant uses no AI. With an API key, expect a few cents to tens of cents per lead; check your real usage on the provider's console after the first week.
- Hosting: about $5–$20 a month for a small server that can run many clients.
- SMS through Twilio: about 1¢ per text, plus a number (~$1–2/month) and 10DLC registration fees. You can pass these on or build them into the monthly price.

So most of the $297 is margin. Your real cost is your time on setup and support.

## 8. Delivering for a client (checklist)

- [ ] Start Twilio A2P 10DLC registration the day they say yes; approval can take weeks.
- [ ] Finish their business file: services, prices, area, hours, approved answers and emergency instructions. Set their Twilio number and their mobile (for booking and "needs you" alerts) in Render's Environment tab, never in the file (README section 4). Set `"demo": false` only when they're ready for real customers.
- [ ] Connect their website form or lead ads (README "Connecting lead sources") and add the consent checkbox wording from the demo form.
- [ ] Set the Twilio number's incoming-message webhook (README section 4).
- [ ] Keep the dashboard password to yourself: it opens every business. Make the owner his own private link on the dashboard ("Owner link"), send it to him, and open it on his phone together. Show him Call, Handled and Undo. The page doesn't show the weekly numbers, so send him those.
- [ ] Set up alerts on his phone while you are together (README section 2, "Alerts on the owner's phone"), up to the test that makes a sound. The setup checklist stays red until he has confirmed it.
- [ ] Until texting is approved, website customers get no text, and the owner hears of them only through those phone alerts and his page. Alerts can be late or fail, so check the dashboard yourself too, or wait to connect their form until the number works.
- [ ] Submit 5 test leads together, including a fake emergency and "STOP".
- [ ] Check in after week 1 with their numbers from the dashboard: leads, booked, reply speed.

## 9. Upsells for later

- **Missed-call text-back:** when the owner misses a call, text the caller "Sorry we missed you, how can we help?" Not built yet, so don't offer it as included.
- **Review requests:** text customers a review link after the job. Not built yet.
- **Reviving old leads:** text past leads who never booked. Not built yet, and only for people who agreed to texts.

## 10. What not to do

- Don't promise what isn't built: calendar or CRM sync, missed-call replies. Phone alerts work without texting, but they can be late or fail, so don't promise that every one arrives.
- Don't promise a number of jobs. Promise speed and follow-up, which you control.
- Don't text people who didn't ask to be contacted. That's a legal risk under the TCPA, the US texting law, and it can get your number banned.
- Don't spend weeks improving the code before you've talked to 20 businesses.
