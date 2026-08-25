import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import {
  buildLessonSystemPrompt,
  buildLessonUserPrompt,
  lessonContentSchema,
  type LessonContent,
} from "@/lib/lesson";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let chapterId = 0;
  try {
    const body = await req.json();
    chapterId = Number(body?.chapterId) || 0;
  } catch {
    // 400 ниже
  }
  if (!chapterId) {
    return NextResponse.json({ error: "Нужен chapterId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: chapter } = await supabase
    .from("chapters")
    .select("id, title, grammar, vocab_theme")
    .eq("id", chapterId)
    .maybeSingle();
  if (!chapter) {
    return NextResponse.json({ error: `Глава ${chapterId} не найдена` }, { status: 404 });
  }

  const { data: cached } = await supabase
    .from("lessons")
    .select("content")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (cached) {
    return NextResponse.json({ lesson: cached.content, cached: true });
  }

  const system = buildLessonSystemPrompt();
  const userPrompt = buildLessonUserPrompt(chapter);

  let lesson: LessonContent | null = null;
  let lastError = "";
  for (let attempt = 0; attempt < 2 && !lesson; attempt++) {
    const prompt =
      attempt === 0
        ? userPrompt
        : `${userPrompt}\n\nТвой прошлый ответ не прошёл проверку: ${lastError}\nИсправь и верни корректный JSON.`;
    let raw: string;
    try {
      raw = await complete({
        model: MODELS.generator,
        system,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_TOKENS.lesson,
      });
    } catch (e) {
      return NextResponse.json(
        { error: `Модель недоступна: ${e instanceof Error ? e.message : e}` },
        { status: 502 },
      );
    }
    try {
      lesson = lessonContentSchema.parse(extractJson(raw));
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  if (!lesson) {
    return NextResponse.json(
      { error: `Модель не вернула валидный урок: ${lastError}` },
      { status: 422 },
    );
  }

  const { error: insertError } = await supabase
    .from("lessons")
    .insert({ chapter_id: chapterId, content: lesson });
  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ lesson, cached: false });
}
