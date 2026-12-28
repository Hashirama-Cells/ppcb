// Tries src/ads-app.js against a pretend AdMob: node --test ads-app.test.mjs
import { test, beforeEach } from "node:test"; import assert from "node:assert/strict"; import { build } from "esbuild";
const pretend = { name: "pretend", setup(b) { b.onResolve({ filter: /admob$/ }, () => ({ path: "x", namespace: "p" })); b.onLoad({ filter: /.*/, namespace: "p" }, () => ({ contents: `
  export const AdMob = globalThis.FAKE, MaxAdContentRating = { General: "General" };
  export const InterstitialAdPluginEvents = { Dismissed: "iD", FailedToShow: "iF", Showed: "iS" }, RewardAdPluginEvents = { Dismissed: "rD", FailedToShow: "rF", Showed: "rS", Rewarded: "rR" };` })); } };
const { outputFiles: [{ text }] } = await build({ entryPoints: ["src/ads-app.js"], bundle: true, write: false, format: "iife", plugins: [pretend] });
let covered = 0, ears, shown, plan, hush, notes, now, real = Date.now;
const tell = (e) => [...ears].filter((x) => x.e === e).forEach((x) => x.f());
const settle = () => new Promise((r) => setTimeout(r, 5));
async function fresh(change = {}) {
  ears = new Set(); shown = []; hush = []; notes = []; now = 1e12; Date.now = () => now;
  plan = { consent: { status: "NOT_REQUIRED", canRequestAds: true }, load: true, script: (k) => { tell(k + "S"); if (k === "r") tell("rR"); setTimeout(() => tell(k + "D"), 2); }, ...change };
  const show = (k) => async () => { shown.push(k); if (plan.reject) throw new Error("no"); plan.script(k); };
  const prep = async () => { if (!plan.load) throw new Error("no fill"); };
  globalThis.FAKE = { requestConsentInfo: async () => { if (plan.offline) throw new Error("offline"); return plan.consent; }, showConsentForm: async () => plan.after, initialize: async (o) => { plan.rating = o.maxAdContentRating; }, prepareInterstitial: prep, prepareRewardVideoAd: prep, showInterstitial: show("i"), showRewardVideoAd: show("r"),
    addListener: async (e, f) => { const x = { e, f }; ears.add(x); return { remove: () => ears.delete(x) }; } };
  globalThis.window = globalThis; globalThis.Sound = { hush: (v) => hush.push(v) };
  globalThis.document = { documentElement: { classList: { add() {} } }, body: { append: (x) => { notes.push(x.words); if (/cover/.test(x.className)) covered++; } }, createElement: () => ({ setAttribute() {}, append(w) { this.words = w.textContent; }, remove() { if (/cover/.test(this.className)) covered--; } }) }; covered = 0;
  (0, eval)(text); await settle();
}
const fly = async (rounds, best = false) => { Ads.flightEnded(); now += 60000; await Ads.pause({ rounds, best }); };
beforeEach(() => fresh());
test("pop-up ads keep to the limits", async () => { const at = []; for (let i = 1; i <= 20; i++) { const n = shown.length; await fly(i); await settle(); if (shown.length > n) at.push(i); } assert.deepEqual(at, [4, 8, 12, 16, 20]); assert.equal(plan.rating, "General"); });
test("none after a new best, and none within half a minute", async () => { for (let i = 0; i < 5; i++) await fly(20, true); assert.equal(shown.length, 0); await fly(21); assert.equal(shown.length, 1); await settle(); for (let i = 0; i < 6; i++) { Ads.flightEnded(); now += 1000; await Ads.pause({ rounds: 30 }); } assert.equal(shown.length, 1); });
test("a reward only when Google says it was earned", async () => { assert.equal(await Ads.reward(), true); await settle(); plan.script = (k) => { tell(k + "S"); setTimeout(() => tell(k + "D"), 2); }; assert.equal(await Ads.reward(), false); });
test("sound is off during an ad and back after it, nothing keeps listening", async () => { await Ads.reward(); assert.deepEqual(hush, [true, false]); assert.equal(ears.size, 0); });
test("an ad that cannot open or never opens gives the game back", async () => { plan.reject = true; assert.equal(await Ads.reward(), false); plan.reject = false; await settle(); plan.script = () => {}; const t = real(); assert.equal(await Ads.reward(), false); assert.ok(real() - t < 6000); assert.equal(hush.at(-1), false); });
test("no ad to show: the player is told, no reward", async () => { await fresh({ load: false }); assert.equal(await Ads.reward(), false); assert.deepEqual(notes, ["Finding an ad", "No ad right now. Try again later."]); assert.equal(covered, 0); for (let i = 11; i < 20; i++) await fly(i); assert.equal(shown.length, 0); });
test("offline at the start, ads later", async () => { await fresh({ offline: true }); assert.equal(await Ads.reward(), false); plan.offline = false; assert.equal(await Ads.reward(), true); });
test("no consent, no ads", async () => { await fresh({ consent: { status: "REQUIRED", isConsentFormAvailable: true, canRequestAds: false }, after: { status: "OBTAINED", canRequestAds: false } }); assert.equal(await Ads.reward(), false); assert.equal(shown.length, 0); });
test("two quick taps start one ad", async () => { const [a, b] = await Promise.all([Ads.reward(), Ads.reward()]); assert.deepEqual([a, b], [true, false]); assert.equal(shown.length, 1); });
test("a slow ad is waited for under a cover, then given up, and never opens later", async () => {
  await fresh({ load: false }); FAKE.prepareRewardVideoAd = () => new Promise((r) => setTimeout(r, 4600)); const p = Ads.reward(); await settle(); assert.equal(covered, 1);
  assert.equal(await p, false); assert.equal(covered, 0); await new Promise((r) => setTimeout(r, 900)); assert.equal(shown.length, 0); assert.equal(await Ads.reward(), true);
});
