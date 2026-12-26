// The form and the conversation with the assistant, on the page for customers (request.js) and on the demo (demo.js).
import { $, call, el, saved, tapGuard } from "/dom.js";

const DAY_MS = 24 * 60 * 60 * 1000; // how long a conversation stays on this phone
const RELOAD_MS = 5 * 60 * 1000; // a page opened this soon after Send goes on sending by itself
const WAIT_MS = 20_000; // for an answer, before we say that it didn't work
const KEEP_FAILED_MS = 300;
const CALL = { class: "btn", href: document.querySelector('a[href^="tel:"]')?.href };

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
const nothing = () => ({ at: 0, leadId: null, talk: [], choices: [], note: "", isStopped: false, sending: null });

export function startChat(business) {
  const isLive = !business.demo;
  const phone = saved("localStorage");
  const key = `leadbot-${isLive ? "request" : "demo"}-${business.id}`;
  const chat = $("chat");
  const name = business.name.replace(/\.$/, "");
  const guard = tapGuard();
  const onTap = (work) => () => { if (!guard.ignores("page", performance.now())) work(); };
  let state = nothing();
  let round = 0; // goes up with Start over, so that a late answer can't land in a new conversation
  let isBusy = false;

  // ---- what this phone remembers, for a reload or somebody who comes back within the day

  function load() {
    try {
      const old = JSON.parse(phone.get(key));
      if (Array.isArray(old?.talk) && Date.now() - old.at < DAY_MS) return { ...nothing(), ...old };
    } catch { /* as if there was nothing */ }
    phone.remove(key);
    return nothing();
  }
  function keep() {
    state.at = Date.now();
    phone.set(key, JSON.stringify(state));
  }

  // ---- what is on the screen

  function add({ role, text }) {
    const bubble = el("div", { class: `bubble ${role}`, tabindex: "-1" }, text);
    chat.append(bubble);
    return bubble;
  }
  function tell(place, ...parts) {
    $(place).replaceChildren(...parts);
    $(place).hidden = !parts.length;
  }
  // Whatever changes the page ends here. The second tap of a double tap then does nothing for a moment: it could be on a
  // time, or on "Start over", that came under the finger just now.
  function draw() {
    const isTalking = Boolean(state.leadId);
    $("form-fields").disabled = isBusy || isTalking;
    $("form-send").disabled = isBusy;
    if (isLive) { // one thing at a time on a phone
      $("form").hidden = isTalking;
      $("chat-card").hidden = !isTalking;
    }
    $("restart").hidden = !isTalking && !state.sending?.failed;
    $("restart").disabled = isBusy; // or he'd never hear whether it went through
    if (isLive) tell("restart-ask");
    for (const id of ["text", "reply-send"]) $(id).disabled = !isTalking || isBusy || state.isStopped;
    for (const button of $("choices").children) button.disabled = isBusy;
    guard.drawn(new Map(), new Map([["page", 0]]), performance.now());
  }
  function drawChoices() {
    const button = (label, isMain, onclick) => el("button", { type: "button", class: `btn${isMain ? "" : " secondary"}`, onclick: onTap(onclick) }, label);
    const buttons = state.choices.map(({ label, choice }) => button(label, /\d/.test(choice), () => send("/messages", { choice }, label)));
    if (buttons.length) buttons.push(button("Something else", false, () => {
      $("text").placeholder = "A day, a time or a question";
      $("text").focus();
    }));
    $("choices").replaceChildren(...buttons);
  }

  // ---- sending

  // What is sent keeps its id until it is answered. A second try, also after a reload, is then no second request.
  async function send(path, body, shown) {
    if (isBusy) return;
    const isAgain = state.sending?.path === path && JSON.stringify(state.sending.body) === JSON.stringify(body);
    const id = isAgain ? state.sending.id : randomId();
    const mine = round;
    const started = performance.now();
    isBusy = true;
    state.sending = { id, path, body, shown };
    keep();
    const place = path === "/leads" ? "form-notice" : "notice";
    const own = add({ role: "lead", text: shown });
    draw();
    tell(place, "Sending…");
    if (path !== "/leads") reveal(own);
    let answer;
    try {
      answer = await call(`/api/b/${business.id}/leads${state.leadId ? `/${state.leadId}` : ""}${path === "/leads" ? "" : path}`, { body: { ...body, requestId: id, ...(isLive && path === "/leads" && { fromCustomerPage: true }) }, wait: WAIT_MS });
    } catch (err) {
      if (mine !== round) return;
      isBusy = false;
      own.remove();
      state.sending.failed = whyNot(err);
      // A reload breaks off the sending as well. Then this is never kept, and the new page goes on with it.
      setTimeout(() => { if (mine === round && !isBusy) keep(); }, KEEP_FAILED_MS);
      return showFailed();
    }
    if (mine !== round) return;
    isBusy = false;
    const { lead, reply, choices } = answer;
    const news = [reply && { role: "agent", text: choices?.text || reply }, !isLive && path === "/leads" && { role: "meta", text: `answered in ${((performance.now() - started) / 1000).toFixed(1)}s` }].filter(Boolean);
    state = { ...state, sending: null, leadId: lead.id, talk: [...state.talk, { role: "lead", text: shown }, ...news], choices: choices?.options || [], isStopped: lead.stopped, note: noteFor(lead, reply) };
    keep();
    tell(place);
    drawChoices();
    draw();
    if (state.note) tell("notice", state.note);
    const [answered = own] = news.map(add);
    reveal(answered);
    // Where a keyboard or a screen reader goes on. A phone's own keyboard would cover the buttons.
    const next = path === "/leads" ? answered : body.text && !state.choices.length && !state.isStopped ? $("text") : chat;
    next.focus({ preventScroll: true });
  }

  function reveal(bubble) {
    chat.scrollTop = chat.scrollHeight;
    if (isLive) return bubble.scrollIntoView({ block: "start" });
    $("chat-card").scrollIntoView({ block: "nearest" });
  }

  // After STOP, or when a person takes over, the assistant is silent. Say so, or it looks broken.
  function noteFor(lead, reply) {
    const next = isLive ? `You can call ${business.phone}.` : 'Press "Start over" to begin again.';
    if (lead.stopped) return `You asked for no more messages, so the assistant has stopped. ${next}`;
    return reply ? "" : `This conversation is waiting for a person now, so the assistant won't answer here. ${next}`;
  }

  function whyNot(err) {
    if (err.status === 429) return `We couldn't send this. ${err.message}`; // it says to call, and in an emergency what to do
    return `We couldn't send this. Please ${isLive ? `call ${business.phone}` : "try again in a minute"}.`;
  }
  // What they typed or tapped is back in its place.
  function showFailed() {
    const { path, body, shown, failed } = state.sending;
    const isForm = path === "/leads";
    if (body.text) $("text").value = body.text;
    draw();
    const again = el("button", { class: "btn secondary", type: "button" }, "Try again");
    again.addEventListener("click", () => (body.choice ? send(path, body, shown) : $(isForm ? "form-send" : "reply-send").click()));
    tell(isForm ? "form-notice" : "notice", el("p", {}, failed), el("p", { class: "actions" }, isLive && el("a", CALL, `Call ${business.phone}`), again));
    again.focus();
  }

  $("form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (isBusy) return;
    const body = Object.fromEntries(new FormData(e.target)); // read before the fields are switched off
    send("/leads", body, [body.service, body.message.trim()].filter(Boolean).join(": ") || "Request sent");
  });
  $("reply").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("text").value.trim();
    if (!text || isBusy) return;
    $("text").value = "";
    send("/messages", { text }, text);
  });

  // Another conversation, or none: one that this phone had saved, or a new start.
  function show(next) {
    round++;
    isBusy = false;
    state = next;
    chat.replaceChildren();
    state.talk.forEach(add);
    drawChoices();
    draw();
    tell("form-notice");
    // The business may have called a visit off since.
    const savedAt = new Date(state.at).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });
    const note = state.note || (isLive && state.leadId ? `This is your conversation as of ${savedAt}. To check on a visit, call ${business.phone}.` : "");
    tell("notice", ...(note ? [note] : []));
    chat.scrollTop = chat.scrollHeight;
  }
  function startOver() {
    phone.remove(key);
    $("form").reset();
    $("text").value = "";
    show(nothing());
  }
  function askFirst() {
    const button = (label, kind, onclick) => el("button", { type: "button", class: `btn${kind}`, onclick }, label);
    const keepIt = button("Keep it", "", () => { tell("restart-ask"); $("restart").focus(); });
    const clearIt = button("Yes, clear it", " secondary", onTap(() => { startOver(); $("name").focus(); }));
    draw(); // for the guard
    tell("restart-ask", el("p", {},
      state.leadId ? `Clear this conversation from this phone? Your request stays with ${name}.` : "Clear this form?",
      state.sending && ` What you sent last may have reached ${name} already. Please call ${business.phone} if you're not sure.`,
    ), el("p", { class: "actions" }, keepIt, clearIt));
    $("restart-ask").scrollIntoView({ block: "nearest" });
    keepIt.focus({ preventScroll: true });
  }
  $("restart").addEventListener("click", onTap(() => { if (isLive) return askFirst(); startOver(); $("name").focus(); }));
  // The same page in another tab: both show the newest conversation, and "Start over" there counts here too.
  window.addEventListener("storage", (e) => {
    if (isBusy || (e.key && e.key !== key)) return;
    const next = load();
    if (next.leadId && !next.sending) show(next);
    else if (!next.at && state.at) startOver();
  });
  // A page that was left open overnight.
  document.addEventListener("visibilitychange", () => { if (!document.hidden && state.at && Date.now() - state.at >= DAY_MS) startOver(); });

  // ---- the start

  show(load());
  if (state.sending) {
    const { path, body, shown } = state.sending;
    if (path === "/leads") for (const [name, value] of Object.entries(body)) {
      const field = $("form").elements[name];
      if (field?.type === "checkbox") field.checked = true;
      else if (field) field.value = value;
    }
    if (!state.sending.failed && Date.now() - state.at < RELOAD_MS) send(path, body, shown);
    else {
      state.sending.failed ||= whyNot({});
      showFailed();
    }
  }
}
