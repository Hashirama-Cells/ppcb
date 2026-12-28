# Getting paid

The simplest setup: **Stripe Payment Links.** You make two links once, then text or email them to each client. They pay by card, and Stripe charges the monthly fee automatically and sends the money to your bank. You don't need any code or a website shop.

## 1. Open a Stripe account (about 20 minutes)

1. Go to **stripe.com** and sign up with your email.
2. When it asks for your business type, choose **Individual / Sole proprietor**. You don't need a company to start.
3. It will ask for:
   - your legal name, address and date of birth
   - an SSN or EIN (see the tip below)
   - the bank account where you want your money, by routing and account number
4. For "business website", use your Render address (`https://YOUR-APP.onrender.com`).
   Stripe looks there for what you sell, how to reach you, and your privacy, refund and cancellation pages. The pages are there. Add your contact details first: Render → your service → **Environment** → `CONTACT_NAME`, `CONTACT_EMAIL` and `CONTACT_PHONE`. Everybody can read them, so use an email address and a number you are happy to show.
5. Turn on **two-step login** (Settings → Personal details → Two-step authentication).

**Tip: get a free EIN first.** It takes about 10 minutes at irs.gov; search "apply for EIN online", and only use the irs.gov site because others charge fees. An EIN is a tax number for your business. You can give it to clients and to Stripe instead of your Social Security number. Some clients will ask you to fill in a W-9 form, and the EIN goes there.

## 2. Make your two payment links (about 10 minutes)

In Stripe, go to **Payment Links → New**.

**Link 1: setup fee**
- Product name: `Oakwhistle setup`
- Price: `$250`, **one time**
- Save, then copy the link.

**Link 2: monthly service**
- Product name: `Oakwhistle monthly service`
- Price: `$99`, **recurring, monthly**
- Save, then copy the link.

Keep both links in your notes. You'll use the same two links for every client.

These are starter prices for your first 3 clients. If you raise them later, make two new links for new clients and change the home page and the agreement. The first 3 keep their price.

## 3. When someone says yes

1. **Send the agreement** (`docs/service-agreement.md`). Copy the text into a private document, such as a Google Doc, and fill in the blanks there, never on GitHub. Have them sign and date it. A printed copy is fine, as is a free e-signature tool, or a reply email saying "I agree".
2. **Send the setup link** and ask them to pay it before you start. That's normal and protects you.
3. **Write that you are starting today** (the message is in [`go-live.md`](go-live.md), step 2). Until then the setup fee is refundable. Then **set them up**, step by step with [`go-live.md`](go-live.md). Your coding assistant makes the changes to files.
4. **When it's live, send the monthly link.** Live means what the agreement says: the day Oakwhistle first answers one of their real customers. That is the first request in "Leads" on the dashboard after you deleted the test, and it can be later than the day the link goes on their website. The 30 days of the guarantee count from the same day. Stripe charges them every month after that until they cancel.

## 4. Running it

- **See payments:** Stripe dashboard → Payments. After the first payout, money normally reaches your bank in about 2 business days.
- **Fees:** 2.9% + 30¢ for each card payment, and another 0.7% for the monthly subscription: about $7.55 of $250 and $3.86 of $99. When you refund, Stripe doesn't give its fee back. Your very first payout takes 7 to 14 days. Check stripe.com/pricing for the current rates.
- **Cancellations:** clients write or call you, and you cancel in Stripe → Customers, at the end of the paid month. If they call, confirm it by email or text. They can do it themselves only if you switch on Stripe's customer portal and allow cancelling there. *(names may differ)* When a client leaves or takes a break, do that first ([`go-live.md`](go-live.md#switching-a-client-off)): the card is charged until the subscription is cancelled or paused, whatever happens to the page.
- **Refunds:** the rules are on your refund page and in section 4 of the agreement. If a client cancels before you wrote that the setup has started, refund the setup fee in full. If the 30-day guarantee applies, refund the first month (and a second one that was already charged, if they cancel) in Stripe → Payments → the payment → Refund. Keeping that promise is what makes the guarantee work as a selling point.
- **Failed payments:** Stripe retries automatically and emails the customer. If a client stops paying, switch them off after a reminder ([`go-live.md`](go-live.md#switching-a-client-off)).

## 5. What you keep (rough estimate per client)

| | Per month |
|---|---|
| Client pays | $99 |
| Stripe fees (~3.9%) | −$4 |
| AI replies, only if you switch the AI on (it is off) | −$5 to −$20 |
| Twilio number + texts + registration (nothing without texting) | −$5 to −$20 |
| Your share of hosting (Render ~$7 total) | −$1 to −$7 |
| **You keep, before tax, without AI and texting** | **about $88–$94** |
| **With both** | **about $48–$84** |

These are estimates. Check your real costs in the Anthropic, Twilio and Render dashboards after the first month.

## 6. Taxes and paperwork (the basics)

This isn't tax or legal advice. A local accountant or the free help at your nearest Small Business Center (NC community colleges run them, e.g. Robeson Community College or Fayetteville Technical Community College) can check your situation.

- **Set aside about 25–30% of what you earn** for taxes. Self-employed people pay self-employment tax (about 15%) plus income tax.
- **Keep records.** Stripe shows your income. Save receipts for Render, Anthropic, Twilio and your phone and internet. These are usually deductible business costs.
- **Quarterly payments:** if you'll owe more than about $1,000 in tax for the year, the IRS expects payments every quarter (search "IRS estimated taxes").
- **Business name, LLC, licences and the rest:** all in order, with costs, in [`make-it-official.md`](make-it-official.md). Do that before you charge your first client.
- **Sales tax:** the state says it doesn't tax software as a service, so the monthly fee looks free of it. Ask NCDOR about the setup fee ([`make-it-official.md`](make-it-official.md)).
