// Text messages through Twilio's REST API (no SDK needed).
// Everything here is a no-op unless TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set,
// so demos keep working without a Twilio account.
import crypto from "node:crypto";
import { firstName } from "./reading.js";

const TWILIO_WAIT_MS = 10_000;

// US-centric E.164: "(555) 010-2200" -> "+15550102200". Returns null if it can't tell.
export function normalizePhone(raw) {
  // What stands before the number ("cell:") is skipped, and it ends at an extension ("ext 4", ";ext=4", "#4").
  const s = String(raw || "").replace(/^[^\d+]+/, "").split(/[a-z,;#]/i)[0];
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

// Only text numbers in these country codes (default "1" = US/Canada). Blocks "SMS pumping",
// where attackers submit forms with expensive foreign numbers to run up your Twilio bill.
// +1 is also the Caribbean and paid lines; those count only when they are listed themselves ("1,1876").
const NOT_US_OR_CANADA = /^\+1(?:242|246|264|268|284|345|441|473|649|658|664|721|758|767|784|809|829|849|868|869|876|900|976)/;
export function smsAllowed(e164, env = process.env) {
  if (!e164) return false;
  const codes = String(env.SMS_ALLOWED_COUNTRY_CODES || "1").split(",").map((c) => c.trim()).filter(Boolean);
  return codes.some((c) => e164.startsWith(`+${c}`) && !(c === "1" && NOT_US_OR_CANADA.test(e164)));
}

export function twilioConfigured(env = process.env) {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN);
}

// Sends one SMS. Returns {sent: true, sid} or {sent: false, reason}. The reason ends up in the server log,
// so it never holds the number or the text. Never throws for "not configured".
export async function sendSms({ to, from, body }, { env = process.env, fetch: doFetch = fetch } = {}) {
  const toE164 = normalizePhone(to);
  const fromE164 = normalizePhone(from);
  if (!twilioConfigured(env)) {
    console.log("[sms:not-configured] a text was not sent");
    return { sent: false, reason: "twilio not configured" };
  }
  if (!fromE164) return { sent: false, reason: "business has no smsNumber" };
  if (!toE164) return { sent: false, reason: "invalid phone number" };
  if (!smsAllowed(toE164, env)) return { sent: false, reason: "country not allowed (see SMS_ALLOWED_COUNTRY_CODES)" };

  const sid = env.TWILIO_ACCOUNT_SID;
  const res = await doFetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${sid}:${env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: toE164, From: fromE164, Body: body }).toString(),
    signal: AbortSignal.timeout(TWILIO_WAIT_MS),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Twilio's message can quote the customer's number, so long numbers are taken out.
    const why = String(data.message || "error").replace(/\+?\d[\d\s().-]{5,}\d/g, "(number)");
    return { sent: false, reason: `twilio ${res.status}: ${why}` };
  }
  return { sent: true, sid: data.sid };
}

// Twilio signs each webhook: base64(HMAC-SHA1(authToken, url + sorted(key+value)...)).
export function twilioSignature(authToken, url, params) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return crypto.createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function validateTwilioSignature(authToken, url, params, signature) {
  if (!signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(String(signature));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// What a stranger typed, on one line and with nothing in it a phone would turn into a link.
const plain = (text, max) => String(text || "").replace(/\s+/g, " ").replace(/:\/\//g, " ").replace(/(\d)\.(?=\d+\.\d)/g, "$1 ")
  .replace(/[.\u3002\uff0e\uff61](?=[^\s\d.])/g, ". ").trim().slice(0, max).toWellFormed();
// The customer's words stand in quotes at the end of a reason. Quotes of their own would end them early.
const plainReason = (reason) => plain(String(reason || "").replace(/(: ")([\s\S]*)"$/, (_, open, words) => `${open}${words.replace(/["“”]/g, "'")}"`), 320);

export const whoAlert = (lead) => (lead ? `${firstName(lead) || "Someone"} ${normalizePhone(lead.phone) || String(lead.phone || "").replace(/\D/g, "").slice(0, 15)}`.trim() : "A lead");

// Short one-line alerts to the business owner's phone. They come from the business's own number, so a
// stranger must not be able to write one that looks like it is from Oakwhistle.
export function ownerAlertText(event, business) {
  const who = whoAlert(event.lead);
  switch (event.type) {
    case "booking.created":
      return `New booking: ${who}, ${plain(event.booking.service, 60)} at ${event.booking.slot}${event.booking.address ? `, ${plain(event.booking.address, 120)}` : ""}. (${business.name} Oakwhistle)`;
    case "booking.updated":
      return `Address for ${who}'s visit (${event.booking.slot}): ${plain(event.booking.address, 120)}`;
    case "lead.needs_human":
      return `Needs you: ${who}. Reason: ${plainReason(event.reason) || "asked for a person"}. Please call them.`;
    case "lead.not_a_fit":
      return `Not a fit: ${who}. Reason: ${plainReason(event.reason) || "n/a"}.`;
    default:
      return null;
  }
}
