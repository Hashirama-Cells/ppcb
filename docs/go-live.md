# From "he said yes" to live

Everything here works from an Android phone. Do the steps in order. Steps in other companies' apps (Render, GitHub, Stripe, Google) are marked **names may differ**: they change their buttons now and then.

You need: the dashboard (`https://YOUR-APP.onrender.com/dashboard.html`, password = `ADMIN_TOKEN` in Render), your Render, GitHub and Stripe logins, and your coding assistant for changes to files. `<id>` is the short name of his business, such as `peak-roofing`.

## Before he is live

Before your very first client: [make-it-official.md](make-it-official.md).

### 1. Agreement and payment
- **Never fill in the agreement on GitHub.** The project is public until step 3, and GitHub keeps old versions. Open the [agreement](service-agreement.md), press and hold on the text → **Select all** → **Copy**, and paste it into a new, private document, such as a Google Doc. Fill in the [brackets] there. If copying goes wrong, ask your assistant for the text with the brackets still empty.
- Read it through with him. Then both sign it, or he answers your email with "I agree".
- Send him the Stripe link for the setup fee ([getting-paid.md](getting-paid.md)).
- **It worked when** you have the signed copy (or his email) and Stripe → Payments shows the payment as succeeded. *(names may differ)*
- **If not:** don't start yet. Ask if the link opened and if his card was refused. Never take card details yourself.

### 2. Ask the questions
- First send him this by email or text, and keep it: "Thank you, your payment arrived. I am starting the setup of Oakwhistle for [business] today, [date]. From now on the setup fee is not refundable, except as our agreement says." Until he has this message, he can cancel and gets the whole setup fee back.
- You promised that Oakwhistle is ready within 30 days after you have all his answers. Write that date down.
- Call him with the [questions](onboarding-questions.md), and send the filled-in block to your coding assistant.
- **It worked when** the assistant shows you the sentences and you read them back to him.
- **If not:** leave out what he isn't sure about. Oakwhistle passes those questions on to him.

### 3. Make the GitHub project private *(once; names may differ)*
- First look whether Render is connected to your GitHub account: github.com → your picture → **Settings** → **Applications**. **Render** must be in the list of installed apps. If it isn't, Render reads the project only because it is public. Then connect GitHub in Render first: Render → your service → **Settings** → the line with the repository → **Edit**, and choose GitHub and this project. If you can't find that, stop here and ask your assistant. Nothing is broken as long as the project stays public.
- In Chrome, open the project on github.com. If you can't find a button, use Chrome's menu ⋮ → **Desktop site**.
- **Settings** → **General** → at the very bottom, **Danger Zone** → **Change visibility** → **Private**, and confirm.
- Open the project in a private tab (Chrome's menu ⋮ → **New Incognito tab**). **It worked when** GitHub says the page can't be found.
- Now check that Render can still read it: Render → your service → **Manual Deploy** → **Deploy latest commit**. **It worked when** the newest line under **Events** says the deploy is live, and the dashboard still opens.
- **If the deploy fails** because it can't read the project: github.com → your picture → **Settings** → **Applications** → **Render** → **Configure**. Under repository access, pick this project and save. Then deploy again. The site keeps running on the old version meanwhile. If nothing helps, make the project public again the same way and ask your assistant.
- Your coding assistant needs access to the private project too. Ask it to check that it can still read and push.
- What was public before may have been copied by others. So keys, passwords, private phone numbers and filled-in agreements never belong in the project, private or not.

### 4. His business file
- If anybody tried his demo: Dashboard → pick his business → **Delete data** → **Delete all data of this business**. Do it now, while it is still a demo. Once he is live, those trial requests are still saved but no longer in the lists, so nobody could delete them one by one.
- Tell the assistant: "Set `"demo": false` for `<id>` and push it to the live site." From then on his page counts as real.
- **It worked when** Render → **Events** says the deploy is live, and the dashboard's **Setup checklist** has a green line with his name that says "Live" and shows the link to his customer page. His owner link and phone alerts are still red: those are steps 6 and 7.
- **If not:** a red line with the name of a file says what is wrong in it. Copy that line to your assistant.

### 5. Environment values *(Render; names may differ)*
- Render → your service → **Environment**. `ADMIN_TOKEN` must be there, with 20 characters or more, and `DATA_FILE` must be `/data/db.json`.
- Without texting he needs no values of his own.
- **It worked when** the checklist is green at "Dashboard password" and "Saving leads".
- **If not:** the line says what to change. After you save a value, Render starts Oakwhistle again, which takes a few minutes. Then press **Check again**.

## Together with him, on his phone

### 6. His own page
- Dashboard → pick his business at the top → **Owner link** → **Create a link** → **Copy the link**. It is shown only once. Send it to him, and to nobody else.
- He opens it in his normal browser and saves it as a bookmark.
- **It worked when** he sees "Phone alerts" and "Days off" under the name of his business, and the checklist line "owner link" is green.
- **If not:** press **Replace the link** and send the new one. The old one stops working.

### 7. Alerts on his phone
- Dashboard → **Phone alerts** → **Set up phone alerts**.
- On his page, under **Phone alerts**, he does the four steps: get the free app ntfy, add the channel, let it ring, send a test. On Android he also switches on **Instant delivery** for the channel.
- When the phone rings, he presses **It arrived and made a sound**.
- **It worked when** the checklist line "phone alerts" is green.
- **If not:** his page lists what to look at (the channel, sound, notifications, Instant delivery). Then send another test. Don't go on while this line is red: he would not hear of his customers.

### 8. A test request
- On your phone, open the link to his customer page from the checklist: `https://YOUR-APP.onrender.com/r/<id>`. Fill it in with your own name and number, ask for a repair, and tap a time.
- Then write: "please have someone call me".
- Then write: "water is coming through the ceiling". That is the most important alert, so try it once with him.
- **It worked when** the page answers within seconds, the last answer shows his phone number, his phone rings with an alert that starts with "Emergency", and the request is on his page.
- **If the page doesn't answer:** look at Render → **Events**. **If only the alert is missing:** go back to step 7.

### 9. Handled, a cancelled visit, days off
- He presses **Handled** at your request. It leaves "Needs you".
- He presses **Cancel visit** at your test visit. Tell him: Oakwhistle tells the customer nothing about it, so he has to call. When he has called, he presses **I told them**, and the reminder goes away.
- He blocks his next day off, and the holidays he won't work. Oakwhistle knows no holidays.
- **It worked when** the blocked days are in the list under "Days off". To see it as a customer: in your test conversation, write "what other times do you have?". The blocked day isn't offered. That shows only days within the time people may book ahead, usually a week. For later days the list is enough.
- **If not:** reload the page and do it once more. If it says something in red, send that sentence to your assistant.

### 10. Take the test away, first backup
- Dashboard → in the list "Leads", press **Delete this customer** at your test, type the name and press **Delete for good**.
- Dashboard → **Backup** → **Download backup**.
- **It worked when** the list is empty again and the file `oakwhistle-backup-…json` is in the Files app under **Downloads**.
- **If the file isn't there:** open the dashboard in Chrome itself, not inside another app, and try again. If the page says that the connection was too slow, use Wi-Fi.
- The file holds customers' names, numbers and addresses. Don't send it to anybody, and don't put it in a chat or on GitHub.

## Live

### 11. The link goes public
- On his website: whoever looks after it adds a button "Request a visit" that leads to `https://YOUR-APP.onrender.com/r/<id>`. That beats connecting his old form, because the customer sees the answer.
- On his Google profile: Google Maps or Google Search with his account → **Edit profile** → look for a website or booking link. *(names may differ, and Google may check it first)*
- **It worked when** you tap the link on his website or profile and land on his customer page.
- **If not:** compare the address letter by letter with the one in the checklist.

**The first real customer decides when he is live.** The agreement says that Oakwhistle goes live on the day it first answers one of his real customers, not on the day the link goes up. You see that day on the dashboard: it is the first request in "Leads" after you deleted the test.
- Write down that date. The monthly fee starts then: send him the Stripe link for it on that day, not earlier. The 30 days of the guarantee count from that day too.
- **If no request comes in the first days:** open the link on his website yourself, and ask him where customers see it.

### 12. The first week
- Every day: open the dashboard. Is the checklist free of red? Does anybody under "Needs you" wait too long? Then call him. Alerts can be late or fail.
- After three days: ask him if the answers sound right. Send changes to your assistant.
- After a week: send him the numbers (leads, booked, needs you), and download a backup. The checklist reminds you every seven days. Delete the older files from your phone.
- If his phone gets lost or changes hands: **Replace the link**, and press OK for a new alert channel.

## Without texting

This is how every client starts.

**Works:** his customer page answers, offers times and books. Alerts ring on his phone through the app. He sees everything on his page, blocks days off and cancels visits.

**Doesn't work:** nobody gets a text, neither the customer nor he. The customer reads the answers only on that page, on that phone, for about a day. If a customer closes the page, only a call reaches them. A request from his old website form or a lead ad reaches him, but that customer sees no answer.

**Tell him:** "Your customers write on your page and get an answer there. Your phone rings. If someone doesn't pick a time, please call them. The app can be late, so look at your page once or twice a day. In an emergency people are told to call you. If you cancel a visit, call them, then press 'I told them'."

## Texting later

Only if he wants it and you have the time. The phone companies must approve his number first, which can take weeks, and it costs a little each month.

1. Twilio: account, a number, and the registration for business texting (README, [section 4](../README.md#4-real-text-messages-twilio)). *(names may differ)*
2. Render → **Environment**: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and for him `SMS_NUMBER_<ID>` and `OWNER_PHONE_<ID>`, with his id in capitals and `_` for `-`. His private mobile number goes here and nowhere else. **Don't set these before the number is approved.** From then on Oakwhistle sends real texts.
3. **It worked when** the checklist says "Customers are texted from …" and a text to that number from your own phone gets an answer. The checklist can't see whether the number is approved.
4. **If not:** take `SMS_NUMBER_<ID>` out again. The customer page and the alerts go on as before.

## Switching a client off

**For a while** (he doesn't pay, or takes a break):
1. Stripe → his subscription: pause the payments, or cancel it if you don't know when he comes back. **It worked when** Stripe shows it as paused or cancelled and no next payment is planned. Otherwise his card is charged for a page that is off. *(names may differ)*
2. Ask him to take the link off his website and profile. If he doesn't, go on anyway: whoever taps it then sees a page that says it is a demo.
3. Look at the visits that are still coming up. He keeps them himself.
4. Tell the assistant to set `"demo": true` for `<id>` and push it. **It worked when** the checklist says "Demo" at his name.

His data stays. During the break **no alert comes for new requests**, and whatever new people send counts as a trial: it leaves the lists when he is live again. Customers from before the break can't book on a page they still have open. They are told to call him, and what they ask for is on his list when he goes on.

**To start again:**
1. Look at "Leads" and "Bookings" on the dashboard while he is still a demo. If a real customer wrote or booked during the break, give him the name, the number and the time now, then delete that request. Delete every other request that came in during the break too (**Delete this customer**): once he is live again they are still saved but in no list, so nobody could delete them one by one. Don't use "Delete all data of this business" here, because his customers from before the break are in it.
2. Tell the assistant to set `"demo": false` and push it.
3. Do step 7 again, with a new test on his phone. The checklist stays red until he presses **It arrived and made a sound**. Then do steps 8 to 10.
4. Turn the payments on again in Stripe, or send him the monthly link if you cancelled it. The link goes back on his website.

**For good:**
1. Agree on the last day. The agreement says that Oakwhistle goes on until the end of the month he has paid for. **Cancel his subscription in Stripe now**, to end with that month: Stripe → **Customers** → his name → his subscription → **Cancel**, at the end of the period. **It worked when** Stripe shows the day it ends and no payment after it. *(names may differ)*
2. On the last day he takes the link off his website and his Google profile. Tell him that his own page stops working then, and that he can delete the bookmark.
3. Look at the visits that are still coming up. He keeps them himself: Oakwhistle tells nobody.
4. Dashboard → pick his business → **Backup** → **Download only this business**. That file is the copy he may ask for. Send it only to him, in a way he chooses, and then delete it from your phone. It is a data file. If he wants a readable list, ask your assistant how to make one without showing it the customers.
5. Tell the assistant to take the file of `<id>` out and push it. **It worked when** his customer page says "This page isn't here".
6. Dashboard → **Delete data**. His business is listed there as no longer on this server. *(If it isn't: a red line with the name of a file in the checklist has to be fixed first.)* Press **Delete all its data**, type the name shown and press **Delete for good**. **It worked when** the line is gone. Phone numbers that asked for no more texts are kept, and nothing else about them.
7. Render → **Environment**: take out his `OWNER_PHONE_<ID>` and `SMS_NUMBER_<ID>`, if there are any. Twilio: give his number back. *(names may differ)*
8. Download a fresh backup of everything and delete the older ones from your phone, also from **Downloads** and the bin: they still hold his customers. Render's own daily copies of the disk disappear by themselves after about a week.
9. He deletes the channel in the ntfy app, or the app.

The agreement gives you 30 days for the copy and the deleting (steps 4, 6 and 8). It gives you none for step 1: his card must not be charged after the last month.

**One customer wants to be forgotten:** in "Leads", press **Delete this customer**. That takes every request with the same phone number of that business. Old backups aren't changed, so do step 8 too.

## If something is lost

There is no button to put a backup back. The README says what is possible ([Backup, restoring and deleting](../README.md#backup-restoring-and-deleting)). Tell your coding assistant first, and don't delete anything meanwhile.

If Oakwhistle itself ever goes back to a version from before owner links, their phones forget the links. Once the newer version runs again, press **Replace the link** for every client and send the new ones.
