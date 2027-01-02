// What the game remembers on this phone, and the days. Nothing is sent anywhere.
const Save = (() => {
  "use strict";
  const KEY = "wildfifty", DAY_ONE = Date.UTC(2027, 0, 1);

  const fresh = () => ({ v: 1, sound: true, runs: 0, boards: {}, days: {}, hints: {} });
  const count = (v, most) => (Number.isInteger(v) && v >= 0 && v <= most ? v : null);

  // Takes only what makes sense from whatever was stored.
  function clean(raw) {
    const s = fresh();
    if (!raw || typeof raw !== "object" || raw.v !== 1) return s;
    s.sound = raw.sound !== false;
    s.runs = count(raw.runs, 1e9) || 0;
    for (const [n, best] of Object.entries(raw.boards || {})) if (/^[1-9]\d{0,4}$/.test(n) && count(best, 50) !== null) s.boards[n] = best;
    for (const [d, r] of Object.entries(raw.days || {})) if (/^-?\d{1,6}$/.test(d) && Array.isArray(r) && count(r[0], 50) !== null && count(r[1], 50) !== null) s.days[d] = [r[0], Math.max(r[0], r[1])];
    for (const k of Object.keys(raw.hints || {})) s.hints[k] = true;
    return s;
  }
  function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return fresh(); } }
  function store(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode: play on */ } }

  // Days are numbered from 1 January 2027, by the calendar on the phone.
  const today = (now = new Date()) => Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - DAY_ONE) / 864e5);
  const dayText = (day) => new Date(DAY_ONE + day * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

  // Days in a row, up to today or yesterday. One missed day in seven is forgiven.
  function streak(days, now) {
    let n = 0, at = now, since = 7;
    if (!days[at]) at--;
    while (true) {
      if (days[at]) { n++; since++; at--; }
      else if (since >= 7 && days[at - 1]) { since = 0; at--; }
      else return n;
    }
  }

  // Writes down a finished run. Returns what was new about it.
  function finish(s, run) {
    s.runs++;
    if (run.day !== undefined) {
      const had = s.days[run.day];
      s.days[run.day] = had ? [had[0], Math.max(had[1], run.wins)] : [run.wins, run.wins];
      return { first: !had, best: !had || run.wins > had[1], before: had ? had[1] : null };
    }
    const had = s.boards[run.number];
    s.boards[run.number] = Math.max(had === undefined ? 0 : had, run.wins);
    return { first: had === undefined, best: had === undefined || run.wins > had, before: had === undefined ? null : had };
  }
  // The lowest numbered board that has not been played yet.
  function next(s) { let n = 1; while (s.boards[n] !== undefined) n++; return n; }

  return { fresh, clean, load, store, today, dayText, streak, finish, next };
})();
if (typeof module !== "undefined") module.exports = Save;
