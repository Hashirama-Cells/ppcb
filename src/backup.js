// A copy of what Oakwhistle has saved, and deleting for good. Only the operator can do either (see server.js).
import crypto from "node:crypto";
import { ConflictError, NotFoundError, ValidationError } from "./leads.js";
import { formatSlot, localParts } from "./scheduling.js";
import { normalizePhone } from "./sms.js";
import { EVERYTHING, withNewIds } from "./store.js";
import { countsHere, isActiveBooking, isOnlyBlock, leadName, openHandoffs } from "./tools.js";

// What would open something: the owner's link and the alert channel. Both are made again after a restore.
const LEFT_OUT = ["ownerKey", "phoneAlerts"];
const NOTE = "Made by Oakwhistle. Holds customers' names, phone numbers, addresses and messages: keep it private. Owner links and phone alert channels are left out, so after a restore they must be made again.";
const LONGEST_NAME = 60; // to type

// ---- the copy

// Everything, in a file Oakwhistle can start from, or what belongs to one business. business: that one, if it is running.
export function backupOf(store, businessId = null, business = null, now = new Date()) {
  const { leads, bookings, settings, ...rest } = store.data;
  const isIn = (id) => !businessId || id === businessId;
  const mine = (r) => isIn(store.ownerOf(r));
  // The part of one business goes to the client: his customers, without those who only tried it out before he had it.
  const his = { demo: business ? business.demo === true : !leads.some((l) => mine(l) && !l.demo) };
  const isWanted = (r) => mine(r) && (!businessId || countsHere(his, r));
  const named = (r) => (businessId ? { ...r, businessId } : r);
  return {
    ...(!businessId && rest),
    backup: { madeAt: now.toISOString(), of: businessId || EVERYTHING, note: NOTE },
    ...withNewIds({ leads: leads.filter(isWanted).map(named), bookings: bookings.filter(isWanted).map(named) }),
    settings: Object.fromEntries(Object.entries(settings).filter(([id]) => isIn(id))
      .map(([id, kept]) => [id, Object.fromEntries(Object.entries(kept || {}).filter(([key]) => !LEFT_OUT.includes(key)))])),
  };
}

// Businesses that are gone from config/ and still have something saved here. running: ids of those that are not.
// skipped: files that couldn't be used. Any of them may be the file of a business that looks gone, so then none is.
export function endedBusinesses(store, running, skipped = []) {
  if (skipped.length) return [];
  const { leads, bookings, settings } = store.data;
  const left = leads.filter((l) => !isOnlyBlock(l));
  const ids = new Set([...[...left, ...bookings].map((r) => store.ownerOf(r)), ...Object.keys(settings)]);
  return [...ids].filter((id) => id && !running.has(id)).sort().map((id) => ({
    id, requests: left.filter((l) => store.ownerOf(l) === id).length, visits: bookings.filter((b) => store.ownerOf(b) === id).length,
  }));
}

// ---- deleting

const phoneOf = (lead) => lead.phoneE164 || normalizePhone(lead.phone);

// Letters and digits only, so that a phone's capitals, spaces and accents don't matter.
const plain = (text) => String(text || "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const toType = (...names) => [...names, "delete"].map((n) => String(n || "").trim()).find((n) => plain(n) && n.length <= LONGEST_NAME);

// A phone that said STOP stays blocked. Oakwhistle reads that from the newest conversation held from the phone itself, so
// an empty one with the number and nothing else takes its place. Older versions understand it too. Trials were never texted.
function blocksFor(leads, now) {
  const newest = new Map();
  for (const l of [...leads].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (l.phoneProven && !l.demo && phoneOf(l) && !newest.has(phoneOf(l))) newest.set(phoneOf(l), l);
  }
  return [...newest].filter(([, l]) => l.status === "opted_out").map(([phone, { businessId }]) => ({
    id: crypto.randomUUID(), businessId, onlyBlock: true, phoneProven: true, phone, phoneE164: phone, status: "opted_out", statusReason: "asked to stop",
    name: "", email: "", service: "", address: "", message: "", source: "sms", smsConsent: false, demo: false,
    createdAt: now.toISOString(), firstResponseMs: null, transcript: [], apiMessages: [],
  }));
}

// What is shown before anything goes. check: changes with a new request or visit, and when one starts to need him, so
// nobody deletes what he hasn't seen. One more message doesn't change it, or somebody who keeps writing could go on forever.
function whatGoes({ leads, bookings, settings = {} }, { type, blocks, now, timezone = "UTC" }) {
  const today = localParts(now, timezone).date;
  const requests = leads.filter((l) => !isOnlyBlock(l)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const state = [leads.map((l) => [l.id, l.name, openHandoffs(l).length > 0]), bookings.map((b) => [b.id, b.cancelledAt]), type];
  return {
    type,
    requests: requests.map(({ name, service, createdAt }) => ({ name, service, createdAt })),
    visits: bookings.length,
    coming: bookings.filter((b) => isActiveBooking(b) && b.slot.slice(0, 10) >= today).sort((a, b) => a.slot.localeCompare(b.slot))
      .map((b) => ({ when: formatSlot(b.slot), name: leads.find((l) => l.id === b.leadId)?.name || "" })),
    blocked: blocks.length,
    hasLink: Boolean(settings.ownerKey), hasAlerts: Boolean(settings.phoneAlerts),
    check: crypto.createHash("sha256").update(JSON.stringify(state)).digest("hex").slice(0, 16),
  };
}

// service: the running one, if there is one. An answer that is still being written would be saved after all.
function remove(store, service, things, seen, { name, check }, { blocks, isTheirs }) {
  if (check !== seen.check) throw new ConflictError("Something changed since you opened this. Please look again.");
  if (plain(name) !== plain(seen.type)) throw new ValidationError("That is not the name. Nothing was deleted.");
  if (service?.isAnswering(isTheirs)) throw new ConflictError("Oakwhistle is answering a message right now. Please try again in a minute.");
  store.erase({ ...things, blocks });
  service?.forget(isTheirs);
}

// One request and everything under the same phone number. action: "show" says what will go, "delete" does it.
export function deleteCustomer(store, service, { leadId, action, name, check }, now = new Date()) {
  const { business } = service;
  const mine = store.data.leads.filter((l) => store.ownerOf(l) === business.id);
  const lead = mine.find((l) => leadName(l.id) === leadId);
  if (!lead) throw new NotFoundError("That request isn't there any more.");
  const phone = phoneOf(lead);
  const isTheirs = (l) => l === lead || Boolean(phone && phoneOf(l) === phone);
  const leads = mine.filter(isTheirs);
  const ids = new Set(leads.map((l) => l.id));
  const things = { leads, bookings: store.data.bookings.filter((b) => ids.has(b.leadId)) };
  const blocks = blocksFor(leads, now);
  const seen = { ...whatGoes(things, { type: toType(lead.name, lead.phone), blocks, now, timezone: business.timezone }), hasPhone: Boolean(phone) };
  if (action === "show") return seen;
  remove(store, service, things, seen, { name, check }, { blocks, isTheirs });
  console.log(`[security] a customer was deleted: ${business.id}`);
  return { deleted: true };
}

// All of a business that is a demo or gone from config/. skipped: files that couldn't be used (see endedBusinesses).
export function deleteBusiness(store, { id, service, skipped = [] }, { action, name, check }, now = new Date()) {
  if (!service && skipped.length) throw new ConflictError(`Fix the file ${skipped[0]} first. It may be the file of this business, so nothing can be deleted now.`);
  if (service && service.business.demo !== true) throw new ConflictError("This business is live. Make it a demo or take its file out first.");
  const mine = (r) => store.ownerOf(r) === id;
  const settings = Object.hasOwn(store.data.settings, id) ? store.data.settings[id] : undefined;
  const things = { leads: store.data.leads.filter(mine), bookings: store.data.bookings.filter(mine), settingsOf: id };
  if (!service && !settings && !things.leads.length && !things.bookings.length) throw new NotFoundError("Nothing is saved for this business.");
  const blocks = blocksFor(things.leads, now);
  const seen = whatGoes({ ...things, settings }, { type: toType(service?.business.name, id), blocks, now, timezone: service?.business.timezone });
  if (action === "show") return seen;
  remove(store, service, things, seen, { name, check }, { blocks, isTheirs: () => true });
  console.log(`[security] all data of a business was deleted: ${id}`);
  return { deleted: true };
}
