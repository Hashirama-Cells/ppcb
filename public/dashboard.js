// The operator's dashboard: every business on this server.
import { $, call, el, pill, saved } from "/dom.js";

const PASSWORD = "leadbot-password";
const store = saved("sessionStorage"); // forgotten when the tab is closed
const params = new URLSearchParams(location.search);
let slug = params.get("b");
let password = store.get(PASSWORD) || "";
let timer = null;
let businessName = "";
let drawn = ""; // the lists on the screen; drawn again only when something changed, so that a tap never misses its button
let limit = 100; // requests asked for, and as many that wait for the owner

// Old bookmarks hold the password: take it out of the address bar. Anyone can send a link, so it is only
// filled in for you to press the button, and never takes the place of the one that works.
if (params.has("token")) {
  $("password").value = params.get("token");
  params.delete("token");
  history.replaceState(null, "", `${location.pathname}${String(params) && `?${params}`}`);
}

const get = (path) => call(path, { key: password });
const api = (route) => `/api/b/${encodeURIComponent(slug)}/admin/${route}`;

function askPassword(note = "") {
  clearInterval(timer);
  $("content").hidden = true;
  $("login").hidden = false;
  $("login-note").textContent = note;
  $("password").focus();
}

$("login").addEventListener("submit", (e) => {
  e.preventDefault();
  password = $("password").value.trim();
  $("password").value = "";
  start();
});

async function start() {
  clearInterval(timer);
  if (!password) return askPassword();
  let list, defaultId;
  try {
    const [health, businesses] = await Promise.all([call("/api/health"), get("/api/admin/businesses")]);
    list = businesses;
    defaultId = health.defaultBusiness;
    slug = slug || defaultId;
  } catch (e) {
    if (e.status === 401) { password = ""; store.remove(PASSWORD); }
    return askPassword(e.status === 401 ? "That password isn't right." : `Could not load. ${e.message}`);
  }
  store.set(PASSWORD, password);
  $("login").hidden = true;
  $("content").hidden = false;
  const isGone = Boolean(slug) && !list.some((b) => b.id === slug); // a bookmark from before its file was taken out
  $("gone-note").textContent = isGone ? `"${slug}" is not on this server any more. What is still saved of it is under "Delete data". This page shows ${(list.find((b) => b.id === defaultId)?.name || "another business").replace(/\.$/, "")}.` : "";
  $("gone-note").hidden = !isGone;
  if (isGone) slug = defaultId;
  $("picker").replaceChildren(...list.map((b) => el("option", { value: b.id }, b.name)));
  $("picker").value = slug;
  $("picker-row").hidden = list.length < 2;
  businessName = list.find((b) => b.id === slug)?.name || slug;
  $("title").textContent = `${businessName} dashboard`;
  loadSetup(false);
  loadLink();
  loadAlerts();
  loadData();
  load();
  timer = setInterval(() => isDownloading || load(), 5000);
}
$("picker").addEventListener("change", () => { params.set("b", $("picker").value); location.search = params.toString(); });

// ---- setup checklist

const ICON = { ok: "✓", warn: "!", error: "✗", off: "–" };
const checkRow = (c) => el("li", { class: `check ${c.status}` },
  el("span", { class: "icon", "aria-hidden": "true" }, ICON[c.status]),
  el("span", {}, el("strong", {}, c.label), el("br"), el("span", { class: "muted" }, c.detail),
    c.page && [el("br"), el("a", { href: c.page }, location.origin + c.page)]));

async function loadSetup(refresh) {
  try {
    const r = await get(`/api/admin/setup${refresh ? "?refresh=1" : ""}`);
    $("setup").replaceChildren(...r.checks.map(checkRow));
    $("setup-biz").replaceChildren(...r.businesses.map(checkRow));
    const all = [...r.checks, ...r.businesses];
    const problems = all.filter((c) => c.status === "error").length;
    const warnings = all.filter((c) => c.status === "warn").length;
    const parts = [];
    if (problems) parts.push(`${problems} problem${problems > 1 ? "s" : ""} to fix`);
    if (warnings) parts.push(`${warnings} warning${warnings > 1 ? "s" : ""}`);
    $("setup-summary").textContent = parts.length ? `· ${parts.join(", ")}` : "· all good";
    $("setup-box").open = parts.length > 0;
  } catch (e) { $("setup").replaceChildren(el("li", { class: "muted" }, `Couldn't load checks (${e.message}).`)); }
}
$("recheck").addEventListener("click", () => loadSetup(true));

// ---- the owner's private link

function showLink({ exists, createdAt, key }) {
  $("link").value = key ? `${location.origin}/owner.html?b=${encodeURIComponent(slug)}#k=${key}` : "";
  $("link-new").hidden = !key;
  $("link-state").textContent = exists
    ? `The owner has a private link, made ${new Date(createdAt).toLocaleString()}. It opens this business only.`
    : "The owner has no link yet. A link opens a page with this business's requests and visits, and nothing else.";
  $("link-create").hidden = exists;
  $("link-replace").hidden = $("link-remove").hidden = !exists;
}
async function loadLink() {
  try { showLink(await get(api("owner-link"))); } catch (e) { $("link-state").textContent = `Could not load the link (${e.message}).`; }
}
async function changeLink(action, question) {
  if (question && !confirm(question)) return;
  const buttons = $("link-box").querySelectorAll("button");
  buttons.forEach((b) => { b.disabled = true; });
  let isDone = false;
  try {
    showLink(await call(api("owner-link"), { key: password, body: { action } }));
    isDone = true;
  } catch (e) {
    if (e.status === 409) await loadLink(); // made in another tab meanwhile
    $("link-state").textContent = `That didn't work: ${e.message}`;
  }
  buttons.forEach((b) => { b.disabled = false; });
  if (isDone) loadSetup(false);
  // A lost phone, or one that changed hands, still gets the alerts.
  if (isDone && action === "replace" && hasChannel) await changeAlerts("alert-channel", "replace", "The new link is made. Did the owner lose his phone, or does somebody else have it now? Then press OK for a new alert channel too: the old phone gets no more alerts, and the owner does the steps again.");
}
$("link-create").addEventListener("click", () => changeLink("create"));
$("link-replace").addEventListener("click", () => changeLink("replace", "Make a new link? The old one stops working at once, and the owner needs the new one."));
$("link-remove").addEventListener("click", () => changeLink("remove", "Remove the link? The owner can't open his page any more."));
async function copy(field, state, done) {
  $(field).select();
  let copied;
  try { await navigator.clipboard.writeText($(field).value); copied = true; } catch { copied = document.execCommand("copy"); }
  $(state).textContent = copied ? done : "Couldn't copy by itself. Press and hold the link to copy it.";
}
$("link-copy").addEventListener("click", () => copy("link", "link-state", "Copied. Now send it to the owner."));

// ---- the page for a live business's customers. A demo has the demo page instead.

function showCustomerPage(isDemo) {
  const address = isDemo ? `/demo.html?b=${encodeURIComponent(slug)}` : `/r/${encodeURIComponent(slug)}`;
  if ($("demo-link").getAttribute("href") === address) return; // drawn already, and maybe selected to copy it
  $("page-box").hidden = isDemo;
  $("page-link").value = location.origin + address;
  $("demo-link").href = address;
  $("demo-link").textContent = isDemo ? "Live demo" : "Customer page";
}
$("page-copy").addEventListener("click", () => copy("page-link", "page-state", "Copied. It opens the page this business's customers use."));

// ---- alerts on the owner's phone

let hasChannel = false;
function showAlerts({ state, confirmedAt, testedAt, missingAt, failed, heldBack }) {
  hasChannel = state !== "off";
  const steps = "The owner does the steps on his own page, under \"Phone alerts\"";
  $("alert-state").textContent = [
    { off: `Not set up. Press the button and a private channel is made for this business. ${steps}.`,
      unconfirmed: `Not on yet. ${steps}, and says there that a test alert arrived.${testedAt ? ` Last test sent ${new Date(testedAt).toLocaleString()}.` : ""}`,
      on: `On since ${confirmedAt && new Date(confirmedAt).toLocaleString()}.` }[state],
    failed && `The last alert (${new Date(failed.at).toLocaleString()}) could not be sent: ${failed.why}.${failed.isFull ? " They should work again tomorrow." : ""}`,
    missingAt && `The owner says that a test (${new Date(missingAt).toLocaleString()}) didn't arrive.${state === "on" ? " Alerts are still being sent." : ""} Go through the steps with him and test again.`,
    state === "on" && heldBack && `Today's alerts are nearly used up: until tomorrow ${{ later: "new requests and reminders don't ring", other: "at most emergencies of live businesses ring" }[heldBack]}.`,
  ].filter(Boolean).join(" ");
  $("alert-state").classList.toggle("bad", Boolean(failed || missingAt));
  $("alert-create").hidden = state !== "off";
  $("alert-test").hidden = $("alert-replace").hidden = $("alert-remove").hidden = state === "off";
}
async function loadAlerts() {
  try { showAlerts(await get(api("alerts"))); } catch (e) { $("alert-state").textContent = `Could not load the phone alerts (${e.message}).`; }
}
async function changeAlerts(route, action, question) {
  if (question && !confirm(question)) return;
  const buttons = $("alert-box").querySelectorAll("button");
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const now = await call(api(route), { key: password, body: { action } });
    showAlerts(now);
    if (action === "test" && !now.failed) $("alert-state").textContent += " Test alert sent. Ask the owner if it rang.";
    loadSetup(false);
  } catch (e) {
    if (e.status === 409) await loadAlerts(); // changed in another tab meanwhile
    $("alert-state").textContent = `That didn't work: ${e.message}`;
  }
  buttons.forEach((b) => { b.disabled = false; });
}
$("alert-create").addEventListener("click", () => changeAlerts("alert-channel", "create"));
$("alert-test").addEventListener("click", () => changeAlerts("alerts", "test"));
$("alert-replace").addEventListener("click", () => changeAlerts("alert-channel", "replace", "Make a new channel? The old one gets no more alerts, and the owner has to do the steps again."));
$("alert-remove").addEventListener("click", () => changeAlerts("alert-channel", "remove", "Turn phone alerts off? Nothing will ring on the owner's phone."));

// ---- a copy of what is saved

const SLOW_MS = 10 * 60_000; // a large file on a slow phone
let isDownloading = false; // the lists wait, so that the file gets the whole connection
// target: the delete window it was asked for in, if any. What it says goes there only while that is still open.
async function download(business, target = null) {
  const buttons = document.querySelectorAll("#backup-box button, #ended button, #erase-backup, #erase-go");
  const say = (text) => { $(target && erasing === target ? "erase-note" : "backup-state").textContent = text; };
  buttons.forEach((b) => { b.disabled = true; });
  isDownloading = true;
  say("Making the file…");
  try {
    const copy = await call("/api/admin/backup", { key: password, body: { business: business || undefined }, wait: SLOW_MS });
    const name = `oakwhistle-backup-${business ? `${business}-` : ""}${new Date().toLocaleDateString("en-CA")}.json`;
    const link = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(copy)], { type: "application/json" })), download: name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    // Only now it counts as a backup: all of it is here.
    const isNoted = business || await call("/api/admin/backup-arrived", { key: password, body: { madeAt: copy.backup.madeAt } }).then(() => true, () => false);
    if (!business) { loadSetup(false); await loadData(); }
    say(`Sent to your phone as "${name}". Check that it is in Downloads.${isNoted ? "" : " Oakwhistle couldn't note the date, so it will still ask you for a backup."}`);
  } catch (e) {
    if (!business) await loadData();
    say(`That didn't work, so there is no new file: ${[0, 502].includes(e.status) ? "the connection was too slow or broke off. Try again on Wi-Fi." : e.message}`);
  }
  isDownloading = false;
  buttons.forEach((b) => { b.disabled = false; });
}
$("backup-all").addEventListener("click", () => download(null));
$("backup-one").addEventListener("click", () => download(slug));

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
async function loadData() {
  try {
    const { lastBackup, ended } = await get("/api/admin/data");
    $("backup-last").textContent = lastBackup ? `Last backup of everything: ${new Date(lastBackup).toLocaleString()}.` : "There is no backup of everything yet.";
    $("ended").hidden = !ended.length;
    $("ended-list").replaceChildren(...ended.map(({ id, requests, visits }) => el("div", {},
      el("p", {}, el("strong", {}, id), `: ${count(requests, "request")}, ${count(visits, "visit")}`),
      el("p", { class: "actions" },
        el("button", { type: "button", class: "btn secondary", onclick: () => download(id) }, "Download its data"),
        el("button", { type: "button", class: "btn secondary", onclick: () => askErase(ofBusiness(id, id)) }, "Delete all its data")))));
  } catch (e) { $("backup-last").textContent = `Could not look for the last backup (${e.message}).`; }
}

// ---- deleting for good: first what will go, then the name typed, then it is gone

let erasing = null; // {title, path, what, backup, check}
const ofBusiness = (id, name) => ({ title: `Delete all data of ${name}`, path: "/api/admin/delete-business", what: { business: id }, backup: id });
const ofCustomer = ({ id, name }) => ({ title: `Delete ${name || "this customer"}`, path: api("delete-customer"), what: { leadId: id }, backup: null });

function whatGoes({ requests, visits, coming, blocked, hasPhone, hasLink, hasAlerts }) {
  const isCustomer = hasPhone !== undefined;
  const others = [hasLink && "its owner link", hasAlerts && "its alert channel"].filter(Boolean);
  const some = (list) => el("ul", {}, list.slice(0, 10).map((line) => el("li", {}, line)), list.length > 10 && el("li", {}, `and ${list.length - 10} more`));
  const names = new Map(); // every one of them: anybody can type somebody else's number
  for (const r of requests) names.set(r.name || "No name", (names.get(r.name || "No name") || 0) + 1);
  return [
    el("p", {}, `This goes: ${count(requests.length, "request")} with the whole conversation, and ${count(visits, "visit")}.${isCustomer ? "" : ` Also its days off${others.map((o) => `, ${o}`).join("")}.`}`),
    isCustomer && names.size > 1 && el("p", {}, el("strong", {}, "More than one name uses this number. All of them go: "), `${[...names].map(([name, n]) => `${name} (${n})`).join(", ")}.`),
    requests.length > 0 && some(requests.map((r) => [r.name || "No name", r.service, new Date(r.createdAt).toLocaleDateString()].filter(Boolean).join(", "))),
    isCustomer && el("p", {}, hasPhone ? "These are all the requests with this phone number." : "This request has no full phone number, so only this one goes. Look for others of the same person yourself."),
    coming.length > 0 && [el("p", {}, el("strong", {}, "Still coming up:")), some(coming.map((v) => `${v.when}, ${v.name || "No name"}`)), el("p", {}, "Nobody tells the customer that the visit is gone. Its time can be booked again.")],
    blocked > 0 && el("p", {}, `${isCustomer ? "This phone" : count(blocked, "phone")} asked for no more texts. Only the number is kept, so that it stays blocked.`),
  ].flat().filter(Boolean);
}
async function askErase(target) {
  erasing = target;
  $("erase-title").textContent = target.title;
  $("erase-what").replaceChildren(el("p", { class: "muted" }, "Loading…"));
  $("erase-form").hidden = true;
  $("erase-name").value = $("erase-note").textContent = "";
  $("erase-close").textContent = "Keep it";
  if (!$("erase").open) $("erase").showModal();
  try {
    const seen = await call(target.path, { key: password, body: { ...target.what, action: "show" } });
    if (erasing !== target) return;
    target.check = seen.check;
    $("erase-what").replaceChildren(...whatGoes(seen));
    $("erase-type").textContent = seen.type;
    $("erase-form").hidden = false;
  } catch (e) {
    if (erasing !== target) return;
    $("erase-what").replaceChildren();
    $("erase-note").textContent = `That didn't work: ${e.message}`;
  }
}
$("erase-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const target = erasing;
  const { path, what, check } = target;
  const buttons = $("erase").querySelectorAll("button");
  buttons.forEach((b) => { b.disabled = true; }); // also "Keep it": it is on its way
  $("erase-note").textContent = "Deleting…";
  try {
    await call(path, { key: password, body: { ...what, action: "delete", name: $("erase-name").value, check } });
    if (erasing !== target) return; // a phone can close it all the same, and another one may be open now
    $("erase-form").hidden = true;
    $("erase-what").replaceChildren();
    $("erase-note").textContent = "Deleted.";
    $("erase-close").textContent = "Close";
  } catch (err) {
    if (erasing === target && err.status === 409) await askErase(target); // shows what there is now
    if (erasing === target) $("erase-note").textContent = err.status === 0 ? "No answer came back. Close this and look whether it is gone." : err.status === 500 ? "It could not be saved, so nothing was deleted. The disk may be full." : err.message;
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
    for (const refresh of [load, loadData, loadLink, loadAlerts]) refresh(); // also when no answer came back
    loadSetup(false);
  }
});
$("erase").addEventListener("cancel", (e) => { if ($("erase-close").disabled) e.preventDefault(); });
$("erase-close").addEventListener("click", () => $("erase").close());
$("erase").addEventListener("close", () => { erasing = null; });
$("erase-backup").addEventListener("click", () => download(erasing.backup, erasing));
$("erase-business").addEventListener("click", () => askErase(ofBusiness(slug, businessName)));

// ---- numbers, bookings, leads

const cell = (label, ...children) => el("td", { "data-label": label }, ...children);
const emptyRow = (columns, ...children) => el("tr", {}, el("td", { colspan: columns, class: "muted" }, ...children));

async function load() {
  try {
    const [stats, about, leads, bookings] = await Promise.all([get(api("stats")), get(api("about")), get(api(`leads?limit=${limit}`)), get(api("bookings"))]);
    $("load-note").hidden = true;
    showCustomerPage(about.demo);
    $("erase-live").hidden = about.demo;
    $("erase-demo").hidden = !about.demo;
    $("s-leads").textContent = stats.leads;
    $("s-booked").textContent = stats.booked;
    $("s-needs").textContent = stats.needsHuman;
    $("s-rate").textContent = `${Math.round(stats.bookingRate * 100)}%`;
    $("s-speed").textContent = stats.avgFirstResponseMs == null ? "–" : `${(stats.avgFirstResponseMs / 1000).toFixed(1)}s`;
    const now = JSON.stringify([about, leads, bookings]);
    if (now === drawn) return;
    drawn = now;
    const small = (text) => el("span", { class: "muted" }, text);
    $("bookings").replaceChildren(...bookings.map((b) => el("tr", {},
      cell("When", b.slot), cell("Service", b.service),
      cell("Customer", b.customer.name, el("br"), small(b.customer.phone || "")),
      cell("Notes", b.notes))));
    if (!bookings.length) $("bookings").append(emptyRow(4, "No bookings yet."));
    $("leads").replaceChildren(...leads.map((l) => el("tr", {},
      cell("Received", new Date(l.createdAt).toLocaleString()), cell("Name", l.name), cell("Phone", l.phone), cell("Service", l.service),
      cell("Status", l.statusWords.flatMap((w) => [pill(w), " "]), l.continuedByText && [el("br"), small("Continues by text")], l.waitingFor.flatMap((w) => [el("br"), small(w)])),
      cell("Last message", l.transcript.at(-1)?.text),
      el("td", {}, el("button", { type: "button", class: "btn secondary", onclick: () => askErase(ofCustomer(l)) }, "Delete this customer")))));
    const more = about.all.requests - leads.length;
    if (more > 0) $("leads").append(emptyRow(7, `${more} more requests. `, el("button", { type: "button", onclick: () => { limit += 100; load(); } }, "Load more")));
    if (!leads.length) $("leads").append(emptyRow(7, "No leads yet.", about.demo && [" Try the ", el("a", { href: $("demo-link").href }, "demo"), "."]));
  } catch (e) {
    if (e.status === 401) { password = ""; store.remove(PASSWORD); return askPassword("The password has changed. Type the new one."); }
    $("load-note").textContent = `Could not load the newest numbers (${e.message}). Trying again.`;
    $("load-note").hidden = false;
  }
}
start();
