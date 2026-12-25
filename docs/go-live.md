# From "he said yes" to live

Everything here works from an Android phone. Do the steps in order. Steps in other companies' apps (Render, GitHub, Stripe, Google) are marked **names may differ**: they change their buttons now and then.

You need: the dashboard (`https://YOUR-APP.onrender.com/dashboard.html`, password = `ADMIN_TOKEN` in Render), your Render, GitHub and Stripe logins, and your coding assistant for changes to files. `<id>` is the short name of his business, such as `peak-roofing`.

## Before he is live

### 1. Agreement and payment
- Fill in the [agreement](service-agreement.md), read it through with him, and both sign it.
- Send him the Stripe link for the setup fee ([getting-paid.md](getting-paid.md)).
- **It worked when** you have the signed copy and Stripe → Payments shows the payment as succeeded. *(names may differ)*
- **If not:** don't start yet. Ask if the link opened and if his card was refused. Never take card details yourself.

### 2. Ask the questions
- Call him with the [questions](onboarding-questions.md), and send the filled-in block to your coding assistant.
- **It worked when** the assistant shows you the sentences and you read them back to him.
- **If not:** leave out what he isn't sure about. LeadBot passes those questions on to him.

### 3. Make the GitHub project private *(once; names may differ)*
- In Chrome, open the project on github.com. If you can't find a button, use Chrome's menu ⋮ → **Desktop site**.
- **Settings** → **General** → at the very bottom, **Danger Zone** → **Change visibility** → **Private**, and confirm.
- Open the project in a private Chrome tab. **It worked when** GitHub says the page can't be found.
- Now check that Render can still read it: Render → your service → **Manual Deploy** → **Deploy latest commit**. **It worked when** the newest line under **Events** says the deploy is live, and the dashboard still opens.
- **If the deploy fails** because it can't read the project: github.com → your picture → **Settings** → **Applications** → **Render** → **Configure**. Under repository access, pick this project and save. Then deploy again. The site keeps running on the old version meanwhile.
- Your coding assistant needs access to the private project too. Ask it to check that it can still read and push.
- What was public before may have been copied by others. So keys, passwords and private phone numbers never belong in the project, private or not.

### 4. His business file
- Tell the assistant: "Set `"demo": false` for `<id>` and push it to the live site." From then on his page counts as real. Trial requests from the demo stop counting.
- **It worked when** Render → **Events** says the deploy is live, and the dashboard's **Setup checklist** has a green line with his name that says "Live" and shows the link to his customer page. His owner link and phone alerts are still red: those are steps 6 and 7.
- **If not:** a red line with the name of a file says what is wrong in it. Copy that line to your assistant.

### 5. Environment values *(Render; names may differ)*
- Render → your service → **Environment**. `ADMIN_TOKEN` must be there, with 20 characters or more, and `DATA_FILE` must be `/data/db.json`.
- Without texting he needs no values of his own.
- **It worked when** the checklist is green at "Dashboard password" and "Saving leads".
- **If not:** the line says what to change. After you save a value, Render starts LeadBot again, which takes a few minutes. Then press **Check again**.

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
- **It worked when** the page answers within seconds, his phone rings, and the request is on his page.
- **If the page doesn't answer:** look at Render → **Events**. **If only the alert is missing:** go back to step 7.

### 9. Handled, a cancelled visit, days off
- He presses **Handled** at your request. It leaves "Needs you".
- He presses **Cancel visit** at your test visit. Tell him: LeadBot tells the customer nothing about it, so he has to call.
- He blocks his next day off, and the holidays he won't work. LeadBot knows no holidays.
- **It worked when** the blocked days are listed and his customer page offers no times on them.
- **If not:** reload the page and do it once more. If it says something in red, send that sentence to your assistant.

### 10. Take the test away, first backup
- Dashboard → in the list "Leads", press **Delete this customer** at your test, type the name and press **Delete for good**.
- Dashboard → **Backup** → **Download backup**.
- **It worked when** the list is empty again and the file `leadbot-backup-…json` is in the Files app under **Downloads**.
- **If the file isn't there:** open the dashboard in Chrome itself, not inside another app, and try again.
- The file holds customers' names, numbers and addresses. Don't send it to anybody, and don't put it in a chat or on GitHub.

## Live

### 11. The link goes public
- On his website: whoever looks after it adds a button "Request a visit" that leads to `https://YOUR-APP.onrender.com/r/<id>`. That beats connecting his old form, because the customer sees the answer.
- On his Google profile: Google Maps or Google Search with his account → **Edit profile** → look for a website or booking link. *(names may differ, and Google may check it first)*
- **It worked when** you tap the link on his website or profile and land on his customer page.
- **If not:** compare the address letter by letter with the one in the checklist.
- Write down the date. The monthly fee starts now: send him the Stripe link for it. The 30 days of the guarantee start now too.

### 12. The first week
- Every day: open the dashboard. Is the checklist free of red? Does anybody under "Needs you" wait too long? Then call him. Alerts can be late or fail.
- After three days: ask him if the answers sound right. Send changes to your assistant.
- After a week: send him the numbers (leads, booked, needs you), and download a backup. The checklist reminds you every seven days. Delete the older files from your phone.
- If his phone gets lost or changes hands: **Replace the link**, and press OK for a new alert channel.

## Without texting

This is how every client starts.

**Works:** his customer page answers, offers times and books. Alerts ring on his phone through the app. He sees everything on his page, blocks days off and cancels visits.

**Doesn't work:** nobody gets a text, neither the customer nor he. The customer reads the answers only on that page, on that phone, for about a day. If a customer closes the page, only a call reaches them. A request from his old website form or a lead ad reaches him, but that customer sees no answer.

**Tell him:** "Your customers write on your page and get an answer there. Your phone rings. If someone doesn't pick a time, please call them. The app can be late, so look at your page once or twice a day. In an emergency people are told to call you."

## Texting later

Only if he wants it and you have the time. The phone companies must approve his number first, which can take weeks, and it costs a little each month.

1. Twilio: account, a number, and the registration for business texting (README, [section 4](../README.md#4-real-text-messages-twilio)). *(names may differ)*
2. Render → **Environment**: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and for him `SMS_NUMBER_<ID>` and `OWNER_PHONE_<ID>`, with his id in capitals and `_` for `-`. His private mobile number goes here and nowhere else. **Don't set these before the number is approved.** From then on LeadBot sends real texts.
3. **It worked when** the checklist says "Customers are texted from …" and a text to that number from your own phone gets an answer. The checklist can't see whether the number is approved.
4. **If not:** take `SMS_NUMBER_<ID>` out again. The customer page and the alerts go on as before.

## Switching a client off

**For a while** (he doesn't pay, or takes a break): take the link off his website and profile first, then tell the assistant to set `"demo": true` for `<id>` and push it. The address of his customer page then leads to a page that says it is a demo. His data stays.

**For good:**
1. Agree on the last day. He takes the link off his website and his Google profile.
2. Look at the visits that are still coming up. He keeps them himself: LeadBot tells nobody.
3. Dashboard → pick his business → **Backup** → **Download only this business**. That file is the copy he may ask for. Send it only to him, in a way he chooses, and then delete it from your phone. It is a data file. If he wants a readable list, ask your assistant how to make one without showing it the customers.
4. Tell the assistant to take the file of `<id>` out and push it. **It worked when** his customer page says "This page isn't here".
5. Dashboard → **Delete data**. His business is listed there as no longer on this server. Press **Delete all its data**, type the name shown and press **Delete for good**. **It worked when** the line is gone. Phone numbers that asked for no more texts are kept, and nothing else about them.
6. Stripe: cancel his subscription. Render → **Environment**: take out his `OWNER_PHONE_<ID>` and `SMS_NUMBER_<ID>`, if there are any. Twilio: give his number back. *(names may differ)*
7. Download a fresh backup of everything and delete the older ones from your phone, also from **Downloads** and the bin: they still hold his customers. Render's own daily copies of the disk disappear by themselves after about a week.
8. He deletes the channel in the ntfy app, or the app.

The agreement gives you 30 days for steps 3 to 7.

**One customer wants to be forgotten:** in "Leads", press **Delete this customer**. That takes every request with the same phone number of that business. Old backups aren't changed, so do step 7 too.

## If something is lost

There is no button to put a backup back. The README says what is possible ([Backup, restoring and deleting](../README.md#backup-restoring-and-deleting)). Tell your coding assistant first, and don't delete anything meanwhile.
