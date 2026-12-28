// The app's own ads.js: the same two calls as game/ads.js, with real Google AdMob ads behind them.
// The ids below are Google's public TEST ids. They pay nothing and are safe to tap.
// Real ids go in only for the store build. Never tap real ads yourself.
import { AdMob, MaxAdContentRating, InterstitialAdPluginEvents, RewardAdPluginEvents } from "@capacitor-community/admob";

const TESTING = true;
const BETWEEN = "ca-app-pub-3940256099942544/1033173712", CHOSEN = "ca-app-pub-3940256099942544/5224354917";
const FIRST = 10, EVERY = 4, APART = 120000, LATE = 5000; // the same limits as in game/ads.js

let flights = 0, last = Date.now(), allowed = false, starting = null;
const ready = { between: false, chosen: false };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function load(kind) {
  if (!allowed || ready[kind]) return ready[kind];
  try {
    if (kind === "between") await AdMob.prepareInterstitial({ adId: BETWEEN, isTesting: TESTING, immersiveMode: true });
    else await AdMob.prepareRewardVideoAd({ adId: CHOSEN, isTesting: TESTING, immersiveMode: true });
    ready[kind] = true;
  } catch { ready[kind] = false; } // no internet or no ad: the game goes on without
  return ready[kind];
}

// Google's consent question comes first where the law asks for it; without a yes to ads there are none.
function start() {
  return (starting ??= (async () => {
    try {
      let info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === "REQUIRED") info = await AdMob.showConsentForm();
      if (!info.canRequestAds) return;
      await AdMob.initialize({ maxAdContentRating: MaxAdContentRating.General });
      allowed = true;
      if (info.privacyOptionsRequirementStatus === "REQUIRED") document.documentElement.classList.add("ad-choices");
      load("between"); load("chosen");
    } catch { starting = null; } // offline at the start: try again at the next ad
  })());
}

// Shows one ad and settles when it is gone. True only if Google says the reward was earned.
async function play(kind) {
  const events = kind === "between" ? InterstitialAdPluginEvents : RewardAdPluginEvents;
  let earned = false, open = false, gone; const over = new Promise((r) => { gone = r; });
  const ears = await Promise.all([
    AdMob.addListener(events.Showed, () => { open = true; }), AdMob.addListener(events.Dismissed, () => gone()), AdMob.addListener(events.FailedToShow, () => gone()),
    ...(kind === "chosen" ? [AdMob.addListener(events.Rewarded, () => { earned = true; })] : []),
  ]);
  Sound.hush(true);
  try { (kind === "between" ? AdMob.showInterstitial() : AdMob.showRewardVideoAd()).catch(() => gone()); wait(LATE).then(() => open || gone()); await over; await wait(60); } // an ad that never opens must not hold the game
  finally { ears.forEach((e) => e.remove()); ready[kind] = false; last = Date.now(); Sound.hush(false); load(kind); }
  return earned;
}

function tell(text, cover) { // a chosen ad that is not there yet must say so, or the button looks broken
  const box = document.createElement("div"); box.className = cover ? "no-ad cover" : "no-ad"; box.setAttribute("role", "status");
  const words = document.createElement("span"); words.textContent = text; box.append(words); document.body.append(box); return box;
}

let busy = false;
window.Ads = {
  flightEnded() { flights++; },
  async pause({ rounds, best }) {
    if (rounds <= FIRST || best || flights < EVERY || Date.now() - last < APART) return;
    if (!ready.between) { start().then(() => load("between")); return; } // never make a player wait for this one
    flights = 0; await play("between");
  },
  async reward() {
    if (busy) return false; // a second tap must not start a second ad
    busy = true;
    try {
      if (!ready.chosen) { // the cover keeps the player here, so that no ad can open in the middle of the next flight
        const cover = tell("Finding an ad", true);
        try { await Promise.race([start().then(() => load("chosen")), wait(4000)]); } finally { cover.remove(); }
      }
      if (!ready.chosen) { const box = tell("No ad right now. Try again later."); setTimeout(() => box.remove(), 2600); return false; }
      return await play("chosen");
    } finally { busy = false; }
  },
  choices() { return AdMob.showPrivacyOptionsForm().catch(() => {}); },
};
start();
