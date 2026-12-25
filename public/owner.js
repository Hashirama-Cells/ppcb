// The private page of one business's owner. Opened with the link the operator sent:
// /owner.html?b=<business>#k=<key>. What follows # never reaches a server.
import { $, call, el, pill, saved } from "/dom.js";

const REFRESH_MS = 30_000;
const SETTLE_MS = 3000; // nothing on the page moves this soon after a touch
const HOLD_MS = 30_000; // but news is never held back longer than this
const PAGE = 25; // requests shown before "Show more"

const slug = new URLSearchParams(location.search).get("b") || "";
const keyName = `leadbot-owner-${slug}`; // the key that works
const triedName = `${keyName}-new`; // one from a link, until the server has accepted it
const phone = saved("localStorage");
const api = (route) => `/api/b/${encodeURIComponent(slug)}/admin/${route}`;

let key = "";
let data = null; // {about, leads, bookings, calendar} as last loaded
let drawn = ""; // what is on the screen now, to leave it alone when nothing changed
let loadedAt = null;
let touchedAt = 0;
let heldSince = 0;
let newest = 0; // number of the last refresh; older answers are thrown away
let timer = null;
let waiting = null;
let shown = PAGE;
const openRows = new Set(); // the conversations that are open
const sending = new Set(); // requests, visits and days off with a change on its way
let asking = ""; // the visit whose "Cancel this visit?" is open

// ---- the key

// An old link, or one on somebody else's website, must not cost him the key that works.
function takeKey() {
  const fromLink = new URLSearchParams(location.hash.slice(1)).get("k");
  if (fromLink) {
    phone.set(triedName, fromLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  key = fromLink || phone.get(triedName) || phone.get(keyName) || key;
}
function accepted(used) {
  if (phone.get(triedName) !== used) return; // nothing new, or this phone was just forgotten
  phone.set(keyName, used);
  phone.remove(triedName);
}
function refused(used) {
  for (const name of [triedName, keyName]) if (phone.get(name) === used) phone.remove(name);
  if (phone.get(triedName) || phone.get(keyName)) return start();
  close("This link doesn't work any more. If you were sent a newer link, open that one. If not, please ask for a new link.");
}

function close(message) {
  newest++;
  clearInterval(timer);
  key = "";
  clear(message);
}
// Takes everything off the screen and says why.
function clear(message) {
  clearTimeout(waiting);
  data = null;
  drawn = asking = "";
  openRows.clear();
  $("off-form").reset();
  for (const id of ["needs", "visits", "off-list", "requests"]) $(id).replaceChildren();
  for (const id of ["biz", "updated", "offline"]) $(id).textContent = "";
  $("content").hidden = $("toast").hidden = true;
  $("undo").onclick = null;
  $("gate").textContent = message;
  $("gate").hidden = false;
  document.title = "Your requests";
}

function start() {
  takeKey();
  if (!slug || !key) return close("This page needs your private link. Open the link you were sent again, or ask for a new link.");
  clearInterval(timer);
  timer = setInterval(refresh, REFRESH_MS);
  refresh();
}

const FORGOTTEN = "This phone is forgotten. Your link may still be in its messages and browser history, so if someone else gets this phone, ask for a new link: that turns the old one off.";
$("forget").addEventListener("click", () => {
  if (!confirm("Forget this phone? You need your link again to open this page.")) return;
  phone.remove(triedName);
  phone.remove(keyName);
  close(FORGOTTEN);
});
// Forgotten in another tab.
addEventListener("storage", (e) => {
  if (key && (e.key === keyName || e.key === null) && !e.newValue && !phone.get(triedName) && !phone.get(keyName)) close(FORGOTTEN);
});

// ---- loading

// now: he tapped something and is waiting for the result, so it is drawn at once.
async function refresh({ now = false } = {}) {
  if (!key) return;
  const mine = ++newest;
  const used = key;
  try {
    const get = (route) => call(api(route), { key: used });
    const about = await get("about"); // alone, so that a key that is refused counts as one wrong try, not three
    const [leads, bookings, calendar] = await Promise.all([get("leads"), get("bookings"), get("calendar")]);
    if (mine !== newest) return;
    accepted(used);
    data = { about, leads, bookings, calendar };
    loadedAt = new Date();
    $("gate").hidden = true;
    $("content").hidden = false;
    showOffline("");
  } catch (err) {
    if (mine === newest) failed(err, used);
    return;
  }
  try { draw({ now }); } catch (err) {
    console.error(err);
    showOffline("This page can't show everything right now. Please tell whoever sent you this link.");
  }
}

// Only LeadBot's own "unauthorized" is about the key. Everything else (a mistake in the business's file,
// something between here and the server) passes, so the key is kept and tried again.
const isRefusal = (err) => err.status === 401 && err.message === "unauthorized";
function failed(err, used) {
  if (isRefusal(err)) return refused(used);
  // Too many wrong tries from here: a new link can't be checked now, but the saved key still works.
  if (err.status === 429 && /^Too many wrong tries/.test(err.message)) {
    const known = phone.get(keyName);
    if (!known || known === used) return clear(err.message);
    key = known;
    return void refresh();
  }
  const why = err.status ? "LeadBot has a problem right now." : "No connection.";
  if (!data) {
    $("gate").textContent = `${why} Trying again by itself.`;
    return;
  }
  showOffline(`${why} This is what we had ${atTime(loadedAt)}. New requests won't show until it's back.`);
}
function showOffline(text) {
  if ($("offline").textContent !== text) $("offline").textContent = text;
  $("offline").hidden = !text;
}

// ---- dates, in the business's own time zone

const inZone = (date, options) => new Intl.DateTimeFormat("en-US", { timeZone: data.about.timezone, ...options }).format(date);
const atTime = (date) => `at ${inZone(date, { hour: "numeric", minute: "2-digit" })}`;
const ymd = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: data.about.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const daysFromToday = (day) => Math.round((Date.parse(day) - Date.parse(ymd(new Date()))) / 86_400_000);
// day: "2026-11-10", already in the business's time zone
function dayWords(day) {
  const near = { "-1": "Yesterday", 0: "Today", 1: "Tomorrow" }[daysFromToday(day)];
  const year = day.slice(0, 4) === ymd(new Date()).slice(0, 4) ? undefined : "numeric";
  return near || new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year }).format(new Date(`${day}T12:00:00Z`));
}
const when = (iso) => `${dayWords(ymd(new Date(iso)))} ${atTime(new Date(iso))}`;
function slotWords(slot) {
  const [day, time] = slot.split(" ");
  return `${dayWords(day)} at ${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(new Date(`2000-01-01T${time}:00Z`))}`;
}

// ---- drawing

// Draws when something changed, and never under a finger, a scroll or a selection.
function draw({ now = false } = {}) {
  clearTimeout(waiting);
  $("updated").textContent = `Last updated ${atTime(loadedAt)}. It refreshes by itself.`;
  const looks = JSON.stringify([data, ymd(new Date()), shown, asking, [...sending]]);
  if (looks === drawn) return;
  const busy = Date.now() - touchedAt < SETTLE_MS || !(getSelection()?.isCollapsed ?? true);
  heldSince ||= Date.now();
  if (drawn && busy && !now && Date.now() - heldSince < HOLD_MS) {
    waiting = setTimeout(draw, 1000);
    return;
  }
  heldSince = 0;
  keepPlace(() => {
    const { about, leads, bookings, calendar } = data;
    document.title = $("biz").textContent = about.name;
    $("alerts").textContent = [
      about.demo && "This is a demo: these requests come from people trying it out.",
      about.textAlerts ? "You get a text when someone needs you. Check here too." : "Phone alerts are not on yet. Nothing will ring or buzz, so please check this page often.",
    ].filter(Boolean).join(" ");
    drawNeeds(leads);
    drawVisits(leads, bookings, calendar);
    drawDaysOff(leads, bookings, calendar);
    drawRequests(leads);
  });
  if (data.leads.some((l) => l.id === undoFor && l.needs.length)) $("toast").hidden = true; // "handled" isn't true any more
  drawn = looks; // last, so that a drawing that failed is tried again
}

// One request that can't be drawn must not take the others with it.
const each = (list, card) => list.map((item) => {
  try { return card(item); } catch (err) {
    console.error(err);
    return el("p", { class: "card" }, "One entry can't be shown here. Please tell whoever sent you this link.");
  }
});

// What the owner is looking at stays where it is, and so does the keyboard focus.
function keepPlace(change) {
  const spot = [...document.querySelectorAll("[data-spot]")].find((n) => n.getBoundingClientRect().bottom > 0);
  const top = spot?.getBoundingClientRect().top;
  const focused = document.activeElement?.dataset?.focus;
  change();
  const find = (name, value) => [...document.querySelectorAll(`[data-${name}]`)].find((n) => n.dataset[name] === value);
  if (focused) find("focus", focused)?.focus({ preventScroll: true });
  const moved = spot && scrollY > 0 && find("spot", spot.dataset.spot);
  if (moved) scrollBy(0, moved.getBoundingClientRect().top - top);
}

const nameOf = (lead) => lead?.name || "No name given";
const shortName = (lead) => (nameOf(lead).length > 40 ? `${[...nameOf(lead)].slice(0, 39).join("")}…` : nameOf(lead));

// The number to dial, from its digits only. Nothing else a customer types gets into the link.
function callButton(lead) {
  const typed = String(lead.phone || "").replace(/^[^\d+]+/, "").split(/[a-z,;#]/i)[0].replace(/\D/g, ""); // "555-0100 ext 4"
  const full = String(lead.phoneE164 || "").replace(/\D/g, "");
  // Numbers saved earlier may have the extension joined on: what was typed before it is the number.
  const digits = full && !(typed.length >= 8 && full.length > typed.length && full.startsWith(typed)) ? full : typed;
  if (digits.length < 7 || digits.length > 15) return null;
  const us = /^1(\d{3})(\d{3})(\d{4})$/.exec(lead.phoneE164 ? digits : "");
  return el("a", { class: "btn call", href: `tel:${lead.phoneE164 ? "+" : ""}${digits}`, "data-focus": `call-${lead.id}` }, us ? `Call (${us[1]}) ${us[2]}-${us[3]}` : `Call ${digits}`);
}

const callOr = (lead) => (lead && callButton(lead)) || el("span", { class: "muted" }, lead?.email ? `No phone number. Email: ${lead.email}` : "No phone number we can dial.");

// A hand-off's reason ends with the customer's words in quotes, when it was about something they wrote.
const PLAIN = {
  "possible emergency": "Possible emergency", "customer asked": "Asked a question the assistant couldn't answer", "added": "Added this",
  "asked for a call": "Wants a call", "still waiting": "Still waiting for a call", "unhappy customer": "Unhappy customer", "model declined": "The assistant couldn't answer",
  "none of the open times work": "None of the open times work for them. Call to find one", "no open slots": "No open times left. Call to find one", "how to contact them": "Said how they want to be contacted",
};
function readReason({ kind, reason }) {
  const [, about, words] = /^(.*?)(?:: "([\s\S]*)")?$/.exec(reason) || [null, reason];
  const plain = kind === "undelivered" ? `They got no text from us (${about}). Please call` : PLAIN[about] || about.charAt(0).toUpperCase() + about.slice(1);
  return { plain, words };
}

const quote = (text) => el("blockquote", {}, text);

// What was on the form, and what the assistant added to it from the chat.
const formParts = (lead) => (lead.message || "").split(" | ").filter(Boolean);
const wrote = (lead) => [...formParts(lead), ...lead.transcript.filter((t) => t.role === "lead").map((t) => t.text)];

// A reason quotes 140 characters at most. Shows the whole message, or for a very long one that there is more.
const LONG = 500;
function wholeQuote(lead, words) {
  const all = wrote(lead);
  const from = all.findLast((m) => m === words) || all.findLast((m) => m.startsWith(words)) || all.findLast((m) => m.includes(words));
  if (from && from.length <= LONG) return { from, text: from };
  const isPart = from ? from !== words : words.length >= 140;
  return { from, text: isPart ? `${words.replace(/[\ud800-\udbff]$/, "")}… (read the rest in the conversation)` : words };
}

function needCard(lead) {
  const reasons = lead.needs.map(readReason).map((r) => ({ ...r, quoted: r.words && wholeQuote(lead, r.words) }));
  const last = wrote(lead).at(-1); // the newest thing they wrote, unless a reason already shows it
  const isNew = last && !reasons.some((r) => r.quoted && [r.quoted.from, r.words].includes(last));
  const urgent = isUrgent(lead);
  const isSending = sending.has(lead.id);
  return el("article", { class: `card${urgent ? " urgent" : ""}`, "data-spot": `need-${lead.id}` },
    el("h3", {}, nameOf(lead)),
    el("p", { class: "muted" }, [lead.service, `waiting since ${when(waitingSince(lead)).replace(/^(?:Today|Yesterday)/, (w) => w.toLowerCase())}`].filter(Boolean).join(" · ")),
    reasons.map((r) => [el("p", {}, el("strong", {}, r.plain)), r.quoted && quote(r.quoted.text)]),
    isNew && [el("p", { class: "muted" }, "Their last message:"), quote(last)],
    lead.status === "opted_out" && el("p", {}, "They asked for no more messages."),
    el("p", { class: "actions" },
      callOr(lead),
      el("button", { class: "btn secondary", type: "button", disabled: isSending, "data-focus": `handled-${lead.id}`, onclick: () => markHandled(lead) }, isSending ? "Saving…" : "Handled")),
    conversation(lead, `need-${lead.id}`));
}

const isUrgent = (lead) => lead.needs.some((n) => n.kind === "emergency");
const waitingSince = (lead) => lead.needs.map((n) => n.at).sort()[0];

function drawNeeds(leads) {
  const list = leads.filter((l) => l.needs.length)
    .sort((a, b) => isUrgent(b) - isUrgent(a) || waitingSince(a).localeCompare(waitingSince(b)));
  $("needs").replaceChildren(
    el("h2", {}, list.length ? `Needs you (${list.length})` : "Needs you"),
    ...each(list, needCard),
    ...(list.length ? [] : [el("p", { class: "card muted" }, "Nobody is waiting for you right now.")]));
}

// Half an emoji, where a long text was cut, can't be put in a link.
const whole = (text) => text.replace(/[\ud800-\udfff]/gu, "");

const isOff = (day, { daysOff }) => daysOff.some((d) => d.from <= day && day <= d.to);
const whoAndWhat = (lead, visit) => el("p", {}, [nameOf(lead), visit.service].filter(Boolean).join(" · "));

function drawVisits(leads, bookings, calendar) {
  const byId = new Map(leads.map((l) => [l.id, l]));
  // A cancelled visit keeps its place in the list until its customer knows.
  const list = [...bookings.filter((b) => b.slot.slice(0, 10) >= ymd(new Date())), ...calendar.calledOff.map((b) => ({ ...b, off: true }))]
    .sort((a, b) => a.slot.localeCompare(b.slot));
  $("visits").replaceChildren(el("h2", {}, "Upcoming visits"),
    ...each(list, (b) => (b.off ? cancelledCard : visitCard)(b, byId.get(b.leadId), calendar)),
    ...(list.length ? [] : [el("p", { class: "card muted" }, "No visits booked yet.")]));
}

function visitCard(b, lead, calendar) {
  const address = b.address || lead?.address;
  const ask = (id) => { asking = id; draw({ now: true }); };
  const isSending = sending.has(b.id);
  return el("article", { class: "card", "data-spot": `visit-${b.id}` },
    el("p", { class: "when" }, slotWords(b.slot)),
    whoAndWhat(lead, b),
    el("p", { class: address ? "" : "muted" }, address || "No address yet. Ask for it when you call."),
    isOff(b.slot.slice(0, 10), calendar) && el("p", { class: "warn" }, "You blocked this day, but this visit is still on. Call them if it can't go ahead."),
    el("p", { class: "actions" },
      lead && callButton(lead),
      address && el("a", { class: "btn secondary", target: "_blank", rel: "noopener noreferrer", "data-focus": `map-${b.id}`, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(whole(address))}` }, "Map")),
    // The question comes up where the button was, so a double tap can't answer it.
    asking === b.id
      ? el("div", { class: "ask" },
        el("p", {}, el("strong", {}, "Cancel this visit?")),
        el("p", {}, "They won't get a message about it. You need to call them."),
        el("p", { class: "actions" },
          el("button", { class: "btn secondary", type: "button", disabled: isSending, "data-focus": `cancel-${b.id}`, onclick: () => ask("") }, "Keep it"),
          el("button", { class: "btn danger", type: "button", disabled: isSending, "data-focus": `yes-${b.id}`, onclick: () => changeVisit(b, "cancel") }, isSending ? "Saving…" : "Yes, cancel it")))
      : el("p", { class: "actions" }, el("button", { class: "btn secondary", type: "button", "data-focus": `cancel-${b.id}`, onclick: () => ask(b.id) }, "Cancel visit")));
}

function cancelledCard(b, lead) {
  const isSending = sending.has(b.id);
  const button = (action, words) => el("button", { class: "btn secondary", type: "button", disabled: isSending, "data-focus": `${action}-${b.id}`, onclick: () => changeVisit(b, action) }, words);
  return el("article", { class: "card", "data-spot": `visit-${b.id}` },
    el("p", { class: "when" }, `Cancelled: ${slotWords(b.slot)}`),
    whoAndWhat(lead, b),
    el("p", { class: "warn" }, el("strong", {}, "Call them, they haven't been told."), " If they write to us first, the assistant tells them."),
    el("p", { class: "actions" }, callOr(lead)),
    el("p", { class: "actions" }, button("called", "I told them"), b.canUndo && button("undo", "Undo")));
}

async function changeVisit(b, action) {
  const name = shortName(data.leads.find((l) => l.id === b.leadId));
  const done = { cancel: `Visit cancelled. Call ${name}, they haven't been told.`, undo: `The visit with ${name} is back on.`, called: `${name}: done.` }[action];
  await change(b.id, "visit", { id: b.id, action }, () => done);
  if (asking !== b.id) return;
  asking = "";
  draw({ now: true });
}

// ---- days off

const stretchWords = ({ from, to }) => (from === to ? dayWords(from) : `${dayWords(from)} to ${dayWords(to)}`);
const visitsIn = ({ from, to }, bookings) => bookings.filter((b) => b.slot.slice(0, 10) >= from && b.slot.slice(0, 10) <= to && b.slot.slice(0, 10) >= ymd(new Date()));
const WEEKDAYS = { mon: "Mondays", tue: "Tuesdays", wed: "Wednesdays", thu: "Thursdays", fri: "Fridays", sat: "Saturdays", sun: "Sundays" };
const listed = (words, last) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}` : words.join(""));

// Only the list is drawn again. What he is picking in the form above it is left alone.
function drawDaysOff(leads, bookings, { today, lastDay, closedDays, daysOff }) {
  for (const id of ["off-from", "off-to"]) {
    if ($(id).min !== today) $(id).min = today;
    if ($(id).max !== lastDay) $(id).max = lastDay;
  }
  $("off-closed").textContent = closedDays.length ? `You never take visits on ${listed(Object.keys(WEEKDAYS).filter((d) => closedDays.includes(d)).map((d) => WEEKDAYS[d]), "or")}, so you don't need to block those.` : "";
  $("off-block").disabled = sending.has("block");
  $("off-list").replaceChildren(...each(daysOff, (d) => {
    const id = `off-${d.from}`;
    const visits = visitsIn(d, bookings);
    return el("article", { class: "card", "data-spot": id },
      el("p", { class: "when" }, stretchWords(d)),
      visits.length > 0 && el("div", { class: "warn" },
        el("p", {}, el("strong", {}, visits.length === 1 ? "1 visit is still on. Call them if it can't go ahead:" : `${visits.length} visits are still on. Call them if they can't go ahead:`)),
        visits.map((b) => {
          const lead = leads.find((l) => l.id === b.leadId);
          return [el("p", {}, `${slotWords(b.slot)}, ${nameOf(lead)}`), el("p", { class: "actions" }, callOr(lead))];
        })),
      el("p", { class: "actions" }, el("button", { class: "btn secondary", type: "button", disabled: sending.has(id), "data-focus": id, onclick: () => change(id, "days-off", { action: "remove", ...d }, () => `${stretchWords(d)}: open for visits again.`) }, "Remove")));
  }), ...(daysOff.length ? [] : [el("p", { class: "card muted" }, "No days off coming up.")]));
}

$("off-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const from = $("off-from").value;
  const to = $("off-to").value || from;
  change("block", "days-off", { action: "block", from, to }, () => {
    // Unless he has picked another day by now.
    if ($("off-from").value === from && ($("off-to").value || from) === to) $("off-form").reset();
    const visits = visitsIn({ from, to }, data.bookings).map((b) => shortName(data.leads.find((l) => l.id === b.leadId)));
    const names = listed([...visits.slice(0, 3), ...(visits.length > 3 ? [`${visits.length - 3} more`] : [])], "and");
    return `${stretchWords({ from, to })}: blocked.${visits.length ? ` Still on: ${visits.length === 1 ? "the visit" : "the visits"} with ${names}. Please call them.` : ""}`;
  });
});

// Sends one change to visits or days off, then shows what is true now: somebody else may have been first.
// name: what is being changed, so that a second tap does nothing. done: the words for when it worked.
async function change(name, route, body, done) {
  if (sending.has(name)) return;
  sending.add(name);
  $("toast").hidden = true;
  const used = key;
  let words = done;
  try {
    draw({ now: true });
    await call(api(route), { key: used, body });
  } catch (err) {
    if (key === used && isRefusal(err)) failed(err, used);
    words = () => ([400, 404, 409].includes(err.status) ? err.message : `${err.status ? "LeadBot has a problem right now" : "No connection"}. That may not be saved: please check, and try again.`);
  } finally { sending.delete(name); }
  if (key === used) await refresh({ now: true });
  if (key !== used || !data) return;
  draw({ now: true });
  toast(words());
}

function conversation(lead, id, title = "Read the conversation") {
  const talk = wrote(lead).slice(formParts(lead).length);
  const told = formParts(lead).filter((part) => !talk.some((text) => text.includes(part))); // the rest is shown below
  return el("details", { open: openRows.has(id), ontoggle: (e) => { if (e.target.isConnected) openRows[e.target.open ? "add" : "delete"](id); } },
    el("summary", { "data-focus": `talk-${id}` }, title),
    lead.address && el("p", {}, `Address: ${lead.address}`),
    lead.email && el("p", {}, `Email: ${lead.email}`),
    told.length > 0 && [el("p", { class: "muted" }, "What they told us:"), told.map(quote)],
    lead.continuedByText && el("p", { class: "muted" }, "This went on by text. That conversation has its own line."),
    el("div", { class: "talk" }, lead.transcript.map((t) => el("div", { class: `bubble ${t.role === "lead" ? "lead" : "agent"}` }, t.text))));
}

function drawRequests(leads) {
  const more = leads.length - shown;
  $("requests").replaceChildren(el("h2", {}, "All requests"), ...each(leads.slice(0, shown), (lead) => {
    const id = `all-${lead.id}`;
    const row = conversation(lead, id, el("span", {}, el("strong", {}, nameOf(lead)), " ", lead.statusWords.flatMap((w) => [pill(w), " "]), el("br"),
      el("span", { class: "muted" }, [lead.service, when(lead.createdAt)].filter(Boolean).join(" · "))));
    row.append(el("p", { class: "actions" }, callButton(lead) || ""));
    return el("article", { class: "card request", "data-spot": id }, row);
  }));
  if (!leads.length) $("requests").append(el("p", { class: "card muted" }, "No requests yet. New ones show up here by themselves."));
  if (more > 0) $("requests").append(el("button", { class: "btn secondary", type: "button", onclick: () => { shown += PAGE; draw({ now: true }); } }, `Show more (${more})`));
}

// ---- Handled and Undo

// Undo stays until the next tap on Handled; a message alone goes away by itself.
let toastTimer = null;
let undoFor = ""; // the request that Undo is about
function toast(text, undo, id = "") {
  undoFor = id;
  clearTimeout(toastTimer);
  if (!undo) toastTimer = setTimeout(() => { $("toast").hidden = true; }, 8000);
  $("toast-text").textContent = text;
  $("undo").hidden = !undo;
  $("undo").onclick = undo || null;
  $("toast").hidden = false;
}

// Sends exactly what this card showed. Anything newer stays on the list.
// The list changes first and the message comes after it, so the two never disagree.
async function sendHandled(lead, handoffs, undo) {
  if (sending.has(lead.id)) return;
  sending.add(lead.id);
  $("toast").hidden = true; // that was about the tap before
  newest++; // an answer already on its way is from before this
  const used = key;
  const name = shortName(lead);
  const seen = lead.transcript.findLast((t) => t.role === "lead")?.at || "";
  let say = () => {};
  try {
    draw({ now: true });
    const { changed, stillOpen } = await call(api("handled"), { key: used, body: { leadId: lead.id, handoffs, seen, undo } });
    if (key !== used) return;
    if (undo) say = () => toast(changed.length ? `${name} is back on the list.` : "That couldn't be undone. The request is still under All requests.");
    else if (stillOpen) say = () => toast(`${name} wrote something new, so they are still on the list.`);
    else say = () => toast(`${name}: handled.`, changed.length ? () => sendHandled(lead, changed, true) : null, lead.id);
    const back = undo ? lead.needs.filter((n) => changed.includes(n.name)) : [];
    if (undo || !stillOpen) data = { ...data, leads: data.leads.map((l) => (l.id === lead.id ? { ...l, needs: [...l.needs.filter((n) => !handoffs.includes(n.name)), ...back] } : l)) };
    else await refresh({ now: true }); // what they wrote has to come from the server first
  } catch (err) {
    if (key !== used) return;
    if (isRefusal(err)) return failed(err, used);
    say = () => toast(`Not saved: ${err.status ? "LeadBot has a problem right now" : "no connection"}. Please try again.`, undo ? () => sendHandled(lead, handoffs, true) : null);
  } finally {
    sending.delete(lead.id);
    if (key === used && data) {
      draw({ now: true });
      say();
    }
  }
  await refresh({ now: true });
}
const markHandled = (lead) => sendHandled(lead, lead.needs.map((n) => n.name), false);

// ---- staying up to date

for (const type of ["pointerdown", "touchmove", "scroll", "keydown"]) addEventListener(type, () => { touchedAt = Date.now(); }, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); }); // phones pause pages in the background
addEventListener("online", refresh);
addEventListener("offline", () => { if (data) failed({ status: 0 }, key); });
addEventListener("hashchange", start); // a new link opened in the same tab
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); }); // Back after "Forget this phone"
start();
