// Everything heard. Recordings from assets/ (see assets/CREDITS.md) and one soft whirr made here.
// Nothing here ever stops the game: a phone with no sound, or a file that fails, is just silent.
const Sound = (() => {
  "use strict";
  const FILES = ["pot1", "pot2", "pot3", "glass1", "glass2", "glass3", "wood1", "wood2", "rim", "post", "gate",
    "stone", "boom", "thud", "stomp", "plate", "fuse", "clear", "chime", "lose", "bumper", "star", "click", "tick", "hop"];
  let ctx = null, sfxGain = null, musicGain = null, whirr = null, musicSource = null, musicBuffer = null, musicAsked = false;
  let soundOn = true, musicOn = true, hushed = 0, hidden = false;
  const buffers = {}, lastAt = {};

  function fetchBuffer(url, then) {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.responseType = "arraybuffer";
      xhr.onload = () => { if (xhr.response && (xhr.status === 0 || xhr.status < 400)) ctx.decodeAudioData(xhr.response, then, () => {}); };
      xhr.onerror = () => {};
      xhr.send();
    } catch (e) { /* silent */ }
  }

  // Browsers allow sound only after a touch: called from the first one.
  function start() {
    if (ctx) { resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    sfxGain = ctx.createGain(); sfxGain.gain.value = soundOn ? 1 : 0; sfxGain.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(ctx.destination);
    for (const name of FILES) fetchBuffer(`assets/sfx/${name}.mp3`, (b) => { buffers[name] = b; });
    makeWhirr();
    if (musicOn) loadMusic();
    resume();
  }

  function loadMusic() {
    if (musicAsked || !ctx) return;
    musicAsked = true;
    fetchBuffer("assets/music/night.mp3", (b) => { musicBuffer = b; playMusic(); });
  }
  function playMusic() {
    if (!ctx || !musicBuffer || musicSource) return;
    musicSource = ctx.createBufferSource();
    musicSource.buffer = musicBuffer;
    musicSource.loop = true;
    musicSource.loopStart = 0.06;
    musicSource.loopEnd = musicBuffer.duration - 0.08;
    musicSource.connect(musicGain);
    musicSource.start();
    fadeMusic();
  }
  function fadeMusic() {
    if (musicGain) musicGain.gain.setTargetAtTime(musicOn ? 0.34 : 0, ctx.currentTime, 0.5);
  }

  // A hum and a breath of noise whose pitch, strength and flutter follow the top.
  function makeWhirr() {
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = noise.getChannelData(0);
    let seed = 1, low = 0;
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 16807) % 2147483647;
      low += ((seed / 1073741823.5 - 1) - low) * 0.35;
      d[i] = low;
    }
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.Q.value = 2.2; band.frequency.value = 500;
    const hum = ctx.createOscillator(); hum.type = "triangle"; hum.frequency.value = 90;
    const humGain = ctx.createGain(); humGain.gain.value = 0.22;
    const flutter = ctx.createGain(); flutter.gain.value = 0.75;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 20;
    const depth = ctx.createGain(); depth.gain.value = 0.25;
    const out = ctx.createGain(); out.gain.value = 0;
    src.connect(band); band.connect(flutter);
    hum.connect(humGain); humGain.connect(flutter);
    lfo.connect(depth); depth.connect(flutter.gain);
    flutter.connect(out); out.connect(sfxGain);
    src.start(); hum.start(); lfo.start();
    whirr = { band, hum, lfo, out, level: 0 };
  }

  // speed in table units a second; 0 silences it. air: lighter while the top is off the table.
  function spin(speed, air) {
    if (!whirr || !ctx || ctx.state !== "running") return;
    const v = Math.max(0, Math.min(1, speed / 340));
    const level = speed > 0 ? 0.035 + 0.15 * Math.sqrt(v) : 0;
    const t = ctx.currentTime;
    if (level === 0 && whirr.level === 0) return;
    whirr.level = level;
    whirr.out.gain.setTargetAtTime(air ? level * 0.6 : level, t, 0.05);
    whirr.band.frequency.setTargetAtTime(260 + 1100 * v + (air ? 350 : 0), t, 0.05);
    whirr.hum.frequency.setTargetAtTime(62 + 130 * v, t, 0.05);
    whirr.lfo.frequency.setTargetAtTime(6 + 34 * v, t, 0.08);
  }

  function play(name, { vol = 1, rate = 1, delay = 0, gap = 0.035 } = {}) {
    if (!ctx || !soundOn || ctx.state !== "running" || !buffers[name]) return;
    const t = ctx.currentTime + delay;
    if (lastAt[name] !== undefined && Math.abs(t - lastAt[name]) < gap) return;
    lastAt[name] = t;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffers[name];
    src.playbackRate.value = rate;
    g.gain.value = Math.max(0, Math.min(1.2, vol)) * 0.8;
    src.connect(g); g.connect(sfxGain);
    src.start(t);
  }

  function resume() {
    if (ctx && !hidden && !hushed && ctx.state !== "running") { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  }
  function suspend() {
    if (ctx && ctx.state === "running") { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); }
  }

  return {
    start, play, spin,
    setSound(on) { soundOn = on; if (sfxGain) sfxGain.gain.value = on ? 1 : 0; },
    setMusic(on) { musicOn = on; if (ctx) { if (on) { loadMusic(); playMusic(); } fadeMusic(); } },
    // Silence while an ad is up (on true) and back again (false).
    hush(on) { hushed = on ? 1 : 0; if (on) suspend(); else resume(); },
    hidden(is) { hidden = is; if (is) suspend(); else resume(); },
    get state() { return ctx ? ctx.state : "none"; },
    get loaded() { return Object.keys(buffers).length; },
  };
})();
