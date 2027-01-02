// Everything about ads is in this file; the rest of the game only calls Ads. What is here draws a
// stand-in marked "Test ad" that earns nothing. The Android app (or a game website) replaces
// show() with its own ad code and keeps the same four calls:
//   Ads.init({ open, close })   close() and open() silence and restore the game around an ad
//   Ads.levelEnded(number)      a level was finished or failed
//   Ads.pause()                 a natural break: shows a break ad if one is due; resolves when over
//   Ads.reward(what)            an ad the player asked for; resolves true if watched to the end
const Ads = (() => {
  "use strict";
  const EVERY = 4;          // a break ad after every 4th finished or failed level
  const APART = 60000;      // and never within a minute of the last one, or of the start
  const FREE_LEVELS = 6;    // none while playing the first six levels
  let ended = 0, latest = 0, last = Date.now(), showing = false, hooks = { open() {}, close() {} };

  function el(tag, css, text) {
    const e = document.createElement(tag);
    e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // The stand-in. Break ads can be closed after 3 s. Asked-for ads pay out after 5 s and can be
  // left, unpaid, after 3 s.
  function show(rewarded, what) {
    return new Promise((done) => {
      if (showing) { done(false); return; }
      showing = true;
      hooks.open();
      const box = el("div", "position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;box-sizing:border-box;background:#0b0d12;color:#e8eaf0;text-align:center;font-family:Fraunces,Georgia,serif;touch-action:none");
      box.id = "ad";
      const tag = el("div", "position:absolute;top:14px;left:14px;font-size:13px;letter-spacing:.14em;border:1px solid #6b7385;border-radius:6px;padding:4px 8px;color:#aab1c2", "TEST AD");
      const clock = el("div", "position:absolute;top:14px;right:14px;font-size:15px;color:#aab1c2");
      const art = el("div", "width:min(70vw,260px);height:min(34vh,180px);border-radius:18px;border:2px dashed #3a4153;display:flex;align-items:center;justify-content:center;font-size:18px;color:#6b7385", "Your ad here");
      const text = el("div", "font-size:17px;line-height:1.4;max-width:300px;color:#c9cedb", rewarded ? `Watch to the end to ${what}.` : "A short ad plays here between levels.");
      const row = el("div", "display:flex;flex-direction:column;gap:10px;min-height:112px;width:min(80vw,260px)");
      const button = (label, main) => el("button", `font:600 17px Fraunces,Georgia,serif;min-height:48px;border-radius:12px;cursor:pointer;border:1px solid ${main ? "#e8eaf0" : "#3a4153"};background:${main ? "#e8eaf0" : "transparent"};color:${main ? "#0b0d12" : "#aab1c2"}`, label);
      const go = button(rewarded ? "Continue" : "Close", true), leave = button("No thanks", false);
      go.id = "ad-go"; leave.id = "ad-leave";
      go.style.display = leave.style.display = "none";
      row.append(go, leave);
      box.append(tag, clock, art, text, row);
      document.body.appendChild(box);

      const need = rewarded ? 5 : 3;
      let t = 0, timer = 0;
      const end = (seen) => {
        clearInterval(timer);
        box.remove();
        showing = false;
        last = Date.now();
        hooks.close();
        done(seen);
      };
      const tell = () => {
        clock.textContent = t < need ? `${need - t}` : "";
        if (t >= 3 && rewarded && t < need) leave.style.display = "block";
        if (t >= need) { go.style.display = "block"; leave.style.display = "none"; }
      };
      go.onclick = () => end(true);
      leave.onclick = () => end(false);
      timer = setInterval(() => { t++; tell(); if (t >= need) clearInterval(timer); }, 1000);
      tell();
    });
  }

  return {
    init(h) { hooks = h; },
    levelEnded(number) { latest = number; ended++; },
    pause() {
      if (ended < EVERY || latest <= FREE_LEVELS || Date.now() - last < APART) return Promise.resolve(false);
      ended = 0;
      return show(false);
    },
    reward(what) { return show(true, what); },
    get showing() { return showing; },
    // For testing only: pretend the minute has passed.
    test() { return { ended, latest, since: Date.now() - last, age(ms) { last -= ms; } }; },
  };
})();
