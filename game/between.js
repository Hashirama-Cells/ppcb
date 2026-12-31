// Between two fights: the three cards dealt face down, what you may do with them, the card that says something new was found,
// and the small row of cards a run holds. The rules are duel.js; nothing is decided here.
const Between = (() => {
  const $ = (id) => document.getElementById(id);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let host = null, climb = null, open = false, aim = "", leaving = false, lock = 0, told = null, timers = [];
  const cards = () => [...$("pk-deck").children];
  const later = (ms, fn) => timers.push(setTimeout(fn, calm ? Math.min(ms, 40) : ms));

  // Cards held, as little pictures with a count. Used once-a-fight cards are handled on the fight's own screen.
  function row(el, held, size = 30) {
    el.replaceChildren(...Object.entries(held || {}).map(([id, n]) => {
      const p = document.createElement("canvas"); p.width = p.height = size * 2; p.style.width = p.style.height = `${size}px`; p.title = Duel.CARDS[id].name;
      const g = p.getContext("2d"); g.scale(2, 2); Bugs.card(g, id, size / 2, size / 2, size * 0.42, n); return p;
    }));
    const names = Object.entries(held || {}).map(([id, n]) => `${Duel.CARDS[id].name}${n > 1 ? ` ${n}` : ""}`);
    el.setAttribute("aria-label", names.length ? `Your cards: ${names.join(", ")}` : "No cards yet");
  }

  // ---- something new: one card for each, one after the other, before anything else goes on
  function news(next, then = () => {}) {
    const d = next.d, shown = Number.isInteger(d.told) && d.told >= 0 ? d.told : 0;
    if (shown >= d.news.length) return then();
    const U = Duel.UNLOCKS[d.news[shown]];
    told = () => { d.told = shown + 1; host.changed(next); $("news").hidden = true; told = null; news(next, then); };
    Paper.write($("news-title"), "New!"); $("news-name").textContent = U.name; $("news-gives").textContent = U.gives;
    lantern($("news-pic"), U); $("news").hidden = false; lock = performance.now() + 600; Sound.pick(); host.buzz(25);
  }
  // A paper lantern for a thing that has been found, with its card in it if it is one.
  function lantern(p, U, lit = true, size = 96) {
    p.width = p.height = size * 2; p.style.width = p.style.height = `${size}px`;
    const g = p.getContext("2d"); g.scale(size / 48, size / 48);
    if (Art.lanterns.lit) g.drawImage(Art.lanterns[lit ? "lit" : "dim"], -12, -14, 72, 84); // the picture has room for its glow round it
    if (U.card && lit) Bugs.card(g, U.card, 24, 23, 9);
  }

  // ---- the three cards
  function pick(next) {
    climb = next; leaving = false; aim = "";
    news(climb, () => { if (climb === next && next.d.stage === "pick") deal(); });
  }
  function deal() {
    open = true; $("pick").hidden = false; $("pick").classList.remove("gone");
    Paper.write($("pk-title"), "Take one card"); tell(); faces(true); turnUp(cards());
    lock = performance.now() + 650;
  }
  function tell() {
    const d = climb.d, T = Duel.T;
    $("pk-hp").querySelector("b").textContent = `Your light: ${d.hp} of ${T.hp}`;
    $("pk-hp").querySelector("i").style.transform = `scaleX(${d.hp / T.hp})`;
    $("pk-hp").classList.toggle("low", d.hp <= T.hp * 0.35);
    row($("pk-build"), d.cards);
    const can = { again: climb.canReroll(), ban: climb.canBanish(), hold: climb.canHold() };
    for (const [id, has, ok] of [["again", "reroll", can.again], ["ban", "banish", can.ban], ["hold", "hold", can.hold]]) {
      const b = $(`pk-${id}`); b.hidden = !climb.has(has); b.disabled = !ok && aim !== id; b.setAttribute("aria-pressed", aim === id);
    }
    $("pk-say").textContent = aim === "ban" ? "Tap a card to throw it out." : aim === "hold" ? "Tap a card to keep it for later." : "";
    $("pick").classList.toggle("aim", !!aim);
  }
  function faces(all) {
    const d = climb.d;
    cards().forEach((b, i) => {
      const id = d.offer?.[i]; b.hidden = !id; if (!id) return;
      const C = Duel.CARDS[id], n = d.cards[id] || 0, p = b.querySelector("canvas"), g = p.getContext("2d");
      g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 48, 48); Bugs.card(g, id, 24, 24, 20, n + 1);
      b.querySelector("b").textContent = C.name; b.querySelector("small").textContent = C.line;
      const pair = Object.values(Duel.PAIRS).find((q) => q.needs.includes(id) && q.needs.some((o) => o !== id && d.cards[o]) && !d.cards[id]);
      b.querySelector("em").textContent = d.held === id ? "In your pocket" : pair ? `Makes ${pair.name}!` : n ? `You have ${n}` : "";
      b.classList.toggle("held", d.held === id); b.classList.toggle("pair", !!pair);
      if (all) b.classList.remove("taken");
    });
  }
  // They come face down and turn over one by one. A finger must come down on a card that already lies open.
  function turnUp(list) {
    list.forEach((b) => { b.classList.add("down"); });
    list.forEach((b, k) => later(260 + k * 110, () => { b.classList.remove("down"); b.classList.add("turned"); if (!b.hidden) Sound.tick(1 + k); }));
  }
  function choose(i) {
    const b = cards()[i];
    if (aim === "ban") {
      if (!climb.banish(i)) return;
      aim = ""; host.changed(climb); climb.events.length = 0; Sound.broke(); faces(false); turnUp([b]); tell(); lock = performance.now() + 450; return;
    }
    if (aim === "hold") {
      if (!climb.hold(i)) return;
      aim = ""; host.changed(climb); climb.events.length = 0; Sound.buy(); faces(false); tell(); lock = performance.now() + 300; return;
    }
    const took = climb, id = took.d.offer[i];
    if (!took.pick(i)) return;
    leaving = true; const events = took.events.splice(0); host.changed(took); Sound.take(false); host.buzz(20);
    b.classList.add("taken"); $("pick").classList.add("gone"); row($("pk-build"), took.d.cards);
    $("pk-say").textContent = `${Duel.CARDS[id].name} is yours.`;
    later(420, () => { if (climb !== took) return; hide(); news(took, () => host.next(events)); });
  }
  function hide() { open = false; $("pick").hidden = true; }
  function close() { timers.forEach(clearTimeout); timers = []; hide(); $("news").hidden = true; told = null; climb = null; leaving = false; aim = ""; }

  function link(h) {
    host = h;
    cards().forEach((b, i) => {
      let down = false;
      b.addEventListener("pointerdown", (e) => { down = e.timeStamp >= lock && !b.classList.contains("down") && !leaving; });
      b.addEventListener("click", (e) => {
        const fair = down || e.detail === 0; down = false;
        if (!open || leaving || !fair || e.timeStamp < lock || b.classList.contains("down")) { lock = Math.max(lock, performance.now() + 200); return; }
        Sound.wake(); choose(i);
      });
    });
    const act = (id, fn) => $(id).addEventListener("click", (e) => { if (!open || leaving || e.timeStamp < lock) return; Sound.wake(); fn(); });
    act("pk-again", () => {
      if (!climb.reroll()) return Sound.no();
      aim = ""; host.changed(climb); climb.events.length = 0; Sound.button(); faces(true); turnUp(cards()); tell(); lock = performance.now() + 550;
    });
    for (const [id, what] of [["pk-ban", "ban"], ["pk-hold", "hold"]]) act(id, () => { aim = aim === what ? "" : what; Sound.button(); tell(); });
    $("news-ok").addEventListener("click", (e) => { if (e.timeStamp < lock || !told) return; Sound.wake(); Sound.button(); told(); });
  }
  return { link, pick, news, row, lantern, close };
})();
