// Strangers can post anything to the public routes. Only the fields listed here get through,
// and only as text of a sensible length.
import { ValidationError } from "./leads.js";

export const FIELD_CAPS = { name: 100, phone: 40, email: 200, address: 300, service: 100, source: 60, message: 2000 };

const given = (body, key) => (Object.hasOwn(body, key) ? body[key] ?? undefined : undefined);

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ValidationError("Send the fields as one JSON object.");
}

function text(body, key) {
  const value = given(body, key);
  if (value !== undefined && typeof value !== "string") throw new ValidationError(`"${key}" must be text.`);
  // Control characters have no use here; line breaks and tabs do.
  return value?.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
}

// The fields of a new lead. Anything not on the list is dropped.
export function leadFields(body) {
  requireObject(body);
  const fields = {};
  for (const [key, cap] of Object.entries(FIELD_CAPS)) {
    const value = text(body, key);
    if (value !== undefined) fields[key] = value.trim().slice(0, cap).toWellFormed(); // the cut may go through an emoji
  }
  const consent = given(body, "smsConsent");
  if (consent !== undefined && !["string", "boolean"].includes(typeof consent)) throw new ValidationError('"smsConsent" must be true or false.');
  fields.smsConsent = consent === true || consent === "true" || consent === "on";
  return fields;
}

export function messageText(body) {
  requireObject(body);
  return text(body, "text");
}

// What the owner's page sends for "Handled" and "Undo".
export function handledFields(body) {
  requireObject(body);
  const handoffs = given(body, "handoffs");
  const undo = given(body, "undo") ?? false;
  const leadId = text(body, "leadId");
  const seen = text(body, "seen");
  if (!leadId) throw new ValidationError('"leadId" is missing.');
  if (!Array.isArray(handoffs) || !handoffs.length || handoffs.length > 50 || !handoffs.every((h) => typeof h === "string")) throw new ValidationError('"handoffs" must list the names of what was dealt with.');
  if (typeof undo !== "boolean") throw new ValidationError('"undo" must be true or false.');
  return { leadId, handoffs, seen, undo };
}

// A date that exists, written "2026-11-13".
const isDate = (day) => /^\d{4}-\d\d-\d\d$/.test(day || "") && !Number.isNaN(Date.parse(`${day}T12:00:00Z`)) && new Date(`${day}T12:00:00Z`).toISOString().startsWith(day);

// Days off: {action, from, to}. Without a last day it is one day.
export function dayOffFields(body) {
  requireObject(body);
  const action = text(body, "action");
  const from = text(body, "from");
  const to = text(body, "to") || from;
  if (!["block", "remove"].includes(action)) throw new ValidationError('"action" must be "block" or "remove".');
  if (!isDate(from) || !isDate(to)) throw new ValidationError("Please pick a day from the calendar.");
  if (to < from) throw new ValidationError("The last day is before the first day.");
  return { action, from, to };
}

// What the owner does with one visit: {id, action}.
export function visitFields(body) {
  requireObject(body);
  const id = text(body, "id");
  const action = text(body, "action");
  if (!id) throw new ValidationError('"id" is missing.');
  if (!["cancel", "undo", "called", "uncalled"].includes(action)) throw new ValidationError('"action" must be "cancel", "undo", "called" or "uncalled".');
  return { id, action };
}

export function linkAction(body) {
  requireObject(body);
  return text(body, "action");
}
