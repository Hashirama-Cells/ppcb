// The pages beside the fireflies: what has been found and what is still dark, the things that can be set before a run,
// and the runs that have been. Also the few lines under a firefly that say how it fights.
const Pages = (() => {
  const $ = (id) => document.getElementById(id);
  let host = null, page = "", looked = "lime";
  const el = (tag, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const button = (cls, text, fn, pressed) => { const b = el("button", cls, text); if (pressed !== undefined) b.setAttribute("aria-pressed", pressed); b.addEventListener("click", () => { Sound.wake(); Sound.button(); fn(); }); return b; };
  const icon = (id, size, n = 1) => { const p = el("canvas"); p.width = p.height = size * 2; p.style.width = p.style.height = `${size}px`; p.setAttribute("aria-hidden", "true"); const g = p.getContext("2d"); g.scale(2, 2); Bugs.card(g, id, size / 2, size / 2, size * 0.42, n); return p; };
  const flyOf = (id) => host.flies.find((f) => f.id === id) || host.flies[0];
  const set = (change) => { change(host.book); host.keep(); draw(); };

  // ---- under a firefly on its own page: its habit and its two own moves
  function kit(f) {
    looked = f.id;
    const K = Duel.KINDS[f.id], own = Duel.movesFor(f.id, host.book).slice(3), habit = el("p", "habit", K.passive);
    $("kit-lines").replaceChildren(habit, ...own.map((id) => { const p = el("p"); p.append(el("b", "", `${Duel.MOVES[id].name}. `), Duel.MOVES[id].line); return p; }));
    if (!host.book.open[`swap_${f.id}`]) return;
    // which of the two gives way to the third one: neither, the first, the second, and round again
    habit.append(button("swap", "Change", () => {
      const out = [undefined, ...K.own], next = out[(out.indexOf(host.book.swap[f.id]) + 1) % out.length];
      if (next) host.book.swap[f.id] = next; else delete host.book.swap[f.id];
      host.keep(); kit(flyOf(looked));
    }));
  }

  // ---- found and not yet found
  function starting(box) {
    const b = host.book, list = el("div", "picks");
    for (const [id, C] of Object.entries(Duel.CARDS)) if (!C.open) {
      const q = button("card-pick", "", () => set((k) => { k.start = k.start === id ? "" : id; }), b.start === id); q.append(icon(id, 34)); q.setAttribute("aria-label", `${C.name}. ${C.line}`); list.append(q);
    }
    box.append(list, el("p", "chosen", b.start ? `${Duel.CARDS[b.start].name}: ${Duel.CARDS[b.start].line}` : "Tap a card to pack it."));
  }
  function night(box, id) {
    const on = host.book.night === id;
    box.append(button("switch", on ? "On. Tap to stop" : "Switch on", () => set((k) => { k.night = on ? "" : id; }), on), el("p", "chosen", Duel.NIGHTS[id].line));
  }
  function dares(box) {
    for (const [id, D] of Object.entries(Duel.DARES)) {
      const n = host.book.dares[id] || 0, line = el("div", "dare"), words = el("span");
      words.append(el("b", "", D.name), el("small", "", D.line));
      const step = (by) => set((k) => { const v = Math.max(0, Math.min(1000, n + by)); if (v) k.dares[id] = v; else delete k.dares[id]; });
      const less = button("step", "-", () => step(-1)), more = button("step", "+", () => step(1));
      less.setAttribute("aria-label", `Less ${D.name}`); more.setAttribute("aria-label", `More ${D.name}`); less.disabled = !n;
      line.append(words, less, el("i", "", String(n)), more); box.append(line);
    }
  }
  function entry(lit, name, text) { const li = el("div", lit ? "item" : "item dark"), box = el("div"); box.append(el("b", "", name), el("p", "", text)); li.append(box); return [li, box]; }
  function found(list) {
    const b = host.book, ids = Object.keys(Duel.UNLOCKS), have = ids.filter((id) => b.open[id]).length;
    $("book-count").textContent = `${have} of ${ids.length}`;
    if (host.waiting()) list.append(el("p", "hint", "What you set here is for your next run."));
    // what has been found first, so that what can be set is near the top
    for (const id of [...ids].sort((x, y) => !!b.open[y] - !!b.open[x])) {
      const U = Duel.UNLOCKS[id], lit = !!b.open[id], [li, box] = entry(lit, lit ? U.name : "?", lit ? U.gives : U.hint), p = el("canvas");
      Between.lantern(p, U, lit, 44); li.prepend(p); list.append(li);
      if (!lit) continue;
      if (id === "start") starting(box); else if (Duel.NIGHTS[id]) night(box, id); else if (id === "dares") dares(box); else if (U.fly) box.append(el("p", "chosen", `Change it on ${Duel.KINDS[U.fly].name}'s page.`));
    }
    const tech = Object.entries(Duel.TECHNIQUES), done = tech.filter(([id]) => b.seen[id]).length;
    list.append(el("h3", "", `Tricks: ${done} of ${tech.length}`));
    for (const [id, T] of tech) list.append(entry(!!b.seen[id], b.seen[id] ? T.name : "?", b.seen[id] ? T.line : "Not done yet.")[0]);
    list.append(el("h3", "", "Bug book"));
    for (const [id, K] of Object.entries(Duel.KINDS)) {
      const plain = id === "lime" || id === "moth", lit = plain || !!b.tells[id]; // those two never lie
      list.append(entry(lit, K.name, lit ? K.tell : "Tell unknown. Beat it when it lies.")[0]);
    }
  }

  // ---- the runs that have been
  function run(e, label, waiting, portraits) {
    const li = el("div", "run"), p = el("canvas", "face"), words = el("div"), f = flyOf(e.fly);
    p.setAttribute("aria-hidden", "true"); portraits.push([p, f]);
    if (label) words.append(el("small", "tag", label));
    words.append(el("b", "", e.door ? `Won ${e.wins} fight${e.wins === 1 ? "" : "s"}` : `Lantern ${e.at + e.wins}`));
    words.append(el("p", "", [`${f.name}`, `${e.points} points`, e.when ? new Date(e.when).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""].filter(Boolean).join(", ")));
    words.append(el("p", "", e.by ? `Ended by ${Duel.KINDS[e.by].name}` : e.key === waiting ? "Still going" : "Given up"));
    if (Object.keys(e.cards).length) { const held = el("div", "held"); Between.row(held, e.cards, 24); words.append(held); }
    if (e.news.length) words.append(el("p", "new", `New: ${e.news.map((id) => Duel.UNLOCKS[id].name).join(", ")}`));
    const again = button("again", "Again", () => host.again(e)); again.disabled = !!waiting; again.setAttribute("aria-label", "Fly this run again");
    li.append(p, words, again); return li;
  }
  function past(list, portraits) {
    const b = host.book, waiting = host.waiting();
    $("book-count").textContent = "";
    if (!b.runs.length) return list.append(el("p", "hint", "No runs yet. Get to lantern 20 and somebody will be in the way."));
    if (waiting) list.append(el("p", "hint", "Finish the run you are in before you play one again."));
    if (b.best) list.append(run(b.best, "Best run", waiting, portraits));
    list.append(el("h3", "", "Last runs"));
    for (const e of b.runs) list.append(run(e, "", waiting, portraits));
  }

  function draw() {
    const list = $("book-list"), top = list.scrollTop, portraits = [];
    Paper.write($("book-title"), page === "found" ? "Found" : "Runs"); list.replaceChildren();
    if (page === "found") found(list); else past(list, portraits);
    $("book-other").querySelector("span").textContent = page === "found" ? "Runs" : "Found";
    for (const [p, f] of portraits) Paper.window(p, f, { own: true });
    list.scrollTop = top;
  }
  function show(what) {
    if (what === "flies") { page = ""; $("book").hidden = true; return; }
    page = what; $("book").hidden = false; draw(); $("book-list").scrollTop = 0;
  }
  function link(h) {
    host = h;
    const on = (id, fn) => $(id).addEventListener("click", () => { Sound.wake(); Sound.button(); fn(); });
    on("open-found", () => show("found")); on("open-runs", () => show("runs"));
    on("book-other", () => show(page === "found" ? "runs" : "found"));
    on("book-back", () => { show("flies"); host.awake(); });
  }
  return { link, show, kit, get open() { return !!page; } };
})();
