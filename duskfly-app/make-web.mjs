// Puts the game from ../game into www/, with the app's ads and with its fonts inside, so that it plays without internet.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build, transform } from "esbuild";

const from = process.env.GAME || "../game", FONTS = { "Patrick Hand": ["patrick-hand", 400] };
rmSync("www", { recursive: true, force: true }); mkdirSync("www/fonts", { recursive: true });
for (const f of readdirSync(from)) if (/\.js$/.test(f) && f !== "ads.js") writeFileSync(`www/${f}`, (await transform(readFileSync(`${from}/${f}`, "utf8"), { minifyWhitespace: true, legalComments: "none", target: "chrome100" })).code); // smaller, without notes; names stay, the files share them
cpSync(`${from}/assets`, "www/assets", { recursive: true }); // the recorded sounds, and who made them
await build({ entryPoints: ["src/ads-app.js"], bundle: true, minify: true, format: "iife", target: "chrome100", outfile: "www/ads.js" });

let css = "";
for (const [family, [dir, ...weights]] of Object.entries(FONTS)) for (const w of weights) {
  const file = `${dir}-latin-${w}-normal.woff2`; cpSync(`node_modules/@fontsource/${dir}/files/${file}`, `www/fonts/${file}`);
  css += `@font-face{font-family:"${family}";font-weight:${w};font-display:block;src:url(fonts/${file}) format("woff2")}\n`;
}
for (const [dir] of Object.values(FONTS)) cpSync(`node_modules/@fontsource/${dir}/LICENSE`, `www/fonts/${dir}-LICENSE.txt`); // the font licence travels with the font
css += `.no-ad{position:fixed;left:0;right:0;bottom:calc(env(safe-area-inset-bottom) + 28px);z-index:99;display:grid;place-items:center;pointer-events:none}.no-ad.cover{inset:0;pointer-events:auto;background:#04161dcc}.no-ad span{padding:12px 18px;border-radius:14px;background:#f3e6c8;color:#12303a;font:400 17px "Patrick Hand",sans-serif}\n`;
writeFileSync("www/app.css", css);

let page = readFileSync(`${from}/index.html`, "utf8").replace(/<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, "");
page = page.replace(/<meta name="claude:search"[^>]*>\s*/, "").replace(/<!--[\s\S]*?-->/g, "").replace("</head>", '<link rel="stylesheet" href="app.css">\n</head>');
const outside = page.match(/(?:src|href)="https?:[^"]+/g);
if (outside) throw new Error("The app must not load anything from outside: " + outside.join(", "));
const families = [...new Set([...page.matchAll(/font(?:-family)?:[^;}"]*"([A-Z][\w ]+)"/g)].map((m) => m[1]))];
const missing = families.filter((f) => !FONTS[f] && !/^(Arial|Segoe|Trebuchet|Comic)/.test(f));
if (missing.length) console.warn("Fonts used by the game but not packed:", missing.join(", "));
writeFileSync("www/index.html", page);
console.log("www ready from", from, readdirSync("www").join(" "));
