import { PDFDocument } from "pdf-lib";

export type SplitResult = { parts: Uint8Array[]; pages: number };

async function splitWithPdfLib(data: ArrayBuffer, pagesPerPart: number): Promise<SplitResult> {
  const source = await PDFDocument.load(data, { ignoreEncryption: true });
  const total = source.getPageCount();
  const count = Math.max(1, Math.ceil(total / pagesPerPart));
  const parts: Uint8Array[] = [];
  for (let part = 0; part < count; part++) {
    const from = part * pagesPerPart;
    const to = Math.min(from + pagesPerPart, total);
    const doc = await PDFDocument.create();
    const pages = await doc.copyPages(
      source,
      Array.from({ length: to - from }, (_, i) => from + i),
    );
    for (const p of pages) doc.addPage(p);
    parts.push(await doc.save());
  }
  return { parts, pages: total };
}

// pdf-lib строг к битым xref-таблицам, которыми грешат скачанные учебники;
// mupdf (wasm) переваривает и их, поэтому идёт вторым эшелоном.
async function splitWithMupdf(data: ArrayBuffer, pagesPerPart: number): Promise<SplitResult> {
  const mupdf = await import("mupdf");
  const source = mupdf.PDFDocument.openDocument(
    data,
    "application/pdf",
  ) as InstanceType<typeof mupdf.PDFDocument>;
  const total = source.countPages();
  const count = Math.max(1, Math.ceil(total / pagesPerPart));
  const parts: Uint8Array[] = [];
  for (let part = 0; part < count; part++) {
    const from = part * pagesPerPart;
    const to = Math.min(from + pagesPerPart, total);
    const out = new mupdf.PDFDocument();
    for (let i = from; i < to; i++) {
      out.graftPage(i - from, source, i);
    }
    const buf = out.saveToBuffer("garbage=compact");
    // asUint8Array — вью на wasm-память, после destroy() оно умирает; копируем
    parts.push(new Uint8Array(buf.asUint8Array()));
    out.destroy();
  }
  source.destroy();
  return { parts, pages: total };
}

/** Валиден ли буфер как PDF и сколько в нём страниц — без бросания исключений. */
export async function splitPdf(data: ArrayBuffer, pagesPerPart = 35): Promise<SplitResult> {
  try {
    return await splitWithPdfLib(data, pagesPerPart);
  } catch {
    return splitWithMupdf(data, pagesPerPart);
  }
}

export type ExtractedText = { text: string; pages: number; charsPerPage: number };

/**
 * Текстовый слой PDF (mupdf). У сканов без OCR вернёт charsPerPage≈0 —
 * тогда анализ падает обратно на передачу PDF модели целиком.
 */
export async function extractText(data: ArrayBuffer): Promise<ExtractedText> {
  const mupdf = await import("mupdf");
  const doc = mupdf.PDFDocument.openDocument(
    data,
    "application/pdf",
  ) as InstanceType<typeof mupdf.PDFDocument>;
  const pages = doc.countPages();
  const parts: string[] = [];
  for (let i = 0; i < pages; i++) {
    const page = doc.loadPage(i);
    parts.push(page.toStructuredText().asText());
  }
  doc.destroy();
  const text = parts
    .map((t, i) => `--- страница ${i + 1} ---\n${t.trim()}`)
    .join("\n\n");
  const contentChars = parts.reduce((sum, t) => sum + t.trim().length, 0);
  return {
    text,
    pages,
    charsPerPage: pages > 0 ? Math.round(contentChars / pages) : 0,
  };
}
