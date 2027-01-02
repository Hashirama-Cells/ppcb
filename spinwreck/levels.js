// The thirty-six levels, laid out by hand. Read by the page (window.LEVELS) and by Node (require).
// The format is described at the top of physics.js. x runs 0..100 rightward, y runs 0..150 downward,
// the top starts at (50, 132). "solution" is the most forgiving single shot that clears the level,
// one that aims up the table where there is a fair one, as found by tools/solve.cjs --full; it
// powers "Show me". Change a level and its solution must be
// found again: node tools/solve.cjs --full --level <number>.
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.LEVELS = make(); })(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // A trench of pits from wall to wall: nothing rolls across it.
  const trench = (y) => [9, 25.4, 41.8, 58.2, 74.6, 91].map((x) => [x, y, 9.3]);

  return [
    // ------------------------------------------------------------ world 1: The Bench (bank shots)
    {
      id: "w1-01", name: "First Flick", world: 1,
      bottles: [[50, 96], [50, 82], [50, 68], [50, 54]],
      solution: { dir: 0, str: 4, spin: 0, hop: 0 },
    },
    {
      // The shelf is in the way: go off the right rim.
      id: "w1-02", name: "Off the Wall", world: 1,
      blocks: [[0, 84, 60, 6]],
      bottles: [[90, 56], [83, 40], [75, 24]],
      solution: { dir: 22, str: 5, spin: 0, hop: 0 },
    },
    {
      // Two rubber pucks bat the top along the row.
      id: "w1-03", name: "Boing", world: 1,
      bumpers: [[24, 44], [76, 44]],
      bottles: [[40, 44], [50, 44], [60, 44]],
      solution: { dir: 34, str: 11, spin: 0, hop: 0 },
    },
    {
      // Cut corners steer one fast shot all round the top of the table.
      id: "w1-04", name: "The Dome", world: 1,
      blocks: [{ p: [0, 0, 30, 0, 0, 30] }, { p: [100, 0, 100, 30, 70, 0] }, [38, 62, 24, 8]],
      bottles: [[93, 40], [79, 20], [62, 10], [38, 10], [21, 20], [7, 40]],
      solution: { dir: 18, str: 8, spin: 0, hop: 0 },
    },
    {
      // Closed underneath: come in from above, or slip down the side.
      id: "w1-05", name: "The Chimney", world: 1,
      blocks: [[30, 40, 8, 50], [62, 40, 8, 50], [38, 82, 24, 8]],
      bottles: [[50, 70], [50, 56], [14, 60]],
      solution: { dir: 145, str: 10, spin: 0, hop: 0 },
    },
    {
      id: "w1-06", name: "Pinball", world: 1,
      bumpers: [[50, 40], [26, 66], [74, 66]],
      bottles: [[50, 66], [30, 40], [70, 40], [50, 18]],
      solution: { dir: 36, str: 9, spin: 0, hop: 0 },
    },
    {
      id: "w1-07", name: "Zigzag", world: 1,
      blocks: [[0, 92, 66, 5], [34, 52, 66, 5]],
      bottles: [[84, 94], [50, 75], [16, 54], [50, 26]],
      solution: { dir: 32, str: 12, spin: 0, hop: 0 },
    },
    {
      // A diamond of banks all the way round the crate.
      id: "w1-08", name: "Round the Crate", world: 1,
      blocks: [[38, 62, 24, 24]],
      pots: [[85, 46], [15, 68]],
      bottles: [[65, 14], [35, 39]],
      solution: { dir: 213, str: 11, spin: 0, hop: 0 },
    },
    {
      id: "w1-09", name: "The Long Way", world: 1,
      blocks: [[60, 45, 6, 105]],
      bottles: [[80, 42], [81, 68], [93, 93], [79, 114]],
      solution: { dir: 210, str: 11, spin: 0, hop: 0 },
    },
    {
      // The box opens to the right. The jar outside is on the way in.
      id: "w1-10", name: "Back Door", world: 1,
      blocks: [[22, 40, 48, 6], [22, 70, 48, 6], [22, 46, 6, 24]],
      pots: [[40, 58], [54, 58]],
      bottles: [[86, 58]],
      solution: { dir: 195, str: 11, spin: 0, hop: 0 },
    },
    {
      id: "w1-11", name: "Hourglass", world: 1,
      blocks: [{ p: [0, 48, 34, 70, 0, 92] }, { p: [100, 48, 66, 70, 100, 92] }],
      bottles: [[66, 14], [73, 45], [42, 42], [15, 19], [32, 9]],
      solution: { dir: 4, str: 10, spin: 0, hop: 0 },
    },
    {
      // Showpiece: one hard flick, all round the shop.
      id: "w1-12", name: "China Shop", world: 1,
      blocks: [{ p: [0, 0, 26, 0, 0, 26] }, { p: [100, 0, 100, 26, 74, 0] }, [40, 68, 20, 20]],
      bottles: [[68, 106], [76, 95], [84, 83], [84, 45], [77, 34], [70, 22], [45, 25], [37, 37], [29, 49], [60, 118], [89, 53]],
      pots: [[93, 62]],
      solution: { dir: 23, str: 12, spin: 0, hop: 0 },
    },

    // ------------------------------------------------------------ world 2: Curve (spin)
    {
      // The first curve: a pit in the way and three bottles in a ring round it. Any bend will do.
      id: "w2-01", name: "Bend It", world: 2,
      holes: [[50, 88, 12]],
      bottles: [[28, 86, 3.5], [48, 29, 3.5], [72, 98, 3.5]],
      solution: { dir: 14, str: 8, spin: 1, hop: 0 },
    },
    {
      // A spinning top bites the wall and comes off bent.
      id: "w2-02", name: "Kiss the Wall", world: 2,
      blocks: [[0, 58, 62, 6]],
      bottles: [[96, 79], [69, 31], [46, 21], [40, 37]],
      pots: [[13, 51]],
      solution: { dir: 21, str: 9, spin: 1, hop: 0 },
    },
    {
      id: "w2-03", name: "The Pit", world: 2,
      holes: [[50, 70, 12]],
      bottles: [[16, 75], [20, 30], [42, 21], [83, 55], [74, 87]],
      solution: { dir: 222, str: 11, spin: -1, hop: 0 },
    },
    {
      id: "w2-04", name: "Crescent", world: 2,
      holes: [[84, 104, 8], [47, 111, 7]],
      bottles: [[66, 105], [78, 78], [81, 52], [75, 30], [63, 14]],
      solution: { dir: 15, str: 6, spin: 1, hop: 0 },
    },
    {
      id: "w2-05", name: "Round the Post", world: 2,
      posts: [[50, 70, 9]],
      holes: [[7, 83, 7]],
      bottles: [[87, 48], [68, 5], [34, 42], [14, 72]],
      pots: [[33, 101]],
      solution: { dir: 17, str: 10, spin: 1, hop: 0 },
    },
    {
      // Curl round the cross in the middle, twice.
      id: "w2-06", name: "Crossroads", world: 2,
      blocks: [[46, 48, 8, 48], [30, 68, 16, 8], [54, 68, 16, 8]],
      holes: [[7, 79, 7]],
      bottles: [[82, 93], [80, 54], [52, 13], [14, 51], [29, 93], [42, 146]],
      solution: { dir: 21, str: 10, spin: 1, hop: 0 },
    },
    {
      id: "w2-07", name: "Two Posts", world: 2,
      posts: [[30, 50, 6], [70, 90, 6]],
      bottles: [[23, 67], [33, 22], [71, 55], [85, 81]],
      pots: [[87, 105]],
      solution: { dir: 30, str: 11, spin: 1, hop: 0 },
    },
    {
      id: "w2-08", name: "Leaky Floor", world: 2,
      holes: [[27, 42, 7], [73, 42, 7], [50, 72, 7], [27, 102, 7], [73, 102, 7]],
      bottles: [[14, 105], [32, 66], [56, 22], [79, 24], [72, 87]],
      pots: [[84, 57]],
      solution: { dir: 207, str: 10, spin: -1, hop: 0 },
    },
    {
      id: "w2-09", name: "Horseshoe", world: 2,
      blocks: [[28, 44, 6, 40], [66, 44, 6, 40], [28, 38, 44, 6]],
      holes: [[7, 103, 7]],
      pots: [[58, 71], [54, 52]],
      bottles: [[28, 104], [40, 59], [43, 84], [38, 120]],
      solution: { dir: 192, str: 12, spin: -1, hop: 0 },
    },
    {
      id: "w2-10", name: "Keyhole", world: 2,
      blocks: [[0, 78, 40, 6], [60, 78, 40, 6]],
      posts: [[32, 56, 4]],
      bottles: [[47, 62], [53, 39], [76, 71], [85, 34]],
      solution: { dir: 0, str: 9, spin: -1, hop: 0 },
    },
    {
      id: "w2-11", name: "Snake Run", world: 2,
      blocks: [[0, 92, 62, 5], [38, 52, 62, 5]],
      holes: [[7, 75, 7], [7, 115, 7], [55, 107, 7]],
      bottles: [[81, 88], [12, 61], [45, 37]],
      solution: { dir: 38, str: 11, spin: -1, hop: 0 },
    },
    {
      // Showpiece: one long curl round the middle pillar, jar after jar.
      id: "w2-12", name: "Carousel", world: 2,
      blocks: [[46, 40, 8, 70]],
      bottles: [[91, 84], [66, 46], [54, 19], [44, 12], [31, 27], [13, 43], [22, 78], [26, 102]],
      pots: [[76, 64], [10, 56]],
      solution: { dir: 27, str: 12, spin: 1, hop: 0 },
    },

    // ------------------------------------------------------------ world 3: Hop
    {
      id: "w3-01", name: "Leap", world: 3,
      rails: [[0, 86, 100, 86]],
      bottles: [[50, 62], [50, 48], [50, 34]],
      solution: { dir: 0, str: 4, spin: 0, hop: 36 },
    },
    {
      // A pen you cannot roll into. Come down on top of it.
      id: "w3-02", name: "Stomp", world: 3,
      rails: [[36, 48, 64, 48], [64, 48, 64, 76], [64, 76, 36, 76], [36, 76, 36, 48]],
      pots: [[45, 57], [55, 57], [45, 67], [55, 67]],
      solution: { dir: 36, str: 10, spin: 0, hop: 24 },
    },
    {
      id: "w3-03", name: "Powder Keg", world: 3,
      rails: [[0, 92, 100, 92]],
      blocks: [[38, 58, 24, 5]],
      kegs: [[50, 42]],
      pots: [[50, 22], [32, 38], [68, 38], [33, 54], [67, 54]],
      solution: { dir: 13, str: 6, spin: 1, hop: 24 },
    },
    {
      id: "w3-04", name: "Chain Reaction", world: 3,
      rails: [[0, 96, 100, 96]],
      blocks: [[0, 50, 76, 5]],
      kegs: [[14, 40], [34, 40], [50, 40], [66, 40], [86, 40]],
      pots: [[14, 22], [34, 22], [66, 22], [86, 22]],
      solution: { dir: 21, str: 4, spin: 0, hop: 24 },
    },
    {
      // One way in, and one fuse that goes everywhere.
      id: "w3-05", name: "Long Fuse", world: 3,
      blocks: [[0, 96, 43, 5], [57, 96, 43, 5], [0, 64, 70, 4], [30, 39, 70, 4]],
      rails: [[43, 98, 57, 98]],
      kegs: [[16, 80], [34, 76], [52, 76], [70, 76], [84, 63], [68, 54], [50, 54], [32, 54], [16, 41], [32, 28], [50, 28], [68, 28]],
      pots: [[88, 88], [90, 52], [8, 56], [85, 18], [12, 18]],
      solution: { dir: 0, str: 3, spin: 0, hop: 24 },
    },
    {
      // Nothing gets into the strongbox. A blast goes through walls, and one keg lights the next.
      id: "w3-06", name: "The Safe", world: 3,
      rails: [[0, 94, 100, 94]],
      blocks: [[30, 26, 40, 4], [30, 50, 40, 4], [30, 30, 4, 20], [66, 30, 4, 20], [14, 50, 16, 4]],
      kegs: [[22, 40], [40, 40]],
      pots: [[52, 35], [52, 45], [61, 40]],
      solution: { dir: 232, str: 11, spin: 0, hop: 84 },
    },
    {
      id: "w3-07", name: "Mind the Gap", world: 3,
      holes: trench(84),
      bottles: [[26, 56], [38, 46], [50, 36], [62, 26]],
      solution: { dir: 18, str: 6, spin: 1, hop: 24 },
    },
    {
      id: "w3-08", name: "The Moat", world: 3,
      holes: [[72, 60, 8.5], [68, 73, 8.5], [57, 81, 8.5], [43, 81, 8.5], [32, 73, 8.5], [28, 60, 8.5], [32, 47, 8.5], [43, 39, 8.5], [57, 39, 8.5], [68, 47, 8.5]],
      pots: [[45, 55], [55, 55], [45, 65], [55, 65]],
      solution: { dir: 0, str: 5, spin: 0, hop: 12 },
    },
    {
      // A granite ball, four pins and a gutter on each side.
      id: "w3-09", name: "Bowling", world: 3,
      rails: [[0, 96, 100, 96]],
      stones: [[50, 72]],
      holes: [[10, 60, 8], [90, 60, 8]],
      pots: [[50, 46], [43, 35], [57, 35], [50, 24]],
      solution: { dir: 32, str: 11, spin: 1, hop: 12 },
    },
    {
      id: "w3-10", name: "Open Sesame", world: 3,
      rails: [[0, 104, 100, 104]],
      blocks: [[0, 49, 22, 6], [78, 49, 22, 6]],
      gates: [[22, 52, 78, 52, "a"]],
      plates: [[50, 76, "a", 10]],
      bottles: [[42, 28], [58, 28], [50, 16]],
      solution: { dir: 17, str: 9, spin: -1, hop: 12 },
    },
    {
      // The plate opens the shutter. The stone can press it, and so can you.
      id: "w3-11", name: "Heavy Key", world: 3,
      rails: [[0, 100, 100, 100]],
      blocks: [[0, 44, 36, 5], [64, 44, 36, 5]],
      gates: [[36, 46, 64, 46, "a"]],
      plates: [[50, 62, "a", 8]],
      stones: [[50, 82, 6]],
      pots: [[44, 24], [56, 24]],
      solution: { dir: 0, str: 11, spin: 0, hop: 60 },
    },
    {
      // Showpiece: hop the rail, stomp the middle, set off the ring.
      id: "w3-12", name: "Big Bang", world: 3,
      rails: [[0, 96, 100, 96]],
      kegs: [[78, 48], [70, 68], [50, 76], [30, 68], [22, 48], [30, 28], [50, 20], [70, 28]],
      stones: [[12, 60, 6], [88, 60, 6]],
      pots: [[45, 43], [55, 43], [50, 52], [88, 78], [12, 78], [88, 18], [12, 18]],
      bottles: [[66, 114], [78, 102], [50, 6], [6, 40], [94, 40]],
      solution: { dir: 24, str: 12, spin: -1, hop: 144 },
    },
  ];
});
