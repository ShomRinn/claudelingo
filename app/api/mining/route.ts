import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { downloadObject } from "@/lib/storage";
import { extractText } from "@/lib/pdf";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { validatorResponseSchema } from "@/lib/lesson";
import { buildKnownForms, mineCandidates, oneTTarget } from "@/lib/mining";
import { z } from "zod";

export const maxDuration = 300;

const minedListSchema = z.object({
  cards: z
    .array(
      z.object({
        lt: z.string().min(5),
        ru: z.string().min(3),
        target: z.string().min(2),
      }),
    )
    .min(1)
    .max(10),
});

/** Уже добытые карточки. */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("mined_cards")
    .select("id, book_id, lt, ru, target")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("[api/mining]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ cards: data ?? [] });
}

/**
 * Майнинг 1T-предложений из текстового слоя книги (шаг 49).
 * {bookId?, part?} — по умолчанию первая книга, часть 1.
 * Скан без текстового слоя — честный отказ.
 */
export async function POST(req: NextRequest) {
  let bookId = 0;
  let part = 1;
  try {
    const body = await req.json();
    bookId = Number(body?.bookId) || 0;
    part = Math.max(1, Number(body?.part) || 1);
  } catch {
    // дефолты ниже
  }

  const supabase = getSupabase();
  if (!bookId) {
    const { data: firstBook } = await supabase
      .from("books")
      .select("id")
      .order("id")
      .limit(1)
      .maybeSingle();
    if (!firstBook) {
      return NextResponse.json({ error: "Нет загруженных книг" }, { status: 404 });
    }
    bookId = firstBook.id;
  }

  let pdf: ArrayBuffer;
  try {
    pdf = await downloadObject(`${bookId}/original.pdf`);
  } catch {
    return NextResponse.json(
      { error: `Книга ${bookId} не найдена в Storage` },
      { status: 404 },
    );
  }

  const extracted = await extractText(pdf).catch(() => null);
  if ((extracted?.charsPerPage ?? 0) < 200) {
    return NextResponse.json(
      {
        error:
          "У этой книги нет текстового слоя (скан) — майнинг предложений недоступен. Попробуй другую книгу.",
      },
      { status: 422 },
    );
  }

  // part — окно текста: каждый заход копает следующий кусок книги
  const WINDOW = 12000;
  const text = extracted!.text;
  const windows = Math.max(1, Math.ceil(text.length / WINDOW));
  const windowIndex = (part - 1) % windows;
  const slice = text.slice(windowIndex * WINDOW, windowIndex * WINDOW + WINDOW * 2);

  const { data: words } = await supabase
    .from("words")
    .select("lemma, morphology")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  const known = buildKnownForms(
    (words ?? []) as { lemma: string; morphology: Record<string, string> | null }[],
  );
  const candidates = mineCandidates(slice, known, 40);
  if (candidates.length === 0) {
    return NextResponse.json({ cards: [], mined: 0 });
  }

  // Sonnet отбирает осмысленные предложения из кандидатов и переводит;
  // 1T-фильтр уже отработал кодом — модель ничего не сочиняет.
  const system = [
    "Ты — преподаватель литовского для русскоговорящего новичка.",
    "Тебе дают список предложений из учебника (каждое с target — единственным новым словом ученика).",
    "Выбери до 8 ОСМЫСЛЕННЫХ, полных, самодостаточных предложений (обрывки, заголовки и инструкции упражнений отбрось).",
    'Верни СТРОГО один JSON без markdown: {"cards": [{"lt": "предложение БЕЗ ИЗМЕНЕНИЙ, как в списке", "ru": "перевод на русский", "target": "его target"}]}.',
  ].join("\n");
  const userPrompt = candidates
    .map((c, i) => `${i + 1}. ${c.lt} [target: ${c.target}]`)
    .join("\n");

  let cards: z.infer<typeof minedListSchema>["cards"];
  try {
    let lastError = "";
    let parsed: typeof cards | null = null;
    for (let attempt = 0; attempt < 2 && !parsed; attempt++) {
      const prompt =
        attempt === 0
          ? userPrompt
          : `${userPrompt}\n\nТвой прошлый ответ не прошёл проверку: ${lastError}\nИсправь и верни корректный JSON.`;
      const raw = await complete({
        model: MODELS.generator,
        system,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_TOKENS.dialogue,
      });
      try {
        const out = minedListSchema.parse(extractJson(raw));
        // предложения обязаны быть из кандидатов и оставаться 1T
        const allowed = new Map(candidates.map((c) => [c.lt, c.target]));
        const bad = out.cards.find(
          (c) => !allowed.has(c.lt) || oneTTarget(c.lt, known) !== allowed.get(c.lt),
        );
        if (bad) throw new Error(`предложение не из списка кандидатов: «${bad.lt.slice(0, 60)}»`);
        parsed = out.cards;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    if (!parsed) throw new Error(`Модель не вернула валидные карточки: ${lastError.slice(0, 200)}`);
    cards = parsed;
  } catch (e) {
    console.error("[api/mining]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }

  // Haiku-валидатор переводов; ошибки → карточка отбрасывается целиком
  try {
    const raw = await complete({
      model: MODELS.validator,
      system: [
        "Ты — корректор. Дают пары «литовское предложение — русский перевод».",
        "Проверь только адекватность переводов (не стилистику).",
        'Верни строго один JSON: {"ok": true} или {"ok": false, "errors": ["номер и что не так", ...]}.',
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: JSON.stringify(cards.map((c, i) => ({ n: i + 1, lt: c.lt, ru: c.ru }))),
        },
      ],
      maxTokens: MAX_TOKENS.validate,
    });
    const verdict = validatorResponseSchema.parse(extractJson(raw));
    if (!verdict.ok) {
      const badNumbers = new Set(
        verdict.errors.flatMap((e) => [...e.matchAll(/\d+/g)].map((m) => Number(m[0]))),
      );
      cards = cards.filter((_, i) => !badNumbers.has(i + 1));
      console.log(`[mining] валидатор отбросил ${badNumbers.size} карточек`);
    }
  } catch {
    // валидатор недоступен — карточки уже прошли кодовый 1T-фильтр, оставляем
  }

  if (cards.length > 0) {
    const { error: insertError } = await supabase
      .from("mined_cards")
      .upsert(
        cards.map((c) => ({ book_id: bookId, lt: c.lt, ru: c.ru, target: c.target })),
        { onConflict: "lt", ignoreDuplicates: true },
      );
    if (insertError) {
      console.error("[api/mining]", insertError.message);
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  const { data: all } = await supabase
    .from("mined_cards")
    .select("id, book_id, lt, ru, target")
    .order("created_at", { ascending: false });
  return NextResponse.json({ cards: all ?? [], mined: cards.length });
}
