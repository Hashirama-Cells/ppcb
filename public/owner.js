// The private page of one business's owner. Opened with the link the operator sent:
// /owner.html?b=<business>#k=<key>. What follows # never reaches a server.
import { $, call, el, pill, saved } from "/dom.js";

const REFRESH_MS = 30_000;
const SETTLE_MS = 3000; // nothing on the page moves this soon after a touch
const HOLD_MS = 30_000; // but news is never held back longer than this
const PAGE = 25; // requests shown before "Show more"

const slug = new URLSearchParams(location.search).get("b") || "";
const keyName = `leadbot-owner-${slug}`;
const phone = saved("localStorage");
const api = (route) => `/api/b/${encodeURIComponent(slug)}/admin/${route}`;

let key = "";
let data = null; // {about, leads, bookings} as last loaded
let drawn = ""; // what is on the screen now, to leave it alone when nothing changed
let loadedAt = null;
let touchedAt = 0;
let heldSince = 0;
let newest = 0; // number of the last refresh; older answers are thrown away
let timer = null;
let waiting = null;
let shown = PAGE;
const openRows = new Set(); // the conversations that are open
const sending = new Set(); // requests whose "Handled" is on its way

// ---- the key

function takeKey() {
  const fromLink = new URLSearchParams(location.hash.slice(1)).get("k");
  if (fromLink) {
    phone.set(keyName, fromLink);
    history.replaceState(null, "", location.pathname + location.search);
  }
  key = fromLink || phone.get(keyName) || "";
}

// Takes everything off the screen and says why.
function close(message) {
  newest++;
  clearInterval(timer);
  clearTimeout(waiting);
  key = "";
  data = null;
  drawn = "";
  openRows.clear();
  for (const id of ["needs", "visits", "requests"]) $(id).replaceChildren();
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

$("forget").addEventListener("click", () => {
  if (!confirm("Forget this phone? You need your link again to open this page.")) return;
  phone.remove(keyName);
  close("This phone is forgotten. To open this page again, use your link or ask for a new link.");
});

// ---- loading

async function refresh() {
  if (!key) return;
  const mine = ++newest;
  const used = key;
  try {
    const [about, leads, bookings] = await Promise.all(["about", "leads", "bookings"].map((r) => call(api(r), { key: used })));
    if (mine !== newest) return;
    data = { about, leads, bookings };
    loadedAt = new Date();
    $("gate").hidden = true;
    $("content").hidden = false;
    showOffline("");
    draw();
  } catch (err) {
    if (mine === newest) failed(err, used);
  }
}

// The server refused the key, or can't be reached. Only a refusal clears the screen.
function failed(err, used) {
  if ([401, 403, 404, 429].includes(err.status)) {
    const now = phone.get(keyName);
    if (now && now !== used) return start(); // a newer link was opened in another tab
    phone.remove(keyName);
    return close("This link doesn't work any more. Please ask for a new link.");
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
  const looks = JSON.stringify([data, ymd(new Date()), shown, [...sending]]);
  if (looks === drawn) return;
  const busy = Date.now() - touchedAt < SETTLE_MS || !(getSelection()?.isCollapsed ?? true);
  heldSince ||= Date.now();
  if (drawn && busy && !now && Date.now() - heldSince < HOLD_MS) {
    waiting = setTimeout(draw, 1000);
    return;
  }
  heldSince = 0;
  drawn = looks;
  keepPlace(() => {
    const { about, leads, bookings } = data;
    document.title = $("biz").textContent = about.name;
    $("alerts").textContent = [
      about.demo && "This is a demo: these requests come from people trying it out.",
      about.textAlerts ? "You get a text when someone needs you. Check here too." : "Phone alerts are not on yet. Nothing will ring or buzz, so please check this page often.",
    ].filter(Boolean).join(" ");
    drawNeeds(leads);
    drawVisits(leads, bookings);
    drawRequests(leads);
  });
}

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

// The number to dial, from its digits only. Nothing else a customer types gets into the link.
function callButton(lead) {
  const typed = String(lead.phone || "").split(/[a-z,;#]/i)[0].replace(/\D/g, ""); // "555-0100 ext 4"
  const digits = lead.phoneE164 ? lead.phoneE164.replace(/\D/g, "") : typed;
  if (digits.length < 7 || digits.length > 15) return null;
  const us = /^1(\d{3})(\d{3})(\d{4})$/.exec(lead.phoneE164 ? digits : "");
  return el("a", { class: "btn call", href: `tel:${lead.phoneE164 ? "+" : ""}${digits}`, "data-focus": `call-${lead.id}` }, us ? `Call (${us[1]}) ${us[2]}-${us[3]}` : `Call ${digits}`);
}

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

// The newest thing they wrote, unless a reason already quotes it.
function lastWords(lead, quoted) {
  const last = lead.transcript.findLast((t) => t.role === "lead")?.text || lead.message;
  return last && !quoted.some((q) => last.includes(q) || q.includes(last)) ? last : "";
}

function needCard(lead) {
  const reasons = lead.needs.map(readReason);
  const last = lastWords(lead, reasons.map((r) => r.words).filter(Boolean));
  const urgent = isUrgent(lead);
  const isSending = sending.has(lead.id);
  return el("article", { class: `card${urgent ? " urgent" : ""}`, "data-spot": `need-${lead.id}` },
    el("h3", {}, nameOf(lead)),
    el("p", { class: "muted" }, [lead.service, `waiting since ${when(waitingSince(lead)).replace(/^(?:Today|Yesterday)/, (w) => w.toLowerCase())}`].filter(Boolean).join(" · ")),
    reasons.map((r) => [el("p", {}, el("strong", {}, r.plain)), r.words && quote(r.words)]),
    last && [el("p", { class: "muted" }, "Their last message:"), quote(last)],
    lead.status === "opted_out" && el("p", {}, "They asked for no more messages."),
    el("p", { class: "actions" },
      callButton(lead) || el("span", { class: "muted" }, lead.email ? `No phone number. Email: ${lead.email}` : "No phone number we can dial."),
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
    ...list.map(needCard),
    ...(list.length ? [] : [el("p", { class: "card muted" }, "Nobody is waiting for you right now.")]));
}

function drawVisits(leads, bookings) {
  const byId = new Map(leads.map((l) => [l.id, l]));
  const today = ymd(new Date());
  const list = bookings.filter((b) => !b.cancelledAt && b.status !== "cancelled" && b.slot.slice(0, 10) >= today);
  $("visits").replaceChildren(el("h2", {}, "Upcoming visits"), ...list.map((b) => {
    const lead = byId.get(b.leadId);
    const address = b.address || lead?.address;
    return el("article", { class: "card", "data-spot": `visit-${b.id}` },
      el("p", { class: "when" }, slotWords(b.slot)),
      el("p", {}, [nameOf(lead), b.service].filter(Boolean).join(" · ")),
      el("p", { class: address ? "" : "muted" }, address || "No address yet. Ask for it when you call."),
      el("p", { class: "actions" },
        lead && callButton(lead),
        address && el("a", { class: "btn secondary", target: "_blank", rel: "noopener noreferrer", "data-focus": `map-${b.id}`, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` }, "Map")));
  }), ...(list.length ? [] : [el("p", { class: "card muted" }, "No visits booked yet.")]));
}

function conversation(lead, id, title = "Read the conversation") {
  return el("details", { open: openRows.has(id), ontoggle: (e) => { if (e.target.isConnected) openRows[e.target.open ? "add" : "delete"](id); } },
    el("summary", { "data-focus": `talk-${id}` }, title),
    lead.address && el("p", {}, `Address: ${lead.address}`),
    lead.email && el("p", {}, `Email: ${lead.email}`),
    lead.message && [el("p", { class: "muted" }, "On the form:"), quote(lead.message)],
    lead.continuedByText && el("p", { class: "muted" }, "This went on by text. That conversation has its own line."),
    el("div", { class: "talk" }, lead.transcript.map((t) => el("div", { class: `bubble ${t.role === "lead" ? "lead" : "agent"}` }, t.text))));
}

function drawRequests(leads) {
  const more = leads.length - shown;
  $("requests").replaceChildren(el("h2", {}, "All requests"), ...leads.slice(0, shown).map((lead) => {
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
function toast(text, undo) {
  clearTimeout(toastTimer);
  if (!undo) toastTimer = setTimeout(() => { $("toast").hidden = true; }, 8000);
  $("toast-text").textContent = text;
  $("undo").hidden = !undo;
  $("undo").onclick = undo || null;
  $("toast").hidden = false;
}

// Sends exactly what this card showed. Anything newer stays on the list.
async function sendHandled(lead, handoffs, undo) {
  if (sending.has(lead.id)) return;
  sending.add(lead.id);
  newest++; // an answer already on its way is from before this
  draw({ now: true });
  const used = key;
  try {
    const result = await call(api("handled"), { key: used, body: { leadId: lead.id, handoffs, undo } });
    if (key !== used) return;
    if (undo) toast(result.changed.length ? `${nameOf(lead)} is back on the list.` : "That couldn't be undone. The request is still under All requests.");
    else if (result.stillOpen) toast(`${nameOf(lead)} wrote something new, so they are still on the list.`);
    else toast(`${nameOf(lead)}: handled.`, result.changed.length ? () => sendHandled(lead, result.changed, true) : null);
    if (!undo) data = { ...data, leads: data.leads.map((l) => (l.id === lead.id ? { ...l, needs: l.needs.filter((n) => !handoffs.includes(n.name)) } : l)) };
  } catch (err) {
    if (key !== used) return;
    if ([401, 429].includes(err.status)) return failed(err, used);
    toast(`Not saved: ${err.status ? "LeadBot has a problem right now" : "no connection"}. Please try again.`, undo ? () => sendHandled(lead, handoffs, true) : null);
  } finally {
    sending.delete(lead.id);
    if (key === used && data) draw({ now: true });
  }
  await refresh();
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
