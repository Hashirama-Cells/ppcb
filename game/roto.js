// The fight picture: two bugs who have turned into people, cut out of coloured paper, one colour each.
// Everything is a pure function of the scene and the time, so any moment can be drawn again.
//
//   Roto.draw(g, width, height, scene, time) -> { beads, buttons, heads }
//     g is a 2D context already scaled for the screen; width and height are in CSS pixels; time is in seconds.
//     scene = {
//       calm: false,                 // stills the wobbling edge and the shaking
//       fighters: [you, rival],      // each: { kind, name, hp, max, tired 0..1, glow 0..3, damage, act, p 0..1, size 1..3, colour }
//       clash: { p, winner: 0|1, sizes: [1..3, 1..3] } | null,   // two flashes meet and one eats the other
//       reserve: { buttons: 100, beads: 80 }                     // clear room kept at the bottom (optional)
//     }
//   act: idle, taunt, wind, strike, hit, winded, win, lose, burst. p says how far through it is (loops ignore it).
//   Roto.seconds(act, size) is how long each one is meant to take.
const Roto = (() => {
  const TAU = Math.PI * 2, FPS = 12; // drawn on twos
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t), easeIn = (t) => t * t * t, easeOut = (t) => 1 - (1 - t) ** 3;
  const back = (t) => 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2; // shoots past and settles
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const HOLE = "#0a242b", SHADE = "rgba(3,14,20,.42)", FONT = 'Fredoka, ui-rounded, "Trebuchet MS", system-ui, sans-serif';

  const COLOURS = { lime: "#d8f56a", peach: "#ffb084", ice: "#96ebff", rose: "#ff82a0", snow: "#f6f8ff", gold: "#ffd640", moth: "#c9a48a", wisp: "#b9c8ff", spider: "#ff6e50" };
  const NAMES = { lime: "Norm", peach: "Clem", ice: "Inga", rose: "Radish", snow: "Gran", gold: "Gilbert", moth: "Moth", wisp: "Wisp", spider: "Spider" };

  // Build: h height, leg/arm length, neck, head size, sw/hw shoulder and hip half widths, w limb thickness, chest/waist round.
  const base = { h: 1, leg: 1, arm: 1, torso: 1, neck: 1, head: 1, sw: 1, hw: 1, w: 1, chest: 1, waist: 1, belly: 0, puff: 0, foot: 1 };
  const BUILD = {
    lime: { ...base },
    peach: { ...base, h: 0.96, leg: 0.68, arm: 0.92, head: 1.02, sw: 1.1, hw: 1.5, w: 1.4, chest: 1.3, waist: 1.6, belly: 1, neck: 0.3 },
    ice: { ...base, h: 1.08, leg: 1.2, arm: 1.16, torso: 1.02, neck: 2.3, head: 0.84, sw: 0.78, hw: 0.62, w: 0.64, chest: 0.66, waist: 0.56, foot: 0.95 },
    rose: { ...base, h: 0.74, leg: 0.72, arm: 0.9, torso: 0.82, neck: 0.3, head: 1.62, sw: 0.92, hw: 1, w: 1.15, chest: 1.05, waist: 1.15 },
    snow: { ...base, h: 0.88, leg: 0.84, neck: 0.5, head: 1.08, sw: 0.95, hw: 1.15, w: 0.78, chest: 1, waist: 1.15 },
    gold: { ...base, h: 1.02, leg: 0.96, neck: 0.8, head: 0.94, sw: 1.55, hw: 0.7, w: 0.86, chest: 1.45, waist: 0.62, puff: 1, foot: 1.2 },
    moth: { ...base, h: 1.02, leg: 0.8, arm: 1.3, head: 1.02, neck: 0.3, sw: 1.42, hw: 1.05, w: 1.3, chest: 1.3, waist: 1.05 },
    wisp: { ...base, h: 1.02, leg: 0.95, arm: 1.1, neck: 1.1, head: 1.12, sw: 0.9, hw: 0.5, w: 0.56, chest: 0.72, waist: 0.4 },
    spider: { ...base, h: 1.04, leg: 1.16, arm: 1.14, torso: 0.82, neck: 0.5, head: 1, sw: 0.82, hw: 0.75, w: 0.52, chest: 0.68, waist: 0.6, foot: 0.7 },
  };

  // ======================================================================= poses
  // Hands are [out, up, forward] from the shoulder; feet [out, up, forward] from the hip, on the floor.
  const REST = {
    hx: 0, hy: 0, hz: 0, lean: 0.03, side: 0, tw: 0, np: 0, nr: 0, ny: 0, tip: 0, pit: 0, spin: 0, sq: 1, lift: 0, spread: 1,
    la: [0.14, -0.57, 0.04], ra: [0.14, -0.57, 0.04], le: [0.8, -0.1, -0.6], re: [0.8, -0.1, -0.6],
    lf: [0.05, 0, 0.02], rf: [0.07, 0, -0.04], lk: [0.15, 0, 1], rk: [0.15, 0, 1],
    lg: "fist", rg: "fist", eyes: "open", mouth: "flat",
  };

  // How each one stands when nothing is happening. t is time in seconds, already on twos.
  function stance(kind, t, i) {
    const br = Math.sin(t * 3 + i * 2), sl = Math.sin(t * 1.5 + i), beat = (every, long) => ((t + i * 1.7) % every) < long;
    const p = { ...REST, hy: br * 0.012, hx: sl * 0.015, lean: 0.04 + br * 0.015 };
    switch (kind) {
      case "lime": // neat: one hand behind his back, and forever straightening his bow tie
        p.la = [-0.08, -0.4, -0.24]; p.le = [1, 0, -0.3]; p.lf = [-0.01, 0, 0.03]; p.rf = [0.02, 0, -0.03]; p.np = -0.05; p.eyes = "open"; p.mouth = "smug";
        if (beat(4.2, 1.3)) { p.ra = [-0.19, -0.12 + Math.sin(t * 16) * 0.015, 0.2]; p.re = [1, -0.3, 0]; p.np = 0.12; p.rg = "point"; } else { p.ra = [0.22, -0.52, 0.06]; }
        break;
      case "peach": // planted wide, hands on the belly, licking her lips
        p.lf = [0.15, 0, 0.04]; p.rf = [0.17, 0, -0.04]; p.hy = -0.03 + br * 0.015; p.side = sl * 0.07; p.lean = -0.05;
        p.la = [-0.02, -0.4, 0.3]; p.ra = [0.0, -0.34 + Math.sin(t * 6) * 0.035, 0.31]; p.le = [1, 0.1, -0.1]; p.re = [1, 0.1, -0.1]; p.lg = p.rg = "open"; p.mouth = beat(3, 1.2) ? "tongue" : "grin";
        break;
      case "ice": // as little movement as she can manage: one hip, chin up
        p.hy = 0; p.hx = -0.06; p.side = 0.09; p.lean = -0.06; p.np = -0.24; p.nr = -0.1; p.lf = [-0.02, 0, 0.0]; p.rf = [0.12, 0, 0.16];
        p.la = [-0.02, -0.48, -0.02]; p.le = [1, 0.15, -0.3]; p.ra = [0.3, -0.36 + br * 0.008, 0.16]; p.re = [0.2, -1, -0.3]; p.rg = "point"; p.eyes = beat(3.5, 2.2) ? "shut" : "half"; p.mouth = "flat";
        break;
      case "rose": // a very small boxer on her toes
        p.hy = -0.04 + Math.abs(Math.sin(t * 5.2 + i)) * 0.07; p.lf = [0.09, Math.max(0, Math.sin(t * 5.2 + i)) * 0.05, 0.12]; p.rf = [0.1, Math.max(0, -Math.sin(t * 5.2 + i)) * 0.05, -0.1];
        p.la = [0.04, -0.05 + Math.sin(t * 10.4) * 0.04, 0.34]; p.ra = [0.08, -0.14 - Math.sin(t * 10.4) * 0.04, 0.3]; p.le = [0.6, -1, 0]; p.re = [0.6, -1, 0]; p.lean = 0.1; p.eyes = "mad"; p.mouth = "pout";
        break;
      case "snow": // bent over, needles going
        p.lean = 0.56 + br * 0.02; p.hy = -0.1; p.hz = -0.08; p.np = -0.34; p.lf = [0.08, 0, 0.1]; p.rf = [0.09, 0, -0.06];
        p.la = [-0.12, -0.27 + Math.sin(t * 9) * 0.02, 0.36]; p.ra = [-0.12, -0.27 - Math.sin(t * 9) * 0.02, 0.36]; p.le = [1, -0.4, -0.3]; p.re = [1, -0.4, -0.3]; p.eyes = "open"; p.mouth = beat(2.6, 1) ? "talk" : "flat";
        break;
      case "gold": // chest out, fists on hips, one boot forward so that you see it
        p.lean = -0.14; p.np = -0.22; p.hy = br * 0.008; p.lf = [0.06, 0, -0.08]; p.rf = [0.1, 0, 0.26];
        p.la = [-0.04, -0.46, -0.02]; p.ra = [-0.04, -0.46, -0.02]; p.le = [1, 0.1, 0]; p.re = [1, 0.1, 0]; p.eyes = "half"; p.mouth = "smug";
        if (beat(3.8, 1)) { p.ra = [-0.08, 0.16, 0.2]; p.re = [1, -0.2, 0]; p.rg = "open"; p.nr = 0.16; p.eyes = "shut"; } // smoothing his plume
        break;
      case "moth": // slouched, long arms swinging
        p.lean = 0.34 + br * 0.03; p.hy = -0.1; p.np = -0.3; p.lf = [0.14, 0, 0.08]; p.rf = [0.15, 0, -0.08];
        p.la = [0.14, -0.72, 0.14 + sl * 0.08]; p.ra = [0.14, -0.72, 0.14 - sl * 0.08]; p.le = [1, 0.2, -0.4]; p.re = [1, 0.2, -0.4]; p.lg = p.rg = "open"; p.eyes = "dim"; p.mouth = "open";
        break;
      case "wisp": // never quite on the ground
        p.lift = 0.24 + Math.sin(t * 2.3 + i) * 0.07; p.side = sl * 0.14; p.hx = sl * 0.08; p.lean = -0.04;
        p.la = [0.42, -0.3 + br * 0.07, 0.14]; p.ra = [0.42, -0.3 - br * 0.07, 0.14]; p.le = [0, -1, -0.5]; p.re = [0, -1, -0.5]; p.lg = p.rg = "open"; p.lf = [-0.04, 0, -0.1]; p.rf = [-0.04, 0.1, -0.2]; p.mouth = "o";
        break;
      case "spider": // low and wide, hands drumming
        p.hy = -0.2 + br * 0.015; p.lean = 0.16; p.lf = [0.26, 0, 0.1]; p.rf = [0.27, 0, -0.1]; p.lk = [1, 0.3, 0.5]; p.rk = [1, 0.3, 0.5];
        p.la = [-0.08, -0.2 + Math.sin(t * 8) * 0.025, 0.36]; p.ra = [-0.08, -0.2 - Math.sin(t * 8) * 0.025, 0.36]; p.le = [1, 0.4, -0.3]; p.re = [1, 0.4, -0.3]; p.lg = p.rg = "open"; p.mouth = "grin";
        break;
    }
    return p;
  }

  function blend(a, b, k) {
    const out = {};
    for (const key in a) {
      const x = a[key], y = b[key];
      out[key] = typeof x === "number" ? mix(x, y, k) : Array.isArray(x) ? [mix(x[0], y[0], k), mix(x[1], y[1], k), mix(x[2], y[2], k)] : k < 0.5 ? x : y;
    }
    return out;
  }
  // keys: [at, changes, how]. Changes are laid over the stance, not over each other.
  function track(start, keys, u) {
    let a = [0, {}], b = keys[0];
    for (let n = 0; n < keys.length; n++) { b = keys[n]; if (u <= b[0]) break; a = b; }
    const A = { ...start, ...a[1] }, B = { ...start, ...b[1] }, span = b[0] - a[0];
    return span <= 0 ? B : blend(A, B, (b[2] || ease)(clamp((u - a[0]) / span, 0, 1)));
  }

  // The throwing arm is always the right one.
  const COCK = {
    1: { ra: [0.34, 0.08, -0.26], re: [1, -0.6, -0.4], rg: "point", la: [-0.04, -0.14, 0.4], lg: "point", tw: -0.45, lean: -0.08, hz: -0.06, np: -0.08, eyes: "wink", mouth: "smug" },
    2: { ra: [0.24, -0.34, -0.4], re: [1, 0, -0.5], rg: "open", la: [-0.3, -0.3, 0.2], lg: "open", tw: -0.75, lean: 0.14, hz: -0.1, hy: -0.14, lf: [0.12, 0, 0.22], rf: [0.14, 0, -0.24], eyes: "mad", mouth: "grin" },
    3: { ra: [0.18, 0.56, -0.22], re: [1, 0, -0.6], rg: "open", la: [0.06, 0.02, 0.56], lg: "point", tw: -0.9, lean: -0.34, hz: -0.14, lf: [0.06, 0.52, 0.3], rf: [0.08, 0, -0.14], side: 0.12, np: 0.1, eyes: "squeeze", mouth: "teeth" },
  };
  function wind(rest, size, u, t) {
    if (size < 3) {
      const c = COCK[size] || COCK[1];
      return track(rest, [[0.22, { ra: [0.1, -0.3, 0.3], tw: 0.25, lean: 0.14, hz: 0.04, mouth: "o" }], [0.62, c, back], [1, { ...c, hy: (c.hy || rest.hy) - 0.03, hx: 0.05 }]], u);
    }
    const c = COCK[3], p = track(rest, [
      [0.18, { hy: -0.34, lean: 0.5, la: [-0.24, -0.42, 0.34], ra: [-0.24, -0.42, 0.34], lf: [0.14, 0, 0.14], rf: [0.16, 0, -0.14], np: 0.2, eyes: "squeeze", mouth: "teeth" }],
      [0.4, c, back],
      [0.56, { ...c, ra: [0.5, -0.1, -0.44], tw: -1.1 }],
      [0.7, { ...c, ra: [0.02, 0.62, 0.04], tw: -0.6, lf: [0.1, 0.66, 0.34] }], // round it goes
      [0.82, { ...c, side: -0.34, hx: -0.18, la: [0.56, 0.24, -0.1], lg: "open", lf: [0.3, 0.3, 0.1], eyes: "wide", mouth: "o" }], // nearly over
      [1, { ...c, mouth: "teeth" }],
    ], u);
    if (u > 0.84) { const w = Math.sin(t * 19); p.side += w * 0.05; p.lf = [p.lf[0], p.lf[1] + w * 0.04, p.lf[2]]; }
    return p;
  }
  function strike(rest, size, u) {
    const big = size === 3 ? 1.25 : size === 2 ? 1.05 : 0.9;
    return track(rest, [
      [0, COCK[size] || COCK[1]],
      [0.2, { ra: [-0.14, 0.04, 0.62], re: [1, -0.2, 0], rg: "open", la: [0.34, -0.2, -0.4], lg: "open", tw: 0.6, lean: 0.34 * big, hz: 0.28 * big, hy: -0.12, rf: [0.08, 0.04, 0.55 * big], lf: [0.1, 0, -0.34], np: -0.25, eyes: "mad", mouth: "wide" }, easeOut],
      [0.42, { ra: [-0.38, -0.46, 0.3], re: [1, 0.3, 0], la: [0.46, 0.16, -0.36], lg: "open", tw: 0.85, lean: 0.78 * big, hz: 0.42 * big, hy: -0.18, rf: [0.08, 0, 0.55 * big], lf: [0.14, 0.42 * big, -0.5], np: -0.45, eyes: "wide", mouth: "o" }],
      [0.68, { ra: [0.5, 0.16, 0.1], la: [0.5, -0.1, -0.1], lg: "open", rg: "open", lean: -0.2, side: 0.22, hz: 0.2, rf: [0.08, 0.16, 0.3], lf: [0.14, 0, -0.14], eyes: "wide", mouth: "teeth" }],
      [1, {}, back],
    ], u);
  }
  function hit(rest, size, u, t) {
    const b = size === 3 ? 1.3 : size === 2 ? 1.05 : 0.8;
    const p = track(rest, [
      [0.1, { lean: -0.6 * b, np: -0.65, nr: 0.3, hz: -0.24 * b, hy: 0.03, la: [0.46, 0.3, 0.1], ra: [0.34, 0.46, -0.1], le: [1, -0.5, 0], re: [1, -0.5, 0], lg: "open", rg: "open", rf: [0.12, 0.44 * b, 0.42], lf: [0.06, 0, -0.1], side: -0.14, eyes: "wide", mouth: "wide", spread: 1.25 }, easeOut],
      [0.34, { lean: -0.38 * b, np: 0.3, nr: -0.3, hz: -0.38 * b, la: [0.5, -0.2, -0.3], ra: [0.3, 0.5, 0.2], lg: "open", rg: "open", rf: [0.16, 0.08, 0.14], lf: [0.14, 0.36 * b, -0.32], side: 0.3, eyes: "swirl", mouth: "wavy" }],
      [0.6, { lean: 0.55, np: 0.35, hz: -0.28 * b, hy: -0.24, la: [0.34, -0.1, 0.36], ra: [0.4, -0.3, 0.2], lg: "open", rg: "open", lf: [0.18, 0, -0.26], rf: [0.2, 0, 0.14], eyes: "squeeze", mouth: "wavy", spread: 0.75 }],
      [0.8, { lean: -0.12, hy: -0.03, eyes: "open", mouth: "pout" }],
      [1, {}],
    ], u);
    if (u > 0.14 && u < 0.56) { // arms going round like a windmill
      const a = t * 17, k = Math.sin(((u - 0.14) / 0.42) * Math.PI);
      p.la = [p.la[0], p.la[1] + Math.sin(a) * 0.3 * k, p.la[2] + Math.cos(a) * 0.3 * k]; p.ra = [p.ra[0], p.ra[1] - Math.sin(a) * 0.3 * k, p.ra[2] - Math.cos(a) * 0.3 * k];
    }
    return p;
  }
  function winded(rest, t) {
    const h = Math.sin(t * 7.5);
    return { ...rest, lift: rest.lift * 0.3, lean: 0.86 + h * 0.07, hy: -0.2 + h * 0.025, hz: -0.14, np: -0.3 - h * 0.14, nr: 0.14, lf: [0.16, 0, 0.1], rf: [0.17, 0, -0.04], lk: [0.6, 0, 1], rk: [0.6, 0, 1], la: [-0.0, -0.5, 0.06], ra: [-0.0, -0.5, 0.06], le: [1, 0.2, 0.2], re: [1, 0.2, 0.2], lg: "open", rg: "open", eyes: "half", mouth: "pant", spread: 0.6 + h * 0.12, side: 0 };
  }
  function taunt(rest, t, i) {
    const s = Math.sin(t * 9), c = Math.cos(t * 4.5);
    // come on then: one hand out beckoning, or both thumbs at the temples
    return i === 0
      ? { ...rest, lean: -0.12, hx: c * 0.06, side: -c * 0.1, la: [-0.04, -0.45, -0.02], le: [1, 0.1, 0], ra: [0.3, -0.06 + s * 0.1, 0.45], re: [0.6, -1, 0], rg: s > 0 ? "open" : "fist", ny: 0.5, mouth: "tongue", eyes: "wink" }
      : { ...rest, lean: 0.3, hx: c * 0.09, side: c * 0.16, nr: -c * 0.3, np: -0.3, la: [-0.02, 0.16, 0.12], ra: [-0.02, 0.16, 0.12], le: [1, -0.2, 0], re: [1, -0.2, 0], lg: s > 0 ? "open" : "fist", rg: s > 0 ? "open" : "fist", lf: [0.14, s > 0 ? 0.1 : 0, 0.06], rf: [0.14, s < 0 ? 0.1 : 0, 0], eyes: "squeeze", mouth: "tongue" };
  }
  function win(rest, t, u, i) {
    const s = Math.sin(t * 8), up = Math.abs(Math.sin(t * 4));
    const dance = { ...rest, lift: rest.lift + up * 0.1, hy: -0.08 + up * 0.04, hx: s * 0.1, side: -s * 0.18, lean: -0.14, nr: s * 0.22, np: -0.2, la: [0.34, 0.3 + s * 0.22, 0.1], ra: [0.34, 0.3 - s * 0.22, 0.1], le: [1, -0.6, 0], re: [1, -0.6, 0], rg: "point", lg: "point", lf: [0.1, s > 0 ? 0.3 : 0, s > 0 ? 0.2 : 0], rf: [0.1, s < 0 ? 0.3 : 0, s < 0 ? 0.2 : 0], eyes: "shut", mouth: "wide", spread: 1.2 };
    if (i === 0 && u >= 0.75) return { ...dance, ny: 2.0, nr: 0.12, eyes: "wink", mouth: "grin", ra: [0.36, -0.02, 0.1], rg: "thumb", la: [-0.04, -0.45, 0], lg: "fist", le: [1, 0.1, 0], lift: rest.lift, hx: 0.04, side: -0.06, lf: [0.1, 0, 0], rf: [0.14, 0, 0.1], hy: -0.02 }; // looks round at you
    return u < 0.2 ? blend(rest, dance, ease(u / 0.2)) : dance;
  }
  function lose(rest, u, t) {
    const p = track(rest, [
      [0.14, { side: 0.34, hx: 0.12, la: [0.5, 0.2, 0], ra: [0.44, -0.1, 0], lg: "open", rg: "open", lf: [0.05, 0.3, 0], np: -0.3, eyes: "swirl", mouth: "wavy" }],
      [0.3, { side: -0.34, hx: -0.14, spin: 1.2, la: [0.4, -0.2, 0.1], ra: [0.5, 0.26, 0], lg: "open", rg: "open", rf: [0.05, 0.28, 0], eyes: "swirl", mouth: "wavy" }],
      [0.46, { side: 0.1, spin: 0.4, hy: -0.42, lean: 0.34, np: 0.45, la: [0.18, -0.55, 0.12], ra: [0.18, -0.55, 0.12], lk: [0.4, 0, 1], rk: [0.4, 0, 1], eyes: "cross", mouth: "wavy", lift: 0, spread: 0.6 }, easeIn],
      [0.6, { side: -0.06, hy: -0.4, lean: 0.14, np: -0.3, la: [0.1, -0.2, 0.3], ra: [0.34, -0.5, 0], lg: "point", eyes: "cross", mouth: "o", lift: 0, spread: 0.5 }], // one last word
      [0.82, { tip: 1.36, hy: -0.3, lean: 0.1, np: 0.2, la: [0.4, 0.3, 0], ra: [0.14, -0.5, 0.1], lg: "open", rg: "open", lf: [0.2, 0.16, 0.14], rf: [0.06, 0, -0.1], eyes: "cross", mouth: "tongue", lift: 0, spread: 0.45 }, easeIn],
      [0.9, { tip: 1.24, hy: -0.3, np: 0.3, la: [0.4, 0.34, 0], ra: [0.14, -0.5, 0.1], lg: "open", rg: "open", lf: [0.24, 0.36, 0.14], rf: [0.06, 0, -0.1], eyes: "cross", mouth: "tongue", lift: 0, spread: 0.5 }],
      [1, { tip: 1.36, hy: -0.3, np: 0.25, la: [0.4, 0.32, 0], ra: [0.14, -0.5, 0.1], lg: "open", rg: "open", lf: [0.2, 0.18, 0.14], rf: [0.06, 0, -0.1], eyes: "cross", mouth: "tongue", lift: 0, spread: 0.45 }],
    ], u);
    if (u >= 1) { const w = (t % 1.6) < 0.25 ? 0.14 : 0; p.lf = [p.lf[0], p.lf[1] + w, p.lf[2]]; }
    return p;
  }
  // Just become a person: squashed, then up like a spring, then "what are these", then pretends it meant to.
  function reborn(rest, u) {
    return track(rest, [
      [0.001, { sq: 0.35, hy: -0.3, spread: 0.2, la: [0.2, -0.2, 0.1], ra: [0.2, -0.2, 0.1], eyes: "squeeze", mouth: "teeth" }],
      [0.2, { sq: 1.14, la: [0.5, 0.34, 0], ra: [0.5, 0.34, 0], lg: "open", rg: "open", spread: 1.3, lf: [0.16, 0, 0], rf: [0.16, 0, 0], eyes: "wide", mouth: "o", lift: 0.1 }, back],
      [0.42, { la: [-0.04, -0.06, 0.36], ra: [-0.04, -0.06, 0.36], lg: "open", rg: "open", np: 0.45, lean: 0.14, eyes: "wide", mouth: "o", nr: 0.2 }],
      [0.6, { la: [0.3, -0.16, 0.3], ra: [-0.04, -0.06, 0.36], lg: "open", rg: "open", np: -0.3, nr: -0.24, tw: 0.4, lf: [0.1, 0.34, 0.16], eyes: "wide", mouth: "wavy" }],
      [0.82, { lean: -0.16, np: -0.2, la: [-0.04, -0.46, 0], le: [1, 0.1, 0], ra: [0.14, 0.24, 0.16], rg: "open", rf: [0.1, 0, 0.24], eyes: "shut", mouth: "smug" }, back],
      [1, {}],
    ], u);
  }

  const SECONDS = { idle: 2, taunt: 2, winded: 2, wind: [0.55, 0.55, 0.7, 1.3], strike: 0.7, hit: 0.9, win: 2.4, lose: 1.8, burst: 2.2 };
  const seconds = (act, size = 1) => (act === "wind" ? SECONDS.wind[size] : SECONDS[act] || 1);
  const BURST_AT = 0.4; // where in "burst" the bug pops

  // The pose of fighter i, `ago` drawings ago. That is how arms, heads and feelers trail behind the body.
  function poseAt(f, i, t, ago) {
    const size = f.size || 1, act = f.act || "idle", when = t - ago / FPS;
    const dur = seconds(act, size), u = clamp((f.p || 0) - ago / FPS / dur, 0, 1);
    const rest = stance(f.kind, when, i), worn = clamp(f.tired || 0, 0, 1);
    const trip = (when + i * 2.3) % 4.5;
    if (act === "idle" && trip < 0.6) { const k = Math.sin((trip / 0.6) * Math.PI); rest.side += k * 0.24; rest.hy -= k * 0.05; rest.hx += k * 0.07; rest.nr -= k * 0.3; rest.ra = [rest.ra[0] + k * 0.3, rest.ra[1] + k * 0.45, rest.ra[2]]; }
    if (worn > 0.45 && (act === "idle" || act === "taunt")) { rest.lean += worn * 0.2; rest.hy -= worn * 0.07; rest.np += worn * 0.1; }
    switch (act) {
      case "taunt": return taunt(rest, when, i);
      case "wind": return wind(rest, size, u, when);
      case "strike": return strike(rest, size, u);
      case "hit": return hit(rest, size, u, when);
      case "winded": return winded(rest, when);
      case "win": return win(rest, when, u, i);
      case "lose": return lose(rest, u, when);
      case "burst": return reborn(rest, clamp((u - BURST_AT) / (1 - BURST_AT), 0, 1));
      default: return rest;
    }
  }

  // ======================================================================= camera and bones
  function layout(W, H, reserve) {
    const buttons = reserve?.buttons ?? 100, beads = reserve?.beads ?? Math.round(clamp(H * 0.11, 70, 92));
    const floor = H - buttons - beads - 2, tall = Math.min(floor * 0.53, W * 0.86), dp = 3.2, dr = dp * 1.7, camY = 2.7;
    const f = (tall / 1.8) * dp, hz = floor - (f * camY) / dp;
    const me = { x: ((W * 0.33 - W / 2) * dp) / f, z: dp, yaw: 0.62 }, him = { x: ((W * 0.69 - W / 2) * dr) / f, z: dr, yaw: Math.PI + 0.5 };
    return { W, H, f, hz, camY, floor, tall, buttons, beads, spots: [me, him], mid: { x: (me.x + him.x) / 2, z: (me.z + him.z) / 2 } };
  }
  const project = (L, p) => { const k = L.f / Math.max(0.6, p[2]); return [L.W / 2 + p[0] * k, L.hz + (L.camY - p[1]) * k, k]; };

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return mul(a, 1 / l); };
  const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; }; // + leans forward
  const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; }; // + turns to the right
  const rotZ = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]]; }; // + tips to the right

  // Two bones from root to target, the joint bent toward the pole. Returns [joint, end].
  function ik(root, target, a, b, pole) {
    let d = sub(target, root); const len = Math.hypot(d[0], d[1], d[2]) || 1e-4, u = mul(d, 1 / len), r = clamp(len, Math.abs(a - b) + 0.01, a + b - 0.002);
    const cos = clamp((a * a + r * r - b * b) / (2 * a * r), -1, 1), v = norm(sub(pole, mul(u, dot3(pole, u))));
    return [add(root, add(mul(u, a * cos), mul(v, a * Math.sqrt(1 - cos * cos)))), add(root, mul(u, r))];
  }

  // Joints in the fighter's own space, then stood on its spot in the world.
  function skeleton(L, f, i, pose) {
    const B = BUILD[f.kind] || BUILD.lime, S = B.h, spot = L.spots[i], p = pose;
    const legA = 0.45 * B.leg * S, armA = 0.32 * B.arm * S, hipH = legA * 2 * 0.975 + 0.07;
    const pelvis = [p.hx * S, hipH + p.hy * S, p.hz * S];
    const torso = (v) => rotY(rotZ(rotX(v, p.lean), p.side), p.tw * 0.45);
    const up = (y, z = 0, x = 0) => add(pelvis, torso([x * S, y * B.torso * S, z * S]));
    const J = { B, S, pelvis, waist: up(0.17, 0.0), chest: up(0.37, 0.01), neckBase: up(0.5) };
    const headR = 0.155 * B.head * S;
    const headDir = norm(add(torso([0, 1, 0]), [0, 0.8, 0]));
    J.headR = headR;
    J.head = add(J.neckBase, mul(headDir, (0.05 * B.neck) * S + headR * 0.86));
    J.head = add(J.head, rotY([Math.sin(p.nr) * headR * 0.9, -Math.sin(Math.max(0, p.np)) * headR * 0.45, Math.sin(p.np) * headR * 0.8], p.tw * 0.3));
    const face = (v) => rotY(rotZ(rotX(v, p.np + p.lean * 0.12), p.nr + p.side * 0.6), p.ny + p.tw * 0.3);
    J.face = { r: face([1, 0, 0]), u: face([0, 1, 0]), f: face([0, 0, 1]) };
    J.torso = torso;
    for (const [n, side] of [["l", -1], ["r", 1]]) {
      const sh = add(pelvis, rotY(rotZ(rotX([side * 0.19 * B.sw * S, 0.45 * B.torso * S, 0], p.lean), p.side), p.tw));
      const a = p[n + "a"], pole = p[n + "e"], reach = (armA * 2) / 0.64;
      const goal = add(sh, rotY(rotX([side * a[0] * reach, a[1] * reach, a[2] * reach], p.lean * 0.4), p.tw * 0.75));
      const [el, hand] = ik(sh, goal, armA, armA * 0.97, rotY([side * pole[0], pole[1], pole[2]], p.tw * 0.5));
      J[n + "Sh"] = sh; J[n + "El"] = el; J[n + "Hand"] = hand;
      const hip = add(pelvis, [side * 0.095 * B.hw * S, -0.02 * S, 0]);
      const ft = p[n + "f"], k = p[n + "k"];
      const foot = [side * (0.095 * B.hw + ft[0] * Math.max(0.6, B.leg)) * S, 0.07 * S + ft[1] * S, ft[2] * Math.max(0.6, B.leg) * S];
      const [knee, ankle] = ik(hip, foot, legA, legA, [side * k[0], k[1], k[2]]);
      J[n + "Hip"] = hip; J[n + "Knee"] = knee; J[n + "Foot"] = ankle;
      J[n + "Toe"] = add(ankle, [side * 0.07 * S * B.foot, -0.035 * S - Math.min(0, ankle[1] - 0.07 * S) - Math.min(0.09, Math.max(0, ft[1] - 0.1)) * S, 0.17 * S * B.foot]);
    }
    // the whole of it: tipped over, spun, squashed, set down on its spot
    const yaw = spot.yaw + p.spin * (i ? -1 : 1), c = Math.cos(yaw), s = Math.sin(yaw), lift = p.lift * S;
    const wide = p.sq < 1 ? 1 + (1 - p.sq) * 0.6 : 1 - (p.sq - 1) * 0.4;
    J.tipped = Math.abs(p.tip);
    J.w = (v) => {
      let [x, y, z] = v; x *= wide; y *= p.sq; z *= wide;
      if (p.tip) { const a = p.tip * (i ? -1 : 1); const cs = Math.cos(a), sn = Math.sin(a); [x, y] = [x * cs + y * sn, -x * sn + y * cs]; y += Math.abs(sn) * 0.14 * S; }
      return [spot.x + x * c + z * s, y + lift, spot.z - x * s + z * c];
    };
    J.d = (v) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; // a direction
    return J;
  }

  // ======================================================================= cutting paper
  // Every outline is a list of screen points, nudged by a hand that never traces the same line twice.
  function cutter(boil, amp) {
    let n = boil * 977;
    return (pts, step = 7, strength = 1) => {
      n += 13;
      const a = rnd(n) * TAU, b = rnd(n + 5) * TAU, out = [], A = amp * strength;
      let s = 0;
      for (let k = 0; k < pts.length; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[(k + 1) % pts.length], len = Math.hypot(x1 - x0, y1 - y0), m = Math.max(1, Math.round(len / step));
        const nx = len ? (y1 - y0) / len : 0, ny = len ? -(x1 - x0) / len : 0;
        for (let j = 0; j < m; j++) {
          const q = j / m, r = rnd(n * 1.7 + k * 13.1 + j * 7.7);
          const d = (Math.sin(s * 0.19 + a) * 0.7 + Math.sin(s * 0.57 + b) * 0.45 + (r - 0.5) * 1.3 + (r > 0.955 ? 2.4 : 0)) * A; // tremor, and a snag now and then
          out.push([x0 + (x1 - x0) * q + nx * d, y0 + (y1 - y0) * q + ny * d]);
          s += len / m;
        }
      }
      return out;
    };
  }
  const trace = (path, pts) => { path.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) path.lineTo(pts[k][0], pts[k][1]); path.closePath(); };
  const ring = (cx, cy, rx, ry, n = 14, turn = 0) => { const out = [], c = Math.cos(turn), s = Math.sin(turn); for (let k = 0; k < n; k++) { const a = (k / n) * TAU, x = Math.cos(a) * rx, y = Math.sin(a) * ry; out.push([cx + x * c - y * s, cy + x * s + y * c]); } return out; };
  // A stick that is thicker at one end, round at both. Always wound the same way, so that they join up.
  function capsule(x0, y0, r0, x1, y1, r1) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d <= Math.abs(r0 - r1) + 0.5) return r0 > r1 ? ring(x0, y0, r0, r0, 10) : ring(x1, y1, r1, r1, 10);
    const a = Math.atan2(y1 - y0, x1 - x0), b = Math.acos((r0 - r1) / d), out = [];
    const arc = (x, y, r, from, to, n) => { for (let k = 0; k <= n; k++) { const q = from + ((to - from) * k) / n; out.push([x + Math.cos(q) * r, y + Math.sin(q) * r]); } };
    arc(x0, y0, r0, a + b, a + TAU - b, 6); arc(x1, y1, r1, a - b, a + b, 6);
    return out;
  }
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
    return half(pts).concat(half(pts.slice().reverse()));
  }

  // A layer of the puppet: everything in it is one piece of paper, with one hard shadow.
  function piece(g, pts, colour, depth = 1) {
    const p = new Path2D(); trace(p, pts);
    g.translate(3 * depth, 4 * depth); g.fillStyle = SHADE; g.fill(p); g.translate(-3 * depth, -4 * depth);
    g.fillStyle = colour; g.fill(p);
  }
  function layer(g, shapes, holes, colour, sh) {
    const p = new Path2D(); for (const s of shapes) trace(p, s);
    g.translate(sh, sh * 1.35); g.fillStyle = SHADE; g.fill(p); g.translate(-sh, -sh * 1.35);
    g.fillStyle = colour; g.fill(p);
    if (holes && holes.length) { const h = new Path2D(); for (const s of holes) trace(h, s); g.fillStyle = HOLE; g.fill(h); }
  }
  // What a hurried painter leaves behind. seed changes with the drawing, so it all crawls a little.
  function flaws(g, shapes, seed) {
    const p = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of shapes) { trace(p, s); for (const [x, y] of s) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }
    g.save(); g.clip(p);
    g.strokeStyle = "rgba(10,36,43,.5)"; g.lineCap = "round";
    const n = clamp(Math.round(((x1 - x0) * (y1 - y0)) / 900), 1, 14);
    for (let k = 0; k < n; k++) { // dry streaks, all pulled the same way
      const x = mix(x0, x1, rnd(seed + k * 3.1)), y = mix(y0, y1, rnd(seed + k * 5.3)), len = 3 + rnd(seed + k) * 11;
      g.lineWidth = 0.6 + rnd(seed + k * 9) * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + len * 0.45, y + len); g.stroke();
    }
    g.restore();
    g.save(); g.translate(-2.5 + rnd(seed) * 1.5, -2 + rnd(seed + 1) * 1.5);
    g.strokeStyle = "rgba(6,22,28,.75)"; g.lineWidth = 1.2; g.lineJoin = "round";
    g.setLineDash([14 + rnd(seed + 2) * 40, 10 + rnd(seed + 3) * 34]); g.lineDashOffset = rnd(seed + 4) * 90; g.stroke(p);
    g.restore();
  }

  // ======================================================================= wings and feelers
  // A smooth closed line through a few points.
  function curve(pts, per = 4) {
    const out = [], n = pts.length;
    for (let k = 0; k < n; k++) {
      const a = pts[(k + n - 1) % n], b = pts[k], c = pts[(k + 1) % n], d = pts[(k + 2) % n];
      for (let j = 0; j < per; j++) {
        const t = j / per, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
      }
    }
    return out;
  }
  // Each wing: its outline as [out, up] from the shoulder blades, and the slits cut in it.
  const vein = (x0, y0, x1, y1, w) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w, ny = (dx / l) * w; return [[x0, y0], [x0 + dx * 0.5 + nx, y0 + dy * 0.5 + ny], [x1, y1], [x0 + dx * 0.5 - nx * 0.2, y0 + dy * 0.5 - ny * 0.2]]; };
  const eyespot = (x, y, r) => [ring(x, y, r, r, 12)];
  const WINGS = {
    lime: [ // two tidy ovals a side
      { o: curve([[0, 0.02], [0.2, 0.4], [0.56, 0.68], [0.78, 0.56], [0.68, 0.3], [0.34, 0.06]]), s: [vein(0.12, 0.12, 0.6, 0.52, 0.022)] },
      { o: curve([[0, -0.03], [0.34, -0.02], [0.56, -0.18], [0.46, -0.36], [0.22, -0.28]]), s: [vein(0.1, -0.08, 0.42, -0.22, 0.016)] }],
    peach: [ // silly little round ones
      { o: curve([[0, 0.02], [0.14, 0.26], [0.36, 0.34], [0.46, 0.2], [0.34, 0.02], [0.16, -0.04]], 5), s: [vein(0.1, 0.06, 0.34, 0.22, 0.018)] }],
    ice: [ // long blades, dragonfly
      { o: [[0, 0.03], [0.32, 0.4], [0.7, 0.8], [1.02, 1.08], [0.92, 0.82], [0.56, 0.42], [0.22, 0.08]], s: [vein(0.14, 0.14, 0.86, 0.9, 0.016)] },
      { o: [[0, -0.02], [0.46, 0.04], [0.92, 0.0], [1.14, -0.08], [0.84, -0.16], [0.4, -0.12]], s: [vein(0.16, -0.03, 0.88, -0.08, 0.012)] }],
    rose: [ // two hearts
      { o: curve([[0, 0], [0.1, 0.3], [0.28, 0.4], [0.34, 0.27], [0.5, 0.32], [0.54, 0.14], [0.36, -0.06], [0.16, -0.12]]), s: [vein(0.1, 0.02, 0.38, 0.2, 0.02)] }],
    snow: [ // old, small, hanging down
      { o: curve([[0, 0.02], [0.3, 0.12], [0.5, -0.02], [0.56, -0.28], [0.44, -0.44], [0.3, -0.3], [0.12, -0.14]]), s: [vein(0.1, -0.02, 0.44, -0.3, 0.018)] }],
    gold: [ // grand, held high
      { o: [[0, 0.04], [0.16, 0.54], [0.34, 0.86], [0.46, 0.7], [0.62, 0.92], [0.7, 0.66], [0.92, 0.74], [0.82, 0.44], [1.0, 0.36], [0.68, 0.18], [0.36, 0.02]], s: [vein(0.12, 0.14, 0.4, 0.68, 0.022), vein(0.18, 0.12, 0.66, 0.56, 0.022), vein(0.2, 0.08, 0.76, 0.34, 0.02)] },
      { o: curve([[0, -0.04], [0.38, -0.04], [0.6, -0.24], [0.42, -0.44], [0.18, -0.28]]), s: [vein(0.1, -0.1, 0.42, -0.26, 0.018)] }],
    moth: [ // huge dusty cloaks with two false eyes
      { o: [[0, 0.06], [0.24, 0.46], [0.6, 0.72], [1.04, 0.78], [1.0, 0.56], [1.12, 0.42], [0.96, 0.28], [1.04, 0.1], [0.8, 0.04], [0.42, -0.04]], s: eyespot(0.7, 0.4, 0.115), dot: [0.72, 0.41, 0.048] },
      { o: [[0, -0.02], [0.46, -0.02], [0.82, -0.14], [0.72, -0.3], [0.8, -0.46], [0.54, -0.46], [0.46, -0.62], [0.24, -0.46], [0.08, -0.26]], s: eyespot(0.44, -0.24, 0.065) }],
    wisp: [ // torn flames
      { o: [[0, 0.02], [0.14, 0.26], [0.1, 0.52], [0.3, 0.36], [0.44, 0.68], [0.46, 0.34], [0.74, 0.44], [0.56, 0.18], [0.78, 0.04], [0.46, 0.02], [0.52, -0.2], [0.24, -0.08]], s: [vein(0.12, 0.08, 0.4, 0.3, 0.02)], flicker: true }],
    spider: [],
  };
  // Where each notch is torn: which wing, how far round it, how deep, and whether it is a hole.
  function tearsOf(kind, count) {
    const out = [], seed = kind.charCodeAt(0) * 7 + kind.length;
    for (let k = 0; k < count; k++) out.push({ side: k % 2 ? 1 : -1, wing: (k >> 1) % 2 && (WINGS[kind] || []).length > 1 ? 1 : 0, at: 0.18 + rnd(seed + k * 3.7) * 0.64, deep: 0.3 + rnd(seed + k * 9.1) * 0.28, hole: k % 4 === 3, x: rnd(seed + k * 5.3), y: rnd(seed + k * 2.9) });
    return out;
  }
  function torn(outline, list) {
    if (!list.length) return outline;
    const n = outline.length;
    let mx = 0, my = 0; for (const p of outline) { mx += p[0] / n; my += p[1] / n; }
    const out = [];
    for (let k = 0; k < n; k++) {
      const q = k / n, p = outline[k], r = outline[(k + 1) % n];
      // several points to a side, so that a bite can be taken out of a straight edge
      const m = 4;
      for (let j = 0; j < m; j++) {
        const s = j / m, x = mix(p[0], r[0], s), y = mix(p[1], r[1], s), at = q + s / n;
        let pull = 0;
        for (const t of list) { if (t.hole) continue; const d = Math.abs(at - t.at); if (d < 0.075) pull = Math.max(pull, t.deep * (1 - d / 0.075) ** 0.4 * (Math.floor(at * n * 4) % 2 ? 1.25 : 0.68)); }
        pull = Math.min(pull, 0.72);
        out.push([mix(x, mx, pull), mix(y, my, pull)]);
      }
    }
    return out;
  }

  // ======================================================================= one fighter
  function figure(g, L, f, i, frame, t, calm, shots) {
    const P = poseAt(f, i, t, 0), J = skeleton(L, f, i, P), B = J.B, S = J.S, kind = f.kind, colour = f.colour || COLOURS[kind] || "#d8f56a";
    // a drawing and two drawings ago, for everything that trails
    const P1 = poseAt(f, i, t, 1), J1 = skeleton(L, f, i, P1), J2 = skeleton(L, f, i, poseAt(f, i, t, 2));
    const cut = cutter((calm ? 0 : frame) + i * 101, calm ? 0.35 : clamp(L.tall / 260, 0.6, 1.5));
    const toW = (v) => J.w(v), pr = (v) => project(L, J.w(v)), sh = clamp((L.f / L.spots[i].z) / 55, 1.6, 3.6);
    // arms come a drawing after the body
    const lag = (name) => { const a = J[name], b = J1[name], base = J.pelvis, base1 = J1.pelvis; return add(a, mul(sub(sub(b, base1), sub(a, base)), 0.3)); };
    const groups = [], depthOf = (...v) => { let z = 0; for (const q of v) z += toW(q)[2]; return z / v.length; };
    const group = (z, shapes, holes) => groups.push({ z, shapes, holes });
    const limb = (list, step = 7) => { const out = []; for (let k = 0; k < list.length - 1; k++) { const a = pr(list[k][0]), b = pr(list[k + 1][0]); out.push(cut(capsule(a[0], a[1], list[k][1] * a[2], b[0], b[1], list[k + 1][1] * b[2]), step)); } return out; };
    const ball = (v, rx, ry = rx, n = 14) => { const a = pr(v); return cut(ring(a[0], a[1], rx * a[2], ry * a[2], n), 7); };
    const W = 0.052 * B.w * S, K = S;

    // ---- legs and feet. The wisp has none: it trails off like a flame.
    if (kind === "wisp") {
      const tail = [], sway = (n) => Math.sin(t * 7 + n * 1.7 + i) * 0.07 * n * 0.5;
      const a = J.pelvis, pts = [[a, 0.11 * S]];
      for (let n = 1; n <= 4; n++) { const lagged = n > 2 ? J2.pelvis : J1.pelvis; pts.push([[mix(a[0], lagged[0], n / 3) + sway(n), a[1] - n * 0.16 * S - (J.tipped ? 0 : 0), a[2] - n * 0.05 + sway(n + 2) * 0.5], [0.1, 0.075, 0.05, 0.008][n - 1] * S]); }
      tail.push(...limb(pts, 6));
      for (const n of [1, 2]) tail.push(...limb([[pts[n][0], 0.05 * S], [add(pts[n][0], [(n % 2 ? 1 : -1) * 0.22 * S + sway(n + 3), -0.14 * S, 0]), 0.006]], 6));
      group(depthOf(J.pelvis) + 0.05, tail);
    } else {
      for (const n of ["l", "r"]) {
        const hip = J[n + "Hip"], knee = J[n + "Knee"], ft = J[n + "Foot"], toe = J[n + "Toe"], thin = kind === "gold" || kind === "snow" ? 0.8 : 1;
        const shin = add(mul(knee, 0.62), mul(ft, 0.38));
        const shapes = limb([[hip, W * 1.45 * (B.waist > 1.3 ? 1.2 : 1) * thin], [knee, W * 0.95 * thin], [shin, W * 0.98 * thin], [ft, W * 0.64 * thin]]);
        shapes.push(...limb([[ft, W * 0.86 * B.foot], [toe, W * 0.82 * B.foot]], 6));
        group(depthOf(knee, ft) + 0.02, shapes);
      }
    }

    // ---- the body: shoulders, chest, waist and hips in one cut
    {
      const pts = [];
      const round = (v, r) => { const a = pr(v); for (let k = 0; k < 10; k++) { const q = (k / 10) * TAU; pts.push([a[0] + Math.cos(q) * r * a[2], a[1] + Math.sin(q) * r * a[2]]); } };
      const T = J.torso;
      for (const s of [-1, 1]) round(add(s < 0 ? J.lSh : J.rSh, T([-s * 0.035 * S, -0.025 * S, 0])), 0.058 * S * Math.min(1.25, B.chest));
      round(J.chest, 0.135 * B.chest * S); round(J.waist, 0.088 * B.waist * S); round(add(J.pelvis, [0, 0.02 * S, 0]), 0.1 * Math.min(1.45, B.hw) * S);
      if (B.belly) { const br = 1 + Math.sin(t * 3 + i * 2) * 0.03; round(add(J.waist, T([0, 0.01, 0.1 * S])), 0.2 * S * br); }
      if (B.puff) round(add(J.chest, T([0, 0.03 * S, 0.075 * S])), 0.19 * S);
      if (kind === "snow") round(add(J.chest, T([0, 0.02 * S, -0.1 * S])), 0.15 * S);
      const shapes = [cut(hull(pts), 7)];
      shapes.push(...limb([[J.neckBase, W * (kind === "ice" || kind === "wisp" ? 0.95 : 1.3)], [J.head, W * (kind === "ice" ? 0.7 : 0.9)]]));
      group(depthOf(J.chest, J.waist), shapes);
    }

    // ---- arms and hands
    for (const n of ["l", "r"]) {
      const sh0 = J[n + "Sh"], el = lag(n + "El"), hand = lag(n + "Hand"), grip = P[n + "g"], side = n === "l" ? -1 : 1;
      const dir = norm(sub(hand, el)), R = 0.063 * S * (B.w > 1.2 ? 1.16 : B.w < 0.6 ? 0.9 : 1);
      const palm = add(hand, mul(dir, R * 0.6));
      const shapes = limb([[sh0, W * 1.08], [el, W * 0.72], [add(mul(el, 0.6), mul(hand, 0.4)), W * 0.76], [hand, W * 0.5]]);
      shapes.push(ball(palm, R, R * 1.05, 11));
      let across = norm([dir[1] * 0.3 - dir[2], dir[0] * 0.2, dir[0] - dir[1] * 0.3]); if (Math.abs(across[0]) + Math.abs(across[1]) < 0.3) across = norm([-dir[1], dir[0], 0]);
      const finger = (a, b, c, len, thick) => shapes.push(...limb([[palm, R * thick], [add(palm, mul(norm(add(add(mul(dir, a), mul(across, b)), [0, c, 0])), R * len)), R * thick * 0.72]], 5));
      if (grip === "open") for (const s of [-1, 0, 1]) finger(1, s * 0.75, 0, 2.5, 0.38);
      if (grip === "open") finger(-0.1, side * 1, 0.4, 1.9, 0.4);
      if (grip === "point") { finger(1, 0, 0, 2.9, 0.42); finger(0, side * 0.2, 1, 1.9, 0.42); }
      if (grip === "thumb") finger(0, 0, 1, 2.6, 0.5);
      group(depthOf(el, hand) - (grip === "open" ? 0.01 : 0), shapes);
      shots.hands[i][n] = toW(palm);
    }

    // ---- head, face and what grows out of it
    const F = J.face, hr = J.headR, head = J.head;
    const on = (a, b, c = 1) => add(head, J.face ? add(add(mul(F.r, a * hr), mul(F.u, b * hr)), mul(F.f, c * hr)) : [0, 0, 0]);
    const H2 = pr(head);
    const headShapes = [];
    {
      const pts = [];
      const round = (v, r) => { const a = pr(v); for (let k = 0; k < 14; k++) { const q = (k / 14) * TAU; pts.push([a[0] + Math.cos(q) * r * a[2], a[1] + Math.sin(q) * r * a[2]]); } };
      round(on(0, 0.04, -0.04), hr); round(on(0, -0.4, 0.3), hr * (kind === "gold" ? 0.72 : kind === "peach" || kind === "rose" ? 0.74 : 0.55));
      if (kind === "gold") round(on(0, -0.62, 0.62), hr * 0.3); // a chin to be proud of
      headShapes.push(cut(hull(pts), 6));
      // the nose, which is what tells a side view from a front one
      const nose = kind === "gold" ? 1.5 : kind === "ice" ? 1.55 : kind === "snow" ? 1.45 : kind === "lime" ? 1.4 : 1.28;
      headShapes.push(...limb([[on(0, -0.08, 0.6), hr * 0.26], [on(0, -0.14, nose), hr * (kind === "snow" || kind === "moth" ? 0.2 : 0.1)]], 5));
    }
    const hz = depthOf(head);
    group(hz - 0.015, headShapes);
    const trail = (k) => { // how far the head has moved since k drawings ago, so tips swing after it
      const O = k === 1 ? J1 : J2; return mul(sub(O.head, head), k === 1 ? 1.1 : 1.3);
    };
    const t1 = trail(1), t2 = trail(2), sway = (n) => Math.sin(t * 3.3 + n + i * 2) * 0.03 * S;
    const limp = f.act === "lose" ? clamp((f.p || 0) * 1.6, 0, 1) : f.act === "winded" ? 0.6 : clamp((f.tired || 0) - 0.4, 0, 0.6);
    // a stalk from the head: points in head space, the far ones trailing
    const stalk = (list, side, drop = 1) => list.map(([a, b, c, r], n) => {
      const q = n / (list.length - 1), v = on(a * side, b - limp * q * q * 1.5 * drop, c + limp * q * 0.4);
      const tr = q < 0.6 ? mul(t1, q) : mul(t2, q * q);
      return [add(add(v, tr), [sway(n + side * 2) * q * 2, sway(n + 1) * q, 0]), r * hr];
    });
    const feelers = [];
    for (const s of [-1, 1]) {
      let shapes = [];
      switch (kind) {
        case "lime": shapes = limb(stalk([[0.34, 0.82, 0.1, 0.13], [0.56, 1.5, 0.16, 0.1], [0.86, 1.95, 0.34, 0.09], [1.22, 2.02, 0.5, 0.1]], s), 5); shapes.push(ball(stalk([[0, 0, 0, 0], [0.86, 1.95, 0.34, 0], [1.3, 2.0, 0.52, 0]], s)[2][0], hr * 0.29)); break;
        case "peach": { const st = stalk([[0.4, 0.82, 0.1, 0.16], [0.66, 1.32, 0.2, 0.14], [0.96, 1.5, 0.3, 0.13]], s); shapes = limb(st, 5); shapes.push(ball(st[2][0], hr * 0.4)); break; }
        case "ice": { const st = stalk([[0.3, 0.8, 0, 0.11], [0.62, 1.7, -0.5, 0.075], [1.2, 2.45, -1.3, 0.05], [2.05, 2.7, -2.1, 0.03]], s, 1.3); shapes = limb(st, 6); break; }
        case "rose": { // two big leaves
          const droop = limp * 1.4 + (f.act === "hit" ? 0.3 : 0), st = stalk([[0.18, 0.86, 0, 0.14], [0.6, 1.5 - droop * 0.3, -0.05, 0.42], [1.18, 2.12 - droop, -0.1, 0.45], [1.7, 2.48 - droop * 1.6, -0.15, 0.04]], s, 0.3);
          shapes = limb(st, 6);
          const a = pr(st[1][0]), b = pr(st[3][0]); feelers.push({ z: depthOf(st[2][0]), shapes, holes: [cut(vein(a[0], a[1], mix(a[0], b[0], 0.86), mix(a[1], b[1], 0.86), hr * a[2] * 0.09), 9, 0.5)] }); shapes = null; break; }
        case "snow": { // thin ones that curl over
          const st = stalk([[0.34, 0.8, 0.1, 0.1], [0.8, 1.42, 0.5, 0.085], [1.4, 1.42, 0.9, 0.08], [1.56, 0.94, 1.05, 0.08], [1.24, 0.82, 1.0, 0.09], [1.18, 1.06, 0.98, 0.1]], s, 0.4); shapes = limb(st, 5); break; }
        case "gold": { const st = stalk([[0.5, 0.72, 0, 0.12], [1.12, 1.2, -0.1, 0.09], [1.66, 1.1, -0.1, 0.085], [1.82, 1.52, -0.1, 0.085], [1.52, 1.62, -0.1, 0.1]], s); shapes = limb(st, 5); break; }
        case "moth": { // combs
          const st = stalk([[0.34, 0.8, 0.1, 0.14], [0.72, 1.5, 0.1, 0.11], [1.24, 2.05, 0.1, 0.09], [1.96, 2.34, 0.1, 0.05]], s); shapes = limb(st, 6);
          for (let k = 1; k < 4; k++) for (const [dx, dy] of k === 3 ? [[-0.16, 0.46], [0.18, -0.44]] : [[-0.34, 0.44], [0.38, -0.36]]) { const a = st[k][0], tip = add(a, add(mul(F.r, s * dx * hr), mul(F.u, dy * hr))); shapes.push(...limb([[a, hr * 0.09], [tip, hr * 0.045]], 6)); }
          break; }
        case "wisp": if (s > 0) { // one flame of a forelock
          const st = stalk([[0, 0.7, 0, 0.62], [0.1, 1.45, 0.1, 0.4], [-0.3, 2.05, 0, 0.22], [0.02, 2.6, -0.2, 0.015]], 1, 0.6); shapes = limb(st, 5);
          shapes.push(...limb(stalk([[0.4, 0.55, 0, 0.3], [1.15, 1.05, 0, 0.16], [1.3, 1.65, 0, 0.012]], 1), 5), ...limb(stalk([[-0.45, 0.5, 0, 0.26], [-1.1, 0.9, 0, 0.13], [-1.6, 0.86, 0, 0.012]], 1), 5)); } break;
        case "spider": { const st = stalk([[0.45, 0.6, 0.3, 0.3], [0.86, 1.14, 0.3, 0.02]], s, 0.2); shapes = limb(st, 5); break; }
      }
      if (shapes && shapes.length) feelers.push({ z: depthOf(on(s, 1, 0)) - 0.02, shapes });
    }
    groups.push(...feelers);

    // ---- hair and clothes that show in the outline
    if (kind === "lime") { // a side parting and a bow tie
      group(hz - 0.03, limb([[on(-0.5, 0.72, 0.3), hr * 0.3], [on(0.34, 1.04, 0.42), hr * 0.3], [add(on(1.12, 0.86, 0.3), mul(t1, 0.5)), hr * 0.04]], 5));
      const c = add(J.neckBase, J.torso([0, -0.035 * S, 0.11 * S])), a = pr(c), r = 0.1 * S * a[2];
      const bow = (s) => cut([[a[0], a[1]], [a[0] + s * r * 1.75, a[1] - r * 0.95], [a[0] + s * r * 1.55, a[1] + r * 0.05], [a[0] + s * r * 1.75, a[1] + r * 0.95]], 6, 0.5);
      group(depthOf(c) - 0.1, [bow(-1), bow(1), cut(ring(a[0], a[1], r * 0.45, r * 0.45, 8), 5, 0.4)]);
    }
    if (kind === "peach") { // the napkin
      const T = J.torso, a = add(J.neckBase, T([-0.2 * S, 0, 0.1 * S])), b = add(J.neckBase, T([0.2 * S, 0, 0.1 * S])), c = add(J.waist, T([0, -0.02 * S, 0.34 * S]));
      const flap = add(c, mul(sub(J2.waist, J.waist), 1.4));
      group(depthOf(a, b, flap) - 0.03, [cut([pr(a), pr(add(J.neckBase, T([0, -0.04 * S, 0.14 * S]))), pr(b), pr(flap)], 8)]);
      // two bunches of hair
      for (const s of [-1, 1]) group(hz - 0.012, [ball(add(on(s * 0.95, 0.5, -0.2), mul(t1, 0.7)), hr * 0.42)]);
    }
    if (kind === "ice") { // frost in her hair and a long, long scarf
      const spikes = [];
      for (const [x, h] of [[-0.62, 0.85], [-0.08, 1.35], [0.5, 1.0]]) spikes.push(...limb([[on(x, 0.66, -0.1), hr * 0.3], [on(x * 1.35, 0.66 + h, -0.25), hr * 0.015]], 5));
      group(hz - 0.012, spikes);
      const n = J.neckBase, wave = (k) => Math.sin(t * 6 - k * 1.3 + i) * 0.07 * S;
      const gust = f.act === "strike" || f.act === "hit" ? 0.5 : 0;
      const pts = [[add(n, J.torso([0, 0.02, 0])), 0.075 * S]];
      for (let k = 1; k <= 4; k++) { const old = k > 2 ? J2.neckBase : J1.neckBase; pts.push([[mix(n[0], old[0], k / 2) + (i ? 0.19 : -0.19) * k * S + wave(k) * 0.3, n[1] - (0.07 - gust * 0.12) * k * k * 0.55 * S + wave(k), n[2] - 0.08 * k * S], (0.07 - k * 0.006) * S]); }
      const end = pts[4][0];
      const tails = limb(pts, 6);
      for (const s of [-1, 1]) tails.push(...limb([[end, 0.042 * S], [add(end, [(i ? 0.13 : -0.13) * S, s * 0.07 * S, -0.04]), 0.008]], 5));
      tails.push(cut(ring(pr(n)[0], pr(n)[1] + 0.02 * S * pr(n)[2], 0.115 * S * pr(n)[2], 0.055 * S * pr(n)[2], 12), 5));
      group(depthOf(pts[1][0]) - 0.02, tails);
    }
    if (kind === "snow") { // a bun with her needles through it, and a fringed shawl
      const bun = on(0, 0.96, -0.55);
      group(depthOf(bun) - 0.004, [ball(bun, hr * 0.6), ...limb([[add(bun, add(mul(F.r, -1.35 * hr), mul(F.u, -0.1 * hr))), hr * 0.085], [add(bun, add(mul(F.r, 1.3 * hr), mul(F.u, 1.1 * hr))), hr * 0.085]], 9), ...limb([[add(bun, add(mul(F.r, 1.35 * hr), mul(F.u, -0.1 * hr))), hr * 0.085], [add(bun, add(mul(F.r, -1.3 * hr), mul(F.u, 1.1 * hr))), hr * 0.085]], 9)]);
      group(hz - 0.006, [ball(add(bun, mul(F.u, -0.1 * hr)), hr * 0.3)]);
      const T = J.torso, swing = mul(sub(J2.chest, J.chest), 1.2), n = J.neckBase;
      const hem = [[-0.34, -0.18, 0], [-0.24, -0.15, 0.06], [-0.16, -0.3, 0.1], [-0.06, -0.22, 0.14], [0, -0.42, 0.16], [0.07, -0.24, 0.14], [0.17, -0.32, 0.1], [0.24, -0.16, 0.06], [0.34, -0.19, 0]];
      const pts = [pr(add(n, T([-0.12 * S, 0.03 * S, 0.03 * S]))), ...hem.map(([x, y, z]) => pr(add(add(n, T([x * S, y * S, z * S])), mul(swing, -y * 2)))).filter(Boolean), pr(add(n, T([0.12 * S, 0.03 * S, 0.03 * S])))];
      group(depthOf(add(n, T([0, -0.2, 0.14 * S]))) - 0.02, [cut(pts, 7)]);
      // ball of wool at her hip
      const wool = add(J.pelvis, [0.26 * S, -0.2 * S, 0.08 * S]);
      group(depthOf(wool), [ball(wool, 0.085 * S), ...limb([[wool, 0.008], [add(mul(J.rHand, 0.5), mul(wool, 0.5)), 0.008], [J.rHand, 0.008]], 9)]);
    }
    if (kind === "gold") { // three plumes
      const plumes = [];
      for (const [x, h, lean] of [[-0.5, 1.55, -0.8], [0.05, 2.15, 0.1], [0.55, 1.6, 0.95]]) {
        const a = on(x * 0.6, 0.82, 0.1), m = add(on(x + lean * 0.1, 0.82 + h * 0.62, -0.1), mul(t1, 0.6)), e = add(on(x + lean, 0.82 + h * (1 - limp * 0.7), -0.5 + limp), mul(t2, 0.9));
        plumes.push(...limb([[a, hr * 0.1], [m, hr * 0.32], [e, hr * 0.03]], 6));
      }
      group(hz - 0.014, plumes);
      // the belt of a man who polishes it
      group(depthOf(J.pelvis) - 0.2, [cut(hull([[-0.14, 0.09, 0.09], [0.14, 0.09, 0.09], [-0.14, 0.03, 0.09], [0.14, 0.03, 0.09]].map(([x, y, z]) => pr(add(J.pelvis, J.torso([x * S, y * S, z * S]))))), 6, 0.5)]);
    }
    if (kind === "moth") { // a great fur collar
      const fur = [], n = J.neckBase;
      for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU, c = add(n, J.torso([Math.cos(a) * 0.2 * S, -0.04 * S + Math.sin(a * 2) * 0.02, Math.sin(a) * 0.14 * S])); fur.push(ball(c, (0.075 + (k % 3) * 0.012) * S, (0.075 + (k % 2) * 0.012) * S, 9)); }
      group(depthOf(n) - 0.05, fur);
    }

    // ---- wings, or for the spider four more arms
    const wings = [];
    const lost = f.damage != null ? f.damage : Math.max(0, (f.max || 40) - (f.hp ?? f.max ?? 40));
    let bites = lost > 0 ? Math.min(10, Math.ceil(lost / 4)) : 0;
    if (f.act === "hit" && (f.p || 0) < 0.1) bites = Math.max(0, bites - (f.size || 1));
    const tears = tearsOf(kind, bites);
    const flapping = f.act === "lose" ? 0 : f.act === "winded" ? 3.2 : f.act === "hit" ? 26 : 12;
    const flap = (Math.sin(t * flapping * 1.6 + i * 1.3) * 0.5 + Math.sin(t * 2 + i) * 0.2) * (calm ? 0.25 : 1);
    const blade = add(J.neckBase, J.torso([0, -0.14 * S, -0.1 * S]));
    const trailW = mul(sub(J2.chest, J.chest), 1.3);
    (WINGS[kind] || []).forEach((w, wi) => {
      for (const s of [-1, 1]) {
        const mine = tears.filter((q) => q.side === s && q.wing === wi);
        const sweep = 0.42 + wi * 0.16 + flap * (0.28 - wi * 0.06) + (1 - P.spread) * 0.9 + (i === 0 ? 0.1 : 0);
        const drop = (1 - Math.min(1, P.spread)) * (wi ? 0.3 : 0.75);
        const size = S * (i === 0 ? 0.9 : 1.06) * (P.spread > 1 ? P.spread : 0.55 + P.spread * 0.45);
        const to3 = ([u, v]) => {
          const r = Math.hypot(u, v), a = Math.atan2(v, u) - drop + (w.flicker ? Math.sin(t * 9 + r * 14 + s) * 0.08 : 0);
          const uu = Math.cos(a) * r * size, vv = Math.sin(a) * r * size, q = r * r;
          const at = add(blade, J.torso([s * (0.05 * S + uu * Math.cos(sweep)), vv, -Math.abs(uu) * Math.sin(sweep)]));
          return add(at, mul(trailW, q));
        };
        const shape = cut(torn(w.o, mine).map((q) => pr(to3(q))), 9);
        const holes = w.s.map((h) => cut(h.map((q) => pr(to3(q))), 9, 0.4));
        for (const q of mine) if (q.hole) {
          let mx = 0, my = 0; for (const p of w.o) { mx += p[0] / w.o.length; my += p[1] / w.o.length; }
          const from = w.o[Math.floor(q.at * w.o.length)], cx = mix(mx, from[0], 0.5), cy = mix(my, from[1], 0.5);
          holes.push(cut([0, 1, 2, 3, 4, 5, 6].map((k) => { const a = (k / 7) * TAU, r = (k % 2 ? 0.035 : 0.085); return pr(to3([cx + Math.cos(a) * r, cy + Math.sin(a) * r])); }), 9, 0.5));
        }
        const extra = w.dot ? [cut(ring(w.dot[0], w.dot[1], w.dot[2], w.dot[2], 10).map((q) => pr(to3(q))), 9, 0.4)] : null;
        const c = to3(w.o[Math.floor(w.o.length * 0.4)]);
        wings.push({ z: (toW(c)[2] + toW(blade)[2]) / 2 + wi * 0.004, shapes: [shape], holes, extra });
      }
    });
    if (kind === "spider") {
      let n = 0;
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        const gone = tears.filter((q) => q.side === s).length > (2 - k) * 2 + 1; // torn legs end short
        const root = add(J.chest, J.torso([s * 0.06 * S, -k * 0.09 * S, -0.08 * S]));
        const wig = Math.sin(t * (f.act === "hit" ? 22 : 6) + n * 1.9) * 0.07, up = [0.55, 0.14, -0.28][k] + (f.act === "wind" ? 0.18 * (f.p || 0) : 0) - limp * 0.7;
        const knee = add(root, J.torso([s * (0.46 + wig * 0.4) * S, (up + 0.14 + wig) * S, -0.18 * S]));
        const end = add(add(root, J.torso([s * (0.66 - k * 0.03 + wig) * S, (up - 0.34 - wig * 0.4) * S, (-0.06 + wig) * S])), mul(trailW, 1));
        wings.push({ z: depthOf(knee), shapes: limb(gone ? [[root, 0.036 * S], [knee, 0.028 * S]] : [[root, 0.036 * S], [knee, 0.028 * S], [end, 0.01 * S]], 7).concat([ball(knee, 0.04 * S, 0.04 * S, 8)]) });
        n++;
      }
      // the round behind of a spider, with its hourglass cut out
      const ab = add(J.waist, J.torso([0, -0.02 * S, -0.24 * S])), a = pr(ab), r = 0.19 * S * a[2];
      const glass = cut([[a[0] - r * 0.4, a[1] - r * 0.5], [a[0] + r * 0.4, a[1] - r * 0.5], [a[0] + r * 0.06, a[1]], [a[0] + r * 0.4, a[1] + r * 0.5], [a[0] - r * 0.4, a[1] + r * 0.5], [a[0] - r * 0.06, a[1]]], 9, 0.3);
      wings.push({ z: toW(ab)[2] + (i ? 0.05 : -0.02), shapes: [ball(ab, 0.19 * S, 0.21 * S, 16)], holes: i === 0 ? [glass] : null });
    }
    groups.push(...wings);

    // ---- on the floor: a hard paper shadow under the feet
    if (L.spots[i]) {
      const base = toW([J.pelvis[0], 0, J.pelvis[2]]); base[1] = 0;
      const lying = J.tipped ? Math.sin(J.tipped) : 0;
      const a = project(L, [base[0] + 0.08 + (i ? -1 : 1) * lying * 0.45, 0, base[2] - 0.04]);
      const lift = clamp(1 - (P.lift * 1.2), 0.5, 1);
      const pts = cut(ring(a[0], a[1], (0.4 + lying * 0.45) * a[2] * lift * S * (0.6 + B.sw * 0.4), 0.1 * a[2] * lift * S, 18), 9);
      g.beginPath(); trace(g, pts); g.fillStyle = "rgba(3,14,20,.5)"; g.fill();
      for (const n of ["l", "r"]) { const ft = project(L, [toW(J[n + "Foot"])[0] + 0.05, 0, toW(J[n + "Foot"])[2]]); if (toW(J[n + "Foot"])[1] < 0.2 && kind !== "wisp") { g.beginPath(); g.ellipse(ft[0], ft[1], 0.13 * ft[2] * S, 0.045 * ft[2] * S, 0, 0, TAU); g.fill(); } }
    }

    // ---- glow: the brighter it shines, the more paper rays stand round it
    const glow = f.glow || 0, centre = pr(J.chest);
    if (glow > 0) {
      g.globalAlpha = 0.25 + glow * 0.12; const r = (0.7 + glow * 0.22) * centre[2];
      g.drawImage(light(colour), centre[0] - r, centre[1] - r, r * 2, r * 2); g.globalAlpha = 1;
      const rays = new Path2D(), n = glow * 5;
      for (let k = 0; k < n; k++) { const a = (k / n) * TAU + (calm ? 0 : t * 0.6), r0 = 1.05 * centre[2] * S, r1 = r0 + (0.1 + 0.05 * (k % 2)) * centre[2], w = 0.045; trace(rays, cut([[centre[0] + Math.cos(a - w) * r0, centre[1] + Math.sin(a - w) * r0], [centre[0] + Math.cos(a) * r1, centre[1] + Math.sin(a) * r1], [centre[0] + Math.cos(a + w) * r0, centre[1] + Math.sin(a + w) * r0]], 12, 0.4)); }
      g.fillStyle = colour; g.globalAlpha = 0.75; g.fill(rays); g.globalAlpha = 1;
    }

    // ---- paste them down, far first
    groups.sort((a, b) => b.z - a.z);
    for (const [n, q] of groups.entries()) {
      layer(g, q.shapes, q.holes, colour, sh);
      flaws(g, q.shapes, (calm ? 0 : frame * 31) + i * 977 + n * 57);
      if (q.extra) { g.beginPath(); for (const s of q.extra) trace(g, s); g.fillStyle = colour; g.fill(); }
      if (q.z === hz - 0.015) drawFace(g, L, J, P, f, i, t, cut, colour);
    }
    // whatever stands over the face in front of it (parting, fringe) was pasted after: eyes go on last if it looks at us
    shots.head[i] = toW(J.head); shots.chest[i] = toW(J.chest); shots.J[i] = J; shots.pose[i] = P;

    // ---- the funny marks: sweat, stars, breath
    const top = pr(add(head, [0, hr, 0]));
    if (f.act === "winded" || (f.tired || 0) > 0.75 || (f.act === "wind" && f.size === 3 && (f.p || 0) > 0.6)) {
      for (let k = 0; k < 3; k++) {
        const u = (t * 1.3 + k / 3) % 1, x = H2[0] + (k - 1) * hr * H2[2] * 2.1 + (k === 1 ? hr * H2[2] * 1.5 : 0), y = H2[1] - hr * H2[2] * 0.4 + u * u * hr * H2[2] * 3, r = 0.04 * H2[2] * (1 - u * 0.5);
        piece(g, cut([[x, y - r * 2], [x + r, y], [x + r * 0.6, y + r], [x - r * 0.6, y + r], [x - r, y]], 9, 0.3), "#f1f7ff", 0.6);
      }
      if (f.act === "winded") for (let k = 0; k < 2; k++) { const u = (t * 1.6 + k / 2) % 1, a = pr(add(on(0, -0.5, 1.4), J.d([0, 0, u * 0.3]))), r = (0.03 + u * 0.05) * a[2]; g.globalAlpha = 1 - u; piece(g, cut(ring(a[0], a[1] + u * 6, r * 1.3, r, 9), 8), "#f1f7ff", 0.4); g.globalAlpha = 1; }
    }
    const dizzy = (f.act === "hit" && f.p > 0.3 && f.p < 0.82) || (f.act === "lose" && f.p > 0.55);
    if (dizzy) for (let k = 0; k < 3; k++) {
      const a = t * 5 + (k * TAU) / 3, x = top[0] + Math.cos(a) * 0.34 * top[2], y = top[1] - 0.1 * top[2] + Math.sin(a) * 0.1 * top[2];
      piece(g, cut(star(x, y, 0.075 * top[2], 0.032 * top[2], 5, a), 20, 0.2), "#fff1d2", 0.6);
    }
  }

  const star = (x, y, R, r, n, turn) => { const out = []; for (let k = 0; k < n * 2; k++) { const a = turn + (k / (n * 2)) * TAU, m = k % 2 ? r : R; out.push([x + Math.cos(a) * m, y + Math.sin(a) * m]); } return out; };

  // Eyes and mouth are holes cut in the paper. Only seen if the head is turned our way.
  function drawFace(g, L, J, P, f, i, t, cut, colour) {
    const F = J.face, hr = J.headR, head = J.head, kind = f.kind;
    const view = norm(sub([0, L.camY, 0], J.w(head)));
    const seen = (a, b) => {
      const c = Math.sqrt(Math.max(0.05, 1 - a * a - b * b)), n = norm(add(add(mul(F.r, a), mul(F.u, b)), mul(F.f, c)));
      return { at: project(L, J.w(add(head, mul(n, hr * 0.93)))), v: dot3(J.d(n), view) };
    };
    const open = P.eyes, blink = (open === "open" || open === "half") && ((t + i * 1.3) % 3.3) < 0.1;
    const eyes = blink ? "shut" : open;
    const big = kind === "rose" ? 1.05 : kind === "moth" || kind === "wisp" ? 1.2 : 1;
    const hole = (pts, step = 4) => { g.beginPath(); trace(g, cut(pts, step, 0.35)); g.fillStyle = HOLE; g.fill(); };
    const flap = (pts) => { g.beginPath(); trace(g, cut(pts, 4, 0.35)); g.fillStyle = colour; g.fill(); };
    const eyeAt = kind === "spider" ? [[-0.4, 0.14, 1], [0.4, 0.14, 1], [-0.18, 0.5, 0.55], [0.18, 0.5, 0.55], [-0.72, 0.36, 0.45], [0.72, 0.36, 0.45]] : [[-0.36, 0.12, 1], [0.38, 0.12, 1]];
    let any = false;
    for (const [a, b, size] of eyeAt) {
      const e = seen(a, b); if (e.v < 0.2) continue; any = true;
      const [x, y, k] = e.at, r = hr * k * 0.27 * size * big, rx = r * clamp(e.v * 1.25, 0.35, 1), s = a < 0 ? -1 : 1;
      if (eyes === "shut") hole([[x - rx * 1.2, y], [x, y + r * 0.75], [x + rx * 1.2, y], [x, y + r * 0.25]]);
      else if (eyes === "squeeze") hole([[x - s * rx * 1.2, y - r * 0.9], [x + s * rx, y], [x - s * rx * 1.2, y + r * 0.9], [x - s * rx * 0.2, y]]);
      else if (eyes === "cross") { for (const d of [-1, 1]) hole([[x - rx, y - d * r], [x - rx * 0.55, y - d * r * 1.25], [x + rx, y + d * r], [x + rx * 0.55, y + d * r * 1.25]]); }
      else if (eyes === "swirl") { g.strokeStyle = HOLE; g.lineWidth = Math.max(1.4, r * 0.34); g.beginPath(); for (let q = 0; q <= 22; q++) { const an = q * 0.55 + t * 8 * s, rr = (q / 22) * r * 1.5; if (q) g.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); else g.moveTo(x, y); } g.stroke(); }
      else if (eyes === "wink" && s > 0) hole([[x - rx * 1.2, y + r * 0.2], [x, y - r * 0.6], [x + rx * 1.2, y + r * 0.2], [x, y - r * 0.1]]);
      else if (eyes === "wide") { hole(ring(x, y, rx * 1.55, r * 1.75, 12), 9); flap(ring(x, y + r * 0.1, rx * 0.45, r * 0.5, 8)); }
      else if (eyes === "half" || eyes === "dim") hole([[x - rx * 1.25, y - r * 0.1], [x + rx * 1.25, y - r * 0.1], [x + rx * 0.8, y + r * 0.8], [x, y + r * 1.05], [x - rx * 0.8, y + r * 0.8]]);
      else if (eyes === "mad") hole([[x - rx * 1.25, y - r * (s > 0 ? 0.05 : 0.95)], [x + rx * 1.25, y - r * (s > 0 ? 0.95 : 0.05)], [x + rx * 0.9, y + r * 0.7], [x, y + r * 1.1], [x - rx * 0.9, y + r * 0.7]]);
      else hole(ring(x, y, rx, r * 1.25, 10), 9);
    }
    // glasses for Gran, a monocle for Gilbert
    if ((kind === "snow" || kind === "gold") && any) {
      g.strokeStyle = HOLE; g.lineWidth = Math.max(1.2, hr * seen(0, 0).at[2] * 0.09);
      for (const [a, b] of kind === "gold" ? [[0.38, 0.12]] : eyeAt.map((e) => [e[0], e[1]])) { const e = seen(a, b); if (e.v < 0.2) continue; const [x, y, k] = e.at, r = hr * k * 0.44; g.beginPath(); g.ellipse(x, y, r * clamp(e.v * 1.25, 0.35, 1), r, 0, 0, TAU); g.stroke(); if (kind === "gold") { g.beginPath(); g.moveTo(x + r * 0.7, y + r * 0.7); g.quadraticCurveTo(x + r * 1.8, y + r * 2, x + r * 0.6, y + r * 3.2); g.stroke(); } }
    }
    const m = seen(0, -0.45); if (m.v < 0.12) return;
    const [x, y, k] = m.at, u = hr * k, w = u * 0.5 * clamp(m.v * 1.2, 0.45, 1), mouth = P.mouth;
    const line = (pts, th) => hole(pts.map(([a, b]) => [a, b - th / 2]).concat(pts.slice().reverse().map(([a, b]) => [a, b + th / 2])), 9);
    const th = Math.max(1.5, u * 0.11);
    switch (mouth) {
      case "smug": line([[x - w * 0.8, y - th * 0.4], [x, y + u * 0.07], [x + w, y - u * 0.18]], th); break;
      case "pout": line([[x - w * 0.55, y + u * 0.07], [x, y - u * 0.05], [x + w * 0.55, y + u * 0.07]], th); break;
      case "grin": hole([[x - w, y - u * 0.12], [x + w, y - u * 0.16], [x + w * 0.55, y + u * 0.2], [x, y + u * 0.27], [x - w * 0.55, y + u * 0.2]]); break;
      case "teeth": hole([[x - w, y - u * 0.13], [x + w, y - u * 0.15], [x + w * 0.85, y + u * 0.17], [x - w * 0.85, y + u * 0.18]]); flap([[x - w * 0.82, y + u * 0.0], [x + w * 0.82, y - u * 0.02], [x + w * 0.82, y + u * 0.045], [x - w * 0.82, y + u * 0.06]]); break;
      case "o": hole(ring(x, y + u * 0.06, w * 0.45, u * 0.2, 10), 9); break;
      case "talk": hole(ring(x, y + u * 0.02, w * 0.42, u * (0.07 + Math.abs(Math.sin(t * 13)) * 0.11), 10), 9); break;
      case "open": hole(ring(x, y + u * 0.08, w * 0.6, u * 0.13, 10), 9); break;
      case "wide": hole([[x - w * 1.05, y - u * 0.15], [x + w * 1.05, y - u * 0.18], [x + w * 0.7, y + u * 0.36], [x, y + u * 0.5], [x - w * 0.7, y + u * 0.36]]); flap(ring(x, y + u * 0.34, w * 0.45, u * 0.1, 10)); break;
      case "wavy": line([[x - w, y + u * 0.04], [x - w * 0.5, y - u * 0.07], [x, y + u * 0.06], [x + w * 0.5, y - u * 0.07], [x + w, y + u * 0.04]], th); break;
      case "tongue": case "pant": { const lol = mouth === "pant" ? Math.sin(t * 7.5) * u * 0.08 : 0; hole([[x - w * 0.95, y - u * 0.1], [x + w * 0.95, y - u * 0.13], [x + w * 0.55, y + u * 0.17], [x - w * 0.55, y + u * 0.18]]); piece(g, cut([[x - w * 0.34, y + u * 0.06], [x + w * 0.36, y + u * 0.05], [x + w * 0.5, y + u * 0.5 + lol], [x + w * 0.1, y + u * 0.64 + lol], [x - w * 0.3, y + u * 0.48 + lol]], 4, 0.4), colour, 0.5); break; }
      default: line([[x - w * 0.6, y], [x + w * 0.6, y - u * 0.03]], th);
    }
    if (kind === "spider") for (const s of [-1, 1]) flap([[x + s * w * 0.5 - u * 0.1, y - u * 0.02], [x + s * w * 0.5 + u * 0.1, y - u * 0.02], [x + s * w * 0.32, y + u * 0.46]]);
  }

  // ======================================================================= the bug it was, before it popped
  function cuteBug(g, L, f, i, t, calm, frame, u) {
    const spot = L.spots[i], colour = f.colour || COLOURS[f.kind], cut = cutter((calm ? 0 : frame) + i * 101, clamp(L.tall / 260, 0.6, 1.5));
    const shake = u > 0.45 && !calm ? (u - 0.45) * 2 : 0, swell = 1 + Math.max(0, u - 0.6) * 0.9;
    const a = project(L, [spot.x, 0.95 + Math.sin(t * 5) * 0.07, spot.z]), k = a[2] * swell * 0.9;
    const x = a[0] + Math.sin(t * 60) * shake * 7, y = a[1] + Math.cos(t * 47) * shake * 5;
    const f0 = project(L, [spot.x + 0.06, 0, spot.z]); g.fillStyle = "rgba(3,14,20,.5)"; g.beginPath(); g.ellipse(f0[0], f0[1], 0.26 * f0[2], 0.07 * f0[2], 0, 0, TAU); g.fill();
    const P = (px, py) => [x + px * k, y - py * k], sh = 2.4;
    const flap = Math.sin(t * 24) * 0.25;
    const wings = (WINGS[f.kind] || []).slice(0, 2);
    for (const s of [-1, 1]) wings.forEach((w) => layer(g, [cut(w.o.map(([wu, wv]) => { const r = Math.hypot(wu, wv) * 0.55, an = Math.atan2(wv, wu) + 0.3 + flap; return P(s * (0.1 + Math.cos(an) * r), Math.sin(an) * r + 0.04); }), 8)], null, colour, sh));
    if (f.kind === "spider") for (const s of [-1, 1]) for (let n = 0; n < 3; n++) { const q = [P(s * 0.16, -n * 0.07), P(s * 0.42, 0.14 - n * 0.14 + Math.sin(t * 9 + n) * 0.03), P(s * 0.5, -0.12 - n * 0.14)]; layer(g, [cut(capsule(...q[0], 0.028 * k, ...q[1], 0.022 * k), 6), cut(capsule(...q[1], 0.022 * k, ...q[2], 0.012 * k), 6)], null, colour, sh); }
    for (const s of [-1, 1]) { // stubby feet and feelers
      layer(g, [cut(capsule(...P(s * 0.09, -0.2), 0.035 * k, ...P(s * 0.13, -0.3 + Math.sin(t * 8 + s) * 0.02), 0.042 * k), 6)], null, colour, sh);
      const tip = P(s * (f.kind === "ice" ? 0.4 : 0.27), f.kind === "ice" ? 0.62 : 0.52);
      const list = [cut(capsule(...P(s * 0.08, 0.28), 0.022 * k, ...P(s * 0.18, 0.46), 0.016 * k), 6), cut(capsule(...P(s * 0.18, 0.46), 0.016 * k, ...tip, 0.012 * k), 6)];
      if (f.kind === "rose") list.push(cut(capsule(...P(s * 0.08, 0.3), 0.03 * k, ...P(s * 0.22, 0.48), 0.09 * k), 6), cut(capsule(...P(s * 0.22, 0.48), 0.09 * k, ...P(s * 0.36, 0.6), 0.008 * k), 6));
      else list.push(cut(ring(tip[0], tip[1], 0.045 * k, 0.045 * k, 9), 5));
      layer(g, list, null, colour, sh);
    }
    layer(g, [cut(ring(...P(0, -0.04), 0.22 * k, 0.21 * k, 18), 7)], null, colour, sh);
    layer(g, [cut(ring(...P(0, 0.17), 0.19 * k, 0.165 * k, 18), 7)], null, colour, sh);
    g.fillStyle = HOLE;
    for (const s of [-1, 1]) {
      const [ex, ey] = P(s * 0.075, 0.18), r = 0.052 * k;
      g.beginPath();
      if (u > 0.45) trace(g, cut([[ex - s * r, ey - r * 0.8], [ex + s * r * 0.8, ey], [ex - s * r, ey + r * 0.8], [ex - s * r * 0.2, ey]], 4, 0.3));
      else trace(g, cut(ring(ex, ey, r, r * 1.2, 10), 8, 0.3));
      g.fill();
      if (u <= 0.45) { g.fillStyle = colour; g.beginPath(); g.arc(ex + r * 0.3, ey - r * 0.45, r * 0.33, 0, TAU); g.fill(); g.fillStyle = HOLE; }
    }
    g.beginPath(); trace(g, cut(u > 0.45 ? ring(...P(0, 0.07), 0.04 * k, 0.028 * k, 9) : [P(-0.05, 0.095), P(0, 0.075), P(0.05, 0.095), P(0.03, 0.05), P(0, 0.04), P(-0.03, 0.05)], 4, 0.3)); g.fill();
  }
  function pop(g, L, f, i, u, frame) { // u: 0..1 after the pop
    if (u < 0 || u > 1) return;
    const spot = L.spots[i], colour = f.colour || COLOURS[f.kind], a = project(L, [spot.x, 0.95, spot.z]), k = a[2], cut = cutter(frame, 2);
    if (u < 0.45) {
      const r = (0.35 + easeOut(u / 0.45) * 0.85) * k;
      piece(g, cut(star(a[0], a[1], r, r * 0.55, 11, frame * 0.4), 14), "#fff6dc");
      piece(g, cut(star(a[0], a[1], r * 0.68, r * 0.4, 9, -frame * 0.6), 14), colour);
    }
    for (let n = 0; n < 16; n++) {
      const an = (n / 16) * TAU + rnd(n) * 0.4, d = (0.3 + easeOut(u) * (0.8 + rnd(n + 3) * 0.6)) * k, x = a[0] + Math.cos(an) * d, y = a[1] + Math.sin(an) * d * 0.9 + u * u * 0.9 * k, r = (0.09 - u * 0.05) * k * (0.6 + rnd(n + 7));
      piece(g, cut(star(x, y, r, r * 0.45, 2, an + u * 9 * (n % 2 ? 1 : -1)), 20), n % 3 ? colour : "#fff1d2", 0.7);
    }
    if (u < 0.6) word(g, "POP!", a[0], a[1] - 0.95 * k, 0.34 * k * (1 + u * 0.3), "#fff1d2", -0.12);
  }
  function word(g, str, x, y, size, colour, turn = 0) {
    g.save(); g.translate(x, y); g.rotate(turn); g.font = `700 ${Math.round(size)}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round"; g.lineWidth = size * 0.24;
    g.strokeStyle = SHADE; g.strokeText(str, 3, 5); g.strokeStyle = HOLE; g.strokeText(str, 0, 0); g.fillStyle = colour; g.fillText(str, 0, 0);
    g.restore();
  }

  // ======================================================================= flashes
  const lights = new Map();
  function light(colour) {
    let c = lights.get(colour);
    if (c) return c;
    c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), f = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    f.addColorStop(0, colour); f.addColorStop(0.45, colour + "66"); f.addColorStop(1, colour + "00"); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    lights.set(colour, c); return c;
  }
  const RAD = [0, 0.13, 0.2, 0.34];
  // A flash is a ball of cut-paper light. mouth: how far it has opened to eat (0..1), toward `aim`.
  function flash(g, L, at, size, colour, cut, t, mouth = 0, aim = 0, face = "") {
    const [x, y, k] = project(L, at), r = RAD[size] * k * (1 + Math.sin(t * 22) * 0.05);
    g.globalAlpha = 0.6; g.drawImage(light(colour), x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2); g.globalAlpha = 1;
    const n = 6 + size * 3, turn = t * (size === 3 ? 4 : 7);
    let pts;
    if (mouth > 0.02) {
      pts = []; const gape = mouth * 1.05;
      for (let q = 0; q <= 22; q++) { const a = aim + gape + (q / 22) * (TAU - gape * 2), m = q % 2 ? r * 0.98 : r * 1.3; pts.push([x + Math.cos(a) * m, y + Math.sin(a) * m]); }
      pts.push([x, y]);
    } else pts = star(x, y, r * 1.42, r * 0.92, n, turn);
    piece(g, cut(pts, 11), colour, 1.2);
    if (!mouth) { g.fillStyle = "#fffdf0"; g.beginPath(); trace(g, cut(star(x, y, r * 0.74, r * 0.52, Math.max(5, n - 3), -turn * 0.7), 11)); g.fill(); }
    else { // teeth
      g.fillStyle = "#fffdf0"; g.beginPath();
      const gape = mouth * 1.05;
      for (const s of [-1, 1]) { const a = aim + s * gape; for (let q = 1; q <= 3; q++) { const rr = r * (0.28 + q * 0.23), px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr, nx = Math.cos(a - (s * Math.PI) / 2), ny = Math.sin(a - (s * Math.PI) / 2), w = r * 0.1; trace(g, [[px - Math.cos(a) * w, py - Math.sin(a) * w], [px + Math.cos(a) * w, py + Math.sin(a) * w], [px + nx * r * 0.24, py + ny * r * 0.24]]); } }
      g.fill();
    }
    if (face || mouth) {
      const up = Math.cos(aim) >= 0 ? -1 : 1, ex = x + Math.cos(aim + up * 1.75) * r * 0.55, ey = y + Math.sin(aim + up * 1.75) * r * 0.55;
      g.fillStyle = HOLE; g.beginPath();
      if (face === "scared") { for (const s of [-1, 1]) trace(g, ring(x + s * r * 0.32, y - r * 0.14, r * 0.17, r * 0.23, 9)); trace(g, ring(x, y + r * 0.36, r * 0.15, r * 0.21, 9)); }
      else if (face === "happy") { for (const s of [-1, 1]) trace(g, [[x + s * r * 0.32 - r * 0.2, y - r * 0.08], [x + s * r * 0.32, y - r * 0.32], [x + s * r * 0.32 + r * 0.2, y - r * 0.08], [x + s * r * 0.32, y - r * 0.18]]); trace(g, [[x - r * 0.4, y + r * 0.16], [x + r * 0.4, y + r * 0.16], [x + r * 0.18, y + r * 0.46], [x - r * 0.18, y + r * 0.46]]); }
      else trace(g, ring(ex, ey, r * 0.16, r * 0.2, 9));
      g.fill();
    }
  }
  // Where the flash sits while it is being wound up, and where it goes when thrown.
  const between = (a, b, k, arc) => [mix(a[0], b[0], k), mix(a[1], b[1], k) + Math.sin(k * Math.PI) * arc, mix(a[2], b[2], k)];
  function heldAt(shots, i, size) {
    const h = shots.hands[i].r, J = shots.J[i];
    if (size === 3) return [h[0], h[1] + 0.36, h[2]];
    if (size === 2) { const l = shots.hands[i].l; return [(h[0] + l[0]) / 2, (h[1] + l[1]) / 2, (h[2] + l[2]) / 2 - 0.05]; }
    const tip = J.d(J.torso([0, 0, 1])); return [h[0] + tip[0] * 0.14, h[1] + 0.14, h[2] + tip[2] * 0.14];
  }
  function flashes(g, L, scene, shots, frame, t, calm) {
    const cut = cutter(calm ? 7 : frame + 55, 1.3), F = scene.fighters;
    const colourOf = (i) => F[i].colour || COLOURS[F[i].kind];
    if (scene.clash) return clashFlashes(g, L, scene, shots, cut, t, frame);
    for (const i of [1, 0]) {
      const f = F[i], size = f.size || 1, p = f.p || 0;
      if (f.act === "wind") {
        const grow = clamp(p / (size === 3 ? 0.75 : 0.55), 0, 1); if (grow < 0.05) continue;
        const at = heldAt(shots, i, size);
        flashScaled(g, L, at, size, colourOf(i), cut, t, grow);
        if (size === 3 && p > 0.5) { // bits of light being sucked in
          const c = project(L, at); g.fillStyle = "#fffdf0";
          for (let n = 0; n < 7; n++) { const u = (t * 2.2 + n / 7) % 1, a = n * 2.4, d = (1 - u) * 0.9 * c[2] + 0.2 * c[2], r = 0.035 * c[2] * u; g.beginPath(); trace(g, star(c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, r * 2, r * 0.6, 4, a)); g.fill(); }
        }
      }
      if (f.act === "strike") {
        const target = shots.chest[1 - i];
        if (p < 0.16) flash(g, L, heldAt(shots, i, size), size, colourOf(i), cut, t);
        else if (p < 0.62) {
          const u = (p - 0.16) / 0.46, hand = heldAt(shots, i, size), arc = size === 3 ? 0.5 : 0.25;
          for (let n = 3; n >= 1; n--) { const v = u - n * 0.09; if (v > 0) { const c = project(L, between(hand, target, v, arc)), r = RAD[size] * c[2] * (0.7 - n * 0.14); piece(g, cut(star(c[0], c[1], r * 1.3, r * 0.7, 6, t * 9 + n), 11), colourOf(i), 0.6); } }
          flash(g, L, between(hand, target, u, arc), size, colourOf(i), cut, t);
        } else impact(g, L, target, size, colourOf(i), clamp((p - 0.62) / 0.38, 0, 1), cut, frame);
      }
    }
    for (const i of [0, 1]) if (F[i].act === "hit" && (F[i].p || 0) < 0.3) impact(g, L, shots.chest[i], F[i].size || 1, colourOf(1 - i), (F[i].p || 0) / 0.3, cut, frame);
  }
  function flashScaled(g, L, at, size, colour, cut, t, grow) {
    const s = 0.35 + 0.65 * back(grow), [x, y] = project(L, at);
    g.save(); g.translate(x, y); g.scale(s, s); g.translate(-x, -y); flash(g, L, at, size, colour, cut, t); g.restore();
  }
  function impact(g, L, at, size, colour, u, cut, frame) {
    if (u >= 1) return;
    const [x, y, k] = project(L, at), r = (0.22 + size * 0.14) * k * (0.6 + easeOut(u) * 0.7);
    if (u < 0.6) { piece(g, cut(star(x, y, r, r * 0.45, 9, frame), 14), "#fff6dc"); piece(g, cut(star(x, y, r * 0.62, r * 0.3, 7, -frame), 14), colour, 0.6); }
    for (let n = 0; n < 8; n++) { const a = (n / 8) * TAU + 0.3, d = r * (0.9 + u), s = r * 0.16 * (1 - u); piece(g, cut(star(x + Math.cos(a) * d, y + Math.sin(a) * d, s * 1.6, s * 0.5, 2, a), 20), n % 2 ? colour : "#fff6dc", 0.4); }
  }
  function clashFlashes(g, L, scene, shots, cut, t, frame) {
    const { p, winner = 0, sizes = [2, 1] } = scene.clash, F = scene.fighters, loser = 1 - winner;
    const colourOf = (i) => F[i].colour || COLOURS[F[i].kind];
    const hand = [0, 1].map((i) => heldAt(shots, i, sizes[i])), meet = between(shots.chest[0], shots.chest[1], 0.55, 0); meet[1] += 0.36; meet[0] -= 0.1;
    const aimAt = (from, to) => { const a = project(L, from), b = project(L, to); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    if (p < 0.12) for (const i of [1, 0]) flash(g, L, hand[i], sizes[i], colourOf(i), cut, t);
    else if (p < 0.4) { const u = ease((p - 0.12) / 0.28); for (const i of [1, 0]) flash(g, L, between(hand[i], add(meet, [i ? 0.22 : -0.22, i ? 0.06 : -0.06, i ? 0.2 : -0.2]), u, 0.2), sizes[i], colourOf(i), cut, t); }
    else if (p < 0.76) {
      const u = (p - 0.4) / 0.36, pa = add(meet, [winner ? 0.22 : -0.22, winner ? 0.06 : -0.06, winner ? 0.2 : -0.2]), pb = add(meet, [loser ? 0.22 : -0.22, loser ? 0.06 : -0.06, loser ? 0.2 : -0.2]);
      const open = u < 0.34 ? ease(u / 0.34) : u < 0.62 ? 1 : u < 0.72 ? 1 - (u - 0.62) / 0.1 : 0;
      const lunge = between(pa, pb, clamp((u - 0.42) / 0.26, 0, 1) * 0.92, 0);
      if (u < 0.66) flash(g, L, add(pb, [Math.sin(t * 53) * 0.02, 0, 0]), sizes[loser], colourOf(loser), cut, t, 0, 0, "scared");
      if (u < 0.74) flash(g, L, lunge, Math.max(2, sizes[winner]), colourOf(winner), cut, t, Math.max(0.03, open), aimAt(pa, pb));
      else { // swallowed: a bulge, then very pleased with itself
        flash(g, L, lunge, Math.min(3, Math.max(2, sizes[winner]) + 1), colourOf(winner), cut, t, 0, 0, "happy");
        const c = project(L, lunge); word(g, "GULP", c[0], c[1] - 0.62 * c[2], 0.22 * c[2], "#fff1d2", 0.1);
      }
    } else {
      const u = clamp((p - 0.76) / 0.14, 0, 1), from = add(meet, [winner ? -0.18 : 0.18, 0, 0]);
      if (u < 1) flash(g, L, between(from, shots.chest[loser], ease(u), 0.1), Math.min(3, Math.max(2, sizes[winner]) + 1), colourOf(winner), cut, t, 0, 0, "happy");
      else impact(g, L, shots.chest[loser], 3, colourOf(winner), clamp((p - 0.9) / 0.1, 0, 1), cut, frame);
    }
  }
  // What each body does while the flashes fight it out.
  function clashActs(scene) {
    const { p, winner = 0, sizes = [2, 1] } = scene.clash;
    return scene.fighters.map((f, i) => {
      const win = i === winner;
      if (p < 0.6) return { ...f, act: "strike", size: sizes[i], p: p < 0.12 ? p : p < 0.4 ? 0.12 + (p - 0.12) * 0.6 : 0.3 + (p - 0.4) * 0.4 };
      if (p < 0.82) return win ? { ...f, act: "taunt" } : { ...f, act: "wind", size: 1, p: 0.2 };
      return win ? { ...f, act: "taunt" } : { ...f, act: "hit", size: 3, p: (p - 0.82) / 0.18 * 0.6 };
    });
  }

  // ======================================================================= the place: the top of a great stump above the firs
  let back2 = null;
  function backdrop(L, q) {
    const key = `${L.W}x${L.H}x${q}x${L.floor}`;
    if (back2 && back2.key === key) return back2.canvas;
    const canvas = document.createElement("canvas"); canvas.width = Math.round(L.W * q); canvas.height = Math.round(L.H * q);
    const g = canvas.getContext("2d"); g.scale(q, q);
    const { W, H } = L, edgeZ = 10, edgeY = L.hz + (L.camY * L.f) / edgeZ;
    const sky = g.createLinearGradient(0, 0, 0, edgeY);
    sky.addColorStop(0, "#081f2a"); sky.addColorStop(0.55, "#135059"); sky.addColorStop(1, "#8a8072"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const cut = cutter(3, 1.2);
    for (let n = 0; n < 46; n++) { const x = rnd(n * 3) * W, y = rnd(n * 5 + 1) * edgeY * 0.8, r = 0.8 + rnd(n * 7) * 1.8; g.globalAlpha = 0.2 + rnd(n * 11) * 0.5; g.fillStyle = "#ffe6b8"; g.beginPath(); trace(g, star(x, y, r * 2, r * 0.7, 4, 0)); g.fill(); }
    g.globalAlpha = 1;
    const mr = Math.min(W, H) * 0.1, mx = W * 0.17, my = edgeY * 0.34;
    piece(g, cut(ring(mx, my, mr, mr, 30), 10), "#f3cfa6", 1.4);
    for (const [a, b, r] of [[-0.4, -0.2, 0.17], [0.35, 0.3, 0.22], [0.4, -0.45, 0.1]]) { g.fillStyle = "rgba(214,160,120,.6)"; g.beginPath(); trace(g, cut(ring(mx + a * mr, my + b * mr, r * mr, r * mr, 12), 6)); g.fill(); }
    // paper lanterns strung high in the distance
    for (const [fx, fy, s] of [[0.47, 0.2, 0.7], [0.93, 0.38, 1], [0.04, 0.68, 0.8], [0.58, 0.5, 0.5]]) {
      const x = fx * W, y = fy * edgeY, r = W * 0.036 * s;
      g.strokeStyle = "rgba(255,233,196,.28)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y - r); g.stroke();
      g.globalAlpha = 0.28; g.drawImage(light("#ffd98a"), x - r * 3, y - r * 3, r * 6, r * 6); g.globalAlpha = 0.85;
      piece(g, cut(ring(x, y, r, r * 1.12, 16), 6), "#c98a58", 0.8);
      g.strokeStyle = "rgba(90,35,10,.35)"; for (const k of [-0.45, 0.05, 0.55]) { g.beginPath(); g.moveTo(x - r * 0.95, y + k * r); g.quadraticCurveTo(x, y + k * r + r * 0.25, x + r * 0.95, y + k * r); g.stroke(); }
      g.fillStyle = "#5a2c1e"; g.fillRect(x - r * 0.5, y - r * 1.3, r, r * 0.3); g.fillRect(x - r * 0.5, y + r * 1.02, r, r * 0.3); g.globalAlpha = 1;
    }
    // two sheets of firs, their feet hidden behind the edge of the stump
    for (const [base, tall, colour, seed] of [[edgeY + 4, edgeY * 0.2, "#2c5f60", 31], [edgeY + 22, edgeY * 0.17, "#15424a", 47]]) {
      const pts = [[-20, H], [-20, base]];
      for (let x = -20, n = 0; x < W + 20; n++) { const w = W * (0.05 + rnd(seed + n) * 0.045), h = tall * (0.45 + rnd(seed * 3 + n) * 0.8); pts.push([x + w * 0.22, base - h * 0.36], [x + w * 0.3, base - h * 0.32], [x + w * 0.5, base - h], [x + w * 0.7, base - h * 0.32], [x + w * 0.78, base - h * 0.36], [x + w, base]); x += w; }
      pts.push([W + 30, H]);
      piece(g, cut(pts, 14, 0.6), colour, 1.3);
    }
    // the stump: its top seen from a little above, the years in it running away into the distance
    const centre = { x: 0.35, z: 5.2 };
    const circle = (r, n, rough, seed, cx = centre.x, cz = centre.z) => {
      const out = [];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU, m = r * (1 + Math.sin(a * 3 + seed) * rough + Math.sin(a * 7 + seed * 2.3) * rough * 0.6);
        out.push([cx + Math.cos(a) * m, 0, Math.max(1.4, cz + Math.sin(a) * m)]);
      }
      return out.map((v) => project(L, v));
    };
    const top = circle(edgeZ - centre.z, 90, 0.018, 1);
    g.fillStyle = "#0c2a31"; g.beginPath(); trace(g, top.map(([x, y]) => [x, y + 10])); g.fill();
    piece(g, cut(top, 16, 0.7), "#3a5552", 1.6);
    g.save(); g.beginPath(); trace(g, top); g.clip();
    let n = 0;
    for (let r = 4.3; r > 0.2; r -= 0.44) { g.fillStyle = n % 2 ? "#304a49" : "#294342"; g.beginPath(); trace(g, circle(r, 70, 0.022, r * 3)); g.fill(); g.fillStyle = "#223b3b"; const inner = circle(r - 0.09, 70, 0.022, r * 3 + 0.2); g.beginPath(); trace(g, inner); g.fill(); g.fillStyle = n % 2 ? "#2e4747" : "#314c4a"; g.beginPath(); trace(g, circle(r - 0.13, 70, 0.022, r * 3 + 0.2)); g.fill(); n++; }
    // cracks that run to the middle of it
    g.fillStyle = "rgba(6,26,30,.5)";
    for (let k = 0; k < 9; k++) {
      const a = k * 2.39 + 0.5, far = 5.2, near = 1.2 + rnd(k) * 2.2, w = 0.035;
      const at = (r, off) => project(L, [centre.x + Math.cos(a + off) * r, 0, Math.max(1.4, centre.z + Math.sin(a + off) * r)]);
      g.beginPath(); trace(g, [at(far, -w), at((far + near) / 2, -w * 0.3 + 0.06), at(near, 0), at((far + near) / 2, w * 0.3 + 0.06), at(far, w)]); g.fill();
    }
    // the far half fades into the evening
    const haze = g.createLinearGradient(0, edgeY, 0, edgeY + (L.floor - edgeY) * 0.5); haze.addColorStop(0, "rgba(150,140,120,.34)"); haze.addColorStop(1, "rgba(150,140,120,0)"); g.fillStyle = haze; g.fillRect(0, edgeY - 20, W, (L.floor - edgeY) * 0.5 + 20);
    g.restore();
    // little things on it, small far off and larger near, all off to the sides
    const shroom = (x, z, s) => {
      const b = project(L, [x, 0, z]), k = b[2] * s;
      g.fillStyle = "rgba(3,14,20,.45)"; g.beginPath(); g.ellipse(b[0] + 0.07 * k, b[1], 0.18 * k, 0.05 * k, 0, 0, TAU); g.fill();
      piece(g, cut([[b[0] - 0.045 * k, b[1]], [b[0] - 0.03 * k, b[1] - 0.2 * k], [b[0] + 0.04 * k, b[1] - 0.2 * k], [b[0] + 0.06 * k, b[1]]], 8, 0.4), "#d9c9a4", clamp(k / 120, 0.4, 1.2));
      piece(g, cut([[b[0] - 0.17 * k, b[1] - 0.17 * k], [b[0] - 0.11 * k, b[1] - 0.28 * k], [b[0], b[1] - 0.32 * k], [b[0] + 0.12 * k, b[1] - 0.28 * k], [b[0] + 0.18 * k, b[1] - 0.17 * k], [b[0], b[1] - 0.19 * k]], 8, 0.5), "#a8584a", clamp(k / 120, 0.4, 1.2));
    };
    const away = (frac, z) => ((frac - 0.5) * W * z) / L.f;
    for (const [fx, z, s] of [[0.12, 8.6, 1.1], [0.2, 8.9, 0.7], [0.93, 7.2, 1.25], [0.02, 5.4, 1], [0.99, 4.7, 0.7]]) shroom(away(fx, z), z, s);
    for (let k = 0; k < 30; k++) { const z = 2.6 + rnd(k * 13) * 6.4, x = away(rnd(k * 17), z), b = project(L, [x, 0, z]), r = (0.02 + rnd(k) * 0.035) * b[2]; g.fillStyle = k % 3 ? "rgba(12,36,40,.55)" : "rgba(125,150,128,.45)"; g.beginPath(); trace(g, ring(b[0], b[1], r * 1.6, r * 0.5, 7)); g.fill(); }
    // paper grain over all of it
    const tile = document.createElement("canvas"); tile.width = tile.height = 128;
    const tg = tile.getContext("2d"), dots = tg.createImageData(128, 128);
    for (let k = 0; k < 128 * 128; k++) { const v = rnd(k * 0.731); dots.data[k * 4] = dots.data[k * 4 + 1] = dots.data[k * 4 + 2] = v > 0.5 ? 255 : 0; dots.data[k * 4 + 3] = Math.abs(v - 0.5) * 30; }
    tg.putImageData(dots, 0, 0); g.fillStyle = g.createPattern(tile, "repeat"); g.fillRect(0, 0, W, H);
    // darker under the beads and buttons, so that they read
    const low = g.createLinearGradient(0, L.floor - 6, 0, H); low.addColorStop(0, "rgba(4,20,26,0)"); low.addColorStop(0.35, "rgba(4,20,26,.55)"); low.addColorStop(1, "rgba(4,20,26,.85)"); g.fillStyle = low; g.fillRect(0, L.floor - 6, W, H - L.floor + 6);
    back2 = { key, canvas };
    return canvas;
  }

  // The ring that marks the duel: cut dashes laid on the floor, creeping round.
  function duelRing(g, L, t, calm, frame) {
    const cx = L.mid.x, cz = L.mid.z - 0.05, R = 1.34, n = 26, cut = cutter(calm ? 1 : frame + 9, 0.8), turn = calm ? 0 : t * 0.12;
    const light_ = new Path2D(), dark = new Path2D();
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU + turn, a1 = a0 + (TAU / n) * 0.74, pts = [];
      for (const [r, list] of [[R, [a0, (a0 + a1) / 2, a1]], [R - 0.085, [a1, (a0 + a1) / 2, a0]]]) for (const a of list) pts.push(project(L, [cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]));
      const c = cut(pts, 12, 0.7); trace(light_, c); trace(dark, c);
    }
    g.translate(2, 3); g.fillStyle = SHADE; g.fill(dark); g.translate(-2, -3);
    g.fillStyle = "#fff1d2"; g.fill(light_);
  }

  // Bits of wing that stay where they fell, and the ones in the air right now.
  function scraps(g, L, scene, shots, frame, calm) {
    const cut = cutter(3, 0.6);
    scene.fighters.forEach((f, i) => {
      const colour = f.colour || COLOURS[f.kind], spot = L.spots[i];
      const lost = f.damage != null ? f.damage : Math.max(0, (f.max || 40) - (f.hp ?? f.max ?? 40));
      const lying = Math.min(14, Math.floor(lost / 2.5));
      for (let k = 0; k < lying; k++) {
        const x = spot.x + (rnd(k * 7 + i) - 0.5) * 1.3, z = spot.z + (rnd(k * 3 + i * 5) - 0.6) * 0.6, [a, b, s] = project(L, [x, 0, z]), r = (0.035 + rnd(k) * 0.035) * s, an = rnd(k * 11) * TAU;
        piece(g, cut([[a + Math.cos(an) * r, b + Math.sin(an) * r * 0.4], [a + Math.cos(an + 2.2) * r, b + Math.sin(an + 2.2) * r * 0.45], [a + Math.cos(an + 4) * r * 0.7, b + Math.sin(an + 4) * r * 0.4]], 12), colour, 0.35);
      }
      if (f.act === "hit" && (f.p || 0) >= 0.08) {
        const u = clamp(((f.p || 0) - 0.08) / 0.8, 0, 1), from = shots.chest[i], n = 4 + (f.size || 1) * 4, sec = u * 0.75;
        for (let k = 0; k < n; k++) {
          const s = k % 2 ? 1 : -1, vx = s * (0.5 + rnd(k) * 1.1), vy = 0.9 + rnd(k + 4) * 1.6, x = from[0] + s * 0.18 + vx * sec, y = Math.max(0.02, from[1] + 0.2 + vy * sec - 4.2 * sec * sec), z = from[2] - 0.1 + (rnd(k + 8) - 0.5) * sec;
          const [a, b, m] = project(L, [x, y, z]), r = (0.05 + rnd(k * 2) * 0.05) * m, an = rnd(k) * 6 + (calm ? 0 : sec * 14 * s);
          piece(g, cut([[a + Math.cos(an) * r, b + Math.sin(an) * r], [a + Math.cos(an + 2.4) * r, b + Math.sin(an + 2.4) * r * 0.8], [a + Math.cos(an + 3.6) * r * 0.5, b + Math.sin(an + 3.6) * r * 0.5], [a + Math.cos(an + 4.4) * r, b + Math.sin(an + 4.4) * r * 0.7]], 12), colour, 0.8);
        }
      }
    });
  }

  // ======================================================================= health and tiredness above the heads
  function tags(g, L, scene) {
    const out = [];
    scene.fighters.forEach((f, i) => {
      if (f.act === "burst" && (f.p || 0) < BURST_AT + 0.25) { out.push(null); return; }
      const B = BUILD[f.kind] || BUILD.lime, spot = L.spots[i], small = L.W < 350;
      const tall = { ice: 2.42, gold: 2.22, rose: 2.1, lime: 2.12, peach: 1.95, snow: 1.8, moth: 2.12, wisp: 2.6, spider: 2.0 }[f.kind] || 2.1;
      const head = project(L, [spot.x, tall * B.h, spot.z]);
      const w = small ? 92 : 112, h = small ? 34 : 39;
      const x = Math.round(clamp(head[0] - w / 2 + (i ? 14 : -22), 6, L.W - w - 6)), y = Math.round(Math.max(i ? 8 : 40, head[1] - h - (i ? 30 : 34)));
      const colour = f.colour || COLOURS[f.kind], max = f.max || 40, hp = clamp(f.hp ?? max, 0, max), share = hp / max, tired = clamp(f.tired || 0, 0, 1);
      const cut = cutter(i + 4, 0.7);
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(i ? 0.035 : -0.045); g.translate(-x - w / 2, -y - h / 2);
      piece(g, cut([[x, y + 2], [x + w - 1, y], [x + w, y + h - 3], [x + w * 0.56, y + h - 2], [x + w * 0.5, y + h + 5], [x + w * 0.43, y + h - 2], [x + 2, y + h]], 16), "#f3e6c8", 1);
      g.fillStyle = "#12303a"; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.font = `700 ${small ? 13 : 15}px ${FONT}`;
      g.fillText(f.name || NAMES[f.kind] || "", x + 7, y + (small ? 14 : 16), w - 34);
      g.textAlign = "right"; g.font = `700 ${small ? 14 : 17}px ${FONT}`; g.fillStyle = share <= 0.25 ? "#b02c14" : "#12303a"; g.fillText(String(Math.ceil(hp)), x + w - 7, y + (small ? 14 : 17));
      // health: a strip with a torn end
      const bx = x + 7, bw = w - 14, by = y + (small ? 18 : 21);
      g.fillStyle = "#12303a"; g.fillRect(bx - 1, by - 1, bw + 2, small ? 8 : 9);
      if (share > 0) { const e = bx + bw * share; g.fillStyle = share <= 0.25 ? "#ff7d52" : colour; g.beginPath(); trace(g, [[bx, by], [e, by], [e - 2.5, by + 2.5], [e + 0.5, by + 4.5], [e - 2, by + (small ? 6 : 7)], [bx, by + (small ? 6 : 7)]]); g.fill(); }
      // tiredness: breath left, five little bits of it
      const ty = by + (small ? 9 : 11), sw = (bw - 8) / 5, left = Math.round((1 - tired) * 5);
      for (let k = 0; k < 5; k++) { g.fillStyle = k < left ? (tired > 0.55 ? "#d8731f" : "#2c7f95") : "rgba(18,48,58,.2)"; g.fillRect(bx + k * (sw + 2), ty, sw, small ? 3 : 4); }
      if (tired >= 0.99 || f.act === "winded") word(g, "Winded", x + w / 2, y - 9, small ? 12 : 14, "#ffb59a");
      g.restore();
      out.push({ x, y, w, h });
    });
    return out;
  }

  // ======================================================================= one drawing
  function draw(g, width, height, scene, time = 0) {
    const L = layout(width, height, scene.reserve), calm = !!scene.calm, frame = Math.floor(time * FPS + 1e-6), t = frame / FPS;
    const q = g.getTransform().a || 1;
    // everything moves on twos: how far through an action is held to whole drawings
    const onTwos = (p, sec) => clamp(Math.floor(clamp(p || 0, 0, 1) * sec * FPS + 1e-4) / (sec * FPS), 0, 1);
    let fighters = scene.fighters;
    let clash = scene.clash;
    if (clash) { clash = { ...clash, p: onTwos(clash.p, 2) }; fighters = clashActs({ ...scene, clash }); }
    fighters = fighters.map((f) => ({ ...f, p: (f.p || 0) >= 1 ? 1 : onTwos(f.p, seconds(f.act || "idle", f.size || 1)) }));
    const now = { ...scene, fighters, clash };
    const shots = { hands: [{}, {}], head: [], chest: [], J: [], pose: [] };

    g.save();
    g.drawImage(backdrop(L, q), 0, 0, width, height);
    // the knock of a hit
    let jolt = 0;
    fighters.forEach((f) => { if (f.act === "hit" && f.p < 0.3) jolt = Math.max(jolt, (f.size || 1) * (1 - f.p / 0.3)); });
    if (clash && clash.p > 0.4 && clash.p < 0.5) jolt = Math.max(jolt, 1);
    if (jolt && !calm) g.translate((rnd(frame) - 0.5) * jolt * 7, (rnd(frame + 9) - 0.5) * jolt * 5);
    duelRing(g, L, t, calm, frame);

    for (const i of [1, 0]) { // the far one first
      const f = fighters[i];
      if (f.act === "burst" && f.p < BURST_AT) {
        cuteBug(g, L, f, i, t, calm, frame, f.p / BURST_AT);
        const J = skeleton(L, f, i, stance(f.kind, t, i)); shots.J[i] = J; shots.chest[i] = J.w(J.chest); shots.head[i] = J.w(J.head); shots.hands[i] = { l: J.w(J.lHand), r: J.w(J.rHand) };
      } else {
        const spot = L.spots[i], [fx, fy] = project(L, [spot.x, 0, spot.z]), off = calm ? 0 : rnd(frame * 3.7 + i * 11) - 0.5;
        g.save(); g.translate(fx, fy); g.rotate(off * 0.022); g.scale(1 + off * 0.04, 1 - off * 0.04); g.translate(-fx, -fy);
        figure(g, L, f, i, frame, t, calm, shots);
        g.restore();
      }
      if (f.act === "burst") pop(g, L, f, i, (f.p - BURST_AT + 0.02) / 0.32, frame);
    }
    scraps(g, L, now, shots, frame, calm);
    flashes(g, L, now, shots, frame, t, calm);
    // words for the eye
    fighters.forEach((f, i) => {
      if (f.act !== "hit" || f.p < 0.06 || f.p > 0.5) return;
      const at = project(L, [shots.head[i][0] + (i ? -0.55 : 0.6), shots.head[i][1] - 0.15, shots.head[i][2]]);
      word(g, ["", "Oof!", "OUCH!", "WAAAH!"][f.size || 1], clamp(at[0], 46, width - 46), at[1], (i ? 0.36 : 0.22) * at[2] + 6, "#fff1d2", i ? 0.14 : -0.14);
    });
    const heads = tags(g, L, now);
    g.restore();
    const bottom = height - L.buttons;
    return { beads: { x: 0, y: bottom - L.beads, w: width, h: L.beads }, buttons: { x: 0, y: bottom, w: width, h: L.buttons }, heads };
  }

  return { draw, seconds, KINDS: Object.keys(BUILD), COLOURS, NAMES, FPS, BURST_AT, layout };
})();
if (typeof module === "object" && module.exports) module.exports = Roto;
