// Nearly all sound is made here from tones and noise. A few recordings in assets/ (see CREDITS.md there) lie on top: the
// music, crickets, paper, pages and the boom of a burst. They are fetched after the first touch; without them the game plays on.
const Sound = (() => {
  let ctx = null, master, wet, noise, wind, windTone, tune = null, isOn = true, hushed = false, timer = 0, withMusic = true, fetched = false;
  // name: [file, how loud]
  const FILES = { music: ["night-music", 0.22], crickets: ["crickets", 0.16], paper1: ["paper-1", 0.42], paper2: ["paper-2", 0.42], paper3: ["paper-3", 0.5], page1: ["page-1", 0.36], page2: ["page-2", 0.36], boom: ["boom", 0.5] };
  const clips = {};
  const FIVE = [0, 2, 4, 7, 9]; // a five-note scale: any two of its notes sound well together

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* only on iPhones */ }
    // Everything goes through one path: no rumble, and loud moments are rounded off instead of crackling.
    master = ctx.createGain(); const cut = ctx.createBiquadFilter(), soft = ctx.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.5 ? a : 0.5 + 0.45 * Math.tanh((a - 0.5) / 0.45)); }
    soft.curve = curve; cut.type = "highpass"; cut.frequency.value = 160;
    master.connect(cut).connect(soft).connect(ctx.destination);
    // A short echo, as between trees.
    wet = ctx.createGain(); const echo = ctx.createDelay(1), again = ctx.createGain(), dull = ctx.createBiquadFilter();
    echo.delayTime.value = 0.21; again.gain.value = 0.3; dull.type = "lowpass"; dull.frequency.value = 2200;
    wet.connect(echo).connect(dull).connect(master); dull.connect(again).connect(echo);
    // Four seconds of noise that repeat without a seam: jumps, breath and wind.
    const n = ctx.sampleRate * 4, seam = Math.floor(ctx.sampleRate / 2), raw = Float32Array.from({ length: n + seam }, () => Math.random() * 2 - 1);
    noise = ctx.createBuffer(1, n, ctx.sampleRate); const d = noise.getChannelData(0); d.set(raw.subarray(0, n));
    for (let i = 0; i < seam; i++) { const q = i / seam; d[i] = raw[i] * Math.sqrt(q) + raw[n + i] * Math.sqrt(1 - q); }
    // Night wind, very quiet.
    const s = ctx.createBufferSource(), slow = ctx.createOscillator(), depth = ctx.createGain(), breath = ctx.createGain();
    windTone = ctx.createBiquadFilter(); wind = ctx.createGain();
    s.buffer = noise; s.loop = true; windTone.type = "bandpass"; windTone.frequency.value = 520; windTone.Q.value = 0.6;
    breath.gain.value = 0.028; slow.frequency.value = 0.09; depth.gain.value = 0.012; slow.connect(depth).connect(breath.gain);
    wind.gain.setValueAtTime(0, ctx.currentTime); wind.gain.linearRampToValueAtTime(1, ctx.currentTime + 2);
    s.connect(windTone).connect(breath).connect(wind).connect(master); s.start(); slow.start();
  }
  // A file opened straight from disk may not be fetched, and asking would only print an error.
  function load() {
    if (fetched || location.protocol === "file:" || !window.fetch) return; fetched = true;
    for (const [name, [file]] of Object.entries(FILES)) {
      fetch(`assets/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((bytes) => new Promise((ok, no) => { ctx.decodeAudioData(bytes, ok, no)?.catch(() => {}); }))
        .then((clip) => { clips[name] = clip; if (name === "music" || name === "crickets") loop(name); })
        .catch(() => {}); // no recording: the tones do it alone
    }
  }
  function loop(name) { // runs for good; a sleeping or silent game stops it with everything else
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = clips[name]; s.loop = true; if (name === "music") tune = g;
    g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(name === "music" && !withMusic ? 0 : FILES[name][1], ctx.currentTime + 2.5);
    s.connect(g).connect(master); s.start();
  }
  // Plays a recording at time t, if it is here.
  function clip(name, t, loud = 1) {
    if (!clips[name]) return false; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = clips[name]; g.gain.value = FILES[name][1] * loud; s.connect(g).connect(master); s.start(t); return true;
  }
  function wake() {
    if (!isOn || hushed || document.hidden) return;
    try { if (!ctx) build(); load(); if (ctx.state !== "running") return ctx.resume().catch(() => {}); } catch { ctx = null; }
  }
  // Phones allow sound only after a finger was lifted, so every kind of touch is tried.
  for (const e of ["pointerup", "touchend", "click", "keydown"]) addEventListener(e, wake, { capture: true, passive: true });
  const sleep = () => { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); };
  document.addEventListener("visibilitychange", () => (document.hidden ? sleep() : wake()));
  addEventListener("pagehide", sleep); addEventListener("pageshow", wake);

  // Plays now, or not at all. A sound that belongs to a button may wait a moment for the phone to allow it.
  function play(what, waits) {
    if (!isOn || hushed) return;
    if (ctx && ctx.state === "running") return what(ctx.currentTime);
    if (!waits) return;
    const asked = performance.now(), ready = wake();
    if (ready) ready.then(() => { if (ctx && ctx.state === "running" && performance.now() - asked < 250) what(ctx.currentTime); });
  }
  // One tone: it starts softly in `rise` seconds and fades with the time constant `fade`.
  function tone(t, hz, loud, fade, { type = "sine", to = 0, over = 0.09, rise = 0.004, send = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + over);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(loud * 0.0009, t + rise + fade * 7);
    o.connect(g).connect(master); if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(wet); }
    o.start(t); o.stop(t + rise + fade * 7);
  }
  function air(t, from, to, loud, long, q = 1, rise = long * 0.25) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.linearRampToValueAtTime(0, t + long);
    s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 2); s.stop(t + long + 0.02);
  }
  // The note of lantern n: the same note in several octaves at once. It keeps climbing without ever getting shrill.
  function climb(t, n) {
    const base = 147 * 2 ** (FIVE[n % 5] / 12), middle = 620 * 2 ** (Math.min(n, 25) / 25 * 0.8), parts = [];
    for (let k = 0; k < 5; k++) { const hz = base * 2 ** k, w = Math.exp(-((Math.log2(hz / middle) / 1.1) ** 2)); if (hz < 2600 && w > 0.06) parts.push([hz, w]); }
    const all = Math.sqrt(parts.reduce((s, [, w]) => s + w * w, 0));
    for (const [hz, w] of parts) tone(t, hz, 0.27 * w / all, hz > 1000 ? 0.066 : 0.11, { send: 0.25 });
    tone(t, 2960, 0.03, 0.01);
  }
  const row = (t, notes, gap, loud, fade, last, send) => notes.forEach((hz, i) => tone(t + gap * i, hz, loud, i === notes.length - 1 ? last : fade, { type: "triangle", send }));
  const TUNES = {
    go(t) { air(t, 900, 2600, 0.1, 0.13, 0.9, 0.006); tone(t, 587, 0.08, 0.025, { to: 880 }); },
    catch(t, n, streak, hops) {
      climb(t, n);
      for (let i = 1; i <= Math.min(4, streak); i++) { const d = n % 5 + i + 1; tone(t + 0.055 * i, 588 * 2 ** (Math.floor(d / 5) + FIVE[d % 5] / 12), 0.15, 0.09, { send: 0.35 }); }
      if (hops > 1) air(t, 500, 2400, 0.09, 0.28, 1.2);
    },
    spark(t, i) { const hz = [1175, 1319, 1480, 1760][i % 4]; tone(t, hz, 0.09, 0.032, { send: 0.3 }); tone(t + 0.05, hz * 1.5, 0.06, 0.044, { send: 0.3 }); },
    tick(t, k) { tone(t, 988, 0.16 + 0.03 * k, 0.022, { type: "triangle", to: 740, over: 0.07 }); },
    near(t) { tone(t, 620, 0.07, 0.05, { to: 410, over: 0.18 }); },
    back(t) { tone(t, 392, 0.16, 0.05, { to: 330, over: 0.2, send: 0.2 }); },
    miss(t) { tone(t, 784, 0.16, 0.09, { to: 294, over: 0.45, rise: 0.01 }); air(t, 1500, 350, 0.14, 0.45, 0.8); tone(t + 0.34, 220, 0.16, 0.044, { type: "triangle", to: 147, over: 0.2 }); },
    out(t) { air(t, 1100, 280, 0.22, 0.4, 0.7); row(t, [587, 494, 370], 0.12, 0.13, 0.08, 0.08, 0.12); },
    sky(t) { row(t, [588, 784, 988], 0.09, 0.1, 0.08, 0.16, 0.4); },
    mark(t) { row(t, [784, 988], 0.09, 0.09, 0.05, 0.08, 0.3); },
    best(t, loud = 1) { row(t, [587, 740, 880, 1175], 0.085, 0.15 * loud, 0.08, 0.2, 0.4); tone(t + 0.3, 1760, 0.04 * loud, 0.18, { send: 0.4 }); },
    button(t) { tone(t, 740, 0.15, 0.012, { type: "triangle", to: 988, over: 0.05 }); },
    leave(t) { tone(t, 988, 0.15, 0.012, { type: "triangle", to: 740, over: 0.05 }); },
    pick(t) { row(t, [880, 1175], 0.06, 0.1, 0.03, 0.03, 0.2); },
    no(t) { row(t, [554, 494], 0.11, 0.15, 0.018, 0.028, 0); },
    buy(t) { row(t, [587, 880, 1175, 1480], 0.06, 0.13, 0.05, 0.16, 0.4); air(t + 0.1, 2500, 5000, 0.05, 0.5); },
    revive(t) { row(t, [587, 880], 0.09, 0.14, 0.05, 0.1, 0.3); },
    // After 67. Everything here is glass, wood and bad manners. n: the place in a chain; the voice of the glass climbs with it.
    smash(t, n) { const hz = 880 * 2 ** (Math.min(n, 40) / 30); air(t, hz * 3.2, hz * 1.7, 0.1, 0.075, 2, 0.002); tone(t, hz, 0.085, 0.02, { send: 0.25 }); tone(t, hz * 2.4, 0.03, 0.011); },
    tink(t) { tone(t, 2093, 0.045, 0.02, { send: 0.3 }); tone(t + 0.012, 3322, 0.02, 0.012); },
    crackle(t, long) { const n = Math.round(9 * long / 0.42) + 3; for (let i = 0; i < n; i++) { const s = t + long * (i / n) ** 0.7; air(s, 5200 - i * 180, 2600, 0.1 + 0.014 * i, 0.03, 1.6, 0.001); tone(s, 2500 - 90 * i, 0.04, 0.007); } },
    shatter(t) { air(t, 5600, 800, 0.5, 0.55, 0.5, 0.003); air(t, 1500, 260, 0.45, 0.4, 0.5, 0.003); tone(t, 262, 0.42, 0.1, { type: "triangle", to: 165, over: 0.25 }); for (let i = 0; i < 11; i++) tone(t + 0.05 + 0.055 * i + Math.random() * 0.03, 1500 + Math.random() * 2300, 0.055 - 0.003 * i, 0.03, { send: 0.35 }); },
    slam(t) { tone(t, 220, 0.4, 0.07, { type: "triangle", to: 170, over: 0.12 }); air(t, 700, 240, 0.32, 0.16, 0.7, 0.002); },
    deal(t) { if (clip("paper1", t)) return; for (let i = 0; i < 3; i++) air(t + 0.07 * i, 1600, 3000, 0.13, 0.07, 1.2, 0.01); },
    turnover(t) { for (let i = 0; i < 3; i++) { air(t + 0.045 * i, 3000, 1700, 0.12, 0.045, 1.6, 0.003); tone(t + 0.045 * i, 700 + 90 * i, 0.06, 0.012, { type: "triangle" }); } },
    take(t, shiny) { clip(shiny ? "paper3" : "paper2", t); row(t, shiny ? [659, 988, 1319, 1976] : [494, 740], 0.06, 0.14, 0.04, 0.09, 0.35); },
    open(t) { clip("page1", t); },
    shut(t) { clip("page2", t); },
    // The glow is full: two soft notes, once.
    full(t) { row(t, [784, 1175], 0.12, 0.1, 0.06, 0.14, 0.45); },
    // A burst: the recorded boom on the game's own bang, and a note of its own for each kind.
    burst(t, kind, echo) {
      const loud = echo ? 0.55 : 1; clip("boom", t, loud); this.bang(t, echo ? 140 : 300);
      if (kind === "snap") { for (let i = 0; i < 5; i++) tone(t + 0.07 * i, 2093 + 261 * i, 0.06 * loud, 0.07, { send: 0.5 }); air(t, 5200, 2400, 0.12 * loud, 0.7, 1.4); }
      else if (kind === "love") row(t + 0.08, [523, 659, 784, 1047], 0.07, 0.13 * loud, 0.05, 0.14, 0.4);
      else if (kind === "old") row(t + 0.1, [392, 494, 440, 587], 0.13, 0.13 * loud, 0.07, 0.18, 0.4);
      else if (kind === "rain") for (let i = 0; i < 9; i++) tone(t + 0.09 * i, [1175, 1319, 1480, 1760][i % 4] * (i > 4 ? 1.5 : 1), 0.06 * loud, 0.03, { send: 0.4 });
      else if (kind === "rush") this.launch(t); else this.shatter(t + 0.04);
    },
    lock(t) { tone(t, 370, 0.2, 0.05, { type: "square", to: 392, over: 0.02 }); tone(t + 0.16, 392, 0.12, 0.2, { type: "sawtooth", send: 0.3 }); tone(t + 0.16, 588, 0.14, 0.24, { type: "triangle", send: 0.4 }); air(t + 0.15, 2600, 1400, 0.3, 0.08, 1, 0.002); tone(t + 0.3, 1176, 0.1, 0.16, { send: 0.5 }); },
    boing(t, n) { const hz = 196 * 2 ** (n / 6); tone(t, hz, 0.26, 0.05, { type: "triangle", to: hz * 2.2, over: 0.14 }); tone(t + 0.02, hz * 1.5, 0.08, 0.04, { to: hz * 3, over: 0.12 }); },
    bell(t, n) { tone(t, 1319 * 2 ** ((n % 4) / 12), 0.13, 0.05, { type: "square", send: 0.3 }); tone(t, 1976, 0.05, 0.05); },
    whip(t) { tone(t, 420, 0.14, 0.03, { type: "triangle", to: 1500, over: 0.09 }); air(t, 1200, 4200, 0.16, 0.1, 1.2, 0.01); },
    giggle(t) { tone(t, 622, 0.15, 0.035, { type: "triangle", to: 700, over: 0.05 }); tone(t + 0.11, 466, 0.17, 0.06, { type: "triangle", to: 540, over: 0.07, send: 0.3 }); },
    hum(t) { tone(t, 185, 0.12, 0.05, { type: "sawtooth", to: 233, over: 0.2 }); },
    clonk(t) { tone(t, 330, 0.34, 0.03, { type: "square", to: 240, over: 0.05 }); tone(t, 830, 0.12, 0.02, { type: "triangle" }); air(t, 900, 500, 0.22, 0.07, 1, 0.002); },
    fuse(t) { air(t, 3800, 5600, 0.15, 0.6, 1.4, 0.03); tone(t, 988, 0.1, 0.03, { type: "triangle" }); tone(t + 0.1, 1319, 0.12, 0.05, { type: "triangle", send: 0.2 }); },
    launch(t) { air(t, 300, 2800, 0.5, 0.85, 0.6, 0.05); tone(t, 175, 0.28, 0.12, { type: "sawtooth", to: 700, over: 0.7 }); },
    slap(t) { air(t, 1300, 420, 0.5, 0.11, 0.6, 0.002); tone(t + 0.05, 233, 0.42, 0.08, { type: "triangle", to: 165, over: 0.15 }); air(t + 0.05, 600, 200, 0.4, 0.3, 0.5, 0.003); },
    shing(t) { for (const [d, hz] of [[0, 2637], [0.03, 3136], [0.06, 3729]]) tone(t + d, hz, 0.055, 0.05, { send: 0.4 }); air(t, 3000, 6500, 0.13, 0.16, 1.6, 0.01); },
    plop(t) { tone(t, 700, 0.2, 0.018, { to: 260, over: 0.06 }); },
    bang(t, size) { const big = Math.min(1, size / 260); air(t, 1400 - 700 * big, 230, 0.26 + 0.24 * big, 0.16 + 0.3 * big, 0.5, 0.002); tone(t, 260 - 70 * big, 0.2 + 0.2 * big, 0.04 + 0.06 * big, { type: "triangle", to: 160, over: 0.12 }); },
    grumble(t) { tone(t, 233, 0.17, 0.03, { type: "sawtooth", to: 196, over: 0.09 }); tone(t + 0.09, 700, 0.18, 0.016, { to: 300, over: 0.05 }); },
    yoink(t) { tone(t, 330, 0.24, 0.07, { type: "triangle", to: 1175, over: 0.34, send: 0.2 }); tone(t + 0.36, 1319, 0.12, 0.02, { to: 700, over: 0.05 }); },
    door(t) { tone(t, 784, 0.13, 0.1, { send: 0.3 }); tone(t + 0.2, 622, 0.13, 0.14, { send: 0.3 }); },
    dice(t, six) { for (let i = 0; i < 5; i++) { air(t + 0.028 * i, 2400 + 300 * (i % 2), 1500, 0.17, 0.022, 2.4, 0.001); } tone(t + 0.15, 494, 0.2, 0.018, { type: "triangle", to: 392, over: 0.03 }); if (six) tone(t + 0.2, 1568, 0.14, 0.12, { send: 0.4 }); },
    tantrum(t) { for (const d of [0, 0.09]) { tone(t + d, 210, 0.3, 0.03, { type: "square", to: 165, over: 0.06 }); air(t + d, 500, 240, 0.25, 0.06, 0.8, 0.002); } air(t + 0.17, 4800, 400, 0.5, 0.6, 0.5, 0.003); tone(t + 0.17, 247, 0.36, 0.11, { type: "sawtooth", to: 165, over: 0.3 }); },
    burp(t) { tone(t, 185, 0.32, 0.06, { type: "sawtooth", to: 262, over: 0.1 }); tone(t + 0.09, 262, 0.26, 0.07, { type: "sawtooth", to: 165, over: 0.2 }); air(t + 0.06, 700, 230, 0.35, 0.3, 0.6, 0.004); },
    flutter(t) { for (let i = 0; i < 6; i++) air(t + 0.05 * i, 700, 420, 0.16, 0.04, 1, 0.008); },
    munch(t) { for (let i = 0; i < 3; i++) { air(t + 0.08 * i, 1500, 700, 0.26, 0.05, 1.4, 0.003); tone(t + 0.08 * i, 294 - 30 * i, 0.13, 0.02, { type: "square" }); } },
    whistle(t) { tone(t, 1760, 0.07, 0.24, { to: 588, over: 1.3, rise: 0.08 }); },
    thud(t, hit) { tone(t, 220, hit ? 0.5 : 0.3, 0.07, { type: "triangle", to: 160, over: 0.1 }); air(t, 800, 220, hit ? 0.5 : 0.28, 0.26, 0.6, 0.002); },
    caw(t) { for (const d of [0, 0.15]) { tone(t + d, 740, 0.13, 0.03, { type: "sawtooth", to: 520, over: 0.1 }); air(t + d, 1900, 1200, 0.16, 0.09, 1.6, 0.006); } },
    gulp(t) { tone(t, 523, 0.2, 0.05, { to: 196, over: 0.16 }); air(t, 900, 300, 0.2, 0.16, 1); },
    dread(t) { tone(t, 196, 0.24, 0.26, { type: "sawtooth", rise: 0.12, to: 185, over: 0.9 }); tone(t, 277, 0.14, 0.26, { type: "triangle", rise: 0.12, send: 0.4 }); },
    moonfall(t) { air(t, 5200, 300, 0.5, 0.9, 0.4, 0.004); tone(t, 330, 0.3, 0.14, { type: "triangle", to: 165, over: 0.4 }); row(t + 0.12, [587, 740, 988, 1175, 1480], 0.07, 0.13, 0.06, 0.26, 0.5); },
    broke(t) { air(t, 4200, 900, 0.42, 0.22, 0.7, 0.002); tone(t, 440, 0.24, 0.05, { type: "square", to: 220, over: 0.12 }); row(t + 0.2, [370, 554], 0.1, 0.15, 0.05, 0.14, 0.35); },
  };
  const api = {
    wake,
    music(on) { withMusic = on; if (!ctx || !tune) return; const g = tune.gain, t = ctx.currentTime, v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setTargetAtTime(on ? FILES.music[1] : 0, t, 0.05); }, // also while it is still fading in
    set(on) {
      isOn = on;
      if (on) { clearTimeout(timer); wake(); if (ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setValueAtTime(1, ctx.currentTime); } return; }
      if (ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.012); clearTimeout(timer); timer = setTimeout(() => { if (!isOn) sleep(); }, 80); }
    },
    // Silence during an ad. The click of the button that opened it may still be heard.
    hush(yes) { hushed = yes; clearTimeout(timer); if (yes) timer = setTimeout(() => { if (hushed) sleep(); }, 120); else wake(); },
    wind(level, height) { if (!ctx) return; wind.gain.setTargetAtTime(level, ctx.currentTime, 0.2); windTone.frequency.setTargetAtTime(520 + 380 * height, ctx.currentTime, 1); },
    get state() { return ctx ? ctx.state : "none"; },
    get loaded() { return Object.keys(clips); },
  };
  const waits = ["take", "button", "leave", "pick", "no", "buy", "revive", "best", "open", "shut"];
  for (const name in TUNES) api[name] = (...a) => play((t) => TUNES[name].call(TUNES, t + (name === "best" && a[1] ? a[1] : 0), ...a), waits.includes(name));
  return api;
})();
