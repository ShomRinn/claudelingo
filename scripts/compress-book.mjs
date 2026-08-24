// временный скрипт: пережимает сканированный PDF в компактный (рендер страниц в JPEG)
// использование: node compress-book.mjs <in.pdf> <out.pdf> [dpi] [quality] [maxPages]
import { readFileSync, writeFileSync } from "node:fs";
import * as mupdf from "mupdf";
import { PDFDocument } from "pdf-lib";

const [inPath, outPath, dpiArg, qArg, maxArg] = process.argv.slice(2);
const dpi = Number(dpiArg) || 120;
const quality = Number(qArg) || 45;
const scale = dpi / 72;

const src = mupdf.PDFDocument.openDocument(readFileSync(inPath), "application/pdf");
const total = src.countPages();
const pages = maxArg ? Math.min(Number(maxArg), total) : total;

const out = await PDFDocument.create();
let bytesSum = 0;
for (let i = 0; i < pages; i++) {
  const page = src.loadPage(i);
  const pixmap = page.toPixmap(
    mupdf.Matrix.scale(scale, scale),
    mupdf.ColorSpace.DeviceGray,
    false,
  );
  const jpeg = new Uint8Array(pixmap.asJPEG(quality, false));
  pixmap.destroy();
  bytesSum += jpeg.length;

  const img = await out.embedJpg(jpeg);
  const [x0, y0, x1, y1] = page.getBounds();
  const p = out.addPage([x1 - x0, y1 - y0]);
  p.drawImage(img, { x: 0, y: 0, width: x1 - x0, height: y1 - y0 });
  if ((i + 1) % 50 === 0) console.log(`page ${i + 1}/${pages}, avg jpeg ${(bytesSum / (i + 1) / 1024).toFixed(0)}KB`);
}
const bytes = await out.save();
writeFileSync(outPath, bytes);
console.log(`done: ${pages} pages, ${(bytes.length / 1024 / 1024).toFixed(1)} MB (avg jpeg ${(bytesSum / pages / 1024).toFixed(0)}KB)`);
