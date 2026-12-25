// Builds the parts of the pages. Text is always added as text, so nothing a
// customer types can become part of the page.
export const $ = (id) => document.getElementById(id);

// el("p", { class: "muted" }, "Hello ", el("strong", {}, name))
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return node;
}

const PILL = { Booked: " booked", "Needs you": " needs" };
export const pill = (word) => el("span", { class: `pill${PILL[word] || ""}` }, word);

// The second tap of a double tap must not reach a button that came under the finger after the first one.
// drawn: where each button was before and after a change on the page, as a Map of name -> top in pixels.
// ignores: whether a tap on this button is too soon after it appeared or moved.
export function tapGuard(ms = 700) {
  const movedAt = new Map();
  return {
    drawn(before, after, now) {
      for (const [name, top] of after) if (!(Math.abs(before.get(name) - top) < 10)) movedAt.set(name, now);
    },
    ignores: (name, now) => now - movedAt.get(name) < ms,
  };
}

// A saved word or key. Some phones refuse storage in private mode; the page then works until it is closed.
export const saved = (storage) => ({
  get: (name) => { try { return window[storage].getItem(name); } catch { return null; } },
  set: (name, value) => { try { window[storage].setItem(name, value); } catch { /* kept in memory only */ } },
  remove: (name) => { try { window[storage].removeItem(name); } catch { /* nothing was saved */ } },
});

// Answers the JSON (or the file itself, with asFile), or throws an error whose status is the HTTP status (0: no connection).
export async function call(path, { key, body, wait = 15_000, asFile = false } = {}) {
  let r;
  try {
    r = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout?.(wait),
    });
  } catch { throw Object.assign(new Error("no connection"), { status: 0 }); }
  const data = await (asFile && r.ok ? r.blob() : r.json()).catch(() => null);
  if (!r.ok || data === null) throw Object.assign(new Error(data?.error || `error ${r.status}`), { status: r.ok ? 502 : r.status });
  return data;
}
