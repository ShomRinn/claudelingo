import type { SupabaseClient } from "@supabase/supabase-js";
import { coveredGrammarKeys } from "./morph/covered";

/**
 * Пройденная грамматика проекта: ключи форм (падежи, времена, мн. ч.),
 * введённые в DONE-главах — строго по оглавлению программы (названия
 * глав и их grammar-список). Полный текст теории НЕ используется: урок
 * про знакомство вскользь упоминает «во множественном числе jie/jos» —
 * и тренировка дня начинала спрашивать окончания мн. ч., которых ученик
 * не проходил (галининкас после урока про алфавит — тот же класс бага).
 */
export async function programCoveredKeys(
  supabase: SupabaseClient,
  programId: number | null,
): Promise<string[]> {
  if (!programId) return [];
  const { data: chapters } = await supabase
    .from("chapters")
    .select("title, grammar")
    .eq("program_id", programId)
    .eq("status", "done");
  const done = chapters ?? [];
  if (done.length === 0) return [];

  const text = done
    .map((c) => `${c.title} ${((c.grammar as string[]) ?? []).join(" ")}`)
    .join("\n");
  return [...coveredGrammarKeys(text)];
}
