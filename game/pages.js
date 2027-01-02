// The book: what has been found and what is still dark, the things that can be set before a run, and the runs that have been.
const Pages = (() => {
  const { UNLOCKS } = Book, { POWERS, COMBOS, HARD } = Wild, $ = (id) => document.getElementById(id);
  let host = null, tab = "found", looked = "", news = [];
  const el = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (cls, text, fn, pressed) => { const b = el("button", cls, text); b.type = "button"; if (pressed !== undefined) b.setAttribute("aria-pressed", pressed); b.addEventListener("click", () => { Sound.wake(); Sound.button(); fn(); }); return b; };
  const icon = (id, o) => { const i = el("i", "tile"); i.innerHTML = Glass.icon(id, o); return i; };
  const head = (list, text) => { const h = el("h3"); Paper.write(h, text); list.append(h); };
  const set = (change) => { change(host.book()); host.keep(); draw(); };
  const locked = (id) => UNLOCKS[id]?.kind === "card" && !host.book().got[id];

  // One line of the book: lit with what it gives, dark with how to find it.
  function entry(list, id) {
    const u = UNLOCKS[id], lit = !!host.book().got[id], row = el("div", lit ? "item" : "item dark"), box = el("div");
    row.append(el("i", "mark", lit ? "" : "?"), box); box.append(el("b", "", lit ? u.name : "Not found yet"), el("p", "", lit ? u.gives : u.hint));
    if (lit && news.includes(id)) box.firstChild.append(el("em", "", "New"));
    list.append(row); return box;
  }
  function cards(list) {
    const b = host.book(), grid = el("div", "grid"), ids = Object.keys(POWERS), have = ids.filter((id) => !locked(id));
    head(list, "Cards"); list.append(el("p", "hint", `${have.length} of ${ids.length} in your deck`));
    for (const id of ids) {
      const shut = locked(id), t = button(looked === id ? "on" : "", "", () => { looked = id; draw(); });
      t.append(shut ? el("i", "tile shut", "?") : icon(id, { shiny: false })); t.setAttribute("aria-label", shut ? `A card not found yet. ${UNLOCKS[id].hint}` : POWERS[id].name); grid.append(t);
    }
    list.append(grid);
    const p = POWERS[looked]; list.append(el("p", "says", !p ? "Tap a card to read it." : locked(looked) ? `Not found yet. ${UNLOCKS[looked].hint}` : `${p.name}. ${p.line}`));
  }
  function pairs(list) {
    const b = host.book(); head(list, "Pairs"); list.append(el("p", "hint", `${Object.keys(b.pairs).length} of ${Object.keys(COMBOS).length} found`));
    for (const [id, c] of Object.entries(COMBOS)) {
      const lit = !!b.pairs[id], row = el("div", lit ? "item" : "item dark"), box = el("div"), two = el("span", "two-up"), clue = c.needs.find((q) => !locked(q));
      if (lit) two.append(icon(c.needs[0]), icon(c.needs[1])); else two.append(clue ? icon(clue) : el("i", "tile shut", "?"), el("i", "tile shut", "?"));
      box.append(el("b", "", lit ? c.name : "?"), el("p", "", lit ? c.line : clue ? `${POWERS[clue].name} has a friend. Find out who.` : "Two cards you have not found.")); row.append(two, box); list.append(row);
    }
  }
  function starting(box) {
    const b = host.book(), ids = Object.keys(POWERS).filter((id) => b.cards[id] && !locked(id)), grid = el("div", "grid");
    if (!ids.length) return box.append(el("p", "chosen", "Take a card first."));
    for (const id of ids) { const t = button(b.start === id ? "on" : "", "", () => set((k) => { k.start = k.start === id ? "" : id; }), b.start === id); t.append(icon(id)); t.setAttribute("aria-label", POWERS[id].name); grid.append(t); }
    box.append(grid, el("p", "chosen", b.start ? `Your first pick will have ${POWERS[b.start].name}.` : "Tap one to pick it."));
  }
  function harder(box) {
    const b = host.book();
    for (const [id, h] of Object.entries(HARD)) {
      const n = b.hard[id] || 0, row = el("div", "dare"), words = el("span"); words.append(el("b", "", h.name), el("small", "", h.line));
      const step = (by) => set((k) => { const v = Math.max(0, n + by); if (v) k.hard[id] = v; else delete k.hard[id]; });
      const less = button("step", "-", () => step(-1)), more = button("step", "+", () => step(1)); less.disabled = !n; less.setAttribute("aria-label", `Less ${h.name}`); more.setAttribute("aria-label", `More ${h.name}`);
      row.append(words, less, el("i", "", String(n)), more); box.append(row);
    }
    if (b.hardBest) box.append(el("p", "chosen", `Hardest run past lantern 30: x${b.hardBest}`));
  }
  function found(list) {
    const b = host.book(), of = (kind) => Object.keys(UNLOCKS).filter((id) => UNLOCKS[id].kind === kind);
    if (host.waiting()) list.append(el("p", "hint", "What you change here is for your next run."));
    cards(list);
    for (const id of of("card")) if (!b.got[id]) entry(list, id); else if (news.includes(id)) { const row = el("div", "item"), box = el("div"); box.append(el("b", "", UNLOCKS[id].name), el("p", "", "New card in your deck.")); box.firstChild.append(el("em", "", "New")); row.append(icon(id), box); list.append(row); }
    head(list, "Luck");
    for (const id of of("luck").sort((x, y) => !!b.got[y] - !!b.got[x])) { const box = entry(list, id); if (b.got[id] && id === "start") starting(box); if (b.got[id] && id === "hard") harder(list); }
    head(list, "Twists"); for (const id of of("twist")) entry(list, id);
    head(list, "Lamps"); list.append(el("p", "hint", "Pick one in Fireflies.")); for (const id of of("lamp")) entry(list, id);
    pairs(list);
  }

  const ENDED = { side: "Flew off into the dark", lost: "Flew past every lantern", out: "The light went out", rock: "Flattened by a rock", moth: "A moth ate the light" };
  function row(list, e, portraits) {
    const li = el("div", "run"), face = el("canvas", "face"), words = el("div"), held = el("div", "held"), f = host.flies.find((q) => q.id === e.fly) || host.flies[0];
    face.setAttribute("aria-hidden", "true"); portraits.push([face, f]);
    words.append(el("b", "", `Lantern ${e.at}`), el("p", "", [f.name, `${e.score} points`, e.when ? new Date(e.when).toLocaleDateString("en-US", { month: "short", day: "numeric" }).replace(" ", "\u00a0") : ""].filter(Boolean).join(", ")), el("p", "", `${ENDED[e.by] || "Left it there"}${e.hard ? `. Hard x${e.hard}` : ""}`));
    for (const [id, n] of Object.entries(e.cards)) { const t = icon(id, { shiny: n > 1 }); t.title = POWERS[id].name; if (n > 2) t.append(el("s", "", String(n))); held.append(t); }
    if (held.children.length) words.append(held);
    li.append(face, words); list.append(li);
  }
  function past(list, portraits) {
    const b = host.book(); if (!b.runs.length) return list.append(el("p", "hint", "No runs yet. Go and fly."));
    if (b.best) { head(list, "Best"); row(list, b.best, portraits); }
    head(list, "Last runs"); for (const e of b.runs) row(list, e, portraits);
  }

  function draw() {
    const list = $("book-list"), top = list.scrollTop, portraits = [];
    for (const t of ["found", "runs"]) $(`tab-${t}`).setAttribute("aria-pressed", t === tab);
    list.replaceChildren(); if (tab === "found") found(list); else past(list, portraits);
    for (const [p, f] of portraits) Paper.window(p, f, { own: true });
    list.scrollTop = top;
  }
  function open() {
    const b = host.book(); news = b.fresh.splice(0); host.keep(); looked = ""; tab = "found"; $("book").hidden = false; draw(); $("book-list").scrollTop = 0;
  }
  function link(from) {
    host = from; Paper.write($("book-title"), "Your book");
    for (const t of ["found", "runs"]) $(`tab-${t}`).addEventListener("click", () => { Sound.wake(); Sound.button(); tab = t; draw(); $("book-list").scrollTop = 0; });
  }
  return { link, open, draw };
})();
