// The dashboard's "Setup" checklist: verifies the live configuration so you can see
// at a glance whether AI replies, texting and saving actually work once deployed.
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { alertServer } from "./alerts.js";
import { MODEL, detectMode } from "./agent.js";
import { isProduction } from "./auth.js";
import { phoneSetting, publicUrl } from "./config.js";
import { describeError } from "./log.js";
import { normalizePhone, twilioConfigured } from "./sms.js";

const ok = (label, detail) => ({ label, status: "ok", detail });
const warn = (label, detail) => ({ label, status: "warn", detail });
const bad = (label, detail) => ({ label, status: "error", detail });
const off = (label, detail) => ({ label, status: "off", detail });

export const isShortPassword = (env) => String(env.ADMIN_TOKEN || "").length < 20;
function checkPassword(env) {
  const label = "Dashboard password";
  if (!env.ADMIN_TOKEN) return warn(label, "Not set. On your own computer LeadBot makes up a new one at every start and shows it there. Online, set ADMIN_TOKEN.");
  if (isProduction(env) && isShortPassword(env)) return bad(label, "Too short: it opens every business, and short ones can be guessed. Set ADMIN_TOKEN to at least 20 random characters.");
  return ok(label, "Set.");
}

async function checkAnthropic(env, makeClient) {
  const label = "AI replies";
  if (detectMode() !== "claude") return off(label, "Using scripted replies. Add ANTHROPIC_API_KEY in Render → Environment to turn on AI.");
  if (/\s/.test((env.ANTHROPIC_API_KEY || "").trim())) return bad(label, "The Anthropic key has a space or a line break in it. Copy it again and paste only the key.");
  try {
    const client = makeClient();
    const model = await client.models.retrieve(MODEL);
    return ok(label, `Connected to Claude (${model.id}).`);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return bad(label, "Anthropic rejected the API key. Make a new key at console.anthropic.com and paste it into Render.");
    if (err instanceof Anthropic.PermissionDeniedError) return bad(label, "This API key isn't allowed to use the model. Check your Anthropic account and billing.");
    if (err instanceof Anthropic.NotFoundError) return bad(label, `Model ${MODEL} isn't available on this account. Set LEADBOT_MODEL to one that is.`);
    if (err instanceof Anthropic.RateLimitError) return warn(label, "Anthropic says you're over a rate or spend limit. Check console.anthropic.com → Billing.");
    if (err instanceof Anthropic.APIConnectionError) return warn(label, "Couldn't reach Anthropic just now. Try again in a minute.");
    return warn(label, `Unexpected answer from Anthropic: ${describeError(err)}`);
  }
}

async function checkTwilio(env, doFetch) {
  const label = "Text messages (Twilio)";
  if (!twilioConfigured(env)) return off(label, "Off. Demos work without it. Add TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN when you sign your first client.");
  try {
    const sid = env.TWILIO_ACCOUNT_SID;
    const res = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`, {
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 401) return bad(label, "Twilio rejected the Account SID or Auth Token. Copy them again from the Twilio console.");
    if (!res.ok) return warn(label, `Twilio answered ${res.status}.`);
    const account = await res.json();
    if (account.status && account.status !== "active") return bad(label, `Twilio account is ${account.status}.`);
    const trial = account.type === "Trial" ? " Trial account: it can only text numbers you've verified in Twilio." : "";
    return { ...ok(label, `Connected to Twilio.${trial}`), status: trial ? "warn" : "ok" };
  } catch (err) {
    return warn(label, `Couldn't reach Twilio: ${describeError(err)}`);
  }
}

function checkStorage(env, dataFile, lastFailed) {
  const label = "Saving leads";
  if (lastFailed) return bad(label, "The last request could not be saved. The disk may be full.");
  try {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true });
    const probe = `${dataFile}.check`;
    fs.writeFileSync(probe, "ok");
    fs.rmSync(probe);
  } catch (err) {
    return bad(label, `Can't write to ${dataFile}: ${err.message}`);
  }
  if (env.RENDER && !dataFile.startsWith("/data/")) {
    return warn(label, "Saving works, but not on Render's disk, so leads are lost when the app restarts. Set DATA_FILE=/data/db.json and add a disk.");
  }
  return ok(label, "Leads and bookings are being saved.");
}

// Only shown when the business meant to be the default isn't running.
function defaultLine({ wanted, used }, skipped) {
  if (!wanted || wanted === used) return [];
  const fix = skipped.some((s) => s.file === `${wanted}.json`)
    ? `Fix ${wanted}.json (the reason is listed below).`
    : `There is no ${wanted}.json. Check DEFAULT_BUSINESS.`;
  return [bad("Default business", `"${wanted}" is not running. ${fix} Until then, links that name no business show "${used}", and older records are kept aside for "${wanted}".`)];
}

const heldBackWords = (isDemo, share) => (isDemo ? "This demo gets none until tomorrow." : share === "later" ? "New requests and reminders don't ring until tomorrow." : "Only emergencies ring until tomorrow.");

// Red whenever a customer could write to a live business without the owner's phone ringing.
function alertLine({ business, phoneAlerts }) {
  if (!phoneAlerts) return [];
  const label = `${business.name}: phone alerts`;
  const isDemo = business.demo === true;
  const { state, confirmedAt, failed, missingAt, heldBack } = phoneAlerts.state();
  const day = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: business.timezone });
  if (state === "off") return isDemo ? [] : [bad(label, "Not set up, so nothing rings when a customer writes. Pick this business below and press \"Set up phone alerts\".")];
  if (failed) return [bad(label, `The last alert (${day(failed.at)}) could not be sent: ${failed.why}. ${failed.isFull ? "They should work again tomorrow." : "Send a test alert to see if it works again."}`)];
  if (state === "unconfirmed") return [(isDemo ? warn : bad)(label, "Not on yet. The owner has to do the steps on his page, up to \"It arrived and made a sound\".")];
  if (missingAt) return [(isDemo ? warn : bad)(label, `The owner says that a test alert (${day(missingAt)}) didn't arrive. Alerts are still being sent. Go through the steps on his page together, up to "It arrived and made a sound".`)];
  if (heldBack) return [warn(label, `On, but today's alerts are nearly used up. ${heldBackWords(isDemo, heldBack)}`)];
  return [ok(label, `On since ${day(confirmedAt)}. They can still be late or fail.`)];
}

function businessLines(services, skipped, warnings) {
  const broken = skipped.map(({ file, problems }) => bad(file, `Skipped, so this business is not running. ${problems.join(" ")}`));
  const check = warnings.map(({ file, problem }) => warn(file, problem));
  const alerts = [...services.values()].flatMap(alertLine);
  return [...broken, ...check, ...alerts, ...[...services.values()].map(({ business: b }) => {
    const label = b.name;
    if (b.demo === true) return off(label, "Demo: labeled as a demo, never sends texts.");
    const problems = [];
    if (!normalizePhone(b.smsNumber)) problems.push(`no smsNumber: set ${phoneSetting("SMS_NUMBER", b.id || "")} (the Twilio number that texts their leads)`);
    if (!normalizePhone(b.ownerPhone)) problems.push(`no ownerPhone: set ${phoneSetting("OWNER_PHONE", b.id || "")} (where booking alerts go)`);
    return problems.length ? warn(label, `Live client, but ${problems.join(" and ")}.`) : ok(label, `Live: texting from ${b.smsNumber}, alerts to ${b.ownerPhone}.`);
  })];
}

export function createSetupChecker({ env = process.env, services, skipped = [], warnings = [], defaults = {}, dataFile, fetch: doFetch = fetch, makeAnthropic = () => new Anthropic(), cacheMs = 5 * 60 * 1000 }) {
  let cached = null;
  // Only what asks other services is kept for a while.
  return async ({ refresh = false } = {}) => {
    if (cached && !refresh && Date.now() - cached.at < cacheMs) return { ...cached.result, businesses: businessLines(services, skipped, warnings) };
    const [ai, sms] = await Promise.all([checkAnthropic(env, makeAnthropic), checkTwilio(env, doFetch)]);
    const url = publicUrl(env);
    const result = {
      checkedAt: new Date().toISOString(),
      checks: [
        ...defaultLine(defaults, skipped),
        checkPassword(env),
        checkStorage(env, dataFile, [...services.values()].some((s) => s.store?.saveFailed())),
        ai,
        sms,
        url ? ok("Public address", url) : off("Public address", "Not online yet (or set PUBLIC_URL)."),
        ...(alertServer(env) ? [] : [bad("Phone alerts", "NTFY_URL must be an address that starts with https://. Until then no alert is sent.")]),
      ],
      businesses: businessLines(services, skipped, warnings),
    };
    cached = { at: Date.now(), result };
    return result;
  };
}
