import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

/**
 * Лексическая ошибка → слово в словарные повторы: due_at = сейчас
 * для слов, чей срок ещё не подошёл. Идемпотентно.
 */
export async function POST(req: NextRequest) {
  let wordIds: number[] = [];
  try {
    const body = await req.json();
    if (Array.isArray(body?.wordIds)) {
      wordIds = body.wordIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0);
    }
  } catch {
    // 400 ниже
  }
  if (wordIds.length === 0) {
    return NextResponse.json({ error: "Нужен wordIds: number[]" }, { status: 400 });
  }

  const supabase = getSupabase();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("words")
    .update({ due_at: now })
    .in("id", wordIds)
    .gt("due_at", now)
    .select("id");
  if (error) {
    console.error("[api/mistake/requeue]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ requeued: (data ?? []).map((w) => w.id) });
}
