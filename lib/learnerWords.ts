import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Словарь ученика — только то, что он реально изучал в АКТИВНОМ проекте:
 * слова его пройденных (done) глав и импортированные колоды проекта
 * (chapter_id null). Слова прегенерированных уроков и других проектов
 * в словарь и тренажёры не попадают.
 */
export async function doneChapterIds(
  supabase: SupabaseClient,
  programId: number | null,
): Promise<Set<number>> {
  if (programId === null) return new Set();
  const { data } = await supabase
    .from("chapters")
    .select("id")
    .eq("status", "done")
    .eq("program_id", programId);
  return new Set((data ?? []).map((c: { id: number }) => c.id));
}

export function isLearnerWord(
  word: { chapter_id: number | null; program_id?: number | null },
  done: Set<number>,
  programId: number | null,
): boolean {
  if (word.program_id !== undefined && word.program_id !== programId) return false;
  return word.chapter_id === null || done.has(word.chapter_id);
}

/** Фильтр списка слов до доступных ученику в активном проекте. */
export function learnerWords<T extends { chapter_id: number | null; program_id?: number | null }>(
  words: T[],
  done: Set<number>,
  programId: number | null,
): T[] {
  return words.filter((w) => isLearnerWord(w, done, programId));
}
