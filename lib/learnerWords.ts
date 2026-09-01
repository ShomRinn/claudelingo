import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Словарь ученика — только то, что он реально изучал: слова пройденных
 * (done) глав и импортированные колоды (chapter_id null). Слова заранее
 * сгенерированных уроков лежат в БД, но в словарь и тренажёры не попадают,
 * пока глава не пройдена.
 */
export async function doneChapterIds(supabase: SupabaseClient): Promise<Set<number>> {
  const { data } = await supabase.from("chapters").select("id").eq("status", "done");
  return new Set((data ?? []).map((c: { id: number }) => c.id));
}

export function isLearnerWord(
  word: { chapter_id: number | null },
  done: Set<number>,
): boolean {
  return word.chapter_id === null || done.has(word.chapter_id);
}

/** Фильтр списка слов до доступных ученику. */
export function learnerWords<T extends { chapter_id: number | null }>(
  words: T[],
  done: Set<number>,
): T[] {
  return words.filter((w) => isLearnerWord(w, done));
}
