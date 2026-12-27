// Tiny JSON-file store shared by every business on this server.
// Fine for a demo or a handful of clients; move to SQLite/Postgres before you have many.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { isActiveBooking } from "./tools.js";

// Reads the saved records. A file we can't read stops start-up: starting empty would sooner or
// later save over a client's leads.
function readData(file) {
  const stop = (why) => new DataFileError(`The data file ${file} ${why}, so Oakwhistle did not start. Nothing was changed; restore a good copy, or move the file away to start empty.`);
  let raw;
  try { raw = fs.readFileSync(file, "utf8"); } catch (err) { throw stop(`could not be read (${err.code})`); }
  if (!raw.trim()) throw stop("is empty");
  let data;
  try { data = JSON.parse(raw); } catch { throw stop("is damaged (not valid JSON)"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw stop("does not hold Oakwhistle's records");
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

// The same records under other ids. A request's id opens its customer's chat, so no copy may hold one that is in use.
export function withNewIds({ leads, bookings }) {
  const ids = new Map();
  const fresh = (id) => ids.get(id) ?? ids.set(id, crypto.randomUUID()).get(id);
  const renamed = (r) => ({ ...r, id: fresh(r.id), ...(r.leadId && { leadId: fresh(r.leadId) }), ...(r.continues && { continues: fresh(r.continues) }) });
  return { leads: leads.map(renamed), bookings: bookings.map(renamed) };
}

const TRIAL_BYTES = 500_000; // of trial requests kept for one demo
const LONG_TRIAL = 10_000; // bytes; longer than somebody trying it out gets

const MOST_REST_MS = 1000;
export const EVERYTHING = "everything"; // what a whole backup says it is of (see backup.js)

export class DataFileError extends Error {}

export class Store {
  constructor(file, { defaultBusinessId = null } = {}) {
    this.file = file;
    this.defaultBusinessId = defaultBusinessId; // owner of records saved before multi-business support
    this.data = { leads: [], bookings: [], settings: {} };
    this.saveFailed = null; // why the last save didn't work
    this.together = 0; // requests from customers being worked on right now
    this.writing = null; // the write they are waiting for
    this.saves = 0; // how many worked
    this.undo = null; // what puts everything back, inside allOrNothing
    this.restUntil = 0; // after a long write others get their turn first
    if (file && fs.existsSync(file)) this.data = readData(file);
    if (this.data.backup?.note) { // started from a downloaded copy, which others may have too
      Object.assign(this.data, withNewIds(this.data));
      delete this.data.backup.note;
    }
  }

  // At once, except inside saveTogether.
  save() {
    if (!this.file || this.undo) return;
    if (!this.together) return this.#write();
    this.writing ??= new Promise((done, failed) => setTimeout(() => {
      this.writing = null;
      try { done(this.#write()); } catch (err) { failed(err); }
    }, Math.max(0, this.restUntil - performance.now())));
    this.writing.catch(() => {}); // saved() is where it is dealt with
  }

  // Once everything changed so far is on the disk. After a save that failed it tries again.
  async saved() {
    if (!this.writing && this.saveFailed) this.save();
    await this.writing;
  }

  // Every write is the whole file, and nobody else is served meanwhile. One request changes several things,
  // and many can come in at the same moment: all of that is written once, before any of them is answered.
  async saveTogether(work) {
    this.together++;
    try {
      const result = await work();
      await this.saved();
      return result;
    } finally { this.together--; }
  }

  // Customer data: only this program's own user may read it. On the disk before the old file is replaced,
  // so a power cut leaves one or the other.
  #write() {
    const tmp = `${this.file}.tmp`;
    const started = performance.now();
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
      fs.rmSync(tmp, { force: true }); // one left behind may be open to others
      fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600, flush: true });
      fs.renameSync(tmp, this.file);
      this.saveFailed = null;
      this.saves++;
      this.restUntil = performance.now() + Math.min(MOST_REST_MS, 2 * (performance.now() - started));
    } catch (err) {
      this.saveFailed = err.code || "error";
      try { fs.rmSync(tmp, { force: true }); } catch { /* the folder is gone too */ }
      throw err;
    }
  }

  // What the owner or the operator changes is on the disk when he reads that it worked. When it can't be saved, nothing
  // was changed: a visit he couldn't cancel isn't shown as cancelled.
  allOrNothing(work) {
    const undo = (this.undo = []);
    try {
      const result = work();
      if (undo.length && this.file) this.#write();
      return result;
    } catch (err) {
      for (const putBack of undo.reverse()) putBack();
      throw err;
    } finally { this.undo = null; }
  }
  #patch(record, patch) {
    const old = Object.fromEntries(Object.keys(patch).map((key) => [key, record[key]]));
    this.undo?.push(() => Object.assign(record, old));
    return Object.assign(record, patch);
  }

  // When the last whole backup was made that arrived. A restored one says it about itself.
  lastBackup() {
    const { madeAt, of } = this.data.backup || {};
    return of === EVERYTHING && Date.parse(madeAt) ? madeAt : null;
  }
  backedUp(at) {
    if (Date.parse(this.lastBackup()) >= at.getTime()) return; // a newer one arrived meanwhile
    this.data.backup = { madeAt: at.toISOString(), of: EVERYTHING };
    try { this.save(); } catch { /* with a full disk the copy matters most; the checklist shows it */ }
  }

  // Deletes for good (see backup.js), and puts blocks in their place. On the disk at once. If that fails, nothing was changed.
  erase({ leads, bookings, settingsOf = null, blocks = [] }) {
    const before = { ...this.data };
    const without = (list, gone) => { const set = new Set(gone); return list.filter((r) => !set.has(r)); };
    this.data.leads = [...without(this.data.leads, leads), ...blocks];
    this.data.bookings = without(this.data.bookings, bookings);
    this.data.settings = Object.fromEntries(Object.entries(this.data.settings).filter(([id]) => id !== settingsOf));
    try { if (this.file) this.#write(); } catch (err) { Object.assign(this.data, before); throw err; }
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
    this.#patch(lead, patch);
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
      saved: () => store.saved(),
      saveTogether: (work) => store.saveTogether(work),
      allOrNothing: (work) => store.allOrNothing(work),
      saveFailed: () => store.saveFailed,
      saves: () => store.saves,
      updateLead: (id, patch) => (this.getLeadFor(businessId, id) ? store.updateLead(id, patch) : null),
      getLead: (id) => this.getLeadFor(businessId, id),

      // What is kept about the business itself, apart from its file in config/: its owner
      // link and its days off.
      settings: () => (Object.hasOwn(store.data.settings, businessId) && store.data.settings[businessId]) || {},
      updateSettings(patch) {
        const old = store.data.settings;
        store.undo?.push(() => { store.data.settings = old; });
        store.data.settings = { ...old, [businessId]: { ...this.settings(), ...patch } };
        store.save();
      },

      createLead(fields) {
        return this.addLead(this.draftLead(fields));
      },

      // One that isn't kept yet.
      draftLead({ name, phone, email, address, service, message, source, smsConsent, demo = false, phoneE164 = null, extra = null }) {
        const clip = (v, n) => String(v || "").trim().slice(0, n).toWellFormed();
        return {
          id: crypto.randomUUID(),
          businessId,
          name: clip(name, 100),
          phone: clip(phone, 40),
          phoneE164,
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
          ...(extra && { extra }), // over a daily limit: "visitor", "busy" or "phone" (see leads.js)
        };
      },

      addLead(lead) {
        store.data.leads.push(lead);
        if (lead.demo) this.trimTrials(lead);
        store.save();
        return lead;
      },

      // Takes back a request that could not be saved, with a visit booked in it.
      removeLead(id) {
        store.data.leads = store.data.leads.filter((l) => !(mine(l) && l.id === id));
        store.data.bookings = store.data.bookings.filter((b) => !(mine(b) && b.leadId === id));
      },

      // Strangers can fill a demo all day, and the paying clients share this file with it. So past a size of
      // some hundred conversations the oldest trial requests go, with their visits. Customers are never touched.
      // Overlong ones go first: a few of those from one sender must not push out everybody else's.
      // current: the one being answered now, which stays.
      trimTrials(current = null) {
        const size = (l) => Buffer.byteLength(JSON.stringify(l));
        let room = TRIAL_BYTES - (current ? size(current) : 0);
        const trials = store.data.leads.filter((l) => mine(l) && l.demo === true && l !== current).reverse() // newest first
          .map((l) => ({ id: l.id, bytes: size(l) }));
        const byWorth = [...trials.filter((l) => l.bytes <= LONG_TRIAL), ...trials.filter((l) => l.bytes > LONG_TRIAL)];
        const gone = new Set(byWorth.filter((l) => (room -= l.bytes) < 0).map((l) => l.id));
        if (!gone.size) return;
        store.data.leads = store.data.leads.filter((l) => !gone.has(l.id));
        store.data.bookings = store.data.bookings.filter((b) => !(b.demo === true && gone.has(b.leadId)));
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
        store.#patch(booking, patch);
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
