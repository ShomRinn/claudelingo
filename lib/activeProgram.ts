import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Активный проект (программа) из библиотеки: выбор хранится в cookie,
 * без выбора — первая программа. Все тренировки и словарь фильтруются
 * по активной программе.
 */

export const PROGRAM_COOKIE = "program";

export async function activeProgramId(supabase: SupabaseClient): Promise<number | null> {
  const store = await cookies();
  const fromCookie = Number(store.get(PROGRAM_COOKIE)?.value) || 0;
  if (fromCookie) {
    const { data } = await supabase
      .from("programs")
      .select("id")
      .eq("id", fromCookie)
      .maybeSingle();
    if (data) return data.id;
  }
  const { data } = await supabase
    .from("programs")
    .select("id")
    .order("id")
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}
