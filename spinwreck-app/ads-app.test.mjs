// Tries src/ads-app.js against a pretend AdMob: node --test ads-app.test.mjs
import { test, beforeEach } from "node:test"; import assert from "node:assert/strict"; import { build } from "esbuild";
const pretend = { name: "pretend", setup(b) { b.onResolve({ filter: /admob$/ }, () => ({ path: "x", namespace: "p" })); b.onLoad({ filter: /.*/, namespace: "p" }, () => ({ contents: `
  export const AdMob = globalThis.FAKE, MaxAdContentRating = { General: "General" };
  export const InterstitialAdPluginEvents = { Dismissed: "iD", FailedToShow: "iF", Showed: "iS" }, RewardAdPluginEvents = { Dismissed: "rD", FailedToShow: "rF", Showed: "rS", Rewarded: "rR" };` })); } };
const { outputFiles: [{ text }] } = await build({ entryPoints: ["src/ads-app.js"], bundle: true, write: false, format: "iife", plugins: [pretend] });
let covered = 0, ears, shown, plan, hooked, notes, now; const real = Date.now;
const tell = (e) => [...ears].filter((x) => x.e === e).forEach((x) => x.f());
const settle = () => new Promise((r) => setTimeout(r, 5));
async function fresh(change = {}) {
  ears = new Set(); shown = []; hooked = []; notes = []; now = 1e12; Date.now = () => now;
  plan = { consent: { status: "NOT_REQUIRED", canRequestAds: true }, load: true, script: (k) => { tell(k + "S"); if (k === "r") tell("rR"); setTimeout(() => tell(k + "D"), 2); }, ...change };
  const show = (k) => async () => { shown.push(k); if (plan.reject) throw new Error("no"); plan.script(k); };
  const prep = async () => { if (!plan.load) throw new Error("no fill"); };
  globalThis.FAKE = { requestConsentInfo: async () => { if (plan.offline) throw new Error("offline"); return plan.consent; }, showConsentForm: async () => plan.after, initialize: async (o) => { plan.rating = o.maxAdContentRating; }, prepareInterstitial: prep, prepareRewardVideoAd: prep, showInterstitial: show("i"), showRewardVideoAd: show("r"),
    addListener: async (e, f) => { const x = { e, f }; ears.add(x); return { remove: () => ears.delete(x) }; } };
  globalThis.window = globalThis; covered = 0;
  globalThis.document = { documentElement: { classList: { add() {} } }, body: { append: (x) => { notes.push(x.words); if (/cover/.test(x.className)) covered++; } }, createElement: () => ({ setAttribute() {}, append(w) { this.words = w.textContent; }, remove() { if (/cover/.test(this.className)) covered--; } }) };
  (0, eval)(text);
  Ads.init({ open: () => hooked.push("open"), close: () => hooked.push("close") }); await settle();
}
// one level ends, a minute passes, and the game reaches a natural break
const level = async (n, wait = 60000) => { Ads.levelEnded(n); now += wait; const got = await Ads.pause(); await settle(); return got; };
beforeEach(() => fresh());
test("a break ad after every 4th level, none in the first six", async () => { const at = []; for (let n = 1; n <= 20; n++) if (await level(n)) at.push(n); assert.deepEqual(at, [7, 11, 15, 19]); assert.equal(plan.rating, "General"); });
test("none within a minute of the start or of the last one", async () => {
  for (let n = 7; n <= 14; n++) assert.equal(await level(n, 1000), false); // eight levels in eight seconds
  assert.equal(await level(15), true);
  for (let n = 16; n <= 25; n++) assert.equal(await level(n, 1000), false);
  assert.equal(shown.length, 1);
});
test("a reward only when Google says it was earned", async () => { assert.equal(await Ads.reward("skip"), true); await settle(); plan.script = (k) => { tell(k + "S"); setTimeout(() => tell(k + "D"), 2); }; assert.equal(await Ads.reward("skip"), false); });
test("the game is told when an ad opens and closes, nothing keeps listening", async () => { await Ads.reward("skip"); assert.deepEqual(hooked, ["open", "close"]); assert.equal(ears.size, 0); assert.equal(Ads.showing, false); });
test("an ad that cannot open or never opens gives the game back", async () => { plan.reject = true; assert.equal(await Ads.reward("x"), false); plan.reject = false; await settle(); plan.script = () => {}; const t = real(); assert.equal(await Ads.reward("x"), false); assert.ok(real() - t < 6000); assert.equal(hooked.at(-1), "close"); });
test("no ad to show: the player is told, no reward", async () => { await fresh({ load: false }); assert.equal(await Ads.reward("x"), false); assert.deepEqual(notes, ["Finding an ad", "No ad right now. Try again later."]); assert.equal(covered, 0); for (let n = 7; n < 16; n++) assert.equal(await level(n), false); assert.equal(shown.length, 0); });
test("offline at the start, ads later", async () => { await fresh({ offline: true }); assert.equal(await Ads.reward("x"), false); plan.offline = false; assert.equal(await Ads.reward("x"), true); });
test("no consent, no ads", async () => { await fresh({ consent: { status: "REQUIRED", isConsentFormAvailable: true, canRequestAds: false }, after: { status: "OBTAINED", canRequestAds: false } }); assert.equal(await Ads.reward("x"), false); assert.equal(shown.length, 0); });
test("two quick taps start one ad", async () => { const [a, b] = await Promise.all([Ads.reward("x"), Ads.reward("x")]); assert.deepEqual([a, b], [true, false]); assert.equal(shown.length, 1); });
test("a slow ad is waited for under a cover that holds the game, then given up", async () => {
  await fresh({ load: false }); FAKE.prepareRewardVideoAd = () => new Promise((r) => setTimeout(r, 4600)); const p = Ads.reward("x"); await settle(); assert.equal(covered, 1); assert.equal(Ads.showing, true);
  assert.equal(await p, false); assert.equal(covered, 0); assert.equal(Ads.showing, false); await new Promise((r) => setTimeout(r, 900)); assert.equal(shown.length, 0); assert.equal(await Ads.reward("x"), true);
});
