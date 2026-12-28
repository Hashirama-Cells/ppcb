// All sound is made here from tones and noise: there are no sound files.
const Sound = (() => {
  let ctx = null, master, wet, noise, wind, windTone, isOn = true, hushed = false, timer = 0;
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
  function wake() {
    if (!isOn || hushed || document.hidden) return;
    try { if (!ctx) build(); if (ctx.state !== "running") return ctx.resume().catch(() => {}); } catch { ctx = null; }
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
  };
  const api = {
    wake,
    set(on) {
      isOn = on;
      if (on) { clearTimeout(timer); wake(); if (ctx) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setValueAtTime(1, ctx.currentTime); } return; }
      if (ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.012); clearTimeout(timer); timer = setTimeout(() => { if (!isOn) sleep(); }, 80); }
    },
    // Silence during an ad. The click of the button that opened it may still be heard.
    hush(yes) { hushed = yes; clearTimeout(timer); if (yes) timer = setTimeout(() => { if (hushed) sleep(); }, 120); else wake(); },
    wind(level, height) { if (!ctx) return; wind.gain.setTargetAtTime(level, ctx.currentTime, 0.2); windTone.frequency.setTargetAtTime(520 + 380 * height, ctx.currentTime, 1); },
    get state() { return ctx ? ctx.state : "none"; },
  };
  const waits = ["button", "leave", "pick", "no", "buy", "revive", "best"];
  for (const name in TUNES) api[name] = (...a) => play((t) => TUNES[name](t + (name === "best" && a[1] ? a[1] : 0), ...a), waits.includes(name));
  return api;
})();
