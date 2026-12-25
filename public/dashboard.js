// The operator's dashboard: every business on this server.
import { $, call, el, pill, saved } from "/dom.js";

const PASSWORD = "leadbot-password";
const store = saved("sessionStorage"); // forgotten when the tab is closed
const params = new URLSearchParams(location.search);
let slug = params.get("b");
let password = store.get(PASSWORD) || "";
let timer = null;
let link = ""; // the new owner link, while it is on screen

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
  let list;
  try {
    const [health, businesses] = await Promise.all([call("/api/health"), get("/api/admin/businesses")]);
    list = businesses;
    slug = slug || health.defaultBusiness;
  } catch (e) {
    const wasWrong = e.status === 401 && password;
    if (e.status === 401) { password = ""; store.remove(PASSWORD); }
    return askPassword(wasWrong ? "That password isn't right." : e.status === 401 ? "" : `Could not load. ${e.message}`);
  }
  if (password) store.set(PASSWORD, password);
  $("login").hidden = true;
  $("content").hidden = false;
  $("picker").replaceChildren(...list.map((b) => el("option", { value: b.id }, b.name)));
  $("picker").value = slug;
  $("picker-row").hidden = list.length < 2;
  $("title").textContent = `${list.find((b) => b.id === slug)?.name || slug} dashboard`;
  $("demo-link").href = `/demo.html?b=${encodeURIComponent(slug)}`;
  loadSetup(false);
  loadLink();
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
  link = key ? `${location.origin}/owner.html?b=${encodeURIComponent(slug)}#k=${key}` : "";
  $("link").value = link;
  $("link-new").hidden = !link;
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
  try {
    showLink(await call(api("owner-link"), { key: password, body: { action } }));
  } catch (e) {
    if (e.status === 409) await loadLink(); // made in another tab meanwhile
    $("link-state").textContent = `That didn't work: ${e.message}`;
  }
  buttons.forEach((b) => { b.disabled = false; });
}
$("link-create").addEventListener("click", () => changeLink("create"));
$("link-replace").addEventListener("click", () => changeLink("replace", "Make a new link? The old one stops working at once, and the owner needs the new one."));
$("link-remove").addEventListener("click", () => changeLink("remove", "Remove the link? The owner can't open his page any more."));
$("link-copy").addEventListener("click", async () => {
  $("link").select();
  let copied;
  try { await navigator.clipboard.writeText(link); copied = true; } catch { copied = document.execCommand("copy"); }
  $("link-state").textContent = copied ? "Copied. Now send it to the owner." : "Couldn't copy by itself. Press and hold the link to copy it.";
});

// ---- numbers, bookings, leads

const cell = (label, ...children) => el("td", { "data-label": label }, ...children);
const emptyRow = (columns, ...children) => el("tr", {}, el("td", { colspan: columns, class: "muted" }, ...children));

async function load() {
  try {
    const [stats, leads, bookings] = await Promise.all([get(api("stats")), get(api("leads")), get(api("bookings"))]);
    $("load-note").hidden = true;
    $("s-leads").textContent = stats.leads;
    $("s-booked").textContent = stats.booked;
    $("s-needs").textContent = stats.needsHuman;
    $("s-rate").textContent = `${Math.round(stats.bookingRate * 100)}%`;
    $("s-speed").textContent = stats.avgFirstResponseMs == null ? "–" : `${(stats.avgFirstResponseMs / 1000).toFixed(1)}s`;
    const byId = new Map(leads.map((l) => [l.id, l]));
    const small = (text) => el("span", { class: "muted" }, text);
    $("bookings").replaceChildren(...bookings.map((b) => el("tr", {},
      cell("When", b.slot), cell("Service", b.service),
      cell("Customer", byId.get(b.leadId)?.name, el("br"), small(byId.get(b.leadId)?.phone || "")),
      cell("Notes", b.notes))));
    if (!bookings.length) $("bookings").append(emptyRow(4, "No bookings yet."));
    $("leads").replaceChildren(...leads.map((l) => el("tr", {},
      cell("Received", new Date(l.createdAt).toLocaleString()), cell("Name", l.name), cell("Phone", l.phone), cell("Service", l.service),
      cell("Status", l.statusWords.flatMap((w) => [pill(w), " "]), l.continuedByText && [el("br"), small("Continues by text")], l.waitingFor.flatMap((w) => [el("br"), small(w)])),
      cell("Last message", l.transcript.at(-1)?.text))));
    if (!leads.length) $("leads").append(emptyRow(6, "No leads yet. Try the ", el("a", { href: $("demo-link").href }, "demo"), "."));
  } catch (e) {
    if (e.status === 401) { password = ""; store.remove(PASSWORD); return askPassword("The password has changed. Type the new one."); }
    $("load-note").textContent = `Could not load the newest numbers (${e.message}). Trying again.`;
    $("load-note").hidden = false;
  }
}
start();
