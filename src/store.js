// Tiny JSON-file store shared by every business on this server.
// Fine for a demo or a handful of clients; move to SQLite/Postgres before you have many.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { isActiveBooking } from "./tools.js";

// Reads the saved records. A file we can't read stops start-up: starting empty would sooner or
// later save over a client's leads.
function readData(file) {
  const stop = (why) => new DataFileError(`The data file ${file} ${why}, so LeadBot did not start. Nothing was changed; restore a good copy, or move the file away to start empty.`);
  let raw;
  try { raw = fs.readFileSync(file, "utf8"); } catch (err) { throw stop(`could not be read (${err.code})`); }
  if (!raw.trim()) throw stop("is empty");
  let data;
  try { data = JSON.parse(raw); } catch { throw stop("is damaged (not valid JSON)"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw stop("does not hold LeadBot's records");
  for (const list of ["leads", "bookings"]) {
    data[list] ??= [];
    if (!Array.isArray(data[list])) throw stop(`has a "${list}" entry that is not a list`);
  }
  data.settings ??= {}; // files from before owner links don't have it
  if (typeof data.settings !== "object" || Array.isArray(data.settings)) throw stop('has a "settings" entry that makes no sense');
  return data;
}

// How the reasons saved before hand-offs were kept read.
const OLD_REASONS = [
  [/^possible emergency/, "emergency"], [/^asked to talk to a person/, "person"], [/^wants to cancel or reschedule/, "reschedule"], [/^customer asked/, "question"],
  [/^(?:none of the open times work|no open slots)/, "no_times"], [/^long conversation/, "long"], [/^model declined/, "ai_declined"],
];

export class DataFileError extends Error {}

export class Store {
  constructor(file, { defaultBusinessId = null } = {}) {
    this.file = file;
    this.defaultBusinessId = defaultBusinessId; // owner of records saved before multi-business support
    this.data = { leads: [], bookings: [], settings: {} };
    if (file && fs.existsSync(file)) this.data = readData(file);
  }

  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  ownerOf(record) {
    return record.businessId ?? this.defaultBusinessId;
  }

  getLead(id) {
    return this.data.leads.find((l) => l.id === id) || null;
  }

  updateLead(id, patch) {
    const lead = this.getLead(id);
    if (!lead) return null;
    Object.assign(lead, patch);
    this.save();
    return lead;
  }

  // A view of the store limited to one business. The agent and LeadService only ever see this.
  forBusiness(businessId) {
    const store = this;
    const mine = (r) => store.ownerOf(r) === businessId;
    return {
      businessId,
      save: () => store.save(),
      updateLead: (id, patch) => (this.getLeadFor(businessId, id) ? store.updateLead(id, patch) : null),
      getLead: (id) => this.getLeadFor(businessId, id),

      // What is kept about the business itself, apart from its file in config/: its owner
      // link and its days off.
      settings: () => (Object.hasOwn(store.data.settings, businessId) && store.data.settings[businessId]) || {},
      updateSettings(patch) {
        store.data.settings[businessId] = { ...this.settings(), ...patch };
        store.save();
      },

      createLead({ name, phone, email, address, service, message, source, smsConsent, demo = false }) {
        const clip = (v, n) => String(v || "").trim().slice(0, n).toWellFormed();
        const lead = {
          id: crypto.randomUUID(),
          businessId,
          name: clip(name, 100),
          phone: clip(phone, 40),
          email: clip(email, 200),
          service: clip(service, 100),
          address: clip(address, 300),
          message: clip(message, 2000),
          source: clip(source, 60) || "web-form",
          smsConsent: smsConsent === true || smsConsent === "true" || smsConsent === "on",
          status: "new",
          demo, // someone trying the assistant out, not a customer
          createdAt: new Date().toISOString(),
          firstResponseMs: null,
          transcript: [], // [{role: "lead"|"agent", text, at}]
          apiMessages: [], // raw Claude conversation, kept append-only
        };
        store.data.leads.push(lead);
        store.save();
        return lead;
      },

      // While a business is still a demo, everything it holds is a trial. Records saved before they
      // carried a mark get one now, so they don't turn into customers when it goes live.
      markTrials() {
        const unmarked = [...store.data.leads, ...store.data.bookings].filter((r) => mine(r) && r.demo === undefined);
        for (const r of unmarked) r.demo = true;
        if (unmarked.length) store.save();
      },

      // Leads that needed a person before hand-offs were kept have only a status, and booking or
      // declining would wipe that. Give each one the hand-off it would have had.
      markHandoffs() {
        const old = store.data.leads.filter((l) => mine(l) && l.status === "needs_human" && !l.handoffs);
        for (const l of old) {
          const reason = l.statusReason || "needs a person";
          const kind = OLD_REASONS.find(([rx]) => rx.test(reason))?.[1] || "other";
          l.handoffs = [{ at: l.transcript?.at(-1)?.at || l.createdAt, kind, reason }];
        }
        if (old.length) store.save();
      },

      listLeads() {
        return store.data.leads.filter(mine).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      // demo: made while trying the assistant out. It never takes a time from a real customer, and the
      // same time can be booked again later (see openSlots in tools.js).
      addBooking({ leadId, slot, service, notes, at = new Date(), demo = false }) {
        if (!demo && this.bookedSlots().has(slot)) {
          throw new Error(`Slot ${slot} is already booked`);
        }
        const booking = { id: crypto.randomUUID(), businessId, leadId, slot, service, notes: notes || "", createdAt: at.toISOString(), demo };
        store.data.bookings.push(booking);
        store.save();
        return booking;
      },

      updateBooking(id, patch) {
        const booking = store.data.bookings.find((b) => b.id === id && mine(b));
        if (!booking) return null;
        Object.assign(booking, patch);
        store.save();
        return booking;
      },

      listBookings() {
        return store.data.bookings.filter(mine).sort((a, b) => a.slot.localeCompare(b.slot));
      },

      // Times real customers hold. A visit that was called off gives its time back.
      bookedSlots() {
        return new Set(store.data.bookings.filter((b) => mine(b) && !b.demo && isActiveBooking(b)).map((b) => b.slot));
      },
    };
  }

  getLeadFor(businessId, id) {
    const lead = this.getLead(id);
    return lead && this.ownerOf(lead) === businessId ? lead : null;
  }
}
