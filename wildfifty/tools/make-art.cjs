// Makes one picture per animal from the free picture set: node tools/make-art.cjs <folder with the webp files>
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const Zoo = require("../animals.js"), FROM = process.argv[2], OUT = path.join(__dirname, "../assets/animals");
const CODE = { elephant: "1f418", lion: "1f981", tiger: "1f405", leopard: "1f406", gorilla: "1f98d", orang: "1f9a7", monkey: "1f412", wolf: "1f43a", fox: "1f98a", bear: "1f43b", polar: "1f43b-200d-2744-fe0f", panda: "1f43c", koala: "1f428", roo: "1f998", badger: "1f9a1", otter: "1f9a6", sloth: "1f9a5", skunk: "1f9a8", rhino: "1f98f", hippo: "1f99b", giraffe: "1f992", zebra: "1f993", camel: "1f42a", bison: "1f9ac", ox: "1f402", buffalo: "1f403", boar: "1f417", pig: "1f416", ram: "1f40f", goat: "1f410", llama: "1f999", deer: "1f98c", moose: "1face", horse: "1f40e", donkey: "1facf", dog: "1f415", cat: "1f408", rooster: "1f413", turkey: "1f983", peacock: "1f99a", parrot: "1f99c", swan: "1f9a2", goose: "1fabf", flamingo: "1f9a9", dodo: "1f9a4", eagle: "1f985", owl: "1f989", duck: "1f986", penguin: "1f427", raven: "1f426-200d-2b1b", bird: "1f426", pigeon: "1f54a-fe0f", bat: "1f987", croc: "1f40a", turtle: "1f422", lizard: "1f98e", snake: "1f40d", frog: "1f438", trex: "1f996", sauropod: "1f995", mammoth: "1f9a3", whale: "1f40b", whale2: "1f433", dolphin: "1f42c", seal: "1f9ad", fish: "1f41f", tropical: "1f420", blowfish: "1f421", shark: "1f988", octopus: "1f419", squid: "1f991", crab: "1f980", lobster: "1f99e", shrimp: "1f990", jelly: "1fabc", butterfly: "1f98b", bee: "1f41d", ant: "1f41c", beetle: "1fab2", ladybird: "1f41e", cricket: "1f997", spider: "1f577-fe0f", scorpion: "1f982", mosquito: "1f99f", fly: "1fab0", beaver: "1f9ab", hedgehog: "1f994", rat: "1f400", raccoon: "1f99d" };
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  fs.mkdirSync(OUT, { recursive: true });
  let bytes = 0;
  for (const a of Zoo.ALL) {
    const src = "data:image/webp;base64," + fs.readFileSync(path.join(FROM, CODE[a.pic] + ".webp")).toString("base64");
    const url = await p.evaluate(async ({ src, tint }) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement("canvas"); c.width = c.height = 208; const g = c.getContext("2d");
      if (tint) g.filter = tint;
      g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, 208, 208);
      return c.toDataURL("image/webp", 0.86);
    }, { src, tint: a.tint });
    const data = Buffer.from(url.split(",")[1], "base64"); bytes += data.length;
    fs.writeFileSync(path.join(OUT, a.id + ".webp"), data);
  }
  await b.close();
  console.log(Zoo.ALL.length, "pictures,", Math.round(bytes / 1024), "KB");
})();
