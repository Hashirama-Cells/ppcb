// Puts the game from ../spinwreck into www/, with the app's ads. Everything it needs is inside, so it plays without internet.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build, transform } from "esbuild";

const from = process.env.GAME || "../spinwreck";
rmSync("www", { recursive: true, force: true });
mkdirSync("www", { recursive: true });
// smaller, without notes; names stay, because the files share them
for (const f of readdirSync(from)) {
  if (!/\.(js|css)$/.test(f) || f === "ads.js") continue;
  const loader = f.endsWith(".css") ? "css" : "js";
  const out = await transform(readFileSync(`${from}/${f}`, "utf8"), { loader, minifyWhitespace: true, legalComments: "none", target: "chrome100" });
  writeFileSync(`www/${f}`, out.code);
}
cpSync(`${from}/assets`, "www/assets", { recursive: true }); // textures, sounds, font, and who made them
await build({ entryPoints: ["src/ads-app.js"], bundle: true, minify: true, format: "iife", target: "chrome100", outfile: "www/ads.js" });

const css = `.no-ad{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 28px);z-index:99;display:grid;place-items:center;pointer-events:none}.no-ad.cover{inset:0;pointer-events:auto;background:#0d0806cc}.no-ad span{padding:12px 18px;border-radius:14px;background:#f3e6c8;color:#2a1a0c;font:600 17px Fraunces,Georgia,serif}\n`;
writeFileSync("www/app.css", css);

let page = readFileSync(`${from}/index.html`, "utf8").replace(/<meta name="claude:search"[^>]*>\s*/, "").replace(/<!--[\s\S]*?-->/g, "").replace("</head>", '<link rel="stylesheet" href="app.css">\n</head>');
const outside = page.match(/(?:src|href)="https?:[^"]+/g);
if (outside) throw new Error("The app must not load anything from outside: " + outside.join(", "));
writeFileSync("www/index.html", page);
console.log("www ready from", from, readdirSync("www").join(" "));
