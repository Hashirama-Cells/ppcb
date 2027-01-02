// Small levels that exercise every piece of the table, for the tests and for trying the solver.
// They are not the game's levels; those live in ../levels.js.
module.exports = [
  { id: "t1", name: "Two jars", world: 1, pots: [[50, 70]], bottles: [[50, 45]] },
  { id: "t2", name: "Round the block", world: 1, blocks: [[34, 88, 32, 8]], bottles: [[14, 70], [50, 30]], pots: [[86, 70]] },
  { id: "t3", name: "Corner shelf", world: 1, blocks: [{ p: [0, 0, 22, 0, 0, 22] }, [40, 60, 20, 6]], bumpers: [[82, 70]], pots: [[50, 25], [84, 30]], bottles: [[14, 45]] },
  { id: "t4", name: "Behind the wall", world: 2, blocks: [[22, 78, 56, 6]], holes: [[8, 76, 7], [92, 76, 7]], bottles: [[40, 66], [60, 66]] },
  { id: "t5", name: "Round the pit", world: 2, blocks: [[0, 80, 32, 6], [68, 80, 32, 6]], holes: [[50, 66, 9]], bottles: [[30, 60], [70, 60]] },
  { id: "t6", name: "Over the rail", world: 3, rails: [[0, 92, 100, 92]], pots: [[50, 55]], bottles: [[50, 28]] },
  { id: "t7", name: "Powder and stone", world: 3, rails: [[0, 100, 100, 100]], kegs: [[30, 60], [46, 52]], stones: [[74, 70]], holes: [[92, 45]], pots: [[20, 50], [56, 44], [74, 30]] },
  { id: "t8", name: "Shut gate", world: 3, rails: [[0, 104, 100, 104]], blocks: [[0, 50, 30, 6], [70, 50, 30, 6]], gates: [[30, 53, 70, 53, "a"]], plates: [[50, 64, "a", 7]], pots: [[50, 28]], bottles: [[50, 12]] },
];
