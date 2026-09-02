import type { SupabaseClient } from "@supabase/supabase-js";
import type { LessonContent } from "./lesson";

/**
 * Упражнения уроков пройденных глав (включая перегенерированные наборы) —
 * материал для тренировки дня и марафона: конструкции и фразы урока, а
 * не только отдельные слова.
 */

export type LessonPoolExercise =
  | { type: "choice"; question: string; options: string[]; correct: number }
  | { type: "assemble"; ru: string; lt: string; alternatives: string[] };

export async function doneLessonExercises(
  supabase: SupabaseClient,
  programId: number | null,
): Promise<LessonPoolExercise[]> {
  if (!programId) return [];
  const { data: chapters } = await supabase
    .from("chapters")
    .select("id")
    .eq("program_id", programId)
    .eq("status", "done");
  const ids = (chapters ?? []).map((c: { id: number }) => c.id);
  if (ids.length === 0) return [];

  const { data: lessons } = await supabase
    .from("lessons")
    .select("content")
    .in("chapter_id", ids);
  const out: LessonPoolExercise[] = [];
  for (const row of lessons ?? []) {
    const content = row.content as LessonContent;
    for (const e of content.exercises ?? []) {
      if (e.type === "choice") {
        out.push({
          type: "choice",
          question: e.question,
          options: e.options,
          correct: e.correct,
        });
      } else if (e.type === "assemble") {
        out.push({ type: "assemble", ru: e.ru, lt: e.lt, alternatives: e.alternatives ?? [] });
      }
    }
  }
  return out;
}
