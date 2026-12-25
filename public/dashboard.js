// The operator's dashboard: every business on this server.
import { $, call, el, pill, saved } from "/dom.js";

const PASSWORD = "leadbot-password";
const store = saved("sessionStorage"); // forgotten when the tab is closed
const params = new URLSearchParams(location.search);
let slug = params.get("b");
let password = store.get(PASSWORD) || "";
let timer = null;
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
  let list;
  try {
    const [health, businesses] = await Promise.all([call("/api/health"), get("/api/admin/businesses")]);
    list = businesses;
    slug = slug || health.defaultBusiness;
  } catch (e) {
    if (e.status === 401) { password = ""; store.remove(PASSWORD); }
    return askPassword(e.status === 401 ? "That password isn't right." : `Could not load. ${e.message}`);
  }
  store.set(PASSWORD, password);
  $("login").hidden = true;
  $("content").hidden = false;
  $("picker").replaceChildren(...list.map((b) => el("option", { value: b.id }, b.name)));
  $("picker").value = slug;
  $("picker-row").hidden = list.length < 2;
  $("title").textContent = `${list.find((b) => b.id === slug)?.name || slug} dashboard`;
  loadSetup(false);
  loadLink();
  loadAlerts();
  load();
  timer = setInterval(load, 5000);
}
$("picker").addEventListener("change", () => { params.set("b", $("picker").value); location.search = params.toString(); });

// ---- setup checklist

const ICON = { ok: "✓", warn: "!", error: "✗", off: "–" };
const checkRow = (c) => el("li", { class: `check ${c.status}` },
  el("span", { class: "icon", "aria-hidden": "true" }, ICON[c.status]),
  el("span", {}, el("strong", {}, c.label), el("br"), el("span", { class: "muted" }, c.detail)));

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

// ---- numbers, bookings, leads

const cell = (label, ...children) => el("td", { "data-label": label }, ...children);
const emptyRow = (columns, ...children) => el("tr", {}, el("td", { colspan: columns, class: "muted" }, ...children));

async function load() {
  try {
    const [stats, about, leads, bookings] = await Promise.all([get(api("stats")), get(api("about")), get(api(`leads?limit=${limit}`)), get(api("bookings"))]);
    $("load-note").hidden = true;
    showCustomerPage(about.demo);
    $("s-leads").textContent = stats.leads;
    $("s-booked").textContent = stats.booked;
    $("s-needs").textContent = stats.needsHuman;
    $("s-rate").textContent = `${Math.round(stats.bookingRate * 100)}%`;
    $("s-speed").textContent = stats.avgFirstResponseMs == null ? "–" : `${(stats.avgFirstResponseMs / 1000).toFixed(1)}s`;
    const small = (text) => el("span", { class: "muted" }, text);
    $("bookings").replaceChildren(...bookings.map((b) => el("tr", {},
      cell("When", b.slot), cell("Service", b.service),
      cell("Customer", b.customer.name, el("br"), small(b.customer.phone || "")),
      cell("Notes", b.notes))));
    if (!bookings.length) $("bookings").append(emptyRow(4, "No bookings yet."));
    $("leads").replaceChildren(...leads.map((l) => el("tr", {},
      cell("Received", new Date(l.createdAt).toLocaleString()), cell("Name", l.name), cell("Phone", l.phone), cell("Service", l.service),
      cell("Status", l.statusWords.flatMap((w) => [pill(w), " "]), l.continuedByText && [el("br"), small("Continues by text")], l.waitingFor.flatMap((w) => [el("br"), small(w)])),
      cell("Last message", l.transcript.at(-1)?.text))));
    const more = about.all.requests - leads.length;
    if (more > 0) $("leads").append(emptyRow(6, `${more} more requests. `, el("button", { type: "button", onclick: () => { limit += 100; load(); } }, "Load more")));
    if (!leads.length) $("leads").append(emptyRow(6, "No leads yet.", about.demo && [" Try the ", el("a", { href: $("demo-link").href }, "demo"), "."]));
  } catch (e) {
    if (e.status === 401) { password = ""; store.remove(PASSWORD); return askPassword("The password has changed. Type the new one."); }
    $("load-note").textContent = `Could not load the newest numbers (${e.message}). Trying again.`;
    $("load-note").hidden = false;
  }
}
start();
