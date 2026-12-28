# Sales playbook: getting your first paying client

The software is the easy part. Money comes from talking to business owners. Realistic expectations: most people need **dozens of messages to land one client**, and the first one usually takes a few weeks. Nothing here is guaranteed.

## Your first week

- [ ] Put Oakwhistle online (README section 3) so you have a link to send. Demos need no paid accounts: the assistant answers the questions covered in the business's file and passes on the rest.
- [ ] Pick one niche and one area, e.g. roofers in your city.
- [ ] List 30 businesses in a spreadsheet (section 2).
- [ ] Look at 10 of their websites as a customer would: is there a form, does it say when they answer? Don't send made-up requests.
- [ ] Make a personal demo for the 5 that fit best (section 3) and send your first messages.
- [ ] Follow up 3 days later.

## 1. Who to sell to

Pick **one** type of business so your pitch and demo fit it exactly. Good fits share three traits: leads come in through forms or ads, one job is worth a lot, and the owner is usually busy on a job site and can't answer fast.

| Niche | Typical job value | Why they care |
|---|---|---|
| Plumbers / HVAC | $200–$10,000 | Emergencies; the first company to answer wins |
| Roofers | $8,000–$25,000 | One extra job pays for years of Oakwhistle |
| Remodelers / contractors | $5,000+ | Slow to reply, lots of leads go cold |
| House cleaners | $150 recurring | High lead volume |
| Med spas / dentists | $300–$3,000 | Front desk misses after-hours leads |

**Start with whoever you can reach easily**: businesses in your town, ones you or your family have used, or friends of friends.

## 2. Finding them

- Google Maps: search "plumber near [your city]". Each listing shows a website and phone number.
- Look for signs they're losing leads: a contact form that only says "we'll get back to you", ads running, slow review replies.
- **Ask, don't trick:** "How fast do you usually get back to somebody who fills in your form at 8 PM?" The owner's own answer is your opening. Don't send a made-up request to time them.

Track everything in a simple spreadsheet: business, owner name, contact, date contacted, what they said, status.

## 3. Make their personal demo first

Before you contact a business, spend 10 minutes making a demo with **their** name and services. From a phone, ask your coding assistant for it. On a computer:

```bash
npm run new-client -- --name "Peak Roofing" --niche roofing --phone "(555) 010-3300" --city Boulder --timezone America/Denver
```

Check the file against their website (README section 2) and push it. Your demo link is `https://YOUR-APP.onrender.com/demo.html?b=peak-roofing`. Owners respond far better to "here's your business, try it" than to a generic demo.

If they don't sign up, have their file taken out after a few weeks. Then press **Delete all its data** on the dashboard, under "Delete data": whatever people typed into the demo is still saved until you do.

## 4. What to say

**Email, contact form or Facebook message:**

> Subject: A demo I made for [business]
>
> Hi [Name], I'm [your name], from [town]. I built a request page for roofers with an automated assistant. Customers get an answer in seconds, day or night, and can book a visit right there.
>
> I made a demo for [business] that you can try as if you were a customer, it takes a minute: [their personal demo link]
>
> Could I show you in 10 minutes, in person or by phone?
>
> [Your name], [phone]
> [your mailing address, a PO box is fine]
> This is a sales message. If you don't want another one, just tell me and I won't write again.

The last two lines aren't decoration: US law asks for them in sales emails, also in a single one to a business. If somebody says no, note it and stop.

**On the phone:** use the number the business publishes, dial it yourself, between 8 AM and 9 PM. Say who you are and that you sell something. **Don't text** a business owner who hasn't said that you may. The rules are in [`make-it-official.md`](make-it-official.md#rules-for-selling).

**Follow up** 3 days later and again a week later. Most replies come from follow-ups.

## 5. The demo call (10 minutes)

1. Ask: "What happens right now when a lead comes in at 8pm, or while you're on a job?" Then let them talk.
2. Ask: "Roughly what's one job worth to you?"
3. Have them open their personal demo **on their own phone** and play the customer.
4. Do the maths together: "If this saves you one extra job a month, that's $[job value] for $99."
5. Say plainly what they get: a page like this one for their customers, with a link for their website or Google profile, alerts on their phone through a free app, and a page of their own with requests, visits and days off. Their current form, phone calls and Google messages stay as they are: Oakwhistle doesn't answer those. A button on their website leads to the new page instead. Their customers get no text messages at first. Texting can come later, once the phone carriers approve a number, which can take a few weeks.
6. Offer the guarantee and ask: "Want me to start the setup this week?"

If they ask, be straight about it: it's an automated assistant and says so. It keeps its own list of visits, doesn't connect to their calendar and knows no holidays: they block days off themselves. Alerts can be late or fail. It only states facts they've approved.

## 6. Pricing

- **Setup:** $250, one time.
- **Monthly:** $99. Three clients are about $285 a month after Stripe's fees, before hosting and taxes.
- These are starter prices for the first 3 clients, who keep them. Charge new clients more once those 3 have real bookings.
- **Reviews:** ask every client for an honest one, also if it isn't good. Don't make a lower price depend on it. If you ever give something for a review, it has to say so (FTC rules).
- **Guarantee:** "If it doesn't book at least one appointment in the first 30 days after going live, I refund the first month." Say too that the setup fee isn't covered. (The exact rules are in the agreement and on your refund page.)
- How to take payment, what to sign and what to set aside for taxes: [`getting-paid.md`](getting-paid.md) and [`service-agreement.md`](service-agreement.md).

These prices are a judgment, not proven numbers. Adjust them after your first few calls.

## 7. Your costs (estimates, check them yourself)

- AI replies: nothing, unless you turn them on. The built-in assistant uses no AI. With an API key, expect a few cents to tens of cents per lead; check your real usage on the provider's console after the first week.
- Hosting: about $5–$20 a month for a small server that can run many clients.
- SMS through Twilio, only for clients with texting: about 1¢ per text, plus a number (~$1–2/month) and 10DLC registration fees. You can pass these on or build them into the monthly price.

So most of the $99 is left over while AI and texting are off. Texting costs you more each month, so think about a higher price for clients who want it. Your real cost is your time on setup and support.

## 8. Delivering for a client (checklist)

The whole way, tap by tap, is in [`go-live.md`](go-live.md). In short:

- [ ] Agreement signed and setup fee paid.
- [ ] His answers from [`onboarding-questions.md`](onboarding-questions.md) are in his business file, and he approved the sentences.
- [ ] Together with him: his own link, alerts on his phone up to the test that makes a sound, a test request with an emergency in it, Handled, days off.
- [ ] The setup checklist has nothing red, and you downloaded a first backup.
- [ ] The link to his customer page is on his website or Google profile. Without texting, don't connect his old form instead: customers who use it wouldn't see the answers.
- [ ] Keep the dashboard password to yourself: it opens every business. His page doesn't show the weekly numbers, so send him those.
- [ ] Only if he wants texting: start the Twilio registration (README section 4). Approval can take weeks.
- [ ] Check in after week 1 with their numbers from the dashboard: leads, booked, reply speed.

## 9. Upsells for later

- **Missed-call text-back:** when the owner misses a call, text the caller "Sorry we missed you, how can we help?" Not built yet, so don't offer it as included.
- **Review requests:** text customers a review link after the job. Not built yet.
- **Reviving old leads:** text past leads who never booked. Not built yet, and only for people who agreed to texts.

## 10. What not to do

- Don't promise what isn't built: calendar or CRM sync, holidays that are blocked by themselves, missed-call replies. Don't promise texting before the number is approved, that every alert arrives, or that Oakwhistle is never down.
- Don't promise a number of jobs. Promise speed and follow-up, which you control.
- Don't text people who didn't ask to be contacted. That's a legal risk under the TCPA, the US texting law, and it can get your number banned.
- Don't spend weeks improving the code before you've talked to 20 businesses.
