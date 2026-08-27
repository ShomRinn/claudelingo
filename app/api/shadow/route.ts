import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

/**
 * Самооценка shadowing: облегчённое повторение фразы в reviews
 * (direction 'shadowing', без слова и без влияния на FSRS).
 */
export async function POST(req: NextRequest) {
  let phrase = "";
  let ok: boolean | null = null;
  try {
    const body = await req.json();
    if (typeof body?.phrase === "string") phrase = body.phrase.trim();
    if (typeof body?.ok === "boolean") ok = body.ok;
  } catch {
    // 400 ниже
  }
  if (!phrase || phrase.length > 300 || ok === null) {
    return NextResponse.json(
      { error: "Нужны phrase (до 300 символов) и ok (boolean)" },
      { status: 400 },
    );
  }

  const supabase = getSupabase();
  const { error } = await supabase.from("reviews").insert({
    word_id: null,
    knew: ok,
    rating: ok ? "good" : "again",
    direction: "shadowing",
    phrase,
  });
  if (error) {
    console.error("[api/shadow]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ saved: true });
}
