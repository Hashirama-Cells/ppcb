// The rules, the boards and the proof that every board can be won 50 to 0. No dice anywhere: a board is
// worked out from its name, so it is the same on every phone, and a team always gets the same record on it.
const Rules = (() => {
  "use strict";
  const zoo = typeof Zoo !== "undefined" ? Zoo : require("./animals.js");
  const GROUNDS = ["land", "water", "sky"], WEATHER = ["clear", "night", "snow"];
  const SPINS = 5, CHOICES = 4, ROUNDS = 10, RIVALS = 5, FIGHTS = ROUNDS * RIVALS;
  const PACK = 2, PACK_SIZE = 3, LONER = 2, VENOM = 6, NIGHT = 6, SNOW = 6, MIMIC_LESS = 1;

  // ---------------------------------------------------------------- one team

  // How strong animal k of the team is on ground g. Giants in the other team wake up Venom.
  function strength(team, k, g, weather, foeGiant) {
    const a = team[k];
    let v = a.n[g];
    if (!v) return 0;
    if (a.trait === "mimic") { for (let j = 0; j < team.length; j++) if (j !== k && team[j].n[g] - MIMIC_LESS > v) v = team[j].n[g] - MIMIC_LESS; }
    else if (a.trait === "pack") { let packs = 0; for (const b of team) if (b.trait === "pack") packs++; if (packs === PACK_SIZE) v += PACK; }
    else if (a.trait === "loner") { let others = 0; for (let j = 0; j < team.length; j++) if (j !== k && team[j].trait === "loner") others++; if (!others) v += LONER; }
    else if (a.trait === "venom") { if (foeGiant) v += VENOM; }
    else if (a.trait === "night") { if (weather === 1) v += NIGHT; }
    else if (a.trait === "snow") { if (weather === 2) v += SNOW; }
    return v;
  }
  function total(team, g, weather, foeGiant) {
    let sum = 0;
    for (let k = 0; k < team.length; k++) sum += strength(team, k, g, weather, foeGiant);
    return sum;
  }
  const hasGiant = (team) => team.some((a) => a.trait === "giant");

  // Totals on all three grounds in parts, so that many fights can be checked at once:
  // out[g * 4] in clear weather, then what night, snow and a giant on the other side would add.
  function parts(team, out) {
    let packs = 0, loners = 0;
    for (const a of team) { if (a.trait === "pack") packs++; else if (a.trait === "loner") loners++; }
    for (let g = 0; g < 3; g++) {
      let base = 0, night = 0, snow = 0, venom = 0, best = 0, second = 0;
      for (const a of team) { const v = a.n[g]; if (v > best) { second = best; best = v; } else if (v > second) second = v; }
      for (const a of team) {
        const v = a.n[g];
        if (!v) continue;
        base += v;
        switch (a.trait) {
          case "pack": if (packs === PACK_SIZE) base += PACK; break;
          case "loner": if (loners === 1) base += LONER; break;
          case "mimic": { const top = (v === best ? second : best) - MIMIC_LESS; if (top > v) base += top - v; break; }
          case "night": night += NIGHT; break;
          case "snow": snow += SNOW; break;
          case "venom": venom += VENOM; break;
        }
      }
      out[g * 4] = base; out[g * 4 + 1] = night; out[g * 4 + 2] = snow; out[g * 4 + 3] = venom;
    }
    return out;
  }

  // ---------------------------------------------------------------- fights

  // One round: the team's strength there, and the five rivals from weakest to strongest. Ties go to the player.
  function playRound(round, team) {
    const mine = total(team, round.ground, round.weather, round.giant), big = hasGiant(team);
    const fights = round.rivals.map((r) => { const theirs = total(r.team, round.ground, round.weather, big); return { rival: r.team, theirs, win: mine >= theirs }; }).sort((a, b) => a.theirs - b.theirs);
    return { mine, fights, wins: fights.filter((f) => f.win).length };
  }
  function play(board, team) {
    const rounds = board.rounds.map((r) => playRound(r, team));
    return { rounds, wins: rounds.reduce((n, r) => n + r.wins, 0) };
  }

  // The same count, many times faster: one table per round says how many of its rivals a total beats.
  const MOST = 127, scratch = new Int16Array(12);
  function tables(rounds) {
    return rounds.map((r) => {
      const won = [new Uint8Array(MOST + 1), new Uint8Array(MOST + 1)];
      for (const rival of r.rivals) for (let big = 0; big < 2; big++) for (let v = rival.need[big]; v <= MOST; v++) won[big][v]++;
      return { at: r.ground * 4, weather: r.weather, giant: r.giant, won };
    });
  }
  function quickWins(kinds, team) {
    const p = parts(team, scratch), big = hasGiant(team) ? 1 : 0;
    let wins = 0;
    for (const k of kinds) wins += k.won[big][p[k.at] + (k.weather ? p[k.at + k.weather] : 0) + (k.giant ? p[k.at + 3] : 0)];
    return wins;
  }

  // ---------------------------------------------------------------- every team that can be drafted

  // Calls visit(team, rerolls) for each draft with at most `most` spins changed. A spin can be changed once.
  function everyDraft(spins, others, most, visit) {
    const team = new Array(SPINS);
    (function pick(k, used) {
      if (k === SPINS) { visit(team, used); return; }
      for (const a of spins[k].animals) { team[k] = a; pick(k + 1, used); }
      if (used < most) for (const a of others[k].animals) { team[k] = a; pick(k + 1, used + 1); }
    })(0, 0);
  }

  // ---------------------------------------------------------------- boards

  function seedOf(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function source(seed) {
    let a = seed >>> 0;
    const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const below = (n) => Math.floor(next() * n), between = (a, b) => a + below(b - a + 1);
    const shuffle = (list) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i--) { const j = below(i + 1), t = l[i]; l[i] = l[j]; l[j] = t; } return l; };
    return { next, below, between, shuffle };
  }

  // How a board is shaped: how many of the ten rounds are on land, in water and in the sky, at night, in the
  // snow, and against teams with a Giant. Every day has a theme, so the best animals change.
  const THEMES = [
    { id: "mixed", name: "Mixed bag", scene: "savanna", grounds: [4, 3, 3], night: 2, snow: 2, giant: 4 },
    { id: "night", name: "Long night", scene: "city", grounds: [4, 3, 3], night: 6, snow: 0, giant: 3 },
    { id: "snow", name: "Deep freeze", scene: "poles", grounds: [4, 3, 3], night: 0, snow: 6, giant: 3 },
    { id: "giants", name: "Giants everywhere", scene: "dinosaurs", grounds: [4, 3, 3], night: 1, snow: 1, giant: 7 },
    { id: "tide", name: "High tide", scene: "ocean", grounds: [3, 5, 2], night: 2, snow: 1, giant: 3 },
    { id: "skies", name: "Open skies", scene: "mountains", grounds: [3, 2, 5], night: 2, snow: 1, giant: 3 },
    { id: "dry", name: "Dry season", scene: "desert", grounds: [6, 2, 2], night: 2, snow: 1, giant: 4 },
  ];
  // The first board: every rule at its plainest.
  const FIRST = { id: "first", name: "First day out", scene: "savanna", grounds: [4, 3, 3], night: 0, snow: 0, giant: 0 };
  const SECOND = { id: "second", name: "Change of weather", scene: "forest", grounds: [4, 3, 3], night: 3, snow: 2, giant: 0 };
  // ease, hard: the weakest and strongest rival as a share of the champion. spread: how far apart they are in a round.
  const TUNE = { ease: 0.62, hard: 0.86, spread: 0.42, mean: [17, 31], fair: [10, 140] };

  function attempt(rng, options) {
    const t = Object.assign({}, TUNE, options), theme = t.theme;
    const places = rng.shuffle(zoo.PLACES).slice(0, SPINS * 2);
    const sets = places.map((p) => ({ place: p, animals: rng.shuffle(p.animals).slice(0, CHOICES) }));
    const spins = sets.slice(0, SPINS), others = sets.slice(SPINS);

    // the ten rounds, before anyone is in them: never the same ground three times running
    let grounds;
    do grounds = rng.shuffle([0, 1, 2].flatMap((g) => new Array(theme.grounds[g]).fill(g)));
    while (grounds.some((g, i) => i > 1 && g === grounds[i - 1] && g === grounds[i - 2]));
    const rounds = grounds.map((ground) => ({ ground, weather: 0, giant: false, rivals: [] }));
    rng.shuffle(rounds).forEach((r, k) => { r.weather = k < theme.night ? 1 : k < theme.night + theme.snow ? 2 : 0; });
    rng.shuffle(rounds).forEach((r, k) => { r.giant = k < theme.giant; });

    // the champion: the best all-round draft that needs at most one change of spin
    const contexts = new Map();
    for (const r of rounds) { const key = r.ground * 6 + r.weather * 2 + (r.giant ? 1 : 0); contexts.set(key, (contexts.get(key) || 0) + 1); }
    const keys = [...contexts.keys()], top = new Array(18).fill(1), p = new Int16Array(12);
    const at = (key) => { const g = Math.floor(key / 6), w = Math.floor((key % 6) / 2); return p[g * 4] + (w ? p[g * 4 + w] : 0) + (key % 2 ? p[g * 4 + 3] : 0); };
    everyDraft(spins, others, 1, (team) => { parts(team, p); for (const k of keys) { const v = at(k); if (v > top[k]) top[k] = v; } });
    let champion = null, bestScore = -1;
    everyDraft(spins, others, 1, (team, used) => {
      parts(team, p);
      let score = 0;
      for (const k of keys) { const r = at(k) / top[k]; score += contexts.get(k) * r * (2 - r); }
      if (score > bestScore) { bestScore = score; champion = { team: team.slice(), used }; }
    });

    // the rivals: each round climbs, and later rounds climb higher, but nobody is stronger than the champion
    const bigChamp = hasGiant(champion.team);
    rounds.forEach((r, i) => {
      const cap = total(champion.team, r.ground, r.weather, r.giant), top = t.ease + ((t.hard - t.ease) * (i + 1)) / ROUNDS;
      for (let k = 0; k < RIVALS; k++) {
        const share = top * (1 - t.spread * (1 - k / (RIVALS - 1)));
        const team = findRival(rng, r, Math.max(1, Math.round(cap * share)), bigChamp);
        r.rivals.push({ team, need: [total(team, r.ground, r.weather, false), total(team, r.ground, r.weather, true)] });
      }
      r.rivals.sort((a, b) => a.need[0] - b.need[0]);
    });
    return { theme, spins, others, rounds, champion };
  }

  // A team whose strength in this fight is exactly `want`, or as near below it as can be found.
  function findRival(rng, m, want, foeGiant) {
    const pool = zoo.ALL, able = pool.filter((a) => a.n[m.ground] > 0);
    let best = null, bestGap = 1e9;
    for (let go = 0; go < 14 && bestGap > 0; go++) {
      const team = [];
      while (team.length < SPINS) { const from = rng.next() < 0.75 ? able : pool, a = from[rng.below(from.length)]; if (team.indexOf(a) < 0 && (a.trait !== "giant" || (m.giant && !team.some((b) => b.trait === "giant")))) team.push(a); }
      if (m.giant && !hasGiant(team)) { const g = pool.filter((a) => a.trait === "giant"); team[rng.below(SPINS)] = g[rng.below(g.length)]; }
      let gap = want - total(team, m.ground, m.weather, foeGiant);
      for (let step = 0; step < 60 && gap !== 0; step++) {
        const k = rng.below(SPINS), old = team[k], a = pool[rng.below(pool.length)];
        if (team.indexOf(a) >= 0 || (a.trait === "giant") !== (old.trait === "giant")) continue;
        team[k] = a;
        const now = want - total(team, m.ground, m.weather, foeGiant);
        if (Math.abs(now) <= Math.abs(gap)) gap = now; else team[k] = old;
      }
      const score = gap < 0 ? 1000 - gap : gap; // a rival that is too strong is no use
      if (score < bestGap) { bestGap = score; best = team; }
    }
    return best;
  }

  // Counts how every possible draft would do. tally[w] is the number of drafts that win w fights.
  function census(board) {
    const tally = new Array(FIGHTS + 1).fill(0);
    let fair = 0, perfect = null; // perfect drafts that need at most one change of spin
    everyDraft(board.spins, board.others, 2, (team, used) => {
      const w = quickWins(board.kinds, team);
      tally[w]++;
      if (w === FIGHTS && used <= 1) { fair++; if (!perfect) perfect = team.slice(); }
    });
    return { tally, all: tally.reduce((a, b) => a + b, 0), fair, perfect };
  }
  // Share of all drafts that a record beats, 0 to 1.
  function beats(tally, wins) {
    let below = 0, all = 0;
    tally.forEach((n, w) => { all += n; if (w < wins) below += n; });
    return below / all;
  }

  // Makes the board of that name. Tries again until the fifty fights are neither hopeless nor a walk. `known` is
  // the try that is already known to work (seeds.js), which saves a slow phone the search.
  function make(name, options, known) {
    const t = Object.assign({}, TUNE, options);
    if (!t.theme) t.theme = THEMES[seedOf(`${name}/theme`) % THEMES.length];
    for (let go = known || 0; go < 400; go++) {
      const board = attempt(source(seedOf(`${name}/${go}`)), t);
      board.kinds = tables(board.rounds);
      if (quickWins(board.kinds, board.champion.team) < FIGHTS) continue;
      board.census = census(board);
      board.mean = board.census.tally.reduce((sum, n, w) => sum + n * w, 0) / board.census.all;
      if (board.mean < t.mean[0] || board.mean > t.mean[1] || board.census.fair < t.fair[0] || board.census.fair > t.fair[1]) continue;
      board.name = name;
      board.go = go;
      return board;
    }
    throw new Error(`no board for ${name}`);
  }

  // Board 1, 2, 3 and so on, the same for everybody. The first is gentle and the second brings in the weather.
  function numbered(n, known) {
    const options = n === 1 ? { theme: FIRST, ease: 0.5, hard: 0.72, spread: 0.5, mean: [20, 38], fair: [60, 1200] }
      : n === 2 ? { theme: SECOND, ease: 0.56, hard: 0.8, spread: 0.46, mean: [18, 34], fair: [25, 500] }
        : { theme: THEMES[(n - 3) % THEMES.length] };
    return make(`board-${n}`, options, known);
  }
  // The board of a day, counted from 1 January 2027. Every theme comes round once in seven days.
  function daily(day, known) {
    const week = Math.floor(day / 7), order = source(seedOf(`week-${week}`)).shuffle(THEMES);
    return make(`day-${day}`, { theme: order[((day % 7) + 7) % 7] }, known);
  }

  return { GROUNDS, WEATHER, SPINS, CHOICES, ROUNDS, RIVALS, FIGHTS, THEMES, FIRST, TUNE, PACK, PACK_SIZE, LONER, VENOM, NIGHT, SNOW, MIMIC_LESS, strength, total, parts, hasGiant, playRound, play, tables, quickWins, everyDraft, census, beats, make, numbered, daily, source, seedOf };
})();
if (typeof module !== "undefined") module.exports = Rules;
