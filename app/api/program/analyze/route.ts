import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { deleteObjects, downloadObject, listObjects } from "@/lib/storage";
import { extractText } from "@/lib/pdf";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import {
  analyzeOutSchema,
  buildAnalyzeSystemPrompt,
  buildAnalyzeUserPrompt,
  extractJson,
  mergeChapters,
  type DbChapter,
  type MergedChapter,
} from "@/lib/analyze";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let bookId = 0;
  let part = 0;
  try {
    const body = await req.json();
    bookId = Number(body?.bookId) || 0;
    part = Number(body?.part) || 0;
  } catch {
    // 400 ниже
  }
  if (!bookId || !part) {
    return NextResponse.json({ error: "Нужны bookId и part" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: book } = await supabase
    .from("books")
    .select("id, program_id, title, lang")
    .eq("id", bookId)
    .maybeSingle();
  if (!book) {
    return NextResponse.json({ error: `Книга ${bookId} не найдена` }, { status: 404 });
  }

  const partFiles = (await listObjects(`${bookId}`)).filter((p) =>
    /part-\d+\.pdf$/.test(p),
  );
  const parts = partFiles.length;
  if (part > parts) {
    return NextResponse.json(
      { error: `Часть ${part} не существует (всего ${parts})` },
      { status: 404 },
    );
  }

  let pdf: ArrayBuffer;
  try {
    pdf = await downloadObject(`${bookId}/part-${part}.pdf`);
  } catch {
    return NextResponse.json({ error: `Часть ${part} не найдена в Storage` }, { status: 404 });
  }

  const { data: existingRaw } = await supabase
    .from("chapters")
    .select("id, title, grammar, vocab_theme, source_refs, status, position")
    .eq("program_id", book.program_id)
    .order("position");
  const existing = (existingRaw ?? []) as DbChapter[];

  const system = buildAnalyzeSystemPrompt();
  const userPrompt = buildAnalyzeUserPrompt({
    existing,
    bookTitle: book.title,
    bookLang: book.lang as "ru" | "lt",
    part,
    parts,
  });

  // Если у части есть текстовый слой — шлём текст (один ход, быстро);
  // скан без OCR уходит модели как PDF-вложение (медленный путь).
  const extracted = await extractText(pdf).catch(() => null);
  const textMode = (extracted?.charsPerPage ?? 0) >= 200;

  let merged: MergedChapter[] | null = null;
  let lastError = "";
  for (let attempt = 0; attempt < 2 && !merged; attempt++) {
    const base = textMode
      ? `${userPrompt}\n\nТекст части учебника:\n<textbook_part>\n${extracted!.text}\n</textbook_part>`
      : userPrompt;
    const prompt =
      attempt === 0
        ? base
        : `${base}\n\nТвой прошлый ответ не прошёл проверку: ${lastError}\nИсправь и верни корректный JSON.`;
    let raw: string;
    try {
      raw = await complete({
        model: MODELS.generator,
        system,
        messages: [{ role: "user", content: prompt }],
        documents: textMode
          ? undefined
          : [{ data: new Uint8Array(pdf), name: `part-${part}.pdf` }],
        maxTokens: MAX_TOKENS.analyze,
      });
    } catch (e) {
      return NextResponse.json(
        { error: `Модель недоступна: ${e instanceof Error ? e.message : e}` },
        { status: 502 },
      );
    }
    try {
      const parsed = analyzeOutSchema.parse(extractJson(raw));
      merged = mergeChapters(existing, parsed.chapters, bookId);
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  if (!merged) {
    return NextResponse.json(
      { error: `Модель не вернула валидную программу: ${lastError}` },
      { status: 422 },
    );
  }

  // Транзакций через PostgREST нет; приложение однопользовательское, поэтому
  // просто аккуратный порядок: сдвиг позиций → обновления → вставки.
  for (const ch of existing) {
    const { error } = await supabase
      .from("chapters")
      .update({ position: ch.position + 1000 })
      .eq("id", ch.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  for (const ch of merged) {
    if (ch.id === null) continue;
    const { error } = await supabase
      .from("chapters")
      .update({
        grammar: ch.grammar,
        vocab_theme: ch.vocab_theme,
        source_refs: ch.source_refs,
        position: ch.position,
      })
      .eq("id", ch.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  for (const ch of merged) {
    if (ch.id !== null) continue;
    const { error } = await supabase.from("chapters").insert({
      program_id: book.program_id,
      position: ch.position,
      title: ch.title,
      grammar: ch.grammar,
      vocab_theme: ch.vocab_theme,
      source_refs: ch.source_refs,
      status: "new",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (part === parts) {
    await deleteObjects(partFiles.map((p) => `${p}`)).catch(() => {
      // мусор в Storage не должен ронять успешный анализ
    });
  }

  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, position, title, grammar, vocab_theme, source_refs, status")
    .eq("program_id", book.program_id)
    .order("position");

  return NextResponse.json({ chapters: chapters ?? [], part, parts });
}
