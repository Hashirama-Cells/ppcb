// Everything about ads is in this file; the rest of the game only calls Ads. What is here draws a stand-in
// marked "Test ad" that earns nothing. An app or a game website replaces show() with its own ad code.
//   Ads.init({ open, close })   silence and restore the game around an ad
//   Ads.runEnded()              a run was finished
//   Ads.pause()                 between two runs: shows a break ad if one is due; resolves when it is over
//   Ads.reward(what)            an ad the player asked for; resolves true if it was watched to the end
// There is never an ad during a draft or a fight unless the player asks for one.
const Ads = (() => {
  "use strict";
  const EVERY = 3;       // a break ad after every 3rd finished run
  const APART = 120000;  // and never within two minutes of the last ad, or of the start
  const FREE = 2;        // none around the first two runs ever
  let ended = 0, last = Date.now(), showing = false, hooks = { open() {}, close() {} };

  function show(rewarded, what) {
    return new Promise((done) => {
      if (showing) { done(false); return; }
      showing = true;
      hooks.open();
      const box = document.createElement("div");
      box.id = "ad";
      box.innerHTML = '<span class="ad-tag">Test ad</span><span class="ad-clock"></span><div class="ad-art">An ad goes here</div><p></p><button class="ad-go" hidden></button><button class="ad-leave" hidden>No thanks</button>';
      const q = (s) => box.querySelector(s), go = q(".ad-go"), leave = q(".ad-leave"), clock = q(".ad-clock");
      q("p").textContent = rewarded ? `Watch to the end to ${what}.` : "A short ad plays here between runs.";
      go.textContent = rewarded ? "Continue" : "Close";
      document.body.appendChild(box);
      const need = rewarded ? 5 : 3;
      let t = 0;
      const end = (seen) => { clearInterval(timer); box.remove(); showing = false; last = Date.now(); hooks.close(); done(seen); };
      const tell = () => {
        clock.textContent = t < need ? need - t : "";
        leave.hidden = !(rewarded && t >= 3 && t < need);
        go.hidden = t < need;
      };
      go.onclick = () => end(true);
      leave.onclick = () => end(false);
      const timer = setInterval(() => { t++; tell(); }, 1000);
      tell();
    });
  }

  return {
    init(h) { hooks = h; },
    runEnded() { ended++; },
    pause(runsEver) {
      if (runsEver <= FREE || ended < EVERY || Date.now() - last < APART) return Promise.resolve(false);
      ended = 0;
      return show(false);
    },
    reward(what) { return show(true, what); },
    get showing() { return showing; },
    // For tests only: pretend time has passed.
    test() { return { ended, age(ms) { last -= ms; } }; },
  };
})();
