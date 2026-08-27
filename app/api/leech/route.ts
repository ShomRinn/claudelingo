import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";

export const maxDuration = 60;

/**
 * Особый показ пиявки (шаг 52): мнемоника от LLM (кэш в explanations,
 * form='mnemonic') или откладывание слова на N дней.
 */
export async function POST(req: NextRequest) {
  let wordId = 0;
  let action = "";
  let days = 7;
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || 0;
    if (typeof body?.action === "string") action = body.action;
    days = Math.min(Math.max(Number(body?.days) || 7, 1), 30);
  } catch {
    // 400 ниже
  }
  if (!wordId || !["mnemonic", "postpone"].includes(action)) {
    return NextResponse.json(
      { error: "Нужны wordId и action ('mnemonic'|'postpone')" },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select("id, lemma, ru")
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }

  if (action === "postpone") {
    const dueAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase.from("words").update({ due_at: dueAt }).eq("id", wordId);
    if (error) {
      console.error("[api/leech]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ postponedUntil: dueAt });
  }

  const { data: cached } = await supabase
    .from("explanations")
    .select("explanation")
    .eq("lemma", word.lemma)
    .eq("form", "mnemonic")
    .maybeSingle();
  if (cached) {
    return NextResponse.json({ mnemonic: cached.explanation, cached: true });
  }

  let mnemonic: string;
  try {
    const raw = await complete({
      model: MODELS.validator,
      system: [
        "Ты — мнемотехник для русскоговорящего, учащего литовский.",
        "Слово никак не запоминается. Придумай ЯРКУЮ мнемонику: созвучие с русским словом или образ, связывающий звучание и смысл.",
        "2–3 предложения, по-русски, без приветствий. Обычный текст без markdown.",
      ].join("\n"),
      messages: [{ role: "user", content: `Слово: ${word.lemma}\nПеревод: ${word.ru}` }],
      maxTokens: MAX_TOKENS.validate,
    });
    mnemonic = raw.trim();
    if (!mnemonic) throw new Error("пустой ответ");
  } catch (e) {
    console.error("[api/leech]", `Мнемоника недоступна: ${e instanceof Error ? e.message : e}`);
    return NextResponse.json(
      { error: `Мнемоника недоступна: ${e instanceof Error ? e.message : e}` },
      { status: 502 },
    );
  }

  await supabase
    .from("explanations")
    .upsert(
      { lemma: word.lemma, form: "mnemonic", explanation: mnemonic },
      { onConflict: "lemma,form", ignoreDuplicates: true },
    );
  return NextResponse.json({ mnemonic, cached: false });
}
