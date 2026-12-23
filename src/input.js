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
    if (value !== undefined) fields[key] = value.trim().slice(0, cap);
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
