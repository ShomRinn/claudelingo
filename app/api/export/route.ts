import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

/**
 * Экспорт данных (шаг 62): полный JSON-дамп — программа, главы, уроки,
 * словарь с FSRS-состоянием, ошибки, диалоги, истории, майнинг, настройки.
 */
export async function GET() {
  const supabase = getSupabase();
  const [programs, chapters, lessons, words, mistakes, reviews, dialogues, stories, mined, settings] =
    await Promise.all([
      supabase.from("programs").select("*"),
      supabase.from("chapters").select("*").order("position"),
      supabase.from("lessons").select("*"),
      supabase.from("words").select("*").order("id"),
      supabase.from("mistakes").select("*"),
      supabase.from("reviews").select("*").order("at"),
      supabase.from("dialogues").select("*"),
      supabase.from("stories").select("*"),
      supabase.from("mined_cards").select("*"),
      supabase.from("settings").select("*"),
    ]);
  const firstError = [programs, chapters, lessons, words, mistakes, reviews, dialogues, stories, mined, settings]
    .map((r) => r.error)
    .find(Boolean);
  if (firstError) {
    console.error("[api/export]", firstError.message);
    return NextResponse.json({ error: firstError.message }, { status: 500 });
  }

  const dump = {
    app: "claudelingo",
    schemaVersion: 12,
    exportedAt: new Date().toISOString(),
    programs: programs.data ?? [],
    chapters: chapters.data ?? [],
    lessons: lessons.data ?? [],
    words: words.data ?? [],
    mistakes: mistakes.data ?? [],
    reviews: reviews.data ?? [],
    dialogues: dialogues.data ?? [],
    stories: stories.data ?? [],
    minedCards: mined.data ?? [],
    settings: settings.data ?? [],
  };

  const stamp = dump.exportedAt.slice(0, 10);
  return new NextResponse(JSON.stringify(dump, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="claudelingo-backup-${stamp}.json"`,
    },
  });
}
