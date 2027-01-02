// The picture behind everything: the painted scene, and the fights played out on top of it.
const Stage = (() => {
  "use strict";
  const cv = document.getElementById("stage"), g = cv.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const SCENE = ["land", "water", "air"], INK = ["#a84a04", "#08649f", "#5f38b0"];
  const papers = new Map(), pictures = new Map();
  let W = 0, H = 0, dpr = 1, scene = null, change = null, show = null, frame = 0, then = 0;

  const ease = (t) => 1 - Math.pow(1 - t, 3), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function picture(a) {
    let img = pictures.get(a.id);
    if (!img) { img = new Image(); img.src = `assets/animals/${a.id}.webp`; pictures.set(a.id, img); }
    return img;
  }
  function paper(id, weather) {
    const key = id + weather;
    let c = papers.get(key);
    if (!c) {
      c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height;
      const k = c.getContext("2d"); k.scale(dpr, dpr);
      Scenes.paint(k, W, H, id, weather);
      papers.set(key, c);
      if (papers.size > 9) papers.delete(papers.keys().next().value);
    }
    return c;
  }
  const lay = (id, weather) => g.drawImage(paper(id, weather), 0, 0, W, H);

  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    papers.clear();
    wake();
  }
  function wake() { if (!frame) { then = performance.now(); frame = requestAnimationFrame(tick); } }
  function tick(now) {
    frame = 0;
    const dt = Math.max(0, Math.min(50, now - then)); then = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (show) { show.step(dt); if (show) show.draw(); }
    else if (scene) {
      if (change) {
        change.t += dt / change.len;
        const k = ease(Math.min(1, change.t));
        lay(change.from.id, change.from.weather);
        g.save();
        if (change.round) { g.beginPath(); g.arc(W / 2, H * 0.24, k * Math.hypot(W, H), 0, 7); g.clip(); } else g.globalAlpha = k;
        lay(scene.id, scene.weather);
        g.restore();
        if (change.t >= 1) change = null;
      } else lay(scene.id, scene.weather);
    }
    if (show || change) wake();
  }

  // Puts another scene behind the game. round: it opens like an eye, otherwise it fades in.
  function go(id, { weather = 0, round = false } = {}) {
    if (scene && scene.id === id && scene.weather === weather) { wake(); return; }
    const from = scene;
    scene = { id, weather };
    change = from && !calm.matches ? { from, t: 0, len: round ? 460 : 260, round } : null;
    wake();
  }

  // ---------------------------------------------------------------- the fights

  const SPOT = [[0.62, 0.02], [0, -0.4], [0.02, 0.44], [-0.66, -0.14], [-0.6, 0.5]];
  const hash = (i) => { const v = Math.sin(i * 91.7 + 3.1) * 43758.5; return v - Math.floor(v); };

  // Plays all fifty. hooks: round(i), fight(i, k, win), end().
  function fight(board, team, result, hooks, { quick, top, bottom }) {
    const plan = [];
    let t = 0, clock = 0, next = 0, speed = 1, cur = { i: 0, k: -1, at: 0, len: 1 }, over = false, entered = 0;
    board.rounds.forEach((r, i) => {
      const pause = i ? (quick ? 200 : 260) : quick ? 500 : 800;
      plan.push({ at: t, i, k: -1, len: pause }); t += pause;
      r.rivals.forEach((_, k) => { const len = i === 9 && k === 4 ? 1500 : quick ? 120 : i ? 190 : 500; plan.push({ at: t, i, k, len }); t += len; });
    });
    const last = t + 450;
    for (const r of board.rounds) for (const v of r.rivals) v.team.forEach(picture);
    for (let i = 0; i < 3; i++) for (const r of board.rounds) if (r.ground === i) { paper(SCENE[i], r.weather); break; }

    const self = {
      step(dt) {
        clock += dt * speed;
        while (next < plan.length && plan[next].at <= clock) {
          cur = plan[next++];
          if (cur.k < 0) { entered = cur.at; hooks.round(cur.i); }
          cur.told = false;
        }
        if (cur.k >= 0 && !cur.told && clock >= cur.at + cur.len * 0.45) {
          cur.told = true;
          hooks.fight(cur.i, cur.k, result.rounds[cur.i].fights[cur.k].win);
        }
        if (clock >= last && !over) { over = true; self.stop(); hooks.end(); }
      },
      hurry() { speed = 5; },
      stop() { if (show === self) { show = null; const r = board.rounds[9]; scene = { id: SCENE[r.ground], weather: r.weather }; change = null; wake(); } },
      draw() {
        const r = board.rounds[cur.i], res = result.rounds[cur.i], in_ = clamp((clock - entered) / 200, 0, 1);
        const before = cur.i ? board.rounds[cur.i - 1] : null;
        g.globalAlpha = 1;
        if (before && in_ < 1) { lay(SCENE[before.ground], before.weather); g.globalAlpha = in_; }
        lay(SCENE[r.ground], r.weather);
        g.globalAlpha = 1;
        const room = bottom - top, low = room < 250, s = Math.min(W * 0.21, room * 0.27), y = top + room * 0.54, mx = Math.max(W * 0.25, W / 2 - s * 3), rx = W - mx;
        const p = cur.k < 0 ? 0 : clamp((clock - cur.at) / cur.len, 0, 1), big = cur.len > 1000;
        const f = cur.k < 0 ? null : res.fights[cur.k], hitAt = 0.45;
        // the lunge: out until the hit, then back
        const lunge = cur.k < 0 ? 0 : p < hitAt ? Math.pow(p / hitAt, big ? 6 : 2.4) : Math.max(0, 1 - (p - hitAt) / 0.35);
        const hurt = f && !f.win && p > hitAt ? Math.sin(Math.min(1, (p - hitAt) / 0.5) * Math.PI) : 0;
        g.save();
        if (big && !calm.matches) { const z = 1 + 0.1 * Math.sin(Math.min(1, p / 0.6) * Math.PI * 0.5) * (p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3); g.translate(W / 2, y); g.scale(z, z); g.translate(-W / 2, -y); }
        crowd(team, r, mx + lunge * W * 0.14 - hurt * W * 0.1, y, s, true, in_, hurt, 0, 1);
        if (cur.k >= 0) {
          const arrive = clamp(p / (hitAt * 0.8), 0, 1), rivals = f.rival, big2 = Rules.hasGiant(team);
          const x = rx + (1 - ease(arrive)) * W * 0.45 - lunge * W * 0.14;
          if (!f.win || p < hitAt) crowd(rivals, r, f.win || p < 0.72 ? x : x + ((p - 0.72) / 0.28) * W * 0.5, y, s, false, 1, 0, 0, big2);
          else crowd(rivals, r, rx, y, s, false, 1, 0, (p - hitAt) / (1 - hitAt), big2);
          if (p > hitAt && p < hitAt + 0.3) burst(W / 2, y - s * 0.1, s * (0.45 + 0.75 * ease((p - hitAt) / 0.3)), 1 - (p - hitAt) / 0.3);
          badge(rx, y - s * 1.35, f.theirs, "#ffffff", "#1d1b26", f.win ? 1 : p > hitAt ? 1.25 - 0.25 * ((p - hitAt) / 0.55) : 1, low);
        }
        badge(mx, y - s * 1.35, res.mine, INK[r.ground], "#ffffff", f && f.win && p > hitAt ? 1.25 - 0.25 * ((p - hitAt) / 0.55) : 0.6 + 0.4 * ease(in_), low);
        g.restore();
        if (r.ground === 1) { g.globalAlpha = 0.5; g.fillStyle = Scenes.S.water.draw[2][3]; swell(y + s * 0.62); g.globalAlpha = 1; }
        if (r.weather === 2 && !calm.matches) { g.fillStyle = "#ffffff"; for (let i = 0; i < 34; i++) Scenes.dot(g, ((hash(i) + clock * 0.00004 * (1 + hash(i + 9))) % 1) * W, ((hash(i + 40) + clock * 0.00016 * (0.6 + hash(i + 5))) % 1) * H, 1.5 + hash(i + 7) * 2.5); }
      },
    };
    show = self;
    wake();
    return self;
  }

  // A team standing together. Those who are no use on this ground lie down, float belly up or stay on the grass.
  function crowd(team, round, x, y, s, mine, enter, hurt, flung, foeGiant) {
    const list = team.map((a, k) => ({ a, k, v: Rules.strength(team, k, round.ground, round.weather, mine ? round.giant : foeGiant) }));
    const able = list.filter((e) => e.v > 0).sort((p, q) => q.v - p.v), idle = list.filter((e) => !e.v), dir = mine ? 1 : -1, now = performance.now();
    idle.forEach((e, i) => {
      const z = s * 0.56, wob = Math.sin(now * 0.006 + e.k * 2);
      let px = x - dir * s * (0.9 - i * 0.62), py = y + s * 1.18, turn = dir * 1.45 + wob * 0.16;
      if (round.ground === 1) { turn = Math.PI + wob * 0.12; py = y + s * 0.98 + wob * 3; }
      if (round.ground === 2) { turn = wob * 0.05; py = H * 0.945 - z * 0.42; px = mine ? z * (0.55 + i * 0.74) : W - z * (0.55 + i * 0.74); }
      sprite(e.a, px, py, z * enter, mine, turn, 0.85);
    });
    able.map((e, i) => ({ e, i, at: SPOT[i] })).sort((p, q) => p.at[1] - q.at[1]).forEach(({ e, i, at }) => {
      const z = s * clamp(0.66 + 0.045 * e.v, 0.7, 1.3);
      let px = x + dir * at[0] * s, py = y + at[1] * s * 0.86, turn = 0;
      const hop = Math.abs(Math.sin(now * 0.007 + e.k * 1.7)) * s * (round.ground === 2 ? 0.16 : 0.07);
      py -= hop;
      if (hurt) turn = -dir * hurt * 0.35;
      if (flung) { const up = 1.1 + hash(e.k + 3) * 0.9; px += flung * W * (0.35 + 0.4 * hash(e.k)); py += s * (-up * 2.4 * flung + 3.2 * flung * flung); turn = flung * (4 + 5 * hash(e.k + 8)); }
      sprite(e.a, px, py, z * (0.5 + 0.5 * ease(enter)), mine, turn, flung ? 1 - flung * 0.6 : 1);
    });
  }
  function sprite(a, x, y, z, flip, turn, alpha) {
    const img = picture(a);
    if (!img.complete || !img.naturalWidth) return;
    g.save();
    g.globalAlpha = alpha; g.translate(x, y); if (turn) g.rotate(turn); if (flip) g.scale(-1, 1);
    g.drawImage(img, -z / 2, -z / 2, z, z);
    g.restore();
  }
  function burst(x, y, r, a) {
    g.save(); g.translate(x, y); g.globalAlpha = clamp(a * 1.6, 0, 1);
    for (const [k, c] of [[1, "#ffffff"], [0.68, "#ffd32e"]]) {
      g.fillStyle = c; g.beginPath();
      for (let i = 0; i < 20; i++) { const q = (i % 2 ? 0.5 : 1) * r * k * (0.86 + 0.28 * hash(i)), t = (i / 20) * 6.283; g.lineTo(Math.cos(t) * q, Math.sin(t) * q); }
      g.fill();
    }
    g.restore();
  }
  function badge(x, y, n, back, ink, k, low) {
    const z = (low ? 30 : 42) * k;
    g.save(); g.translate(x, y); g.font = `${z}px Bagel, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    const w = Math.max(z * 1.5, g.measureText(n).width + z * 0.7), h = z * 1.34;
    g.fillStyle = back; g.beginPath();
    const q = h / 2; g.moveTo(-w / 2 + q, -q); g.arcTo(w / 2, -q, w / 2, q, q); g.arcTo(w / 2, q, -w / 2, q, q); g.arcTo(-w / 2, q, -w / 2, -q, q); g.arcTo(-w / 2, -q, w / 2, -q, q); g.fill();
    g.fillStyle = ink; g.fillText(n, 0, z * 0.06);
    g.restore();
  }
  function swell(y) {
    const t = performance.now() * 0.0014, w = W / 3;
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, y);
    for (let x = 0; x <= W + 10; x += 10) g.lineTo(x, y + Math.sin((x / w) * 6.283 + t * 2) * 6);
    g.lineTo(W, H); g.fill();
  }

  window.addEventListener("resize", size);
  size();
  return { go, fight, picture, get scene() { return scene; } };
})();
