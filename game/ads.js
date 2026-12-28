// Everything about ads is in this file. "Preview" shows a stand-in that pays nothing.
// A game website gives its own ad code; only pause() and reward() change then, the game stays as it is.
// Rules kept by the game: never an ad during a run, never one that has to be tapped, rewards only for ads the player chose.
const Ads = (() => {
  const EVERY = 3, APART = 75000; // a break after every third run at most, and never twice within 75 seconds
  let runs = 0, last = Date.now();
  const show = (text, seconds, canLeave) => new Promise((done) => {
    const box = document.getElementById("ad"), left = document.getElementById("ad-left"), leave = document.getElementById("ad-leave");
    document.getElementById("ad-text").textContent = text;
    box.hidden = false; leave.hidden = !canLeave;
    let n = seconds;
    const end = (seen) => { clearInterval(timer); box.hidden = true; leave.onclick = null; last = Date.now(); done(seen); };
    const tell = () => { left.textContent = `${n}`; };
    const timer = setInterval(() => { n--; if (n <= 0) end(true); else tell(); }, 1000);
    leave.onclick = () => end(false);
    tell();
  });
  return {
    runEnded() { runs++; },
    async pause() { if (runs < EVERY || Date.now() - last < APART) return; runs = 0; await show("A short ad plays here between runs.", 3, false); },
    reward(what) { return show(`An ad plays here. Watch it to the end and you get ${what}.`, 4, true); },
  };
})();
