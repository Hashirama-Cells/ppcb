// Everything heard: a few free recordings (assets/CREDITS.md) and wooden notes made here. Nothing in this file
// ever stops the game: a phone with no sound, or a file that fails, is just silent.
const Sound = (() => {
  "use strict";
  const FILES = ["click", "tick", "thud", "stomp", "star", "chime", "clear", "hop"];
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // a scale with no wrong notes
  let ctx = null, out = null, on = true, hushed = false, hidden = false;
  const buffers = {};

  // Browsers allow sound only after a touch: called from the first one.
  function start() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      out = ctx.createGain(); out.gain.value = on ? 1 : 0; out.connect(ctx.destination);
      for (const name of FILES) {
        fetch(`assets/sfx/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx.decodeAudioData(b, (d) => { buffers[name] = d; }, () => {})).catch(() => {});
      }
    }
    wake();
  }
  function wake() { if (ctx && !hushed && !hidden && ctx.state !== "running") ctx.resume().catch(() => {}); }
  function sleep() { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); }
  const ready = () => ctx && on && ctx.state === "running";

  function play(name, { vol = 1, rate = 1, delay = 0 } = {}) {
    if (!ready() || !buffers[name]) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffers[name]; src.playbackRate.value = rate; g.gain.value = vol * 0.8;
    src.connect(g); g.connect(out); src.start(ctx.currentTime + delay);
  }
  // A marimba bar: step 0 is the lowest.
  function note(step, { vol = 0.5, delay = 0, long = 0.32 } = {}) {
    if (!ready()) return;
    const f = 261.63 * Math.pow(2, SCALE[Math.max(0, Math.min(SCALE.length - 1, step))] / 12), t = ctx.currentTime + delay;
    for (const [times, loud, len] of [[1, 1, long], [3.93, 0.22, 0.07], [9.2, 0.07, 0.03]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f * times;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + len + 0.02);
    }
  }
  // A soft, falling thump for a lost fight.
  function drop(vol = 0.5) {
    if (!ready()) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = "triangle"; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(62, t + 0.2);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.26);
  }

  return {
    start, play, note, drop,
    set(v) { on = v; if (out) out.gain.value = v ? 1 : 0; },
    hush(v) { hushed = v; if (v) sleep(); else wake(); },
    hidden(v) { hidden = v; if (v) sleep(); else wake(); },
    get state() { return ctx ? ctx.state : "none"; },
    get loaded() { return Object.keys(buffers).length; },
  };
})();
