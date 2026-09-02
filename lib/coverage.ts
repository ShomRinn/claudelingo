import type { SupabaseClient } from "@supabase/supabase-js";
import { coveredGrammarKeys } from "./morph/covered";

/**
 * Пройденная грамматика проекта: ключи форм (падежи, времена, мн. ч.),
 * введённые в DONE-главах — по их названиям, списку грамматики и теории
 * уроков. Тренировка дня и марафон не должны спрашивать формы, которых
 * ученик ещё не видел (галининкас в сессии после урока про алфавит —
 * реальный баг).
 */
export async function programCoveredKeys(
  supabase: SupabaseClient,
  programId: number | null,
): Promise<string[]> {
  if (!programId) return [];
  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, title, grammar")
    .eq("program_id", programId)
    .eq("status", "done");
  const done = chapters ?? [];
  if (done.length === 0) return [];

  const { data: lessons } = await supabase
    .from("lessons")
    .select("content")
    .in(
      "chapter_id",
      done.map((c) => c.id),
    );
  const text = [
    ...done.map((c) => `${c.title} ${((c.grammar as string[]) ?? []).join(" ")}`),
    ...(lessons ?? []).map((l) => (l.content as { grammar?: string })?.grammar ?? ""),
  ].join("\n");
  return [...coveredGrammarKeys(text)];
}
