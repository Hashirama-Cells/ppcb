// The demo page: a business that hasn't signed up yet can try its assistant as a customer.
import { $, call, el } from "/dom.js";
import { startChat } from "/chat.js";

function show(id, text) { $(id).textContent = text; $(id).hidden = !text; }

async function start() {
  const wanted = new URLSearchParams(location.search).get("b");
  let b;
  try {
    const slug = wanted || (await call("/api/health")).defaultBusiness;
    b = await call(`/api/b/${encodeURIComponent(slug)}/business`);
  } catch {
    $("biz").textContent = "Oakwhistle demo";
    show("demo-banner", wanted ? `This demo isn't available${/^[a-z0-9-]{1,60}$/.test(wanted) ? `: there is no business called "${wanted}" here` : ""}. Check the link, or ask whoever sent it to you.` : "The demo couldn't load. Please try again in a minute.");
    $("intro").hidden = true;
    return; // the form stays switched off
  }
  if (!b.demo) return location.replace(`/r/${b.id}`); // its customers have a page of their own
  document.title = `${b.name} – Oakwhistle demo`;
  show("demo-banner", `Demo made to show ${b.name} how Oakwhistle would work for them. It isn't run by ${b.name}, and nothing here books a real appointment or sends a real text.`);
  $("biz").textContent = b.name;
  document.querySelectorAll(".biz-name").forEach((node) => { node.textContent = b.name.replace(/\.$/, ""); });
  $("service").append(...b.services.map((s) => el("option", {}, s.name)));
  startChat(b);
}
start();
