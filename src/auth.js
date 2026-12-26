// Who is asking: the operator (ADMIN_TOKEN, sees every business), the owner of one business (the key
// in the link he was sent), or nobody. Both are read from the Authorization header only: an address
// ends up in logs, bookmarks and screenshots.
import crypto from "node:crypto";
import { ConflictError, ValidationError } from "./leads.js";

export const isProduction = (env) => env.NODE_ENV === "production" || Boolean(env.RENDER);

export const LONG_PASSWORD = 20; // characters
const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest();
const sameHash = (hash, hex) => {
  const saved = Buffer.from(String(hex || ""), "hex");
  return saved.length === hash.length && crypto.timingSafeEqual(hash, saved);
};

// Returns {role: "operator"}, {role: "owner"} or {refused: [status, message]}.
// businessId: null on routes that belong to no single business; an owner key opens none of those.
// store: that business's view of the store. guesses: {spent(), add()}, the wrong tries of this visitor.
export function authorize(req, businessId, env, store, guesses = null) {
  const given = String(req.headers.authorization || "").replace(/^Bearer /i, "").trim();
  const wrong = [401, "unauthorized"];
  if (given) {
    // Looked at before the limit: a 32-byte key can't be guessed, and this way a stranger on the
    // same network who uses up the tries never locks the owner out.
    if (businessId && store?.businessId === businessId && sameHash(sha256(given), store.settings().ownerKey?.hash)) return { role: "owner" };
    // The same goes for a long password. A short one could be guessed, so there the limit comes first.
    const isRight = Boolean(env.ADMIN_TOKEN) && crypto.timingSafeEqual(sha256(given), sha256(env.ADMIN_TOKEN));
    if (isRight && env.ADMIN_TOKEN.length >= LONG_PASSWORD) return { role: "operator" };
    if (guesses?.spent()) return { refused: [429, "Too many wrong tries. Please wait 10 minutes."] };
    if (isRight) return { role: "operator" };
    guesses?.add();
    return { refused: !env.ADMIN_TOKEN && !businessId ? notSetUp : wrong };
  }
  return { refused: env.ADMIN_TOKEN ? wrong : notSetUp }; // on your own computer start() in server.js makes one up
}
const notSetUp = [503, "Set ADMIN_TOKEN to use the dashboard"];

// What the operator may know about a business's owner link. The key itself isn't kept anywhere.
export function ownerLink(store) {
  const saved = store.settings().ownerKey;
  return { exists: Boolean(saved), createdAt: saved?.createdAt || null };
}

// action: "create" (refused when there is one already, so nobody's link stops working by accident),
// "replace" or "remove". A new key is in this answer and never shown again.
export function changeOwnerLink(store, action, now = new Date()) {
  if (action === "remove") {
    store.allOrNothing(() => store.updateSettings({ ownerKey: undefined }));
    console.log(`[security] owner link removed: ${store.businessId}`);
    return ownerLink(store);
  }
  if (!["create", "replace"].includes(action)) throw new ValidationError('"action" must be "create", "replace" or "remove".');
  if (action === "create" && ownerLink(store).exists) throw new ConflictError("There is already a link. Replace it to get a new one.");
  const key = crypto.randomBytes(32).toString("base64url");
  store.allOrNothing(() => store.updateSettings({ ownerKey: { hash: sha256(key).toString("hex"), createdAt: now.toISOString() } }));
  console.log(`[security] owner link ${action}d: ${store.businessId}`);
  return { ...ownerLink(store), key };
}
