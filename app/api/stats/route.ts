import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";

/** Выучено = стабильность от месяца в состоянии review (как в /api/vocab). */
const LEARNED_STABILITY_DAYS = 30;

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

/** Понедельник недели данной даты (UTC) — ключ недели роста словаря. */
function weekStart(iso: string): string {
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  const shift = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - shift);
  return d.toISOString().slice(0, 10);
}

/**
 * Статистика (шаг 59): календарь активных дней (повторы + генерации),
 * рост словаря по неделям, разбивка по состояниям FSRS. Без стриков.
 */
export async function GET() {
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  const [reviews, lessons, dialogues, stories, mined, words] = await Promise.all([
    supabase.from("reviews").select("at"),
    supabase.from("lessons").select("created_at"),
    supabase.from("dialogues").select("created_at"),
    supabase.from("stories").select("created_at"),
    supabase.from("mined_cards").select("created_at"),
    supabase
      .from("words")
      .select("created_at, state, stability, chapter_id, program_id")
      .eq("program_id", programId ?? 0),
  ]);
  const firstError =
    reviews.error ?? lessons.error ?? dialogues.error ?? stories.error ?? mined.error ?? words.error;
  if (firstError) {
    console.error("[api/stats]", firstError.message);
    return NextResponse.json({ error: firstError.message }, { status: 500 });
  }

  // активность по дням: повторы и генерации контента
  const days: Record<string, number> = {};
  const bump = (iso: string) => {
    const key = dayKey(iso);
    days[key] = (days[key] ?? 0) + 1;
  };
  for (const r of reviews.data ?? []) bump(r.at);
  for (const list of [lessons.data, dialogues.data, stories.data, mined.data]) {
    for (const row of list ?? []) bump(row.created_at);
  }

  // рост словаря: суммарное число слов на конец каждой недели
  const wordRows = learnerWords(
    words.data ?? [],
    await doneChapterIds(supabase, programId),
    programId,
  );
  const byWeek = new Map<string, number>();
  for (const w of wordRows) {
    const key = weekStart(w.created_at);
    byWeek.set(key, (byWeek.get(key) ?? 0) + 1);
  }
  let total = 0;
  const vocabGrowth = [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, added]) => {
      total += added;
      return { week, added, total };
    });

  const states = { new: 0, learning: 0, review: 0, relearning: 0, learned: 0 };
  for (const w of wordRows) {
    if (w.state === "review" && (w.stability ?? 0) >= LEARNED_STABILITY_DAYS) {
      states.learned++;
    } else {
      states[w.state as keyof typeof states]++;
    }
  }

  return NextResponse.json({
    days,
    vocabGrowth,
    states,
    totals: { reviews: (reviews.data ?? []).length, words: wordRows.length },
  });
}
