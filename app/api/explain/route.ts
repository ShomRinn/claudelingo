import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";

export const maxDuration = 60;

/**
 * «Почему так?»: краткое объяснение конкретной формы (Haiku),
 * кэш по (lemma, form) в БД.
 */
export async function POST(req: NextRequest) {
  let lemma = "";
  let form = "";
  let hint = "";
  try {
    const body = await req.json();
    if (typeof body?.lemma === "string") lemma = body.lemma.trim();
    if (typeof body?.form === "string") form = body.form.trim();
    if (typeof body?.hint === "string") hint = body.hint.trim().slice(0, 200);
  } catch {
    // 400 ниже
  }
  if (!lemma || !form || lemma.length > 100 || form.length > 100) {
    return NextResponse.json({ error: "Нужны lemma и form" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: cached } = await supabase
    .from("explanations")
    .select("explanation")
    .eq("lemma", lemma)
    .eq("form", form)
    .maybeSingle();
  if (cached) {
    return NextResponse.json({ explanation: cached.explanation, cached: true });
  }

  let explanation: string;
  try {
    const raw = await complete({
      model: MODELS.validator,
      system: [
        "Ты — преподаватель литовского языка для взрослого русскоговорящего новичка.",
        "Тебе дают слово (лемму) и его конкретную словоформу.",
        "Объясни КРАТКО, 2–4 предложения, по-русски: какая это грамматическая форма (падеж/число или время/лицо — назови литовский термин), какое окончание и почему оно именно такое (тип склонения/спряжения), и когда эта форма употребляется.",
        "Без приветствий и воды — сразу суть. Обычный текст без markdown.",
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: `Слово: ${lemma}\nФорма: ${form}${hint ? `\nКонтекст упражнения: ${hint}` : ""}`,
        },
      ],
      maxTokens: MAX_TOKENS.validate,
    });
    explanation = raw.trim();
    if (!explanation) throw new Error("пустой ответ");
  } catch (e) {
    console.error("[api/explain]", `Объяснение недоступно: ${e instanceof Error ? e.message : e}`);
    return NextResponse.json(
      { error: `Объяснение недоступно: ${e instanceof Error ? e.message : e}` },
      { status: 502 },
    );
  }

  // гонка двух вкладок безвредна: unique(lemma, form) — просто игнорируем дубль
  await supabase
    .from("explanations")
    .upsert({ lemma, form, explanation }, { onConflict: "lemma,form", ignoreDuplicates: true });

  return NextResponse.json({ explanation, cached: false });
}
