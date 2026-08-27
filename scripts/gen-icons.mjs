// Генерация PWA-иконок из app/icon.svg (шаг 58)
import sharp from "sharp";
import { readFileSync } from "node:fs";

const svg = readFileSync("app/icon.svg");
await sharp(svg).resize(192, 192).png().toFile("public/icon-192.png");
await sharp(svg).resize(512, 512).png().toFile("public/icon-512.png");
const inner = await sharp(svg).resize(410, 410).png().toBuffer();
await sharp({
  create: { width: 512, height: 512, channels: 4, background: "#dfa31f" },
})
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile("public/icon-maskable-512.png");
await sharp(svg).resize(180, 180).png().toFile("app/apple-icon.png");
console.log("icons done");
