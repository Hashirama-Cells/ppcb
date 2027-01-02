// The animals. Numbers are how well each one fights on land, in water and in the sky: 0 means not at all.
// They are game scores, not measurements. Each animal lives in one place, so no board shows one twice.
const Zoo = (() => {
  "use strict";
  // what each trait does is worked out in rules.js; the words are what the player reads
  const TRAITS = {
    pack: { name: "Pack", text: "Exactly three Pack animals get +2 each" },
    loner: { name: "Loner", text: "+2 if it is your only Loner" },
    venom: { name: "Venom", text: "+6 against teams with a Giant" },
    giant: { name: "Giant", text: "Very strong, but rivals with Venom get +6" },
    night: { name: "Night", text: "+6 at night" },
    snow: { name: "Snow", text: "+6 in the snow" },
    mimic: { name: "Copycat", text: "Copies your best animal, minus 1" },
  };
  // id, name, picture, land, water, sky, trait, tint (a CSS filter for cousins that share a picture)
  const PLACES = [
    { id: "savanna", name: "Savanna", animals: [
      ["elephant", "Elephant", "elephant", 9, 3, 0, "giant"], ["lion", "Lion", "lion", 6, 1, 0, "pack"], ["capebuffalo", "Cape buffalo", "buffalo", 6, 2, 0, "pack"],
      ["rhino", "White rhino", "rhino", 9, 1, 0, "giant"], ["giraffe", "Giraffe", "giraffe", 7, 0, 0, ""], ["honeybadger", "Honey badger", "badger", 5, 1, 0, "loner"], ["zebra", "Zebra", "zebra", 4, 1, 0, "pack"]] },
    { id: "jungle", name: "Jungle", animals: [
      ["tiger", "Tiger", "tiger", 7, 5, 0, "loner"], ["gorilla", "Gorilla", "gorilla", 8, 0, 0, ""], ["orangutan", "Orangutan", "orang", 4, 0, 0, "mimic"],
      ["macaw", "Macaw", "parrot", 1, 0, 3, "mimic"], ["dartfrog", "Poison frog", "frog", 2, 2, 0, "venom", "hue-rotate(75deg) saturate(1.5)"], ["cobra", "King cobra", "snake", 4, 3, 0, "venom"], ["jaguar", "Jaguar", "leopard", 7, 5, 0, "night"]] },
    { id: "river", name: "River", animals: [
      ["hippo", "Hippo", "hippo", 8, 7, 0, "giant"], ["croc", "Nile crocodile", "croc", 4, 7, 0, "loner"], ["otter", "Giant otter", "otter", 2, 5, 0, "pack"],
      ["beaver", "Beaver", "beaver", 2, 5, 0, "night"], ["swan", "Swan", "swan", 3, 4, 5, ""], ["flamingo", "Flamingo", "flamingo", 1, 2, 4, "pack"]] },
    { id: "ocean", name: "Open ocean", animals: [
      ["greatwhite", "Great white", "shark", 0, 8, 0, "loner"], ["bluewhale", "Blue whale", "whale", 0, 10, 0, "giant"], ["spermwhale", "Sperm whale", "whale2", 0, 9, 0, "giant", "grayscale(.75) brightness(.8)"],
      ["dolphin", "Dolphin", "dolphin", 0, 6, 0, "pack"], ["giantsquid", "Giant squid", "squid", 0, 7, 0, "night"], ["tuna", "Bluefin tuna", "fish", 0, 5, 0, "pack"]] },
    { id: "reef", name: "Coral reef", animals: [
      ["boxjelly", "Box jellyfish", "jelly", 0, 5, 0, "venom"], ["octopus", "Octopus", "octopus", 1, 4, 0, "mimic"], ["puffer", "Pufferfish", "blowfish", 0, 4, 0, "venom"],
      ["angelfish", "Angelfish", "tropical", 0, 4, 0, "pack"], ["lobster", "Spiny lobster", "lobster", 1, 5, 0, "night"], ["mantisshrimp", "Mantis shrimp", "shrimp", 0, 5, 0, "loner"]] },
    { id: "poles", name: "The Poles", animals: [
      ["polarbear", "Polar bear", "polar", 8, 5, 0, "snow"], ["penguin", "Emperor penguin", "penguin", 2, 5, 0, "pack"], ["leopardseal", "Leopard seal", "seal", 2, 7, 0, "snow"],
      ["muskox", "Musk ox", "ox", 7, 1, 0, "snow", "brightness(.8) saturate(.8)"], ["snowyowl", "Snowy owl", "owl", 2, 0, 6, "snow", "grayscale(.9) brightness(1.55)"], ["arcticfox", "Arctic fox", "fox", 4, 1, 0, "snow", "grayscale(.95) brightness(1.5)"]] },
    { id: "mountains", name: "Mountains", animals: [
      ["goldeneagle", "Golden eagle", "eagle", 3, 0, 8, "loner"], ["snowleopard", "Snow leopard", "leopard", 7, 1, 0, "snow", "grayscale(.85) brightness(1.15)"], ["mountaingoat", "Mountain goat", "goat", 5, 0, 0, "snow"],
      ["bighorn", "Bighorn ram", "ram", 6, 0, 0, ""], ["raven", "Raven", "raven", 2, 0, 4, "mimic"], ["panda", "Giant panda", "panda", 6, 2, 0, "loner"], ["llama", "Llama", "llama", 4, 0, 0, "pack"]] },
    { id: "forest", name: "Forest", animals: [
      ["wolf", "Grey wolf", "wolf", 5, 2, 0, "pack"], ["grizzly", "Grizzly bear", "bear", 8, 4, 0, "loner"], ["moose", "Moose", "moose", 7, 4, 0, "snow"],
      ["boar", "Wild boar", "boar", 6, 3, 0, ""], ["hornedowl", "Horned owl", "owl", 2, 0, 7, "night"], ["skunk", "Skunk", "skunk", 4, 0, 0, "night"], ["redfox", "Red fox", "fox", 4, 1, 0, "mimic"]] },
    { id: "outback", name: "Outback", animals: [
      ["kangaroo", "Red kangaroo", "roo", 6, 2, 0, "pack"], ["koala", "Koala", "koala", 4, 1, 0, "night"], ["perentie", "Perentie lizard", "lizard", 5, 1, 0, "venom", "hue-rotate(-95deg) saturate(.8)"],
      ["redback", "Redback spider", "spider", 3, 0, 0, "venom"], ["flyingfox", "Flying fox", "bat", 1, 0, 5, "night"], ["dingo", "Dingo", "dog", 5, 1, 0, "pack"]] },
    { id: "desert", name: "Desert", animals: [
      ["camel", "Camel", "camel", 7, 0, 0, ""], ["scorpion", "Scorpion", "scorpion", 4, 0, 0, "venom"], ["fennec", "Fennec fox", "fox", 4, 0, 0, "night", "sepia(.55) brightness(1.2)"],
      ["locust", "Desert locust", "cricket", 1, 0, 4, "pack", "hue-rotate(-65deg)"], ["tortoise", "Tortoise", "turtle", 5, 0, 0, "loner", "hue-rotate(-75deg) saturate(.7)"], ["rattlesnake", "Rattlesnake", "snake", 5, 1, 0, "venom", "hue-rotate(-120deg) saturate(.7)"]] },
    { id: "farm", name: "Farm", animals: [
      ["bull", "Bull", "ox", 8, 1, 0, "loner"], ["goose", "Goose", "goose", 3, 3, 4, "pack"], ["donkey", "Donkey", "donkey", 5, 0, 0, "mimic"], ["horse", "Horse", "horse", 5, 2, 0, "pack"],
      ["turkey", "Turkey", "turkey", 4, 0, 2, ""], ["pig", "Pig", "pig", 5, 2, 0, ""], ["rooster", "Rooster", "rooster", 3, 0, 2, "loner"]] },
    { id: "city", name: "City", animals: [
      ["rat", "Brown rat", "rat", 2, 3, 0, "pack"], ["alleycat", "Alley cat", "cat", 5, 0, 0, "night"], ["raccoon", "Raccoon", "raccoon", 4, 2, 0, "night"],
      ["dove", "Dove", "pigeon", 1, 0, 4, "pack"], ["mosquito", "Mosquito", "mosquito", 1, 0, 4, "venom"], ["housefly", "House fly", "fly", 0, 0, 3, "mimic"]] },
    { id: "undergrowth", name: "Undergrowth", animals: [
      ["honeybee", "Honeybee", "bee", 1, 0, 4, "pack"], ["armyant", "Army ant", "ant", 4, 0, 0, "pack"], ["herculesbeetle", "Hercules beetle", "beetle", 4, 0, 3, "loner"],
      ["butterfly", "Viceroy butterfly", "butterfly", 0, 0, 3, "mimic"], ["ladybird", "Ladybird", "ladybird", 1, 0, 3, ""], ["hedgehog", "Hedgehog", "hedgehog", 4, 1, 0, "night"]] },
    { id: "iceage", name: "Ice Age", animals: [
      ["mammoth", "Woolly mammoth", "mammoth", 10, 2, 0, "giant"], ["direwolf", "Dire wolf", "wolf", 6, 2, 0, "pack", "brightness(.66)"], ["cavelion", "Cave lion", "lion", 7, 1, 0, "pack", "saturate(.45) brightness(1.1)"],
      ["cavebear", "Cave bear", "bear", 9, 2, 0, "loner", "brightness(.72)"], ["woollyrhino", "Woolly rhino", "rhino", 8, 1, 0, "snow", "sepia(.75) brightness(.9)"], ["steppebison", "Steppe bison", "bison", 7, 1, 0, "pack"], ["giantdeer", "Giant deer", "deer", 7, 1, 0, "snow"]] },
    { id: "dinosaurs", name: "Dinosaur age", animals: [
      ["trex", "T. rex", "trex", 10, 1, 0, "giant"], ["argentinosaurus", "Argentinosaurus", "sauropod", 10, 2, 0, "giant", "hue-rotate(35deg) brightness(.95)"], ["deinosuchus", "Deinosuchus", "croc", 6, 9, 0, "giant", "hue-rotate(-60deg) saturate(.6)"],
      ["archelon", "Archelon", "turtle", 1, 7, 0, "loner", "hue-rotate(60deg) brightness(.85)"], ["velociraptor", "Velociraptor", "trex", 5, 1, 0, "pack", "hue-rotate(-110deg) saturate(.9)"]] },
    { id: "lostgiants", name: "Lost giants", animals: [
      ["megalodon", "Megalodon", "shark", 0, 10, 0, "giant", "brightness(.62) contrast(1.15)"], ["titanoboa", "Titanoboa", "snake", 6, 7, 0, "giant", "hue-rotate(-85deg) saturate(.6) brightness(.8)"], ["haasteagle", "Haast's eagle", "eagle", 4, 0, 9, "loner", "brightness(.7)"],
      ["dodo", "Dodo", "dodo", 3, 1, 0, ""], ["giantbeaver", "Giant beaver", "beaver", 4, 6, 0, "night", "brightness(.72)"], ["groundsloth", "Giant sloth", "sloth", 8, 1, 0, "giant"]] },
    { id: "islands", name: "Islands", animals: [
      ["komodo", "Komodo dragon", "lizard", 6, 3, 0, "venom", "hue-rotate(-60deg) saturate(.35) brightness(.75)"], ["coconutcrab", "Coconut crab", "crab", 5, 1, 0, "night"], ["seaturtle", "Sea turtle", "turtle", 1, 6, 0, "loner"],
      ["macaque", "Macaque", "monkey", 4, 2, 0, "mimic"], ["peacock", "Peacock", "peacock", 4, 0, 2, ""], ["ibis", "Scarlet ibis", "bird", 1, 2, 5, "pack"]] },
    { id: "swamp", name: "Swamp", animals: [
      ["alligator", "Alligator", "croc", 4, 7, 0, "night", "brightness(.72)"], ["snapper", "Snapping turtle", "turtle", 3, 5, 0, "loner", "saturate(.5) brightness(.75)"], ["bullfrog", "Bullfrog", "frog", 2, 4, 0, ""],
      ["waterbuffalo", "Water buffalo", "buffalo", 6, 4, 0, "pack", "sepia(.4)"], ["anaconda", "Anaconda", "snake", 5, 7, 0, "", "saturate(.7) brightness(.78)"], ["mallard", "Duck", "duck", 1, 4, 4, "pack"]] },
  ];
  const ALL = [], BY_ID = {};
  for (const p of PLACES) {
    p.animals = p.animals.map(([id, name, pic, land, water, sky, trait, tint]) => {
      const a = { i: ALL.length, id, name, pic, n: [land, water, sky], trait, tint: tint || "", place: p.id };
      ALL.push(a); BY_ID[id] = a;
      return a;
    });
  }
  return { TRAITS, PLACES, ALL, BY_ID };
})();
if (typeof module !== "undefined") module.exports = Zoo;
