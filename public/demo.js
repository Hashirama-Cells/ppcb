const $ = (id) => document.getElementById(id);
const chat = $("chat");
let leadId = null;
let api = null; // /api/b/<business>
let round = 0; // goes up with Start over, so a late answer can't land in a new conversation

function bubble(role, text) {
  const d = document.createElement("div");
  d.className = "bubble " + role; d.textContent = text;
  chat.append(d); chat.scrollTop = chat.scrollHeight;
  return d;
}
// Problems are shown as notices, not as if the business had said them.
function show(id, text) { $(id).textContent = text; $(id).hidden = !text; }
const notice = (text) => show("notice", text);
function setReply(on) { document.querySelectorAll("#reply input, #reply button").forEach((el) => { el.disabled = !on; }); }
function setForm(on) { $("form-fields").disabled = !on; }

async function post(url, body) {
  let r;
  try {
    r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch { throw new Error("Couldn't reach the server. Check your connection and try again."); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status < 500 && data.error ? data.error : "Something went wrong on our side. Please try again in a minute.");
  return data;
}

$("restart").addEventListener("click", () => {
  round++;
  leadId = null;
  chat.replaceChildren(); notice(""); show("form-notice", ""); setReply(false);
  $("form").reset();
  $("text").value = "";
  setForm(true);
  $("restart").hidden = true;
  $("name").focus();
});

// After STOP, or when a person takes over, the assistant is silent. Say so, or it looks broken.
function afterTurn(lead, reply) {
  if (lead.stopped) {
    notice('You asked for no more messages, so the assistant has stopped. Press "Start over" to begin again.');
    setReply(false);
    return;
  }
  if (!reply) notice('This conversation is waiting for a person now, so the assistant won\'t answer here. Press "Start over" to begin again.');
  setReply(true);
}

(async () => {
  const wanted = new URLSearchParams(location.search).get("b");
  let b;
  try {
    const slug = wanted || (await (await fetch("/api/health")).json()).defaultBusiness;
    const base = `/api/b/${encodeURIComponent(slug)}`;
    const r = await fetch(`${base}/business`);
    if (!r.ok) throw new Error("not found");
    b = await r.json();
    api = base;
  } catch {
    $("biz").textContent = "LeadBot demo";
    show("demo-banner", wanted ? `This demo isn't available${/^[a-z0-9-]{1,60}$/.test(wanted) ? `: there is no business called "${wanted}" here` : ""}. Check the link, or ask whoever sent it to you.` : "The demo couldn't load. Please try again in a minute.");
    $("intro").hidden = true;
    return; // the form stays switched off
  }
  document.title = `${b.name} – LeadBot demo`;
  if (b.demo) show("demo-banner", `Demo made to show ${b.name} how LeadBot would work for them. It isn't run by ${b.name}, and nothing here books a real appointment or sends a real text.`);
  $("biz").textContent = b.name;
  document.querySelectorAll(".biz-name").forEach((el) => { el.textContent = b.name.replace(/\.$/, ""); });
  for (const s of b.services) { const o = document.createElement("option"); o.textContent = s.name; $("service").append(o); }
  setForm(true);
})();

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!api) return;
  const body = Object.fromEntries(new FormData(e.target)); // read before the fields are switched off
  body.smsConsent = body.smsConsent === "true";
  const mine = round;
  setForm(false); show("form-notice", "");
  const t0 = performance.now();
  try {
    const { lead, reply } = await post(`${api}/leads`, body);
    if (mine !== round) return;
    leadId = lead.id;
    bubble("lead", `(form sent: ${body.service})`);
    if (reply) bubble("agent", reply);
    bubble("meta", `answered in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
    $("restart").hidden = false;
    afterTurn(lead, reply);
    $("chat-card").scrollIntoView({ block: "nearest" });
    $("text").focus({ preventScroll: true });
  } catch (err) {
    if (mine !== round) return;
    setForm(true); show("form-notice", err.message); // beside the button they just pressed
  }
});

$("reply").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("text");
  const text = input.value.trim(); if (!text || !leadId) return;
  const mine = round;
  input.value = ""; notice(""); setReply(false);
  const sent = bubble("lead", text);
  try {
    const { lead, reply } = await post(`${api}/leads/${leadId}/messages`, { text });
    if (mine !== round) return;
    if (reply) bubble("agent", reply);
    afterTurn(lead, reply);
  } catch (err) {
    if (mine !== round) return;
    sent.classList.add("failed");
    sent.textContent = `${text}\nNot sent`;
    chat.scrollTop = chat.scrollHeight;
    input.value = text; // ready to try again
    notice(err.message); setReply(true);
  }
  input.focus({ preventScroll: true });
});
