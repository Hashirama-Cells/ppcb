// Everything about ads is in this file. "Preview" shows a stand-in that pays nothing.
// A game website gives its own ad code; only pause() and reward() change then, the game stays as it is.
// Such a website may also set its own times for ads; then its rules win over the numbers below.
// Rules kept by the game: never an ad during a flight or as one starts, never one that has to be tapped, rewards only for ads the player chose.
const Ads = (() => {
  const FIRST = 10; // no ad nobody asked for in the first 10 flights
  const EVERY = 4, APART = 120000; // then after every 4th flight at most, and never two within 2 minutes
  let flights = 0, last = Date.now();
  const show = (text, seconds, canLeave) => new Promise((done) => {
    const box = document.getElementById("ad"), left = document.getElementById("ad-left"), leave = document.getElementById("ad-leave");
    document.getElementById("ad-text").textContent = text;
    Sound.hush(true); // the game is silent while an ad plays
    box.hidden = false; leave.hidden = !canLeave;
    let n = seconds;
    const end = (seen) => { clearInterval(timer); box.hidden = true; leave.onclick = null; last = Date.now(); Sound.hush(false); done(seen); };
    const tell = () => { left.textContent = `${n}`; };
    const timer = setInterval(() => { n--; if (n <= 0) end(true); else tell(); }, 1000);
    leave.onclick = () => end(false);
    tell();
  });
  return {
    flightEnded() { flights++; },
    // Right after a loss, before the end card. Not after a new best: that moment belongs to the player, and the ad comes one flight later.
    async pause({ rounds, best }) { if (rounds <= FIRST || best || flights < EVERY || Date.now() - last < APART) return; flights = 0; await show("A short ad plays here between flights.", 3, false); },
    reward(what) { return show(`An ad plays here. Watch it to the end and you get ${what}.`, 4, true); },
  };
})();
