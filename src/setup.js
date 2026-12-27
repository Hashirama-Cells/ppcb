// The dashboard's "Setup" checklist: verifies the live configuration so you can see
// at a glance whether AI replies, texting and saving actually work once deployed.
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { alertServer } from "./alerts.js";
import { MODEL, detectMode } from "./agent.js";
import { LONG_PASSWORD, isProduction, ownerLink } from "./auth.js";
import { contactOf, phoneSetting, publicUrl } from "./config.js";
import { DAY_MS } from "./limits.js";
import { describeError } from "./log.js";
import { normalizePhone, twilioConfigured } from "./sms.js";

const ok = (label, detail) => ({ label, status: "ok", detail });
const warn = (label, detail) => ({ label, status: "warn", detail });
const bad = (label, detail) => ({ label, status: "error", detail });
const off = (label, detail) => ({ label, status: "off", detail });

export const isShortPassword = (env) => String(env.ADMIN_TOKEN || "").length < LONG_PASSWORD;
function checkPassword(env) {
  const label = "Dashboard password";
  if (!env.ADMIN_TOKEN) return warn(label, "Not set. On your own computer Oakwhistle makes up a new one at every start and shows it there. Online, set ADMIN_TOKEN.");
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
  if (!twilioConfigured(env)) return off(label, "Off, and that is fine: the customer page and phone alerts work without it. Customers get no texts.");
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

// Stripe looks for them on the website before it pays out, and the privacy page needs somebody to write to.
function checkContact(env) {
  const label = "Contact details on your website";
  const { name, email, phone, wrong } = contactOf(env);
  const where = "in Render → Environment";
  const what = { CONTACT_EMAIL: "an email address", CONTACT_PHONE: "a full phone number" };
  if (wrong.length) return bad(label, `${wrong.map((key) => `${key} is not ${what[key]}`).join(", and ")}, so visitors don't see it. Correct it ${where}.`);
  if (email && phone && !name) return warn(label, `Your pages don't say who runs Oakwhistle. Add CONTACT_NAME ${where}.`);
  if (email && phone) return ok(label, "Your email address and phone number are on the home, privacy and refund pages.");
  if (email || phone) return warn(label, `Only your ${email ? "email address" : "phone number"} is shown. Stripe asks for more than one way to reach you: add ${email ? "CONTACT_PHONE" : "CONTACT_EMAIL"} ${where}.`);
  return warn(label, `None yet. Before you take money, add CONTACT_NAME, CONTACT_EMAIL and CONTACT_PHONE ${where}. Everybody can read them on your website.`);
}

// The whole file is kept in the memory, and a small server has little of it.
const MB = 1_000_000;
const FILE_MB = { full: 60, filling: 25 };
function sizeLine(dataFile) {
  const label = "Size of the data file";
  let size = 0;
  try { size = Math.round(fs.statSync(dataFile).size / MB); } catch { return []; } // nothing saved yet
  const what = "Download a backup, then delete old requests or businesses that ended.";
  if (size >= FILE_MB.full) return [bad(label, `${size} MB. Oakwhistle is slow by now and may soon not start again. ${what}`)];
  if (size >= FILE_MB.filling) return [warn(label, `${size} MB. From ${FILE_MB.full} MB on Oakwhistle gets slow. ${what}`)];
  return [];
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

const dayOf = (iso, { timezone }) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: timezone });

// Red whenever a customer could write to a live business without the owner's phone ringing.
function alertLine({ business, phoneAlerts }) {
  if (!phoneAlerts) return [];
  const label = `${business.name}: phone alerts`;
  const isDemo = business.demo === true;
  const { state, confirmedAt, failed, missingAt, heldBack } = phoneAlerts.state();
  const day = (iso) => dayOf(iso, business);
  if (state === "off") return isDemo ? [] : [bad(label, "Not set up, so nothing rings when a customer writes. Pick this business at the top of this page, then press \"Set up phone alerts\".")];
  if (failed) return [bad(label, `The last alert (${day(failed.at)}) could not be sent: ${failed.why}. ${failed.isFull ? "They should work again tomorrow." : "Send a test alert to see if it works again."}`)];
  if (state === "unconfirmed") return [(isDemo ? warn : bad)(label, "Not on yet. The owner has to do the steps on his page, up to \"It arrived and made a sound\".")];
  if (missingAt) return [(isDemo ? warn : bad)(label, `The owner says that a test alert (${day(missingAt)}) didn't arrive. Alerts are still being sent. Go through the steps on his page together, up to "It arrived and made a sound".`)];
  if (heldBack) return [warn(label, `On, but today's alerts are nearly used up. ${heldBackWords(isDemo, heldBack)}`)];
  return [ok(label, `On since ${day(confirmedAt)}. They can still be late or fail.`)];
}

function businessLines({ services, skipped, warnings, env }) {
  const broken = skipped.map(({ file, problems }) => bad(file, `Skipped, so this business is not running. ${problems.join(" ")}`));
  const check = warnings.map(({ file, problem }) => warn(file, problem));
  return [...broken, ...check, ...[...services.values()].flatMap((s) => [mainLine(s, env), ...linkLine(s), ...alertLine(s)])];
}

// What works for this business and what doesn't. Texting is an extra: a live business works without it.
function mainLine({ business: b }, env) {
  const label = b.name;
  if (b.demo === true) return off(label, "Demo: labeled as a demo, never sends texts.");
  const page = { page: `/r/${b.id}` };
  const works = "Live. The customer page answers, offers times and books visits.";
  const hasNumber = Boolean(normalizePhone(b.smsNumber));
  if (!hasNumber) return { ...ok(label, `${works} Texting is off: customers get no texts and read the answers on that page.`), ...page };
  if (!twilioConfigured(env)) return { ...warn(label, `${works} But no texts are sent: this business has a text number, and Twilio isn't connected.`), ...page };
  const owner = normalizePhone(b.ownerPhone) ? `the owner gets alert texts at ${b.ownerPhone}` : `the owner gets no alert texts (for those, set ${phoneSetting("OWNER_PHONE", b.id || "")})`;
  return { ...ok(label, `${works} Customers are texted from ${b.smsNumber}, and ${owner}. Oakwhistle can't see whether the phone companies have approved the number.`), ...page };
}

function linkLine({ business, store }) {
  if (business.demo === true || !store) return [];
  const label = `${business.name}: owner link`;
  const { exists, createdAt } = ownerLink(store);
  if (!exists) return [bad(label, 'Not made, so the owner can\'t see his requests. Pick this business at the top of this page, then press "Create a link".')];
  return [ok(label, `Made ${dayOf(createdAt, business)}. Oakwhistle can't see whether the owner has it.`)];
}

const BACKUP_DAYS = 7;
function backupLine(services, lastBackup) {
  const label = "Backup";
  const at = lastBackup?.();
  const days = Math.floor((Date.now() - Date.parse(at)) / DAY_MS);
  if (at && days < BACKUP_DAYS) return [ok(label, `Downloaded ${days < 1 ? "in the last 24 hours" : `${days} day${days > 1 ? "s" : ""} ago`}.`)];
  if (![...services.values()].some((s) => s.business.demo !== true)) return [];
  return [warn(label, `${at ? `The last one is ${days} days old` : "None yet"}. Once a week, press "Download backup" below.`)];
}

export function createSetupChecker({ env = process.env, services, skipped = [], warnings = [], defaults = {}, dataFile, lastBackup = null, fetch: doFetch = fetch, makeAnthropic = () => new Anthropic(), cacheMs = 5 * 60 * 1000 }) {
  let cached = null;
  const withFresh = (result) => ({ ...result, checks: [...result.checks, ...sizeLine(dataFile), ...backupLine(services, lastBackup)], businesses: businessLines({ services, skipped, warnings, env }) });
  // Only what asks other services is kept for a while.
  return async ({ refresh = false } = {}) => {
    if (cached && !refresh && Date.now() - cached.at < cacheMs) return withFresh(cached.result);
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
        checkContact(env),
        url ? ok("Public address", url) : off("Public address", "Not online yet (or set PUBLIC_URL)."),
        ...(alertServer(env) ? [] : [bad("Phone alerts", "NTFY_URL must be an address that starts with https://. Until then no alert is sent.")]),
      ],
    };
    cached = { at: Date.now(), result };
    return withFresh(result);
  };
}
