// Everything heard is made here from noise and sine waves. Starts with the first touch. If the browser refuses, the game is simply silent.
const { min, max, random, hypot, exp, PI } = Math;
export function createSound() {
  let ac = null, out = null, muffle = null, buf = null, on = true, live = 0, ear = { x: 0, y: 8, z: 0, rx: 1, rz: 0 }; const hum = {}; let sea = null;
  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)(); const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 6; c.attack.value = .002; c.release.value = .18; muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; out = ac.createGain(); out.gain.value = on ? .85 : 0; muffle.connect(c).connect(out).connect(ac.destination);
      buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = random() * 2 - 1;
      sea = ac.createBufferSource(); sea.buffer = buf; sea.loop = true; const f = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = .035; l.frequency.value = .11; lg.gain.value = .02; l.connect(lg).connect(g.gain); sea.connect(f).connect(g).connect(muffle); sea.start(); l.start();
    } catch { ac = null; }
  }
  /** loudness and side of a place */
  const place = p => { if (!p) return { g: 1, pan: 0 }; const dx = p.x - ear.x, dz = p.z - ear.z, d = hypot(dx, (p.y ?? 0) - ear.y, dz); return { g: min(1, 14 / (d + 2)) ** 1.25, pan: max(-.8, min(.8, (dx * ear.rx + dz * ear.rz) / (d + 6))) }; };
  function chain(p, vol, t, dur, a = .002) { const w = place(p); if (!ac || !on || vol * w.g < .004 || live > 34) return null; const g = ac.createGain(), s = ac.createStereoPanner ? ac.createStereoPanner() : null; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * w.g, t + a); g.gain.exponentialRampToValueAtTime(.0008, t + a + dur); if (s) { s.pan.value = w.pan; g.connect(s).connect(muffle); } else g.connect(muffle); return g; }
  const done = n => { live++; n.onended = () => { live--; }; };
  function noise(p, vol, dur, type, f0, f1 = f0, q = .7, wait = 0, a = .002) { if (!ac) return; const t = ac.currentTime + wait, g = chain(p, vol, t, dur, a); if (!g) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = buf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(max(20, f1), t + dur); s.connect(f).connect(g); s.start(t, random()); s.stop(t + dur + a + .02); done(s); }
  function tone(p, vol, dur, f0, f1 = f0, type = 'sine', wait = 0, a = .002) { if (!ac) return; const t = ac.currentTime + wait, g = chain(p, vol, t, dur, a); if (!g) return; const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(max(16, f1), t + dur); o.connect(g); o.start(t); o.stop(t + dur + a + .02); done(o); }
  const bell = (p, vol, f, dur) => [1, 2.76, 5.4, 8.93].forEach((k, i) => tone(p, vol / (i + 1) ** 1.3, dur / (1 + i * .7), f * k, f * k * .995));
  const spread = x => x * (.94 + random() * .12);

  /** a hum that lives as long as it is fed: charging guns */
  function feed(key, p, level, f) { if (!ac || !on) return; let h = hum[key]; if (level <= 0) { if (h) { h.g.gain.setTargetAtTime(0, ac.currentTime, .03); h.o.stop(ac.currentTime + .2); delete hum[key]; } return; } if (!h) { const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'sine'; fl.type = 'lowpass'; fl.frequency.value = 900; g.gain.value = 0; o.connect(fl).connect(g); g.connect(muffle); o.start(); h = hum[key] = { o, g, fl }; } const w = place(p); h.g.gain.setTargetAtTime(level * w.g * .12, ac.currentTime, .03); h.o.frequency.setTargetAtTime(f, ac.currentTime, .03); h.fl.frequency.setTargetAtTime(400 + f * 5, ac.currentTime, .03); }

  const GUN = {
    breaker: (p, k) => { noise(p, .95 * k, .09, 'lowpass', 5200, 600); tone(p, 1 * k, .42, 165, 38); tone(p, .5 * k, .2, 330, 70, 'triangle'); noise(p, .4 * k, .5, 'lowpass', 900, 120, .5, .03); },
    needle: (p, k) => { noise(p, .5 * k, .05, 'highpass', 3000, 1500); tone(p, .4 * k, .14, 1500, 260, 'triangle'); tone(p, .35 * k, .12, 210, 70); },
    spray: (p, k) => { noise(p, .22 * k, .035, 'bandpass', spread(2600), 1200, .8); tone(p, .16 * k, .05, spread(260), 120, 'square'); },
    mortar: (p, k) => { tone(p, .8 * k, .22, 120, 260); noise(p, .4 * k, .14, 'bandpass', 420, 900, 1.2); },
  };
  function event(e, fr, me) {
    if (!ac || !on) return; const rec = id => fr.machines.find(m => m.id === id)?.p, big = e.gun === 'breaker' ? 1 : e.gun === 'needle' ? .5 : .16;
    switch (e.type) {
      case 'shot': GUN[e.gun]?.(e.p, (e.id === me ? 1 : .8) * (e.full ? 1 : .8)); break;
      case 'hit': if (e.gun === 'mortar') break; if (e.result === 'in') { noise(e.p, .7 * big + .1, .05, 'highpass', 2400, 900); tone(e.p, .9 * big, .2, 95, 45); } else if (e.result === 'stop') { bell(e.p, .6 * big + .04, spread(/front/.test(e.part) ? 118 : 168) * (big < .3 ? 3 : 1), .25 + big * 1.1); noise(e.p, .5 * big, .05, 'bandpass', 1700, 700); } else { tone(e.p, .3 * big + .05, .34, 900, 2400, 'sine'); noise(e.p, .22 * big, .12, 'highpass', 4200, 6000); } break;
      case 'bounce': tone(e.p, .16 * big + .03, .22, 1300, 2600); if (e.on === 'steel') bell(e.p, .16 * big, spread(420), .4); break;
      case 'thud': if (e.gun !== 'mortar') noise(e.p, .5 * big + .04, .1 + .1 * big, 'lowpass', 1400, 200); break;
      case 'break': noise(e.p ?? rec(e.id), .85, .26, 'bandpass', 700, 3400, 1.6); tone(rec(e.id), .5, .3, 200, 60, 'sawtooth'); bell(rec(e.id), .3, 230, .7); break;
      case 'blast': noise(e.p, 1, .4, 'lowpass', e.wet ? 500 : 2200, 80); tone(e.p, .9, .4, 110, 32); if (e.wet) noise(e.p, .5, .8, 'bandpass', 900, 2400, .7, .12); break;
      case 'clang': { const m = e.mass, v = min(1, e.speed * m / 5000); if (v > .05) bell(e.p, .4 * v, spread(max(90, 520 - m * .28)), .2 + v * .6); break; }
      case 'down': tone(rec(e.id), 1, .5, 62, 30, 'sine', .33); noise(rec(e.id), .7, .3, 'lowpass', 700, 90, .5, .33); if (e.id === me || e.by === me) duck(); break;
      case 'up': noise(rec(e.id), .16, .5, 'bandpass', 300, 1400, 3, 0, .1); tone(rec(e.id), .12, .5, 70, 190, 'sawtooth', 0, .1); break;
      case 'lock': tone(rec(e.id), e.id === me ? .22 : .1, 1.1, 1500, 2300, 'sine', 0, .3); noise(rec(e.id), .3, 1.2, 'highpass', 3000, 5000, .5, 0, .1); for (let k = 0; k < 6; k++) tone(rec(e.id), .06, .03, 2600 - k * 150, 2000, 'square', .5 + k * .16 + random() * .1); break;
      case 'unlock': if (e.id === me) { tone(null, .16, .09, 520); tone(null, .16, .14, 780, 780, 'sine', .09); } break;
      case 'gadget': noise(rec(e.id), .6, e.kind === 'tank' ? 1 : .2, 'highpass', 1800, 5200, .5); if (e.kind === 'bolts') { noise(rec(e.id), .9, .12, 'lowpass', 4000, 400); bell(rec(e.id), .5, 150, .9); } break;
      case 'mount': bell(rec(e.id), .4, 320, .3); noise(rec(e.id), .4, .05, 'bandpass', 1500); tone(rec(e.id), .2, .12, 300, 600, 'square', .08); break;
      case 'crane': case 'return': noise(rec(e.id), .25, .4, 'bandpass', 500, 1200, 4); tone(rec(e.id), .6, .22, 80, 40, 'sine', .15); break;
      case 'wreck': noise(rec(e.id), .5, .3, 'bandpass', 300, 2600, 1, 0, .28); tone(rec(e.id), .9, .7, 70, 28, 'sine', .3); break;
      case 'burst': noise(e.p, 1, .6, 'lowpass', 2600, 70); tone(e.p, 1, .7, 80, 26); for (let k = 0; k < 6; k++) bell(e.p, .1, 300 + random() * 700, .25); break;
      case 'sudden': case 'over': horn(e.type === 'over'); break;
    }
  }
  const duck = () => { const t = ac.currentTime; muffle.frequency.cancelScheduledValues(t); muffle.frequency.setValueAtTime(700, t); muffle.frequency.setValueAtTime(700, t + .28); muffle.frequency.exponentialRampToValueAtTime(18000, t + .7); };
  const horn = long => { for (const f of [174.6, 220, 261.6]) { tone(null, .13, long ? 1.4 : .55, f, f, 'sawtooth', 0, .05); } };
  return {
    start, event, horn, feed, get running() { return !!ac && ac.state === 'running'; },
    listen(p, f) { ear = { x: p.x, y: p.y, z: p.z, rx: -f.z, rz: f.x }; },
    set(v) { on = v; if (out) out.gain.value = v ? .85 : 0; if (!v) for (const k in hum) feed(k, null, 0, 0); },
    sleep(v) { if (ac) (v ? ac.suspend() : ac.resume()).catch(() => {}); }, quiet() { for (const k in hum) { const h = hum[k]; try { h.g.gain.value = 0; h.o.stop(); } catch { /* already gone */ } delete hum[k]; } },
    click() { tone(null, .16, .05, 620, 420, 'triangle'); noise(null, .1, .02, 'highpass', 3000); }, clack() { noise(null, .4, .06, 'bandpass', 1200, 500); tone(null, .4, .12, 190, 90); bell(null, .16, 410, .35); },
    trick(first) { const f = first ? [392, 523.3, 659.3, 784] : [523.3, 784]; f.forEach((x, i) => { tone(null, .15, .3, x, x, 'triangle', i * .07); tone(null, .06, .4, x * 2, x * 2, 'sine', i * .07); }); }, warn() { tone(null, .14, .1, 740, 740, 'square'); },
    foot(p, k) { noise(p, .16 * k, .06, 'lowpass', 900, 200); tone(p, .22 * k, .09, 90, 48); }, done() { tone(null, .12, .1, 660, 990); },
  };
}
