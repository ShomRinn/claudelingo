import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { publicUrl } from "@/lib/storage";
import { isCompleteNounParadigm } from "@/lib/morph/types";
import { topicOf } from "@/lib/cards";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { programCoveredKeys } from "@/lib/coverage";
import { doneLessonExercises } from "@/lib/lessonPool";

/** Выучено = стабильность от месяца в state review. */
const LEARNED_STABILITY_DAYS = 30;

/** PostgREST типизирует many-to-one embed как массив — разворачиваем оба вида. */
function embeddedTitle(chapter: unknown): string | null {
  const c = chapter as { title?: string } | { title?: string }[] | null;
  if (Array.isArray(c)) return c[0]?.title ?? null;
  return c?.title ?? null;
}

export async function GET(req: NextRequest) {
  const dueOnly = req.nextUrl.searchParams.get("due") === "1";
  // ?full=1 — с морфологией и частью речи (марафон строит дриллы сам)
  const full = req.nextUrl.searchParams.get("full") === "1";
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);

  const { data, error } = await supabase
    .from("words")
    .select(
      "id, lemma, ru, example, audio_path, pos, morphology, state, stability, difficulty, reps, lapses, due_at, last_review, topic, chapter_id, program_id, chapter:chapters(title)",
    )
    .eq("program_id", programId ?? 0)
    .order("due_at");
  if (error) {
    console.error("[api/vocab]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // готовый публичный URL озвучки — для автоплея на клиенте;
  // has_table — есть ли полная таблица склонения (сама парадигма не нужна);
  // topic — своя тема импортированной карточки или название главы урока
  // слова непройденных глав в словарь не попадают (уроки прегенерированы)
  const done = await doneChapterIds(supabase, programId);
  const all = learnerWords(data ?? [], done, programId).map(({ morphology, pos, chapter, topic, ...w }) => ({
    ...w,
    audio_url: w.audio_path ? publicUrl("audio", w.audio_path) : null,
    has_table: isCompleteNounParadigm(morphology),
    ...(full ? { morphology, pos } : {}),
    topic: topicOf({ topic, chapterTitle: embeddedTitle(chapter) }),
    // слово пришло из урока (тема — название главы), а не из импорта:
    // удаление такой темы необратимо выносит слова из пройденной главы
    from_lesson: !topic?.trim() && Boolean(embeddedTitle(chapter)),
  }));
  const now = Date.now();
  const isLearned = (w: (typeof all)[number]) =>
    w.state === "review" && (w.stability ?? 0) >= LEARNED_STABILITY_DAYS;
  const due = all.filter((w) => new Date(w.due_at).getTime() <= now);

  const stats = {
    total: all.length,
    learned: all.filter(isLearned).length,
    inProgress: all.filter((w) => w.state !== "new" && !isLearned(w)).length,
    due: due.length,
  };

  return NextResponse.json({
    words: dueOnly ? due : all,
    stats,
    ...(full
      ? {
          coveredKeys: await programCoveredKeys(supabase, programId),
          lessonExercises: await doneLessonExercises(supabase, programId),
        }
      : {}),
  });
}
