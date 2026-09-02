import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { buildImportSystemPrompt, dedupeCards, importedCardsSchema } from "@/lib/cards";

export const maxDuration = 300;

/** PDF крупнее не влезает в лимит тела запроса Vercel (~4.5 МБ). */
const MAX_PDF_BYTES = 4 * 1024 * 1024;

/**
 * Импорт карточек: произвольный текст или PDF → модель → пары lt/ru
 * на предпросмотр. В БД здесь НИЧЕГО не пишется — сохраняет /api/cards/approve.
 */
export async function POST(req: NextRequest) {
  let text = "";
  let pdf: { data: Uint8Array; name?: string } | null = null;

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Нет файла в запросе" }, { status: 400 });
    }
    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: "PDF больше 4 МБ — сожми файл или вставь текст вручную" },
        { status: 400 },
      );
    }
    pdf = { data: new Uint8Array(await file.arrayBuffer()), name: file.name || "cards.pdf" };
  } else {
    const body = await req.json().catch(() => null);
    if (typeof body?.text === "string") text = body.text.trim();
    if (!text) {
      return NextResponse.json({ error: "Вставь текст со словами" }, { status: 400 });
    }
  }

  let parsed;
  try {
    const raw = await complete({
      model: MODELS.generator,
      system: buildImportSystemPrompt(),
      messages: [
        {
          role: "user",
          content: pdf
            ? "Материал — во вложенном PDF. Извлеки карточки."
            : `Материал:\n${text.slice(0, 20000)}\n\nИзвлеки карточки.`,
        },
      ],
      documents: pdf ? [pdf] : undefined,
      maxTokens: MAX_TOKENS.cardsImport,
    });
    parsed = importedCardsSchema.parse(extractJson(raw));
  } catch (e) {
    const message = e instanceof Error ? e.message : "Модель недоступна";
    console.error("[api/cards/import]", message);
    return NextResponse.json(
      { error: `Не удалось разобрать материал: ${message.slice(0, 200)}` },
      { status: 502 },
    );
  }

  const cards = dedupeCards(parsed.cards);
  if (cards.length === 0) {
    return NextResponse.json(
      { error: "В материале не нашлось литовских карточек" },
      { status: 422 },
    );
  }

  // пометить, какие лемы уже есть в словаре — их approve пропустит
  const supabase = getSupabase();
  const { data: existingRows } = await supabase
    .from("words")
    .select("lemma")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0)
    .in("lemma", cards.map((c) => c.lt));
  const existing = (existingRows ?? []).map((r) => r.lemma);

  return NextResponse.json({ topic: parsed.topic, cards, existing });
}
