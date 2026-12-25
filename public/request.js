// The page a live business gives to its customers: /r/<business>. The server has put the name and the number in already.
import { $, call, el } from "/dom.js";
import { startChat } from "/chat.js";

// What gets the focus, or is scrolled to, stops below the call button, however large the text is.
const bar = document.querySelector(".call-bar");
new ResizeObserver(() => { document.documentElement.style.scrollPaddingTop = `${bar.offsetHeight + 8}px`; }).observe(bar);

const id = location.pathname.split("/")[2].toLowerCase();

async function start() {
  let business;
  try {
    business = await call(`/api/b/${id}/business`);
  } catch {
    $("load-note").replaceChildren("The form couldn't load. Please call, or ", el("button", { class: "btn secondary", type: "button", onclick: () => location.reload() }, "Try again"));
    $("load-note").hidden = false;
    $("loading").textContent = "The form couldn't load. Please call, or try again above.";
    return; // Send stays switched off
  }
  if (business.demo) return location.replace(`/demo.html?b=${id}`);
  $("service").append(...business.services.map((s) => el("option", {}, s.name)));
  document.querySelectorAll(".biz-name").forEach((node) => { node.textContent = business.name.replace(/\.$/, ""); });
  $("consent").hidden = $("consent").querySelector("input").disabled = !business.texting; // a field that is switched off isn't sent
  $("web-only").hidden = business.texting;
  startChat(business);
  $("loading").hidden = true; // only now, so that it also stays when a script didn't arrive
}
start();
