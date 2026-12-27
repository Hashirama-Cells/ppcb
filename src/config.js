import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DAY_KEYS } from "./scheduling.js";
import { normalizePhone } from "./sms.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const BUSINESSES_DIR = path.join(ROOT, "config", "businesses");
export const TEMPLATES_DIR = path.join(ROOT, "config", "templates");
export const businessesDir = () => process.env.BUSINESSES_DIR || BUSINESSES_DIR;
export const publicUrl = (env = process.env) => (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");

export const NICHES = ["roofing", "plumbing", "hvac", "cleaning"];

// The questions a business can answer in its own words, under "answers" in its file.
// An empty string means "no answer on file", so the assistant passes the question on.
export const ANSWER_TOPICS = [
  "freeEstimates", "licensedInsured", "insurance", "warranty", "materials",
  "financing", "howSoon", "officeAddress", "emergencyTarping",
];

// The settings stop Oakwhistle from starting. The message says what to fix.
export class ConfigError extends Error {}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['\u2019]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function loadBusiness(file) {
  const business = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!isObject(business)) throw new Error("The file does not hold one business.");
  business.id = path.basename(file, ".json");
  return business;
}

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const isTime = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function validTimezone(tz) {
  if (!isText(tz)) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

function hoursProblems(hours, slotMinutes) {
  if (!isObject(hours)) return ['"hours" is missing. List each day, for example "mon": ["08:00", "17:00"].'];
  const problems = [];
  let openDays = 0;
  for (const [day, h] of Object.entries(hours)) {
    if (!DAY_KEYS.includes(day)) problems.push(`"hours" has a day called "${day}". Use mon, tue, wed, thu, fri, sat or sun.`);
    else if (h === null) continue;
    else if (!Array.isArray(h) || h.length !== 2 || !h.every(isTime)) problems.push(`The hours for ${day} must look like ["08:00", "17:00"], or null when closed.`);
    else if (minutes(h[0]) >= minutes(h[1])) problems.push(`The hours for ${day} close before they open.`);
    else if (minutes(h[1]) - minutes(h[0]) < slotMinutes) problems.push(`The hours for ${day} are shorter than one visit (${slotMinutes} minutes).`);
    else openDays++;
  }
  if (!openDays && !problems.length) problems.push('"hours" has no open day, so no visit could ever be booked.');
  return problems;
}

// Everything wrong with a business's settings, in plain English. An empty list means it's fine.
export function validateBusiness(b) {
  if (!isObject(b)) return ["The file does not hold one business."];
  const problems = [];
  const need = (ok, problem) => { if (!ok) problems.push(problem); };
  need(isText(b.name), '"name" is missing.');
  need(isText(b.agentName), '"agentName" is missing (the name the assistant uses).');
  need(isText(b.phone) && b.phone.replace(/\D/g, "").length >= 10, '"phone" must be a full phone number with area code.');
  need(isText(b.emergencyNote), '"emergencyNote" is missing (what to tell someone with an emergency).');
  need(validTimezone(b.timezone), '"timezone" must be a name like "America/New_York".');
  need(NICHES.includes(b.niche), `"niche" must be one of: ${NICHES.join(", ")}.`);
  // Without it a demo could be taken for a live client and text people.
  need(typeof b.demo === "boolean", '"demo" must be true or false, without quotes.');
  need(Array.isArray(b.services) && b.services.length > 0 && b.services.every((s) => isText(s?.name) && isText(s?.price)),
    '"services" needs at least one service, and each needs a "name" and a "price" in quotes.');
  need(Array.isArray(b.serviceArea) && b.serviceArea.length > 0 && b.serviceArea.every(isText), '"serviceArea" needs at least one town.');
  need(b.slotMinutes === undefined || inRange(b.slotMinutes, 15, 720), '"slotMinutes" must be a whole number from 15 to 720.');
  need(b.bookingDaysAhead === undefined || inRange(b.bookingDaysAhead, 1, 60), '"bookingDaysAhead" must be a whole number from 1 to 60.');
  problems.push(...hoursProblems(b.hours, inRange(b.slotMinutes, 15, 720) ? b.slotMinutes : 120));
  need(b.faq === undefined || (Array.isArray(b.faq) && b.faq.every(isText)), '"faq" must be a list of sentences in quotes.');
  for (const key of ["smsNumber", "ownerPhone"]) need(b[key] == null || typeof b[key] === "string", `"${key}" must be a phone number in quotes, or null.`);
  need(b.limits === undefined || (isObject(b.limits) && Object.values(b.limits).every((n) => Number.isInteger(n) && n > 0)), '"limits" must hold whole numbers above zero.');
  need(b.answers === undefined || isObject(b.answers), '"answers" must be a list of topics and sentences.');
  for (const [topic, answer] of Object.entries(isObject(b.answers) ? b.answers : {})) {
    need(ANSWER_TOPICS.includes(topic), `"answers" has an unknown topic "${topic}". Use: ${ANSWER_TOPICS.join(", ")}.`);
    need(typeof answer === "string", `The answer for "${topic}" must be a sentence in quotes, or "" for none.`);
  }
  const blank = JSON.stringify(b).match(/\{\w+\}/);
  need(!blank, `The blank ${blank?.[0]} was never filled in.`);
  return problems;
}

// Told from the name and services. When they don't say, it is one that claims no roofing work and
// takes a leaking appliance seriously.
function guessNiche({ name, services }) {
  const about = [name, ...(Array.isArray(services) ? services.map((s) => s?.name) : [])].join(" ");
  if (/\b(?:roofs?|roofers?|roofing|shingles?)\b/i.test(about)) return "roofing"; // not "Waterproofing" or "Rooftop AC"
  if (/plumb/i.test(about)) return "plumbing";
  if (/hvac|heating|cooling|furnace|\bac\b/i.test(about)) return "hvac";
  if (/drain|toilet|water heater/i.test(about)) return "plumbing";
  return /clean/i.test(about) ? "cleaning" : "plumbing";
}

// Phone numbers of a client don't belong in a file that is pushed to GitHub. They come from the host's settings:
// OWNER_PHONE_SAMPLE_ROOFING and SMS_NUMBER_SAMPLE_ROOFING for the business "sample-roofing".
export const phoneSetting = (what, id) => `${what}_${id.toUpperCase().replaceAll("-", "_")}`;
function phonesFromSettings(business, env) {
  const ownerPhone = env[phoneSetting("OWNER_PHONE", business.id)]?.trim();
  const smsNumber = env[phoneSetting("SMS_NUMBER", business.id)]?.trim();
  const problem = !ownerPhone && business.ownerPhone
    ? `The owner's private number is in this file. Take it out and set ${phoneSetting("OWNER_PHONE", business.id)} on the server instead, or anyone who can see the project can read it.` : null;
  Object.assign(business, ownerPhone && { ownerPhone }, smsNumber && { smsNumber });
  return problem;
}

// How visitors of our own website reach whoever runs Oakwhistle. Set on the server, so that it isn't in a public project.
// wrong: the settings that hold something, but nothing we could show.
export function contactOf(env = process.env) {
  const said = (key) => String(env[key] || "").trim();
  const name = said("CONTACT_NAME").slice(0, 100);
  const email = /^[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)+$/.test(said("CONTACT_EMAIL")) ? said("CONTACT_EMAIL") : "";
  const typed = said("CONTACT_PHONE").slice(0, 40);
  const phone = normalizePhone(typed) ? typed : "";
  const wrong = [!email && said("CONTACT_EMAIL") && "CONTACT_EMAIL", !phone && typed && "CONTACT_PHONE"].filter(Boolean);
  return { name, email, phone, wrong };
}

const FILE_NAME = /^[a-z0-9-]+\.json$/;

// Reads one file. Returns {business} or {problems}; never throws.
function readBusinessFile(file) {
  // The file name becomes part of the web address, so it has to be plain.
  if (!FILE_NAME.test(path.basename(file))) {
    return { problems: ["The file name may only use lower-case letters, digits and hyphens, and must end in .json."] };
  }
  try {
    const business = loadBusiness(file);
    // Files made before "niche" existed still run, and the checklist asks for it.
    let warning;
    if (business.niche === undefined) {
      business.niche = guessNiche(business);
      warning = `"niche" is missing, so this was read as ${business.niche}. Add "niche": "${business.niche}" to the file, or one of: ${NICHES.join(", ")}.`;
    }
    const problems = validateBusiness(business);
    return problems.length ? { problems } : { business, warning };
  } catch (err) {
    if (err instanceof SyntaxError) return { problems: ["The file is not valid JSON. Look for a missing comma, quote or bracket."] };
    return { problems: [err.code ? `The file could not be read (${err.code}).` : err.message] };
  }
}

// Every business on this server: config/businesses/<slug>.json, or one file via BUSINESS_CONFIG.
// A bad file is skipped so it can't take the others down. The returned Map lists what was
// skipped as businesses.skipped: [{file, problems}], and files that run but need a look as
// businesses.warnings: [{file, problem}].
export function loadBusinesses({ dir = businessesDir(), file = process.env.BUSINESS_CONFIG, env = process.env } = {}) {
  if (!file && !fs.existsSync(dir)) throw new ConfigError(`The business folder ${dir} does not exist. Check BUSINESSES_DIR.`);
  const files = file
    ? [file]
    : fs.readdirSync(dir).filter((f) => /\.json$/i.test(f)).sort().map((f) => path.join(dir, f));
  const businesses = new Map();
  businesses.skipped = [];
  businesses.warnings = [];
  for (const f of files) {
    const { business, problems, warning } = readBusinessFile(f);
    if (warning && business) businesses.warnings.push({ file: path.basename(f), problem: warning });
    const exposed = business && phonesFromSettings(business, env);
    if (exposed) businesses.warnings.push({ file: path.basename(f), problem: exposed });
    if (business) businesses.set(business.id, business);
    else businesses.skipped.push({ file: path.basename(f), problems });
  }
  if (businesses.size === 0) {
    const why = businesses.skipped.map((s) => `\n  ${s.file}: ${s.problems.join(" ")}`).join("");
    throw new ConfigError(`No usable business file found in ${file || dir}${why}`);
  }
  return businesses;
}

// Who owns the records saved before each one named its business. That stays the configured business
// even while its file is broken, so one client's leads never show up under another.
export function legacyOwnerId(businesses, preferred = process.env.DEFAULT_BUSINESS) {
  if (preferred) return preferred;
  const files = [...[...businesses.keys()].map((id) => `${id}.json`), ...(businesses.skipped || []).map((s) => s.file).filter((f) => FILE_NAME.test(f))];
  return files.sort()[0].replace(/\.json$/, "");
}

// The business shown when a link names none.
export function defaultBusinessId(businesses, preferred = process.env.DEFAULT_BUSINESS) {
  if (preferred && businesses.has(preferred)) return preferred;
  return businesses.keys().next().value;
}
