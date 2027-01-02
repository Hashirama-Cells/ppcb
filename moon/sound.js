// All sound is made here from tones and noise: there are no sound files.
const Sound = (() => {
  let ctx = null, master, wet, noise, strain, strainTone, isOn = true, timer = 0;
  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* only on iPhones */ }
    master = ctx.createGain(); const cut = ctx.createBiquadFilter(), soft = ctx.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.5 ? a : 0.5 + 0.45 * Math.tanh((a - 0.5) / 0.45)); }
    soft.curve = curve; cut.type = "highpass"; cut.frequency.value = 45; master.connect(cut).connect(soft).connect(ctx.destination);
    // The hollow of space behind every blow.
    wet = ctx.createGain(); const echo = ctx.createDelay(1), again = ctx.createGain(), dull = ctx.createBiquadFilter();
    echo.delayTime.value = 0.13; again.gain.value = 0.42; dull.type = "lowpass"; dull.frequency.value = 1100; wet.connect(echo).connect(dull).connect(master); dull.connect(again).connect(echo);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Rock under tension while you pull.
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(); strain = ctx.createGain(); strainTone = ctx.createBiquadFilter(); strain.gain.value = 0; strainTone.type = "lowpass"; strainTone.frequency.value = 300; strainTone.Q.value = 6;
    o.type = o2.type = "sawtooth"; o.frequency.value = 58; o2.frequency.value = 61.5; o.connect(strainTone); o2.connect(strainTone); strainTone.connect(strain).connect(master); o.start(); o2.start();
  }
  function wake() { if (!isOn || document.hidden) return; try { if (!ctx) build(); if (ctx.state !== "running") return ctx.resume().catch(() => {}); } catch { ctx = null; } }
  for (const e of ["pointerup", "touchend", "click", "keydown"]) addEventListener(e, wake, { capture: true, passive: true });
  const sleep = () => { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); };
  document.addEventListener("visibilitychange", () => (document.hidden ? sleep() : wake())); addEventListener("pagehide", sleep); addEventListener("pageshow", wake);

  function tone(t, hz, loud, fade, { type = "sine", to = 0, over = 0.09, rise = 0.003, send = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + over);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.setTargetAtTime(0, t + rise, fade);
    o.connect(g).connect(master); if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(wet); } o.start(t); o.stop(t + rise + fade * 7);
  }
  function air(t, from, to, loud, long, q = 1, rise = 0.003, send = 0) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(0.0008, t + long);
    s.connect(f).connect(g).connect(master); if (send) { const w = ctx.createGain(); w.gain.value = send; g.connect(w).connect(wet); } s.start(t, Math.random()); s.stop(t + long + 0.02);
  }
  // Stone that breaks: one deep knock, one tear, and a handful of splinters.
  function crunch(t, force, bits) {
    tone(t, 190 + 60 * (1 - force), 0.34 + 0.3 * force, 0.045 + 0.05 * force, { to: 52, over: 0.09, send: 0.35 * force });
    air(t, 1500 + 900 * force, 240, 0.5 + 0.45 * force, 0.12 + 0.16 * force, 0.7, 0.002, 0.3 * force);
    for (let i = 0; i < bits; i++) { const d = 0.02 + Math.random() ** 1.6 * (0.12 + 0.3 * force); air(t + d, 1400 + Math.random() * 3200, 700, (0.16 + Math.random() * 0.24) * (1 - d), 0.018 + Math.random() * 0.03, 3); }
  }
  const TUNES = {
    tick(t, n) { tone(t, 620 - 55 * n, 0.09 + 0.02 * n, 0.012, { type: "triangle", to: 420 - 40 * n, over: 0.03 }); },
    launch(t, full) { air(t, 300, full ? 1700 : 1000, full ? 0.34 : 0.2, 0.32, 0.8, 0.03); tone(t, 95, full ? 0.4 : 0.22, 0.07, { to: 180, over: 0.12 }); },
    wall(t, force) { tone(t, 130, 0.2 + 0.25 * force, 0.05, { to: 60, over: 0.08, send: 0.3 }); air(t, 700, 200, 0.14 + 0.24 * force, 0.1, 0.8); },
    crack(t, force) { crunch(t, 0.25 + 0.4 * force, 5); },
    smash(t, force) { crunch(t, 0.6 + 0.4 * force, 14); },
    spill(t) { crunch(t + 0.05, 0.35, 8); },
    heart(t) { crunch(t, 1, 10); tone(t, 1240, 0.12, 0.3, { type: "triangle", to: 1180, over: 0.6, send: 0.5 }); tone(t, 1310, 0.1, 0.3, { type: "triangle", to: 1200, over: 0.6, send: 0.5 }); tone(t, 62, 0.6, 0.22, { to: 38, over: 0.4 }); },
    burst(t) { tone(t, 80, 0.8, 0.4, { to: 30, over: 0.7, send: 0.5 }); air(t, 2400, 90, 0.95, 1.1, 0.5, 0.004, 0.5); for (let i = 0; i < 34; i++) { const d = 0.08 + Math.random() ** 1.4 * 1.3; air(t + d, 900 + Math.random() * 3600, 500, 0.24 * (1.2 - d * 0.8), 0.02 + Math.random() * 0.05, 3); } },
    parry(t) { for (const [hz, v] of [[1180, 0.2], [1790, 0.15], [2680, 0.1], [3560, 0.05]]) tone(t, hz, v, 0.16, { type: "triangle", send: 0.5 }); },
    // Every further trick in one launch sounds higher than the one before.
    trick(t, k) { const hz = 294 * 2 ** ([0, 3, 7, 10, 12, 15, 19][Math.min(6, k)] / 12); tone(t + 0.05, hz, 0.17, 0.1, { type: "square", send: 0.3 }); tone(t + 0.12, hz * 1.5, 0.15, 0.16, { type: "square", send: 0.4 }); },
    fresh(t) { [440, 523, 659, 880].forEach((hz, i) => tone(t + 0.16 + 0.07 * i, hz, 0.13, i === 3 ? 0.25 : 0.07, { type: "triangle", send: 0.5 })); },
    warn(t) { tone(t, 87, 0.2, 0.14, { type: "sawtooth", to: 73, over: 0.3, rise: 0.05 }); tone(t + 0.02, 92, 0.16, 0.14, { type: "sawtooth", to: 78, over: 0.3, rise: 0.05 }); },
    turn(t) { air(t, 900, 420, 0.24, 0.1, 1.4); tone(t, 210, 0.2, 0.03, { type: "triangle", to: 130, over: 0.06 }); },
    empty(t) { tone(t, 150, 0.16, 0.03, { type: "square", to: 110, over: 0.08 }); },
    patch(t) { tone(t, 240, 0.3, 0.035, { type: "triangle", to: 380, over: 0.07 }); air(t, 2200, 900, 0.22, 0.07, 1.5); tone(t + 0.08, 520, 0.16, 0.05, { type: "triangle" }); },
    win(t) { [220, 277, 330, 440].forEach((hz, i) => tone(t + 0.09 * i, hz, 0.15, i === 3 ? 0.4 : 0.12, { type: "square", send: 0.4 })); },
    lose(t) { [220, 208, 165, 110].forEach((hz, i) => tone(t + 0.16 * i, hz, 0.15, i === 3 ? 0.4 : 0.12, { type: "sawtooth", send: 0.4 })); },
    button(t) { tone(t, 330, 0.16, 0.02, { type: "triangle", to: 520, over: 0.05 }); },
  };
  const api = {
    set(on) { isOn = on; clearTimeout(timer); if (on) { wake(); if (ctx) master.gain.setValueAtTime(1, ctx.currentTime); } else if (ctx) { master.gain.setTargetAtTime(0, ctx.currentTime, 0.012); timer = setTimeout(() => { if (!isOn) sleep(); }, 90); } },
    pull(power) { if (!ctx) return; strain.gain.setTargetAtTime(power < 0 ? 0 : 0.03 + 0.09 * power, ctx.currentTime, power < 0 ? 0.015 : 0.05); strainTone.frequency.setTargetAtTime(220 + 700 * Math.max(0, power), ctx.currentTime, 0.05); },
    get state() { return ctx ? ctx.state : "none"; },
  };
  for (const name in TUNES) api[name] = (...a) => { if (isOn && ctx && ctx.state === "running") TUNES[name](ctx.currentTime, ...a); };
  return api;
})();
